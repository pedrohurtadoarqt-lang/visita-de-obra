import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { Acta, PhotoRecord, Utterance } from './types'
import { blobToBase64, resizeToJpeg } from './image'
import { fmtTime } from './time'
import {
  ActaSchema,
  PARTE_PROMPT,
  ParteSchema,
  SYSTEM_PROMPT,
  UPDATE_INSTRUCTIONS,
  headerText,
  keepSignatures,
  mapPhotoIds,
  normalizePhotos,
  photoCaptionLine,
  transcriptText,
} from './prompt'

const MAX_IMAGES = 90

type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg'; data: string } }

export async function draftActa(opts: {
  apiKey: string
  model: string
  recordedAt: number
  durationMs: number
  utterances: Utterance[]
  photos: PhotoRecord[]
  /** Acta ya revisada a la que se añade contenido grabado desde sinceMs. */
  previous?: Acta
  sinceMs?: number
  kind?: 'acta' | 'parte'
  onStatus?: (s: string) => void
}): Promise<Acta> {
  const { photos, utterances } = opts
  const refs = photos.map((p, i) => ({ ref: `F${i + 1}`, tMs: p.tMs, id: p.id, blob: p.blob }))

  const updating = Boolean(opts.previous)
  const parte = opts.kind === 'parte'
  const schema = parte ? ParteSchema : ActaSchema
  const since = opts.sinceMs ?? 0
  const toRef = new Map(refs.map((r) => [r.id, r.ref]))
  const content: Block[] = [{ type: 'text', text: headerText(opts.recordedAt, opts.durationMs, photos.length) }]
  if (updating) {
    const prev = { ...mapPhotoIds(opts.previous!, toRef), asistentes: opts.previous!.asistentes.map(({ firma: _f, firmadoEn: _t, ...a }) => a) }
    content.push({ type: 'text', text: UPDATE_INSTRUCTIONS })
    content.push({ type: 'text', text: `ACTA ACTUAL (JSON):\n${JSON.stringify(prev)}` })
    content.push({
      type: 'text',
      text: `TRANSCRIPCIÓN ANTERIOR (ya recogida en el acta, solo como contexto):\n${transcriptText(utterances.filter((u) => u.startMs < since)) || '(vacía)'}`,
    })
    content.push({
      type: 'text',
      text: `TRANSCRIPCIÓN NUEVA (desde ${fmtTime(since)}):\n${transcriptText(utterances.filter((u) => u.startMs >= since)) || '(sin audio nuevo)'}`,
    })
  } else {
    content.push({ type: 'text', text: `TRANSCRIPCIÓN:\n${transcriptText(utterances) || '(sin audio transcrito)'}` })
  }
  // Al actualizar, solo se envían las imágenes nuevas: las anteriores ya están colocadas.
  const withImage = updating ? refs.filter((r) => r.tMs >= since) : refs
  if (withImage.length) content.push({ type: 'text', text: updating ? 'FOTOS NUEVAS:' : 'FOTOS DE LA VISITA:' })
  opts.onStatus?.('Preparando fotos…')
  for (const [i, p] of withImage.entries()) {
    content.push({ type: 'text', text: photoCaptionLine(p, utterances) })
    if (i < MAX_IMAGES) {
      // Versión reducida solo para el análisis: el acta usa la foto de 1200 px.
      const small = await resizeToJpeg(p.blob, 800, 0.7)
      content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(small.blob) } })
    }
  }
  content.push({
    type: 'text',
    text: updating
      ? 'Devuelve el acta completa actualizada. Usa los ids de foto exactamente como aparecen (F1, F2…).'
      : parte
        ? 'Redacta el parte diario siguiendo las instrucciones. Usa los ids de foto exactamente como aparecen (F1, F2…).'
        : 'Redacta el acta de esta visita siguiendo las instrucciones. Usa los ids de foto exactamente como aparecen (F1, F2…).',
  })

  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 3 })
  opts.onStatus?.('Redactando el acta con Claude…')

  const params = {
    model: opts.model,
    max_tokens: 32000,
    thinking: { type: 'adaptive' as const },
    output_config: { effort: 'high' as const, format: betaZodOutputFormat(schema) },
    system: parte ? PARTE_PROMPT : SYSTEM_PROMPT,
    messages: [{ role: 'user' as const, content }],
  }

  let msg
  try {
    msg = await client.beta.messages
      .stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      .finalMessage()
  } catch (e) {
    // Si la cuenta o el modelo no admiten el reintento automático, se repite sin él.
    if (e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message)) {
      msg = await client.beta.messages.stream(params).finalMessage()
    } else if (e instanceof Anthropic.AuthenticationError) {
      throw new Error('La clave de Anthropic no es válida.')
    } else {
      throw e
    }
  }

  if (msg.stop_reason === 'refusal') throw new Error('Claude no ha podido redactar el acta (respuesta rechazada).')
  if (msg.stop_reason === 'max_tokens') throw new Error('El acta es demasiado larga y se ha cortado. Inténtalo de nuevo.')
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  const parsed = schema.parse(JSON.parse(text)) as Acta
  if (parte) parsed.tipo = 'parte'

  // Traducir F1… a los ids reales de las fotos.
  const byRef = new Map(refs.map((r) => [r.ref, r.id]))
  parsed.secciones = parsed.secciones.map((s) => ({
    ...s,
    fotos: s.fotos.map((f) => ({ ...f, id: byRef.get(f.id.trim().toUpperCase()) ?? f.id })),
  }))
  const result = normalizePhotos(parsed, photos.map((p) => ({ id: p.id, tMs: p.tMs })))
  return updating ? keepSignatures(result, opts.previous!) : result
}

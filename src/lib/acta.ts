import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { Acta, PhotoRecord, Utterance } from './types'
import { blobToBase64, resizeToJpeg } from './image'
import { ActaSchema, SYSTEM_PROMPT, headerText, normalizePhotos, photoCaptionLine, transcriptText } from './prompt'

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
  onStatus?: (s: string) => void
}): Promise<Acta> {
  const { photos, utterances } = opts
  const refs = photos.map((p, i) => ({ ref: `F${i + 1}`, tMs: p.tMs, id: p.id, blob: p.blob }))

  const content: Block[] = [
    { type: 'text', text: headerText(opts.recordedAt, opts.durationMs, photos.length) },
    { type: 'text', text: `TRANSCRIPCIÓN:\n${transcriptText(utterances) || '(sin audio transcrito)'}` },
  ]
  if (refs.length) content.push({ type: 'text', text: 'FOTOS DE LA VISITA:' })
  opts.onStatus?.('Preparando fotos…')
  for (const [i, p] of refs.entries()) {
    content.push({ type: 'text', text: photoCaptionLine(p, utterances) })
    if (i < MAX_IMAGES) {
      // Versión reducida solo para el análisis: el acta usa la foto de 1200 px.
      const small = await resizeToJpeg(p.blob, 800, 0.7)
      content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(small.blob) } })
    }
  }
  content.push({
    type: 'text',
    text: 'Redacta el acta de esta visita siguiendo las instrucciones. Usa los ids de foto exactamente como aparecen (F1, F2…).',
  })

  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 3 })
  opts.onStatus?.('Redactando el acta con Claude…')

  const params = {
    model: opts.model,
    max_tokens: 32000,
    thinking: { type: 'adaptive' as const },
    output_config: { effort: 'high' as const, format: betaZodOutputFormat(ActaSchema) },
    system: SYSTEM_PROMPT,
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
  const parsed = ActaSchema.parse(JSON.parse(text)) as Acta

  // Traducir F1… a los ids reales de las fotos.
  const byRef = new Map(refs.map((r) => [r.ref, r.id]))
  parsed.secciones = parsed.secciones.map((s) => ({
    ...s,
    fotos: s.fotos.map((f) => ({ ...f, id: byRef.get(f.id.trim().toUpperCase()) ?? f.id })),
  }))
  return normalizePhotos(parsed, photos.map((p) => ({ id: p.id, tMs: p.tMs })))
}

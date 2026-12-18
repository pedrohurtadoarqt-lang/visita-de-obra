import { getSegmentAudio, getVisit, listPhotos, listVisits, updateVisit } from './db'
import { draftActa } from './acta'
import { hasKeys, loadSettings } from './settings'
import { segmentUtterances, submitTranscription, waitTranscription } from './transcribe'
import { keepScreenOn, releaseScreen } from './wakelock'
import type { Visit } from './types'

type Listener = (visitId: string, status: string) => void
const listeners = new Set<Listener>()
const running = new Set<string>()

export function onProgress(l: Listener) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
function emit(id: string, s: string) {
  listeners.forEach((l) => l(id, s))
}

export function isProcessing(id: string) {
  return running.has(id)
}

/**
 * Procesa una visita de forma reanudable: cada paso guarda su resultado en el
 * dispositivo, así que si se corta la conexión o se apaga la pantalla se retoma
 * donde se quedó.
 */
export async function processVisit(id: string): Promise<Visit | undefined> {
  if (running.has(id)) return
  const settings = loadSettings()
  if (!hasKeys(settings)) {
    await updateVisit(id, { status: 'pending', error: 'Faltan las claves de API en Ajustes.' })
    emit(id, 'pending')
    return
  }
  if (!navigator.onLine) {
    await updateVisit(id, { status: 'pending', error: undefined })
    emit(id, 'pending')
    return
  }
  running.add(id)
  // Mantener la pantalla encendida mientras se procesa: si se apaga, el móvil congela la app.
  if (running.size === 1) keepScreenOn().catch(() => {})
  try {
    let v = (await getVisit(id))!
    const aai = { apiKey: settings.assemblyKey.trim(), region: settings.assemblyRegion }

    // Visitas antiguas: si ya tienen transcripción, sus tramos cuentan como hechos.
    const segs = v.segments.map((s) => ({ ...s, done: s.done ?? (Boolean(v.utterances) && Boolean(s.transcriptId)) }))
    const pendingSegs = segs.filter((s) => !s.done)

    if (pendingSegs.length || !v.utterances) {
      v = await updateVisit(id, { status: 'transcribing', error: undefined, segments: segs })
      emit(id, 'Subiendo audio…')
      for (const seg of pendingSegs) {
        if (!seg.transcriptId) {
          const audio = await getSegmentAudio(id, seg.index, seg.mimeType)
          if (audio.size === 0) {
            seg.done = true
            continue
          }
          seg.transcriptId = await submitTranscription(aai, audio)
          v = await updateVisit(id, { segments: segs })
        }
      }
      emit(id, 'Transcribiendo y separando hablantes…')
      const multi = segs.length > 1
      let utterances = [...(v.utterances ?? [])]
      for (const seg of pendingSegs) {
        if (seg.done || !seg.transcriptId) continue
        const raw = await waitTranscription(aai, seg.transcriptId)
        utterances = [...utterances, ...segmentUtterances(seg.index, seg.offsetMs, multi, raw)].sort((a, b) => a.startMs - b.startMs)
        seg.done = true
        v = await updateVisit(id, { utterances, segments: segs })
      }
      if (!v.utterances) v = await updateVisit(id, { utterances })
    }

    if (!v.acta || v.addendum) {
      v = await updateVisit(id, { status: 'drafting' })
      const photos = await listPhotos(id)
      const acta = await draftActa({
        apiKey: settings.anthropicKey.trim(),
        model: settings.model || 'claude-opus-5-5',
        recordedAt: v.createdAt,
        durationMs: v.durationMs,
        utterances: v.utterances ?? [],
        photos,
        previous: v.addendum ? v.acta : undefined,
        sinceMs: v.addendum?.sinceMs,
        kind: v.kind ?? 'acta',
        onStatus: (s) => emit(id, s),
      })
      v = await updateVisit(id, { acta, addendum: undefined })
    }

    v = await updateVisit(id, { status: 'ready', error: undefined })
    emit(id, 'ready')
    return v
  } catch (e) {
    const err = e as Error
    const offline =
      !navigator.onLine ||
      err.name === 'TimeoutError' ||
      err.name === 'AbortError' ||
      /fetch|network|load|connection|timed? ?out/i.test(err.message)
    const msg = offline ? 'Se ha cortado la conexión: se reanudará automáticamente.' : err.message
    await updateVisit(id, { status: offline ? 'pending' : 'error', error: msg })
    emit(id, offline ? 'pending' : 'error')
  } finally {
    running.delete(id)
    if (running.size === 0) releaseScreen().catch(() => {})
  }
}

/** Reintenta todas las visitas pendientes (al abrir la app, al volver a ella o al recuperar conexión). */
export async function processPending() {
  const vs = await listVisits()
  for (const v of vs) {
    if (['pending', 'transcribing', 'drafting'].includes(v.status) && !running.has(v.id)) {
      await processVisit(v.id)
    }
  }
}

export function startAutoSync() {
  window.addEventListener('online', () => processPending())
  // Al volver a la app (pantalla encendida de nuevo), se retoma lo que quedó a medias.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') processPending()
  })
  processPending()
}

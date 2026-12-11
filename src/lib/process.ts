import { getSegmentAudio, getVisit, listPhotos, listVisits, updateVisit } from './db'
import { draftActa } from './acta'
import { hasKeys, loadSettings } from './settings'
import { mergeSegments, submitTranscription, waitTranscription } from './transcribe'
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

/**
 * Procesa una visita de forma reanudable: cada paso guarda su resultado en el
 * dispositivo, así que si se corta la conexión se retoma donde se quedó.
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
  try {
    let v = (await getVisit(id))!
    const aai = { apiKey: settings.assemblyKey.trim(), region: settings.assemblyRegion }

    if (!v.utterances) {
      v = await updateVisit(id, { status: 'transcribing', error: undefined })
      emit(id, 'Subiendo audio…')
      const segs = [...v.segments]
      for (const seg of segs) {
        if (!seg.transcriptId) {
          const audio = await getSegmentAudio(id, seg.index, seg.mimeType)
          if (audio.size === 0) continue
          seg.transcriptId = await submitTranscription(aai, audio)
          v = await updateVisit(id, { segments: segs })
        }
      }
      emit(id, 'Transcribiendo y separando hablantes…')
      const parts = []
      for (const seg of segs) {
        if (!seg.transcriptId) continue
        const utterances = await waitTranscription(aai, seg.transcriptId)
        parts.push({ offsetMs: seg.offsetMs, utterances })
      }
      v = await updateVisit(id, { utterances: mergeSegments(parts) })
    }

    if (!v.acta) {
      v = await updateVisit(id, { status: 'drafting' })
      const photos = await listPhotos(id)
      const acta = await draftActa({
        apiKey: settings.anthropicKey.trim(),
        model: settings.model || 'claude-opus-5-5',
        recordedAt: v.createdAt,
        durationMs: v.durationMs,
        utterances: v.utterances ?? [],
        photos,
        onStatus: (s) => emit(id, s),
      })
      v = await updateVisit(id, { acta })
    }

    v = await updateVisit(id, { status: 'ready', error: undefined })
    emit(id, 'ready')
    return v
  } catch (e) {
    const offline = !navigator.onLine || (e instanceof TypeError && /fetch|network|load/i.test(e.message))
    const msg = offline ? 'Sin conexión: se reintentará automáticamente.' : (e as Error).message
    await updateVisit(id, { status: offline ? 'pending' : 'error', error: msg })
    emit(id, offline ? 'pending' : 'error')
  } finally {
    running.delete(id)
  }
}

/** Reintenta todas las visitas pendientes (al abrir la app o al recuperar conexión). */
export async function processPending() {
  const vs = await listVisits()
  for (const v of vs) {
    if (['pending', 'transcribing', 'drafting'].includes(v.status)) {
      await processVisit(v.id)
    }
  }
}

export function startAutoSync() {
  window.addEventListener('online', () => processPending())
  processPending()
}

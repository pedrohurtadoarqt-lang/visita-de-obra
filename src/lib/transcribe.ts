import type { Utterance } from './types'

export interface AssemblyOpts {
  apiKey: string
  region: 'eu' | 'us'
}

function base(region: 'eu' | 'us') {
  return region === 'eu' ? 'https://api.eu.assemblyai.com' : 'https://api.assemblyai.com'
}

async function aai<T>(opts: AssemblyOpts, path: string, init: RequestInit = {}, timeoutMs = 30_000): Promise<T> {
  const res = await fetch(base(opts.region) + path, {
    // Si el móvil corta la conexión (pantalla apagada), no se queda colgado para siempre.
    signal: AbortSignal.timeout(timeoutMs),
    ...init,
    headers: { authorization: opts.apiKey, ...(init.headers || {}) },
  })
  if (!res.ok) {
    let msg = `${res.status}`
    try {
      const j = await res.json()
      msg = j.error || JSON.stringify(j)
    } catch {
      /* ignore */
    }
    if (res.status === 401) msg = 'La clave de AssemblyAI no es válida.'
    throw new Error(`AssemblyAI: ${msg}`)
  }
  return res.json() as Promise<T>
}

/** Sube el audio y lanza la transcripción con separación de hablantes. Devuelve el id del trabajo. */
export async function submitTranscription(opts: AssemblyOpts, audio: Blob): Promise<string> {
  const up = await aai<{ upload_url: string }>(opts, '/v2/upload', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: audio,
  }, 10 * 60_000)
  const job = await aai<{ id: string }>(opts, '/v2/transcript', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      audio_url: up.upload_url,
      language_code: 'es',
      speaker_labels: true,
      punctuate: true,
      format_text: true,
    }),
  })
  return job.id
}

interface AaiTranscript {
  id: string
  status: 'queued' | 'processing' | 'completed' | 'error'
  error?: string
  text?: string
  audio_duration?: number
  utterances?: { speaker: string; start: number; end: number; text: string }[] | null
}

/** Espera a que termine la transcripción y devuelve las intervenciones. */
export async function waitTranscription(
  opts: AssemblyOpts,
  id: string,
  onPoll?: (status: string) => void,
): Promise<{ speaker: string; startMs: number; endMs: number; text: string }[]> {
  for (;;) {
    const t = await aai<AaiTranscript>(opts, `/v2/transcript/${id}`)
    onPoll?.(t.status)
    if (t.status === 'completed') {
      if (t.utterances && t.utterances.length) {
        return t.utterances.map((u) => ({ speaker: u.speaker, startMs: u.start, endMs: u.end, text: u.text }))
      }
      return t.text ? [{ speaker: 'A', startMs: 0, endMs: (t.audio_duration ?? 0) * 1000, text: t.text }] : []
    }
    if (t.status === 'error') throw new Error(`AssemblyAI: ${t.error ?? 'error al transcribir'}`)
    await new Promise((r) => setTimeout(r, 4000))
  }
}

/**
 * Une las transcripciones de varios tramos en una sola línea temporal.
 * Si hay más de un tramo, los hablantes se prefijan con el nº de tramo (1A, 2B…)
 * porque AssemblyAI no garantiza que "A" sea la misma persona en tramos distintos.
 */
export function mergeSegments(
  parts: { offsetMs: number; utterances: Omit<Utterance, never>[] }[],
): Utterance[] {
  const multi = parts.length > 1
  return parts
    .flatMap((p, i) =>
      p.utterances.map((u) => ({
        speaker: multi ? `${i + 1}${u.speaker}` : u.speaker,
        startMs: u.startMs + p.offsetMs,
        endMs: u.endMs + p.offsetMs,
        text: u.text,
      })),
    )
    .sort((a, b) => a.startMs - b.startMs)
}

/** Etiqueta de hablante de un tramo: con varios tramos se prefija con su número (2A…). */
export function segmentUtterances(segIndex: number, offsetMs: number, multi: boolean, utts: Utterance[]): Utterance[] {
  return utts.map((u) => ({
    speaker: multi ? `${segIndex + 1}${u.speaker}` : u.speaker,
    startMs: u.startMs + offsetMs,
    endMs: u.endMs + offsetMs,
    text: u.text,
  }))
}

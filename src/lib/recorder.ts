import { addChunk } from './db'
import type { Segment } from './types'

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm',
  'audio/ogg;codecs=opus',
]

export function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
}

export type RecState = 'idle' | 'recording' | 'paused' | 'interrupted' | 'stopped'

/**
 * Graba la visita en tramos ("segmentos"). Normalmente hay uno solo; si el sistema
 * corta el micrófono (llamada, app en segundo plano en iOS…) se abre un tramo nuevo
 * al reanudar, con su desfase en el tiempo de la visita, para que las fotos sigan
 * alineadas con el audio.
 */
export class VisitRecorder {
  state: RecState = 'idle'
  segments: Segment[] = []
  onStateChange?: (s: RecState) => void

  private visitId: string
  private stream: MediaStream | null = null
  private rec: MediaRecorder | null = null
  private seq = 0
  private accumulated = 0 // ms grabados en tramos/periodos ya cerrados
  private runStart = 0 // performance.now() del periodo en curso
  private segStartAccum = 0
  private pendingWrites: Promise<void>[] = []
  private audioCtx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private levelBuf: Uint8Array<ArrayBuffer> | null = null
  private stopping = false

  constructor(visitId: string, existing: Segment[] = [], alreadyMs = 0) {
    this.visitId = visitId
    this.segments = existing
    this.accumulated = alreadyMs
  }

  elapsedMs(): number {
    return this.accumulated + (this.state === 'recording' ? performance.now() - this.runStart : 0)
  }

  level(): number {
    if (!this.analyser || !this.levelBuf) return 0
    this.analyser.getByteTimeDomainData(this.levelBuf)
    let sum = 0
    for (const v of this.levelBuf) {
      const x = (v - 128) / 128
      sum += x * x
    }
    return Math.min(1, Math.sqrt(sum / this.levelBuf.length) * 4)
  }

  private setState(s: RecState) {
    this.state = s
    this.onStateChange?.(s)
  }

  /** Abre el micrófono y empieza un tramo nuevo. */
  async start() {
    const mime = pickMime()
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    this.setupMeter(this.stream)
    const rec = new MediaRecorder(this.stream, {
      ...(mime ? { mimeType: mime } : {}),
      audioBitsPerSecond: 64000,
    })
    const segIndex = this.segments.length
    const seg: Segment = {
      index: segIndex,
      offsetMs: this.accumulated,
      durationMs: 0,
      mimeType: rec.mimeType || mime || 'audio/webm',
    }
    this.segments.push(seg)
    this.seq = 0
    this.segStartAccum = this.accumulated

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        const p = addChunk({ visitId: this.visitId, segment: segIndex, seq: this.seq++, blob: e.data })
        this.pendingWrites.push(p)
      }
    }
    rec.onerror = () => this.handleInterruption()
    rec.onstop = () => {
      if (!this.stopping && this.state !== 'stopped') this.handleInterruption()
    }
    for (const t of this.stream.getAudioTracks()) {
      t.onended = () => this.handleInterruption()
    }

    this.rec = rec
    // Trozos de 5 s: si el móvil se apaga a mitad, se conserva casi todo.
    rec.start(5000)
    this.runStart = performance.now()
    this.setState('recording')
  }

  private handleInterruption() {
    if (this.state === 'interrupted' || this.state === 'stopped' || this.stopping) return
    this.closePeriod()
    this.closeSegment()
    this.releaseStream()
    this.setState('interrupted')
  }

  private closePeriod() {
    if (this.state === 'recording') {
      this.accumulated += performance.now() - this.runStart
    }
  }

  private closeSegment() {
    const seg = this.segments[this.segments.length - 1]
    if (seg) seg.durationMs = this.accumulated - this.segStartAccum
  }

  pause() {
    if (this.state !== 'recording' || !this.rec) return
    this.rec.pause()
    this.closePeriod()
    this.setState('paused')
  }

  async resume() {
    if (this.state === 'paused' && this.rec && this.rec.state === 'paused') {
      this.rec.resume()
      this.runStart = performance.now()
      this.setState('recording')
      return
    }
    if (this.state === 'interrupted' || (this.state === 'paused' && this.rec?.state !== 'paused')) {
      await this.start()
    }
  }

  /** Cierra la grabación y espera a que todo el audio esté guardado. */
  async stop(): Promise<{ durationMs: number; segments: Segment[] }> {
    this.stopping = true
    const rec = this.rec
    if (rec && rec.state !== 'inactive') {
      const done = new Promise<void>((res) => rec.addEventListener('stop', () => res(), { once: true }))
      this.closePeriod()
      rec.stop()
      await done
      this.closeSegment()
    } else if (this.state === 'recording' || this.state === 'paused') {
      this.closePeriod()
      this.closeSegment()
    }
    await Promise.all(this.pendingWrites)
    this.releaseStream()
    this.setState('stopped')
    return { durationMs: this.accumulated, segments: this.segments.filter((s) => s.durationMs > 300) }
  }

  private setupMeter(stream: MediaStream) {
    try {
      this.audioCtx?.close().catch(() => {})
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.audioCtx = new Ctx()
      const src = this.audioCtx.createMediaStreamSource(stream)
      this.analyser = this.audioCtx.createAnalyser()
      this.analyser.fftSize = 1024
      this.levelBuf = new Uint8Array(new ArrayBuffer(this.analyser.fftSize))
      src.connect(this.analyser)
    } catch {
      this.analyser = null
    }
  }

  private releaseStream() {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.audioCtx?.close().catch(() => {})
    this.audioCtx = null
    this.analyser = null
  }
}

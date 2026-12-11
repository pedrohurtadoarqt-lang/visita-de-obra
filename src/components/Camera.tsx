import { useEffect, useRef, useState } from 'react'
import { resizeToJpeg } from '../lib/image'

interface Props {
  /** Se llama en el instante del disparo; devuelve el tiempo de grabación a asociar. */
  getTime: () => number
  onPhoto: (p: { blob: Blob; width: number; height: number; tMs: number }) => Promise<void>
  onClose: () => void
  count: number
}

/**
 * Cámara dentro de la app: así no se sale de la página y la grabación de audio
 * no se interrumpe (en iOS la cámara del sistema puede cortarla).
 */
export function CameraOverlay({ getTime, onPhoto, onClose, count }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingT = useRef(0)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [flash, setFlash] = useState(false)
  const [busy, setBusy] = useState(0)

  useEffect(() => {
    let cancelled = false
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      })
      .then(async (s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop())
        streamRef.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => {})
        }
        setReady(true)
      })
      .catch(() => setFailed(true))
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  async function shoot() {
    const tMs = getTime()
    setFlash(true)
    setTimeout(() => setFlash(false), 120)
    navigator.vibrate?.(30)
    const v = video.current!
    setBusy((b) => b + 1)
    try {
      let blobOrCanvas: Blob | HTMLCanvasElement
      const track = streamRef.current?.getVideoTracks()[0]
      const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto: () => Promise<Blob> } }).ImageCapture
      if (IC && track) {
        try {
          blobOrCanvas = await new IC(track).takePhoto()
        } catch {
          blobOrCanvas = frame(v)
        }
      } else {
        blobOrCanvas = frame(v)
      }
      const r = await resizeToJpeg(blobOrCanvas)
      await onPhoto({ ...r, tMs })
    } finally {
      setBusy((b) => b - 1)
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setBusy((b) => b + 1)
    try {
      const r = await resizeToJpeg(f)
      await onPhoto({ ...r, tMs: pendingT.current })
    } finally {
      setBusy((b) => b - 1)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        {flash && <div className="absolute inset-0 bg-white" />}
        {!ready && !failed && <p className="absolute inset-0 grid place-items-center text-lg text-white">Abriendo cámara…</p>}
        {failed && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
            <div>
              <p className="mb-4 text-lg">No se ha podido abrir la cámara dentro de la app.</p>
              <button
                className="rounded-2xl bg-amber-500 px-6 py-4 text-xl font-bold text-gray-900"
                onClick={() => {
                  pendingT.current = getTime()
                  fileRef.current?.click()
                }}
              >
                Usar la cámara del móvil
              </button>
            </div>
          </div>
        )}
        <div className="safe-top absolute left-0 right-0 top-0 flex justify-between px-4 text-white">
          <span className="rounded-full bg-black/60 px-3 py-1 text-base">📷 {count} fotos{busy > 0 ? ' · guardando…' : ''}</span>
        </div>
      </div>
      <div className="safe-bottom flex items-center justify-between bg-black px-6 pt-4">
        <button onClick={onClose} className="h-16 min-w-24 rounded-2xl bg-gray-800 px-5 text-lg font-bold text-white active:bg-gray-700">
          Volver
        </button>
        <button
          onClick={shoot}
          disabled={!ready}
          aria-label="Hacer foto"
          className="grid h-24 w-24 place-items-center rounded-full border-4 border-white bg-white/20 active:scale-95 disabled:opacity-40"
        >
          <span className="h-18 w-18 rounded-full bg-white" />
        </button>
        <div className="min-w-24" />
      </div>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
    </div>
  )
}

function frame(v: HTMLVideoElement) {
  const c = document.createElement('canvas')
  c.width = v.videoWidth
  c.height = v.videoHeight
  c.getContext('2d')!.drawImage(v, 0, 0)
  return c
}

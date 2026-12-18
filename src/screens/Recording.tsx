import { useEffect, useRef, useState } from 'react'
import { CameraOverlay } from '../components/Camera'
import { addPhoto, getVisit, listPhotos, putVisit, updateVisit } from '../lib/db'
import { VisitRecorder, type RecState } from '../lib/recorder'
import { fmtTime, uid } from '../lib/time'
import { keepScreenOn, releaseScreen } from '../lib/wakelock'
import type { Visit } from '../lib/types'

interface Props {
  onFinished: (visitId: string) => void
  onCancel: () => void
  /** Si se indica, se añade grabación y fotos a esta visita ya terminada. */
  existingVisitId?: string
  kind?: 'acta' | 'parte'
}

export function Recording({ onFinished, onCancel, existingVisitId, kind = 'acta' }: Props) {
  const heldScreen = useRef(false)
  const recRef = useRef<VisitRecorder | null>(null)
  const visitIdRef = useRef<string>('')
  const [state, setState] = useState<RecState>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const [photos, setPhotos] = useState<{ url: string; tMs: number }[]>([])
  const [camera, setCamera] = useState(false)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Arranque: crear visita y empezar a grabar.
  useEffect(() => {
    let alive = true
    let rec!: VisitRecorder
    const onState = (s: RecState) => {
      if (!alive) return
      setState(s)
      // Si el sistema corta el micro (p. ej. al abrir la cámara en algunos iPhone),
      // se intenta reanudar solo un momento después, en un tramo nuevo.
      if (s === 'interrupted' && document.visibilityState === 'visible') {
        setTimeout(() => {
          if (rec.state === 'interrupted' && document.visibilityState === 'visible') rec.resume().catch(() => {})
        }, 800)
      }
    }
    const setup = (r: VisitRecorder) => {
      rec = r
      r.onStateChange = onState
      recRef.current = r
    }
    ;(async () => {
      let previous: Visit | undefined
      if (existingVisitId) {
        previous = await getVisit(existingVisitId)
        if (!previous) {
          setError('No se encuentra la visita.')
          return
        }
        visitIdRef.current = previous.id
        setup(new VisitRecorder(previous.id, previous.segments.map((x) => ({ ...x })), previous.durationMs))
        const old = await listPhotos(previous.id)
        setPhotos(old.map((p) => ({ url: URL.createObjectURL(p.blob), tMs: p.tMs })))
        await updateVisit(previous.id, {
          status: 'recording',
          // Si ya se estaba añadiendo algo, se conserva el punto de partida original.
          addendum: previous.acta ? (previous.addendum ?? { sinceMs: previous.durationMs }) : undefined,
        })
      } else {
        const id = uid('v')
        visitIdRef.current = id
        setup(new VisitRecorder(id))
        await putVisit({ id, kind, createdAt: Date.now(), status: 'recording', durationMs: 0, segments: [], updatedAt: Date.now() })
      }
      try {
        await rec.start()
        await keepScreenOn()
        heldScreen.current = true
      } catch (e) {
        if (previous) await updateVisit(previous.id, { status: previous.status, addendum: previous.addendum })
        setError(
          (e as Error).name === 'NotAllowedError'
            ? 'Necesito permiso para usar el micrófono. Actívalo en los ajustes del navegador y vuelve a intentarlo.'
            : `No se ha podido iniciar la grabación: ${(e as Error).message}`,
        )
      }
    })()
    return () => {
      alive = false
      if (heldScreen.current) {
        heldScreen.current = false
        releaseScreen()
      }
    }
  }, [])

  // Cronómetro, vúmetro y guardado periódico del progreso.
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const r = recRef.current
      if (r) {
        setElapsed(r.elapsedMs())
        setLevel(r.state === 'recording' ? r.level() : 0)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    const save = setInterval(() => {
      const r = recRef.current
      if (r && visitIdRef.current && r.state !== 'stopped') {
        const segs = r.segments.map((s, i, arr) =>
          i === arr.length - 1 && r.state === 'recording' ? { ...s, durationMs: r.elapsedMs() - s.offsetMs } : s,
        )
        updateVisit(visitIdRef.current, { durationMs: r.elapsedMs(), segments: segs }).catch(() => {})
      }
    }, 5000)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(save)
    }
  }, [])

  // Si iOS corta el micro al volver a la app, intentamos reanudar solos.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && recRef.current?.state === 'interrupted') {
        recRef.current.resume().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  async function savePhoto(p: { blob: Blob; width: number; height: number; tMs: number }) {
    await addPhoto({ id: uid('p'), visitId: visitIdRef.current, takenAt: Date.now(), ...p })
    setPhotos((ps) => [...ps, { url: URL.createObjectURL(p.blob), tMs: p.tMs }])
  }

  async function finish() {
    if (!confirmEnd) {
      setConfirmEnd(true)
      setTimeout(() => setConfirmEnd(false), 3500)
      return
    }
    setFinishing(true)
    const r = recRef.current!
    const { durationMs, segments } = await r.stop()
    if (heldScreen.current) {
      heldScreen.current = false
      await releaseScreen()
    }
    await updateVisit(visitIdRef.current, { durationMs, segments, status: 'pending' })
    onFinished(visitIdRef.current)
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-6 bg-gray-900 p-6 text-center text-white">
        <p className="text-xl">{error}</p>
        <button onClick={onCancel} className="rounded-2xl bg-amber-500 px-8 py-4 text-xl font-bold text-gray-900">
          Volver
        </button>
      </div>
    )
  }

  const paused = state === 'paused'
  const interrupted = state === 'interrupted'

  return (
    <div className="flex h-full flex-col bg-gray-900 text-white">
      <div className="safe-top flex flex-col items-center px-4 pt-4">
        <div className="flex items-center gap-2 text-lg font-bold tracking-wide">
          <span className={`h-4 w-4 rounded-full ${state === 'recording' ? 'animate-pulse bg-red-500' : 'bg-gray-500'}`} />
          {kind === 'parte' && !existingVisitId ? 'PARTE DIARIO · ' : ''}
          {state === 'recording' ? 'GRABANDO' : paused ? 'EN PAUSA' : interrupted ? 'INTERRUMPIDA' : 'PREPARANDO…'}
        </div>
        <div className="tabular mt-2 text-6xl font-bold">{fmtTime(elapsed)}</div>
        <div className="mt-4 h-3 w-full max-w-sm overflow-hidden rounded-full bg-gray-700">
          <div className="h-full rounded-full bg-green-400 transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
      </div>

      {interrupted && (
        <button
          onClick={() => recRef.current?.resume()}
          className="mx-4 mt-4 rounded-2xl bg-red-600 p-4 text-left text-lg font-bold"
        >
          El móvil ha cortado el micrófono. Toca aquí para seguir grabando.
        </button>
      )}

      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <button
          onClick={() => setCamera(true)}
          aria-label="Hacer foto"
          className="grid aspect-square w-[62vw] max-w-72 place-items-center rounded-full bg-amber-500 text-gray-900 shadow-2xl active:scale-95"
        >
          <span className="flex flex-col items-center">
            <svg viewBox="0 0 24 24" className="h-24 w-24" fill="currentColor" aria-hidden>
              <path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9Zm3 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
            </svg>
            <span className="text-2xl font-extrabold">FOTO</span>
          </span>
        </button>
        <div className="flex h-16 items-center gap-2">
          {photos.slice(-4).map((p, i) => (
            <div key={i} className="relative">
              <img src={p.url} className="h-16 w-16 rounded-lg object-cover" alt="" />
              <span className="tabular absolute bottom-0 left-0 right-0 rounded-b-lg bg-black/70 text-center text-[10px]">{fmtTime(p.tMs)}</span>
            </div>
          ))}
          {photos.length > 0 && <span className="ml-1 text-lg font-bold">{photos.length} 📷</span>}
        </div>
      </div>

      <div className="safe-bottom grid grid-cols-2 gap-3 px-4">
        <button
          disabled={finishing || interrupted || state === 'idle'}
          onClick={() => (paused ? recRef.current?.resume() : recRef.current?.pause())}
          className="h-20 rounded-2xl bg-gray-700 text-xl font-bold active:bg-gray-600 disabled:opacity-40"
        >
          {paused ? '▶ Reanudar' : '❚❚ Pausar'}
        </button>
        <button
          disabled={finishing || state === 'idle'}
          onClick={finish}
          className={`h-20 rounded-2xl text-xl font-bold active:opacity-80 disabled:opacity-40 ${confirmEnd ? 'bg-red-600' : 'bg-white text-gray-900'}`}
        >
          {finishing ? 'Guardando…' : confirmEnd ? '¿Seguro? Toca otra vez' : '■ Finalizar visita'}
        </button>
      </div>

      {camera && (
        <CameraOverlay
          count={photos.length}
          getTime={() => recRef.current?.elapsedMs() ?? 0}
          onPhoto={savePhoto}
          onClose={() => {
            setCamera(false)
            if (recRef.current?.state === 'interrupted') recRef.current.resume().catch(() => {})
          }}
        />
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { countChunks, listPhotos, listVisits, updateVisit } from '../lib/db'
import { onProgress, processVisit } from '../lib/process'
import { hasKeys } from '../lib/settings'
import { fmtDate, fmtTime } from '../lib/time'
import type { Visit } from '../lib/types'
import { TopBar } from '../components/ui'
import { InstallButton } from '../components/InstallButton'
import { isInstalled, platform } from '../lib/install'

const STATUS: Record<Visit['status'], { label: string; cls: string }> = {
  recording: { label: 'Grabación interrumpida', cls: 'bg-red-100 text-red-800' },
  pending: { label: 'Pendiente de procesar', cls: 'bg-yellow-100 text-yellow-800' },
  transcribing: { label: 'Transcribiendo…', cls: 'bg-blue-100 text-blue-800' },
  drafting: { label: 'Redactando acta…', cls: 'bg-blue-100 text-blue-800' },
  ready: { label: 'Acta lista', cls: 'bg-green-100 text-green-800' },
  error: { label: 'Error', cls: 'bg-red-100 text-red-800' },
}

export function Home({ onStart, onOpen, onSettings, activeRecording }: {
  onStart: () => void
  onOpen: (id: string) => void
  onSettings: () => void
  activeRecording: boolean
}) {
  const [visits, setVisits] = useState<(Visit & { nPhotos: number })[]>([])
  const [online, setOnline] = useState(navigator.onLine)
  const keys = hasKeys()

  async function refresh() {
    const vs = await listVisits()
    setVisits(await Promise.all(vs.map(async (v) => ({ ...v, nPhotos: (await listPhotos(v.id)).length }))))
  }

  useEffect(() => {
    refresh()
    const off = onProgress(() => refresh())
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => {
      off()
      window.removeEventListener('online', on)
      window.removeEventListener('offline', on)
    }
  }, [])

  async function recover(v: Visit) {
    // Grabación que se cortó (batería, app cerrada…): se conserva lo guardado.
    if ((await countChunks(v.id)) === 0) {
      await updateVisit(v.id, { status: 'error', error: 'No se llegó a guardar audio de esta visita.' })
    } else {
      await updateVisit(v.id, { status: 'pending' })
      processVisit(v.id)
    }
    refresh()
  }

  return (
    <div className="flex min-h-full flex-col bg-gray-100">
      <TopBar
        title="Visita de Obra"
        right={
          <button onClick={onSettings} className="rounded-lg px-3 py-2 text-2xl active:bg-gray-700" aria-label="Ajustes">
            ⚙︎
          </button>
        }
      />
      {!online && <div className="bg-gray-700 px-4 py-2 text-center text-white">Sin conexión · todo se guarda en el móvil</div>}
      {!keys && (
        <button onClick={onSettings} className="m-4 mb-0 rounded-xl bg-yellow-100 p-4 text-left text-base text-yellow-900">
          <b>Falta configurar las claves de IA.</b> Puedes grabar igualmente; el acta se generará cuando las añadas. Toca para configurarlas.
          {isInstalled() && platform().startsWith('ios') && (
            <span className="mt-1 block">
              Si ya las metiste en Safari: en iPhone la app instalada guarda sus datos aparte, así que hay que meterlas una vez aquí
              (o importar el código de configuración).
            </span>
          )}
        </button>
      )}
      <InstallButton />
      <div className="p-4">
        <button
          onClick={onStart}
          disabled={activeRecording}
          className="flex h-44 w-full flex-col items-center justify-center rounded-3xl bg-amber-500 text-gray-900 shadow-lg active:scale-[0.98] disabled:opacity-50"
        >
          <span className="text-5xl">●</span>
          <span className="mt-2 text-3xl font-extrabold">Iniciar nueva visita</span>
        </button>
      </div>
      <div className="flex-1 space-y-3 px-4 pb-8">
        {visits.length > 0 && <h2 className="pt-2 text-lg font-bold text-gray-700">Visitas</h2>}
        {visits.map((v) => {
          const st = STATUS[v.status]
          return (
            <div key={v.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <button className="w-full text-left" onClick={() => (v.status === 'recording' ? recover(v) : onOpen(v.id))}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-lg font-bold text-gray-900">{v.acta?.obra.nombre || 'Visita de obra'}</div>
                    <div className="text-sm text-gray-600">
                      {fmtDate(v.createdAt)} · {fmtTime(v.durationMs)} · {v.nPhotos} fotos
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>{st.label}</span>
                </div>
                {v.status === 'recording' && <div className="mt-2 text-sm font-semibold text-red-700">Toca para recuperar lo grabado y procesarlo.</div>}
                {v.error && v.status !== 'recording' && <div className="mt-2 text-sm text-gray-600">{v.error}</div>}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

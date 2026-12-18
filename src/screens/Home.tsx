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
  onStart: (kind: 'acta' | 'parte') => void
  onOpen: (id: string) => void
  onSettings: () => void
  activeRecording: boolean
}) {
  const [visits, setVisits] = useState<(Visit & { nPhotos: number })[]>([])
  const [online, setOnline] = useState(navigator.onLine)
  const [filter, setFilter] = useState<'todo' | 'acta' | 'parte'>('todo')
  const [q, setQ] = useState('')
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
      <div className="space-y-3 p-4">
        <button
          onClick={() => onStart('acta')}
          disabled={activeRecording}
          className="flex h-36 w-full flex-col items-center justify-center rounded-3xl bg-amber-500 text-gray-900 shadow-lg active:scale-[0.98] disabled:opacity-50"
        >
          <span className="text-4xl">●</span>
          <span className="mt-1 text-3xl font-extrabold">Iniciar nueva visita</span>
          <span className="text-base font-semibold opacity-80">Acta de visita de obra</span>
        </button>
        <button
          onClick={() => onStart('parte')}
          disabled={activeRecording}
          className="flex h-24 w-full items-center justify-center gap-3 rounded-3xl bg-emerald-600 text-white shadow-lg active:scale-[0.98] disabled:opacity-50"
        >
          <span className="text-3xl">📋</span>
          <span className="flex flex-col items-start">
            <span className="text-2xl font-extrabold">Parte diario</span>
            <span className="text-sm font-semibold opacity-90">Trabajos del día, personal e incidencias</span>
          </span>
        </button>
      </div>
      <div className="flex-1 space-y-3 px-4 pb-8">
        {visits.length > 0 && (
          <>
            <div className="flex items-center justify-between pt-2">
              <h2 className="text-lg font-bold text-gray-700">Historial</h2>
              <div className="flex overflow-hidden rounded-xl border border-gray-300 bg-white text-sm font-semibold">
                {(['todo', 'acta', 'parte'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-3 py-1.5 ${filter === f ? 'bg-gray-900 text-white' : 'text-gray-700'}`}
                  >
                    {f === 'todo' ? 'Todo' : f === 'acta' ? 'Actas' : 'Partes'}
                  </button>
                ))}
              </div>
            </div>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por obra…"
              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-base"
            />
          </>
        )}
        {visits
          .filter((v) => filter === 'todo' || (v.kind ?? 'acta') === filter)
          .filter((v) => !q.trim() || (v.acta?.obra.nombre + ' ' + (v.acta?.obra.ubicacion ?? '')).toLowerCase().includes(q.trim().toLowerCase()))
          .map((v) => {
          const st = STATUS[v.status]
          return (
            <div key={v.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <button className="w-full text-left" onClick={() => (v.status === 'recording' ? recover(v) : onOpen(v.id))}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-lg font-bold text-gray-900">
                      <span className={`mr-2 rounded-md px-1.5 py-0.5 align-middle text-xs font-bold ${v.kind === 'parte' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {v.kind === 'parte' ? 'PARTE' : 'ACTA'}
                      </span>
                      {v.acta?.obra.nombre || (v.kind === 'parte' ? 'Parte diario' : 'Visita de obra')}
                    </div>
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

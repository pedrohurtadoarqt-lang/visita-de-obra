import { useEffect, useMemo, useRef, useState } from 'react'
import { SignaturePad } from '../components/SignaturePad'
import { AutoTextarea, Card, Field, Spinner, TextInput, TopBar } from '../components/ui'
import { deletePhoto, deleteVisit, getVisit, listPhotos, updateVisit } from '../lib/db'
import { canShareFiles, deliver, isIOS, prepare, readyFile, shareTitle, type Kind, type Mode } from '../lib/export'
import { onProgress, processVisit } from '../lib/process'
import { renameEverywhere } from '../lib/prompt'
import { labelsOf } from '../lib/labels'
import { fmtTime } from '../lib/time'
import type { Acta, PhotoRecord, Visit } from '../lib/types'

export function VisitDetail({
  id,
  onBack,
  onSettings,
  onAddMore,
}: {
  id: string
  onBack: () => void
  onSettings: () => void
  onAddMore: () => void
}) {
  const [visit, setVisit] = useState<Visit | null>(null)
  const [photos, setPhotos] = useState<PhotoRecord[]>([])
  const [progress, setProgress] = useState('')
  const [exporting, setExporting] = useState('')
  const [shareSheet, setShareSheet] = useState(false)
  const [signing, setSigning] = useState<number | null>(null)
  const [notShareable, setNotShareable] = useState<string | null>(null)
  const [tapAgain, setTapAgain] = useState<{ file: File; mode: Mode } | null>(null)
  const [showTranscript, setShowTranscript] = useState(false)
  const [menu, setMenu] = useState(false)
  const saveTimer = useRef<number | undefined>(undefined)

  async function reload() {
    const v = await getVisit(id)
    setVisit(v ?? null)
    setPhotos(await listPhotos(id))
  }

  useEffect(() => {
    reload().then(async () => {
      const v = await getVisit(id)
      if (v && v.status === 'pending') processVisit(id)
    })
    return onProgress((vid, s) => {
      if (vid !== id) return
      setProgress(s)
      reload()
    })
  }, [id])

  const urls = useMemo(() => new Map(photos.map((p) => [p.id, URL.createObjectURL(p.blob)])), [photos])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  const tOf = useMemo(() => new Map(photos.map((p) => [p.id, p.tMs])), [photos])

  // Prepara el PDF y el Word en segundo plano cuando el acta deja de cambiar.
  useEffect(() => {
    if (!visit?.acta) return
    const t = setTimeout(() => {
      prepare(visit, 'pdf').catch(() => {})
      prepare(visit, 'docx').catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [visit?.acta, photos])

  function setActa(fn: (a: Acta) => Acta) {
    setVisit((v) => {
      if (!v?.acta) return v
      const nv = { ...v, acta: fn(v.acta) }
      clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => updateVisit(id, { acta: nv.acta }), 500)
      return nv
    })
  }

  if (!visit) {
    return (
      <div className="grid h-full place-items-center bg-gray-100">
        <Spinner className="h-10 w-10" />
      </div>
    )
  }

  const busy = visit.status === 'transcribing' || visit.status === 'drafting'
  const title = visit.acta?.obra.nombre || (visit.kind === 'parte' ? 'Parte diario' : 'Visita de obra')

  const topRight = (
    <div className="relative">
      <button onClick={() => setMenu((m) => !m)} className="rounded-lg px-3 py-2 text-2xl active:bg-gray-700" aria-label="Más opciones">
        ⋯
      </button>
      {menu && (
        <div className="absolute right-0 top-12 z-30 w-64 overflow-hidden rounded-xl bg-white text-gray-900 shadow-xl">
            {visit.utterances && (
            <button
              className="block w-full px-4 py-3 text-left text-base active:bg-gray-100"
              onClick={async () => {
                setMenu(false)
                await updateVisit(id, { acta: undefined, status: 'pending' })
                await reload()
                processVisit(id)
              }}
            >
              Volver a redactar el acta
            </button>
          )}
          <button
            className="block w-full px-4 py-3 text-left text-base text-red-700 active:bg-gray-100"
            onClick={async () => {
              setMenu(false)
              if (confirm('¿Borrar esta visita con su audio y fotos? No se puede deshacer.')) {
                await deleteVisit(id)
                onBack()
              }
            }}
          >
            Borrar visita
          </button>
        </div>
      )}
    </div>
  )

  if (!visit.acta || visit.addendum) {
    return (
      <div className="flex min-h-full flex-col bg-gray-100">
        <TopBar title={title} onBack={onBack} right={topRight} />
        <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
          <div className="text-gray-600">
            {fmtTime(visit.durationMs)} de audio · {photos.length} fotos
          </div>
          {busy && (
            <>
              <Spinner className="h-14 w-14" />
              <p className="text-xl font-semibold text-gray-900">
                {progress && !['pending', 'ready', 'error'].includes(progress)
                  ? progress
                  : visit.status === 'transcribing'
                    ? 'Transcribiendo y separando hablantes…'
                    : 'Redactando el acta con Claude…'}
              </p>
              <p className="text-gray-600">
                {visit.addendum ? 'Añadiendo lo nuevo al acta, sin perder tus cambios ni las firmas. ' : ''}
                Puede tardar unos minutos. La pantalla se queda encendida mientras tanto; si se apaga o sales de la app, seguirá donde lo dejó al volver.
              </p>
            </>
          )}
          {visit.status === 'pending' && (
            <>
              <p className="text-xl font-semibold text-gray-900">Pendiente de procesar</p>
              <p className="text-gray-600">{visit.error || 'Se procesará en cuanto haya conexión.'}</p>
              {visit.error?.includes('claves') ? (
                <button onClick={onSettings} className="rounded-2xl bg-amber-500 px-8 py-4 text-xl font-bold text-gray-900">
                  Configurar claves
                </button>
              ) : (
                <button onClick={() => processVisit(id)} className="rounded-2xl bg-amber-500 px-8 py-4 text-xl font-bold text-gray-900">
                  Procesar ahora
                </button>
              )}
            </>
          )}
          {visit.status === 'error' && (
            <>
              <p className="text-xl font-semibold text-red-700">No se ha podido generar el acta</p>
              <p className="break-words text-gray-700">{visit.error}</p>
              <button onClick={() => processVisit(id)} className="rounded-2xl bg-amber-500 px-8 py-4 text-xl font-bold text-gray-900">
                Reintentar
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  const acta = visit.acta
  const L = labelsOf(acta)
  const isIOSDevice = isIOS()
  const speakerName = new Map(acta.asistentes.filter((a) => a.hablante).map((a) => [a.hablante!, a.nombre]))

  async function doExport(kind: Kind, mode: Mode = 'download') {
    setShareSheet(false)
    setNotShareable(null)
    const v = { ...visit!, acta }
    clearTimeout(saveTimer.current)
    updateVisit(id, { acta })
    try {
      // Si ya está generado, se entrega dentro del mismo toque (necesario en el móvil).
      let file = readyFile(v, kind)
      if (!file) {
        setExporting(kind + mode)
        file = await prepare(v, kind)
      }
      const r = await deliver(file, mode, shareTitle(v))
      if (r === 'needs-tap') setTapAgain({ file, mode })
      if (r === 'downloaded-not-shareable') setNotShareable(file.name)
    } catch (e) {
      alert('No se ha podido generar el documento: ' + (e as Error).message)
    } finally {
      setExporting('')
    }
  }

  async function removePhoto(sec: number, pid: string) {
    if (!confirm('¿Eliminar esta foto del acta?')) return
    setActa((a) => ({
      ...a,
      secciones: a.secciones.map((s, i) => (i === sec ? { ...s, fotos: s.fotos.filter((f) => f.id !== pid) } : s)),
    }))
    await deletePhoto(pid)
    setPhotos((ps) => ps.filter((p) => p.id !== pid))
  }

  function movePhoto(from: number, to: number, pid: string) {
    setActa((a) => {
      const f = a.secciones[from].fotos.find((x) => x.id === pid)!
      return {
        ...a,
        secciones: a.secciones.map((s, i) => {
          if (i === from) return { ...s, fotos: s.fotos.filter((x) => x.id !== pid) }
          if (i === to) return { ...s, fotos: [...s.fotos, f].sort((x, y) => (tOf.get(x.id) ?? 0) - (tOf.get(y.id) ?? 0)) }
          return s
        }),
      }
    })
  }

  return (
    <div className="min-h-full bg-gray-100">
      <TopBar title={title} onBack={onBack} right={topRight} />
      <div className="space-y-4 p-4 pb-52">
        <button
          onClick={onAddMore}
          className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl border-2 border-gray-900 bg-white text-lg font-bold text-gray-900 active:bg-gray-100"
        >
          ➕ Añadir grabación o fotos
        </button>
        <Card title="Datos de la obra">
          <Field label="Obra">
            <TextInput value={acta.obra.nombre} onChange={(e) => setActa((a) => ({ ...a, obra: { ...a.obra, nombre: e.target.value } }))} />
          </Field>
          <Field label="Ubicación">
            <TextInput value={acta.obra.ubicacion} onChange={(e) => setActa((a) => ({ ...a, obra: { ...a.obra, ubicacion: e.target.value } }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha">
              <TextInput value={acta.obra.fecha} onChange={(e) => setActa((a) => ({ ...a, obra: { ...a.obra, fecha: e.target.value } }))} />
            </Field>
            <Field label="Nº visita">
              <TextInput
                value={acta.obra.numeroVisita ?? ''}
                onChange={(e) => setActa((a) => ({ ...a, obra: { ...a.obra, numeroVisita: e.target.value || null } }))}
              />
            </Field>
          </div>
          <Field label="Promotor">
            <TextInput
              value={acta.obra.promotor ?? ''}
              onChange={(e) => setActa((a) => ({ ...a, obra: { ...a.obra, promotor: e.target.value || null } }))}
            />
          </Field>
        </Card>

        <Card
          title={L.asistentes}
          right={
            <button
              className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold"
              onClick={() => setActa((a) => ({ ...a, asistentes: [...a.asistentes, { hablante: null, nombre: '', rol: '', empresa: null }] }))}
            >
              + Añadir
            </button>
          }
        >
          <p className="text-sm text-gray-500">Si corriges un nombre, se cambia también en todo el texto del acta.</p>
          {acta.asistentes.map((as, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-gray-200 p-3">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                <span>{as.hablante ? `Hablante ${as.hablante}` : 'No habla en la grabación'}</span>
                <button
                  className="px-2 py-1 text-red-600"
                  onClick={() => setActa((a) => ({ ...a, asistentes: a.asistentes.filter((_, k) => k !== i) }))}
                >
                  Quitar
                </button>
              </div>
              <NameInput
                value={as.nombre}
                onCommit={(old, nw) =>
                  setActa((a) => {
                    const renamed = renameEverywhere(a, old, nw)
                    return { ...renamed, asistentes: renamed.asistentes.map((x, k) => (k === i ? { ...x, nombre: nw } : x)) }
                  })
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <TextInput
                  placeholder="Rol"
                  value={as.rol}
                  onChange={(e) => setActa((a) => ({ ...a, asistentes: a.asistentes.map((x, k) => (k === i ? { ...x, rol: e.target.value } : x)) }))}
                />
                <TextInput
                  placeholder="Empresa"
                  value={as.empresa ?? ''}
                  onChange={(e) =>
                    setActa((a) => ({ ...a, asistentes: a.asistentes.map((x, k) => (k === i ? { ...x, empresa: e.target.value || null } : x)) }))
                  }
                />
              </div>
            </div>
          ))}
        </Card>

        <Card title="Resumen">
          <AutoTextarea value={acta.resumen} onChange={(e) => setActa((a) => ({ ...a, resumen: e.target.value }))} />
        </Card>

        {acta.tipo === 'parte' && (
          <Card title="Meteorología, maquinaria y materiales">
            <Field label="Meteorología">
              <TextInput value={acta.meteorologia ?? ''} onChange={(e) => setActa((a) => ({ ...a, meteorologia: e.target.value || null }))} />
            </Field>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-600">Maquinaria y materiales</span>
              <button className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold" onClick={() => setActa((a) => ({ ...a, medios: [...(a.medios ?? []), ''] }))}>
                + Añadir
              </button>
            </div>
            {(acta.medios ?? []).map((t, i) => (
              <div key={i} className="flex gap-2">
                <TextInput value={t} onChange={(e) => setActa((a) => ({ ...a, medios: (a.medios ?? []).map((x, k) => (k === i ? e.target.value : x)) }))} />
                <button className="px-2 text-red-600" aria-label="Quitar" onClick={() => setActa((a) => ({ ...a, medios: (a.medios ?? []).filter((_, k) => k !== i) }))}>
                  ✕
                </button>
              </div>
            ))}
          </Card>
        )}

        {acta.secciones.map((s, si) => (
          <Card key={si}>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-amber-700">{si + 1}.</span>
              <TextInput
                className="font-bold"
                value={s.titulo}
                onChange={(e) => setActa((a) => ({ ...a, secciones: a.secciones.map((x, k) => (k === si ? { ...x, titulo: e.target.value } : x)) }))}
              />
            </div>
            <AutoTextarea
              value={s.contenido}
              onChange={(e) => setActa((a) => ({ ...a, secciones: a.secciones.map((x, k) => (k === si ? { ...x, contenido: e.target.value } : x)) }))}
            />
            {s.fotos.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {s.fotos.map((f, fi) => (
                  <div key={f.id} className="space-y-1">
                    <div className="relative">
                      {urls.get(f.id) ? (
                        <img src={urls.get(f.id)} className="aspect-[4/3] w-full rounded-lg object-cover" alt={f.pie} />
                      ) : (
                        <div className="grid aspect-[4/3] place-items-center rounded-lg bg-gray-200 text-sm">Foto no disponible</div>
                      )}
                      <span className="tabular absolute left-1 top-1 rounded bg-black/70 px-1.5 text-xs text-white">{fmtTime(tOf.get(f.id) ?? 0)}</span>
                      <button
                        onClick={() => removePhoto(si, f.id)}
                        className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full bg-black/70 text-lg text-white"
                        aria-label="Eliminar foto"
                      >
                        ✕
                      </button>
                    </div>
                    <AutoTextarea
                      className="text-sm"
                      value={f.pie}
                      placeholder="Pie de foto"
                      onChange={(e) =>
                        setActa((a) => ({
                          ...a,
                          secciones: a.secciones.map((x, k) =>
                            k === si ? { ...x, fotos: x.fotos.map((y, j) => (j === fi ? { ...y, pie: e.target.value } : y)) } : x,
                          ),
                        }))
                      }
                    />
                    {acta.secciones.length > 1 && (
                      <select
                        className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm"
                        value=""
                        onChange={(e) => e.target.value !== '' && movePhoto(si, Number(e.target.value), f.id)}
                      >
                        <option value="">Mover a otra sección…</option>
                        {acta.secciones.map((x, k) => (k === si ? null : <option key={k} value={k}>{`${k + 1}. ${x.titulo}`}</option>))}
                      </select>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        ))}

        <Card
          title={L.acuerdos}
          right={
            <button
              className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold"
              onClick={() => setActa((a) => ({ ...a, acuerdos: [...a.acuerdos, { descripcion: '', responsable: null, plazo: null }] }))}
            >
              + Añadir
            </button>
          }
        >
          {acta.acuerdos.length === 0 && <p className="text-gray-500">Sin acuerdos.</p>}
          {acta.acuerdos.map((ac, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-gray-200 p-3">
              <AutoTextarea
                value={ac.descripcion}
                onChange={(e) => setActa((a) => ({ ...a, acuerdos: a.acuerdos.map((x, k) => (k === i ? { ...x, descripcion: e.target.value } : x)) }))}
              />
              <div className="grid grid-cols-2 gap-2">
                <TextInput
                  placeholder="Responsable"
                  value={ac.responsable ?? ''}
                  onChange={(e) =>
                    setActa((a) => ({ ...a, acuerdos: a.acuerdos.map((x, k) => (k === i ? { ...x, responsable: e.target.value || null } : x)) }))
                  }
                />
                <TextInput
                  placeholder="Plazo"
                  value={ac.plazo ?? ''}
                  onChange={(e) => setActa((a) => ({ ...a, acuerdos: a.acuerdos.map((x, k) => (k === i ? { ...x, plazo: e.target.value || null } : x)) }))}
                />
              </div>
              <button className="text-sm text-red-600" onClick={() => setActa((a) => ({ ...a, acuerdos: a.acuerdos.filter((_, k) => k !== i) }))}>
                Quitar
              </button>
            </div>
          ))}
        </Card>

        <Card
          title={L.pendientes}
          right={
            <button className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold" onClick={() => setActa((a) => ({ ...a, pendientes: [...a.pendientes, ''] }))}>
              + Añadir
            </button>
          }
        >
          {acta.pendientes.map((t, i) => (
            <div key={i} className="flex gap-2">
              <AutoTextarea value={t} onChange={(e) => setActa((a) => ({ ...a, pendientes: a.pendientes.map((x, k) => (k === i ? e.target.value : x)) }))} />
              <button className="px-2 text-red-600" aria-label="Quitar" onClick={() => setActa((a) => ({ ...a, pendientes: a.pendientes.filter((_, k) => k !== i) }))}>
                ✕
              </button>
            </div>
          ))}
          <Field label={L.proxima}>
            <TextInput value={acta.proximaVisita ?? ''} onChange={(e) => setActa((a) => ({ ...a, proximaVisita: e.target.value || null }))} />
          </Field>
        </Card>

        <Card title={L.firmas}>
          <p className="text-sm text-gray-500">Cada asistente firma con el dedo. Una vez firmado, el recuadro queda bloqueado.</p>
          {acta.asistentes.length === 0 && <p className="text-gray-500">Añade asistentes para que puedan firmar.</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {acta.asistentes.map((as, i) => (
              <div key={i} className="rounded-xl border border-gray-200 p-3">
                <div className="font-semibold text-gray-900">{as.nombre || 'Sin nombre'}</div>
                <div className="mb-2 text-sm text-gray-500">{[as.rol, as.empresa].filter(Boolean).join(' · ')}</div>
                {as.firma ? (
                  <>
                    <div className="relative grid h-28 place-items-center rounded-lg bg-gray-50">
                      <img src={as.firma} alt={`Firma de ${as.nombre}`} className="max-h-24 max-w-full object-contain" />
                      <span className="absolute right-2 top-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">🔒 Firmado</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-gray-500">
                      <span>{as.firmadoEn ? new Date(as.firmadoEn).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
                      <button
                        className="px-1 py-1 font-semibold text-red-600"
                        onClick={() => {
                          if (confirm(`¿Borrar la firma de ${as.nombre} para que vuelva a firmar?`))
                            setActa((a) => ({ ...a, asistentes: a.asistentes.map((x, k) => (k === i ? { ...x, firma: undefined, firmadoEn: undefined } : x)) }))
                        }}
                      >
                        Corregir firma
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    onClick={() => setSigning(i)}
                    className="grid h-28 w-full place-items-center rounded-lg border-2 border-dashed border-amber-400 text-lg font-bold text-amber-700 active:bg-amber-50"
                  >
                    ✍︎ Firmar
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>

        {visit.utterances && (
          <Card title="Transcripción" right={<button className="text-sm font-bold text-amber-700" onClick={() => setShowTranscript((x) => !x)}>{showTranscript ? 'Ocultar' : 'Ver'}</button>}>
            {showTranscript && (
              <div className="space-y-2 text-sm">
                {visit.utterances.map((u, i) => (
                  <p key={i}>
                    <span className="tabular text-gray-400">{fmtTime(u.startMs)} </span>
                    <b>{speakerName.get(u.speaker) ?? `Hablante ${u.speaker}`}:</b> {u.text}
                  </p>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      <div className="safe-bottom fixed bottom-0 left-0 right-0 z-20 space-y-2 bg-white/95 px-4 pt-3 shadow-[0_-2px_8px_rgba(0,0,0,0.08)]">
        {canShareFiles() && (
          <button
            disabled={!!exporting}
            onClick={() => setShareSheet(true)}
            className="h-14 w-full rounded-2xl bg-amber-500 text-lg font-bold text-gray-900 active:bg-amber-400 disabled:opacity-50"
          >
            {exporting.endsWith('share') ? 'Preparando…' : '↗ Compartir acta (correo, WhatsApp…)'}
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button
            disabled={!!exporting}
            onClick={() => doExport('pdf')}
            className="h-14 rounded-2xl bg-red-700 text-lg font-bold text-white active:bg-red-600 disabled:opacity-50"
          >
            {exporting === 'pdfdownload' ? 'Generando…' : 'Descargar PDF'}
          </button>
          <button
            disabled={!!exporting}
            onClick={() => doExport('docx')}
            className="h-14 rounded-2xl bg-blue-700 text-lg font-bold text-white active:bg-blue-600 disabled:opacity-50"
          >
            {exporting === 'docxdownload' ? 'Generando…' : 'Descargar Word'}
          </button>
        </div>
      </div>
      {signing !== null && acta.asistentes[signing] && (
        <SignaturePad
          nombre={acta.asistentes[signing].nombre}
          onCancel={() => setSigning(null)}
          onSave={(png) => {
            const i = signing
            setSigning(null)
            setActa((a) => ({ ...a, asistentes: a.asistentes.map((x, k) => (k === i ? { ...x, firma: png, firmadoEn: Date.now() } : x)) }))
          }}
        />
      )}
      {notShareable && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={() => setNotShareable(null)}>
          <div className="safe-bottom w-full space-y-3 rounded-t-3xl bg-white p-6 text-gray-900" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-bold">Word guardado en Descargas</h2>
            <p className="text-base">
              Este móvil no deja compartir archivos Word directamente desde una web, así que lo he guardado en <b>Descargas</b>:
            </p>
            <p className="break-all rounded-lg bg-gray-100 p-2 text-sm">{notShareable}</p>
            <p className="text-base">
              Para enviarlo, abre el correo o WhatsApp, pulsa <b>📎 Adjuntar</b> y elige el archivo en <b>Descargas</b>. También puedes compartir el
              PDF, que sí se envía directamente.
            </p>
            <a
              href={`mailto:?subject=${encodeURIComponent(shareTitle({ ...visit!, acta }))}&body=${encodeURIComponent('Adjunto el acta de la visita de obra.')}`}
              className="grid h-14 w-full place-items-center rounded-2xl bg-gray-800 text-lg font-bold text-white"
            >
              Abrir correo nuevo
            </a>
            <button onClick={() => doExport('pdf', 'share')} className="h-14 w-full rounded-2xl bg-red-700 text-lg font-bold text-white">
              Compartir el PDF
            </button>
            <button onClick={() => setNotShareable(null)} className="h-12 w-full text-lg text-gray-600">
              Cerrar
            </button>
          </div>
        </div>
      )}
      {tapAgain && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={() => setTapAgain(null)}>
          <div className="safe-bottom w-full space-y-3 rounded-t-3xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-gray-900">Documento listo</h2>
            <p className="text-gray-600">{tapAgain.file.name}</p>
            <button
              onClick={async () => {
                const t = tapAgain
                setTapAgain(null)
                await deliver(t.file, t.mode, shareTitle({ ...visit!, acta }))
              }}
              className="h-16 w-full rounded-2xl bg-amber-500 text-xl font-bold text-gray-900"
            >
              {tapAgain.mode === 'share' || isIOSDevice ? 'Compartir / Guardar' : 'Descargar'}
            </button>
            <button onClick={() => setTapAgain(null)} className="h-12 w-full text-lg text-gray-600">
              Cancelar
            </button>
          </div>
        </div>
      )}
      {shareSheet && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={() => setShareSheet(false)}>
          <div className="safe-bottom w-full space-y-3 rounded-t-3xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-gray-900">¿En qué formato lo compartes?</h2>
            <button onClick={() => doExport('pdf', 'share')} className="h-16 w-full rounded-2xl bg-red-700 text-xl font-bold text-white">
              Compartir PDF
            </button>
            <button onClick={() => doExport('docx', 'share')} className="h-16 w-full rounded-2xl bg-blue-700 text-xl font-bold text-white">
              Compartir Word (editable)
            </button>
            <button onClick={() => setShareSheet(false)} className="h-12 w-full text-lg text-gray-600">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Campo de nombre que aplica el cambio global al salir del campo. */
function NameInput({ value, onCommit }: { value: string; onCommit: (oldName: string, newName: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <TextInput
      placeholder="Nombre"
      className="font-semibold"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onCommit(value, v.trim())}
    />
  )
}

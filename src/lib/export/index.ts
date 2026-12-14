import { listPhotos } from '../db'
import { loadSettings } from '../settings'
import type { Visit } from '../types'
import { fileBaseName, type ExportInput, type ExportLogo, type ExportPhoto } from './common'

export type Kind = 'pdf' | 'docx'
export type Mode = 'download' | 'share'

const MIME: Record<Kind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

export function isIOS() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function dataUrlToBytes(url: string) {
  const bin = atob(url.split(',')[1] ?? '')
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function logoOf(dataUrl: string): Promise<ExportLogo | undefined> {
  if (!dataUrl) return undefined
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  return { data: dataUrlToBytes(dataUrl), dataUrl, width: img.naturalWidth, height: img.naturalHeight }
}

async function collect(v: Visit): Promise<ExportInput> {
  const s = loadSettings()
  const photos = new Map<string, ExportPhoto>()
  for (const p of await listPhotos(v.id)) {
    photos.set(p.id, { id: p.id, data: new Uint8Array(await p.blob.arrayBuffer()), width: p.width, height: p.height })
  }
  return { acta: v.acta!, photos, empresa: s.empresa, autor: s.autor, logo: await logoOf(s.logo) }
}

// ---- Caché de documentos ya generados ----
// En el móvil, compartir solo se permite justo después de tocar un botón. Generar el
// Word o el PDF tarda unos segundos, así que se preparan de antemano y al tocar se
// comparten al instante.

const cache = new Map<string, { key: string; file: Promise<File>; value?: File }>()

function keyOf(v: Visit) {
  const s = loadSettings()
  return JSON.stringify([v.acta, s.empresa, s.autor, s.logo.length, s.logo.slice(-64)])
}

export function prepare(v: Visit, kind: Kind): Promise<File> {
  const key = keyOf(v)
  const id = v.id + ':' + kind
  const hit = cache.get(id)
  if (hit && hit.key === key) return hit.file
  const file = (async () => {
    const input = await collect(v)
    const blob =
      kind === 'pdf' ? await (await import('./pdf')).buildPdf(input) : await (await import('./docx')).buildDocx(input)
    return new File([blob], fileBaseName(v.acta!) + '.' + kind, { type: MIME[kind] })
  })()
  const entry: { key: string; file: Promise<File>; value?: File } = { key, file }
  cache.set(id, entry)
  file.then((f) => (entry.value = f)).catch(() => cache.delete(id))
  return file
}

/** Devuelve el archivo si ya está generado (sin esperar). */
export function readyFile(v: Visit, kind: Kind): File | null {
  const hit = cache.get(v.id + ':' + kind)
  return hit && hit.key === keyOf(v) ? (hit.value ?? null) : null
}

export function canShareFile(f: File) {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  try {
    return !!nav.canShare?.({ files: [f] })
  } catch {
    return false
  }
}

/** true si el navegador puede compartir archivos (menú de WhatsApp, correo…). */
export function canShareFiles() {
  return canShareFile(new File(['x'], 'a.pdf', { type: 'application/pdf' }))
}

function download(f: File) {
  const url = URL.createObjectURL(f)
  const a = document.createElement('a')
  a.href = url
  a.download = f.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export type DeliverResult = 'done' | 'cancelled' | 'needs-tap' | 'downloaded-not-shareable'

/**
 * Entrega el archivo. Compartir usa el menú del sistema; en iPhone también "descargar"
 * pasa por ese menú (opción «Guardar en Archivos»), porque la app instalada no puede
 * descargar archivos directamente. Si el sistema exige un nuevo toque, devuelve 'needs-tap'.
 */
export async function deliver(f: File, mode: Mode, title: string): Promise<DeliverResult> {
  const useShare = (mode === 'share' || isIOS()) && canShareFile(f)
  if (useShare) {
    try {
      await navigator.share({ files: [f], title })
      return 'done'
    } catch (e) {
      const name = (e as Error).name
      if (name === 'AbortError') return 'cancelled'
      if (name === 'NotAllowedError') return 'needs-tap'
      // Otro error: probamos a descargar.
    }
  }
  download(f)
  // Chrome (Android y ordenador) no permite compartir archivos .docx desde una web:
  // se descarga y se avisa de cómo adjuntarlo.
  return mode === 'share' && !canShareFile(f) ? 'downloaded-not-shareable' : 'done'
}

export function shareTitle(v: Visit) {
  const a = v.acta!
  return `Acta de visita${a.obra.nombre ? ' – ' + a.obra.nombre : ''}${a.obra.fecha ? ' (' + a.obra.fecha + ')' : ''}`
}

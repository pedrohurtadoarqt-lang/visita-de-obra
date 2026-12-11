import { listPhotos } from '../db'
import { loadSettings } from '../settings'
import type { Visit } from '../types'
import { fileBaseName, type ExportInput, type ExportPhoto } from './common'

async function collect(v: Visit): Promise<ExportInput> {
  const s = loadSettings()
  const photos = new Map<string, ExportPhoto>()
  for (const p of await listPhotos(v.id)) {
    photos.set(p.id, { id: p.id, data: new Uint8Array(await p.blob.arrayBuffer()), width: p.width, height: p.height })
  }
  return { acta: v.acta!, photos, empresa: s.empresa, autor: s.autor }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export type Mode = 'download' | 'share'

/** true si el navegador puede compartir archivos (menú de WhatsApp, correo…). */
export function canShareFiles() {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  try {
    return !!nav.canShare?.({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] })
  } catch {
    return false
  }
}

async function deliver(blob: Blob, name: string, mode: Mode, title: string) {
  if (mode === 'share') {
    const file = new File([blob], name, { type: blob.type })
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
    if (nav.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
  }
  download(blob, name)
}

function shareTitle(v: Visit) {
  const a = v.acta!
  return `Acta de visita${a.obra.nombre ? ' – ' + a.obra.nombre : ''}${a.obra.fecha ? ' (' + a.obra.fecha + ')' : ''}`
}

export async function exportPdf(v: Visit, mode: Mode = 'download') {
  const { buildPdf } = await import('./pdf')
  const blob = await buildPdf(await collect(v))
  await deliver(new Blob([blob], { type: 'application/pdf' }), fileBaseName(v.acta!) + '.pdf', mode, shareTitle(v))
}

export async function exportDocx(v: Visit, mode: Mode = 'download') {
  const { buildDocx } = await import('./docx')
  const blob = await buildDocx(await collect(v))
  await deliver(
    new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    fileBaseName(v.acta!) + '.docx',
    mode,
    shareTitle(v),
  )
}

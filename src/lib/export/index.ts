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

/** En móvil intenta abrir el menú de compartir (WhatsApp, correo…); si no, descarga. */
async function deliver(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (/Android|iPhone|iPad/i.test(navigator.userAgent) && nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  download(blob, name)
}

export async function exportPdf(v: Visit) {
  const { buildPdf } = await import('./pdf')
  const blob = await buildPdf(await collect(v))
  await deliver(new Blob([blob], { type: 'application/pdf' }), fileBaseName(v.acta!) + '.pdf')
}

export async function exportDocx(v: Visit) {
  const { buildDocx } = await import('./docx')
  const blob = await buildDocx(await collect(v))
  await deliver(
    new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    fileBaseName(v.acta!) + '.docx',
  )
}

import type { Acta } from '../types'
import { labelsOf } from '../labels'

export interface ExportPhoto {
  id: string
  data: Uint8Array // JPEG
  width: number
  height: number
}

export interface ExportLogo {
  data: Uint8Array // PNG
  dataUrl: string
  width: number
  height: number
}

export interface ExportInput {
  acta: Acta
  photos: Map<string, ExportPhoto>
  empresa: string
  autor: string
  logo?: ExportLogo
}

export const COLOR = { accent: 'B45309', dark: '111827', grey: '6B7280', light: 'F3F4F6' }

export function titleOf(acta: Acta) {
  return `${labelsOf(acta).titulo}${acta.obra.numeroVisita ? ` Nº ${acta.obra.numeroVisita}` : ''}`
}

export function datosRows(acta: Acta): [string, string][] {
  const rows: [string, string][] = [
    ['Obra', acta.obra.nombre || '—'],
    ['Ubicación', acta.obra.ubicacion || '—'],
  ]
  if (acta.obra.promotor) rows.push(['Promotor', acta.obra.promotor])
  rows.push([acta.tipo === 'parte' ? 'Fecha' : 'Fecha de la visita', acta.obra.fecha || '—'])
  if (acta.tipo === 'parte' && acta.meteorologia) rows.push(['Meteorología', acta.meteorologia])
  if (acta.obra.numeroVisita) rows.push(['Nº de visita', acta.obra.numeroVisita])
  return rows
}

export function paragraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/** Agrupa en filas de dos para la cuadrícula de fotos. */
export function pairs<T>(xs: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += 2) out.push(xs.slice(i, i + 2))
  return out
}

export function fitBox(w: number, h: number, maxW: number, maxH: number) {
  const s = Math.min(maxW / w, maxH / h)
  return { width: Math.round(w * s), height: Math.round(h * s) }
}

export function fileBaseName(acta: Acta) {
  const name = (acta.obra.nombre || 'visita').normalize('NFD').replace(/[̀-ͯ]/g, '')
  const safe = name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 40) || 'visita'
  const fecha = (acta.obra.fecha || '').replace(/\//g, '-')
  return `${labelsOf(acta).fichero}_${safe}${fecha ? '_' + fecha : ''}`
}

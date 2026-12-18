import { describe, expect, it } from 'vitest'
import { contextAround, normalizePhotos, renameEverywhere } from '../prompt'
import { mergeSegments } from '../transcribe'
import type { Acta, Utterance } from '../types'

const utts: Utterance[] = [
  { speaker: 'A', startMs: 0, endMs: 5000, text: 'Estamos en la obra de Calle Mayor 14.' },
  { speaker: 'B', startMs: 60000, endMs: 70000, text: 'Aquí el forjado tiene una fisura.' },
  { speaker: 'A', startMs: 200000, endMs: 210000, text: 'Pasamos a fontanería.' },
]

const base: Acta = {
  obra: { nombre: 'Calle Mayor 14', ubicacion: '', fecha: '11/12/2026', numeroVisita: null, promotor: null },
  asistentes: [{ hablante: 'A', nombre: 'Juan', rol: 'Arquitecto', empresa: null }],
  resumen: 'Juan revisa la obra con Juanjo.',
  secciones: [
    { titulo: 'Estructura', contenido: 'Juan indica reparar la fisura.', fotos: [{ id: 'p1', pie: 'Fisura' }, { id: 'zzz', pie: 'x' }] },
    { titulo: 'Fontanería', contenido: '', fotos: [{ id: 'p1', pie: 'duplicada' }] },
  ],
  acuerdos: [{ descripcion: 'Juan enviará detalle', responsable: 'Juan', plazo: null }],
  pendientes: [],
  proximaVisita: null,
}

describe('contextAround', () => {
  it('toma la conversación cercana a la foto', () => {
    expect(contextAround(utts, 65000)).toContain('fisura')
    expect(contextAround(utts, 65000)).not.toContain('fontanería')
  })
  it('si no hay nadie hablando, usa la intervención más cercana', () => {
    expect(contextAround(utts, 150000)).toContain('fontanería')
  })
})

describe('normalizePhotos', () => {
  it('elimina ids desconocidos y duplicados y coloca las fotos que faltan por cercanía temporal', () => {
    const out = normalizePhotos(base, [
      { id: 'p1', tMs: 65000 },
      { id: 'p2', tMs: 66000 },
    ])
    const all = out.secciones.flatMap((s) => s.fotos.map((f) => f.id))
    expect(all.sort()).toEqual(['p1', 'p2'])
    expect(out.secciones[0].fotos.map((f) => f.id)).toEqual(['p1', 'p2'])
  })
  it('crea un reportaje fotográfico si ninguna sección tiene fotos', () => {
    const out = normalizePhotos({ ...base, secciones: [{ titulo: 'X', contenido: '', fotos: [] }] }, [{ id: 'p9', tMs: 1 }])
    expect(out.secciones.at(-1)!.titulo).toBe('Reportaje fotográfico')
  })
})

describe('renameEverywhere', () => {
  it('cambia el nombre como palabra completa en todo el acta', () => {
    const out = renameEverywhere(base, 'Juan', 'Juan Pérez')
    expect(out.resumen).toBe('Juan Pérez revisa la obra con Juanjo.')
    expect(out.secciones[0].contenido).toBe('Juan Pérez indica reparar la fisura.')
    expect(out.acuerdos[0].responsable).toBe('Juan Pérez')
  })
})

describe('mergeSegments', () => {
  it('desplaza los tiempos de cada tramo y distingue hablantes por tramo', () => {
    const out = mergeSegments([
      { offsetMs: 0, utterances: [{ speaker: 'A', startMs: 0, endMs: 1000, text: 'uno' }] },
      { offsetMs: 60000, utterances: [{ speaker: 'A', startMs: 500, endMs: 1500, text: 'dos' }] },
    ])
    expect(out.map((u) => [u.speaker, u.startMs])).toEqual([
      ['1A', 0],
      ['2A', 60500],
    ])
  })
  it('con un solo tramo deja las etiquetas tal cual', () => {
    const out = mergeSegments([{ offsetMs: 0, utterances: [{ speaker: 'B', startMs: 0, endMs: 1, text: 'x' }] }])
    expect(out[0].speaker).toBe('B')
  })
})

import { DEFAULT_SETTINGS, exportCode, importCode } from '../settings'
describe('código de configuración', () => {
  it('se exporta e importa con el mismo PIN y falla con otro', async () => {
    const s = { ...DEFAULT_SETTINGS, assemblyKey: 'aai-123', anthropicKey: 'sk-ant-xyz', autor: 'Pedro' }
    const code = await exportCode(s, '1234')
    expect(code.startsWith('VDO1.')).toBe(true)
    expect(code).not.toContain('sk-ant')
    expect((await importCode(code, '1234')).anthropicKey).toBe('sk-ant-xyz')
    await expect(importCode(code, '9999')).rejects.toThrow('PIN')
  })
})

import { keepSignatures, mapPhotoIds } from '../prompt'
import { segmentUtterances } from '../transcribe'
describe('añadir contenido a una visita terminada', () => {
  it('conserva las firmas al actualizar el acta, aunque el modelo omita al asistente', () => {
    const prev = { ...base, asistentes: [{ hablante: 'A', nombre: 'Juan', rol: 'Arq', empresa: null, firma: 'data:image/png;base64,AAA', firmadoEn: 1 }, { hablante: 'B', nombre: 'Ana', rol: 'JO', empresa: null, firma: 'data:x', firmadoEn: 2 }] }
    const upd = { ...base, asistentes: [{ hablante: '2A', nombre: 'juan ', rol: 'Arquitecto', empresa: null }] }
    const out = keepSignatures(upd, prev)
    expect(out.asistentes[0].firma).toBe('data:image/png;base64,AAA')
    expect(out.asistentes[0].rol).toBe('Arquitecto')
    expect(out.asistentes.map((a) => a.nombre)).toContain('Ana')
  })
  it('traduce ids de foto a referencias y vuelta', () => {
    const there = mapPhotoIds(base, new Map([['p1', 'F1']]))
    expect(there.secciones[0].fotos[0].id).toBe('F1')
    expect(mapPhotoIds(there, new Map([['F1', 'p1']])).secciones[0].fotos[0].id).toBe('p1')
  })
  it('las intervenciones del tramo añadido llevan su desfase y prefijo', () => {
    const out = segmentUtterances(1, 600000, true, [{ speaker: 'A', startMs: 1000, endMs: 2000, text: 'nuevo' }])
    expect(out[0]).toMatchObject({ speaker: '2A', startMs: 601000 })
  })
})

import { describe, expect, it } from 'vitest'
import { Packer } from 'docx'
import { buildDocx } from '../export/docx'
import { buildPdfDefinition } from '../export/pdf'
import { sampleInput } from './sample'

describe('exportación', () => {
  it('genera un .docx válido con las fotos', async () => {
    const blob = await buildDocx(await sampleInput())
    const buf = new Uint8Array(await blob.arrayBuffer())
    expect(buf[0]).toBe(0x50) // PK (zip)
    expect(buf.length).toBeGreaterThan(5000)
    expect(Packer).toBeTruthy()
  })
  it('la definición del PDF incluye todas las secciones y fotos', async () => {
    const def = buildPdfDefinition(await sampleInput())
    const json = JSON.stringify(def.content)
    expect(json).toContain('Estructura')
    expect((json.match(/data:image\/jpeg/g) || []).length).toBe(3)
  })
  it('el PDF no comparte objetos con el acta (pdfmake los modifica)', async () => {
    const inp = await sampleInput()
    const def = buildPdfDefinition(inp)
    const lists = JSON.stringify(def.content)
    expect(lists).toContain('Revisar evolución')
    const walk = (x: unknown): boolean =>
      x === inp.acta.pendientes || (typeof x === 'object' && x !== null && Object.values(x).some(walk))
    expect(walk(def.content)).toBe(false)
  })
})

describe('parte diario', () => {
  it('usa los títulos del parte y añade meteorología y materiales', async () => {
    const inp = await sampleInput()
    inp.acta = { ...inp.acta, tipo: 'parte', meteorologia: 'Soleado, 14 ºC', medios: ['Grúa torre', '20 sacos de mortero'] }
    const json = JSON.stringify(buildPdfDefinition(inp).content)
    expect(json).toContain('PARTE DIARIO DE OBRA')
    expect(json).toContain('PERSONAL EN OBRA')
    expect(json).toContain('Soleado')
    expect(json).toContain('20 sacos de mortero')
    expect(json).not.toContain('ACTA DE VISITA')
  })
})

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
})

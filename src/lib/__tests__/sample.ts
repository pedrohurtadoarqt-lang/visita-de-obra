import { readFileSync } from 'node:fs'
import type { ExportInput } from '../export/common'
import type { Acta } from '../types'

export const sampleActa: Acta = {
  obra: { nombre: 'Vivienda unifamiliar Calle Mayor 14', ubicacion: 'Calle Mayor 14, Toledo', fecha: '11/12/2026', numeroVisita: '7', promotor: 'Familia García' },
  asistentes: [
    { hablante: 'A', nombre: 'Pedro Hurtado', rol: 'Dirección de Obra (Arquitecto)', empresa: 'Estudio PH' },
    { hablante: 'B', nombre: 'Juan Martín', rol: 'Jefe de obra', empresa: 'Construcciones Martín S.L.' },
    { hablante: null, nombre: 'Luis Gómez', rol: 'Encargado', empresa: 'Construcciones Martín S.L.' },
  ],
  resumen:
    'Se revisa el estado de la estructura de planta primera y el inicio de las instalaciones de fontanería. Se detecta una fisura en el forjado que requiere estudio, y se dan instrucciones sobre el replanteo de tabiquería.',
  secciones: [
    {
      titulo: 'Estructura – forjado de planta primera',
      contenido:
        'Se observa una fisura en la cara inferior del forjado, en el vano entre los pilares P4 y P5.\nLa Dirección de Obra solicita que se marque y se mida su abertura durante dos semanas antes de decidir la reparación.',
      fotos: [
        { id: 'p1', pie: 'Fisura en cara inferior del forjado entre P4 y P5.' },
        { id: 'p2', pie: 'Detalle del testigo de yeso colocado.' },
      ],
    },
    {
      titulo: 'Instalación de fontanería',
      contenido: 'Se han iniciado los trazados de agua fría y caliente en los baños de planta primera. Se recuerda aislar las tuberías de agua caliente.',
      fotos: [{ id: 'p3', pie: 'Trazado de tuberías en baño principal.' }],
    },
  ],
  acuerdos: [
    { descripcion: 'Colocar testigos en la fisura y registrar su evolución semanalmente.', responsable: 'Juan Martín', plazo: '2 semanas' },
    { descripcion: 'Enviar detalle de aislamiento de tuberías.', responsable: 'Pedro Hurtado', plazo: '18/12/2026' },
  ],
  pendientes: ['Revisar evolución de la fisura.', 'Comprobar replanteo de tabiquería de planta primera.'],
  proximaVisita: '18/12/2026 a las 10:00',
}

export async function sampleInput(): Promise<ExportInput> {
  const jpg = new Uint8Array(readFileSync(new URL('./photo.jpg', import.meta.url)))
  const photos = new Map(['p1', 'p2', 'p3'].map((id) => [id, { id, data: jpg, width: 1200, height: 900 }]))
  return { acta: sampleActa, photos, empresa: 'Estudio PH Arquitectura', autor: 'Pedro Hurtado, arquitecto' }
}

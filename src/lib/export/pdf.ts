import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces'
import { COLOR, datosRows, fitBox, pairs, paragraphs, titleOf, type ExportInput } from './common'
import { labelsOf } from '../labels'

const c = (hex: string) => '#' + hex

function toDataUrl(data: Uint8Array) {
  let bin = ''
  const step = 0x8000
  for (let i = 0; i < data.length; i += step) bin += String.fromCharCode(...data.subarray(i, i + step))
  return 'data:image/jpeg;base64,' + btoa(bin)
}

function h(text: string): Content {
  return {
    stack: [
      { text: text.toUpperCase(), style: 'h1' },
      { canvas: [{ type: 'line', x1: 0, y1: 2, x2: 515, y2: 2, lineWidth: 1.2, lineColor: c(COLOR.accent) }] },
    ],
    margin: [0, 16, 0, 8],
  }
}

const tableLayout = {
  hLineColor: () => '#D1D5DB',
  vLineColor: () => '#D1D5DB',
  hLineWidth: () => 0.6,
  vLineWidth: () => 0.6,
  paddingTop: () => 4,
  paddingBottom: () => 4,
  paddingLeft: () => 6,
  paddingRight: () => 6,
}

export function buildPdfDefinition(input: ExportInput): TDocumentDefinitions {
  // pdfmake modifica los objetos que recibe (p. ej. las listas): se trabaja sobre una copia
  // para no estropear el acta guardada.
  const acta = structuredClone(input.acta)
  const { photos, empresa, autor } = input
  const L = labelsOf(acta)
  const content: Content[] = []

  content.push({ text: titleOf(acta), style: 'title' })
  content.push({
    table: {
      widths: [130, '*'],
      body: datosRows(acta).map(([k, v]) => [
        { text: k, bold: true, fillColor: c(COLOR.light) },
        { text: v },
      ]),
    },
    layout: tableLayout,
  })

  content.push(h(L.asistentes))
  content.push({
    table: {
      headerRows: 1,
      widths: ['34%', '36%', '30%'],
      body: [
        ['Nombre', acta.tipo === 'parte' ? 'Oficio / puesto' : 'Rol', 'Empresa'].map((t) => ({ text: t, bold: true, fillColor: c(COLOR.light) })),
        ...acta.asistentes.map((a) => [a.nombre, a.rol, a.empresa ?? '']),
      ],
    },
    layout: tableLayout,
  })

  if (acta.resumen.trim()) {
    content.push(h('Resumen'))
    content.push({ text: acta.resumen, style: 'body' })
  }

  content.push(h(L.secciones))
  acta.secciones.forEach((s, i) => {
    content.push({ text: `${i + 1}. ${s.titulo}`, style: 'h2' })
    for (const para of paragraphs(s.contenido)) content.push({ text: para, style: 'body' })
    const fotos = s.fotos.filter((f) => photos.has(f.id))
    for (const row of pairs(fotos)) {
      content.push({
        columns: [0, 1].map((k) => {
          const f = row[k]
          if (!f) return { text: '', width: '*' }
          const ph = photos.get(f.id)!
          const box = fitBox(ph.width, ph.height, 245, 190)
          return {
            width: '*',
            stack: [
              { image: toDataUrl(ph.data), width: box.width, height: box.height, alignment: 'center' },
              { text: f.pie, style: 'caption' },
            ],
          }
        }),
        columnGap: 14,
        margin: [0, 6, 0, 8],
        unbreakable: true,
      } as Content)
    }
  })

  if (acta.medios?.length) {
    content.push(h('Maquinaria y materiales'))
    content.push({ ul: [...acta.medios], style: 'body' })
  }

  if (acta.acuerdos.length) {
    content.push(h(L.acuerdos))
    content.push({
      table: {
        headerRows: 1,
        widths: ['60%', '22%', '18%'],
        body: [
          ['Descripción', 'Responsable', 'Plazo'].map((t) => ({ text: t, bold: true, fillColor: c(COLOR.light) })),
          ...acta.acuerdos.map((a) => [a.descripcion, a.responsable ?? '', a.plazo ?? '']),
        ],
      },
      layout: tableLayout,
    })
  }

  if (acta.pendientes.length) {
    content.push(h(L.pendientes))
    content.push({ ul: acta.pendientes, style: 'body' })
  }

  if (acta.proximaVisita) {
    content.push(h(L.proxima))
    content.push({ text: acta.proximaVisita, style: 'body' })
  }

  content.push(h(L.firmas))
  if (acta.asistentes.length) {
    const box = (a: (typeof acta.asistentes)[number]): Content => ({
      unbreakable: true,
      margin: [0, 0, 0, 10],
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                { text: a.nombre, bold: true },
                { text: [a.rol, a.empresa].filter(Boolean).join(' · '), fontSize: 8.5, color: c(COLOR.grey) },
                a.firma
                  ? { image: a.firma, fit: [220, 60], alignment: 'center', margin: [0, 6, 0, 2] }
                  : { text: ' ', margin: [0, 30, 0, 30] },
                {
                  text: a.firma && a.firmadoEn ? `Firmado el ${new Date(a.firmadoEn).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}` : 'Fdo.:',
                  fontSize: 7.5,
                  color: c(COLOR.grey),
                },
              ],
            },
          ],
        ],
      },
      layout: tableLayout,
    })
    content.push({
      columns: [
        { width: '*', stack: acta.asistentes.filter((_, i) => i % 2 === 0).map(box) },
        { width: '*', stack: acta.asistentes.filter((_, i) => i % 2 === 1).map(box) },
      ],
      columnGap: 14,
    })
  }
  if (autor) content.push({ text: `Redactado por: ${autor}`, fontSize: 8.5, color: c(COLOR.grey), margin: [0, 6, 0, 0] })

  return {
    pageSize: 'A4',
    pageMargins: [40, input.logo ? 72 : 60, 40, 50],
    info: { title: titleOf(acta), author: autor || 'Visita de Obra' },
    header: () => ({
      margin: [40, 24, 40, 0],
      stack: [
        {
          columns: [
            ...(input.logo
              ? [{ image: input.logo.dataUrl, ...fitBox(input.logo.width, input.logo.height, 110, 26), width: fitBox(input.logo.width, input.logo.height, 110, 26).width }]
              : []),
            {
              text: empresa || (input.logo ? '' : L.doc),
              bold: true,
              fontSize: 9,
              color: c(COLOR.dark),
              margin: input.logo ? [8, 8, 0, 0] : [0, 0, 0, 0],
              width: '*',
            },
            { text: acta.obra.nombre || '', alignment: 'right', fontSize: 9, color: c(COLOR.grey), width: 'auto', margin: input.logo ? [0, 8, 0, 0] : [0, 0, 0, 0] },
          ],
          columnGap: 4,
        },
        { canvas: [{ type: 'line', x1: 0, y1: 4, x2: 515, y2: 4, lineWidth: 0.8, lineColor: c(COLOR.accent) }] },
      ],
    }) as Content,
    footer: (page: number, pages: number) => ({
      text: `Página ${page} de ${pages}`,
      alignment: 'right',
      fontSize: 8,
      color: c(COLOR.grey),
      margin: [40, 16, 40, 0],
    }),
    content,
    defaultStyle: { fontSize: 10, lineHeight: 1.25, color: '#1F2937' },
    styles: {
      title: { fontSize: 17, bold: true, alignment: 'center', margin: [0, 0, 0, 14], color: c(COLOR.dark) },
      h1: { fontSize: 11.5, bold: true, color: c(COLOR.dark) },
      h2: { fontSize: 11, bold: true, color: c(COLOR.accent), margin: [0, 10, 0, 4] },
      body: { fontSize: 10, alignment: 'justify', margin: [0, 0, 0, 6] },
      caption: { fontSize: 8.5, italics: true, color: c(COLOR.grey), alignment: 'center', margin: [0, 4, 0, 0] },
    },
  }
}

export async function buildPdf(input: ExportInput): Promise<Blob> {
  const pdfMake = (await import('pdfmake/build/pdfmake')).default as unknown as {
    addVirtualFileSystem: (v: unknown) => void
    createPdf: (d: TDocumentDefinitions) => { getBlob: () => Promise<Blob> }
  }
  const vfsMod = (await import('pdfmake/build/vfs_fonts')) as unknown as { default?: unknown }
  pdfMake.addVirtualFileSystem(vfsMod.default ?? vfsMod)
  return pdfMake.createPdf(buildPdfDefinition(input)).getBlob()
}

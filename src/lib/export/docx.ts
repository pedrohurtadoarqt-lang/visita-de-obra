import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  HeadingLevel,
} from 'docx'
import { COLOR, datosRows, fitBox, pairs, paragraphs, titleOf, type ExportInput } from './common'
import { labelsOf } from '../labels'

const FONT = 'Calibri'

/** Lee un PNG en data URL y obtiene sus bytes y tamaño (cabecera IHDR). */
function dataUrlBytes(url: string) {
  const bin = atob(url.split(',')[1] ?? '')
  const data = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
  const dv = new DataView(data.buffer)
  const width = data.length > 24 ? dv.getUint32(16) : 300
  const height = data.length > 24 ? dv.getUint32(20) : 100
  return { data, width, height }
}
const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const thin = { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' }
const allThin = { top: thin, bottom: thin, left: thin, right: thin }
const allNone = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }

function h(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 320, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: COLOR.accent, space: 2 } },
    children: [new TextRun({ text: text.toUpperCase(), bold: true, size: 24, color: COLOR.dark, font: FONT })],
  })
}

function h2(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 80 },
    keepNext: true,
    children: [new TextRun({ text, bold: true, size: 22, color: COLOR.accent, font: FONT })],
  })
}

function p(text: string, opts: { italic?: boolean; color?: string } = {}) {
  return new Paragraph({
    spacing: { after: 100, line: 276 },
    alignment: AlignmentType.JUSTIFIED,
    children: [new TextRun({ text, size: 21, font: FONT, italics: opts.italic, color: opts.color })],
  })
}

function cell(text: string, o: { bold?: boolean; fill?: string; width?: number } = {}) {
  return new TableCell({
    borders: allThin,
    width: o.width ? { size: o.width, type: WidthType.PERCENTAGE } : undefined,
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ children: [new TextRun({ text, bold: o.bold, size: 20, font: FONT })] })],
  })
}

function table(header: string[] | null, rows: string[][], widths: number[]) {
  const trs: TableRow[] = []
  if (header) {
    trs.push(
      new TableRow({
        tableHeader: true,
        children: header.map((t, i) => cell(t, { bold: true, fill: COLOR.light, width: widths[i] })),
      }),
    )
  }
  for (const r of rows) {
    trs.push(new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, { width: widths[i], bold: !header && i === 0, fill: !header && i === 0 ? COLOR.light : undefined })) }))
  }
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: trs })
}

export async function buildDocx(input: ExportInput): Promise<Blob> {
  const { acta, photos, empresa, autor } = input
  const L = labelsOf(acta)
  const children: (Paragraph | Table)[] = []

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [new TextRun({ text: titleOf(acta), bold: true, size: 32, color: COLOR.dark, font: FONT })],
    }),
  )
  children.push(table(null, datosRows(acta), [28, 72]))

  children.push(h(L.asistentes))
  children.push(
    table(
      ['Nombre', acta.tipo === 'parte' ? 'Oficio / puesto' : 'Rol', 'Empresa'],
      acta.asistentes.map((a) => [a.nombre, a.rol, a.empresa ?? '']),
      [34, 36, 30],
    ),
  )

  if (acta.resumen.trim()) {
    children.push(h('Resumen'))
    children.push(p(acta.resumen))
  }

  children.push(h(L.secciones))
  acta.secciones.forEach((s, i) => {
    children.push(h2(`${i + 1}. ${s.titulo}`))
    for (const para of paragraphs(s.contenido)) children.push(p(para))
    const fotos = s.fotos.filter((f) => photos.has(f.id))
    for (const row of pairs(fotos)) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              cantSplit: true,
              children: [0, 1].map((k) => {
                const f = row[k]
                if (!f) return new TableCell({ borders: allNone, width: { size: 50, type: WidthType.PERCENTAGE }, children: [new Paragraph('')] })
                const ph = photos.get(f.id)!
                const box = fitBox(ph.width, ph.height, 300, 240)
                return new TableCell({
                  borders: allNone,
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  margins: { top: 80, bottom: 80, left: 60, right: 60 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new ImageRun({ type: 'jpg', data: ph.data, transformation: box })],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 60 },
                      children: [new TextRun({ text: f.pie, italics: true, size: 18, color: COLOR.grey, font: FONT })],
                    }),
                  ],
                })
              }),
            }),
          ],
        }),
      )
    }
  })

  if (acta.medios?.length) {
    children.push(h('Maquinaria y materiales'))
    for (const t of acta.medios) {
      children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: t, size: 21, font: FONT })] }))
    }
  }

  if (acta.acuerdos.length) {
    children.push(h(L.acuerdos))
    children.push(
      table(
        ['Descripción', 'Responsable', 'Plazo'],
        acta.acuerdos.map((a) => [a.descripcion, a.responsable ?? '', a.plazo ?? '']),
        [60, 22, 18],
      ),
    )
  }

  if (acta.pendientes.length) {
    children.push(h(L.pendientes))
    for (const t of acta.pendientes) {
      children.push(
        new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: t, size: 21, font: FONT })] }),
      )
    }
  }

  if (acta.proximaVisita) {
    children.push(h(L.proxima))
    children.push(p(acta.proximaVisita))
  }

  children.push(h(L.firmas))
  const sigCell = (a: ExportInput['acta']['asistentes'][number] | undefined) => {
    if (!a) return new TableCell({ borders: allNone, width: { size: 50, type: WidthType.PERCENTAGE }, children: [new Paragraph('')] })
    const sig = a.firma ? dataUrlBytes(a.firma) : null
    return new TableCell({
      borders: allThin,
      width: { size: 50, type: WidthType.PERCENTAGE },
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
      children: [
        new Paragraph({ children: [new TextRun({ text: a.nombre, bold: true, size: 20, font: FONT })] }),
        new Paragraph({ children: [new TextRun({ text: [a.rol, a.empresa].filter(Boolean).join(' · '), size: 16, color: COLOR.grey, font: FONT })] }),
        sig
          ? new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 80, after: 40 },
              children: [new ImageRun({ type: 'png', data: sig.data, transformation: fitBox(sig.width, sig.height, 220, 60) })],
            })
          : new Paragraph({ spacing: { before: 700 }, children: [] }),
        new Paragraph({
          children: [
            new TextRun({
              text: a.firma && a.firmadoEn ? `Firmado el ${new Date(a.firmadoEn).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}` : 'Fdo.:',
              size: 14,
              color: COLOR.grey,
              font: FONT,
            }),
          ],
        }),
      ],
    })
  }
  if (acta.asistentes.length) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: pairs(acta.asistentes).map((row) => new TableRow({ cantSplit: true, children: [sigCell(row[0]), sigCell(row[1])] })),
      }),
    )
  }
  if (autor) children.push(new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: `Redactado por: ${autor}`, size: 17, color: COLOR.grey, font: FONT })] }))

  const doc = new Document({
    creator: autor || 'Visita de Obra',
    title: titleOf(acta),
    styles: { default: { document: { run: { font: FONT } } } },
    sections: [
      {
        properties: { page: { margin: { top: 1300, bottom: 1100, left: 1134, right: 1134 } } },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR.accent, space: 4 } },
                tabStops: [{ type: 'right', position: 9638 }],
                children: [
                  ...(input.logo
                    ? [
                        new ImageRun({ type: 'png', data: input.logo.data, transformation: fitBox(input.logo.width, input.logo.height, 160, 40) }),
                        new TextRun({ text: '  ' }),
                      ]
                    : []),
                  new TextRun({ text: empresa || (input.logo ? '' : L.doc), bold: true, size: 18, color: COLOR.dark, font: FONT }),
                  new TextRun({ text: `\t${acta.obra.nombre || ''}`, size: 18, color: COLOR.grey, font: FONT }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES], size: 16, color: COLOR.grey, font: FONT }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  })
  return Packer.toBlob(doc)
}

import type { Acta, DocKind } from './types'

export interface Labels {
  doc: string
  titulo: string
  asistentes: string
  secciones: string
  acuerdos: string
  pendientes: string
  proxima: string
  firmas: string
  fichero: string
}

export const LABELS: Record<DocKind, Labels> = {
  acta: {
    doc: 'Acta de visita',
    titulo: 'ACTA DE VISITA DE OBRA',
    asistentes: 'Asistentes',
    secciones: 'Desarrollo de la visita',
    acuerdos: 'Acuerdos e instrucciones',
    pendientes: 'Temas pendientes',
    proxima: 'Próxima visita',
    firmas: 'Firmas',
    fichero: 'Acta',
  },
  parte: {
    doc: 'Parte diario',
    titulo: 'PARTE DIARIO DE OBRA',
    asistentes: 'Personal en obra',
    secciones: 'Trabajos realizados',
    acuerdos: 'Incidencias',
    pendientes: 'Previsión para el día siguiente',
    proxima: 'Observaciones',
    firmas: 'Firma',
    fichero: 'Parte',
  },
}

export function labelsOf(a: Pick<Acta, 'tipo'> | undefined | null): Labels {
  return LABELS[a?.tipo ?? 'acta']
}

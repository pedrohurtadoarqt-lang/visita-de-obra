export type VisitStatus =
  | 'recording' // grabación en curso (o interrumpida sin cerrar)
  | 'pending' // grabada, esperando conexión / claves para procesar
  | 'transcribing'
  | 'drafting'
  | 'ready'
  | 'error'

export interface Segment {
  /** Índice del tramo de audio (se crea uno nuevo si el sistema corta la grabación). */
  index: number
  /** Inicio del tramo en el tiempo de la visita (ms). */
  offsetMs: number
  durationMs: number
  mimeType: string
  /** Id del trabajo en AssemblyAI, para reanudar tras cerrar la app. */
  transcriptId?: string
  /** true cuando sus intervenciones ya están en visit.utterances. */
  done?: boolean
}

export interface Utterance {
  speaker: string
  startMs: number
  endMs: number
  text: string
}

export type DocKind = 'acta' | 'parte'

export interface Visit {
  id: string
  /** Acta de visita (por defecto) o parte diario de obra. */
  kind?: DocKind
  createdAt: number
  status: VisitStatus
  durationMs: number
  segments: Segment[]
  error?: string
  utterances?: Utterance[]
  acta?: Acta
  /** Contenido añadido tras terminar: el acta existente se actualiza con lo grabado desde sinceMs. */
  addendum?: { sinceMs: number }
  updatedAt: number
}

export interface PhotoRecord {
  id: string
  visitId: string
  /** Momento de la foto en el tiempo de la grabación (ms). */
  tMs: number
  takenAt: number
  blob: Blob
  width: number
  height: number
}

export interface AudioChunk {
  visitId: string
  segment: number
  seq: number
  blob: Blob
}

export interface Asistente {
  hablante: string | null
  nombre: string
  rol: string
  empresa: string | null
  /** Firma manuscrita (PNG data URL) y momento en que se firmó. */
  firma?: string
  firmadoEn?: number
}

export interface FotoActa {
  id: string
  pie: string
}

export interface SeccionActa {
  titulo: string
  contenido: string
  fotos: FotoActa[]
}

export interface Acuerdo {
  descripcion: string
  responsable: string | null
  plazo: string | null
}

export interface Acta {
  obra: {
    nombre: string
    ubicacion: string
    fecha: string
    numeroVisita: string | null
    promotor: string | null
  }
  asistentes: Asistente[]
  resumen: string
  secciones: SeccionActa[]
  acuerdos: Acuerdo[]
  pendientes: string[]
  proximaVisita: string | null
  /** Solo en partes diarios. */
  tipo?: DocKind
  meteorologia?: string | null
  medios?: string[]
}

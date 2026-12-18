import { z } from 'zod'
import type { Acta, Utterance } from './types'
import { fmtTime } from './time'

export const ActaSchema = z.object({
  obra: z.object({
    nombre: z.string().describe('Nombre o denominación de la obra. Cadena vacía si no se menciona.'),
    ubicacion: z.string().describe('Dirección o ubicación. Cadena vacía si no se menciona.'),
    fecha: z.string().describe('Fecha de la visita en formato DD/MM/AAAA.'),
    numeroVisita: z.string().nullable().describe('Número de visita si se menciona; si no, null.'),
    promotor: z.string().nullable().describe('Promotor/propiedad si se menciona; si no, null.'),
  }),
  asistentes: z.array(
    z.object({
      hablante: z.string().nullable().describe('Etiqueta del hablante en la transcripción (A, B, 1A…) o null si no habla.'),
      nombre: z.string(),
      rol: z.string().describe('Rol en la obra: Dirección de Obra, Dirección de Ejecución, Constructora, Jefe de obra, Promotor, Coordinador de Seguridad y Salud, Subcontrata…'),
      empresa: z.string().nullable(),
    }),
  ),
  resumen: z.string().describe('Resumen ejecutivo de la visita en 2-4 frases.'),
  secciones: z.array(
    z.object({
      titulo: z.string(),
      contenido: z.string().describe('Redacción técnica de lo tratado. Párrafos separados por saltos de línea.'),
      fotos: z.array(z.object({ id: z.string().describe('Id de la foto, p. ej. F3'), pie: z.string() })),
    }),
  ),
  acuerdos: z.array(
    z.object({
      descripcion: z.string(),
      responsable: z.string().nullable(),
      plazo: z.string().nullable(),
    }),
  ),
  pendientes: z.array(z.string()),
  proximaVisita: z.string().nullable().describe('Fecha u observación sobre la próxima visita si se menciona.'),
})

export const ParteSchema = ActaSchema.extend({
  meteorologia: z.string().nullable().describe('Condiciones meteorológicas si se mencionan; si no, null.'),
  medios: z.array(z.string()).describe('Maquinaria, medios auxiliares y materiales recibidos o empleados.'),
})

export const PARTE_PROMPT = `Eres un jefe de obra experto en España. Redactas el PARTE DIARIO DE OBRA a partir de lo que un operario, encargado o jefe de obra dicta al final o durante la jornada, y de las fotos que hace.

Recibirás la transcripción con marcas de tiempo y etiquetas de hablante, y las fotos con su id (F1, F2…), su instante y lo que se decía en ese momento.

Rellena el parte usando estos campos del formato:
- obra: nombre, ubicación y fecha (si no se dice la fecha, usa la de grabación). numeroVisita y promotor: null salvo que se mencionen.
- asistentes: el PERSONAL EN OBRA ese día (nombre si se dice, rol = oficio o puesto, empresa/subcontrata). Si solo se dice un número ("tres oficiales de Pérez"), crea una entrada con nombre descriptivo ("3 oficiales") y rol y empresa. Quien dicta va con su etiqueta de hablante.
- resumen: resumen de la jornada en 2-3 frases.
- secciones: TRABAJOS REALIZADOS agrupados por tajo, zona o partida, con lo ejecutado, avance y cómo ha ido. Coloca cada foto exactamente una vez en el tajo que se estaba comentando al hacerla, con un pie breve y técnico.
- acuerdos: INCIDENCIAS del día (retrasos, falta de material, averías, accidentes o casi accidentes, problemas de calidad, visitas recibidas, órdenes recibidas), con responsable y plazo si se dicen.
- pendientes: PREVISIÓN de trabajos para el día siguiente.
- proximaVisita: otras observaciones, o null.
- meteorologia: tiempo que ha hecho si se menciona, o null.
- medios: maquinaria, medios auxiliares y materiales recibidos o empleados.

Estilo: claro, conciso y profesional, en tercera persona. No inventes datos: lo que no se diga se deja vacío. Corrige errores evidentes de transcripción en términos de construcción. Escribe en español de España.`

export const SYSTEM_PROMPT = `Eres un redactor técnico experto en dirección de obra en España (arquitecto/arquitecto técnico). Redactas Actas de Visita de Obra profesionales a partir de la grabación transcrita de una visita y las fotos tomadas durante ella.

Recibirás:
- La transcripción con marcas de tiempo [hh:mm:ss] y etiquetas de hablante (A, B, C… o 1A, 2B… si la grabación tiene varios tramos; en ese caso, la misma persona puede tener etiquetas distintas en cada tramo: unifícalas por contexto).
- Las fotos, cada una con su id (F1, F2…), el instante de la grabación en que se tomó y lo que se estaba hablando en ese momento.

Cómo redactar el acta:
1. Datos generales: extrae del audio el nombre de la obra, la ubicación, la fecha, el número de visita y el promotor si se mencionan. No inventes nada: si un dato no se dice, deja cadena vacía (o null donde se permite). Si no se dice la fecha, usa la fecha de grabación que se te indica.
2. Asistentes: identifica quién es cada hablante por el contexto (presentaciones, cómo se dirigen unos a otros, de qué habla cada uno) y asígnale nombre, rol y empresa. Incluye también a las personas que se dicen presentes aunque no hablen (hablante null). Si no puedes identificar a un hablante, nómbralo "Hablante X" con rol "Por identificar".
3. Secciones: agrupa lo tratado por zonas, partidas o temas (p. ej. "Cimentación", "Estructura – forjado planta 2", "Instalación de fontanería", "Seguridad y salud"), siguiendo el orden del recorrido. Redacta en estilo de acta: formal, impersonal, en tercera persona y conciso. Recoge observaciones, estado de los trabajos, incidencias, defectos e instrucciones dadas. No transcribas literalmente, omite la charla irrelevante y corrige errores evidentes de transcripción en términos de construcción. En el texto usa los nombres o roles de las personas, nunca "Hablante A".
4. Fotos: cada foto debe aparecer exactamente una vez, en la sección cuyo tema se estaba tratando cuando se tomó. Para decidirlo, usa su marca de tiempo, la conversación de ese momento y lo que se ve en la imagen. Escribe para cada una un pie breve y técnico que describa lo que muestra en relación con lo comentado.
5. Acuerdos: recoge las decisiones e instrucciones concretas, con responsable y plazo cuando se mencionen.
6. Pendientes: temas que quedan abiertos o se revisarán en la próxima visita.

Escribe todo en español de España.`

export interface PhotoForPrompt {
  ref: string // F1, F2…
  tMs: number
}

export function transcriptText(utts: Utterance[]): string {
  return utts.map((u) => `[${fmtTime(u.startMs)}] Hablante ${u.speaker}: ${u.text}`).join('\n')
}

/** Conversación alrededor de una foto: desde 45 s antes hasta 20 s después. */
export function contextAround(utts: Utterance[], tMs: number, beforeMs = 45000, afterMs = 20000): string {
  const from = tMs - beforeMs
  const to = tMs + afterMs
  const near = utts.filter((u) => u.endMs >= from && u.startMs <= to)
  if (!near.length) {
    // Si nadie hablaba, tomamos la intervención más cercana.
    let best: Utterance | null = null
    for (const u of utts) {
      const d = Math.min(Math.abs(u.startMs - tMs), Math.abs(u.endMs - tMs))
      if (!best || d < Math.min(Math.abs(best.startMs - tMs), Math.abs(best.endMs - tMs))) best = u
    }
    return best ? `Hablante ${best.speaker}: ${best.text}` : '(sin conversación)'
  }
  return near.map((u) => `Hablante ${u.speaker}: ${u.text}`).join(' / ')
}

export function photoCaptionLine(p: PhotoForPrompt, utts: Utterance[]): string {
  return `Foto ${p.ref} — tomada en ${fmtTime(p.tMs)}. Conversación en ese momento: «${contextAround(utts, p.tMs)}»`
}

export function headerText(recordedAt: number, durationMs: number, nPhotos: number): string {
  const d = new Date(recordedAt)
  const fecha = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  return `Fecha de grabación: ${fecha}, inicio a las ${hora}. Duración: ${fmtTime(durationMs)}. Fotos: ${nPhotos}.`
}

/**
 * Garantiza que cada foto aparece exactamente una vez: elimina ids desconocidos o
 * repetidos y coloca las que falten en la sección con fotos más cercanas en el tiempo.
 */
export function normalizePhotos(acta: Acta, photos: { id: string; tMs: number }[]): Acta {
  const known = new Map(photos.map((p) => [p.id, p.tMs]))
  const seen = new Set<string>()
  const secciones = acta.secciones.map((s) => ({
    ...s,
    fotos: s.fotos.filter((f) => {
      if (!known.has(f.id) || seen.has(f.id)) return false
      seen.add(f.id)
      return true
    }),
  }))
  const missing = photos.filter((p) => !seen.has(p.id))
  for (const p of missing) {
    let bestIdx = -1
    let bestD = Infinity
    secciones.forEach((s, i) => {
      for (const f of s.fotos) {
        const d = Math.abs((known.get(f.id) ?? 0) - p.tMs)
        if (d < bestD) {
          bestD = d
          bestIdx = i
        }
      }
    })
    if (bestIdx < 0) {
      let rep = secciones.find((s) => s.titulo === 'Reportaje fotográfico')
      if (!rep) {
        rep = { titulo: 'Reportaje fotográfico', contenido: '', fotos: [] }
        secciones.push(rep)
      }
      rep.fotos.push({ id: p.id, pie: '' })
    } else {
      secciones[bestIdx].fotos.push({ id: p.id, pie: '' })
      secciones[bestIdx].fotos.sort((a, b) => (known.get(a.id) ?? 0) - (known.get(b.id) ?? 0))
    }
  }
  return { ...acta, secciones }
}

/** Sustituye un nombre por otro en todos los textos del acta (para corregir interlocutores). */
export function renameEverywhere(acta: Acta, from: string, to: string): Acta {
  if (!from.trim() || from === to) return acta
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(^|[^\\p{L}])${esc}(?=$|[^\\p{L}])`, 'gu')
  const r = (s: string) => s.replace(re, (_m, pre) => pre + to)
  const rn = (s: string | null) => (s == null ? s : r(s))
  return {
    ...acta,
    resumen: r(acta.resumen),
    secciones: acta.secciones.map((s) => ({
      ...s,
      titulo: r(s.titulo),
      contenido: r(s.contenido),
      fotos: s.fotos.map((f) => ({ ...f, pie: r(f.pie) })),
    })),
    acuerdos: acta.acuerdos.map((a) => ({ ...a, descripcion: r(a.descripcion), responsable: rn(a.responsable) })),
    pendientes: acta.pendientes.map(r),
  }
}

export const UPDATE_INSTRUCTIONS = `Esta visita ya tenía un acta redactada y revisada por el usuario. Después se ha grabado más contenido (se indica desde qué minuto) y quizá se han hecho más fotos.

Devuelve el acta COMPLETA actualizada con el mismo formato:
- Parte del ACTA ACTUAL y respeta los cambios que hizo el usuario (nombres, textos, pies de foto, fotos eliminadas). No elimines ni reescribas contenido existente salvo que lo nuevo lo corrija o lo complete.
- Integra lo nuevo en la sección que corresponda por tema, o crea secciones nuevas si son temas distintos. Añade los acuerdos y pendientes nuevos.
- Las fotos ya colocadas deben seguir donde están. Coloca cada foto nueva exactamente una vez.
- En la parte nueva, los hablantes pueden tener otras etiquetas: identifícalos por contexto con los asistentes ya conocidos.`

/** Sustituye ids de foto por referencias (o al revés) en las secciones del acta. */
export function mapPhotoIds(acta: Acta, map: Map<string, string>): Acta {
  return {
    ...acta,
    secciones: acta.secciones.map((s) => ({ ...s, fotos: s.fotos.map((f) => ({ ...f, id: map.get(f.id) ?? f.id })) })),
  }
}

/** Conserva las firmas ya hechas cuando el acta se regenera (se emparejan por nombre). */
export function keepSignatures(updated: Acta, previous: Acta): Acta {
  const norm = (x: string) => x.trim().toLowerCase()
  const sig = new Map(previous.asistentes.filter((a) => a.firma).map((a) => [norm(a.nombre), a]))
  const used = new Set<string>()
  const asistentes = updated.asistentes.map((a) => {
    const p = sig.get(norm(a.nombre))
    if (!p) return a
    used.add(norm(a.nombre))
    return { ...a, firma: p.firma, firmadoEn: p.firmadoEn }
  })
  // Un asistente que ya había firmado no se pierde aunque el modelo lo omita.
  for (const [k, p] of sig) if (!used.has(k)) asistentes.push(p)
  return { ...updated, asistentes }
}

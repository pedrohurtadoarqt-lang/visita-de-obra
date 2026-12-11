import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { AudioChunk, PhotoRecord, Visit } from './types'

interface VdoDB extends DBSchema {
  visits: { key: string; value: Visit }
  chunks: { key: [string, number, number]; value: AudioChunk; indexes: { byVisit: string } }
  photos: { key: string; value: PhotoRecord; indexes: { byVisit: string } }
  kv: { key: string; value: unknown }
}

let dbp: Promise<IDBPDatabase<VdoDB>> | null = null

export function db() {
  if (!dbp) {
    dbp = openDB<VdoDB>('visita-de-obra', 2, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore('visits', { keyPath: 'id' })
          const c = d.createObjectStore('chunks', { keyPath: ['visitId', 'segment', 'seq'] })
          c.createIndex('byVisit', 'visitId')
          const p = d.createObjectStore('photos', { keyPath: 'id' })
          p.createIndex('byVisit', 'visitId')
        }
        if (oldVersion < 2) d.createObjectStore('kv')
      },
    })
    // Pide almacenamiento persistente para que el navegador no borre grabaciones.
    navigator.storage?.persist?.().catch(() => {})
  }
  return dbp
}

export async function putVisit(v: Visit) {
  v.updatedAt = Date.now()
  await (await db()).put('visits', v)
}

export async function getVisit(id: string) {
  return (await db()).get('visits', id)
}

export async function updateVisit(id: string, patch: Partial<Visit>) {
  const v = await getVisit(id)
  if (!v) throw new Error('Visita no encontrada')
  const nv = { ...v, ...patch }
  await putVisit(nv)
  return nv
}

export async function listVisits() {
  const all = await (await db()).getAll('visits')
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export async function addChunk(c: AudioChunk) {
  await (await db()).put('chunks', c)
}

export async function getSegmentAudio(visitId: string, segment: number, mimeType: string) {
  const chunks = await (await db()).getAllFromIndex('chunks', 'byVisit', visitId)
  const parts = chunks
    .filter((c) => c.segment === segment)
    .sort((a, b) => a.seq - b.seq)
    .map((c) => c.blob)
  return new Blob(parts, { type: mimeType })
}

export async function countChunks(visitId: string) {
  return (await db()).countFromIndex('chunks', 'byVisit', visitId)
}

export async function addPhoto(p: PhotoRecord) {
  await (await db()).put('photos', p)
}

export async function listPhotos(visitId: string) {
  const ps = await (await db()).getAllFromIndex('photos', 'byVisit', visitId)
  return ps.sort((a, b) => a.tMs - b.tMs)
}

export async function deletePhoto(id: string) {
  await (await db()).delete('photos', id)
}

export async function deleteVisit(id: string) {
  const d = await db()
  const tx = d.transaction(['visits', 'chunks', 'photos'], 'readwrite')
  await tx.objectStore('visits').delete(id)
  for (const k of await tx.objectStore('chunks').index('byVisit').getAllKeys(id)) {
    await tx.objectStore('chunks').delete(k)
  }
  for (const k of await tx.objectStore('photos').index('byVisit').getAllKeys(id)) {
    await tx.objectStore('photos').delete(k)
  }
  await tx.done
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined
}

export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key)
}

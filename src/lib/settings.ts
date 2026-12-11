import { kvGet, kvSet } from './db'

export interface Settings {
  assemblyKey: string
  assemblyRegion: 'eu' | 'us'
  anthropicKey: string
  model: string
  empresa: string
  autor: string
  /** Logotipo como data URL PNG (máx. 500 px). */
  logo: string
}

const KEY = 'vdo-settings'

export const DEFAULT_SETTINGS: Settings = {
  assemblyKey: '',
  assemblyRegion: 'eu',
  anthropicKey: '',
  model: 'claude-opus-5-5',
  empresa: '',
  autor: '',
  logo: '',
}

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s))
  // Copia de seguridad en IndexedDB (más duradera que localStorage en algunos móviles).
  kvSet(KEY, s).catch(() => {})
}

/** Al arrancar: si localStorage se ha vaciado pero hay copia en IndexedDB, la recupera. */
export async function restoreSettings() {
  try {
    const local = localStorage.getItem(KEY)
    const backup = await kvGet<Settings>(KEY)
    if (!local && backup) localStorage.setItem(KEY, JSON.stringify(backup))
    else if (local && !backup) await kvSet(KEY, JSON.parse(local))
  } catch {
    /* sin IndexedDB: seguimos con localStorage */
  }
}

export function hasKeys(s: Settings = loadSettings()) {
  return Boolean(s.assemblyKey.trim() && s.anthropicKey.trim())
}

// ---- Código de configuración cifrado con PIN, para pasar los ajustes a otro dispositivo ----

const enc = new TextEncoder()
const dec = new TextDecoder()

async function deriveKey(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 250_000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

function b64(u: Uint8Array) {
  let s = ''
  u.forEach((b) => (s += String.fromCharCode(b)))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function exportCode(s: Settings, pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)))
  const key = await deriveKey(pin, salt)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(s))))
  const all = new Uint8Array(salt.length + iv.length + ct.length)
  all.set(salt, 0)
  all.set(iv, 16)
  all.set(ct, 28)
  return 'VDO1.' + b64(all)
}

export async function importCode(code: string, pin: string): Promise<Settings> {
  const raw = code.trim().replace(/^VDO1\./, '').replace(/\s+/g, '')
  const all = unb64(raw)
  const salt = all.slice(0, 16)
  const iv = all.slice(16, 28)
  const ct = all.slice(28)
  const key = await deriveKey(pin, salt)
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct)
    return { ...DEFAULT_SETTINGS, ...JSON.parse(dec.decode(pt)) }
  } catch {
    throw new Error('PIN incorrecto o código dañado.')
  }
}

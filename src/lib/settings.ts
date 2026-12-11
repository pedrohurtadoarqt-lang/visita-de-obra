export interface Settings {
  assemblyKey: string
  assemblyRegion: 'eu' | 'us'
  anthropicKey: string
  model: string
  empresa: string
  autor: string
}

const KEY = 'vdo-settings'

export const DEFAULT_SETTINGS: Settings = {
  assemblyKey: '',
  assemblyRegion: 'eu',
  anthropicKey: '',
  model: 'claude-opus-5-5',
  empresa: '',
  autor: '',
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
}

export function hasKeys(s: Settings = loadSettings()) {
  return Boolean(s.assemblyKey.trim() && s.anthropicKey.trim())
}

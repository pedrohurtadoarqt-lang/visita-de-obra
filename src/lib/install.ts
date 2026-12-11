interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
const subs = new Set<() => void>()

// Se registra al arrancar: Chrome/Android lanza el evento una sola vez.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as BeforeInstallPromptEvent
  subs.forEach((f) => f())
})
window.addEventListener('appinstalled', () => {
  deferred = null
  subs.forEach((f) => f())
})

export function onInstallChange(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

export function isInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function canPromptInstall() {
  return deferred !== null
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const d = deferred
  deferred = null
  await d.prompt()
  const { outcome } = await d.userChoice
  subs.forEach((f) => f())
  return outcome === 'accepted'
}

export type Platform = 'ios-safari' | 'ios-other' | 'android' | 'desktop'

export function platform(): Platform {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS|GSA/i.test(ua) ? 'ios-other' : 'ios-safari'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

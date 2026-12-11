let sentinel: WakeLockSentinel | null = null
let wanted = false

async function acquire() {
  try {
    if (wanted && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      sentinel = await navigator.wakeLock.request('screen')
    }
  } catch {
    /* sin soporte o denegado: no es crítico */
  }
}

function onVisibility() {
  if (document.visibilityState === 'visible' && wanted && !sentinel) acquire()
}

export async function keepScreenOn() {
  wanted = true
  document.addEventListener('visibilitychange', onVisibility)
  await acquire()
  sentinel?.addEventListener('release', () => (sentinel = null))
}

export async function releaseScreen() {
  wanted = false
  document.removeEventListener('visibilitychange', onVisibility)
  await sentinel?.release().catch(() => {})
  sentinel = null
}

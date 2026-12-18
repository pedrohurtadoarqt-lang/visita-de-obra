// Mantiene la pantalla encendida mientras alguien lo pida (grabación, procesado…).
// Lleva la cuenta de peticiones para que una parte no apague el bloqueo de otra.
let sentinel: WakeLockSentinel | null = null
let holders = 0

async function acquire() {
  try {
    if (holders > 0 && !sentinel && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      sentinel = await navigator.wakeLock.request('screen')
      sentinel.addEventListener('release', () => (sentinel = null))
    }
  } catch {
    /* sin soporte o denegado: no es crítico */
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') acquire()
})

export async function keepScreenOn() {
  holders++
  await acquire()
}

export async function releaseScreen() {
  holders = Math.max(0, holders - 1)
  if (holders === 0) {
    await sentinel?.release().catch(() => {})
    sentinel = null
  }
}

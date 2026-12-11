import { useEffect, useState } from 'react'
import { canPromptInstall, isInstalled, onInstallChange, platform, promptInstall } from '../lib/install'

export function InstallButton() {
  const [, force] = useState(0)
  const [help, setHelp] = useState(false)
  useEffect(() => onInstallChange(() => force((n) => n + 1)), [])

  if (isInstalled()) return null

  async function click() {
    if (canPromptInstall()) {
      await promptInstall()
    } else {
      setHelp(true)
    }
  }

  const p = platform()

  return (
    <>
      <div className="px-4 pt-4">
        <button
          onClick={click}
          className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-gray-900 bg-white text-xl font-bold text-gray-900 active:bg-gray-100"
        >
          <span className="text-2xl">⬇︎</span> Instalar en este dispositivo
        </button>
      </div>
      {help && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={() => setHelp(false)}>
          <div className="safe-bottom w-full rounded-t-3xl bg-white p-6 text-gray-900" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-4 text-2xl font-bold">Instalar la app</h2>
            {p === 'ios-safari' && (
              <ol className="list-decimal space-y-3 pl-6 text-lg">
                <li>
                  Toca el botón <b>Compartir</b> <span className="inline-block rounded border px-1.5">⬆︎</span> en la barra de Safari (abajo, o arriba en iPad).
                </li>
                <li>
                  Desliza y elige <b>«Añadir a pantalla de inicio»</b>.
                </li>
                <li>
                  Toca <b>Añadir</b>. La app aparecerá con su icono naranja.
                </li>
              </ol>
            )}
            {p === 'ios-other' && (
              <p className="text-lg">
                En iPhone solo se puede instalar desde <b>Safari</b>. Copia este enlace y ábrelo en Safari:
                <br />
                <span className="mt-2 block break-all rounded-lg bg-gray-100 p-2 text-base">{location.href}</span>
                Después toca Compartir ⬆︎ → <b>«Añadir a pantalla de inicio»</b>.
              </p>
            )}
            {p === 'android' && (
              <ol className="list-decimal space-y-3 pl-6 text-lg">
                <li>
                  Abre el menú <b>⋮</b> de Chrome (arriba a la derecha).
                </li>
                <li>
                  Toca <b>«Instalar aplicación»</b> o <b>«Añadir a pantalla de inicio»</b>.
                </li>
              </ol>
            )}
            {p === 'desktop' && (
              <p className="text-lg">
                Esta app está pensada para el móvil. Abre <b className="break-all">{location.href}</b> en tu teléfono y pulsa este mismo botón. En el ordenador, con Chrome o Edge, puedes instalarla desde el icono ⊕ de la barra de direcciones.
              </p>
            )}
            <button onClick={() => setHelp(false)} className="mt-6 h-14 w-full rounded-2xl bg-amber-500 text-xl font-bold">
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  )
}

import { useState } from 'react'
import Anthropic from '@anthropic-ai/sdk'
import { Card, Field, TextInput, TopBar } from '../components/ui'
import { exportCode, importCode, loadSettings, saveSettings, type Settings as S } from '../lib/settings'
import { processPending } from '../lib/process'

export function Settings({ onBack }: { onBack: () => void }) {
  const [s, setS] = useState<S>(loadSettings())
  const [show, setShow] = useState(false)
  const [test, setTest] = useState<string>('')
  const [pin, setPin] = useState('')
  const [code, setCode] = useState('')
  const [transferMsg, setTransferMsg] = useState('')

  async function onLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!/^image\//.test(f.type) && !/\.(png|jpe?g|svg|webp|gif|bmp|heic)$/i.test(f.name)) {
      alert('El logotipo debe ser una imagen (PNG, JPG, SVG…).')
      return
    }
    // Se carga con <img> para admitir también SVG.
    const url = URL.createObjectURL(f)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const w0 = img.naturalWidth || 500
      const h0 = img.naturalHeight || 200
      const scale = Math.min(500 / w0, 500 / h0, w0 > 500 || h0 > 500 ? 1 : 500 / Math.max(w0, h0))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(w0 * scale))
      c.height = Math.max(1, Math.round(h0 * scale))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      set('logo', c.toDataURL('image/png'))
    } catch {
      alert('No se ha podido leer esa imagen. Prueba con un PNG o JPG.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  async function makeCode() {
    if (pin.length < 4) return setTransferMsg('Elige un PIN de al menos 4 cifras.')
    const c = await exportCode(s, pin)
    setCode(c)
    try {
      await navigator.clipboard.writeText(c)
      setTransferMsg('Código copiado. Envíatelo (correo, WhatsApp…) y pégalo en el otro dispositivo con el mismo PIN.')
    } catch {
      setTransferMsg('Copia el código de abajo y pégalo en el otro dispositivo con el mismo PIN.')
    }
  }

  async function useCode() {
    try {
      const imported = await importCode(code, pin)
      setS(imported)
      saveSettings(imported)
      setTransferMsg('✅ Configuración importada y guardada en este dispositivo.')
    } catch (e) {
      setTransferMsg('❌ ' + (e as Error).message)
    }
  }
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((o) => ({ ...o, [k]: v }))

  function save() {
    saveSettings(s)
    processPending()
    onBack()
  }

  async function testKeys() {
    setTest('Probando…')
    const out: string[] = []
    try {
      const base = s.assemblyRegion === 'eu' ? 'https://api.eu.assemblyai.com' : 'https://api.assemblyai.com'
      const r = await fetch(`${base}/v2/transcript?limit=1`, { headers: { authorization: s.assemblyKey.trim() } })
      out.push(r.ok ? '✅ AssemblyAI correcto' : `❌ AssemblyAI: error ${r.status}${r.status === 401 ? ' (clave no válida)' : ''}`)
    } catch (e) {
      out.push(`❌ AssemblyAI: no se pudo conectar (${(e as Error).message})`)
    }
    try {
      const c = new Anthropic({ apiKey: s.anthropicKey.trim(), dangerouslyAllowBrowser: true })
      await c.models.retrieve(s.model || 'claude-opus-5-5')
      out.push('✅ Anthropic (Claude) correcto')
    } catch (e) {
      out.push(`❌ Anthropic: ${e instanceof Anthropic.AuthenticationError ? 'clave no válida' : (e as Error).message}`)
    }
    setTest(out.join('\n'))
  }

  return (
    <div className="min-h-full bg-gray-100">
      <TopBar title="Ajustes" onBack={onBack} />
      <div className="space-y-4 p-4 pb-32">
        <Card title="Claves de IA">
          <p className="text-sm text-gray-600">
            Se guardan solo en este dispositivo. Las llamadas van directamente de tu móvil a AssemblyAI (transcripción) y a
            Anthropic (redacción del acta).
          </p>
          <Field label="Clave de AssemblyAI">
            <TextInput type={show ? 'text' : 'password'} autoComplete="off" value={s.assemblyKey} onChange={(e) => set('assemblyKey', e.target.value)} />
          </Field>
          <p className="text-sm text-gray-500">
            Consíguela en <a className="text-amber-700 underline" href="https://www.assemblyai.com/dashboard/api-keys" target="_blank" rel="noreferrer">assemblyai.com</a>.
          </p>
          <Field label="Servidor de AssemblyAI">
            <select className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base" value={s.assemblyRegion} onChange={(e) => set('assemblyRegion', e.target.value as 'eu' | 'us')}>
              <option value="eu">Europa (recomendado, RGPD)</option>
              <option value="us">Estados Unidos</option>
            </select>
          </Field>
          <Field label="Clave de Anthropic (Claude)">
            <TextInput type={show ? 'text' : 'password'} autoComplete="off" value={s.anthropicKey} onChange={(e) => set('anthropicKey', e.target.value)} />
          </Field>
          <p className="text-sm text-gray-500">
            Consíguela en <a className="text-amber-700 underline" href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>.
          </p>
          <label className="flex items-center gap-2 text-base">
            <input type="checkbox" className="h-5 w-5" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar claves
          </label>
          <Field label="Modelo de Claude">
            <select className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base" value={s.model} onChange={(e) => set('model', e.target.value)}>
              <option value="claude-opus-5-5">Claude Opus 5.5 (máxima calidad)</option>
              <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (más económico)</option>
            </select>
          </Field>
          <button onClick={testKeys} className="w-full rounded-xl bg-gray-800 py-3 text-lg font-bold text-white active:bg-gray-700">
            Probar conexión
          </button>
          {test && <pre className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm">{test}</pre>}
        </Card>
        <Card title="Pasar la configuración a otro dispositivo">
          <p className="text-sm text-gray-600">
            Las claves se quedan guardadas en este dispositivo y no hay que volver a meterlas. Para usarlas en otro móvil
            (o en la app instalada si las metiste en Safari), genera aquí un código protegido con un PIN y pégalo allí.
          </p>
          <Field label="PIN (mín. 4 cifras)">
            <TextInput inputMode="numeric" type="password" value={pin} onChange={(e) => setPin(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={makeCode} className="rounded-xl bg-gray-800 py-3 text-base font-bold text-white active:bg-gray-700">
              Generar código
            </button>
            <button onClick={useCode} disabled={!code.trim()} className="rounded-xl bg-gray-200 py-3 text-base font-bold text-gray-900 disabled:opacity-50">
              Importar código
            </button>
          </div>
          <textarea
            className="h-24 w-full rounded-lg border border-gray-300 p-2 font-mono text-xs"
            placeholder="Pega aquí el código VDO1…"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          {transferMsg && <p className="text-sm">{transferMsg}</p>}
        </Card>
        <Card title="Datos del acta">
          <Field label="Logotipo (cabecera del PDF y del Word)">
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-40 place-items-center overflow-hidden rounded-lg border border-dashed border-gray-300 bg-white">
                {s.logo ? <img src={s.logo} alt="Logotipo" className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-gray-400">Sin logotipo</span>}
              </div>
              <div className="flex flex-col gap-2">
                <label className="cursor-pointer rounded-xl bg-gray-800 px-4 py-2.5 text-center text-base font-bold text-white active:bg-gray-700">
                  Desde galería
                  <input type="file" accept="image/*" className="hidden" onChange={onLogo} />
                </label>
                <label className="cursor-pointer rounded-xl bg-gray-800 px-4 py-2.5 text-center text-base font-bold text-white active:bg-gray-700">
                  Desde archivos / Drive
                  {/* Sin filtro de tipo: así Android abre el selector de archivos (con Drive) y no solo la galería. */}
                  <input type="file" className="hidden" onChange={onLogo} />
                </label>
                {s.logo && (
                  <button onClick={() => set('logo', '')} className="text-sm text-red-600">
                    Quitar
                  </button>
                )}
              </div>
            </div>
          </Field>
          <Field label="Empresa o estudio (cabecera)">
            <TextInput value={s.empresa} onChange={(e) => set('empresa', e.target.value)} placeholder="Estudio de Arquitectura…" />
          </Field>
          <Field label="Firmante (Fdo.)">
            <TextInput value={s.autor} onChange={(e) => set('autor', e.target.value)} placeholder="Nombre y titulación" />
          </Field>
        </Card>
      </div>
      <div className="safe-bottom fixed bottom-0 left-0 right-0 bg-white/95 px-4 pt-3 shadow-[0_-2px_8px_rgba(0,0,0,0.08)]">
        <button onClick={save} className="h-16 w-full rounded-2xl bg-amber-500 text-xl font-bold text-gray-900 active:bg-amber-400">
          Guardar
        </button>
      </div>
    </div>
  )
}

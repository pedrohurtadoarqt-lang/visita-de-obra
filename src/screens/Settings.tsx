import { useState } from 'react'
import Anthropic from '@anthropic-ai/sdk'
import { Card, Field, TextInput, TopBar } from '../components/ui'
import { loadSettings, saveSettings, type Settings as S } from '../lib/settings'
import { processPending } from '../lib/process'

export function Settings({ onBack }: { onBack: () => void }) {
  const [s, setS] = useState<S>(loadSettings())
  const [show, setShow] = useState(false)
  const [test, setTest] = useState<string>('')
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
        <Card title="Datos del acta">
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

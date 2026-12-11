import { useEffect, useRef, useState } from 'react'

/** Recuadro a pantalla completa para firmar con el dedo. */
export function SignaturePad({ nombre, onSave, onCancel }: { nombre: string; onSave: (png: string) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [empty, setEmpty] = useState(true)

  useEffect(() => {
    const c = canvas.current!
    const resize = () => {
      const r = c.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      c.width = r.width * dpr
      c.height = r.height * dpr
      const ctx = c.getContext('2d')!
      ctx.scale(dpr, dpr)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#0b1f4d'
      ctx.lineWidth = 2.6
      setEmpty(true)
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  function pos(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function down(e: React.PointerEvent) {
    canvas.current!.setPointerCapture(e.pointerId)
    drawing.current = true
    last.current = pos(e)
    const ctx = canvas.current!.getContext('2d')!
    ctx.beginPath()
    ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2)
    ctx.fillStyle = '#0b1f4d'
    ctx.fill()
    setEmpty(false)
  }

  function move(e: React.PointerEvent) {
    if (!drawing.current || !last.current) return
    const p = pos(e)
    const ctx = canvas.current!.getContext('2d')!
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    last.current = p
  }

  function up() {
    drawing.current = false
    last.current = null
  }

  function clear() {
    const c = canvas.current!
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    setEmpty(true)
  }

  /** Recorta el trazo y lo reduce para que pese poco. */
  function save() {
    const c = canvas.current!
    const ctx = c.getContext('2d')!
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
    let x0 = width, y0 = height, x1 = 0, y1 = 0
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (data[(y * width + x) * 4 + 3] > 0) {
          if (x < x0) x0 = x
          if (y < y0) y0 = y
          if (x > x1) x1 = x
          if (y > y1) y1 = y
        }
    const pad = 12
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad)
    x1 = Math.min(width, x1 + pad); y1 = Math.min(height, y1 + pad)
    const w = x1 - x0, h = y1 - y0
    const scale = Math.min(1, 600 / w, 240 / h)
    const out = document.createElement('canvas')
    out.width = Math.max(1, Math.round(w * scale))
    out.height = Math.max(1, Math.round(h * scale))
    out.getContext('2d')!.drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height)
    onSave(out.toDataURL('image/png'))
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-900">
      <div className="safe-top px-4 pb-3 text-white">
        <div className="text-lg font-bold">Firma de {nombre || 'asistente'}</div>
        <div className="text-sm text-gray-300">Firma con el dedo dentro del recuadro.</div>
      </div>
      <div className="relative mx-3 flex-1 rounded-2xl bg-white">
        <canvas
          ref={canvas}
          className="absolute inset-0 h-full w-full touch-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        <div className="pointer-events-none absolute bottom-[22%] left-6 right-6 border-b-2 border-dashed border-gray-300" />
        {empty && <div className="pointer-events-none absolute inset-0 grid place-items-center text-2xl text-gray-300">Firme aquí</div>}
      </div>
      <div className="safe-bottom grid grid-cols-3 gap-3 px-3 pt-3">
        <button onClick={onCancel} className="h-16 rounded-2xl bg-gray-700 text-lg font-bold text-white">
          Cancelar
        </button>
        <button onClick={clear} className="h-16 rounded-2xl bg-gray-700 text-lg font-bold text-white">
          Borrar
        </button>
        <button onClick={save} disabled={empty} className="h-16 rounded-2xl bg-amber-500 text-lg font-bold text-gray-900 disabled:opacity-40">
          Guardar firma
        </button>
      </div>
    </div>
  )
}

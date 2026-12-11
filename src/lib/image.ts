/** Redimensiona a un lado máximo y comprime a JPEG (~400-500 KB a 1200 px). */
export async function resizeToJpeg(
  source: Blob | HTMLCanvasElement | ImageBitmap,
  maxSide = 1200,
  quality = 0.82,
): Promise<{ blob: Blob; width: number; height: number }> {
  let bmp: ImageBitmap | HTMLCanvasElement
  if (source instanceof Blob) {
    bmp = await createImageBitmap(source, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  } else {
    bmp = source
  }
  const w0 = bmp.width
  const h0 = bmp.height
  const scale = Math.min(1, maxSide / Math.max(w0, h0))
  const w = Math.round(w0 * scale)
  const h = Math.round(h0 * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo comprimir la foto'))), 'image/jpeg', quality),
  )
  return { blob, width: w, height: h }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(',')[1] ?? '')
    r.onerror = () => rej(r.error)
    r.readAsDataURL(blob)
  })
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(r.error)
    r.readAsDataURL(blob)
  })
}

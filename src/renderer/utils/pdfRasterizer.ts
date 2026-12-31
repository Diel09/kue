import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export interface RasterizePdfOptions {
  maxWidth?: number
  maxHeight?: number
  quality?: number
  onProgress?: (current: number, total: number) => void
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function rasterizePdfAndSave(
  deckId: string,
  pdfBase64: string,
  options: RasterizePdfOptions = {}
): Promise<number> {
  const maxWidth = options.maxWidth ?? 1920
  const maxHeight = options.maxHeight ?? 1080
  const quality = options.quality ?? 0.86

  const data = base64ToUint8Array(pdfBase64)
  const loadingTask = pdfjsLib.getDocument({ data })
  const pdf = await loadingTask.promise

  try {
    const total = pdf.numPages
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      const page = await pdf.getPage(pageNum)
      const baseViewport = page.getViewport({ scale: 1 })
      const scale = Math.min(maxWidth / baseViewport.width, maxHeight / baseViewport.height)
      const viewport = page.getViewport({ scale: Number.isFinite(scale) && scale > 0 ? scale : 1 })

      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new Error('Could not initialize 2D canvas context for PDF rendering.')
      }

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport
      }).promise

      const dataUrl = canvas.toDataURL('image/webp', quality)
      await window.churchScreen.decks.saveSlide(deckId, pageNum - 1, dataUrl)
      page.cleanup()
      options.onProgress?.(pageNum, total)
    }
    return total
  } finally {
    await loadingTask.destroy()
  }
}

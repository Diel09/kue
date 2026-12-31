import type { MediaAsset } from '@shared/schemas'

export function mediaAssetUrl(id: string): string {
  return `cscreen-media://asset/${encodeURIComponent(id)}`
}

export function mediaThumbUrl(id: string): string {
  return `cscreen-media://thumb/${encodeURIComponent(id)}`
}

export function deckSlideUrl(deckId: string, index: number): string {
  return `cscreen-media://deck/${encodeURIComponent(deckId)}/${index}`
}

export interface ExtractedMediaMetadata {
  dataUrl: string
  width?: number
  height?: number
  durationSec?: number
}

const THUMB_WIDTH = 320
const THUMB_HEIGHT = 180

function drawCoverToCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number
): string {
  const canvas = document.createElement('canvas')
  canvas.width = THUMB_WIDTH
  canvas.height = THUMB_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT)

  if (srcWidth > 0 && srcHeight > 0) {
    const scale = Math.max(THUMB_WIDTH / srcWidth, THUMB_HEIGHT / srcHeight)
    const drawW = srcWidth * scale
    const drawH = srcHeight * scale
    const dx = (THUMB_WIDTH - drawW) / 2
    const dy = (THUMB_HEIGHT - drawH) / 2
    ctx.drawImage(source, dx, dy, drawW, drawH)
  }

  return canvas.toDataURL('image/webp', 0.78)
}

/**
 * Generates a 320x180 WebP thumbnail and extracts dimensions/duration in Chromium
 * without bundling native ffmpeg binaries.
 */
export async function extractMediaThumbnail(
  asset: MediaAsset
): Promise<ExtractedMediaMetadata | null> {
  const url = mediaAssetUrl(asset.id)

  if (asset.type === 'image') {
    return new Promise((resolve) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        try {
          const dataUrl = drawCoverToCanvas(img, img.naturalWidth, img.naturalHeight)
          resolve({
            dataUrl,
            width: img.naturalWidth,
            height: img.naturalHeight
          })
        } catch {
          resolve(null)
        }
      }
      img.onerror = () => resolve(null)
      img.src = url
    })
  }

  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'metadata'
    let settled = false

    const finish = (value: ExtractedMediaMetadata | null): void => {
      if (settled) return
      settled = true
      video.removeAttribute('src')
      video.load()
      resolve(value)
    }

    const timeout = setTimeout(() => finish(null), 8000)

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0
      const seekTime = duration > 1 ? Math.min(1, duration * 0.1) : 0
      if (seekTime > 0) {
        video.currentTime = seekTime
      } else {
        try {
          const dataUrl = drawCoverToCanvas(video, video.videoWidth, video.videoHeight)
          clearTimeout(timeout)
          finish({
            dataUrl,
            width: video.videoWidth || undefined,
            height: video.videoHeight || undefined,
            durationSec: duration || undefined
          })
        } catch {
          clearTimeout(timeout)
          finish(null)
        }
      }
    }

    video.onseeked = () => {
      try {
        const dataUrl = drawCoverToCanvas(video, video.videoWidth, video.videoHeight)
        clearTimeout(timeout)
        finish({
          dataUrl,
          width: video.videoWidth || undefined,
          height: video.videoHeight || undefined,
          durationSec: Number.isFinite(video.duration) ? video.duration : undefined
        })
      } catch {
        clearTimeout(timeout)
        finish(null)
      }
    }

    video.onerror = () => {
      clearTimeout(timeout)
      finish(null)
    }

    video.src = url
  })
}

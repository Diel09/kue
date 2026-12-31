import { randomUUID } from 'crypto'
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'fs'
import { basename, extname, resolve, sep } from 'path'
import { Readable } from 'stream'
import { protocol } from 'electron'
import type { MediaAsset } from '@shared/schemas'
import type { MediaRepository } from '../db/mediaRepository'

export const MEDIA_PROTOCOL_SCHEME = 'cscreen-media'

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv'])

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska'
}

export function classifyMediaExtension(filePath: string): 'image' | 'video' | null {
  const ext = extname(filePath).toLowerCase()
  if (IMAGE_EXTENSIONS.has(ext)) return 'image'
  if (VIDEO_EXTENSIONS.has(ext)) return 'video'
  return null
}

/**
 * Resolves a relative path safely inside `baseDir`, throwing if traversal escapes `baseDir`.
 */
export function resolveSafeMediaPath(baseDir: string, relativePath: string): string {
  const normalizedBase = resolve(baseDir)
  const resolved = resolve(normalizedBase, relativePath)
  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + sep)) {
    throw new Error(`Unsafe media path rejected: ${relativePath}`)
  }
  return resolved
}

export function getMediaMimeType(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  return MIME_BY_EXT[ext] ?? 'application/octet-stream'
}

export interface SaveThumbnailMetadata {
  durationSec?: number | null
  width?: number | null
  height?: number | null
}

export class MediaManager {
  readonly mediaRoot: string
  readonly thumbsRoot: string

  constructor(
    userDataPath: string,
    private readonly mediaRepo: MediaRepository
  ) {
    this.mediaRoot = resolve(userDataPath, 'media')
    this.thumbsRoot = resolve(this.mediaRoot, 'thumbs')
    mkdirSync(this.mediaRoot, { recursive: true })
    mkdirSync(this.thumbsRoot, { recursive: true })
  }

  importFiles(sourcePaths: string[]): MediaAsset[] {
    const imported: MediaAsset[] = []

    for (const sourcePath of sourcePaths) {
      const mediaType = classifyMediaExtension(sourcePath)
      if (!mediaType) continue
      if (!existsSync(sourcePath)) continue

      const ext = extname(sourcePath).toLowerCase()
      const id = randomUUID()
      const fileName = `${id}${ext}`
      const destPath = resolveSafeMediaPath(this.mediaRoot, fileName)
      copyFileSync(sourcePath, destPath)

      const stats = statSync(destPath)
      const displayName = basename(sourcePath, ext) || basename(sourcePath)

      const asset = this.mediaRepo.create({
        id,
        type: mediaType,
        name: displayName,
        filePath: fileName,
        fileSizeBytes: stats.size
      })
      imported.push(asset)
    }

    return imported
  }

  saveThumbnail(id: string, dataUrl: string, meta?: SaveThumbnailMetadata): MediaAsset | null {
    const existing = this.mediaRepo.getById(id)
    if (!existing) return null

    const match = /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(dataUrl)
    let thumbnailPath: string | null = existing.thumbnailPath

    if (match) {
      const mime = match[1]!
      const base64Data = match[2]!
      const ext = mime === 'image/png' ? '.png' : mime === 'image/jpeg' ? '.jpg' : '.webp'
      const relPath = `thumbs/${id}${ext}`
      const absPath = resolveSafeMediaPath(this.mediaRoot, relPath)
      mkdirSync(this.thumbsRoot, { recursive: true })
      writeFileSync(absPath, Buffer.from(base64Data, 'base64'))
      thumbnailPath = relPath
    }

    return this.mediaRepo.updateMetadata(id, {
      thumbnailPath,
      durationSec: meta?.durationSec,
      width: meta?.width,
      height: meta?.height
    })
  }

  deleteAsset(id: string): boolean {
    const deleted = this.mediaRepo.delete(id)
    if (!deleted) return false

    for (const rel of [deleted.filePath, deleted.thumbnailPath]) {
      if (!rel) continue
      try {
        const abs = resolveSafeMediaPath(this.mediaRoot, rel)
        if (existsSync(abs)) unlinkSync(abs)
      } catch {
        // Ignore cleanup errors for missing or already removed files
      }
    }
    return true
  }

  resolveAssetFile(id: string): { absPath: string; mimeType: string } | null {
    const asset = this.mediaRepo.getById(id)
    if (!asset) return null
    try {
      const absPath = resolveSafeMediaPath(this.mediaRoot, asset.filePath)
      if (!existsSync(absPath)) return null
      return { absPath, mimeType: getMediaMimeType(absPath) }
    } catch {
      return null
    }
  }

  resolveThumbFile(id: string): { absPath: string; mimeType: string } | null {
    const asset = this.mediaRepo.getById(id)
    if (!asset?.thumbnailPath) return null
    try {
      const absPath = resolveSafeMediaPath(this.mediaRoot, asset.thumbnailPath)
      if (!existsSync(absPath)) return null
      return { absPath, mimeType: getMediaMimeType(absPath) }
    } catch {
      return null
    }
  }
}

export function registerMediaProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_PROTOCOL_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        bypassCSP: false
      }
    }
  ])
}

export interface DeckSlideResolver {
  resolveSlideFile(
    deckId: string,
    index: number
  ): { absPath: string; mimeType: string; ext: string } | null
}

export function registerMediaProtocolHandler(
  mediaManager: MediaManager,
  deckResolver?: DeckSlideResolver
): void {
  protocol.handle(MEDIA_PROTOCOL_SCHEME, (request) => {
    let url: URL
    try {
      url = new URL(request.url)
    } catch {
      return new Response('Invalid URL', { status: 400 })
    }

    const kind = url.hostname
    const cleanPath = url.pathname.replace(/^\/+/, '')
    if (!cleanPath) {
      return new Response('Missing media ID', { status: 400 })
    }

    if (kind === 'deck') {
      if (!deckResolver) {
        return new Response('Decks not available', { status: 404 })
      }
      const [rawDeckId, rawIndex] = cleanPath.split('/')
      const deckId = rawDeckId ? decodeURIComponent(rawDeckId) : ''
      const slideIndex = Number.parseInt(rawIndex ?? '', 10)
      if (!deckId || !Number.isInteger(slideIndex) || slideIndex < 0) {
        return new Response('Invalid deck slide URL', { status: 400 })
      }
      const slide = deckResolver.resolveSlideFile(deckId, slideIndex)
      if (!slide) {
        return new Response('Slide Not Found', { status: 404 })
      }
      const stat = statSync(slide.absPath)
      const nodeStream = createReadStream(slide.absPath)
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': slide.mimeType,
          'Content-Length': String(stat.size),
          'Cache-Control': 'private, max-age=3600'
        }
      })
    }

    const id = decodeURIComponent(cleanPath)
    if (!id) {
      return new Response('Missing media ID', { status: 400 })
    }

    const resolved =
      kind === 'thumb' ? mediaManager.resolveThumbFile(id) : mediaManager.resolveAssetFile(id)
    if (!resolved) {
      return new Response('Not Found', { status: 404 })
    }

    const { absPath, mimeType } = resolved
    const stat = statSync(absPath)
    const fileSize = stat.size
    const rangeHeader = request.headers.get('range')

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
      if (!match) {
        return new Response('Invalid Range', { status: 416 })
      }
      const startStr = match[1]
      const endStr = match[2]
      const start = startStr ? Number.parseInt(startStr, 10) : 0
      const end = endStr ? Math.min(Number.parseInt(endStr, 10), fileSize - 1) : fileSize - 1

      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${fileSize}` }
        })
      }

      const chunkSize = end - start + 1
      const nodeStream = createReadStream(absPath, { start, end })
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>
      return new Response(webStream, {
        status: 206,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(chunkSize),
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache'
        }
      })
    }

    const nodeStream = createReadStream(absPath)
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>
    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(fileSize),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache'
      }
    })
  })
}

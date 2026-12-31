import { createHash, randomUUID } from 'crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'fs'
import { extname, join, posix, resolve } from 'path'
import { ZipArchive } from 'archiver'
import yauzl from 'yauzl'
import type Database from 'better-sqlite3'
import {
  BundleAssetsPayloadSchema,
  BundleManifestSchema,
  BundleSchedulePayloadSchema,
  type BundleDeckEntry,
  type BundleFileEntry,
  type BundleImportResult,
  type BundleManifest,
  type BundleMediaEntry,
  type BundleSongEntry,
  type Theme
} from '@shared/schemas'
import type { DeckRepository } from '../db/deckRepository'
import type { MediaRepository } from '../db/mediaRepository'
import type { ScheduleRepository, ThemeRepository } from '../db/repositories'
import type { SongRepository } from '../db/songRepository'
import type { DeckConverter } from './deckConverter'
import type { MediaManager } from './mediaManager'

export interface BundleServiceDeps {
  db: Database.Database
  scheduleRepo: ScheduleRepository
  themeRepo: ThemeRepository
  songRepo: SongRepository
  mediaRepo: MediaRepository
  mediaManager: MediaManager
  deckRepo: DeckRepository
  deckConverter: DeckConverter
  appVersion: string
}

export function computeFileSha256(filePath: string): Promise<{ sha256: string; sizeBytes: number }> {
  return new Promise((resolvePromise, reject) => {
    const hash = createHash('sha256')
    const stats = statSync(filePath)
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolvePromise({ sha256: hash.digest('hex'), sizeBytes: stats.size }))
  })
}

export function computeBufferSha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex')
}

export function isSafeZipEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return false
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return false
  if (/^[a-zA-Z]:/.test(entryName)) return false
  const normalized = posix.normalize(entryName.replace(/\\/g, '/'))
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    return false
  }
  return true
}

function readZipAllEntries(zipPath: string): Promise<Map<string, () => Promise<Buffer>>> {
  return new Promise((resolvePromise, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zipfile) => {
      if (err || !zipfile) return reject(err ?? new Error('Failed to open .cscreen archive.'))
      const entries = new Map<string, () => Promise<Buffer>>()

      zipfile.on('error', reject)
      zipfile.on('entry', (entry: yauzl.Entry) => {
        if (/\/$/.test(entry.fileName)) {
          zipfile.readEntry()
          return
        }
        if (!isSafeZipEntryPath(entry.fileName)) {
          zipfile.close()
          return reject(new Error(`Rejected unsafe archive entry path: ${entry.fileName}`))
        }
        const normalizedName = entry.fileName.replace(/\\/g, '/')
        // Eagerly capture a reader using a fresh yauzl handle? No, read sequentially into buffers for metadata
        // and stream/buffer each entry cleanly while iterating so we close properly.
        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (streamErr || !readStream) {
            zipfile.close()
            return reject(streamErr ?? new Error(`Failed to read archive entry: ${entry.fileName}`))
          }
          const chunks: Buffer[] = []
          readStream.on('data', (c: Buffer) => chunks.push(c))
          readStream.on('error', (readErr) => {
            zipfile.close()
            reject(readErr)
          })
          readStream.on('end', () => {
            const buf = Buffer.concat(chunks)
            entries.set(normalizedName, async () => buf)
            zipfile.readEntry()
          })
        })
      })
      zipfile.on('end', () => resolvePromise(entries))
      zipfile.readEntry()
    })
  })
}

export class BundleService {
  constructor(private readonly deps: BundleServiceDeps) {}

  async exportSchedule(scheduleId: string, outputPath: string): Promise<{ outputPath: string }> {
    const scheduleWithItems = this.deps.scheduleRepo.getById(scheduleId)
    if (!scheduleWithItems) {
      throw new Error(`Schedule not found: ${scheduleId}`)
    }

    const themeIds = new Set<string>()
    const songIds = new Set<string>()
    const mediaIds = new Set<string>()
    const deckIds = new Set<string>()

    for (const item of scheduleWithItems.items) {
      if (item.themeOverrideId) themeIds.add(item.themeOverrideId)
      if (item.itemType === 'song' && item.refId) songIds.add(item.refId)
      if (item.itemType === 'media' && item.refId) mediaIds.add(item.refId)
      if (item.itemType === 'deck' && item.refId) deckIds.add(item.refId)
    }

    const songs: BundleSongEntry[] = []
    for (const songId of songIds) {
      const details = this.deps.songRepo.getById(songId)
      if (details) {
        songs.push(details)
        if (details.song.defaultThemeId) themeIds.add(details.song.defaultThemeId)
      }
    }

    const themes: Theme[] = []
    for (const themeId of themeIds) {
      const theme = this.deps.themeRepo.getById(themeId)
      if (theme) {
        themes.push(theme)
        if (theme.config.backgroundMediaId) mediaIds.add(theme.config.backgroundMediaId)
      }
    }

    const manifestFiles: Record<string, BundleFileEntry> = {}
    const mediaEntries: BundleMediaEntry[] = []
    const filesToPack: Array<{ absPath: string; archivePath: string }> = []
    const packedPaths = new Set<string>()

    for (const mediaId of mediaIds) {
      const asset = this.deps.mediaRepo.getById(mediaId)
      if (!asset) continue
      const resolved = this.deps.mediaManager.resolveAssetFile(mediaId)
      if (!resolved || !existsSync(resolved.absPath)) continue

      const { sha256, sizeBytes } = await computeFileSha256(resolved.absPath)
      const ext = extname(asset.filePath).toLowerCase() || '.bin'
      const archivePath = `media/${sha256}${ext}`
      mediaEntries.push({ asset, sha256, archivePath })

      if (!packedPaths.has(archivePath)) {
        packedPaths.add(archivePath)
        manifestFiles[archivePath] = { sha256, sizeBytes, kind: 'media', ext }
        filesToPack.push({ absPath: resolved.absPath, archivePath })
      }
    }

    const deckEntries: BundleDeckEntry[] = []
    for (const deckId of deckIds) {
      const deck = this.deps.deckRepo.getById(deckId)
      if (!deck) continue
      const slideFiles = this.deps.deckConverter.listDeckSlideFiles(deck.slidesDir)
      const slides: BundleDeckEntry['slides'] = []

      for (const slideFile of slideFiles) {
        const { sha256, sizeBytes } = await computeFileSha256(slideFile.absPath)
        const archivePath = `decks/${sha256}${slideFile.ext}`
        slides.push({ index: slideFile.index, sha256, ext: slideFile.ext, archivePath })

        if (!packedPaths.has(archivePath)) {
          packedPaths.add(archivePath)
          manifestFiles[archivePath] = { sha256, sizeBytes, kind: 'deck', ext: slideFile.ext }
          filesToPack.push({ absPath: slideFile.absPath, archivePath })
        }
      }

      deckEntries.push({ deck, slides })
    }

    const manifest: BundleManifest = {
      schemaVersion: 1,
      appVersion: this.deps.appVersion,
      exportedAt: Date.now(),
      scheduleName: scheduleWithItems.schedule.name,
      files: manifestFiles
    }

    mkdirSync(resolve(outputPath, '..'), { recursive: true })

    await new Promise<void>((resolvePromise, reject) => {
      const output = createWriteStream(outputPath)
      const archive = new ZipArchive({ zlib: { level: 6 } })

      output.on('close', () => resolvePromise())
      output.on('error', reject)
      archive.on('error', reject)
      archive.pipe(output)

      archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' })
      archive.append(JSON.stringify(scheduleWithItems, null, 2), { name: 'schedule.json' })
      archive.append(
        JSON.stringify({ themes, songs, media: mediaEntries, decks: deckEntries }, null, 2),
        { name: 'assets.json' }
      )

      for (const file of filesToPack) {
        archive.file(file.absPath, { name: file.archivePath })
      }

      void archive.finalize()
    })

    return { outputPath }
  }

  async importBundle(bundlePath: string): Promise<BundleImportResult> {
    if (!existsSync(bundlePath)) {
      return { ok: false, canceled: false, songsImported: 0, songsReused: 0, themesImported: 0, mediaImported: 0, mediaReused: 0, decksImported: 0, decksReused: 0, error: 'Bundle file not found.' }
    }

    let entries: Map<string, () => Promise<Buffer>>
    try {
      entries = await readZipAllEntries(bundlePath)
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        songsImported: 0,
        songsReused: 0,
        themesImported: 0,
        mediaImported: 0,
        mediaReused: 0,
        decksImported: 0,
        decksReused: 0,
        error: err instanceof Error ? err.message : 'Invalid .cscreen archive.'
      }
    }

    const readJson = async (name: string): Promise<unknown> => {
      const reader = entries.get(name)
      if (!reader) throw new Error(`Missing required file in bundle: ${name}`)
      const buf = await reader()
      return JSON.parse(buf.toString('utf8'))
    }

    try {
      const manifest = BundleManifestSchema.parse(await readJson('manifest.json'))
      const schedulePayload = BundleSchedulePayloadSchema.parse(await readJson('schedule.json'))
      const assetsPayload = BundleAssetsPayloadSchema.parse(await readJson('assets.json'))

      // Verify SHA-256 of every declared file entry
      const verifiedBuffers = new Map<string, Buffer>()
      for (const [archivePath, meta] of Object.entries(manifest.files)) {
        if (!isSafeZipEntryPath(archivePath)) {
          throw new Error(`Unsafe file path in manifest: ${archivePath}`)
        }
        const reader = entries.get(archivePath)
        if (!reader) throw new Error(`Missing asset in bundle: ${archivePath}`)
        const buf = await reader()
        const actualHash = computeBufferSha256(buf)
        if (actualHash !== meta.sha256) {
          throw new Error(`Checksum mismatch for ${archivePath}`)
        }
        verifiedBuffers.set(archivePath, buf)
      }

      // Build SHA-256 index of existing local media files for deduplication
      const localMediaByHash = new Map<string, string>()
      for (const existingAsset of this.deps.mediaRepo.list()) {
        const resolved = this.deps.mediaManager.resolveAssetFile(existingAsset.id)
        if (resolved && existsSync(resolved.absPath)) {
          const { sha256 } = await computeFileSha256(resolved.absPath)
          localMediaByHash.set(sha256, existingAsset.id)
        }
      }

      let mediaImported = 0
      let mediaReused = 0
      const mediaIdMap = new Map<string, string>()

      for (const entry of assetsPayload.media) {
        const existingId = localMediaByHash.get(entry.sha256)
        if (existingId) {
          mediaIdMap.set(entry.asset.id, existingId)
          mediaReused++
          continue
        }
        const buf = verifiedBuffers.get(entry.archivePath)
        if (!buf) continue
        const newId = randomUUID()
        const ext = extname(entry.asset.filePath).toLowerCase() || '.bin'
        const fileName = `${newId}${ext}`
        const destPath = join(this.deps.mediaManager.mediaRoot, fileName)
        await new Promise<void>((res, rej) => {
          const ws = createWriteStream(destPath)
          ws.on('finish', () => res())
          ws.on('error', rej)
          ws.end(buf)
        })
        this.deps.mediaRepo.create({
          id: newId,
          type: entry.asset.type,
          name: entry.asset.name,
          filePath: fileName,
          fileSizeBytes: buf.length
        })
        this.deps.mediaRepo.updateMetadata(newId, {
          durationSec: entry.asset.durationSec,
          width: entry.asset.width,
          height: entry.asset.height
        })
        localMediaByHash.set(entry.sha256, newId)
        mediaIdMap.set(entry.asset.id, newId)
        mediaImported++
      }

      // Build signature index of existing local decks for deduplication
      const localDeckBySig = new Map<string, string>()
      for (const existingDeck of this.deps.deckRepo.list()) {
        const files = this.deps.deckConverter.listDeckSlideFiles(existingDeck.slidesDir)
        if (files.length === 0) continue
        const hashes: string[] = []
        for (const f of files) {
          hashes.push(computeBufferSha256(readFileSync(f.absPath)))
        }
        localDeckBySig.set(hashes.join(','), existingDeck.id)
      }

      let decksImported = 0
      let decksReused = 0
      const deckIdMap = new Map<string, string>()

      for (const entry of assetsPayload.decks) {
        const sig = entry.slides
          .slice()
          .sort((a, b) => a.index - b.index)
          .map((s) => s.sha256)
          .join(',')
        const existingId = sig ? localDeckBySig.get(sig) : undefined
        if (existingId) {
          deckIdMap.set(entry.deck.id, existingId)
          decksReused++
          continue
        }

        const newDeckId = randomUUID()
        this.deps.deckConverter.createDeckDir(newDeckId)
        let savedCount = 0
        for (const slide of entry.slides) {
          const buf = verifiedBuffers.get(slide.archivePath)
          if (!buf) continue
          this.deps.deckConverter.saveSlideBuffer(newDeckId, slide.index, buf, slide.ext)
          savedCount++
        }
        this.deps.deckConverter.finalizeDeck(
          newDeckId,
          entry.deck.sourceType,
          entry.deck.name,
          savedCount
        )
        if (sig) localDeckBySig.set(sig, newDeckId)
        deckIdMap.set(entry.deck.id, newDeckId)
        decksImported++
      }

      let themesImported = 0
      const themeIdMap = new Map<string, string>()
      let songsImported = 0
      let songsReused = 0
      const songIdMap = new Map<string, string>()
      let newScheduleId = ''

      const tx = this.deps.db.transaction(() => {
        for (const theme of assetsPayload.themes) {
          const existing = this.deps.themeRepo.getById(theme.id)
          if (existing) {
            themeIdMap.set(theme.id, existing.id)
            continue
          }
          const mappedBg = theme.config.backgroundMediaId
            ? (mediaIdMap.get(theme.config.backgroundMediaId) ?? null)
            : null
          const saved = this.deps.themeRepo.save({
            name: theme.name,
            config: { ...theme.config, backgroundMediaId: mappedBg },
            isDefault: false
          })
          themeIdMap.set(theme.id, saved.id)
          themesImported++
        }

        for (const songEntry of assetsPayload.songs) {
          const existing = this.deps.songRepo.getById(songEntry.song.id)
          if (existing) {
            songIdMap.set(songEntry.song.id, existing.song.id)
            songsReused++
            continue
          }
          const saved = this.deps.songRepo.save({
            title: songEntry.song.title,
            author: songEntry.song.author,
            ccliNumber: songEntry.song.ccliNumber,
            defaultKey: songEntry.song.defaultKey,
            bpm: songEntry.song.bpm,
            copyright: songEntry.song.copyright,
            notes: songEntry.song.notes,
            defaultThemeId: songEntry.song.defaultThemeId
              ? (themeIdMap.get(songEntry.song.defaultThemeId) ?? null)
              : null,
            sections: songEntry.sections.map((s) => ({
              label: s.label,
              content: s.content,
              sortOrder: s.sortOrder
            })),
            arrangements: songEntry.arrangements.map((a) => ({
              name: a.name,
              sectionOrder: a.sectionOrder
            }))
          })
          songIdMap.set(songEntry.song.id, saved.song.id)
          songsImported++
        }

        const createdSchedule = this.deps.scheduleRepo.create({
          name: schedulePayload.schedule.name,
          serviceDate: schedulePayload.schedule.serviceDate
        })
        newScheduleId = createdSchedule.id

        for (const item of schedulePayload.items) {
          let mappedRefId = item.refId
          let mappedPayloadJson = item.payloadJson

          if (item.itemType === 'song' && item.refId) {
            mappedRefId = songIdMap.get(item.refId) ?? item.refId
          } else if (item.itemType === 'media' && item.refId) {
            mappedRefId = mediaIdMap.get(item.refId) ?? item.refId
          } else if (item.itemType === 'deck' && item.refId) {
            const oldDeckId = item.refId
            const newDeckId = deckIdMap.get(oldDeckId) ?? oldDeckId
            mappedRefId = newDeckId
            if (mappedPayloadJson && newDeckId !== oldDeckId) {
              mappedPayloadJson = mappedPayloadJson.replaceAll(
                `cscreen-media://deck/${encodeURIComponent(oldDeckId)}/`,
                `cscreen-media://deck/${encodeURIComponent(newDeckId)}/`
              )
            }
          }

          this.deps.scheduleRepo.addItem({
            scheduleId: createdSchedule.id,
            itemType: item.itemType,
            refId: mappedRefId,
            payloadJson: mappedPayloadJson,
            titleOverride: item.titleOverride,
            themeOverrideId: item.themeOverrideId
              ? (themeIdMap.get(item.themeOverrideId) ?? null)
              : null,
            speakerNotes: item.speakerNotes
          })
        }
      })

      tx()

      return {
        ok: true,
        canceled: false,
        scheduleId: newScheduleId,
        scheduleName: schedulePayload.schedule.name,
        songsImported,
        songsReused,
        themesImported,
        mediaImported,
        mediaReused,
        decksImported,
        decksReused
      }
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        songsImported: 0,
        songsReused: 0,
        themesImported: 0,
        mediaImported: 0,
        mediaReused: 0,
        decksImported: 0,
        decksReused: 0,
        error: err instanceof Error ? err.message : 'Failed to import bundle.'
      }
    }
  }
}

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { ZipArchive } from 'archiver'
import { createWriteStream } from 'fs'
import { openDatabase } from '../../src/main/db/database'
import { DeckRepository } from '../../src/main/db/deckRepository'
import { MediaRepository } from '../../src/main/db/mediaRepository'
import { ScheduleRepository, ThemeRepository } from '../../src/main/db/repositories'
import { SongRepository } from '../../src/main/db/songRepository'
import { BundleService, isSafeZipEntryPath } from '../../src/main/services/bundleService'
import { DeckConverter } from '../../src/main/services/deckConverter'
import { MediaManager } from '../../src/main/services/mediaManager'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('Phase 5: DeckRepository & DeckConverter', () => {
  it('supports CRUD, slide resolution, and path traversal protection', () => {
    const dir = makeTempDir('cs-deck-')
    const db = openDatabase(join(dir, 'test.db'))
    const deckRepo = new DeckRepository(db)
    const converter = new DeckConverter(dir, deckRepo)

    const { deckId } = converter.createDeckDir()
    converter.saveSlideBuffer(deckId, 0, TINY_PNG, '.png')
    converter.saveSlideBuffer(deckId, 1, TINY_PNG, '.png')
    const deck = converter.finalizeDeck(deckId, 'pdf', 'Sunday Announcements', 2)

    expect(deckRepo.list()).toHaveLength(1)
    expect(deck.slideCount).toBe(2)

    const slide0 = converter.resolveSlideFile(deckId, 0)
    expect(slide0).not.toBeNull()
    expect(slide0?.mimeType).toBe('image/png')
    expect(converter.resolveSlideFile(deckId, -1)).toBeNull()
    expect(converter.resolveSlideFile('../evil', 0)).toBeNull()

    const renamed = deckRepo.rename(deckId, 'Updated Deck')
    expect(renamed?.name).toBe('Updated Deck')

    expect(converter.deleteDeck(deckId)).toBe(true)
    expect(deckRepo.list()).toHaveLength(0)
    expect(existsSync(join(converter.decksRoot, deckId))).toBe(false)

    db.close()
  })

  it('returns PPTX_CONVERTER_MISSING when neither PowerPoint nor LibreOffice is available', async () => {
    const dir = makeTempDir('cs-ppt-missing-')
    const db = openDatabase(join(dir, 'test.db'))
    const deckRepo = new DeckRepository(db)
    const converter = new DeckConverter(dir, deckRepo, {
      detect: async () => null
    })

    const res = await converter.convertPptx(join(dir, 'missing.pptx'), 'deck-1')
    expect(res.ok).toBe(false)
    expect(res.code).toBe('PPTX_CONVERTER_MISSING')
    expect(res.message).toContain('LibreOffice')
    db.close()
  })

  it('handles LibreOffice PDF fallback and PowerPoint COM export mocks', async () => {
    const dir = makeTempDir('cs-ppt-mock-')
    const db = openDatabase(join(dir, 'test.db'))
    const deckRepo = new DeckRepository(db)

    // PowerPoint COM mock
    const comConverter = new DeckConverter(dir, deckRepo, {
      detect: async () => 'powerpoint-com',
      runPowerPointCom: async (_pptxPath, outDir) => {
        writeFileSync(join(outDir, 'Slide1.PNG'), TINY_PNG)
        writeFileSync(join(outDir, 'Slide2.PNG'), TINY_PNG)
      }
    })
    const comRes = await comConverter.convertPptx(join(dir, 'fake.pptx'), 'com-deck')
    expect(comRes.ok).toBe(true)
    expect(comRes.mode).toBe('slides-ready')
    expect(comRes.slideCount).toBe(2)

    // LibreOffice fallback mock
    const loConverter = new DeckConverter(dir, deckRepo, {
      detect: async () => 'libreoffice',
      runLibreOffice: async (_pptxPath, outDir) => {
        const outPdf = join(outDir, 'converted.pdf')
        writeFileSync(outPdf, '%PDF-1.4\n')
        return outPdf
      }
    })
    const loRes = await loConverter.convertPptx(join(dir, 'fake.pptx'), 'lo-deck')
    expect(loRes.ok).toBe(true)
    expect(loRes.mode).toBe('pdf-ready')
    expect(loRes.pdfPath).toContain('converted.pdf')

    db.close()
  })
})

describe('Phase 5: BundleService (.cscreen export/import)', () => {
  it('validates safe zip entry paths', () => {
    expect(isSafeZipEntryPath('manifest.json')).toBe(true)
    expect(isSafeZipEntryPath('media/abc.png')).toBe(true)
    expect(isSafeZipEntryPath('../evil.txt')).toBe(false)
    expect(isSafeZipEntryPath('media/../../evil.txt')).toBe(false)
    expect(isSafeZipEntryPath('/etc/passwd')).toBe(false)
    expect(isSafeZipEntryPath('C:\\Windows\\system32\\cmd.exe')).toBe(false)
  })

  it('exports and imports a full schedule bundle with deduplication on re-import', async () => {
    const srcDir = makeTempDir('cs-bundle-src-')
    const dstDir = makeTempDir('cs-bundle-dst-')

    const srcDb = openDatabase(join(srcDir, 'src.db'))
    const srcThemes = new ThemeRepository(srcDb)
    srcThemes.ensureDefaultTheme()
    const srcSchedules = new ScheduleRepository(srcDb)
    const srcSongs = new SongRepository(srcDb)
    const srcMediaRepo = new MediaRepository(srcDb)
    const srcMediaMgr = new MediaManager(srcDir, srcMediaRepo)
    const srcDeckRepo = new DeckRepository(srcDb)
    const srcDeckConv = new DeckConverter(srcDir, srcDeckRepo)

    // Create sample media image
    const rawImage = join(srcDir, 'sample.png')
    writeFileSync(rawImage, TINY_PNG)
    const [mediaAsset] = srcMediaMgr.importFiles([rawImage])
    expect(mediaAsset).toBeDefined()

    // Create sample deck
    const { deckId } = srcDeckConv.createDeckDir()
    srcDeckConv.saveSlideBuffer(deckId, 0, TINY_PNG, '.png')
    const deck = srcDeckConv.finalizeDeck(deckId, 'pdf', 'Welcome Slides', 1)

    // Create sample song
    const savedSong = srcSongs.save({
      title: 'Amazing Grace',
      author: 'John Newton',
      ccliNumber: '22025',
      defaultKey: 'G',
      bpm: 72,
      copyright: 'Public Domain',
      notes: 'Sing softly',
      defaultThemeId: null,
      sections: [{ label: 'Verse 1', content: 'Amazing grace how sweet the sound', sortOrder: 0 }],
      arrangements: []
    })

    // Create schedule referencing song, media, and deck
    const sched = srcSchedules.create({ name: 'Easter Sunday', serviceDate: '2026-04-05' })
    srcSchedules.addItem({
      scheduleId: sched.id,
      itemType: 'song',
      refId: savedSong.song.id,
      titleOverride: 'Amazing Grace',
      speakerNotes: 'Acoustic intro'
    })
    srcSchedules.addItem({
      scheduleId: sched.id,
      itemType: 'media',
      refId: mediaAsset!.id,
      titleOverride: 'Welcome Background'
    })
    srcSchedules.addItem({
      scheduleId: sched.id,
      itemType: 'deck',
      refId: deck.id,
      titleOverride: 'Welcome Slides',
      payloadJson: JSON.stringify({
        slides: [
          {
            id: `${deck.id}-slide-0`,
            label: 'Slide 1',
            text: '',
            imageUrl: `cscreen-media://deck/${encodeURIComponent(deck.id)}/0`
          }
        ]
      })
    })

    const srcBundle = new BundleService({
      db: srcDb,
      scheduleRepo: srcSchedules,
      themeRepo: srcThemes,
      songRepo: srcSongs,
      mediaRepo: srcMediaRepo,
      mediaManager: srcMediaMgr,
      deckRepo: srcDeckRepo,
      deckConverter: srcDeckConv,
      appVersion: '0.1.0'
    })

    const bundlePath = join(srcDir, 'easter.cscreen')
    await srcBundle.exportSchedule(sched.id, bundlePath)
    expect(existsSync(bundlePath)).toBe(true)

    // Import into a completely fresh database
    const dstDb = openDatabase(join(dstDir, 'dst.db'))
    const dstThemes = new ThemeRepository(dstDb)
    dstThemes.ensureDefaultTheme()
    const dstSchedules = new ScheduleRepository(dstDb)
    const dstSongs = new SongRepository(dstDb)
    const dstMediaRepo = new MediaRepository(dstDb)
    const dstMediaMgr = new MediaManager(dstDir, dstMediaRepo)
    const dstDeckRepo = new DeckRepository(dstDb)
    const dstDeckConv = new DeckConverter(dstDir, dstDeckRepo)

    const dstBundle = new BundleService({
      db: dstDb,
      scheduleRepo: dstSchedules,
      themeRepo: dstThemes,
      songRepo: dstSongs,
      mediaRepo: dstMediaRepo,
      mediaManager: dstMediaMgr,
      deckRepo: dstDeckRepo,
      deckConverter: dstDeckConv,
      appVersion: '0.1.0'
    })

    const firstImport = await dstBundle.importBundle(bundlePath)
    expect(firstImport.ok).toBe(true)
    expect(firstImport.songsImported).toBe(1)
    expect(firstImport.mediaImported).toBe(1)
    expect(firstImport.decksImported).toBe(1)
    expect(firstImport.scheduleName).toBe('Easter Sunday')

    const importedSchedule = dstSchedules.getById(firstImport.scheduleId!)
    expect(importedSchedule?.items).toHaveLength(3)
    expect(importedSchedule?.items[0]?.speakerNotes).toBe('Acoustic intro')

    // Deck image URL must be remapped to the new deck ID
    const deckItem = importedSchedule?.items.find((i) => i.itemType === 'deck')
    expect(deckItem?.refId).toBeDefined()
    expect(deckItem?.payloadJson).toContain(encodeURIComponent(deckItem!.refId!))

    const resolvedImportedSlide = dstDeckConv.resolveSlideFile(deckItem!.refId!, 0)
    expect(resolvedImportedSlide).not.toBeNull()
    expect(readFileSync(resolvedImportedSlide!.absPath).equals(TINY_PNG)).toBe(true)

    // Re-importing the exact same bundle deduplicates media & decks
    const secondImport = await dstBundle.importBundle(bundlePath)
    expect(secondImport.ok).toBe(true)
    expect(secondImport.mediaImported).toBe(0)
    expect(secondImport.mediaReused).toBe(1)
    expect(secondImport.decksImported).toBe(0)
    expect(secondImport.decksReused).toBe(1)

    srcDb.close()
    dstDb.close()
  })

  it('rejects manifests containing zip-slip traversal paths', async () => {
    const dir = makeTempDir('cs-zipslip-')
    const badZip = join(dir, 'evil.cscreen')
    await new Promise<void>((resolvePromise, reject) => {
      const output = createWriteStream(badZip)
      const archive = new ZipArchive()
      output.on('close', () => resolvePromise())
      archive.on('error', reject)
      archive.pipe(output)
      archive.append(
        JSON.stringify({
          schemaVersion: 1,
          appVersion: '0.1.0',
          exportedAt: Date.now(),
          scheduleName: 'Evil',
          files: {
            '../escape.txt': {
              sha256: '0'.repeat(64),
              sizeBytes: 4,
              kind: 'media',
              ext: '.txt'
            }
          }
        }),
        { name: 'manifest.json' }
      )
      archive.append(
        JSON.stringify({
          schedule: { id: 's1', name: 'Evil', serviceDate: null, createdAt: 1, updatedAt: 1 },
          items: []
        }),
        { name: 'schedule.json' }
      )
      archive.append(
        JSON.stringify({ themes: [], songs: [], media: [], decks: [] }),
        { name: 'assets.json' }
      )
      void archive.finalize()
    })

    const db = openDatabase(join(dir, 'test.db'))
    try {
      const themes = new ThemeRepository(db)
      const schedules = new ScheduleRepository(db)
      const songs = new SongRepository(db)
      const mediaRepo = new MediaRepository(db)
      const mediaMgr = new MediaManager(dir, mediaRepo)
      const deckRepo = new DeckRepository(db)
      const deckConv = new DeckConverter(dir, deckRepo)

      const bundle = new BundleService({
        db,
        scheduleRepo: schedules,
        themeRepo: themes,
        songRepo: songs,
        mediaRepo,
        mediaManager: mediaMgr,
        deckRepo,
        deckConverter: deckConv,
        appVersion: '0.1.0'
      })

      mkdirSync(join(dir, 'safe'), { recursive: true })
      const res = await bundle.importBundle(badZip)
      expect(res.ok).toBe(false)
      expect(res.error).toContain('Unsafe file path in manifest')
    } finally {
      db.close()
    }
  })
})

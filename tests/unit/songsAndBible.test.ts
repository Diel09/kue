import { existsSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type Database from 'better-sqlite3'
import { openDatabase } from '../../src/main/db/database'
import { parseBibleXml, seedBundledBibles } from '../../src/main/db/bibleLoader'
import { BibleRepository } from '../../src/main/db/bibleRepository'
import { SongRepository } from '../../src/main/db/songRepository'

describe('SongRepository & FTS5', () => {
  let tempDir: string
  let db: Database.Database
  let songRepo: SongRepository

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'church-screen-songs-'))
    db = openDatabase(join(tempDir, 'test.db'))
    songRepo = new SongRepository(db)
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('supports CRUD, arrangements, FTS5 search with chords stripped, and delete sync', () => {
    const saved = songRepo.save({
      title: 'Kukuam Amin Dayaw',
      author: 'Traditional Ilokano',
      ccliNumber: '0001',
      defaultKey: 'C',
      bpm: 72,
      copyright: 'Public Domain',
      notes: 'Sing softly',
      defaultThemeId: null,
      sections: [
        { label: 'Verse 1', content: '[C]Kukuam amin dayaw [Am]kinatan-ok' },
        { label: 'Chorus', content: '[F]Natan-ok ka Apo [G]awan pay ti kas kenka' }
      ],
      arrangements: [
        { name: 'Sunday Order', sectionOrder: ['Verse 1', 'Chorus', 'Verse 1', 'Chorus'] }
      ]
    })

    expect(saved.sections).toHaveLength(2)
    expect(saved.arrangements[0]?.sectionOrder).toHaveLength(4)

    // FTS5 search matches stripped lyrics without chord brackets
    const byLyric = songRepo.search('kinatan-ok')
    expect(byLyric.map((s) => s.id)).toContain(saved.song.id)

    expect(songRepo.delete(saved.song.id)).toBe(true)
    expect(songRepo.search('kinatan-ok')).toHaveLength(0)
  })

  it('searches 5,000+ songs via FTS5 in under 50 ms', () => {
    const batch = Array.from({ length: 5000 }, (_, i) => ({
      title: i === 4242 ? 'Golden Sanctuary Anthem' : `Worship Song ${i}`,
      author: i % 2 === 0 ? 'Choir A' : 'Choir B',
      ccliNumber: '',
      defaultKey: 'G',
      bpm: 70,
      copyright: '',
      notes: '',
      defaultThemeId: null,
      sections: [
        {
          label: 'Verse 1',
          content:
            i === 4242
              ? '[G]Praise the everlasting light of morning'
              : `[C]Sing hallelujah verse number ${i} in harmony`
        }
      ],
      arrangements: []
    }))

    expect(songRepo.bulkInsert(batch)).toBe(5000)

    const start = performance.now()
    const results = songRepo.search('everlasting light', 20)
    const elapsed = performance.now() - start

    expect(results.length).toBeGreaterThan(0)
    expect(results[0]?.title).toBe('Golden Sanctuary Anthem')
    expect(elapsed).toBeLessThan(50)
  })
})

describe('BibleRepository, XML loader & KJV latency', () => {
  let tempDir: string
  let db: Database.Database
  let bibleRepo: BibleRepository

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'church-screen-bible-'))
    db = openDatabase(join(tempDir, 'test.db'))
    bibleRepo = new BibleRepository(db)
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('parses Beblia XML format (used for Ilokano 1973) and supports switching translations', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bible translation="Ilokano 1973">
  <testament name="New">
    <book number="43">
      <chapter number="3">
        <verse number="16">Ta ti Dios kasta unay ti panagayatna iti lubong.</verse>
      </chapter>
    </book>
  </testament>
</bible>`

    const parsed = parseBibleXml(xml, {
      code: 'ILO',
      name: 'Ilokano Bible (1973)',
      language: 'ilo'
    })
    const res = bibleRepo.importTranslation(parsed)
    expect(res.inserted).toBe(1)

    const lookup = bibleRepo.lookupReference('juan 3:16', 'ILO')
    expect(lookup?.reference).toBe('John 3:16')
    expect(lookup?.verses[0]?.text).toContain('panagayatna')

    const hits = bibleRepo.search('panagayatna', 'ILO')
    expect(hits).toHaveLength(1)
  })

  it('seeds bundled KJV and performs reference lookup & FTS5 search in under 50 ms', () => {
    const biblesDir = resolve(__dirname, '../../resources/bibles')
    if (!existsSync(join(biblesDir, 'kjv.json'))) {
      return
    }

    seedBundledBibles(bibleRepo, biblesDir)
    const translations = bibleRepo.listTranslations()
    expect(translations.some((t) => t.code === 'KJV')).toBe(true)

    const refStart = performance.now()
    const lookup = bibleRepo.lookupReference('jn 3:16-18', 'KJV')
    const refElapsed = performance.now() - refStart

    expect(lookup?.verses).toHaveLength(3)
    expect(lookup?.verses[0]?.text).toContain('For God so loved the world')
    expect(refElapsed).toBeLessThan(50)

    const ftsStart = performance.now()
    const searchHits = bibleRepo.search('shepherd want', 'KJV', 50)
    const ftsElapsed = performance.now() - ftsStart

    expect(searchHits.length).toBeGreaterThan(0)
    expect(searchHits.some((h) => h.reference === 'Psalms 23:1')).toBe(true)
    expect(ftsElapsed).toBeLessThan(50)
  })
})

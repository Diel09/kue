import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3'
import { stripChords } from '@shared/parsers'
import type {
  SaveSongInput,
  Song,
  SongArrangement,
  SongSearchResult,
  SongSection,
  SongWithDetails
} from '@shared/schemas'

interface SongRow {
  id: string
  title: string
  author: string
  ccli_number: string
  default_key: string
  bpm: number | null
  copyright: string
  notes: string
  default_theme_id: string | null
  created_at: number
  updated_at: number
}

interface SongSectionRow {
  id: string
  song_id: string
  label: string
  content: string
  sort_order: number
}

interface SongArrangementRow {
  id: string
  song_id: string
  name: string
  section_order_json: string
}

interface SongSearchRow {
  id: string
  title: string
  author: string
  ccli_number: string
  default_key: string
  updated_at: number
  snippet: string | null
}

function mapSongRow(row: SongRow): Song {
  return {
    id: row.id,
    title: row.title,
    author: row.author ?? '',
    ccliNumber: row.ccli_number ?? '',
    defaultKey: row.default_key ?? '',
    bpm: row.bpm ?? null,
    copyright: row.copyright ?? '',
    notes: row.notes ?? '',
    defaultThemeId: row.default_theme_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapSectionRow(row: SongSectionRow): SongSection {
  return {
    id: row.id,
    songId: row.song_id,
    label: row.label,
    content: row.content,
    sortOrder: row.sort_order
  }
}

function mapArrangementRow(row: SongArrangementRow): SongArrangement {
  let sectionOrder: string[] = []
  try {
    const parsed = JSON.parse(row.section_order_json) as unknown
    if (Array.isArray(parsed)) {
      sectionOrder = parsed.filter((x): x is string => typeof x === 'string')
    }
  } catch {
    sectionOrder = []
  }
  return {
    id: row.id,
    songId: row.song_id,
    name: row.name,
    sectionOrder
  }
}

/**
 * Sanitizes user search text into a safe FTS5 prefix query (e.g., "amazing gr" -> `"amazing"* "gr"*`).
 */
export function buildFtsPrefixQuery(rawQuery: string): string {
  const tokens = rawQuery
    .replace(/["'()*:^~+-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
  if (tokens.length === 0) return ''
  return tokens.map((t) => `"${t}"*`).join(' ')
}

export class SongRepository {
  constructor(private readonly db: Database.Database) {}

  list(limit: number = 100): SongSearchResult[] {
    const rows = this.db
      .prepare<[number], SongSearchRow>(
        `
        SELECT id, title, author, ccli_number, default_key, updated_at, '' AS snippet
        FROM songs
        ORDER BY updated_at DESC, title COLLATE NOCASE ASC
        LIMIT ?
      `
      )
      .all(limit)

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      author: r.author ?? '',
      ccliNumber: r.ccli_number ?? '',
      defaultKey: r.default_key ?? '',
      snippet: r.snippet ?? '',
      updatedAt: r.updated_at
    }))
  }

  count(): number {
    const row = this.db.prepare<[], { cnt: number }>('SELECT COUNT(*) AS cnt FROM songs').get()
    return row?.cnt ?? 0
  }

  getById(id: string): SongWithDetails | null {
    const songRow = this.db.prepare<[string], SongRow>('SELECT * FROM songs WHERE id = ?').get(id)
    if (!songRow) return null

    const sectionRows = this.db
      .prepare<[string], SongSectionRow>(
        'SELECT * FROM song_sections WHERE song_id = ? ORDER BY sort_order ASC'
      )
      .all(id)

    const arrangementRows = this.db
      .prepare<[string], SongArrangementRow>(
        'SELECT * FROM song_arrangements WHERE song_id = ? ORDER BY name ASC'
      )
      .all(id)

    return {
      song: mapSongRow(songRow),
      sections: sectionRows.map(mapSectionRow),
      arrangements: arrangementRows.map(mapArrangementRow)
    }
  }

  save(input: SaveSongInput, now: number = Date.now()): SongWithDetails {
    let savedId = ''
    const tx = this.db.transaction(() => {
      savedId = this.saveInsideTransaction(input, now)
    })
    tx()
    return this.getById(savedId)!
  }

  bulkInsert(songs: SaveSongInput[], now: number = Date.now()): number {
    let count = 0
    const tx = this.db.transaction(() => {
      for (const song of songs) {
        if (!song.title.trim()) continue
        this.saveInsideTransaction(song, now)
        count++
      }
    })
    tx()
    return count
  }

  private saveInsideTransaction(input: SaveSongInput, now: number): string {
    const id = input.id?.trim() || randomUUID()
    const existing = this.db
      .prepare<[string], { created_at: number }>('SELECT created_at FROM songs WHERE id = ?')
      .get(id)
    const createdAt = existing?.created_at ?? now

    this.db
      .prepare(
        `
        INSERT INTO songs (
          id, title, author, ccli_number, default_key, bpm, copyright, notes, default_theme_id, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          author = excluded.author,
          ccli_number = excluded.ccli_number,
          default_key = excluded.default_key,
          bpm = excluded.bpm,
          copyright = excluded.copyright,
          notes = excluded.notes,
          default_theme_id = excluded.default_theme_id,
          updated_at = excluded.updated_at
      `
      )
      .run(
        id,
        input.title.trim(),
        input.author.trim(),
        input.ccliNumber.trim(),
        input.defaultKey.trim(),
        input.bpm ?? null,
        input.copyright.trim(),
        input.notes,
        input.defaultThemeId ?? null,
        createdAt,
        now
      )

    // Replace sections cleanly
    this.db.prepare('DELETE FROM song_sections WHERE song_id = ?').run(id)
    const insertSection = this.db.prepare(
      `
      INSERT INTO song_sections (id, song_id, label, content, sort_order)
      VALUES (?, ?, ?, ?, ?)
    `
    )
    const labelToSectionId = new Map<string, string>()
    const idSet = new Set<string>()
    const orderedSectionIds: string[] = []
    const plainLyricsParts: string[] = []

    input.sections.forEach((sec, index) => {
      const secId = sec.id?.trim() || randomUUID()
      const label = sec.label.trim() || `Verse ${index + 1}`
      insertSection.run(secId, id, label, sec.content, sec.sortOrder ?? index)
      orderedSectionIds.push(secId)
      idSet.add(secId)
      if (!labelToSectionId.has(label.toLowerCase())) {
        labelToSectionId.set(label.toLowerCase(), secId)
      }
      plainLyricsParts.push(stripChords(sec.content))
    })

    // Replace arrangements cleanly (mapping any label references to actual section IDs)
    this.db.prepare('DELETE FROM song_arrangements WHERE song_id = ?').run(id)
    const insertArrangement = this.db.prepare(
      `
      INSERT INTO song_arrangements (id, song_id, name, section_order_json)
      VALUES (?, ?, ?, ?)
    `
    )
    for (const arr of input.arrangements) {
      const arrId = arr.id?.trim() || randomUUID()
      const resolvedOrder = arr.sectionOrder
        .map((entry) => {
          if (idSet.has(entry)) return entry
          return labelToSectionId.get(entry.toLowerCase()) ?? null
        })
        .filter((x): x is string => Boolean(x))
      insertArrangement.run(
        arrId,
        id,
        arr.name.trim() || 'Default',
        JSON.stringify(resolvedOrder.length > 0 ? resolvedOrder : orderedSectionIds)
      )
    }

    // Sync FTS5 index (strip ChordPro chords so lyric search matches cleanly)
    this.db.prepare('DELETE FROM songs_fts WHERE song_id = ?').run(id)
    this.db
      .prepare('INSERT INTO songs_fts (song_id, title, author, lyrics) VALUES (?, ?, ?, ?)')
      .run(id, input.title.trim(), input.author.trim(), plainLyricsParts.join('\n'))

    return id
  }

  delete(id: string): boolean {
    let deleted = false
    const tx = this.db.transaction(() => {
      const info = this.db.prepare('DELETE FROM songs WHERE id = ?').run(id)
      this.db.prepare('DELETE FROM songs_fts WHERE song_id = ?').run(id)
      deleted = info.changes > 0
    })
    tx()
    return deleted
  }

  search(query: string, limit: number = 50): SongSearchResult[] {
    const ftsQuery = buildFtsPrefixQuery(query)
    if (!ftsQuery) {
      return this.list(limit)
    }

    const rows = this.db
      .prepare<[string, number], SongSearchRow>(
        `
        SELECT
          s.id,
          s.title,
          s.author,
          s.ccli_number,
          s.default_key,
          s.updated_at,
          snippet(songs_fts, 3, '', '', '…', 12) AS snippet
        FROM songs_fts
        INNER JOIN songs s ON s.id = songs_fts.song_id
        WHERE songs_fts MATCH ?
        ORDER BY bm25(songs_fts, 0.0, 5.0, 2.0, 1.0), s.title COLLATE NOCASE ASC
        LIMIT ?
      `
      )
      .all(ftsQuery, limit)

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      author: r.author ?? '',
      ccliNumber: r.ccli_number ?? '',
      defaultKey: r.default_key ?? '',
      snippet: r.snippet ?? '',
      updatedAt: r.updated_at
    }))
  }
}

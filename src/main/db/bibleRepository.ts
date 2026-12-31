import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3'
import { formatBibleReference, parseBibleReference } from '@shared/parsers'
import type {
  BibleLookupResult,
  BibleSearchResult,
  BibleTranslation,
  BibleVerse
} from '@shared/schemas'
import { buildFtsPrefixQuery } from './songRepository'

export interface ImportBibleVerseInput {
  book: string
  chapter: number
  verse: number
  text: string
}

export interface ImportBibleTranslationInput {
  id?: string
  code: string
  name: string
  language?: string
  licenseInfo?: string
  isDefault?: boolean
  verses: ImportBibleVerseInput[]
}

interface TranslationRow {
  id: string
  code: string
  name: string
  language: string
  license_info: string
  is_default: number
  verse_count?: number
}

interface VerseRow {
  id: number
  translation_id: string
  book: string
  chapter: number
  verse: number
  text: string
}

interface BibleSearchRow {
  verse_id: number
  translation_code: string
  reference: string
  book: string
  chapter: number
  verse: number
  text: string
  snippet: string | null
}

function mapTranslationRow(row: TranslationRow): BibleTranslation {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    language: row.language ?? 'en',
    licenseInfo: row.license_info ?? '',
    isDefault: row.is_default === 1,
    verseCount: row.verse_count
  }
}

function mapVerseRow(row: VerseRow): BibleVerse {
  return {
    id: row.id,
    translationId: row.translation_id,
    book: row.book,
    chapter: row.chapter,
    verse: row.verse,
    text: row.text
  }
}

export class BibleRepository {
  constructor(private readonly db: Database.Database) {}

  listTranslations(): BibleTranslation[] {
    const rows = this.db
      .prepare<[], TranslationRow>(
        `
        SELECT
          t.id,
          t.code,
          t.name,
          t.language,
          t.license_info,
          t.is_default,
          (SELECT COUNT(*) FROM bible_verses v WHERE v.translation_id = t.id) AS verse_count
        FROM bible_translations t
        ORDER BY t.is_default DESC, t.code ASC
      `
      )
      .all()
    return rows.map(mapTranslationRow)
  }

  getTranslation(idOrCode: string): BibleTranslation | null {
    const upper = idOrCode.trim().toUpperCase()
    const row = this.db
      .prepare<[string, string], TranslationRow>(
        `
        SELECT
          t.id,
          t.code,
          t.name,
          t.language,
          t.license_info,
          t.is_default,
          (SELECT COUNT(*) FROM bible_verses v WHERE v.translation_id = t.id) AS verse_count
        FROM bible_translations t
        WHERE t.id = ? OR UPPER(t.code) = ?
        LIMIT 1
      `
      )
      .get(idOrCode.trim(), upper)
    return row ? mapTranslationRow(row) : null
  }

  getDefaultTranslation(): BibleTranslation | null {
    const row = this.db
      .prepare<[], TranslationRow>(
        `
        SELECT
          t.id,
          t.code,
          t.name,
          t.language,
          t.license_info,
          t.is_default,
          (SELECT COUNT(*) FROM bible_verses v WHERE v.translation_id = t.id) AS verse_count
        FROM bible_translations t
        ORDER BY t.is_default DESC, t.code ASC
        LIMIT 1
      `
      )
      .get()
    return row ? mapTranslationRow(row) : null
  }

  setDefaultTranslation(idOrCode: string): boolean {
    const target = this.getTranslation(idOrCode)
    if (!target) return false
    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE bible_translations SET is_default = 0 WHERE is_default = 1').run()
      this.db.prepare('UPDATE bible_translations SET is_default = 1 WHERE id = ?').run(target.id)
    })
    tx()
    return true
  }

  deleteTranslation(idOrCode: string): boolean {
    const target = this.getTranslation(idOrCode)
    if (!target) return false
    let deleted = false
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM bible_verses_fts WHERE translation_id = ?').run(target.id)
      const info = this.db.prepare('DELETE FROM bible_translations WHERE id = ?').run(target.id)
      deleted = info.changes > 0
      if (deleted && target.isDefault) {
        const next = this.db
          .prepare<[], { id: string }>('SELECT id FROM bible_translations ORDER BY code ASC LIMIT 1')
          .get()
        if (next) {
          this.db.prepare('UPDATE bible_translations SET is_default = 1 WHERE id = ?').run(next.id)
        }
      }
    })
    tx()
    return deleted
  }

  importTranslation(
    input: ImportBibleTranslationInput,
    options: { replace?: boolean } = {}
  ): { translationId: string; inserted: number; skipped: boolean } {
    const code = input.code.trim().toUpperCase()
    const existing = this.getTranslation(code)

    if (existing && !options.replace && (existing.verseCount ?? 0) >= input.verses.length && input.verses.length > 0) {
      return { translationId: existing.id, inserted: 0, skipped: true }
    }

    const translationId = existing?.id ?? input.id?.trim() ?? randomUUID()
    const hasAnyDefault = Boolean(
      this.db.prepare<[], { id: string }>('SELECT id FROM bible_translations WHERE is_default = 1 LIMIT 1').get()
    )
    const shouldBeDefault = input.isDefault ?? (!hasAnyDefault || existing?.isDefault === true)

    let inserted = 0
    const tx = this.db.transaction(() => {
      if (shouldBeDefault) {
        this.db.prepare('UPDATE bible_translations SET is_default = 0 WHERE is_default = 1').run()
      }

      this.db
        .prepare(
          `
          INSERT INTO bible_translations (id, code, name, language, license_info, is_default)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            language = excluded.language,
            license_info = excluded.license_info,
            is_default = excluded.is_default
        `
        )
        .run(
          translationId,
          code,
          input.name.trim(),
          (input.language ?? 'en').trim(),
          (input.licenseInfo ?? '').trim(),
          shouldBeDefault ? 1 : 0
        )

      this.db.prepare('DELETE FROM bible_verses WHERE translation_id = ?').run(translationId)
      this.db.prepare('DELETE FROM bible_verses_fts WHERE translation_id = ?').run(translationId)

      const insertVerse = this.db.prepare(
        `
        INSERT INTO bible_verses (translation_id, book, chapter, verse, text)
        VALUES (?, ?, ?, ?, ?)
      `
      )
      const insertFts = this.db.prepare(
        `
        INSERT INTO bible_verses_fts (verse_id, translation_id, reference, text)
        VALUES (?, ?, ?, ?)
      `
      )

      for (const v of input.verses) {
        const cleanText = v.text.trim()
        if (!cleanText) continue
        const info = insertVerse.run(translationId, v.book, v.chapter, v.verse, cleanText)
        const ref = formatBibleReference(v.book, v.chapter, v.verse)
        insertFts.run(info.lastInsertRowid, translationId, ref, cleanText)
        inserted++
      }
    })
    tx()

    return { translationId, inserted, skipped: false }
  }

  private resolveTranslation(translationCode?: string): BibleTranslation | null {
    if (translationCode && translationCode.trim()) {
      return this.getTranslation(translationCode) ?? this.getDefaultTranslation()
    }
    return this.getDefaultTranslation()
  }

  lookupReference(referenceInput: string, translationCode?: string): BibleLookupResult | null {
    const parsed = parseBibleReference(referenceInput)
    if (!parsed) return null

    const translation = this.resolveTranslation(translationCode)
    if (!translation) return null

    let rows: VerseRow[]
    if (parsed.startVerse === undefined) {
      rows = this.db
        .prepare<[string, string, number], VerseRow>(
          `
          SELECT * FROM bible_verses
          WHERE translation_id = ? AND book = ? AND chapter = ?
          ORDER BY verse ASC
        `
        )
        .all(translation.id, parsed.book, parsed.chapter)
    } else if (parsed.endVerse === undefined || parsed.endVerse === parsed.startVerse) {
      rows = this.db
        .prepare<[string, string, number, number], VerseRow>(
          `
          SELECT * FROM bible_verses
          WHERE translation_id = ? AND book = ? AND chapter = ? AND verse = ?
          ORDER BY verse ASC
        `
        )
        .all(translation.id, parsed.book, parsed.chapter, parsed.startVerse)
    } else {
      rows = this.db
        .prepare<[string, string, number, number, number], VerseRow>(
          `
          SELECT * FROM bible_verses
          WHERE translation_id = ? AND book = ? AND chapter = ? AND verse BETWEEN ? AND ?
          ORDER BY verse ASC
        `
        )
        .all(translation.id, parsed.book, parsed.chapter, parsed.startVerse, parsed.endVerse)
    }

    if (rows.length === 0) return null

    const refLabel = formatBibleReference(
      parsed.book,
      parsed.chapter,
      parsed.startVerse,
      parsed.endVerse
    )

    return {
      translation,
      reference: refLabel,
      verses: rows.map(mapVerseRow)
    }
  }

  search(query: string, translationCode?: string, limit: number = 50): BibleSearchResult[] {
    const ftsQuery = buildFtsPrefixQuery(query)
    if (!ftsQuery) return []

    const translation = this.resolveTranslation(translationCode)
    if (!translation) return []

    const rows = this.db
      .prepare<[string, string, number], BibleSearchRow>(
        `
        SELECT
          v.id AS verse_id,
          t.code AS translation_code,
          f.reference AS reference,
          v.book AS book,
          v.chapter AS chapter,
          v.verse AS verse,
          v.text AS text,
          snippet(bible_verses_fts, 3, '', '', '…', 14) AS snippet
        FROM bible_verses_fts f
        INNER JOIN bible_verses v ON v.id = f.verse_id
        INNER JOIN bible_translations t ON t.id = v.translation_id
        WHERE bible_verses_fts MATCH ? AND f.translation_id = ?
        ORDER BY bm25(bible_verses_fts, 0.0, 0.0, 2.0, 1.0), v.id ASC
        LIMIT ?
      `
      )
      .all(ftsQuery, translation.id, limit)

    return rows.map((r) => ({
      verseId: r.verse_id,
      translationCode: r.translation_code,
      reference: r.reference,
      book: r.book,
      chapter: r.chapter,
      verse: r.verse,
      text: r.text,
      snippet: r.snippet ?? r.text
    }))
  }

  listBooks(translationCode?: string): string[] {
    const translation = this.resolveTranslation(translationCode)
    if (!translation) return []
    const rows = this.db
      .prepare<[string], { book: string }>(
        `
        SELECT book FROM bible_verses
        WHERE translation_id = ?
        GROUP BY book
        ORDER BY MIN(id) ASC
      `
      )
      .all(translation.id)
    return rows.map((r) => r.book)
  }

  listChapters(book: string, translationCode?: string): number[] {
    const translation = this.resolveTranslation(translationCode)
    if (!translation) return []
    const rows = this.db
      .prepare<[string, string], { chapter: number }>(
        `
        SELECT DISTINCT chapter FROM bible_verses
        WHERE translation_id = ? AND book = ?
        ORDER BY chapter ASC
      `
      )
      .all(translation.id, book)
    return rows.map((r) => r.chapter)
  }

  getChapter(book: string, chapter: number, translationCode?: string): BibleVerse[] {
    const translation = this.resolveTranslation(translationCode)
    if (!translation) return []
    const rows = this.db
      .prepare<[string, string, number], VerseRow>(
        `
        SELECT * FROM bible_verses
        WHERE translation_id = ? AND book = ? AND chapter = ?
        ORDER BY verse ASC
      `
      )
      .all(translation.id, book, chapter)
    return rows.map(mapVerseRow)
  }
}

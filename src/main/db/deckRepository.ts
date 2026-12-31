import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3'
import type { Deck } from '@shared/schemas'

interface DeckRow {
  id: string
  source_type: 'pdf' | 'pptx'
  name: string
  slide_count: number
  slides_dir: string
  created_at: number
}

function mapDeckRow(row: DeckRow): Deck {
  return {
    id: row.id,
    sourceType: row.source_type,
    name: row.name,
    slideCount: row.slide_count,
    slidesDir: row.slides_dir,
    createdAt: row.created_at
  }
}

export interface CreateDeckInput {
  id?: string
  sourceType: 'pdf' | 'pptx'
  name: string
  slideCount: number
  slidesDir: string
}

export class DeckRepository {
  constructor(private readonly db: Database.Database) {}

  list(): Deck[] {
    const rows = this.db
      .prepare<[], DeckRow>('SELECT * FROM decks ORDER BY created_at DESC')
      .all()
    return rows.map(mapDeckRow)
  }

  getById(id: string): Deck | null {
    const row = this.db
      .prepare<[string], DeckRow>('SELECT * FROM decks WHERE id = ?')
      .get(id)
    return row ? mapDeckRow(row) : null
  }

  create(input: CreateDeckInput, now: number = Date.now()): Deck {
    const id = input.id?.trim() || randomUUID()
    this.db
      .prepare(
        `
        INSERT INTO decks (id, source_type, name, slide_count, slides_dir, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      )
      .run(id, input.sourceType, input.name.trim(), input.slideCount, input.slidesDir, now)
    return this.getById(id)!
  }

  rename(id: string, name: string): Deck | null {
    const existing = this.getById(id)
    if (!existing) return null
    this.db.prepare('UPDATE decks SET name = ? WHERE id = ?').run(name.trim(), id)
    return this.getById(id)
  }

  delete(id: string): Deck | null {
    const existing = this.getById(id)
    if (!existing) return null
    this.db.prepare('DELETE FROM decks WHERE id = ?').run(id)
    return existing
  }
}

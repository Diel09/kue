import { mkdirSync } from 'fs'
import { dirname } from 'path'
import Database from 'better-sqlite3'
import { LiveStateSchema, type LiveState } from '@shared/schemas'
import { MIGRATIONS } from './migrations'

export function openDatabase(dbPath: string): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true })

  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('synchronous = NORMAL')
  db.pragma('temp_store = MEMORY')

  runMigrations(db)
  return db
}

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `)

  const appliedStmt = db.prepare<[string], { id: string }>(
    'SELECT id FROM schema_migrations WHERE id = ?'
  )
  const recordStmt = db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)')

  const applyAll = db.transaction(() => {
    const now = Date.now()
    for (const migration of MIGRATIONS) {
      const existing = appliedStmt.get(migration.id)
      if (!existing) {
        db.exec(migration.sql)
        recordStmt.run(migration.id, now)
      }
    }
  })

  applyAll()
}

export function saveSnapshot(db: Database.Database, state: LiveState): void {
  const stmt = db.prepare(`
    INSERT INTO app_state_snapshots (id, live_state_json, updated_at)
    VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      live_state_json = excluded.live_state_json,
      updated_at = excluded.updated_at
  `)
  stmt.run(JSON.stringify(state), state.updatedAt)
}

export function loadSnapshot(db: Database.Database): LiveState | null {
  const row = db
    .prepare<[], { live_state_json: string }>(
      'SELECT live_state_json FROM app_state_snapshots WHERE id = 1'
    )
    .get()

  if (!row) return null

  try {
    const parsedJson: unknown = JSON.parse(row.live_state_json)
    const result = LiveStateSchema.safeParse(parsedJson)
    return result.success ? result.data : null
  } catch {
    return null
  }
}

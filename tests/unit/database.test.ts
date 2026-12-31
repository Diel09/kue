import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type Database from 'better-sqlite3'
import { createInitialLiveState } from '@shared/schemas'
import { loadSnapshot, openDatabase, runMigrations, saveSnapshot } from '../../src/main/db/database'
import { MIGRATIONS } from '../../src/main/db/migrations'

describe('SQLite WAL database and migrations', () => {
  let tempDir: string
  let dbPath: string
  let db: Database.Database

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'church-screen-test-'))
    dbPath = join(tempDir, 'church_screen.db')
    db = openDatabase(dbPath)
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('enables WAL mode and foreign_keys', () => {
    const journalMode = db.pragma('journal_mode', { simple: true })
    const foreignKeys = db.pragma('foreign_keys', { simple: true })
    expect(journalMode).toBe('wal')
    expect(foreignKeys).toBe(1)
  })

  it('creates all TRD core tables and FTS5 virtual tables', () => {
    const rows = db
      .prepare<[], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')"
      )
      .all()
    const names = new Set(rows.map((r) => r.name))

    for (const table of [
      'settings',
      'themes',
      'songs',
      'song_sections',
      'song_arrangements',
      'songs_fts',
      'bible_translations',
      'bible_verses',
      'bible_verses_fts',
      'media_assets',
      'decks',
      'schedules',
      'schedule_items',
      'remote_sessions',
      'app_state_snapshots',
      'schema_migrations'
    ]) {
      expect(names.has(table)).toBe(true)
    }
  })

  it('runs migrations idempotently', () => {
    expect(() => runMigrations(db)).not.toThrow()
    const count = db
      .prepare<[], { c: number }>('SELECT COUNT(*) as c FROM schema_migrations')
      .get()
    expect(count?.c).toBe(MIGRATIONS.length)
  })

  it('enforces cascading deletes on songs -> song_sections', () => {
    const now = Date.now()
    db.prepare(
      'INSERT INTO songs (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run('song-1', 'Test Song', now, now)
    db.prepare(
      'INSERT INTO song_sections (id, song_id, label, content, sort_order) VALUES (?, ?, ?, ?, ?)'
    ).run('sec-1', 'song-1', 'Verse 1', 'Hello world', 0)

    db.prepare('DELETE FROM songs WHERE id = ?').run('song-1')

    const remaining = db
      .prepare<[], { c: number }>('SELECT COUNT(*) as c FROM song_sections')
      .get()
    expect(remaining?.c).toBe(0)
  })

  it('round-trips LiveState through app_state_snapshots', () => {
    expect(loadSnapshot(db)).toBeNull()

    const state = createInitialLiveState(1700000000000)
    state.version = 7
    state.operatorLock = true
    state.safety.blackout = true
    state.live.title = 'Sermon Notes'

    saveSnapshot(db, state)
    const loaded = loadSnapshot(db)
    expect(loaded).toEqual(state)
  })
})

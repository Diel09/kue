import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_THEME_CONFIG } from '@shared/schemas'
import { openDatabase } from '../../src/main/db/database'
import {
  ScheduleRepository,
  SettingsRepository,
  ThemeRepository
} from '../../src/main/db/repositories'
import type Database from 'better-sqlite3'

describe('SQLite repositories', () => {
  let tempDir: string
  let db: Database.Database

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'church-screen-repo-'))
    db = openDatabase(join(tempDir, 'test.db'))
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('persists display assignment in SettingsRepository', () => {
    const repo = new SettingsRepository(db)
    expect(repo.getDisplayAssignment()).toEqual({
      audienceDisplayId: null,
      stageDisplayId: null
    })

    repo.setDisplayAssignment({ audienceDisplayId: 2, stageDisplayId: 3 })
    expect(repo.getDisplayAssignment()).toEqual({
      audienceDisplayId: 2,
      stageDisplayId: 3
    })
  })

  it('seeds default theme, supports CRUD, and guards default delete', () => {
    const repo = new ThemeRepository(db)
    const def = repo.ensureDefaultTheme()
    expect(def.id).toBe('default')
    expect(def.isDefault).toBe(true)

    // Idempotent seed
    expect(repo.ensureDefaultTheme().id).toBe('default')

    const custom = repo.save({
      name: 'Warm Gold',
      config: { ...DEFAULT_THEME_CONFIG, textColor: '#f5d061', fontSizePx: 64 }
    })
    expect(repo.list()).toHaveLength(2)
    expect(repo.getById(custom.id)?.config.textColor).toBe('#f5d061')

    expect(repo.delete('default').deleted).toBe(false)
    expect(repo.setDefault(custom.id)).toBe(true)
    expect(repo.getById(custom.id)?.isDefault).toBe(true)

    expect(repo.delete(custom.id).deleted).toBe(true)
    expect(repo.getById('default')?.isDefault).toBe(true)
  })

  it('supports Schedule CRUD, item reordering, and cascade delete', () => {
    const repo = new ScheduleRepository(db)
    const sched = repo.create({ name: 'Sunday Morning', serviceDate: '2026-12-31' })
    expect(repo.list()).toHaveLength(1)

    const a = repo.addItem({
      scheduleId: sched.id,
      itemType: 'heading',
      titleOverride: 'Welcome'
    })
    const b = repo.addItem({
      scheduleId: sched.id,
      itemType: 'song',
      titleOverride: 'Amazing Grace'
    })
    const c = repo.addItem({
      scheduleId: sched.id,
      itemType: 'scripture',
      titleOverride: 'John 3:16'
    })

    repo.reorderItems(sched.id, [c.id, a.id, b.id])
    const fetched = repo.getById(sched.id)
    expect(fetched?.items.map((i) => i.id)).toEqual([c.id, a.id, b.id])

    repo.updateItem(a.id, { titleOverride: 'Call to Worship', speakerNotes: 'Stand up' })
    expect(repo.getById(sched.id)?.items[1]?.titleOverride).toBe('Call to Worship')

    expect(repo.removeItem(b.id)).toBe(true)
    expect(repo.getById(sched.id)?.items.map((i) => i.sortOrder)).toEqual([0, 1])

    expect(repo.delete(sched.id)).toBe(true)
    expect(repo.getById(sched.id)).toBeNull()
  })
})

import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3'
import {
  DEFAULT_THEME_CONFIG,
  ThemeConfigSchema,
  createDefaultTheme,
  type ContentItemType,
  type DisplayAssignment,
  type RemoteServerConfig,
  type Schedule,
  type ScheduleItem,
  type ScheduleWithItems,
  type Theme,
  type ThemeConfig
} from '@shared/schemas'

export const SETTINGS_KEYS = {
  DISPLAY_ASSIGNMENT: 'displays.assignment',
  REMOTE_CONFIG: 'remote.config',
  LAST_EXIT_CLEAN: 'app.lastExitClean'
} as const

export class SettingsRepository {
  constructor(private readonly db: Database.Database) {}

  get<T>(key: string, fallback: T): T {
    const row = this.db
      .prepare<[string], { value_json: string }>('SELECT value_json FROM settings WHERE key = ?')
      .get(key)
    if (!row) return fallback
    try {
      return JSON.parse(row.value_json) as T
    } catch {
      return fallback
    }
  }

  set(key: string, value: unknown, now: number = Date.now()): void {
    this.db
      .prepare(
        `
        INSERT INTO settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_at = excluded.updated_at
      `
      )
      .run(key, JSON.stringify(value), now)
  }

  getDisplayAssignment(): DisplayAssignment {
    return this.get<DisplayAssignment>(SETTINGS_KEYS.DISPLAY_ASSIGNMENT, {
      audienceDisplayId: null,
      stageDisplayId: null
    })
  }

  setDisplayAssignment(assignment: DisplayAssignment): void {
    this.set(SETTINGS_KEYS.DISPLAY_ASSIGNMENT, assignment)
  }

  getRemoteConfig(): RemoteServerConfig {
    return this.get<RemoteServerConfig>(SETTINGS_KEYS.REMOTE_CONFIG, {
      port: 4820,
      bindAddress: '0.0.0.0'
    })
  }

  setRemoteConfig(config: RemoteServerConfig): void {
    this.set(SETTINGS_KEYS.REMOTE_CONFIG, config)
  }

  getLastExitClean(): boolean {
    return this.get<boolean>(SETTINGS_KEYS.LAST_EXIT_CLEAN, true)
  }

  setLastExitClean(clean: boolean): void {
    this.set(SETTINGS_KEYS.LAST_EXIT_CLEAN, clean)
  }
}

interface ThemeRow {
  id: string
  name: string
  config_json: string
  is_default: number
  created_at: number
  updated_at: number
}

function mapThemeRow(row: ThemeRow): Theme {
  let config: ThemeConfig = DEFAULT_THEME_CONFIG
  try {
    const parsed = ThemeConfigSchema.safeParse(JSON.parse(row.config_json))
    if (parsed.success) config = parsed.data
  } catch {
    config = DEFAULT_THEME_CONFIG
  }
  return {
    id: row.id,
    name: row.name,
    config,
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export interface SaveThemeInput {
  id?: string
  name: string
  config: ThemeConfig
  isDefault?: boolean
}

export class ThemeRepository {
  constructor(private readonly db: Database.Database) {}

  ensureDefaultTheme(): Theme {
    const existing = this.getById('default')
    if (existing) return existing
    const def = createDefaultTheme()
    this.db
      .prepare(
        `
        INSERT INTO themes (id, name, config_json, is_default, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
      `
      )
      .run(def.id, def.name, JSON.stringify(def.config), def.createdAt, def.updatedAt)
    return def
  }

  list(): Theme[] {
    const rows = this.db
      .prepare<[], ThemeRow>('SELECT * FROM themes ORDER BY is_default DESC, name ASC')
      .all()
    return rows.map(mapThemeRow)
  }

  getById(id: string): Theme | null {
    const row = this.db.prepare<[string], ThemeRow>('SELECT * FROM themes WHERE id = ?').get(id)
    return row ? mapThemeRow(row) : null
  }

  save(input: SaveThemeInput, now: number = Date.now()): Theme {
    const id = input.id?.trim() || randomUUID()
    const validatedConfig = ThemeConfigSchema.parse(input.config)
    const existing = this.getById(id)
    const isDefault = input.isDefault ?? existing?.isDefault ?? false
    const createdAt = existing?.createdAt ?? now

    const tx = this.db.transaction(() => {
      if (isDefault) {
        this.db.prepare('UPDATE themes SET is_default = 0 WHERE is_default = 1').run()
      }
      this.db
        .prepare(
          `
          INSERT INTO themes (id, name, config_json, is_default, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            config_json = excluded.config_json,
            is_default = excluded.is_default,
            updated_at = excluded.updated_at
        `
        )
        .run(id, input.name.trim(), JSON.stringify(validatedConfig), isDefault ? 1 : 0, createdAt, now)
    })

    tx()
    return this.getById(id)!
  }

  setDefault(id: string): boolean {
    const existing = this.getById(id)
    if (!existing) return false
    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE themes SET is_default = 0 WHERE is_default = 1').run()
      this.db.prepare('UPDATE themes SET is_default = 1, updated_at = ? WHERE id = ?').run(Date.now(), id)
    })
    tx()
    return true
  }

  delete(id: string): { deleted: boolean; reason?: string } {
    if (id === 'default') {
      return { deleted: false, reason: 'The built-in default theme cannot be deleted.' }
    }
    const existing = this.getById(id)
    if (!existing) return { deleted: false, reason: 'Theme not found.' }

    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM themes WHERE id = ?').run(id)
      if (existing.isDefault) {
        this.db.prepare("UPDATE themes SET is_default = 1 WHERE id = 'default'").run()
      }
    })
    tx()
    return { deleted: true }
  }
}

interface ScheduleRow {
  id: string
  name: string
  service_date: string | null
  created_at: number
  updated_at: number
}

interface ScheduleItemRow {
  id: string
  schedule_id: string
  item_type: ContentItemType
  ref_id: string | null
  payload_json: string | null
  title_override: string | null
  theme_override_id: string | null
  speaker_notes: string
  sort_order: number
}

function mapScheduleRow(row: ScheduleRow): Schedule {
  return {
    id: row.id,
    name: row.name,
    serviceDate: row.service_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapScheduleItemRow(row: ScheduleItemRow): ScheduleItem {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    itemType: row.item_type,
    refId: row.ref_id,
    payloadJson: row.payload_json,
    titleOverride: row.title_override,
    themeOverrideId: row.theme_override_id,
    speakerNotes: row.speaker_notes ?? '',
    sortOrder: row.sort_order
  }
}

export interface CreateScheduleInput {
  name: string
  serviceDate?: string | null
}

export interface UpdateScheduleInput {
  name?: string
  serviceDate?: string | null
}

export interface AddScheduleItemInput {
  scheduleId: string
  itemType: ContentItemType
  refId?: string | null
  payloadJson?: string | null
  titleOverride?: string | null
  themeOverrideId?: string | null
  speakerNotes?: string
  insertIndex?: number
}

export interface UpdateScheduleItemInput {
  titleOverride?: string | null
  payloadJson?: string | null
  themeOverrideId?: string | null
  speakerNotes?: string
}

export class ScheduleRepository {
  constructor(private readonly db: Database.Database) {}

  list(): Schedule[] {
    const rows = this.db
      .prepare<[], ScheduleRow>('SELECT * FROM schedules ORDER BY updated_at DESC, created_at DESC')
      .all()
    return rows.map(mapScheduleRow)
  }

  getById(id: string): ScheduleWithItems | null {
    const scheduleRow = this.db
      .prepare<[string], ScheduleRow>('SELECT * FROM schedules WHERE id = ?')
      .get(id)
    if (!scheduleRow) return null
    const itemRows = this.db
      .prepare<[string], ScheduleItemRow>(
        'SELECT * FROM schedule_items WHERE schedule_id = ? ORDER BY sort_order ASC'
      )
      .all(id)
    return {
      schedule: mapScheduleRow(scheduleRow),
      items: itemRows.map(mapScheduleItemRow)
    }
  }

  create(input: CreateScheduleInput, now: number = Date.now()): Schedule {
    const id = randomUUID()
    const name = input.name.trim()
    const serviceDate = input.serviceDate ?? null
    this.db
      .prepare(
        `
        INSERT INTO schedules (id, name, service_date, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `
      )
      .run(id, name, serviceDate, now, now)
    return { id, name, serviceDate, createdAt: now, updatedAt: now }
  }

  update(id: string, input: UpdateScheduleInput, now: number = Date.now()): Schedule | null {
    const existing = this.db
      .prepare<[string], ScheduleRow>('SELECT * FROM schedules WHERE id = ?')
      .get(id)
    if (!existing) return null

    const name = input.name !== undefined ? input.name.trim() : existing.name
    const serviceDate =
      input.serviceDate !== undefined ? input.serviceDate : existing.service_date

    this.db
      .prepare('UPDATE schedules SET name = ?, service_date = ?, updated_at = ? WHERE id = ?')
      .run(name, serviceDate, now, id)

    return {
      id,
      name,
      serviceDate,
      createdAt: existing.created_at,
      updatedAt: now
    }
  }

  delete(id: string): boolean {
    const info = this.db.prepare('DELETE FROM schedules WHERE id = ?').run(id)
    return info.changes > 0
  }

  addItem(input: AddScheduleItemInput, now: number = Date.now()): ScheduleItem {
    const id = randomUUID()

    const tx = this.db.transaction(() => {
      const existing = this.db
        .prepare<[string], { id: string }>(
          'SELECT id FROM schedule_items WHERE schedule_id = ? ORDER BY sort_order ASC'
        )
        .all(input.scheduleId)

      const insertAt =
        input.insertIndex !== undefined
          ? Math.max(0, Math.min(input.insertIndex, existing.length))
          : existing.length

      this.db
        .prepare(
          `
          INSERT INTO schedule_items
            (id, schedule_id, item_type, ref_id, payload_json, title_override, theme_override_id, speaker_notes, sort_order)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .run(
          id,
          input.scheduleId,
          input.itemType,
          input.refId ?? null,
          input.payloadJson ?? null,
          input.titleOverride ?? null,
          input.themeOverrideId ?? null,
          input.speakerNotes ?? '',
          insertAt
        )

      const orderedIds = existing.map((r) => r.id)
      orderedIds.splice(insertAt, 0, id)
      const updateOrder = this.db.prepare(
        'UPDATE schedule_items SET sort_order = ? WHERE id = ? AND schedule_id = ?'
      )
      orderedIds.forEach((itemId, index) => {
        updateOrder.run(index, itemId, input.scheduleId)
      })

      this.db.prepare('UPDATE schedules SET updated_at = ? WHERE id = ?').run(now, input.scheduleId)
    })

    tx()
    const row = this.db
      .prepare<[string], ScheduleItemRow>('SELECT * FROM schedule_items WHERE id = ?')
      .get(id)!
    return mapScheduleItemRow(row)
  }

  updateItem(
    id: string,
    input: UpdateScheduleItemInput,
    now: number = Date.now()
  ): ScheduleItem | null {
    const existing = this.db
      .prepare<[string], ScheduleItemRow>('SELECT * FROM schedule_items WHERE id = ?')
      .get(id)
    if (!existing) return null

    const titleOverride =
      input.titleOverride !== undefined ? input.titleOverride : existing.title_override
    const payloadJson = input.payloadJson !== undefined ? input.payloadJson : existing.payload_json
    const themeOverrideId =
      input.themeOverrideId !== undefined ? input.themeOverrideId : existing.theme_override_id
    const speakerNotes =
      input.speakerNotes !== undefined ? input.speakerNotes : existing.speaker_notes

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `
          UPDATE schedule_items
          SET title_override = ?, payload_json = ?, theme_override_id = ?, speaker_notes = ?
          WHERE id = ?
        `
        )
        .run(titleOverride, payloadJson, themeOverrideId, speakerNotes, id)
      this.db
        .prepare('UPDATE schedules SET updated_at = ? WHERE id = ?')
        .run(now, existing.schedule_id)
    })

    tx()
    const updated = this.db
      .prepare<[string], ScheduleItemRow>('SELECT * FROM schedule_items WHERE id = ?')
      .get(id)!
    return mapScheduleItemRow(updated)
  }

  removeItem(id: string, now: number = Date.now()): boolean {
    const existing = this.db
      .prepare<[string], ScheduleItemRow>('SELECT * FROM schedule_items WHERE id = ?')
      .get(id)
    if (!existing) return false

    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM schedule_items WHERE id = ?').run(id)
      const remaining = this.db
        .prepare<[string], { id: string }>(
          'SELECT id FROM schedule_items WHERE schedule_id = ? ORDER BY sort_order ASC'
        )
        .all(existing.schedule_id)
      const updateOrder = this.db.prepare(
        'UPDATE schedule_items SET sort_order = ? WHERE id = ?'
      )
      remaining.forEach((row, index) => updateOrder.run(index, row.id))
      this.db
        .prepare('UPDATE schedules SET updated_at = ? WHERE id = ?')
        .run(now, existing.schedule_id)
    })

    tx()
    return true
  }

  reorderItems(scheduleId: string, orderedItemIds: string[], now: number = Date.now()): void {
    const tx = this.db.transaction(() => {
      const updateOrder = this.db.prepare(
        'UPDATE schedule_items SET sort_order = ? WHERE id = ? AND schedule_id = ?'
      )
      orderedItemIds.forEach((itemId, index) => {
        updateOrder.run(index, itemId, scheduleId)
      })
      this.db.prepare('UPDATE schedules SET updated_at = ? WHERE id = ?').run(now, scheduleId)
    })
    tx()
  }
}

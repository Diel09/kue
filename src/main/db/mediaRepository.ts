import type Database from 'better-sqlite3'
import type { MediaAsset } from '@shared/schemas'

interface MediaAssetRow {
  id: string
  type: 'image' | 'video'
  name: string
  file_path: string
  thumbnail_path: string | null
  duration_sec: number | null
  width: number | null
  height: number | null
  file_size_bytes: number | null
  created_at: number
}

function mapMediaRow(row: MediaAssetRow): MediaAsset {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    filePath: row.file_path,
    thumbnailPath: row.thumbnail_path,
    durationSec: row.duration_sec,
    width: row.width,
    height: row.height,
    fileSizeBytes: row.file_size_bytes,
    createdAt: row.created_at
  }
}

export interface CreateMediaAssetInput {
  id: string
  type: 'image' | 'video'
  name: string
  filePath: string
  thumbnailPath?: string | null
  durationSec?: number | null
  width?: number | null
  height?: number | null
  fileSizeBytes?: number | null
  createdAt?: number
}

export interface UpdateMediaMetadataInput {
  thumbnailPath?: string | null
  durationSec?: number | null
  width?: number | null
  height?: number | null
}

export class MediaRepository {
  constructor(private readonly db: Database.Database) {}

  list(type?: 'image' | 'video'): MediaAsset[] {
    if (type) {
      const rows = this.db
        .prepare('SELECT * FROM media_assets WHERE type = ? ORDER BY created_at DESC')
        .all(type) as MediaAssetRow[]
      return rows.map(mapMediaRow)
    }
    const rows = this.db
      .prepare('SELECT * FROM media_assets ORDER BY created_at DESC')
      .all() as MediaAssetRow[]
    return rows.map(mapMediaRow)
  }

  getById(id: string): MediaAsset | null {
    const row = this.db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as
      | MediaAssetRow
      | undefined
    return row ? mapMediaRow(row) : null
  }

  create(input: CreateMediaAssetInput): MediaAsset {
    const createdAt = input.createdAt ?? Date.now()
    this.db
      .prepare(
        `INSERT INTO media_assets (
          id, type, name, file_path, thumbnail_path,
          duration_sec, width, height, file_size_bytes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.id,
        input.type,
        input.name,
        input.filePath,
        input.thumbnailPath ?? null,
        input.durationSec ?? null,
        input.width ?? null,
        input.height ?? null,
        input.fileSizeBytes ?? null,
        createdAt
      )
    return this.getById(input.id)!
  }

  updateMetadata(id: string, patch: UpdateMediaMetadataInput): MediaAsset | null {
    const existing = this.getById(id)
    if (!existing) return null

    const thumbnailPath =
      patch.thumbnailPath !== undefined ? patch.thumbnailPath : existing.thumbnailPath
    const durationSec =
      patch.durationSec !== undefined ? patch.durationSec : existing.durationSec
    const width = patch.width !== undefined ? patch.width : existing.width
    const height = patch.height !== undefined ? patch.height : existing.height

    this.db
      .prepare(
        `UPDATE media_assets
         SET thumbnail_path = ?, duration_sec = ?, width = ?, height = ?
         WHERE id = ?`
      )
      .run(thumbnailPath, durationSec, width, height, id)

    return this.getById(id)
  }

  rename(id: string, name: string): MediaAsset | null {
    const trimmed = name.trim()
    if (!trimmed) return this.getById(id)
    const info = this.db
      .prepare('UPDATE media_assets SET name = ? WHERE id = ?')
      .run(trimmed, id)
    if (info.changes === 0) return null
    return this.getById(id)
  }

  delete(id: string): MediaAsset | null {
    const existing = this.getById(id)
    if (!existing) return null
    this.db.prepare('DELETE FROM media_assets WHERE id = ?').run(id)
    return existing
  }
}

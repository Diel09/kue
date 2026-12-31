import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3'
import type { RemoteRole } from '@shared/schemas'

export interface RemoteSessionRecord {
  id: string
  deviceLabel: string
  role: RemoteRole
  tokenHash: string
  lastIp: string | null
  lastSeenAt: number
  createdAt: number
  revokedAt: number | null
}

interface RemoteSessionRow {
  id: string
  device_label: string
  role: RemoteRole
  token_hash: string
  last_ip: string | null
  last_seen_at: number
  created_at: number
  revoked_at: number | null
}

function mapRow(row: RemoteSessionRow): RemoteSessionRecord {
  return {
    id: row.id,
    deviceLabel: row.device_label,
    role: row.role,
    tokenHash: row.token_hash,
    lastIp: row.last_ip,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at
  }
}

export interface CreateRemoteSessionInput {
  id?: string
  deviceLabel: string
  role: RemoteRole
  tokenHash: string
  lastIp?: string | null
}

export class RemoteSessionRepository {
  constructor(private readonly db: Database.Database) {}

  create(input: CreateRemoteSessionInput, now: number = Date.now()): RemoteSessionRecord {
    const id = input.id ?? randomUUID()
    const deviceLabel = input.deviceLabel.trim().slice(0, 64) || 'Tablet'
    const lastIp = input.lastIp ?? null

    this.db
      .prepare(
        `
        INSERT INTO remote_sessions
          (id, device_label, role, token_hash, last_ip, last_seen_at, created_at, revoked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(id, deviceLabel, input.role, input.tokenHash, lastIp, now, now)

    return {
      id,
      deviceLabel,
      role: input.role,
      tokenHash: input.tokenHash,
      lastIp,
      lastSeenAt: now,
      createdAt: now,
      revokedAt: null
    }
  }

  findActiveByTokenHash(tokenHash: string): RemoteSessionRecord | null {
    const row = this.db
      .prepare<[string], RemoteSessionRow>(
        'SELECT * FROM remote_sessions WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1'
      )
      .get(tokenHash)
    return row ? mapRow(row) : null
  }

  touch(id: string, lastIp: string | null, now: number = Date.now()): void {
    this.db
      .prepare('UPDATE remote_sessions SET last_seen_at = ?, last_ip = COALESCE(?, last_ip) WHERE id = ?')
      .run(now, lastIp, id)
  }

  listActive(): RemoteSessionRecord[] {
    const rows = this.db
      .prepare<[], RemoteSessionRow>(
        'SELECT * FROM remote_sessions WHERE revoked_at IS NULL ORDER BY last_seen_at DESC, created_at DESC'
      )
      .all()
    return rows.map(mapRow)
  }

  revoke(id: string, now: number = Date.now()): boolean {
    const info = this.db
      .prepare('UPDATE remote_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .run(now, id)
    return info.changes > 0
  }
}

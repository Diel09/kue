import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto'
import type { RemoteRole } from '@shared/schemas'
import type {
  RemoteSessionRecord,
  RemoteSessionRepository
} from '../db/remoteSessionRepository'

interface HashedPin {
  plaintext: string
  salt: Buffer
  hash: Buffer
}

const SCRYPT_KEY_LEN = 32
const DEFAULT_PIN_LENGTH = 6

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

function generateNumericPin(length: number = DEFAULT_PIN_LENGTH): string {
  const min = 10 ** (length - 1)
  const max = 10 ** length
  return String(randomInt(min, max))
}

function hashPin(plaintext: string): HashedPin {
  const salt = randomBytes(16)
  const hash = scryptSync(plaintext, salt, SCRYPT_KEY_LEN)
  return { plaintext, salt, hash }
}

function verifyHashedPin(candidate: string, target: HashedPin): boolean {
  const normalized = candidate.trim()
  if (!/^\d{4,6}$/.test(normalized)) return false
  const derived = scryptSync(normalized, target.salt, SCRYPT_KEY_LEN)
  return derived.length === target.hash.length && timingSafeEqual(derived, target.hash)
}

export class AuthService {
  private operatorPin: HashedPin
  private presenterPin: HashedPin

  constructor(private readonly sessionRepo: RemoteSessionRepository) {
    this.operatorPin = hashPin(generateNumericPin())
    this.presenterPin = hashPin(this.generateDistinctPin(this.operatorPin.plaintext))
  }

  private generateDistinctPin(otherPin: string): string {
    let candidate = generateNumericPin()
    while (candidate === otherPin) {
      candidate = generateNumericPin()
    }
    return candidate
  }

  getPins(): { operatorPin: string; presenterPin: string } {
    return {
      operatorPin: this.operatorPin.plaintext,
      presenterPin: this.presenterPin.plaintext
    }
  }

  regeneratePins(role?: RemoteRole): { operatorPin: string; presenterPin: string } {
    if (!role || role === 'operator') {
      const next = this.generateDistinctPin(this.presenterPin.plaintext)
      this.operatorPin = hashPin(next)
    }
    if (!role || role === 'presenter') {
      const next = this.generateDistinctPin(this.operatorPin.plaintext)
      this.presenterPin = hashPin(next)
    }
    return this.getPins()
  }

  verifyPin(candidate: string): RemoteRole | null {
    const matchOperator = verifyHashedPin(candidate, this.operatorPin)
    const matchPresenter = verifyHashedPin(candidate, this.presenterPin)
    if (matchOperator) return 'operator'
    if (matchPresenter) return 'presenter'
    return null
  }

  createSession(
    role: RemoteRole,
    deviceLabel: string,
    ip: string | null
  ): { token: string; session: RemoteSessionRecord } {
    const token = randomBytes(32).toString('base64url')
    const tokenHash = hashSessionToken(token)
    const session = this.sessionRepo.create({
      deviceLabel,
      role,
      tokenHash,
      lastIp: ip
    })
    return { token, session }
  }

  authenticateToken(token: string | null | undefined): RemoteSessionRecord | null {
    if (!token || typeof token !== 'string') return null
    const trimmed = token.trim()
    if (!trimmed) return null
    const tokenHash = hashSessionToken(trimmed)
    return this.sessionRepo.findActiveByTokenHash(tokenHash)
  }

  touchSession(id: string, ip: string | null): void {
    this.sessionRepo.touch(id, ip)
  }

  revokeSession(deviceId: string): boolean {
    return this.sessionRepo.revoke(deviceId)
  }
}

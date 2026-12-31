import type { Role, WsCommandType } from '../schemas'

export interface RbacRule {
  host: boolean
  operator: boolean
  presenter: boolean
  blockedByOperatorLock: boolean
}

/**
 * Authoritative RBAC matrix matching TRD §5.4.
 * Note: `operatorLock` blocks remote roles (`operator`, `presenter`) only; `host` always retains control.
 */
export const RBAC_MATRIX: Record<WsCommandType, RbacRule> = {
  'live.next': { host: true, operator: true, presenter: true, blockedByOperatorLock: true },
  'live.prev': { host: true, operator: true, presenter: true, blockedByOperatorLock: true },
  'live.gotoSlide': { host: true, operator: true, presenter: true, blockedByOperatorLock: true },
  'preview.load': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'preview.gotoSlide': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'live.push': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'live.setSafety': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'live.setTransition': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'live.setTheme': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'live.setBackground': {
    host: true,
    operator: true,
    presenter: false,
    blockedByOperatorLock: true
  },
  'media.control': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'timer.control': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'alert.audience': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'alert.stage': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'alert.clear': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'schedule.reorder': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'schedule.addItem': { host: true, operator: true, presenter: false, blockedByOperatorLock: true },
  'schedule.removeItem': {
    host: true,
    operator: true,
    presenter: false,
    blockedByOperatorLock: true
  },
  'host.setOperatorLock': {
    host: true,
    operator: false,
    presenter: false,
    blockedByOperatorLock: false
  },
  'host.revokeDevice': {
    host: true,
    operator: false,
    presenter: false,
    blockedByOperatorLock: false
  },
  'host.regeneratePins': {
    host: true,
    operator: false,
    presenter: false,
    blockedByOperatorLock: false
  },
  'host.setDisplays': {
    host: true,
    operator: false,
    presenter: false,
    blockedByOperatorLock: false
  },
  'host.setActiveSchedule': {
    host: true,
    operator: false,
    presenter: false,
    blockedByOperatorLock: false
  }
}

export type AuthorizationResult =
  | { allowed: true }
  | { allowed: false; code: 'FORBIDDEN_ROLE' | 'OPERATOR_LOCKED'; message: string }

export function authorizeCommand(
  role: Role,
  commandType: WsCommandType,
  operatorLock: boolean
): AuthorizationResult {
  const rule = RBAC_MATRIX[commandType]

  if (!rule[role]) {
    return {
      allowed: false,
      code: 'FORBIDDEN_ROLE',
      message: `Role "${role}" is not permitted to execute "${commandType}".`
    }
  }

  if (role !== 'host' && operatorLock && rule.blockedByOperatorLock) {
    return {
      allowed: false,
      code: 'OPERATOR_LOCKED',
      message: 'Locked by Main Operator'
    }
  }

  return { allowed: true }
}

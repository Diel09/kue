import { describe, expect, it } from 'vitest'
import { authorizeCommand } from '@shared/state'

describe('RBAC matrix and operatorLock', () => {
  it('allows presenter to advance slides when unlocked', () => {
    expect(authorizeCommand('presenter', 'live.next', false)).toEqual({ allowed: true })
    expect(authorizeCommand('presenter', 'live.prev', false)).toEqual({ allowed: true })
    expect(authorizeCommand('presenter', 'live.gotoSlide', false)).toEqual({ allowed: true })
  })

  it('blocks presenter from safety, push, media, timer, alert, and host commands', () => {
    for (const cmd of [
      'live.setSafety',
      'live.push',
      'preview.load',
      'media.control',
      'timer.control',
      'alert.audience',
      'host.setOperatorLock'
    ] as const) {
      const result = authorizeCommand('presenter', cmd, false)
      expect(result.allowed).toBe(false)
      if (!result.allowed) {
        expect(result.code).toBe('FORBIDDEN_ROLE')
      }
    }
  })

  it('allows operator to execute operational commands when unlocked', () => {
    for (const cmd of [
      'live.next',
      'live.push',
      'live.setSafety',
      'media.control',
      'timer.control',
      'alert.audience',
      'schedule.reorder'
    ] as const) {
      expect(authorizeCommand('operator', cmd, false)).toEqual({ allowed: true })
    }
  })

  it('blocks operator from host-only commands', () => {
    for (const cmd of [
      'host.setOperatorLock',
      'host.revokeDevice',
      'host.regeneratePins',
      'host.setDisplays'
    ] as const) {
      const result = authorizeCommand('operator', cmd, false)
      expect(result.allowed).toBe(false)
      if (!result.allowed) {
        expect(result.code).toBe('FORBIDDEN_ROLE')
      }
    }
  })

  it('blocks all remote commands when operatorLock is enabled', () => {
    const opResult = authorizeCommand('operator', 'live.setSafety', true)
    expect(opResult).toEqual({
      allowed: false,
      code: 'OPERATOR_LOCKED',
      message: 'Locked by Main Operator'
    })

    const presResult = authorizeCommand('presenter', 'live.next', true)
    expect(presResult).toEqual({
      allowed: false,
      code: 'OPERATOR_LOCKED',
      message: 'Locked by Main Operator'
    })
  })

  it('always allows host commands even when operatorLock is enabled', () => {
    expect(authorizeCommand('host', 'live.next', true)).toEqual({ allowed: true })
    expect(authorizeCommand('host', 'live.setSafety', true)).toEqual({ allowed: true })
    expect(authorizeCommand('host', 'host.setOperatorLock', true)).toEqual({ allowed: true })
    expect(authorizeCommand('host', 'host.setActiveSchedule', true)).toEqual({ allowed: true })
  })

  it('enforces RBAC for Phase 1 commands', () => {
    expect(authorizeCommand('operator', 'preview.gotoSlide', false)).toEqual({ allowed: true })
    expect(authorizeCommand('operator', 'live.setTransition', false)).toEqual({ allowed: true })
    expect(authorizeCommand('operator', 'live.setTheme', false)).toEqual({ allowed: true })
    expect(authorizeCommand('operator', 'host.setActiveSchedule', false).allowed).toBe(false)
    expect(authorizeCommand('presenter', 'preview.gotoSlide', false).allowed).toBe(false)
    expect(authorizeCommand('presenter', 'live.setTransition', false).allowed).toBe(false)
    expect(authorizeCommand('presenter', 'live.setTheme', false).allowed).toBe(false)
    expect(authorizeCommand('operator', 'live.setTheme', true).allowed).toBe(false)
  })
})

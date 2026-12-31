import { describe, expect, it } from 'vitest'
import {
  CommandSchema,
  createInitialLiveState,
  LiveStateSchema,
  WsCommandEnvelopeSchema,
  WsEventEnvelopeSchema
} from '@shared/schemas'

describe('shared schemas', () => {
  it('validates initial LiveState snapshot', () => {
    const state = createInitialLiveState(1700000000000)
    const result = LiveStateSchema.safeParse(state)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.version).toBe(0)
      expect(result.data.operatorLock).toBe(false)
    }
  })

  it('rejects negative version or out-of-range volume in LiveState', () => {
    const state = createInitialLiveState(1000)
    expect(LiveStateSchema.safeParse({ ...state, version: -1 }).success).toBe(false)
    expect(
      LiveStateSchema.safeParse({
        ...state,
        media: { ...state.media, volume: 1.5 }
      }).success
    ).toBe(false)
  })

  it('validates WsCommandEnvelope and WsEventEnvelope', () => {
    const cmd = WsCommandEnvelopeSchema.safeParse({
      id: 'cmd-1',
      type: 'live.next',
      payload: {},
      timestamp: 1700000000000
    })
    expect(cmd.success).toBe(true)

    const evt = WsEventEnvelopeSchema.safeParse({
      type: 'command.ack',
      version: 2,
      refId: 'cmd-1',
      payload: { ok: true },
      timestamp: 1700000000005
    })
    expect(evt.success).toBe(true)
  })

  it('rejects unknown command types and invalid payloads', () => {
    expect(
      WsCommandEnvelopeSchema.safeParse({
        id: 'cmd-2',
        type: 'unknown.cmd',
        payload: {},
        timestamp: 1000
      }).success
    ).toBe(false)

    expect(
      CommandSchema.safeParse({
        type: 'live.gotoSlide',
        payload: { index: -1 }
      }).success
    ).toBe(false)
  })
})

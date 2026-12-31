import { describe, expect, it } from 'vitest'
import { createInitialLiveState, type RenderedSlide } from '@shared/schemas'
import { reduceLiveState } from '@shared/state'

const sampleSlides: RenderedSlide[] = [
  { id: 's1', label: 'Verse 1', text: 'Amazing grace' },
  { id: 's2', label: 'Verse 2', text: 'How sweet the sound' },
  { id: 's3', label: 'Verse 3', text: 'That saved a wretch' }
]

describe('reduceLiveState', () => {
  it('loads preview, pushes to live, and navigates slides with clamping', () => {
    let state = createInitialLiveState(100)
    state = reduceLiveState(
      state,
      {
        type: 'preview.load',
        payload: {
          itemId: 'song-1',
          itemType: 'song',
          title: 'Amazing Grace',
          slides: sampleSlides
        }
      },
      200
    )
    expect(state.version).toBe(1)
    expect(state.preview.slides).toHaveLength(3)

    state = reduceLiveState(state, { type: 'live.push', payload: {} }, 300)
    expect(state.version).toBe(2)
    expect(state.live.title).toBe('Amazing Grace')
    expect(state.live.slideIndex).toBe(0)

    // Going prev from 0 is a no-op
    const unchanged = reduceLiveState(state, { type: 'live.prev', payload: {} }, 350)
    expect(unchanged).toBe(state)
    expect(unchanged.version).toBe(2)

    state = reduceLiveState(state, { type: 'live.next', payload: {} }, 400)
    expect(state.version).toBe(3)
    expect(state.live.slideIndex).toBe(1)

    state = reduceLiveState(state, { type: 'live.gotoSlide', payload: { index: 99 } }, 500)
    expect(state.version).toBe(4)
    expect(state.live.slideIndex).toBe(2)
  })

  it('merges safety toggles and avoids redundant version bumps', () => {
    let state = createInitialLiveState(100)
    state = reduceLiveState(state, { type: 'live.setSafety', payload: { blackout: true } }, 200)
    expect(state.version).toBe(1)
    expect(state.safety).toEqual({
      clearText: false,
      blackout: true,
      logo: false,
      freeze: false
    })

    const same = reduceLiveState(state, { type: 'live.setSafety', payload: { blackout: true } }, 250)
    expect(same).toBe(state)
  })

  it('clamps media volume and toggles mute', () => {
    let state = createInitialLiveState(100)
    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'volume', value: 2.5 } },
      200
    )
    expect(state.media.volume).toBe(1)

    state = reduceLiveState(state, { type: 'media.control', payload: { action: 'mute' } }, 300)
    expect(state.media.muted).toBe(true)
  })

  it('handles timer configure/start/pause/reset', () => {
    let state = createInitialLiveState(1000)
    state = reduceLiveState(
      state,
      {
        type: 'timer.control',
        payload: {
          action: 'configure',
          mode: 'duration',
          label: 'Service starts in',
          durationSec: 300,
          showOnAudience: true
        }
      },
      2000
    )
    expect(state.timer.remainingSec).toBe(300)

    state = reduceLiveState(state, { type: 'timer.control', payload: { action: 'start' } }, 3000)
    expect(state.timer.running).toBe(true)
    expect(state.timer.targetTimestamp).toBe(3000 + 300_000)

    state = reduceLiveState(state, { type: 'timer.control', payload: { action: 'pause' } }, 13000)
    expect(state.timer.running).toBe(false)
    expect(state.timer.remainingSec).toBe(290)
  })

  it('sets and clears audience and stage alerts', () => {
    let state = createInitialLiveState(1000)
    state = reduceLiveState(
      state,
      {
        type: 'alert.audience',
        payload: { text: 'Parent needed in Nursery', position: 'bottom', durationSec: 30 }
      },
      2000
    )
    expect(state.alerts.audience).toEqual({
      text: 'Parent needed in Nursery',
      position: 'bottom',
      expiresAt: 32000
    })

    state = reduceLiveState(
      state,
      { type: 'alert.clear', payload: { target: 'audience' } },
      3000
    )
    expect(state.alerts.audience).toBeNull()
  })

  it('toggles operatorLock', () => {
    let state = createInitialLiveState(1000)
    state = reduceLiveState(
      state,
      { type: 'host.setOperatorLock', payload: { locked: true } },
      2000
    )
    expect(state.operatorLock).toBe(true)
    expect(state.version).toBe(1)
  })

  it('handles preview.gotoSlide, live.setTransition, live.setTheme, and host.setActiveSchedule', () => {
    let state = createInitialLiveState(1000)
    state = reduceLiveState(
      state,
      {
        type: 'preview.load',
        payload: {
          itemId: 'item-1',
          itemType: 'song',
          title: 'Song',
          slides: sampleSlides
        }
      },
      1100
    )
    state = reduceLiveState(state, { type: 'preview.gotoSlide', payload: { index: 2 } }, 1200)
    expect(state.preview.slideIndex).toBe(2)

    const samePreview = reduceLiveState(
      state,
      { type: 'preview.gotoSlide', payload: { index: 99 } },
      1250
    )
    expect(samePreview).toBe(state)

    state = reduceLiveState(
      state,
      { type: 'live.setTransition', payload: { type: 'cut', durationMs: 0 } },
      1300
    )
    expect(state.live.transition).toEqual({ type: 'cut', durationMs: 0 })

    const sameTransition = reduceLiveState(
      state,
      { type: 'live.setTransition', payload: { type: 'cut', durationMs: 0 } },
      1350
    )
    expect(sameTransition).toBe(state)

    state = reduceLiveState(state, { type: 'live.setTheme', payload: { themeId: 'gold' } }, 1400)
    expect(state.live.activeThemeId).toBe('gold')

    state = reduceLiveState(
      state,
      { type: 'host.setActiveSchedule', payload: { scheduleId: 'sched-1' } },
      1500
    )
    expect(state.activeScheduleId).toBe('sched-1')
  })
})

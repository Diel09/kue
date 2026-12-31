import { join, resolve } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { createInitialLiveState } from '@shared/schemas'
import { authorizeCommand, reduceLiveState } from '@shared/state'
import {
  computeTimerRemainingSec,
  computeWallClockTarget,
  formatCountdown,
  parseDurationInput
} from '@shared/utils'
import { openDatabase } from '../../src/main/db/database'
import { MediaRepository } from '../../src/main/db/mediaRepository'

vi.mock('electron', () => ({
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
    handle: vi.fn()
  }
}))

import { classifyMediaExtension, resolveSafeMediaPath } from '../../src/main/services/mediaManager'

describe('Phase 3: MediaRepository', () => {
  it('supports create, list filter, metadata update, rename, and delete', () => {
    const db = openDatabase(':memory:')
    const repo = new MediaRepository(db)

    const img = repo.create({
      id: 'img-1',
      type: 'image',
      name: 'Cross BG',
      filePath: 'img-1.jpg',
      fileSizeBytes: 12345
    })
    const vid = repo.create({
      id: 'vid-1',
      type: 'video',
      name: 'Worship Loop',
      filePath: 'vid-1.mp4',
      fileSizeBytes: 987654
    })

    expect(img.type).toBe('image')
    expect(vid.type).toBe('video')
    expect(repo.list()).toHaveLength(2)
    expect(repo.list('image')).toHaveLength(1)
    expect(repo.list('video')).toHaveLength(1)

    const updated = repo.updateMetadata('vid-1', {
      thumbnailPath: 'thumbs/vid-1.webp',
      durationSec: 45.5,
      width: 1920,
      height: 1080
    })
    expect(updated?.thumbnailPath).toBe('thumbs/vid-1.webp')
    expect(updated?.durationSec).toBe(45.5)
    expect(updated?.width).toBe(1920)
    expect(updated?.height).toBe(1080)

    const renamed = repo.rename('img-1', 'Sunrise Cross')
    expect(renamed?.name).toBe('Sunrise Cross')

    const deleted = repo.delete('img-1')
    expect(deleted?.id).toBe('img-1')
    expect(repo.getById('img-1')).toBeNull()
    expect(repo.list()).toHaveLength(1)

    db.close()
  })
})

describe('Phase 3: Media path & classification guards', () => {
  it('classifies supported image and video extensions', () => {
    expect(classifyMediaExtension('bg.PNG')).toBe('image')
    expect(classifyMediaExtension('photo.webp')).toBe('image')
    expect(classifyMediaExtension('sermon.mp4')).toBe('video')
    expect(classifyMediaExtension('loop.webm')).toBe('video')
    expect(classifyMediaExtension('notes.txt')).toBeNull()
  })

  it('rejects path traversal escaping media root', () => {
    const base = resolve('C:/tmp/church_screen_media')
    expect(resolveSafeMediaPath(base, 'abc.mp4')).toBe(join(base, 'abc.mp4'))
    expect(resolveSafeMediaPath(base, 'thumbs/abc.webp')).toBe(join(base, 'thumbs', 'abc.webp'))
    expect(() => resolveSafeMediaPath(base, '../secret.txt')).toThrow(/Unsafe media path/)
    expect(() => resolveSafeMediaPath(base, '../../windows/system32/cmd.exe')).toThrow(
      /Unsafe media path/
    )
  })
})

describe('Phase 3: Reducer & RBAC for backgrounds, media, timers, and alerts', () => {
  it('handles live.setBackground and enforces RBAC', () => {
    const initial = createInitialLiveState(1000)
    const next = reduceLiveState(
      initial,
      { type: 'live.setBackground', payload: { backgroundMediaId: 'vid-1' } },
      2000
    )
    expect(next.live.backgroundMediaId).toBe('vid-1')
    expect(next.version).toBe(1)

    const cleared = reduceLiveState(
      next,
      { type: 'live.setBackground', payload: { backgroundMediaId: null } },
      3000
    )
    expect(cleared.live.backgroundMediaId).toBeNull()
    expect(cleared.version).toBe(2)

    expect(authorizeCommand('host', 'live.setBackground', false).allowed).toBe(true)
    expect(authorizeCommand('operator', 'live.setBackground', false).allowed).toBe(true)
    expect(authorizeCommand('presenter', 'live.setBackground', false).allowed).toBe(false)
    expect(authorizeCommand('operator', 'live.setBackground', true).allowed).toBe(false)
  })

  it('handles foreground media load, play/pause, seek, volume, mute, onEnd, duration, and stop', () => {
    let state = createInitialLiveState(1000)
    state = reduceLiveState(
      state,
      {
        type: 'media.control',
        payload: {
          action: 'load',
          assetId: 'sermon-1',
          durationSec: 120,
          autoPlay: true
        }
      },
      1000
    )
    expect(state.media.activeAssetId).toBe('sermon-1')
    expect(state.media.status).toBe('playing')
    expect(state.media.durationSec).toBe(120)

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'seek', value: 45 } },
      1100
    )
    expect(state.media.positionSec).toBe(45)

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'volume', value: 0.6 } },
      1200
    )
    expect(state.media.volume).toBe(0.6)

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'mute', value: true } },
      1300
    )
    expect(state.media.muted).toBe(true)

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'setOnEnd', onEnd: 'next' } },
      1400
    )
    expect(state.media.onEnd).toBe('next')

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'pause' } },
      1500
    )
    expect(state.media.status).toBe('paused')

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'setDuration', durationSec: 185 } },
      1600
    )
    expect(state.media.durationSec).toBe(185)

    state = reduceLiveState(
      state,
      { type: 'media.control', payload: { action: 'stop' } },
      1700
    )
    expect(state.media.activeAssetId).toBeNull()
    expect(state.media.status).toBe('idle')
    expect(state.media.positionSec).toBe(0)
    expect(state.media.durationSec).toBe(0)
  })

  it('prevents starting duration timer at 0 seconds', () => {
    const initial = createInitialLiveState(1000)
    const configured = reduceLiveState(
      initial,
      {
        type: 'timer.control',
        payload: { action: 'configure', mode: 'duration', durationSec: 0, label: 'Done' }
      },
      1000
    )
    const afterStart = reduceLiveState(
      configured,
      { type: 'timer.control', payload: { action: 'start' } },
      2000
    )
    expect(afterStart.timer.running).toBe(false)
    expect(afterStart.version).toBe(configured.version)
  })
})

describe('Phase 3: timerFormat utils', () => {
  it('formats countdown strings properly', () => {
    expect(formatCountdown(0)).toBe('00:00')
    expect(formatCountdown(65)).toBe('01:05')
    expect(formatCountdown(3661)).toBe('1:01:01')
    expect(formatCountdown(-5)).toBe('00:00')
  })

  it('parses duration strings properly', () => {
    expect(parseDurationInput('90')).toBe(90)
    expect(parseDurationInput('5:00')).toBe(300)
    expect(parseDurationInput('05:30')).toBe(330)
    expect(parseDurationInput('1:05:10')).toBe(3910)
    expect(parseDurationInput('5:99')).toBeNull()
    expect(parseDurationInput('')).toBeNull()
    expect(parseDurationInput('abc')).toBeNull()
  })

  it('computes wall clock target rolling to next day if passed', () => {
    const now = new Date(2026, 0, 10, 14, 0, 0, 0)
    const later = computeWallClockTarget('15:30', now)
    expect(later).not.toBeNull()
    expect(new Date(later!).getDate()).toBe(10)
    expect(new Date(later!).getHours()).toBe(15)
    expect(new Date(later!).getMinutes()).toBe(30)

    const tomorrow = computeWallClockTarget('10:00', now)
    expect(tomorrow).not.toBeNull()
    expect(new Date(tomorrow!).getDate()).toBe(11)
  })

  it('computes remaining seconds from targetTimestamp', () => {
    const timer = {
      mode: 'duration' as const,
      label: 'Break',
      targetTimestamp: 10000,
      remainingSec: 10,
      running: true,
      showOnAudience: true,
      showOnStage: true
    }
    expect(computeTimerRemainingSec(timer, 4500)).toBe(6)
    expect(computeTimerRemainingSec(timer, 12000)).toBe(0)
  })
})

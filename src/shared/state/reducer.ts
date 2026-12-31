import type { HostOrClientCommand, LiveState } from '../schemas'

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function bump(state: LiveState, patch: Partial<LiveState>, now: number): LiveState {
  return {
    ...state,
    ...patch,
    version: state.version + 1,
    updatedAt: now
  }
}

/**
 * Pure deterministic reducer for LiveState (TRD §5.1 & §5.4).
 * Every state-mutating command increments `version` monotonically.
 */
export function reduceLiveState(
  state: LiveState,
  command: HostOrClientCommand,
  now: number = Date.now()
): LiveState {
  switch (command.type) {
    case 'live.next': {
      if (state.live.slides.length === 0) return state
      const nextIndex = clamp(state.live.slideIndex + 1, 0, state.live.slides.length - 1)
      if (nextIndex === state.live.slideIndex) return state
      return bump(state, { live: { ...state.live, slideIndex: nextIndex } }, now)
    }

    case 'live.prev': {
      if (state.live.slides.length === 0) return state
      const prevIndex = clamp(state.live.slideIndex - 1, 0, state.live.slides.length - 1)
      if (prevIndex === state.live.slideIndex) return state
      return bump(state, { live: { ...state.live, slideIndex: prevIndex } }, now)
    }

    case 'live.gotoSlide': {
      if (state.live.slides.length === 0) return state
      const targetIndex = clamp(command.payload.index, 0, state.live.slides.length - 1)
      if (targetIndex === state.live.slideIndex) return state
      return bump(state, { live: { ...state.live, slideIndex: targetIndex } }, now)
    }

    case 'preview.load': {
      const { itemId, itemType, title, slides, slideIndex } = command.payload
      const clampedIndex = slides.length === 0 ? 0 : clamp(slideIndex ?? 0, 0, slides.length - 1)
      return bump(
        state,
        {
          preview: {
            itemId,
            itemType,
            title,
            slides,
            slideIndex: clampedIndex
          }
        },
        now
      )
    }

    case 'preview.gotoSlide': {
      if (state.preview.slides.length === 0) return state
      const targetIndex = clamp(command.payload.index, 0, state.preview.slides.length - 1)
      if (targetIndex === state.preview.slideIndex) return state
      return bump(state, { preview: { ...state.preview, slideIndex: targetIndex } }, now)
    }

    case 'live.push': {
      const slides = state.preview.slides
      const requested = command.payload.slideIndex ?? state.preview.slideIndex
      const slideIndex = slides.length === 0 ? 0 : clamp(requested, 0, slides.length - 1)
      return bump(
        state,
        {
          live: {
            ...state.live,
            itemId: state.preview.itemId,
            itemType: state.preview.itemType,
            title: state.preview.title,
            slides,
            slideIndex
          }
        },
        now
      )
    }

    case 'live.setSafety': {
      const nextSafety = {
        clearText: command.payload.clearText ?? state.safety.clearText,
        blackout: command.payload.blackout ?? state.safety.blackout,
        logo: command.payload.logo ?? state.safety.logo,
        freeze: command.payload.freeze ?? state.safety.freeze
      }
      if (
        nextSafety.clearText === state.safety.clearText &&
        nextSafety.blackout === state.safety.blackout &&
        nextSafety.logo === state.safety.logo &&
        nextSafety.freeze === state.safety.freeze
      ) {
        return state
      }
      return bump(state, { safety: nextSafety }, now)
    }

    case 'live.setTransition': {
      const { type, durationMs } = command.payload
      if (state.live.transition.type === type && state.live.transition.durationMs === durationMs) {
        return state
      }
      return bump(state, { live: { ...state.live, transition: { type, durationMs } } }, now)
    }

    case 'live.setTheme': {
      if (state.live.activeThemeId === command.payload.themeId) return state
      return bump(state, { live: { ...state.live, activeThemeId: command.payload.themeId } }, now)
    }

    case 'live.setBackground': {
      if (state.live.backgroundMediaId === command.payload.backgroundMediaId) return state
      return bump(
        state,
        { live: { ...state.live, backgroundMediaId: command.payload.backgroundMediaId } },
        now
      )
    }

    case 'media.control': {
      const { action, assetId, durationSec, onEnd, autoPlay, value } = command.payload
      switch (action) {
        case 'load': {
          if (!assetId) {
            return bump(
              state,
              {
                media: {
                  ...state.media,
                  activeAssetId: null,
                  status: 'idle',
                  positionSec: 0,
                  durationSec: 0
                }
              },
              now
            )
          }
          return bump(
            state,
            {
              media: {
                ...state.media,
                activeAssetId: assetId,
                status: autoPlay === false ? 'paused' : 'playing',
                positionSec: 0,
                durationSec: durationSec ?? 0,
                onEnd: onEnd ?? state.media.onEnd
              }
            },
            now
          )
        }
        case 'play':
          if (!state.media.activeAssetId && state.media.status === 'playing') return state
          return bump(state, { media: { ...state.media, status: 'playing' } }, now)
        case 'pause':
          if (state.media.status === 'paused') return state
          return bump(state, { media: { ...state.media, status: 'paused' } }, now)
        case 'stop':
          return bump(
            state,
            {
              media: {
                ...state.media,
                activeAssetId: null,
                status: 'idle',
                positionSec: 0,
                durationSec: 0
              }
            },
            now
          )
        case 'seek': {
          const pos = typeof value === 'number' ? value : state.media.positionSec
          const maxPos = state.media.durationSec > 0 ? state.media.durationSec : pos
          return bump(
            state,
            { media: { ...state.media, positionSec: clamp(pos, 0, maxPos) } },
            now
          )
        }
        case 'volume': {
          const vol = typeof value === 'number' ? value : state.media.volume
          return bump(state, { media: { ...state.media, volume: clamp(vol, 0, 1) } }, now)
        }
        case 'mute': {
          const muted = typeof value === 'boolean' ? value : !state.media.muted
          return bump(state, { media: { ...state.media, muted } }, now)
        }
        case 'setOnEnd': {
          if (!onEnd || onEnd === state.media.onEnd) return state
          return bump(state, { media: { ...state.media, onEnd } }, now)
        }
        case 'setDuration': {
          if (durationSec === undefined || !Number.isFinite(durationSec) || durationSec < 0) {
            return state
          }
          if (Math.abs(durationSec - state.media.durationSec) < 0.05) return state
          return bump(state, { media: { ...state.media, durationSec } }, now)
        }
      }
    }

    case 'timer.control': {
      const { action, mode, label, durationSec, targetTimestamp, showOnAudience, showOnStage } =
        command.payload
      switch (action) {
        case 'configure':
          return bump(
            state,
            {
              timer: {
                mode: mode ?? state.timer.mode,
                label: label ?? state.timer.label,
                remainingSec: durationSec ?? state.timer.remainingSec,
                targetTimestamp:
                  targetTimestamp !== undefined ? targetTimestamp : state.timer.targetTimestamp,
                running: false,
                showOnAudience: showOnAudience ?? state.timer.showOnAudience,
                showOnStage: showOnStage ?? state.timer.showOnStage
              }
            },
            now
          )
        case 'start': {
          if (state.timer.mode === 'duration' && state.timer.remainingSec <= 0) {
            return state
          }
          const target =
            state.timer.mode === 'duration'
              ? now + state.timer.remainingSec * 1000
              : state.timer.targetTimestamp
          if (state.timer.mode === 'wall_clock' && target === null) {
            return state
          }
          return bump(
            state,
            { timer: { ...state.timer, running: true, targetTimestamp: target } },
            now
          )
        }
        case 'pause': {
          const remaining =
            state.timer.targetTimestamp !== null
              ? Math.max(0, Math.ceil((state.timer.targetTimestamp - now) / 1000))
              : state.timer.remainingSec
          return bump(
            state,
            {
              timer: {
                ...state.timer,
                running: false,
                remainingSec: remaining,
                targetTimestamp: null
              }
            },
            now
          )
        }
        case 'reset':
          return bump(
            state,
            {
              timer: {
                ...state.timer,
                running: false,
                remainingSec: durationSec ?? 0,
                targetTimestamp: null
              }
            },
            now
          )
      }
    }

    case 'alert.audience':
      return bump(
        state,
        {
          alerts: {
            ...state.alerts,
            audience: {
              text: command.payload.text,
              position: command.payload.position,
              expiresAt:
                command.payload.durationSec !== undefined
                  ? now + command.payload.durationSec * 1000
                  : null
            }
          }
        },
        now
      )

    case 'alert.stage':
      return bump(
        state,
        {
          alerts: {
            ...state.alerts,
            stage: {
              text: command.payload.text,
              expiresAt:
                command.payload.durationSec !== undefined
                  ? now + command.payload.durationSec * 1000
                  : null
            }
          }
        },
        now
      )

    case 'alert.clear': {
      const target = command.payload.target
      return bump(
        state,
        {
          alerts: {
            audience: target === 'audience' || target === 'all' ? null : state.alerts.audience,
            stage: target === 'stage' || target === 'all' ? null : state.alerts.stage
          }
        },
        now
      )
    }

    case 'host.setOperatorLock':
      if (state.operatorLock === command.payload.locked) return state
      return bump(state, { operatorLock: command.payload.locked }, now)

    case 'host.setActiveSchedule':
      if (state.activeScheduleId === command.payload.scheduleId) return state
      return bump(state, { activeScheduleId: command.payload.scheduleId }, now)

    case 'schedule.reorder':
    case 'schedule.addItem':
    case 'schedule.removeItem':
    case 'host.revokeDevice':
    case 'host.regeneratePins':
    case 'host.setDisplays':
      return state
  }
}

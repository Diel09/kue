import type { LiveState } from '@shared/schemas'
import type { LiveStateStore } from '../state/liveStateStore'

/**
 * Watches active audience/stage alert `expiresAt` timestamps and dispatches
 * `alert.clear` automatically when an alert expires.
 */
export class AlertExpiryService {
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly unsubscribe: () => void

  constructor(private readonly store: LiveStateStore) {
    this.unsubscribe = this.store.subscribe((state) => {
      this.scheduleNext(state)
    })
    this.scheduleNext(this.store.getSnapshot())
  }

  dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.unsubscribe()
  }

  private scheduleNext(state: LiveState): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }

    const now = Date.now()
    const audienceExp = state.alerts.audience?.expiresAt ?? null
    const stageExp = state.alerts.stage?.expiresAt ?? null

    const candidates = [audienceExp, stageExp].filter((v): v is number => v !== null)
    if (candidates.length === 0) return

    const earliest = Math.min(...candidates)
    const delayMs = Math.max(0, earliest - now)

    this.timer = setTimeout(() => {
      this.timer = null
      this.clearExpired()
    }, delayMs)
  }

  private clearExpired(): void {
    const state = this.store.getSnapshot()
    const now = Date.now()
    const clearAudience =
      state.alerts.audience?.expiresAt !== null &&
      state.alerts.audience?.expiresAt !== undefined &&
      state.alerts.audience.expiresAt <= now
    const clearStage =
      state.alerts.stage?.expiresAt !== null &&
      state.alerts.stage?.expiresAt !== undefined &&
      state.alerts.stage.expiresAt <= now

    if (clearAudience && clearStage) {
      this.store.dispatch({ type: 'alert.clear', payload: { target: 'all' } }, 'host', now)
    } else if (clearAudience) {
      this.store.dispatch({ type: 'alert.clear', payload: { target: 'audience' } }, 'host', now)
    } else if (clearStage) {
      this.store.dispatch({ type: 'alert.clear', payload: { target: 'stage' } }, 'host', now)
    } else {
      this.scheduleNext(state)
    }
  }
}

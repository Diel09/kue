import type { TimerState } from '../schemas'

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`
  }
  return `${mm}:${ss}`
}

export function formatMediaTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '00:00'
  return formatCountdown(totalSeconds)
}

export function computeTimerRemainingSec(timer: TimerState, now: number = Date.now()): number {
  if (timer.mode === 'none') return 0
  if (timer.running && timer.targetTimestamp !== null) {
    return Math.max(0, Math.ceil((timer.targetTimestamp - now) / 1000))
  }
  if (timer.mode === 'wall_clock' && timer.targetTimestamp !== null) {
    return Math.max(0, Math.ceil((timer.targetTimestamp - now) / 1000))
  }
  return Math.max(0, Math.floor(timer.remainingSec))
}

/**
 * Parses durations like "90", "5:00", "05:30", or "1:05:00" into seconds.
 * Returns null if the input is invalid or empty.
 */
export function parseDurationInput(input: string): number | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10)
    return Number.isFinite(secs) && secs >= 0 ? secs : null
  }
  const parts = trimmed.split(':')
  if (parts.length === 2) {
    const [mStr, sStr] = parts
    if (!mStr || !sStr || !/^\d+$/.test(mStr) || !/^\d+$/.test(sStr)) return null
    const mins = Number.parseInt(mStr, 10)
    const secs = Number.parseInt(sStr, 10)
    if (secs >= 60) return null
    return mins * 60 + secs
  }
  if (parts.length === 3) {
    const [hStr, mStr, sStr] = parts
    if (
      !hStr ||
      !mStr ||
      !sStr ||
      !/^\d+$/.test(hStr) ||
      !/^\d+$/.test(mStr) ||
      !/^\d+$/.test(sStr)
    ) {
      return null
    }
    const hrs = Number.parseInt(hStr, 10)
    const mins = Number.parseInt(mStr, 10)
    const secs = Number.parseInt(sStr, 10)
    if (mins >= 60 || secs >= 60) return null
    return hrs * 3600 + mins * 60 + secs
  }
  return null
}

/**
 * Computes the next epoch-ms timestamp matching an "HH:MM" wall-clock time.
 * If that time has already passed today, rolls forward to tomorrow.
 */
export function computeWallClockTarget(hhmm: string, now: Date = new Date()): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim())
  if (!match) return null
  const hours = Number.parseInt(match[1]!, 10)
  const minutes = Number.parseInt(match[2]!, 10)
  const target = new Date(now.getTime())
  target.setHours(hours, minutes, 0, 0)
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1)
  }
  return target.getTime()
}

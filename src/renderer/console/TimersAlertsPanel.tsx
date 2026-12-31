import { useEffect, useState } from 'react'
import type { CommandResult, HostOrClientCommand, LiveState } from '@shared/schemas'
import {
  computeTimerRemainingSec,
  computeWallClockTarget,
  formatCountdown,
  parseDurationInput
} from '@shared/utils'

interface TimersAlertsPanelProps {
  liveState: LiveState
  dispatch: (command: HostOrClientCommand) => Promise<CommandResult>
}

const DURATION_PRESETS: Array<{ label: string; sec: number }> = [
  { label: '1m', sec: 60 },
  { label: '5m', sec: 300 },
  { label: '10m', sec: 600 },
  { label: '15m', sec: 900 },
  { label: '30m', sec: 1800 }
]

const STAGE_CUES = ['Wrap up', '5 min left', 'Mic off', 'Camera on']

function defaultWallClockValue(): string {
  const d = new Date(Date.now() + 10 * 60 * 1000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function TimersAlertsPanel({ liveState, dispatch }: TimersAlertsPanelProps) {
  const [timerMode, setTimerMode] = useState<'duration' | 'wall_clock'>(
    liveState.timer.mode === 'wall_clock' ? 'wall_clock' : 'duration'
  )
  const [durationInput, setDurationInput] = useState('5:00')
  const [wallClockInput, setWallClockInput] = useState(() => defaultWallClockValue())
  const [timerLabel, setTimerLabel] = useState(liveState.timer.label || 'Service Starts In')
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [audienceText, setAudienceText] = useState('')
  const [audiencePos, setAudiencePos] = useState<'top' | 'bottom'>('bottom')
  const [audienceDuration, setAudienceDuration] = useState<string>('20')

  const [stageText, setStageText] = useState('')
  const [stageDuration, setStageDuration] = useState<string>('30')

  useEffect(() => {
    if (!liveState.timer.running && liveState.timer.mode !== 'wall_clock') return
    const id = setInterval(() => setNowMs(Date.now()), 250)
    return () => clearInterval(id)
  }, [liveState.timer.running, liveState.timer.mode, liveState.timer.targetTimestamp])

  const remainingSec = computeTimerRemainingSec(liveState.timer, nowMs)

  const configureDuration = (sec: number): void => {
    setDurationInput(formatCountdown(sec))
    void dispatch({
      type: 'timer.control',
      payload: {
        action: 'configure',
        mode: 'duration',
        label: timerLabel.trim(),
        durationSec: sec,
        targetTimestamp: null
      }
    })
  }

  const handleApplyTimer = (): void => {
    if (timerMode === 'duration') {
      const secs = parseDurationInput(durationInput)
      if (secs === null) return
      void dispatch({
        type: 'timer.control',
        payload: {
          action: 'configure',
          mode: 'duration',
          label: timerLabel.trim(),
          durationSec: secs,
          targetTimestamp: null
        }
      })
    } else {
      const target = computeWallClockTarget(wallClockInput)
      if (target === null) return
      const secs = Math.max(0, Math.ceil((target - Date.now()) / 1000))
      void dispatch({
        type: 'timer.control',
        payload: {
          action: 'configure',
          mode: 'wall_clock',
          label: timerLabel.trim(),
          durationSec: secs,
          targetTimestamp: target
        }
      })
    }
  }

  const handleStartPause = (): void => {
    if (liveState.timer.running) {
      void dispatch({ type: 'timer.control', payload: { action: 'pause' } })
    } else {
      if (liveState.timer.mode === 'none') {
        handleApplyTimer()
      }
      void dispatch({ type: 'timer.control', payload: { action: 'start' } })
    }
  }

  const handleResetTimer = (): void => {
    const secs = timerMode === 'duration' ? (parseDurationInput(durationInput) ?? 0) : 0
    void dispatch({
      type: 'timer.control',
      payload: { action: 'reset', durationSec: secs }
    })
  }

  const handleSendAudienceAlert = (): void => {
    const trimmed = audienceText.trim()
    if (!trimmed) return
    const dur = audienceDuration === 'manual' ? undefined : Number(audienceDuration)
    void dispatch({
      type: 'alert.audience',
      payload: {
        text: trimmed,
        position: audiencePos,
        durationSec: dur
      }
    })
    setAudienceText('')
  }

  const handleSendStageAlert = (textOverride?: string): void => {
    const trimmed = (textOverride ?? stageText).trim()
    if (!trimmed) return
    const dur = stageDuration === 'manual' ? undefined : Number(stageDuration)
    void dispatch({
      type: 'alert.stage',
      payload: {
        text: trimmed,
        durationSec: dur
      }
    })
    if (!textOverride) setStageText('')
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Countdown Timer */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
            Countdown Timer
          </span>
          <span
            className={`font-mono text-sm font-bold ${
              liveState.timer.running ? 'text-emerald-400' : 'text-neutral-300'
            }`}
          >
            {formatCountdown(remainingSec)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1">
          {(['duration', 'wall_clock'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setTimerMode(m)}
              className={`rounded border px-2 py-1 text-[10px] font-semibold uppercase ${
                timerMode === m
                  ? 'border-emerald-500 bg-emerald-600/20 text-emerald-300'
                  : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
              }`}
            >
              {m === 'duration' ? 'Duration' : 'Wall Clock'}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={timerLabel}
          onChange={(e) => setTimerLabel(e.target.value)}
          placeholder="Label (optional)"
          className="w-full rounded border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-white"
        />

        {timerMode === 'duration' ? (
          <>
            <div className="flex flex-wrap gap-1">
              {DURATION_PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => configureDuration(p.sec)}
                  className="rounded bg-neutral-800 px-2 py-1 font-mono text-[10px] text-neutral-200 hover:bg-neutral-700"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
                placeholder="MM:SS"
                className="w-full rounded border border-neutral-700 bg-neutral-950 px-2.5 py-1 font-mono text-xs text-white"
              />
              <button
                onClick={handleApplyTimer}
                className="rounded border border-neutral-700 bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700"
              >
                Set
              </button>
            </div>
          </>
        ) : (
          <div className="flex gap-1.5">
            <input
              type="time"
              value={wallClockInput}
              onChange={(e) => setWallClockInput(e.target.value)}
              className="w-full rounded border border-neutral-700 bg-neutral-950 px-2.5 py-1 font-mono text-xs text-white"
            />
            <button
              onClick={handleApplyTimer}
              className="rounded border border-neutral-700 bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700"
            >
              Set
            </button>
          </div>
        )}

        <div className="flex items-center gap-4 text-[11px] text-neutral-300">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={liveState.timer.showOnAudience}
              onChange={(e) =>
                void dispatch({
                  type: 'timer.control',
                  payload: { action: 'configure', showOnAudience: e.target.checked }
                })
              }
            />
            Audience
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={liveState.timer.showOnStage}
              onChange={(e) =>
                void dispatch({
                  type: 'timer.control',
                  payload: { action: 'configure', showOnStage: e.target.checked }
                })
              }
            />
            Stage
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            onClick={handleStartPause}
            className={`col-span-2 rounded px-2 py-1.5 text-xs font-semibold text-white ${
              liveState.timer.running
                ? 'bg-amber-600 hover:bg-amber-500'
                : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            {liveState.timer.running ? 'Pause' : 'Start'}
          </button>
          <button
            onClick={handleResetTimer}
            className="rounded border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-300 hover:bg-neutral-800"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Audience Alert */}
      <div className="space-y-2 border-t border-neutral-800 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
            Audience Alert
          </span>
          {liveState.alerts.audience && (
            <button
              onClick={() =>
                void dispatch({ type: 'alert.clear', payload: { target: 'audience' } })
              }
              className="text-[10px] font-semibold text-amber-400 hover:text-amber-300"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          rows={2}
          value={audienceText}
          onChange={(e) => setAudienceText(e.target.value)}
          placeholder="e.g., Nursery pickup: Parent #14"
          className="w-full rounded border border-neutral-700 bg-neutral-950 p-2 text-xs text-white"
        />
        <div className="flex gap-1.5">
          <select
            value={audiencePos}
            onChange={(e) => setAudiencePos(e.target.value as 'top' | 'bottom')}
            className="rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-white"
          >
            <option value="bottom">Bottom</option>
            <option value="top">Top</option>
          </select>
          <select
            value={audienceDuration}
            onChange={(e) => setAudienceDuration(e.target.value)}
            className="flex-1 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-white"
          >
            <option value="10">10s</option>
            <option value="20">20s</option>
            <option value="30">30s</option>
            <option value="60">60s</option>
            <option value="manual">Manual</option>
          </select>
          <button
            onClick={handleSendAudienceAlert}
            disabled={!audienceText.trim()}
            className="rounded bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>

      {/* Stage-Only Message */}
      <div className="space-y-2 border-t border-neutral-800 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
            Stage Message
          </span>
          {liveState.alerts.stage && (
            <button
              onClick={() => void dispatch({ type: 'alert.clear', payload: { target: 'stage' } })}
              className="text-[10px] font-semibold text-sky-400 hover:text-sky-300"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {STAGE_CUES.map((cue) => (
            <button
              key={cue}
              onClick={() => handleSendStageAlert(cue)}
              className="rounded bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-200 hover:bg-neutral-700"
            >
              {cue}
            </button>
          ))}
        </div>
        <textarea
          rows={2}
          value={stageText}
          onChange={(e) => setStageText(e.target.value)}
          placeholder="Stage-only cue (hidden from Audience)"
          className="w-full rounded border border-neutral-700 bg-neutral-950 p-2 text-xs text-white"
        />
        <div className="flex gap-1.5">
          <select
            value={stageDuration}
            onChange={(e) => setStageDuration(e.target.value)}
            className="flex-1 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-white"
          >
            <option value="15">15s</option>
            <option value="30">30s</option>
            <option value="60">60s</option>
            <option value="manual">Manual</option>
          </select>
          <button
            onClick={() => handleSendStageAlert()}
            disabled={!stageText.trim()}
            className="rounded bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}

import { Fragment, useEffect, useState } from 'react'
import type { LiveState } from '@shared/schemas'
import { computeTimerRemainingSec, formatCountdown } from '@shared/utils'

const CHORD_SPLIT_REGEX = /(\[[A-G][#b]?(?:maj|min|m|M|aug|dim|sus|add|\d)*(?:\/[A-G][#b]?)?\])/g

function renderWithChords(text: string, chordClassName: string) {
  const parts = text.split(CHORD_SPLIT_REGEX)
  return parts.map((part, idx) =>
    part.startsWith('[') && part.endsWith(']') ? (
      <span key={idx} className={chordClassName}>
        {part}
      </span>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  )
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  })
}

export function App() {
  const [liveState, setLiveState] = useState<LiveState | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    void window.churchScreen.state.getSnapshot().then(setLiveState)
    const unsub = window.churchScreen.state.onUpdate(setLiveState)
    const interval = setInterval(() => setNowMs(Date.now()), 250)
    return () => {
      unsub()
      clearInterval(interval)
    }
  }, [])

  const clock = formatClock(new Date(nowMs))
  const slides = liveState?.live.slides ?? []
  const idx = liveState?.live.slideIndex ?? 0
  const current = slides[idx] ?? null
  const next = slides[idx + 1] ?? null
  const safety = liveState?.safety
  const timer = liveState?.timer
  const showTimer = timer && timer.mode !== 'none' && timer.showOnStage
  const remainingSec = showTimer ? computeTimerRemainingSec(timer, nowMs) : 0
  const stageAlert = liveState?.alerts.stage ?? null

  return (
    <div className="flex h-screen w-screen flex-col justify-between bg-neutral-950 p-8 text-neutral-100 select-none">
      {/* Stage-only message banner */}
      {stageAlert && (
        <div className="mb-4 rounded-xl border-2 border-amber-500 bg-amber-950/85 px-6 py-4 text-center text-3xl font-bold tracking-wide text-amber-200 shadow-lg">
          {stageAlert.text}
        </div>
      )}

      {/* Header: title, slide counter, safety status pills, countdown timer, live clock */}
      <div className="flex items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-xl font-semibold text-amber-400">
            {liveState?.live.title || 'Stage Monitor'}
          </div>
          {slides.length > 0 && (
            <span className="rounded-md bg-neutral-800 px-3 py-1 font-mono text-sm text-neutral-200">
              {idx + 1} / {slides.length}
            </span>
          )}
          <div className="flex items-center gap-2">
            {safety?.blackout && (
              <span className="rounded bg-red-600 px-2.5 py-1 text-xs font-bold tracking-wide uppercase">
                Audience Blackout
              </span>
            )}
            {safety?.clearText && (
              <span className="rounded bg-amber-600 px-2.5 py-1 text-xs font-bold tracking-wide uppercase">
                Text Cleared
              </span>
            )}
            {safety?.logo && (
              <span className="rounded bg-sky-600 px-2.5 py-1 text-xs font-bold tracking-wide uppercase">
                Logo Shown
              </span>
            )}
            {safety?.freeze && (
              <span className="rounded bg-cyan-600 px-2.5 py-1 text-xs font-bold tracking-wide uppercase">
                Audience Frozen
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-6">
          {showTimer && (
            <div className="flex flex-col items-end rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-1.5">
              {timer.label && (
                <span className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                  {timer.label}
                </span>
              )}
              <span
                className={`font-mono text-4xl font-bold leading-none ${
                  remainingSec === 0
                    ? 'text-red-500 animate-pulse'
                    : remainingSec <= 60
                      ? 'text-amber-400'
                      : 'text-white'
                }`}
              >
                {formatCountdown(remainingSec)}
              </span>
            </div>
          )}
          <div className="font-mono text-4xl font-bold tracking-wider text-emerald-400">
            {clock}
          </div>
        </div>
      </div>

      {/* Main current slide text */}
      <div className="flex flex-1 flex-col justify-center py-6">
        {current?.label && (
          <div className="mb-3 text-lg font-medium tracking-wide text-amber-400/90 uppercase">
            {current.label}
          </div>
        )}
        <div className="whitespace-pre-wrap text-5xl leading-tight font-semibold text-white">
          {current
            ? renderWithChords(
                current.stageText ?? current.text,
                'mx-0.5 font-mono text-3xl font-bold text-amber-400 align-baseline'
              )
            : 'Waiting for Live Slide…'}
        </div>
      </div>

      {/* Footer: next slide preview + speaker notes */}
      <div className="grid grid-cols-1 gap-4 border-t border-neutral-800 pt-5 md:grid-cols-3">
        <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-4 md:col-span-2">
          <div className="mb-1 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
            Next Slide {next?.label ? `· ${next.label}` : ''}
          </div>
          <div className="line-clamp-3 whitespace-pre-wrap text-2xl text-neutral-300">
            {next
              ? renderWithChords(
                  next.stageText ?? next.text,
                  'mx-0.5 font-mono text-lg font-bold text-amber-400/90'
                )
              : 'End of item'}
          </div>
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
          <div className="mb-1 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
            Speaker Notes
          </div>
          <div className="line-clamp-4 whitespace-pre-wrap text-base text-amber-200/90">
            {current?.notes || liveState?.live.speakerNotes || '—'}
          </div>
        </div>
      </div>
    </div>
  )
}

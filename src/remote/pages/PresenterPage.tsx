import { useEffect, useState } from 'react'
import { formatCountdown } from '@shared/utils'
import { useRemoteSocket } from '../hooks/useRemoteSocket'
import { useWakeLock } from '../hooks/useWakeLock'
import { useRemoteStore } from '../store/remoteStore'
import { resolveRemoteSlideImageUrl } from '../utils/slideImageUrl'

interface PresenterPageProps {
  onNavigate: (path: string) => void
}

export function PresenterPage({ onNavigate }: PresenterPageProps) {
  useWakeLock(true)
  const { sendCommand } = useRemoteSocket(() => onNavigate('/pair'))
  const { liveState, connectionStatus, lastError, token, clearSession } = useRemoteStore()
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])

  const slides = liveState?.live.slides ?? []
  const idx = liveState?.live.slideIndex ?? 0
  const current = slides[idx] ?? null
  const next = slides[idx + 1] ?? null
  const locked = liveState?.operatorLock ?? false

  const remainingSec =
    liveState?.timer.running && liveState.timer.targetTimestamp
      ? Math.max(0, Math.ceil((liveState.timer.targetTimestamp - now) / 1000))
      : (liveState?.timer.remainingSec ?? 0)

  return (
    <div className="flex min-h-full flex-col bg-neutral-950 text-white">
      <header className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connectionStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="text-sm font-bold">Presenter</span>
          {liveState?.timer.mode !== 'none' && (
            <span className="ml-2 rounded bg-neutral-900 px-2 py-0.5 font-mono text-xs text-amber-300">
              {formatCountdown(remainingSec)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('/stage')}
            className="touch-btn rounded-md border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300"
          >
            Stage
          </button>
          <button
            onClick={() => {
              clearSession()
              onNavigate('/pair')
            }}
            className="touch-btn rounded-md border border-neutral-800 px-2.5 py-1 text-xs text-neutral-400"
          >
            Unpair
          </button>
        </div>
      </header>

      {locked && (
        <div className="bg-amber-500/20 px-4 py-2 text-center text-xs font-semibold text-amber-300">
          Locked by Main Operator — read-only mode
        </div>
      )}

      {lastError && !locked && (
        <div className="bg-red-950/60 px-4 py-2 text-center text-xs text-red-300">{lastError}</div>
      )}

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-red-400 uppercase">
            <span>{liveState?.live.title || 'Live'}</span>
            <span>
              {slides.length > 0 ? `${idx + 1} / ${slides.length}` : 'No Slides'}
            </span>
          </div>
          {current?.imageUrl ? (
            <img
              src={resolveRemoteSlideImageUrl(current.imageUrl, token) ?? undefined}
              alt={current.label || 'Slide'}
              className="mt-2 aspect-video w-full rounded bg-black object-contain"
            />
          ) : (
            <div className="mt-2 whitespace-pre-wrap text-xl font-semibold leading-snug text-white">
              {current?.stageText ?? current?.text ?? 'Waiting for host…'}
            </div>
          )}
        </div>

        {next && (
          <div className="rounded-xl border border-neutral-800/70 bg-neutral-900/50 p-3">
            <div className="text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">
              Next
            </div>
            <div className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-neutral-300">
              {next.stageText ?? next.text}
            </div>
          </div>
        )}

        {liveState?.live.speakerNotes && (
          <div className="rounded-xl border border-amber-900/40 bg-amber-950/20 p-3">
            <div className="text-[10px] font-semibold tracking-wider text-amber-400 uppercase">
              Notes
            </div>
            <div className="mt-1 whitespace-pre-wrap text-xs text-amber-100/90">
              {liveState.live.speakerNotes}
            </div>
          </div>
        )}

        {slides.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {slides.map((s, sIdx) => (
              <button
                key={s.id}
                disabled={locked}
                onClick={() => void sendCommand({ type: 'live.gotoSlide', payload: { index: sIdx } })}
                className={`touch-btn rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40 ${
                  sIdx === idx
                    ? 'border-red-500 bg-red-600/25 text-white'
                    : 'border-neutral-800 bg-neutral-900 text-neutral-400'
                }`}
              >
                {s.label || sIdx + 1}
              </button>
            ))}
          </div>
        )}

        <div className="mt-auto grid grid-cols-2 gap-3 pt-2">
          <button
            disabled={locked || idx <= 0}
            onClick={() => void sendCommand({ type: 'live.prev', payload: {} })}
            className="touch-btn rounded-2xl border border-neutral-700 bg-neutral-800 py-8 text-2xl font-bold text-white active:bg-neutral-700 disabled:opacity-35"
          >
            ← Prev
          </button>
          <button
            disabled={locked || idx >= slides.length - 1}
            onClick={() => void sendCommand({ type: 'live.next', payload: {} })}
            className="touch-btn rounded-2xl bg-emerald-600 py-8 text-2xl font-bold text-white active:bg-emerald-500 disabled:opacity-35"
          >
            Next →
          </button>
        </div>
      </main>
    </div>
  )
}

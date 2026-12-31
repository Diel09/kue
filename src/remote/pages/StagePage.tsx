import { useEffect, useState } from 'react'
import { formatCountdown } from '@shared/utils'
import { useRemoteSocket } from '../hooks/useRemoteSocket'
import { useWakeLock } from '../hooks/useWakeLock'
import { useRemoteStore } from '../store/remoteStore'
import { resolveRemoteSlideImageUrl } from '../utils/slideImageUrl'

interface StagePageProps {
  onNavigate: (path: string) => void
}

export function StagePage({ onNavigate }: StagePageProps) {
  useWakeLock(true)
  useRemoteSocket(() => onNavigate('/pair'))
  const { liveState, role, token } = useRemoteStore()
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])

  const slides = liveState?.live.slides ?? []
  const idx = liveState?.live.slideIndex ?? 0
  const current = slides[idx] ?? null
  const next = slides[idx + 1] ?? null

  const showTimer = liveState?.timer.showOnStage && liveState.timer.mode !== 'none'
  const remainingSec =
    liveState?.timer.running && liveState.timer.targetTimestamp
      ? Math.max(0, Math.ceil((liveState.timer.targetTimestamp - now) / 1000))
      : (liveState?.timer.remainingSec ?? 0)

  const clock = new Date(now).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })

  return (
    <div className="flex min-h-full flex-col bg-black p-6 text-white">
      <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
        <button
          onClick={() => onNavigate(role === 'operator' ? '/operator' : '/presenter')}
          className="touch-btn rounded-md border border-neutral-800 px-2.5 py-1 text-xs text-neutral-400"
        >
          ← Back
        </button>
        <div className="flex items-center gap-6">
          {showTimer && (
            <span className="font-mono text-3xl font-bold text-amber-400">
              {liveState?.timer.label ? `${liveState.timer.label} ` : ''}
              {formatCountdown(remainingSec)}
            </span>
          )}
          <span className="font-mono text-2xl font-semibold text-neutral-400">{clock}</span>
        </div>
      </div>

      {liveState?.alerts.stage && (
        <div className="mt-4 rounded-xl border border-amber-500 bg-amber-500/20 px-5 py-3 text-center text-2xl font-bold text-amber-200">
          {liveState.alerts.stage.text}
        </div>
      )}

      <div className="flex flex-1 flex-col justify-center py-8 text-center">
        {current?.imageUrl ? (
          <img
            src={resolveRemoteSlideImageUrl(current.imageUrl, token) ?? undefined}
            alt={current.label || 'Slide'}
            className="mx-auto max-h-[60vh] w-full rounded object-contain"
          />
        ) : (
          <div className="whitespace-pre-wrap text-4xl font-bold leading-snug sm:text-5xl">
            {current?.stageText ?? current?.text ?? ''}
          </div>
        )}
      </div>

      {next && (
        <div className="border-t border-neutral-800 pt-4 text-center">
          <div className="text-xs font-semibold tracking-widest text-neutral-500 uppercase">
            Next
          </div>
          <div className="mt-1 whitespace-pre-wrap text-xl text-neutral-400">
            {next.stageText ?? next.text}
          </div>
        </div>
      )}
    </div>
  )
}

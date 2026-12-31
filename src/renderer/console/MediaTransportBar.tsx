import type { CommandResult, HostOrClientCommand, MediaAsset, MediaState } from '@shared/schemas'
import { formatMediaTime } from '@shared/utils'

interface MediaTransportBarProps {
  asset: MediaAsset
  media: MediaState
  backgroundVideoPaused: boolean
  dispatch: (command: HostOrClientCommand) => Promise<CommandResult>
}

export function MediaTransportBar({
  asset,
  media,
  backgroundVideoPaused,
  dispatch
}: MediaTransportBarProps) {
  const isVideo = asset.type === 'video'
  const isPlaying = media.status === 'playing'
  const duration = media.durationSec > 0 ? media.durationSec : (asset.durationSec ?? 0)

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-neutral-800 bg-neutral-900 p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
            {isVideo ? 'Video Live' : 'Image Live'}
          </span>
          <span className="truncate text-xs font-semibold text-white">{asset.name}</span>
          {backgroundVideoPaused && (
            <span className="shrink-0 rounded bg-amber-900/60 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              BG Video Paused (Single-Layer Guard)
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isVideo && (
            <button
              onClick={() =>
                void dispatch({
                  type: 'media.control',
                  payload: { action: isPlaying ? 'pause' : 'play' }
                })
              }
              className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>
          )}
          <button
            onClick={() => void dispatch({ type: 'media.control', payload: { action: 'stop' } })}
            className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1 text-xs font-semibold text-neutral-200 hover:bg-neutral-800"
          >
            Stop
          </button>
        </div>
      </div>

      {isVideo && (
        <div className="flex flex-wrap items-center gap-3">
          {/* Scrub bar */}
          <div className="flex min-w-[200px] flex-1 items-center gap-2">
            <span className="w-10 text-right font-mono text-[11px] text-neutral-400">
              {formatMediaTime(media.positionSec)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.5}
              value={Math.min(media.positionSec, duration > 0 ? duration : 100)}
              onChange={(e) =>
                void dispatch({
                  type: 'media.control',
                  payload: { action: 'seek', value: Number(e.target.value) }
                })
              }
              className="flex-1 accent-emerald-500"
            />
            <span className="w-10 font-mono text-[11px] text-neutral-400">
              {formatMediaTime(duration)}
            </span>
          </div>

          {/* Mute + Volume */}
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                void dispatch({
                  type: 'media.control',
                  payload: { action: 'mute', value: !media.muted }
                })
              }
              className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                media.muted
                  ? 'border-amber-500 bg-amber-600/30 text-amber-200'
                  : 'border-neutral-700 bg-neutral-950 text-neutral-300 hover:bg-neutral-800'
              }`}
            >
              {media.muted ? 'Muted' : 'Audio'}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={media.muted ? 0 : media.volume}
              onChange={(e) =>
                void dispatch({
                  type: 'media.control',
                  payload: { action: 'volume', value: Number(e.target.value) }
                })
              }
              className="w-20 accent-sky-500"
            />
          </div>

          {/* On End */}
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <span>On End:</span>
            <select
              value={media.onEnd}
              onChange={(e) =>
                void dispatch({
                  type: 'media.control',
                  payload: {
                    action: 'setOnEnd',
                    onEnd: e.target.value as MediaState['onEnd']
                  }
                })
              }
              className="rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-white"
            >
              <option value="stop">Stop</option>
              <option value="blackout">Blackout</option>
              <option value="next">Next Slide</option>
            </select>
          </div>
        </div>
      )}
    </div>
  )
}

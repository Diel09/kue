import { useState } from 'react'
import type { CommandResult, HostOrClientCommand, MediaAsset } from '@shared/schemas'
import { formatMediaTime } from '@shared/utils'
import { extractMediaThumbnail, mediaAssetUrl, mediaThumbUrl } from '../utils/mediaUrl'

interface MediaPanelProps {
  assets: MediaAsset[]
  activeBackgroundId: string | null
  activeForegroundId: string | null
  dispatch: (command: HostOrClientCommand) => Promise<CommandResult>
}

export function MediaPanel({
  assets,
  activeBackgroundId,
  activeForegroundId,
  dispatch
}: MediaPanelProps) {
  const [filter, setFilter] = useState<'all' | 'image' | 'video'>('all')
  const [importing, setImporting] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const filtered = assets.filter((a) => (filter === 'all' ? true : a.type === filter))

  const handleImport = async (): Promise<void> => {
    setImporting(true)
    try {
      const imported = await window.churchScreen.media.importFiles()
      for (const asset of imported) {
        const meta = await extractMediaThumbnail(asset)
        if (meta) {
          await window.churchScreen.media.saveThumbnail(asset.id, meta.dataUrl, {
            durationSec: meta.durationSec,
            width: meta.width,
            height: meta.height
          })
        }
      }
    } finally {
      setImporting(false)
    }
  }

  const handleToggleBackground = (assetId: string): void => {
    const nextId = activeBackgroundId === assetId ? null : assetId
    void dispatch({
      type: 'live.setBackground',
      payload: { backgroundMediaId: nextId }
    })
  }

  const handlePlayForeground = (asset: MediaAsset): void => {
    if (activeForegroundId === asset.id) {
      void dispatch({ type: 'media.control', payload: { action: 'stop' } })
      return
    }
    void dispatch({
      type: 'media.control',
      payload: {
        action: 'load',
        assetId: asset.id,
        durationSec: asset.durationSec ?? 0,
        autoPlay: true
      }
    })
  }

  const handleDelete = async (id: string): Promise<void> => {
    await window.churchScreen.media.delete(id)
    setConfirmDeleteId(null)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="border-b border-neutral-800 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => void handleImport()}
            disabled={importing}
            className="flex-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {importing ? 'Importing…' : '+ Import Media'}
          </button>
          {activeBackgroundId && (
            <button
              onClick={() =>
                void dispatch({ type: 'live.setBackground', payload: { backgroundMediaId: null } })
              }
              title="Clear live background"
              className="rounded-md border border-neutral-700 px-2.5 py-1.5 text-[11px] text-neutral-300 hover:bg-neutral-800 hover:text-white"
            >
              Clear BG
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1 text-[11px]">
          {(['all', 'image', 'video'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded py-1 font-medium capitalize transition ${
                filter === f
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
              }`}
            >
              {f === 'all' ? `All (${assets.length})` : `${f}s`}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {filtered.length === 0 ? (
          <div className="p-4 text-center text-xs text-neutral-500">
            Import images (PNG, JPG, WebP) or videos (MP4, WebM, MOV) to use as looping motion
            backgrounds or foreground media.
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((asset) => {
              const isBg = activeBackgroundId === asset.id
              const isFg = activeForegroundId === asset.id
              const previewSrc = asset.thumbnailPath
                ? mediaThumbUrl(asset.id)
                : asset.type === 'image'
                  ? mediaAssetUrl(asset.id)
                  : null

              return (
                <div
                  key={asset.id}
                  className={`rounded-lg border p-2 transition ${
                    isFg
                      ? 'border-red-500/80 bg-red-950/20'
                      : isBg
                        ? 'border-emerald-500/80 bg-emerald-950/20'
                        : 'border-neutral-800 bg-neutral-900'
                  }`}
                >
                  <div className="relative mb-2 aspect-video w-full overflow-hidden rounded bg-black">
                    {previewSrc ? (
                      <img
                        src={previewSrc}
                        alt={asset.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">
                        Video
                      </div>
                    )}
                    <span className="absolute top-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-neutral-200 uppercase">
                      {asset.type}
                    </span>
                    {asset.type === 'video' && asset.durationSec ? (
                      <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] text-neutral-200">
                        {formatMediaTime(asset.durationSec)}
                      </span>
                    ) : null}
                    {isBg && (
                      <span className="absolute top-1 right-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                        BG
                      </span>
                    )}
                    {isFg && (
                      <span className="absolute top-1 right-1 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                        Live
                      </span>
                    )}
                  </div>

                  <div className="truncate text-xs font-medium text-neutral-100">{asset.name}</div>

                  <div className="mt-2 flex items-center gap-1">
                    <button
                      onClick={() => handleToggleBackground(asset.id)}
                      className={`flex-1 rounded px-2 py-1 text-[10px] font-semibold transition ${
                        isBg
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'border border-neutral-700 bg-neutral-950 text-neutral-300 hover:bg-neutral-800 hover:text-white'
                      }`}
                    >
                      {isBg ? 'Clear BG' : 'Set BG'}
                    </button>
                    <button
                      onClick={() => handlePlayForeground(asset)}
                      className={`flex-1 rounded px-2 py-1 text-[10px] font-semibold transition ${
                        isFg
                          ? 'bg-red-600 text-white hover:bg-red-500'
                          : 'border border-neutral-700 bg-neutral-950 text-neutral-300 hover:bg-neutral-800 hover:text-white'
                      }`}
                    >
                      {isFg ? 'Stop' : asset.type === 'video' ? 'Play' : 'Show'}
                    </button>
                    {confirmDeleteId === asset.id ? (
                      <button
                        onClick={() => void handleDelete(asset.id)}
                        className="rounded bg-red-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-red-600"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(asset.id)}
                        title="Delete media asset"
                        className="rounded border border-neutral-800 px-1.5 py-1 text-[10px] text-neutral-400 hover:border-red-800 hover:text-red-400"
                      >
                        Del
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

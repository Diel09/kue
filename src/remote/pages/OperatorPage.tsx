import { useEffect, useState } from 'react'
import type { SongSearchResult, SongWithDetails } from '@shared/schemas'
import { formatCountdown } from '@shared/utils'
import { RemoteBiblePicker } from '../components/RemoteBiblePicker'
import { useRemoteSocket } from '../hooks/useRemoteSocket'
import { useWakeLock } from '../hooks/useWakeLock'
import { useRemoteStore } from '../store/remoteStore'

interface OperatorPageProps {
  onNavigate: (path: string) => void
}

type Tab = 'live' | 'bible' | 'songs' | 'alerts'

export function OperatorPage({ onNavigate }: OperatorPageProps) {
  useWakeLock(true)
  const { sendCommand } = useRemoteSocket(() => onNavigate('/pair'))
  const { token, liveState, activeSchedule, connectionStatus, lastError, clearSession } =
    useRemoteStore()

  const [tab, setTab] = useState<Tab>('live')
  const [songQuery, setSongQuery] = useState('')
  const [songs, setSongs] = useState<SongSearchResult[]>([])
  const [audienceAlert, setAudienceAlert] = useState('')
  const [stageAlert, setStageAlert] = useState('')
  const [timerMinutes, setTimerMinutes] = useState(5)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (tab !== 'songs' || !token) return
    const controller = new AbortController()
    const url = songQuery.trim()
      ? `/api/songs?q=${encodeURIComponent(songQuery.trim())}`
      : '/api/songs'
    fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { songs?: SongSearchResult[] } | null) => {
        if (data?.songs) setSongs(data.songs)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [tab, songQuery, token])

  const loadSongToPreview = async (songId: string, goLive: boolean): Promise<void> => {
    if (!token) return
    const res = await fetch(`/api/songs/${encodeURIComponent(songId)}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    if (!res.ok) return
    const detail = (await res.json()) as SongWithDetails
    const slides = detail.sections.map((sec) => ({
      id: sec.id,
      label: sec.label,
      text: sec.content.replace(/\[[^\]]+\]/g, ''),
      stageText: sec.content
    }))
    const pRes = await sendCommand({
      type: 'preview.load',
      payload: {
        itemId: detail.song.id,
        itemType: 'song',
        title: detail.song.title,
        slides,
        slideIndex: 0
      }
    })
    if (pRes.ok && goLive) {
      await sendCommand({ type: 'live.push', payload: { slideIndex: 0 } })
    }
  }

  const locked = liveState?.operatorLock ?? false
  const liveSlides = liveState?.live.slides ?? []
  const liveIdx = liveState?.live.slideIndex ?? 0
  const previewSlides = liveState?.preview.slides ?? []
  const remainingSec =
    liveState?.timer.running && liveState.timer.targetTimestamp
      ? Math.max(0, Math.ceil((liveState.timer.targetTimestamp - now) / 1000))
      : (liveState?.timer.remainingSec ?? 0)

  return (
    <div className="flex min-h-full flex-col bg-neutral-950 text-white">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-neutral-800 bg-neutral-950/95 px-3 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connectionStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="text-sm font-bold">Operator</span>
          <span className="font-mono text-[11px] text-neutral-500">
            v{liveState?.version ?? 0}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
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
        <div className="bg-red-950/60 px-4 py-1.5 text-center text-xs text-red-300">
          {lastError}
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="grid grid-cols-4 border-b border-neutral-800 bg-neutral-900 text-xs font-semibold">
        {(
          [
            ['live', 'Live'],
            ['bible', 'Bible'],
            ['songs', 'Songs'],
            ['alerts', 'Timers & Alerts']
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`touch-btn border-b-2 py-3 transition ${
              tab === id ? 'border-emerald-500 text-white' : 'border-transparent text-neutral-400'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-3">
        {tab === 'live' && (
          <>
            {/* Safety Toggles */}
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['clearText', 'Clear'],
                  ['blackout', 'Black'],
                  ['logo', 'Logo'],
                  ['freeze', 'Freeze']
                ] as const
              ).map(([key, label]) => {
                const active = liveState?.safety[key] ?? false
                return (
                  <button
                    key={key}
                    disabled={locked}
                    onClick={() =>
                      void sendCommand({
                        type: 'live.setSafety',
                        payload: { [key]: !active }
                      })
                    }
                    className={`touch-btn rounded-xl border py-3 text-xs font-bold uppercase disabled:opacity-40 ${
                      active
                        ? 'border-red-500 bg-red-600 text-white'
                        : 'border-neutral-800 bg-neutral-900 text-neutral-300'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            {/* Live Card */}
            <div className="rounded-xl border border-red-900/60 bg-neutral-900 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-red-400 uppercase">
                <span>LIVE: {liveState?.live.title || 'Empty'}</span>
                <span>
                  {liveSlides.length > 0 ? `${liveIdx + 1} / ${liveSlides.length}` : '0 / 0'}
                </span>
              </div>
              <div className="mt-2 min-h-[72px] whitespace-pre-wrap text-base font-medium text-white">
                {liveSlides[liveIdx]?.text ?? 'No live slide.'}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  disabled={locked || liveIdx <= 0}
                  onClick={() => void sendCommand({ type: 'live.prev', payload: {} })}
                  className="touch-btn rounded-xl border border-neutral-700 bg-neutral-800 py-4 text-base font-bold text-white disabled:opacity-35"
                >
                  ← Prev
                </button>
                <button
                  disabled={locked || liveIdx >= liveSlides.length - 1}
                  onClick={() => void sendCommand({ type: 'live.next', payload: {} })}
                  className="touch-btn rounded-xl bg-emerald-600 py-4 text-base font-bold text-white disabled:opacity-35"
                >
                  Next →
                </button>
              </div>
              {liveSlides.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {liveSlides.map((s, i) => (
                    <button
                      key={s.id}
                      disabled={locked}
                      onClick={() =>
                        void sendCommand({ type: 'live.gotoSlide', payload: { index: i } })
                      }
                      className={`touch-btn rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                        i === liveIdx
                          ? 'border-red-500 bg-red-600/30 text-white'
                          : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                      }`}
                    >
                      {s.label || i + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Preview Card */}
            <div className="rounded-xl border border-sky-900/60 bg-neutral-900 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-sky-400 uppercase">
                  PREVIEW: {liveState?.preview.title || 'Empty'}
                </span>
                <button
                  disabled={locked || previewSlides.length === 0}
                  onClick={() => void sendCommand({ type: 'live.push', payload: {} })}
                  className="touch-btn rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                >
                  Push Live
                </button>
              </div>
              <div className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-neutral-300">
                {previewSlides[liveState?.preview.slideIndex ?? 0]?.text ?? 'Nothing staged in preview.'}
              </div>
            </div>

            {/* Active Schedule */}
            {activeSchedule && activeSchedule.items.length > 0 && (
              <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-3">
                <div className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                  Schedule: {activeSchedule.schedule.name}
                </div>
                <div className="mt-2 flex flex-col gap-1.5">
                  {activeSchedule.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-neutral-200">
                        {item.titleOverride || item.itemType}
                      </span>
                      <span className="ml-2 shrink-0 rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400 uppercase">
                        {item.itemType}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'bible' && token && (
          <RemoteBiblePicker token={token} disabled={locked} sendCommand={sendCommand} />
        )}

        {tab === 'songs' && (
          <div className="flex flex-col gap-3">
            <input
              type="text"
              value={songQuery}
              onChange={(e) => setSongQuery(e.target.value)}
              placeholder="Search songs by title, author, or lyrics…"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-sm text-white placeholder-neutral-500"
            />
            <div className="flex flex-col gap-2">
              {songs.map((song) => (
                <div
                  key={song.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-900 p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">{song.title}</div>
                    {song.author && (
                      <div className="truncate text-xs text-neutral-400">{song.author}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      disabled={locked}
                      onClick={() => void loadSongToPreview(song.id, false)}
                      className="touch-btn rounded-md border border-sky-700 px-2.5 py-1.5 text-xs font-semibold text-sky-300 disabled:opacity-40"
                    >
                      Preview
                    </button>
                    <button
                      disabled={locked}
                      onClick={() => void loadSongToPreview(song.id, true)}
                      className="touch-btn rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                    >
                      Live
                    </button>
                  </div>
                </div>
              ))}
              {songs.length === 0 && (
                <div className="py-6 text-center text-xs text-neutral-500">No songs found.</div>
              )}
            </div>
          </div>
        )}

        {tab === 'alerts' && (
          <div className="flex flex-col gap-4">
            {/* Timer */}
            <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-amber-400 uppercase">
                  Countdown Timer
                </span>
                <span className="font-mono text-2xl font-bold text-white">
                  {formatCountdown(remainingSec)}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={timerMinutes}
                  onChange={(e) => setTimerMinutes(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-center font-mono text-sm text-white"
                />
                <span className="text-xs text-neutral-400">min</span>
                <button
                  disabled={locked}
                  onClick={() =>
                    void sendCommand({
                      type: 'timer.control',
                      payload: {
                        action: 'configure',
                        mode: 'duration',
                        durationSec: timerMinutes * 60,
                        showOnStage: true
                      }
                    })
                  }
                  className="touch-btn rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                >
                  Set
                </button>
                <button
                  disabled={locked}
                  onClick={() =>
                    void sendCommand({
                      type: 'timer.control',
                      payload: { action: liveState?.timer.running ? 'pause' : 'start' }
                    })
                  }
                  className="touch-btn rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  {liveState?.timer.running ? 'Pause' : 'Start'}
                </button>
                <button
                  disabled={locked}
                  onClick={() =>
                    void sendCommand({
                      type: 'timer.control',
                      payload: { action: 'reset', durationSec: timerMinutes * 60 }
                    })
                  }
                  className="touch-btn rounded-md border border-neutral-700 px-3 py-2 text-xs text-neutral-300 disabled:opacity-40"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Audience Alert */}
            <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                Audience Banner Alert
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={audienceAlert}
                  onChange={(e) => setAudienceAlert(e.target.value)}
                  placeholder="e.g. Nursery parent #42 please check in"
                  className="flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
                />
                <button
                  disabled={locked || !audienceAlert.trim()}
                  onClick={() => {
                    void sendCommand({
                      type: 'alert.audience',
                      payload: { text: audienceAlert.trim(), position: 'bottom', durationSec: 30 }
                    })
                    setAudienceAlert('')
                  }}
                  className="touch-btn rounded-md bg-amber-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  Send
                </button>
                <button
                  disabled={locked}
                  onClick={() =>
                    void sendCommand({ type: 'alert.clear', payload: { target: 'audience' } })
                  }
                  className="touch-btn rounded-md border border-neutral-700 px-3 py-2 text-xs text-neutral-300 disabled:opacity-40"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Stage Alert */}
            <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                Stage-Only Message
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={stageAlert}
                  onChange={(e) => setStageAlert(e.target.value)}
                  placeholder="e.g. Wrap up in 2 minutes"
                  className="flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
                />
                <button
                  disabled={locked || !stageAlert.trim()}
                  onClick={() => {
                    void sendCommand({
                      type: 'alert.stage',
                      payload: { text: stageAlert.trim() }
                    })
                    setStageAlert('')
                  }}
                  className="touch-btn rounded-md bg-sky-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  Send
                </button>
                <button
                  disabled={locked}
                  onClick={() =>
                    void sendCommand({ type: 'alert.clear', payload: { target: 'stage' } })
                  }
                  className="touch-btn rounded-md border border-neutral-700 px-3 py-2 text-xs text-neutral-300 disabled:opacity-40"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

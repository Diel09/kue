import { useEffect, useState } from 'react'
import {
  DEFAULT_THEME_CONFIG,
  type ConnectedDevice,
  type Deck,
  type RecoveryInfo,
  type ScheduleItem,
  type SongWithDetails
} from '@shared/schemas'
import { SlideCanvas } from '../components/SlideCanvas'
import { BiblePanel } from './BiblePanel'
import { DecksPanel } from './DecksPanel'
import { DisplaysModal } from './DisplaysModal'
import { MediaPanel } from './MediaPanel'
import { MediaTransportBar } from './MediaTransportBar'
import { RemoteModal } from './RemoteModal'
import { ScheduleItemModal } from './ScheduleItemModal'
import { SongEditorModal } from './SongEditorModal'
import { SongsPanel } from './SongsPanel'
import { ThemesModal } from './ThemesModal'
import { TimersAlertsPanel } from './TimersAlertsPanel'
import { useConsoleStore } from './store'
import { useKeyboardShortcuts } from './useKeyboardShortcuts'

const TRANSITION_PRESETS = [0, 150, 300, 500, 800]

export function App() {
  const {
    liveState,
    themes,
    displays,
    displayAssignment,
    schedules,
    activeSchedule,
    selectedItemId,
    mediaAssets,
    hydrate,
    setLiveState,
    setThemes,
    setDisplays,
    setMediaAssets,
    setSchedules,
    selectSchedule,
    refreshActiveSchedule,
    setDisplayAssignment,
    loadItemIntoPreview,
    dispatch
  } = useConsoleStore()

  const [showDisplays, setShowDisplays] = useState(false)
  const [showThemes, setShowThemes] = useState(false)
  const [showRemote, setShowRemote] = useState(false)
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDevice[]>([])
  const [decks, setDecks] = useState<Deck[]>([])
  const [recoveryInfo, setRecoveryInfo] = useState<RecoveryInfo | null>(null)
  const [bundleNotice, setBundleNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [editingItem, setEditingItem] = useState<ScheduleItem | null | undefined>(undefined)
  const [editingSong, setEditingSong] = useState<SongWithDetails | null | undefined>(undefined)
  const [sidebarTab, setSidebarTab] = useState<'schedule' | 'songs' | 'bible' | 'media' | 'decks'>('schedule')
  const [rightTab, setRightTab] = useState<'controls' | 'timers'>('controls')
  const [newScheduleName, setNewScheduleName] = useState('')
  const [creatingSchedule, setCreatingSchedule] = useState(false)

  useEffect(() => {
    void hydrate()
    const unsubState = window.churchScreen.state.onUpdate(setLiveState)
    const unsubThemes = window.churchScreen.themes.onChange(setThemes)
    const unsubDisplays = window.churchScreen.displays.onChange(setDisplays)
    const unsubMedia = window.churchScreen.media.onChange(setMediaAssets)
    const unsubDevices = window.churchScreen.remote.onDevicesChange(setConnectedDevices)
    const unsubDecks = window.churchScreen.decks.onChange(setDecks)
    void window.churchScreen.remote.listDevices().then(setConnectedDevices)
    void window.churchScreen.decks.list().then(setDecks)
    void window.churchScreen.recovery.getInfo().then((info) => {
      if (info.hasRecovery) setRecoveryInfo(info)
    })
    const unsubSchedules = window.churchScreen.schedules.onChange((list) => {
      void setSchedules(list)
    })

    return () => {
      unsubState()
      unsubThemes()
      unsubDisplays()
      unsubMedia()
      unsubDevices()
      unsubDecks()
      unsubSchedules()
    }
  }, [hydrate, setLiveState, setThemes, setDisplays, setMediaAssets, setSchedules])

  useKeyboardShortcuts({
    liveState,
    disabled:
      showDisplays ||
      showThemes ||
      showRemote ||
      editingItem !== undefined ||
      editingSong !== undefined ||
      creatingSchedule,
    dispatch
  })

  if (!liveState) {
    return (
      <div className="flex h-screen items-center justify-center bg-neutral-950 text-sm text-neutral-400">
        Connecting to presentation engine…
      </div>
    )
  }

  const previewSlide = liveState.preview.slides[liveState.preview.slideIndex] ?? null
  const liveSlide = liveState.live.slides[liveState.live.slideIndex] ?? null

  const activeTheme =
    themes.find((t) => t.id === (liveSlide?.themeOverrideId ?? liveState.live.activeThemeId))
      ?.config ??
    themes.find((t) => t.isDefault)?.config ??
    DEFAULT_THEME_CONFIG

  const previewTheme =
    themes.find((t) => t.id === (previewSlide?.themeOverrideId ?? liveState.live.activeThemeId))
      ?.config ?? activeTheme

  const liveBgMediaId =
    liveState.live.backgroundMediaId ??
    liveSlide?.backgroundMediaId ??
    activeTheme.backgroundMediaId ??
    null
  const liveBgMedia = liveBgMediaId
    ? (mediaAssets.find((a) => a.id === liveBgMediaId) ?? null)
    : null

  const fgMediaAsset = liveState.media.activeAssetId
    ? (mediaAssets.find((a) => a.id === liveState.media.activeAssetId) ?? null)
    : null
  const bgVideoPaused =
    liveBgMedia?.type === 'video' &&
    fgMediaAsset?.type === 'video' &&
    liveState.media.status !== 'idle'

  const handleCreateSchedule = async (): Promise<void> => {
    const trimmed = newScheduleName.trim()
    if (!trimmed) return
    const created = await window.churchScreen.schedules.create({ name: trimmed })
    setNewScheduleName('')
    setCreatingSchedule(false)
    await selectSchedule(created.id)
  }

  const handleDeleteSchedule = async (): Promise<void> => {
    if (!activeSchedule) return
    await window.churchScreen.schedules.delete(activeSchedule.schedule.id)
  }

  const handleExportBundle = async (): Promise<void> => {
    if (!activeSchedule) return
    setBundleNotice(null)
    const res = await window.churchScreen.bundle.exportSchedule(activeSchedule.schedule.id)
    if (res.canceled) return
    if (res.ok) {
      setBundleNotice({ kind: 'ok', text: `Exported bundle to ${res.outputPath}` })
    } else {
      setBundleNotice({ kind: 'error', text: res.error ?? 'Failed to export bundle.' })
    }
  }

  const handleImportBundle = async (): Promise<void> => {
    setBundleNotice(null)
    const res = await window.churchScreen.bundle.importBundle()
    if (res.canceled) return
    if (res.ok) {
      setBundleNotice({
        kind: 'ok',
        text: `Imported "${res.scheduleName ?? 'Schedule'}" (+${res.songsImported} songs, +${res.mediaImported} media, +${res.decksImported} decks)`
      })
      if (res.scheduleId) {
        await selectSchedule(res.scheduleId)
      }
    } else {
      setBundleNotice({ kind: 'error', text: res.error ?? 'Failed to import bundle.' })
    }
  }

  const handleRestoreRecovery = async (): Promise<void> => {
    const restored = await window.churchScreen.recovery.restore()
    if (restored) setLiveState(restored)
    setRecoveryInfo(null)
  }

  const handleDismissRecovery = async (): Promise<void> => {
    await window.churchScreen.recovery.dismiss()
    setRecoveryInfo(null)
  }

  const handleMoveItem = async (index: number, delta: -1 | 1): Promise<void> => {
    if (!activeSchedule) return
    const items = activeSchedule.items
    const target = index + delta
    if (target < 0 || target >= items.length) return
    const ordered = items.map((i) => i.id)
    const [moved] = ordered.splice(index, 1)
    if (!moved) return
    ordered.splice(target, 0, moved)
    await window.churchScreen.schedules.reorderItems(activeSchedule.schedule.id, ordered)
    await refreshActiveSchedule()
  }

  const handleRemoveItem = async (itemId: string): Promise<void> => {
    await window.churchScreen.schedules.removeItem(itemId)
    await refreshActiveSchedule()
  }

  const safetyButton = (
    key: 'clearText' | 'blackout' | 'logo' | 'freeze',
    label: string,
    shortcut: string,
    activeClass: string
  ) => {
    const isActive = liveState.safety[key]
    return (
      <button
        onClick={() =>
          void dispatch({
            type: 'live.setSafety',
            payload: { [key]: !isActive }
          })
        }
        className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${
          isActive
            ? `${activeClass} text-white shadow-md`
            : 'border-neutral-800 bg-neutral-950 text-neutral-300 hover:border-neutral-600 hover:text-white'
        }`}
      >
        <span>{label}</span>
        <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">{shortcut}</span>
      </button>
    )
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-neutral-950 text-neutral-100">
      {/* Top Toolbar */}
      <header className="flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-4 py-2.5">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-sm font-bold">
              +
            </div>
            <span className="text-sm font-semibold tracking-tight">KUE</span>
          </div>

          <div className="h-5 w-px bg-neutral-800" />

          {/* Schedule switcher */}
          <div className="flex items-center gap-2">
            <select
              value={activeSchedule?.schedule.id ?? ''}
              onChange={(e) => void selectSchedule(e.target.value || null)}
              className="rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1 text-xs text-white"
            >
              {schedules.length === 0 && <option value="">No Schedules</option>}
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {creatingSchedule ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={newScheduleName}
                  onChange={(e) => setNewScheduleName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCreateSchedule()
                    if (e.key === 'Escape') setCreatingSchedule(false)
                  }}
                  placeholder="Schedule name"
                  className="w-36 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-white"
                />
                <button
                  onClick={() => void handleCreateSchedule()}
                  className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-medium text-white"
                >
                  Save
                </button>
                <button
                  onClick={() => setCreatingSchedule(false)}
                  className="rounded-md px-2 py-1 text-xs text-neutral-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setCreatingSchedule(true)}
                className="rounded-md border border-neutral-700 px-2.5 py-1 text-xs text-neutral-200 hover:bg-neutral-800"
              >
                + Schedule
              </button>
            )}
            {activeSchedule && !creatingSchedule && (
              <>
                <button
                  onClick={() => void handleExportBundle()}
                  title="Export schedule as portable .cscreen bundle"
                  className="rounded-md border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white"
                >
                  Export
                </button>
                <button
                  onClick={() => void handleDeleteSchedule()}
                  title="Delete active schedule"
                  className="rounded-md border border-neutral-800 px-2 py-1 text-xs text-neutral-400 hover:border-red-800 hover:text-red-400"
                >
                  Delete
                </button>
              </>
            )}
            {!creatingSchedule && (
              <button
                onClick={() => void handleImportBundle()}
                title="Import portable .cscreen bundle"
                className="rounded-md border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white"
              >
                Import
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              void dispatch({
                type: 'host.setOperatorLock',
                payload: { locked: !liveState.operatorLock }
              })
            }
            title="Block all remote tablet mutations while keeping read-only sync"
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
              liveState.operatorLock
                ? 'border-amber-500 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                : 'border-neutral-700 bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
            }`}
          >
            {liveState.operatorLock ? '🔒 Locked' : 'Lock Remote'}
          </button>
          <button
            onClick={() => setShowRemote(true)}
            className="rounded-md border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700"
          >
            Remote ({connectedDevices.filter((d) => d.online).length})
          </button>
          <button
            onClick={() => setShowThemes(true)}
            className="rounded-md border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700"
          >
            Themes
          </button>
          <button
            onClick={() => setShowDisplays(true)}
            className="rounded-md border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700"
          >
            Displays ({displays.length})
          </button>
          <span className="ml-2 font-mono text-[11px] text-emerald-400">
            v{liveState.version}
          </span>
        </div>
      </header>

      {/* Non-blocking Crash Recovery Banner */}
      {recoveryInfo?.hasRecovery && (
        <div className="flex items-center justify-between border-b border-amber-500/40 bg-amber-950/60 px-4 py-2 text-xs text-amber-100">
          <span>
            Previous session exited unexpectedly. Resume{' '}
            <strong className="font-semibold text-white">{recoveryInfo.liveTitle}</strong>
            {recoveryInfo.slideCount > 0
              ? ` (slide ${recoveryInfo.slideIndex + 1} of ${recoveryInfo.slideCount})`
              : ''}
            ?
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void handleRestoreRecovery()}
              className="rounded bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400"
            >
              Resume Session
            </button>
            <button
              onClick={() => void handleDismissRecovery()}
              className="rounded border border-amber-500/40 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-900/40"
            >
              Start Fresh
            </button>
          </div>
        </div>
      )}

      {/* Bundle export/import feedback */}
      {bundleNotice && (
        <div
          className={`flex items-center justify-between border-b px-4 py-1.5 text-xs ${
            bundleNotice.kind === 'ok'
              ? 'border-emerald-700/50 bg-emerald-950/40 text-emerald-200'
              : 'border-red-700/50 bg-red-950/40 text-red-200'
          }`}
        >
          <span className="truncate">{bundleNotice.text}</span>
          <button
            onClick={() => setBundleNotice(null)}
            className="ml-3 text-[11px] opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-column workspace */}
      <div className="grid flex-1 grid-cols-[290px_1fr_250px] overflow-hidden">
        {/* Left: Tabbed Sidebar (Schedule | Songs | Bible | Media | Decks) */}
        <aside className="flex flex-col border-r border-neutral-800 bg-neutral-900/50 overflow-hidden">
          <div className="grid grid-cols-5 border-b border-neutral-800 bg-neutral-900 text-[9px] font-semibold">
            {(
              [
                ['schedule', 'Schedule'],
                ['songs', 'Songs'],
                ['bible', 'Bible'],
                ['media', 'Media'],
                ['decks', 'Decks']
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => setSidebarTab(tab)}
                className={`border-b-2 py-2.5 tracking-wide uppercase transition ${
                  sidebarTab === tab
                    ? 'border-emerald-500 text-white'
                    : 'border-transparent text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {sidebarTab === 'songs' ? (
            <SongsPanel
              activeScheduleId={activeSchedule?.schedule.id ?? null}
              onEditSong={(song) => setEditingSong(song)}
              onScheduleUpdated={refreshActiveSchedule}
              dispatch={dispatch}
            />
          ) : sidebarTab === 'bible' ? (
            <BiblePanel
              activeScheduleId={activeSchedule?.schedule.id ?? null}
              onScheduleUpdated={refreshActiveSchedule}
              dispatch={dispatch}
            />
          ) : sidebarTab === 'media' ? (
            <MediaPanel
              assets={mediaAssets}
              activeBackgroundId={liveState.live.backgroundMediaId}
              activeForegroundId={liveState.media.activeAssetId}
              dispatch={dispatch}
            />
          ) : sidebarTab === 'decks' ? (
            <DecksPanel
              decks={decks}
              activeScheduleId={activeSchedule?.schedule.id ?? null}
              onScheduleUpdated={refreshActiveSchedule}
              dispatch={dispatch}
            />
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
                <span className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                  Order of Service
                </span>
                {activeSchedule && (
                  <button
                    onClick={() => setEditingItem(null)}
                    className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                  >
                    + Item
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-2">
            {!activeSchedule ? (
              <div className="p-4 text-center text-xs text-neutral-500">
                Create a schedule above to add songs, scripture, or custom slides.
              </div>
            ) : activeSchedule.items.length === 0 ? (
              <div className="p-4 text-center text-xs text-neutral-500">
                No items yet. Click <span className="text-neutral-300">+ Item</span> to add slides.
              </div>
            ) : (
              <div className="space-y-1.5">
                {activeSchedule.items.map((item, idx) => {
                  const isSelected = selectedItemId === item.id
                  const isLiveItem = liveState.live.itemId === item.id
                  return (
                    <div
                      key={item.id}
                      onClick={() => void loadItemIntoPreview(item)}
                      className={`group cursor-pointer rounded-lg border p-2.5 transition ${
                        isLiveItem
                          ? 'border-red-500/70 bg-red-950/20'
                          : isSelected
                            ? 'border-amber-500/70 bg-amber-950/20'
                            : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-neutral-100">
                          {item.titleOverride || item.itemType}
                        </span>
                        <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400 uppercase">
                          {item.itemType}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-end gap-1 opacity-75 group-hover:opacity-100">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleMoveItem(idx, -1)
                          }}
                          disabled={idx === 0}
                          className="rounded px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-white disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleMoveItem(idx, 1)
                          }}
                          disabled={idx === activeSchedule.items.length - 1}
                          className="rounded px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-white disabled:opacity-30"
                        >
                          ↓
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setEditingItem(item)
                          }}
                          className="rounded px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800 hover:text-white"
                        >
                          Edit
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleRemoveItem(item.id)
                          }}
                          className="rounded px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-950"
                        >
                          Del
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
            </>
          )}
        </aside>

        {/* Center: Preview + Live */}
        <main className="flex flex-col gap-4 overflow-y-auto p-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Preview Monitor */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-amber-400 uppercase">
                  Preview {liveState.preview.title ? `· ${liveState.preview.title}` : ''}
                </span>
                <span className="font-mono text-[11px] text-neutral-400">
                  {liveState.preview.slides.length > 0
                    ? `${liveState.preview.slideIndex + 1} / ${liveState.preview.slides.length}`
                    : '0 / 0'}
                </span>
              </div>
              <SlideCanvas
                slide={previewSlide}
                title={liveState.preview.title}
                theme={previewTheme}
                transition={{ type: 'cut', durationMs: 0 }}
                showPlaceholder
                className="rounded-lg border-2 border-amber-500/70 shadow-lg"
              />
              {/* Preview slide strip */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {liveState.preview.slides.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() =>
                      void dispatch({ type: 'preview.gotoSlide', payload: { index: i } })
                    }
                    className={`min-w-[110px] max-w-[140px] shrink-0 rounded-md border p-2 text-left text-[11px] transition ${
                      i === liveState.preview.slideIndex
                        ? 'border-amber-400 bg-amber-950/30 text-white'
                        : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:border-neutral-600'
                    }`}
                  >
                    <div className="truncate font-semibold text-amber-400/90">
                      {s.label || `Slide ${i + 1}`}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] text-neutral-300">{s.text}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Live Monitor */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tracking-wider text-red-400 uppercase">
                    Live {liveState.live.title ? `· ${liveState.live.title}` : ''}
                  </span>
                  {liveState.safety.freeze && (
                    <span className="rounded bg-cyan-600 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                      Frozen
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-neutral-400">
                  {liveState.live.slides.length > 0
                    ? `${liveState.live.slideIndex + 1} / ${liveState.live.slides.length}`
                    : '0 / 0'}
                </span>
              </div>
              <SlideCanvas
                slide={liveSlide}
                title={liveState.live.title}
                theme={activeTheme}
                safety={liveState.safety}
                transition={liveState.live.transition}
                backgroundMedia={liveBgMedia}
                foregroundMedia={
                  fgMediaAsset
                    ? {
                        asset: fgMediaAsset,
                        state: liveState.media,
                        allowAudio: false
                      }
                    : null
                }
                timer={liveState.timer}
                audienceAlert={liveState.alerts.audience}
                showPlaceholder
                className="rounded-lg border-2 border-red-500/80 shadow-lg"
              />
              {/* Live slide strip */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {liveState.live.slides.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() => void dispatch({ type: 'live.gotoSlide', payload: { index: i } })}
                    className={`min-w-[110px] max-w-[140px] shrink-0 rounded-md border p-2 text-left text-[11px] transition ${
                      i === liveState.live.slideIndex
                        ? 'border-red-500 bg-red-950/30 text-white'
                        : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:border-neutral-600'
                    }`}
                  >
                    <div className="truncate font-semibold text-red-400/90">
                      {s.label || `Slide ${i + 1}`}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] text-neutral-300">{s.text}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Foreground Media Transport Bar */}
          {fgMediaAsset && (
            <MediaTransportBar
              asset={fgMediaAsset}
              media={liveState.media}
              backgroundVideoPaused={bgVideoPaused}
              dispatch={dispatch}
            />
          )}

          {/* Transport Bar */}
          <div className="flex items-center justify-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 p-3">
            <button
              onClick={() => void dispatch({ type: 'live.prev', payload: {} })}
              className="rounded-lg border border-neutral-700 bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-neutral-200 hover:bg-neutral-800"
            >
              ← Prev
            </button>
            <button
              onClick={() => void dispatch({ type: 'live.push', payload: {} })}
              disabled={liveState.preview.slides.length === 0}
              className="rounded-lg bg-red-600 px-8 py-2.5 text-sm font-bold tracking-wide text-white uppercase shadow hover:bg-red-500 disabled:opacity-40"
            >
              Go Live (Enter)
            </button>
            <button
              onClick={() => void dispatch({ type: 'live.next', payload: {} })}
              className="rounded-lg border border-neutral-700 bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-neutral-200 hover:bg-neutral-800"
            >
              Next →
            </button>
          </div>
        </main>

        {/* Right: Controls | Timers & Alerts */}
        <aside className="flex flex-col border-l border-neutral-800 bg-neutral-900/50 overflow-hidden">
          <div className="grid grid-cols-2 border-b border-neutral-800 bg-neutral-900 text-[10px] font-semibold">
            {(
              [
                ['controls', 'Controls'],
                ['timers', 'Timers & Alerts']
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => setRightTab(tab)}
                className={`border-b-2 py-2.5 tracking-wide uppercase transition ${
                  rightTab === tab
                    ? 'border-emerald-500 text-white'
                    : 'border-transparent text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-3.5">
            {rightTab === 'timers' ? (
              <TimersAlertsPanel liveState={liveState} dispatch={dispatch} />
            ) : (
              <>
                <div>
                  <div className="mb-2 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                    Safety Toggles
                  </div>
                  <div className="flex flex-col gap-2">
                    {safetyButton('clearText', 'Clear Text', 'C', 'border-amber-500 bg-amber-600')}
                    {safetyButton('blackout', 'Blackout', 'B', 'border-red-500 bg-red-600')}
                    {safetyButton('logo', 'Logo', 'L', 'border-sky-500 bg-sky-600')}
                    {safetyButton('freeze', 'Freeze', 'F', 'border-cyan-500 bg-cyan-600')}
                  </div>
                </div>

                <div className="border-t border-neutral-800 pt-4">
                  <div className="mb-2 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                    Transition
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['cut', 'fade'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() =>
                          void dispatch({
                            type: 'live.setTransition',
                            payload: {
                              type: mode,
                              durationMs:
                                mode === 'cut' ? 0 : liveState.live.transition.durationMs || 300
                            }
                          })
                        }
                        className={`rounded-md border px-3 py-1.5 text-xs font-semibold uppercase ${
                          liveState.live.transition.type === mode
                            ? 'border-emerald-500 bg-emerald-600/20 text-emerald-300'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-600'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  {liveState.live.transition.type === 'fade' && (
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {TRANSITION_PRESETS.filter((ms) => ms > 0).map((ms) => (
                        <button
                          key={ms}
                          onClick={() =>
                            void dispatch({
                              type: 'live.setTransition',
                              payload: { type: 'fade', durationMs: ms }
                            })
                          }
                          className={`rounded px-2 py-1 font-mono text-[10px] ${
                            liveState.live.transition.durationMs === ms
                              ? 'bg-emerald-600 text-white'
                              : 'bg-neutral-950 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {ms}ms
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-neutral-800 pt-4">
                  <div className="mb-2 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                    Active Theme
                  </div>
                  <select
                    value={liveState.live.activeThemeId}
                    onChange={(e) =>
                      void dispatch({
                        type: 'live.setTheme',
                        payload: { themeId: e.target.value }
                      })
                    }
                    className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs text-white"
                  >
                    {themes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {showDisplays && (
        <DisplaysModal
          displays={displays}
          assignment={displayAssignment}
          onAssign={setDisplayAssignment}
          onClose={() => setShowDisplays(false)}
        />
      )}

      {showRemote && (
        <RemoteModal
          devices={connectedDevices}
          operatorLock={liveState.operatorLock}
          onToggleOperatorLock={(locked) =>
            void dispatch({ type: 'host.setOperatorLock', payload: { locked } })
          }
          onClose={() => setShowRemote(false)}
        />
      )}

      {showThemes && (
        <ThemesModal
          themes={themes}
          mediaAssets={mediaAssets}
          activeThemeId={liveState.live.activeThemeId}
          onSelectActive={(themeId) =>
            void dispatch({ type: 'live.setTheme', payload: { themeId } })
          }
          onClose={() => setShowThemes(false)}
        />
      )}

      {editingItem !== undefined && activeSchedule && (
        <ScheduleItemModal
          scheduleId={activeSchedule.schedule.id}
          item={editingItem}
          themes={themes}
          onSaved={refreshActiveSchedule}
          onClose={() => setEditingItem(undefined)}
        />
      )}

      {editingSong !== undefined && (
        <SongEditorModal
          initial={editingSong}
          themes={themes}
          onSaved={() => {
            // Live update arrives via songs:changed IPC broadcast
          }}
          onClose={() => setEditingSong(undefined)}
        />
      )}
    </div>
  )
}

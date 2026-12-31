import { useEffect, useState } from 'react'
import { buildSongSlides } from '@shared/parsers'
import type {
  HostOrClientCommand,
  SongSearchResult,
  SongWithDetails
} from '@shared/schemas'

interface SongsPanelProps {
  activeScheduleId: string | null
  onEditSong: (song: SongWithDetails | null) => void
  onScheduleUpdated: () => Promise<void>
  dispatch: (command: HostOrClientCommand) => Promise<unknown>
}

const FORMAT_TEMPLATES = {
  txt: `Title: Sample Ilokano Worship Song
Key: C

Bersikulo 1
C             Am
Sample lyric line one
F             G
Sample lyric line two

Koro
C             Am
Chorus lyric line one
F             G
Chorus lyric line two`,
  chordpro: `{title: Kukuam Amin Dayaw}
{language: Ilocano}
{key: C}

{start_of_verse: Verse 1}
[C]Kukuam amin dayaw [Am]kinatan-ok
[F]itag-ay mi ti puso mi [G]agdayaw ti nagan mo
{end_of_verse}

{start_of_chorus: Chorus}
[C]Natan-ok ka wen [Am]manakabalin ka
[F]awan pay ti kas kenka [G]awan pay ti kas kenka
{end_of_chorus}`,
  openlyrics: `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
  <properties>
    <titles><title>Kukuam Amin Dayaw</title></titles>
    <authors><author>Traditional</author></authors>
    <key>C</key>
    <verseOrder>v1 c1</verseOrder>
  </properties>
  <lyrics>
    <verse name="v1">
      <lines><chord name="C"/>Kukuam amin dayaw <chord name="Am"/>kinatan-ok<br/><chord name="F"/>itag-ay mi ti puso mi <chord name="G"/>agdayaw ti nagan mo</lines>
    </verse>
    <verse name="c1">
      <lines><chord name="C"/>Natan-ok ka wen <chord name="Am"/>manakabalin ka</lines>
    </verse>
  </lyrics>
</song>`
} as const

export function SongsPanel({
  activeScheduleId,
  onEditSong,
  onScheduleUpdated,
  dispatch
}: SongsPanelProps) {
  const [query, setQuery] = useState('')
  const [songs, setSongs] = useState<SongSearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [showFormats, setShowFormats] = useState(false)
  const [activeFormat, setActiveFormat] = useState<'txt' | 'chordpro' | 'openlyrics'>('txt')

  const refresh = async (q: string): Promise<void> => {
    setLoading(true)
    try {
      const results = q.trim()
        ? await window.churchScreen.songs.search(q, 50)
        : await window.churchScreen.songs.list(50)
      setSongs(results)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh(query)
    }, 80)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const unsub = window.churchScreen.songs.onChange(() => {
      void refresh(query)
    })
    return unsub
  }, [query])

  const loadSongToPreview = async (songId: string): Promise<void> => {
    const details = await window.churchScreen.songs.get(songId)
    if (!details) return
    const defaultArrangement = details.arrangements[0] ?? null
    const slides = buildSongSlides(details.song, details.sections, defaultArrangement)
    await dispatch({
      type: 'preview.load',
      payload: {
        itemId: `song-${details.song.id}`,
        itemType: 'song',
        title: details.song.title,
        slides,
        slideIndex: 0,
        speakerNotes: details.song.notes,
        themeId: details.song.defaultThemeId ?? undefined
      }
    })
  }

  const addSongToSchedule = async (songId: string): Promise<void> => {
    if (!activeScheduleId) {
      setStatusMsg('Select or create a schedule first.')
      return
    }
    const details = await window.churchScreen.songs.get(songId)
    if (!details) return
    const defaultArrangement = details.arrangements[0] ?? null
    const slides = buildSongSlides(details.song, details.sections, defaultArrangement)
    await window.churchScreen.schedules.addItem({
      scheduleId: activeScheduleId,
      itemType: 'song',
      refId: details.song.id,
      titleOverride: details.song.title,
      themeOverrideId: details.song.defaultThemeId,
      speakerNotes: details.song.notes,
      payloadJson: JSON.stringify({
        slides,
        arrangementId: defaultArrangement?.id ?? null
      })
    })
    await onScheduleUpdated()
    setStatusMsg(`Added "${details.song.title}" to schedule.`)
  }

  const handleImport = async (): Promise<void> => {
    const res = await window.churchScreen.songs.importFiles()
    if (res.imported > 0 || res.skipped > 0) {
      const summary = `Imported ${res.imported} song(s)${res.skipped > 0 ? `, skipped ${res.skipped}` : ''}.`
      setStatusMsg(res.errors.length > 0 ? `${summary} ${res.errors[0]}` : summary)
      void refresh(query)
    }
  }

  const handleDelete = async (song: SongSearchResult): Promise<void> => {
    await window.churchScreen.songs.delete(song.id)
    setStatusMsg(`Deleted "${song.title}".`)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-neutral-800 p-2.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search title, author, or lyrics…"
          className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-500 focus:outline-none"
        />
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onEditSong(null)}
            className="flex-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
          >
            + New
          </button>
          <button
            onClick={() => void handleImport()}
            className="flex-1 rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700"
          >
            Import
          </button>
          <button
            onClick={() => setShowFormats(true)}
            title="View supported song import formats"
            className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-[11px] text-neutral-300 hover:bg-neutral-800"
          >
            Formats
          </button>
        </div>
        {statusMsg && (
          <div className="flex items-center justify-between rounded bg-neutral-900 px-2 py-1 text-[10px] text-emerald-300">
            <span className="truncate">{statusMsg}</span>
            <button
              onClick={() => setStatusMsg(null)}
              className="ml-1 text-neutral-500 hover:text-white"
            >
              ×
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {loading && songs.length === 0 ? (
          <div className="p-4 text-center text-xs text-neutral-500">Searching…</div>
        ) : songs.length === 0 ? (
          <div className="p-4 text-center text-xs text-neutral-500">
            No songs yet. Click <span className="text-neutral-300">+ New</span> or{' '}
            <span className="text-neutral-300">Import</span> (.txt, ChordPro, OpenLyrics XML).
          </div>
        ) : (
          <div className="space-y-1.5">
            {songs.map((song) => (
              <div
                key={song.id}
                onClick={() => void loadSongToPreview(song.id)}
                className="group cursor-pointer rounded-lg border border-neutral-800 bg-neutral-900 p-2.5 transition hover:border-amber-500/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-neutral-100">
                    {song.title}
                  </span>
                  {song.defaultKey && (
                    <span className="shrink-0 rounded bg-neutral-800 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                      {song.defaultKey}
                    </span>
                  )}
                </div>
                {(song.author || song.snippet) && (
                  <div className="mt-1 line-clamp-2 text-[10px] text-neutral-400">
                    {song.snippet || song.author}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      void addSongToSchedule(song.id)
                    }}
                    className="rounded px-1.5 py-0.5 text-[10px] text-emerald-400 hover:bg-emerald-950"
                  >
                    + Sched
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      void window.churchScreen.songs.get(song.id).then((d) => {
                        if (d) onEditSong(d)
                      })
                    }}
                    className="rounded px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800 hover:text-white"
                  >
                    Edit
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleDelete(song)
                    }}
                    className="rounded px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-950"
                  >
                    Del
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showFormats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xl rounded-xl border border-neutral-800 bg-neutral-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-semibold text-white">Supported Song Import Formats</h3>
              <button
                onClick={() => setShowFormats(false)}
                className="rounded-md border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
            <p className="mt-2.5 text-xs text-neutral-400">
              Supports English and Ilokano headers (<code className="text-amber-300">Koro</code>,{' '}
              <code className="text-amber-300">Bersikulo 1</code>,{' '}
              <code className="text-amber-300">Estropa 1</code>). Chords are automatically stripped
              from Audience output and kept on the Stage Monitor.
            </p>
            <div className="mt-3 flex gap-1.5">
              {(
                [
                  ['txt', '.txt (Chord-over-Lyric)'],
                  ['chordpro', 'ChordPro (.cho/.pro)'],
                  ['openlyrics', 'OpenLyrics (.xml)']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setActiveFormat(key)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                    activeFormat === key
                      ? 'border-emerald-500 bg-emerald-600/20 text-emerald-300'
                      : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <pre className="mt-3 max-h-72 overflow-auto rounded-lg border border-neutral-800 bg-neutral-950 p-3 font-mono text-[11px] text-neutral-200">
              {FORMAT_TEMPLATES[activeFormat]}
            </pre>
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(FORMAT_TEMPLATES[activeFormat])
                  setStatusMsg('Copied template to clipboard.')
                }}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Copy Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

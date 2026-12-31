import { useEffect, useState } from 'react'
import { formatBibleReference, parseBibleReference } from '@shared/parsers'
import type {
  BibleCatalogEntry,
  BibleLookupResult,
  BibleSearchResult,
  BibleTranslation,
  HostOrClientCommand,
  RenderedSlide
} from '@shared/schemas'

interface BiblePanelProps {
  activeScheduleId: string | null
  onScheduleUpdated: () => Promise<void>
  dispatch: (command: HostOrClientCommand) => Promise<unknown>
}

export function BiblePanel({
  activeScheduleId,
  onScheduleUpdated,
  dispatch
}: BiblePanelProps) {
  const [translations, setTranslations] = useState<BibleTranslation[]>([])
  const [selectedCode, setSelectedCode] = useState<string>('KJV')
  const [query, setQuery] = useState('')
  const [lookupResult, setLookupResult] = useState<BibleLookupResult | null>(null)
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [showDownloads, setShowDownloads] = useState(false)
  const [catalog, setCatalog] = useState<BibleCatalogEntry[]>([])
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null)

  const refreshTranslations = async (): Promise<void> => {
    const list = await window.churchScreen.bible.listTranslations()
    setTranslations(list)
    if (list.length > 0 && !list.some((t) => t.code === selectedCode)) {
      const def = list.find((t) => t.isDefault) ?? list[0]!
      setSelectedCode(def.code)
    }
  }

  useEffect(() => {
    void refreshTranslations()
    const unsub = window.churchScreen.bible.onTranslationsChange((list) => {
      setTranslations(list)
      if (list.length > 0 && !list.some((t) => t.code === selectedCode)) {
        const def = list.find((t) => t.isDefault) ?? list[0]!
        setSelectedCode(def.code)
      }
    })
    return unsub
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setLookupResult(null)
      setSearchResults([])
      return
    }
    const timer = setTimeout(() => {
      void runQuery(trimmed, selectedCode)
    }, 100)
    return () => clearTimeout(timer)
  }, [query, selectedCode])

  const runQuery = async (raw: string, code: string): Promise<void> => {
    setLoading(true)
    try {
      const parsedRef = parseBibleReference(raw)
      if (parsedRef) {
        const lookup = await window.churchScreen.bible.lookup(raw, code)
        setLookupResult(lookup)
        setSearchResults([])
      } else {
        setLookupResult(null)
        const hits = await window.churchScreen.bible.search(raw, code, 50)
        setSearchResults(hits)
      }
    } finally {
      setLoading(false)
    }
  }

  const buildSlidesFromLookup = (res: BibleLookupResult): RenderedSlide[] =>
    res.verses.map((v) => {
      const ref = formatBibleReference(v.book, v.chapter, v.verse)
      return {
        id: `bible-${res.translation.code}-${v.id}`,
        label: `${ref} (${res.translation.code})`,
        text: `${v.verse}. ${v.text}`
      }
    })

  const sendToPreview = async (title: string, slides: RenderedSlide[], idSuffix: string): Promise<void> => {
    await dispatch({
      type: 'preview.load',
      payload: {
        itemId: `scripture-${idSuffix}`,
        itemType: 'scripture',
        title,
        slides,
        slideIndex: 0
      }
    })
  }

  const sendToLive = async (title: string, slides: RenderedSlide[], idSuffix: string): Promise<void> => {
    await sendToPreview(title, slides, idSuffix)
    await dispatch({ type: 'live.push', payload: { slideIndex: 0 } })
  }

  const addToSchedule = async (title: string, slides: RenderedSlide[], reference: string): Promise<void> => {
    if (!activeScheduleId) {
      setStatusMsg('Select or create a schedule first.')
      return
    }
    await window.churchScreen.schedules.addItem({
      scheduleId: activeScheduleId,
      itemType: 'scripture',
      titleOverride: title,
      payloadJson: JSON.stringify({
        slides,
        translationCode: selectedCode,
        reference
      })
    })
    await onScheduleUpdated()
    setStatusMsg(`Added "${title}" to schedule.`)
  }

  const openDownloadModal = async (): Promise<void> => {
    setShowDownloads(true)
    const entries = await window.churchScreen.bible.listCatalog()
    setCatalog(entries)
  }

  const handleDownload = async (code: string): Promise<void> => {
    setDownloadingCode(code)
    setStatusMsg(null)
    try {
      const res = await window.churchScreen.bible.downloadTranslation(code)
      if (res.ok) {
        setStatusMsg(`Downloaded ${res.name} (${res.inserted.toLocaleString()} verses).`)
        setSelectedCode(code)
        const entries = await window.churchScreen.bible.listCatalog()
        setCatalog(entries)
      } else {
        setStatusMsg(res.error ?? `Failed to download ${code}.`)
      }
    } finally {
      setDownloadingCode(null)
    }
  }

  const handleImportFile = async (): Promise<void> => {
    const res = await window.churchScreen.bible.importFile()
    if (res.ok) {
      setStatusMsg(`Imported ${res.name} (${res.inserted.toLocaleString()} verses).`)
      if (res.code) setSelectedCode(res.code)
      const entries = await window.churchScreen.bible.listCatalog()
      setCatalog(entries)
    } else if (res.error) {
      setStatusMsg(res.error)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-neutral-800 p-2.5">
        <div className="flex items-center gap-1.5">
          <select
            value={selectedCode}
            onChange={(e) => setSelectedCode(e.target.value)}
            className="flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs font-semibold text-amber-300"
          >
            {translations.length === 0 && <option value="">No Bible Loaded</option>}
            {translations.map((t) => (
              <option key={t.id} value={t.code}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => void openDownloadModal()}
            className="shrink-0 rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700"
          >
            Versions
          </button>
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="jn 3:16-18, juan 3:16, or keyword…"
          className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-emerald-500 focus:outline-none"
        />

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
        {translations.length === 0 ? (
          <div className="p-4 text-center text-xs text-neutral-500">
            No Bible translation found. Click <span className="text-neutral-300">Versions</span> to
            download Ilokano/WEB/ASV or import a local file.
          </div>
        ) : !query.trim() ? (
          <div className="space-y-2 p-3 text-center text-xs text-neutral-500">
            <div>
              Type a reference like <code className="text-amber-300">jn 3:16-18</code>,{' '}
              <code className="text-amber-300">juan 3:16</code>, or{' '}
              <code className="text-amber-300">ps 23</code>.
            </div>
            <div>Or search by keyword (e.g. <code className="text-emerald-300">shepherd</code>).</div>
          </div>
        ) : loading ? (
          <div className="p-4 text-center text-xs text-neutral-500">Searching…</div>
        ) : lookupResult ? (
          <div className="space-y-2">
            <div className="rounded-lg border border-amber-500/40 bg-neutral-900 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-300">
                  {lookupResult.reference} ({lookupResult.translation.code})
                </span>
                <span className="text-[10px] text-neutral-400">
                  {lookupResult.verses.length} v.
                </span>
              </div>
              <div className="mt-2 flex gap-1">
                <button
                  onClick={() =>
                    void sendToPreview(
                      `${lookupResult.reference} (${lookupResult.translation.code})`,
                      buildSlidesFromLookup(lookupResult),
                      `${lookupResult.translation.code}-${lookupResult.reference}`
                    )
                  }
                  className="flex-1 rounded bg-neutral-800 px-2 py-1 text-[10px] font-medium text-neutral-200 hover:bg-neutral-700"
                >
                  Preview
                </button>
                <button
                  onClick={() =>
                    void sendToLive(
                      `${lookupResult.reference} (${lookupResult.translation.code})`,
                      buildSlidesFromLookup(lookupResult),
                      `${lookupResult.translation.code}-${lookupResult.reference}`
                    )
                  }
                  className="flex-1 rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-red-500"
                >
                  Go Live
                </button>
                <button
                  onClick={() =>
                    void addToSchedule(
                      `${lookupResult.reference} (${lookupResult.translation.code})`,
                      buildSlidesFromLookup(lookupResult),
                      lookupResult.reference
                    )
                  }
                  className="flex-1 rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-600"
                >
                  + Sched
                </button>
              </div>
            </div>

            {lookupResult.verses.map((v) => {
              const ref = formatBibleReference(v.book, v.chapter, v.verse)
              const singleSlide: RenderedSlide[] = [
                {
                  id: `bible-${lookupResult.translation.code}-${v.id}`,
                  label: `${ref} (${lookupResult.translation.code})`,
                  text: v.text
                }
              ]
              return (
                <div
                  key={v.id}
                  onClick={() =>
                    void sendToPreview(
                      `${ref} (${lookupResult.translation.code})`,
                      singleSlide,
                      `${lookupResult.translation.code}-${v.id}`
                    )
                  }
                  className="cursor-pointer rounded-md border border-neutral-800 bg-neutral-900/70 p-2 hover:border-amber-500/60"
                >
                  <div className="text-[10px] font-semibold text-amber-400">
                    {v.verse}. {ref}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-neutral-200">{v.text}</div>
                </div>
              )
            })}
          </div>
        ) : searchResults.length > 0 ? (
          <div className="space-y-1.5">
            {searchResults.map((hit) => {
              const slide: RenderedSlide[] = [
                {
                  id: `bible-${hit.translationCode}-${hit.verseId}`,
                  label: `${hit.reference} (${hit.translationCode})`,
                  text: hit.text
                }
              ]
              return (
                <div
                  key={`${hit.translationCode}-${hit.verseId}`}
                  onClick={() =>
                    void sendToPreview(
                      `${hit.reference} (${hit.translationCode})`,
                      slide,
                      `${hit.translationCode}-${hit.verseId}`
                    )
                  }
                  className="group cursor-pointer rounded-lg border border-neutral-800 bg-neutral-900 p-2 transition hover:border-amber-500/60"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-300">
                      {hit.reference}
                    </span>
                    <span className="text-[9px] text-neutral-500">{hit.translationCode}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-3 text-[11px] text-neutral-300">{hit.text}</div>
                  <div className="mt-1.5 flex justify-end gap-1 opacity-75 group-hover:opacity-100">
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        void sendToLive(
                          `${hit.reference} (${hit.translationCode})`,
                          slide,
                          `${hit.translationCode}-${hit.verseId}`
                        )
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-950"
                    >
                      Live
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        void addToSchedule(
                          `${hit.reference} (${hit.translationCode})`,
                          slide,
                          hit.reference
                        )
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-emerald-400 hover:bg-emerald-950"
                    >
                      + Sched
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="p-4 text-center text-xs text-neutral-500">
            No matching verses found in {selectedCode}.
          </div>
        )}
      </div>

      {showDownloads && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-xl border border-neutral-800 bg-neutral-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-semibold text-white">Bible Translations</h3>
              <button
                onClick={() => setShowDownloads(false)}
                className="rounded-md border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800"
              >
                Close
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {catalog.map((entry) => (
                <div
                  key={entry.code}
                  className="flex items-center justify-between gap-3 rounded-lg border border-neutral-800 bg-neutral-950 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-amber-300">{entry.code}</span>
                      <span className="text-xs font-semibold text-white">{entry.name}</span>
                      <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400 uppercase">
                        {entry.language}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-neutral-400">{entry.description}</div>
                  </div>
                  {entry.installed ? (
                    <span className="shrink-0 rounded bg-emerald-950 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                      Installed
                    </span>
                  ) : (
                    <button
                      onClick={() => void handleDownload(entry.code)}
                      disabled={downloadingCode !== null}
                      className="shrink-0 rounded bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {downloadingCode === entry.code ? 'Downloading…' : 'Download'}
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-neutral-800 pt-3">
              <span className="text-[11px] text-neutral-400">
                Have a local <code>.json</code> or Beblia/Zefania <code>.xml</code> Bible file?
              </span>
              <button
                onClick={() => void handleImportFile()}
                className="rounded-md border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700"
              >
                Import File…
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

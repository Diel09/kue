import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  BibleLookupResult,
  BibleSearchResult,
  BibleTranslation,
  BibleVerse,
  HostOrClientCommand,
  RenderedSlide
} from '@shared/schemas'
import { formatBibleReference, parseBibleReference } from '@shared/parsers'
import type { RemoteCommandResult } from '../hooks/useRemoteSocket'

interface RemoteBiblePickerProps {
  token: string
  disabled: boolean
  sendCommand: (command: HostOrClientCommand) => Promise<RemoteCommandResult>
}

const NT_BOOKS = new Set([
  'Matthew',
  'Mark',
  'Luke',
  'John',
  'Acts',
  'Romans',
  '1 Corinthians',
  '2 Corinthians',
  'Galatians',
  'Ephesians',
  'Philippians',
  'Colossians',
  '1 Thessalonians',
  '2 Thessalonians',
  '1 Timothy',
  '2 Timothy',
  'Titus',
  'Philemon',
  'Hebrews',
  'James',
  '1 Peter',
  '2 Peter',
  '1 John',
  '2 John',
  '3 John',
  'Jude',
  'Revelation'
])

const RECENT_KEY = 'church_screen_remote_recent_verses_v1'
const MAX_VERSES_PER_SLIDE = 2

interface RecentPassage {
  ref: string
  tr: string
}

function loadRecents(): RecentPassage[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.slice(0, 6).filter(
      (item): item is RecentPassage =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as RecentPassage).ref === 'string' &&
        typeof (item as RecentPassage).tr === 'string'
    )
  } catch {
    return []
  }
}

function saveRecents(items: RecentPassage[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, 6)))
  } catch {
    // ignore storage errors
  }
}

function buildScriptureSlides(
  verses: BibleVerse[],
  book: string,
  chapter: number,
  translationCode: string
): RenderedSlide[] {
  const slides: RenderedSlide[] = []
  for (let i = 0; i < verses.length; i += MAX_VERSES_PER_SLIDE) {
    const chunk = verses.slice(i, i + MAX_VERSES_PER_SLIDE)
    const first = chunk[0]!
    const last = chunk[chunk.length - 1]!
    const refLabel = formatBibleReference(
      book,
      chapter,
      first.verse,
      last.verse !== first.verse ? last.verse : undefined
    )
    const text = chunk
      .map((v) => (chunk.length > 1 ? `${v.verse} ${v.text}` : v.text))
      .join(' ')
    slides.push({
      id: `bible-${translationCode}-${book}-${chapter}-${first.verse}-${last.verse}`,
      label: `${refLabel} (${translationCode})`,
      text: `${text}\n\n— ${refLabel} (${translationCode})`
    })
  }
  return slides
}

export function RemoteBiblePicker({ token, disabled, sendCommand }: RemoteBiblePickerProps) {
  const [translations, setTranslations] = useState<BibleTranslation[]>([])
  const [selectedTr, setSelectedTr] = useState<string>('')
  const [books, setBooks] = useState<string[]>([])
  const [chapters, setChapters] = useState<number[]>([])
  const [verses, setVerses] = useState<BibleVerse[]>([])

  const [step, setStep] = useState<'book' | 'chapter' | 'verse'>('book')
  const [testament, setTestament] = useState<'all' | 'ot' | 'nt'>('all')
  const [bookFilter, setBookFilter] = useState('')
  const [selectedBook, setSelectedBook] = useState<string | null>(null)
  const [selectedChapter, setSelectedChapter] = useState<number | null>(null)
  const [rangeStart, setRangeStart] = useState<number | null>(null)
  const [rangeEnd, setRangeEnd] = useState<number | null>(null)

  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([])
  const [searchActive, setSearchActive] = useState(false)
  const [loading, setLoading] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [recents, setRecents] = useState<RecentPassage[]>(() => loadRecents())

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token])

  // Load translations on mount
  useEffect(() => {
    let cancelled = false
    fetch('/api/bible/translations', { headers: authHeaders })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { translations?: BibleTranslation[] } | null) => {
        if (cancelled || !data?.translations) return
        setTranslations(data.translations)
        const def = data.translations.find((t) => t.isDefault) ?? data.translations[0]
        if (def) setSelectedTr(def.code)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [authHeaders])

  // Load books whenever translation changes
  useEffect(() => {
    if (!selectedTr) return
    let cancelled = false
    fetch(`/api/bible/books?tr=${encodeURIComponent(selectedTr)}`, { headers: authHeaders })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { books?: string[] } | null) => {
        if (cancelled || !data?.books) return
        setBooks(data.books)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedTr, authHeaders])

  const loadChapter = useCallback(
    async (book: string, chapter: number, tr: string, highlightStart?: number, highlightEnd?: number) => {
      setLoading(true)
      setStatusMsg(null)
      try {
        const res = await fetch(
          `/api/bible/chapter?book=${encodeURIComponent(book)}&ch=${chapter}&tr=${encodeURIComponent(tr)}`,
          { headers: authHeaders }
        )
        if (!res.ok) {
          setStatusMsg('Could not load chapter.')
          return
        }
        const data = (await res.json()) as { verses?: BibleVerse[] }
        setSelectedBook(book)
        setSelectedChapter(chapter)
        setVerses(data.verses ?? [])
        setRangeStart(highlightStart ?? null)
        setRangeEnd(highlightEnd ?? highlightStart ?? null)
        setStep('verse')
        setSearchActive(false)
      } catch {
        setStatusMsg('Network error loading chapter.')
      } finally {
        setLoading(false)
      }
    },
    [authHeaders]
  )

  const handleSelectBook = async (book: string): Promise<void> => {
    setSelectedBook(book)
    setSelectedChapter(null)
    setVerses([])
    setRangeStart(null)
    setRangeEnd(null)
    setStep('chapter')
    setLoading(true)
    setStatusMsg(null)
    try {
      const res = await fetch(
        `/api/bible/chapters?book=${encodeURIComponent(book)}&tr=${encodeURIComponent(selectedTr)}`,
        { headers: authHeaders }
      )
      if (res.ok) {
        const data = (await res.json()) as { chapters?: number[] }
        setChapters(data.chapters ?? [])
      }
    } catch {
      setStatusMsg('Could not load chapters.')
    } finally {
      setLoading(false)
    }
  }

  const handleTapVerse = (verseNum: number): void => {
    if (rangeStart === null || (rangeStart !== null && rangeEnd !== null && rangeStart !== rangeEnd)) {
      setRangeStart(verseNum)
      setRangeEnd(verseNum)
      return
    }
    if (verseNum === rangeStart) {
      setRangeStart(null)
      setRangeEnd(null)
      return
    }
    if (verseNum < rangeStart) {
      setRangeEnd(rangeStart)
      setRangeStart(verseNum)
    } else {
      setRangeEnd(verseNum)
    }
  }

  const pushSelection = async (goLive: boolean): Promise<void> => {
    if (!selectedBook || !selectedChapter || rangeStart === null) return
    const end = rangeEnd ?? rangeStart
    const picked = verses.filter((v) => v.verse >= rangeStart && v.verse <= end)
    if (picked.length === 0) return

    const refLabel = formatBibleReference(
      selectedBook,
      selectedChapter,
      rangeStart,
      end !== rangeStart ? end : undefined
    )
    const slides = buildScriptureSlides(picked, selectedBook, selectedChapter, selectedTr)
    const itemId = `scripture-${selectedTr}-${selectedBook}-${selectedChapter}-${rangeStart}-${end}`

    const previewRes = await sendCommand({
      type: 'preview.load',
      payload: {
        itemId,
        itemType: 'scripture',
        title: `${refLabel} (${selectedTr})`,
        slides,
        slideIndex: 0
      }
    })
    if (!previewRes.ok) {
      setStatusMsg(previewRes.message ?? 'Blocked')
      return
    }

    if (goLive) {
      const liveRes = await sendCommand({ type: 'live.push', payload: { slideIndex: 0 } })
      if (!liveRes.ok) {
        setStatusMsg(liveRes.message ?? 'Blocked')
        return
      }
      setStatusMsg(`LIVE: ${refLabel}`)
    } else {
      setStatusMsg(`Previewed: ${refLabel}`)
    }

    const nextRecents = [
      { ref: refLabel, tr: selectedTr },
      ...recents.filter((r) => !(r.ref === refLabel && r.tr === selectedTr))
    ].slice(0, 6)
    setRecents(nextRecents)
    saveRecents(nextRecents)
  }

  const handleSmartSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) {
      setSearchActive(false)
      setSearchResults([])
      return
    }

    const parsedRef = parseBibleReference(trimmed)
    if (parsedRef) {
      setLoading(true)
      setStatusMsg(null)
      try {
        const res = await fetch(
          `/api/bible/lookup?ref=${encodeURIComponent(trimmed)}&tr=${encodeURIComponent(selectedTr)}`,
          { headers: authHeaders }
        )
        if (res.ok) {
          const data = (await res.json()) as BibleLookupResult
          const first = data.verses[0]
          const last = data.verses[data.verses.length - 1]
          if (first) {
            await loadChapter(
              first.book,
              first.chapter,
              selectedTr,
              parsedRef.startVerse ?? first.verse,
              parsedRef.endVerse ?? last?.verse ?? first.verse
            )
            return
          }
        }
      } finally {
        setLoading(false)
      }
    }

    // Fallback to FTS5 keyword search
    setLoading(true)
    setStatusMsg(null)
    try {
      const res = await fetch(
        `/api/bible/search?q=${encodeURIComponent(trimmed)}&tr=${encodeURIComponent(selectedTr)}`,
        { headers: authHeaders }
      )
      if (res.ok) {
        const data = (await res.json()) as { results?: BibleSearchResult[] }
        setSearchResults(data.results ?? [])
        setSearchActive(true)
      }
    } catch {
      setStatusMsg('Search failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleRecentClick = async (recent: RecentPassage): Promise<void> => {
    const parsed = parseBibleReference(recent.ref)
    if (!parsed) return
    setSelectedTr(recent.tr)
    await loadChapter(
      parsed.book,
      parsed.chapter,
      recent.tr,
      parsed.startVerse,
      parsed.endVerse ?? parsed.startVerse
    )
  }

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase()
    return books.filter((b) => {
      if (testament === 'ot' && NT_BOOKS.has(b)) return false
      if (testament === 'nt' && !NT_BOOKS.has(b)) return false
      if (q && !b.toLowerCase().includes(q)) return false
      return true
    })
  }, [books, testament, bookFilter])

  const selectedRefLabel = useMemo(() => {
    if (!selectedBook || !selectedChapter || rangeStart === null) return null
    const end = rangeEnd ?? rangeStart
    return formatBibleReference(selectedBook, selectedChapter, rangeStart, end !== rangeStart ? end : undefined)
  }, [selectedBook, selectedChapter, rangeStart, rangeEnd])

  return (
    <div className="flex flex-col gap-3 pb-24">
      {/* Translation Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {translations.map((tr) => (
          <button
            key={tr.id}
            onClick={() => {
              setSelectedTr(tr.code)
              if (selectedBook && selectedChapter && step === 'verse') {
                void loadChapter(
                  selectedBook,
                  selectedChapter,
                  tr.code,
                  rangeStart ?? undefined,
                  rangeEnd ?? undefined
                )
              }
            }}
            className={`touch-btn shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
              selectedTr === tr.code
                ? 'bg-emerald-500 text-neutral-950'
                : 'border border-neutral-700 bg-neutral-900 text-neutral-300'
            }`}
          >
            {tr.code}
          </button>
        ))}
      </div>

      {/* Smart Reference / Keyword Search */}
      <form onSubmit={(e) => void handleSmartSearch(e)} className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            if (!e.target.value.trim()) setSearchActive(false)
          }}
          placeholder="Jump (e.g. jn 3:16-18) or search…"
          className="flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-sm text-white placeholder-neutral-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          className="touch-btn rounded-lg bg-neutral-800 px-4 py-2.5 text-sm font-semibold text-white active:bg-neutral-700"
        >
          Go
        </button>
      </form>

      {/* Recent Passages */}
      {recents.length > 0 && !searchActive && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <span className="shrink-0 text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">
            Recent
          </span>
          {recents.map((r) => (
            <button
              key={`${r.ref}-${r.tr}`}
              onClick={() => void handleRecentClick(r)}
              className="touch-btn shrink-0 rounded-md border border-neutral-800 bg-neutral-900 px-2.5 py-1 text-xs text-neutral-300 active:bg-neutral-800"
            >
              {r.ref} <span className="text-neutral-500">({r.tr})</span>
            </button>
          ))}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-3 py-1.5 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Search Results */}
      {searchActive ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-400">
              {searchResults.length} results for &ldquo;{query.trim()}&rdquo;
            </span>
            <button
              onClick={() => {
                setSearchActive(false)
                setSearchResults([])
              }}
              className="text-xs text-emerald-400"
            >
              Back to Picker
            </button>
          </div>
          {searchResults.map((res) => (
            <button
              key={`${res.verseId}-${res.translationCode}`}
              onClick={() => void loadChapter(res.book, res.chapter, res.translationCode, res.verse, res.verse)}
              className="touch-btn rounded-lg border border-neutral-800 bg-neutral-900 p-3 text-left active:bg-neutral-800"
            >
              <div className="text-xs font-semibold text-emerald-400">
                {res.reference} <span className="text-neutral-500">({res.translationCode})</span>
              </div>
              <div className="mt-1 text-sm text-neutral-200">{res.text}</div>
            </button>
          ))}
          {searchResults.length === 0 && !loading && (
            <div className="py-6 text-center text-xs text-neutral-500">No verses matched.</div>
          )}
        </div>
      ) : (
        <>
          {/* Breadcrumb Steps */}
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-neutral-900 p-1 text-xs font-semibold">
            <button
              onClick={() => setStep('book')}
              className={`touch-btn rounded-md py-2 ${
                step === 'book' ? 'bg-neutral-800 text-white' : 'text-neutral-400'
              }`}
            >
              {selectedBook ?? '1. Book'}
            </button>
            <button
              disabled={!selectedBook}
              onClick={() => selectedBook && setStep('chapter')}
              className={`touch-btn rounded-md py-2 disabled:opacity-40 ${
                step === 'chapter' ? 'bg-neutral-800 text-white' : 'text-neutral-400'
              }`}
            >
              {selectedChapter ? `Ch. ${selectedChapter}` : '2. Chapter'}
            </button>
            <button
              disabled={!selectedChapter}
              onClick={() => selectedChapter && setStep('verse')}
              className={`touch-btn rounded-md py-2 disabled:opacity-40 ${
                step === 'verse' ? 'bg-neutral-800 text-white' : 'text-neutral-400'
              }`}
            >
              {rangeStart !== null
                ? rangeEnd && rangeEnd !== rangeStart
                  ? `v${rangeStart}-${rangeEnd}`
                  : `v${rangeStart}`
                : '3. Verse'}
            </button>
          </div>

          {loading && (
            <div className="py-6 text-center text-xs text-neutral-500">Loading…</div>
          )}

          {/* Step 1: Book Picker */}
          {!loading && step === 'book' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                {(['all', 'ot', 'nt'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setTestament(tab)}
                    className={`touch-btn rounded-md px-3 py-1.5 text-xs font-semibold uppercase ${
                      testament === tab
                        ? 'bg-emerald-600 text-white'
                        : 'bg-neutral-900 text-neutral-400'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
                <input
                  type="text"
                  value={bookFilter}
                  onChange={(e) => setBookFilter(e.target.value)}
                  placeholder="Filter books…"
                  className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-900 px-2.5 py-1.5 text-xs text-white placeholder-neutral-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {filteredBooks.map((book) => (
                  <button
                    key={book}
                    onClick={() => void handleSelectBook(book)}
                    className={`touch-btn truncate rounded-lg border px-3 py-3 text-left text-sm font-medium transition active:scale-[0.98] ${
                      selectedBook === book
                        ? 'border-emerald-500 bg-emerald-500/20 text-white'
                        : 'border-neutral-800 bg-neutral-900 text-neutral-200 active:bg-neutral-800'
                    }`}
                  >
                    {book}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 2: Chapter Grid */}
          {!loading && step === 'chapter' && (
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7">
              {chapters.map((ch) => (
                <button
                  key={ch}
                  onClick={() => selectedBook && void loadChapter(selectedBook, ch, selectedTr)}
                  className={`touch-btn rounded-lg border py-3 font-mono text-sm font-semibold active:scale-[0.97] ${
                    selectedChapter === ch
                      ? 'border-emerald-500 bg-emerald-500/20 text-white'
                      : 'border-neutral-800 bg-neutral-900 text-neutral-200 active:bg-neutral-800'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          )}

          {/* Step 3: Verse Grid + Preview Cards */}
          {!loading && step === 'verse' && (
            <div className="flex flex-col gap-3">
              <p className="text-[11px] text-neutral-400">
                Tap a verse to select it. Tap a second verse to select a range.
              </p>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                {verses.map((v) => {
                  const end = rangeEnd ?? rangeStart
                  const isSelected =
                    rangeStart !== null && end !== null && v.verse >= rangeStart && v.verse <= end
                  return (
                    <button
                      key={v.id}
                      onClick={() => handleTapVerse(v.verse)}
                      className={`touch-btn rounded-lg border py-2.5 font-mono text-sm font-semibold active:scale-[0.97] ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-500 text-neutral-950'
                          : 'border-neutral-800 bg-neutral-900 text-neutral-200 active:bg-neutral-800'
                      }`}
                    >
                      {v.verse}
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-col gap-1.5">
                {verses.map((v) => {
                  const end = rangeEnd ?? rangeStart
                  const isSelected =
                    rangeStart !== null && end !== null && v.verse >= rangeStart && v.verse <= end
                  return (
                    <button
                      key={`card-${v.id}`}
                      onClick={() => handleTapVerse(v.verse)}
                      className={`touch-btn rounded-lg border p-3 text-left text-sm transition ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-950/50 text-white'
                          : 'border-neutral-800/80 bg-neutral-900/60 text-neutral-300'
                      }`}
                    >
                      <span className="mr-2 font-mono text-xs font-bold text-emerald-400">
                        {v.verse}
                      </span>
                      {v.text}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Sticky One-Tap Action Bar */}
      {selectedRefLabel && (
        <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-neutral-800 bg-neutral-950/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-white">
                {selectedRefLabel}{' '}
                <span className="font-normal text-neutral-400">({selectedTr})</span>
              </div>
            </div>
            <button
              onClick={() => {
                setRangeStart(null)
                setRangeEnd(null)
              }}
              className="touch-btn rounded-lg border border-neutral-700 px-3 py-2.5 text-xs font-semibold text-neutral-300"
            >
              Clear
            </button>
            <button
              disabled={disabled}
              onClick={() => void pushSelection(false)}
              className="touch-btn rounded-lg border border-sky-600 bg-sky-600/20 px-4 py-2.5 text-xs font-bold text-sky-300 disabled:opacity-40"
            >
              Preview
            </button>
            <button
              disabled={disabled}
              onClick={() => void pushSelection(true)}
              className="touch-btn rounded-lg bg-red-600 px-4 py-2.5 text-xs font-bold text-white active:bg-red-500 disabled:opacity-40"
            >
              Go Live
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

import { useMemo, useState } from 'react'
import { buildSongSlides } from '@shared/parsers'
import type {
  SongArrangement,
  SongSection,
  SongWithDetails,
  Theme
} from '@shared/schemas'

interface SongEditorModalProps {
  initial: SongWithDetails | null
  themes: Theme[]
  onSaved: (saved: SongWithDetails) => void
  onClose: () => void
}

interface EditableSection {
  id: string
  label: string
  content: string
}

interface EditableArrangement {
  id: string
  name: string
  sectionOrder: string[]
}

function makeTempId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function SongEditorModal({ initial, themes, onSaved, onClose }: SongEditorModalProps) {
  const [title, setTitle] = useState(initial?.song.title ?? '')
  const [author, setAuthor] = useState(initial?.song.author ?? '')
  const [ccliNumber, setCcliNumber] = useState(initial?.song.ccliNumber ?? '')
  const [defaultKey, setDefaultKey] = useState(initial?.song.defaultKey ?? '')
  const [bpm, setBpm] = useState(initial?.song.bpm ? String(initial.song.bpm) : '')
  const [copyright, setCopyright] = useState(initial?.song.copyright ?? '')
  const [notes, setNotes] = useState(initial?.song.notes ?? '')
  const [defaultThemeId, setDefaultThemeId] = useState(initial?.song.defaultThemeId ?? '')

  const [sections, setSections] = useState<EditableSection[]>(() =>
    initial && initial.sections.length > 0
      ? initial.sections.map((s) => ({ id: s.id, label: s.label, content: s.content }))
      : [{ id: makeTempId('sec'), label: 'Verse 1', content: '' }]
  )

  const [arrangements, setArrangements] = useState<EditableArrangement[]>(() =>
    initial
      ? initial.arrangements.map((a) => ({
          id: a.id,
          name: a.name,
          sectionOrder: [...a.sectionOrder]
        }))
      : []
  )

  const [previewMode, setPreviewMode] = useState<'audience' | 'stage'>('audience')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const previewSlides = useMemo(() => {
    const mockSections: SongSection[] = sections.map((s, idx) => ({
      id: s.id,
      songId: initial?.song.id ?? 'preview',
      label: s.label,
      content: s.content,
      sortOrder: idx
    }))
    const mockArr: SongArrangement | null =
      arrangements[0] && arrangements[0].sectionOrder.length > 0
        ? {
            id: arrangements[0].id,
            songId: initial?.song.id ?? 'preview',
            name: arrangements[0].name,
            sectionOrder: arrangements[0].sectionOrder
          }
        : null
    return buildSongSlides(
      {
        id: initial?.song.id ?? 'preview',
        title: title || 'Untitled',
        notes,
        defaultThemeId: defaultThemeId || null
      },
      mockSections,
      mockArr
    )
  }, [sections, arrangements, initial?.song.id, title, notes, defaultThemeId])

  const addSection = (): void => {
    setSections((prev) => [
      ...prev,
      { id: makeTempId('sec'), label: `Verse ${prev.length + 1}`, content: '' }
    ])
  }

  const updateSection = (id: string, patch: Partial<EditableSection>): void => {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const moveSection = (index: number, delta: -1 | 1): void => {
    const target = index + delta
    if (target < 0 || target >= sections.length) return
    setSections((prev) => {
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      if (!moved) return prev
      next.splice(target, 0, moved)
      return next
    })
  }

  const removeSection = (id: string): void => {
    setSections((prev) => prev.filter((s) => s.id !== id))
    setArrangements((prev) =>
      prev.map((a) => ({ ...a, sectionOrder: a.sectionOrder.filter((sid) => sid !== id) }))
    )
  }

  const addArrangement = (): void => {
    setArrangements((prev) => [
      ...prev,
      {
        id: makeTempId('arr'),
        name: `Arrangement ${prev.length + 1}`,
        sectionOrder: sections.map((s) => s.id)
      }
    ])
  }

  const handleSave = async (): Promise<void> => {
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setError('Song title is required.')
      return
    }
    const cleanSections = sections
      .map((s, idx) => ({
        id: s.id,
        label: s.label.trim() || `Verse ${idx + 1}`,
        content: s.content,
        sortOrder: idx
      }))
      .filter((s) => s.content.trim().length > 0)

    if (cleanSections.length === 0) {
      setError('Add at least one section with lyrics.')
      return
    }

    const parsedBpm = bpm.trim() ? Number.parseInt(bpm.trim(), 10) : null
    setSaving(true)
    setError(null)
    try {
      const saved = await window.churchScreen.songs.save({
        id: initial?.song.id,
        title: trimmedTitle,
        author: author.trim(),
        ccliNumber: ccliNumber.trim(),
        defaultKey: defaultKey.trim(),
        bpm: parsedBpm && Number.isFinite(parsedBpm) && parsedBpm > 0 ? parsedBpm : null,
        copyright: copyright.trim(),
        notes,
        defaultThemeId: defaultThemeId || null,
        sections: cleanSections,
        arrangements: arrangements
          .filter((a) => a.name.trim())
          .map((a) => ({
            id: a.id,
            name: a.name.trim(),
            sectionOrder: a.sectionOrder
          }))
      })
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save song.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-neutral-800 bg-neutral-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-3.5">
          <h2 className="text-lg font-semibold text-white">
            {initial ? 'Edit Song' : 'New Song'}
          </h2>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-800"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleSave()}
              disabled={saving}
              className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Song'}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-[1.2fr_0.8fr]">
          {/* Left: metadata + sections + arrangements */}
          <div className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-700 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="text-[11px] text-neutral-400">Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Amazing Grace / Kukuam Amin Dayaw"
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-400">Author</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-neutral-400">Key</label>
                  <input
                    type="text"
                    value={defaultKey}
                    onChange={(e) => setDefaultKey(e.target.value)}
                    placeholder="C"
                    className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-neutral-400">BPM</label>
                  <input
                    type="number"
                    value={bpm}
                    onChange={(e) => setBpm(e.target.value)}
                    placeholder="72"
                    className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-neutral-400">CCLI</label>
                  <input
                    type="text"
                    value={ccliNumber}
                    onChange={(e) => setCcliNumber(e.target.value)}
                    className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 font-mono text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-neutral-400">Default Theme</label>
                <select
                  value={defaultThemeId}
                  onChange={(e) => setDefaultThemeId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">Use Active Live Theme</option>
                  {themes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-neutral-400">Stage / Cue Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Acoustic intro, repeat Chorus 2x"
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] text-neutral-400">Copyright</label>
                <input
                  type="text"
                  value={copyright}
                  onChange={(e) => setCopyright(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            {/* Sections */}
            <div className="space-y-2 border-t border-neutral-800 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-neutral-300 uppercase">
                  Sections (supports ChordPro <code className="text-amber-300">[G]</code> markers)
                </span>
                <button
                  onClick={addSection}
                  className="rounded bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-neutral-700"
                >
                  + Section
                </button>
              </div>
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="rounded-lg border border-neutral-800 bg-neutral-950 p-2.5"
                >
                  <div className="mb-1.5 flex items-center gap-2">
                    <input
                      type="text"
                      value={sec.label}
                      onChange={(e) => updateSection(sec.id, { label: e.target.value })}
                      className="w-40 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs font-semibold text-amber-300"
                    />
                    <div className="ml-auto flex items-center gap-1">
                      <button
                        onClick={() => moveSection(idx, -1)}
                        disabled={idx === 0}
                        className="rounded px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-white disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        onClick={() => moveSection(idx, 1)}
                        disabled={idx === sections.length - 1}
                        className="rounded px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-white disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        onClick={() => removeSection(sec.id)}
                        disabled={sections.length <= 1}
                        className="rounded px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-950 disabled:opacity-30"
                      >
                        Del
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={sec.content}
                    onChange={(e) => updateSection(sec.id, { content: e.target.value })}
                    placeholder={'[C]Amazing [Am]grace how sweet the sound\n[F]That saved a [G]wretch like me'}
                    className="w-full rounded border border-neutral-800 bg-neutral-900 p-2 font-mono text-xs text-white"
                  />
                </div>
              ))}
            </div>

            {/* Arrangements */}
            <div className="space-y-2 border-t border-neutral-800 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-neutral-300 uppercase">
                  Arrangements
                </span>
                <button
                  onClick={addArrangement}
                  className="rounded bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-neutral-700"
                >
                  + Arrangement
                </button>
              </div>
              {arrangements.length === 0 ? (
                <div className="text-[11px] text-neutral-500">
                  No custom arrangement — sections play in listed order.
                </div>
              ) : (
                arrangements.map((arr) => (
                  <div
                    key={arr.id}
                    className="space-y-2 rounded-lg border border-neutral-800 bg-neutral-950 p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={arr.name}
                        onChange={(e) =>
                          setArrangements((prev) =>
                            prev.map((a) => (a.id === arr.id ? { ...a, name: e.target.value } : a))
                          )
                        }
                        className="w-48 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-white"
                      />
                      <button
                        onClick={() =>
                          setArrangements((prev) => prev.filter((a) => a.id !== arr.id))
                        }
                        className="ml-auto rounded px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-950"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {arr.sectionOrder.map((sid, sIdx) => {
                        const label = sections.find((s) => s.id === sid)?.label ?? '?'
                        return (
                          <button
                            key={`${sid}-${sIdx}`}
                            onClick={() =>
                              setArrangements((prev) =>
                                prev.map((a) =>
                                  a.id === arr.id
                                    ? {
                                        ...a,
                                        sectionOrder: a.sectionOrder.filter((_, i) => i !== sIdx)
                                      }
                                    : a
                                )
                              )
                            }
                            title="Click to remove from order"
                            className="rounded bg-sky-950 px-2 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-red-950 hover:text-red-200"
                          >
                            {label} ×
                          </button>
                        )
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      <span className="text-[10px] text-neutral-500">Add:</span>
                      {sections.map((s) => (
                        <button
                          key={s.id}
                          onClick={() =>
                            setArrangements((prev) =>
                              prev.map((a) =>
                                a.id === arr.id
                                  ? { ...a, sectionOrder: [...a.sectionOrder, s.id] }
                                  : a
                              )
                            )
                          }
                          className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800"
                        >
                          + {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: live auto-split preview */}
          <div className="flex flex-col rounded-lg border border-neutral-800 bg-neutral-950 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-neutral-300 uppercase">
                Auto-Split Preview ({previewSlides.length} slides)
              </span>
              <div className="flex gap-1">
                <button
                  onClick={() => setPreviewMode('audience')}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    previewMode === 'audience'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-neutral-900 text-neutral-400'
                  }`}
                >
                  Audience
                </button>
                <button
                  onClick={() => setPreviewMode('stage')}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    previewMode === 'stage'
                      ? 'bg-amber-600 text-white'
                      : 'bg-neutral-900 text-neutral-400'
                  }`}
                >
                  Stage
                </button>
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {previewSlides.length === 0 ? (
                <div className="p-4 text-center text-xs text-neutral-500">
                  Start typing lyrics to preview slides.
                </div>
              ) : (
                previewSlides.map((slide, idx) => (
                  <div
                    key={slide.id}
                    className="rounded-md border border-neutral-800 bg-neutral-900 p-2.5"
                  >
                    <div className="mb-1 text-[10px] font-semibold text-amber-400">
                      {idx + 1}. {slide.label}
                    </div>
                    <div className="whitespace-pre-wrap font-mono text-xs text-neutral-100">
                      {previewMode === 'stage' ? (slide.stageText ?? slide.text) : slide.text}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

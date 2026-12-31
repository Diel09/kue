import { useState } from 'react'
import type { ContentItemType, RenderedSlide, ScheduleItem, Theme } from '@shared/schemas'
import { parseScheduleItemSlides } from './store'

interface ScheduleItemModalProps {
  scheduleId: string
  item: ScheduleItem | null
  themes: Theme[]
  onSaved: () => Promise<void>
  onClose: () => void
}

export function ScheduleItemModal({
  scheduleId,
  item,
  themes,
  onSaved,
  onClose
}: ScheduleItemModalProps) {
  const initialSlides = item ? parseScheduleItemSlides(item) : []
  const [title, setTitle] = useState(item?.titleOverride ?? '')
  const [itemType, setItemType] = useState<ContentItemType>(item?.itemType ?? 'song')
  const [speakerNotes, setSpeakerNotes] = useState(item?.speakerNotes ?? '')
  const [themeOverrideId, setThemeOverrideId] = useState<string>(item?.themeOverrideId ?? '')
  const [slidesText, setSlidesText] = useState(
    initialSlides.map((s) => s.text).join('\n---\n')
  )

  const handleSave = async (): Promise<void> => {
    const rawChunks = slidesText
      .split(/\n\s*---\s*\n/g)
      .map((c) => c.trim())
      .filter(Boolean)

    const itemIdBase = item?.id ?? `slide-${Date.now()}`
    const slides: RenderedSlide[] = rawChunks.map((text, idx) => ({
      id: `${itemIdBase}-${idx}`,
      label: `Slide ${idx + 1}`,
      text
    }))

    const payloadJson = JSON.stringify({ slides })

    if (item) {
      await window.churchScreen.schedules.updateItem(item.id, {
        titleOverride: title.trim() || itemType,
        speakerNotes,
        themeOverrideId: themeOverrideId || null,
        payloadJson
      })
    } else {
      await window.churchScreen.schedules.addItem({
        scheduleId,
        itemType,
        titleOverride: title.trim() || itemType,
        speakerNotes,
        themeOverrideId: themeOverrideId || null,
        payloadJson
      })
    }

    await onSaved()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <h2 className="text-lg font-semibold text-white">
            {item ? 'Edit Schedule Item' : 'Add Schedule Item'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg border border-neutral-700 px-3 py-1 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            Cancel
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-neutral-400">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Welcome & Announcements"
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-400">Type</label>
              <select
                value={itemType}
                disabled={Boolean(item)}
                onChange={(e) => setItemType(e.target.value as ContentItemType)}
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white disabled:opacity-50"
              >
                <option value="song">Song</option>
                <option value="scripture">Scripture</option>
                <option value="heading">Heading / Custom</option>
                <option value="media">Media</option>
                <option value="deck">Deck</option>
                <option value="timer">Timer</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs text-neutral-400">
              Slides (separate slides with a line containing <code className="text-amber-400">---</code>)
            </label>
            <textarea
              rows={7}
              value={slidesText}
              onChange={(e) => setSlidesText(e.target.value)}
              placeholder={'Welcome to Sunday Worship\n---\nPlease silence your phones'}
              className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 p-3 font-mono text-sm text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-neutral-400">Speaker Notes (Stage Monitor)</label>
              <input
                type="text"
                value={speakerNotes}
                onChange={(e) => setSpeakerNotes(e.target.value)}
                placeholder="Optional stage cue"
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-400">Theme Override</label>
              <select
                value={themeOverrideId}
                onChange={(e) => setThemeOverrideId(e.target.value)}
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
              >
                <option value="">Use Active Live Theme</option>
                {themes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            Cancel
          </button>
          <button
            onClick={() => void handleSave()}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            Save Item
          </button>
        </div>
      </div>
    </div>
  )
}

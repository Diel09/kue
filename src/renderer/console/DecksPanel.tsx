import { useState } from 'react'
import type { CommandResult, Deck, HostOrClientCommand, RenderedSlide } from '@shared/schemas'
import { deckSlideUrl } from '../utils/mediaUrl'
import { rasterizePdfAndSave } from '../utils/pdfRasterizer'

interface DecksPanelProps {
  decks: Deck[]
  activeScheduleId: string | null
  onScheduleUpdated: () => Promise<void>
  dispatch: (command: HostOrClientCommand) => Promise<CommandResult>
}

function buildDeckSlides(deck: Deck): RenderedSlide[] {
  return Array.from({ length: deck.slideCount }, (_, idx) => ({
    id: `${deck.id}-slide-${idx}`,
    label: `Slide ${idx + 1}`,
    text: '',
    imageUrl: deckSlideUrl(deck.id, idx)
  }))
}

export function DecksPanel({
  decks,
  activeScheduleId,
  onScheduleUpdated,
  dispatch
}: DecksPanelProps) {
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleImport = async (): Promise<void> => {
    setError(null)
    setProgress(null)
    setImporting(true)
    try {
      const init = await window.churchScreen.decks.pickAndStartImport()
      if (!init.ok) {
        if (init.code !== 'CANCELLED') {
          setError(init.message ?? 'Failed to import deck.')
        }
        return
      }

      if (init.mode === 'pptx-ready') {
        return
      }

      if ((init.mode === 'pdf' || init.mode === 'pptx-pdf') && init.deckId && init.pdfBase64) {
        try {
          const slideCount = await rasterizePdfAndSave(init.deckId, init.pdfBase64, {
            maxWidth: 1920,
            maxHeight: 1080,
            onProgress: (current, total) => setProgress({ current, total })
          })
          await window.churchScreen.decks.finalizeImport(
            init.deckId,
            init.sourceType ?? 'pdf',
            init.name ?? 'Presentation',
            slideCount
          )
        } catch (err) {
          await window.churchScreen.decks.cancelImport(init.deckId)
          setError(err instanceof Error ? err.message : 'Failed to render PDF slides.')
        }
      }
    } finally {
      setImporting(false)
      setProgress(null)
    }
  }

  const handlePreview = async (deck: Deck): Promise<void> => {
    await dispatch({
      type: 'preview.load',
      payload: {
        itemId: deck.id,
        itemType: 'deck',
        title: deck.name,
        slides: buildDeckSlides(deck),
        slideIndex: 0
      }
    })
  }

  const handleAddToSchedule = async (deck: Deck): Promise<void> => {
    if (!activeScheduleId) return
    const slides = buildDeckSlides(deck)
    await window.churchScreen.schedules.addItem({
      scheduleId: activeScheduleId,
      itemType: 'deck',
      refId: deck.id,
      titleOverride: deck.name,
      payloadJson: JSON.stringify({ slides })
    })
    await onScheduleUpdated()
  }

  const handleDelete = async (deckId: string): Promise<void> => {
    await window.churchScreen.decks.delete(deckId)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
          Slide Decks
        </span>
        <button
          disabled={importing}
          onClick={() => void handleImport()}
          className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {importing ? 'Importing…' : '+ PDF / PPTX'}
        </button>
      </div>

      {progress && (
        <div className="border-b border-neutral-800 bg-neutral-900 px-3 py-2 text-[11px] text-emerald-300">
          Rendering slide {progress.current} / {progress.total}…
        </div>
      )}

      {error && (
        <div className="border-b border-red-900/60 bg-red-950/40 px-3 py-2 text-[11px] text-red-300">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2">
        {decks.length === 0 ? (
          <div className="p-4 text-center text-xs text-neutral-500">
            Import a <span className="text-neutral-300">PDF</span> or{' '}
            <span className="text-neutral-300">PPTX</span> presentation to display slide decks.
          </div>
        ) : (
          <div className="space-y-2">
            {decks.map((deck) => (
              <div
                key={deck.id}
                className="rounded-lg border border-neutral-800 bg-neutral-900 p-2 transition hover:border-neutral-700"
              >
                <div
                  onClick={() => void handlePreview(deck)}
                  className="cursor-pointer overflow-hidden rounded bg-black"
                >
                  {deck.slideCount > 0 ? (
                    <img
                      src={deckSlideUrl(deck.id, 0)}
                      alt={deck.name}
                      className="aspect-video w-full object-contain"
                    />
                  ) : (
                    <div className="flex aspect-video w-full items-center justify-center text-[10px] text-neutral-500">
                      Empty Deck
                    </div>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-neutral-100">
                    {deck.name}
                  </span>
                  <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-400 uppercase">
                    {deck.sourceType} · {deck.slideCount}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => void handlePreview(deck)}
                      className="rounded border border-neutral-700 px-2 py-0.5 text-[10px] text-neutral-200 hover:bg-neutral-800"
                    >
                      Preview
                    </button>
                    {activeScheduleId && (
                      <button
                        onClick={() => void handleAddToSchedule(deck)}
                        className="rounded border border-emerald-700/70 bg-emerald-950/30 px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-900/40"
                      >
                        + Schedule
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => void handleDelete(deck.id)}
                    className="rounded px-1.5 py-0.5 text-[10px] text-neutral-500 hover:bg-red-950/40 hover:text-red-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

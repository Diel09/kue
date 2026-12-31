import type { RenderedSlide, Song, SongArrangement, SongSection } from '../schemas'
import { splitChordAndLyricText, stripChords } from './chordPro'

export interface SlideSplitOptions {
  /** Maximum lyric lines per slide (default: 4). */
  maxLinesPerSlide?: number
  /** Optional soft character ceiling per slide (default: 260). */
  maxCharsPerSlide?: number
}

/**
 * Splits a song section body into projection-ready slide chunks at blank-line or line boundaries.
 */
export function splitTextIntoSlides(content: string, options: SlideSplitOptions = {}): string[] {
  const maxLines = Math.max(1, options.maxLinesPerSlide ?? 4)
  const maxChars = Math.max(40, options.maxCharsPerSlide ?? 260)

  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!normalized) return []

  // First respect explicit blank-line paragraph breaks if present
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)

  const slides: string[] = []

  for (const para of paragraphs) {
    const lines = para.split('\n').map((l) => l.trimEnd())
    let chunk: string[] = []
    let chunkChars = 0

    const flush = (): void => {
      if (chunk.length > 0) {
        slides.push(chunk.join('\n').trim())
        chunk = []
        chunkChars = 0
      }
    }

    for (const line of lines) {
      const visibleLength = stripChords(line).length
      const wouldExceedLines = chunk.length >= maxLines
      const wouldExceedChars = chunk.length > 0 && chunkChars + visibleLength + 1 > maxChars
      if (wouldExceedLines || wouldExceedChars) {
        flush()
      }
      chunk.push(line)
      chunkChars += visibleLength + 1
    }

    flush()
  }

  return slides.filter(Boolean)
}

/**
 * Converts a Song + sections + optional arrangement into RenderedSlide[]
 * with chords stripped for Audience `text` and preserved in `stageText`.
 */
export function buildSongSlides(
  song: Pick<Song, 'id' | 'title' | 'notes' | 'defaultThemeId'>,
  sections: SongSection[],
  arrangement?: SongArrangement | null,
  options?: SlideSplitOptions
): RenderedSlide[] {
  const byId = new Map(sections.map((s) => [s.id, s]))

  const orderedSections: SongSection[] =
    arrangement && arrangement.sectionOrder.length > 0
      ? arrangement.sectionOrder
          .map((sectionId) => byId.get(sectionId))
          .filter((s): s is SongSection => Boolean(s))
      : [...sections].sort((a, b) => a.sortOrder - b.sortOrder)

  const slides: RenderedSlide[] = []
  let slideIdx = 0

  for (const section of orderedSections) {
    const chunks = splitTextIntoSlides(section.content, options)
    chunks.forEach((rawChunk, chunkIdx) => {
      const { text, stageText } = splitChordAndLyricText(rawChunk)
      if (!text && !stageText) return
      const slide: RenderedSlide = {
        id: `${song.id}-${section.id}-${slideIdx++}`,
        label: chunks.length > 1 ? `${section.label} (${chunkIdx + 1}/${chunks.length})` : section.label,
        text: text || stripChords(rawChunk),
        notes: song.notes || undefined,
        themeOverrideId: song.defaultThemeId ?? undefined
      }
      if (stageText) {
        slide.stageText = stageText
      }
      slides.push(slide)
    })
  }

  return slides
}

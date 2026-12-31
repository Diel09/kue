import type { ParsedSong, ParsedSongSection } from './chordPro'

const SINGLE_CHORD_REGEX =
  /^[A-G][#b]?(?:maj|min|m|M|aug|dim|sus|add|\d)*(?:\/[A-G][#b]?)?$/

/**
 * Matches English and Ilokano/Filipino song section headers such as:
 *   Verse 1, Chorus, Bridge, Pre-Chorus, Refrain, Intro, Outro, Ending, Tag,
 *   Koro, Bersikulo 1, Estropa 1
 * Optionally wrapped in brackets [...] or followed by a colon.
 */
const SECTION_HEADER_REGEX =
  /^\[?\s*(verse|chorus|pre-?chorus|bridge|refrain|intro|outro|ending|tag|interlude|coda|koro|bersikulo|estropa|tuloy|wakas)(?:\s+(\d+|[a-z]))?\s*\]?\s*:?\s*$/i

const HEADER_NORMALIZATION: Record<string, string> = {
  verse: 'Verse',
  chorus: 'Chorus',
  prechorus: 'Pre-Chorus',
  'pre-chorus': 'Pre-Chorus',
  bridge: 'Bridge',
  refrain: 'Refrain',
  intro: 'Intro',
  outro: 'Outro',
  ending: 'Ending',
  tag: 'Tag',
  interlude: 'Interlude',
  coda: 'Coda',
  koro: 'Chorus',
  bersikulo: 'Verse',
  estropa: 'Verse',
  tuloy: 'Bridge',
  wakas: 'Ending'
}

/**
 * Returns true if a line looks like a chord-over-lyric line (e.g., "C    Am7    F    G").
 */
export function isChordOnlyLine(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return false
  // Strip optional bar separators
  const cleaned = trimmed.replace(/[|()]/g, ' ').trim()
  if (!cleaned) return false
  const tokens = cleaned.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return false
  const chordCount = tokens.filter((tok) => SINGLE_CHORD_REGEX.test(tok)).length
  // Require all tokens to be chords, or >= 80% for lines with stray dashes/dots
  if (chordCount === tokens.length) return true
  if (tokens.length >= 2 && chordCount / tokens.length >= 0.8) {
    return tokens.every((tok) => SINGLE_CHORD_REGEX.test(tok) || /^[-–—./]+$/.test(tok))
  }
  return false
}

/**
 * Merges a chord-over-lyric line into the lyric line below it as inline ChordPro [Chord] markers.
 */
export function mergeChordLineIntoLyric(chordLine: string, lyricLine: string): string {
  const matches: Array<{ index: number; chord: string }> = []
  const tokenRegex = /\S+/g
  let m: RegExpExecArray | null
  while ((m = tokenRegex.exec(chordLine)) !== null) {
    const token = m[0].replace(/^[|()]+|[|()]+$/g, '')
    if (SINGLE_CHORD_REGEX.test(token)) {
      matches.push({ index: m.index, chord: token })
    }
  }
  if (matches.length === 0) return lyricLine

  // Insert from right to left so earlier indices remain valid
  let result = lyricLine
  for (let i = matches.length - 1; i >= 0; i--) {
    const entry = matches[i]!
    if (entry.index >= result.length) {
      result = `${result.padEnd(entry.index, ' ')}[${entry.chord}]`
    } else {
      result = `${result.slice(0, entry.index)}[${entry.chord}]${result.slice(entry.index)}`
    }
  }
  return result.trimEnd()
}

function normalizeSectionHeader(line: string): string | null {
  const trimmed = line.trim()
  const match = trimmed.match(SECTION_HEADER_REGEX)
  if (!match) return null
  const rawType = (match[1] ?? '').toLowerCase()
  const num = match[2] ? ` ${match[2].toUpperCase()}` : ''
  const canonical = HEADER_NORMALIZATION[rawType] ?? match[1]!
  return `${canonical}${num}`
}

/**
 * Parses a plain `.txt` song file, including:
 *   - Blank-line separated stanzas
 *   - English and Ilokano/Filipino section headers (Verse, Chorus, Koro, Bersikulo, Estropa)
 *   - Chord-over-lyric sheets commonly shared in Word/PDF songbooks
 */
export function parseTxtSong(text: string, fallbackTitle: string = 'Untitled Song'): ParsedSong {
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')

  let title = ''
  let author = ''
  let defaultKey = ''

  // Extract optional leading metadata lines ("Title: ...", "Author: ...", "Key: ...")
  let startIdx = 0
  while (startIdx < rawLines.length) {
    const line = rawLines[startIdx]!.trim()
    if (!line) {
      startIdx++
      continue
    }
    const meta = line.match(/^(title|author|artist|key)\s*:\s*(.+)$/i)
    if (meta) {
      const k = meta[1]!.toLowerCase()
      const v = meta[2]!.trim()
      if (k === 'title') title = v
      else if (k === 'author' || k === 'artist') author = v
      else if (k === 'key') defaultKey = v
      startIdx++
      continue
    }
    break
  }

  // If no explicit Title: header, treat a short standalone first line followed by a blank line as title
  if (!title && startIdx < rawLines.length) {
    const first = rawLines[startIdx]!.trim()
    const next = rawLines[startIdx + 1]?.trim() ?? ''
    if (
      first &&
      !next &&
      first.length <= 80 &&
      !normalizeSectionHeader(first) &&
      !isChordOnlyLine(first)
    ) {
      title = first
      startIdx += 2
    }
  }

  const sections: ParsedSongSection[] = []
  let currentLabel: string | null = null
  let currentLines: string[] = []
  let sawExplicitHeader = false
  let verseCount = 0

  const flush = (): void => {
    const content = currentLines.join('\n').trim()
    if (content) {
      const label = currentLabel ?? `Verse ${++verseCount}`
      sections.push({ label, content })
    }
    currentLabel = null
    currentLines = []
  }

  for (let i = startIdx; i < rawLines.length; i++) {
    const line = rawLines[i]!
    const trimmed = line.trim()

    if (!trimmed) {
      if (currentLines.length > 0) {
        flush()
      }
      continue
    }

    const header = normalizeSectionHeader(trimmed)
    if (header) {
      flush()
      currentLabel = header
      sawExplicitHeader = true
      continue
    }

    // Check for chord-over-lyric pair
    if (isChordOnlyLine(line)) {
      const nextLine = rawLines[i + 1]
      if (nextLine !== undefined && nextLine.trim() && !isChordOnlyLine(nextLine) && !normalizeSectionHeader(nextLine.trim())) {
        currentLines.push(mergeChordLineIntoLyric(line, nextLine))
        i++ // consume lyric line
        continue
      }
      // Keep standalone chord line (e.g., intro progression) wrapped in brackets for stage
      const wrapped = line
        .trim()
        .split(/\s+/)
        .map((tok) => (SINGLE_CHORD_REGEX.test(tok) ? `[${tok}]` : tok))
        .join(' ')
      currentLines.push(wrapped)
      continue
    }

    currentLines.push(line.trimEnd())
  }

  flush()

  // Fallback if there were no sections at all
  if (sections.length === 0 && !sawExplicitHeader) {
    const body = rawLines.slice(startIdx).join('\n').trim()
    if (body) {
      sections.push({ label: 'Verse 1', content: body })
    }
  }

  return {
    title: title || fallbackTitle.trim() || 'Untitled Song',
    author,
    ccliNumber: '',
    defaultKey,
    bpm: null,
    copyright: '',
    notes: '',
    sections,
    arrangementLabels: []
  }
}

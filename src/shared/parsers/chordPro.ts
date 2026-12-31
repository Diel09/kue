export interface ParsedSongSection {
  label: string
  content: string
}

export interface ParsedSong {
  title: string
  author: string
  ccliNumber: string
  defaultKey: string
  bpm: number | null
  copyright: string
  notes: string
  sections: ParsedSongSection[]
  arrangementLabels: string[]
}

const CHORD_TOKEN_PATTERN = '[A-G][#b]?(?:maj|min|m|M|aug|dim|sus|add|\\d)*(?:\\/[A-G][#b]?)?'
const BRACKET_CHORD_REGEX = new RegExp(`\\[${CHORD_TOKEN_PATTERN}\\]`, 'g')
const BRACKET_CHORD_TEST = new RegExp(`\\[${CHORD_TOKEN_PATTERN}\\]`)

/**
 * Returns true if the text contains ChordPro inline chord markers like [G], [Am7], [C/E].
 */
export function hasChords(text: string): boolean {
  return BRACKET_CHORD_TEST.test(text)
}

/**
 * Strips inline ChordPro bracket chords for clean Audience projection.
 * Preserves intentional line breaks and collapses redundant horizontal whitespace.
 */
export function stripChords(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(BRACKET_CHORD_REGEX, '')
        .replace(/[ \t]{2,}/g, ' ')
        .trimEnd()
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Splits a chord-annotated line cleanly into plain lyric text (Audience)
 * and stage text (chords retained only when present).
 */
export function splitChordAndLyricText(raw: string): { text: string; stageText?: string } {
  if (!hasChords(raw)) {
    return { text: raw.trim() }
  }
  return {
    text: stripChords(raw),
    stageText: raw.trim()
  }
}

const SECTION_DIRECTIVES: Record<string, string> = {
  start_of_verse: 'Verse',
  sov: 'Verse',
  start_of_chorus: 'Chorus',
  soc: 'Chorus',
  start_of_bridge: 'Bridge',
  sob: 'Bridge',
  start_of_prechorus: 'Pre-Chorus',
  start_of_pre_chorus: 'Pre-Chorus',
  sop: 'Pre-Chorus',
  start_of_tag: 'Tag',
  sot: 'Tag',
  start_of_tab: 'Tab',
  start_of_grid: 'Grid',
  verse: 'Verse',
  chorus: 'Chorus',
  bridge: 'Bridge',
  prechorus: 'Pre-Chorus',
  tag: 'Tag'
}

const END_DIRECTIVES = new Set([
  'end_of_verse',
  'eov',
  'end_of_chorus',
  'eoc',
  'end_of_bridge',
  'eob',
  'end_of_prechorus',
  'end_of_pre_chorus',
  'eop',
  'end_of_tag',
  'eot',
  'end_of_tab',
  'end_of_grid'
])

/**
 * Parses a ChordPro (.cho, .chopro, .chordpro, .pro) document into structured song metadata and sections.
 */
export function parseChordPro(input: string, fallbackTitle: string = 'Untitled Song'): ParsedSong {
  const lines = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')

  let title = ''
  let author = ''
  let ccliNumber = ''
  let defaultKey = ''
  let bpm: number | null = null
  let copyright = ''
  const comments: string[] = []

  const sections: ParsedSongSection[] = []
  let currentLabel: string | null = null
  let currentLines: string[] = []
  let inExplicitBlock = false
  const labelCounts = new Map<string, number>()

  const nextDefaultLabel = (base: string): string => {
    const count = (labelCounts.get(base) ?? 0) + 1
    labelCounts.set(base, count)
    return base === 'Chorus' && count === 1 ? 'Chorus' : `${base} ${count}`
  }

  const flushSection = (): void => {
    const content = currentLines.join('\n').trim()
    if (content) {
      const label = currentLabel ?? nextDefaultLabel('Verse')
      sections.push({ label, content })
    }
    currentLines = []
    currentLabel = null
    inExplicitBlock = false
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()

    // Skip ChordPro comment lines starting with #
    if (trimmed.startsWith('#')) continue

    // Check directive: {key: value} or {key}
    const directiveMatch = trimmed.match(/^\{([a-zA-Z_]+)(?:\s*:\s*(.*?))?\}$/)
    if (directiveMatch) {
      const key = (directiveMatch[1] ?? '').toLowerCase()
      const value = (directiveMatch[2] ?? '').trim()

      if (key === 'title' || key === 't') {
        title = value
        continue
      }
      if (key === 'artist' || key === 'author' || key === 'a' || key === 'composer') {
        author = author ? `${author}, ${value}` : value
        continue
      }
      if (key === 'ccli' || key === 'ccli_number') {
        ccliNumber = value
        continue
      }
      if (key === 'key') {
        defaultKey = value
        continue
      }
      if (key === 'tempo' || key === 'bpm') {
        const parsedBpm = Number.parseInt(value, 10)
        if (Number.isFinite(parsedBpm) && parsedBpm > 0) bpm = parsedBpm
        continue
      }
      if (key === 'copyright') {
        copyright = value
        continue
      }
      if (key === 'comment' || key === 'c' || key === 'comment_italic' || key === 'ci') {
        if (value) comments.push(value)
        continue
      }
      if (key === 'language' || key === 'subtitle' || key === 'st' || key === 'time' || key === 'capo') {
        if (key === 'capo' && value) comments.push(`Capo ${value}`)
        continue
      }
      if (key in SECTION_DIRECTIVES) {
        flushSection()
        currentLabel = value || nextDefaultLabel(SECTION_DIRECTIVES[key]!)
        inExplicitBlock = key.startsWith('start_of_') || ['sov', 'soc', 'sob', 'sop', 'sot'].includes(key)
        continue
      }
      if (END_DIRECTIVES.has(key)) {
        flushSection()
        continue
      }
      continue
    }

    if (!trimmed) {
      if (!inExplicitBlock && currentLines.length > 0) {
        flushSection()
      } else if (inExplicitBlock && currentLines.length > 0) {
        currentLines.push('')
      }
      continue
    }

    currentLines.push(rawLine.trimEnd())
  }

  flushSection()

  if (!title) {
    title = fallbackTitle.trim() || 'Untitled Song'
  }

  return {
    title,
    author,
    ccliNumber,
    defaultKey,
    bpm,
    copyright,
    notes: comments.join('\n'),
    sections,
    arrangementLabels: []
  }
}

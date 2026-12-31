import type { ParsedSong, ParsedSongSection } from './chordPro'

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCharCode(Number.parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
}

function mapVerseNameToLabel(rawName: string): string {
  const code = rawName.trim().toLowerCase()
  const match = code.match(/^([a-z]+)(\d*)$/)
  if (!match) return rawName.trim() || 'Verse 1'
  const prefix = match[1]!
  const num = match[2] ? ` ${match[2]}` : ''

  switch (prefix) {
    case 'v':
      return `Verse${num || ' 1'}`
    case 'c':
      return `Chorus${num}`
    case 'b':
      return `Bridge${num}`
    case 'p':
      return `Pre-Chorus${num}`
    case 'i':
      return `Intro${num}`
    case 'o':
      return `Outro${num}`
    case 'e':
      return `Ending${num}`
    case 't':
      return `Tag${num}`
    default:
      return rawName.trim() || 'Verse 1'
  }
}

function extractFirstTagText(xml: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i')
  const match = xml.match(regex)
  if (!match) return ''
  return decodeXmlEntities(match[1]!.replace(/<[^>]+>/g, '')).trim()
}

function extractAllTagTexts(xml: string, tagName: string): string[] {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'gi')
  const results: string[] = []
  let match: RegExpExecArray | null
  while ((match = regex.exec(xml)) !== null) {
    const text = decodeXmlEntities(match[1]!.replace(/<[^>]+>/g, '')).trim()
    if (text) results.push(text)
  }
  return results
}

function convertLinesXmlToText(linesInner: string): string {
  // Convert <chord name="G"/> or <chord name="G"></chord> inline to [G]
  let converted = linesInner.replace(
    /<chord\b[^>]*name\s*=\s*["']([^"']+)["'][^>]*\/?>\s*(?:<\/chord>)?/gi,
    (_m, chordName: string) => `[${chordName.trim()}]`
  )
  // Convert <br/> tags into newlines
  converted = converted.replace(/<br\s*\/?>/gi, '\n')
  // Strip any remaining inline tags (e.g., <tag name="it">)
  converted = converted.replace(/<\/?[^>]+>/g, '')
  return decodeXmlEntities(converted)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .join('\n')
    .trim()
}

/**
 * Parses an OpenLyrics XML song (v0.8 / v0.9) into structured song metadata, sections, and arrangement order.
 */
export function parseOpenLyricsXml(xml: string, fallbackTitle: string = 'Untitled Song'): ParsedSong {
  if (!xml || !/<song\b/i.test(xml)) {
    throw new Error('Invalid OpenLyrics XML: missing <song> root element.')
  }

  const propertiesMatch = xml.match(/<properties\b[^>]*>([\s\S]*?)<\/properties>/i)
  const propsXml = propertiesMatch ? propertiesMatch[1]! : xml

  const titlesBlock = propsXml.match(/<titles\b[^>]*>([\s\S]*?)<\/titles>/i)?.[1] ?? propsXml
  const title = extractFirstTagText(titlesBlock, 'title') || fallbackTitle.trim() || 'Untitled Song'

  const authorsBlock = propsXml.match(/<authors\b[^>]*>([\s\S]*?)<\/authors>/i)?.[1] ?? ''
  const author = authorsBlock ? extractAllTagTexts(authorsBlock, 'author').join(', ') : ''

  const ccliNumber = extractFirstTagText(propsXml, 'ccliNo')
  const defaultKey = extractFirstTagText(propsXml, 'key')
  const copyright = extractFirstTagText(propsXml, 'copyright')

  const tempoRaw = extractFirstTagText(propsXml, 'tempo')
  const parsedBpm = tempoRaw ? Number.parseInt(tempoRaw, 10) : NaN
  const bpm = Number.isFinite(parsedBpm) && parsedBpm > 0 ? parsedBpm : null

  const verseOrderRaw = extractFirstTagText(propsXml, 'verseOrder')
  const verseOrderCodes = verseOrderRaw
    ? verseOrderRaw
        .split(/\s+/)
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean)
    : []

  const lyricsMatch = xml.match(/<lyrics\b[^>]*>([\s\S]*?)<\/lyrics>/i)
  const lyricsXml = lyricsMatch ? lyricsMatch[1]! : ''

  const sections: ParsedSongSection[] = []
  const codeToLabel = new Map<string, string>()

  const verseRegex = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi
  let verseMatch: RegExpExecArray | null
  let autoIndex = 1

  while ((verseMatch = verseRegex.exec(lyricsXml)) !== null) {
    const attrs = verseMatch[1] ?? ''
    const body = verseMatch[2] ?? ''
    const nameMatch = attrs.match(/\bname\s*=\s*["']([^"']+)["']/i)
    const rawCode = nameMatch ? nameMatch[1]!.trim() : `v${autoIndex++}`
    const label = mapVerseNameToLabel(rawCode)

    const lineBlocks: string[] = []
    const linesRegex = /<lines\b[^>]*>([\s\S]*?)<\/lines>/gi
    let linesMatch: RegExpExecArray | null
    while ((linesMatch = linesRegex.exec(body)) !== null) {
      const text = convertLinesXmlToText(linesMatch[1] ?? '')
      if (text) lineBlocks.push(text)
    }

    const content = lineBlocks.join('\n\n').trim()
    if (content) {
      sections.push({ label, content })
      codeToLabel.set(rawCode.toLowerCase(), label)
    }
  }

  const arrangementLabels = verseOrderCodes
    .map((code) => codeToLabel.get(code))
    .filter((label): label is string => Boolean(label))

  const notes = extractAllTagTexts(propsXml, 'comment').join('\n')

  return {
    title,
    author,
    ccliNumber,
    defaultKey,
    bpm,
    copyright,
    notes,
    sections,
    arrangementLabels
  }
}

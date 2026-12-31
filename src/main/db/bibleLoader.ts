import { existsSync, readFileSync } from 'fs'
import { basename, extname, join } from 'path'
import { BIBLE_BOOKS, getBibleBookByNumber } from '@shared/parsers'
import type { BibleRepository, ImportBibleTranslationInput, ImportBibleVerseInput } from './bibleRepository'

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

interface NormalizedJsonBible {
  code?: string
  name?: string
  language?: string
  licenseInfo?: string
  verses: ImportBibleVerseInput[]
}

interface ThiagoBookEntry {
  abbrev?: string
  name?: string
  chapters: string[][]
}

/**
 * Parses either:
 *   1. Normalized JSON: { code, name, language, licenseInfo, verses: [{ book, chapter, verse, text }] }
 *   2. thiagobodruk/bible JSON array: [{ abbrev, name?, chapters: [[...]] }]
 */
export function parseBibleJson(
  rawText: string,
  meta: { code: string; name: string; language?: string; licenseInfo?: string }
): ImportBibleTranslationInput {
  // Strip UTF-8 BOM if present
  const clean = rawText.replace(/^\uFEFF/, '')
  const data = JSON.parse(clean) as NormalizedJsonBible | ThiagoBookEntry[]

  if (Array.isArray(data)) {
    const verses: ImportBibleVerseInput[] = []
    data.forEach((bookEntry, bookIdx) => {
      const canonicalName = getBibleBookByNumber(bookIdx + 1) ?? bookEntry.name ?? BIBLE_BOOKS[bookIdx]?.name ?? `Book ${bookIdx + 1}`
      if (!Array.isArray(bookEntry.chapters)) return
      bookEntry.chapters.forEach((chapterVerses, chapIdx) => {
        if (!Array.isArray(chapterVerses)) return
        chapterVerses.forEach((text, verseIdx) => {
          if (typeof text === 'string' && text.trim()) {
            verses.push({
              book: canonicalName,
              chapter: chapIdx + 1,
              verse: verseIdx + 1,
              text: text.trim()
            })
          }
        })
      })
    })
    return {
      code: meta.code,
      name: meta.name,
      language: meta.language ?? 'en',
      licenseInfo: meta.licenseInfo ?? '',
      verses
    }
  }

  if (data && Array.isArray(data.verses)) {
    return {
      code: data.code ?? meta.code,
      name: data.name ?? meta.name,
      language: data.language ?? meta.language ?? 'en',
      licenseInfo: data.licenseInfo ?? meta.licenseInfo ?? '',
      verses: data.verses
    }
  }

  throw new Error('Unrecognized Bible JSON format.')
}

/**
 * Parses Beblia / Zefania-style XML Bibles:
 *   <bible><testament><book number="1"><chapter number="1"><verse number="1">Text</verse>
 * Works directly with Beblia/Holy-Bible-XML-Format including Ilokano1973Bible.xml.
 */
export function parseBibleXml(
  xml: string,
  meta: { code: string; name: string; language?: string; licenseInfo?: string }
): ImportBibleTranslationInput {
  const verses: ImportBibleVerseInput[] = []
  const cleanXml = xml.replace(/^\uFEFF/, '')

  const bookRegex = /<book\b([^>]*)>([\s\S]*?)<\/book>/gi
  let bookMatch: RegExpExecArray | null
  let autoBookNum = 1

  while ((bookMatch = bookRegex.exec(cleanXml)) !== null) {
    const bookAttrs = bookMatch[1] ?? ''
    const bookBody = bookMatch[2] ?? ''
    const numMatch = bookAttrs.match(/\b(?:number|bnumber)\s*=\s*["'](\d+)["']/i)
    const bookNum = numMatch ? Number.parseInt(numMatch[1]!, 10) : autoBookNum
    autoBookNum = bookNum + 1

    const nameMatch = bookAttrs.match(/\b(?:name|bname)\s*=\s*["']([^"']+)["']/i)
    const bookName =
      getBibleBookByNumber(bookNum) ?? (nameMatch ? nameMatch[1]!.trim() : `Book ${bookNum}`)

    const chapterRegex = /<chapter\b([^>]*)>([\s\S]*?)<\/chapter>/gi
    let chapMatch: RegExpExecArray | null
    let autoChapNum = 1

    while ((chapMatch = chapterRegex.exec(bookBody)) !== null) {
      const chapAttrs = chapMatch[1] ?? ''
      const chapBody = chapMatch[2] ?? ''
      const cNumMatch = chapAttrs.match(/\b(?:number|cnumber)\s*=\s*["'](\d+)["']/i)
      const chapNum = cNumMatch ? Number.parseInt(cNumMatch[1]!, 10) : autoChapNum
      autoChapNum = chapNum + 1

      const verseRegex = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi
      let vMatch: RegExpExecArray | null
      let autoVerseNum = 1

      while ((vMatch = verseRegex.exec(chapBody)) !== null) {
        const vAttrs = vMatch[1] ?? ''
        const vBody = vMatch[2] ?? ''
        const vNumMatch = vAttrs.match(/\b(?:number|vnumber)\s*=\s*["'](\d+)["']/i)
        const verseNum = vNumMatch ? Number.parseInt(vNumMatch[1]!, 10) : autoVerseNum
        autoVerseNum = verseNum + 1

        const text = decodeXmlEntities(vBody.replace(/<[^>]+>/g, '')).trim()
        if (text) {
          verses.push({
            book: bookName,
            chapter: chapNum,
            verse: verseNum,
            text
          })
        }
      }
    }
  }

  if (verses.length === 0) {
    throw new Error('No verses found in XML file. Expected Beblia/Zefania <book>/<chapter>/<verse> format.')
  }

  return {
    code: meta.code,
    name: meta.name,
    language: meta.language ?? 'en',
    licenseInfo: meta.licenseInfo ?? '',
    verses
  }
}

export function parseBibleFile(filePath: string): ImportBibleTranslationInput {
  const raw = readFileSync(filePath, 'utf-8')
  const ext = extname(filePath).toLowerCase()
  const stem = basename(filePath, ext).replace(/[^a-zA-Z0-9_-]/g, ' ').trim()
  const fallbackCode = stem.slice(0, 6).toUpperCase() || 'BIBLE'
  const meta = {
    code: fallbackCode,
    name: stem || fallbackCode,
    language: /ilokano|ilocano/i.test(stem) ? 'ilo' : 'en',
    licenseInfo: 'Imported locally'
  }

  if (ext === '.xml') {
    return parseBibleXml(raw, meta)
  }
  return parseBibleJson(raw, meta)
}

/**
 * Seeds the bundled KJV translation from resources/bibles/kjv.json on first boot.
 * Idempotent: skips if KJV is already present with verses.
 */
export function seedBundledBibles(bibleRepo: BibleRepository, biblesDir: string): void {
  const kjvPath = join(biblesDir, 'kjv.json')
  if (!existsSync(kjvPath)) {
    return
  }
  const existing = bibleRepo.getTranslation('KJV')
  if (existing && (existing.verseCount ?? 0) > 1000) {
    return
  }
  try {
    const raw = readFileSync(kjvPath, 'utf-8')
    const parsed = parseBibleJson(raw, {
      code: 'KJV',
      name: 'King James Version (1769)',
      language: 'en',
      licenseInfo: 'Public Domain'
    })
    bibleRepo.importTranslation({ ...parsed, isDefault: true })
  } catch (err) {
    console.error('[bibleLoader] Failed to seed bundled KJV:', err)
  }
}

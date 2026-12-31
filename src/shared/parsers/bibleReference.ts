export interface BibleBookEntry {
  number: number
  name: string
  aliases: string[]
}

/**
 * Canonical 66-book Protestant Bible catalog with English abbreviations
 * and common Ilokano/Filipino book name aliases.
 */
export const BIBLE_BOOKS: BibleBookEntry[] = [
  { number: 1, name: 'Genesis', aliases: ['gen', 'ge', 'gn', 'henesis'] },
  { number: 2, name: 'Exodus', aliases: ['exod', 'ex', 'exo', 'exodo'] },
  { number: 3, name: 'Leviticus', aliases: ['lev', 'le', 'lv', 'levitico'] },
  { number: 4, name: 'Numbers', aliases: ['num', 'nu', 'nm', 'nb', 'numeros'] },
  { number: 5, name: 'Deuteronomy', aliases: ['deut', 'de', 'dt', 'deuteronomio'] },
  { number: 6, name: 'Joshua', aliases: ['josh', 'jos', 'jsh', 'josue'] },
  { number: 7, name: 'Judges', aliases: ['judg', 'jdg', 'jg', 'jdgs', 'ukom', 'dagiti ukom'] },
  { number: 8, name: 'Ruth', aliases: ['rth', 'ru'] },
  { number: 9, name: '1 Samuel', aliases: ['1sam', '1sa', '1s', 'i samuel', 'i sam'] },
  { number: 10, name: '2 Samuel', aliases: ['2sam', '2sa', '2s', 'ii samuel', 'ii sam'] },
  { number: 11, name: '1 Kings', aliases: ['1kgs', '1ki', '1k', '1 ari', '1ari', 'i kings'] },
  { number: 12, name: '2 Kings', aliases: ['2kgs', '2ki', '2k', '2 ari', '2ari', 'ii kings'] },
  { number: 13, name: '1 Chronicles', aliases: ['1chr', '1ch', '1cron', '1 cronicas', '1cronicas'] },
  { number: 14, name: '2 Chronicles', aliases: ['2chr', '2ch', '2cron', '2 cronicas', '2cronicas'] },
  { number: 15, name: 'Ezra', aliases: ['ezr', 'ez', 'esdras'] },
  { number: 16, name: 'Nehemiah', aliases: ['neh', 'ne', 'nehemias'] },
  { number: 17, name: 'Esther', aliases: ['esth', 'est', 'es', 'ester'] },
  { number: 18, name: 'Job', aliases: ['jb'] },
  { number: 19, name: 'Psalms', aliases: ['psalm', 'ps', 'psa', 'psm', 'pss', 'salmo', 'dagiti salmo'] },
  { number: 20, name: 'Proverbs', aliases: ['prov', 'pro', 'prv', 'pr', 'proverbio', 'dagiti proverbio'] },
  { number: 21, name: 'Ecclesiastes', aliases: ['eccl', 'ecc', 'ec', 'qoh', 'eclesiastes'] },
  { number: 22, name: 'Song of Solomon', aliases: ['song', 'sos', 'so', 'cant', 'canticles', 'kanta'] },
  { number: 23, name: 'Isaiah', aliases: ['isa', 'is', 'isaias'] },
  { number: 24, name: 'Jeremiah', aliases: ['jer', 'je', 'jr', 'jeremias'] },
  { number: 25, name: 'Lamentations', aliases: ['lam', 'la', 'dung-aw'] },
  { number: 26, name: 'Ezekiel', aliases: ['ezek', 'eze', 'ezk', 'ezekiel'] },
  { number: 27, name: 'Daniel', aliases: ['dan', 'da', 'dn'] },
  { number: 28, name: 'Hosea', aliases: ['hos', 'ho', 'oseas'] },
  { number: 29, name: 'Joel', aliases: ['jl'] },
  { number: 30, name: 'Amos', aliases: ['am'] },
  { number: 31, name: 'Obadiah', aliases: ['obad', 'ob', 'abdias'] },
  { number: 32, name: 'Jonah', aliases: ['jon', 'jnh', 'jonas'] },
  { number: 33, name: 'Micah', aliases: ['mic', 'mc', 'mikias'] },
  { number: 34, name: 'Nahum', aliases: ['nah', 'na'] },
  { number: 35, name: 'Habakkuk', aliases: ['hab', 'hb', 'habacuc'] },
  { number: 36, name: 'Zephaniah', aliases: ['zeph', 'zep', 'zp', 'sofonias'] },
  { number: 37, name: 'Haggai', aliases: ['hag', 'hg', 'hageo'] },
  { number: 38, name: 'Zechariah', aliases: ['zech', 'zec', 'zc', 'zacarias'] },
  { number: 39, name: 'Malachi', aliases: ['mal', 'ml', 'malakias'] },
  { number: 40, name: 'Matthew', aliases: ['matt', 'mat', 'mt', 'mateo'] },
  { number: 41, name: 'Mark', aliases: ['mrk', 'mar', 'mk', 'mr', 'marcos'] },
  { number: 42, name: 'Luke', aliases: ['luk', 'lk', 'lu', 'lucas'] },
  { number: 43, name: 'John', aliases: ['jhn', 'jn', 'joh', 'juan'] },
  { number: 44, name: 'Acts', aliases: ['act', 'ac', 'gawa', 'dagiti aramid'] },
  { number: 45, name: 'Romans', aliases: ['rom', 'ro', 'rm', 'roma'] },
  { number: 46, name: '1 Corinthians', aliases: ['1cor', '1co', '1 cor', '1 corinto', '1corinto'] },
  { number: 47, name: '2 Corinthians', aliases: ['2cor', '2co', '2 cor', '2 corinto', '2corinto'] },
  { number: 48, name: 'Galatians', aliases: ['gal', 'ga', 'galacia'] },
  { number: 49, name: 'Ephesians', aliases: ['eph', 'ep', 'efeso'] },
  { number: 50, name: 'Philippians', aliases: ['phil', 'php', 'pp', 'filipos'] },
  { number: 51, name: 'Colossians', aliases: ['col', 'co', 'colosas'] },
  { number: 52, name: '1 Thessalonians', aliases: ['1thess', '1thes', '1th', '1 tesalonica'] },
  { number: 53, name: '2 Thessalonians', aliases: ['2thess', '2thes', '2th', '2 tesalonica'] },
  { number: 54, name: '1 Timothy', aliases: ['1tim', '1ti', '1tm', '1 timoteo', '1timoteo'] },
  { number: 55, name: '2 Timothy', aliases: ['2tim', '2ti', '2tm', '2 timoteo', '2timoteo'] },
  { number: 56, name: 'Titus', aliases: ['tit', 'ti', 'tito'] },
  { number: 57, name: 'Philemon', aliases: ['phlm', 'phm', 'pm', 'filemon'] },
  { number: 58, name: 'Hebrews', aliases: ['heb', 'he', 'hebreo'] },
  { number: 59, name: 'James', aliases: ['jas', 'jm', 'santiago'] },
  { number: 60, name: '1 Peter', aliases: ['1pet', '1pe', '1pt', '1 pedro', '1pedro'] },
  { number: 61, name: '2 Peter', aliases: ['2pet', '2pe', '2pt', '2 pedro', '2pedro'] },
  { number: 62, name: '1 John', aliases: ['1jn', '1jhn', '1jo', '1 juan', '1juan'] },
  { number: 63, name: '2 John', aliases: ['2jn', '2jhn', '2jo', '2 juan', '2juan'] },
  { number: 64, name: '3 John', aliases: ['3jn', '3jhn', '3jo', '3 juan', '3juan'] },
  { number: 65, name: 'Jude', aliases: ['jud', 'jd', 'judas'] },
  { number: 66, name: 'Revelation', aliases: ['rev', 're', 'rv', 'apoc', 'paltiing', 'apocalipsis'] }
]

const ALIAS_MAP = new Map<string, string>()
const NUMBER_TO_BOOK = new Map<number, string>()

for (const entry of BIBLE_BOOKS) {
  NUMBER_TO_BOOK.set(entry.number, entry.name)
  const normName = normalizeAlias(entry.name)
  ALIAS_MAP.set(normName, entry.name)
  ALIAS_MAP.set(normName.replace(/\s+/g, ''), entry.name)
  for (const alias of entry.aliases) {
    const norm = normalizeAlias(alias)
    ALIAS_MAP.set(norm, entry.name)
    ALIAS_MAP.set(norm.replace(/\s+/g, ''), entry.name)
  }
}

function normalizeAlias(input: string): string {
  return input
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function resolveBibleBookName(input: string): string | null {
  const norm = normalizeAlias(input)
  if (!norm) return null
  return ALIAS_MAP.get(norm) ?? ALIAS_MAP.get(norm.replace(/\s+/g, '')) ?? null
}

export function getBibleBookByNumber(bookNumber: number): string | null {
  return NUMBER_TO_BOOK.get(bookNumber) ?? null
}

export interface ParsedBibleReference {
  book: string
  chapter: number
  startVerse?: number
  endVerse?: number
}

/**
 * Parses Bible references such as:
 *   - "jn 3:16"
 *   - "John 3:16-18"
 *   - "1 cor 13:4-7"
 *   - "ps 23"
 *   - "juan 3:16-18" (Ilokano)
 *   - "salmo 23" (Ilokano)
 * Returns null for invalid or reversed references.
 */
export function parseBibleReference(input: string): ParsedBibleReference | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const match = trimmed.match(
    /^((?:[1-3iI]{1,3}\s+)?[a-zA-Z][a-zA-Z.\s-]*?)\s*(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-–—]\s*(\d+))?)?$/
  )
  if (!match) return null

  const rawBook = match[1]!.trim()
  const chapter = Number.parseInt(match[2]!, 10)
  const startVerse = match[3] ? Number.parseInt(match[3], 10) : undefined
  const endVerse = match[4] ? Number.parseInt(match[4], 10) : undefined

  const book = resolveBibleBookName(rawBook)
  if (!book) return null
  if (!Number.isFinite(chapter) || chapter <= 0) return null
  if (startVerse !== undefined && (!Number.isFinite(startVerse) || startVerse <= 0)) return null
  if (endVerse !== undefined) {
    if (startVerse === undefined || !Number.isFinite(endVerse) || endVerse < startVerse) {
      return null
    }
  }

  return { book, chapter, startVerse, endVerse }
}

export function formatBibleReference(
  book: string,
  chapter: number,
  startVerse?: number,
  endVerse?: number
): string {
  if (startVerse === undefined) return `${book} ${chapter}`
  if (endVerse === undefined || endVerse === startVerse) return `${book} ${chapter}:${startVerse}`
  return `${book} ${chapter}:${startVerse}-${endVerse}`
}

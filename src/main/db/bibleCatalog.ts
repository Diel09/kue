import type { BibleCatalogEntry, BibleImportResult } from '@shared/schemas'
import { parseBibleJson, parseBibleXml } from './bibleLoader'
import type { BibleRepository } from './bibleRepository'

const RAW_BIBLE_CATALOG: Array<Omit<BibleCatalogEntry, 'installed'>> = [
  {
    code: 'ILO',
    name: 'Ilokano Bible (1973)',
    language: 'ilo',
    format: 'beblia-xml',
    sourceUrl:
      'https://raw.githubusercontent.com/Beblia/Holy-Bible-XML-Format/master/Ilokano1973Bible.xml',
    licenseInfo: 'Beblia Holy Bible XML Archive',
    description: 'Ilokano 1973 translation (traditional Ilokano scripture lineage).'
  },
  {
    code: 'WEB',
    name: 'World English Bible',
    language: 'en',
    format: 'beblia-xml',
    sourceUrl:
      'https://raw.githubusercontent.com/Beblia/Holy-Bible-XML-Format/master/EnglishWorldEnglishBible.xml',
    licenseInfo: 'Public Domain',
    description: 'Modern readable public-domain English translation.'
  },
  {
    code: 'ASV',
    name: 'American Standard Version (1901)',
    language: 'en',
    format: 'beblia-xml',
    sourceUrl:
      'https://raw.githubusercontent.com/Beblia/Holy-Bible-XML-Format/master/EnglishASVBible.xml',
    licenseInfo: 'Public Domain',
    description: 'Classic literal public-domain English translation.'
  }
]

export function listBibleCatalog(bibleRepo: BibleRepository): BibleCatalogEntry[] {
  const installedCodes = new Set(bibleRepo.listTranslations().map((t) => t.code.toUpperCase()))
  return RAW_BIBLE_CATALOG.map((entry) => ({
    ...entry,
    installed: installedCodes.has(entry.code.toUpperCase())
  }))
}

export async function downloadBibleTranslation(
  bibleRepo: BibleRepository,
  code: string
): Promise<BibleImportResult> {
  const entry = RAW_BIBLE_CATALOG.find((e) => e.code.toUpperCase() === code.trim().toUpperCase())
  if (!entry) {
    return {
      ok: false,
      inserted: 0,
      skipped: false,
      error: `Translation "${code}" is not in the download catalog.`
    }
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 30_000)
    const response = await fetch(entry.sourceUrl, { signal: controller.signal })
    clearTimeout(timeout)

    if (!response.ok) {
      return {
        ok: false,
        code: entry.code,
        name: entry.name,
        inserted: 0,
        skipped: false,
        error: `Download failed (HTTP ${response.status}). Check your internet connection or import a local file.`
      }
    }

    const rawText = await response.text()
    const parsed =
      entry.format === 'beblia-xml'
        ? parseBibleXml(rawText, {
            code: entry.code,
            name: entry.name,
            language: entry.language,
            licenseInfo: entry.licenseInfo
          })
        : parseBibleJson(rawText, {
            code: entry.code,
            name: entry.name,
            language: entry.language,
            licenseInfo: entry.licenseInfo
          })

    const result = bibleRepo.importTranslation(parsed, { replace: true })
    return {
      ok: true,
      code: entry.code,
      name: entry.name,
      inserted: result.inserted,
      skipped: result.skipped
    }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Download timed out after 30 seconds.'
          : err.message
        : 'Unknown download error.'
    return {
      ok: false,
      code: entry.code,
      name: entry.name,
      inserted: 0,
      skipped: false,
      error: `Could not download ${entry.code}: ${message}`
    }
  }
}

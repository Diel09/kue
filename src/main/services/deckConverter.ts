import { execFile } from 'child_process'
import { randomUUID } from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'fs'
import { extname, join, resolve } from 'path'
import { promisify } from 'util'
import type { Deck } from '@shared/schemas'
import type { DeckRepository } from '../db/deckRepository'
import { resolveSafeMediaPath } from './mediaManager'

const execFileAsync = promisify(execFile)

export type PptxConverterType = 'powerpoint-com' | 'libreoffice' | null

export interface PptxConversionResult {
  ok: boolean
  mode?: 'slides-ready' | 'pdf-ready'
  slideCount?: number
  pdfPath?: string
  code?: 'PPTX_CONVERTER_MISSING' | 'CONVERSION_FAILED'
  message?: string
}

const SLIDE_MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
}

export function formatSlideFileName(index: number, ext: string): string {
  const normalizedExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`
  return `slide-${String(index).padStart(3, '0')}${normalizedExt}`
}

export class DeckConverter {
  readonly decksRoot: string

  constructor(
    userDataPath: string,
    private readonly deckRepo: DeckRepository,
    private readonly converterOverride?: {
      detect?: () => Promise<PptxConverterType>
      runPowerPointCom?: (pptxPath: string, outDir: string) => Promise<void>
      runLibreOffice?: (pptxPath: string, outDir: string) => Promise<string>
    }
  ) {
    this.decksRoot = resolve(userDataPath, 'decks')
    mkdirSync(this.decksRoot, { recursive: true })
  }

  getDeckDir(deckId: string): string {
    return resolveSafeMediaPath(this.decksRoot, deckId)
  }

  createDeckDir(deckId: string = randomUUID()): { deckId: string; absDir: string } {
    const absDir = this.getDeckDir(deckId)
    mkdirSync(absDir, { recursive: true })
    return { deckId, absDir }
  }

  saveSlideDataUrl(deckId: string, index: number, dataUrl: string): string {
    const match = /^data:(image\/(?:webp|png|jpeg));base64,(.+)$/.exec(dataUrl)
    if (!match) {
      throw new Error('Invalid slide image data URL.')
    }
    const mime = match[1]!
    const ext = mime === 'image/png' ? '.png' : mime === 'image/jpeg' ? '.jpg' : '.webp'
    const buf = Buffer.from(match[2]!, 'base64')
    return this.saveSlideBuffer(deckId, index, buf, ext)
  }

  saveSlideBuffer(deckId: string, index: number, buffer: Buffer, ext: string): string {
    const safeExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`
    if (!SLIDE_MIME_BY_EXT[safeExt]) {
      throw new Error(`Unsupported slide image extension: ${safeExt}`)
    }
    const relPath = join(deckId, formatSlideFileName(index, safeExt))
    const absPath = resolveSafeMediaPath(this.decksRoot, relPath)
    mkdirSync(resolve(this.decksRoot, deckId), { recursive: true })
    writeFileSync(absPath, buffer)
    return relPath
  }

  listDeckSlideFiles(deckId: string): Array<{ index: number; ext: string; absPath: string }> {
    let dir: string
    try {
      dir = this.getDeckDir(deckId)
    } catch {
      return []
    }
    if (!existsSync(dir)) return []

    const entries = readdirSync(dir)
    const slides: Array<{ index: number; ext: string; absPath: string }> = []
    for (const file of entries) {
      const m = /^slide-(\d+)\.(webp|png|jpg|jpeg)$/i.exec(file)
      if (!m) continue
      const index = Number.parseInt(m[1]!, 10)
      const ext = `.${m[2]!.toLowerCase()}`
      slides.push({ index, ext, absPath: resolveSafeMediaPath(this.decksRoot, join(deckId, file)) })
    }
    return slides.sort((a, b) => a.index - b.index)
  }

  resolveSlideFile(
    deckId: string,
    index: number
  ): { absPath: string; mimeType: string; ext: string } | null {
    if (!Number.isInteger(index) || index < 0) return null
    const deck = this.deckRepo.getById(deckId)
    if (!deck) return null

    for (const ext of ['.webp', '.png', '.jpg', '.jpeg']) {
      try {
        const relPath = join(deck.slidesDir, formatSlideFileName(index, ext))
        const absPath = resolveSafeMediaPath(this.decksRoot, relPath)
        if (existsSync(absPath)) {
          return {
            absPath,
            mimeType: SLIDE_MIME_BY_EXT[ext] ?? 'image/png',
            ext
          }
        }
      } catch {
        return null
      }
    }
    return null
  }

  finalizeDeck(
    deckId: string,
    sourceType: 'pdf' | 'pptx',
    name: string,
    slideCount: number
  ): Deck {
    return this.deckRepo.create({
      id: deckId,
      sourceType,
      name,
      slideCount,
      slidesDir: deckId
    })
  }

  deleteDeck(id: string): boolean {
    const deleted = this.deckRepo.delete(id)
    if (!deleted) return false
    this.deleteDeckFiles(deleted.slidesDir)
    return true
  }

  deleteDeckFiles(slidesDir: string): void {
    try {
      const absDir = resolveSafeMediaPath(this.decksRoot, slidesDir)
      if (existsSync(absDir)) {
        rmSync(absDir, { recursive: true, force: true })
      }
    } catch {
      // ignore cleanup failures
    }
  }

  async detectPptxConverter(): Promise<PptxConverterType> {
    if (this.converterOverride?.detect) {
      return this.converterOverride.detect()
    }

    if (process.platform === 'win32') {
      try {
        const { stdout } = await execFileAsync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            "if ((Test-Path 'HKLM:\\SOFTWARE\\Classes\\PowerPoint.Application') -or (Test-Path 'HKCU:\\SOFTWARE\\Classes\\PowerPoint.Application')) { 'OK' }"
          ],
          { timeout: 5000 }
        )
        if (stdout.trim() === 'OK') {
          return 'powerpoint-com'
        }
      } catch {
        // Fall through to LibreOffice check
      }
    }

    try {
      await execFileAsync('soffice', ['--version'], { timeout: 5000 })
      return 'libreoffice'
    } catch {
      return null
    }
  }

  async convertPptx(pptxPath: string, deckId: string): Promise<PptxConversionResult> {
    const converter = await this.detectPptxConverter()
    if (!converter) {
      return {
        ok: false,
        code: 'PPTX_CONVERTER_MISSING',
        message:
          'Install LibreOffice or Microsoft PowerPoint to import .pptx files, or export your slides as PDF.'
      }
    }

    const { absDir } = this.createDeckDir(deckId)

    try {
      if (converter === 'powerpoint-com') {
        const tempExportDir = join(absDir, '_ppt_export')
        mkdirSync(tempExportDir, { recursive: true })
        try {
          if (this.converterOverride?.runPowerPointCom) {
            await this.converterOverride.runPowerPointCom(pptxPath, tempExportDir)
          } else {
            await this.exportViaPowerPointCom(pptxPath, tempExportDir)
          }

          const exported = readdirSync(tempExportDir)
            .filter((f) => /\.(png|jpg|jpeg)$/i.test(f))
            .sort((a, b) => {
              const numA = Number.parseInt(/(\d+)/.exec(a)?.[1] ?? '0', 10)
              const numB = Number.parseInt(/(\d+)/.exec(b)?.[1] ?? '0', 10)
              return numA - numB
            })

          if (exported.length === 0) {
            throw new Error('PowerPoint exported zero slides.')
          }

          exported.forEach((fileName, idx) => {
            const ext = extname(fileName).toLowerCase() === '.png' ? '.png' : '.jpg'
            const src = join(tempExportDir, fileName)
            const dst = resolveSafeMediaPath(
              this.decksRoot,
              join(deckId, formatSlideFileName(idx, ext))
            )
            renameSync(src, dst)
          })

          return {
            ok: true,
            mode: 'slides-ready',
            slideCount: exported.length
          }
        } finally {
          rmSync(tempExportDir, { recursive: true, force: true })
        }
      }

      // LibreOffice headless conversion to PDF -> renderer rasterizes with pdfjs-dist
      const pdfOutDir = join(absDir, '_lo_pdf')
      mkdirSync(pdfOutDir, { recursive: true })
      const pdfPath = this.converterOverride?.runLibreOffice
        ? await this.converterOverride.runLibreOffice(pptxPath, pdfOutDir)
        : await this.exportViaLibreOffice(pptxPath, pdfOutDir)

      return {
        ok: true,
        mode: 'pdf-ready',
        pdfPath
      }
    } catch (err) {
      this.deleteDeckFiles(deckId)
      return {
        ok: false,
        code: 'CONVERSION_FAILED',
        message: err instanceof Error ? err.message : 'Failed to convert presentation.'
      }
    }
  }

  private async exportViaPowerPointCom(pptxPath: string, outDir: string): Promise<void> {
    const script = `
$ErrorActionPreference = 'Stop'
$inputPath = $env:CS_PPTX_INPUT
$outputDir = $env:CS_PPTX_OUTPUT
$ppt = $null
$pres = $null
try {
  $ppt = New-Object -ComObject PowerPoint.Application
  $pres = $ppt.Presentations.Open($inputPath, $true, $false, $false)
  # 18 = ppSaveAsPNG
  $pres.SaveAs($outputDir, 18)
} finally {
  if ($pres -ne $null) { $pres.Close() | Out-Null; [System.Runtime.Interopservices.Marshal]::ReleaseComObject($pres) | Out-Null }
  if ($ppt -ne $null) { $ppt.Quit() | Out-Null; [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`.trim()

    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        env: {
          ...process.env,
          CS_PPTX_INPUT: pptxPath,
          CS_PPTX_OUTPUT: outDir
        },
        timeout: 120_000
      }
    )
  }

  private async exportViaLibreOffice(pptxPath: string, outDir: string): Promise<string> {
    await execFileAsync(
      'soffice',
      ['--headless', '--convert-to', 'pdf', '--outdir', outDir, pptxPath],
      { timeout: 120_000 }
    )
    const pdfFile = readdirSync(outDir).find((f) => f.toLowerCase().endsWith('.pdf'))
    if (!pdfFile) {
      throw new Error('LibreOffice did not produce a PDF output file.')
    }
    return join(outDir, pdfFile)
  }
}

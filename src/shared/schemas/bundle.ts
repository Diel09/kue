import { z } from 'zod'
import { DeckSchema, MediaAssetSchema, ScheduleItemSchema, ScheduleSchema, SongArrangementSchema, SongSchema, SongSectionSchema, ThemeSchema } from './entities'

export const DeckImportErrorCodeSchema = z.enum([
  'PPTX_CONVERTER_MISSING',
  'CONVERSION_FAILED',
  'CANCELLED'
])
export type DeckImportErrorCode = z.infer<typeof DeckImportErrorCodeSchema>

export const DeckImportInitResultSchema = z.object({
  ok: z.boolean(),
  mode: z.enum(['pdf', 'pptx-ready', 'pptx-pdf']).optional(),
  deckId: z.string().optional(),
  name: z.string().optional(),
  sourceType: z.enum(['pdf', 'pptx']).optional(),
  /** Relative or absolute path for renderer to read PDF bytes (only for pdf / pptx-pdf). */
  pdfBase64: z.string().optional(),
  deck: DeckSchema.optional(),
  code: DeckImportErrorCodeSchema.optional(),
  message: z.string().optional()
})
export type DeckImportInitResult = z.infer<typeof DeckImportInitResultSchema>

export const DeckImportResultSchema = z.object({
  ok: z.boolean(),
  deck: DeckSchema.optional(),
  code: DeckImportErrorCodeSchema.optional(),
  message: z.string().optional()
})
export type DeckImportResult = z.infer<typeof DeckImportResultSchema>

export const BundleFileEntrySchema = z.object({
  sha256: z.string().length(64),
  sizeBytes: z.number().int().min(0),
  kind: z.enum(['media', 'deck']),
  ext: z.string()
})
export type BundleFileEntry = z.infer<typeof BundleFileEntrySchema>

export const BundleManifestSchema = z.object({
  schemaVersion: z.literal(1),
  appVersion: z.string(),
  exportedAt: z.number().int(),
  scheduleName: z.string(),
  files: z.record(z.string(), BundleFileEntrySchema)
})
export type BundleManifest = z.infer<typeof BundleManifestSchema>

export const BundleSchedulePayloadSchema = z.object({
  schedule: ScheduleSchema,
  items: z.array(ScheduleItemSchema)
})
export type BundleSchedulePayload = z.infer<typeof BundleSchedulePayloadSchema>

export const BundleSongEntrySchema = z.object({
  song: SongSchema,
  sections: z.array(SongSectionSchema),
  arrangements: z.array(SongArrangementSchema)
})
export type BundleSongEntry = z.infer<typeof BundleSongEntrySchema>

export const BundleMediaEntrySchema = z.object({
  asset: MediaAssetSchema,
  sha256: z.string().length(64),
  archivePath: z.string()
})
export type BundleMediaEntry = z.infer<typeof BundleMediaEntrySchema>

export const BundleDeckEntrySchema = z.object({
  deck: DeckSchema,
  slides: z.array(
    z.object({
      index: z.number().int().min(0),
      sha256: z.string().length(64),
      ext: z.string(),
      archivePath: z.string()
    })
  )
})
export type BundleDeckEntry = z.infer<typeof BundleDeckEntrySchema>

export const BundleAssetsPayloadSchema = z.object({
  themes: z.array(ThemeSchema),
  songs: z.array(BundleSongEntrySchema),
  media: z.array(BundleMediaEntrySchema),
  decks: z.array(BundleDeckEntrySchema)
})
export type BundleAssetsPayload = z.infer<typeof BundleAssetsPayloadSchema>

export const BundleExportResultSchema = z.object({
  ok: z.boolean(),
  outputPath: z.string().optional(),
  canceled: z.boolean().default(false),
  error: z.string().optional()
})
export type BundleExportResult = z.infer<typeof BundleExportResultSchema>

export const BundleImportResultSchema = z.object({
  ok: z.boolean(),
  canceled: z.boolean().default(false),
  scheduleId: z.string().optional(),
  scheduleName: z.string().optional(),
  songsImported: z.number().int().min(0).default(0),
  songsReused: z.number().int().min(0).default(0),
  themesImported: z.number().int().min(0).default(0),
  mediaImported: z.number().int().min(0).default(0),
  mediaReused: z.number().int().min(0).default(0),
  decksImported: z.number().int().min(0).default(0),
  decksReused: z.number().int().min(0).default(0),
  error: z.string().optional()
})
export type BundleImportResult = z.infer<typeof BundleImportResultSchema>

export const RecoveryInfoSchema = z.object({
  hasRecovery: z.boolean(),
  uncleanExit: z.boolean(),
  updatedAt: z.number().int().nullable(),
  liveTitle: z.string(),
  slideIndex: z.number().int().min(0),
  slideCount: z.number().int().min(0)
})
export type RecoveryInfo = z.infer<typeof RecoveryInfoSchema>

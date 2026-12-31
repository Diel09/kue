import { z } from 'zod'
import { ContentItemTypeSchema, RemoteRoleSchema, RenderedSlideSchema } from './common'

export const ThemeConfigSchema = z.object({
  fontFamily: z.string().default('Inter, system-ui, sans-serif'),
  fontSizePx: z.number().int().min(12).max(200).default(56),
  fontWeight: z.number().int().min(100).max(900).default(700),
  textColor: z.string().default('#ffffff'),
  textAlign: z.enum(['left', 'center', 'right']).default('center'),
  verticalAlign: z.enum(['top', 'center', 'bottom']).default('center'),
  marginPx: z.number().int().min(0).max(240).default(64),
  lineHeight: z.number().min(0.8).max(2.5).default(1.25),
  textShadow: z.boolean().default(true),
  strokeWidthPx: z.number().min(0).max(12).default(0),
  strokeColor: z.string().default('#000000'),
  backgroundColor: z.string().default('#000000'),
  backgroundMediaId: z.string().nullable().default(null),
  showFooter: z.boolean().default(false)
})
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>

export const DEFAULT_THEME_CONFIG: ThemeConfig = ThemeConfigSchema.parse({})

export function createDefaultTheme(now: number = Date.now()): Theme {
  return {
    id: 'default',
    name: 'Classic Dark',
    config: DEFAULT_THEME_CONFIG,
    isDefault: true,
    createdAt: now,
    updatedAt: now
  }
}

export const ThemeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  config: ThemeConfigSchema,
  isDefault: z.boolean().default(false),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
})
export type Theme = z.infer<typeof ThemeSchema>

export const SongSectionSchema = z.object({
  id: z.string().min(1),
  songId: z.string().min(1),
  label: z.string().min(1),
  content: z.string(),
  sortOrder: z.number().int().min(0)
})
export type SongSection = z.infer<typeof SongSectionSchema>

export const SongArrangementSchema = z.object({
  id: z.string().min(1),
  songId: z.string().min(1),
  name: z.string().min(1),
  sectionOrder: z.array(z.string())
})
export type SongArrangement = z.infer<typeof SongArrangementSchema>

export const SongSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  author: z.string().default(''),
  ccliNumber: z.string().default(''),
  defaultKey: z.string().default(''),
  bpm: z.number().int().positive().nullable().default(null),
  copyright: z.string().default(''),
  notes: z.string().default(''),
  defaultThemeId: z.string().nullable().default(null),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
})
export type Song = z.infer<typeof SongSchema>

export const MediaAssetSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['image', 'video']),
  name: z.string().min(1),
  filePath: z.string().min(1),
  thumbnailPath: z.string().nullable().default(null),
  durationSec: z.number().nullable().default(null),
  width: z.number().int().nullable().default(null),
  height: z.number().int().nullable().default(null),
  fileSizeBytes: z.number().int().nullable().default(null),
  createdAt: z.number().int()
})
export type MediaAsset = z.infer<typeof MediaAssetSchema>

export const DeckSchema = z.object({
  id: z.string().min(1),
  sourceType: z.enum(['pdf', 'pptx']),
  name: z.string().min(1),
  slideCount: z.number().int().min(0),
  slidesDir: z.string().min(1),
  createdAt: z.number().int()
})
export type Deck = z.infer<typeof DeckSchema>

export const ScheduleItemSchema = z.object({
  id: z.string().min(1),
  scheduleId: z.string().min(1),
  itemType: ContentItemTypeSchema,
  refId: z.string().nullable().default(null),
  payloadJson: z.string().nullable().default(null),
  titleOverride: z.string().nullable().default(null),
  themeOverrideId: z.string().nullable().default(null),
  speakerNotes: z.string().default(''),
  sortOrder: z.number().int().min(0)
})
export type ScheduleItem = z.infer<typeof ScheduleItemSchema>

export const ScheduleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  serviceDate: z.string().nullable().default(null),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
})
export type Schedule = z.infer<typeof ScheduleSchema>

export const ScheduleItemPayloadSchema = z.object({
  slides: z.array(RenderedSlideSchema).optional(),
  speakerNotes: z.string().optional(),
  arrangementId: z.string().nullable().optional(),
  translationCode: z.string().optional(),
  reference: z.string().optional()
})
export type ScheduleItemPayload = z.infer<typeof ScheduleItemPayloadSchema>

export const SongWithDetailsSchema = z.object({
  song: SongSchema,
  sections: z.array(SongSectionSchema),
  arrangements: z.array(SongArrangementSchema)
})
export type SongWithDetails = z.infer<typeof SongWithDetailsSchema>

export const SongSearchResultSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  author: z.string().default(''),
  ccliNumber: z.string().default(''),
  defaultKey: z.string().default(''),
  snippet: z.string().default(''),
  updatedAt: z.number().int()
})
export type SongSearchResult = z.infer<typeof SongSearchResultSchema>

export const SaveSongSectionInputSchema = z.object({
  id: z.string().min(1).optional(),
  label: z.string().min(1),
  content: z.string(),
  sortOrder: z.number().int().min(0).optional()
})
export type SaveSongSectionInput = z.infer<typeof SaveSongSectionInputSchema>

export const SaveSongArrangementInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  sectionOrder: z.array(z.string())
})
export type SaveSongArrangementInput = z.infer<typeof SaveSongArrangementInputSchema>

export const SaveSongInputSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().min(1),
  author: z.string().default(''),
  ccliNumber: z.string().default(''),
  defaultKey: z.string().default(''),
  bpm: z.number().int().positive().nullable().default(null),
  copyright: z.string().default(''),
  notes: z.string().default(''),
  defaultThemeId: z.string().nullable().default(null),
  sections: z.array(SaveSongSectionInputSchema).default([]),
  arrangements: z.array(SaveSongArrangementInputSchema).default([])
})
export type SaveSongInput = z.infer<typeof SaveSongInputSchema>

export const SongImportResultSchema = z.object({
  imported: z.number().int().min(0),
  skipped: z.number().int().min(0),
  errors: z.array(z.string())
})
export type SongImportResult = z.infer<typeof SongImportResultSchema>

export const BibleTranslationSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  language: z.string().default('en'),
  licenseInfo: z.string().default(''),
  isDefault: z.boolean().default(false),
  verseCount: z.number().int().min(0).optional()
})
export type BibleTranslation = z.infer<typeof BibleTranslationSchema>

export const BibleCatalogEntrySchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  language: z.string(),
  format: z.enum(['json', 'thiagobodruk-json', 'beblia-xml']),
  sourceUrl: z.string().url(),
  licenseInfo: z.string(),
  description: z.string().default(''),
  installed: z.boolean().default(false)
})
export type BibleCatalogEntry = z.infer<typeof BibleCatalogEntrySchema>

export const BibleVerseSchema = z.object({
  id: z.number().int(),
  translationId: z.string().min(1),
  book: z.string().min(1),
  chapter: z.number().int().positive(),
  verse: z.number().int().positive(),
  text: z.string()
})
export type BibleVerse = z.infer<typeof BibleVerseSchema>

export const BibleLookupResultSchema = z.object({
  translation: BibleTranslationSchema,
  reference: z.string(),
  verses: z.array(BibleVerseSchema)
})
export type BibleLookupResult = z.infer<typeof BibleLookupResultSchema>

export const BibleSearchResultSchema = z.object({
  verseId: z.number().int(),
  translationCode: z.string(),
  reference: z.string(),
  book: z.string(),
  chapter: z.number().int().positive(),
  verse: z.number().int().positive(),
  text: z.string(),
  snippet: z.string().default('')
})
export type BibleSearchResult = z.infer<typeof BibleSearchResultSchema>

export const BibleImportResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  name: z.string().optional(),
  inserted: z.number().int().min(0).default(0),
  skipped: z.boolean().default(false),
  error: z.string().optional()
})
export type BibleImportResult = z.infer<typeof BibleImportResultSchema>

export const ScheduleWithItemsSchema = z.object({
  schedule: ScheduleSchema,
  items: z.array(ScheduleItemSchema)
})
export type ScheduleWithItems = z.infer<typeof ScheduleWithItemsSchema>

export const DisplayAssignmentSchema = z.object({
  audienceDisplayId: z.number().int().nullable(),
  stageDisplayId: z.number().int().nullable()
})
export type DisplayAssignment = z.infer<typeof DisplayAssignmentSchema>

export const DisplayInfoSchema = z.object({
  id: z.number().int(),
  label: z.string(),
  bounds: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number()
  }),
  isPrimary: z.boolean(),
  scaleFactor: z.number()
})
export type DisplayInfo = z.infer<typeof DisplayInfoSchema>

export const ConnectedDeviceSchema = z.object({
  id: z.string().min(1),
  deviceLabel: z.string().min(1),
  role: RemoteRoleSchema,
  lastIp: z.string().nullable(),
  lastSeenAt: z.number().int(),
  online: z.boolean()
})
export type ConnectedDevice = z.infer<typeof ConnectedDeviceSchema>

export const NetworkInterfaceInfoSchema = z.object({
  name: z.string(),
  address: z.string()
})
export type NetworkInterfaceInfo = z.infer<typeof NetworkInterfaceInfoSchema>

export const RemoteServerConfigSchema = z.object({
  port: z.number().int().min(1024).max(65535).default(4820),
  bindAddress: z.string().min(1).default('0.0.0.0')
})
export type RemoteServerConfig = z.infer<typeof RemoteServerConfigSchema>

export const RemoteServerInfoSchema = z.object({
  running: z.boolean(),
  urls: z.array(z.string()),
  port: z.number().int().positive(),
  bindAddress: z.string(),
  interfaces: z.array(NetworkInterfaceInfoSchema),
  operatorPin: z.string(),
  presenterPin: z.string(),
  qrDataUrl: z.string(),
  error: z.string().optional()
})
export type RemoteServerInfo = z.infer<typeof RemoteServerInfoSchema>

import { z } from 'zod'
import {
  AudienceAlertSchema,
  ContentItemTypeSchema,
  MediaStateSchema,
  RenderedSlideSchema,
  SafetyStateSchema,
  StageAlertSchema,
  TimerStateSchema,
  TransitionConfigSchema
} from './common'

export const LiveStateSchema = z.object({
  version: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
  operatorLock: z.boolean(),
  activeScheduleId: z.string().nullable(),

  preview: z.object({
    itemId: z.string().nullable(),
    itemType: ContentItemTypeSchema.nullable(),
    slideIndex: z.number().int().min(0),
    slides: z.array(RenderedSlideSchema),
    title: z.string()
  }),

  live: z.object({
    itemId: z.string().nullable(),
    itemType: ContentItemTypeSchema.nullable(),
    slideIndex: z.number().int().min(0),
    slides: z.array(RenderedSlideSchema),
    title: z.string(),
    speakerNotes: z.string(),
    activeThemeId: z.string(),
    backgroundMediaId: z.string().nullable(),
    transition: TransitionConfigSchema
  }),

  safety: SafetyStateSchema,
  media: MediaStateSchema,
  timer: TimerStateSchema,

  alerts: z.object({
    audience: AudienceAlertSchema.nullable(),
    stage: StageAlertSchema.nullable()
  })
})

export type LiveState = z.infer<typeof LiveStateSchema>

export const DEFAULT_THEME_ID = 'default'

export function createInitialLiveState(now: number = Date.now()): LiveState {
  return {
    version: 0,
    updatedAt: now,
    operatorLock: false,
    activeScheduleId: null,
    preview: {
      itemId: null,
      itemType: null,
      slideIndex: 0,
      slides: [],
      title: ''
    },
    live: {
      itemId: null,
      itemType: null,
      slideIndex: 0,
      slides: [],
      title: '',
      speakerNotes: '',
      activeThemeId: DEFAULT_THEME_ID,
      backgroundMediaId: null,
      transition: {
        type: 'fade',
        durationMs: 300
      }
    },
    safety: {
      clearText: false,
      blackout: false,
      logo: false,
      freeze: false
    },
    media: {
      activeAssetId: null,
      status: 'idle',
      positionSec: 0,
      durationSec: 0,
      volume: 1,
      muted: false,
      onEnd: 'stop'
    },
    timer: {
      mode: 'none',
      label: '',
      targetTimestamp: null,
      remainingSec: 0,
      running: false,
      showOnAudience: false,
      showOnStage: true
    },
    alerts: {
      audience: null,
      stage: null
    }
  }
}

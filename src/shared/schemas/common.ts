import { z } from 'zod'

export const ContentItemTypeSchema = z.enum([
  'song',
  'scripture',
  'media',
  'deck',
  'timer',
  'heading'
])
export type ContentItemType = z.infer<typeof ContentItemTypeSchema>

export const RemoteRoleSchema = z.enum(['operator', 'presenter'])
export type RemoteRole = z.infer<typeof RemoteRoleSchema>

export const RoleSchema = z.enum(['host', 'operator', 'presenter'])
export type Role = z.infer<typeof RoleSchema>

export const ErrorCodeSchema = z.enum([
  'UNAUTHORIZED',
  'FORBIDDEN_ROLE',
  'OPERATOR_LOCKED',
  'VALIDATION_ERROR',
  'NOT_FOUND'
])
export type ErrorCode = z.infer<typeof ErrorCodeSchema>

export const RenderedSlideSchema = z.object({
  id: z.string().min(1),
  label: z.string().default(''),
  text: z.string(),
  /** Optional raw ChordPro or chord-annotated text for stage confidence monitor. */
  stageText: z.string().optional(),
  imageUrl: z.string().optional(),
  notes: z.string().optional(),
  themeOverrideId: z.string().nullable().optional(),
  backgroundMediaId: z.string().nullable().optional()
})
export type RenderedSlide = z.infer<typeof RenderedSlideSchema>

export const TransitionConfigSchema = z.object({
  type: z.enum(['cut', 'fade']),
  durationMs: z.number().int().min(0).max(5000)
})
export type TransitionConfig = z.infer<typeof TransitionConfigSchema>

export const SafetyStateSchema = z.object({
  clearText: z.boolean(),
  blackout: z.boolean(),
  logo: z.boolean(),
  freeze: z.boolean()
})
export type SafetyState = z.infer<typeof SafetyStateSchema>

export const MediaStateSchema = z.object({
  activeAssetId: z.string().nullable(),
  status: z.enum(['idle', 'playing', 'paused']),
  positionSec: z.number().min(0),
  durationSec: z.number().min(0),
  volume: z.number().min(0).max(1),
  muted: z.boolean(),
  onEnd: z.enum(['stop', 'blackout', 'next'])
})
export type MediaState = z.infer<typeof MediaStateSchema>

export const TimerStateSchema = z.object({
  mode: z.enum(['none', 'duration', 'wall_clock']),
  label: z.string(),
  targetTimestamp: z.number().nullable(),
  remainingSec: z.number().min(0),
  running: z.boolean(),
  showOnAudience: z.boolean(),
  showOnStage: z.boolean()
})
export type TimerState = z.infer<typeof TimerStateSchema>

export const AudienceAlertSchema = z.object({
  text: z.string(),
  position: z.enum(['top', 'bottom']),
  expiresAt: z.number().nullable()
})
export type AudienceAlert = z.infer<typeof AudienceAlertSchema>

export const StageAlertSchema = z.object({
  text: z.string(),
  expiresAt: z.number().nullable()
})
export type StageAlert = z.infer<typeof StageAlertSchema>

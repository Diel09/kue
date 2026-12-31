import { z } from 'zod'
import {
  ContentItemTypeSchema,
  ErrorCodeSchema,
  RemoteRoleSchema,
  RenderedSlideSchema
} from './common'
import { LiveStateSchema } from './liveState'

export const WsCommandTypeSchema = z.enum([
  'live.next',
  'live.prev',
  'live.gotoSlide',
  'preview.load',
  'preview.gotoSlide',
  'live.push',
  'live.setSafety',
  'live.setTransition',
  'live.setTheme',
  'live.setBackground',
  'media.control',
  'timer.control',
  'alert.audience',
  'alert.stage',
  'alert.clear',
  'schedule.reorder',
  'schedule.addItem',
  'schedule.removeItem',
  'host.setOperatorLock',
  'host.revokeDevice',
  'host.regeneratePins',
  'host.setDisplays',
  'host.setActiveSchedule'
])
export type WsCommandType = z.infer<typeof WsCommandTypeSchema>

export const LiveNextCommandSchema = z.object({
  type: z.literal('live.next'),
  payload: z.object({}).default({})
})

export const LivePrevCommandSchema = z.object({
  type: z.literal('live.prev'),
  payload: z.object({}).default({})
})

export const LiveGotoSlideCommandSchema = z.object({
  type: z.literal('live.gotoSlide'),
  payload: z.object({
    index: z.number().int().min(0)
  })
})

export const PreviewLoadCommandSchema = z.object({
  type: z.literal('preview.load'),
  payload: z.object({
    itemId: z.string().min(1),
    itemType: ContentItemTypeSchema,
    title: z.string().default(''),
    slides: z.array(RenderedSlideSchema).default([]),
    slideIndex: z.number().int().min(0).optional(),
    speakerNotes: z.string().optional(),
    themeId: z.string().optional(),
    backgroundMediaId: z.string().nullable().optional()
  })
})

export const LivePushCommandSchema = z.object({
  type: z.literal('live.push'),
  payload: z
    .object({
      slideIndex: z.number().int().min(0).optional()
    })
    .default({})
})

export const LiveSetSafetyCommandSchema = z.object({
  type: z.literal('live.setSafety'),
  payload: z.object({
    clearText: z.boolean().optional(),
    blackout: z.boolean().optional(),
    logo: z.boolean().optional(),
    freeze: z.boolean().optional()
  })
})

export const MediaControlCommandSchema = z.object({
  type: z.literal('media.control'),
  payload: z.object({
    action: z.enum([
      'load',
      'play',
      'pause',
      'stop',
      'seek',
      'volume',
      'mute',
      'setOnEnd',
      'setDuration'
    ]),
    assetId: z.string().min(1).nullable().optional(),
    durationSec: z.number().min(0).optional(),
    onEnd: z.enum(['stop', 'blackout', 'next']).optional(),
    autoPlay: z.boolean().optional(),
    value: z.union([z.number(), z.boolean()]).optional()
  })
})

export const TimerControlCommandSchema = z.object({
  type: z.literal('timer.control'),
  payload: z.object({
    action: z.enum(['start', 'pause', 'reset', 'configure']),
    mode: z.enum(['none', 'duration', 'wall_clock']).optional(),
    label: z.string().optional(),
    durationSec: z.number().min(0).optional(),
    targetTimestamp: z.number().nullable().optional(),
    showOnAudience: z.boolean().optional(),
    showOnStage: z.boolean().optional()
  })
})

export const AlertAudienceCommandSchema = z.object({
  type: z.literal('alert.audience'),
  payload: z.object({
    text: z.string().min(1),
    position: z.enum(['top', 'bottom']).default('bottom'),
    durationSec: z.number().positive().optional()
  })
})

export const AlertStageCommandSchema = z.object({
  type: z.literal('alert.stage'),
  payload: z.object({
    text: z.string().min(1),
    durationSec: z.number().positive().optional()
  })
})

export const AlertClearCommandSchema = z.object({
  type: z.literal('alert.clear'),
  payload: z.object({
    target: z.enum(['audience', 'stage', 'all'])
  })
})

export const ScheduleReorderCommandSchema = z.object({
  type: z.literal('schedule.reorder'),
  payload: z.object({
    scheduleId: z.string().min(1),
    orderedItemIds: z.array(z.string().min(1))
  })
})

export const ScheduleAddItemCommandSchema = z.object({
  type: z.literal('schedule.addItem'),
  payload: z.object({
    scheduleId: z.string().min(1),
    itemType: ContentItemTypeSchema,
    refId: z.string().nullable().optional(),
    insertIndex: z.number().int().min(0).optional()
  })
})

export const ScheduleRemoveItemCommandSchema = z.object({
  type: z.literal('schedule.removeItem'),
  payload: z.object({
    scheduleId: z.string().min(1),
    itemId: z.string().min(1)
  })
})

export const HostSetOperatorLockCommandSchema = z.object({
  type: z.literal('host.setOperatorLock'),
  payload: z.object({
    locked: z.boolean()
  })
})

export const HostRevokeDeviceCommandSchema = z.object({
  type: z.literal('host.revokeDevice'),
  payload: z.object({
    deviceId: z.string().min(1)
  })
})

export const HostRegeneratePinsCommandSchema = z.object({
  type: z.literal('host.regeneratePins'),
  payload: z.object({
    role: RemoteRoleSchema.optional()
  })
})

export const HostSetDisplaysCommandSchema = z.object({
  type: z.literal('host.setDisplays'),
  payload: z.object({
    audienceDisplayId: z.number().int().nullable(),
    stageDisplayId: z.number().int().nullable()
  })
})

export const PreviewGotoSlideCommandSchema = z.object({
  type: z.literal('preview.gotoSlide'),
  payload: z.object({
    index: z.number().int().min(0)
  })
})

export const LiveSetTransitionCommandSchema = z.object({
  type: z.literal('live.setTransition'),
  payload: z.object({
    type: z.enum(['cut', 'fade']),
    durationMs: z.number().int().min(0).max(5000)
  })
})

export const LiveSetThemeCommandSchema = z.object({
  type: z.literal('live.setTheme'),
  payload: z.object({
    themeId: z.string().min(1)
  })
})

export const LiveSetBackgroundCommandSchema = z.object({
  type: z.literal('live.setBackground'),
  payload: z.object({
    backgroundMediaId: z.string().min(1).nullable()
  })
})

export const HostSetActiveScheduleCommandSchema = z.object({
  type: z.literal('host.setActiveSchedule'),
  payload: z.object({
    scheduleId: z.string().min(1).nullable()
  })
})

export const CommandSchema = z.discriminatedUnion('type', [
  LiveNextCommandSchema,
  LivePrevCommandSchema,
  LiveGotoSlideCommandSchema,
  PreviewLoadCommandSchema,
  PreviewGotoSlideCommandSchema,
  LivePushCommandSchema,
  LiveSetSafetyCommandSchema,
  LiveSetTransitionCommandSchema,
  LiveSetThemeCommandSchema,
  LiveSetBackgroundCommandSchema,
  MediaControlCommandSchema,
  TimerControlCommandSchema,
  AlertAudienceCommandSchema,
  AlertStageCommandSchema,
  AlertClearCommandSchema,
  ScheduleReorderCommandSchema,
  ScheduleAddItemCommandSchema,
  ScheduleRemoveItemCommandSchema,
  HostSetOperatorLockCommandSchema,
  HostRevokeDeviceCommandSchema,
  HostRegeneratePinsCommandSchema,
  HostSetDisplaysCommandSchema,
  HostSetActiveScheduleCommandSchema
])
export type HostOrClientCommand = z.infer<typeof CommandSchema>

export const WsCommandEnvelopeSchema = z.object({
  id: z.string().min(1),
  type: WsCommandTypeSchema,
  payload: z.record(z.unknown()).default({}),
  timestamp: z.number().int().min(0)
})
export type WsCommandEnvelope = z.infer<typeof WsCommandEnvelopeSchema>

export const WsEventTypeSchema = z.enum([
  'state.snapshot',
  'state.patch',
  'command.ack',
  'command.error',
  'auth.revoked',
  'devices.updated',
  'pong'
])
export type WsEventType = z.infer<typeof WsEventTypeSchema>

export const WsEventEnvelopeSchema = z.object({
  type: WsEventTypeSchema,
  version: z.number().int().min(0).optional(),
  refId: z.string().optional(),
  payload: z.unknown(),
  timestamp: z.number().int().min(0)
})
export type WsEventEnvelope = z.infer<typeof WsEventEnvelopeSchema>

export const CommandResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    version: z.number().int().min(0),
    state: LiveStateSchema.optional()
  }),
  z.object({
    ok: z.literal(false),
    code: ErrorCodeSchema,
    message: z.string()
  })
])
export type CommandResult = z.infer<typeof CommandResultSchema>

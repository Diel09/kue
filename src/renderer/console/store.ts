import { create } from 'zustand'
import {
  ScheduleItemPayloadSchema,
  type CommandResult,
  type DisplayAssignment,
  type DisplayInfo,
  type HostOrClientCommand,
  type LiveState,
  type MediaAsset,
  type RenderedSlide,
  type Schedule,
  type ScheduleItem,
  type ScheduleWithItems,
  type Theme
} from '@shared/schemas'

export function parseScheduleItemSlides(item: ScheduleItem): RenderedSlide[] {
  if (!item.payloadJson) {
    return item.titleOverride
      ? [{ id: `${item.id}-0`, label: item.itemType, text: item.titleOverride }]
      : []
  }
  try {
    const parsed = ScheduleItemPayloadSchema.safeParse(JSON.parse(item.payloadJson))
    if (parsed.success && parsed.data.slides && parsed.data.slides.length > 0) {
      return parsed.data.slides
    }
  } catch {
    // ignore malformed JSON
  }
  return item.titleOverride
    ? [{ id: `${item.id}-0`, label: item.itemType, text: item.titleOverride }]
    : []
}

interface ConsoleStoreState {
  liveState: LiveState | null
  themes: Theme[]
  displays: DisplayInfo[]
  displayAssignment: DisplayAssignment
  schedules: Schedule[]
  activeSchedule: ScheduleWithItems | null
  selectedItemId: string | null
  mediaAssets: MediaAsset[]

  hydrate: () => Promise<void>
  setLiveState: (state: LiveState) => void
  setThemes: (themes: Theme[]) => void
  setDisplays: (displays: DisplayInfo[]) => void
  setMediaAssets: (assets: MediaAsset[]) => void
  setSchedules: (schedules: Schedule[]) => Promise<void>
  selectSchedule: (scheduleId: string | null) => Promise<void>
  refreshActiveSchedule: () => Promise<void>
  setDisplayAssignment: (assignment: DisplayAssignment) => Promise<void>
  loadItemIntoPreview: (item: ScheduleItem) => Promise<void>
  dispatch: (command: HostOrClientCommand) => Promise<CommandResult>
}

export const useConsoleStore = create<ConsoleStoreState>((set, get) => ({
  liveState: null,
  themes: [],
  displays: [],
  displayAssignment: { audienceDisplayId: null, stageDisplayId: null },
  schedules: [],
  activeSchedule: null,
  selectedItemId: null,
  mediaAssets: [],

  hydrate: async () => {
    const [liveState, themes, displays, displayAssignment, schedules, mediaAssets] =
      await Promise.all([
        window.churchScreen.state.getSnapshot(),
        window.churchScreen.themes.list(),
        window.churchScreen.displays.list(),
        window.churchScreen.displays.getAssignment(),
        window.churchScreen.schedules.list(),
        window.churchScreen.media.list()
      ])

    let targetScheduleId = liveState.activeScheduleId
    if (!targetScheduleId || !schedules.some((s) => s.id === targetScheduleId)) {
      targetScheduleId = schedules[0]?.id ?? null
    }
    const activeSchedule = targetScheduleId
      ? await window.churchScreen.schedules.get(targetScheduleId)
      : null

    set({
      liveState,
      themes,
      displays,
      displayAssignment,
      schedules,
      activeSchedule,
      mediaAssets
    })
  },

  setLiveState: (liveState) => set({ liveState }),
  setThemes: (themes) => set({ themes }),
  setDisplays: (displays) => set({ displays }),
  setMediaAssets: (mediaAssets) => set({ mediaAssets }),

  setSchedules: async (schedules) => {
    const currentId = get().activeSchedule?.schedule.id ?? null
    const stillExists = currentId ? schedules.some((s) => s.id === currentId) : false
    const nextId = stillExists ? currentId : (schedules[0]?.id ?? null)
    const activeSchedule = nextId ? await window.churchScreen.schedules.get(nextId) : null
    set({ schedules, activeSchedule })
  },

  selectSchedule: async (scheduleId) => {
    const activeSchedule = scheduleId ? await window.churchScreen.schedules.get(scheduleId) : null
    set({ activeSchedule, selectedItemId: null })
    await window.churchScreen.state.dispatch({
      type: 'host.setActiveSchedule',
      payload: { scheduleId }
    })
  },

  refreshActiveSchedule: async () => {
    const id = get().activeSchedule?.schedule.id
    if (!id) return
    const activeSchedule = await window.churchScreen.schedules.get(id)
    set({ activeSchedule })
  },

  setDisplayAssignment: async (assignment) => {
    await window.churchScreen.displays.assign(assignment)
    set({ displayAssignment: assignment })
  },

  loadItemIntoPreview: async (item) => {
    set({ selectedItemId: item.id })
    const slides = parseScheduleItemSlides(item)
    await window.churchScreen.state.dispatch({
      type: 'preview.load',
      payload: {
        itemId: item.id,
        itemType: item.itemType,
        title: item.titleOverride || item.itemType,
        slides,
        slideIndex: 0,
        speakerNotes: item.speakerNotes,
        themeId: item.themeOverrideId ?? undefined
      }
    })
  },

  dispatch: async (command) => {
    return window.churchScreen.state.dispatch(command)
  }
}))

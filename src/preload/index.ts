import { contextBridge, ipcRenderer } from 'electron'
import type {
  BibleCatalogEntry,
  BibleImportResult,
  BibleLookupResult,
  BibleSearchResult,
  BibleTranslation,
  BibleVerse,
  BundleExportResult,
  BundleImportResult,
  CommandResult,
  ConnectedDevice,
  ContentItemType,
  Deck,
  DeckImportInitResult,
  DisplayAssignment,
  DisplayInfo,
  HostOrClientCommand,
  LiveState,
  MediaAsset,
  RecoveryInfo,
  RemoteRole,
  RemoteServerConfig,
  RemoteServerInfo,
  SaveSongInput,
  Schedule,
  ScheduleItem,
  ScheduleWithItems,
  SongImportResult,
  SongSearchResult,
  SongWithDetails,
  Theme,
  ThemeConfig
} from '@shared/schemas'

const IPC_CHANNELS = {
  STATE_GET_SNAPSHOT: 'state:getSnapshot',
  STATE_DISPATCH: 'state:dispatch',
  STATE_UPDATED: 'state:updated',

  DISPLAYS_LIST: 'displays:list',
  DISPLAYS_GET_ASSIGNMENT: 'displays:getAssignment',
  DISPLAYS_ASSIGN: 'displays:assign',
  DISPLAYS_OPEN_TEST: 'displays:openTestWindow',
  DISPLAYS_CLOSE_TEST: 'displays:closeTestWindow',
  DISPLAYS_CHANGED: 'displays:changed',

  THEMES_LIST: 'themes:list',
  THEMES_GET: 'themes:get',
  THEMES_SAVE: 'themes:save',
  THEMES_DELETE: 'themes:delete',
  THEMES_SET_DEFAULT: 'themes:setDefault',
  THEMES_CHANGED: 'themes:changed',

  SCHEDULES_LIST: 'schedules:list',
  SCHEDULES_GET: 'schedules:get',
  SCHEDULES_CREATE: 'schedules:create',
  SCHEDULES_UPDATE: 'schedules:update',
  SCHEDULES_DELETE: 'schedules:delete',
  SCHEDULES_ADD_ITEM: 'schedules:addItem',
  SCHEDULES_UPDATE_ITEM: 'schedules:updateItem',
  SCHEDULES_REMOVE_ITEM: 'schedules:removeItem',
  SCHEDULES_REORDER_ITEMS: 'schedules:reorderItems',
  SCHEDULES_CHANGED: 'schedules:changed',

  SONGS_LIST: 'songs:list',
  SONGS_GET: 'songs:get',
  SONGS_SEARCH: 'songs:search',
  SONGS_SAVE: 'songs:save',
  SONGS_DELETE: 'songs:delete',
  SONGS_IMPORT_FILES: 'songs:importFiles',
  SONGS_CHANGED: 'songs:changed',

  BIBLE_LIST_TRANSLATIONS: 'bible:listTranslations',
  BIBLE_SET_DEFAULT_TRANSLATION: 'bible:setDefaultTranslation',
  BIBLE_DELETE_TRANSLATION: 'bible:deleteTranslation',
  BIBLE_LOOKUP: 'bible:lookup',
  BIBLE_SEARCH: 'bible:search',
  BIBLE_LIST_BOOKS: 'bible:listBooks',
  BIBLE_GET_CHAPTER: 'bible:getChapter',
  BIBLE_IMPORT_FILE: 'bible:importFile',
  BIBLE_LIST_CATALOG: 'bible:listCatalog',
  BIBLE_DOWNLOAD_TRANSLATION: 'bible:downloadTranslation',
  BIBLE_TRANSLATIONS_CHANGED: 'bible:translationsChanged',

  MEDIA_LIST: 'media:list',
  MEDIA_GET: 'media:get',
  MEDIA_IMPORT_FILES: 'media:importFiles',
  MEDIA_SAVE_THUMBNAIL: 'media:saveThumbnail',
  MEDIA_RENAME: 'media:rename',
  MEDIA_DELETE: 'media:delete',
  MEDIA_CHANGED: 'media:changed',

  REMOTE_GET_SERVER_INFO: 'remote:getServerInfo',
  REMOTE_REGENERATE_PINS: 'remote:regeneratePins',
  REMOTE_LIST_DEVICES: 'remote:listDevices',
  REMOTE_REVOKE_DEVICE: 'remote:revokeDevice',
  REMOTE_SET_CONFIG: 'remote:setConfig',
  REMOTE_DEVICES_CHANGED: 'remote:devicesChanged',

  DECKS_LIST: 'decks:list',
  DECKS_GET: 'decks:get',
  DECKS_PICK_AND_START_IMPORT: 'decks:pickAndStartImport',
  DECKS_SAVE_SLIDE: 'decks:saveSlide',
  DECKS_FINALIZE_IMPORT: 'decks:finalizeImport',
  DECKS_CANCEL_IMPORT: 'decks:cancelImport',
  DECKS_RENAME: 'decks:rename',
  DECKS_DELETE: 'decks:delete',
  DECKS_CHANGED: 'decks:changed',

  BUNDLE_EXPORT: 'bundle:export',
  BUNDLE_IMPORT: 'bundle:import',

  RECOVERY_GET_INFO: 'recovery:getInfo',
  RECOVERY_RESTORE: 'recovery:restore',
  RECOVERY_DISMISS: 'recovery:dismiss'
} as const

export interface SaveMediaThumbnailMeta {
  durationSec?: number | null
  width?: number | null
  height?: number | null
}

export interface SaveThemeInput {
  id?: string
  name: string
  config: ThemeConfig
  isDefault?: boolean
}

export interface CreateScheduleInput {
  name: string
  serviceDate?: string | null
}

export interface UpdateScheduleInput {
  name?: string
  serviceDate?: string | null
}

export interface AddScheduleItemInput {
  scheduleId: string
  itemType: ContentItemType
  refId?: string | null
  payloadJson?: string | null
  titleOverride?: string | null
  themeOverrideId?: string | null
  speakerNotes?: string
  insertIndex?: number
}

export interface UpdateScheduleItemInput {
  titleOverride?: string | null
  payloadJson?: string | null
  themeOverrideId?: string | null
  speakerNotes?: string
}

export interface ChurchScreenBridge {
  state: {
    getSnapshot(): Promise<LiveState>
    dispatch(command: HostOrClientCommand): Promise<CommandResult>
    onUpdate(listener: (state: LiveState) => void): () => void
  }
  displays: {
    list(): Promise<DisplayInfo[]>
    getAssignment(): Promise<DisplayAssignment>
    assign(config: DisplayAssignment): Promise<void>
    openTestWindow(target: 'audience' | 'stage'): Promise<void>
    closeTestWindow(target: 'audience' | 'stage'): Promise<void>
    onChange(listener: (displays: DisplayInfo[]) => void): () => void
  }
  themes: {
    list(): Promise<Theme[]>
    get(id: string): Promise<Theme | null>
    save(input: SaveThemeInput): Promise<Theme>
    delete(id: string): Promise<{ deleted: boolean; reason?: string }>
    setDefault(id: string): Promise<boolean>
    onChange(listener: (themes: Theme[]) => void): () => void
  }
  schedules: {
    list(): Promise<Schedule[]>
    get(id: string): Promise<ScheduleWithItems | null>
    create(input: CreateScheduleInput): Promise<Schedule>
    update(id: string, input: UpdateScheduleInput): Promise<Schedule | null>
    delete(id: string): Promise<boolean>
    addItem(input: AddScheduleItemInput): Promise<ScheduleItem>
    updateItem(id: string, input: UpdateScheduleItemInput): Promise<ScheduleItem | null>
    removeItem(id: string): Promise<boolean>
    reorderItems(scheduleId: string, orderedItemIds: string[]): Promise<void>
    onChange(listener: (schedules: Schedule[]) => void): () => void
  }
  songs: {
    list(limit?: number): Promise<SongSearchResult[]>
    get(id: string): Promise<SongWithDetails | null>
    search(query: string, limit?: number): Promise<SongSearchResult[]>
    save(input: SaveSongInput): Promise<SongWithDetails>
    delete(id: string): Promise<boolean>
    importFiles(): Promise<SongImportResult>
    onChange(listener: (songs: SongSearchResult[]) => void): () => void
  }
  bible: {
    listTranslations(): Promise<BibleTranslation[]>
    setDefaultTranslation(idOrCode: string): Promise<boolean>
    deleteTranslation(idOrCode: string): Promise<boolean>
    lookup(reference: string, translationCode?: string): Promise<BibleLookupResult | null>
    search(query: string, translationCode?: string, limit?: number): Promise<BibleSearchResult[]>
    listBooks(translationCode?: string): Promise<string[]>
    getChapter(book: string, chapter: number, translationCode?: string): Promise<BibleVerse[]>
    listCatalog(): Promise<BibleCatalogEntry[]>
    downloadTranslation(code: string): Promise<BibleImportResult>
    importFile(): Promise<BibleImportResult>
    onTranslationsChange(listener: (translations: BibleTranslation[]) => void): () => void
  }
  media: {
    list(type?: 'image' | 'video'): Promise<MediaAsset[]>
    get(id: string): Promise<MediaAsset | null>
    importFiles(): Promise<MediaAsset[]>
    saveThumbnail(
      id: string,
      dataUrl: string,
      meta?: SaveMediaThumbnailMeta
    ): Promise<MediaAsset | null>
    rename(id: string, name: string): Promise<MediaAsset | null>
    delete(id: string): Promise<boolean>
    onChange(listener: (assets: MediaAsset[]) => void): () => void
  }
  remote: {
    getServerInfo(): Promise<RemoteServerInfo>
    regeneratePins(role?: RemoteRole): Promise<{ operatorPin: string; presenterPin: string }>
    listDevices(): Promise<ConnectedDevice[]>
    revokeDevice(deviceId: string): Promise<boolean>
    setConfig(config: RemoteServerConfig): Promise<RemoteServerInfo>
    onDevicesChange(listener: (devices: ConnectedDevice[]) => void): () => void
  }
  decks: {
    list(): Promise<Deck[]>
    get(id: string): Promise<Deck | null>
    pickAndStartImport(): Promise<DeckImportInitResult>
    saveSlide(deckId: string, index: number, dataUrl: string): Promise<string>
    finalizeImport(
      deckId: string,
      sourceType: 'pdf' | 'pptx',
      name: string,
      slideCount: number
    ): Promise<Deck>
    cancelImport(deckId: string): Promise<void>
    rename(id: string, name: string): Promise<Deck | null>
    delete(id: string): Promise<boolean>
    onChange(listener: (decks: Deck[]) => void): () => void
  }
  bundle: {
    exportSchedule(scheduleId: string): Promise<BundleExportResult>
    importBundle(): Promise<BundleImportResult>
  }
  recovery: {
    getInfo(): Promise<RecoveryInfo>
    restore(): Promise<LiveState | null>
    dismiss(): Promise<void>
  }
}

function subscribeChannel<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: Electron.IpcRendererEvent, payload: T): void => {
    listener(payload)
  }
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

const bridge: ChurchScreenBridge = {
  state: {
    getSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.STATE_GET_SNAPSHOT) as Promise<LiveState>,
    dispatch: (command) =>
      ipcRenderer.invoke(IPC_CHANNELS.STATE_DISPATCH, command) as Promise<CommandResult>,
    onUpdate: (listener) => subscribeChannel<LiveState>(IPC_CHANNELS.STATE_UPDATED, listener)
  },
  displays: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.DISPLAYS_LIST) as Promise<DisplayInfo[]>,
    getAssignment: () =>
      ipcRenderer.invoke(IPC_CHANNELS.DISPLAYS_GET_ASSIGNMENT) as Promise<DisplayAssignment>,
    assign: (config) => ipcRenderer.invoke(IPC_CHANNELS.DISPLAYS_ASSIGN, config) as Promise<void>,
    openTestWindow: (target) =>
      ipcRenderer.invoke(IPC_CHANNELS.DISPLAYS_OPEN_TEST, target) as Promise<void>,
    closeTestWindow: (target) =>
      ipcRenderer.invoke(IPC_CHANNELS.DISPLAYS_CLOSE_TEST, target) as Promise<void>,
    onChange: (listener) => subscribeChannel<DisplayInfo[]>(IPC_CHANNELS.DISPLAYS_CHANGED, listener)
  },
  themes: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.THEMES_LIST) as Promise<Theme[]>,
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.THEMES_GET, id) as Promise<Theme | null>,
    save: (input) => ipcRenderer.invoke(IPC_CHANNELS.THEMES_SAVE, input) as Promise<Theme>,
    delete: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.THEMES_DELETE, id) as Promise<{
        deleted: boolean
        reason?: string
      }>,
    setDefault: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.THEMES_SET_DEFAULT, id) as Promise<boolean>,
    onChange: (listener) => subscribeChannel<Theme[]>(IPC_CHANNELS.THEMES_CHANGED, listener)
  },
  schedules: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_LIST) as Promise<Schedule[]>,
    get: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_GET, id) as Promise<ScheduleWithItems | null>,
    create: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_CREATE, input) as Promise<Schedule>,
    update: (id, input) =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_UPDATE, id, input) as Promise<Schedule | null>,
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_DELETE, id) as Promise<boolean>,
    addItem: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_ADD_ITEM, input) as Promise<ScheduleItem>,
    updateItem: (id, input) =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_UPDATE_ITEM, id, input) as Promise<ScheduleItem | null>,
    removeItem: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.SCHEDULES_REMOVE_ITEM, id) as Promise<boolean>,
    reorderItems: (scheduleId, orderedItemIds) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.SCHEDULES_REORDER_ITEMS,
        scheduleId,
        orderedItemIds
      ) as Promise<void>,
    onChange: (listener) => subscribeChannel<Schedule[]>(IPC_CHANNELS.SCHEDULES_CHANGED, listener)
  },
  songs: {
    list: (limit) =>
      ipcRenderer.invoke(IPC_CHANNELS.SONGS_LIST, limit) as Promise<SongSearchResult[]>,
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.SONGS_GET, id) as Promise<SongWithDetails | null>,
    search: (query, limit) =>
      ipcRenderer.invoke(IPC_CHANNELS.SONGS_SEARCH, query, limit) as Promise<SongSearchResult[]>,
    save: (input) => ipcRenderer.invoke(IPC_CHANNELS.SONGS_SAVE, input) as Promise<SongWithDetails>,
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.SONGS_DELETE, id) as Promise<boolean>,
    importFiles: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SONGS_IMPORT_FILES) as Promise<SongImportResult>,
    onChange: (listener) =>
      subscribeChannel<SongSearchResult[]>(IPC_CHANNELS.SONGS_CHANGED, listener)
  },
  bible: {
    listTranslations: () =>
      ipcRenderer.invoke(IPC_CHANNELS.BIBLE_LIST_TRANSLATIONS) as Promise<BibleTranslation[]>,
    setDefaultTranslation: (idOrCode) =>
      ipcRenderer.invoke(IPC_CHANNELS.BIBLE_SET_DEFAULT_TRANSLATION, idOrCode) as Promise<boolean>,
    deleteTranslation: (idOrCode) =>
      ipcRenderer.invoke(IPC_CHANNELS.BIBLE_DELETE_TRANSLATION, idOrCode) as Promise<boolean>,
    lookup: (reference, translationCode) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.BIBLE_LOOKUP,
        reference,
        translationCode
      ) as Promise<BibleLookupResult | null>,
    search: (query, translationCode, limit) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.BIBLE_SEARCH,
        query,
        translationCode,
        limit
      ) as Promise<BibleSearchResult[]>,
    listBooks: (translationCode) =>
      ipcRenderer.invoke(IPC_CHANNELS.BIBLE_LIST_BOOKS, translationCode) as Promise<string[]>,
    getChapter: (book, chapter, translationCode) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.BIBLE_GET_CHAPTER,
        book,
        chapter,
        translationCode
      ) as Promise<BibleVerse[]>,
    listCatalog: () =>
      ipcRenderer.invoke(IPC_CHANNELS.BIBLE_LIST_CATALOG) as Promise<BibleCatalogEntry[]>,
    downloadTranslation: (code) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.BIBLE_DOWNLOAD_TRANSLATION,
        code
      ) as Promise<BibleImportResult>,
    importFile: () =>
      ipcRenderer.invoke(IPC_CHANNELS.BIBLE_IMPORT_FILE) as Promise<BibleImportResult>,
    onTranslationsChange: (listener) =>
      subscribeChannel<BibleTranslation[]>(IPC_CHANNELS.BIBLE_TRANSLATIONS_CHANGED, listener)
  },
  media: {
    list: (type) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_LIST, type) as Promise<MediaAsset[]>,
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_GET, id) as Promise<MediaAsset | null>,
    importFiles: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_IMPORT_FILES) as Promise<MediaAsset[]>,
    saveThumbnail: (id, dataUrl, meta) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.MEDIA_SAVE_THUMBNAIL,
        id,
        dataUrl,
        meta
      ) as Promise<MediaAsset | null>,
    rename: (id, name) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_RENAME, id, name) as Promise<MediaAsset | null>,
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_DELETE, id) as Promise<boolean>,
    onChange: (listener) => subscribeChannel<MediaAsset[]>(IPC_CHANNELS.MEDIA_CHANGED, listener)
  },
  remote: {
    getServerInfo: () =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_GET_SERVER_INFO) as Promise<RemoteServerInfo>,
    regeneratePins: (role) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_REGENERATE_PINS, role) as Promise<{
        operatorPin: string
        presenterPin: string
      }>,
    listDevices: () =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_LIST_DEVICES) as Promise<ConnectedDevice[]>,
    revokeDevice: (deviceId) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_REVOKE_DEVICE, deviceId) as Promise<boolean>,
    setConfig: (config) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_SET_CONFIG, config) as Promise<RemoteServerInfo>,
    onDevicesChange: (listener) =>
      subscribeChannel<ConnectedDevice[]>(IPC_CHANNELS.REMOTE_DEVICES_CHANGED, listener)
  },
  decks: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.DECKS_LIST) as Promise<Deck[]>,
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.DECKS_GET, id) as Promise<Deck | null>,
    pickAndStartImport: () =>
      ipcRenderer.invoke(IPC_CHANNELS.DECKS_PICK_AND_START_IMPORT) as Promise<DeckImportInitResult>,
    saveSlide: (deckId, index, dataUrl) =>
      ipcRenderer.invoke(IPC_CHANNELS.DECKS_SAVE_SLIDE, deckId, index, dataUrl) as Promise<string>,
    finalizeImport: (deckId, sourceType, name, slideCount) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.DECKS_FINALIZE_IMPORT,
        deckId,
        sourceType,
        name,
        slideCount
      ) as Promise<Deck>,
    cancelImport: (deckId) =>
      ipcRenderer.invoke(IPC_CHANNELS.DECKS_CANCEL_IMPORT, deckId) as Promise<void>,
    rename: (id, name) =>
      ipcRenderer.invoke(IPC_CHANNELS.DECKS_RENAME, id, name) as Promise<Deck | null>,
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.DECKS_DELETE, id) as Promise<boolean>,
    onChange: (listener) => subscribeChannel<Deck[]>(IPC_CHANNELS.DECKS_CHANGED, listener)
  },
  bundle: {
    exportSchedule: (scheduleId) =>
      ipcRenderer.invoke(IPC_CHANNELS.BUNDLE_EXPORT, scheduleId) as Promise<BundleExportResult>,
    importBundle: () =>
      ipcRenderer.invoke(IPC_CHANNELS.BUNDLE_IMPORT) as Promise<BundleImportResult>
  },
  recovery: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.RECOVERY_GET_INFO) as Promise<RecoveryInfo>,
    restore: () => ipcRenderer.invoke(IPC_CHANNELS.RECOVERY_RESTORE) as Promise<LiveState | null>,
    dismiss: () => ipcRenderer.invoke(IPC_CHANNELS.RECOVERY_DISMISS) as Promise<void>
  }
}

contextBridge.exposeInMainWorld('churchScreen', bridge)

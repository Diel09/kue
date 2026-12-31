import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import { basename, extname } from 'path'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { parseChordPro, parseOpenLyricsXml, parseTxtSong } from '@shared/parsers'
import type {
  BundleExportResult,
  BundleImportResult,
  DeckImportInitResult,
  DisplayAssignment,
  LiveState,
  RecoveryInfo,
  RemoteRole,
  RemoteServerConfig,
  SaveSongInput,
  SongImportResult
} from '@shared/schemas'
import { downloadBibleTranslation, listBibleCatalog } from '../db/bibleCatalog'
import { parseBibleFile } from '../db/bibleLoader'
import type { BibleRepository } from '../db/bibleRepository'
import type { DeckRepository } from '../db/deckRepository'
import type { MediaRepository } from '../db/mediaRepository'
import type {
  AddScheduleItemInput,
  CreateScheduleInput,
  SaveThemeInput,
  ScheduleRepository,
  ThemeRepository,
  UpdateScheduleInput,
  UpdateScheduleItemInput
} from '../db/repositories'
import type { SongRepository } from '../db/songRepository'
import type { BundleService } from '../services/bundleService'
import type { DeckConverter } from '../services/deckConverter'
import type { DisplayManager, OutputTarget } from '../services/displayManager'
import type { MediaManager, SaveThumbnailMetadata } from '../services/mediaManager'
import type { LanServer } from '../server/lanServer'
import type { LiveStateStore } from '../state/liveStateStore'

export const IPC_CHANNELS = {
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

export interface RegisterIpcDeps {
  store: LiveStateStore
  displayManager: DisplayManager
  themeRepo: ThemeRepository
  scheduleRepo: ScheduleRepository
  songRepo: SongRepository
  bibleRepo: BibleRepository
  mediaRepo: MediaRepository
  mediaManager: MediaManager
  deckRepo?: DeckRepository
  deckConverter?: DeckConverter
  bundleService?: BundleService
  lanServer?: LanServer
  recoveryState?: LiveState | null
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload)
    }
  }
}

export function broadcastSchedulesChanged(scheduleRepo: ScheduleRepository): void {
  broadcast(IPC_CHANNELS.SCHEDULES_CHANGED, scheduleRepo.list())
}

export function broadcastRemoteDevicesChanged(devices: unknown): void {
  broadcast(IPC_CHANNELS.REMOTE_DEVICES_CHANGED, devices)
}

export function registerIpc(deps: RegisterIpcDeps): () => void {
  const {
    store,
    displayManager,
    themeRepo,
    scheduleRepo,
    songRepo,
    bibleRepo,
    mediaRepo,
    mediaManager,
    deckRepo,
    deckConverter,
    bundleService,
    lanServer,
    recoveryState
  } = deps

  let pendingRecovery: LiveState | null = recoveryState ?? null

  const emitThemes = (): void => {
    broadcast(IPC_CHANNELS.THEMES_CHANGED, themeRepo.list())
  }

  const emitSchedules = (): void => {
    broadcast(IPC_CHANNELS.SCHEDULES_CHANGED, scheduleRepo.list())
  }

  const emitSongs = (): void => {
    broadcast(IPC_CHANNELS.SONGS_CHANGED, songRepo.list(100))
  }

  const emitBibleTranslations = (): void => {
    broadcast(IPC_CHANNELS.BIBLE_TRANSLATIONS_CHANGED, bibleRepo.listTranslations())
  }

  const emitMedia = (): void => {
    broadcast(IPC_CHANNELS.MEDIA_CHANGED, mediaRepo.list())
  }

  const emitDecks = (): void => {
    if (deckRepo) {
      broadcast(IPC_CHANNELS.DECKS_CHANGED, deckRepo.list())
    }
  }

  // State
  ipcMain.handle(IPC_CHANNELS.STATE_GET_SNAPSHOT, () => store.getSnapshot())
  ipcMain.handle(IPC_CHANNELS.STATE_DISPATCH, (_event, command: unknown) => {
    if (lanServer && command && typeof command === 'object') {
      const cmd = command as { type?: string; payload?: Record<string, unknown> }
      if (cmd.type === 'host.revokeDevice' && typeof cmd.payload?.deviceId === 'string') {
        lanServer.revokeDevice(cmd.payload.deviceId)
      } else if (cmd.type === 'host.regeneratePins') {
        const role =
          cmd.payload?.role === 'operator' || cmd.payload?.role === 'presenter'
            ? cmd.payload.role
            : undefined
        lanServer.regeneratePins(role)
      }
    }
    return store.dispatch(command, 'host')
  })

  // Displays
  ipcMain.handle(IPC_CHANNELS.DISPLAYS_LIST, () => displayManager.listDisplays())
  ipcMain.handle(IPC_CHANNELS.DISPLAYS_GET_ASSIGNMENT, () => displayManager.getAssignment())
  ipcMain.handle(IPC_CHANNELS.DISPLAYS_ASSIGN, (_event, assignment: DisplayAssignment) => {
    displayManager.assign(assignment)
  })
  ipcMain.handle(IPC_CHANNELS.DISPLAYS_OPEN_TEST, (_event, target: OutputTarget) => {
    displayManager.openTestWindow(target)
  })
  ipcMain.handle(IPC_CHANNELS.DISPLAYS_CLOSE_TEST, (_event, target: OutputTarget) => {
    displayManager.closeTestWindow(target)
  })

  // Themes
  ipcMain.handle(IPC_CHANNELS.THEMES_LIST, () => themeRepo.list())
  ipcMain.handle(IPC_CHANNELS.THEMES_GET, (_event, id: string) => themeRepo.getById(id))
  ipcMain.handle(IPC_CHANNELS.THEMES_SAVE, (_event, input: SaveThemeInput) => {
    const saved = themeRepo.save(input)
    emitThemes()
    return saved
  })
  ipcMain.handle(IPC_CHANNELS.THEMES_DELETE, (_event, id: string) => {
    const res = themeRepo.delete(id)
    if (res.deleted) emitThemes()
    return res
  })
  ipcMain.handle(IPC_CHANNELS.THEMES_SET_DEFAULT, (_event, id: string) => {
    const ok = themeRepo.setDefault(id)
    if (ok) emitThemes()
    return ok
  })

  // Schedules
  ipcMain.handle(IPC_CHANNELS.SCHEDULES_LIST, () => scheduleRepo.list())
  ipcMain.handle(IPC_CHANNELS.SCHEDULES_GET, (_event, id: string) => scheduleRepo.getById(id))
  ipcMain.handle(IPC_CHANNELS.SCHEDULES_CREATE, (_event, input: CreateScheduleInput) => {
    const created = scheduleRepo.create(input)
    emitSchedules()
    return created
  })
  ipcMain.handle(
    IPC_CHANNELS.SCHEDULES_UPDATE,
    (_event, id: string, input: UpdateScheduleInput) => {
      const updated = scheduleRepo.update(id, input)
      if (updated) emitSchedules()
      return updated
    }
  )
  ipcMain.handle(IPC_CHANNELS.SCHEDULES_DELETE, (_event, id: string) => {
    const ok = scheduleRepo.delete(id)
    if (ok) {
      if (store.getSnapshot().activeScheduleId === id) {
        store.dispatch({ type: 'host.setActiveSchedule', payload: { scheduleId: null } }, 'host')
      }
      emitSchedules()
    }
    return ok
  })
  ipcMain.handle(IPC_CHANNELS.SCHEDULES_ADD_ITEM, (_event, input: AddScheduleItemInput) => {
    const item = scheduleRepo.addItem(input)
    emitSchedules()
    return item
  })
  ipcMain.handle(
    IPC_CHANNELS.SCHEDULES_UPDATE_ITEM,
    (_event, id: string, input: UpdateScheduleItemInput) => {
      const item = scheduleRepo.updateItem(id, input)
      if (item) emitSchedules()
      return item
    }
  )
  ipcMain.handle(IPC_CHANNELS.SCHEDULES_REMOVE_ITEM, (_event, id: string) => {
    const ok = scheduleRepo.removeItem(id)
    if (ok) emitSchedules()
    return ok
  })
  ipcMain.handle(
    IPC_CHANNELS.SCHEDULES_REORDER_ITEMS,
    (_event, scheduleId: string, orderedItemIds: string[]) => {
      scheduleRepo.reorderItems(scheduleId, orderedItemIds)
      emitSchedules()
    }
  )

  // Songs
  ipcMain.handle(IPC_CHANNELS.SONGS_LIST, (_event, limit?: number) => songRepo.list(limit))
  ipcMain.handle(IPC_CHANNELS.SONGS_GET, (_event, id: string) => songRepo.getById(id))
  ipcMain.handle(IPC_CHANNELS.SONGS_SEARCH, (_event, query: string, limit?: number) =>
    songRepo.search(query, limit)
  )
  ipcMain.handle(IPC_CHANNELS.SONGS_SAVE, (_event, input: SaveSongInput) => {
    const saved = songRepo.save(input)
    emitSongs()
    return saved
  })
  ipcMain.handle(IPC_CHANNELS.SONGS_DELETE, (_event, id: string) => {
    const ok = songRepo.delete(id)
    if (ok) emitSongs()
    return ok
  })
  ipcMain.handle(IPC_CHANNELS.SONGS_IMPORT_FILES, async (): Promise<SongImportResult> => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: 'Import Songs',
          properties: ['openFile', 'multiSelections'],
          filters: [
            {
              name: 'Song Files',
              extensions: ['txt', 'cho', 'chopro', 'chordpro', 'pro', 'xml']
            },
            { name: 'Plain Text / Chord-over-Lyric', extensions: ['txt'] },
            { name: 'ChordPro', extensions: ['cho', 'chopro', 'chordpro', 'pro'] },
            { name: 'OpenLyrics XML', extensions: ['xml'] }
          ]
        })
      : await dialog.showOpenDialog({
          title: 'Import Songs',
          properties: ['openFile', 'multiSelections'],
          filters: [
            {
              name: 'Song Files',
              extensions: ['txt', 'cho', 'chopro', 'chordpro', 'pro', 'xml']
            }
          ]
        })

    if (result.canceled || result.filePaths.length === 0) {
      return { imported: 0, skipped: 0, errors: [] }
    }

    const toInsert: SaveSongInput[] = []
    const errors: string[] = []
    let skipped = 0

    for (const filePath of result.filePaths) {
      const ext = extname(filePath).toLowerCase()
      const fileStem = basename(filePath, ext)
      try {
        const content = readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '')
        const parsed =
          ext === '.xml'
            ? parseOpenLyricsXml(content, fileStem)
            : ext === '.txt'
              ? parseTxtSong(content, fileStem)
              : parseChordPro(content, fileStem)

        if (parsed.sections.length === 0) {
          skipped++
          errors.push(`${basename(filePath)}: no lyrics/sections found`)
          continue
        }

        const arrangements =
          parsed.arrangementLabels.length > 0
            ? [{ name: 'Default Order', sectionOrder: parsed.arrangementLabels }]
            : []

        toInsert.push({
          title: parsed.title,
          author: parsed.author,
          ccliNumber: parsed.ccliNumber,
          defaultKey: parsed.defaultKey,
          bpm: parsed.bpm,
          copyright: parsed.copyright,
          notes: parsed.notes,
          defaultThemeId: null,
          sections: parsed.sections.map((s, idx) => ({
            label: s.label,
            content: s.content,
            sortOrder: idx
          })),
          arrangements
        })
      } catch (err) {
        skipped++
        errors.push(
          `${basename(filePath)}: ${err instanceof Error ? err.message : 'failed to parse'}`
        )
      }
    }

    const imported = toInsert.length > 0 ? songRepo.bulkInsert(toInsert) : 0
    if (imported > 0) emitSongs()
    return { imported, skipped, errors }
  })

  // Bible
  ipcMain.handle(IPC_CHANNELS.BIBLE_LIST_TRANSLATIONS, () => bibleRepo.listTranslations())
  ipcMain.handle(IPC_CHANNELS.BIBLE_SET_DEFAULT_TRANSLATION, (_event, idOrCode: string) => {
    const ok = bibleRepo.setDefaultTranslation(idOrCode)
    if (ok) emitBibleTranslations()
    return ok
  })
  ipcMain.handle(IPC_CHANNELS.BIBLE_DELETE_TRANSLATION, (_event, idOrCode: string) => {
    const ok = bibleRepo.deleteTranslation(idOrCode)
    if (ok) emitBibleTranslations()
    return ok
  })
  ipcMain.handle(
    IPC_CHANNELS.BIBLE_LOOKUP,
    (_event, reference: string, translationCode?: string) =>
      bibleRepo.lookupReference(reference, translationCode)
  )
  ipcMain.handle(
    IPC_CHANNELS.BIBLE_SEARCH,
    (_event, query: string, translationCode?: string, limit?: number) =>
      bibleRepo.search(query, translationCode, limit)
  )
  ipcMain.handle(IPC_CHANNELS.BIBLE_LIST_BOOKS, (_event, translationCode?: string) =>
    bibleRepo.listBooks(translationCode)
  )
  ipcMain.handle(
    IPC_CHANNELS.BIBLE_GET_CHAPTER,
    (_event, book: string, chapter: number, translationCode?: string) =>
      bibleRepo.getChapter(book, chapter, translationCode)
  )
  ipcMain.handle(IPC_CHANNELS.BIBLE_LIST_CATALOG, () => listBibleCatalog(bibleRepo))
  ipcMain.handle(IPC_CHANNELS.BIBLE_DOWNLOAD_TRANSLATION, async (_event, code: string) => {
    const res = await downloadBibleTranslation(bibleRepo, code)
    if (res.ok) emitBibleTranslations()
    return res
  })
  ipcMain.handle(IPC_CHANNELS.BIBLE_IMPORT_FILE, async () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: 'Import Bible Translation',
          properties: ['openFile'],
          filters: [
            { name: 'Bible Files', extensions: ['json', 'xml'] },
            { name: 'JSON', extensions: ['json'] },
            { name: 'XML (Beblia / Zefania)', extensions: ['xml'] }
          ]
        })
      : await dialog.showOpenDialog({
          title: 'Import Bible Translation',
          properties: ['openFile'],
          filters: [{ name: 'Bible Files', extensions: ['json', 'xml'] }]
        })

    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, inserted: 0, skipped: true }
    }

    try {
      const parsed = parseBibleFile(result.filePaths[0]!)
      const imported = bibleRepo.importTranslation(parsed, { replace: true })
      emitBibleTranslations()
      return {
        ok: true,
        code: parsed.code,
        name: parsed.name,
        inserted: imported.inserted,
        skipped: imported.skipped
      }
    } catch (err) {
      return {
        ok: false,
        inserted: 0,
        skipped: false,
        error: err instanceof Error ? err.message : 'Failed to import Bible file.'
      }
    }
  })

  // Media
  ipcMain.handle(IPC_CHANNELS.MEDIA_LIST, (_event, type?: 'image' | 'video') =>
    mediaRepo.list(type)
  )
  ipcMain.handle(IPC_CHANNELS.MEDIA_GET, (_event, id: string) => mediaRepo.getById(id))
  ipcMain.handle(IPC_CHANNELS.MEDIA_IMPORT_FILES, async () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options: Electron.OpenDialogOptions = {
      title: 'Import Media',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Media Files',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v', 'mkv']
        },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'Videos', extensions: ['mp4', 'webm', 'mov', 'm4v', 'mkv'] }
      ]
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return []
    }
    const imported = mediaManager.importFiles(result.filePaths)
    if (imported.length > 0) emitMedia()
    return imported
  })
  ipcMain.handle(
    IPC_CHANNELS.MEDIA_SAVE_THUMBNAIL,
    (_event, id: string, dataUrl: string, meta?: SaveThumbnailMetadata) => {
      const updated = mediaManager.saveThumbnail(id, dataUrl, meta)
      if (updated) emitMedia()
      return updated
    }
  )
  ipcMain.handle(IPC_CHANNELS.MEDIA_RENAME, (_event, id: string, name: string) => {
    const updated = mediaRepo.rename(id, name)
    if (updated) emitMedia()
    return updated
  })
  ipcMain.handle(IPC_CHANNELS.MEDIA_DELETE, (_event, id: string) => {
    const ok = mediaManager.deleteAsset(id)
    if (ok) {
      const snap = store.getSnapshot()
      if (snap.live.backgroundMediaId === id) {
        store.dispatch({ type: 'live.setBackground', payload: { backgroundMediaId: null } }, 'host')
      }
      if (snap.media.activeAssetId === id) {
        store.dispatch({ type: 'media.control', payload: { action: 'stop' } }, 'host')
      }
      emitMedia()
    }
    return ok
  })

  // Remote LAN Server
  ipcMain.handle(IPC_CHANNELS.REMOTE_GET_SERVER_INFO, async () => {
    if (!lanServer) {
      return {
        running: false,
        urls: [],
        port: 4820,
        bindAddress: '0.0.0.0',
        interfaces: [],
        operatorPin: '------',
        presenterPin: '------',
        qrDataUrl: '',
        error: 'LAN server is not initialized.'
      }
    }
    return lanServer.getServerInfo()
  })
  ipcMain.handle(IPC_CHANNELS.REMOTE_REGENERATE_PINS, (_event, role?: RemoteRole) => {
    if (!lanServer) {
      return { operatorPin: '------', presenterPin: '------' }
    }
    return lanServer.regeneratePins(role)
  })
  ipcMain.handle(IPC_CHANNELS.REMOTE_LIST_DEVICES, () => (lanServer ? lanServer.listDevices() : []))
  ipcMain.handle(IPC_CHANNELS.REMOTE_REVOKE_DEVICE, (_event, deviceId: string) => {
    if (!lanServer) return false
    return lanServer.revokeDevice(deviceId)
  })
  ipcMain.handle(IPC_CHANNELS.REMOTE_SET_CONFIG, async (_event, config: RemoteServerConfig) => {
    if (!lanServer) throw new Error('LAN server is not initialized.')
    await lanServer.start(config)
    return lanServer.getServerInfo()
  })

  // Decks (PDF & PPTX)
  ipcMain.handle(IPC_CHANNELS.DECKS_LIST, () => (deckRepo ? deckRepo.list() : []))
  ipcMain.handle(IPC_CHANNELS.DECKS_GET, (_event, id: string) =>
    deckRepo ? deckRepo.getById(id) : null
  )
  ipcMain.handle(IPC_CHANNELS.DECKS_PICK_AND_START_IMPORT, async (): Promise<DeckImportInitResult> => {
    if (!deckConverter || !deckRepo) {
      return { ok: false, code: 'CONVERSION_FAILED', message: 'Deck service is not initialized.' }
    }
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options: Electron.OpenDialogOptions = {
      title: 'Import Presentation Deck (PDF / PPTX)',
      properties: ['openFile'],
      filters: [
        { name: 'Presentations & PDFs', extensions: ['pdf', 'pptx', 'ppt'] },
        { name: 'PDF Document', extensions: ['pdf'] },
        { name: 'PowerPoint Presentation', extensions: ['pptx', 'ppt'] }
      ]
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, code: 'CANCELLED' }
    }

    const filePath = result.filePaths[0]!
    const ext = extname(filePath).toLowerCase()
    const name = basename(filePath, ext) || basename(filePath)
    const deckId = randomUUID()

    if (ext === '.pdf') {
      deckConverter.createDeckDir(deckId)
      const pdfBytes = readFileSync(filePath)
      return {
        ok: true,
        mode: 'pdf',
        deckId,
        name,
        sourceType: 'pdf',
        pdfBase64: pdfBytes.toString('base64')
      }
    }

    const conv = await deckConverter.convertPptx(filePath, deckId)
    if (!conv.ok) {
      return {
        ok: false,
        code: conv.code,
        message: conv.message
      }
    }

    if (conv.mode === 'slides-ready') {
      const deck = deckConverter.finalizeDeck(deckId, 'pptx', name, conv.slideCount ?? 0)
      emitDecks()
      return {
        ok: true,
        mode: 'pptx-ready',
        deckId,
        name,
        sourceType: 'pptx',
        deck
      }
    }

    // LibreOffice converted PPTX -> PDF; hand PDF bytes to renderer for pdfjs-dist rasterization
    if (!conv.pdfPath) {
      deckConverter.deleteDeckFiles(deckId)
      return { ok: false, code: 'CONVERSION_FAILED', message: 'Converted PDF file was not found.' }
    }
    const pdfBytes = readFileSync(conv.pdfPath)
    return {
      ok: true,
      mode: 'pptx-pdf',
      deckId,
      name,
      sourceType: 'pptx',
      pdfBase64: pdfBytes.toString('base64')
    }
  })
  ipcMain.handle(
    IPC_CHANNELS.DECKS_SAVE_SLIDE,
    (_event, deckId: string, index: number, dataUrl: string) => {
      if (!deckConverter) throw new Error('Deck service is not initialized.')
      return deckConverter.saveSlideDataUrl(deckId, index, dataUrl)
    }
  )
  ipcMain.handle(
    IPC_CHANNELS.DECKS_FINALIZE_IMPORT,
    (_event, deckId: string, sourceType: 'pdf' | 'pptx', name: string, slideCount: number) => {
      if (!deckConverter) throw new Error('Deck service is not initialized.')
      const deck = deckConverter.finalizeDeck(deckId, sourceType, name, slideCount)
      emitDecks()
      return deck
    }
  )
  ipcMain.handle(IPC_CHANNELS.DECKS_CANCEL_IMPORT, (_event, deckId: string) => {
    deckConverter?.deleteDeckFiles(deckId)
  })
  ipcMain.handle(IPC_CHANNELS.DECKS_RENAME, (_event, id: string, name: string) => {
    if (!deckRepo) return null
    const updated = deckRepo.rename(id, name)
    if (updated) emitDecks()
    return updated
  })
  ipcMain.handle(IPC_CHANNELS.DECKS_DELETE, (_event, id: string) => {
    if (!deckConverter) return false
    const ok = deckConverter.deleteDeck(id)
    if (ok) emitDecks()
    return ok
  })

  // .cscreen Service Bundles
  ipcMain.handle(IPC_CHANNELS.BUNDLE_EXPORT, async (_event, scheduleId: string): Promise<BundleExportResult> => {
    if (!bundleService) {
      return { ok: false, canceled: false, error: 'Bundle service is not initialized.' }
    }
    const schedule = scheduleRepo.getById(scheduleId)
    const safeName = (schedule?.schedule.name ?? 'service')
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .trim() || 'service'
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options: Electron.SaveDialogOptions = {
      title: 'Export Service Bundle (.cscreen)',
      defaultPath: `${safeName}.cscreen`,
      filters: [{ name: 'KUE Service Bundle', extensions: ['cscreen'] }]
    }
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true }
    }
    try {
      const outputPath = result.filePath.toLowerCase().endsWith('.cscreen')
        ? result.filePath
        : `${result.filePath}.cscreen`
      await bundleService.exportSchedule(scheduleId, outputPath)
      return { ok: true, canceled: false, outputPath }
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        error: err instanceof Error ? err.message : 'Failed to export bundle.'
      }
    }
  })
  ipcMain.handle(IPC_CHANNELS.BUNDLE_IMPORT, async (): Promise<BundleImportResult> => {
    if (!bundleService) {
      return {
        ok: false,
        canceled: false,
        songsImported: 0,
        songsReused: 0,
        themesImported: 0,
        mediaImported: 0,
        mediaReused: 0,
        decksImported: 0,
        decksReused: 0,
        error: 'Bundle service is not initialized.'
      }
    }
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options: Electron.OpenDialogOptions = {
      title: 'Import Service Bundle (.cscreen)',
      properties: ['openFile'],
      filters: [{ name: 'KUE Service Bundle', extensions: ['cscreen', 'zip'] }]
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) {
      return {
        ok: false,
        canceled: true,
        songsImported: 0,
        songsReused: 0,
        themesImported: 0,
        mediaImported: 0,
        mediaReused: 0,
        decksImported: 0,
        decksReused: 0
      }
    }
    const imported = await bundleService.importBundle(result.filePaths[0]!)
    if (imported.ok) {
      emitThemes()
      emitSongs()
      emitMedia()
      emitDecks()
      emitSchedules()
    }
    return imported
  })

  // Crash recovery
  ipcMain.handle(IPC_CHANNELS.RECOVERY_GET_INFO, (): RecoveryInfo => {
    if (!pendingRecovery) {
      return {
        hasRecovery: false,
        uncleanExit: false,
        updatedAt: null,
        liveTitle: '',
        slideIndex: 0,
        slideCount: 0
      }
    }
    return {
      hasRecovery: true,
      uncleanExit: true,
      updatedAt: pendingRecovery.updatedAt,
      liveTitle: pendingRecovery.live.title || 'Previous Session',
      slideIndex: pendingRecovery.live.slideIndex,
      slideCount: pendingRecovery.live.slides.length
    }
  })
  ipcMain.handle(IPC_CHANNELS.RECOVERY_RESTORE, (): LiveState | null => {
    if (!pendingRecovery) return null
    const toRestore = pendingRecovery
    pendingRecovery = null
    store.replaceState(toRestore)
    return store.getSnapshot()
  })
  ipcMain.handle(IPC_CHANNELS.RECOVERY_DISMISS, (): void => {
    pendingRecovery = null
  })

  const unsubscribeState = store.subscribe((state) => {
    broadcast(IPC_CHANNELS.STATE_UPDATED, state)
  })

  const unsubscribeDisplays = displayManager.onChange((displays) => {
    broadcast(IPC_CHANNELS.DISPLAYS_CHANGED, displays)
  })

  const channels = Object.values(IPC_CHANNELS).filter(
    (c) =>
      c !== IPC_CHANNELS.STATE_UPDATED &&
      c !== IPC_CHANNELS.DISPLAYS_CHANGED &&
      c !== IPC_CHANNELS.THEMES_CHANGED &&
      c !== IPC_CHANNELS.SCHEDULES_CHANGED &&
      c !== IPC_CHANNELS.SONGS_CHANGED &&
      c !== IPC_CHANNELS.BIBLE_TRANSLATIONS_CHANGED &&
      c !== IPC_CHANNELS.MEDIA_CHANGED &&
      c !== IPC_CHANNELS.REMOTE_DEVICES_CHANGED &&
      c !== IPC_CHANNELS.DECKS_CHANGED
  )

  return () => {
    unsubscribeState()
    unsubscribeDisplays()
    for (const channel of channels) {
      ipcMain.removeHandler(channel)
    }
  }
}

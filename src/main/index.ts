import { existsSync } from 'fs'
import { join } from 'path'
import { app, BrowserWindow } from 'electron'
import { is } from '@electron-toolkit/utils'
import type Database from 'better-sqlite3'
import { createInitialLiveState } from '@shared/schemas'
import { seedBundledBibles } from './db/bibleLoader'
import { BibleRepository } from './db/bibleRepository'
import { loadSnapshot, openDatabase, saveSnapshot } from './db/database'
import { DeckRepository } from './db/deckRepository'
import { MediaRepository } from './db/mediaRepository'
import { RemoteSessionRepository } from './db/remoteSessionRepository'
import { ScheduleRepository, SettingsRepository, ThemeRepository } from './db/repositories'
import { SongRepository } from './db/songRepository'
import { AuthService } from './server/authService'
import { LanServer } from './server/lanServer'
import { LiveStateStore } from './state/liveStateStore'
import { AlertExpiryService } from './services/alertExpiryService'
import { BundleService } from './services/bundleService'
import { DeckConverter } from './services/deckConverter'
import { DisplayManager } from './services/displayManager'
import {
  MediaManager,
  registerMediaProtocolHandler,
  registerMediaProtocolScheme
} from './services/mediaManager'
import {
  broadcastRemoteDevicesChanged,
  broadcastSchedulesChanged,
  registerIpc
} from './ipc/registerIpc'

registerMediaProtocolScheme()

let db: Database.Database | null = null
let settingsRepoRef: SettingsRepository | null = null
let store: LiveStateStore | null = null
let displayManager: DisplayManager | null = null
let alertExpiryService: AlertExpiryService | null = null
let lanServer: LanServer | null = null
let unregisterIpc: (() => void) | null = null
let mainWindow: BrowserWindow | null = null

function createConsoleWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('closed', () => {
    mainWindow = null
    // Closing the Operator Console should quit the app along with any HDMI output windows
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/console/index.html`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/console/index.html'))
  }

  return win
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    const dbPath = join(app.getPath('userData'), 'church_screen.db')
    db = openDatabase(dbPath)

    const settingsRepo = new SettingsRepository(db)
    settingsRepoRef = settingsRepo
    const themeRepo = new ThemeRepository(db)
    const scheduleRepo = new ScheduleRepository(db)
    const songRepo = new SongRepository(db)
    const bibleRepo = new BibleRepository(db)
    const mediaRepo = new MediaRepository(db)
    const deckRepo = new DeckRepository(db)
    const mediaManager = new MediaManager(app.getPath('userData'), mediaRepo)
    const deckConverter = new DeckConverter(app.getPath('userData'), deckRepo)
    const bundleService = new BundleService({
      db,
      scheduleRepo,
      themeRepo,
      songRepo,
      mediaRepo,
      mediaManager,
      deckRepo,
      deckConverter,
      appVersion: app.getVersion()
    })
    registerMediaProtocolHandler(mediaManager, deckConverter)
    themeRepo.ensureDefaultTheme()

    const candidateBibleDirs = [
      join(process.resourcesPath, 'bibles'),
      join(app.getAppPath(), 'resources', 'bibles'),
      join(__dirname, '../../resources/bibles')
    ]
    const biblesDir = candidateBibleDirs.find((dir) => existsSync(dir))
    if (biblesDir) {
      seedBundledBibles(bibleRepo, biblesDir)
    }

    const wasCleanExit = settingsRepo.getLastExitClean()
    const recovered = loadSnapshot(db)
    settingsRepo.setLastExitClean(false)
    const pendingRecovery = !wasCleanExit && recovered !== null ? recovered : null

    store = new LiveStateStore({
      initialState: createInitialLiveState(),
      onPersist: (nextState) => {
        if (db) saveSnapshot(db, nextState)
      },
      persistDebounceMs: 200
    })

    displayManager = new DisplayManager({
      settingsRepo,
      preloadPath: join(__dirname, '../preload/index.js')
    })

    alertExpiryService = new AlertExpiryService(store)

    const sessionRepo = new RemoteSessionRepository(db)
    const authService = new AuthService(sessionRepo)
    lanServer = new LanServer({
      store,
      settingsRepo,
      sessionRepo,
      scheduleRepo,
      songRepo,
      bibleRepo,
      mediaManager,
      deckConverter,
      authService,
      remoteDistDir: join(__dirname, '../remote'),
      appVersion: app.getVersion(),
      onSchedulesChanged: () => broadcastSchedulesChanged(scheduleRepo),
      onDevicesChanged: (devices) => broadcastRemoteDevicesChanged(devices)
    })

    unregisterIpc = registerIpc({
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
      recoveryState: pendingRecovery
    })

    mainWindow = createConsoleWindow()
    displayManager.restoreAssignedWindows()

    void lanServer.start().catch((err) => {
      console.error('Failed to start LAN remote server:', err)
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createConsoleWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    void lanServer?.stop()
    lanServer = null
    alertExpiryService?.dispose()
    alertExpiryService = null
    unregisterIpc?.()
    unregisterIpc = null
    displayManager?.dispose()
    displayManager = null
    store?.dispose()
    store = null
    settingsRepoRef?.setLastExitClean(true)
    settingsRepoRef = null
    db?.close()
    db = null
  })
}

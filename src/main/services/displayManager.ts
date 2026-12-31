import { join } from 'path'
import { BrowserWindow, screen, type Display } from 'electron'
import { is } from '@electron-toolkit/utils'
import type { DisplayAssignment, DisplayInfo } from '@shared/schemas'
import type { SettingsRepository } from '../db/repositories'

export type OutputTarget = 'audience' | 'stage'

export interface DisplayManagerOptions {
  settingsRepo: SettingsRepository
  preloadPath?: string
  hotPlugDebounceMs?: number
}

function mapDisplay(display: Display, primaryId: number, index: number): DisplayInfo {
  return {
    id: display.id,
    label: display.label || `Display ${index + 1}`,
    bounds: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height
    },
    isPrimary: display.id === primaryId,
    scaleFactor: display.scaleFactor
  }
}

export class DisplayManager {
  private readonly settingsRepo: SettingsRepository
  private readonly preloadPath: string
  private readonly hotPlugDebounceMs: number
  private readonly windows = new Map<OutputTarget, BrowserWindow>()
  private readonly windowModes = new Map<OutputTarget, 'fullscreen' | 'test'>()
  private readonly listeners = new Set<(displays: DisplayInfo[]) => void>()
  private hotPlugTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  private readonly handleScreenChange = (): void => {
    if (this.disposed) return
    if (this.hotPlugTimer !== null) {
      clearTimeout(this.hotPlugTimer)
    }
    this.hotPlugTimer = setTimeout(() => {
      this.hotPlugTimer = null
      this.reconcileAfterHotPlug()
    }, this.hotPlugDebounceMs)
  }

  constructor(options: DisplayManagerOptions) {
    this.settingsRepo = options.settingsRepo
    this.preloadPath = options.preloadPath ?? join(__dirname, '../preload/index.js')
    this.hotPlugDebounceMs = options.hotPlugDebounceMs ?? 250

    screen.on('display-added', this.handleScreenChange)
    screen.on('display-removed', this.handleScreenChange)
    screen.on('display-metrics-changed', this.handleScreenChange)
  }

  listDisplays(): DisplayInfo[] {
    const primaryId = screen.getPrimaryDisplay().id
    return screen.getAllDisplays().map((d, idx) => mapDisplay(d, primaryId, idx))
  }

  getAssignment(): DisplayAssignment {
    return this.settingsRepo.getDisplayAssignment()
  }

  assign(assignment: DisplayAssignment): void {
    this.settingsRepo.setDisplayAssignment(assignment)
    this.syncTarget('audience', assignment.audienceDisplayId)
    this.syncTarget('stage', assignment.stageDisplayId)
  }

  restoreAssignedWindows(): void {
    const assignment = this.settingsRepo.getDisplayAssignment()
    this.syncTarget('audience', assignment.audienceDisplayId)
    this.syncTarget('stage', assignment.stageDisplayId)
  }

  openTestWindow(target: OutputTarget): void {
    const existing = this.windows.get(target)
    if (existing && !existing.isDestroyed()) {
      existing.show()
      existing.focus()
      return
    }

    const title = target === 'audience' ? 'Audience Output (Test)' : 'Stage Monitor (Test)'
    const win = new BrowserWindow({
      width: 960,
      height: 540,
      minWidth: 480,
      minHeight: 270,
      title,
      backgroundColor: '#000000',
      autoHideMenuBar: true,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })

    this.windows.set(target, win)
    this.windowModes.set(target, 'test')

    win.on('closed', () => {
      if (this.windows.get(target) === win) {
        this.windows.delete(target)
        this.windowModes.delete(target)
      }
    })

    this.loadTargetUrl(win, target)
  }

  closeTestWindow(target: OutputTarget): void {
    const mode = this.windowModes.get(target)
    if (mode !== 'test') return
    this.destroyTargetWindow(target)
  }

  onChange(listener: (displays: DisplayInfo[]) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getManagedWindows(): BrowserWindow[] {
    return Array.from(this.windows.values()).filter((w) => !w.isDestroyed())
  }

  dispose(): void {
    this.disposed = true
    if (this.hotPlugTimer !== null) {
      clearTimeout(this.hotPlugTimer)
      this.hotPlugTimer = null
    }
    screen.removeListener('display-added', this.handleScreenChange)
    screen.removeListener('display-removed', this.handleScreenChange)
    screen.removeListener('display-metrics-changed', this.handleScreenChange)

    for (const target of ['audience', 'stage'] as const) {
      this.destroyTargetWindow(target)
    }
    this.listeners.clear()
  }

  private reconcileAfterHotPlug(): void {
    const displays = this.listDisplays()
    const assignment = this.settingsRepo.getDisplayAssignment()
    this.syncTarget('audience', assignment.audienceDisplayId)
    this.syncTarget('stage', assignment.stageDisplayId)

    for (const listener of this.listeners) {
      listener(displays)
    }
  }

  private syncTarget(target: OutputTarget, displayId: number | null): void {
    const existing = this.windows.get(target)
    const mode = this.windowModes.get(target)

    if (displayId === null) {
      // Keep open test windows intact when unassigning HDMI
      if (mode === 'fullscreen') {
        this.destroyTargetWindow(target)
      }
      return
    }

    const display = screen.getAllDisplays().find((d) => d.id === displayId)
    if (!display) {
      // Display unplugged: safely close orphaned fullscreen window without touching LiveState
      if (mode === 'fullscreen') {
        this.destroyTargetWindow(target)
      }
      return
    }

    if (existing && !existing.isDestroyed() && mode === 'fullscreen') {
      existing.setBounds(display.bounds)
      existing.setFullScreen(true)
      return
    }

    // Replace any existing test window with the assigned fullscreen HDMI window
    if (existing && !existing.isDestroyed()) {
      this.destroyTargetWindow(target)
    }

    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      fullscreen: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      backgroundColor: '#000000',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })

    if (process.platform === 'darwin') {
      win.setAlwaysOnTop(true, 'screen-saver')
    }

    this.windows.set(target, win)
    this.windowModes.set(target, 'fullscreen')

    win.webContents.on('did-finish-load', () => {
      void win.webContents.insertCSS('html, body { cursor: none !important; overflow: hidden !important; }')
    })

    win.on('closed', () => {
      if (this.windows.get(target) === win) {
        this.windows.delete(target)
        this.windowModes.delete(target)
      }
    })

    this.loadTargetUrl(win, target)
  }

  private destroyTargetWindow(target: OutputTarget): void {
    const win = this.windows.get(target)
    this.windows.delete(target)
    this.windowModes.delete(target)
    if (win && !win.isDestroyed()) {
      win.destroy()
    }
  }

  private loadTargetUrl(win: BrowserWindow, target: OutputTarget): void {
    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${target}/index.html`)
    } else {
      void win.loadFile(join(__dirname, `../renderer/${target}/index.html`))
    }
  }
}

import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createInitialLiveState } from '@shared/schemas'
import { loadSnapshot, openDatabase, saveSnapshot } from '../../src/main/db/database'
import { SettingsRepository } from '../../src/main/db/repositories'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('Phase 5: Crash Recovery Exit Tracking', () => {
  it('defaults lastExitClean to true and detects unclean exit with snapshot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cs-recovery-'))
    tempDirs.push(dir)
    const db = openDatabase(join(dir, 'test.db'))
    const settings = new SettingsRepository(db)

    // First launch defaults to clean
    expect(settings.getLastExitClean()).toBe(true)

    // App marks session active (unclean until before-quit runs)
    settings.setLastExitClean(false)
    const state = createInitialLiveState(123456)
    state.live.title = 'Sunday Worship'
    state.live.slides = [
      { id: 's1', label: 'Verse 1', text: 'Amazing Grace' },
      { id: 's2', label: 'Verse 2', text: 'Twas grace that taught' }
    ]
    state.live.slideIndex = 1
    saveSnapshot(db, state)

    // Simulate restart without before-quit
    expect(settings.getLastExitClean()).toBe(false)
    const recovered = loadSnapshot(db)
    expect(recovered).not.toBeNull()
    expect(recovered?.live.title).toBe('Sunday Worship')
    expect(recovered?.live.slideIndex).toBe(1)

    // Clean exit resets flag
    settings.setLastExitClean(true)
    expect(settings.getLastExitClean()).toBe(true)

    db.close()
  })
})

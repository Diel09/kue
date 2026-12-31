import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { expect, test } from '@playwright/test'
import WebSocket from 'ws'
import { BibleRepository } from '../../src/main/db/bibleRepository'
import { openDatabase } from '../../src/main/db/database'
import { DeckRepository } from '../../src/main/db/deckRepository'
import { MediaRepository } from '../../src/main/db/mediaRepository'
import { RemoteSessionRepository } from '../../src/main/db/remoteSessionRepository'
import { ScheduleRepository, SettingsRepository } from '../../src/main/db/repositories'
import { SongRepository } from '../../src/main/db/songRepository'
import { AuthService } from '../../src/main/server/authService'
import { LanServer } from '../../src/main/server/lanServer'
import { DeckConverter } from '../../src/main/services/deckConverter'
import { MediaManager } from '../../src/main/services/mediaManager'
import { LiveStateStore } from '../../src/main/state/liveStateStore'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

interface TestHarness {
  dir: string
  baseUrl: string
  wsUrl: string
  store: LiveStateStore
  server: LanServer
  deckId: string
  operatorPin: string
  presenterPin: string
  close: () => Promise<void>
}

async function startHarness(): Promise<TestHarness> {
  const dir = mkdtempSync(join(tmpdir(), 'cs-e2e-'))
  const db = openDatabase(join(dir, 'test.db'))
  const settingsRepo = new SettingsRepository(db)
  const sessionRepo = new RemoteSessionRepository(db)
  const scheduleRepo = new ScheduleRepository(db)
  const songRepo = new SongRepository(db)
  const bibleRepo = new BibleRepository(db)
  const mediaRepo = new MediaRepository(db)
  const mediaManager = new MediaManager(dir, mediaRepo)
  const deckRepo = new DeckRepository(db)
  const deckConverter = new DeckConverter(dir, deckRepo)

  const { deckId } = deckConverter.createDeckDir()
  deckConverter.saveSlideBuffer(deckId, 0, TINY_PNG, '.png')
  deckConverter.finalizeDeck(deckId, 'pdf', 'E2E Deck', 1)

  const store = new LiveStateStore()
  store.dispatch(
    {
      type: 'preview.load',
      payload: {
        itemId: 'song-1',
        itemType: 'song',
        title: 'E2E Song',
        slides: [
          { id: 's1', label: 'V1', text: 'First Verse' },
          { id: 's2', label: 'V2', text: 'Second Verse' }
        ],
        slideIndex: 0
      }
    },
    'host'
  )
  store.dispatch({ type: 'live.push', payload: {} }, 'host')

  // Pick a free ephemeral port via port 0? LanServer validates min 1024, so pick random high port.
  const port = 41000 + Math.floor(Math.random() * 15000)
  const authService = new AuthService(sessionRepo)
  const server = new LanServer({
    store,
    settingsRepo,
    sessionRepo,
    scheduleRepo,
    songRepo,
    bibleRepo,
    mediaManager,
    deckConverter,
    authService,
    remoteDistDir: resolve(__dirname, '../../out/remote'),
    appVersion: '0.1.0'
  })

  await server.start({ port, bindAddress: '127.0.0.1' })
  const info = await server.getServerInfo()

  return {
    dir,
    baseUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    store,
    server,
    deckId,
    operatorPin: info.operatorPin,
    presenterPin: info.presenterPin,
    close: async () => {
      await server.stop()
      store.dispose()
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

async function pairToken(baseUrl: string, pin: string, label: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin, deviceLabel: label })
  })
  expect(res.ok).toBe(true)
  const body = (await res.json()) as { token: string }
  return body.token
}

function sendWsAndWait(
  ws: WebSocket,
  message: Record<string, unknown>,
  expectedType?: string
): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error('WS timeout')), 5000)
    const onMessage = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString('utf8')) as Record<string, unknown>
      if (!expectedType || parsed.type === expectedType || parsed.type === 'command.error') {
        clearTimeout(timer)
        ws.off('message', onMessage)
        resolvePromise(parsed)
      }
    }
    ws.on('message', onMessage)
    ws.send(JSON.stringify(message))
  })
}

test('operator pairs via UI, advances slides, and toggles blackout', async ({ page }) => {
  const harness = await startHarness()
  try {
    await page.goto(`${harness.baseUrl}/pair`)
    await page.getByPlaceholder('e.g. Sanctuary iPad').fill('QA iPad')
    await page.getByPlaceholder('000000').fill(harness.operatorPin)
    await page.locator('button[type="submit"]').click()

    await page.waitForURL('**/operator')
    await expect(page.getByText('First Verse').first()).toBeVisible()

    // Advance slide via UI button
    await page.getByRole('button', { name: /next/i }).click()
    await expect(page.getByText('Second Verse').first()).toBeVisible()
    expect(harness.store.getSnapshot().live.slideIndex).toBe(1)

    // Toggle Blackout
    await page.getByRole('button', { name: /black/i }).first().click()
    await expect.poll(() => harness.store.getSnapshot().safety.blackout).toBe(true)
  } finally {
    await harness.close()
  }
})

test('presenter RBAC, operatorLock, reconnect hydration, and deck slide auth', async () => {
  const harness = await startHarness()
  try {
    const presenterToken = await pairToken(harness.baseUrl, harness.presenterPin, 'Stage iPad')

    // Deck slide endpoint auth check
    const unauthSlide = await fetch(`${harness.baseUrl}/api/decks/${harness.deckId}/slides/0`)
    expect(unauthSlide.status).toBe(401)

    const authSlide = await fetch(
      `${harness.baseUrl}/api/decks/${harness.deckId}/slides/0?token=${encodeURIComponent(presenterToken)}`
    )
    expect(authSlide.status).toBe(200)
    expect(authSlide.headers.get('content-type')).toBe('image/png')

    // Presenter WS connect & auth.resume
    const ws = new WebSocket(harness.wsUrl)
    await new Promise<void>((res) => ws.once('open', () => res()))

    const snap = await sendWsAndWait(
      ws,
      { id: 'auth-1', type: 'auth.resume', payload: { token: presenterToken }, timestamp: Date.now() },
      'state.snapshot'
    )
    expect(snap.type).toBe('state.snapshot')

    // Presenter can advance slide
    const nextAck = await sendWsAndWait(
      ws,
      { id: 'cmd-next', type: 'live.next', payload: {}, timestamp: Date.now() },
      'command.ack'
    )
    expect(nextAck.type).toBe('command.ack')
    expect(harness.store.getSnapshot().live.slideIndex).toBe(1)

    // Presenter is blocked from Blackout (FORBIDDEN_ROLE)
    const blackoutErr = await sendWsAndWait(
      ws,
      { id: 'cmd-blk', type: 'live.setSafety', payload: { blackout: true }, timestamp: Date.now() },
      'command.error'
    )
    expect(blackoutErr.type).toBe('command.error')
    expect((blackoutErr.payload as { code: string }).code).toBe('FORBIDDEN_ROLE')

    // Host enables Operator Lock -> Presenter blocked with OPERATOR_LOCKED
    harness.store.dispatch({ type: 'host.setOperatorLock', payload: { locked: true } }, 'host')
    const lockErr = await sendWsAndWait(
      ws,
      { id: 'cmd-prev', type: 'live.prev', payload: {}, timestamp: Date.now() },
      'command.error'
    )
    expect(lockErr.type).toBe('command.error')
    expect((lockErr.payload as { code: string }).code).toBe('OPERATOR_LOCKED')

    ws.close()

    // Reconnect hydrates exact LiveState (slideIndex === 1, operatorLock === true)
    const ws2 = new WebSocket(harness.wsUrl)
    await new Promise<void>((res) => ws2.once('open', () => res()))
    const reSnap = await sendWsAndWait(
      ws2,
      { id: 'auth-2', type: 'auth.resume', payload: { token: presenterToken }, timestamp: Date.now() },
      'state.snapshot'
    )
    const reState = (reSnap.payload as { state: { live: { slideIndex: number }; operatorLock: boolean } }).state
    expect(reState.live.slideIndex).toBe(1)
    expect(reState.operatorLock).toBe(true)
    ws2.close()
  } finally {
    await harness.close()
  }
})

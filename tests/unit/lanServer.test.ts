import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import WebSocket from 'ws'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createInitialLiveState, type WsEventEnvelope } from '@shared/schemas'
import { BibleRepository } from '../../src/main/db/bibleRepository'
import { openDatabase } from '../../src/main/db/database'
import { MediaRepository } from '../../src/main/db/mediaRepository'
import { RemoteSessionRepository } from '../../src/main/db/remoteSessionRepository'
import { ScheduleRepository, SettingsRepository } from '../../src/main/db/repositories'
import { SongRepository } from '../../src/main/db/songRepository'
import { AuthService, hashSessionToken } from '../../src/main/server/authService'
import { LanServer } from '../../src/main/server/lanServer'
import { MediaManager } from '../../src/main/services/mediaManager'
import { LiveStateStore } from '../../src/main/state/liveStateStore'

function waitForEvent(
  ws: WebSocket,
  predicate: (env: WsEventEnvelope) => boolean,
  timeoutMs: number = 3000
): Promise<WsEventEnvelope> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeListener('message', onMsg)
      reject(new Error('Timed out waiting for WebSocket event'))
    }, timeoutMs)

    const onMsg = (data: WebSocket.RawData): void => {
      const env = JSON.parse(data.toString('utf8')) as WsEventEnvelope
      if (predicate(env)) {
        clearTimeout(timer)
        ws.removeListener('message', onMsg)
        resolve(env)
      }
    }

    ws.on('message', onMsg)
  })
}

describe('Phase 4: AuthService, RemoteSessionRepository & LanServer', () => {
  let tempDir: string
  let db: ReturnType<typeof openDatabase>
  let store: LiveStateStore
  let settingsRepo: SettingsRepository
  let sessionRepo: RemoteSessionRepository
  let scheduleRepo: ScheduleRepository
  let songRepo: SongRepository
  let bibleRepo: BibleRepository
  let mediaRepo: MediaRepository
  let mediaManager: MediaManager
  let authService: AuthService
  let server: LanServer
  let baseUrl: string
  let wsUrl: string

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'church-screen-p4-'))
    db = openDatabase(join(tempDir, 'test.db'))

    const initialState = createInitialLiveState(1000)
    initialState.preview = {
      itemId: 'song-1',
      itemType: 'song',
      title: 'Amazing Grace',
      slideIndex: 0,
      slides: [
        { id: 's1', label: 'V1', text: 'Amazing grace how sweet the sound' },
        { id: 's2', label: 'V2', text: 'Twas grace that taught my heart to fear' }
      ]
    }
    initialState.live = {
      ...initialState.live,
      itemId: 'song-1',
      itemType: 'song',
      title: 'Amazing Grace',
      slideIndex: 0,
      slides: initialState.preview.slides
    }

    store = new LiveStateStore({ initialState })
    settingsRepo = new SettingsRepository(db)
    sessionRepo = new RemoteSessionRepository(db)
    scheduleRepo = new ScheduleRepository(db)
    songRepo = new SongRepository(db)
    bibleRepo = new BibleRepository(db)
    mediaRepo = new MediaRepository(db)
    mediaManager = new MediaManager(tempDir, mediaRepo)
    authService = new AuthService(sessionRepo)

    // Seed sample song & Bible verses
    songRepo.save({
      title: 'Amazing Grace',
      author: 'John Newton',
      ccliNumber: '',
      defaultKey: 'G',
      bpm: null,
      copyright: '',
      notes: '',
      defaultThemeId: null,
      sections: [{ label: 'Verse 1', content: 'Amazing grace how sweet the sound' }],
      arrangements: []
    })

    bibleRepo.importTranslation({
      code: 'KJV',
      name: 'King James Version',
      isDefault: true,
      verses: [
        { book: 'John', chapter: 3, verse: 16, text: 'For God so loved the world' },
        { book: 'John', chapter: 3, verse: 17, text: 'For God sent not his Son' },
        { book: 'John', chapter: 4, verse: 1, text: 'When therefore the Lord knew' }
      ]
    })

    // Random available port using ephemeral test port range
    const port = 41000 + Math.floor(Math.random() * 10000)
    settingsRepo.setRemoteConfig({ port, bindAddress: '127.0.0.1' })

    server = new LanServer({
      store,
      settingsRepo,
      sessionRepo,
      scheduleRepo,
      songRepo,
      bibleRepo,
      mediaManager,
      authService,
      remoteDistDir: join(tempDir, 'nonexistent-dist')
    })

    await server.start()
    baseUrl = `http://127.0.0.1:${port}`
    wsUrl = `ws://127.0.0.1:${port}/ws`
  })

  afterEach(async () => {
    await server.stop()
    store.dispose()
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('verifies hashed PINs, distinct regeneration, and token hashing', () => {
    const pins = authService.getPins()
    expect(pins.operatorPin).toMatch(/^\d{6}$/)
    expect(pins.presenterPin).toMatch(/^\d{6}$/)
    expect(pins.operatorPin).not.toBe(pins.presenterPin)

    expect(authService.verifyPin(pins.operatorPin)).toBe('operator')
    expect(authService.verifyPin(pins.presenterPin)).toBe('presenter')
    expect(authService.verifyPin('0000')).toBeNull()

    const updated = authService.regeneratePins('operator')
    expect(updated.presenterPin).toBe(pins.presenterPin)
    expect(updated.operatorPin).not.toBe(updated.presenterPin)

    const { token, session } = authService.createSession('operator', 'iPad', '127.0.0.1')
    expect(session.tokenHash).toBe(hashSessionToken(token))
    expect(authService.authenticateToken(token)?.id).toBe(session.id)
    expect(authService.revokeSession(session.id)).toBe(true)
    expect(authService.authenticateToken(token)).toBeNull()
  })

  it('handles /api/health, /api/pair, and rate limits at 5 req / 30 s', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`)
    expect(healthRes.status).toBe(200)
    const health = (await healthRes.json()) as { status: string }
    expect(health.status).toBe('ok')

    // 5 failed attempts allowed (401), 6th attempt rate-limited (429)
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '999999', deviceLabel: 'Attacker' })
      })
      // Avoid 1-in-1M collision with actual PIN
      if (res.status !== 401) {
        expect(res.status).toBe(200)
      }
    }

    const limited = await fetch(`${baseUrl}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '999999', deviceLabel: 'Attacker' })
    })
    expect(limited.status).toBe(429)
  })

  it('enforces auth & RBAC on REST endpoints including Bible browse picker routes', async () => {
    const pins = authService.getPins()

    const unauth = await fetch(`${baseUrl}/api/state`)
    expect(unauth.status).toBe(401)

    const opPair = (await (
      await fetch(`${baseUrl}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pins.operatorPin, deviceLabel: 'Operator iPad' })
      })
    ).json()) as { token: string; role: string }
    expect(opPair.role).toBe('operator')

    const prPair = (await (
      await fetch(`${baseUrl}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pins.presenterPin, deviceLabel: 'Presenter Phone' })
      })
    ).json()) as { token: string; role: string }
    expect(prPair.role).toBe('presenter')

    // Presenter blocked from operator-only endpoints
    const prSongs = await fetch(`${baseUrl}/api/songs`, {
      headers: { Authorization: `Bearer ${prPair.token}` }
    })
    expect(prSongs.status).toBe(403)

    const prBible = await fetch(`${baseUrl}/api/bible/books`, {
      headers: { Authorization: `Bearer ${prPair.token}` }
    })
    expect(prBible.status).toBe(403)

    // Operator can browse translations, books, chapters, chapter, lookup & songs
    const trRes = await fetch(`${baseUrl}/api/bible/translations`, {
      headers: { Authorization: `Bearer ${opPair.token}` }
    })
    expect(trRes.status).toBe(200)
    const trData = (await trRes.json()) as { translations: Array<{ code: string }> }
    expect(trData.translations[0]?.code).toBe('KJV')

    const booksRes = await fetch(`${baseUrl}/api/bible/books?tr=KJV`, {
      headers: { Authorization: `Bearer ${opPair.token}` }
    })
    expect(booksRes.status).toBe(200)
    expect(((await booksRes.json()) as { books: string[] }).books).toEqual(['John'])

    const chRes = await fetch(`${baseUrl}/api/bible/chapters?book=John&tr=KJV`, {
      headers: { Authorization: `Bearer ${opPair.token}` }
    })
    expect(chRes.status).toBe(200)
    expect(((await chRes.json()) as { chapters: number[] }).chapters).toEqual([3, 4])

    const versesRes = await fetch(`${baseUrl}/api/bible/chapter?book=John&ch=3&tr=KJV`, {
      headers: { Authorization: `Bearer ${opPair.token}` }
    })
    expect(versesRes.status).toBe(200)
    expect(((await versesRes.json()) as { verses: unknown[] }).verses).toHaveLength(2)

    const songsRes = await fetch(`${baseUrl}/api/songs?q=Grace`, {
      headers: { Authorization: `Bearer ${opPair.token}` }
    })
    expect(songsRes.status).toBe(200)
    expect(((await songsRes.json()) as { songs: Array<{ title: string }> }).songs[0]?.title).toBe(
      'Amazing Grace'
    )
  })

  it('streams media with HTTP 206 Partial Content byte-range support', async () => {
    const srcFile = join(tempDir, 'sample.mp4')
    writeFileSync(srcFile, '0123456789ABCDEF')
    const [asset] = mediaManager.importFiles([srcFile])
    expect(asset).toBeDefined()

    const { token } = authService.createSession('operator', 'Tablet', '127.0.0.1')

    const rangeRes = await fetch(`${baseUrl}/api/media/${asset!.id}?token=${token}`, {
      headers: { Range: 'bytes=2-7' }
    })
    expect(rangeRes.status).toBe(206)
    expect(rangeRes.headers.get('content-range')).toBe('bytes 2-7/16')
    expect(await rangeRes.text()).toBe('234567')
  })

  it('enforces WebSocket RBAC, Operator Lock, and immediate Revoke', async () => {
    const op = authService.createSession('operator', 'Op Tablet', '127.0.0.1')
    const pr = authService.createSession('presenter', 'Pr Phone', '127.0.0.1')

    const opWs = new WebSocket(wsUrl)
    const prWs = new WebSocket(wsUrl)

    await Promise.all([
      new Promise((r) => opWs.once('open', r)),
      new Promise((r) => prWs.once('open', r))
    ])

    const opSnapPromise = waitForEvent(opWs, (e) => e.type === 'state.snapshot')
    opWs.send(JSON.stringify({ id: 'r1', type: 'auth.resume', payload: { token: op.token }, timestamp: Date.now() }))
    await opSnapPromise

    const prSnapPromise = waitForEvent(prWs, (e) => e.type === 'state.snapshot')
    prWs.send(JSON.stringify({ id: 'r2', type: 'auth.resume', payload: { token: pr.token }, timestamp: Date.now() }))
    await prSnapPromise

    // Presenter can advance live slide
    const prAck = waitForEvent(prWs, (e) => e.refId === 'c1')
    prWs.send(JSON.stringify({ id: 'c1', type: 'live.next', payload: {}, timestamp: Date.now() }))
    expect((await prAck).type).toBe('command.ack')
    expect(store.getSnapshot().live.slideIndex).toBe(1)

    // Presenter blocked from blackout
    const prForbidden = waitForEvent(prWs, (e) => e.refId === 'c2')
    prWs.send(
      JSON.stringify({ id: 'c2', type: 'live.setSafety', payload: { blackout: true }, timestamp: Date.now() })
    )
    const forbiddenEvt = await prForbidden
    expect(forbiddenEvt.type).toBe('command.error')
    expect((forbiddenEvt.payload as { code: string }).code).toBe('FORBIDDEN_ROLE')

    // Operator can toggle blackout
    const opAck = waitForEvent(opWs, (e) => e.refId === 'c3')
    opWs.send(
      JSON.stringify({ id: 'c3', type: 'live.setSafety', payload: { blackout: true }, timestamp: Date.now() })
    )
    expect((await opAck).type).toBe('command.ack')
    expect(store.getSnapshot().safety.blackout).toBe(true)

    // Host enables Operator Lock -> blocks 100% of remote mutations
    store.dispatch({ type: 'host.setOperatorLock', payload: { locked: true } }, 'host')

    const opLocked = waitForEvent(opWs, (e) => e.refId === 'c4')
    opWs.send(
      JSON.stringify({ id: 'c4', type: 'live.setSafety', payload: { blackout: false }, timestamp: Date.now() })
    )
    const lockedEvt = await opLocked
    expect(lockedEvt.type).toBe('command.error')
    expect((lockedEvt.payload as { code: string; message: string }).code).toBe('OPERATOR_LOCKED')
    expect((lockedEvt.payload as { code: string; message: string }).message).toBe(
      'Locked by Main Operator'
    )

    // Revoke disconnects socket with auth.revoked and rejects REST calls
    const revokedPromise = waitForEvent(opWs, (e) => e.type === 'auth.revoked')
    server.revokeDevice(op.session.id)
    await revokedPromise

    const afterRevoke = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${op.token}` }
    })
    expect(afterRevoke.status).toBe(401)

    opWs.close()
    prWs.close()
  })
})

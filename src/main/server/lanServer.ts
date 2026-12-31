import { createReadStream, existsSync, statSync } from 'fs'
import { resolve } from 'path'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import { WebSocketServer, WebSocket } from 'ws'
import { z } from 'zod'
import {
  CommandSchema,
  WsCommandEnvelopeSchema,
  type ConnectedDevice,
  type ErrorCode,
  type LiveState,
  type RemoteRole,
  type RemoteServerConfig,
  type RemoteServerInfo,
  type WsEventEnvelope
} from '@shared/schemas'
import { authorizeCommand } from '@shared/state'
import type { BibleRepository } from '../db/bibleRepository'
import type {
  RemoteSessionRecord,
  RemoteSessionRepository
} from '../db/remoteSessionRepository'
import type { ScheduleRepository, SettingsRepository } from '../db/repositories'
import type { SongRepository } from '../db/songRepository'
import type { DeckConverter } from '../services/deckConverter'
import type { MediaManager } from '../services/mediaManager'
import type { LiveStateStore } from '../state/liveStateStore'
import { AuthService } from './authService'
import { buildPairingUrls, generateQrDataUrl, listLanInterfaces } from './networkUtils'

const PairBodySchema = z.object({
  pin: z.string().min(4).max(6),
  deviceLabel: z.string().trim().min(1).max(64).default('Tablet')
})

const HEARTBEAT_INTERVAL_MS = 5_000
const HEARTBEAT_TIMEOUT_MS = 15_000

interface AuthenticatedSocket {
  ws: WebSocket
  deviceId: string | null
  role: RemoteRole | null
  ip: string | null
  lastHeardAt: number
}

export interface LanServerDeps {
  store: LiveStateStore
  settingsRepo: SettingsRepository
  sessionRepo: RemoteSessionRepository
  scheduleRepo: ScheduleRepository
  songRepo: SongRepository
  bibleRepo: BibleRepository
  mediaManager: MediaManager
  deckConverter?: DeckConverter
  authService: AuthService
  remoteDistDir?: string
  appVersion?: string
  onSchedulesChanged?: () => void
  onDevicesChanged?: (devices: ConnectedDevice[]) => void
}

function sendEvent(ws: WebSocket, event: WsEventEnvelope): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event))
  }
}

function sendError(ws: WebSocket, code: ErrorCode, message: string, refId?: string): void {
  sendEvent(ws, {
    type: 'command.error',
    refId,
    payload: { code, message },
    timestamp: Date.now()
  })
}

function extractBearerToken(request: FastifyRequest, allowQuery: boolean = false): string | null {
  const authHeader = request.headers.authorization
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) return token
  }
  if (allowQuery && request.query && typeof request.query === 'object') {
    const q = (request.query as Record<string, unknown>).token
    if (typeof q === 'string' && q.trim()) return q.trim()
  }
  return null
}

function parseRemoteIp(reqIp: string | undefined): string | null {
  if (!reqIp) return null
  return reqIp.replace(/^::ffff:/, '')
}

export class LanServer {
  private app: FastifyInstance | null = null
  private wss: WebSocketServer | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private unsubState: (() => void) | null = null
  private readonly clients = new Set<AuthenticatedSocket>()
  private config: RemoteServerConfig
  private running = false
  private lastError: string | undefined
  private readonly remoteDistDir: string
  private readonly appVersion: string

  constructor(private readonly deps: LanServerDeps) {
    this.config = deps.settingsRepo.getRemoteConfig()
    this.remoteDistDir = deps.remoteDistDir ?? resolve(__dirname, '../remote')
    this.appVersion = deps.appVersion ?? '0.1.0'
  }

  getConfig(): RemoteServerConfig {
    return { ...this.config }
  }

  isRunning(): boolean {
    return this.running
  }

  async start(overrideConfig?: RemoteServerConfig): Promise<void> {
    if (overrideConfig) {
      this.config = {
        port: overrideConfig.port,
        bindAddress: overrideConfig.bindAddress.trim() || '0.0.0.0'
      }
      this.deps.settingsRepo.setRemoteConfig(this.config)
    }

    await this.stop()
    this.lastError = undefined

    const app = Fastify({ logger: false })

    await app.register(rateLimit, {
      global: false
    })

    // Health
    app.get('/api/health', async () => ({
      status: 'ok',
      version: this.appVersion,
      appName: 'KUE'
    }))

    // Pairing (rate-limited: 5 req / 30 s per IP)
    app.post(
      '/api/pair',
      {
        config: {
          rateLimit: {
            max: 5,
            timeWindow: '30 seconds'
          }
        }
      },
      async (request, reply) => {
        const parsed = PairBodySchema.safeParse(request.body)
        if (!parsed.success) {
          return reply.code(400).send({
            code: 'VALIDATION_ERROR',
            message: 'Enter a valid 4–6 digit PIN and device label.'
          })
        }

        const role = this.deps.authService.verifyPin(parsed.data.pin)
        if (!role) {
          return reply.code(401).send({
            code: 'UNAUTHORIZED',
            message: 'Invalid PIN. Check the pairing screen on the Host Console.'
          })
        }

        const ip = parseRemoteIp(request.ip)
        const { token, session } = this.deps.authService.createSession(
          role,
          parsed.data.deviceLabel,
          ip
        )

        this.broadcastDevicesUpdated()

        return reply.send({
          token,
          deviceId: session.id,
          role: session.role
        })
      }
    )

    // Helper for REST auth
    const requireAuth = (
      request: FastifyRequest,
      reply: FastifyReply,
      options?: { role?: RemoteRole; allowQuery?: boolean }
    ): RemoteSessionRecord | null => {
      const token = extractBearerToken(request, options?.allowQuery ?? false)
      const session = this.deps.authService.authenticateToken(token)
      if (!session) {
        void reply.code(401).send({
          code: 'UNAUTHORIZED',
          message: 'Missing or revoked session token.'
        })
        return null
      }
      if (options?.role && session.role !== options.role) {
        void reply.code(403).send({
          code: 'FORBIDDEN_ROLE',
          message: `This endpoint requires the "${options.role}" role.`
        })
        return null
      }
      this.deps.authService.touchSession(session.id, parseRemoteIp(request.ip))
      return session
    }

    // Hydration snapshot
    app.get('/api/state', async (request, reply) => {
      const session = requireAuth(request, reply)
      if (!session) return
      const state = this.deps.store.getSnapshot()
      const activeSchedule = state.activeScheduleId
        ? this.deps.scheduleRepo.getById(state.activeScheduleId)
        : null
      return reply.send({ state, activeSchedule, role: session.role, deviceId: session.id })
    })

    // Songs (Operator only)
    app.get('/api/songs', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const query = String((request.query as Record<string, unknown>).q ?? '').trim()
      const results = query
        ? this.deps.songRepo.search(query, 50)
        : this.deps.songRepo.list(50)
      return reply.send({ songs: results })
    })

    app.get('/api/songs/:id', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const { id } = request.params as { id: string }
      const song = this.deps.songRepo.getById(id)
      if (!song) {
        return reply.code(404).send({ code: 'NOT_FOUND', message: 'Song not found.' })
      }
      return reply.send(song)
    })

    // Bible browse & search (Operator only)
    app.get('/api/bible/translations', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      return reply.send({ translations: this.deps.bibleRepo.listTranslations() })
    })

    app.get('/api/bible/books', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const tr = (request.query as Record<string, unknown>).tr
      const translationCode = typeof tr === 'string' ? tr : undefined
      return reply.send({ books: this.deps.bibleRepo.listBooks(translationCode) })
    })

    app.get('/api/bible/chapters', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const q = request.query as Record<string, unknown>
      const book = typeof q.book === 'string' ? q.book.trim() : ''
      const tr = typeof q.tr === 'string' ? q.tr : undefined
      if (!book) {
        return reply.code(400).send({ code: 'VALIDATION_ERROR', message: 'Missing book parameter.' })
      }
      return reply.send({ chapters: this.deps.bibleRepo.listChapters(book, tr) })
    })

    app.get('/api/bible/chapter', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const q = request.query as Record<string, unknown>
      const book = typeof q.book === 'string' ? q.book.trim() : ''
      const chapterNum = Number(q.ch)
      const tr = typeof q.tr === 'string' ? q.tr : undefined
      if (!book || !Number.isInteger(chapterNum) || chapterNum <= 0) {
        return reply.code(400).send({
          code: 'VALIDATION_ERROR',
          message: 'Valid book and ch query parameters are required.'
        })
      }
      return reply.send({ verses: this.deps.bibleRepo.getChapter(book, chapterNum, tr) })
    })

    app.get('/api/bible/lookup', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const q = request.query as Record<string, unknown>
      const ref = typeof q.ref === 'string' ? q.ref.trim() : ''
      const tr = typeof q.tr === 'string' ? q.tr : undefined
      if (!ref) {
        return reply.code(400).send({ code: 'VALIDATION_ERROR', message: 'Missing ref parameter.' })
      }
      const result = this.deps.bibleRepo.lookupReference(ref, tr)
      if (!result) {
        return reply.code(404).send({ code: 'NOT_FOUND', message: 'Scripture reference not found.' })
      }
      return reply.send(result)
    })

    app.get('/api/bible/search', async (request, reply) => {
      if (!requireAuth(request, reply, { role: 'operator' })) return
      const q = request.query as Record<string, unknown>
      const searchText = typeof q.q === 'string' ? q.q.trim() : ''
      const tr = typeof q.tr === 'string' ? q.tr : undefined
      if (!searchText) {
        return reply.send({ results: [] })
      }
      return reply.send({ results: this.deps.bibleRepo.search(searchText, tr, 50) })
    })

    // Media streaming with HTTP 206 Partial Content byte-range support
    app.get('/api/media/:id', async (request, reply) => {
      if (!requireAuth(request, reply, { allowQuery: true })) return
      const { id } = request.params as { id: string }
      const resolved = this.deps.mediaManager.resolveAssetFile(id)
      if (!resolved) {
        return reply.code(404).send({ code: 'NOT_FOUND', message: 'Media asset not found.' })
      }
      return this.streamFileWithRange(request, reply, resolved.absPath, resolved.mimeType)
    })

    app.get('/api/media/:id/thumb', async (request, reply) => {
      if (!requireAuth(request, reply, { allowQuery: true })) return
      const { id } = request.params as { id: string }
      const resolved = this.deps.mediaManager.resolveThumbFile(id)
      if (!resolved) {
        return reply.code(404).send({ code: 'NOT_FOUND', message: 'Thumbnail not found.' })
      }
      const stat = statSync(resolved.absPath)
      reply
        .code(200)
        .header('Content-Type', resolved.mimeType)
        .header('Content-Length', stat.size)
        .header('Cache-Control', 'private, max-age=3600')
      return reply.send(createReadStream(resolved.absPath))
    })

    // Deck slide image streaming (PDF/PPTX cached slides)
    app.get('/api/decks/:id/slides/:index', async (request, reply) => {
      if (!requireAuth(request, reply, { allowQuery: true })) return
      if (!this.deps.deckConverter) {
        return reply.code(404).send({
          code: 'NOT_FOUND',
          message: 'Deck service is not initialized.'
        })
      }
      const { id, index } = request.params as { id: string; index: string }
      const slideIndex = Number.parseInt(index, 10)
      if (!Number.isInteger(slideIndex) || slideIndex < 0) {
        return reply.code(400).send({
          code: 'VALIDATION_ERROR',
          message: 'Slide index must be a non-negative integer.'
        })
      }
      const resolved = this.deps.deckConverter.resolveSlideFile(id, slideIndex)
      if (!resolved) {
        return reply.code(404).send({ code: 'NOT_FOUND', message: 'Deck slide not found.' })
      }
      const stat = statSync(resolved.absPath)
      reply
        .code(200)
        .header('Content-Type', resolved.mimeType)
        .header('Content-Length', stat.size)
        .header('Cache-Control', 'private, max-age=3600')
      return reply.send(createReadStream(resolved.absPath))
    })

    const hasRemoteDist = existsSync(this.remoteDistDir)
    // Static remote SPA serving
    if (hasRemoteDist) {
      await app.register(fastifyStatic, {
        root: this.remoteDistDir,
        prefix: '/',
        wildcard: false
      })
    }

    const serveSpaIndex = (_request: FastifyRequest, reply: FastifyReply) => {
      if (!existsSync(resolve(this.remoteDistDir, 'index.html'))) {
        return reply
          .code(503)
          .type('text/html')
          .send(
            '<h1>KUE Remote not built</h1><p>Run <code>pnpm build:remote</code> to build the tablet web app.</p>'
          )
      }
      return reply.sendFile('index.html')
    }

    const spaRoutes = hasRemoteDist
      ? ['/pair', '/operator', '/presenter', '/stage']
      : ['/', '/pair', '/operator', '/presenter', '/stage']
    for (const routePath of spaRoutes) {
      app.get(routePath, serveSpaIndex)
    }

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ code: 'NOT_FOUND', message: 'Endpoint not found.' })
      }
      return serveSpaIndex(request, reply)
    })

    // Attach WebSocket server onto Fastify's raw Node HTTP server
    const wss = new WebSocketServer({ server: app.server, path: '/ws' })
    wss.on('connection', (ws, req) => {
      this.handleWsConnection(ws, parseRemoteIp(req.socket.remoteAddress))
    })

    try {
      await app.listen({ port: this.config.port, host: this.config.bindAddress })
      this.app = app
      this.wss = wss
      this.running = true

      this.unsubState = this.deps.store.subscribe((state) => {
        this.broadcastStateSnapshot(state)
      })

      this.heartbeatTimer = setInterval(() => {
        this.checkHeartbeats()
      }, HEARTBEAT_INTERVAL_MS)
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Failed to start LAN server.'
      this.running = false
      wss.close()
      await app.close().catch(() => {})
      throw err
    }
  }

  async stop(): Promise<void> {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    this.unsubState?.()
    this.unsubState = null

    for (const client of this.clients) {
      try {
        client.ws.terminate()
      } catch {
        // ignore
      }
    }
    this.clients.clear()

    if (this.wss) {
      const server = this.wss
      this.wss = null
      await new Promise<void>((res) => server.close(() => res()))
    }

    if (this.app) {
      const app = this.app
      this.app = null
      await app.close().catch(() => {})
    }

    this.running = false
  }

  async getServerInfo(): Promise<RemoteServerInfo> {
    const interfaces = listLanInterfaces()
    const urls = buildPairingUrls(this.config.port, this.config.bindAddress, interfaces)
    const primaryUrl = urls[0] ?? `http://127.0.0.1:${this.config.port}/pair`
    const qrDataUrl = await generateQrDataUrl(primaryUrl)
    const pins = this.deps.authService.getPins()

    return {
      running: this.running,
      urls,
      port: this.config.port,
      bindAddress: this.config.bindAddress,
      interfaces,
      operatorPin: pins.operatorPin,
      presenterPin: pins.presenterPin,
      qrDataUrl,
      error: this.lastError
    }
  }

  regeneratePins(role?: RemoteRole): { operatorPin: string; presenterPin: string } {
    return this.deps.authService.regeneratePins(role)
  }

  listDevices(): ConnectedDevice[] {
    const onlineDeviceIds = new Set<string>()
    for (const client of this.clients) {
      if (client.deviceId && client.ws.readyState === WebSocket.OPEN) {
        onlineDeviceIds.add(client.deviceId)
      }
    }
    return this.deps.sessionRepo.listActive().map((s) => ({
      id: s.id,
      deviceLabel: s.deviceLabel,
      role: s.role,
      lastIp: s.lastIp,
      lastSeenAt: s.lastSeenAt,
      online: onlineDeviceIds.has(s.id)
    }))
  }

  revokeDevice(deviceId: string): boolean {
    const revoked = this.deps.authService.revokeSession(deviceId)
    for (const client of Array.from(this.clients)) {
      if (client.deviceId === deviceId) {
        sendEvent(client.ws, {
          type: 'auth.revoked',
          payload: { reason: 'Revoked by Host Operator' },
          timestamp: Date.now()
        })
        client.ws.close(4001, 'Session revoked')
        this.clients.delete(client)
      }
    }
    this.broadcastDevicesUpdated()
    return revoked
  }

  private streamFileWithRange(
    request: FastifyRequest,
    reply: FastifyReply,
    absPath: string,
    mimeType: string
  ) {
    const stat = statSync(absPath)
    const fileSize = stat.size
    const rangeHeader = request.headers.range

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
      if (!match) {
        return reply.code(416).header('Content-Range', `bytes */${fileSize}`).send()
      }
      const startStr = match[1]
      const endStr = match[2]
      const start = startStr ? Number.parseInt(startStr, 10) : 0
      const end = endStr ? Math.min(Number.parseInt(endStr, 10), fileSize - 1) : fileSize - 1

      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
        return reply.code(416).header('Content-Range', `bytes */${fileSize}`).send()
      }

      const chunkSize = end - start + 1
      reply
        .code(206)
        .header('Content-Type', mimeType)
        .header('Content-Length', chunkSize)
        .header('Content-Range', `bytes ${start}-${end}/${fileSize}`)
        .header('Accept-Ranges', 'bytes')
        .header('Cache-Control', 'no-cache')
      return reply.send(createReadStream(absPath, { start, end }))
    }

    reply
      .code(200)
      .header('Content-Type', mimeType)
      .header('Content-Length', fileSize)
      .header('Accept-Ranges', 'bytes')
      .header('Cache-Control', 'no-cache')
    return reply.send(createReadStream(absPath))
  }

  private handleWsConnection(ws: WebSocket, ip: string | null): void {
    const client: AuthenticatedSocket = {
      ws,
      deviceId: null,
      role: null,
      ip,
      lastHeardAt: Date.now()
    }
    this.clients.add(client)

    ws.on('message', (data) => {
      client.lastHeardAt = Date.now()
      let raw: unknown
      try {
        raw = JSON.parse(data.toString('utf8'))
      } catch {
        sendError(ws, 'VALIDATION_ERROR', 'Malformed JSON message.')
        return
      }
      this.handleWsMessage(client, raw)
    })

    ws.on('close', () => {
      const wasAuthed = client.deviceId !== null
      this.clients.delete(client)
      if (wasAuthed) {
        this.broadcastDevicesUpdated()
      }
    })

    ws.on('error', () => {
      this.clients.delete(client)
    })
  }

  private handleWsMessage(client: AuthenticatedSocket, raw: unknown): void {
    if (!raw || typeof raw !== 'object') {
      sendError(client.ws, 'VALIDATION_ERROR', 'Expected JSON object envelope.')
      return
    }

    const msg = raw as Record<string, unknown>
    const type = msg.type
    const refId = typeof msg.id === 'string' ? msg.id : undefined

    // Heartbeat ping
    if (type === 'ping') {
      if (client.deviceId) {
        this.deps.authService.touchSession(client.deviceId, client.ip)
      }
      sendEvent(client.ws, {
        type: 'pong',
        refId,
        payload: { now: Date.now() },
        timestamp: Date.now()
      })
      return
    }

    // Session resume / auth
    if (type === 'auth.resume') {
      const payload = msg.payload as Record<string, unknown> | undefined
      const token = typeof payload?.token === 'string' ? payload.token : null
      const session = this.deps.authService.authenticateToken(token)
      if (!session) {
        sendEvent(client.ws, {
          type: 'auth.revoked',
          refId,
          payload: { reason: 'Invalid or revoked session token' },
          timestamp: Date.now()
        })
        client.ws.close(4001, 'Unauthorized')
        return
      }

      client.deviceId = session.id
      client.role = session.role
      this.deps.authService.touchSession(session.id, client.ip)

      const state = this.deps.store.getSnapshot()
      sendEvent(client.ws, {
        type: 'state.snapshot',
        version: state.version,
        refId,
        payload: {
          state,
          role: session.role,
          deviceId: session.id,
          deviceLabel: session.deviceLabel
        },
        timestamp: Date.now()
      })
      this.broadcastDevicesUpdated()
      return
    }

    // Require authenticated socket for all commands
    if (!client.deviceId || !client.role) {
      sendError(client.ws, 'UNAUTHORIZED', 'Authenticate with auth.resume first.', refId)
      return
    }

    const envParsed = WsCommandEnvelopeSchema.safeParse(raw)
    if (!envParsed.success) {
      sendError(client.ws, 'VALIDATION_ERROR', 'Invalid WebSocket command envelope.', refId)
      return
    }

    const cmdParsed = CommandSchema.safeParse({
      type: envParsed.data.type,
      payload: envParsed.data.payload
    })
    if (!cmdParsed.success) {
      sendError(
        client.ws,
        'VALIDATION_ERROR',
        cmdParsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        refId
      )
      return
    }

    const command = cmdParsed.data
    const snapshot = this.deps.store.getSnapshot()
    const auth = authorizeCommand(client.role, command.type, snapshot.operatorLock)
    if (!auth.allowed) {
      sendError(client.ws, auth.code, auth.message, refId)
      return
    }

    this.deps.authService.touchSession(client.deviceId, client.ip)

    // Handle schedule side-effect commands directly
    if (command.type === 'schedule.reorder') {
      this.deps.scheduleRepo.reorderItems(command.payload.scheduleId, command.payload.orderedItemIds)
      this.deps.onSchedulesChanged?.()
      sendEvent(client.ws, {
        type: 'command.ack',
        version: snapshot.version,
        refId,
        payload: { ok: true },
        timestamp: Date.now()
      })
      return
    }

    if (command.type === 'schedule.addItem') {
      this.deps.scheduleRepo.addItem({
        scheduleId: command.payload.scheduleId,
        itemType: command.payload.itemType,
        refId: command.payload.refId ?? null,
        insertIndex: command.payload.insertIndex
      })
      this.deps.onSchedulesChanged?.()
      sendEvent(client.ws, {
        type: 'command.ack',
        version: snapshot.version,
        refId,
        payload: { ok: true },
        timestamp: Date.now()
      })
      return
    }

    if (command.type === 'schedule.removeItem') {
      this.deps.scheduleRepo.removeItem(command.payload.itemId)
      this.deps.onSchedulesChanged?.()
      sendEvent(client.ws, {
        type: 'command.ack',
        version: snapshot.version,
        refId,
        payload: { ok: true },
        timestamp: Date.now()
      })
      return
    }

    const result = this.deps.store.dispatch(command, client.role)
    if (!result.ok) {
      sendError(client.ws, result.code, result.message, refId)
      return
    }

    sendEvent(client.ws, {
      type: 'command.ack',
      version: result.version,
      refId,
      payload: { ok: true },
      timestamp: Date.now()
    })
  }

  private checkHeartbeats(): void {
    const now = Date.now()
    let changed = false
    for (const client of Array.from(this.clients)) {
      if (now - client.lastHeardAt > HEARTBEAT_TIMEOUT_MS) {
        if (client.deviceId !== null) changed = true
        this.clients.delete(client)
        try {
          client.ws.terminate()
        } catch {
          // ignore
        }
      }
    }
    if (changed) {
      this.broadcastDevicesUpdated()
    }
  }

  private broadcastStateSnapshot(state: LiveState): void {
    const event: WsEventEnvelope = {
      type: 'state.snapshot',
      version: state.version,
      payload: { state },
      timestamp: Date.now()
    }
    const encoded = JSON.stringify(event)
    for (const client of this.clients) {
      if (client.deviceId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(encoded)
      }
    }
  }

  private broadcastDevicesUpdated(): void {
    const devices = this.listDevices()
    this.deps.onDevicesChanged?.(devices)

    const event: WsEventEnvelope = {
      type: 'devices.updated',
      payload: { devices },
      timestamp: Date.now()
    }
    const encoded = JSON.stringify(event)
    for (const client of this.clients) {
      if (client.deviceId && client.role === 'operator' && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(encoded)
      }
    }
  }
}

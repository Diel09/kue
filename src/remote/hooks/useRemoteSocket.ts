import { useCallback, useEffect, useRef } from 'react'
import type { HostOrClientCommand, LiveState, WsEventEnvelope } from '@shared/schemas'
import { useRemoteStore } from '../store/remoteStore'

const BACKOFF_MS = [250, 500, 1000, 2000, 5000]
const HEARTBEAT_INTERVAL_MS = 5000

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export interface RemoteCommandResult {
  ok: boolean
  code?: string
  message?: string
}

export function useRemoteSocket(onRevoked?: () => void) {
  const token = useRemoteStore((s) => s.token)
  const setLiveState = useRemoteStore((s) => s.setLiveState)
  const setConnectionStatus = useRemoteStore((s) => s.setConnectionStatus)
  const setLastError = useRemoteStore((s) => s.setLastError)
  const clearSession = useRemoteStore((s) => s.clearSession)
  const hydrateFromApi = useRemoteStore((s) => s.hydrateFromApi)

  const wsRef = useRef<WebSocket | null>(null)
  const onRevokedRef = useRef(onRevoked)
  onRevokedRef.current = onRevoked
  const retryRef = useRef(0)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pendingRef = useRef(
    new Map<string, { resolve: (res: RemoteCommandResult) => void; timeout: ReturnType<typeof setTimeout> }>()
  )

  useEffect(() => {
    if (!token) {
      setConnectionStatus('disconnected')
      return
    }

    let disposed = false

    const clearTimers = (): void => {
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
      if (heartbeatTimerRef.current !== null) {
        clearInterval(heartbeatTimerRef.current)
        heartbeatTimerRef.current = null
      }
    }

    const rejectPending = (message: string): void => {
      for (const entry of pendingRef.current.values()) {
        clearTimeout(entry.timeout)
        entry.resolve({ ok: false, message })
      }
      pendingRef.current.clear()
    }

    const connect = (): void => {
      if (disposed) return
      clearTimers()
      setConnectionStatus(retryRef.current === 0 ? 'connecting' : 'reconnecting')

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`)
      wsRef.current = ws

      ws.onopen = () => {
        if (disposed) {
          ws.close()
          return
        }
        ws.send(
          JSON.stringify({
            id: randomId(),
            type: 'auth.resume',
            payload: { token },
            timestamp: Date.now()
          })
        )

        heartbeatTimerRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                id: randomId(),
                type: 'ping',
                payload: {},
                timestamp: Date.now()
              })
            )
          }
        }, HEARTBEAT_INTERVAL_MS)
      }

      ws.onmessage = (event) => {
        let env: WsEventEnvelope
        try {
          env = JSON.parse(String(event.data)) as WsEventEnvelope
        } catch {
          return
        }

        if (env.type === 'state.snapshot') {
          retryRef.current = 0
          setConnectionStatus('connected')
          setLastError(null)
          const payload = env.payload as { state?: LiveState } | undefined
          if (payload?.state) {
            setLiveState(payload.state)
          }
          void hydrateFromApi()
          return
        }

        if (env.type === 'command.ack' && env.refId) {
          const pending = pendingRef.current.get(env.refId)
          if (pending) {
            clearTimeout(pending.timeout)
            pendingRef.current.delete(env.refId)
            pending.resolve({ ok: true })
          }
          return
        }

        if (env.type === 'command.error') {
          const payload = env.payload as { code?: string; message?: string } | undefined
          const message = payload?.message ?? 'Command rejected.'
          setLastError(message)
          if (env.refId) {
            const pending = pendingRef.current.get(env.refId)
            if (pending) {
              clearTimeout(pending.timeout)
              pendingRef.current.delete(env.refId)
              pending.resolve({ ok: false, code: payload?.code, message })
            }
          }
          return
        }

        if (env.type === 'auth.revoked') {
          disposed = true
          clearTimers()
          rejectPending('Session revoked')
          clearSession()
          onRevokedRef.current?.()
        }
      }

      ws.onclose = () => {
        if (disposed) return
        clearTimers()
        rejectPending('Connection lost')
        setConnectionStatus('reconnecting')
        const delay = BACKOFF_MS[Math.min(retryRef.current, BACKOFF_MS.length - 1)] ?? 5000
        retryRef.current += 1
        reconnectTimerRef.current = setTimeout(connect, delay)
      }

      ws.onerror = () => {
        // onclose handles backoff reconnect
      }
    }

    connect()

    return () => {
      disposed = true
      clearTimers()
      rejectPending('Socket closed')
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [token, setLiveState, setConnectionStatus, setLastError, clearSession, hydrateFromApi])

  const sendCommand = useCallback(
    (command: HostOrClientCommand): Promise<RemoteCommandResult> => {
      const ws = wsRef.current
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        const msg = 'Not connected to Host Console.'
        setLastError(msg)
        return Promise.resolve({ ok: false, message: msg })
      }
      const id = randomId()
      setLastError(null)
      return new Promise((resolve) => {
        const timeout = setTimeout(() => {
          pendingRef.current.delete(id)
          resolve({ ok: false, message: 'Command timed out.' })
        }, 4000)
        pendingRef.current.set(id, { resolve, timeout })
        ws.send(
          JSON.stringify({
            id,
            type: command.type,
            payload: command.payload,
            timestamp: Date.now()
          })
        )
      })
    },
    [setLastError]
  )

  return { sendCommand }
}

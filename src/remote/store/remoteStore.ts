import { create } from 'zustand'
import type { LiveState, RemoteRole, ScheduleWithItems } from '@shared/schemas'

const STORAGE_KEY = 'church_screen_remote_session_v1'

interface StoredSession {
  token: string
  role: RemoteRole
  deviceId: string
  deviceLabel: string
}

function loadStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredSession>
    if (
      typeof parsed.token === 'string' &&
      (parsed.role === 'operator' || parsed.role === 'presenter') &&
      typeof parsed.deviceId === 'string'
    ) {
      return {
        token: parsed.token,
        role: parsed.role,
        deviceId: parsed.deviceId,
        deviceLabel: typeof parsed.deviceLabel === 'string' ? parsed.deviceLabel : 'Tablet'
      }
    }
    return null
  } catch {
    return null
  }
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

interface RemoteStoreState {
  token: string | null
  role: RemoteRole | null
  deviceId: string | null
  deviceLabel: string
  liveState: LiveState | null
  activeSchedule: ScheduleWithItems | null
  connectionStatus: ConnectionStatus
  lastError: string | null

  setSession: (session: StoredSession) => void
  clearSession: () => void
  setLiveState: (state: LiveState) => void
  setActiveSchedule: (schedule: ScheduleWithItems | null) => void
  setConnectionStatus: (status: ConnectionStatus) => void
  setLastError: (error: string | null) => void
  hydrateFromApi: () => Promise<void>
}

const initial = loadStoredSession()

export const useRemoteStore = create<RemoteStoreState>((set, get) => ({
  token: initial?.token ?? null,
  role: initial?.role ?? null,
  deviceId: initial?.deviceId ?? null,
  deviceLabel: initial?.deviceLabel ?? 'Tablet',
  liveState: null,
  activeSchedule: null,
  connectionStatus: 'disconnected',
  lastError: null,

  setSession: (session) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
    } catch {
      // ignore storage errors
    }
    set({
      token: session.token,
      role: session.role,
      deviceId: session.deviceId,
      deviceLabel: session.deviceLabel,
      lastError: null
    })
  },

  clearSession: () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore storage errors
    }
    set({
      token: null,
      role: null,
      deviceId: null,
      liveState: null,
      activeSchedule: null,
      connectionStatus: 'disconnected'
    })
  },

  setLiveState: (liveState) => set({ liveState }),
  setActiveSchedule: (activeSchedule) => set({ activeSchedule }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setLastError: (lastError) => set({ lastError }),

  hydrateFromApi: async () => {
    const token = get().token
    if (!token) return
    try {
      const res = await fetch('/api/state', {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (res.status === 401) {
        get().clearSession()
        return
      }
      if (!res.ok) return
      const data = (await res.json()) as {
        state: LiveState
        activeSchedule: ScheduleWithItems | null
      }
      set({
        liveState: data.state,
        activeSchedule: data.activeSchedule ?? null
      })
    } catch {
      // WS reconnect will re-hydrate
    }
  }
}))

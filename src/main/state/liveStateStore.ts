import {
  CommandSchema,
  createInitialLiveState,
  type CommandResult,
  type LiveState,
  type Role
} from '@shared/schemas'
import { authorizeCommand, reduceLiveState } from '@shared/state'

export type StateListener = (state: LiveState) => void

export interface LiveStateStoreOptions {
  initialState?: LiveState
  onPersist?: (state: LiveState) => void
  persistDebounceMs?: number
}

export class LiveStateStore {
  private state: LiveState
  private readonly listeners = new Set<StateListener>()
  private readonly onPersist?: (state: LiveState) => void
  private readonly persistDebounceMs: number
  private persistTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: LiveStateStoreOptions = {}) {
    this.state = options.initialState ?? createInitialLiveState()
    this.onPersist = options.onPersist
    this.persistDebounceMs = options.persistDebounceMs ?? 200
  }

  getSnapshot(): LiveState {
    return this.state
  }

  replaceState(nextState: LiveState): void {
    this.state = nextState
    this.emit()
    this.schedulePersist()
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  dispatch(rawCommand: unknown, role: Role = 'host', now: number = Date.now()): CommandResult {
    const parsed = CommandSchema.safeParse(rawCommand)
    if (!parsed.success) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      }
    }

    const command = parsed.data
    const auth = authorizeCommand(role, command.type, this.state.operatorLock)
    if (!auth.allowed) {
      return {
        ok: false,
        code: auth.code,
        message: auth.message
      }
    }

    const nextState = reduceLiveState(this.state, command, now)
    if (nextState !== this.state) {
      this.state = nextState
      this.emit()
      this.schedulePersist()
    }

    return {
      ok: true,
      version: this.state.version,
      state: this.state
    }
  }

  flushPersist(): void {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    this.onPersist?.(this.state)
  }

  dispose(): void {
    this.flushPersist()
    this.listeners.clear()
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state)
    }
  }

  private schedulePersist(): void {
    if (!this.onPersist) return
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer)
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null
      this.onPersist?.(this.state)
    }, this.persistDebounceMs)
  }
}

import { useEffect } from 'react'
import type { HostOrClientCommand, LiveState } from '@shared/schemas'

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

export interface ShortcutOptions {
  liveState: LiveState | null
  disabled?: boolean
  dispatch: (command: HostOrClientCommand) => Promise<unknown>
}

export function useKeyboardShortcuts({ liveState, disabled = false, dispatch }: ShortcutOptions): void {
  useEffect(() => {
    if (disabled || !liveState) return

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return

      switch (e.key) {
        case 'ArrowRight':
        case 'PageDown':
        case ' ':
          e.preventDefault()
          void dispatch({ type: 'live.next', payload: {} })
          break
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault()
          void dispatch({ type: 'live.prev', payload: {} })
          break
        case 'Enter':
        case 'F5':
          e.preventDefault()
          void dispatch({ type: 'live.push', payload: {} })
          break
        case 'b':
        case 'B':
          e.preventDefault()
          void dispatch({
            type: 'live.setSafety',
            payload: { blackout: !liveState.safety.blackout }
          })
          break
        case 'c':
        case 'C':
          e.preventDefault()
          void dispatch({
            type: 'live.setSafety',
            payload: { clearText: !liveState.safety.clearText }
          })
          break
        case 'l':
        case 'L':
          e.preventDefault()
          void dispatch({
            type: 'live.setSafety',
            payload: { logo: !liveState.safety.logo }
          })
          break
        case 'f':
        case 'F':
          e.preventDefault()
          void dispatch({
            type: 'live.setSafety',
            payload: { freeze: !liveState.safety.freeze }
          })
          break
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [liveState, disabled, dispatch])
}

import { useEffect, useRef } from 'react'

/**
 * Keeps the tablet/iPad screen awake while presenting or operating.
 */
export function useWakeLock(enabled: boolean = true): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return

    let active = true

    const requestLock = async (): Promise<void> => {
      if (!active || document.visibilityState !== 'visible') return
      try {
        sentinelRef.current = await navigator.wakeLock.request('screen')
      } catch {
        // Browsers may reject wake lock in low-battery or non-HTTPS contexts
      }
    }

    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible') {
        void requestLock()
      }
    }

    void requestLock()
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      document.removeEventListener('visibilitychange', handleVisibility)
      void sentinelRef.current?.release().catch(() => {})
      sentinelRef.current = null
    }
  }, [enabled])
}

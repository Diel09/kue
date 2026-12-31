import { useState } from 'react'
import type { RemoteRole } from '@shared/schemas'
import { useRemoteStore } from '../store/remoteStore'

interface PairPageProps {
  onPaired: (role: RemoteRole) => void
}

export function PairPage({ onPaired }: PairPageProps) {
  const setSession = useRemoteStore((s) => s.setSession)
  const [pin, setPin] = useState('')
  const [deviceLabel, setDeviceLabel] = useState(() => {
    if (typeof navigator !== 'undefined' && /iPad/i.test(navigator.userAgent)) return 'iPad'
    if (typeof navigator !== 'undefined' && /iPhone/i.test(navigator.userAgent)) return 'iPhone'
    if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) return 'Android Tablet'
    return 'Tablet Remote'
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const cleanPin = pin.replace(/\D/g, '')
    if (cleanPin.length < 4 || cleanPin.length > 6) {
      setError('Enter the 4–6 digit PIN shown on the Host Console.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin: cleanPin,
          deviceLabel: deviceLabel.trim() || 'Tablet'
        })
      })
      const data = (await res.json()) as {
        token?: string
        deviceId?: string
        role?: RemoteRole
        message?: string
      }
      if (!res.ok || !data.token || !data.deviceId || !data.role) {
        setError(data.message ?? 'Pairing failed. Check the PIN and try again.')
        return
      }
      setSession({
        token: data.token,
        deviceId: data.deviceId,
        role: data.role,
        deviceLabel: deviceLabel.trim() || 'Tablet'
      })
      onPaired(data.role)
    } catch {
      setError('Unable to reach the KUE host on this network.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-neutral-950 p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl"
      >
        <div className="text-center">
          <img
            src="/icon.png"
            alt="KUE"
            className="mx-auto h-14 w-14 rounded-2xl shadow-lg"
          />
          <h1 className="mt-3 text-xl font-bold text-white">KUE Remote</h1>
          <p className="mt-1 text-xs text-neutral-400">
            Enter the Operator or Presenter PIN shown on the Host Console.
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-4">
          <div>
            <label className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
              Device Name
            </label>
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              maxLength={64}
              placeholder="e.g. Sanctuary iPad"
              className="mt-1.5 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
              Pairing PIN
            </label>
            <input
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-center font-mono text-2xl font-bold tracking-[0.28em] text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="touch-btn w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white transition active:bg-emerald-500 disabled:opacity-50"
          >
            {submitting ? 'Pairing…' : 'Connect'}
          </button>
        </div>

        <p className="mt-5 text-center text-[11px] text-neutral-500">
          Offline-first LAN control · Stay on the church Wi-Fi
        </p>
      </form>
    </div>
  )
}

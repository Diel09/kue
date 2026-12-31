import { useEffect, useState } from 'react'
import type { ConnectedDevice, RemoteRole, RemoteServerInfo } from '@shared/schemas'

interface RemoteModalProps {
  devices: ConnectedDevice[]
  operatorLock: boolean
  onToggleOperatorLock: (locked: boolean) => void
  onClose: () => void
}

function formatLastSeen(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function RemoteModal({
  devices,
  operatorLock,
  onToggleOperatorLock,
  onClose
}: RemoteModalProps) {
  const [info, setInfo] = useState<RemoteServerInfo | null>(null)
  const [bindAddress, setBindAddress] = useState('0.0.0.0')
  const [portInput, setPortInput] = useState('4820')
  const [saving, setSaving] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadInfo = async (): Promise<void> => {
    try {
      const next = await window.churchScreen.remote.getServerInfo()
      setInfo(next)
      setBindAddress(next.bindAddress)
      setPortInput(String(next.port))
      setError(next.error ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load remote server status.')
    }
  }

  useEffect(() => {
    void loadInfo()
  }, [])

  const handleRegenerate = async (role?: RemoteRole): Promise<void> => {
    const pins = await window.churchScreen.remote.regeneratePins(role)
    setInfo((prev) => (prev ? { ...prev, ...pins } : prev))
  }

  const handleRevoke = async (deviceId: string): Promise<void> => {
    await window.churchScreen.remote.revokeDevice(deviceId)
  }

  const handleApplyNetwork = async (): Promise<void> => {
    const port = Number.parseInt(portInput, 10)
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setError('Port must be a number between 1024 and 65535.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const next = await window.churchScreen.remote.setConfig({ port, bindAddress })
      setInfo(next)
      setPortInput(String(next.port))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restart LAN server.')
    } finally {
      setSaving(false)
    }
  }

  const handleCopy = async (url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedUrl(url)
      setTimeout(() => setCopiedUrl(null), 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  const onlineCount = devices.filter((d) => d.online).length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Tablet &amp; iPad Remote (LAN)</h2>
            <p className="text-xs text-neutral-400">
              Scan the QR code or open a pairing URL on any device connected to the church Wi-Fi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onToggleOperatorLock(!operatorLock)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                operatorLock
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-neutral-700 bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
              }`}
            >
              {operatorLock ? 'Operator Lock: ON' : 'Operator Lock: OFF'}
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
            >
              Close
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="mt-5 grid gap-5 md:grid-cols-[220px_1fr]">
          {/* QR Code */}
          <div className="flex flex-col items-center justify-center rounded-lg border border-neutral-800 bg-neutral-950 p-4">
            {info?.qrDataUrl ? (
              <img
                src={info.qrDataUrl}
                alt="Pairing QR Code"
                className="h-44 w-44 rounded-lg bg-white p-1"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-lg bg-neutral-900 text-xs text-neutral-500">
                QR unavailable
              </div>
            )}
            <span
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                info?.running
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-red-500/15 text-red-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${info?.running ? 'bg-emerald-400' : 'bg-red-400'}`}
              />
              {info?.running ? `Listening :${info.port}` : 'Server Stopped'}
            </span>
          </div>

          {/* URLs & PINs */}
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/20 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-emerald-400 uppercase">
                    Operator PIN
                  </span>
                  <button
                    onClick={() => void handleRegenerate('operator')}
                    className="text-[11px] text-neutral-400 hover:text-white"
                  >
                    Regenerate
                  </button>
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold tracking-[0.2em] text-white">
                  {info?.operatorPin ?? '------'}
                </div>
                <p className="mt-1 text-[11px] text-neutral-400">
                  Full control: slides, Bible, songs, safety, timers &amp; alerts.
                </p>
              </div>

              <div className="rounded-lg border border-sky-900/60 bg-sky-950/20 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider text-sky-400 uppercase">
                    Presenter PIN
                  </span>
                  <button
                    onClick={() => void handleRegenerate('presenter')}
                    className="text-[11px] text-neutral-400 hover:text-white"
                  >
                    Regenerate
                  </button>
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold tracking-[0.2em] text-white">
                  {info?.presenterPin ?? '------'}
                </div>
                <p className="mt-1 text-[11px] text-neutral-400">
                  Restricted: slide Next / Prev and jump within live item only.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-3">
              <div className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                Pairing URLs
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {(info?.urls ?? []).map((url) => (
                  <div key={url} className="flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-xs text-emerald-300">{url}</code>
                    <button
                      onClick={() => void handleCopy(url)}
                      className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-300 hover:bg-neutral-800"
                    >
                      {copiedUrl === url ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Network Interface & Firewall */}
        <div className="mt-5 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                Network Interface
              </label>
              <select
                value={bindAddress}
                onChange={(e) => setBindAddress(e.target.value)}
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white"
              >
                <option value="0.0.0.0">All Interfaces (0.0.0.0)</option>
                {(info?.interfaces ?? []).map((iface) => (
                  <option key={`${iface.name}-${iface.address}`} value={iface.address}>
                    {iface.name} — {iface.address}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-28">
              <label className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                Port
              </label>
              <input
                type="number"
                value={portInput}
                onChange={(e) => setPortInput(e.target.value)}
                min={1024}
                max={65535}
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <button
              onClick={() => void handleApplyNetwork()}
              disabled={saving}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {saving ? 'Restarting…' : 'Apply & Restart'}
            </button>
          </div>
          <p className="mt-2.5 text-[11px] text-neutral-500">
            Windows Firewall tip: Allow TCP port <span className="font-mono text-neutral-400">{info?.port ?? 4820}</span>{' '}
            on <span className="text-neutral-300">Private Networks</span> only.
          </p>
        </div>

        {/* Connected Devices */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
              Paired Devices ({onlineCount} online / {devices.length} total)
            </h3>
          </div>
          {devices.length === 0 ? (
            <div className="mt-2 rounded-lg border border-dashed border-neutral-800 bg-neutral-950/60 px-4 py-6 text-center text-xs text-neutral-500">
              No tablets paired yet. Scan the QR code above or enter a PIN on a device.
            </div>
          ) : (
            <div className="mt-2 divide-y divide-neutral-800 rounded-lg border border-neutral-800 bg-neutral-950">
              {devices.map((device) => (
                <div key={device.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        device.online ? 'bg-emerald-400' : 'bg-neutral-600'
                      }`}
                      title={device.online ? 'Online' : 'Offline'}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-white">
                          {device.deviceLabel}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            device.role === 'operator'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {device.role}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {device.lastIp ?? 'Unknown IP'} · {device.online ? 'Connected' : `Last seen ${formatLastSeen(device.lastSeenAt)}`}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => void handleRevoke(device.id)}
                    className="shrink-0 rounded-md border border-red-900/70 px-2.5 py-1 text-xs font-medium text-red-400 hover:bg-red-950 hover:text-red-300"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

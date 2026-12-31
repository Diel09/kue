import { useState } from 'react'
import {
  DEFAULT_THEME_CONFIG,
  type MediaAsset,
  type Theme,
  type ThemeConfig
} from '@shared/schemas'
import { SlideCanvas } from '../components/SlideCanvas'

interface ThemesModalProps {
  themes: Theme[]
  mediaAssets?: MediaAsset[]
  activeThemeId: string
  onSelectActive: (themeId: string) => void
  onClose: () => void
}

const FONT_OPTIONS = [
  'Inter, system-ui, sans-serif',
  'Georgia, serif',
  '"Segoe UI", system-ui, sans-serif',
  '"Trebuchet MS", sans-serif',
  'monospace'
]

export function ThemesModal({
  themes,
  mediaAssets = [],
  activeThemeId,
  onSelectActive,
  onClose
}: ThemesModalProps) {
  const initial = themes.find((t) => t.id === activeThemeId) ?? themes[0]
  const [selectedId, setSelectedId] = useState<string | null>(initial?.id ?? null)
  const [name, setName] = useState(initial?.name ?? 'New Theme')
  const [config, setConfig] = useState<ThemeConfig>(initial?.config ?? DEFAULT_THEME_CONFIG)
  const [message, setMessage] = useState<string | null>(null)

  const selectTheme = (theme: Theme): void => {
    setSelectedId(theme.id)
    setName(theme.name)
    setConfig({ ...theme.config })
    setMessage(null)
  }

  const startNewTheme = (): void => {
    setSelectedId(null)
    setName('New Theme')
    setConfig({ ...DEFAULT_THEME_CONFIG })
    setMessage(null)
  }

  const handleSave = async (): Promise<void> => {
    if (!name.trim()) return
    const saved = await window.churchScreen.themes.save({
      id: selectedId ?? undefined,
      name: name.trim(),
      config
    })
    setSelectedId(saved.id)
    setMessage(`Saved "${saved.name}"`)
  }

  const handleDelete = async (): Promise<void> => {
    if (!selectedId || selectedId === 'default') return
    const res = await window.churchScreen.themes.delete(selectedId)
    if (!res.deleted) {
      setMessage(res.reason ?? 'Could not delete theme')
      return
    }
    const fallback = themes.find((t) => t.id === 'default') ?? themes[0]
    if (fallback) selectTheme(fallback)
    if (activeThemeId === selectedId) onSelectActive('default')
    setMessage('Theme deleted')
  }

  const update = <K extends keyof ThemeConfig>(key: K, value: ThemeConfig[K]): void => {
    setConfig((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-white">Themes Editor</h2>
          <button
            onClick={onClose}
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            Close
          </button>
        </div>

        <div className="grid flex-1 overflow-auto md:grid-cols-[220px_1fr]">
          {/* Theme list */}
          <div className="border-r border-neutral-800 bg-neutral-950 p-3">
            <button
              onClick={startNewTheme}
              className="mb-3 w-full rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              + New Theme
            </button>
            <div className="space-y-1">
              {themes.map((t) => (
                <button
                  key={t.id}
                  onClick={() => selectTheme(t)}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs ${
                    selectedId === t.id
                      ? 'bg-neutral-800 text-white'
                      : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
                  }`}
                >
                  <span className="truncate font-medium">{t.name}</span>
                  {t.isDefault && (
                    <span className="ml-2 rounded bg-neutral-700 px-1.5 py-0.5 text-[9px] text-neutral-200">
                      DEF
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Preview & form */}
          <div className="flex flex-col gap-5 p-6">
            <SlideCanvas
              slide={{
                id: 'theme-preview',
                label: 'Verse 1',
                text: 'Amazing grace, how sweet the sound\nThat saved a wretch like me'
              }}
              title="Preview Song"
              theme={config}
              backgroundMedia={
                config.backgroundMediaId
                  ? (mediaAssets.find((a) => a.id === config.backgroundMediaId) ?? null)
                  : null
              }
              transition={{ type: 'cut', durationMs: 0 }}
              className="rounded-lg border border-neutral-800"
            />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="text-xs text-neutral-400">Theme Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="text-xs text-neutral-400">Font Family</label>
                <select
                  value={config.fontFamily}
                  onChange={(e) => update('fontFamily', e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-white"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {(f.split(',')[0] ?? f).replace(/"/g, '')}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-neutral-400">
                  Font Size ({config.fontSizePx}px)
                </label>
                <input
                  type="range"
                  min={24}
                  max={140}
                  value={config.fontSizePx}
                  onChange={(e) => update('fontSizePx', Number(e.target.value))}
                  className="mt-2 w-full"
                />
              </div>

              <div>
                <label className="text-xs text-neutral-400">Text Align</label>
                <select
                  value={config.textAlign}
                  onChange={(e) =>
                    update('textAlign', e.target.value as ThemeConfig['textAlign'])
                  }
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-white"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-neutral-400">Vertical Align</label>
                <select
                  value={config.verticalAlign}
                  onChange={(e) =>
                    update('verticalAlign', e.target.value as ThemeConfig['verticalAlign'])
                  }
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-white"
                >
                  <option value="top">Top</option>
                  <option value="center">Center</option>
                  <option value="bottom">Bottom</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-neutral-400">Margins ({config.marginPx}px)</label>
                <input
                  type="range"
                  min={16}
                  max={200}
                  value={config.marginPx}
                  onChange={(e) => update('marginPx', Number(e.target.value))}
                  className="mt-2 w-full"
                />
              </div>

              <div className="flex items-center gap-3">
                <div>
                  <label className="block text-xs text-neutral-400">Text Color</label>
                  <input
                    type="color"
                    value={config.textColor}
                    onChange={(e) => update('textColor', e.target.value)}
                    className="mt-1 h-8 w-14 cursor-pointer rounded border border-neutral-700 bg-neutral-950"
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400">Background</label>
                  <input
                    type="color"
                    value={config.backgroundColor}
                    onChange={(e) => update('backgroundColor', e.target.value)}
                    className="mt-1 h-8 w-14 cursor-pointer rounded border border-neutral-700 bg-neutral-950"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-neutral-400">Background Media</label>
                <select
                  value={config.backgroundMediaId ?? ''}
                  onChange={(e) => update('backgroundMediaId', e.target.value || null)}
                  className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-sm text-white"
                >
                  <option value="">Solid Color Only</option>
                  {mediaAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      [{a.type}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-neutral-400">
                  Stroke ({config.strokeWidthPx}px)
                </label>
                <input
                  type="range"
                  min={0}
                  max={8}
                  value={config.strokeWidthPx}
                  onChange={(e) => update('strokeWidthPx', Number(e.target.value))}
                  className="mt-2 w-full"
                />
              </div>

              <div className="flex items-center gap-5 pt-4 text-xs text-neutral-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.textShadow}
                    onChange={(e) => update('textShadow', e.target.checked)}
                  />
                  Text Shadow
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.showFooter}
                    onChange={(e) => update('showFooter', e.target.checked)}
                  />
                  Show Footer
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-neutral-800 pt-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handleSave()}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                >
                  Save Theme
                </button>
                {selectedId && (
                  <button
                    onClick={() => onSelectActive(selectedId)}
                    className="rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
                  >
                    Use Live
                  </button>
                )}
                {selectedId && selectedId !== 'default' && (
                  <button
                    onClick={() => void handleDelete()}
                    className="rounded-md border border-red-800 px-3 py-2 text-sm text-red-400 hover:bg-red-950"
                  >
                    Delete
                  </button>
                )}
              </div>
              {message && <span className="text-xs text-emerald-400">{message}</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

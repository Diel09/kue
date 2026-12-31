import type { DisplayAssignment, DisplayInfo } from '@shared/schemas'

interface DisplaysModalProps {
  displays: DisplayInfo[]
  assignment: DisplayAssignment
  onAssign: (assignment: DisplayAssignment) => Promise<void>
  onClose: () => void
}

export function DisplaysModal({ displays, assignment, onAssign, onClose }: DisplaysModalProps) {
  const handleAudienceChange = (value: string): void => {
    const nextId = value === '' ? null : Number(value)
    void onAssign({
      audienceDisplayId: nextId,
      stageDisplayId: assignment.stageDisplayId === nextId ? null : assignment.stageDisplayId
    })
  }

  const handleStageChange = (value: string): void => {
    const nextId = value === '' ? null : Number(value)
    void onAssign({
      audienceDisplayId:
        assignment.audienceDisplayId === nextId ? null : assignment.audienceDisplayId,
      stageDisplayId: nextId
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Display Outputs</h2>
            <p className="text-xs text-neutral-400">
              Assign physical HDMI displays or launch windowed test outputs for single-screen prep.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            Close
          </button>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
            <label className="text-xs font-semibold tracking-wider text-red-400 uppercase">
              Audience Output (HDMI 1)
            </label>
            <select
              value={assignment.audienceDisplayId ?? ''}
              onChange={(e) => handleAudienceChange(e.target.value)}
              className="mt-2 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white"
            >
              <option value="">Unassigned</option>
              {displays.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.bounds.width}×{d.bounds.height}){d.isPrimary ? ' — Primary' : ''}
                </option>
              ))}
            </select>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => void window.churchScreen.displays.openTestWindow('audience')}
                className="flex-1 rounded-md bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700"
              >
                Open Test Window
              </button>
              <button
                onClick={() => void window.churchScreen.displays.closeTestWindow('audience')}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
            <label className="text-xs font-semibold tracking-wider text-amber-400 uppercase">
              Stage Monitor (HDMI 2)
            </label>
            <select
              value={assignment.stageDisplayId ?? ''}
              onChange={(e) => handleStageChange(e.target.value)}
              className="mt-2 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white"
            >
              <option value="">Unassigned</option>
              {displays.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.bounds.width}×{d.bounds.height}){d.isPrimary ? ' — Primary' : ''}
                </option>
              ))}
            </select>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => void window.churchScreen.displays.openTestWindow('stage')}
                className="flex-1 rounded-md bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700"
              >
                Open Test Window
              </button>
              <button
                onClick={() => void window.churchScreen.displays.closeTestWindow('stage')}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
            Detected Displays ({displays.length})
          </div>
          <div className="space-y-1.5">
            {displays.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-md bg-neutral-950 px-3 py-2 text-xs"
              >
                <span className="font-medium text-neutral-200">
                  {d.label}{' '}
                  {d.isPrimary && (
                    <span className="ml-1 rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400">
                      PRIMARY
                    </span>
                  )}
                </span>
                <span className="font-mono text-neutral-400">
                  ID {d.id} · {d.bounds.width}×{d.bounds.height} @ {d.scaleFactor}x
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

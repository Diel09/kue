import { useEffect, useRef, useState } from 'react'
import { DEFAULT_THEME_CONFIG, type LiveState, type MediaAsset, type Theme } from '@shared/schemas'
import { SlideCanvas } from '../components/SlideCanvas'

export function App() {
  const [liveState, setLiveState] = useState<LiveState | null>(null)
  const [frozenState, setFrozenState] = useState<LiveState | null>(null)
  const [themes, setThemes] = useState<Theme[]>([])
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([])
  const lastDurationSentRef = useRef<{ assetId: string; duration: number } | null>(null)

  useEffect(() => {
    void window.churchScreen.state.getSnapshot().then((snap) => {
      setLiveState(snap)
      if (snap.safety.freeze) setFrozenState(snap)
    })
    void window.churchScreen.themes.list().then(setThemes)
    void window.churchScreen.media.list().then(setMediaAssets)

    const unsubState = window.churchScreen.state.onUpdate((next) => {
      setLiveState(next)
      setFrozenState((prevFrozen) => {
        if (next.safety.freeze) {
          return prevFrozen ?? next
        }
        return null
      })
    })
    const unsubThemes = window.churchScreen.themes.onChange(setThemes)
    const unsubMedia = window.churchScreen.media.onChange(setMediaAssets)

    return () => {
      unsubState()
      unsubThemes()
      unsubMedia()
    }
  }, [])

  const displayState = liveState?.safety.freeze && frozenState ? frozenState : liveState
  if (!displayState) {
    return <div className="h-screen w-screen bg-black" />
  }

  const currentSlide = displayState.live.slides[displayState.live.slideIndex] ?? null
  const activeThemeId = currentSlide?.themeOverrideId ?? displayState.live.activeThemeId
  const theme =
    themes.find((t) => t.id === activeThemeId)?.config ??
    themes.find((t) => t.isDefault)?.config ??
    DEFAULT_THEME_CONFIG

  const bgMediaId =
    displayState.live.backgroundMediaId ??
    currentSlide?.backgroundMediaId ??
    theme.backgroundMediaId ??
    null
  const backgroundMedia = bgMediaId ? (mediaAssets.find((a) => a.id === bgMediaId) ?? null) : null

  const fgAsset = displayState.media.activeAssetId
    ? (mediaAssets.find((a) => a.id === displayState.media.activeAssetId) ?? null)
    : null

  const handleVideoDuration = (durationSec: number): void => {
    if (!fgAsset) return
    const prev = lastDurationSentRef.current
    if (prev && prev.assetId === fgAsset.id && Math.abs(prev.duration - durationSec) < 0.25) {
      return
    }
    lastDurationSentRef.current = { assetId: fgAsset.id, duration: durationSec }
    void window.churchScreen.state.dispatch({
      type: 'media.control',
      payload: { action: 'setDuration', durationSec }
    })
  }

  const handleVideoEnded = (): void => {
    const onEnd = displayState.media.onEnd
    void window.churchScreen.state.dispatch({
      type: 'media.control',
      payload: { action: 'stop' }
    })
    if (onEnd === 'blackout') {
      void window.churchScreen.state.dispatch({
        type: 'live.setSafety',
        payload: { blackout: true }
      })
    } else if (onEnd === 'next') {
      void window.churchScreen.state.dispatch({
        type: 'live.next',
        payload: {}
      })
    }
  }

  return (
    <div className="flex h-screen w-screen items-center justify-center overflow-hidden bg-black">
      <SlideCanvas
        slide={currentSlide}
        title={displayState.live.title}
        theme={theme}
        safety={displayState.safety}
        transition={displayState.live.transition}
        backgroundMedia={backgroundMedia}
        foregroundMedia={
          fgAsset
            ? {
                asset: fgAsset,
                state: displayState.media,
                allowAudio: true,
                onDuration: handleVideoDuration,
                onEnded: handleVideoEnded
              }
            : null
        }
        timer={displayState.timer}
        audienceAlert={displayState.alerts.audience}
        className="h-full w-full"
      />
    </div>
  )
}

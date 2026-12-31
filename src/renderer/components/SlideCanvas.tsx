import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_THEME_CONFIG,
  type AudienceAlert,
  type MediaAsset,
  type MediaState,
  type RenderedSlide,
  type SafetyState,
  type ThemeConfig,
  type TimerState,
  type TransitionConfig
} from '@shared/schemas'
import { computeTimerRemainingSec, formatCountdown } from '@shared/utils'
import { mediaAssetUrl } from '../utils/mediaUrl'

export interface ForegroundMediaBinding {
  asset: MediaAsset
  state: MediaState
  /** Only the Audience HDMI output should enable audio to prevent echo/double playback. */
  allowAudio?: boolean
  onDuration?: (durationSec: number) => void
  onEnded?: () => void
  onTimeUpdate?: (positionSec: number) => void
}

export interface SlideCanvasProps {
  slide: RenderedSlide | null
  title?: string
  theme?: ThemeConfig
  safety?: SafetyState
  transition?: TransitionConfig
  backgroundMedia?: MediaAsset | null
  foregroundMedia?: ForegroundMediaBinding | null
  timer?: TimerState
  audienceAlert?: AudienceAlert | null
  className?: string
  showPlaceholder?: boolean
}

const VIRTUAL_WIDTH = 1920
const VIRTUAL_HEIGHT = 1080

export function SlideCanvas({
  slide,
  title,
  theme = DEFAULT_THEME_CONFIG,
  safety,
  transition = { type: 'fade', durationMs: 300 },
  backgroundMedia = null,
  foregroundMedia = null,
  timer,
  audienceAlert = null,
  className = '',
  showPlaceholder = false
}: SlideCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const fgVideoRef = useRef<HTMLVideoElement>(null)
  const [scale, setScale] = useState(0.25)
  const [timerNow, setTimerNow] = useState(() => Date.now())

  // Track previous slide for fade crossfade transitions
  const slideKey = slide ? `${slide.id}:${slide.text}` : '__empty__'
  const [displayed, setDisplayed] = useState<{
    key: string
    slide: RenderedSlide | null
    title?: string
  }>({
    key: slideKey,
    slide,
    title
  })
  const [previous, setPrevious] = useState<{
    key: string
    slide: RenderedSlide | null
    title?: string
  } | null>(null)
  const [fadingIn, setFadingIn] = useState(true)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const updateScale = (): void => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setScale(Math.min(rect.width / VIRTUAL_WIDTH, rect.height / VIRTUAL_HEIGHT))
      }
    }
    updateScale()
    const observer = new ResizeObserver(updateScale)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (slideKey === displayed.key) return

    if (transition.type === 'cut' || transition.durationMs <= 0) {
      setPrevious(null)
      setDisplayed({ key: slideKey, slide, title })
      setFadingIn(true)
      return
    }

    setPrevious(displayed)
    setDisplayed({ key: slideKey, slide, title })
    setFadingIn(false)

    const raf = requestAnimationFrame(() => {
      setFadingIn(true)
    })
    const timerHandle = setTimeout(() => {
      setPrevious(null)
    }, transition.durationMs + 40)

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timerHandle)
    }
  }, [slideKey, slide, title, displayed, transition.type, transition.durationMs])

  // Sync local clock only while countdown timer is visible and active
  useEffect(() => {
    if (!timer || timer.mode === 'none' || !timer.showOnAudience) return
    if (!timer.running && timer.mode !== 'wall_clock') return
    setTimerNow(Date.now())
    const id = setInterval(() => setTimerNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [timer?.mode, timer?.running, timer?.showOnAudience, timer?.targetTimestamp])

  // Sync foreground video element with authoritative MediaState
  const fgActive =
    foregroundMedia !== null &&
    foregroundMedia.state.status !== 'idle' &&
    foregroundMedia.asset.id === foregroundMedia.state.activeAssetId

  const fgVideoActive = fgActive && foregroundMedia.asset.type === 'video'

  useEffect(() => {
    const el = fgVideoRef.current
    if (!el || !fgVideoActive || !foregroundMedia) return

    el.volume = Math.max(0, Math.min(1, foregroundMedia.state.volume))
    el.muted = !foregroundMedia.allowAudio || foregroundMedia.state.muted

    if (
      Number.isFinite(foregroundMedia.state.positionSec) &&
      Math.abs(el.currentTime - foregroundMedia.state.positionSec) > 0.75
    ) {
      try {
        el.currentTime = foregroundMedia.state.positionSec
      } catch {
        // Ignore seek before metadata ready
      }
    }

    if (foregroundMedia.state.status === 'playing' && !safety?.blackout) {
      void el.play().catch(() => {
        // Ignore autoplay rejection until ready
      })
    } else {
      el.pause()
    }
  }, [
    fgVideoActive,
    foregroundMedia?.asset.id,
    foregroundMedia?.state.status,
    foregroundMedia?.state.volume,
    foregroundMedia?.state.muted,
    foregroundMedia?.state.positionSec,
    foregroundMedia?.allowAudio,
    safety?.blackout
  ])

  // Single-layer video guard (TRD §9.4): unmount/pause motion background video while foreground video plays or screen is blacked out
  const shouldRenderBgMedia = backgroundMedia !== null && !safety?.blackout
  const shouldRenderBgVideo =
    shouldRenderBgMedia && backgroundMedia.type === 'video' && !fgVideoActive

  const justifyContent =
    theme.verticalAlign === 'top'
      ? 'flex-start'
      : theme.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'center'

  const renderTextLayer = (
    targetSlide: RenderedSlide | null,
    targetTitle: string | undefined,
    opacity: number,
    withTransition: boolean
  ) => {
    if (safety?.clearText || safety?.logo || fgActive) return null
    const text = targetSlide?.text ?? ''
    const hasContent = text.trim().length > 0 || Boolean(targetSlide?.imageUrl)

    return (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent,
          padding: `${theme.marginPx}px`,
          opacity,
          transition: withTransition ? `opacity ${transition.durationMs}ms ease-in-out` : 'none'
        }}
      >
        {targetSlide?.imageUrl ? (
          <img
            src={targetSlide.imageUrl}
            alt={targetSlide.label || targetTitle || 'Slide'}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : hasContent ? (
          <div
            style={{
              fontFamily: theme.fontFamily,
              fontSize: `${theme.fontSizePx}px`,
              fontWeight: theme.fontWeight,
              color: theme.textColor,
              textAlign: theme.textAlign,
              lineHeight: theme.lineHeight,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              textShadow: theme.textShadow ? '0 4px 18px rgba(0, 0, 0, 0.85)' : 'none',
              WebkitTextStroke:
                theme.strokeWidthPx > 0 ? `${theme.strokeWidthPx}px ${theme.strokeColor}` : undefined
            }}
          >
            {text}
          </div>
        ) : showPlaceholder && !backgroundMedia ? (
          <div
            style={{
              color: 'rgba(255,255,255,0.28)',
              fontSize: '42px',
              textAlign: 'center',
              fontFamily: 'system-ui, sans-serif'
            }}
          >
            No Slide Loaded
          </div>
        ) : null}

        {theme.showFooter && (targetTitle || targetSlide?.label) && !safety?.clearText && (
          <div
            style={{
              position: 'absolute',
              left: `${theme.marginPx}px`,
              right: `${theme.marginPx}px`,
              bottom: '28px',
              fontSize: '26px',
              fontWeight: 500,
              color: 'rgba(255,255,255,0.65)',
              textAlign: theme.textAlign,
              fontFamily: theme.fontFamily,
              textShadow: '0 2px 8px rgba(0,0,0,0.8)'
            }}
          >
            {[targetTitle, targetSlide?.label].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
    )
  }

  const showAudienceTimer =
    timer && timer.mode !== 'none' && timer.showOnAudience && !safety?.blackout
  const timerRemaining = showAudienceTimer ? computeTimerRemainingSec(timer, timerNow) : 0

  return (
    <div
      ref={containerRef}
      className={`relative aspect-video w-full overflow-hidden select-none ${className}`}
      style={{ backgroundColor: theme.backgroundColor }}
    >
      {/* Scaled 1920x1080 virtual canvas */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: `${VIRTUAL_WIDTH}px`,
          height: `${VIRTUAL_HEIGHT}px`,
          transform: `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: 'center center'
        }}
      >
        {/* Background media layer (image or muted looping motion video) */}
        {shouldRenderBgMedia && backgroundMedia.type === 'image' && (
          <img
            src={mediaAssetUrl(backgroundMedia.id)}
            alt={backgroundMedia.name}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
          />
        )}
        {shouldRenderBgVideo && (
          <video
            key={backgroundMedia.id}
            src={mediaAssetUrl(backgroundMedia.id)}
            autoPlay
            loop
            muted
            playsInline
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
          />
        )}

        {/* Foreground media layer (images or synced foreground videos) */}
        {fgActive && foregroundMedia.asset.type === 'image' && (
          <img
            src={mediaAssetUrl(foregroundMedia.asset.id)}
            alt={foregroundMedia.asset.name}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              backgroundColor: '#000000'
            }}
          />
        )}
        {fgVideoActive && foregroundMedia && (
          <video
            ref={fgVideoRef}
            key={foregroundMedia.asset.id}
            src={mediaAssetUrl(foregroundMedia.asset.id)}
            playsInline
            muted={!foregroundMedia.allowAudio || foregroundMedia.state.muted}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration
              if (Number.isFinite(dur) && dur > 0) {
                foregroundMedia.onDuration?.(dur)
              }
              if (foregroundMedia.state.positionSec > 0) {
                e.currentTarget.currentTime = foregroundMedia.state.positionSec
              }
              if (foregroundMedia.state.status === 'playing' && !safety?.blackout) {
                void e.currentTarget.play().catch(() => {})
              }
            }}
            onTimeUpdate={(e) => {
              foregroundMedia.onTimeUpdate?.(e.currentTarget.currentTime)
            }}
            onEnded={() => {
              foregroundMedia.onEnded?.()
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              backgroundColor: '#000000'
            }}
          />
        )}

        {/* Slide text layer */}
        {previous && renderTextLayer(previous.slide, previous.title, 1, false)}
        {renderTextLayer(
          displayed.slide,
          displayed.title,
          fadingIn ? 1 : 0,
          Boolean(previous) && transition.type === 'fade'
        )}

        {/* Logo safety layer */}
        {safety?.logo && !safety.blackout && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '24px',
              background:
                'radial-gradient(circle at center, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.65) 65%)'
            }}
          >
            <div
              style={{
                width: '140px',
                height: '140px',
                borderRadius: '32px',
                border: '4px solid rgba(255,255,255,0.85)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '72px',
                fontWeight: 700,
                color: '#ffffff',
                fontFamily: 'system-ui, sans-serif'
              }}
            >
              +
            </div>
            <div
              style={{
                fontSize: '64px',
                fontWeight: 600,
                letterSpacing: '0.12em',
                color: '#ffffff',
                fontFamily: 'system-ui, sans-serif',
                textTransform: 'uppercase'
              }}
            >
              KUE
            </div>
          </div>
        )}

        {/* Countdown timer overlay */}
        {showAudienceTimer && (
          <div
            style={{
              position: 'absolute',
              right: '56px',
              bottom: audienceAlert?.position === 'bottom' ? '156px' : '56px',
              padding: '20px 36px',
              borderRadius: '20px',
              backgroundColor: 'rgba(10, 10, 10, 0.78)',
              border: '2px solid rgba(255, 255, 255, 0.18)',
              backdropFilter: 'blur(8px)',
              textAlign: 'right',
              fontFamily: 'system-ui, sans-serif'
            }}
          >
            {timer.label && (
              <div
                style={{
                  fontSize: '26px',
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'rgba(255, 255, 255, 0.75)',
                  marginBottom: '4px'
                }}
              >
                {timer.label}
              </div>
            )}
            <div
              style={{
                fontSize: '76px',
                fontWeight: 800,
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                lineHeight: 1,
                color: timerRemaining === 0 ? '#f87171' : '#ffffff'
              }}
            >
              {formatCountdown(timerRemaining)}
            </div>
          </div>
        )}

        {/* Audience alert banner */}
        {audienceAlert && !safety?.blackout && (
          <div
            style={{
              position: 'absolute',
              left: '64px',
              right: '64px',
              top: audienceAlert.position === 'top' ? '40px' : undefined,
              bottom: audienceAlert.position === 'bottom' ? '40px' : undefined,
              padding: '24px 40px',
              borderRadius: '18px',
              backgroundColor: 'rgba(17, 24, 39, 0.92)',
              border: '2px solid rgba(245, 158, 11, 0.85)',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
              color: '#fef3c7',
              fontSize: '42px',
              fontWeight: 600,
              textAlign: 'center',
              fontFamily: 'system-ui, sans-serif',
              lineHeight: 1.25
            }}
          >
            {audienceAlert.text}
          </div>
        )}
      </div>

      {/* Blackout layer */}
      {safety?.blackout && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: '#000000'
          }}
        />
      )}
    </div>
  )
}

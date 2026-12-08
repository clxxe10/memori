'use client'

import { type CSSProperties, type ReactNode } from 'react'
import OverlayPortal from '@/components/ui/OverlayPortal'
import { useIsDark } from '@/hooks/useIsDark'
import {
  GLASS_BTN_PRESS_CSS,
  glassDimStyle,
  glassGrabberStyle,
  glassSheetFooterStyle,
  glassSheetScrollStyle,
  glassSurfaceStyle,
} from '@/lib/glassModalStyles'

type Props = {
  onClose: () => void
  children: ReactNode
  /** Sticky footer below scroll body */
  footer?: ReactNode
  showGrabber?: boolean
  /** Extra shell style */
  style?: CSSProperties
}

/**
 * iOS 26 floating bottom sheet. Sits on --kb-height, just above the keyboard.
 * Use for forms with text inputs. Selection UIs should use CenterModal.
 */
export default function FloatingSheet({
  onClose,
  children,
  footer,
  showGrabber = true,
  style,
}: Props) {
  const isDark = useIsDark()

  const shellStyle: CSSProperties = {
    position: 'fixed',
    left: '10px',
    right: '10px',
    bottom: 'calc(10px + var(--kb-height, 0px) + var(--kb-safe-bottom, env(safe-area-inset-bottom, 0px)))',
    zIndex: 'var(--z-overlay)' as unknown as number,
    maxHeight: 'max(200px, calc(100dvh - var(--kb-height, 0px) - env(safe-area-inset-top, 0px) - 24px))',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    padding: '20px',
    boxSizing: 'border-box',
    ...glassSurfaceStyle(isDark, { borderRadius: '32px' }),
    animation: 'glassSheetUp 0.3s cubic-bezier(0.32, 0.72, 0, 1) both',
    transition: 'bottom 0.2s ease, max-height 0.2s ease',
    ...style,
  }

  return (
    <OverlayPortal>
      <style>{GLASS_BTN_PRESS_CSS}</style>
      <div onClick={onClose} style={glassDimStyle(isDark)} />
      <div
        className="glass-surface"
        onClick={e => e.stopPropagation()}
        style={shellStyle}
      >
        {showGrabber && <div style={glassGrabberStyle(isDark)} />}
        <div style={glassSheetScrollStyle()}>
          {children}
        </div>
        {footer != null && (
          <div style={glassSheetFooterStyle()}>
            {footer}
          </div>
        )}
      </div>
    </OverlayPortal>
  )
}

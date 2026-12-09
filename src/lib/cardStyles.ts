import type { CSSProperties } from 'react'

/**
 * Flat card / control surfaces (TabBar excluded).
 * Colors/shadows come from CSS vars in globals.css for light/dark.
 */
export function flatCardStyle(opts?: {
  borderRadius?: string | number
  padding?: string | number
  marginBottom?: string | number
  marginTop?: string | number
}): CSSProperties {
  return {
    background: 'var(--card-bg)',
    border: 'var(--card-border)',
    boxShadow: 'var(--card-shadow)',
    borderRadius: opts?.borderRadius ?? '16px',
    ...(opts?.padding != null ? { padding: opts.padding } : {}),
    ...(opts?.marginBottom != null ? { marginBottom: opts.marginBottom } : {}),
    ...(opts?.marginTop != null ? { marginTop: opts.marginTop } : {}),
  }
}

/** Fixed circular + FAB */
export function flatFabStyle(opts?: {
  bottom?: string | number
  right?: string | number
  zIndex?: number | string
}): CSSProperties {
  return {
    position: 'fixed',
    bottom: opts?.bottom ?? '105px',
    right: opts?.right ?? '24px',
    width: '52px',
    height: '52px',
    borderRadius: '50%',
    background: 'var(--card-bg)',
    border: 'var(--card-border)',
    boxShadow: 'var(--card-shadow)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    zIndex: opts?.zIndex ?? ('var(--z-tab)' as unknown as number),
  }
}

/** Search field shell */
export function flatSearchStyle(opts?: { marginBottom?: string | number }): CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'var(--card-bg)',
    border: 'var(--card-border)',
    boxShadow: 'var(--card-shadow)',
    borderRadius: '14px',
    padding: '11px 14px',
    marginBottom: opts?.marginBottom ?? '16px',
  }
}

/** Study-session main card (flashcard / quiz / typing / …) */
export function flatStudyCardStyle(opts?: {
  borderRadius?: string | number
  padding?: string | number
  flex?: number | string
}): CSSProperties {
  return {
    ...flatCardStyle({
      borderRadius: opts?.borderRadius ?? '20px',
      padding: opts?.padding ?? '24px 20px',
    }),
    ...(opts?.flex != null ? { flex: opts.flex } : {}),
  }
}

'use client'
import { useEffect, useRef, useState } from 'react'

function hasAnimatedThisSession() {
  return typeof window !== 'undefined' && !!sessionStorage.getItem('home_animated')
}

/**
 * Count-up once per browser session (home_animated).
 * Same target on refetch/re-entry: no work.
 * After the session flag is set: snap to target with no opacity/transform anim.
 */
export function useCountUp(target: number, duration = 800) {
  const skipAnimOnMount = hasAnimatedThisSession()
  const [value, setValue] = useState(() => (skipAnimOnMount ? target : 0))
  const prevTarget = useRef<number | null>(skipAnimOnMount ? target : null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (prevTarget.current === target) return

    if (hasAnimatedThisSession()) {
      prevTarget.current = target
      setValue(target)
      return
    }

    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }

    const start = prevTarget.current ?? 0
    const diff = target - start
    if (diff === 0) {
      prevTarget.current = target
      return
    }

    const startTime = performance.now()

    const tick = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setValue(Math.round(start + diff * eased))
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        prevTarget.current = target
        rafRef.current = null
      }
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [target, duration])

  return value
}

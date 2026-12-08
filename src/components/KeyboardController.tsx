'use client'

import { useEffect } from 'react'
import { useKeyboardInset } from '@/hooks/useKeyboardInset'

/** 앱이 떠 있는 동안 키보드 높이를 재고, iOS 보조 막대는 숨긴다. */
export default function KeyboardController() {
  useKeyboardInset()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { Capacitor } = await import('@capacitor/core')
        if (cancelled || !Capacitor.isPluginAvailable('Keyboard')) return
        const { Keyboard } = await import('@capacitor/keyboard')
        if (cancelled) return
        await Keyboard.setAccessoryBarVisible({ isVisible: false })
      } catch {
        // 구버전 바이너리에는 Keyboard 플러그인이 없다.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return null
}

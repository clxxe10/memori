'use client'

import { useEffect, useSyncExternalStore } from 'react'

let height = 0
const listeners = new Set<() => void>()
let started = false
let stopListening: (() => void) | null = null
let session = 0

function apply(next: number) {
  const value = Math.max(0, Math.round(next))
  height = value
  const root = document.documentElement
  root.style.setProperty('--kb-height', `${value}px`)
  root.style.setProperty(
    '--kb-safe-bottom',
    value > 0 ? '0px' : 'env(safe-area-inset-bottom, 0px)',
  )
  listeners.forEach(listener => listener())
}

function watchViewport() {
  const onResize = () => {
    const viewport = window.visualViewport
    apply(viewport ? window.innerHeight - viewport.height : 0)
  }
  onResize()
  window.visualViewport?.addEventListener('resize', onResize)
  return () => window.visualViewport?.removeEventListener('resize', onResize)
}

async function start() {
  if (started) return
  started = true
  const current = ++session
  const stale = () => current !== session || listeners.size === 0

  try {
    const { Capacitor } = await import('@capacitor/core')
    if (stale()) return
    if (Capacitor.isPluginAvailable('Keyboard')) {
      const { Keyboard } = await import('@capacitor/keyboard')
      if (stale()) return
      const show = await Keyboard.addListener('keyboardWillShow', info => {
        apply(info.keyboardHeight)
      })
      const hide = await Keyboard.addListener('keyboardWillHide', () => apply(0))
      if (stale()) {
        show.remove()
        hide.remove()
        return
      }
      stopListening = () => {
        show.remove()
        hide.remove()
      }
      return
    }
  } catch {
    // 플러그인이 없는 구버전은 아래 뷰포트 계산을 쓴다.
  }

  if (stale()) return
  stopListening = watchViewport()
}

function stop() {
  session += 1
  started = false
  stopListening?.()
  stopListening = null
  height = 0
  const root = document.documentElement
  root.style.setProperty('--kb-height', '0px')
  root.style.removeProperty('--kb-safe-bottom')
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  void start()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stop()
  }
}

/** 키보드 높이를 --kb-height 로 맞춘다. 네이티브는 플러그인, 없으면 visualViewport. */
export function useKeyboardInset() {
  const value = useSyncExternalStore(subscribe, () => height, () => 0)
  return { height: value, keyboardOpen: value > 0 }
}

/** 포커스 때 iOS가 페이지를 밀지 않도록, 이 화면이 떠 있는 동안만 body 스크롤을 잠근다. */
export function useLockBodyScroll() {
  useEffect(() => {
    const body = document.body
    const html = document.documentElement
    const previous = {
      bodyOverflow: body.style.overflow,
      htmlOverflow: html.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    }
    const scrollY = window.scrollY
    body.style.overflow = 'hidden'
    html.style.overflow = 'hidden'
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'
    return () => {
      body.style.overflow = previous.bodyOverflow
      html.style.overflow = previous.htmlOverflow
      body.style.position = previous.position
      body.style.top = previous.top
      body.style.left = previous.left
      body.style.right = previous.right
      body.style.width = previous.width
      window.scrollTo(0, scrollY)
    }
  }, [])
}

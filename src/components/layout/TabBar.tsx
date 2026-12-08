'use client'

import { useRouter, usePathname } from 'next/navigation'
import { Home, BookOpen, GraduationCap, Search, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n'

const HIDE_PREFIXES = [
  '/study/flashcard',
  '/study/quiz',
  '/study/typing',
  '/study/listening',
  '/study/review',
  '/study/blink',
  '/study/speed',
  '/study/pdf',
  '/search/folder',
  '/profile/premium',
]

export default function TabBar() {
  const { t } = useTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const [isDesktop, setIsDesktop] = useState(false)

  const shouldHide = HIDE_PREFIXES.some(path => pathname.startsWith(path))
  const [hidden, setHidden] = useState(shouldHide)
  const [animReady, setAnimReady] = useState(false)

  const TABS = [
    { path: '/home', icon: Home, label: t.tabs.home },
    { path: '/vocabulary', icon: BookOpen, label: t.tabs.vocabulary },
    { path: '/study', icon: GraduationCap, label: t.tabs.study },
    { path: '/search', icon: Search, label: t.tabs.search },
    { path: '/profile', icon: User, label: t.tabs.profile },
  ]

  useEffect(() => {
    const check = () => {
      const isWide = window.innerWidth >= 1280
      const isTouchDevice = window.matchMedia('(pointer: coarse)').matches
      setIsDesktop(isWide && !isTouchDevice)
    }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  useEffect(() => {
    // Enable transitions after first paint so deep-link hide isn't animated in
    const id = requestAnimationFrame(() => setAnimReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    setHidden(shouldHide)
  }, [shouldHide])

  const isActive = (path: string) => pathname.startsWith(path)

  const transition = animReady ? 'transform 0.2s ease, opacity 0.2s ease' : 'none'

  if (isDesktop) {
    return (
      <aside
        id="tab-bar"
        aria-hidden={hidden}
        style={{
          position: 'fixed', top: '50%', left: '20px',
          transform: hidden
            ? 'translateY(-50%) translateX(calc(-100% - 24px))'
            : 'translateY(-50%)',
          opacity: hidden ? 0 : 1,
          pointerEvents: hidden ? 'none' : 'auto',
          transition,
          width: '64px',
          background: 'rgba(255,255,255,0.15)',
          backdropFilter: 'blur(40px) saturate(180%)',
          WebkitBackdropFilter: 'blur(40px) saturate(180%)',
          border: '0.5px solid rgba(255,255,255,0.3)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.4)',
          borderRadius: '32px',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', gap: '8px',
          padding: '16px 8px',
          zIndex: 'var(--z-tab)' as unknown as number,
          fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
        }}
        className="tab-bar-container"
      >
        {TABS.map(tab => {
          const active = isActive(tab.path)
          return (
            <button
              key={tab.path}
              onClick={() => router.push(tab.path)}
              title={tab.label}
              tabIndex={hidden ? -1 : 0}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: '48px', height: '48px',
                borderRadius: '16px', border: 'none',
                background: active ? 'var(--color-tab-active)' : 'transparent',
                boxShadow: active ? 'inset 0 1px 3px rgba(0,0,0,0.12)' : 'none',
                backdropFilter: active ? 'blur(10px)' : 'none',
                WebkitBackdropFilter: active ? 'blur(10px)' : 'none',
                color: active ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              <tab.icon size={22} />
            </button>
          )
        })}
      </aside>
    )
  }

  return (
    <nav
      id="tab-bar"
      className="tab-bar-container"
      aria-hidden={hidden}
      style={{
        position: 'fixed', bottom: 28, left: '50%',
        transform: hidden
          ? 'translateX(-50%) translateY(calc(100% + 40px))'
          : 'translateX(-50%)',
        opacity: hidden ? 0 : 1,
        pointerEvents: hidden ? 'none' : 'auto',
        transition,
        background: 'rgba(255,255,255,0.08)',
        backdropFilter: 'blur(25px) saturate(150%)',
        WebkitBackdropFilter: 'blur(25px) saturate(150%)',
        border: '0.5px solid rgba(255,255,255,0.25)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.06), inset 0 1px 1px rgba(255,255,255,0.3)',
        borderRadius: '40px', padding: '10px 6px',
        display: 'flex', flexDirection: 'row', flexWrap: 'nowrap',
        justifyContent: 'space-around',
        alignItems: 'center', gap: '4px',
        zIndex: 'var(--z-tab)' as unknown as number,
        width: 'min(calc(100vw - 48px), 387px)',
        fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
      }}
    >
      {TABS.map(tab => {
        const active = isActive(tab.path)
        return (
          <button
            key={tab.path}
            onClick={() => router.push(tab.path)}
            tabIndex={hidden ? -1 : 0}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: active ? '57px' : '43px',
              height: active ? '48px' : '43px',
              padding: '0',
              borderRadius: active ? '25px' : '16px', border: 'none',
              background: active ? 'rgba(120,120,128,0.16)' : 'transparent',
              boxShadow: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              color: active ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
              cursor: 'pointer', gap: '6px',
              transition: 'all 0.2s',
            }}
          >
            <tab.icon size={23} />
          </button>
        )
      })}
    </nav>
  )
}

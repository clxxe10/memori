'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Star } from 'lucide-react'
import HelpSheet from '@/components/ui/HelpSheet'
import Coachmark from '@/components/ui/Coachmark'
import { createClient } from '@/lib/supabase/client'
import { usePagePadding } from '@/lib/responsive'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { useTranslation } from '@/lib/i18n'
import { showAlert } from '@/components/ui/AlertHost'
import CenterModal from '@/components/ui/CenterModal'
import { useIsDark } from '@/hooks/useIsDark'
import { glassButtonSecondary } from '@/lib/glassModalStyles'
import { flatCardStyle } from '@/lib/cardStyles'
import { shallowEqual } from '@/lib/shallowEqual'
import { getTabCache, setTabCache, tabCacheKey } from '@/lib/tabCache'

type StudyFolder = { id: string; name: string; icon: string; word_count?: number; color?: string }

type StudyTabCache = {
  user: any
  folders: StudyFolder[]
}

export default function StudyPage() {
  const router = useRouter()
  const isDark = useIsDark()
  const { t, lang } = useTranslation()
  const [tab, setTab] = useState<'favorites' | 'all'>('favorites')
  const [favorites, setFavorites] = useState<string[]>(['flashcard', 'blink', 'typing'])
  const [showFolderSheet, setShowFolderSheet] = useState(false)
  const [selectedMode, setSelectedMode] = useState<string | null>(null)
  const [direction, setDirection] = useState<'word-to-meaning' | 'meaning-to-word'>('word-to-meaning')
  const [folders, setFolders] = useState<StudyFolder[]>([])
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [loadingFolders, setLoadingFolders] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [helpMode, setHelpMode] = useState<string | null>(null)
  const [pressedModeId, setPressedModeId] = useState<string | null>(null)
  const [starPopId, setStarPopId] = useState<string | null>(null)
  const pagePadding = usePagePadding()
  const bp = useBreakpoint()
  const memorySetRef = useRef<HTMLDivElement>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const longPressedRef = useRef(false)

  const ALL_MODES = [
    {
      id: 'flashcard',
      name: t.study.flashcard,
      desc: t.study.flashcardDesc,
      badge: lang === 'en' ? 'Recommended' : '추천',
    },
    {
      id: 'blink',
      name: t.study.blink,
      desc: t.study.blinkDesc,
      badge: null as string | null,
    },
    {
      id: 'quiz',
      name: t.study.quiz,
      desc: t.study.quizDesc,
      badge: lang === 'en' ? 'Popular' : '인기',
    },
    {
      id: 'typing',
      name: t.study.typing,
      desc: t.study.typingDesc,
      badge: null as string | null,
    },
    {
      id: 'speed',
      name: t.study.speed,
      desc: t.study.speedDesc,
      badge: 'NEW',
    },
    {
      id: 'pdf',
      name: t.study.pdf,
      desc: t.study.pdfDesc,
      badge: null as string | null,
    },
    {
      id: 'review',
      name: t.study.review,
      desc: t.study.reviewDesc,
      badge: null as string | null,
    },
    {
      id: 'listening',
      name: t.study.listening,
      desc: t.study.listeningDesc,
      badge: null as string | null,
    },
  ]

  useEffect(() => {
    const saved = localStorage.getItem('study_favorites')
    if (saved) setFavorites(JSON.parse(saved))
  }, [])

  const lastStudyFoldersRef = useRef<StudyFolder[] | null>(null)

  const applyStudyFolders = useCallback((next: StudyFolder[], force = false) => {
    const prev = lastStudyFoldersRef.current
    if (!force && prev) {
      const same = shallowEqual(
        prev.map(f => ({ id: f.id, name: f.name, word_count: f.word_count, color: f.color, icon: f.icon })),
        next.map(f => ({ id: f.id, name: f.name, word_count: f.word_count, color: f.color, icon: f.icon })),
      )
      if (same) return
    }
    lastStudyFoldersRef.current = next
    setFolders(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadFolders = async (sessionUser: { id: string }) => {
      const supabase = createClient()
      const uid = sessionUser.id
      try {
        const { data: folderData } = await supabase
          .from('folders').select('*')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
        if (cancelled) return
        if (!folderData) {
          applyStudyFolders([])
          setTabCache(tabCacheKey(uid, 'study'), { user: sessionUser, folders: [] })
          return
        }
        const foldersWithCount = await Promise.all(
          folderData.map(async (folder) => {
            const { count } = await supabase
              .from('words')
              .select('*', { count: 'exact', head: true })
              .eq('folder_id', folder.id)
            return { ...folder, word_count: count || 0 }
          })
        )
        if (cancelled) return
        applyStudyFolders(foldersWithCount)
        setTabCache(tabCacheKey(uid, 'study'), { user: sessionUser, folders: foldersWithCount })
      } catch (e) {
        console.error('폴더 로딩 오류:', e)
      } finally {
        if (!cancelled) setLoadingFolders(false)
      }
    }

    const boot = async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (cancelled) return
      const nextUser = session?.user
      if (nextUser) setUser(nextUser)
      setLoading(false)

      if (!nextUser) return

      const cached = getTabCache<StudyTabCache>(tabCacheKey(nextUser.id, 'study'))
      if (cached) {
        applyStudyFolders(cached.folders, true)
        setLoadingFolders(false)
      } else {
        setLoadingFolders(true)
      }
      await loadFolders(nextUser)
    }
    void boot()
    return () => { cancelled = true }
  }, [applyStudyFolders])

  const clearLongPress = () => {
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    setPressedModeId(null)
  }

  const toggleFavorite = (id: string, e: React.SyntheticEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setStarPopId(id)
    window.setTimeout(() => setStarPopId(prev => (prev === id ? null : prev)), 200)
    setFavorites(prev => {
      const next = prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]
      localStorage.setItem('study_favorites', JSON.stringify(next))
      return next
    })
  }

  const modes = tab === 'favorites'
    ? ALL_MODES.filter(m => favorites.includes(m.id))
    : ALL_MODES

  const handleMode = (id: string) => {
    if (id === 'pdf') {
      router.push('/study/pdf')
      return
    }
    setSelectedMode(id)
    setShowFolderSheet(true)
  }

  const onModePointerDown = (id: string) => {
    longPressedRef.current = false
    setPressedModeId(id)
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null
      longPressedRef.current = true
      setPressedModeId(null)
      setHelpMode(id)
    }, 500)
  }

  const onModePointerUp = (id: string) => {
    const wasLong = longPressedRef.current
    clearLongPress()
    if (!wasLong) handleMode(id)
  }

  const onModePointerCancel = () => {
    clearLongPress()
    longPressedRef.current = false
  }

  const handleStart = async (folderId?: string) => {
    if (!selectedMode) return
    setIsStarting(true)
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (!user) {
        router.push('/onboarding')
        return
      }

      let query = supabase
        .from('words')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
      if (folderId) query = query.eq('folder_id', folderId)

      const { count } = await query

      if (!count || count === 0) {
        await showAlert(lang === 'en' ? 'No words in this vocabulary. Add words first.' : '단어장에 단어가 없어요! 단어를 먼저 추가해주세요.')
        return
      }

      setShowFolderSheet(false)
      const queryStr = folderId
        ? `?folderId=${folderId}&direction=${direction}`
        : `?direction=${direction}`
      router.push(`/study/${selectedMode}${queryStr}`)
    } finally {
      setIsStarting(false)
    }
  }

  if (!loading && !user) return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)', padding: '0 24px', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div style={{ fontSize: '56px', marginBottom: '16px' }}>🎓</div>
      <h2 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-text-primary)', marginBottom: '8px', textAlign: 'center', letterSpacing: '-0.4px' }}>
        {lang === 'en' ? 'Sign in to study' : '로그인하고 학습해요'}
      </h2>
      <p style={{ fontSize: '15px', color: 'var(--color-text-secondary)', marginBottom: '32px', textAlign: 'center', lineHeight: 1.5 }}>
        {lang === 'en' ? 'Study with 8 different modes' : '8가지 학습 모드로 단어를 익혀요'}
      </p>
      <button onClick={() => router.push('/onboarding')} style={{
        width: '100%', maxWidth: '320px', height: '52px',
        background: 'var(--color-my)', color: 'var(--color-my-contrast)',
        border: 'none', borderRadius: '9999px',
        fontSize: '16px', fontWeight: 700, cursor: 'pointer',
      }}>
        {lang === 'en' ? 'Sign In' : '로그인하기'}
      </button>
    </main>
  )

  return (
    <main style={{
      minHeight: '100vh',
      backgroundColor: 'var(--color-bg)',
      paddingBottom: '100px',
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
    }}>
      <div style={{ maxWidth: bp === 'mobile' ? '100%' : '720px', margin: '0 auto', padding: pagePadding }}>

        {/* 헤더 */}
        <div style={{ marginBottom: '20px' }}>
          <h1 style={{ fontSize: '26px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.5px', margin: 0, marginBottom: '4px' }}>
            {t.study.title}
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
            {lang === 'en' ? 'Select a study mode' : '학습 모드를 선택하세요'}
          </p>
        </div>

        {/* 세그먼트 탭 */}
        <div className="segment-track" style={{ marginBottom: '20px' }}>
          {[
            { key: 'favorites', label: t.study.favorites },
            { key: 'all', label: t.study.allModes },
          ].map(seg => (
            <button
              key={seg.key}
              onClick={() => setTab(seg.key as any)}
              className={`segment-item${tab === seg.key ? ' selected' : ''}`}
            >
              {seg.label}
            </button>
          ))}
        </div>

        {/* 모드 리스트 */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr',
          maxWidth: '640px',
          margin: '0 auto',
          gap: '8px',
        }}>
          {tab === 'all' && (
          <div
            ref={memorySetRef}
            className="memoryset-card"
            onClick={() => router.push('/study/memoryset')}
            role="button"
            style={{
              ...flatCardStyle({ borderRadius: '20px', padding: '18px' }),
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              cursor: 'pointer',
              boxSizing: 'border-box',
              position: 'relative',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                  {t.study.memorySet}
                </span>
                <span className="badge-new">NEW</span>
              </div>
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: 0 }}>
                {t.study.memorySetDesc}
              </p>
            </div>
          </div>
          )}
          {modes.map(mode => {
            const isFav = favorites.includes(mode.id)
            const isPressed = pressedModeId === mode.id
            return (
              <div
                key={mode.id}
                role="button"
                onPointerDown={() => onModePointerDown(mode.id)}
                onPointerUp={() => onModePointerUp(mode.id)}
                onPointerLeave={onModePointerCancel}
                onPointerCancel={onModePointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  ...flatCardStyle({ borderRadius: '18px', padding: '18px' }),
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                  position: 'relative',
                  transform: isPressed ? 'scale(0.98)' : 'scale(1)',
                  transition: 'transform 0.15s ease',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  touchAction: 'manipulation',
                }}
              >
                <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', paddingRight: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
                    <span style={{
                      fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {mode.name}
                    </span>
                    {mode.badge && (
                      <span className="study-mode-badge">{mode.badge}</span>
                    )}
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {mode.desc}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={isFav ? 'Unfavorite' : 'Favorite'}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    clearLongPress()
                  }}
                  onClick={(e) => toggleFavorite(mode.id, e)}
                  style={{
                    background: 'none', border: 'none',
                    width: '44px', height: '44px', minWidth: '44px', minHeight: '44px',
                    padding: 0, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <span className={starPopId === mode.id ? 'study-star-pop' : undefined} style={{ display: 'flex' }}>
                    <Star
                      size={20}
                      strokeWidth={1.8}
                      fill={isFav ? 'var(--color-my)' : 'none'}
                      color={isFav ? 'var(--color-my)' : (isDark ? '#48484A' : '#C7C7CC')}
                    />
                  </span>
                </button>
              </div>
            )
          })}
        </div>

        {tab === 'favorites' && modes.length === 0 && (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ fontSize: '40px', marginBottom: '12px' }}>⭐</div>
            <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '6px' }}>
              {lang === 'en' ? 'No favorites yet' : '즐겨찾기가 없어요'}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
              {lang === 'en' ? 'Tap the star in All Modes to add favorites' : '모든 모드 탭에서 별을 눌러 추가하세요'}
            </p>
          </div>
        )}

        {tab === 'favorites' && (
          <p style={{ fontSize: '12px', color: 'var(--color-text-tertiary)', textAlign: 'center', marginTop: '16px' }}>
            모든 모드 탭에서 6가지 학습법을 볼 수 있어요
          </p>
        )}

      </div>

      {showFolderSheet && (
        <CenterModal
          onClose={() => setShowFolderSheet(false)}
          title={selectedMode === 'review' ? t.home.reviewStart : t.study.selectFolder}
          description={selectedMode === 'review' ? (lang === 'en' ? 'Which words to review?' : '어떤 단어를 복습할까요?') : t.study.selectFolderDesc}
          footer={
            <button
              className="no-press-anim glass-press"
              onClick={() => setShowFolderSheet(false)}
              style={{ ...glassButtonSecondary(isDark), width: '100%', flex: 'none' }}
            >
              {t.common.cancel}
            </button>
          }
        >
          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <button
              onClick={() => setDirection('word-to-meaning')}
              style={{
                flex: 1, height: '40px', borderRadius: '10px', border: '1.5px solid',
                borderColor: direction === 'word-to-meaning' ? 'var(--color-my)' : 'var(--color-border)',
                background: direction === 'word-to-meaning' ? 'var(--color-my)' : 'var(--color-surface-2)',
                color: direction === 'word-to-meaning' ? 'var(--color-my-contrast)' : 'var(--color-text-secondary)',
                fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              }}
            >
              {lang === 'en' ? 'Word → Meaning' : '단어 → 뜻'}
            </button>
            <button
              onClick={() => setDirection('meaning-to-word')}
              style={{
                flex: 1, height: '40px', borderRadius: '10px', border: '1.5px solid',
                borderColor: direction === 'meaning-to-word' ? 'var(--color-my)' : 'var(--color-border)',
                background: direction === 'meaning-to-word' ? 'var(--color-my)' : 'var(--color-surface-2)',
                color: direction === 'meaning-to-word' ? 'var(--color-my-contrast)' : 'var(--color-text-secondary)',
                fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              }}
            >
              {lang === 'en' ? 'Meaning → Word' : '뜻 → 단어'}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
            <button onClick={() => handleStart()}
              disabled={isStarting}
              style={{ width: '100%', ...flatCardStyle({ borderRadius: '16px', padding: '14px 16px' }), display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', textAlign: 'left' as const, opacity: isStarting ? 0.5 : 1 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                  {selectedMode === 'review' ? (lang === 'en' ? 'Full Review' : '전체 복습') : t.study.allWords}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                  {selectedMode === 'review' ? (lang === 'en' ? 'Review all incorrect words' : '틀린 단어 전체를 복습해요') : t.study.allWordsDesc}
                </div>
              </div>
            </button>
            {loadingFolders ? (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--color-text-secondary)', fontSize: '14px' }}>불러오는 중...</div>
            ) : folders.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0' }}>
                <div style={{ fontSize: '36px', marginBottom: '12px' }}>📚</div>
                <p style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '6px' }}>{t.study.noWords}</p>
                <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>{t.study.noWordsDesc}</p>
                <button onClick={() => { setShowFolderSheet(false); router.push('/vocabulary') }}
                  style={{ padding: '10px 24px', background: 'var(--color-neutral)', color: 'var(--color-neutral-contrast)', border: 'none', borderRadius: '20px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                  {t.vocab.createFolder}
                </button>
              </div>
            ) : (
              folders.map(folder => (
                <button key={folder.id}
                  onClick={() => (folder.word_count || 0) > 0 ? handleStart(folder.id) : undefined}
                  disabled={isStarting}
                  style={{ width: '100%', ...flatCardStyle({ borderRadius: '16px', padding: '14px 16px' }), display: 'flex', alignItems: 'center', gap: '12px', cursor: (folder.word_count || 0) === 0 ? 'not-allowed' : 'pointer', textAlign: 'left' as const, opacity: isStarting ? 0.5 : ((folder.word_count || 0) === 0 ? 0.4 : 1) }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{folder.name}</div>
                    <div style={{ fontSize: '12px', color: (folder.word_count || 0) === 0 ? '#E24B4A' : 'var(--color-text-secondary)', marginTop: '2px' }}>
                      {(folder.word_count || 0) === 0 ? t.home.noWord : (lang === 'en' ? `${folder.word_count} words` : `${folder.word_count}개 단어`)}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </CenterModal>
      )}

      {helpMode && (
        <HelpSheet mode={helpMode} onClose={() => setHelpMode(null)} />
      )}
      {tab === 'all' && (
        <Coachmark
          id="study"
          targetRef={memorySetRef}
          placement="bottom"
          text={lang === 'en'
            ? 'New here? Start with Memory Set — memorize in 4 easy steps.\nLong-press a card to see how it works.'
            : '처음이라면 암기세트부터! 4단계로 차근차근 외워요\n카드를 길게 누르면 설명을 볼 수 있어요'}
        />
      )}
    </main>
  )
}

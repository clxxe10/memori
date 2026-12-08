'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Play, ChevronRight } from 'lucide-react'
import { usePagePadding } from '@/lib/responsive'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { useCountUp } from '@/hooks/useCountUp'
import PullToRefresh from '@/components/ui/PullToRefresh'
import Coachmark from '@/components/ui/Coachmark'
import DailyGoalModal from '@/components/DailyGoalModal'
import { showToast } from '@/components/ui/Toast'
import { useTranslation } from '@/lib/i18n'
import CenterModal from '@/components/ui/CenterModal'
import { useIsDark } from '@/hooks/useIsDark'
import { glassButtonSecondary } from '@/lib/glassModalStyles'
import { attachDebouncedFocusRefresh } from '@/lib/focusRefresh'
import { shallowEqual } from '@/lib/shallowEqual'
import { getTabCache, invalidateTabCache, setTabCache, tabCacheKey } from '@/lib/tabCache'

type HomeFolder = { id: string; name: string; icon: string; color?: string; word_count: number }

type HomeTabCache = {
  user: any
  reviewCount: number
  totalWords: number
  masteredWords: number
  todayWordsStudied: number
  dailyGoal: number | null
  streakDays: number
  folders: HomeFolder[]
  todayWord: any
}

export default function HomePage() {
  const router = useRouter()
  const isDark = useIsDark()
  const { t, lang } = useTranslation()
  const MONTHS_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const [user, setUser] = useState<any>(null)
  const [reviewCount, setReviewCount] = useState(0)
  const [totalWords, setTotalWords] = useState(0)
  const [masteredWords, setMasteredWords] = useState(0)
  const [todayWordsStudied, setTodayWordsStudied] = useState(0)
  const [dailyGoal, setDailyGoal] = useState<number | null>(null)
  const [showGoalModal, setShowGoalModal] = useState(false)
  const [streakDays, setStreakDays] = useState(0)
  const [folders, setFolders] = useState<HomeFolder[]>([])
  const [showSpeedSheet, setShowSpeedSheet] = useState(false)
  const [speedFolders, setSpeedFolders] = useState<HomeFolder[]>([])
  const [calendarMonth, setCalendarMonth] = useState(new Date())
  const [monthlyData, setMonthlyData] = useState<Record<string, number>>({})
  const [todayWord, setTodayWord] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const pagePadding = usePagePadding()
  const bp = useBreakpoint()
  const reviewCardRef = useRef<HTMLDivElement>(null)
  const lastPayloadRef = useRef<HomeTabCache | null>(null)

  const animatedReviewCount = useCountUp(reviewCount)
  const animatedTotalWords = useCountUp(totalWords)
  const animatedMasteredWords = useCountUp(masteredWords)
  const animatedStreakDays = useCountUp(streakDays)
  const animatedTodayWords = useCountUp(todayWordsStudied)

  const applyHomeCache = useCallback((data: HomeTabCache, opts?: { force?: boolean }) => {
    const prev = lastPayloadRef.current
    if (!opts?.force && prev) {
      const same =
        prev.reviewCount === data.reviewCount &&
        prev.totalWords === data.totalWords &&
        prev.masteredWords === data.masteredWords &&
        prev.todayWordsStudied === data.todayWordsStudied &&
        prev.dailyGoal === data.dailyGoal &&
        prev.streakDays === data.streakDays &&
        prev.user?.id === data.user?.id &&
        prev.todayWord?.id === data.todayWord?.id &&
        shallowEqual(
          prev.folders.map(f => ({ id: f.id, name: f.name, word_count: f.word_count, color: f.color })),
          data.folders.map(f => ({ id: f.id, name: f.name, word_count: f.word_count, color: f.color })),
        )
      if (same) return false
    }
    lastPayloadRef.current = data
    setUser(data.user)
    setReviewCount(data.reviewCount)
    setTotalWords(data.totalWords)
    setMasteredWords(data.masteredWords)
    setTodayWordsStudied(data.todayWordsStudied)
    setDailyGoal(data.dailyGoal)
    setStreakDays(data.streakDays)
    setFolders(data.folders)
    setTodayWord(data.todayWord)
    return true
  }, [])

  const fetchData = useCallback(async () => {
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (!user) {
        setLoading(false)
        return
      }

      let nextUser = user
      let nextDailyGoal: number | null = null
      const rawGoal = user.user_metadata?.daily_goal
      const parsedGoal = typeof rawGoal === 'number' ? rawGoal : Number(rawGoal)
      if (Number.isFinite(parsedGoal) && parsedGoal > 0) {
        nextDailyGoal = parsedGoal
        localStorage.removeItem('daily_goal')
      } else {
        const savedLocal = localStorage.getItem('daily_goal')
        const localGoal = Number(savedLocal)
        if (savedLocal && Number.isFinite(localGoal) && localGoal > 0) {
          nextDailyGoal = localGoal
          const { data } = await supabase.auth.updateUser({ data: { daily_goal: localGoal } })
          if (data.user) nextUser = data.user
          localStorage.removeItem('daily_goal')
        }
      }

      const today = new Date().toLocaleDateString('en-CA')
      let nextTotalWords = 0
      let nextMasteredWords = 0
      let nextReviewCount = 0
      let nextTodayWord: any = null

      const { data: words } = await supabase
        .from('words')
        .select('correct_count, next_review_date, difficulty, created_at, word, meaning, part_of_speech, pronunciation')
        .eq('user_id', user.id)

      if (words) {
        nextTotalWords = words.length
        nextMasteredWords = words.filter(w => (w.correct_count || 0) >= 1).length
        nextReviewCount = words.filter(w => {
          if (w.difficulty === 'hard') return true
          if (!w.next_review_date) return false
          return w.next_review_date <= today
        }).length
        nextTodayWord = words.sort((a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )[0] || null
      }

      const { data: todayStudy } = await supabase
        .from('user_daily_study')
        .select('words_studied')
        .eq('user_id', user.id)
        .eq('study_date', today)
        .maybeSingle()
      const nextTodayWordsStudied = todayStudy?.words_studied || 0

      let nextFolders: HomeFolder[] = []
      const { data: folderData } = await supabase
        .from('folders')
        .select('id, name, icon, color')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(3)

      if (folderData) {
        nextFolders = await Promise.all(
          folderData.map(async (f) => {
            const { count } = await supabase
              .from('words')
              .select('*', { count: 'exact', head: true })
              .eq('folder_id', f.id)
            return { ...f, word_count: count || 0 }
          })
        )
      }

      const { data: stats } = await supabase
        .from('user_learning_stats')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()
      const nextStreakDays = stats?.streak_days || 0

      const payload: HomeTabCache = {
        user: nextUser,
        reviewCount: nextReviewCount,
        totalWords: nextTotalWords,
        masteredWords: nextMasteredWords,
        todayWordsStudied: nextTodayWordsStudied,
        dailyGoal: nextDailyGoal,
        streakDays: nextStreakDays,
        folders: nextFolders,
        todayWord: nextTodayWord,
      }
      applyHomeCache(payload)
      setTabCache(tabCacheKey(user.id, 'home'), payload)
    } catch (e) {
      console.error('홈 데이터 로딩 오류:', e)
    } finally {
      setLoading(false)
    }
  }, [applyHomeCache])

  useEffect(() => {
    let cancelled = false
    const boot = async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (cancelled) return
      const uid = session?.user?.id
      if (!uid) {
        setLoading(false)
        return
      }
      const cached = getTabCache<HomeTabCache>(tabCacheKey(uid, 'home'))
      if (cached) {
        applyHomeCache(cached, { force: true })
        setLoading(false)
      }
      await fetchData()
    }
    void boot()
    return () => { cancelled = true }
  }, [applyHomeCache, fetchData])

  useEffect(() => {
    if (!loading) {
      sessionStorage.setItem('home_animated', 'true')
    }
  }, [loading])

  useEffect(() => {
    return attachDebouncedFocusRefresh(() => { void fetchData() })
  }, [fetchData])

  // Calendar month only — not duplicated inside fetchData
  useEffect(() => {
    const fetchMonthData = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        const user = session?.user
        if (!user) return

        const year = calendarMonth.getFullYear()
        const month = calendarMonth.getMonth()
        const firstDay = new Date(year, month, 1).toISOString().split('T')[0]
        const lastDay = new Date(year, month + 1, 0).toISOString().split('T')[0]

        const { data: monthData } = await supabase
          .from('user_daily_study')
          .select('study_date, words_studied')
          .eq('user_id', user.id)
          .gte('study_date', firstDay)
          .lte('study_date', lastDay)

        if (monthData) {
          const dataMap: Record<string, number> = {}
          monthData.forEach(d => { dataMap[d.study_date] = d.words_studied || 0 })
          setMonthlyData(dataMap)
        }
      } catch (e) {
        console.error('월별 데이터 로딩 오류:', e)
      }
    }
    void fetchMonthData()
  }, [calendarMonth])

  const nickname = user?.user_metadata?.nickname ||
    user?.user_metadata?.full_name?.split(' ')[0] || (lang === 'en' ? 'User' : '사용자')

  const animatedProgress = animatedTotalWords > 0 ? Math.round((animatedMasteredWords / animatedTotalWords) * 100) : 0
  const hasGoal = dailyGoal != null && dailyGoal > 0
  const goalPercent = hasGoal ? Math.min(100, Math.round((todayWordsStudied / dailyGoal) * 100)) : 0
  const goalReached = hasGoal && todayWordsStudied >= dailyGoal

  const openGoalModal = () => {
    if (!user) {
      router.push('/onboarding')
      return
    }
    setShowGoalModal(true)
  }

  const saveDailyGoal = async (goal: number) => {
    const supabase = createClient()
    const { data, error } = await supabase.auth.updateUser({ data: { daily_goal: goal } })
    if (error) {
      console.error('목표 저장 실패:', error)
      return
    }
    setDailyGoal(goal)
    if (data.user) setUser(data.user)
    localStorage.removeItem('daily_goal')
    invalidateTabCache(['home', 'profile'])
    setShowGoalModal(false)
    showToast(t.home.goalSaveToast)
  }

  const turnOffDailyGoal = async () => {
    const supabase = createClient()
    const { data, error } = await supabase.auth.updateUser({ data: { daily_goal: null } })
    if (error) {
      console.error('목표 해제 실패:', error)
      return
    }
    setDailyGoal(null)
    if (data.user) setUser(data.user)
    localStorage.removeItem('daily_goal')
    invalidateTabCache(['home', 'profile'])
    setShowGoalModal(false)
  }

  if (!loading && !user) return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)', padding: '0 24px', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div style={{ fontSize: '56px', marginBottom: '16px' }}>📚</div>
      <h2 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-text-primary)', marginBottom: '8px', textAlign: 'center', letterSpacing: '-0.4px' }}>
        {t.home.signInTitle}
      </h2>
      <p style={{ fontSize: '15px', color: 'var(--color-text-secondary)', marginBottom: '32px', textAlign: 'center', lineHeight: 1.5 }}>
        {t.home.signInDesc}
      </p>
      <button onClick={() => router.push('/onboarding')} style={{
        width: '100%', maxWidth: '320px', height: '52px',
        background: 'var(--color-my)', color: 'var(--color-my-contrast)',
        border: 'none', borderRadius: '9999px',
        fontSize: '16px', fontWeight: 700, cursor: 'pointer',
      }}>
        {t.home.signInCta}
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
      <style>{`
        @keyframes skeleton-pulse {
          0% { opacity: 1; }
          50% { opacity: 0.4; }
          100% { opacity: 1; }
        }
      `}</style>
      <PullToRefresh onRefresh={async () => { await fetchData() }}>
      <div style={{
        maxWidth: bp === 'mobile' ? '100%' : '720px',
        margin: '0 auto',
        padding: pagePadding,
        paddingTop: 'max(80px, calc(env(safe-area-inset-top) + 28px))',
      }}>

        {/* 상단 인사말 — 셸 즉시 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
          <div>
            <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', marginBottom: '4px', margin: 0 }}>{t.home.greeting} 👋</p>
            <h1 style={{ fontSize: '26px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.5px', margin: '4px 0 0' }}>
              {loading ? '…' : `${nickname}님`}
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className="streak-badge">
              <span>🔥</span>
              <span>{loading ? '–' : animatedStreakDays}</span>
            </div>
            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#E8EAF0', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {user?.user_metadata?.avatar_url ? (
                <img src={user.user_metadata.avatar_url} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>{nickname[0]?.toUpperCase()}</span>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <>
            <div style={{ height: '140px', borderRadius: '28px', background: 'var(--color-surface-2)', marginBottom: '12px', animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
              <div style={{ height: '80px', borderRadius: '16px', background: 'var(--color-surface-2)', animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
              <div style={{ height: '80px', borderRadius: '16px', background: 'var(--color-surface-2)', animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
            </div>
            <div style={{ height: '100px', borderRadius: '16px', background: 'var(--color-surface-2)', marginBottom: '12px', animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
            <div style={{ height: '200px', borderRadius: '16px', background: 'var(--color-surface-2)', animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
          </>
        ) : (
        <>
        {/* 복습 배너 카드 */}
        <div
          ref={reviewCardRef}
          className="review-card-glass"
          style={{
          background: 'rgba(255,255,255,0.5)',
          backdropFilter: 'blur(20px) saturate(180%)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%)',
          borderRadius: '28px', padding: '36px 28px', marginBottom: '12px',
          border: '0.5px solid rgba(255,255,255,0.4)',
          borderTop: '1px solid rgba(255,255,255,0.6)',
          boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
            <div>
              <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginBottom: '4px', margin: 0 }}>{t.home.reviewCard}</p>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginTop: '4px' }}>
                <span style={{ fontSize: '58px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-1px', lineHeight: 1 }}>{animatedReviewCount}</span>
                {lang !== 'en' && <span style={{ fontSize: '14px', color: 'var(--color-text-secondary)' }}>개</span>}
              </div>
            </div>
            <button
              className="tap-feedback btn-review-start"
              onClick={() => router.push('/study/review')}
            >
              <Play size={12} fill="currentColor" />
              {t.home.reviewStart}
            </button>
          </div>
          <div style={{ height: '5px', background: 'var(--color-track)', borderRadius: '5px', marginBottom: '6px' }}>
            <div className="progress-fill" style={{ height: '5px', borderRadius: '5px', width: `${Math.min(animatedProgress, 100)}%` }} />
          </div>
          <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', margin: 0 }}>
            {t.home.totalProgress
              .replace('{total}', String(animatedTotalWords))
              .replace('{mastered}', String(animatedMasteredWords))
              .replace('{percent}', String(animatedProgress))}
          </p>
        </div>

        {totalWords === 0 && (
          <div
            onClick={() => router.push('/vocabulary')}
            style={{
              background: 'var(--color-surface)',
              borderRadius: '20px', padding: '20px',
              border: '1.5px dashed var(--color-border)',
              textAlign: 'center', cursor: 'pointer',
              marginBottom: '12px',
            }}
          >
            <div style={{ fontSize: '36px', marginBottom: '10px' }}>📚</div>
            <p style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '6px' }}>
              {t.home.noVocab}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '14px', whiteSpace: 'pre-line' }}>
              {t.home.noVocabDesc}
            </p>
            <div className="btn-add-word-empty" style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '10px 20px',
              fontSize: '14px',
            }}>
              {t.home.createVocab}
            </div>
          </div>
        )}

        {/* 통계 카드 2개 */}
        <div style={{ display: 'grid', gridTemplateColumns: bp === 'mobile' ? '1fr 1fr' : '1fr 1fr 1fr 1fr', gap: '8px', marginBottom: '12px' }}>
          <div style={{ background: 'var(--color-surface)', borderRadius: '16px', padding: '14px', border: '1px solid var(--color-border)', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
            <div style={{ width: '22px', height: '3px', background: 'var(--color-neutral)', borderRadius: '3px', marginBottom: '8px' }} />
            <p style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.3px', margin: 0 }}>
              {animatedMasteredWords.toString()}
            </p>
            <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>{t.home.masteredWords}</p>
          </div>

          <button
            type="button"
            onClick={openGoalModal}
            style={{
              background: 'var(--color-surface)', borderRadius: '16px', padding: '14px',
              border: '1px solid var(--color-border)', boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
              textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
              display: 'flex', flexDirection: 'column', minHeight: '100%',
            }}
          >
            <div style={{ width: '22px', height: '3px', background: 'var(--color-neutral)', borderRadius: '3px', marginBottom: '8px' }} />
            {!hasGoal ? (
              <>
                <p style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.3px', margin: 0, lineHeight: 1.2 }}>
                  {t.home.setGoal}
                </p>
                <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>{t.home.dailyGoal}</p>
              </>
            ) : (
              <>
                <p style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.3px', margin: 0, lineHeight: 1.1 }}>
                  <span>{animatedTodayWords}</span>
                  <span style={{ color: 'var(--color-text-tertiary)', fontWeight: 600 }}> / {dailyGoal}</span>
                </p>
                <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
                  {goalReached
                    ? t.home.goalReached
                    : t.home.goalProgress.replace('{percent}', String(goalPercent))}
                </p>
                <div style={{ marginTop: 'auto', paddingTop: '8px', height: '3px', background: 'var(--color-track)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: `${goalReached ? 100 : goalPercent}%`,
                    background: 'var(--color-my)',
                    borderRadius: '3px',
                    transition: 'width 0.3s ease',
                  }} />
                </div>
              </>
            )}
          </button>
        </div>

        {/* 내 단어장 바로가기 */}
        <div style={{ background: 'var(--color-surface)', borderRadius: '16px', padding: '14px 16px', border: '1px solid var(--color-border)', marginBottom: '12px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
            <p style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text-primary)', margin: 0 }}>{t.home.myVocab}</p>
            <span
              onClick={() => router.push('/vocabulary')}
              style={{ fontSize: '12px', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
            >
              {t.home.viewAll} →
            </span>
          </div>

          {folders.length === 0 ? (
            <div
              onClick={() => router.push('/vocabulary')}
              style={{ textAlign: 'center', padding: '16px 0', cursor: 'pointer' }}
            >
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>{t.vocab.noFolders}</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {folders.map(folder => (
                <div
                  key={folder.id}
                  onClick={() => router.push(`/vocabulary/${folder.id}`)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px',
                    padding: '10px 12px',
                    background: 'var(--color-surface-2)',
                    borderRadius: '12px', cursor: 'pointer',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {folder.name?.trim() || t.home.untitled}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginTop: '1px' }}>
                      {t.home.wordCount.replace('{count}', String(folder.word_count))}
                    </div>
                  </div>
                  <ChevronRight size={14} color="var(--color-text-tertiary)" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 학습 캘린더 */}
        {(() => {
          const year = calendarMonth.getFullYear()
          const month = calendarMonth.getMonth()
          const firstDayOfWeek = new Date(year, month, 1).getDay()
          const startOffset = firstDayOfWeek === 0 ? 6 : firstDayOfWeek - 1
          const daysInMonth = new Date(year, month + 1, 0).getDate()
          const today = new Date()
          const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

          const monthStudyDays = Object.keys(monthlyData).filter(d => monthlyData[d] > 0).length
          const monthTotalWords = Object.values(monthlyData).reduce((a, b) => a + b, 0)
          const attendanceRate = daysInMonth > 0 ? Math.round((monthStudyDays / Math.min(today.getDate(), daysInMonth)) * 100) : 0

          const getLevel = (dateStr: string) => {
            const w = monthlyData[dateStr] || 0
            if (w === 0) return 0
            if (w < 10) return 1
            if (w < 20) return 2
            if (w < 30) return 3
            return 4
          }

          const levelColors = [
            'rgba(120,120,128,0.12)',
            'rgba(var(--color-my-rgb), 0.25)',
            'rgba(var(--color-my-rgb), 0.5)',
            'rgba(var(--color-my-rgb), 0.75)',
            'rgba(var(--color-my-rgb), 1)',
          ]
          const levelTextColors = [
            'var(--color-text-tertiary)',
            'var(--color-text-primary)',
            'var(--color-text-primary)',
            'var(--color-my-contrast)',
            'var(--color-my-contrast)',
          ]

          return (
            <div style={{ background: 'var(--color-surface)', borderRadius: '16px', padding: '14px 16px', border: '1px solid var(--color-border)', marginBottom: '12px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <p style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text-primary)', margin: 0 }}>{t.home.studyCalendar}</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    onClick={() => setCalendarMonth(new Date(year, month - 1, 1))}
                    style={{ width: '24px', height: '24px', borderRadius: '8px', background: 'var(--color-surface-2)', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >‹</button>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    {lang === 'en' ? `${MONTHS_EN[month]} ${year}` : `${year}년 ${month + 1}월`}
                  </span>
                  <button
                    onClick={() => setCalendarMonth(new Date(year, month + 1, 1))}
                    disabled={year === today.getFullYear() && month >= today.getMonth()}
                    style={{ width: '24px', height: '24px', borderRadius: '8px', background: 'var(--color-surface-2)', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: year === today.getFullYear() && month >= today.getMonth() ? 0.3 : 1 }}
                  >›</button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '3px', marginBottom: '4px', maxWidth: '600px', margin: '0 auto 4px' }}>
                {t.home.days.map(d => (
                  <div key={d} style={{ textAlign: 'center', fontSize: '10px', color: 'var(--color-text-tertiary)', fontWeight: 600 }}>{d}</div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '3px', marginBottom: '10px', maxWidth: '600px', margin: '0 auto 10px' }}>
                {Array.from({ length: startOffset }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                  const level = getLevel(dateStr)
                  const isToday = dateStr === todayStr
                  const isFuture = dateStr > todayStr
                  return (
                    <div
                      key={day}
                      className={isFuture ? undefined : `calendar-heat-${level}`}
                      style={{
                        aspectRatio: '1',
                        borderRadius: '5px',
                        background: isFuture ? 'transparent' : levelColors[level],
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '9px', fontWeight: 500,
                        color: isFuture ? 'var(--color-text-tertiary)' : levelTextColors[level],
                        outline: isToday ? '2px solid var(--color-my)' : 'none',
                        outlineOffset: '1px',
                        opacity: isFuture ? 0.3 : 1,
                      }}
                    >
                      {day}
                    </div>
                  )
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px', marginBottom: '10px' }}>
                <span style={{ fontSize: '9px', color: 'var(--color-text-tertiary)' }}>{t.home.few}</span>
                {levelColors.map((c, i) => (
                  <div
                    key={i}
                    className={`calendar-heat-${i}`}
                    style={{ width: '12px', height: '12px', borderRadius: '3px', background: c, border: '1px solid var(--color-border)' }}
                  />
                ))}
                <span style={{ fontSize: '9px', color: 'var(--color-text-tertiary)' }}>{t.home.many}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                {[
                  { val: lang === 'en' ? `${monthStudyDays}d` : `${monthStudyDays}일`, lbl: t.home.studyDays },
                  { val: lang === 'en' ? `${monthTotalWords}` : `${monthTotalWords}개`, lbl: t.home.studyWords },
                  { val: `${attendanceRate}%`, lbl: t.home.attendance },
                ].map(s => (
                  <div key={s.lbl} style={{ background: 'var(--color-surface-2)', borderRadius: '10px', padding: '8px', textAlign: 'center' }}>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--color-text-primary)' }}>{s.val}</div>
                    <div style={{ fontSize: '9px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>{s.lbl}</div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        <div
          onClick={async () => {
            try {
              const supabase = createClient()
              const { data: { session } } = await supabase.auth.getSession()
              const user = session?.user
              if (!user) return
              const { data } = await supabase
                .from('folders').select('*').eq('user_id', user.id)
                .order('created_at', { ascending: false })
              if (data) {
                const withCount = await Promise.all(data.map(async f => {
                  const { count } = await supabase.from('words')
                    .select('*', { count: 'exact', head: true }).eq('folder_id', f.id)
                  return { ...f, word_count: count || 0 }
                }))
                setSpeedFolders(withCount)
              }
              setShowSpeedSheet(true)
            } catch (e) {
              console.error('스피드 폴더 로딩 오류:', e)
            }
          }}
          style={{
            background: 'var(--color-surface)',
            borderRadius: '16px', padding: '14px 16px',
            border: '1px solid var(--color-border)',
            display: 'flex', alignItems: 'center', gap: '14px',
            cursor: 'pointer', marginBottom: '12px',
            boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
              <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{t.home.speedMode}</span>
              <span style={{ fontSize: '10px', fontWeight: 600, color: '#B45309', background: 'rgba(251,191,36,0.12)', borderRadius: '6px', padding: '1px 6px' }}>NEW</span>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: 0 }}>{t.home.speedModeDesc}</p>
          </div>
          <ChevronRight size={16} color="var(--color-text-tertiary)" />
        </div>
        <div
          onClick={() => router.push('/study/pdf')}
          style={{
            background: 'var(--color-surface)',
            borderRadius: '16px', padding: '14px 16px',
            border: '1px solid var(--color-border)',
            display: 'flex', alignItems: 'center', gap: '14px',
            cursor: 'pointer', marginBottom: '12px',
            boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
              <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{t.home.pdfTest}</span>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: 0 }}>{t.home.pdfTestDesc}</p>
          </div>
          <ChevronRight size={16} color="var(--color-text-tertiary)" />
        </div>

        {/* 오늘의 단어 */}
        {todayWord && (
          <div style={{ background: 'var(--color-surface)', borderRadius: '16px', padding: '14px 16px', borderTop: '1px solid var(--color-border)', borderRight: '1px solid var(--color-border)', borderBottom: '1px solid var(--color-border)', borderLeft: '3px solid var(--color-neutral)', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
            <p style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginBottom: '6px', margin: '0 0 6px' }}>{t.home.todayWord}</p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '3px' }}>
              <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-text-primary)' }}>{todayWord.word}</span>
              {todayWord.part_of_speech && (
                <span style={{ background: 'rgba(28,28,30,0.07)', color: 'var(--color-text-primary)', borderRadius: '6px', padding: '2px 8px', fontSize: '10px', fontWeight: 600 }}>
                  {todayWord.part_of_speech}
                </span>
              )}
            </div>
            {todayWord.pronunciation && <p style={{ fontSize: '11px', color: 'var(--color-text-tertiary)', marginBottom: '2px', margin: '2px 0' }}>{todayWord.pronunciation}</p>}
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>{todayWord.meaning}</p>
          </div>
        )}
        </>
        )}

      </div>
      </PullToRefresh>
      {showSpeedSheet && (
        <CenterModal
          onClose={() => setShowSpeedSheet(false)}
          title={t.study.selectFolder}
          description={t.study.selectFolderDesc}
          footer={
            <button
              className="no-press-anim glass-press"
              onClick={() => setShowSpeedSheet(false)}
              style={{ ...glassButtonSecondary(isDark), width: '100%', flex: 'none' }}
            >
              {t.common.cancel}
            </button>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '4px' }}>
            <button onClick={() => { setShowSpeedSheet(false); router.push('/study/speed') }}
              style={{ width: '100%', background: 'rgba(28,28,30,0.06)', borderRadius: '16px', padding: '14px 16px', border: '1.5px solid rgba(28,28,30,0.12)', display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', textAlign: 'left' as const }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '13px', background: 'rgba(28,28,30,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px' }}>📚</div>
              <div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{t.study.allWords}</div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>{t.study.allWordsDesc}</div>
              </div>
            </button>
            {speedFolders.map(f => (
              <button key={f.id}
                onClick={() => { setShowSpeedSheet(false); router.push(`/study/speed?folderId=${f.id}`) }}
                disabled={f.word_count === 0}
                style={{ width: '100%', background: 'var(--color-surface)', borderRadius: '16px', padding: '14px 16px', border: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', gap: '12px', cursor: f.word_count === 0 ? 'not-allowed' : 'pointer', textAlign: 'left' as const, opacity: f.word_count === 0 ? 0.4 : 1 }}>
                <div style={{ width: '42px', height: '42px', borderRadius: '13px', background: f.color ? `${f.color}60` : 'rgba(28,28,30,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px' }}>
                  {f.icon || '📚'}
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{f.name}</div>
                  <div style={{ fontSize: '12px', color: f.word_count === 0 ? '#E24B4A' : 'var(--color-text-secondary)' }}>
                    {f.word_count === 0 ? t.home.noWord : t.home.wordCount.replace('{count}', String(f.word_count))}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </CenterModal>
      )}
      {showGoalModal && (
        <DailyGoalModal
          initialGoal={dailyGoal}
          onSave={saveDailyGoal}
          onTurnOff={turnOffDailyGoal}
          onCancel={() => setShowGoalModal(false)}
        />
      )}
      <Coachmark
        id="home"
        targetRef={reviewCardRef}
        text={t.home.coachmarkReview}
        placement="bottom"
      />
    </main>
  )
}

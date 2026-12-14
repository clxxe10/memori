'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  getEffectiveMyColor,
  isDefaultMyColor,
  migrateLegacyDefaultTheme,
  refreshMyColor,
} from '@/lib/colorUtils'
import { usePagePadding } from '@/lib/responsive'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import AlertModal from '@/components/AlertModal'
import DailyGoalModal from '@/components/DailyGoalModal'
import { showAlert } from '@/components/ui/AlertHost'
import { clearAccountLocalStorage, clearAppLocalStorage } from '@/lib/clearAppStorage'
import CenterModal, { ModalFooterButtons, ModalOptionList, ModalOptionRow } from '@/components/ui/CenterModal'
import { showToast } from '@/components/ui/Toast'
import { useIsDark } from '@/hooks/useIsDark'
import { useTranslation } from '@/lib/i18n'
import { glassInputStyle } from '@/lib/glassModalStyles'
import { flatCardStyle } from '@/lib/cardStyles'
import { shallowEqual } from '@/lib/shallowEqual'
import { clearAllTabCache, getTabCache, invalidateTabCache, setTabCache, tabCacheKey } from '@/lib/tabCache'
import {
  disableReminder,
  enableReminder,
  isStudyReminderSupported,
  openNotificationSettings,
} from '@/lib/studyReminder'

type ProfileTabCache = {
  user: any
  stats: { mastered: number; streak: number; total: number }
  nickname: string
  dailyGoal: number | null
}

export default function ProfilePage() {
  const router = useRouter()
  const pagePadding = usePagePadding()
  const bp = useBreakpoint()
  const isDark = useIsDark()
  const { lang, setLang, t } = useTranslation()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState({ mastered: 0, streak: 0, total: 0 })
  const [theme, setTheme] = useState('시스템')
  const [myColor, setMyColor] = useState('#1C1C1E')
  const [useDefaultColor, setUseDefaultColor] = useState(() => {
    if (typeof window === 'undefined') return false
    return isDefaultMyColor()
  })
  const [showThemeSheet, setShowThemeSheet] = useState(false)
  const [showColorSheet, setShowColorSheet] = useState(false)
  const [showLangSheet, setShowLangSheet] = useState(false)
  const [showGoalModal, setShowGoalModal] = useState(false)
  const [showNotifSheet, setShowNotifSheet] = useState(false)
  const [showDeleteSheet, setShowDeleteSheet] = useState(false)
  const [showLogoutSheet, setShowLogoutSheet] = useState(false)
  const [dailyGoal, setDailyGoal] = useState<number | null>(null)
  const [notificationTime, setNotificationTime] = useState('09:00')
  const [notificationEnabled, setNotificationEnabled] = useState(false)
  const [reminderSupported, setReminderSupported] = useState(true)
  const [showNotifDenied, setShowNotifDenied] = useState(false)
  const [nickname, setNickname] = useState('')
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    void isStudyReminderSupported().then(setReminderSupported)
  }, [])

  useEffect(() => {
    let cancelled = false

    const applyLocalPrefs = () => {
      migrateLegacyDefaultTheme()
      const savedTheme = localStorage.getItem('app_theme') || '시스템'
      const savedNotif = localStorage.getItem('notification_enabled')
      const savedNotifTime = localStorage.getItem('notification_time')
      setTheme(savedTheme)
      setUseDefaultColor(isDefaultMyColor())
      setMyColor(getEffectiveMyColor())
      refreshMyColor()
      if (savedNotif !== null) setNotificationEnabled(savedNotif === 'true')
      if (savedNotifTime) setNotificationTime(savedNotifTime)
    }

    let lastPayload: ProfileTabCache | null = null

    const applyCache = (data: ProfileTabCache, force = false) => {
      if (!force && lastPayload) {
        const same =
          lastPayload.user?.id === data.user?.id &&
          lastPayload.user?.user_metadata?.avatar_url === data.user?.user_metadata?.avatar_url &&
          lastPayload.nickname === data.nickname &&
          lastPayload.dailyGoal === data.dailyGoal &&
          shallowEqual(lastPayload.stats, data.stats)
        if (same) {
          applyLocalPrefs()
          return
        }
      }
      lastPayload = data
      setAvatarFailed(false)
      setUser(data.user)
      setStats(data.stats)
      setNickname(data.nickname)
      setDailyGoal(data.dailyGoal)
      applyLocalPrefs()
    }

    const fetchData = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        const user = session?.user ?? null

        if (!user) { setLoading(false); return }

        const name = user.user_metadata?.nickname
          || user.user_metadata?.full_name
          || user.user_metadata?.name
          || user.user_metadata?.preferred_username
          || user.email?.split('@')[0]
          || (lang === 'en' ? 'User' : '사용자')

        const { data: words } = await supabase
          .from('words').select('correct_count').eq('user_id', user.id)
        const { data: statsData } = await supabase
          .from('user_learning_stats').select('*').eq('user_id', user.id).single()

        const nextStats = {
          mastered: words?.filter(w => (w.correct_count || 0) >= 1).length || 0,
          streak: statsData?.streak_days || 0,
          total: words?.length || 0,
        }

        let nextUser = user
        let nextDailyGoal: number | null = null
        const rawMeta = user.user_metadata?.daily_goal
        const metaGoal = Number(rawMeta)
        if (Number.isFinite(metaGoal) && metaGoal > 0) {
          nextDailyGoal = metaGoal
          localStorage.removeItem('daily_goal')
        } else {
          const savedGoal = localStorage.getItem('daily_goal')
          const localGoal = Number(savedGoal)
          if (savedGoal && Number.isFinite(localGoal) && localGoal > 0) {
            nextDailyGoal = localGoal
            const { data } = await supabase.auth.updateUser({ data: { daily_goal: localGoal } })
            if (data.user) nextUser = data.user
            localStorage.removeItem('daily_goal')
          }
        }

        if (cancelled) return
        const payload: ProfileTabCache = {
          user: nextUser,
          stats: nextStats,
          nickname: name,
          dailyGoal: nextDailyGoal,
        }
        applyCache(payload)
        setTabCache(tabCacheKey(user.id, 'profile'), payload)
        setLoading(false)
      } catch (e) {
        console.error('프로필 로딩 오류:', e)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    const boot = async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (cancelled) return
      const uid = session?.user?.id
      if (!uid) {
        setLoading(false)
        return
      }
      const cached = getTabCache<ProfileTabCache>(tabCacheKey(uid, 'profile'))
      if (cached) {
        applyCache(cached, true)
        setLoading(false)
      }
      await fetchData()
    }
    void boot()
    return () => { cancelled = true }
  }, [])

  const handleThemeChange = (t: string) => {
    setTheme(t)
    localStorage.setItem('app_theme', t)
    if (t === '다크') document.documentElement.classList.add('dark')
    else if (t === '라이트') document.documentElement.classList.remove('dark')
    else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      prefersDark
        ? document.documentElement.classList.add('dark')
        : document.documentElement.classList.remove('dark')
    }
    refreshMyColor()
    if (isDefaultMyColor()) setMyColor(getEffectiveMyColor())
  }

  const handleColorChange = (color: string) => {
    setUseDefaultColor(false)
    setMyColor(color)
    localStorage.setItem('app_my_color', color)
    refreshMyColor()
  }

  const handleDefaultToggle = () => {
    const next = !useDefaultColor
    setUseDefaultColor(next)
    if (next) {
      localStorage.removeItem('app_my_color')
      refreshMyColor()
      setMyColor(getEffectiveMyColor())
    } else {
      const color = getEffectiveMyColor()
      localStorage.setItem('app_my_color', color)
      setMyColor(color)
      refreshMyColor()
    }
  }

  const handleLogout = async () => {
    try {
      const supabase = createClient()
      await disableReminder()
      clearAccountLocalStorage()
      refreshMyColor()
      clearAllTabCache()
      await supabase.auth.signOut()
      router.push('/onboarding')
    } catch (e) {
      console.error('로그아웃 오류:', e)
    }
  }

  const groupTitleStyle = {
    fontSize: '13px', fontWeight: 600,
    color: 'var(--color-text-secondary)',
    marginBottom: '8px', letterSpacing: '0.5px',
    textTransform: 'uppercase' as const,
  }

  const groupCardStyle = {
    ...flatCardStyle({ borderRadius: '22px', marginBottom: '8px' }),
    overflow: 'hidden' as const,
  }

  const menuRowStyle = (isLast = false) => ({
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '15px 16px',
    borderBottom: isLast ? 'none' : '0.5px solid var(--color-border)',
    cursor: 'pointer',
  })

  if (!loading && !user) return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)', padding: '0 24px', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div style={{ fontSize: '56px', marginBottom: '16px' }}>👤</div>
      <h2 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-text-primary)', marginBottom: '8px', textAlign: 'center', letterSpacing: '-0.4px' }}>
        {lang === 'en' ? 'Sign in to view profile' : '로그인하고 프로필을 확인해요'}
      </h2>
      <p style={{ fontSize: '15px', color: 'var(--color-text-secondary)', marginBottom: '32px', textAlign: 'center', lineHeight: 1.5 }}>
        {lang === 'en' ? 'Track your learning progress' : '나의 학습 현황을 확인해요'}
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
      minHeight: '100vh', backgroundColor: 'var(--color-bg)',
      paddingBottom: 'calc(140px + env(safe-area-inset-bottom))',
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
    }}>
      <style>{`
        @keyframes skeleton-pulse {
          0% { opacity: 1; }
          50% { opacity: 0.4; }
          100% { opacity: 1; }
        }
      `}</style>
      <div style={{ maxWidth: bp === 'mobile' ? '100%' : '600px', margin: '0 auto', padding: pagePadding }}>

        {/* 헤더 — 셸 즉시 */}
        <h1 style={{ fontSize: '26px', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.5px', marginBottom: '20px' }}>
          {t.profile.title}
        </h1>

        {loading ? (
          <div style={{
            height: '180px', borderRadius: '28px', marginBottom: '20px',
            background: 'var(--color-surface-2)',
            animation: 'skeleton-pulse 1.5s ease-in-out infinite',
          }} />
        ) : (
        /* 프로필 히어로 카드 */
        <div style={{
          background: `linear-gradient(160deg, var(--color-my) 0%, color-mix(in srgb, var(--color-my) 70%, #000) 100%)`,
          borderRadius: '28px',
          padding: '24px 20px 20px',
          marginBottom: '20px',
          boxShadow: '0 12px 28px rgba(0,0,0,0.25)',
          position: 'relative',
          overflow: 'hidden',
        }}>
          {/* 상단: 아바타 + 이름/이메일 + 화살표 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '20px' }}
            onClick={() => router.push('/profile/edit')}
          >
            <div style={{
              width: '64px', height: '64px', borderRadius: '50%',
              background: 'rgba(var(--color-my-contrast-rgb), 0.2)',
              border: '1.5px solid rgba(var(--color-my-contrast-rgb), 0.8)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '24px', fontWeight: 800, color: 'var(--color-my-contrast)',
              flexShrink: 0,
              overflow: 'hidden',
            }}>
              {user?.user_metadata?.avatar_url && !avatarFailed ? (
                <img
                  src={user.user_metadata.avatar_url}
                  alt="avatar"
                  onError={() => setAvatarFailed(true)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                />
              ) : (
                nickname.charAt(0).toUpperCase()
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--color-my-contrast)', letterSpacing: '-0.3px' }}>
                {nickname}
              </div>
              <div style={{ fontSize: '14px', color: 'rgba(var(--color-my-contrast-rgb), 0.75)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.email}
              </div>
            </div>
            <ChevronRight size={18} color="rgba(var(--color-my-contrast-rgb), 0.7)" />
          </div>

          {/* 하단: 통계 3개 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
            {[
              { label: t.profile.mastered, value: stats.mastered },
              { label: t.profile.streak, value: `${stats.streak}${lang === 'en' ? 'd' : '일'}` },
              { label: t.profile.total, value: stats.total },
            ].map(item => (
              <div key={item.label} style={{
                background: 'rgba(var(--color-my-contrast-rgb), 0.14)',
                borderRadius: '14px', padding: '12px 10px',
                textAlign: 'center',
              }}>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-my-contrast)', letterSpacing: '-0.5px' }}>
                  {item.value}
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(var(--color-my-contrast-rgb), 0.7)', marginTop: '2px' }}>
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Memori+ 배너 */}
          <div onClick={() => router.push('/profile/premium')} style={{
            background: 'var(--color-surface)',
            borderRadius: '22px', padding: '16px',
            marginBottom: '24px', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '14px',
            border: '0.5px solid var(--color-border)',
            position: 'relative', overflow: 'hidden',
          }}>
            <div className="memori-plus-icon-box" style={{
              width: '42px', height: '42px', borderRadius: '12px',
              background: 'linear-gradient(135deg, #1C1C1E 0%, #3A3A3C 100%)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              <span style={{ fontSize: '20px', color: '#FFFFFF', lineHeight: 1 }}>✦</span>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '2px' }}>
                Memori+
              </div>
              <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
                {t.profile.premiumDesc}
              </div>
            </div>
            <button style={{
              background: 'var(--color-text-primary)', color: 'var(--color-bg)',
              border: 'none', borderRadius: '9999px',
              padding: '8px 16px', fontSize: '13px', fontWeight: 600,
              cursor: 'pointer', flexShrink: 0,
            }}>{t.profile.upgrade}</button>
          </div>

        {/* 내 계정 */}
        <p style={groupTitleStyle}>{t.profile.myAccount}</p>
        <div style={groupCardStyle}>
          <div style={menuRowStyle()} onClick={() => router.push('/profile/edit')}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.editProfile}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
          <div style={menuRowStyle(true)} onClick={() => router.push('/profile/password')}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.changePassword}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
        </div>

        {/* 학습 및 화면 */}
        <p style={groupTitleStyle}>{t.profile.learningScreen}</p>
        <div style={groupCardStyle}>
          <div style={menuRowStyle()} onClick={() => setShowGoalModal(true)}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.dailyGoal}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '14px', color: 'var(--color-text-tertiary)' }}>
                {dailyGoal != null && dailyGoal > 0 ? t.profile.goalCount(dailyGoal) : t.profile.goalNotSet}
              </span>
              <ChevronRight size={16} color="var(--color-text-tertiary)" />
            </div>
          </div>
          <div style={menuRowStyle()} onClick={() => setShowNotifSheet(true)}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.notifications}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {!reminderSupported && (
                <span style={{ fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
                  {lang === 'en' ? 'App only' : '앱 전용'}
                </span>
              )}
              <ChevronRight size={16} color="var(--color-text-tertiary)" />
            </div>
          </div>
          <div style={menuRowStyle()} onClick={() => setShowThemeSheet(true)}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.theme}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
          <div style={menuRowStyle()} onClick={() => setShowColorSheet(true)}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.myColor}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
          <div style={menuRowStyle(true)} onClick={() => setShowLangSheet(true)}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.language}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
        </div>

        {/* 지원 */}
        <p style={groupTitleStyle}>{t.profile.support}</p>
        <div style={groupCardStyle}>
          <div style={menuRowStyle()} onClick={() => router.push('/profile/support')}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.contact}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
          <div style={menuRowStyle()} onClick={() => window.open('https://apps.apple.com/app/memori/id6785504180', '_blank')}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.rateApp}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
          <div style={menuRowStyle()} onClick={() => router.push('/profile/notices')}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.notices}</span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
          <div
            style={menuRowStyle(true)}
            onClick={() => {
              localStorage.removeItem('coach_home_done')
              localStorage.removeItem('coach_vocab_done')
              localStorage.removeItem('coach_study_done')
              localStorage.removeItem('coach_search_done')
              localStorage.removeItem('tutorial_done')
              router.push('/home')
            }}
          >
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
              {lang === 'en' ? 'View Tutorial Again' : '튜토리얼 다시 보기'}
            </span>
            <ChevronRight size={16} color="var(--color-text-tertiary)" />
          </div>
        </div>

        {/* 로그아웃 - 별도 카드 */}
        <div style={{ ...groupCardStyle, marginTop: '8px' }}>
          <div style={{ ...menuRowStyle(true), justifyContent: 'center' }}
            onClick={() => setShowLogoutSheet(true)}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--color-text-primary)' }}>{t.profile.logout}</span>
          </div>
        </div>

        {/* 계정 탈퇴 - 맨 아래 텍스트 링크 */}
        <div style={{ textAlign: 'center', marginTop: '16px', marginBottom: '20px' }}>
          <button onClick={() => setShowDeleteSheet(true)} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            fontSize: '14px', color: 'var(--color-text-secondary)',
            textDecoration: 'underline',
          }}>{t.profile.deleteAccount}</button>
        </div>

      </div>

      {/* 로그아웃 확인 바텀시트 */}
      {showLogoutSheet && (
        <AlertModal
          title={t.profile.logoutConfirm}
          description={t.profile.logoutDesc}
          confirmText={t.profile.logout}
          isDestructive={true}
          onConfirm={handleLogout}
          onCancel={() => setShowLogoutSheet(false)}
        />
      )}

      {showGoalModal && (
        <DailyGoalModal
          initialGoal={dailyGoal}
          onSave={async (goal) => {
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
            showToast(lang === 'en' ? 'Daily goal saved' : '목표가 저장됐어요')
          }}
          onTurnOff={async () => {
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
          }}
          onCancel={() => setShowGoalModal(false)}
        />
      )}

      {showThemeSheet && (
        <CenterModal onClose={() => setShowThemeSheet(false)} title={t.profile.theme}>
          <ModalOptionList>
            {[
              { value: '시스템', label: t.profile.system },
              { value: '라이트', label: t.profile.light },
              { value: '다크', label: t.profile.dark },
            ].map(opt => (
              <ModalOptionRow
                key={opt.value}
                selected={theme === opt.value}
                onClick={() => handleThemeChange(opt.value)}
                check={<Check size={16} color="currentColor" />}
              >
                {opt.label}
              </ModalOptionRow>
            ))}
          </ModalOptionList>
        </CenterModal>
      )}

      {showColorSheet && (
        <CenterModal
          onClose={() => setShowColorSheet(false)}
          title={t.profile.myColor}
          description={t.profile.brightColorNote}
        >
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            height: '56px', marginBottom: '16px', padding: '0 14px',
            background: isDark ? 'rgba(120,120,128,0.22)' : 'rgba(120,120,128,0.12)',
            borderRadius: '14px', boxSizing: 'border-box',
          }}>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text-primary)' }}>{t.profile.defaultMode}</div>
              <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>{t.profile.defaultModeDesc}</div>
            </div>
            <div onClick={handleDefaultToggle} style={{
              width: '44px', height: '24px', borderRadius: '20px',
              background: useDefaultColor ? 'var(--color-text-primary)' : 'var(--color-border)',
              position: 'relative', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0,
            }}>
              <div style={{
                position: 'absolute', top: '3px',
                left: useDefaultColor ? '23px' : '3px',
                width: '18px', height: '18px', borderRadius: '50%',
                background: useDefaultColor ? 'var(--color-bg)' : 'var(--color-surface)',
                boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'left 0.2s',
              }} />
            </div>
          </div>
          {!useDefaultColor && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ position: 'relative', width: '52px', height: '52px' }}>
                <input
                  type="color"
                  value={myColor}
                  onChange={e => handleColorChange(e.target.value)}
                  style={{
                    width: '52px', height: '52px', borderRadius: '50%',
                    border: 'none', cursor: 'pointer', padding: 0,
                    position: 'absolute', inset: 0, opacity: 0, zIndex: 1,
                  }}
                />
                <div style={{
                  width: '52px', height: '52px', borderRadius: '50%',
                  background: 'conic-gradient(#ffb3c6, #ffd6a5, #fdffb6, #caffbf, #a0c4ff, #bdb2ff, #ffb3c6)',
                  border: '2px solid var(--color-border)', cursor: 'pointer',
                }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '4px' }}>{t.profile.colorSelect}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: myColor, border: '1px solid rgba(0,0,0,0.1)' }} />
                  <span style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>{myColor}</span>
                </div>
              </div>
            </div>
          )}
        </CenterModal>
      )}

      {showLangSheet && (
        <CenterModal
          onClose={() => setShowLangSheet(false)}
          title={t.profile.language}
          description={t.profile.multiLangNote}
        >
          <ModalOptionList>
            {['한국어', 'English'].map(language => {
              const selected = (language === '한국어' && lang === 'ko') || (language === 'English' && lang === 'en')
              return (
                <ModalOptionRow
                  key={language}
                  selected={selected}
                  onClick={() => {
                    setLang(language === 'English' ? 'en' : 'ko')
                    setShowLangSheet(false)
                  }}
                  check={<Check size={16} color="currentColor" />}
                >
                  {language}
                </ModalOptionRow>
              )
            })}
          </ModalOptionList>
        </CenterModal>
      )}

      {showNotifSheet && (
        <CenterModal
          onClose={() => setShowNotifSheet(false)}
          title={t.profile.notifications}
          footer={
            <ModalFooterButtons
              showCancel={false}
              confirmText={t.common.done}
              onCancel={() => setShowNotifSheet(false)}
              onConfirm={() => setShowNotifSheet(false)}
            />
          }
        >
          {!reminderSupported ? (
            <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0, textAlign: 'center', lineHeight: 1.5 }}>
              {lang === 'en' ? 'Available in the app only' : '앱에서만 사용할 수 있어요'}
            </p>
          ) : (
          <>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            height: '56px', padding: '0 14px',
            background: isDark ? 'rgba(120,120,128,0.22)' : 'rgba(120,120,128,0.12)',
            borderRadius: '14px', marginBottom: notificationEnabled ? '16px' : 0, boxSizing: 'border-box',
          }}>
            <div>
              <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text-primary)', margin: 0 }}>{t.profile.dailyReminder}</p>
              <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: 0 }}>{t.profile.dailyReminderDesc}</p>
            </div>
            <div onClick={() => {
              void (async () => {
                const next = !notificationEnabled
                if (!next) {
                  setNotificationEnabled(false)
                  localStorage.setItem('notification_enabled', 'false')
                  await disableReminder()
                  return
                }
                const ok = await enableReminder(notificationTime)
                if (!ok) {
                  setNotificationEnabled(false)
                  localStorage.setItem('notification_enabled', 'false')
                  setShowNotifDenied(true)
                  return
                }
                setNotificationEnabled(true)
                localStorage.setItem('notification_enabled', 'true')
              })()
            }}
              className={notificationEnabled ? 'toggle-on' : undefined}
              style={{ width: '44px', height: '26px', borderRadius: '20px', background: notificationEnabled ? undefined : 'var(--color-track)', position: 'relative', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0 }}>
              <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: notificationEnabled ? '21px' : '3px', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
            </div>
          </div>

          {notificationEnabled && (
            <div>
              <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>{t.profile.notifTime}</p>
              <input
                type="time"
                value={notificationTime}
                onChange={e => {
                  const nextTime = e.target.value
                  setNotificationTime(nextTime)
                  localStorage.setItem('notification_time', nextTime)
                  void enableReminder(nextTime)
                }}
                style={{ ...glassInputStyle(isDark), fontWeight: 700 }}
              />
            </div>
          )}
          </>
          )}
        </CenterModal>
      )}

      {showNotifDenied && (
        <AlertModal
          title={lang === 'en' ? 'Notifications are off' : '알림이 꺼져 있어요'}
          description={lang === 'en'
            ? 'Please allow notifications in Settings > Memori > Notifications'
            : '설정 > Memori > 알림에서 허용해 주세요'}
          confirmText={lang === 'en' ? 'Open Settings' : '설정 열기'}
          cancelText={t.common.cancel}
          onConfirm={() => {
            setShowNotifDenied(false)
            void openNotificationSettings()
          }}
          onCancel={() => setShowNotifDenied(false)}
        />
      )}

      {/* 계정 탈퇴 바텀시트 */}
      {showDeleteSheet && (
        <AlertModal
          title={t.profile.deleteConfirm}
          description={t.profile.deleteDesc}
          confirmText={t.profile.deleteAccount}
          isDestructive={true}
          onConfirm={async () => {
            try {
              const supabase = createClient()
              if (!user) { await showAlert(t.alert.checkLogin); return }
              let session = (await supabase.auth.getSession()).data.session
              if (!session) {
                const { data } = await supabase.auth.refreshSession()
                session = data.session
              }
              if (!session?.access_token) {
                await showAlert(t.alert.deleteAccountFailed)
                return
              }
              const res = await fetch('/api/delete-account', {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${session.access_token}` },
              })
              if (!res.ok) {
                console.error('탈퇴 API 실패:', await res.text())
                await showAlert(t.alert.deleteAccountFailed)
                return
              }
              await disableReminder()
              clearAppLocalStorage()
              clearAllTabCache()
              await supabase.auth.signOut()
              setShowDeleteSheet(false)
              router.push('/onboarding')
            } catch (e) {
              console.error('탈퇴 오류:', e)
              await showAlert(t.alert.deleteAccountFailed)
            }
          }}
          onCancel={() => setShowDeleteSheet(false)}
        />
      )}

    </main>
  )
}

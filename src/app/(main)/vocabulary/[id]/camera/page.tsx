'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { ArrowLeft, Camera, Image, Loader2 } from 'lucide-react'

import { createClient } from '@/lib/supabase/client'
import { detectLanguage } from '@/lib/detectLanguage'
import { showToast } from '@/components/ui/Toast'
import { showAlert } from '@/components/ui/AlertHost'
import { fetchAiApi } from '@/lib/aiApiFetch'
import { canUsePhotoExtract, claimPhotoExtractBonus } from '@/lib/premium'
import { CONTENT_MAX_WIDTH, usePagePadding } from '@/lib/responsive'
import { useTranslation } from '@/lib/i18n'
import { invalidateTabCache } from '@/lib/tabCache'
import { ADMOB_REWARD_PHOTO_EXTRACT } from '@/lib/adConfig'
import { showRewardAd } from '@/lib/rewardAd'
import CenterModal from '@/components/ui/CenterModal'
import { useIsDark } from '@/hooks/useIsDark'
import {
  glassButtonPrimary,
  glassButtonSecondary,
} from '@/lib/glassModalStyles'

export default function CameraPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useParams()
  const folderId = params.id as string
  const padding = usePagePadding('100px')
  const fileRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [words, setWords] = useState<
    Array<{
      word: string
      meaning: string
      part_of_speech: string
      pronunciation: string
      example: string
      selected: boolean
    }>
  >([])
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [loadingMsg, setLoadingMsg] = useState('')
  const [showPhotoGate, setShowPhotoGate] = useState(false)
  const [adLoading, setAdLoading] = useState(false)
  const isDark = useIsDark()
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  const handleWatchPhotoAd = async () => {
    if (adLoading) return
    setAdLoading(true)
    try {
      const result = await showRewardAd(ADMOB_REWARD_PHOTO_EXTRACT)
      if (result === 'rewarded') {
        const bonus = await claimPhotoExtractBonus()
        if (bonus.ok) {
          setShowPhotoGate(false)
          showToast(t.study.adComplete)
        } else if (bonus.reason === 'quota_exceeded') {
          await showAlert('오늘 광고 보너스를 모두 사용했어요')
        } else if (bonus.reason !== 'no_session' && bonus.reason !== 'unauthorized') {
          await showAlert(t.alert.aiFailed)
        }
      } else if (result === 'dismissed') {
        await showAlert(t.study.adWatchToUnlock)
      } else {
        await showAlert(t.alert.adLoadFailed)
      }
    } finally {
      setAdLoading(false)
    }
  }

  const LOADING_MESSAGES = [
    '사진을 분석하고 있어요...',
    '단어를 찾고 있어요...',
    '뜻을 정리하고 있어요...',
    '발음기호를 확인하고 있어요...',
    '예문을 만들고 있어요...',
    '거의 다 됐어요!',
  ]

  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = `
      @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
    `
    document.head.appendChild(style)
    return () => { document.head.removeChild(style) }
  }, [])

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const startTimer = () => {
    stopTimer()
    setElapsed(0)
    setLoadingMsg(LOADING_MESSAGES[0])
    let count = 0
    timerRef.current = setInterval(() => {
      count++
      setElapsed(count)
      const msgIdx = Math.min(Math.floor(count / 3), LOADING_MESSAGES.length - 1)
      setLoadingMsg(LOADING_MESSAGES[msgIdx])
    }, 1000)
  }

  useEffect(() => {
    return () => stopTimer()
  }, [])

  const compressImage = (file: File, maxWidth = 1024): Promise<string> => {
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      const img = document.createElement('img')
      img.onload = () => {
        let { width, height } = img
        if (width > maxWidth) {
          height = (height * maxWidth) / width
          width = maxWidth
        }
        canvas.width = width
        canvas.height = height
        ctx.drawImage(img, 0, 0, width, height)
        const compressed = canvas.toDataURL('image/jpeg', 0.8)
        resolve(compressed.split(',')[1])
      }
      img.onerror = () => reject(new Error('이미지 로드 실패'))
      img.src = URL.createObjectURL(file)
    })
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setPreview(URL.createObjectURL(file))
    setError('')
  }

  const handleAnalyzeClick = async () => {
    const { canUse, needAd, isPremiumUser } = await canUsePhotoExtract()
    if (canUse) {
      handleAnalyze()
    } else if (needAd) {
      setShowPhotoGate(true)
    } else if (isPremiumUser) {
      showToast('오늘 사진 추출 한도에 도달했어요', 'error')
    }
  }

  const handleAnalyze = async () => {
    if (!imageFile) return
    setIsAnalyzing(true)
    startTimer()
    setError('')
    try {
      const base64 = await compressImage(imageFile)

      const result = await fetchAiApi('/api/extract-words', {
        image: base64,
        media_type: 'image/jpeg',
      })

      if (!result.ok) {
        if (result.reason === 'too_large' || result.reason === 'bad_request') {
          showToast('사진이 너무 커요', 'error')
        } else if (result.reason === 'quota_exceeded') {
          // Free users unlock via ad; premium has a hard daily cap
          const gate = await canUsePhotoExtract()
          if (gate.isPremiumUser) {
            showToast('오늘 사진 추출 한도에 도달했어요', 'error')
          } else {
            setShowPhotoGate(true)
          }
        } else if (result.reason === 'rate_limited') {
          showToast('잠시 후 다시 시도해 주세요', 'error')
        } else if (result.reason !== 'no_session' && result.reason !== 'unauthorized') {
          showToast(t.alert.aiFailed, 'error')
        }
        return
      }

      const data = await result.response.json()
      if (data.error || !Array.isArray(data.words)) {
        showToast(t.alert.aiFailed, 'error')
        return
      }

      setWords(prev => [...prev, ...data.words.map((w: { word: string; meaning: string; part_of_speech?: string; pronunciation?: string; example?: string }) => ({ ...w, selected: true }))])
      showToast('단어를 찾았어요!')
    } catch {
      showToast(t.alert.aiFailed, 'error')
    } finally {
      stopTimer()
      setIsAnalyzing(false)
      setPreview(null)
      setImageFile(null)
    }
  }

  const handleSave = async () => {
    const selected = words.filter((w) => w.selected)
    if (selected.length === 0) return
    setIsSaving(true)
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (!user) { setIsSaving(false); return }
      const { error } = await supabase.from('words').insert(
        selected.map((w) => ({
          user_id: user.id,
          folder_id: folderId,
          word: w.word,
          meaning: w.meaning,
          part_of_speech: w.part_of_speech || null,
          pronunciation: w.pronunciation || null,
          example: w.example || null,
        }))
      )
      if (error) { await showAlert(t.alert.saveFailed); setIsSaving(false); return }
      if (selected.length > 0) {
        const detectedLang = detectLanguage(selected[0].word)
        await supabase
          .from('folders')
          .update({ language: detectedLang })
          .eq('id', folderId)
      }
      invalidateTabCache(['home', 'vocabulary', 'study', 'profile'])
      showToast('단어장에 추가됐어요!')
      router.back()
    } catch {
      setError('저장에 실패했어요.')
      setIsSaving(false)
    }
  }

  const getPosStyle = (pos: string | null) => {
    if (!pos) return { bg: 'rgba(142,142,147,0.12)', color: '#636366' }
    if (pos.includes('동사')) return { bg: 'rgba(52,199,89,0.12)', color: '#1A7F3C' }
    if (pos.includes('명사')) return { bg: 'rgba(0,122,255,0.12)', color: '#0055B3' }
    if (pos.includes('형용사')) return { bg: 'rgba(255,149,0,0.12)', color: '#B86800' }
    if (pos.includes('부사')) return { bg: 'rgba(175,82,222,0.12)', color: '#7B2FBE' }
    if (pos.includes('접속사')) return { bg: 'rgba(255,59,48,0.12)', color: '#C0392B' }
    if (pos.includes('전치사')) return { bg: 'rgba(0,199,190,0.12)', color: '#007A76' }
    if (pos.includes('감탄사')) return { bg: 'rgba(255,204,0,0.12)', color: '#8B6800' }
    if (pos.toLowerCase().includes('verb')) return { bg: 'rgba(52,199,89,0.12)', color: '#1A7F3C' }
    if (pos.toLowerCase().includes('noun')) return { bg: 'rgba(0,122,255,0.12)', color: '#0055B3' }
    if (pos.toLowerCase().includes('adj')) return { bg: 'rgba(255,149,0,0.12)', color: '#B86800' }
    if (pos.toLowerCase().includes('adv')) return { bg: 'rgba(175,82,222,0.12)', color: '#7B2FBE' }
    return { bg: 'rgba(142,142,147,0.12)', color: '#636366' }
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--color-bg)',
        fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
        padding,
        paddingBottom: '100px',
      }}
    >
      <div style={{ maxWidth: CONTENT_MAX_WIDTH, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
          <button
            onClick={() => router.back()}
            style={{ background: 'none', border: 'none', padding: '4px', cursor: 'pointer' }}
          >
            <ArrowLeft size={22} color="var(--color-text-primary)" />
          </button>
          <h1 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-text-primary)', margin: 0 }}>{t.vocab.camera}</h1>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        {!preview && words.length === 0 ? (
          <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              onClick={() => {
                if (fileRef.current) {
                  fileRef.current.capture = 'environment'
                  fileRef.current.multiple = false
                  fileRef.current.click()
                }
              }}
              style={{
                width: '100%',
                height: '120px',
                background: 'var(--color-surface)',
                border: '1.5px solid var(--color-border)',
                borderRadius: '20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'rgba(28,28,30,0.10)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Camera size={22} color="var(--color-text-primary)" />
              </div>
              <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{t.vocab.takePhoto}</span>
            </button>
            <button
              onClick={() => {
                if (fileRef.current) {
                  fileRef.current.removeAttribute('capture')
                  fileRef.current.multiple = true
                  fileRef.current.click()
                }
              }}
              style={{
                width: '100%',
                height: '120px',
                background: 'var(--color-surface)',
                border: '1.5px solid var(--color-border)',
                borderRadius: '20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'rgba(28,28,30,0.10)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Image size={22} color="var(--color-text-primary)" />
              </div>
              <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{t.vocab.fromGallery}</span>
            </button>
          </div>
          <div style={{
            marginTop: '16px',
            padding: '14px 16px',
            background: 'var(--vocab-card-bg)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            borderRadius: '14px',
            border: '0.5px solid var(--vocab-card-border)',
          }}>
            <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>
              {t.vocab.aiTip}
            </p>
            <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '12px', color: 'var(--color-text-tertiary)', lineHeight: 1.6 }}>
              <li>글자가 흐릿하지 않고 또렷하게 보이도록 촬영해주세요</li>
              <li>빛 반사나 그림자가 적은 곳에서 촬영해주세요</li>
              <li>화면을 너무 기울이지 말고 정면에서 촬영해주세요</li>
              <li>한 번에 너무 많은 단어보단 한 페이지씩 나눠서 찍어주세요</li>
            </ul>
          </div>
          </>
        ) : (
          <div>
            {preview && (
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <img
                src={preview}
                alt="preview"
                style={{ width: '100%', borderRadius: '16px', maxHeight: '240px', objectFit: 'cover' }}
              />
              <button
                onClick={() => {
                  setPreview(null)
                  setImageFile(null)
                  setWords([])
                }}
                style={{
                  position: 'absolute',
                  top: '8px',
                  right: '8px',
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'rgba(0,0,0,0.5)',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--color-neutral-contrast)',
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ✕
              </button>
            </div>
            )}

            {preview && (
              <button
                onClick={handleAnalyzeClick}
                disabled={isAnalyzing}
                style={{
                  width: '100%',
                  height: '52px',
                  background: 'var(--color-neutral)',
                  color: 'var(--color-neutral-contrast)',
                  border: 'none',
                  borderRadius: '14px',
                  fontSize: '15px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  opacity: isAnalyzing ? 0.7 : 1,
                  marginBottom: '12px',
                }}
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> {t.vocab.extracting}
                  </>
                ) : (
                  t.vocab.extractBtn
                )}
              </button>
            )}

            {error && <p style={{ fontSize: '13px', color: '#E24B4A', marginBottom: '12px' }}>{error}</p>}

            {words.length > 0 && (
              <div>
                <p style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '10px' }}>
                  추출된 단어 {words.length}개 — 저장할 단어를 선택하세요
                </p>
                <button
                  onClick={() => {
                    if (fileRef.current) {
                      fileRef.current.removeAttribute('capture')
                      fileRef.current.click()
                    }
                  }}
                  style={{
                    width: '100%', height: '44px',
                    background: 'var(--color-surface-2)',
                    border: '1px solid var(--color-border)',
                    borderRadius: '12px',
                    fontSize: '13px', fontWeight: 600,
                    color: 'var(--color-text-primary)',
                    cursor: 'pointer', marginBottom: '12px',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                >
                  {t.vocab.addMorePhoto}
                </button>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                  {words.map((w, i) => {
                    const posStyle = getPosStyle(w.part_of_speech || null)
                    return (
                    <div
                      key={i}
                      onClick={() =>
                        setWords((prev) =>
                          prev.map((item, idx) => (idx === i ? { ...item, selected: !item.selected } : item))
                        )
                      }
                      style={{
                        background: 'var(--color-surface)',
                        borderRadius: '14px',
                        padding: '12px 14px',
                        border: w.selected ? '1.5px solid var(--color-neutral)' : '1.5px solid var(--color-border)',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '3px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0 }}>
                          <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--color-text-primary)' }}>{w.word}</span>
                          {w.part_of_speech && (
                            <span
                              style={{
                                background: posStyle.bg,
                                color: posStyle.color,
                                borderRadius: '6px',
                                padding: '2px 7px',
                                fontSize: '10px',
                                fontWeight: 600,
                                flexShrink: 0,
                              }}
                            >
                              {w.part_of_speech}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            width: '20px',
                            height: '20px',
                            borderRadius: '50%',
                            background: w.selected ? 'var(--color-neutral)' : 'var(--color-surface-2)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {w.selected && <span style={{ color: 'var(--color-neutral-contrast)', fontSize: '11px' }}>✓</span>}
                        </div>
                      </div>
                      <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: 0 }}>{w.meaning}</p>
                      {w.pronunciation && <p style={{ fontSize: '11px', color: 'var(--color-text-tertiary)', margin: '2px 0 0' }}>{w.pronunciation}</p>}
                    </div>
                    )
                  })}
                </div>
                <button
                  onClick={handleSave}
                  disabled={isSaving || words.filter((w) => w.selected).length === 0}
                  style={{
                    width: '100%',
                    height: '52px',
                    background: 'var(--color-neutral)',
                    color: 'var(--color-neutral-contrast)',
                    border: 'none',
                    borderRadius: '14px',
                    fontSize: '15px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    opacity: isSaving ? 0.6 : 1,
                  }}
                >
                  {isSaving ? t.vocab.saving : `선택한 ${words.filter((w) => w.selected).length}개 저장하기`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {showPhotoGate && (
        <CenterModal
          onClose={() => setShowPhotoGate(false)}
          title={t.vocab.dailyLimit}
          description={t.vocab.watchAdDesc}
          footer={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                className="no-press-anim glass-press"
                onClick={() => { void handleWatchPhotoAd() }}
                disabled={adLoading}
                style={{
                  ...glassButtonPrimary(isDark),
                  width: '100%', flex: 'none',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  opacity: adLoading ? 0.7 : 1,
                  cursor: adLoading ? 'not-allowed' : 'pointer',
                }}
              >
                {adLoading ? (
                  <>
                    <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                    {t.study.adLoading}
                  </>
                ) : (
                  t.vocab.watchAd
                )}
              </button>
              <button
                className="no-press-anim glass-press"
                onClick={() => { setShowPhotoGate(false); router.push('/profile/premium') }}
                style={{ ...glassButtonSecondary(isDark), width: '100%', flex: 'none' }}
              >
                👑 프리미엄 구독하기 (월 4,900원)
              </button>
              <button
                onClick={() => setShowPhotoGate(false)}
                style={{ background: 'none', border: 'none', fontSize: '14px', color: 'var(--color-text-secondary)', cursor: 'pointer', padding: '8px' }}
              >
                {t.common.cancel}
              </button>
            </div>
          }
        >
          <div style={{ fontSize: '44px', textAlign: 'center' }}>📸</div>
        </CenterModal>
      )}
      {isAnalyzing && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            gap: '20px',
            fontFamily: '-apple-system, sans-serif',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              border: '3px solid rgba(255,255,255,0.1)',
              borderTop: '3px solid #FFFFFF',
              animation: 'spin 1s linear infinite',
            }}
          />

          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: '16px', fontWeight: 700, color: '#FFFFFF', marginBottom: '8px' }}>
              {loadingMsg}
            </p>
            <p style={{ fontSize: '13px', color: 'rgba(255,255,255,0.4)' }}>{elapsed}초 경과</p>
          </div>

          <div
            style={{
              width: '200px',
              height: '4px',
              background: 'rgba(255,255,255,0.1)',
              borderRadius: '4px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                borderRadius: '4px',
                background: 'var(--color-neutral)',
                width: `${Math.min((elapsed / 20) * 100, 95)}%`,
                transition: 'width 1s ease',
              }}
            />
          </div>

          <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.3)', textAlign: 'center', maxWidth: '240px' }}>
            AI가 사진에서 단어를 추출하고 있어요
          </p>
        </div>
      )}
    </main>
  )
}

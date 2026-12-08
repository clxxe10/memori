'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { calculateNextReview } from '@/lib/srs'
import { recordStudyProgress } from '@/lib/studyTracker'
import { invalidateTabCache } from '@/lib/tabCache'
import { usePagePadding } from '@/lib/responsive'
import { useKeyboardInset, useLockBodyScroll } from '@/hooks/useKeyboardInset'
import { useTranslation } from '@/lib/i18n'

type Word = {
  id: string
  word: string
  meaning: string
  part_of_speech: string | null
  pronunciation: string | null
  correct_count: number
  review_interval: number
  ease_factor: number
  next_review_date: string | null
}

function TypingContent() {
  const { t, lang } = useTranslation()
  const router = useRouter()
  const searchParams = useSearchParams()
  const isMemorySet = searchParams.get('memoryset') === 'true'
  const folderId = searchParams.get('folderId') || searchParams.get('folder')
  const direction = searchParams.get('direction') || 'word-to-meaning'
  const { keyboardOpen } = useKeyboardInset()
  useLockBodyScroll()
  const padding = usePagePadding(keyboardOpen ? '0px' : 'max(24px, calc(env(safe-area-inset-bottom) + 16px))')

  const [words, setWords] = useState<Word[]>([])
  const [current, setCurrent] = useState(0)
  const [loading, setLoading] = useState(true)
  const [finished, setFinished] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const [result, setResult] = useState<'correct' | 'wrong' | null>(null)
  const [stats, setStats] = useState({ correct: 0, wrong: 0 })
  const [wrongWords, setWrongWords] = useState<typeof words>([])
  const [folderName, setFolderName] = useState('')
  useEffect(() => {
    const fetchWords = async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (!user) return
      if (folderId) {
        const { data: folder } = await supabase.from('folders').select('name').eq('id', folderId).single()
        if (folder) setFolderName(folder.name)
      }
      let query = supabase.from('words').select('*').eq('user_id', user.id)
      if (folderId) query = query.eq('folder_id', folderId)
      const { data } = await query
      if (data) setWords(data.sort(() => Math.random() - 0.5))
      setLoading(false)
    }
    fetchWords()
  }, [folderId])

  const getPosStyle = (pos: string | null) => {
    if (!pos) return { bg: 'rgba(142,142,147,0.12)', color: '#636366' }
    if (pos.includes('동사')) return { bg: 'rgba(52,199,89,0.12)', color: '#1A7F3C' }
    if (pos.includes('명사')) return { bg: 'rgba(0,122,255,0.12)', color: '#0055B3' }
    if (pos.includes('형용사')) return { bg: 'rgba(255,149,0,0.12)', color: '#B86800' }
    if (pos.includes('부사')) return { bg: 'rgba(175,82,222,0.12)', color: '#7B2FBE' }
    if (pos.includes('접속사')) return { bg: 'rgba(255,59,48,0.12)', color: '#C0392B' }
    if (pos.includes('전치사')) return { bg: 'rgba(0,199,190,0.12)', color: '#007A76' }
    if (pos.includes('감탄사')) return { bg: 'rgba(255,204,0,0.12)', color: '#8B6800' }
    return { bg: 'rgba(142,142,147,0.12)', color: '#636366' }
  }

  const normalizeMeaning = (s: string) =>
    s.replace(/\([^)]*\)/g, '').replace(/[~\s.]/g, '').toLowerCase()

  const isMeaningMatch = (input: string, meaning: string) => {
    const normalizedInput = normalizeMeaning(input)
    if (!normalizedInput) return false
    return meaning
      .split(/[,;/]/)
      .map(normalizeMeaning)
      .filter(Boolean)
      .some(part => part === normalizedInput)
  }

  const handleCheck = async () => {
    if (!inputValue.trim() || result) return
    const word = words[current]
    if (!word) return
    const isCorrect = direction === 'word-to-meaning'
      ? isMeaningMatch(inputValue, word.meaning)
      : inputValue.trim().toLowerCase() === word.word.trim().toLowerCase()
    setResult(isCorrect ? 'correct' : 'wrong')
    if (!isCorrect) setWrongWords(prev => [...prev, word])
    const supabase = createClient()

    const { nextInterval, nextEaseFactor, nextReviewDate } = calculateNextReview(
      word.correct_count || 0,
      word.review_interval || 0,
      word.ease_factor || 2.5,
      isCorrect
    )

    await supabase.from('words').update({
      correct_count: isCorrect ? (word.correct_count || 0) + 1 : Math.max(0, (word.correct_count || 0) - 1),
      difficulty: isCorrect ? 'easy' : 'hard',
      last_difficulty: isCorrect ? 'easy' : 'hard',
      next_review_date: nextReviewDate,
      review_interval: nextInterval,
      ease_factor: nextEaseFactor,
    }).eq('id', word.id)
    invalidateTabCache(['home', 'profile', 'vocabulary'])
    setStats(prev => ({ correct: isCorrect ? prev.correct + 1 : prev.correct, wrong: !isCorrect ? prev.wrong + 1 : prev.wrong }))
  }

  const handleRetryWrong = () => {
    setWords(wrongWords)
    setWrongWords([])
    setCurrent(0)
    setInputValue('')
    setResult(null)
    setFinished(false)
    setStats({ correct: 0, wrong: 0 })
  }

  const handleNext = async () => {
    if (current + 1 >= words.length) {
      await recordStudyProgress(words.length)
      setFinished(true)
    } else {
      setCurrent(p => p + 1)
      setInputValue('')
      setResult(null)
    }
  }

  if (loading) return <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)', fontFamily: '-apple-system, sans-serif' }}><p style={{ color: 'var(--color-text-secondary)' }}>{t.common.loading}</p></main>

  if (finished) return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)', fontFamily: '-apple-system, sans-serif', padding: '0 24px' }}>
      <div style={{ fontSize: '56px', marginBottom: '16px' }}>🎉</div>
      <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-text-primary)', marginBottom: '8px' }}>{t.study.complete}</h1>
      <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', marginBottom: '32px' }}>{lang === 'en' ? `Solved ${words.length} questions` : `총 ${words.length}개 풀었어요`}</p>
      <div style={{ display: 'flex', gap: '12px', marginBottom: '32px', width: '100%', maxWidth: '320px' }}>
        <div style={{ flex: 1, background: 'var(--color-correct-bg)', borderRadius: '16px', padding: '16px', textAlign: 'center' }}>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-correct)' }}>{stats.correct}</div>
          <div style={{ fontSize: '13px', color: 'var(--color-correct)', marginTop: '4px' }}>{t.study.correct}</div>
        </div>
        <div style={{ flex: 1, background: 'var(--color-incorrect-bg)', borderRadius: '16px', padding: '16px', textAlign: 'center' }}>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-incorrect)' }}>{stats.wrong}</div>
          <div style={{ fontSize: '13px', color: 'var(--color-incorrect)', marginTop: '4px' }}>{t.study.wrong}</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', maxWidth: '320px' }}>
        <button onClick={() => { setCurrent(0); setFinished(false); setInputValue(''); setResult(null); setStats({ correct: 0, wrong: 0 }); setWords(prev => [...prev].sort(() => Math.random() - 0.5)) }}
          style={{ width: '100%', height: '52px', background: 'var(--color-neutral)', color: 'var(--color-neutral-contrast)', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          <RotateCcw size={18} /> {t.study.restart}
        </button>
        {wrongWords.length > 0 && (
          <button onClick={handleRetryWrong} style={{
            width: '100%', height: '52px',
            background: 'var(--color-incorrect-bg)',
            color: 'var(--color-incorrect)',
            border: '1.5px solid var(--color-incorrect)',
            borderRadius: '14px', fontSize: '15px', fontWeight: 700,
            cursor: 'pointer', display: 'flex', alignItems: 'center',
            justifyContent: 'center', gap: '8px',
          }}>
            <RotateCcw size={18} /> {t.study.retryWrong.replace('{count}', String(wrongWords.length))}
          </button>
        )}
        {isMemorySet ? (
          <button onClick={() => router.push('/study/memoryset/complete')}
            style={{ width: '100%', height: '52px', background: 'var(--color-neutral)', color: 'var(--color-neutral-contrast)', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: 700, cursor: 'pointer' }}>
            {`🎉 ${t.study.memorySet} ${t.study.complete}`}
          </button>
        ) : (
          <button onClick={() => router.back()}
            style={{ width: '100%', height: '52px', background: 'var(--color-bg)', color: 'var(--color-text-primary)', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: 600, cursor: 'pointer' }}>
            {t.study.goBack}
          </button>
        )}
      </div>
    </main>
  )

  if (words.length === 0) return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)', fontFamily: '-apple-system, sans-serif', padding: '0 24px' }}>
      <p style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '8px' }}>{t.study.noWords}</p>
      <button onClick={() => router.back()} style={{ height: '50px', padding: '0 32px', background: 'var(--color-neutral)', color: 'var(--color-neutral-contrast)', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: 600, cursor: 'pointer' }}>{t.study.goBack}</button>
    </main>
  )

  const word = words[current]
  if (!word) return null
  const posStyle = getPosStyle(word.part_of_speech)
  const progress = (current / words.length) * 100
  const promptText = direction === 'word-to-meaning' ? word.word : word.meaning
  const answerText = direction === 'word-to-meaning' ? word.meaning : word.word
  const hintText = direction === 'word-to-meaning' ? t.study.typeMeaning : t.study.typeWord
  const placeholder = direction === 'word-to-meaning' ? t.study.typeMeaningPlaceholder : t.study.typeWordPlaceholder

  return (
    <main style={{ position: 'fixed', inset: 0, height: 'calc(100dvh - var(--kb-height, 0px))', backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif', overflow: 'hidden', animation: 'pageEnter 0.25s cubic-bezier(0.32, 0.72, 0, 1) both', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding, maxWidth: 'min(560px, 100%)', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexShrink: 0 }}>
          <button onClick={() => router.back()} style={{ background: 'none', border: 'none', padding: '4px', cursor: 'pointer' }}>
            <ArrowLeft size={22} color="var(--color-text-primary)" />
          </button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>{t.study.typing}</div>
            {folderName && <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)' }}>{folderName}</div>}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', fontWeight: 600 }}>{current + 1}/{words.length}</div>
        </div>

        <div style={{ height: '4px', background: 'var(--color-track)', borderRadius: '4px', marginBottom: '14px', flexShrink: 0 }}>
          <div style={{ height: '4px', background: 'var(--color-neutral)', borderRadius: '4px', width: `${progress}%`, transition: 'width 0.3s ease' }} />
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly', gap: '16px', overflowY: 'auto' }}>
          <div style={{ background: 'var(--color-surface)', borderRadius: '20px', boxShadow: '0 4px 20px rgba(0,0,0,0.09)', padding: '32px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '10px' }}>{hintText}</div>
            <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--color-text-primary)', marginBottom: '10px' }}>{promptText}</div>
            <span style={{ background: posStyle.bg, color: posStyle.color, borderRadius: '6px', padding: '3px 10px', fontSize: '12px', fontWeight: 600 }}>
              {word.part_of_speech || (lang === 'en' ? 'Other' : '기타')}
            </span>
          </div>

          <div style={{ paddingBottom: '8px' }}>
            <input
              value={inputValue}
              onChange={e => { if (!result) setInputValue(e.target.value) }}
              onKeyDown={e => e.key === 'Enter' && !result && handleCheck()}
              placeholder={placeholder}
              autoFocus
              style={{
                width: '100%', height: '54px',
                background: result === 'correct' ? 'var(--color-correct-bg)' : result === 'wrong' ? 'var(--color-incorrect-bg)' : 'var(--color-surface)',
                border: `1.5px solid ${result === 'correct' ? 'var(--color-correct)' : result === 'wrong' ? 'var(--color-incorrect)' : 'var(--color-border)'}`,
                borderRadius: '14px', padding: '0 16px',
                fontSize: '17px', color: 'var(--color-text-primary)', outline: 'none',
                boxSizing: 'border-box' as const, marginBottom: '8px',
              }}
            />
            {result === 'wrong' && (
              <div style={{ fontSize: '14px', color: 'var(--color-incorrect)', textAlign: 'center', marginBottom: '8px' }}>
                {lang === 'en' ? 'Answer:' : '정답:'} <strong>{answerText}</strong>
              </div>
            )}
            {result === 'correct' && (
              <div style={{ fontSize: '14px', color: 'var(--color-correct)', textAlign: 'center', marginBottom: '8px' }}>
                {t.study.correctCelebrate}
              </div>
            )}
          </div>

          {!result ? (
            <button onClick={handleCheck} disabled={!inputValue.trim()}
              style={{ width: '100%', height: '52px', background: inputValue.trim() ? 'var(--color-neutral)' : 'var(--color-surface-2)', color: inputValue.trim() ? 'var(--color-neutral-contrast)' : 'var(--color-text-secondary)', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: 700, cursor: inputValue.trim() ? 'pointer' : 'not-allowed', opacity: inputValue.trim() ? 1 : 0.6 }}>
              {t.study.confirm}
            </button>
          ) : (
            <button onClick={handleNext}
              style={{ width: '100%', height: '52px', background: 'var(--color-neutral)', color: 'var(--color-neutral-contrast)', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: 700, cursor: 'pointer' }}>
              {t.study.nextArrow}
            </button>
          )}
        </div>

      </div>
    </main>
  )
}

export default function TypingPage() {
  const { t } = useTranslation()
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)' }}><p style={{ color: 'var(--color-text-secondary)' }}>{t.common.loading}</p></div>}>
      <TypingContent />
    </Suspense>
  )
}

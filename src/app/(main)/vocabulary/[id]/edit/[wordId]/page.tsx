'use client'

import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { CONTENT_MAX_WIDTH, usePagePadding } from '@/lib/responsive'
import { useTranslation } from '@/lib/i18n'
import { showAlert, showConfirm } from '@/components/ui/AlertHost'
import { showToast } from '@/components/ui/Toast'
import { invalidateTabCache } from '@/lib/tabCache'

export default function EditWordPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useParams()
  const wordId = params.wordId as string
  const padding = usePagePadding()

  const [form, setForm] = useState({
    word: '', meaning: '', part_of_speech: '',
    example: '', pronunciation: '', difficulty: 'normal',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const fetch = async () => {
      const supabase = createClient()
      const { data } = await supabase.from('words').select('*').eq('id', wordId).single()
      if (data) setForm({
        word: data.word || '',
        meaning: data.meaning || '',
        part_of_speech: data.part_of_speech || '',
        example: data.example || '',
        pronunciation: data.pronunciation || '',
        difficulty: data.difficulty || 'normal',
      })
      setLoading(false)
    }
    fetch()
  }, [wordId])

  const handleSave = async () => {
    setSaving(true)
    try {
      const supabase = createClient()
      const { error } = await supabase.from('words').update(form).eq('id', wordId)
      if (error) {
        await showAlert(t.alert.saveFailed)
        return
      }
      invalidateTabCache(['home', 'vocabulary', 'study', 'profile'])
      showToast(t.common.save)
      router.back()
    } catch (e) {
      console.error('단어 저장 오류:', e)
      await showAlert(t.alert.saveFailed)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    const ok = await showConfirm({
      title: t.alert.deleteWordConfirm,
      confirmText: t.common.delete,
      destructive: true,
    })
    if (!ok) return
    try {
      const supabase = createClient()
      const { error } = await supabase.from('words').delete().eq('id', wordId)
      if (error) {
        await showAlert(t.alert.deleteFailed)
        return
      }
      invalidateTabCache(['home', 'vocabulary', 'study', 'profile'])
      showToast(t.common.delete)
      router.back()
    } catch (e) {
      console.error('단어 삭제 오류:', e)
      await showAlert(t.alert.deleteFailed)
    }
  }

  const inputStyle = {
    width: '100%', height: '50px',
    backgroundColor: 'var(--color-surface)',
    border: '1.5px solid var(--color-border)',
    borderRadius: '14px',
    padding: '0 16px',
    fontSize: '16px', color: 'var(--color-text-primary)',
    outline: 'none', boxSizing: 'border-box' as const,
  }

  const labelStyle = {
    fontSize: '13px', fontWeight: 600, color: 'var(--color-text-secondary)',
    marginBottom: '8px', display: 'block',
  }

  return (
    <main style={{
      minHeight: '100vh',
      backgroundColor: 'var(--color-bg)',
      paddingBottom: 'calc(100px + var(--kb-height, 0px))',
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
    }}>
      <div style={{ maxWidth: CONTENT_MAX_WIDTH, margin: '0 auto', padding }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '28px' }}>
          <button onClick={() => router.back()} style={{ background: 'none', border: 'none', padding: '4px', cursor: 'pointer' }}>
            <ArrowLeft size={22} color="var(--color-text-primary)" />
          </button>
          <h1 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-text-primary)', margin: 0 }}>{t.vocab.word} {t.common.edit}</h1>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: '40px 0' }}>{t.common.loading}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

            <div>
              <label style={labelStyle}>{t.vocab.word}</label>
              <input style={inputStyle} value={form.word}
                onChange={e => setForm({...form, word: e.target.value})} placeholder="영어 단어" />
            </div>

            <div>
              <label style={labelStyle}>{t.vocab.meaning}</label>
              <input style={inputStyle} value={form.meaning}
                onChange={e => setForm({...form, meaning: e.target.value})} placeholder="한국어 뜻" />
            </div>

            <div>
              <label style={labelStyle}>품사</label>
              <input style={inputStyle} value={form.part_of_speech}
                onChange={e => setForm({...form, part_of_speech: e.target.value})} placeholder="명사 / 동사 / 형용사 등" />
            </div>

            <div>
              <label style={labelStyle}>발음기호</label>
              <input style={inputStyle} value={form.pronunciation}
                onChange={e => setForm({...form, pronunciation: e.target.value})} placeholder="/prəˌnʌnsiˈeɪʃən/" />
            </div>

            <div>
              <label style={labelStyle}>예문</label>
              <textarea
                value={form.example}
                onChange={e => setForm({...form, example: e.target.value})}
                placeholder="예문을 입력하세요"
                style={{
                  ...inputStyle, height: '80px',
                  padding: '12px 16px', resize: 'none' as const,
                }}
              />
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: '100%', height: '52px', marginTop: '8px',
                backgroundColor: 'var(--color-neutral)', color: 'var(--color-neutral-contrast)',
                border: 'none', borderRadius: '14px',
                fontSize: '15px', fontWeight: 600,
                cursor: 'pointer', opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? t.vocab.saving : t.common.save}
            </button>

            <button
              onClick={handleDelete}
              style={{
                width: '100%', height: '52px',
                backgroundColor: 'rgba(226,75,74,0.08)',
                color: '#E24B4A', border: 'none',
                borderRadius: '14px', fontSize: '15px',
                fontWeight: 600, cursor: 'pointer',
              }}
            >
              {t.vocab.word} {t.common.delete}
            </button>

          </div>
        )}
      </div>
    </main>
  )
}

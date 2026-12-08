'use client'

const CATEGORIES = [
  { value: '수능', labelKo: '수능', labelEn: 'CSAT' },
  { value: '토익', labelKo: '토익', labelEn: 'TOEIC' },
  { value: '일상', labelKo: '일상', labelEn: 'Daily' },
  { value: '비즈니스', labelKo: '비즈니스', labelEn: 'Business' },
  { value: '기타', labelKo: '기타', labelEn: 'Other' },
] as const

type Props = {
  value: string
  onChange: (value: string) => void
  lang: string
}

/** Single-row category chips; tap again to clear. */
export default function CategoryChips({ value, onChange, lang }: Props) {
  return (
    <div
      className="category-chips-scroll"
      style={{
        display: 'flex',
        gap: '8px',
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
        paddingBottom: '2px',
      }}
    >
      <style>{`.category-chips-scroll::-webkit-scrollbar{display:none}`}</style>
      {CATEGORIES.map((c) => {
        const selected = value === c.value
        return (
          <button
            key={c.value}
            type="button"
            onClick={() => onChange(selected ? '' : c.value)}
            style={{
              height: '32px',
              padding: '0 14px',
              borderRadius: '16px',
              border: 'none',
              flexShrink: 0,
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              background: selected ? 'var(--color-my)' : 'var(--color-surface-2)',
              color: selected ? 'var(--color-my-contrast)' : 'var(--color-text-primary)',
              transition: 'background 0.15s ease, color 0.15s ease',
            }}
          >
            {lang === 'en' ? c.labelEn : c.labelKo}
          </button>
        )
      })}
    </div>
  )
}

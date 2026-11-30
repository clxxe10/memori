import { checkPremium } from '@/lib/revenuecat'
import { fetchAiApi } from '@/lib/aiApiFetch'

export const FREE_PHOTO_EXTRACT_PER_MONTH = 3

/** 로컬 시간 기준 연-월 키 (예: '2026-11') — PDF 등 클라 전용 */
export function getMonthKey(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

// 프리미엄 여부 확인 (클라 RevenueCat — PDF 게이트 등)
export async function isPremium(): Promise<boolean> {
  try {
    return await checkPremium()
  } catch {
    return false
  }
}

export const FREE_PDF_PER_DAY = 1

export function getTodayKey(): string {
  return new Date().toISOString().split('T')[0]
}

export function getTodayPdfCount(): number {
  return Number(localStorage.getItem(`pdf_extract_${getTodayKey()}`) || 0)
}

export function incrementPdfCount(): void {
  localStorage.setItem(`pdf_extract_${getTodayKey()}`, String(getTodayPdfCount() + 1))
}

/** 오늘 광고로 받은 PDF 보너스 횟수 */
export function getTodayPdfBonus(): number {
  return Number(localStorage.getItem(`pdf_bonus_${getTodayKey()}`) || 0)
}

/** 광고 1회 = PDF 보너스 1회 */
export function addPdfBonus(): void {
  localStorage.setItem(`pdf_bonus_${getTodayKey()}`, String(getTodayPdfBonus() + 1))
}

export type AiUsageClient = {
  isPremium: boolean
  photo: { used: number; limit: number; bonus: number }
  word: { used: number; limit: number }
}

/** Server usage snapshot for camera/add gates */
export async function fetchAiUsage(): Promise<AiUsageClient | null> {
  const result = await fetchAiApi('/api/ai-usage')
  if (!result.ok) return null
  try {
    return await result.response.json() as AiUsageClient
  } catch {
    return null
  }
}

/** Grant +1 photo bonus after rewarded ad (server-side). */
export async function claimPhotoExtractBonus(): Promise<
  | { ok: true; bonus: number }
  | { ok: false; reason: 'quota_exceeded' | 'failed' | 'no_session' | 'unauthorized' }
> {
  const result = await fetchAiApi('/api/ai-usage/bonus', {}, 'POST')
  if (!result.ok) {
    if (result.reason === 'quota_exceeded') return { ok: false, reason: 'quota_exceeded' }
    if (result.reason === 'no_session' || result.reason === 'unauthorized') {
      return { ok: false, reason: result.reason }
    }
    return { ok: false, reason: 'failed' }
  }
  try {
    const data = await result.response.json() as { bonus?: number }
    return { ok: true, bonus: Number(data.bonus ?? 0) }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

// 사진 추출 가능 여부 — 서버 /api/ai-usage 기준
export async function canUsePhotoExtract(): Promise<{
  canUse: boolean
  isPremiumUser: boolean
  needAd: boolean
  remaining: number
}> {
  const usage = await fetchAiUsage()
  if (!usage) {
    // Session alert already shown by fetchAiApi when unauthenticated
    return { canUse: false, isPremiumUser: false, needAd: false, remaining: 0 }
  }
  if (usage.isPremium) {
    const remaining = Math.max(0, usage.photo.limit - usage.photo.used)
    return {
      canUse: remaining > 0,
      isPremiumUser: true,
      needAd: false,
      remaining,
    }
  }
  const remaining = Math.max(0, usage.photo.limit - usage.photo.used)
  if (remaining > 0) {
    return {
      canUse: true,
      isPremiumUser: false,
      needAd: false,
      remaining,
    }
  }
  return { canUse: false, isPremiumUser: false, needAd: true, remaining: 0 }
}

// PDF 추출 가능 여부 (무료 1회/일 + 광고 보너스, 프리미엄은 무제한·게이트 없음)
export async function canUsePdfExtract(): Promise<{
  canUse: boolean
  isPremiumUser: boolean
  needAd: boolean
}> {
  const premium = await isPremium()
  if (premium) return { canUse: true, isPremiumUser: true, needAd: false }
  const count = getTodayPdfCount()
  const bonus = getTodayPdfBonus()
  const limit = FREE_PDF_PER_DAY + bonus
  if (count < limit) return { canUse: true, isPremiumUser: false, needAd: false }
  return { canUse: false, isPremiumUser: false, needAd: true }
}

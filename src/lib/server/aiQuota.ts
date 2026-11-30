import { getAdminClient } from '@/lib/server/adminClient'
import {
  nextMinuteResetIso,
  nextSeoulDayResetIso,
  nextSeoulMonthResetIso,
  seoulDayKey,
  seoulMinuteKey,
  seoulMonthKey,
} from '@/lib/server/seoulTime'
import { isPremiumServer } from '@/lib/server/isPremium'

export const FREE_PHOTO_BASE = 3
export const FREE_WORD_DAILY = 50
export const PREMIUM_PHOTO_DAILY = 50
export const PREMIUM_WORD_DAILY = 500
export const RL_EXTRACT_PER_MIN = 3
export const RL_WORD_PER_MIN = 20
export const BONUS_DAILY_MAX = 3

export type QuotaKind =
  | 'photo_extract'
  | 'word_info'
  | 'photo_bonus'
  | 'bonus_daily'
  | 'rl_extract'
  | 'rl_word'

type ConsumeResult = { ok: boolean; count: number }

async function rpcConsume(
  userId: string,
  kind: QuotaKind,
  period: string,
  limit: number,
): Promise<ConsumeResult> {
  const admin = getAdminClient()
  const { data, error } = await admin.rpc('consume_ai_quota', {
    p_user_id: userId,
    p_kind: kind,
    p_period: period,
    p_limit: limit,
  })
  if (error) {
    console.error('consume_ai_quota error:', error.message)
    throw new Error('quota_rpc_failed')
  }
  const row = data as { ok?: boolean; count?: number } | null
  return { ok: !!row?.ok, count: Number(row?.count ?? 0) }
}

async function rpcRefund(
  userId: string,
  kind: QuotaKind,
  period: string,
): Promise<void> {
  const admin = getAdminClient()
  const { error } = await admin.rpc('refund_ai_quota', {
    p_user_id: userId,
    p_kind: kind,
    p_period: period,
  })
  if (error) {
    console.error('refund_ai_quota error:', error.message)
  }
}

async function getCount(
  userId: string,
  kind: QuotaKind,
  period: string,
): Promise<number> {
  const admin = getAdminClient()
  const { data, error } = await admin
    .from('ai_usage')
    .select('count')
    .eq('user_id', userId)
    .eq('kind', kind)
    .eq('period', period)
    .maybeSingle()
  if (error) {
    console.error('ai_usage select error:', error.message)
    return 0
  }
  return Number(data?.count ?? 0)
}

export type GateDenial = {
  code: 'rate_limited' | 'quota_exceeded'
  remaining: number
  resetAt: string
  /** Consumed buckets to refund if Anthropic fails */
  consumed: Array<{ kind: QuotaKind; period: string }>
}

export type GateOk = {
  ok: true
  consumed: Array<{ kind: QuotaKind; period: string }>
  refund: () => Promise<void>
}

export type GateResult = GateOk | ({ ok: false } & GateDenial)

function denialResponse(d: GateDenial): Response {
  return Response.json(
    {
      error: d.code === 'rate_limited' ? 'Rate limited' : 'Quota exceeded',
      code: d.code,
      remaining: d.remaining,
      resetAt: d.resetAt,
    },
    { status: 429 },
  )
}

export function quotaDenialResponse(d: GateDenial): Response {
  return denialResponse(d)
}

async function refundAll(
  userId: string,
  consumed: Array<{ kind: QuotaKind; period: string }>,
): Promise<void> {
  for (const c of [...consumed].reverse()) {
    await rpcRefund(userId, c.kind, c.period)
  }
}

/** Rate limit + free/premium quota for photo extract. Call right before Anthropic. */
export async function gatePhotoExtract(userId: string): Promise<GateResult> {
  const consumed: Array<{ kind: QuotaKind; period: string }> = []
  const minute = seoulMinuteKey()
  const rl = await rpcConsume(userId, 'rl_extract', minute, RL_EXTRACT_PER_MIN)
  if (!rl.ok) {
    return {
      ok: false,
      code: 'rate_limited',
      remaining: 0,
      resetAt: nextMinuteResetIso(),
      consumed,
    }
  }
  consumed.push({ kind: 'rl_extract', period: minute })

  const premium = await isPremiumServer(userId)
  if (premium) {
    const day = seoulDayKey()
    const q = await rpcConsume(userId, 'photo_extract', day, PREMIUM_PHOTO_DAILY)
    if (!q.ok) {
      await refundAll(userId, consumed)
      return {
        ok: false,
        code: 'quota_exceeded',
        remaining: 0,
        resetAt: nextSeoulDayResetIso(),
        consumed: [],
      }
    }
    consumed.push({ kind: 'photo_extract', period: day })
  } else {
    const month = seoulMonthKey()
    const bonus = await getCount(userId, 'photo_bonus', month)
    const limit = FREE_PHOTO_BASE + bonus
    const q = await rpcConsume(userId, 'photo_extract', month, limit)
    if (!q.ok) {
      await refundAll(userId, consumed)
      return {
        ok: false,
        code: 'quota_exceeded',
        remaining: 0,
        resetAt: nextSeoulMonthResetIso(),
        consumed: [],
      }
    }
    consumed.push({ kind: 'photo_extract', period: month })
  }

  return {
    ok: true,
    consumed,
    refund: () => refundAll(userId, consumed),
  }
}

/** Rate limit + free/premium quota for word info. */
export async function gateWordInfo(userId: string): Promise<GateResult> {
  const consumed: Array<{ kind: QuotaKind; period: string }> = []
  const minute = seoulMinuteKey()
  const rl = await rpcConsume(userId, 'rl_word', minute, RL_WORD_PER_MIN)
  if (!rl.ok) {
    return {
      ok: false,
      code: 'rate_limited',
      remaining: 0,
      resetAt: nextMinuteResetIso(),
      consumed,
    }
  }
  consumed.push({ kind: 'rl_word', period: minute })

  const premium = await isPremiumServer(userId)
  const day = seoulDayKey()
  const limit = premium ? PREMIUM_WORD_DAILY : FREE_WORD_DAILY
  const q = await rpcConsume(userId, 'word_info', day, limit)
  if (!q.ok) {
    await refundAll(userId, consumed)
    return {
      ok: false,
      code: 'quota_exceeded',
      remaining: 0,
      resetAt: nextSeoulDayResetIso(),
      consumed: [],
    }
  }
  consumed.push({ kind: 'word_info', period: day })

  return {
    ok: true,
    consumed,
    refund: () => refundAll(userId, consumed),
  }
}

/** Ad reward: +1 photo_bonus (month), max 3/day via bonus_daily. */
export async function grantPhotoBonus(userId: string): Promise<
  | { ok: true; bonus: number }
  | { ok: false; code: 'quota_exceeded'; remaining: number; resetAt: string }
> {
  const day = seoulDayKey()
  const daily = await rpcConsume(userId, 'bonus_daily', day, BONUS_DAILY_MAX)
  if (!daily.ok) {
    return {
      ok: false,
      code: 'quota_exceeded',
      remaining: 0,
      resetAt: nextSeoulDayResetIso(),
    }
  }

  const month = seoulMonthKey()
  // No practical monthly cap beyond daily 3
  const bonus = await rpcConsume(userId, 'photo_bonus', month, 10_000)
  if (!bonus.ok) {
    await rpcRefund(userId, 'bonus_daily', day)
    return {
      ok: false,
      code: 'quota_exceeded',
      remaining: 0,
      resetAt: nextSeoulMonthResetIso(),
    }
  }

  return { ok: true, bonus: bonus.count }
}

export type AiUsageSnapshot = {
  isPremium: boolean
  photo: { used: number; limit: number; bonus: number }
  word: { used: number; limit: number }
}

export async function getAiUsageSnapshot(userId: string): Promise<AiUsageSnapshot> {
  const premium = await isPremiumServer(userId)
  const day = seoulDayKey()
  const month = seoulMonthKey()

  if (premium) {
    const used = await getCount(userId, 'photo_extract', day)
    const wordUsed = await getCount(userId, 'word_info', day)
    return {
      isPremium: true,
      photo: { used, limit: PREMIUM_PHOTO_DAILY, bonus: 0 },
      word: { used: wordUsed, limit: PREMIUM_WORD_DAILY },
    }
  }

  const bonus = await getCount(userId, 'photo_bonus', month)
  const used = await getCount(userId, 'photo_extract', month)
  const wordUsed = await getCount(userId, 'word_info', day)
  return {
    isPremium: false,
    photo: {
      used,
      limit: FREE_PHOTO_BASE + bonus,
      bonus,
    },
    word: { used: wordUsed, limit: FREE_WORD_DAILY },
  }
}

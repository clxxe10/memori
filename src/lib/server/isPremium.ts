type CacheEntry = { value: boolean; expiresAt: number }

const cache = new Map<string, CacheEntry>()
const CACHE_MS = 60_000
const TIMEOUT_MS = 3_000

/**
 * Server-side RevenueCat entitlement check.
 * Fail-open (true) on RC errors/timeouts — rate limits still apply at the call site.
 * Never logs REVENUECAT_SECRET_KEY.
 */
export async function isPremiumServer(userId: string): Promise<boolean> {
  const now = Date.now()
  const hit = cache.get(userId)
  if (hit && hit.expiresAt > now) return hit.value

  const secret = process.env.REVENUECAT_SECRET_KEY
  if (!secret) {
    console.warn('isPremiumServer: REVENUECAT_SECRET_KEY missing — fail-open')
    return true
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const res = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secret}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      },
    )

    if (!res.ok) {
      console.warn('isPremiumServer: RevenueCat HTTP', res.status)
      return true
    }

    const data = await res.json() as {
      subscriber?: {
        entitlements?: Record<string, { expires_date?: string | null }>
      }
    }

    const ent = data.subscriber?.entitlements?.memori_premium
    let active = false
    if (ent) {
      if (ent.expires_date == null) {
        active = true
      } else {
        const exp = Date.parse(ent.expires_date)
        active = Number.isFinite(exp) && exp > Date.now()
      }
    }

    cache.set(userId, { value: active, expiresAt: now + CACHE_MS })
    return active
  } catch (e) {
    console.warn(
      'isPremiumServer: RevenueCat error/timeout — fail-open',
      e instanceof Error ? e.name : 'unknown',
    )
    return true
  } finally {
    clearTimeout(timer)
  }
}

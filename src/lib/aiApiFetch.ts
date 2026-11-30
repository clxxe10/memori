import { createClient } from '@/lib/supabase/client'
import { showAlert } from '@/components/ui/AlertHost'

const LOGIN_MSG = '로그인하고 사용할 수 있어요'

export type AiFetchResult =
  | { ok: true; response: Response }
  | {
      ok: false
      reason:
        | 'no_session'
        | 'unauthorized'
        | 'too_large'
        | 'bad_request'
        | 'rate_limited'
        | 'quota_exceeded'
        | 'failed'
      code?: 'rate_limited' | 'quota_exceeded'
      remaining?: number
      resetAt?: string
    }

async function getAccessToken(): Promise<string | null> {
  const supabase = createClient()
  let { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) return null
  return session.access_token
}

async function refreshAccessToken(): Promise<string | null> {
  const supabase = createClient()
  const { data } = await supabase.auth.refreshSession()
  return data.session?.access_token ?? null
}

/**
 * Authenticated fetch for AI / usage routes.
 */
export async function fetchAiApi(
  path: string,
  body?: Record<string, unknown>,
  method: 'GET' | 'POST' = body ? 'POST' : 'GET',
): Promise<AiFetchResult> {
  let token = await getAccessToken()

  if (!token) {
    await showAlert(LOGIN_MSG)
    return { ok: false, reason: 'no_session' }
  }

  const doFetch = (accessToken: string) =>
    fetch(path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${accessToken}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    })

  let response = await doFetch(token)

  if (response.status === 401) {
    const next = await refreshAccessToken()
    if (next) response = await doFetch(next)
  }

  if (response.status === 401) {
    await showAlert(LOGIN_MSG)
    return { ok: false, reason: 'unauthorized' }
  }

  if (response.status === 413) {
    return { ok: false, reason: 'too_large' }
  }

  if (response.status === 400) {
    return { ok: false, reason: 'bad_request' }
  }

  if (response.status === 429) {
    let code: 'rate_limited' | 'quota_exceeded' = 'quota_exceeded'
    let remaining = 0
    let resetAt: string | undefined
    try {
      const data = await response.clone().json() as {
        code?: string
        remaining?: number
        resetAt?: string
      }
      if (data.code === 'rate_limited') code = 'rate_limited'
      if (typeof data.remaining === 'number') remaining = data.remaining
      if (typeof data.resetAt === 'string') resetAt = data.resetAt
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      reason: code,
      code,
      remaining,
      resetAt,
    }
  }

  if (!response.ok) {
    return { ok: false, reason: 'failed' }
  }

  return { ok: true, response }
}

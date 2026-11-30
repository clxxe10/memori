import type { User } from '@supabase/supabase-js'
import { getAdminClient } from '@/lib/server/adminClient'

export type RequireUserResult =
  | { user: User; response: null }
  | { user: null; response: Response }

/**
 * Bearer access_token → Supabase auth.getUser. Call before any paid upstream work.
 */
export async function requireUser(request: Request): Promise<RequireUserResult> {
  const authHeader = request.headers.get('Authorization')
  const token = authHeader?.replace(/^Bearer\s+/i, '').trim()

  if (!token) {
    return {
      user: null,
      response: Response.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }

  try {
    const adminClient = getAdminClient()
    const { data: { user }, error } = await adminClient.auth.getUser(token)
    if (!user || error) {
      return {
        user: null,
        response: Response.json({ error: 'Unauthorized' }, { status: 401 }),
      }
    }
    return { user, response: null }
  } catch (e) {
    console.error('requireUser:', e instanceof Error ? e.message : e)
    return {
      user: null,
      response: Response.json({ error: 'Server error' }, { status: 500 }),
    }
  }
}

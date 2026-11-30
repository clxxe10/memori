import { requireUser } from '@/lib/server/requireUser'
import { grantPhotoBonus } from '@/lib/server/aiQuota'

export async function POST(request: Request) {
  const auth = await requireUser(request)
  if (auth.response) return auth.response

  try {
    const result = await grantPhotoBonus(auth.user.id)
    if (!result.ok) {
      return Response.json(
        {
          error: 'Quota exceeded',
          code: 'quota_exceeded',
          remaining: result.remaining,
          resetAt: result.resetAt,
        },
        { status: 429 },
      )
    }
    return Response.json({ ok: true, bonus: result.bonus })
  } catch (e: unknown) {
    console.error('ai-usage bonus:', e instanceof Error ? e.message : e)
    return Response.json({ error: 'Request failed' }, { status: 500 })
  }
}

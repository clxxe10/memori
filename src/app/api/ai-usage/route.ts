import { requireUser } from '@/lib/server/requireUser'
import { getAiUsageSnapshot } from '@/lib/server/aiQuota'

export async function GET(request: Request) {
  const auth = await requireUser(request)
  if (auth.response) return auth.response

  try {
    const snapshot = await getAiUsageSnapshot(auth.user.id)
    return Response.json(snapshot)
  } catch (e: unknown) {
    console.error('ai-usage GET:', e instanceof Error ? e.message : e)
    return Response.json({ error: 'Request failed' }, { status: 500 })
  }
}

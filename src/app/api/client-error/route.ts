// POST /api/client-error { message, digest?, path? } → 204 (review 2026-12-07: no error tracking).
// The error screens (src/app/error.tsx, global-error.tsx) report a crash here; it lands in
// system_errors_log (context «client:<path>») so it shows in /api/health counts and the admin's DB.
// Capped per network address and per day; the message is trimmed, and nothing is returned.
import { NextRequest } from 'next/server'
import { createHash } from 'crypto'
import { createAdminSupabaseClient, getRouteUser } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const done = () => new Response(null, { status: 204 })

export async function POST(req: NextRequest) {
  const body: any = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return done()
  const message = String(body.message || '').replace(/\s+/g, ' ').trim().slice(0, 400)
  if (!message) return done()
  const digest = String(body.digest || '').slice(0, 40)
  const path = String(body.path || '').split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').slice(0, 120)
  const ip = ((req.headers.get('x-forwarded-for') || '').split(',')[0] || req.headers.get('x-real-ip') || '').trim() || 'unknown'
  const ipHash = createHash('sha256').update('client-error:' + ip).digest('hex').slice(0, 40)
  try {
    const admin = createAdminSupabaseClient()
    const [{ data: okIp }, { data: okAll }] = await Promise.all([
      admin.rpc('check_rate_limit', { p_bucket: `client-error-ip:${ipHash}`, p_max: 10, p_window_seconds: 3600 }),
      admin.rpc('check_rate_limit', { p_bucket: 'client-error:global', p_max: 500, p_window_seconds: 86400 }),
    ])
    if (okIp !== true || okAll !== true) return done()
    let userId: string | null = null
    try { const { user } = await getRouteUser(); userId = user?.id || null } catch { userId = null }
    await admin.from('system_errors_log').insert({
      context: ('client:' + (path || '?')).slice(0, 140),
      message: (digest ? `[${digest}] ` : '') + message,
      user_id: userId,
    })
  } catch { /* never fails the page */ }
  return done()
}

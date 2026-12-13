// GET /api/health → 200 { ok: true } | 503 { ok: false, … } (review 2026-12-07, migration 320).
// Called every 30 minutes by .github/workflows/uptime.yml; a 503 (or no answer) fails that run and
// GitHub e-mails the owner. 503 when the database does not answer or a scheduled job failed in the
// last 24 hours. Only counts are returned, never row data or job names (public route, review 2026-12-13).
// The answer is reused for 60 s per server instance, so hammering it can't load the database.
import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

let cached: { at: number; body: any; status: number } | null = null

export async function GET() {
  const headers = { 'cache-control': 'no-store' }
  if (cached && Date.now() - cached.at < 60000) return NextResponse.json(cached.body, { status: cached.status, headers })
  const res = await check()
  cached = { at: Date.now(), ...res }
  return NextResponse.json(res.body, { status: res.status, headers })
}

async function check(): Promise<{ body: any; status: number }> {
  try {
    const { data, error } = await createAdminSupabaseClient().rpc('system_health')
    if (error || !data) return { body: { ok: false, db: false }, status: 503 }
    const h: any = data
    const ok = h.db === true && Number(h.cron_failed_24h) === 0
    return { body: {
      ok, db: true,
      cron_failed_24h: Number(h.cron_failed_24h) || 0,
      errors_24h: Number(h.errors_24h) || 0,
    }, status: ok ? 200 : 503 }
  } catch {
    return { body: { ok: false, db: false }, status: 503 }
  }
}

// GET /api/health → 200 { ok: true } | 503 { ok: false, … } (review 2026-12-07, migration 320).
// Called every 30 minutes by .github/workflows/uptime.yml; a 503 (or no answer) fails that run and
// GitHub e-mails the owner. 503 when the database does not answer or a scheduled job failed in the
// last 24 hours. Only counts are returned, never row data.
import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const headers = { 'cache-control': 'no-store' }
  try {
    const { data, error } = await createAdminSupabaseClient().rpc('system_health')
    if (error || !data) return NextResponse.json({ ok: false, db: false }, { status: 503, headers })
    const h: any = data
    const ok = h.db === true && Number(h.cron_failed_24h) === 0
    return NextResponse.json({
      ok, db: true,
      cron_failed_24h: Number(h.cron_failed_24h) || 0,
      failed_jobs: Array.isArray(h.failed_jobs) ? h.failed_jobs : [],
      errors_24h: Number(h.errors_24h) || 0,
    }, { status: ok ? 200 : 503, headers })
  } catch {
    return NextResponse.json({ ok: false, db: false }, { status: 503, headers })
  }
}

// POST /api/admin/reset-link { userId } — the admin gets a one-time «set a new password» link for an
// account whose owner forgot the password (owner 2026-11-28). The admin hands the link to the person
// (WhatsApp, in person); the person opens it and chooses the password himself. The link works on any
// device (token_hash, handled by /reset-password), is valid for the project's OTP lifetime (1 hour),
// and is logged in audit_logs. The admin never sees or sets the password.
import { NextResponse } from 'next/server'
import { getRouteUser, createAdminSupabaseClient, isAdminSession } from '@/lib/supabase/server'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const { supabase, user } = await getRouteUser()
  if (!user) return NextResponse.json({ error: 'auth' }, { status: 401 })
  if (!(await isAdminSession(supabase))) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const { userId } = await req.json().catch(() => ({}))
  if (typeof userId !== 'string' || !/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  const admin = createAdminSupabaseClient()
  // Never on an admin account (review #25) nor on a closed one (review #2: profiles.closed_at, migration 309,
  // or the deleted.invalid address of accounts closed before it).
  const { data: p } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle()
  if ((p as any)?.role === 'admin') return NextResponse.json({ error: 'admin_target' }, { status: 403 })
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(userId)
  const email = u?.user?.email
  if ((p as any)?.closed_at || /@deleted.invalid$/i.test(email || '')) return NextResponse.json({ error: 'closed' }, { status: 403 })
  // A phone sign-up's placeholder address (@phone.taseerak.com) has no mailbox: same as no e-mail (review #26).
  if (uErr || !email || /@phone.taseerak.com$/i.test(email)) return NextResponse.json({ error: 'no_email' }, { status: 400 })

  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email })
  const hashed = (data as any)?.properties?.hashed_token
  if (error || !hashed) return NextResponse.json({ error: error?.message || 'link_failed' }, { status: 400 })

  try {
    await admin.from('audit_logs').insert({ actor_id: user.id, action: 'admin_reset_link', entity: 'profile', entity_id: userId, detail: {} })
  } catch { /* the link is still valid; logging is best effort */ }

  const origin = new URL(req.url).origin
  const link = `${origin}/reset-password?token_hash=${encodeURIComponent(hashed)}&type=recovery`
  return NextResponse.json({ ok: true, link, email })
}

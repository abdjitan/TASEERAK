// POST /api/admin/action — privileged admin actions (moved from the Supabase edge function "admin", whose
// CORS list did not include taseerak.com, so the panel got «Failed to send a request to the Edge Function»;
// owner 2026-11-29). Admin only (isAdminSession = admin role + aal2). Same actions and rules as before:
//   { action: 'list_emails' }                       -> { emails: { [userId]: {email, phone, last_sign_in_at, email_confirmed, created_at} } }
//   { action: 'set_password', userId, newPassword } -> { ok: true }  (never on an admin account)
//   { action: 'set_banned', userId, banned }        -> { ok: true }  (blocks / restores sign-in)
// Each change writes an audit_logs row.
import { NextResponse } from 'next/server'
import { getRouteUser, createAdminSupabaseClient, isAdminSession } from '@/lib/supabase/server'

export const runtime = 'nodejs'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: Request) {
  const { supabase, user } = await getRouteUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!(await isAdminSession(supabase))) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const body: any = await req.json().catch(() => ({}))
  const admin = createAdminSupabaseClient()
  const audit = async (action: string, entityId: string, detail: Record<string, unknown>) => {
    try { await admin.from('audit_logs').insert({ actor_id: user.id, action, entity: 'profile', entity_id: entityId, detail }) } catch { /* best effort */ }
  }

  if (body.action === 'list_emails') {
    const emails: Record<string, unknown> = {}
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
      if (error) break
      for (const u of data.users) {
        emails[u.id] = { email: u.email, phone: u.phone, last_sign_in_at: u.last_sign_in_at, email_confirmed: !!u.email_confirmed_at, created_at: u.created_at }
      }
      if (data.users.length < 1000) break
    }
    return NextResponse.json({ emails })
  }

  if (body.action === 'set_password') {
    const userId = String(body.userId || '')
    const newPassword = String(body.newPassword || '')
    if (!UUID_RE.test(userId) || newPassword.length < 8) return NextResponse.json({ error: 'كلمة المرور 8 أحرف على الأقل' }, { status: 400 })
    const { data: target } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle()
    if ((target as any)?.role === 'admin') return NextResponse.json({ error: 'لا تُغيَّر كلمة مرور حساب إدارة من هنا' }, { status: 403 })
    const { error } = await admin.auth.admin.updateUserById(userId, { password: newPassword })
    if (error) {
      const weak = /weak|password should|characters|pwned|leaked/i.test(error.message || '')
      return NextResponse.json({ error: weak ? 'كلمة المرور ضعيفة أو مسرّبة سابقاً؛ استخدم حروفاً إنجليزية كبيرة وصغيرة وأرقاماً، أو استخدم رابط إعادة التعيين' : 'تعذّر تغيير كلمة المرور' }, { status: 400 })
    }
    await audit('admin_set_password', userId, {})
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'set_banned') {
    const userId = String(body.userId || '')
    if (!UUID_RE.test(userId) || typeof body.banned !== 'boolean') return NextResponse.json({ error: 'invalid input' }, { status: 400 })
    const { data: target } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle()
    if (userId === user.id || (target as any)?.role === 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 })
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: body.banned ? '876000h' : 'none' } as any)
    if (error) return NextResponse.json({ error: 'تعذّر تحديث الحساب' }, { status: 400 })
    await audit(body.banned ? 'admin_ban_user' : 'admin_unban_user', userId, { banned: body.banned })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'unknown action' }, { status: 400 })
}

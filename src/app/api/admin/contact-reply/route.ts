// POST /api/admin/contact-reply { id, text, channels: ('email'|'app'|'whatsapp')[] } — an admin answers a
// «تواصل معنا» message from /admin/contact (owner 2026-12-15). Needs the two-step admin sign-in.
//  - email: sent with Resend from «Taseerak», replies go to info@taseerak.com (only if the contact is an email)
//  - app: an in-app notification to the sender's account (only if the message came from a signed-in user)
//  - whatsapp: sent by the admin from his own WhatsApp (wa.me on the page); recorded here only
// The reply is saved on the message and the message is marked answered.
import { NextResponse } from 'next/server'
import { createAdminSupabaseClient, getRouteUser, isAdminSession } from '@/lib/supabase/server'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

export async function POST(req: Request) {
  const { supabase, user } = await getRouteUser()
  if (!user) return NextResponse.json({ error: 'auth' }, { status: 401 })
  if (!(await isAdminSession(supabase))) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const body = await req.json().catch(() => ({}))
  const id = typeof body?.id === 'string' ? body.id : ''
  const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 2000) : ''
  const asked: string[] = Array.isArray(body?.channels) ? body.channels.filter((c: any) => ['email', 'app', 'whatsapp'].includes(c)) : []
  if (!id || text.length < 2 || !asked.length) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  const admin = createAdminSupabaseClient()
  const { data: msg } = await admin.from('contact_messages').select('id, name, contact, body, user_id, replied_via').eq('id', id).single()
  if (!msg) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const done: string[] = []
  const failed: string[] = []

  if (asked.includes('email')) {
    const to = String(msg.contact || '').trim()
    if (!EMAIL_RE.test(to)) failed.push('email')
    else {
      const { data: cfg } = await admin.from('notify_config').select('resend_api_key, from_email').eq('id', true).single()
      const quote = String(msg.body || '').slice(0, 600)
      const r = cfg?.resend_api_key ? await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${cfg.resend_api_key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: `Taseerak <${cfg.from_email || 'no-reply@taseerak.com'}>`, reply_to: 'info@taseerak.com', to,
          subject: 'Taseerak | رد على رسالتك',
          text: `${text}\n\nفريق تسعيرك\n\n> ${quote}`,
          html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:560px;margin:auto;color:#1B2733;line-height:1.8">`
            + `<p style="white-space:pre-wrap;font-size:15px">${esc(text)}</p><p style="font-weight:bold">فريق تسعيرك</p>`
            + `<div style="margin-top:20px;padding:10px 14px;border-inline-start:3px solid #D4A543;background:#F6F8FA;color:#5B6B7A;font-size:13px;white-space:pre-wrap">${esc(quote)}</div>`
            + `<p style="color:#999;font-size:12px;margin-top:16px">Taseerak · taseerak.com</p></div>`,
        }),
      }).catch(() => null) : null
      if (r?.ok) done.push('email'); else failed.push('email')
    }
  }

  if (asked.includes('app')) {
    if (!msg.user_id) failed.push('app')
    else {
      const { error } = await admin.from('notifications').insert({
        user_id: msg.user_id, type: 'announcement', title: 'رد فريق تسعيرك على رسالتك', body: text.slice(0, 1000),
        data: { kind: 'contact_reply', url: '/notifications' },
      })
      if (error) failed.push('app'); else done.push('app')
    }
  }

  if (asked.includes('whatsapp')) done.push('whatsapp')

  if (done.length) {
    const via = Array.from(new Set([...(msg.replied_via || []), ...done]))
    await admin.from('contact_messages').update({ reply: text, replied_via: via, status: 'answered', answered_at: new Date().toISOString(), answered_by: user.id }).eq('id', id)
  }
  return NextResponse.json({ ok: done.length > 0, done, failed }, { status: done.length ? 200 : 502 })
}

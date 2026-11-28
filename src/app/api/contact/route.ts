// POST /api/contact { name, contact, topic?, body, website? } → { ok } | { ok: false, error }
// The public «تواصل معنا» form (owner 2026-11-28): replaces the WhatsApp contact lines on the public
// site. Open to visitors; a signed-in caller (site cookie or the app's Bearer token) is attached by id.
// Stored with the service role in contact_messages (migration 306, no anon/authenticated insert); the
// table's trigger alerts the admins (in-app + email via notify's admin_alert), read at /admin/contact.
// Abuse guards: a honeypot field («website», hidden in the form), 5 messages an hour per IP and per
// account, 300 a day in total. The IP is stored only as a salted hash.
import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { createAdminSupabaseClient, getRouteUser } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const TOPICS = ['question', 'problem', 'partnership', 'other']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const err = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status })

// a phone (8–15 digits, Arabic-Indic digits folded) or an email; loose on purpose
function validContact(v: string): boolean {
  if (EMAIL_RE.test(v)) return true
  const folded = v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  if (!/^[+\d\s()-]+$/.test(folded)) return false
  const digits = folded.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15
}

function clientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for') || ''
  return (xff.split(',')[0] || req.headers.get('x-real-ip') || '').trim() || 'unknown'
}

export async function POST(req: NextRequest) {
  const raw: any = await req.json().catch(() => null)
  if (!raw || typeof raw !== 'object') return err('bad_request')
  // honeypot: a bot that fills every field gets a quiet success and nothing is stored
  if (String(raw.website || '').trim()) return NextResponse.json({ ok: true })

  const name = String(raw.name || '').replace(/\s+/g, ' ').trim()
  const contact = String(raw.contact || '').trim()
  const body = String(raw.body || '').trim()
  const topic = TOPICS.includes(String(raw.topic || '')) ? String(raw.topic) : null
  if (name.length < 2 || name.length > 100) return err('bad_name')
  if (contact.length > 200 || !validContact(contact)) return err('bad_contact')
  if (body.length < 10 || body.length > 2000) return err('bad_body')

  let userId: string | null = null
  try { const { user } = await getRouteUser(); userId = user?.id || null } catch { userId = null }

  const salt = process.env.IP_HASH_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || ''
  const ipHash = createHash('sha256').update('contact:' + clientIp(req) + ':' + salt).digest('hex').slice(0, 40)

  let admin: ReturnType<typeof createAdminSupabaseClient>
  try { admin = createAdminSupabaseClient() } catch { return err('server', 500) }

  // rate limits fail closed: an error in the check counts as over the limit
  try {
    const checks = [
      admin.rpc('check_rate_limit', { p_bucket: `contact-ip:${ipHash}`, p_max: 5, p_window_seconds: 3600 }),
      admin.rpc('check_rate_limit', { p_bucket: 'contact:global', p_max: 300, p_window_seconds: 86400 }),
    ]
    if (userId) checks.push(admin.rpc('check_rate_limit', { p_bucket: `contact:${userId}`, p_max: 5, p_window_seconds: 3600 }))
    const results = await Promise.all(checks)
    if (results.some((r: any) => r.error || r.data !== true)) return err('rate', 429)
  } catch { return err('rate', 429) }

  const { error } = await admin.from('contact_messages').insert({
    user_id: userId, name, contact, topic, body, ip_hash: ipHash,
  })
  if (error) return err('server', 500)
  return NextResponse.json({ ok: true })
}

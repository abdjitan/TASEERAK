'use client'
// «رسائل التواصل» (owner 2026-11-28): messages sent from the public /contact form (migration 306).
// Newest first, filter new / answered; the admin replies by phone or email (the contact is shown with
// tap-to-call / mailto), then marks the message answered with an optional note.
// Reply box (owner 2026-12-15, migration 329): WhatsApp from the admin's phone (wa.me, text ready), email
// from «Taseerak» (/api/admin/contact-reply), and an in-app notification when the sender has an account.

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import PageLoader from '@/components/shared/PageLoader'
import { useTranslation } from '@/i18n'
import ClaimsList from './ClaimsList'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// 05xxxxxxxx → 9665…, 07xxxxxxxx (Jordan) → 9627…, 00… / + → as is; '' when it is not a phone
function waDigits(c: string) {
  if (EMAIL_RE.test(c.trim())) return ''
  let d = c.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1)
  else if (/^5\d{8}$/.test(d)) d = '966' + d
  else if (/^07\d{8}$/.test(d)) d = '962' + d.slice(1)
  return d.length >= 11 && d.length <= 15 ? d : ''
}

export default function AdminContactPage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<any[]>([])
  const [filter, setFilter] = useState<'new' | 'answered' | 'all'>('new')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [sent, setSent] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  // migration 311: «مطالبات الملكية» (?tab=claims, the link in the admins' notice)
  const [tab, setTab] = useState<'messages' | 'claims'>(() => { try { return new URLSearchParams(window.location.search).get('tab') === 'claims' ? 'claims' : 'messages' } catch { return 'messages' } })

  const topicLabel = (k: string | null) => k === 'question' ? L('Question', 'سوال', 'استفسار')
    : k === 'problem' ? L('Problem', 'مسئلہ', 'مشكلة')
    : k === 'partnership' ? L('Partnership', 'شراکت', 'شراكة')
    : k === 'other' ? L('Other', 'دیگر', 'أخرى') : ''

  async function load() {
    const { data, error } = await createClient().from('contact_messages').select('*').order('created_at', { ascending: false }).limit(500)
    if (error) { setErr(L('Could not load the messages.', 'پیغامات لوڈ نہیں ہو سکے۔', 'تعذّر تحميل الرسائل.')); return }
    const list: any[] = data || []
    setRows(list)
    const n: Record<string, string> = {}
    for (const r of list) n[r.id] = r.admin_note || ''
    setNotes(n)
  }

  useEffect(() => {
    (async () => {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { window.location.href = '/login'; return }
      const { data: ok } = await sb.rpc('is_admin')
      if (ok !== true) { window.location.href = '/'; return }
      await load()
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save(id: string, status: 'new' | 'answered') {
    setBusy(id); setErr('')
    const { error } = await createClient().from('contact_messages')
      .update({ status, admin_note: (notes[id] || '').trim() || null }).eq('id', id)
    setBusy('')
    if (error) { setErr(L('Could not save. Try again.', 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر الحفظ، حاول مرة أخرى.')); return }
    await load()
  }

  async function reply(r: any, channels: string[]) {
    const text = (replies[r.id] || '').trim()
    if (text.length < 2) { setErr(L('Write the reply first.', 'پہلے جواب لکھیں۔', 'اكتب الرد أولاً.')); return }
    if (channels.includes('whatsapp')) {
      const msg = `السلام عليكم ${r.name}،\n\n${text}\n\nفريق تسعيرك`
      window.open(`https://wa.me/${waDigits(r.contact)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
    }
    setBusy(r.id); setErr('')
    const res = await fetch('/api/admin/contact-reply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, text, channels }) })
    const j: any = await res.json().catch(() => ({}))
    setBusy('')
    if (!j?.ok) { setErr(L('The reply was not sent. Try again.', 'جواب نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔', 'لم يُرسل الرد، حاول مرة أخرى.')); return }
    setSent((m) => ({ ...m, [r.id]: (j.failed || []).length ? L('Sent, but one channel failed.', 'بھیج دیا، مگر ایک ذریعہ ناکام رہا۔', 'أُرسل، لكن تعذّرت إحدى الطرق.') : L('Reply sent.', 'جواب بھیج دیا گیا۔', 'تم إرسال الرد.') }))
    setReplies((m) => ({ ...m, [r.id]: '' }))
    await load()
  }

  if (loading) return <PageLoader />
  const shown = rows.filter((r: any) => filter === 'all' || r.status === filter)
  const count = (s: string) => rows.filter((r: any) => r.status === s).length
  const fmt = (d: string) => { try { return new Date(d).toLocaleString(locale === 'en' ? 'en-GB' : 'ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }) } catch { return d } }
  const contactHref = (c: string) => EMAIL_RE.test(c.trim()) ? 'mailto:' + c.trim() : 'tel:' + c.replace(/[^\d+]/g, '')

  return (
    <AppShell title={L('Contact messages', 'رابطہ پیغامات', 'رسائل التواصل')} nav={getNav('admin', locale, '/admin/contact')} dir={dir}>
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <h1 className="text-xl font-extrabold text-navy">{L('Contact messages', 'رابطہ پیغامات', 'رسائل التواصل')}</h1>
          <p className="text-sm text-gray-500 mt-1">{L('Messages from the public «Contact us» page. Reply by phone or email, then mark the message answered.', 'عوامی «ہم سے رابطہ کریں» صفحے سے آنے والے پیغامات۔ فون یا ای میل سے جواب دیں، پھر پیغام کو «جواب دیا گیا» نشان زد کریں۔', 'رسائل صفحة «تواصل معنا» العامة. ردّ عبر الجوال أو البريد، ثم علّم الرسالة «تم الرد».')}</p>
          <div className="flex gap-2 mt-3 flex-wrap text-sm" role="tablist">
            {(['messages', 'claims'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[40px] px-4 rounded-xl font-bold border-2 ${tab === k ? 'border-[#D4A543] bg-[#D4A543]/10 text-[#0B2438]' : 'border-gray-200 text-gray-600'}`}>
                {k === 'messages' ? L('Messages', 'پیغامات', 'الرسائل') : L('Ownership claims', 'ملکیت کے دعوے', 'مطالبات الملكية')}
              </button>
            ))}
          </div>
          {tab === 'messages' && <div className="flex gap-2 mt-3 flex-wrap text-xs">
            {(['new', 'answered', 'all'] as const).map((s) => (
              <button key={s} type="button" onClick={() => setFilter(s)} className={`min-h-[36px] px-3 py-1.5 rounded-lg border ${filter === s ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'border-gray-200 text-gray-600'}`}>
                {s === 'all' ? `${L('All', 'سب', 'الكل')} (${rows.length})`
                  : s === 'new' ? `${L('New', 'نئے', 'جديدة')} (${count('new')})`
                  : `${L('Answered', 'جواب دیا گیا', 'تم الرد')} (${count('answered')})`}
              </button>
            ))}
          </div>}
          {err && <div className="mt-3 text-sm text-red-600" role="alert">{err}</div>}
        </div>

        {tab === 'claims' ? <ClaimsList locale={locale} /> : shown.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center text-sm text-gray-500">{L('No messages.', 'کوئی پیغام نہیں۔', 'لا توجد رسائل.')}</div>
        ) : shown.map((r: any) => (
          <div key={r.id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-[#071827]">{r.name}</span>
              <a href={contactHref(r.contact)} dir="ltr" className="font-bold text-[#8F6820] underline">{r.contact}</a>
              {r.topic && <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-xs font-bold">{topicLabel(r.topic)}</span>}
              {r.user_id && <a href={`/admin/users/${r.user_id}`} className="px-2 py-0.5 rounded-full bg-[#0B2438]/5 text-[#0B2438] text-xs font-bold underline">{L('Registered user', 'رجسٹرڈ صارف', 'مستخدم مسجّل')}</a>}
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${r.status === 'new' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>{r.status === 'new' ? L('New', 'نیا', 'جديدة') : L('Answered', 'جواب دیا گیا', 'تم الرد')}</span>
              <span className="text-xs text-gray-500 ms-auto">{fmt(r.created_at)}</span>
            </div>
            <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed break-words">{r.body}</p>
            {r.reply && (
              <div className="rounded-xl bg-[#0F6E56]/5 border border-[#0F6E56]/20 p-3 text-sm">
                <div className="text-xs font-bold text-[#0F6E56] mb-1">{L('Our reply', 'ہمارا جواب', 'ردّنا')}{(r.replied_via || []).length ? ' · ' + (r.replied_via || []).map((v: string) => v === 'whatsapp' ? L('WhatsApp', 'واٹس ایپ', 'واتساب') : v === 'email' ? L('Email', 'ای میل', 'البريد') : L('In the app', 'ایپ میں', 'داخل التطبيق')).join('، ') : ''}</div>
                <p className="whitespace-pre-wrap text-gray-800">{r.reply}</p>
              </div>
            )}
            <div className="space-y-2 rounded-xl border border-[#D4A543]/40 bg-[#D4A543]/5 p-3">
              <label htmlFor={`reply-${r.id}`} className="block text-xs font-bold text-[#071827]">{L('Reply to the sender', 'بھیجنے والے کو جواب', 'الرد على المرسل')}</label>
              <textarea id={`reply-${r.id}`} value={replies[r.id] || ''} maxLength={2000}
                onChange={(e) => setReplies((m) => ({ ...m, [r.id]: e.target.value }))}
                placeholder={L('Write the reply in Arabic (MSA) or the sender\'s language. It is signed «فريق تسعيرك».', 'جواب لکھیں۔ آخر میں «فريق تسعيرك» لکھا جائے گا۔', 'اكتب الرد، ويُذيَّل بعبارة «فريق تسعيرك».')}
                className="w-full min-h-[80px] rounded-lg border border-gray-200 px-3 py-2 text-sm bg-white" />
              <div className="flex flex-wrap gap-2">
                {waDigits(r.contact) && <button type="button" disabled={busy === r.id} onClick={() => reply(r, ['whatsapp'])} className="min-h-[40px] px-4 rounded-lg bg-[#1FA855] text-white text-sm font-bold disabled:opacity-60">{L('Reply on WhatsApp', 'واٹس ایپ پر جواب', 'الرد عبر واتساب')}</button>}
                {EMAIL_RE.test(String(r.contact || '').trim()) && <button type="button" disabled={busy === r.id} onClick={() => reply(r, r.user_id ? ['email', 'app'] : ['email'])} className="min-h-[40px] px-4 rounded-lg bg-[#0B2438] text-white text-sm font-bold disabled:opacity-60">{L('Send by email', 'ای میل سے بھیجیں', 'إرسال بالبريد')}</button>}
                {r.user_id && <button type="button" disabled={busy === r.id} onClick={() => reply(r, ['app'])} className="min-h-[40px] px-4 rounded-lg border border-[#0B2438] text-[#0B2438] text-sm font-bold disabled:opacity-60">{L('Notify in the app', 'ایپ میں اطلاع', 'إشعار داخل التطبيق')}</button>}
              </div>
              {sent[r.id] && <div className="text-xs font-bold text-[#0F6E56]" role="status">{sent[r.id]}</div>}
            </div>
            <div className="space-y-2">
              <label htmlFor={`note-${r.id}`} className="block text-xs font-bold text-gray-600">{L('Admin note (optional)', 'انتظامی نوٹ (اختیاری)', 'ملاحظة الإدارة (اختياري)')}</label>
              <textarea id={`note-${r.id}`} value={notes[r.id] || ''} maxLength={1000}
                onChange={(e) => setNotes((m) => ({ ...m, [r.id]: e.target.value }))}
                className="w-full min-h-[60px] rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-2">
                {r.status === 'new'
                  ? <button type="button" disabled={busy === r.id} onClick={() => save(r.id, 'answered')} className="min-h-[40px] px-4 rounded-lg bg-[#0F6E56] text-white text-sm font-bold disabled:opacity-60">{L('Mark answered', 'جواب دیا گیا نشان زد کریں', 'تعليم «تم الرد»')}</button>
                  : <button type="button" disabled={busy === r.id} onClick={() => save(r.id, 'new')} className="min-h-[40px] px-4 rounded-lg border border-gray-300 text-gray-700 text-sm font-bold disabled:opacity-60">{L('Back to new', 'واپس نیا', 'إعادة إلى «جديدة»')}</button>}
                <button type="button" disabled={busy === r.id} onClick={() => save(r.id, r.status)} className="min-h-[40px] px-4 rounded-lg border border-gray-300 text-gray-700 text-sm font-bold disabled:opacity-60">{L('Save note', 'نوٹ محفوظ کریں', 'حفظ الملاحظة')}</button>
              </div>
              {r.answered_at && <div className="text-xs text-gray-500">{L('Answered', 'جواب دیا گیا', 'تم الرد')}: {fmt(r.answered_at)}</div>}
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  )
}

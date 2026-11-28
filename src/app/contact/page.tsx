'use client'
// «تواصل معنا» (owner 2026-11-28): the one public way to reach Taseerak (the WhatsApp contact lines
// were removed). Anyone writes a message; POST /api/contact stores it and the admins are alerted
// (in-app + email), answered from /admin/contact. A signed-in user gets name/contact prefilled and a
// link to the in-app support thread at /support.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from '@/i18n'
import { createClient } from '@/lib/supabase/client'
import PublicTopBar from '@/components/public/PublicTopBar'
import PublicFooter from '@/components/public/PublicFooter'
import { CheckCircle2, Send } from 'lucide-react'

const TOPICS = ['question', 'problem', 'partnership', 'other'] as const
type Topic = typeof TOPICS[number]
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function validContact(v: string): boolean {
  const s = v.trim()
  if (EMAIL_RE.test(s)) return true
  const folded = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  if (!/^[+\d\s()-]+$/.test(folded)) return false
  const n = folded.replace(/\D/g, '').length
  return n >= 8 && n <= 15
}

export default function ContactPage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [signedIn, setSignedIn] = useState(false)
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [body, setBody] = useState('')
  const [topic, setTopic] = useState<Topic | null>(null)
  const [website, setWebsite] = useState('') // honeypot
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  // a signed-in user: prefill the name and a way to reach him (never the internal phone-login address)
  useEffect(() => {
    const sb = createClient()
    sb.auth.getUser().then(async ({ data }: any) => {
      const u = data?.user
      if (!u) return
      setSignedIn(true)
      const { data: p } = await sb.from('profiles').select('full_name, company_name_ar, phone').eq('id', u.id).maybeSingle()
      const prof: any = p || {}
      const nm = String(prof.full_name || prof.company_name_ar || '').trim()
      const em = String(u.email || '').trim()
      const ct = String(prof.phone || u.phone || '').trim() || (em && !/@phone\.taseerak\.com$/i.test(em) ? em : '')
      if (nm) setName((v) => v || nm)
      if (ct) setContact((v) => v || ct)
    }, () => {})
  }, [])

  const topicLabel = (k: Topic) => k === 'question' ? L('Question', 'سوال', 'استفسار')
    : k === 'problem' ? L('Problem', 'مسئلہ', 'مشكلة')
    : k === 'partnership' ? L('Partnership', 'شراکت', 'شراكة')
    : L('Other', 'دیگر', 'أخرى')

  const bodyLen = body.trim().length

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) { setError(L('Write your name.', 'اپنا نام لکھیں۔', 'اكتب اسمك.')); return }
    if (!validContact(contact)) { setError(L('Write a valid mobile number or email so we can reply.', 'درست موبائل نمبر یا ای میل لکھیں تاکہ ہم جواب دے سکیں۔', 'اكتب رقم جوال أو بريداً إلكترونياً صحيحاً لنتمكّن من الرد.')); return }
    if (bodyLen < 10) { setError(L('The message is too short (at least 10 characters).', 'پیغام بہت مختصر ہے (کم از کم 10 حروف)۔', 'الرسالة قصيرة جداً (10 أحرف على الأقل).')); return }
    if (bodyLen > 2000) { setError(L('The message is too long (at most 2000 characters).', 'پیغام بہت طویل ہے (زیادہ سے زیادہ 2000 حروف)۔', 'الرسالة طويلة جداً (2000 حرف على الأكثر).')); return }
    setBusy(true)
    try {
      const res = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), contact: contact.trim(), body: body.trim(), topic, website }),
      })
      const j: any = await res.json().catch(() => ({}))
      if (res.ok && j?.ok) { setSent(true); return }
      const code = String(j?.error || '')
      setError(code === 'rate' ? L('Too many messages. Try again in a little while.', 'بہت زیادہ پیغامات۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔', 'رسائل كثيرة، حاول بعد قليل.')
        : code === 'bad_contact' ? L('Write a valid mobile number or email so we can reply.', 'درست موبائل نمبر یا ای میل لکھیں تاکہ ہم جواب دے سکیں۔', 'اكتب رقم جوال أو بريداً إلكترونياً صحيحاً لنتمكّن من الرد.')
        : code === 'bad_name' ? L('Write your name.', 'اپنا نام لکھیں۔', 'اكتب اسمك.')
        : code === 'bad_body' ? L('The message must be 10 to 2000 characters.', 'پیغام 10 سے 2000 حروف کا ہونا چاہیے۔', 'يجب أن تكون الرسالة بين 10 و2000 حرف.')
        : L('Could not send the message. Try again.', 'پیغام نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔', 'تعذّر إرسال الرسالة، حاول مرة أخرى.'))
    } catch {
      setError(L('Could not send the message. Check your connection and try again.', 'پیغام نہیں بھیجا جا سکا۔ اپنا کنکشن چیک کریں اور دوبارہ کوشش کریں۔', 'تعذّر إرسال الرسالة، تحقّق من اتصالك وحاول مرة أخرى.'))
    } finally { setBusy(false) }
  }

  const inputCls = 'w-full min-h-[44px] rounded-xl border border-gray-200 bg-white px-3 py-2 text-[15px] text-[#071827] focus:outline-none focus:ring-2 focus:ring-[#D4A543] focus:border-[#D4A543]'

  return (
    <div className="min-h-screen bg-slate-50" dir={dir}>
      <PublicTopBar />
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-8">
        <h1 className="text-2xl font-bold mb-2" style={{ color: '#0B2438' }}>{L('Contact us', 'ہم سے رابطہ کریں', 'تواصل معنا')}</h1>
        <p className="text-sm text-gray-700 leading-relaxed mb-6">{L('Write your message and the Taseerak team will get back to you by phone or email.', 'اپنا پیغام لکھیں، تسعیرک ٹیم فون یا ای میل کے ذریعے آپ سے رابطہ کرے گی۔', 'اكتب رسالتك، وسيتواصل معك فريق تسعيرك عبر الجوال أو البريد الإلكتروني.')}</p>

        {sent ? (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center" role="status" aria-live="polite">
            <CheckCircle2 className="w-12 h-12 mx-auto text-[#0F6E56]" aria-hidden />
            <p className="mt-3 text-base font-bold text-[#071827]">{L('Your message has arrived, and the Taseerak team will contact you soon.', 'آپ کا پیغام پہنچ گیا ہے، اور تسعیرک ٹیم جلد آپ سے رابطہ کرے گی۔', 'وصلت رسالتك، وسيتواصل معك فريق تسعيرك قريباً.')}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/" className="btn-light text-sm">{L('Home', 'ہوم', 'الرئيسية')}</Link>
              <button type="button" className="btn-light text-sm" onClick={() => { setSent(false); setBody(''); setTopic(null) }}>{L('Send another message', 'ایک اور پیغام بھیجیں', 'إرسال رسالة أخرى')}</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
            {/* honeypot: hidden from people and screen readers; a bot that fills it is ignored */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
              <label htmlFor="contact-website">Website</label>
              <input id="contact-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            <div>
              <span className="block text-[13px] font-bold text-[#0B2438] mb-1.5">{L('Topic (optional)', 'موضوع (اختیاری)', 'الموضوع (اختياري)')}</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label={L('Topic', 'موضوع', 'الموضوع')}>
                {TOPICS.map((k) => {
                  const on = topic === k
                  return (
                    <button key={k} type="button" aria-pressed={on} onClick={() => setTopic(on ? null : k)}
                      className={`min-h-[44px] px-4 rounded-full text-sm font-bold border transition ${on ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'bg-white text-[#0B2438] border-gray-200 hover:border-[#D4A543]'}`}>
                      {topicLabel(k)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label htmlFor="contact-name" className="block text-[13px] font-bold text-[#0B2438] mb-1.5">{L('Name', 'نام', 'الاسم')}</label>
              <input id="contact-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" required />
            </div>

            <div>
              <label htmlFor="contact-contact" className="block text-[13px] font-bold text-[#0B2438] mb-1.5">{L('Mobile number or email', 'موبائل نمبر یا ای میل', 'رقم الجوال أو البريد الإلكتروني')}</label>
              <input id="contact-contact" className={inputCls} dir="ltr" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} autoComplete="email" inputMode="email" required />
            </div>

            <div>
              <label htmlFor="contact-body" className="block text-[13px] font-bold text-[#0B2438] mb-1.5">{L('Your message', 'آپ کا پیغام', 'رسالتك')}</label>
              <textarea id="contact-body" className={`${inputCls} min-h-[140px] leading-relaxed`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} required aria-describedby="contact-body-count" />
              <div id="contact-body-count" className={`mt-1 text-[12px] ${bodyLen > 0 && bodyLen < 10 ? 'text-red-700' : 'text-gray-500'}`}>
                {bodyLen}/2000
              </div>
            </div>

            {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3">{error}</div>}

            <button type="submit" disabled={busy} className="btn-orange w-full min-h-[48px] inline-flex items-center justify-center gap-2 text-[15px] disabled:opacity-60">
              <Send className="w-4 h-4" aria-hidden />{busy ? L('Sending…', 'بھیجا جا رہا ہے…', 'جارٍ الإرسال…') : L('Send', 'بھیجیں', 'إرسال')}
            </button>

            {signedIn && (
              <p className="text-sm text-center text-gray-600">
                <Link href="/support" className="inline-flex items-center min-h-[44px] font-bold text-[#8F6820] underline">{L('Or message the support team from your account', 'یا اپنے اکاؤنٹ سے سپورٹ ٹیم کو پیغام بھیجیں', 'أو راسل فريق الدعم من حسابك')}</Link>
              </p>
            )}
          </form>
        )}
      </main>
      <PublicFooter />
    </div>
  )
}

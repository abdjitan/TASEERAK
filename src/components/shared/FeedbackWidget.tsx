'use client'

import { useEffect, useRef, useState } from 'react'
import { Lightbulb, Smile, Meh, Frown, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import { FEEDBACK_EVENT, feedbackDue, markFeedbackClosed, markFeedbackShown, EVERY_TIME } from '@/lib/feedback'

// «أفكارك تهمّنا» (owner 2026-11-28, migration 298): a small header button that opens a short
// suggestion form, and a one-tap «كيف كانت تجربتك؟» card after the key moments (askFeedback()).
// Everything lands in the suggestions table the admin reads at /admin/suggestions.
const KINDS = [
  { k: 'feature', ar: 'فكرة لتحسين التطبيق', en: 'An idea to improve the app', ur: 'ایپ بہتر بنانے کا خیال' },
  { k: 'problem', ar: 'مشكلة واجهتني', en: 'A problem I met', ur: 'ایک مسئلہ' },
  { k: 'material', ar: 'مادة غير موجودة', en: 'A missing material', ur: 'غائب مواد' },
] as const

export default function FeedbackWidget() {
  const { locale } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (o: { ar: string; en: string; ur: string }) => (locale === 'en' ? o.en : locale === 'ur' ? o.ur : o.ar)

  const [open, setOpen] = useState(false)          // the suggestion form
  const [kind, setKind] = useState<string>('feature')
  const [body, setBody] = useState('')
  const [moment, setMoment] = useState<string | null>(null) // the rating card
  const [rating, setRating] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const on = (e: any) => {
      const m = String(e?.detail?.moment || 'other')
      if (!EVERY_TIME.includes(m) && !feedbackDue()) return // owner 2026-12-06: every request and offer
      setMoment(m); setRating(null); setNote(''); setMsg(null)
      markFeedbackShown()
    }
    window.addEventListener(FEEDBACK_EVENT, on)
    return () => window.removeEventListener(FEEDBACK_EVENT, on)
  }, [])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => boxRef.current?.focus(), 50)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', esc)
    return () => { clearTimeout(t); window.removeEventListener('keydown', esc) }
  }, [open])

  const failText = (m: string) => /rate_limited/.test(m)
    ? L('You reached today’s limit. Try again tomorrow.', 'آج کی حد پوری ہو گئی۔ کل دوبارہ کوشش کریں۔', 'بلغت الحد اليومي. حاول غداً.')
    : L('Could not send. Try again.', 'نہیں بھیجا جا سکا، دوبارہ کوشش کریں۔', 'تعذّر الإرسال، حاول مرة أخرى.')

  async function sendSuggestion(e: any) {
    e.preventDefault()
    if (body.trim().length < 3) { setMsg({ ok: false, text: L('Write your idea first.', 'پہلے اپنا خیال لکھیں۔', 'اكتب فكرتك أولاً.') }); return }
    setBusy(true); setMsg(null)
    const { error } = await createClient().from('suggestions').insert({ kind, body: body.trim() })
    setBusy(false)
    if (error) { setMsg({ ok: false, text: failText(error.message || '') }); return }
    setBody(''); setMsg({ ok: true, text: L('Thank you. The Taseerak team will read it.', 'شکریہ، تسعیرک کی ٹیم اسے پڑھے گی۔', 'شكراً لك، سيطّلع عليه فريق تسعيرك.') })
  }

  async function sendRating(r: number, withNote: boolean) {
    setBusy(true); setMsg(null)
    const { error } = await createClient().from('suggestions').insert({
      kind: 'experience', rating: r, moment, body: withNote ? note.trim() : '',
    })
    setBusy(false)
    if (error) { setMsg({ ok: false, text: failText(error.message || '') }); return false }
    return true
  }

  async function chooseRating(r: number) {
    setRating(r)
    await sendRating(r, false)
  }

  async function sendNote() {
    if (rating == null) return
    if (note.trim().length < 3) { setMoment(null); return }
    if (await sendRating(rating, true)) {
      setMsg({ ok: true, text: L('Thank you for your feedback.', 'آپ کی رائے کا شکریہ۔', 'شكراً على رأيك.') })
      setTimeout(() => setMoment(null), 1600)
    }
  }

  const faces = [
    { r: 3, Icon: Smile, label: L('Good', 'اچھا', 'جيدة') },
    { r: 2, Icon: Meh, label: L('Okay', 'ٹھیک', 'مقبولة') },
    { r: 1, Icon: Frown, label: L('Bad', 'خراب', 'سيئة') },
  ]

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setMsg(null) }}
        className="inline-flex items-center gap-1.5 min-h-[44px] min-w-[44px] justify-center px-2 rounded-lg text-sm font-bold hover:bg-[#D4A543]/10 transition-colors"
        style={{ color: '#8F6820' }} aria-haspopup="dialog"
        aria-label={L('Your ideas matter to us', 'آپ کے خیالات اہم ہیں', 'أفكارك تهمّنا')}>
        <Lightbulb className="w-5 h-5" aria-hidden />
        <span className="hidden md:inline">{L('Your ideas matter', 'آپ کے خیالات', 'أفكارك تهمّنا')}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#071827]/50 p-0 sm:p-4" onClick={() => setOpen(false)}>
          <form role="dialog" aria-modal="true" aria-labelledby="fb-title" onSubmit={sendSuggestion} onClick={e => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: '#D4A54322', color: '#8F6820' }}><Lightbulb className="w-5 h-5" aria-hidden /></span>
              <div className="flex-1 min-w-0">
                <h2 id="fb-title" className="text-lg font-extrabold" style={{ color: '#0B2438' }}>{L('Your ideas matter to us', 'آپ کے خیالات ہمارے لیے اہم ہیں', 'أفكارك واقتراحاتك تهمّنا')}</h2>
                <p className="text-sm text-gray-600 mt-0.5">{L('Tell us what would make Taseerak better for you.', 'بتائیں تسعیرک آپ کے لیے کیسے بہتر ہو۔', 'أخبرنا بما يجعل تسعيرك أفضل لك.')}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="w-11 h-11 grid place-items-center rounded-lg text-gray-500 hover:bg-gray-100 shrink-0" aria-label={L('Close', 'بند کریں', 'إغلاق')}><X className="w-5 h-5" aria-hidden /></button>
            </div>
            <div role="radiogroup" aria-label={L('Type', 'قسم', 'النوع')} className="grid gap-2">
              {KINDS.map(k => (
                <button key={k.k} type="button" role="radio" aria-checked={kind === k.k} onClick={() => setKind(k.k)}
                  className={`min-h-[44px] rounded-xl border-2 px-3 text-sm font-bold text-start ${kind === k.k ? 'border-[#D4A543] bg-[#D4A543]/10 text-[#0B2438]' : 'border-gray-200 bg-white text-gray-700'}`}>{pick(k)}</button>
              ))}
            </div>
            <label htmlFor="fb-body" className="sr-only">{L('Your suggestion', 'آپ کی تجویز', 'اقتراحك')}</label>
            <textarea id="fb-body" ref={boxRef} value={body} onChange={e => { setBody(e.target.value); if (msg) setMsg(null) }} maxLength={2000} rows={4} dir="auto"
              className="input-field text-[16px] sm:text-sm"
              placeholder={kind === 'material' ? L('Which material, and how is it usually sold?', 'کون سی مواد، اور کیسے بکتی ہے؟', 'ما المادة، وكيف تُباع عادةً؟') : L('Write your idea…', 'اپنا خیال لکھیں…', 'اكتب فكرتك…')} />
            <p className="text-[12px] text-gray-600">{L('Do not write phone numbers or personal details.', 'فون نمبر یا ذاتی معلومات نہ لکھیں۔', 'لا تكتب أرقام هواتف أو بيانات شخصية.')}{' '}
              <a href="/suggestions" className="font-bold text-[#8F6820] underline">{L('My earlier suggestions', 'میری پچھلی تجاویز', 'اقتراحاتي السابقة')}</a></p>
            {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm font-bold ${msg.ok ? 'text-[#0F6E56]' : 'text-red-700'}`}>{msg.text}</p>}
            <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? L('Sending…', 'بھیجا جا رہا ہے…', 'جارٍ الإرسال…') : L('Send', 'بھیجیں', 'أرسل')}</button>
          </form>
        </div>
      )}

      {moment && !open && (
        <div role="dialog" aria-labelledby="fb-rate-title"
          className="print:hidden fixed z-[60] inset-x-3 sm:inset-x-auto sm:end-5 sm:w-[360px] bottom-[calc(84px+env(safe-area-inset-bottom))] lg:bottom-5 bg-white rounded-2xl shadow-2xl border border-[#D4A543]/40 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <h2 id="fb-rate-title" className="text-sm font-extrabold pt-2" style={{ color: '#0B2438' }}>
              {rating == null ? (moment === 'rfq_sent' ? L('How was sending your request?', 'درخواست بھیجنے کا تجربہ کیسا رہا؟', 'كيف كانت تجربة إرسال الطلب؟') : moment === 'offer_sent' ? L('How was sending your offer?', 'آفر بھیجنے کا تجربہ کیسا رہا؟', 'كيف كانت تجربة إرسال العرض؟') : L('How was your experience?', 'آپ کا تجربہ کیسا رہا؟', 'كيف كانت تجربتك؟')) : L('Any suggestion for us?', 'کوئی تجویز؟', 'هل لديك اقتراح لنا؟')}
            </h2>
            <button type="button" onClick={() => { if (rating == null && !EVERY_TIME.includes(moment || '')) markFeedbackClosed(); setMoment(null) }} className="w-11 h-11 -m-2 grid place-items-center rounded-lg text-gray-500 hover:bg-gray-100" aria-label={L('Close', 'بند کریں', 'إغلاق')}><X className="w-5 h-5" aria-hidden /></button>
          </div>
          {rating == null ? (
            <div className="grid grid-cols-3 gap-2">
              {faces.map(({ r, Icon, label }) => (
                <button key={r} type="button" disabled={busy} onClick={() => chooseRating(r)}
                  className="min-h-[64px] rounded-xl border-2 border-gray-200 hover:border-[#D4A543] flex flex-col items-center justify-center gap-1 text-[12px] font-bold text-[#0B2438] disabled:opacity-50">
                  <Icon className="w-7 h-7" style={{ color: r === 3 ? '#0F6E56' : r === 2 ? '#8F6820' : '#B42318' }} aria-hidden />{label}
                </button>
              ))}
              {/* owner 2026-12-06: an idea without rating, and a clear «لاحقاً» */}
              <div className="col-span-3 flex gap-2">
                <button type="button" onClick={() => { setMoment(null); setOpen(true) }} className="flex-1 min-h-[44px] rounded-xl border border-[#D4A543]/60 bg-[#D4A543]/10 text-sm font-bold text-[#0B2438]">{L('I have a suggestion', 'میری ایک تجویز ہے', 'لديّ اقتراح')}</button>
                <button type="button" onClick={() => { if (!EVERY_TIME.includes(moment || '')) markFeedbackClosed(); setMoment(null) }} className="min-h-[44px] px-4 rounded-xl border border-gray-200 text-sm font-bold text-gray-700">{L('Later', 'بعد میں', 'لاحقاً')}</button>
              </div>
            </div>
          ) : (
            <>
              <label htmlFor="fb-note" className="sr-only">{L('Your suggestion', 'آپ کی تجویز', 'اقتراحك')}</label>
              <textarea id="fb-note" value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={3} dir="auto" className="input-field text-[16px] sm:text-sm"
                placeholder={rating === 1 ? L('What went wrong?', 'کیا غلط ہوا؟', 'ما الذي لم يعجبك؟') : L('Optional: an idea to make it better', 'اختیاری: بہتری کا خیال', 'اختياري: فكرة لتحسينه')} />
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={sendNote} className="btn-primary flex-1">{L('Send', 'بھیجیں', 'أرسل')}</button>
                <button type="button" onClick={() => setMoment(null)} className="min-h-[44px] px-4 rounded-xl border border-gray-200 text-sm font-bold text-gray-700">{L('No, thanks', 'نہیں، شکریہ', 'لا، شكراً')}</button>
              </div>
            </>
          )}
          {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-[13px] font-bold ${msg.ok ? 'text-[#0F6E56]' : 'text-red-700'}`}>{msg.text}</p>}
        </div>
      )}
    </>
  )
}

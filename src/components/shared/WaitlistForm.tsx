'use client'
// Buyer waitlist (migration 325): shown during the supplier-first phase instead of sending a request.
// Open to visitors: name + mobile + city + what they need. An invite link skips it.
import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function WaitlistForm({ locale, needs = '', compact = false, showSignIn = true }: {
  locale: string
  needs?: string
  compact?: boolean
  showSignIn?: boolean
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [city, setCity] = useState('')
  const [what, setWhat] = useState(needs)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setErr('')
    if (name.trim().length < 2) { setErr(L('Write your name.', 'اپنا نام لکھیں۔', 'اكتب اسمك.')); return }
    const digits = phone.replace(/[^0-9]/g, '')
    if (!/^(05\d{8}|5\d{8}|9665\d{8})$/.test(digits)) { setErr(L('Write a Saudi mobile number, e.g. 05xxxxxxxx.', 'سعودی موبائل نمبر لکھیں، مثلاً 05xxxxxxxx۔', 'اكتب رقم جوال سعودياً، مثل 05xxxxxxxx.')); return }
    setBusy(true)
    const { error } = await createClient().rpc('join_buyer_waitlist', { p_name: name.trim(), p_phone: digits, p_city: city.trim() || null, p_needs: what.trim() || null })
    setBusy(false)
    if (error) {
      setErr(/RATE_LIMIT|محاولات/.test(error.message || '') ? L('Too many attempts. Try again later.', 'بہت زیادہ کوششیں۔ بعد میں دوبارہ کوشش کریں۔', 'محاولات كثيرة، حاول لاحقاً.')
        : /WAITLIST_PHONE|الجوال/.test(error.message || '') ? L('Write a Saudi mobile number, e.g. 05xxxxxxxx.', 'سعودی موبائل نمبر لکھیں، مثلاً 05xxxxxxxx۔', 'اكتب رقم جوال سعودياً، مثل 05xxxxxxxx.')
        : L('Could not save. Try again.', 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر الحفظ. حاول مرة أخرى.'))
      return
    }
    setDone(true)
  }

  if (done) return (
    <div role="status" className="rounded-2xl border border-[#0F6E56]/30 bg-[#0F6E56]/5 p-5">
      <p className="font-extrabold text-[#0F6E56]">{L('You are on the list', 'آپ فہرست میں شامل ہیں', 'أُضفت إلى قائمة الانتظار')}</p>
      <p className="mt-1 text-sm text-gray-700">{L('We will contact you on your mobile as soon as requests open in your area.', 'آپ کے علاقے میں درخواستیں کھلتے ہی ہم آپ کے موبائل پر رابطہ کریں گے۔', 'سنتواصل معك على جوالك فور افتتاح الطلبات في منطقتك.')}</p>
    </div>
  )

  return (
    <form onSubmit={submit} className={`rounded-2xl border border-[#D4A543]/50 bg-white ${compact ? 'p-4' : 'p-5'} space-y-3`} noValidate>
      <div>
        <p className="font-extrabold text-navy">{L('Requests open soon', 'درخواستیں جلد کھلیں گی', 'نفتح استقبال الطلبات قريباً')}</p>
        <p className="mt-1 text-sm text-gray-600">{L('We are bringing suppliers on board first, so your request gets real offers. Leave your details and we will tell you as soon as we open in your area.', 'ہم پہلے سپلائرز کو شامل کر رہے ہیں تاکہ آپ کی درخواست کو حقیقی آفرز ملیں۔ اپنی تفصیلات چھوڑیں، آپ کے علاقے میں کھلتے ہی ہم آپ کو بتائیں گے۔', 'نضمّ الموردين أولاً ليحصل طلبك على عروض حقيقية. اترك بياناتك ونبلغك فور الافتتاح في منطقتك.')}</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block text-sm font-bold text-navy">{L('Name', 'نام', 'الاسم')}
          <input value={name} onChange={e => setName(e.target.value)} className="input-field mt-1 w-full" autoComplete="name" maxLength={80} />
        </label>
        <label className="block text-sm font-bold text-navy">{L('Mobile', 'موبائل', 'رقم الجوال')}
          <input value={phone} onChange={e => setPhone(e.target.value)} className="input-field mt-1 w-full" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="05xxxxxxxx" maxLength={16} />
        </label>
        <label className="block text-sm font-bold text-navy">{L('City', 'شہر', 'المدينة')}
          <input value={city} onChange={e => setCity(e.target.value)} className="input-field mt-1 w-full" maxLength={60} />
        </label>
        <label className="block text-sm font-bold text-navy">{L('What do you need? (optional)', 'آپ کو کیا چاہیے؟ (اختیاری)', 'ماذا تحتاج؟ (اختياري)')}
          <input value={what} onChange={e => setWhat(e.target.value)} className="input-field mt-1 w-full" maxLength={500} />
        </label>
      </div>
      {err && <p role="alert" className="text-sm font-semibold text-red-700">{err}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="btn-orange text-sm disabled:opacity-60">{busy ? '...' : L('Join the waitlist', 'انتظار کی فہرست میں شامل ہوں', 'انضم إلى قائمة الانتظار')}</button>
        {showSignIn && <Link href="/login" className="text-sm font-bold text-[#0B2438] underline">{L('Invited or already registered? Sign in', 'مدعو ہیں یا پہلے سے رجسٹرڈ؟ سائن اِن کریں', 'لديك دعوة أو حساب؟ سجّل الدخول')}</Link>}
      </div>
    </form>
  )
}

'use client'
// «انضم كمورد» (owner 2026-11-21): the public, shareable supplier sign-up link /join. It never offers
// a buyer sign-up. ?i=<code> tags an invite batch (e.g. wa1) so the admin sees opens and sign-ups
// (migration 241); ?ref= (a user's own invite) passes through to the sign-up.
// UX-123: the main button sits right under the title (WhatsApp's in-app browser shows little above
// the fold). Sellers sign up with the phone code at /login?as=seller (owner 2026-11-28, migration 302:
// a verified mobile is enough, the email is optional); the onboarding wizard asks the kind.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import PublicTopBar from '@/components/public/PublicTopBar'
import SellerIcon from '@/components/shared/SellerIcon'
import { Check } from 'lucide-react'
import PublicFooter from '@/components/public/PublicFooter'
import Glyph from '@/components/shared/Glyph'
import { teamInviteHintText } from '@/lib/cr'

export const INVITE_CODE_KEY = 'tsk_invite_code'

// round-7 UX-147: the three steps and the example request, shared with /join/company and /join/seller
export function JoinSteps() {
  const { locale } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  return (
    <>
      <h2 className="mt-8 mb-3 text-lg font-extrabold text-navy">{L('How it works', 'یہ کیسے کام کرتا ہے', 'كيف يعمل؟')}</h2>
      <ol className="grid sm:grid-cols-3 gap-3">
        {[
          L('Create your account and choose what you sell.', 'اکاؤنٹ بنائیں اور منتخب کریں کہ آپ کیا بیچتے ہیں۔', 'أنشئ حسابك واختر ما تبيعه.'),
          L('Requests for your materials in your area reach you.', 'آپ کے علاقے میں آپ کے سامان کی درخواستیں آپ تک پہنچتی ہیں۔', 'تصلك طلبات موادك في منطقتك.'),
          L('Price each item and send one offer; the buyer chooses.', 'ہر آئٹم کی قیمت دیں اور ایک آفر بھیجیں؛ خریدار انتخاب کرتا ہے۔', 'سعّر كل مادة وأرسل عرضاً واحداً، ويختار المشتري.'),
        ].map((s, i) => (
          <li key={i} className="bg-white rounded-2xl p-4 border border-line flex items-start gap-3">
            <span className="w-8 h-8 shrink-0 grid place-items-center rounded-full font-extrabold text-[#071827]" style={{ background: '#D4A543' }}>{i + 1}</span>
            <span className="text-[13px] text-ink-2 leading-relaxed">{s}</span>
          </li>
        ))}
      </ol>
      <div className="mt-8 bg-white rounded-2xl p-4 border border-line">
        <span className="inline-block text-[12px] font-bold px-2 py-0.5 rounded-full bg-[#0B2438]/5 text-[#0B2438]">{L('Example', 'مثال', 'مثال')}</span>
        <div className="mt-2 font-bold text-navy">{L('Cement 50 kg: 200 bags, Rebar 12 mm: 3 tons', 'سیمنٹ 50 کلو: 200 بوری، سریا 12 ملی میٹر: 3 ٹن', 'أسمنت 50 كغ: 200 كيس، حديد تسليح 12 ملم: 3 أطنان')}</div>
        <div className="text-[13px] text-ink-2 mt-1">{L('Riyadh · delivery required · pricing closes in 2 days', 'ریاض · ڈیلیوری ضروری · قیمت کی مہلت 2 دن', 'الرياض · التوصيل مطلوب · تنتهي مهلة التسعير بعد يومين')}</div>
      </div>
    </>
  )
}

export default function JoinSupplier() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [href, setHref] = useState('/login?as=seller')
  const [carry, setCarry] = useState('') // ?ref= passed on to the kind links (round-5 UX-162: straight to the sign-up form)

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    const raw = (qs.get('i') || '').toLowerCase()
    const code = /^[a-z0-9_-]{1,24}$/.test(raw) ? raw : 'direct'
    try { localStorage.setItem(INVITE_CODE_KEY, code) } catch {}
    const ref = qs.get('ref')
    if (ref) setHref('/login?as=seller&ref=' + encodeURIComponent(ref))
    const keep = new URLSearchParams()
    if (ref) keep.set('ref', ref)
    setCarry(keep.toString() ? '&' + keep.toString() : '')
    createClient().rpc('log_invite_open', { p_code: code }).then(() => {}, () => {})
  }, [])

  const points: [string, string][] = [
    [L('Requests that match what you sell', 'آپ کے سامان کے مطابق درخواستیں', 'طلبات تناسب ما تبيعه'), L('Only requests for your materials and your area reach you.', 'صرف آپ کے سامان اور علاقے کی درخواستیں۔', 'لا تصلك إلا طلبات موادك ومنطقتك.')],
    [L('Price from your phone', 'اپنے فون سے قیمت دیں', 'سعّر من جوالك'), L('Price each item from your phone in a minute, and set delivery as free or with a charge.', 'ہر آئٹم کی قیمت ایک منٹ میں اپنے فون سے دیں، اور ڈیلیوری مفت یا فیس کے ساتھ مقرر کریں۔', 'سعّر كل مادة من جوالك خلال دقيقة، وحدّد التوصيل مجاناً أو برسوم.')],
    [L('Competitors never see your prices', 'حریف آپ کی قیمتیں نہیں دیکھتے', 'منافسوك لا يرون أسعارك'), L('Only the buyer sees your offer.', 'آپ کی آفر صرف خریدار دیکھتا ہے۔', 'لا يرى عرضك إلا المشتري.')],
    [L('Free during launch', 'لانچ کے دوران مفت', 'مجاني خلال الإطلاق'), L('No commission and no subscription.', 'کوئی کمیشن یا سبسکرپشن نہیں۔', 'بلا عمولة ولا اشتراك.')],
  ]

  return (
    <div className="min-h-screen bg-canvas" dir={dir}>
      {/* round-7 UX-163: the shared public top bar (logo, language, «الرئيسية») */}
      <PublicTopBar />

      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <div className="text-center mb-6">
          <div className="mb-3 inline-grid place-items-center w-14 h-14 rounded-2xl bg-[#0B2438]/5 text-[#0B2438]"><SellerIcon name="building" className="w-8 h-8" /></div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy leading-snug">{L('Join Taseerak as a supplier', 'بطور سپلائر تسعیرک میں شامل ہوں', 'انضم إلى تسعيرك كمورد')}</h1>
          <p className="text-ink-2 mt-2 text-sm sm:text-base">{L('Shops, companies, distributors, factories and pricing agents: receive price requests from buyers near you.', 'دکانیں، کمپنیاں، ڈسٹری بیوٹرز، فیکٹریاں اور قیمت ایجنٹ: قریبی خریداروں سے قیمت کی درخواستیں حاصل کریں۔', 'للمحلات والشركات والموزّعين والمصانع ووسطاء التسعير: تصلك طلبات تسعير من مشترين قريبين منك.')}</p>
          <Link href={href} className="mt-5 flex items-center justify-center w-full sm:max-w-sm sm:mx-auto min-h-[52px] rounded-xl font-extrabold text-[#071827] text-base" style={{ background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }}>
            {L('Create a free supplier account', 'مفت سپلائر اکاؤنٹ بنائیں', 'أنشئ حساب مورد مجاناً')}
          </Link>
          <p className="text-sm text-ink-2 mt-3">{L('Already have an account?', 'پہلے سے اکاؤنٹ ہے؟', 'لديك حساب؟')} <Link href="/login?as=seller" className="inline-flex items-center min-h-[44px] font-extrabold text-orange-dark hover:underline">{L('Sign in', 'سائن اِن', 'تسجيل الدخول')}</Link></p>
        </div>

        {/* owner 2026-12-10: 24 s supplier walkthrough from the ads session (marketing/ad-videos/src/Supplier.tsx),
            muted and silent, so autoplay is allowed; prices in it are labelled illustrative */}
        <video className="w-full rounded-2xl border border-line mb-6 bg-[#071827] aspect-video" src="/videos/supplier-join.mp4"
          poster="/videos/supplier-join-poster.webp" autoPlay muted loop playsInline preload="metadata"
          aria-label={L('How pricing a request works on Taseerak', 'تسعیرک پر درخواست کی قیمت کیسے دی جاتی ہے', 'كيف تسعّر طلباً على تسعيرك')} />

        <div className="grid sm:grid-cols-2 gap-3">
          {points.map(([h, b]) => (
            <div key={h} className="bg-white rounded-2xl p-4 border border-line">
              <div className="font-bold text-navy text-sm flex items-center gap-1.5"><Check className="w-4 h-4 text-[#8F6820] shrink-0" aria-hidden />{h}</div>
              <div className="text-[13px] text-ink-2 mt-1 leading-relaxed">{b}</div>
            </div>
          ))}
        </div>

        {/* UX-103: what each kind needs to sign up */}
        <h2 className="mt-8 mb-3 text-lg font-extrabold text-navy">{L('What do you need to sign up?', 'رجسٹریشن کے لیے کیا چاہیے؟', 'ماذا تحتاج للتسجيل؟')}</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="bg-white rounded-2xl p-4 border border-line">
            <div className="font-bold text-navy text-sm flex items-center gap-1.5"><SellerIcon name="building" /> {L('Company or shop', 'کمپنی یا دکان', 'شركة أو محل')}</div>
            <p className="text-[13px] text-ink-2 mt-1 leading-relaxed">{/* #18: CR soft launch (305, cr_enforce off): the CR is not needed to sign up or to price yet */}
            {L('During the launch you start pricing without waiting for your commercial registration. Add it (the unified number, 10 digits starting with 7) from Settings when you are ready, and your offers carry the «Verified» badge. You can add your sales team later.', 'لانچ کے دوران آپ تجارتی رجسٹریشن کا انتظار کیے بغیر قیمتیں دینا شروع کرتے ہیں۔ جب تیار ہوں تو اسے (متحدہ نمبر، 7 سے شروع 10 ہندسے) ترتیبات سے شامل کریں، اور آپ کی آفرز پر «تصدیق شدہ» کا نشان آئے گا۔ سیلز ٹیم بعد میں شامل کر سکتے ہیں۔', 'خلال فترة الإطلاق تبدأ التسعير دون انتظار سجلك التجاري، وتضيفه (الرقم الوطني الموحد: 10 أرقام يبدأ بـ7) من الإعدادات حين تكون جاهزاً، فتحمل عروضك شارة «موثّق». ويمكنك إضافة فريق المبيعات لاحقاً.')}</p>
            <p className="text-[13px] text-ink-2 mt-1 leading-relaxed">{L('Is your business VAT-registered? Add your VAT number after signing up; once our team verifies it, your offers carry the badge «Issues a VAT invoice».', 'کیا آپ کا ادارہ VAT میں رجسٹرڈ ہے؟ رجسٹریشن کے بعد اپنا VAT نمبر شامل کریں؛ ہماری ٹیم کی تصدیق کے بعد آپ کی آفرز پر «VAT انوائس جاری کرتا ہے» کا نشان ظاہر ہوگا۔', 'منشأتك مسجّلة في ضريبة القيمة المضافة؟ أضف رقمك الضريبي بعد التسجيل، وبعد أن يتحقق فريقنا منه تظهر على عروضك شارة «يُصدر فاتورة ضريبية».')}</p>
            <Link href={`/join/company${carry ? '?' + carry.slice(1) : ''}`} className="mt-2 inline-flex items-center min-h-[44px] px-4 rounded-xl text-[13px] font-bold text-[#0B2438] border-2 border-[#0B2438]/30 bg-white hover:border-[#0B2438]">{L('Sign up as a company or shop', 'کمپنی یا دکان کے طور پر رجسٹر کریں', 'سجّل كشركة أو محل')}</Link>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-line">
            <div className="font-bold text-navy text-sm flex items-center gap-1.5"><SellerIcon name="user" /> {L('Pricing agent', 'قیمت ایجنٹ', 'وسيط تسعير')}</div>
            <p className="text-[13px] text-ink-2 mt-1 leading-relaxed">{L('No registration needed. The deal is done with the source shop’s invoice in the buyer’s name, up to 15,000 SAR per deal at first.', 'رجسٹریشن کی ضرورت نہیں۔ سودا خریدار کے نام ماخذ دکان کی انوائس سے ہوتا ہے، شروع میں فی سودا 15,000 ریال تک۔', 'لا تحتاج سجلاً تجارياً. تتم الصفقة بفاتورة المحل المصدر باسم المشتري، وحدّك في البداية 15,000 ر.س للصفقة.')}</p>
            <Link href={`/join/seller${carry ? '?' + carry.slice(1) : ''}`} className="mt-2 inline-flex items-center min-h-[44px] px-4 rounded-xl text-[13px] font-bold text-[#0B2438] border-2 border-[#0B2438]/30 bg-white hover:border-[#0B2438]">{L('Sign up as a pricing agent', 'قیمت ایجنٹ کے طور پر رجسٹر کریں', 'سجّل كوسيط تسعير')}</Link>
          </div>
        </div>
        {/* round-5 UX-097: an employee joins through the owner's invitation, not with the company's CR */}
        <p className="mt-2.5 text-[13px] text-ink-2 leading-relaxed"><Glyph e="👥" /> {teamInviteHintText(locale)}</p>

        {/* UX-103: three steps and an example request (round-7 UX-147: shared with the join pages) */}
        <JoinSteps />

        {/* round-4 UX-138: a closing call to action */}
        <div className="mt-8 rounded-2xl p-6 text-center text-white" style={{ background: 'linear-gradient(135deg,#071827,#102E45)' }}>
          <h2 className="text-xl font-extrabold">{L('Ready to start?', 'شروع کرنے کے لیے تیار ہیں؟', 'جاهز للبدء؟')}</h2>
          <Link href={href} className="mt-4 flex items-center justify-center w-full sm:max-w-sm sm:mx-auto min-h-[52px] rounded-xl font-extrabold text-[#071827] text-base" style={{ background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }}>
            {L('Create a free supplier account', 'مفت سپلائر اکاؤنٹ بنائیں', 'أنشئ حساب مورد مجاناً')}
          </Link>
          <p className="text-sm text-white/80 mt-3">{L('Already have an account?', 'پہلے سے اکاؤنٹ ہے؟', 'لديك حساب؟')} <Link href="/login?as=seller" className="inline-flex items-center min-h-[44px] font-extrabold text-[#F5C55B] hover:underline">{L('Sign in', 'سائن اِن', 'تسجيل الدخول')}</Link></p>
        </div>
      </main>
      <PublicFooter />
    </div>
  )
}

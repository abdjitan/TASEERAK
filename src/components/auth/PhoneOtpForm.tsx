'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useTranslation } from '@/i18n'
import { toLatinDigits } from '@/lib/phone'
import { FIREBASE_CONFIG, firebaseReady, toE164 } from '@/lib/firebaseConfig'
import { TERMS_VERSION } from '@/lib/legal'
import { createClient } from '@/lib/supabase/client'
import { getVisitSource } from '@/lib/visitSource'
import { getLaunchPhase, hasPendingInvite } from '@/lib/launchPhase'
import BuyerTypeCards from '@/components/auth/BuyerTypeCards'

// Phone entry for everyone (owner 2026-11-17, sellers since 2026-11-28 / supplier study P2-A): one form
// for sign-in and sign-up. A Google SMS code (Firebase phone auth) proves the number;
// /api/auth/phone-session signs the account in, or — when the number has no account yet — shows two big
// cards («أبيع» · «أشتري»), asks for the name and creates a seller or buyer account.
// A seller then goes through the 3-screen /onboarding wizard. The email + password path stays secondary.
const TX = {
  ar: {
    phone: 'رقم جوالك', phoneHint: 'سيصلك رمز التحقق برسالة نصية', send: 'أرسل الرمز', sending: 'جارٍ الإرسال…',
    badPhone: 'اكتب رقم جوال سعودي بصيغة 05XXXXXXXX.', codeTitle: 'اكتب الرمز', codeSent: 'أرسلنا رمزاً من 6 أرقام برسالة نصية إلى',
    verify: 'تأكيد والدخول', verifying: 'جارٍ التحقق…', creating: 'جارٍ إنشاء حسابك…', badCode: 'الرمز غير صحيح. تحقّق منه وأعد كتابته، أو اطلب رمزاً جديداً.', expiredCode: 'انتهت صلاحية الرمز. اطلب رمزاً جديداً.', sessionGone: 'انتهت صلاحية التحقق. أعد إرسال الرمز إلى رقمك.',
    resend: 'أعد إرسال الرمز', resendIn: 'إعادة الإرسال بعد', sec: 'ثانية', change: 'تغيير الرقم', resent: 'أرسلنا رمزاً جديداً إلى',
    emailAccount: 'هذا الرقم مسجّل لحساب يدخل بالبريد الإلكتروني ولم يُوثَّق جواله بعد. ادخل بالبريد الإلكتروني وكلمة المرور.', emailBtn: 'الدخول بالبريد الإلكتروني',
    rate: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.', sendFail: 'تعذّر إرسال الرمز. تأكد من الرقم ثم أعد المحاولة.',
    smsDown: 'تعذّر إرسال رمز الجوال الآن. ادخل ببريدك الإلكتروني، أو أنشئ حساباً بالبريد.', smsOff: 'خدمة الرسائل النصية متوقفة مؤقتاً، فلا يصل رمز الجوال الآن. ادخل ببريدك الإلكتروني، أو أنشئ حساباً بالبريد.', smsDownCreate: 'أنشئ حساباً بالبريد', smsDownLogin: 'لديك حساب؟ ادخل ببريدك', smsDownNote: 'إن لم تعيّن كلمة مرور فاختر «نسيت كلمة المرور» واكتب بريدك.', newAcctHint: 'يُنشئ حساباً جديداً منفصلاً عن حسابك الحالي.', phoneOnly: 'سجّلت برقم الجوال فقط؟ راسلنا لنربط بريدك بحسابك ونعيدك إلى طلباتك.', phoneOnlyBtn: 'راسل الدعم',
    newTitle: 'أهلاً بك في تسعيرك', newSub: 'هذا الرقم جديد. اكتب اسمك لإنشاء حساب مشتري.', newSubSeller: 'هذا الرقم جديد. اكتب اسمك لإنشاء حساب بائع، ثم نسألك ثلاثة أسئلة قصيرة عن نشاطك.', name: 'الاسم', nameSeller: 'اسمك',
    roleTitle: 'كيف ستستخدم تسعيرك؟', roleSub: 'هذا الرقم جديد. اختر ما يناسبك:', sell: 'أبيع', sellSub: 'لديك محل أو شركة، أو تعمل في محل، أو تجلب الأسعار من السوق. تصلك طلبات المشترين فتسعّرها.', buy: 'أشتري', buySub: 'لبيتك أو لمشروعك أو لشركتك. اطلب الأسعار وقارن العروض.', changeRole: 'تغيير', create: 'إنشاء الحساب والدخول',
    terms1: 'أوافق على', terms: 'الشروط والأحكام', and: 'و', privacy: 'سياسة الخصوصية', badName: 'اكتب اسمك.', needTerms: 'وافق على الشروط وسياسة الخصوصية للمتابعة.',
    useEmail: 'هذا الحساب يدخل بالبريد الإلكتروني وكلمة المرور.', failed: 'تعذّر الدخول. حاول مرة أخرى.',
  },
  en: {
    phone: 'Your mobile number', phoneHint: 'You will get a code by text message', send: 'Send code', sending: 'Sending…',
    badPhone: 'Type a Saudi mobile number in the form 05XXXXXXXX.', codeTitle: 'Enter the code', codeSent: 'We sent a 6-digit code by text message to',
    verify: 'Verify and continue', verifying: 'Verifying…', creating: 'Creating your account…', badCode: 'The code is not correct. Check it and type it again, or request a new one.', expiredCode: 'The code has expired. Request a new one.', sessionGone: 'The verification has expired. Send the code to your number again.',
    resend: 'Resend code', resendIn: 'Resend in', sec: 'seconds', change: 'Change number', resent: 'We sent a new code to',
    emailAccount: 'This number belongs to an account that signs in with email and has not verified its mobile yet. Sign in with your email and password.', emailBtn: 'Sign in with email',
    rate: 'Too many attempts. Wait a little and try again.', sendFail: 'Could not send the code. Check the number and try again.',
    smsDown: 'We cannot send the mobile code right now. Sign in with your email, or create an account with email.', smsOff: 'The text message service is temporarily down, so mobile codes cannot arrive now. Sign in with your email, or create an account with email.', smsDownCreate: 'Create an account with email', smsDownLogin: 'Have an account? Sign in with your email', smsDownNote: 'If you have not set a password, choose «Forgot password» and type your email.', newAcctHint: 'This creates a new account, separate from your current one.', phoneOnly: 'Signed up with your mobile number only? Message us and we will link your email to your account and bring you back to your requests.', phoneOnlyBtn: 'Contact support',
    newTitle: 'Welcome to Taseerak', newSub: 'This number is new. Write your name to create a buyer account.', newSubSeller: 'This number is new. Write your name to create a seller account; then we ask three short questions about your business.', name: 'Name', nameSeller: 'Your name',
    roleTitle: 'How will you use Taseerak?', roleSub: 'This number is new. Choose what fits you:', sell: 'I sell', sellSub: 'You have a shop or a company, you work in a shop, or you bring prices from the market. Buyers’ requests reach you and you price them.', buy: 'I buy', buySub: 'For your home, your project or your company. Request prices and compare the offers.', changeRole: 'Change', create: 'Create account and continue',
    terms1: 'I agree to the', terms: 'Terms', and: 'and', privacy: 'Privacy Policy', badName: 'Write your name.', needTerms: 'Accept the Terms and Privacy Policy to continue.',
    useEmail: 'This account signs in with email and password.', failed: 'Could not sign in. Try again.',
  },
  ur: {
    phone: 'آپ کا موبائل نمبر', phoneHint: 'تصدیقی کوڈ ٹیکسٹ میسج سے آئے گا', send: 'کوڈ بھیجیں', sending: 'بھیجا جا رہا ہے…',
    badPhone: 'سعودی موبائل نمبر 05XXXXXXXX کی صورت میں لکھیں۔', codeTitle: 'کوڈ درج کریں', codeSent: 'ہم نے ٹیکسٹ میسج سے 6 ہندسوں کا کوڈ بھیجا',
    verify: 'تصدیق کریں اور جاری رکھیں', verifying: 'تصدیق ہو رہی ہے…', creating: 'آپ کا اکاؤنٹ بن رہا ہے…', badCode: 'کوڈ درست نہیں۔ اسے چیک کر کے دوبارہ لکھیں، یا نیا کوڈ منگوائیں۔', expiredCode: 'کوڈ کی مدت ختم ہو گئی۔ نیا کوڈ منگوائیں۔', sessionGone: 'تصدیق کی مدت ختم ہو گئی۔ اپنے نمبر پر کوڈ دوبارہ بھیجیں۔',
    resend: 'کوڈ دوبارہ بھیجیں', resendIn: 'دوبارہ بھیجیں', sec: 'سیکنڈ بعد', change: 'نمبر تبدیل کریں', resent: 'ہم نے نیا کوڈ بھیجا',
    emailAccount: 'یہ نمبر ایسے اکاؤنٹ کا ہے جو ای میل سے سائن اِن کرتا ہے اور جس کا موبائل ابھی تصدیق نہیں ہوا۔ اپنی ای میل اور پاسورڈ سے سائن اِن کریں۔', emailBtn: 'ای میل سے سائن اِن',
    rate: 'بہت زیادہ کوششیں۔ تھوڑا انتظار کریں، پھر دوبارہ کوشش کریں۔', sendFail: 'کوڈ نہیں بھیجا جا سکا۔ نمبر چیک کر کے دوبارہ کوشش کریں۔',
    smsDown: 'ابھی موبائل کوڈ نہیں بھیجا جا سکتا۔ اپنی ای میل سے سائن اِن کریں، یا ای میل سے اکاؤنٹ بنائیں۔', smsOff: 'ٹیکسٹ میسج سروس عارضی طور پر بند ہے، اس لیے ابھی موبائل کوڈ نہیں آ سکتا۔ اپنی ای میل سے سائن اِن کریں، یا ای میل سے اکاؤنٹ بنائیں۔', smsDownCreate: 'ای میل سے اکاؤنٹ بنائیں', smsDownLogin: 'اکاؤنٹ ہے؟ اپنی ای میل سے سائن اِن کریں', smsDownNote: 'اگر آپ نے پاسورڈ نہیں بنایا تو «پاسورڈ بھول گئے» منتخب کریں اور اپنی ای میل لکھیں۔', newAcctHint: 'یہ آپ کے موجودہ اکاؤنٹ سے الگ ایک نیا اکاؤنٹ بناتا ہے۔', phoneOnly: 'صرف موبائل نمبر سے رجسٹر کیا تھا؟ ہمیں پیغام بھیجیں، ہم آپ کی ای میل آپ کے اکاؤنٹ سے جوڑ کر آپ کو آپ کی درخواستوں تک واپس لے آئیں گے۔', phoneOnlyBtn: 'سپورٹ سے رابطہ کریں',
    newTitle: 'تسعیرک میں خوش آمدید', newSub: 'یہ نمبر نیا ہے۔ خریدار اکاؤنٹ بنانے کے لیے اپنا نام لکھیں۔', newSubSeller: 'یہ نمبر نیا ہے۔ فروخت کنندہ اکاؤنٹ بنانے کے لیے اپنا نام لکھیں؛ پھر ہم آپ کے کاروبار کے بارے میں تین مختصر سوال پوچھیں گے۔', name: 'نام', nameSeller: 'آپ کا نام',
    roleTitle: 'آپ تسعیرک کیسے استعمال کریں گے؟', roleSub: 'یہ نمبر نیا ہے۔ جو آپ کے لیے موزوں ہو منتخب کریں:', sell: 'میں بیچتا ہوں', sellSub: 'آپ کی دکان یا کمپنی ہے، آپ کسی دکان میں کام کرتے ہیں، یا آپ مارکیٹ سے قیمتیں لاتے ہیں۔ خریداروں کی درخواستیں آپ تک پہنچتی ہیں اور آپ قیمت دیتے ہیں۔', buy: 'میں خریدتا ہوں', buySub: 'اپنے گھر، پروجیکٹ یا کمپنی کے لیے۔ قیمتیں منگوائیں اور آفرز کا موازنہ کریں۔', changeRole: 'تبدیل کریں', create: 'اکاؤنٹ بنائیں اور جاری رکھیں',
    terms1: 'میں متفق ہوں', terms: 'شرائط', and: 'اور', privacy: 'رازداری کی پالیسی', badName: 'اپنا نام لکھیں۔', needTerms: 'جاری رکھنے کے لیے شرائط اور رازداری کی پالیسی قبول کریں۔',
    useEmail: 'یہ اکاؤنٹ ای میل اور پاسورڈ سے سائن اِن کرتا ہے۔', failed: 'سائن اِن نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
  },
}

export type PhoneOtpStep = 'phone' | 'code' | 'role' | 'name'

export default function PhoneOtpForm({ onSignedIn, onUseEmail, registerHref = '/register', onStep, defaultBuyerType, defaultRole }: {
  onSignedIn: () => void; onUseEmail?: () => void; registerHref?: string
  /** preselected «who are you buying for» (a home pack sends 'individual'); still changeable (round-6 UX-090) */
  defaultBuyerType?: 'individual' | 'business'
  /** a new number skips the role cards when the visitor already said it (a seller link, a buyer pack); still changeable */
  defaultRole?: 'seller' | 'buyer'
  /** told when the step changes, so the page can hide its tabs and title during the code step (round-5 UX-121) */
  onStep?: (step: PhoneOtpStep) => void
}) {
  const { locale } = useTranslation()
  const t = (TX as any)[locale] || TX.ar
  // supplier-first phase: a new number can only open a seller account; buyers go to the waitlist (owner 2026-12-17)
  const [supOnly, setSupOnly] = useState(false)
  useEffect(() => { getLaunchPhase().then(p => setSupOnly(p === 'suppliers' && !hasPendingInvite()), () => {}) }, [])
  const [step, setStep] = useState<PhoneOtpStep>('phone')
  // the new number's account: seller («أبيع») or buyer («أشتري»), chosen on the role cards
  const [role, setRole] = useState<'seller' | 'buyer' | ''>(defaultRole || (defaultBuyerType ? 'buyer' : ''))
  const [phone, setPhone] = useState('')
  const [e164, setE164] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [buyerType, setBuyerType] = useState<'individual' | 'business' | ''>(defaultBuyerType || '')
  const [agree, setAgree] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [notice, setNotice] = useState('') // «we sent a new code to …»
  const [emailOnly, setEmailOnly] = useState(false) // the number belongs to an email account (UX-053)
  // SMS cannot be sent for a reason that is not the user's (provider quota, billing, config): never blame
  // the number; offer an email account instead (UX-004)
  const [smsDown, setSmsDown] = useState(false)
  // the admin switch (sms_is_down, migration 282) is read when the form opens, so nobody waits for a
  // code that cannot arrive (round-7 UX-097)
  const [smsOff, setSmsOff] = useState(false)
  useEffect(() => {
    let on = true
    createClient().rpc('sms_is_down').then(({ data }: any) => { if (on && data === true) setSmsOff(true) }, () => {})
    return () => { on = false }
  }, [])
  const codeRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<any>(null)
  const verifierRef = useRef<any>(null)
  const tokenRef = useRef<string>('')
  const boxId = useRef('recaptcha-' + Math.random().toString(36).slice(2)).current

  useEffect(() => { onStep?.(step) }, [step]) // eslint-disable-line react-hooks/exhaustive-deps
  // the first countdown has run out: a quiet way out when the text message never arrives (round-5 UX-024)
  const [waited, setWaited] = useState(false)
  useEffect(() => { if (step === 'code' && cooldown === 0) setWaited(true) }, [step, cooldown])
  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])
  // the invisible reCAPTCHA lives outside the React tree so switching steps never detaches it
  useEffect(() => {
    const el = document.createElement('div'); el.id = boxId
    document.body.appendChild(el)
    return () => { try { verifierRef.current?.clear?.() } catch {} ; el.remove() }
  }, [boxId])

  async function fb() {
    const { initializeApp, getApps } = await import('firebase/app')
    const { getAuth } = await import('firebase/auth')
    const app = getApps()[0] || initializeApp(FIREBASE_CONFIG)
    const auth = getAuth(app)
    auth.languageCode = locale === 'en' ? 'en' : locale === 'ur' ? 'ur' : 'ar'
    return auth
  }

  async function sendCode(e?: any, resend = false) {
    e?.preventDefault()
    setError(''); setNotice(''); setEmailOnly(false); setSmsDown(false)
    const p = toE164(toLatinDigits(phone))
    if (!p) { setError(t.badPhone); return }
    if (!firebaseReady()) { setSmsDown(true); return }
    setLoading(true)
    try {
      const auth = await fb()
      const { RecaptchaVerifier, signInWithPhoneNumber } = await import('firebase/auth')
      if (!verifierRef.current) verifierRef.current = new RecaptchaVerifier(auth, boxId, { size: 'invisible' })
      confirmRef.current = await signInWithPhoneNumber(auth, p, verifierRef.current)
      setE164(p); setCode(''); setStep('code'); setCooldown(60)
      if (resend) setNotice(t.resent)
      setTimeout(() => codeRef.current?.focus(), 50)
    } catch (err: any) {
      const c = String(err?.code || '')
      console.error('phone sign-in send', c)
      // only a wrong number reads as the user's fault; too-many-requests is a real per-user limit;
      // anything else (quota-exceeded, billing, captcha/config, network on the provider side) is «SMS down»
      if (c.includes('invalid-phone') || c.includes('missing-phone')) setError(t.badPhone)
      else if (c.includes('too-many-requests')) setError(t.rate)
      else { setSmsDown(true); if (resend) setStep('phone') }
      try { verifierRef.current?.clear?.() } catch {} ; verifierRef.current = null
    } finally { setLoading(false) }
  }

  async function session(mode: 'login' | 'signup') {
    const res = await fetch('/api/auth/phone-session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: tokenRef.current, mode, locale, ...(mode === 'signup' ? { full_name: name.trim(), terms_version: TERMS_VERSION, role: role === 'seller' ? 'supplier' : 'contractor', ...(role !== 'seller' && buyerType ? { buyer_type: buyerType } : {}), ...(getVisitSource() ? { signup_source: getVisitSource() } : {}) } : {}) }),
    })
    return { ok: res.ok, j: await res.json().catch(() => ({})) }
  }

  async function verify(e?: any, value?: string) {
    e?.preventDefault()
    const token = toLatinDigits(value ?? code).replace(/[^0-9]/g, '')
    if (token.length !== 6) { setError(t.badCode); return }
    setLoading(true); setError('')
    try {
      const cred = await confirmRef.current.confirm(token)
      tokenRef.current = await cred.user.getIdToken()
      try { const auth = await fb(); const { signOut } = await import('firebase/auth'); await signOut(auth) } catch {}
      const { ok, j } = await session('login')
      if (ok) { onSignedIn(); return }
      if (j?.error === 'no_account') {
        // a number already on an email account (often a seller whose mobile is not verified yet) must
        // not become a second, buyer account: send them to the email sign-in instead (UX-053)
        let taken = false
        try { const { data } = await createClient().rpc('phone_exists', { p_phone: e164 }); taken = data === true } catch {}
        if (taken) { setError(t.emailAccount); setEmailOnly(true); setLoading(false); return }
        // a new number: the role cards first, unless the visitor already said it (owner 2026-11-28)
        setStep(role && !(supOnly && role === 'buyer') ? 'name' : 'role'); setLoading(false); return
      }
      if (j?.error === 'phone_taken') { setError(t.emailAccount); setEmailOnly(true); setLoading(false); return }
      if (j?.error === 'use_email') setEmailOnly(true)
      setError(j?.error === 'use_email' ? t.useEmail : j?.error === 'rate_limited' ? t.rate : t.failed)
    } catch (err: any) {
      const c = String(err?.code || '')
      setError(c.includes('invalid-verification-code') ? t.badCode : c.includes('code-expired') ? t.expiredCode : t.failed)
    }
    setLoading(false)
  }

  async function create(e?: any) {
    e?.preventDefault()
    if (!role) { setStep('role'); return }
    if (name.trim().length < 2) { setError(t.badName); return }
    if (role === 'buyer' && !buyerType) { setError(locale === 'en' ? 'Choose who you are buying for.' : locale === 'ur' ? 'منتخب کریں کہ آپ کس کے لیے خرید رہے ہیں۔' : 'اختر لمن تشتري.'); return }
    if (!agree) { setError(t.needTerms); return }
    setLoading(true); setError('')
    const { ok, j } = await session('signup')
    if (ok) { onSignedIn(); return }
    setError(j?.error === 'invalid_code' ? t.sessionGone : t.failed)
    if (j?.error === 'invalid_code') setStep('phone')
    setLoading(false)
  }

  const errorBox = error && (
    <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3" role="alert">
      {error}
      {emailOnly && (
        onUseEmail
          ? <button type="button" onClick={onUseEmail} className="mt-2 w-full min-h-[44px] rounded-xl font-bold text-sm" style={{ background: '#D4A543', color: '#071827' }}>{t.emailBtn}</button>
          : <a href="/login?m=email" className="mt-2 w-full min-h-[44px] rounded-xl font-bold text-sm grid place-items-center" style={{ background: '#D4A543', color: '#071827' }}>{t.emailBtn}</a>
      )}
    </div>
  )

  // amber, not red: nothing is wrong with what the visitor typed (UX-004). Signing in with the email is
  // the main action: «create an account» fails for someone who already has one (round-7 UX-097).
  const smsDownBox = (smsDown || smsOff) && (
    <div className="bg-warn-bg border border-warn-border text-warn-text text-sm rounded-xl p-3 space-y-2" role="alert">
      <p>{smsOff ? t.smsOff : t.smsDown}</p>
      {onUseEmail
        ? <button type="button" onClick={onUseEmail} className="btn-primary w-full">{t.smsDownLogin}</button>
        : <a href="/login?m=email" className="btn-primary w-full">{t.smsDownLogin}</a>}
      <p className="text-[12px]">{t.smsDownNote}</p>
      <a href={registerHref} className="w-full min-h-[44px] rounded-xl font-bold text-sm grid place-items-center border border-[#0B2438]/25 text-[#0B2438] bg-white">{t.smsDownCreate}</a>
      <p className="text-[12px]">{t.newAcctHint}</p>
      {/* a phone-only account cannot get in while texts are down: support links an email to it (round-8 UX-016) */}
      <p className="text-[12px] pt-1 border-t border-warn-border">{t.phoneOnly} <a href="/support?topic=login" className="inline-flex items-center min-h-[44px] font-bold underline">{t.phoneOnlyBtn}</a></p>
    </div>
  )

  if (step === 'phone') {
    // texts cannot arrive: the outage box alone, no number field and no second gold «send code» (round-8 UX-013)
    if (smsOff) return <div className="space-y-4">{smsDownBox}</div>
    return (
      <form onSubmit={sendCode} className="space-y-4">
        {smsDownBox}
        {errorBox}
        <div>
          <label htmlFor="otp-phone" className="block text-[13px] font-bold text-ink-2 mb-1.5">{t.phone}</label>
          <input id="otp-phone" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" value={phone}
            onChange={(e) => setPhone(e.target.value.slice(0, 18))}
            className="input-field text-lg tracking-wide" placeholder="05XXXXXXXX" required disabled={loading} aria-describedby="otp-phone-hint" />
          <p id="otp-phone-hint" className="text-[12px] text-ink-2 mt-1.5">{t.phoneHint}</p>
        </div>
        <button type="submit" disabled={loading} className="btn-orange w-full btn-lg">{loading ? t.sending : t.send}</button>
      </form>
    )
  }

  // a new number: two big cards, so a seller never becomes a buyer without knowing (supplier study 1.2)
  if (step === 'role') {
    const card = (k: 'seller' | 'buyer', title: string, sub: string, icon: ReactNode) => (
      <button key={k} type="button" disabled={loading} aria-pressed={role === k}
        onClick={() => { setRole(k); setError(''); setStep('name') }}
        className={`w-full min-h-[96px] p-4 rounded-2xl border-2 text-start flex items-start gap-3 transition-all ${role === k ? 'border-[#D4A543] bg-[#D4A543]/10' : 'border-gray-200 bg-white hover:border-[#D4A543]/60'}`}>
        <span className="w-12 h-12 rounded-xl grid place-items-center shrink-0" style={{ background: '#0B2438', color: '#F5C55B' }} aria-hidden>{icon}</span>
        <span className="min-w-0">
          <span className="block text-base font-extrabold text-navy">{title}</span>
          <span className="block text-[13px] text-ink-2 mt-1 leading-relaxed">{sub}</span>
        </span>
      </button>
    )
    const store = <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l1.5-5h15L21 9" /><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" /><path d="M5 13v7h14v-7" /><path d="M10 20v-4h4v4" /></svg>
    const cart = <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.4 11.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.6L21 7H6" /></svg>
    return (
      <div className="space-y-3">
        {errorBox}
        <div>
          <h2 className="text-lg font-extrabold text-navy">{locale === 'en' ? 'This number is not registered' : locale === 'ur' ? 'یہ نمبر رجسٹرڈ نہیں ہے' : 'هذا الرقم غير مسجّل لدينا'}</h2>
          <p className="text-sm text-ink-2 mt-1">{supOnly
            ? (locale === 'en' ? 'Sign-up is open to suppliers now. Create your free supplier account with this number:' : locale === 'ur' ? 'ابھی رجسٹریشن سپلائرز کے لیے کھلی ہے۔ اس نمبر سے اپنا مفت سپلائر اکاؤنٹ بنائیں:' : 'التسجيل متاح الآن للموردين. أنشئ حساب مورد مجاناً بهذا الرقم:')
            : (locale === 'en' ? 'Create your free account with it. Choose what fits you:' : locale === 'ur' ? 'اس سے اپنا مفت اکاؤنٹ بنائیں۔ جو آپ کے لیے موزوں ہو منتخب کریں:' : 'أنشئ به حسابك مجاناً. اختر ما يناسبك:')}</p>
          <p className="text-sm text-ink-2 flex items-center gap-2 flex-wrap"><span dir="ltr" className="font-bold text-navy">{e164}</span>
            <button type="button" className="min-h-[44px] font-bold text-orange-dark hover:underline" onClick={() => { setStep('phone'); setError(''); setNotice('') }}>{t.change}</button></p>
        </div>
        {card('seller', t.sell, t.sellSub, store)}
        {supOnly
          ? <p className="text-center text-[13px] text-ink-2">{locale === 'en' ? 'Are you a buyer?' : locale === 'ur' ? 'کیا آپ خریدار ہیں؟' : 'أنت مشترٍ؟'} <a href="/register?as=buyer" className="inline-flex items-center min-h-[44px] font-bold text-orange-dark hover:underline">{locale === 'en' ? 'Join the waitlist' : locale === 'ur' ? 'انتظار کی فہرست میں شامل ہوں' : 'انضم إلى قائمة الانتظار'}</a></p>
          : card('buyer', t.buy, t.buySub, cart)}
      </div>
    )
  }

  if (step === 'name') {
    const seller = role === 'seller'
    return (
      <form onSubmit={create} className="space-y-4">
        {errorBox}
        <div>
          <h2 className="text-lg font-extrabold text-navy">{t.newTitle}</h2>
          <p className="text-sm text-ink-2 mt-1">{seller ? t.newSubSeller : t.newSub}</p>
          {/* the chosen account, with a way back to the two cards */}
          <p className="text-sm text-navy flex items-center gap-2 flex-wrap mt-1"><b>{seller ? t.sell : t.buy}</b>
            <button type="button" className="min-h-[44px] font-bold text-orange-dark hover:underline" onClick={() => { setStep('role'); setError('') }}>{t.changeRole}</button></p>
          {/* the verified number, with a way back if it is the wrong one (UX-131) */}
          <p className="text-sm text-ink-2 flex items-center gap-2 flex-wrap"><span dir="ltr" className="font-bold text-navy">{e164}</span>
            <button type="button" className="min-h-[44px] font-bold text-orange-dark hover:underline" onClick={() => { setStep('phone'); setError(''); setNotice('') }}>{t.change}</button></p>
        </div>
        <div>
          <label htmlFor="otp-name" className="block text-[13px] font-bold text-ink-2 mb-1.5">{seller ? t.nameSeller : t.name}</label>
          <input id="otp-name" value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} autoComplete="name" className="input-field" required disabled={loading} autoFocus />
        </div>
        {!seller && <BuyerTypeCards value={buyerType} onChange={setBuyerType} locale={locale} disabled={loading} />}
        <label className="flex items-start gap-2 text-[13px] text-ink-2 min-h-[44px] cursor-pointer">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#0B2438]" />
          <span>{t.terms1} <Link href="/terms" target="_blank" className="font-bold underline">{t.terms}</Link> {t.and} <Link href="/privacy" target="_blank" className="font-bold underline">{t.privacy}</Link></span>
        </label>
        <button type="submit" disabled={loading} className="btn-orange w-full btn-lg">{loading ? t.creating : t.create}</button>
        {/* a shop owner about to become a buyer switches to a seller account on the spot (round-6 UX-016, owner 2026-11-28) */}
        {!seller && <p className="text-center text-[13px] text-ink-2">
          {locale === 'en' ? 'Do you sell materials or price them?' : locale === 'ur' ? 'کیا آپ سامان بیچتے ہیں یا اس کی قیمت دیتے ہیں؟' : 'تبيع مواد أو تسعّرها؟'}{' '}
          <button type="button" onClick={() => { setRole('seller'); setError('') }} className="inline-flex items-center min-h-[44px] font-bold text-orange-dark hover:underline">{locale === 'en' ? 'Create a seller account' : locale === 'ur' ? 'فروخت کنندہ اکاؤنٹ بنائیں' : 'أنشئ حساب بائع'}</button>
        </p>}
      </form>
    )
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      {errorBox}
      {notice && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-xl p-3" role="status"><span>{notice} </span><span dir="ltr" className="font-bold">{e164}</span></div>}
      <div>
        <h2 className="text-lg font-bold text-navy">{t.codeTitle}</h2>
        <p className="text-sm text-ink-2 mt-1">{t.codeSent} <span dir="ltr" className="font-bold">{e164}</span></p>
      </div>
      <input ref={codeRef} id="otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr"
        value={code} maxLength={6}
        onChange={(e) => {
          const v = toLatinDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 6)
          setCode(v)
          if (v.length === 6 && !loading) verify(undefined, v)
        }}
        className="input-field text-center text-2xl font-bold tracking-[0.5em]" placeholder="••••••" disabled={loading} aria-label={t.codeTitle} />
      <button type="submit" disabled={loading || code.length !== 6} className="btn-orange w-full btn-lg">{loading ? t.verifying : t.verify}</button>
      <div className="flex items-center justify-between text-[13px]">
        <button type="button" className="min-h-[44px] font-bold text-ink-2 hover:text-navy" onClick={() => { setStep('phone'); setError(''); setNotice('') }}>{t.change}</button>
        {/* resend sends a new code at once (it used to go back to the number step, UX-134) */}
        {cooldown > 0
          ? <span className="text-ink-2" aria-live="polite">{t.resendIn} {cooldown} {t.sec}</span>
          : <button type="button" disabled={loading} className="min-h-[44px] font-bold text-orange-dark hover:underline disabled:opacity-50" onClick={() => sendCode(undefined, true)}>{t.resend}</button>}
      </div>
      {waited && (
        <div className="border-t border-line pt-3 text-[13px] text-ink-2">
          <p className="font-bold text-navy">{locale === 'en' ? 'The code did not arrive?' : locale === 'ur' ? 'کوڈ نہیں ملا؟' : 'لم يصلك الرمز؟'}</p>
          <div className="flex flex-wrap gap-x-4">
            {onUseEmail
              ? <button type="button" onClick={onUseEmail} className="inline-flex items-center min-h-[44px] font-bold text-orange-dark hover:underline">{t.smsDownLogin}</button>
              : <a href="/login?m=email" className="inline-flex items-center min-h-[44px] font-bold text-orange-dark hover:underline">{t.smsDownLogin}</a>}
            <a href={registerHref} className="inline-flex items-center min-h-[44px] font-bold text-orange-dark hover:underline">{t.smsDownCreate}</a>
            {/* /support is public now, so a visitor without a code still reaches the team (round-6 UX-036) */}
            <a href="/support?topic=sms" className="inline-flex items-center min-h-[44px] font-bold text-orange-dark hover:underline">{locale === 'en' ? 'Contact support' : locale === 'ur' ? 'سپورٹ سے رابطہ کریں' : 'تواصل مع الدعم'}</a>
          </div>
        </div>
      )}
    </form>
  )
}

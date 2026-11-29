'use client'

// Seller onboarding as a 3-screen wizard (owner 2026-11-28, supplier study §3 B / P2-B):
//   1. «ما وضعك؟»  — shop or company (+ its activity in one tap) · works in a shop · pricing agent
//                     (→ set_seller_kind, only when the kind or activity really changes)
//   2. «أين محلك؟» — «استخدم موقعي» fills the city, district and pin in one tap (pin optional for a pricing
//                     agent: one rule with the seller home, sellerLocationDone in lib/sellers)
//   3. «ماذا تبيع؟» — the shared SellWhatPicker
// Each screen saves on «التالي», so a seller who leaves comes back to the first unfinished screen.
// No CR, VAT or email here: they move to the «قوِّ ملفك» card later (settings). The CR is not needed to
// finish (owner decision: a shop may send its first offers before its CR is verified; server side elsewhere).
// TODO(supplier home owner): show a «قوِّ ملفك» card on /supplier/dashboard (CR, VAT, exact map pin, photos,
// email) linking to /settings?tab=profile and /settings?tab=docs.

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import LanguageSwitcher from '@/components/shared/LanguageSwitcher'
import CityPicker from '@/components/shared/CityPicker'
import DistrictField from '@/components/shared/DistrictField'
import LocationPicker from '@/components/shared/LocationPicker'
import SellWhatPicker from '@/components/shared/SellWhatPicker'
import SellerIcon from '@/components/shared/SellerIcon'
import KindChangeRequest from '@/components/shared/KindChangeRequest'
import { nearestSaCity } from '@/lib/saCityCoords'
import { districtsFor } from '@/lib/districts'
import { normalizeText } from '@/lib/normalize'
import { SECTOR_LABELS } from '@/types'
import {
  SELLER_SITUATIONS, situationOf, kindForSituation, situationNeedsPin, sectorsFor, sellerKindOf,
  rememberSellerKind, activityLabel, sellerLocationDone, type SellerSituation,
} from '@/lib/sellers'
import { Check, ChevronLeft, ChevronRight, MapPin, LocateFixed } from 'lucide-react'

export type SellerWizardInitial = {
  providerType: string
  region: string
  city: string
  district: string
  lat: number | null
  lng: number | null
  bizName: string
  specialties: string[]
  excluded: string[]
}

// the one-tap activity under «لدي محل أو شركة» (#1): short words, same keys as COMPANY_ACTIVITIES
const ACTIVITY_CHIPS: { k: string; icon: string; ar: string; en: string; ur: string }[] = [
  { k: 'retail_shop', icon: 'store', ar: 'محل', en: 'Shop', ur: 'دکان' },
  { k: 'trading_company', icon: 'building', ar: 'شركة تجارية', en: 'Trading company', ur: 'تجارتی کمپنی' },
  { k: 'distributor', icon: 'truck', ar: 'وكيل وموزّع', en: 'Agent & distributor', ur: 'ایجنٹ اور ڈسٹری بیوٹر' },
  { k: 'manufacturer', icon: 'factory', ar: 'مصنع', en: 'Factory', ur: 'فیکٹری' },
]
const isChip = (p: string) => ACTIVITY_CHIPS.some(a => a.k === p)

export default function SellerWizard({ uid, initial }: { uid: string; initial: SellerWizardInitial }) {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (o: { ar: string; en: string; ur: string }) => (locale === 'en' ? o.en : locale === 'ur' ? o.ur : o.ar)
  const supabase = createClient()

  const [providerType, setProviderType] = useState(initial.providerType || '')
  const [sit, setSit] = useState<SellerSituation | ''>(situationOf(initial.providerType))
  // the activity tapped on the shop card: a saved activity starts selected, a brand-new seller starts on «محل»,
  // and a legacy value (bare company, dealer, workshop, online_store) stays untouched until he taps a chip
  const [coAct, setCoAct] = useState(() => {
    const p = initial.providerType || ''
    return isChip(p) ? p : p ? '' : 'retail_shop'
  })
  const [bizName, setBizName] = useState(initial.bizName || '')
  const [region, setRegion] = useState(initial.region || '')
  const [city, setCity] = useState(initial.city || '')
  const [district, setDistrict] = useState(initial.district || '')
  const [lat, setLat] = useState<number | null>(initial.lat)
  const [lng, setLng] = useState<number | null>(initial.lng)
  const [specialties, setSpecialties] = useState<string[]>(initial.specialties || [])
  const [excluded, setExcluded] = useState<string[]>(initial.excluded || [])
  // the first unfinished screen (a returning seller resumes where he left)
  const [step, setStep] = useState<0 | 1 | 2>(() => !situationOf(initial.providerType) ? 0
    : !sellerLocationDone({ provider_type: initial.providerType, region: initial.region, city: initial.city, district: initial.district, latitude: initial.lat }) ? 1 : (initial.specialties || []).length === 0 ? 2 : 0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // 305: after the first offer a switch independent ⇄ company is a request to the admin (KIND_NEEDS_APPROVAL)
  const [kindReqTo, setKindReqTo] = useState<'independent' | 'company' | null>(null)
  const [locBusy, setLocBusy] = useState(false)
  const [locNote, setLocNote] = useState('')
  const [mapOpen, setMapOpen] = useState(false)

  const agent = sit === 'agent'
  const needsPin = situationNeedsPin(sit)

  function fail(m: string) {
    setErr(m)
    setTimeout(() => { try { document.getElementById('sw-err')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch {} }, 30)
  }
  const netFail = () => fail(L('Could not save. Check your connection and try again.', 'محفوظ نہیں ہو سکا۔ کنکشن چیک کر کے دوبارہ کوشش کریں۔', 'تعذّر الحفظ. تحقّق من اتصالك ثم حاول مرة أخرى.'))

  // ── screen 1: the situation → kind + activity ───────────────────────────────────────────────
  async function saveSituation() {
    setErr(''); setKindReqTo(null)
    if (!sit) { fail(L('Choose what describes you.', 'منتخب کریں کہ آپ پر کیا صادق آتا ہے۔', 'اختر ما يصف وضعك.')); return }
    // null = the saved kind and activity already match: set_seller_kind is not called at all (#1)
    const change = kindForSituation(sit, sit === 'shop' ? coAct : null, providerType)
    const kind = change ? change.kind : sellerKindOf(providerType)
    setBusy(true)
    try {
      if (change) {
        const { data, error } = await supabase.rpc('set_seller_kind', { p_kind: change.kind, p_activity: change.activity })
        // 305: after the first offer a switch shop ⇄ agent is a request to the admin
        if (error && (error as any).hint === 'KIND_NEEDS_APPROVAL') {
          setKindReqTo(change.kind)
          setBusy(false); return
        }
        if (error) { netFail(); setBusy(false); return }
        setProviderType(String(data || (change.kind === 'independent' ? 'individual' : change.activity || 'company')))
      }
      rememberSellerKind(kind)
      const name = bizName.trim()
      if (!agent && name.length >= 2) {
        const { error } = await supabase.from('profiles').update({ company_name_ar: name.slice(0, 120) }).eq('id', uid)
        if (error) { netFail(); setBusy(false); return }
      }
      setStep(1)
      window.scrollTo({ top: 0 })
    } catch { netFail() }
    setBusy(false)
  }

  // ── screen 2: «استخدم موقعي» → city + district + pin in one tap ─────────────────────────────
  function locateMe() {
    setErr(''); setLocNote('')
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocNote(L('This device cannot share its location. Choose your city below.', 'یہ ڈیوائس مقام شیئر نہیں کر سکتی۔ نیچے اپنا شہر منتخب کریں۔', 'لا يستطيع هذا الجهاز مشاركة موقعه. اختر مدينتك أدناه.')); return
    }
    setLocBusy(true)
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const a = pos.coords.latitude, b = pos.coords.longitude
      const near = nearestSaCity(a, b)
      if (!near) {
        setLocBusy(false)
        setLocNote(L('Your location seems to be outside Saudi Arabia. Choose your city below.', 'آپ کا مقام سعودی عرب سے باہر لگتا ہے۔ نیچے اپنا شہر منتخب کریں۔', 'يبدو أن موقعك خارج المملكة. اختر مدينتك أدناه.')); return
      }
      setLat(a); setLng(b); setRegion(near.region)
      if (near.city !== city) setDistrict('')
      setCity(near.city)
      // the district from the address (best effort): matched to the city's list, else kept as typed text
      try {
        const r = await fetch(`/api/reverse-geocode?lat=${a}&lng=${b}`)
        const j: any = await r.json().catch(() => ({}))
        const raw = String(j?.district || '').trim()
        if (j?.ok && raw) {
          const n = normalizeText(raw)
          const hit = districtsFor(near.city).find(d => { const x = normalizeText(d.ar); return x === n || n.includes(x) || x.includes(n) })
          setDistrict(hit ? hit.ar : raw.slice(0, 60))
        }
      } catch {}
      setLocBusy(false)
      setLocNote(L('Done: we filled your city, district and location. You can change them.', 'ہو گیا: ہم نے آپ کا شہر، محلہ اور مقام بھر دیا۔ آپ انہیں بدل سکتے ہیں۔', 'تم: ملأنا مدينتك وحيّك وموقعك، ويمكنك تعديلها.'))
    }, () => {
      setLocBusy(false)
      setLocNote(L('We could not read your location (permission refused or no signal). Choose your city below and set the pin on the map.', 'ہم آپ کا مقام نہیں پڑھ سکے (اجازت نہیں ملی یا سگنل نہیں)۔ نیچے اپنا شہر منتخب کریں اور نقشے پر نشان لگائیں۔', 'تعذّرت قراءة موقعك (رُفض الإذن أو لا توجد إشارة). اختر مدينتك أدناه وحدّد الموقع على الخريطة.'))
      setMapOpen(true)
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 })
  }

  async function saveLocation() {
    setErr('')
    if (!region || !city) { fail(L('Choose your city.', 'اپنا شہر منتخب کریں۔', 'اختر مدينتك.')); return }
    if (needsPin && (lat == null || lng == null)) {
      setMapOpen(true)
      fail(L('Press «Use my location», or set your place on the map, so buyers near you reach you.', '«میرا مقام استعمال کریں» دبائیں، یا نقشے پر اپنی جگہ منتخب کریں، تاکہ قریبی خریدار آپ تک پہنچیں۔', 'اضغط «استخدم موقعي» أو حدّد مكانك على الخريطة، ليصل إليك المشترون القريبون منك.'))
      return
    }
    setBusy(true)
    try {
      const update: any = { region, city, district: district || null, preferred_language: locale }
      if (lat != null && lng != null) { update.latitude = lat; update.longitude = lng }
      const { error } = await supabase.from('profiles').update(update).eq('id', uid)
      if (error) { netFail(); setBusy(false); return }
      setStep(2)
      window.scrollTo({ top: 0 })
    } catch { netFail() }
    setBusy(false)
  }

  // ── screen 3: what he sells → specialties + excluded products ──────────────────────────────
  async function finish() {
    setErr('')
    const specs = Array.from(new Set(specialties.filter(k => typeof k === 'string' && k.trim() !== '')))
    if (!specs.length) {
      fail(agent ? L('Pick at least one kind of material you price so requests can reach you.', 'کم از کم ایک قسم منتخب کریں جس کی آپ قیمت دیتے ہیں تاکہ درخواستیں آپ تک پہنچیں۔', 'اختر نوعاً واحداً على الأقل مما تسعّره حتى تصلك الطلبات.')
        : L('Pick at least one thing you sell so requests can reach you.', 'درخواستیں پانے کے لیے کم از کم ایک چیز منتخب کریں جو آپ بیچتے ہیں۔', 'اختر شيئاً واحداً على الأقل مما تبيعه حتى تصلك الطلبات.'))
      return
    }
    const sectors = Array.from(new Set(sectorsFor([], specs).filter(s => Object.prototype.hasOwnProperty.call(SECTOR_LABELS, s))))
    setBusy(true)
    try {
      const { error: sErr } = await supabase.rpc('save_supplier_specialties', { p_sectors: sectors, p_specialties: specs })
      if (sErr) { netFail(); setBusy(false); return }
      const { error: xErr } = await supabase.rpc('save_supplier_excluded_products', { p_names: Array.from(new Set(excluded)) })
      if (xErr) { netFail(); setBusy(false); return }
      // background classification (never waits)
      try { fetch('/api/classify-supplier', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}), keepalive: true }).catch(() => {}) } catch {}
      window.location.href = '/supplier/dashboard?welcome=1'
      return
    } catch { netFail() }
    setBusy(false)
  }

  // ── copy that follows the situation ─────────────────────────────────────────────────────────
  // the activity in force: the tapped chip, else the saved one
  const actNow = sit === 'shop' ? (coAct || providerType) : ''
  const isCo = actNow === 'trading_company' || actNow === 'distributor' || actNow === 'manufacturer'
  const bizLabel = isCo ? L('Company name', 'کمپنی کا نام', 'اسم الشركة') : L('Shop name', 'دکان کا نام', 'اسم المحل')
  const locTitle = agent ? L('Which city do you work in?', 'آپ کس شہر میں کام کرتے ہیں؟', 'في أي مدينة تعمل؟')
    : isCo ? L('Where is your company?', 'آپ کی کمپنی کہاں ہے؟', 'أين مقر شركتك؟')
    : L('Where is your shop?', 'آپ کی دکان کہاں ہے؟', 'أين محلك؟')
  // a saved activity that is no longer offered (workshop, online store, dealer, bare company): kept as it is
  const legacyName = sit === 'shop' && !coAct && !!providerType && sellerKindOf(providerType) === 'company' && !isChip(providerType)
    ? activityLabel(providerType, locale) : ''
  const titles = [
    L('What describes you?', 'آپ کی صورتحال کیا ہے؟', 'ما وضعك؟'),
    locTitle,
    agent ? L('What do you price?', 'آپ کس چیز کی قیمت دیتے ہیں؟', 'ماذا تسعّر؟') : L('What do you sell?', 'آپ کیا بیچتے ہیں؟', 'ماذا تبيع؟'),
  ]
  const subs = [
    L('One tap. You can change it until you send your first offer; after that, a change needs the admin’s approval.', 'ایک ٹیپ۔ پہلی آفر بھیجنے تک آپ اسے بدل سکتے ہیں؛ اس کے بعد تبدیلی کے لیے انتظامیہ کی منظوری درکار ہے۔', 'نقرة واحدة، ويمكنك تغييرها حتى أول عرض ترسله، وبعده يحتاج التغيير إلى موافقة الإدارة.'),
    agent ? L('Your location is not shown to buyers; it only brings you the requests of your area.', 'آپ کا مقام خریداروں کو نہیں دکھایا جاتا؛ اس سے صرف آپ کے علاقے کی درخواستیں آپ تک پہنچتی ہیں۔', 'لا يظهر موقعك للمشترين؛ نستخدمه فقط لتصلك طلبات منطقتك.')
      : L('So the requests of buyers near you reach you.', 'تاکہ قریبی خریداروں کی درخواستیں آپ تک پہنچیں۔', 'لتصلك طلبات المشترين القريبين منك.'),
    L('Tick what you sell; only requests for it reach you.', 'جو آپ بیچتے ہیں اسے منتخب کریں؛ صرف اسی کی درخواستیں آپ تک پہنچیں گی۔', 'اختر ما تبيعه، ولا تصلك إلا طلباته.'),
  ]
  const Back = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  const nextLabel = step === 2 ? L('Finish and see requests', 'مکمل کریں اور درخواستیں دیکھیں', 'إنهاء وعرض الطلبات')
    : step === 0 && sit === 'employee' ? L('Continue as a shop now', 'ابھی دکان کے طور پر جاری رکھیں', 'تابع كمحل الآن')
    : L('Next', 'اگلا', 'التالي')
  const onNext = step === 0 ? saveSituation : step === 1 ? saveLocation : finish

  return (
    <div className="min-h-screen bg-canvas" dir={dir}>
      <header className="ts-dashboard-topbar sticky top-0 z-20 border-b">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/taseerak-metallic-logo.webp" alt="تسعيرك — Taseerak" className="h-9 w-auto" />
          <div className="flex items-center gap-2">
            <LanguageSwitcher variant="minimal" />
            <a href="/supplier/dashboard" className="inline-flex items-center min-h-[44px] px-2 text-sm font-semibold text-white/80 hover:text-white">{L('Later', 'بعد میں', 'لاحقاً')}</a>
          </div>
        </div>
        {/* three segments: where the seller is */}
        <div className="max-w-2xl mx-auto px-4 pb-3">
          <div className="flex gap-1.5" aria-hidden>
            {[0, 1, 2].map(i => <div key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= step ? 'linear-gradient(90deg,#F5C55B,#D4A543)' : 'rgba(255,255,255,.18)' }} />)}
          </div>
          <p className="text-[12px] font-semibold text-ink-2 mt-1.5">{L(`Step ${step + 1} of 3`, `مرحلہ ${step + 1} از 3`, `الخطوة ${step + 1} من 3`)}</p>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-5 pb-32">
        <h1 className="text-2xl font-extrabold text-navy">{titles[step]}</h1>
        <p className="text-sm text-ink-2 mt-1.5 mb-5">{subs[step]}</p>

        {step === 0 && (
          <div className="space-y-2.5">
            {SELLER_SITUATIONS.map(s => {
              const on = sit === s.k
              return (
                <button key={s.k} type="button" aria-pressed={on} disabled={busy}
                  onClick={() => { setSit(s.k); setErr('') }}
                  className={`w-full min-h-[72px] p-3.5 rounded-2xl border-2 text-start flex items-center gap-3 transition-all ${on ? 'border-[#D4A543] bg-[#D4A543]/10' : 'border-gray-200 bg-white hover:border-[#D4A543]/60'}`}>
                  <span className="w-12 h-12 rounded-full grid place-items-center shrink-0 ring-2" style={{ background: 'radial-gradient(circle at 30% 25%, #164060, #0B2438 60%, #071827)', color: '#F5C55B', boxShadow: on ? '0 0 0 3px rgba(212,165,67,.35), 0 6px 14px rgba(7,24,39,.25)' : '0 4px 10px rgba(7,24,39,.18)', ['--tw-ring-color' as any]: on ? '#D4A543' : 'rgba(212,165,67,.45)' }}><SellerIcon name={s.icon} className="w-[22px] h-[22px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-extrabold text-navy">{pick(s)}</span>
                    <span className="block text-[12.5px] text-ink-2 mt-0.5 leading-relaxed">{pick(s.sub)}</span>
                  </span>
                  {on && <Check className="w-5 h-5 shrink-0 text-[#9D7425]" aria-hidden />}
                </button>
              )
            })}
            {/* an employee: the owner invites him to the shop's account; or he opens a shop account now */}
            {sit === 'employee' && (
              <div className="rounded-2xl border border-[#0B2438]/15 bg-[#0B2438]/5 p-4 text-[13.5px] text-navy leading-relaxed space-y-2" role="status">
                <p className="font-bold">{L('Is the shop owner on Taseerak?', 'کیا دکان کا مالک تسعیرک پر ہے؟', 'هل صاحب المحل مسجّل في تسعيرك؟')}</p>
                <p>{L('Ask him to invite you from «Team» in his account, then open the invitation link with this mobile number: you will price requests in the shop’s name.', 'اس سے کہیں کہ اپنے اکاؤنٹ میں «ٹیم» سے آپ کو دعوت بھیجے، پھر دعوتی لنک اسی موبائل نمبر سے کھولیں: آپ دکان کے نام پر قیمتیں دیں گے۔', 'اطلب منه أن يدعوك من «فريق العمل» في حسابه، ثم افتح رابط الدعوة برقم جوالك هذا، فتسعّر الطلبات باسم المحل.')}</p>
                <p>{L('Not registered yet? Continue now as a shop; the commercial registration can be added later.', 'ابھی رجسٹرڈ نہیں؟ ابھی دکان کے طور پر جاری رکھیں؛ تجارتی رجسٹریشن بعد میں شامل ہو سکتا ہے۔', 'لم يسجّل بعد؟ تابع الآن كمحل، ويمكن إضافة السجل التجاري لاحقاً.')}</p>
                {/* #16: accept_company_invite refuses an account that already has offers or requests */}
                <p className="font-bold text-[#8F6820]">{L('Note: once you send offers from this account, it can no longer join the shop’s team. If the owner will invite you soon, wait for his invitation before pricing.', 'نوٹ: اس اکاؤنٹ سے آفرز بھیجنے کے بعد یہ دکان کی ٹیم میں شامل نہیں ہو سکے گا۔ اگر مالک جلد دعوت دے گا تو قیمت دینے سے پہلے اس کی دعوت کا انتظار کریں۔', 'تنبيه: إذا أرسلت عروضاً من هذا الحساب فلن يمكن ضمّه إلى فريق المحل لاحقاً. وإن كان صاحب المحل سيدعوك قريباً فانتظر دعوته قبل أن تسعّر.')}</p>
              </div>
            )}
            {/* #1: the activity in one tap under «لدي محل أو شركة»; nothing is rewritten unless he taps another one */}
            {sit === 'shop' && (
              <div className="pt-1">
                <p id="sw-act" className="text-[13px] font-bold text-navy mb-1.5">{L('What is your activity?', 'آپ کی سرگرمی کیا ہے؟', 'ما نشاطك؟')}</p>
                {legacyName && (
                  <p className="text-[12.5px] text-ink-2 mb-1.5">{L(`Saved now: «${legacyName}». Tap another one only to change it.`, `ابھی محفوظ: «${legacyName}»۔ صرف بدلنے کے لیے کوئی اور منتخب کریں۔`, `المحفوظ حالياً: «${legacyName}». اختر غيره فقط إن أردت تغييره.`)}</p>
                )}
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="sw-act">
                  {ACTIVITY_CHIPS.map(a => {
                    const on = coAct === a.k
                    return (
                      <button key={a.k} type="button" aria-pressed={on} disabled={busy}
                        onClick={() => { setCoAct(a.k); setErr('') }}
                        className={`px-3.5 min-h-[44px] rounded-full text-[13px] font-bold border inline-flex items-center gap-1.5 transition-all ${on ? 'bg-[#D4A543]/10 text-navy border-[#D4A543] border-2' : 'bg-white text-gray-700 border-gray-200 hover:border-[#D4A543]/60'}`}>
                        <SellerIcon name={a.icon} />{pick(a)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {sit && !agent && (
              <div className="pt-2">
                <label htmlFor="sw-biz" className="block text-[13px] font-bold text-navy mb-1">{bizLabel} <span className="font-normal text-ink-2">{L('(optional, shown to buyers on your offers)', '(اختیاری، آپ کی آفرز پر خریداروں کو دکھتا ہے)', '(اختياري، ويظهر للمشترين على عروضك)')}</span></label>
                <input id="sw-biz" value={bizName} onChange={(e) => setBizName(e.target.value.slice(0, 120))} autoComplete="organization" className="input-field"
                  placeholder={isCo ? L('e.g. Al-Sakhr Trading Co.', 'مثلاً الصخر ٹریڈنگ کمپنی', 'مثال: شركة الصخر التجارية') : L('e.g. Al-Noor Sanitary Ware', 'مثلاً النور سینیٹری', 'مثال: محل النور للأدوات الصحية')} />
              </div>
            )}
            {kindReqTo && <KindChangeRequest to={kindReqTo} locale={locale} onCancel={() => setKindReqTo(null)} />}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <button type="button" onClick={locateMe} disabled={locBusy || busy}
              className="w-full min-h-[56px] rounded-2xl font-extrabold text-[15px] inline-flex items-center justify-center gap-2 disabled:opacity-60"
              style={{ background: '#0B2438', color: '#fff' }}>
              <LocateFixed className="w-5 h-5" style={{ color: '#F5C55B' }} aria-hidden />
              {locBusy ? L('Finding your location…', 'آپ کا مقام تلاش ہو رہا ہے…', 'جارٍ تحديد موقعك…') : L('Use my location', 'میرا مقام استعمال کریں', 'استخدم موقعي')}
            </button>
            {locNote && <p role="status" className="text-[13px] font-semibold text-[#8F6820]">{locNote}</p>}
            <div className="bg-white rounded-2xl border border-line p-4 space-y-3">
              <p className="text-xs font-bold text-ink-2">{L('Or choose manually', 'یا خود منتخب کریں', 'أو اختر يدوياً')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sw-city" className="block text-xs font-semibold text-gray-600 mb-1">{L('City', 'شہر', 'المدينة')} *</label>
                  <CityPicker id="sw-city" city={city} region={region} locale={locale}
                    onPick={c => { if (c.ar !== city) { setDistrict(''); setLat(null); setLng(null) } setRegion(c.region); setCity(c.ar); setLocNote('') }} />
                </div>
                <div>
                  <span className="block text-xs font-semibold text-gray-600 mb-1">{L('District', 'محلہ', 'الحي')}</span>
                  <DistrictField city={city} value={district} onChange={setDistrict} locale={locale} className="input-field min-h-[44px]" />
                </div>
              </div>
              <div>
                <button type="button" onClick={() => setMapOpen(v => !v)} aria-expanded={mapOpen}
                  className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-bold text-navy">
                  <MapPin className="w-4 h-4" aria-hidden />
                  {lat != null ? L('Your place is set on the map', 'نقشے پر آپ کی جگہ منتخب ہے', 'مكانك محدّد على الخريطة') : L('Set your place on the map', 'نقشے پر اپنی جگہ منتخب کریں', 'حدّد مكانك على الخريطة')}
                  {needsPin ? <span> *</span> : <span className="font-normal text-ink-2">{L('(optional)', '(اختیاری)', '(اختياري)')}</span>}
                  {lat != null && <Check className="w-4 h-4 text-[#0F6E56]" aria-hidden />}
                </button>
                {mapOpen && (
                  <div className="mt-2">
                    <LocationPicker lat={lat} lng={lng} locale={locale} city={city} onChange={(a: number, b: number) => {
                      setLat(a); setLng(b)
                      const near = nearestSaCity(a, b)
                      if (near && near.city !== city) { setRegion(near.region); setCity(near.city); setDistrict('') }
                    }} />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <SellWhatPicker specialties={specialties} onChange={setSpecialties} excluded={excluded} onExcludedChange={setExcluded} locale={locale} independent={agent} showMatches />
            {/* the «قوِّ ملفك» items come later, never before the first requests */}
            <div className="rounded-2xl border border-[#D4A543]/40 bg-[#D4A543]/5 p-3.5 text-[13px] text-navy leading-relaxed">
              <p className="font-bold">{L('Later: strengthen your profile', 'بعد میں: اپنی پروفائل مضبوط کریں', 'لاحقاً: قوِّ ملفك')}</p>
              <p className="text-ink-2 mt-0.5">{agent
                ? L('Your email and a photo can be added from Settings whenever you like.', 'ای میل اور تصویر جب چاہیں ترتیبات سے شامل کریں۔', 'يمكنك إضافة بريدك الإلكتروني وصورتك من الإعدادات متى شئت.')
                : L('The commercial registration, the VAT number, the exact map location and photos are added from Settings when you are ready; buyers trust a verified profile more.', 'تجارتی رجسٹریشن، VAT نمبر، نقشے پر درست مقام اور تصاویر جب آپ تیار ہوں ترتیبات سے شامل کریں؛ خریدار تصدیق شدہ پروفائل پر زیادہ بھروسہ کرتے ہیں۔', 'السجل التجاري والرقم الضريبي والموقع الدقيق على الخريطة والصور تضيفها من الإعدادات حين تكون جاهزاً، ويثق المشترون أكثر بالملف الموثّق.')}</p>
            </div>
          </div>
        )}

        {err && <div id="sw-err" role="alert" className="mt-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3">{err}</div>}
      </main>

      {/* one gold action, and the way back */}
      <div className="fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur border-t border-line" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          {step > 0 && (
            <button type="button" onClick={() => { setErr(''); setStep((step - 1) as 0 | 1); window.scrollTo({ top: 0 }) }} disabled={busy}
              className="shrink-0 inline-flex items-center gap-1 min-h-[48px] px-3 rounded-xl border border-line text-sm font-bold text-ink-2 hover:text-navy hover:border-navy">
              <Back className="w-4 h-4" aria-hidden />{L('Back', 'واپس', 'رجوع')}
            </button>
          )}
          <button type="button" onClick={onNext} disabled={busy || locBusy}
            className="flex-1 btn-orange min-h-[48px] rounded-xl font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
            {busy ? L('Saving…', 'محفوظ ہو رہا ہے…', 'جارٍ الحفظ…') : <>{nextLabel}<Next className="w-4 h-4" aria-hidden /></>}
          </button>
        </div>
      </div>
    </div>
  )
}

'use client'
// «إعدادات البيع» (owner 2026-11-28, supplier study §4 / P2-D, migrations 300/301). Three settings that
// change which requests reach a seller:
//   (a) receiving new requests or paused (until a date, or 'infinity' = until I resume)
//   (b) the delivery range: radius from the shop / my city / my region / the whole kingdom
//   (c) the minimum order value: a SOFT rule; smaller requests stay in the feed under «طلبات صغيرة»
//       without a notification
// Read and saved through get_seller_settings() / save_seller_settings(p jsonb). Only the account owner
// edits (OWNER_ONLY); an active team member reads the company's settings. Radius needs the shop or a
// branch on the map (NEEDS_LOCATION). City / region values are the same strings as rfqs.city / rfqs.region
// (CITIES_BY_REGION / REGIONS). Shared logic for the mobile app: pauseUntilFor, isPaused, pausedUntilText.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { X, Pause, Play, MapPin, Info } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import { CITIES_BY_REGION, REGIONS, getRegionLabel } from '@/types'
import { formatDateTime } from '@/lib/deadline'
import { friendlyError } from '@/lib/friendlyError'
import { useFocusTrap } from '@/components/shared/useFocusTrap'
import { storedSellerKind } from '@/lib/sellers'

export type SellerSettings = {
  paused_until: string | null
  paused: boolean
  service_mode: 'radius' | 'cities' | 'regions' | 'kingdom' | null
  service_radius_km: number | null
  service_cities: string[]
  service_regions: string[]
  min_order_value: number
  has_location: boolean
  home_region: string | null
  home_city: string | null
  can_edit: boolean
}

type Loc = 'ar' | 'en' | 'ur'
const pick = (locale: string, en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)

export async function fetchSellerSettings(): Promise<SellerSettings | null> {
  const { data, error } = await createClient().rpc('get_seller_settings')
  if (error || !data) return null
  return data as SellerSettings
}

export type PauseChoice = '1d' | '3d' | '7d' | 'infinity'
/** The value save_seller_settings expects for paused_until. */
// one name everywhere (#30): «ما أبيعه», and «ما أسعّره» for a pricing agent
function keptText(L: (en: string, ur: string, ar: string) => string): string {
  return storedSellerKind() === 'independent'
    ? L('Choose which requests reach you. What you price stays saved.', 'منتخب کریں کہ کون سی درخواستیں آپ تک پہنچیں۔ آپ جن چیزوں کی قیمت لگاتے ہیں وہ محفوظ رہتی ہیں۔', 'اختر الطلبات التي تصلك، ويبقى ما تسعّره محفوظاً.')
    : L('Choose which requests reach you. What you sell stays saved.', 'منتخب کریں کہ کون سی درخواستیں آپ تک پہنچیں۔ آپ جو بیچتے ہیں وہ محفوظ رہتا ہے۔', 'اختر الطلبات التي تصلك، ويبقى ما تبيعه محفوظاً.')
}

export function pauseUntilFor(c: PauseChoice): string {
  if (c === 'infinity') return 'infinity'
  const days = c === '1d' ? 1 : c === '3d' ? 3 : 7
  return new Date(Date.now() + days * 24 * 3600 * 1000).toISOString()
}
export function isPaused(s: SellerSettings | null | undefined): boolean {
  if (!s?.paused) return false
  if (s.paused_until === 'infinity') return true
  const t = s.paused_until ? new Date(s.paused_until).getTime() : NaN
  return isNaN(t) ? !!s.paused : t > Date.now()
}
/** «متوقف حتى …» */
export function pausedUntilText(s: SellerSettings | null | undefined, locale: string): string {
  if (!s?.paused_until || s.paused_until === 'infinity')
    return pick(locale, 'Paused until you resume', 'دوبارہ شروع کرنے تک رکا ہوا', 'متوقف حتى تعيد التشغيل')
  const d = formatDateTime(s.paused_until)
  return pick(locale, `Paused until ${d}`, `${d} تک رکا ہوا`, `متوقف حتى ${d}`)
}

/** The error text for a settings save (Arabic server text as is; known hints translated). */
function errText(e: any, locale: string): string {
  const hint = String(e?.hint || '')
  if (hint === 'OWNER_ONLY') return pick(locale, 'Only the account owner changes the selling settings.', 'فروخت کی ترتیبات صرف اکاؤنٹ کا مالک بدلتا ہے۔', 'يعدّل صاحب الحساب إعدادات البيع.')
  if (hint === 'NEEDS_LOCATION') return pick(locale, 'Set your shop location on the map first so the range in kilometres works.', 'کلومیٹر میں حد کے لیے پہلے نقشے پر اپنی دکان کا مقام مقرر کریں۔', 'حدّد موقع محلك على الخريطة أولاً ليعمل نطاق التوصيل بالكيلومتر.')
  return friendlyError(e?.message, pick(locale, 'Could not save. Try again.', 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر الحفظ، حاول مرة أخرى.'), locale)
}

/** Save a subset; resolves the new settings, or throws the Supabase error (with .hint). */
export async function saveSellerSettings(p: Record<string, any>): Promise<SellerSettings> {
  const { data, error } = await createClient().rpc('save_seller_settings', { p })
  if (error) throw error
  return data as SellerSettings
}

const RADII = [5, 10, 25, 50]
const MINS = [0, 500, 1000, 5000, 20000]

function cityKnown(city: string | null | undefined): boolean {
  if (!city) return false
  return Object.values(CITIES_BY_REGION).some(list => list.some(c => c.ar === city))
}
function cityLabel(city: string, locale: string): string {
  if (locale === 'ar') return city
  for (const list of Object.values(CITIES_BY_REGION)) { const c = list.find(x => x.ar === city); if (c) return c.en }
  return city
}

/** The settings as an inline panel (the settings page) or the body of the sheet (the seller home). */
export function SellSettingsPanel({ initial, onSaved, showTitle = true }: {
  initial?: SellerSettings | null
  onSaved?: (s: SellerSettings) => void
  showTitle?: boolean
}) {
  const { locale } = useTranslation()
  const L = (en: string, ur: string, ar: string) => pick(locale, en, ur, ar)
  const [s, setS] = useState<SellerSettings | null>(initial || null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(initial ? 'ready' : 'loading')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null)
  const [needLoc, setNeedLoc] = useState(false)
  const [ownerOnly, setOwnerOnly] = useState(false)
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherVal, setOtherVal] = useState('')

  async function load() {
    setState('loading')
    const r = await fetchSellerSettings().catch(() => null)
    if (r) { setS(r); setState('ready') } else setState('failed')
  }
  useEffect(() => { if (!initial) load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (initial) setS(initial) }, [initial])

  const canEdit = !!s?.can_edit && !ownerOnly
  const paused = isPaused(s)

  async function save(key: string, p: Record<string, any>, okText?: string) {
    if (!canEdit || busy) return
    setBusy(key); setMsg(null); setNeedLoc(false)
    try {
      const next = await saveSellerSettings(p)
      setS(next); onSaved?.(next)
      setMsg({ text: okText || L('Saved.', 'محفوظ ہو گیا۔', 'حُفظ.'), ok: true })
    } catch (e: any) {
      if (e?.hint === 'NEEDS_LOCATION') setNeedLoc(true)
      if (e?.hint === 'OWNER_ONLY') setOwnerOnly(true)
      setMsg({ text: errText(e, locale) })
    } finally { setBusy('') }
  }

  if (state === 'loading') return <div className="space-y-3 animate-pulse" aria-busy="true"><div className="h-24 rounded-2xl bg-gray-100" /><div className="h-24 rounded-2xl bg-gray-100" /><div className="h-24 rounded-2xl bg-gray-100" /></div>
  if (state === 'failed' || !s) return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm">
      <div className="font-bold text-red-800">{L('We could not load your selling settings.', 'آپ کی فروخت کی ترتیبات لوڈ نہیں ہو سکیں۔', 'تعذّر تحميل إعدادات البيع.')}</div>
      <button type="button" onClick={load} className="mt-3 min-h-[44px] px-5 rounded-xl bg-[#0B2438] text-white text-sm font-bold">{L('Try again', 'دوبارہ کوشش کریں', 'إعادة المحاولة')}</button>
    </div>
  )

  const chip = (on: boolean) => `min-h-[44px] px-4 rounded-full text-[13px] font-bold border transition-all disabled:opacity-60 disabled:cursor-not-allowed ${on ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'bg-white text-[#0B2438] border-gray-200 hover:border-[#0B2438]/50'}`
  const card = 'rounded-2xl border border-gray-200 bg-white p-4'
  const h = 'font-extrabold text-[#0B2438]'
  const sub = 'text-[12.5px] text-gray-600 mt-0.5 leading-relaxed'

  // (b) range state
  const homeCityOk = cityKnown(s.home_city)
  const homeRegionOk = !!s.home_region && REGIONS.includes(s.home_region)
  const isMyCity = s.service_mode === 'cities' && s.service_cities.length === 1 && s.service_cities[0] === s.home_city
  const isMyRegion = s.service_mode === 'regions' && s.service_regions.length === 1 && s.service_regions[0] === s.home_region
  const pickRadius = (km: number) => {
    if (!s.has_location) { setNeedLoc(true); setMsg({ text: errText({ hint: 'NEEDS_LOCATION' }, locale) }); return }
    save('r' + km, { service_mode: 'radius', service_radius_km: km })
  }

  // (c) minimum order
  const min = Number(s.min_order_value) || 0
  const minIsPreset = MINS.includes(min)

  return (
    <div className="space-y-4">
      {showTitle && (
        <div>
          <h2 className="text-lg font-extrabold text-[#071827]">{L('Selling settings', 'فروخت کی ترتیبات', 'إعدادات البيع')}</h2>
          <p className={sub}>{keptText(L)}</p>
        </div>
      )}

      {!canEdit && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-[#0B2438]/15 bg-[#0B2438]/[0.03] p-3 text-[13px] text-[#0B2438] leading-relaxed">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-[#8F6820]" aria-hidden />
          {L('The account owner changes these settings; you can view them only.', 'یہ ترتیبات اکاؤنٹ کا مالک بدلتا ہے؛ آپ صرف دیکھ سکتے ہیں۔', 'يعدّل صاحب الحساب هذه الإعدادات، ويمكنك الاطلاع عليها فقط.')}
        </p>
      )}

      {/* (a) receiving */}
      <section className={card} aria-labelledby="ss-recv">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div id="ss-recv" className={h}>{paused ? L('Not receiving requests', 'درخواستیں وصول نہیں ہو رہیں', 'متوقف عن استقبال الطلبات') : L('Receiving requests', 'درخواستیں وصول ہو رہی ہیں', 'أستقبل الطلبات')}</div>
            <p className={sub}>{paused
              ? pausedUntilText(s, locale)
              : L('New matching requests reach you and you are notified.', 'نئی مماثل درخواستیں آپ تک پہنچتی ہیں اور آپ کو اطلاع ملتی ہے۔', 'تصلك الطلبات الجديدة المطابقة ويصلك إشعار بها.')}</p>
          </div>
          <span className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-extrabold ${paused ? 'bg-[#FBF5E6] text-[#8F6820]' : 'bg-emerald-50 text-[#0F6E56]'}`}>
            {paused ? <Pause className="w-3.5 h-3.5" aria-hidden /> : <Play className="w-3.5 h-3.5" aria-hidden />}
            {paused ? L('Paused', 'رکا ہوا', 'متوقف') : L('On', 'فعال', 'يعمل')}
          </span>
        </div>
        {paused ? (
          <button type="button" disabled={!canEdit || !!busy} onClick={() => save('resume', { paused_until: null }, L('Receiving requests again.', 'دوبارہ درخواستیں وصول ہو رہی ہیں۔', 'عاد استقبال الطلبات.'))}
            className="mt-3 inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl text-sm font-extrabold text-[#071827] disabled:opacity-60" style={{ background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }}>
            <Play className="w-4 h-4" aria-hidden />{busy === 'resume' ? L('Saving…', 'محفوظ ہو رہا ہے…', 'جارٍ الحفظ…') : L('Resume receiving', 'دوبارہ وصول کرنا شروع کریں', 'أعد تشغيل الاستقبال')}
          </button>
        ) : (
          <div className="mt-3">
            <div className="text-[12.5px] font-bold text-gray-700 mb-1.5">{L('Pause new requests for', 'نئی درخواستیں روکیں', 'أوقف الطلبات الجديدة لمدة')}</div>
            <div className="flex flex-wrap gap-2">
              {([['1d', L('A day', 'ایک دن', 'يوم')], ['3d', L('3 days', '3 دن', '3 أيام')], ['7d', L('A week', 'ایک ہفتہ', 'أسبوع')], ['infinity', L('Until I resume', 'دوبارہ شروع کرنے تک', 'حتى أعيد التشغيل')]] as [PauseChoice, string][]).map(([k, lab]) => (
                <button key={k} type="button" disabled={!canEdit || !!busy} onClick={() => save('p' + k, { paused_until: pauseUntilFor(k) }, L('Paused. Requests you already received stay open to price.', 'روک دیا گیا۔ پہلے سے موصول درخواستوں کی قیمت اب بھی دی جا سکتی ہے۔', 'أُوقف الاستقبال. الطلبات التي وصلتك تبقى متاحة للتسعير.'))} className={chip(false)}>
                  {busy === 'p' + k ? '…' : lab}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-[12px] text-gray-500 mt-2 leading-relaxed">{L('Requests you already received stay open to price while paused.', 'رکے ہونے کے دوران بھی پہلے سے موصول درخواستوں کی قیمت دی جا سکتی ہے۔', 'الطلبات التي وصلتك قبل الإيقاف تبقى متاحة للتسعير.')}</p>
      </section>

      {/* (b) delivery range */}
      <section className={card} aria-labelledby="ss-range">
        <div id="ss-range" className={h}>{L('Where do you deliver?', 'آپ کہاں تک ڈیلیور کرتے ہیں؟', 'إلى أين توصّل؟')}</div>
        <p className={sub}>{s.service_mode == null
          ? L('Not set yet, so requests from all over Saudi Arabia reach you. Choose your range to receive only the requests you can deliver.', 'ابھی مقرر نہیں، اس لیے پورے سعودی عرب کی درخواستیں آپ تک آتی ہیں۔ اپنی حد منتخب کریں تاکہ صرف وہی درخواستیں آئیں جن کی آپ ڈیلیوری کر سکتے ہیں۔', 'لم تحدّده بعد، فتصلك الطلبات من كل المملكة. اختر نطاقك لتصلك الطلبات التي تستطيع توصيلها فقط.')
          : L('Only requests inside this range reach you. If nobody covers a request, it may still reach you marked «Outside your usual range».', 'صرف اس حد کے اندر کی درخواستیں آپ تک پہنچتی ہیں۔ اگر کوئی درخواست کسی کی حد میں نہ ہو تو «آپ کی معمول کی حد سے باہر» کے نشان کے ساتھ آ سکتی ہے۔', 'تصلك الطلبات داخل هذا النطاق فقط. وإن لم يغطِّ أحدٌ طلباً فقد يصلك بشارة «خارج نطاقك المعتاد».')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {RADII.map(km => (
            <button key={km} type="button" disabled={!canEdit || !!busy} aria-pressed={s.service_mode === 'radius' && s.service_radius_km === km}
              onClick={() => pickRadius(km)} className={chip(s.service_mode === 'radius' && s.service_radius_km === km)}>
              {busy === 'r' + km ? '…' : L(`${km} km`, `${km} کلومیٹر`, `${km} كم`)}
            </button>
          ))}
          <button type="button" disabled={!canEdit || !!busy || !homeCityOk} aria-pressed={isMyCity}
            onClick={() => save('city', { service_mode: 'cities', service_cities: [s.home_city] })} className={chip(isMyCity)}>
            {busy === 'city' ? '…' : homeCityOk && s.home_city
              ? L(`${cityLabel(s.home_city, locale)} city only`, `صرف ${cityLabel(s.home_city, locale)} شہر`, `مدينة ${cityLabel(s.home_city, locale)} فقط`)
              : L('My city', 'میرا شہر', 'مدينتي')}
          </button>
          <button type="button" disabled={!canEdit || !!busy || !homeRegionOk} aria-pressed={isMyRegion}
            onClick={() => save('region', { service_mode: 'regions', service_regions: [s.home_region] })} className={chip(isMyRegion)}>
            {busy === 'region' ? '…' : homeRegionOk && s.home_region
              ? L(`All of ${getRegionLabel(s.home_region, locale as Loc)} region`, `پورا ${getRegionLabel(s.home_region, locale as Loc)} علاقہ`, `كل ${/^منطقة/.test(getRegionLabel(s.home_region, 'ar' as Loc)) ? '' : 'منطقة '}${getRegionLabel(s.home_region, 'ar' as Loc)}`)
              : L('My region', 'میرا علاقہ', 'منطقتي')}
          </button>
          <button type="button" disabled={!canEdit || !!busy} aria-pressed={s.service_mode === 'kingdom' || s.service_mode == null}
            onClick={() => save('kingdom', { service_mode: 'kingdom' })} className={chip(s.service_mode === 'kingdom' || s.service_mode == null)}>
            {busy === 'kingdom' ? '…' : L('All of Saudi Arabia', 'پورا سعودی عرب', 'كل المملكة')}
          </button>
        </div>
        {/* a list set elsewhere (admin / the app) is shown as it is */}
        {s.service_mode === 'cities' && !isMyCity && s.service_cities.length > 0 && (
          <p className="text-[12.5px] text-[#0B2438] mt-2">{L('Your cities: ', 'آپ کے شہر: ', 'مدنك: ')}<b>{s.service_cities.map(c => cityLabel(c, locale)).join(L(', ', '، ', '، '))}</b></p>
        )}
        {s.service_mode === 'regions' && !isMyRegion && s.service_regions.length > 0 && (
          <p className="text-[12.5px] text-[#0B2438] mt-2">{L('Your regions: ', 'آپ کے علاقے: ', 'مناطقك: ')}<b>{s.service_regions.map(r => getRegionLabel(r, locale as Loc)).join(L(', ', '، ', '، '))}</b></p>
        )}
        {(!homeCityOk || !homeRegionOk) && canEdit && (
          <p className="text-[12px] text-gray-600 mt-2">{L('Set your city in your profile to use «My city» and «My region».', '«میرا شہر» اور «میرا علاقہ» کے لیے پروفائل میں اپنا شہر مقرر کریں۔', 'حدّد مدينتك في ملفك لتستخدم «مدينتي» و«منطقتي».')}{' '}
            <Link href="/settings?tab=profile" className="inline-flex items-center min-h-[44px] font-bold text-[#8F6820] underline">{L('Profile', 'پروفائل', 'الملف الشخصي')}</Link></p>
        )}
        {needLoc && (
          <div role="alert" className="mt-3 rounded-xl border border-[#D4A543]/50 bg-[#FBF5E6] p-3 text-[13px] text-[#071827] leading-relaxed">
            <div className="font-bold">{L('The range in kilometres starts from your shop on the map.', 'کلومیٹر کی حد نقشے پر آپ کی دکان سے شروع ہوتی ہے۔', 'نطاق الكيلومترات يبدأ من موقع محلك على الخريطة.')}</div>
            <Link href="/location?from=settings" className="mt-2 inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#0B2438] text-white text-[13px] font-bold">
              <MapPin className="w-4 h-4" aria-hidden />{L('Set my location on the map', 'نقشے پر میرا مقام مقرر کریں', 'حدّد موقعي على الخريطة')}
            </Link>
          </div>
        )}
      </section>

      {/* (c) minimum order value (soft) */}
      <section className={card} aria-labelledby="ss-min">
        <div id="ss-min" className={h}>{L('Minimum order value', 'کم از کم آرڈر کی قدر', 'أقل قيمة طلب')}</div>
        <p className={sub}>{L('Smaller requests still appear under «Small requests», without notifications. Requests without an estimate are never held back.', 'چھوٹی درخواستیں «چھوٹی درخواستیں» میں اطلاع کے بغیر نظر آتی ہیں۔ جن درخواستوں کا تخمینہ نہیں، وہ کبھی نہیں روکی جاتیں۔', 'الطلبات الأصغر تظهر لك تحت «طلبات صغيرة» دون إشعار، والطلبات التي لا تقدير لقيمتها لا تُستبعد.')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MINS.map(v => (
            <button key={v} type="button" disabled={!canEdit || !!busy} aria-pressed={min === v && !otherOpen}
              onClick={() => { setOtherOpen(false); save('m' + v, { min_order_value: v }) }} className={chip(min === v && !otherOpen)}>
              {busy === 'm' + v ? '…' : v === 0 ? L('None', 'کوئی نہیں', 'بلا') : `${v.toLocaleString('en-US')} ${L('SAR', 'ریال', 'ر.س')}`}
            </button>
          ))}
          <button type="button" disabled={!canEdit || !!busy} aria-pressed={otherOpen || !minIsPreset} aria-expanded={otherOpen}
            onClick={() => { setOtherOpen(o => !o); setOtherVal(!minIsPreset ? String(min) : '') }} className={chip(otherOpen || !minIsPreset)}>
            {!minIsPreset && !otherOpen ? `${min.toLocaleString('en-US')} ${L('SAR', 'ریال', 'ر.س')}` : L('Other amount', 'دوسری رقم', 'مبلغ آخر')}
          </button>
        </div>
        {otherOpen && canEdit && (
          <div className="mt-3 flex items-center gap-2 max-w-xs">
            <label htmlFor="ss-min-other" className="sr-only">{L('Amount in SAR', 'رقم (ریال)', 'المبلغ بالريال')}</label>
            <input id="ss-min-other" type="number" inputMode="decimal" min="0" dir="ltr" value={otherVal}
              onChange={e => setOtherVal(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const n = Math.round(Number(otherVal)); if (n >= 0 && isFinite(n)) save('mo', { min_order_value: n }) } }}
              className="input-field min-h-[44px] flex-1" placeholder={L('e.g. 2000', 'مثلاً 2000', 'مثلاً 2000')} />
            <button type="button" disabled={!!busy || otherVal === '' || !(Number(otherVal) >= 0)}
              onClick={() => { const n = Math.round(Number(otherVal)); save('mo', { min_order_value: n }); setOtherOpen(false) }}
              className="min-h-[44px] px-4 rounded-xl bg-[#0B2438] text-white text-sm font-bold disabled:opacity-60">{busy === 'mo' ? '…' : L('Save', 'محفوظ کریں', 'حفظ')}</button>
          </div>
        )}
      </section>

      {msg && <p role={msg.ok ? 'status' : 'alert'} aria-live="polite" className={`text-[13px] font-semibold ${msg.ok ? 'text-[#0F6E56]' : 'text-red-700'}`}>{msg.text}</p>}
    </div>
  )
}

/** The same settings in a bottom sheet (the seller home). */
export default function SellSettingsSheet({ open, onClose, initial, onSaved }: {
  open: boolean
  onClose: () => void
  initial?: SellerSettings | null
  onSaved?: (s: SellerSettings) => void
}) {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => pick(locale, en, ur, ar)
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref, open)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#071827]/60 p-0 sm:p-4" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} dir={dir} role="dialog" aria-modal="true" aria-labelledby="ss-title"
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#F5F7FA] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="ss-title" className="text-lg font-extrabold text-[#071827]">{L('Selling settings', 'فروخت کی ترتیبات', 'إعدادات البيع')}</h2>
            <p className="text-[12.5px] text-gray-600 mt-0.5">{keptText(L)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={L('Close', 'بند کریں', 'إغلاق')}
            className="shrink-0 w-11 h-11 grid place-items-center rounded-full bg-white text-gray-600 border border-gray-200"><X className="w-5 h-5" aria-hidden /></button>
        </div>
        <SellSettingsPanel initial={initial} onSaved={onSaved} showTitle={false} />
        <Link href="/settings?tab=sell" className="inline-flex items-center min-h-[44px] text-[13px] font-bold text-[#8F6820] hover:underline">{L('Open in settings', 'ترتیبات میں کھولیں', 'افتحها في الإعدادات')}</Link>
      </div>
    </div>
  )
}

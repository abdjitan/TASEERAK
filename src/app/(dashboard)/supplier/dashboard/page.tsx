'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { lossReasonLabel } from '@/lib/notifText'
import AutoTr from '@/components/shared/AutoTr'
import Link from 'next/link'
import EnablePush from '@/components/shared/EnablePush'
import PageLoader from '@/components/shared/PageLoader'
import LoadError from '@/components/shared/LoadError'
import { createClient } from '@/lib/supabase/client'
import { readPageCache, writePageCache } from '@/lib/pageCache'
import { toast } from 'sonner'
import Logo from '@/components/shared/Logo'
import LanguageSwitcher from '@/components/shared/LanguageSwitcher'
import { useTranslation } from '@/i18n'
import { getProductLabel, getUnitLabel, getRegionLabel, SUB_CATEGORIES, detectSubCategory } from '@/types'
import { rfqDisplayName } from '@/lib/rfqName'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import { AppIcon } from '@/components/AppIcon'
import { isExpired, formatTimeLeft, deadlineUrgency, urgencyStyle, formatDateTime } from '@/lib/deadline'
import { offerComparable, VAT_RATE, buyerBasisTag } from '@/lib/vat'
import { dealTotal } from '@/lib/dealTotal'
import { tierLabel, tierAllowed, sellerKindOf, sellerLocationDone, rememberSellerKind, offerNeedsSupplier, offerHasOpenDiscount, offerHasOpenQuestion, offerPriceExpired, offerOutcome, outcomeLabel, agentCapText, agentCapProgress, itemSectionLabel, legacySpecialties, sectionsOfSpecialties, sectionKeys, sectionName as browseSectionName } from '@/lib/sellers'
import { sectionOfSub, type BrowseSection } from '@/lib/browseCategories'
import { supplierDealNeedsMe } from '@/lib/dealStage'
import { SA_CITY_COORDS, distanceKm } from '@/lib/saCityCoords'
import { clearAllLocalDrafts } from '@/lib/localDraft'
import Glyph from '@/components/shared/Glyph'
import { daysText, arMaterials, arCount, timeAgo } from '@/lib/text'
import { askConfirm } from '@/lib/askConfirm'
import { DISMISS_REASONS } from '@/lib/dismissReasons'
import { friendlyError } from '@/lib/friendlyError'
import { Check, ChevronDown, ChevronUp, Star, X, Inbox, Hourglass, Truck, Wallet, MapPin, Clock, Package, Pencil, Tag, UserPlus, Zap, Lightbulb, ShieldCheck, ArrowLeft, ArrowRight, Pause, Play, Settings2 } from 'lucide-react'
import { realtimeTopic } from '@/lib/realtimeTopic'
import { getLaunchPhase } from '@/lib/launchPhase'
import SellSettingsSheet, { fetchSellerSettings, saveSellerSettings, isPaused, pausedUntilText, pauseUntilFor, type SellerSettings } from '@/components/supplier/SellSettingsSheet'

const txt = {
  ar: {
    welcome: 'أهلاً', subtitle: 'تصفح طلبات التسعير المتاحة وقدم عروضك',
    logout: 'خروج', openRfqs: 'بانتظار تسعيرك', pendingOffers: 'عروض بانتظار قرار المشتري',
    acceptedOffers: 'عروض اختيرت', revenue: 'بحاجة لردّك',
    tabRfqs: 'طلبات التسعير', tabOffers: 'عروضي',
    noRfqs: 'لا توجد طلبات مفتوحة الآن', noRfqsSub: 'تأكّد من اكتمال ما تبيعه وموقعك، وسننبّهك فور وصول أول طلب مطابق.',
    noOffers: 'لم ترسل أي عرض بعد', noOffersSub: 'تصفّح طلبات التسعير وأرسل عرضك الأول.',
    submitOffer: 'سعّر الآن', offerSubmitted: 'أُرسل عرضك', accepted: 'اختيرت', rejected: 'لم تُختر', pending: 'بانتظار قرار المشتري',
    day: 'يوم', offer: 'عرض', loading: 'جارٍ التحميل...',
    sar: 'ر.س',
  },
  en: {
    welcome: 'Hello', subtitle: 'Browse open price requests and send your offers',
    logout: 'Logout', openRfqs: 'Waiting for your price', pendingOffers: 'Waiting for the buyer',
    acceptedOffers: 'Chosen offers', revenue: 'Need your reply',
    tabRfqs: 'Price requests', tabOffers: 'My Offers',
    noRfqs: 'No open requests', noRfqsSub: 'Make sure what you sell and your location are complete; we will alert you as soon as the first matching request arrives.',
    noOffers: 'No offers submitted yet', noOffersSub: 'Browse price requests and send your first offer',
    submitOffer: 'Price now', offerSubmitted: 'Offer sent', accepted: 'Chosen', rejected: 'Not chosen', pending: 'Waiting for the buyer',
    day: 'days', offer: 'offer', loading: 'Loading...',
    sar: 'SAR',
  },
  ur: {
    welcome: 'خوش آمدید', subtitle: 'کھلی قیمت کی درخواستیں دیکھیں اور اپنی آفرز بھیجیں',
    logout: 'لاگ آؤٹ', openRfqs: 'آپ کی قیمت کی منتظر', pendingOffers: 'خریدار کے فیصلے کی منتظر',
    acceptedOffers: 'منتخب آفرز', revenue: 'آپ کے جواب کی منتظر',
    tabRfqs: 'قیمت کی درخواستیں', tabOffers: 'میری آفرز',
    noRfqs: 'کوئی کھلی درخواست نہیں', noRfqsSub: 'یقینی بنائیں کہ آپ کی فروخت کی اشیاء اور مقام مکمل ہیں؛ پہلی مماثل درخواست آتے ہی ہم آپ کو بتائیں گے۔',
    noOffers: 'ابھی تک کوئی آفر نہیں', noOffersSub: 'درخواستیں دیکھیں اور پہلی آفر بھیجیں',
    submitOffer: 'ابھی قیمت دیں', offerSubmitted: 'آفر بھیج دی گئی', accepted: 'منتخب', rejected: 'منتخب نہیں ہوئی', pending: 'خریدار کے فیصلے کی منتظر',
    day: 'دن', offer: 'آفر', loading: 'لوڈ ہو رہا ہے...',
    sar: 'ریال',
  },
}

// #45: «أسعاري» and its nudges follow the launch switch (FEATURES.livePrices, off for launch)
// owner 2026-12-06 (supplier audit): saved prices fill an offer in one tap: always suggested, independent of the price board
const PRICES_NUDGE = true

// P1-F «ليس لدي»: the quick reasons are shared with the request page's hide dialog (src/lib/dismissReasons.ts);
// the Arabic text is what is stored

export default function SupplierDashboard() {
  const { locale, dir } = useTranslation()
  const t = txt[locale] || txt.ar
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)

  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<any>(null)
  const [isMember, setIsMember] = useState(false) // عضو في فريق شركة: يعمل باسمها
  // supplier-first phase (migration 325, owner 2026-12-08): tell a new seller requests are few until the public launch
  const [supPhase, setSupPhase] = useState(false)
  const [phaseHidden, setPhaseHidden] = useState(() => { try { return localStorage.getItem('tsk_sup_phase_seen') === '1' } catch { return false } })
  useEffect(() => { getLaunchPhase().then(p => setSupPhase(p === 'suppliers'), () => {}) }, [])
  // round-5 UX-007: a company or shop without a valid commercial registration cannot price (my_pricing_gate, 244)
  const [crRequired, setCrRequired] = useState(false)
  // migration 305 (launch period): a shop/company without a CR prices normally but is warned that pricing will
  // stop soon (my_pricing_gate().cr_missing while enforce is off)
  const [crWarn, setCrWarn] = useState(false)
  const [crLeft, setCrLeft] = useState<number | null>(null) // 312: offers left before the CR is needed
  // «إعدادات البيع» (migrations 300/301): pause, delivery range, soft minimum order
  const [sellSettings, setSellSettings] = useState<SellerSettings | null>(null)
  const [sellOpen, setSellOpen] = useState(false)
  const [pauseBusy, setPauseBusy] = useState(false)
  const [pauseMenu, setPauseMenu] = useState(false)
  useEffect(() => { fetchSellerSettings().then(x => { if (x) setSellSettings(x) }, () => {}) }, [])
  // requests below the seller's minimum (rows flagged small by get_supplier_feed, 301): kept apart, never notified
  const [smallRfqs, setSmallRfqs] = useState<any[]>([])
  // round-5 UX-219: a pricing agent's per-deal cap and progress (my_agent_deal_cap, 213/214)
  const [agentCap, setAgentCap] = useState<{ cap: any; deals: any } | null>(null)
  const [launchUntil, setLaunchUntil] = useState<any>(null)
  // round-7 UX-241: matching requests that ended this week with no offer from me (my_missed_rfqs, lead migration)
  const [missed, setMissed] = useState(0)
  // migration 299: win rate over the last 90 days (offers sent, won, the most common reason for losing)
  const [winStats, setWinStats] = useState<any>(null)
  useEffect(() => {
    Promise.resolve(createClient().rpc('my_win_stats')).then(({ data, error }: any) => { if (!error && data) setWinStats(data) }, () => {})
  }, [])
  useEffect(() => {
    Promise.resolve(createClient().rpc('my_missed_rfqs', { p_days: 7 })).then(({ data, error }: any) => {
      if (error) return
      const n = Number(Array.isArray(data) ? (data[0]?.my_missed_rfqs ?? data[0]?.count ?? data.length) : data)
      if (n > 0) setMissed(n)
    }, () => {})
  }, [])
  const [pricesCount, setPricesCount] = useState<any>(null)
  // UX-169: product names with a saved price, so a card can say «لديك أسعار محفوظة لـ X من Y»
  const [savedNames, setSavedNames] = useState<Set<string>>(new Set())
  // round-4 UX-188: market average per material + unit (get_market_prices, 3+ accepted prices)
  // round-6 UX-014: what buyers actually pay (avg_buyer_price, migration 284); before VAT x 1.15 only as a fallback
  const [market, setMarket] = useState<Record<string, number>>({})
  useEffect(() => {
    Promise.resolve(createClient().rpc('get_market_prices')).then(({ data }: any) => {
      const m: Record<string, number> = {}
      for (const r of (data || [])) if (Number(r.offer_count) >= 3 && Number(r.avg_price) > 0) m[`${r.product_name}__${r.unit || ''}`] = Number(r.avg_buyer_price) > 0 ? Number(r.avg_buyer_price) : Number(r.avg_price) * (1 + VAT_RATE)
      setMarket(m)
    }, () => {})
  }, [])
  // UX-082: filter chips on «عروضي» (?status=pending|won|lost|reply)
  const [offerFilter, setOfferFilter] = useState<'all' | 'pending' | 'won' | 'lost' | 'reply'>('all')
  const [openRfqs, setOpenRfqs] = useState<any[]>([])
  // round-7 UX-044: open requests this seller hid («هذا الطلب لا يناسبني»), so he can show them again
  const [hiddenRfqs, setHiddenRfqs] = useState<any[]>([])
  const [showHidden, setShowHidden] = useState(false)
  const [myOffers, setMyOffers] = useState<any[]>([])
  // company team: who sent each offer (offers.submitted_by → name), so colleagues don't price twice
  const [team, setTeam] = useState<{ me: string; company: string; names: Record<string, string> } | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [tab, setTab] = useState('rfqs')
  const autoTabDone = useRef(false)
  // UX-125: back from the set-up page: say the profile is ready
  const [welcome, setWelcome] = useState(false)
  const [withdrawnIds, setWithdrawnIds] = useState<Set<string>>(new Set())
  // round-4 UX-140: a new team member lands here after joining
  const [joined, setJoined] = useState(false)
  useEffect(() => { try { const q = new URLSearchParams(window.location.search); if (q.get('welcome') === '1') setWelcome(true); if (q.get('joined') === '1') setJoined(true); if (q.get('welcome') || q.get('joined')) window.history.replaceState(null, '', '/supplier/dashboard') } catch {} }, [])
  // ?tab=offers opens «عروضي» (from «عروضي وصفقاتي»)
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search)
      const st = q.get('status')
      if (st === 'pending' || st === 'won' || st === 'lost' || st === 'reply') { setOfferFilter(st); autoTabDone.current = true }
      if (q.get('tab') === 'offers' || st) { setTab('offers'); setTimeout(() => document.getElementById('sup-list')?.scrollIntoView({ block: 'start' }), 400) }
    } catch {}
  }, [])
  const [rfqFilter, setRfqFilter] = useState('toprice') // all | toprice | expiring
  // the «طلبات صغيرة» chip disappears once its last request is hidden: go back to the main list
  useEffect(() => { if (rfqFilter === 'small' && smallRfqs.length === 0) setRfqFilter('toprice') }, [rfqFilter, smallRfqs.length])
  const [hasSpecialties, setHasSpecialties] = useState(true)
  const [hasSectors, setHasSectors] = useState(true)
  const [showMoreSteps, setShowMoreSteps] = useState(false) // P1-F: the other steps behind «خطوات أخرى»
  // P1-F: «ليس لدي» on a card: which card shows its one-tap reasons, and which one is being hidden
  const [dismissFor, setDismissFor] = useState<string | null>(null)
  const [dismissingId, setDismissingId] = useState<string | null>(null)
  const [actingId, setActingId] = useState<string | null>(null)
  // can_submit_quote (migration 125): the review never blocks pricing; a missing contact check or profile does
  const [canQuote, setCanQuote] = useState<boolean | null>(null)
  useEffect(() => {
    Promise.resolve(createClient().rpc('can_submit_quote')).then(({ data, error }: any) => { if (!error) setCanQuote(data === true) }, () => {})
  }, [])
  // P1-F: «نشاطي» folded by default (per device)
  const [activityOpen, setActivityOpen] = useState(false)
  useEffect(() => { try { setActivityOpen(localStorage.getItem('tsk_sup_activity_open') === '1') } catch {} }, [])
  function toggleActivity() {
    const v = !activityOpen
    setActivityOpen(v)
    try { localStorage.setItem('tsk_sup_activity_open', v ? '1' : '0') } catch {}
  }
  // round-6 UX-111: «منشأتي غير مسجّلة» hides the VAT question on this device
  // round-7 UX-155: the answer lives on the server (profiles.vat_declared_unregistered_at through
  // declare_vat_unregistered()); this device's old answer stays as a fallback until that migration is live
  const [vatNotReg, setVatNotReg] = useState(false)
  useEffect(() => {
    if (!profile?.id) return
    if (profile.vat_declared_unregistered_at) { setVatNotReg(true); return }
    try { setVatNotReg(localStorage.getItem('tsk_vat_not_reg_' + profile.id) === '1') } catch {}
  }, [profile?.id, profile?.vat_declared_unregistered_at])
  useEffect(() => {
    if (!profile?.id) return
    try { setSetupHidden(localStorage.getItem('tsk_sup_setup_hidden_' + profile.id) === '1') } catch {}
  }, [profile?.id])
  function hideSetup() {
    setSetupHidden(true)
    try { localStorage.setItem('tsk_sup_setup_hidden_' + (profile?.id || ''), '1') } catch {}
  }
  async function declareNotRegistered() {
    setVatNotReg(true)
    try { localStorage.setItem('tsk_vat_not_reg_' + (profile?.id || ''), '1') } catch {}
    try { await createClient().rpc('declare_vat_unregistered') } catch {}
  }
  // owner 2026-11-27 (home redesign): what he sells as chips, branches for the set-up list (same rows as before, kept as lists)
  const [mySpecList, setMySpecList] = useState<string[]>([])
  const [mySectorList, setMySectorList] = useState<string[]>([])
  const [branchCount, setBranchCount] = useState(0)
  // the set-up card can be folded away once the required steps are done (per device)
  const [setupHidden, setSetupHidden] = useState(false)
  // Requests this supplier already opened (this device) — unopened, unpriced ones glow until opened.
  const [seen, setSeen] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!user?.id) return
    try { setSeen(new Set(JSON.parse(localStorage.getItem('tsk_seen_rfqs_' + user.id) || '[]'))) } catch {}
  }, [user?.id])
  const markSeen = (id: string) => {
    if (!user?.id || seen.has(id)) return
    const next = new Set(seen); next.add(id); setSeen(next)
    try { localStorage.setItem('tsk_seen_rfqs_' + user.id, JSON.stringify([...next].slice(-500))) } catch {}
  }

  async function load(): Promise<void> {
    setLoadFailed(false)
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { window.location.href = '/login'; return }
      setUser(session.user)
      // Back on this page within the tab: show the last data at once, refresh below.
      const cacheKey = 'sup_' + session.user.id
      const snap = readPageCache(cacheKey)
      if (snap) {
        setProfile(snap.p); setIsMember(!!snap.isMember); setCrRequired(!!snap.crRequired); setCrWarn(snap.crWarn === true); setCrLeft(typeof snap.crLeft === 'number' ? snap.crLeft : null); setSmallRfqs(snap.smallRfqs || []); setLaunchUntil(snap.launchUntil ?? null); setPricesCount(snap.pricesCount ?? 0)
        setMyOffers(snap.offers || []); setHasSectors(snap.hasSectors !== false); setHasSpecialties(snap.hasSpecialties !== false)
        if (Array.isArray(snap.savedNames)) setSavedNames(new Set(snap.savedNames))
        if (Array.isArray(snap.specs)) setMySpecList(snap.specs)
        if (Array.isArray(snap.sectors)) setMySectorList(snap.sectors)
        setBranchCount(Number(snap.branchCount) || 0)
        setOpenRfqs(snap.openRfqs || []); setLoading(false)
      }
      // A team member works on behalf of their company: everything below reads the company.
      // The company id barely ever changes, so a cached one lets the rest start right away; it is
      // still verified below and the page reloads itself if it changed.
      const actPromise = Promise.resolve(supabase.rpc('acting_uid')).then((x: any) => (x?.data as string) || session.user.id).catch(() => session.user.id)
      const actId: string = snap?.actId || await actPromise
      setIsMember(actId !== session.user.id)
      setActingId(actId)
      // a company with team members: names for «أرسله …» (fails quietly for an independent seller)
      Promise.resolve(supabase.rpc('list_company_team')).then(({ data }: any) => {
        const members = (data?.ok && Array.isArray(data.members)) ? data.members : []
        if (!members.length) return
        const names: Record<string, string> = {}
        for (const m of members) names[m.user_id] = m.name || ''
        setTeam({ me: session.user.id, company: actId, names })
      }).catch(() => {})
      // round-5 UX-007: the pricing gate (reads the company for a team member through acting_uid)
      const gatePromise: Promise<{ req: boolean; warn: boolean; left: number | null }> = Promise.resolve(supabase.rpc('my_pricing_gate')).then(
        (r: any) => ({ req: r?.data?.cr_required === true, warn: r?.data?.cr_missing === true && r?.data?.enforce !== true,
                       left: typeof r?.data?.pre_cr_left === 'number' ? r.data.pre_cr_left : null }),
        () => ({ req: false, warn: false, left: null }))
      // Speed: the database is far from our users (~1 s a request), so everything that only needs
      // the company id goes out at once instead of one after another (was 11 sequential requests).
      const [
        { data: p, error: pErr }, { data: cfg }, { data: sectorRows, error: secErr }, { data: specRows, error: specErr },
        { data: myBranches }, { data: dismissals }, { data: offersRaw, error: offersErr }, { data: lpRows, count: lpCount },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', actId).single(),
        supabase.from('app_config').select('launch_free_until').maybeSingle(),
        supabase.from('profile_sectors').select('sector').eq('profile_id', actId),
        supabase.from('profile_specialties').select('specialty').eq('profile_id', actId),
        supabase.from('branches').select('region').eq('supplier_id', actId),
        supabase.from('rfq_dismissals').select('rfq_id').eq('supplier_id', actId),
        supabase.from('offers').select('*, rfq:rfqs(product_name, sector, sub_category, quantity, unit, region, status, ref_no, items, created_at)').eq('supplier_id', actId).order('created_at', { ascending: false }).limit(200),
        supabase.from('live_prices').select('product_name, unit, region', { count: 'exact' }).eq('supplier_id', actId).limit(1000),
      ])
      // a failed read must not look like «no requests / no offers»: keep what is shown and say so
      if (pErr || secErr || specErr || offersErr) throw (pErr || secErr || specErr || offersErr)
      // a multi-item request awarded per item: the deal is only the awarded items, not the whole
      // offer (same as /supplier/deals) — revenue, monthly sales, average deal and the offer cards
      const accIds = (offersRaw || []).filter((o: any) => o.status === 'accepted').map((o: any) => o.id)
      const awarded: Record<string, number> = {}
      if (accIds.length) {
        const { data: aw } = await supabase.from('rfq_item_awards').select('offer_id, total').in('offer_id', accIds)
        for (const a of aw || []) awarded[a.offer_id] = (awarded[a.offer_id] || 0) + (Number(a.total) || 0)
      }
      // round-5 UX-051: one deal amount everywhere (awarded materials + confirmed extra charges, on the seller's VAT basis)
      const offers = (offersRaw || []).map((o: any) => o.status === 'accepted' ? { ...o, deal_total: dealTotal(o, awarded[o.id] ?? null) } : o)
      const gate = await gatePromise
      const crReq = gate.req
      setCrRequired(crReq)
      setCrWarn(gate.warn)
      setCrLeft(gate.left)
      if (p && sellerKindOf(p.provider_type) === 'independent') {
        Promise.resolve(supabase.rpc('my_agent_deal_cap')).then(({ data }: any) => { const row = Array.isArray(data) ? data[0] : data; if (row) setAgentCap({ cap: row.cap, deals: row.deals }) }, () => {})
      }
      setProfile(p)
      if (p) rememberSellerKind(sellerKindOf(p.provider_type))
      setLaunchUntil(cfg?.launch_free_until || null)
      setMyOffers(offers)
      setPricesCount(lpCount ?? 0)
      // round-4 UX-065: the same rule as the pricing page: product OR its category name, with the unit, and the region (or none)
      const savedList: string[] = [...new Set<string>((lpRows || []).filter((r: any) => r.product_name).map((r: any) => `${r.product_name}__${r.unit || ''}__${r.region || ''}`))]
      setSavedNames(new Set(savedList))
      // UX-030: the buyer is waiting for a reply: open «عروضي» first (once per visit)
      // round-2 UX-009: an answered question or a closed discount request no longer counts
      if (!autoTabDone.current) {
        autoTabDone.current = true
        if ((offers || []).some((o: any) => offerNeedsSupplier(o))) setTab('offers')
      }

      // جلب قطاعات المورد المتخصص فيها
      const mySectors = (sectorRows || []).map((r: any) => r.sector)
      setHasSectors(mySectors.length > 0)
      setMySectorList(mySectors)
      setBranchCount((myBranches || []).length)

      // جلب التخصصات الفرعية للمورد
      const mySpecialties = (specRows || []).map((r: any) => r.specialty)
      setHasSpecialties(mySpecialties.length > 0)
      setMySpecList(mySpecialties)

      // فلترة الطلبات حسب تصنيف المورد
      const minVal = p?.min_order_value || 0

      // The feed comes from get_supplier_feed (185): sectors, minimum value, verified-only, supplier
      // type, regions, dismissed and deadline are applied on the server before the limit, and the
      // rows carry no contractor_id (buyer privacy). The checks below stay as a second filter.
      const { data: rfqsRaw, error: feedErr } = await supabase.rpc('get_supplier_feed', {
        p_sectors: mySectors.length > 0 ? mySectors : null,
        p_min_value: 0, // minimum order value removed (owner 2026-11-21)
        p_limit: 150,
      })
      if (feedErr) throw feedErr // never cache a failed feed as «no requests»

      // ✅ مطابقة بند-بند: يظهر الطلب لو يقدر يورّد مادة واحدة على الأقل
      // (قطاعها ضمن قطاعاته + تخصصها ضمن تخصصاته أو بدون تخصص محدد)
      let rfqs = (rfqsRaw || []).map((r: any) => {
        const its = Array.isArray(r.items) && r.items.length ? r.items : [{ sector: r.sector, sub_category: r.sub_category }]
        const myCount = its.filter((it: any) => {
          if (mySectors.length > 0 && !mySectors.includes(it.sector)) return false
          if (mySpecialties.length > 0 && it.sub_category && !mySpecialties.includes(it.sub_category)) return false
          return true
        }).length
        const mine = its.filter((it: any) => (mySectors.length === 0 || mySectors.includes(it.sector)) && (mySpecialties.length === 0 || !it.sub_category || mySpecialties.includes(it.sub_category)))
        const myNames = mine.map((it: any) => it.product_name).filter(Boolean)
        const myLines = mine.filter((it: any) => it.product_name).map((it: any) => ({ product_name: it.product_name, unit: it.unit || '', sector: it.sector || r.sector, sub_category: it.sub_category || null, quantity: Number(it.quantity) || 0 }))
        if (!myLines.length && r.product_name) myLines.push({ product_name: r.product_name, unit: r.unit || '', sector: r.sector, sub_category: r.sub_category || null, quantity: Number(r.quantity) || 0 })
        return { ...r, _myItemCount: myCount, _myNames: myNames, _myLines: myLines } // عدد أصناف هذا المورد فقط (لا الإجمالي)
      }).filter((r: any) => r._myItemCount > 0)

      // ✅ فلترة حسب استهداف المقاول: فئة المورد (شركة معتمدة/محل/مستقل) + الموثّقون فقط
      const myTier = p?.supplier_tier || 'shop'
      const isVerified = p?.verification_status === 'verified'
      // الفروع: المورد يخدم منطقته الرئيسية + كل مناطق فروعه
      const servedRegions = [p?.region, ...(myBranches || []).map((b: any) => b.region)].filter(Boolean)
      rfqs = rfqs.filter((r: any) => {
        // a request the server recorded for me (rfq_recipients, incl. the out-of-range fallback) passed the server rules
        if (r.received) return true
        if (r.verified_only && !isVerified) return false
        if (!tierAllowed(r.target_tiers, myTier)) return false
        if (r.nearby_only && servedRegions.length > 0 && !servedRegions.includes(r.region)) return false
        // المقاول حدّد مناطق معيّنة — أظهر الطلب فقط لو أخدم إحداها
        if (Array.isArray(r.target_regions) && r.target_regions.length > 0 && !r.target_regions.some((reg: any) => servedRegions.includes(reg))) return false
        return true
      })

      // استبعاد الطلبات المتجاهلة + المنتهية مهلتها (ما عاد يقدر يسعّرها)
      const dismissedIds = new Set((dismissals || []).map((d: any) => d.rfq_id))
      const visibleRfqs = (rfqs || []).filter((r: any) => !dismissedIds.has(r.id) && !isExpired(r.expires_at))

      // 301: rows below my minimum order (small) go to «طلبات صغيرة», out of the main list and its counts
      const smallList = visibleRfqs.filter((r: any) => r.small === true)
      const mainList = visibleRfqs.filter((r: any) => r.small !== true)
      setOpenRfqs(mainList)
      setSmallRfqs(smallList)
      // round-8 UX-099: a withdrawn offer kept as a draft on this device and not sent again
      try {
        const w = new Set<string>()
        for (const r of visibleRfqs) if (localStorage.getItem(`tsk_offer_withdrawn_${actId}_${r.id}`) === '1' && localStorage.getItem(`tsk_offer_draft_${actId}_${r.id}`)) w.add(r.id)
        setWithdrawnIds(w)
      } catch {}
      setHiddenRfqs((rfqs || []).filter((r: any) => dismissedIds.has(r.id) && !isExpired(r.expires_at)))

      // إنذار: طلبات تنتهي مهلتها قريباً (خلال 12 ساعة) — حثّ المورد على التسعير
      // round-7 UX-150: only requests I have not priced yet
      const pricedIds = new Set((offers || []).map((o: any) => o.rfq_id))
      const expiringSoon = mainList.filter((r: any) => { if (pricedIds.has(r.id)) return false; const u = deadlineUrgency(r.expires_at); return u === 'soon' || u === 'critical' })
      if (expiringSoon.length > 0 && !snap) {
        // round-8 UX-116: counted Arabic («طلبان»), never «2 طلبات»
        const ne = expiringSoon.length
        toast(L(`${ne} ${ne === 1 ? 'request ends' : 'requests end'} soon, price ${ne === 1 ? 'it' : 'them'} now`, `${ne} ${ne === 1 ? 'درخواست کی' : 'درخواستوں کی'} مہلت جلد ختم ہو رہی ہے، جلدی قیمت دیں`, `${ne === 1 ? 'طلب واحد تنتهي مهلته' : arCount(ne, 'طلب', 'طلبان تنتهي مهلتهما', 'طلبات تنتهي مهلتها', 'طلباً تنتهي مهلتها')} قريباً، فسارِع بالتسعير`), { duration: 7000 })
      }

      setLoading(false)
      if ((await actPromise) !== actId) { writePageCache(cacheKey, null); return load() }
      writePageCache(cacheKey, {
        actId, isMember: actId !== session.user.id, crRequired: crReq, crWarn: gate.warn, crLeft: gate.left, smallRfqs: smallList, p, launchUntil: cfg?.launch_free_until || null, pricesCount: lpCount ?? 0,
        offers: offers || [], hasSectors: mySectors.length > 0, hasSpecialties: mySpecialties.length > 0, openRfqs: mainList, savedNames: savedList,
        specs: mySpecialties, sectors: mySectors, branchCount: (myBranches || []).length,
      })
    } catch (e) {
      console.error('[supplier/dashboard] load failed:', e)
      setLoadFailed(true)
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  // إشعار فوري: لمّا ينزل طلب تسعير جديد والمورد فاتح الصفحة، يوصله تنبيه ويتحدّث
  // إشعار حيّ موثوق: نستمع لإشعارات هذا المورد نفسه (مفلترة بـ user_id) — الترايجر
  // في قاعدة البيانات يفتح إشعاراً لكل مورد مطابق عند وصول طلب جديد.
  useEffect(() => {
    const supabase = createClient()
    let ch: any
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return
      ch = supabase
        .channel(realtimeTopic(`sup-noti-${session.user.id}`))
        .on('postgres_changes', {
          event: 'INSERT', schema: 'public', table: 'notifications',
          filter: `user_id=eq.${session.user.id}`,
        }, (payload: any) => {
          const n = payload.new
          if (n?.type === 'new_rfq') {
            // round-8 UX-117: a neutral toast with a gold border (not a green «success»); UX-137: optional sound + tab flash
            alertNewRequest()
            toast(n.title || (L('New request received', 'نئی قیمت کی درخواست موصول ہوئی', 'وصلك طلب تسعير جديد')), {
              description: n.body || undefined, duration: 15000,
              style: { background: '#FFFFFF', border: '2px solid #D4A543', color: '#071827' },
              action: { label: L('Price now', 'ابھی قیمت دیں', 'سعّر الآن'), onClick: () => { const rid = n.data?.rfq_id || n.rfq_id || (String(n.link || '').match(/rfq\/([0-9a-f-]{36})/) || [])[1]; window.location.href = rid ? `/supplier/dashboard/rfq/${rid}` : '/supplier/dashboard' } },
            })
            load()
          }
          // round-6 UX-141: the buyer chose my offer while the page is open: a gold moment with the way to the deal
          if (n?.type === 'offer_accepted' && String(n.title || '').startsWith('اختار المشتري عرضك')) {
            const rid = n.data?.rfq_id || n.rfq_id || (String(n.data?.url || n.link || '').match(/rfq\/([0-9a-f-]{36})/) || [])[1]
            toast(L('Congratulations, the buyer chose your offer', 'مبارک ہو، خریدار نے آپ کی آفر چن لی', 'تهانينا، اختار المشتري عرضك'), {
              description: n.body || undefined, duration: 20000,
              style: { background: '#FFF8E6', border: '2px solid #D4A543', color: '#071827' },
              action: { label: L('Open the deal', 'سودا کھولیں', 'افتح الصفقة'), onClick: () => { window.location.href = rid ? `/supplier/dashboard/rfq/${rid}#deal` : '/supplier/deals' } },
            })
            load()
          }
        })
        .subscribe()
    })
    return () => { if (ch) supabase.removeChannel(ch) }
  }, [])

  // round-8 UX-137: an optional short tone and a flashing tab title when a new request arrives (off by default, per device)
  const SOUND_KEY = 'tsk_new_rfq_sound'
  const [soundOn, setSoundOn] = useState(false)
  useEffect(() => { try { setSoundOn(localStorage.getItem(SOUND_KEY) === '1') } catch {} }, [])
  const soundRef = useRef(false)
  useEffect(() => { soundRef.current = soundOn }, [soundOn])
  function playTone() {
    try {
      const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext
      if (!AC) return
      const ctx = new AC()
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = 880
      g.gain.setValueAtTime(0.0001, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5)
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.55)
      o.onended = () => { try { ctx.close() } catch {} }
    } catch {}
  }
  function alertNewRequest() {
    if (!soundRef.current) return
    playTone()
    if (typeof document === 'undefined' || !document.hidden) return
    const base = document.title
    const flash = L('New request', 'نئی درخواست', 'طلب جديد')
    let k = 0
    const t = setInterval(() => {
      document.title = k++ % 2 ? base : flash
      if (!document.hidden || k > 40) { clearInterval(t); document.title = base }
    }, 1000)
  }
  function toggleSound() {
    const v = !soundOn
    setSoundOn(v)
    try { localStorage.setItem(SOUND_KEY, v ? '1' : '0') } catch {}
    if (v) playTone() // a sample, and it unlocks audio on this page
  }

  // round-7 UX-044: show a hidden request again (deletes this seller's rfq_dismissals row)
  async function unhideRfq(r: any) {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return
    const actId: string = await Promise.resolve(supabase.rpc('acting_uid')).then((x: any) => (x?.data as string) || session.user.id, () => session.user.id)
    const { error } = await supabase.from('rfq_dismissals').delete().eq('rfq_id', r.id).eq('supplier_id', actId)
    if (error) { toast.error(L('Could not show the request again. Try again.', 'درخواست دوبارہ نہیں دکھائی جا سکی۔ دوبارہ کوشش کریں۔', 'تعذّر إعادة إظهار الطلب، حاول مرة أخرى.')); return }
    setHiddenRfqs(list => list.filter((x: any) => x.id !== r.id))
    if (r.small === true) setSmallRfqs(list => [r, ...list.filter((x: any) => x.id !== r.id)])
    else setOpenRfqs(list => [r, ...list.filter((x: any) => x.id !== r.id)])
    toast.success(L('The request is back in your list.', 'درخواست آپ کی فہرست میں واپس آ گئی۔', 'عاد الطلب إلى قائمتك.'))
  }

  // P1-F: «ليس لدي» hides a request in one tap with its reason: the same rfq_dismissals row the request
  // page writes (handleDismiss there), under the acting company for a team member. The Arabic reason is
  // stored whatever the reader's language, so the reasons can later become rules (study §4).
  async function quickDismiss(r: any, reason: string | null) {
    if (dismissingId) return
    setDismissingId(r.id)
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const actId: string = actingId || await Promise.resolve(supabase.rpc('acting_uid')).then((x: any) => (x?.data as string) || session.user.id, () => session.user.id)
      const { error } = await supabase.from('rfq_dismissals').insert({ rfq_id: r.id, supplier_id: actId, reason })
      // already hidden (unique row) counts as done
      if (error && (error as any).code !== '23505') {
        toast.error(L('Could not hide this request — please try again.', 'یہ درخواست چھپائی نہیں جا سکی، دوبارہ کوشش کریں۔', 'تعذّر إخفاء هذا الطلب، حاول مرة أخرى.'))
        return
      }
      try { localStorage.removeItem(`tsk_offer_draft_${actId}_${r.id}`) } catch {}
      writePageCache('sup_' + session.user.id, null)
      setDismissFor(null)
      setOpenRfqs(list => list.filter((x: any) => x.id !== r.id))
      setSmallRfqs(list => list.filter((x: any) => x.id !== r.id)) // the «طلبات صغيرة» tab too
      setHiddenRfqs(list => [r, ...list.filter((x: any) => x.id !== r.id)])
      toast(L('Request hidden.', 'درخواست چھپا دی گئی۔', 'أُخفي الطلب.'), {
        duration: 6000,
        action: { label: L('Undo', 'واپس', 'تراجع'), onClick: () => { unhideRfq(r) } },
      })
    } catch {
      toast.error(L('Could not hide this request because of the connection — try again.', 'کنکشن کی وجہ سے درخواست چھپائی نہیں جا سکی، دوبارہ کوشش کریں۔', 'تعذّر إخفاء الطلب بسبب الاتصال، حاول مرة أخرى.'))
    } finally {
      setDismissingId(null)
    }
  }

  async function handleSignOut() {
    if (!(await askConfirm(L('Sign out? Unsent drafts saved on this device will be deleted.', 'لاگ آؤٹ کریں؟ اس ڈیوائس پر محفوظ نہ بھیجے گئے مسودے حذف ہو جائیں گے۔', 'تسجيل الخروج؟ ستُحذف المسودات غير المرسلة المحفوظة على هذا الجهاز.'), { okLabel: L('Sign out', 'لاگ آؤٹ', 'تسجيل الخروج'), cancelLabel: L('Go back', 'واپس', 'تراجع') }))) return
    const supabase = createClient()
    clearAllLocalDrafts()
    await supabase.auth.signOut()
    window.location.href = '/login'
  }

  useEffect(() => {
    if (typeof document === 'undefined') return
    const ids = new Set(myOffers.map((o: any) => o.rfq_id))
    const n = openRfqs.filter((r: any) => !ids.has(r.id) && !seen.has(r.id)).length
    const base = document.title.replace(/^\(\d+\)\s*/, '')
    document.title = n > 0 ? `(${n}) ${base}` : base
  }, [openRfqs, myOffers, seen])

  if (loading) return <PageLoader />

  const FWD = dir === 'rtl' ? '←' : '→'
  // round-7 UX-036: requests are never routed by the VAT number; say what it really changes
  const vatWhyText = L(
    'Most requests from companies and contractors require a VAT invoice, and in them the offers that do not come with a VAT invoice are shown in a separate collapsed section. If your business is registered for VAT, add your VAT number; once our team verifies it, your offers carry the badge «Issues a VAT invoice».',
    'کمپنیوں اور ٹھیکیداروں کی زیادہ تر درخواستوں میں VAT انوائس شرط ہوتی ہے، اور ان میں VAT انوائس جاری نہ کرنے والی آفرز ایک الگ بند حصے میں دکھائی جاتی ہیں۔ اگر آپ کا ادارہ VAT میں رجسٹرڈ ہے تو اپنا VAT نمبر شامل کریں؛ ہماری ٹیم کی تصدیق کے بعد آپ کی آفرز پر «VAT انوائس جاری کرتا ہے» کا نشان ظاہر ہوگا۔',
    'أغلب طلبات الشركات والمقاولين تشترط فاتورة ضريبية، وتُعرض فيها العروض التي لا تُصدر فاتورة ضريبية في قسم منفصل مطويّ. إن كانت منشأتك مسجّلة في ضريبة القيمة المضافة فأضف رقمك الضريبي، وبعد أن يتحقق فريقنا منه تظهر على عروضك شارة «يُصدر فاتورة ضريبية».')
  const staleMsg = L('Could not refresh; this is the last saved copy.', 'تازہ نہیں ہو سکا؛ یہ آخری محفوظ نسخہ ہے۔', 'تعذّر التحديث، والمعروض آخر نسخة محفوظة.')
  const offeredRfqIds = new Set(myOffers.map((o: any) => o.rfq_id)) // RFQs the supplier already bid on
  const offerByRfq: Record<string, any> = {}
  for (const o of myOffers) offerByRfq[o.rfq_id] = o
  // «أرسلتَه أنت» / «أرسله أحمد» / «أرسله مالك الحساب» — only for a company that has team members
  const sentBy = (o: any): string => {
    if (!team || !o?.submitted_by) return ''
    if (o.submitted_by === team.me) return L('Sent by you', 'آپ نے بھیجی', 'أرسلتَه أنت')
    if (o.submitted_by === team.company) return L('Sent by the account owner', 'اکاؤنٹ کے مالک نے بھیجی', 'أرسله مالك الحساب')
    const n = team.names[o.submitted_by]
    return n ? L(`Sent by ${n}`, `${n} نے بھیجی`, `أرسله ${n}`) : ''
  }
  // round-2 UX-010: the outcome reads the request too: a cancelled or expired request is not a loss
  // round-7 UX-056: a deal the admin closed is 'closed', never a win, a sale or part of the win rate
  const outcomeOf = (o: any) => offerOutcome(o.status, o.rfq?.status, o.deal_closed_at)
  const isWon = (o: any) => outcomeOf(o) === 'won'
  const accepted = myOffers.filter(isWon).length
  const pending = myOffers.filter((o: any) => outcomeOf(o) === 'pending').length
  const lostCount = myOffers.filter((o: any) => outcomeOf(o) === 'lost').length
  // round-5 UX-051: dealTotal (awarded items + confirmed extras), the same amount as the deal page and the deals list
  const amountOf = (o: any): number => (o?.status === 'accepted' ? Number(o.deal_total ?? dealTotal(o)) || 0 : offerComparable(o))
  const totalRevenue = myOffers.filter(isWon).reduce((s: any, o: any) => s + amountOf(o), 0) // UX-029: one basis (what the buyer pays)

  // Requests still waiting for this supplier's price: shown first, the unopened ones glow.
  const toPrice = openRfqs.filter((r: any) => !offeredRfqIds.has(r.id))
  const isFresh = (r: any) => !offeredRfqIds.has(r.id) && !seen.has(r.id)
  const freshCount = openRfqs.filter(isFresh).length
  const sortedOpen = [...openRfqs].sort((a: any, b: any) =>
    (Number(isFresh(b)) - Number(isFresh(a))) || (Number(!offeredRfqIds.has(b.id)) - Number(!offeredRfqIds.has(a.id))) ||
    (new Date(b.created_at).getTime() - new Date(a.created_at).getTime()))
  // Sales over the last 6 months (accepted offers, by acceptance month) for the chart.
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i)); return { y: d.getFullYear(), m: d.getMonth(), sales: 0, deals: 0 } })
  for (const o of myOffers) {
    if (!isWon(o)) continue
    const d = new Date(o.accepted_at || o.updated_at || o.created_at)
    const b = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth())
    if (b) { b.sales += amountOf(o); b.deals += 1 }
  }
  const avgDeal = accepted ? Math.round(totalRevenue / accepted) : 0

  // A material the buyer typed by hand (not in the catalog) is shown in the supplier's language
  // (AutoTr, no toggle: the card is a link); catalog names already come translated.
  const cardTitle = (rfq: any): ReactNode => {
    const names: string[] = Array.isArray(rfq._myNames) ? rfq._myNames : []
    if (names.length < 2) {
      const s = rfqDisplayName({ ...rfq, title: null }, locale, rfq._myItemCount)
      const single = names[0] || (!(Array.isArray(rfq.items) && rfq.items.length > 1) ? rfq.product_name : '')
      const label = single ? getProductLabel(single, locale) : ''
      return label && s.endsWith(label) ? <>{s.slice(0, s.length - label.length)}<AutoTr text={label} locale={locale} noToggle /></> : s
    }
    const two = names.slice(0, 2).map((n: string, i: number) => <span key={i}>{i ? L(', ', '، ', '، ') : ''}<AutoTr text={getProductLabel(n, locale)} locale={locale} noToggle /></span>)
    const more = names.length - 2
    return more > 0 ? <>{two} {L(`and ${more} more`, `اور ${more} مزید`, `و${arCount(more, 'مادة أخرى', 'مادتان أخريان', 'مواد أخرى', 'مادة أخرى')}`)}</> : <>{two}</>
  }
  const needsMe = (o: any) => offerNeedsSupplier(o)
  const offerStatusLabel = (o: any) => outcomeLabel(outcomeOf(o), locale)
  // UX-108: the browse section (10 sections) instead of the old engineering sector names
  // owner 2026-11-27: never the sector name; the sub-category is detected from the product name when missing
  const sectionName = (sector: string, sub?: string | null, product?: string | null): string => itemSectionLabel(sector, sub || null, product || null, locale)
  const rfqSection = (rfq: any): string => {
    const its: any[] = Array.isArray(rfq?.items) && rfq.items.length ? rfq.items : []
    for (const it of its) { const n = sectionName(it?.sector || rfq?.sector, it?.sub_category, it?.product_name); if (n) return n }
    return sectionName(rfq?.sector, rfq?.sub_category, rfq?.product_name)
  }
  // round-4 UX-188: an estimated value from the market index, when known
  // round-6 UX-014: summed from what buyers pay (no VAT added on top); UX-111: how many of my materials it covers
  const estimateInfo = (rfq: any): { sum: number; known: number; of: number } => {
    const lines: any[] = Array.isArray(rfq._myLines) ? rfq._myLines : []
    let sum = 0, known = 0
    for (const l of lines) { const m = market[`${l.product_name}__${l.unit || ''}`]; if (m && l.quantity > 0) { sum += m * l.quantity; known++ } }
    return { sum: Math.round(sum), known, of: lines.length }
  }
  const estimateOf = (rfq: any): number => estimateInfo(rfq).sum
  // round-5 UX-215: distance from my map pin to the request's city centre, rounded to 5 km (no pin or no city = none)
  const kmTo = (rfq: any): number | null => {
    const lat = Number(profile?.latitude), lng = Number(profile?.longitude)
    if (!rfq?.city || !lat || !lng) return null
    const c = SA_CITY_COORDS.find(x => x.city === rfq.city)
    if (!c) return null
    const d = distanceKm(lat, lng, c.lat, c.lng)
    return Math.max(5, Math.round(d / 5) * 5)
  }
  const shownOffers = myOffers.filter((o: any) => {
    const k = outcomeOf(o)
    if (offerFilter === 'pending') return k === 'pending'
    if (offerFilter === 'won') return k === 'won'
    if (offerFilter === 'lost') return k === 'lost' || k === 'cancelled' || k === 'expired' || k === 'closed'
    if (offerFilter === 'reply') return needsMe(o)
    return true
  })

  const companyName = locale === 'en' && profile?.company_name_en ? profile.company_name_en : profile?.company_name_ar

  // ── Home redesign (owner 2026-11-27: «الصفحة فاضية»): everything below reads the data loaded above ──
  const isIndep = sellerKindOf(profile?.provider_type) === 'independent'
  // round-8 UX-041: a pricing agent «prices» materials, he does not «sell» them
  const sellWord = isIndep ? L('What you price', 'آپ کیا قیمت دیتے ہیں', 'ما تسعّره') : L('What you sell', 'آپ کیا بیچتے ہیں', 'ما تبيعه')
  const editSellWord = isIndep ? L('Edit what you price', 'قیمت والی اشیاء میں ترمیم کریں', 'عدّل ما تسعّره') : L('Edit what you sell', 'فروخت کی اشیاء میں ترمیم کریں', 'عدّل ما تبيعه')
  // deals waiting on the seller (deliver, confirm a payment, answer a problem): the same rule as /supplier/deals
  const dealsNeedingMe = myOffers.filter((o: any) => o.status === 'accepted' && supplierDealNeedsMe({ ...o, invoice_url: o.invoice_url ?? o.supplier_invoice_url ?? null })).length
  const replyCount = myOffers.filter(needsMe).length
  // round-4 UX-068: the VAT wording follows the accepted offers themselves
  const wonList = myOffers.filter(isWon)
  const nRegWon = wonList.filter((o: any) => o.vat_status === 'not_registered').length
  const vatTag = wonList.length && nRegWon === wonList.length ? L('(final prices)', '(حتمی قیمتیں)', '(أسعار نهائية)') : nRegWon > 0 ? L('(what the buyer pays)', '(جو خریدار ادا کرتا ہے)', '(ما يدفعه المشتري)') : L('(incl. VAT)', '(VAT سمیت)', '(شاملة الضريبة)')
  const thisMonth = months[months.length - 1]
  // what he sells, by browse section (older rows with sectors only mean every list of those sectors)
  const effSpecs = legacySpecialties(mySectorList, mySpecList)
  const effSet = new Set(effSpecs)
  const sellSections = sectionsOfSpecialties(effSpecs).map((k: BrowseSection) => {
    const keys = sectionKeys(k)
    return { key: k, name: browseSectionName(k, locale), picked: keys.filter((x: string) => effSet.has(x)).length, of: keys.length }
  })
  const sectionIconSrc = (k: string) => `/images/section-icons/${k}.webp`
  // a section photo for the empty state (there is no electrical photo; lighting stands in for it)
  const sectionPhotoSrc = (k: string) => `/images/sections/${k === 'electrical' ? 'lighting' : k}.webp`
  // a request line's browse section key, for the medallion on the card (never the engineering sector)
  const SECTOR_ONLY: Record<string, BrowseSection> = { civil: 'building', electrical: 'electrical', equipment: 'machinery' }
  const lineSectionKey = (sector: string | null | undefined, sub: string | null | undefined, product: string | null | undefined): BrowseSection | null => {
    let key = sub || null
    const subs: any = sector ? (SUB_CATEGORIES as any)[sector] : null
    if (!key && product && subs) key = detectSubCategory(product, sector as any)
    const sec = key ? sectionOfSub(key, subs?.[key]?.group || null) : null
    return sec || (sector ? SECTOR_ONLY[sector] || null : null)
  }
  const rfqSectionKey = (rfq: any): BrowseSection | null => {
    const lines: any[] = Array.isArray(rfq?._myLines) && rfq._myLines.length ? rfq._myLines : Array.isArray(rfq?.items) ? rfq.items : []
    for (const l of lines) { const k = lineSectionKey(l?.sector || rfq?.sector, l?.sub_category, l?.product_name); if (k) return k }
    return lineSectionKey(rfq?.sector, rfq?.sub_category, rfq?.product_name)
  }
  // set-up checklist (owner only): the required steps first, the optional ones say so
  const kindCompany = !!profile && !isIndep
  const setupSteps: { key: string; ok: boolean; required: boolean; label: string; href: string }[] = !profile || isMember ? [] : [
    // #14: the same location rule as the wizard (sellerLocationDone): a pricing agent needs the city only, a shop
    // or company also needs where it is (the map pin, or a district / national address saved before the pin)
    { key: 'loc', required: true, ok: sellerLocationDone(profile), href: profile.region ? '/location' : '/onboarding',
      label: isIndep || !(profile.region && profile.city)
        ? L('Set your city', 'اپنا شہر مقرر کریں', 'حدّد مدينتك')
        : L('Pin your shop on the map', 'نقشے پر اپنی دکان کا مقام لگائیں', 'حدّد موقع محلك على الخريطة') },
    { key: 'sell', required: true, ok: hasSpecialties || hasSectors, href: '/supplier/specialties',
      label: isIndep ? L('Choose what you price', 'منتخب کریں آپ کیا قیمت دیتے ہیں', 'اختر ما تسعّره') : L('Choose what you sell', 'منتخب کریں آپ کیا بیچتے ہیں', 'اختر ما تبيعه') },
    // round-4: for a company or shop the commercial registration is REQUIRED to price (my_pricing_gate)
    ...(kindCompany ? [{ key: 'cr', required: crRequired, ok: !crRequired && (!!(profile.commercial_registration || '').trim() || profile.verification_status === 'verified'), href: '/settings?tab=docs',
      label: crRequired ? L('Add the commercial registration (required to price)', 'تجارتی رجسٹریشن شامل کریں (قیمت دینے کے لیے ضروری)', 'أضف السجل التجاري (مطلوب للتسعير)') : crWarn ? L('Add the commercial registration (soon required to price)', 'تجارتی رجسٹریشن شامل کریں (جلد قیمت دینے کے لیے ضروری)', 'أضف السجل التجاري (سيُطلب للتسعير قريباً)') : L('Add the commercial registration for the «Verified» badge', '«تصدیق شدہ» نشان کے لیے تجارتی رجسٹریشن شامل کریں', 'أضف السجل التجاري لتحصل على شارة «موثّق»') }] : []),
    // owner 2026-11-25: the VAT number is asked, never imposed
    ...(kindCompany ? [{ key: 'vat', required: false, ok: !!profile.vat_number || vatNotReg, href: '/settings?tab=profile#set-vat',
      label: L('VAT number (optional)', 'VAT نمبر (اختیاری)', 'الرقم الضريبي (اختياري)') }] : []),
    ...(PRICES_NUDGE ? [{ key: 'prices', required: false, ok: Number(pricesCount) > 0, href: '/supplier/prices',
      label: L('Save your prices (fills offers in one tap)', 'اپنی قیمتیں محفوظ کریں (ایک ٹچ میں آفر)', 'احفظ أسعارك (تملأ العرض بلمسة)') }] : []),
    ...(kindCompany && profile.provider_type !== 'retail_shop' ? [{ key: 'branches', required: false, ok: branchCount > 0, href: '/supplier/branches',
      label: L('Add your branches (optional)', 'اپنی شاخیں شامل کریں (اختیاری)', 'أضف فروعك (اختياري)') }] : []),
  ]
  const requiredMissing = setupSteps.filter(s => s.required && !s.ok)
  // round-7 UX-150: «تنتهي قريباً» = not priced by me yet, the nearest deadline first (next-step card + filter)
  const expiringList = openRfqs
    .filter((r: any) => { if (offeredRfqIds.has(r.id)) return false; const u = deadlineUrgency(r.expires_at); return u === 'soon' || u === 'critical' })
    .sort((a: any, b: any) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime())
  // an e-mail or a mobile is confirmed (one of the ways can_submit_quote lets a seller price)
  const contactOk = !!(user?.email_confirmed_at || user?.phone_confirmed_at)
  const ArrowFwd = dir === 'rtl' ? ArrowLeft : ArrowRight
  const scrollToList = () => document.getElementById('sup-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  // P2-D: pause (an ISO date / 'infinity') or resume (null) from the hero
  const setPause = async (until: string | null) => {
    if (pauseBusy) return
    setPauseBusy(true)
    try {
      const next = await saveSellerSettings({ paused_until: until })
      setSellSettings(next); setPauseMenu(false)
      toast.success(until
        ? L('Paused. Requests you already received stay open to price.', 'روک دیا گیا۔ پہلے سے موصول درخواستوں کی قیمت اب بھی دی جا سکتی ہے۔', 'أُوقف الاستقبال. الطلبات التي وصلتك تبقى متاحة للتسعير.')
        : L('Receiving requests again.', 'دوبارہ درخواستیں وصول ہو رہی ہیں۔', 'عاد استقبال الطلبات.'))
    } catch (e: any) {
      toast.error(e?.hint === 'OWNER_ONLY'
        ? L('Only the account owner changes the selling settings.', 'فروخت کی ترتیبات صرف اکاؤنٹ کا مالک بدلتا ہے۔', 'يعدّل صاحب الحساب إعدادات البيع.')
        : friendlyError(e?.message, L('Could not save. Try again.', 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر الحفظ، حاول مرة أخرى.'), locale))
    } finally { setPauseBusy(false) }
  }
  const goRequests = () => { setTab('rfqs'); setRfqFilter('toprice'); scrollToList() }
  const goOffers = (f: 'all' | 'pending' | 'won' | 'lost' | 'reply') => { setTab('offers'); setOfferFilter(f); scrollToList() }

  const nav = getNav('supplier', locale, '/supplier/dashboard')
  if (toPrice.length > 0) nav[0] = { ...nav[0], badge: toPrice.length } // UX-119: requests still waiting for my price

  return (
    <AppShell
      title={L('Supplier Dashboard', 'سپلائر ڈیش بورڈ', 'لوحة المورّد')}
      company={companyName}
      companyMeta={tierLabel(profile?.supplier_tier, locale, false)}
      companyVerified={profile?.verification_status === 'verified'}
      userId={user?.id}
      nav={nav}
      onSignOut={handleSignOut}
      dir={dir}
    >
      <div className="max-w-4xl mx-auto">
        {welcome && (
          <div role="status" className="mb-5 flex items-start justify-between gap-3 rounded-2xl p-4 border border-emerald-200 bg-emerald-50 text-emerald-900 animate-fade-in">
            {/* round-8 UX-136: say what the setup achieved: how many open requests match now */}
            <span className="font-bold"><Glyph e="✅" /> {toPrice.length > 0
              ? L(`Your profile is complete. Your choices now match ${toPrice.length} open request${toPrice.length === 1 ? '' : 's'}; start pricing below.`, `آپ کی پروفائل مکمل ہو گئی۔ آپ کے انتخاب اب ${toPrice.length} کھلی درخواستوں سے مماثل ہیں، نیچے قیمت دینا شروع کریں۔`, `اكتمل ملفك. تطابق اختياراتك الآن ${arCount(toPrice.length, 'طلباً مفتوحاً واحداً', 'طلبين مفتوحين', 'طلبات مفتوحة', 'طلباً مفتوحاً')}، ابدأ بتسعيرها أدناه.`)
              : L('Your profile is complete. We will alert you as soon as a request matching what you sell arrives.', 'آپ کی پروفائل مکمل ہو گئی۔ آپ کی فروخت سے مماثل درخواست آتے ہی ہم آپ کو بتائیں گے۔', 'اكتمل ملفك. سننبّهك فور وصول طلب يطابق ما تبيعه.')}</span>
            <button type="button" onClick={() => setWelcome(false)} className="w-11 h-11 -m-2 grid place-items-center shrink-0 text-emerald-700" aria-label={L('Close', 'بند کریں', 'إغلاق')}><X className="w-4 h-4" aria-hidden /></button>
          </div>
        )}
        {joined && (
          <div role="status" className="mb-5 flex items-start justify-between gap-3 rounded-2xl p-4 border border-emerald-200 bg-emerald-50 text-emerald-900 animate-fade-in">
            <span className="leading-relaxed"><b>{L(`You joined the team of ${companyName || 'the company'}.`, `آپ ${companyName || 'کمپنی'} کی ٹیم میں شامل ہو گئے۔`, `انضممت إلى فريق ${companyName || 'الشركة'}.`)}</b> {L('Price the requests below in the company name; the account owner manages the deals and the conversations with buyers.', 'نیچے دی گئی درخواستوں کی قیمت کمپنی کے نام سے دیں؛ سودے اور خریداروں سے بات چیت اکاؤنٹ کا مالک سنبھالتا ہے۔', 'سعّر الطلبات أدناه باسم الشركة، ويدير صاحب الحساب الصفقات والمحادثات مع المشترين.')}</span>
            <button type="button" onClick={() => setJoined(false)} className="w-11 h-11 -m-2 grid place-items-center shrink-0 text-emerald-700" aria-label={L('Close', 'بند کریں', 'إغلاق')}><X className="w-4 h-4" aria-hidden /></button>
          </div>
        )}
        {supPhase && !phaseHidden && (
          <div role="status" className="mb-4 rounded-2xl p-4 sm:p-5 border border-[#D4A543]/50 bg-[#D4A543]/10 text-[#071827]">
            <div className="flex items-start justify-between gap-3">
              <div className="leading-relaxed">
                <p className="font-extrabold">{L('Welcome to Taseerak: supplier registration phase', 'تسعیرک میں خوش آمدید: سپلائرز کی رجسٹریشن کا مرحلہ', 'أهلاً بك في تسعيرك: مرحلة تسجيل الموردين')}</p>
                <p className="mt-1 text-sm">{L(
                  'You are a founding supplier. We are registering suppliers in every specialty ahead of the public launch, coming soon. Price requests start reaching you when the platform opens to buyers, and we will tell you the date. Until then, complete your profile (what you sell, where you deliver, and a verified mobile for WhatsApp alerts) so you are ready from day one.',
                  'آپ بانی سپلائر ہیں۔ ہم عوامی لانچ سے پہلے، جو جلد ہو گا، ہر شعبے کے سپلائرز رجسٹر کر رہے ہیں۔ قیمت کی درخواستیں پلیٹ فارم خریداروں کے لیے کھلنے پر آپ تک پہنچنا شروع ہوں گی، اور ہم آپ کو تاریخ بتائیں گے۔ تب تک اپنی پروفائل مکمل کریں (آپ کیا بیچتے ہیں، کہاں ڈیلیور کرتے ہیں، اور واٹس ایپ الرٹس کے لیے تصدیق شدہ موبائل) تاکہ پہلے دن سے تیار رہیں۔',
                  'أنت من الموردين المؤسسين. نحن الآن في مرحلة تسجيل الموردين في مختلف التخصصات استعداداً للإطلاق العام قريباً. تبدأ طلبات التسعير بالوصول إليك عند افتتاح المنصة للمشترين، وسنبلغك بموعده. حتى ذلك الحين أكمل ملفك (ما تبيعه، ومنطقة التوصيل، وتوثيق جوالك لتصلك التنبيهات عبر واتساب) لتكون جاهزاً من أول يوم.')}</p>
              </div>
              <button type="button" onClick={() => { setPhaseHidden(true); try { localStorage.setItem('tsk_sup_phase_seen', '1') } catch {} }}
                className="w-11 h-11 -m-2 grid place-items-center shrink-0 text-[#9D7425]" aria-label={L('Close', 'بند کریں', 'إغلاق')}><X className="w-4 h-4" aria-hidden /></button>
            </div>
          </div>
        )}
        {/* ── Hero (owner 2026-11-27): greeting, one status line, the one next action ── */}
        {(() => {
          const needsProfile = !isMember && !!profile && (requiredMissing.some(s => s.key === 'sell') || !(profile.region && profile.city))
          const n = toPrice.length
          const status = needsProfile
            ? (isIndep
              ? L('Complete your profile so buyers’ requests that match what you price reach you.', 'اپنی پروفائل مکمل کریں تاکہ آپ کی قیمت والی اشیاء سے مماثل درخواستیں آپ تک پہنچیں۔', 'أكمل ملفك لتصلك طلبات المشترين المطابقة لما تسعّره.')
              : L('Complete your profile so buyers’ requests that match what you sell reach you.', 'اپنی پروفائل مکمل کریں تاکہ آپ کی فروخت سے مماثل درخواستیں آپ تک پہنچیں۔', 'أكمل ملفك لتصلك طلبات المشترين المطابقة لما تبيعه.'))
            : n === 0 && isPaused(sellSettings)
              ? L('Receiving new requests is paused; resume it whenever you are ready.', 'نئی درخواستیں وصول کرنا رکا ہوا ہے؛ جب تیار ہوں دوبارہ شروع کریں۔', 'استقبال الطلبات الجديدة متوقف، وأعد تشغيله متى شئت.')
            : n > 0
              ? L(`You have ${n} new request${n === 1 ? '' : 's'} waiting for your price`, `${n} نئی درخواستیں آپ کی قیمت کی منتظر ہیں`, `لديك ${arCount(n, 'طلب واحد جديد ينتظر', 'طلبان جديدان ينتظران', 'طلبات جديدة تنتظر', 'طلباً جديداً ينتظر')} تسعيرك`)
              : openRfqs.length > 0
                ? L('You have priced every open request; we will alert you as soon as a new one arrives.', 'آپ نے ہر کھلی درخواست کی قیمت دے دی؛ نئی درخواست آتے ہی ہم آپ کو بتائیں گے۔', 'سعّرتَ كل الطلبات المفتوحة، وسنُعلمك فور وصول طلب جديد.')
                : isIndep
                  ? L('No new requests right now; we will alert you as soon as a request matching what you price arrives.', 'ابھی کوئی نئی درخواست نہیں؛ آپ کی قیمت والی اشیاء سے مماثل درخواست آتے ہی ہم آپ کو بتائیں گے۔', 'لا طلبات جديدة الآن، وسنُعلمك فور وصول طلب يطابق ما تسعّره.')
                  : L('No new requests right now; we will alert you as soon as a request matching what you sell arrives.', 'ابھی کوئی نئی درخواست نہیں؛ آپ کی فروخت سے مماثل درخواست آتے ہی ہم آپ کو بتائیں گے۔', 'لا طلبات جديدة الآن، وسنُعلمك فور وصول طلب يطابق ما تبيعه.')
          const gold = 'inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl text-sm font-extrabold text-[#071827] shadow-sm hover:brightness-105 transition'
          const ghost = 'inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-bold text-white border border-white/35 hover:bg-white/10 transition'
          const goldBg = { background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }
          const cluster: string[] = sellSections.length ? sellSections.slice(0, 4).map(s => s.key) : ['building', 'finishing', 'electrical', 'plumbing']
          return (
            <section className={`relative overflow-hidden mb-4 rounded-3xl p-5 sm:p-7 text-white animate-fade-in ${freshCount ? 'tsk-glow' : ''}`}
              style={{ background: 'linear-gradient(125deg,#071827 0%,#0B2438 55%,#102E45 100%)', border: '1px solid rgba(212,165,67,.35)' }}>
              <div aria-hidden className="pointer-events-none absolute -top-28 -end-24 w-80 h-80 rounded-full opacity-20" style={{ background: 'radial-gradient(circle,#F5C55B 0%,transparent 65%)' }} />
              <div aria-hidden className="pointer-events-none absolute bottom-0 inset-x-0 h-px" style={{ background: 'linear-gradient(90deg,transparent,#D4A543,transparent)' }} />
              <div className="relative flex items-center justify-between gap-6">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap text-[12.5px] font-semibold text-[#F5C55B]">
                    <span>{tierLabel(profile?.supplier_tier, locale, false)}</span>
                    {profile?.verification_status === 'verified' && <span className="inline-flex items-center gap-1 text-white/85"><ShieldCheck className="w-3.5 h-3.5 text-[#F5C55B]" aria-hidden />{L('Verified', 'تصدیق شدہ', 'موثّق')}</span>}
                    {/* round-4 UX-087: the rating buyers gave this seller */}
                    {Number(profile?.rating_count) > 0 && (
                      <span className="inline-flex items-center gap-1 text-white/85"><Star className="w-3.5 h-3.5 shrink-0" style={{ color: '#F5C55B', fill: '#F5C55B' }} aria-hidden />
                        {L(`${Number(profile.rating_avg || 0).toFixed(1)} of 5 (${profile.rating_count} rating${Number(profile.rating_count) === 1 ? '' : 's'})`, `5 میں سے ${Number(profile.rating_avg || 0).toFixed(1)} (${profile.rating_count} ریٹنگ)`, `${Number(profile.rating_avg || 0).toFixed(1)} من 5 (${arCount(Number(profile.rating_count), 'تقييم واحد', 'تقييمان', 'تقييمات', 'تقييماً')})`)}</span>
                    )}
                  </div>
                  <h1 className="mt-1.5 text-xl sm:text-[1.7rem] font-extrabold leading-snug flex items-center gap-2 flex-wrap">
                    <span className="min-w-0 break-words">{t.welcome}{L(', ', '، ', '، ')}{companyName || profile?.full_name || L('Supplier', 'سپلائر', 'مورّد')}</span> <Glyph e="👋" />
                  </h1>
                  <p className="mt-2 text-sm sm:text-[15px] text-white/90 leading-relaxed font-semibold">{status}</p>
                  {!needsProfile && n > 0 && (
                    <p className="mt-1 text-[13px] text-white/70">{freshCount
                      ? L(`${freshCount} new — price early to stand out`, `${freshCount} نئی — جلد قیمت دیں`, `منها ${freshCount === 1 ? 'طلب جديد لم تفتحه' : `${arCount(freshCount, 'طلب', 'طلبان', 'طلبات', 'طلباً')} جديدة لم تفتحها`}، والتسعير المبكر يرفع فرصتك`)
                      : L('Price early to raise your chances', 'جلد قیمت دیں', 'التسعير المبكر يرفع فرصتك')}</p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {!isMember && requiredMissing.length > 0
                      ? <Link href={requiredMissing[0].href} className={gold} style={goldBg}>{L('Complete your profile', 'اپنی پروفائل مکمل کریں', 'أكمل ملفك')} <ArrowFwd className="w-4 h-4" aria-hidden /></Link>
                      : n > 0
                        ? <button type="button" onClick={goRequests} className={gold} style={goldBg}>{L('Price the new requests', 'نئی درخواستوں کی قیمت دیں', 'سعّر الطلبات الجديدة')} <ArrowFwd className="w-4 h-4" aria-hidden /></button>
                        : !isMember
                          ? (PRICES_NUDGE && Number(pricesCount) === 0
                            ? <Link href="/supplier/prices" className={gold} style={goldBg}>{L('Add your saved prices', 'اپنی محفوظ قیمتیں شامل کریں', 'أضف أسعارك المحفوظة')} <ArrowFwd className="w-4 h-4" aria-hidden /></Link>
                            : <Link href="/supplier/specialties" className={gold} style={goldBg}>{editSellWord} <ArrowFwd className="w-4 h-4" aria-hidden /></Link>)
                          : null}
                    {myOffers.length > 0 && <button type="button" onClick={() => goOffers(replyCount ? 'reply' : 'all')} className={ghost}>{t.tabOffers}{replyCount > 0 && <span className="inline-grid place-items-center min-w-[1.4rem] h-[1.4rem] px-1 rounded-full text-[12px] font-extrabold bg-[#D4A543] text-[#071827]">{replyCount}</span>}</button>}
                  </div>
                  {/* P2-D: receiving on / paused (migration 300) + «إعدادات البيع»; a team member sees the state only */}
                  {sellSettings && (() => {
                    const paused = isPaused(sellSettings)
                    const canEdit = !!sellSettings.can_edit
                    return (
                      <div className="mt-4 rounded-2xl border border-white/15 bg-white/[0.06] p-3 flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-[13px] font-extrabold ${paused ? 'bg-[#D4A543] text-[#071827]' : 'bg-emerald-500/15 text-emerald-200'}`}>
                          {paused ? <Pause className="w-4 h-4" aria-hidden /> : <Play className="w-4 h-4" aria-hidden />}
                          {paused ? pausedUntilText(sellSettings, locale) : L('Receiving requests', 'درخواستیں وصول ہو رہی ہیں', 'أستقبل الطلبات')}
                        </span>
                        {canEdit && (paused
                          ? <button type="button" disabled={pauseBusy} onClick={() => setPause(null)} className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-extrabold text-[#071827] disabled:opacity-60" style={goldBg}>
                              <Play className="w-4 h-4" aria-hidden />{L('Resume receiving requests', 'درخواستیں دوبارہ وصول کریں', 'استأنف استقبال الطلبات')}
                            </button>
                          : <button type="button" disabled={pauseBusy} onClick={() => setPauseMenu(v => !v)} aria-expanded={pauseMenu} className={ghost}>
                              <Pause className="w-4 h-4" aria-hidden />{L('Pause', 'وقفہ', 'إيقاف مؤقت')}
                            </button>)}
                        <button type="button" onClick={() => setSellOpen(true)} className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl text-sm font-bold text-white/90 hover:bg-white/10">
                          <Settings2 className="w-4 h-4" aria-hidden />{L('Selling settings', 'فروخت کی ترتیبات', 'إعدادات البيع')}
                        </button>
                        {canEdit && !paused && pauseMenu && (
                          <div className="basis-full flex flex-wrap items-center gap-2" role="group" aria-label={L('Pause new requests for', 'نئی درخواستیں روکیں', 'أوقف الطلبات الجديدة لمدة')}>
                            <span className="text-[12.5px] text-white/80 font-semibold">{L('Pause new requests for', 'نئی درخواستیں روکیں', 'أوقف الطلبات الجديدة لمدة')}</span>
                            {([['1d', L('A day', 'ایک دن', 'يوم')], ['3d', L('3 days', '3 دن', '3 أيام')], ['7d', L('A week', 'ایک ہفتہ', 'أسبوع')], ['infinity', L('Until I resume', 'دوبارہ شروع کرنے تک', 'حتى أعيد التشغيل')]] as ['1d' | '3d' | '7d' | 'infinity', string][]).map(([k, lab]) => (
                              <button key={k} type="button" disabled={pauseBusy} onClick={() => setPause(pauseUntilFor(k))} className="min-h-[44px] px-4 rounded-full text-[13px] font-bold bg-white text-[#0B2438] hover:bg-[#FBF5E6] disabled:opacity-60">{lab}</button>
                            ))}
                          </div>
                        )}
                        {paused && <span className="basis-full text-[12.5px] text-white/75">{L('New requests do not reach you; those you already received stay open to price.', 'نئی درخواستیں آپ تک نہیں پہنچتیں؛ پہلے سے موصول درخواستوں کی قیمت دی جا سکتی ہے۔', 'لا تصلك طلبات جديدة، والطلبات التي وصلتك تبقى متاحة للتسعير.')}</span>}
                      </div>
                    )
                  })()}
                </div>
                {/* the sections he sells (or the main ones), as the brand medallions */}
                <div aria-hidden className="hidden sm:grid grid-cols-2 gap-2.5 shrink-0">
                  {cluster.map((k, i) => (
                    <span key={k} className="grid place-items-center w-16 h-16 lg:w-[72px] lg:h-[72px] rounded-2xl bg-white/[0.06] border border-white/10" style={{ transform: i % 2 ? 'translateY(10px)' : undefined }}>
                      <img src={sectionIconSrc(k)} alt="" className="w-12 h-12 lg:w-14 lg:h-14" />
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )
        })()}

        <SellSettingsSheet open={sellOpen} onClose={() => setSellOpen(false)} initial={sellSettings}
          onSaved={(x: SellerSettings) => { setSellSettings(x); if (user?.id) writePageCache('sup_' + user.id, null) }} />

        {/* migration 305 (launch period): no CR yet — pricing works today, but say clearly it will stop */}
        {/* owner 2026-12-06 (supplier audit, fewer banners): the owner sees this as a step in «الخطوة التالية»; a team member keeps the banner */}
        {isMember && !crRequired && crWarn && (
          <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 border border-amber-300 bg-amber-50 text-[13px] text-[#0B2438] leading-relaxed">
            <span className="flex items-start gap-2 min-w-0"><ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-[#8F6820]" aria-hidden />
              <span className="font-semibold">{isMember
                ? (crLeft != null ? L(`The account owner must add the commercial registration: ${crLeft} offer(s) left before pricing stops.`, `اکاؤنٹ کے مالک کو تجارتی رجسٹریشن شامل کرنی ہوگی: قیمت رکنے سے پہلے ${crLeft} آفر باقی۔`, `على صاحب الحساب إضافة السجل التجاري: بقي ${crLeft === 1 ? 'عرض واحد' : crLeft === 2 ? 'عرضان' : crLeft + ' عروض'} قبل أن يتوقف تسعير الشركة.`) : L('The account owner must add the commercial registration; without it the company will soon stop being able to price.', 'اکاؤنٹ کے مالک کو تجارتی رجسٹریشن شامل کرنی ہوگی؛ اس کے بغیر کمپنی جلد قیمت نہیں دے سکے گی۔', 'على صاحب الحساب إضافة السجل التجاري، فبدونه سيتوقف حساب الشركة عن التسعير قريباً.'))
                : (crLeft != null ? L(`Add your commercial registration: ${crLeft} offer(s) left before pricing stops.`, `اپنی تجارتی رجسٹریشن شامل کریں: قیمت رکنے سے پہلے ${crLeft} آفر باقی۔`, `أضف سجلك التجاري: بقي لك ${crLeft === 1 ? 'عرض واحد' : crLeft === 2 ? 'عرضان' : crLeft + ' عروض'} قبل أن يتوقف التسعير.`) : L('Add your commercial registration; without it your account will soon stop pricing.', 'اپنی تجارتی رجسٹریشن شامل کریں؛ اس کے بغیر آپ کا اکاؤنٹ جلد قیمت دینا بند کر دے گا۔', 'أضف سجلك التجاري، فبدونه سيتوقف حسابك عن التسعير قريباً.'))}</span>
            </span>
            {!isMember && <Link href="/settings?tab=docs" className="inline-flex items-center min-h-[44px] px-4 rounded-xl text-[13px] font-bold whitespace-nowrap" style={{ background: '#D4A543', color: '#0B2438' }}>{L('Add the commercial registration', 'تجارتی رجسٹریشن شامل کریں', 'أضف السجل التجاري')}</Link>}
          </div>
        )}

        {isMember && (
          <div className="rounded-xl px-4 py-2.5 mb-4 text-sm border flex flex-wrap items-center justify-between gap-2" style={{ background: '#0B24380A', borderColor: '#0B243826', color: '#0B2438' }}>
            <span><Glyph e="👥" /> {L('You are working on behalf of', 'آپ اس کمپنی کی جانب سے کام کر رہے ہیں:', 'تعمل باسم')} <b>{companyName}</b></span>
            <Link href="/supplier/team" className="inline-flex items-center min-h-[44px] text-xs font-bold underline">{L('Team', 'ٹیم', 'فريق العمل')}</Link>
          </div>
        )}
        {/* P1-A / study 3.2: under review never blocks pricing (can_submit_quote, migration 125): say so, or say exactly what blocks it */}
        {profile?.verification_status === 'pending' && !isMember && (
          <div role="status" className="mb-4 flex items-start gap-2.5 rounded-2xl px-4 py-3 border border-[#0B2438]/15 bg-[#0B2438]/[0.03] text-[13px] text-[#0B2438] leading-relaxed animate-fade-in">
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-[#8F6820]" aria-hidden />
            <span>{crRequired
              ? L('Your account is under review. The review does not stop you from pricing, but the commercial registration is required before you send an offer.', 'آپ کا اکاؤنٹ زیر جائزہ ہے۔ جائزہ آپ کو قیمت دینے سے نہیں روکتا، لیکن آفر بھیجنے سے پہلے تجارتی رجسٹریشن ضروری ہے۔', 'حسابك قيد المراجعة. المراجعة لا تمنعك من التسعير، لكن السجل التجاري مطلوب قبل إرسال أي عرض.')
              : canQuote === false && !contactOk
                ? L('Your account is under review. The review does not stop you from pricing, but you must confirm your email or verify your mobile before you send an offer.', 'آپ کا اکاؤنٹ زیر جائزہ ہے۔ جائزہ آپ کو قیمت دینے سے نہیں روکتا، لیکن آفر بھیجنے سے پہلے اپنی ای میل یا موبائل کی تصدیق کریں۔', 'حسابك قيد المراجعة. المراجعة لا تمنعك من التسعير، لكن يلزم أن تؤكد بريدك الإلكتروني أو توثّق جوالك قبل إرسال أي عرض.')
                : canQuote === false
                  ? L('Your account is under review. The review does not stop you from pricing, but you must set your city and what you sell before you send an offer.', 'آپ کا اکاؤنٹ زیر جائزہ ہے۔ جائزہ آپ کو قیمت دینے سے نہیں روکتا، لیکن آفر بھیجنے سے پہلے اپنا شہر اور اپنی فروخت کی اشیاء مقرر کریں۔', 'حسابك قيد المراجعة. المراجعة لا تمنعك من التسعير، لكن يلزم أن تحدد مدينتك وما تبيعه قبل إرسال أي عرض.')
                  : L('Your account is under review, and you can price requests now. Once it is reviewed your offers carry the «Verified» badge and the requests reserved for verified sellers reach you too. The review usually takes 24 hours.', 'آپ کا اکاؤنٹ زیر جائزہ ہے، اور آپ ابھی درخواستوں کی قیمت دے سکتے ہیں۔ جائزے کے بعد آپ کی آفرز پر «تصدیق شدہ» نشان آئے گا اور صرف تصدیق شدہ سپلائرز کی درخواستیں بھی آپ تک پہنچیں گی۔ جائزے میں عموماً 24 گھنٹے لگتے ہیں۔', 'حسابك قيد المراجعة، ويمكنك تسعير الطلبات الآن. بعد المراجعة تظهر شارة «موثّق» على عروضك، وتصلك أيضاً الطلبات المخصّصة للموردين الموثّقين. تستغرق المراجعة عادةً 24 ساعة.')}
              {' '}{canQuote === false && !crRequired && <Link href={contactOk ? '/onboarding' : '/settings'} className="font-bold underline">{contactOk ? L('Complete now', 'ابھی مکمل کریں', 'أكمل الآن') : L('Confirm now', 'ابھی تصدیق کریں', 'أكّد الآن')}</Link>}
            </span>
          </div>
        )}

        {/* ── P1-F: one prioritised «الخطوة التالية» card (replaces the banners and the set-up checklist) ──
            order: a deal or a buyer waiting on me → what blocks pricing → requests ending soon without my price
            → a declined verification → the optional set-up items (hidden with «لاحقاً») */}
        {(() => {
          type Act = { label: string; href?: string; onClick?: () => void }
          type Step = { key: string; title: string; body?: ReactNode; cta?: Act; second?: Act; later?: boolean }
          const steps: Step[] = []
          if (!isMember && dealsNeedingMe > 0) steps.push({ key: 'deals',
            title: L(`${dealsNeedingMe === 1 ? 'A deal is' : dealsNeedingMe + ' deals are'} waiting for your action`, `${dealsNeedingMe} سودے آپ کی کارروائی کے منتظر ہیں`, `${arCount(dealsNeedingMe, 'صفقة واحدة تنتظر', 'صفقتان تنتظران', 'صفقات تنتظر', 'صفقة تنتظر')} إجراءك`),
            body: L('Delivery, confirming a payment or answering a reported problem.', 'ڈیلیوری، ادائیگی کی تصدیق یا کسی مسئلے کا جواب۔', 'تسليم، أو تأكيد دفعة، أو الرد على بلاغ.'),
            cta: { label: L('Open my deals', 'میرے سودے کھولیں', 'افتح صفقاتي'), href: '/supplier/deals' } })
          const waiting = myOffers.filter(needsMe)
          if (waiting.length) {
            const o = waiting[0], n = waiting.length
            const disc = offerHasOpenDiscount(o)
            const priceGone = !disc && !offerHasOpenQuestion(o) && offerPriceExpired(o)
            steps.push({ key: 'reply',
              title: L(`The buyer is waiting for your reply on ${n === 1 ? 'one offer' : n + ' offers'}`, `خریدار ${n} آفر پر آپ کے جواب کا منتظر ہے`, `المشتري ينتظر ردّك على ${arCount(n, 'عرض واحد', 'عرضين', 'عروض', 'عرضاً')}`),
              body: <><b className="text-[#0B2438]">{o.rfq ? cardTitle(o.rfq) : '—'}</b>{L(': ', ': ', ': ')}{disc
                ? L(`a discount request, reply by ${formatDateTime(o.reduction_deadline)}`, `رعایت کی درخواست، ${formatDateTime(o.reduction_deadline)} تک جواب دیں`, `طلب خصم، والمهلة حتى ${formatDateTime(o.reduction_deadline)}`)
                : priceGone ? L('your price commitment has ended; renew it so the offer can still be chosen', 'قیمت کی پابندی ختم ہو گئی؛ تجدید کریں تاکہ آفر منتخب ہو سکے', 'انتهت صلاحية سعرك، فجدّده ليبقى العرض قابلاً للاختيار')
                : L('a question from the buyer', 'خریدار کا سوال', 'سؤال من المشتري')}</>,
              cta: { label: priceGone ? L('Renew the price', 'قیمت کی تجدید کریں', 'جدّد السعر') : L('Reply now', 'ابھی جواب دیں', 'ردّ الآن'), href: `/supplier/dashboard/rfq/${o.rfq_id}` },
              second: n > 1 ? { label: L('See all', 'سب دیکھیں', 'عرض الكل'), onClick: () => goOffers('reply') } : undefined })
          }
          // what stops requests from arriving or offers from being sent
          if (!isMember && profile && !profile.region) steps.push({ key: 'onboarding',
            title: L('Complete your profile to receive requests', 'درخواستیں وصول کرنے کے لیے اپنی پروفائل مکمل کریں', 'أكمل ملفك لتصلك الطلبات'),
            body: L("Without your location and what you sell you won't appear to buyers and won't receive any requests. One minute is enough.", 'اپنے مقام اور آپ کیا بیچتے ہیں، اس کے بغیر آپ خریداروں کو نظر نہیں آئیں گے اور کوئی درخواست موصول نہیں ہوگی۔ ایک منٹ کافی ہے۔', 'بدون موقعك وما تبيعه لن تظهر للمشترين ولن تصلك أي طلبات. دقيقة واحدة تكفي.'),
            cta: { label: L('Complete now', 'ابھی مکمل کریں', 'أكمل ملفك الآن'), href: '/onboarding' } })
          for (const s of requiredMissing) {
            if (s.key === 'cr' || (s.key === 'loc' && profile && !profile.region)) continue
            steps.push({ key: 'req-' + s.key, title: s.label,
              body: s.key === 'sell' ? L('Only the requests that match what you choose reach you.', 'صرف آپ کے انتخاب سے مماثل درخواستیں آپ تک پہنچتی ہیں۔', 'لا تصلك إلا الطلبات المطابقة لما تختاره.')
                : s.key === 'loc' && !isIndep && profile?.city ? L('Requests already reach you by your city; the pin shows buyers how far your shop is.', 'درخواستیں آپ کے شہر کے مطابق پہلے ہی آپ تک پہنچ رہی ہیں؛ نقشے کا نشان خریداروں کو دکھاتا ہے کہ آپ کی دکان کتنی دور ہے۔', 'تصلك الطلبات بحسب مدينتك، ويُظهر الموقع على الخريطة للمشترين بُعد محلك عنهم.')
                : undefined,
              cta: { label: L('Do it now', 'ابھی کریں', 'أنجزها الآن'), href: s.href } })
          }
          if (crRequired) steps.push(isMember
            ? { key: 'cr', title: L('The account owner must add the commercial registration before pricing.', 'قیمت دینے سے پہلے اکاؤنٹ کے مالک کو تجارتی رجسٹریشن شامل کرنی ہوگی۔', 'يلزم أن يضيف مالك الحساب السجل التجاري قبل التسعير.') }
            : { key: 'cr', title: L('Add your commercial registration to start pricing', 'قیمت دینا شروع کرنے کے لیے اپنی تجارتی رجسٹریشن شامل کریں', 'أضف سجلك التجاري لتبدأ التسعير'),
              body: L('Companies and shops price with their commercial registration number (the unified national number of the business: 10 digits starting with 7). You can browse requests meanwhile.', 'کمپنیاں اور دکانیں اپنے تجارتی رجسٹریشن نمبر (ادارے کا متحدہ قومی نمبر: 7 سے شروع ہونے والے 10 ہندسے) کے ساتھ قیمت دیتی ہیں۔ اس دوران آپ درخواستیں دیکھ سکتے ہیں۔', 'تسعّر الشركات والمحلات برقم سجلها التجاري (الرقم الوطني الموحد للمنشأة: 10 أرقام تبدأ بالرقم 7)، ويمكنك تصفّح الطلبات في أثناء ذلك.'),
              cta: { label: L('Add the commercial registration', 'تجارتی رجسٹریشن شامل کریں', 'أضف السجل التجاري'), href: '/settings?tab=docs' } })
          if (canQuote === false && !crRequired && !contactOk) steps.push({ key: 'contact',
            title: L('Confirm your email or verify your mobile to send offers', 'آفرز بھیجنے کے لیے اپنی ای میل یا موبائل کی تصدیق کریں', 'أكّد بريدك أو وثّق جوالك لتتمكن من إرسال العروض'),
            cta: { label: L('Confirm now', 'ابھی تصدیق کریں', 'أكّد الآن'), href: '/settings' } })
          if (expiringList.length && !crRequired && canQuote !== false) {
            const r = expiringList[0], n = expiringList.length
            steps.push({ key: 'expiring',
              title: L(`${n === 1 ? 'A request ends' : n + ' requests end'} soon without your price`, `${n} درخواستیں آپ کی قیمت کے بغیر جلد ختم ہو رہی ہیں`, `${n === 1 ? 'طلب واحد تنتهي مهلته' : arCount(n, 'طلب', 'طلبان تنتهي مهلتهما', 'طلبات تنتهي مهلتها', 'طلباً تنتهي مهلتها')} قريباً دون سعرك`),
              body: <><b className="text-[#0B2438]">{cardTitle(r)}</b>{L(' · ends in ', ' · ', ' · ينتهي بعد ')}{formatTimeLeft(r.expires_at, locale, { case: 'gen' })}{locale === 'ur' ? ' میں ختم' : ''}</>,
              cta: { label: L('Price now', 'ابھی قیمت دیں', 'سعّر الآن'), href: `/supplier/dashboard/rfq/${r.id}` },
              second: n > 1 ? { label: L('See all', 'سب دیکھیں', 'عرض الكل'), onClick: () => { setTab('rfqs'); setRfqFilter('expiring'); scrollToList() } } : undefined })
          }
          // round-7 UX-074: only the verification request was declined; the account works as usual
          if (profile?.verification_status === 'rejected' && !isMember) steps.push({ key: 'rejected',
            title: L('The verification request was not accepted', 'تصدیق کی درخواست قبول نہیں ہوئی', 'لم يُقبل طلب التوثيق'),
            body: <>{isIndep
              ? L('Your account works as usual. Review the reason and update your details, and we will review them again.', 'آپ کا اکاؤنٹ معمول کے مطابق کام کر رہا ہے۔ وجہ دیکھیں اور اپنی تفصیلات اپ ڈیٹ کریں، ہم دوبارہ جائزہ لیں گے۔', 'حسابك يعمل كالمعتاد. راجِع السبب وحدّث بياناتك، وسنراجعها من جديد.')
              : L('Your account works as usual; upload a clearer copy of the certificate to get the «Verified» badge.', 'آپ کا اکاؤنٹ معمول کے مطابق کام کر رہا ہے؛ «تصدیق شدہ» نشان کے لیے سرٹیفکیٹ کی زیادہ واضح کاپی اپ لوڈ کریں۔', 'حسابك يعمل كالمعتاد، ويمكنك رفع نسخة أوضح من الشهادة للحصول على شارة «موثّق».')}
              {profile?.rejection_reason ? <span className="block mt-1 font-semibold text-[#071827]">{L('Reason: ', 'وجہ: ', 'السبب: ')}{profile.rejection_reason}</span> : null}</>,
            cta: { label: isIndep ? L('Update my details', 'میری تفصیلات اپ ڈیٹ کریں', 'تحديث بياناتي') : L('Upload a clearer copy', 'زیادہ واضح کاپی اپ لوڈ کریں', 'ارفع نسخة أوضح'), href: isIndep ? '/settings' : '/settings?tab=docs' },
            second: { label: L('Contact support', 'سپورٹ سے رابطہ کریں', 'تواصل مع الدعم'), href: '/support' } })
          // optional set-up items (owner only), folded away with «لاحقاً»
          if (!isMember && !setupHidden) for (const s of setupSteps) {
            if (s.ok || s.required) continue
            if (s.key === 'vat') steps.push({ key: 'vat', later: true,
              title: L('Is your business registered for VAT?', 'کیا آپ کا ادارہ VAT میں رجسٹرڈ ہے؟', 'هل منشأتك مسجّلة في ضريبة القيمة المضافة؟'), body: vatWhyText,
              cta: { label: L('Add the VAT number', 'VAT نمبر شامل کریں', 'أضف الرقم الضريبي'), href: s.href },
              second: { label: L('My business is not registered', 'میرا ادارہ رجسٹرڈ نہیں', 'منشأتي غير مسجّلة'), onClick: declareNotRegistered } })
            else if (s.key === 'prices') steps.push({ key: 'prices', later: true, title: L('Save your prices in «My prices»', 'اپنی قیمتیں «میری قیمتیں» میں محفوظ کریں', 'احفظ أسعارك في «أسعاري»'),
              body: L('They are private, and appear as a suggestion when you price the same material in the same unit, so you accept it in one tap.', 'یہ نجی ہیں، اور اسی مال کی اسی یونٹ میں قیمت دیتے وقت تجویز کے طور پر ظاہر ہوتی ہیں، جسے آپ ایک ٹچ میں قبول کرتے ہیں۔', 'أسعارك خاصة بك، وتظهر لك اقتراحاً عند تسعير المادة نفسها بالوحدة نفسها، فتعتمده بلمسة.'),
              cta: { label: L('Add my prices', 'میری قیمتیں شامل کریں', 'أضف أسعاري'), href: s.href } })
            else steps.push({ key: 'opt-' + s.key, later: true, title: s.label, cta: { label: L('Do it now', 'ابھی کریں', 'أنجزها الآن'), href: s.href } })
          }
          if (!steps.length) return null
          const [first, ...rest] = steps
          const goldBtn = 'inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl text-sm font-extrabold text-[#071827] shadow-sm hover:brightness-105 transition'
          const ghostBtn = 'inline-flex items-center min-h-[44px] px-4 rounded-xl text-sm font-bold text-[#0B2438] border border-[#0B2438]/25 bg-white hover:bg-[#0B2438]/5'
          const act = (a: Act, cls: string, style?: any, arrow = false) => a.href
            ? <Link href={a.href} className={cls} style={style}>{a.label}{arrow && <ArrowFwd className="w-4 h-4" aria-hidden />}</Link>
            : <button type="button" onClick={a.onClick} className={cls} style={style}>{a.label}{arrow && <ArrowFwd className="w-4 h-4" aria-hidden />}</button>
          return (
            <section aria-labelledby="sup-next-h" className="mb-5 rounded-2xl p-4 sm:p-5 border-2 border-[#D4A543] bg-white shadow-sm animate-fade-in">
              <div className="text-[12px] font-extrabold text-[#8F6820]">{L('Next step', 'اگلا قدم', 'الخطوة التالية')}</div>
              <h2 id="sup-next-h" className="mt-0.5 font-extrabold text-[#0B2438] leading-snug">{first.title}</h2>
              {first.body && <div className="mt-1 text-[13px] text-gray-700 leading-relaxed">{first.body}</div>}
              {(first.cta || first.second || first.later) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {first.cta && act(first.cta, goldBtn, { background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }, true)}
                  {first.second && act(first.second, ghostBtn)}
                  {first.later && <button type="button" onClick={hideSetup} className="inline-flex items-center min-h-[44px] px-3 text-[13px] font-bold text-gray-500 hover:text-[#0B2438]">{L('Later', 'بعد میں', 'لاحقاً')}</button>}
                </div>
              )}
              {rest.length > 0 && (
                <div className="mt-3 border-t border-gray-100 pt-2">
                  <button type="button" onClick={() => setShowMoreSteps(v => !v)} aria-expanded={showMoreSteps}
                    className="inline-flex items-center gap-1 min-h-[44px] text-[13px] font-bold text-gray-600 hover:text-[#0B2438]">
                    {L(`Other steps (${rest.length})`, `دیگر مراحل (${rest.length})`, `خطوات أخرى (${rest.length})`)}
                    {showMoreSteps ? <ChevronUp className="w-4 h-4" aria-hidden /> : <ChevronDown className="w-4 h-4" aria-hidden />}
                  </button>
                  {showMoreSteps && (
                    <ul className="space-y-1">
                      {rest.map(s => {
                        const a = s.cta || s.second
                        const row = <><span className="flex-1 min-w-0">{s.title}</span>{a && <ArrowFwd className="w-4 h-4 shrink-0 text-[#8F6820]" aria-hidden />}</>
                        const cls = 'w-full text-start flex items-center gap-2 min-h-[44px] px-2 rounded-xl text-[13px] font-semibold text-[#0B2438] hover:bg-[#D4A543]/10'
                        return <li key={s.key}>{a?.href ? <Link href={a.href} className={cls}>{row}</Link> : a?.onClick ? <button type="button" onClick={a.onClick} className={cls}>{row}</button> : <div className={cls}>{row}</div>}</li>
                      })}
                    </ul>
                  )}
                </div>
              )}
            </section>
          )
        })()}

        {/* owner 2026-12-06 (supplier audit): the alerts nudge above the list, not below it (a seller who misses alerts never comes back) */}
        {!isMember && <EnablePush variant="nudge" iosHint />}

        {/* ── P1-F: «طلبات تنتظر سعرك» directly under the hero ── */}
        <section className="mb-6" id="sup-list" style={{ scrollMarginTop: '70px' }}>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {[{ key: 'rfqs', label: L('Requests waiting for your price', 'آپ کی قیمت کی منتظر درخواستیں', 'طلبات تنتظر سعرك'), n: toPrice.length, alert: 0 }, { key: 'offers', label: t.tabOffers, n: myOffers.length, alert: replyCount }].map((tab_: any) => (
            <button key={tab_.key} type="button" onClick={() => setTab(tab_.key)} aria-pressed={tab === tab_.key}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 sm:px-5 rounded-xl text-sm font-bold transition-all ${tab === tab_.key ? 'text-white' : 'bg-white text-gray-700 border border-gray-200'}`}
              style={tab === tab_.key ? { background: '#0B2438' } : {}}>
              {tab_.label}
              <span className={`inline-grid place-items-center min-w-[1.4rem] h-[1.4rem] px-1 rounded-full text-[12px] ${tab === tab_.key ? 'bg-white/20' : 'bg-gray-100'}`}>{tab_.n}</span>
              {tab_.alert > 0 && <span className="inline-grid place-items-center min-w-[1.4rem] h-[1.4rem] px-1 rounded-full text-[12px] font-extrabold bg-[#D4A543] text-[#071827]" aria-label={L('need your reply', 'آپ کے جواب کی منتظر', 'بحاجة لردّك')}>{tab_.alert}</span>}
            </button>
          ))}
        </div>

        {tab === 'rfqs' && (() => {
          const displayedRfqs = rfqFilter === 'small' ? [...smallRfqs].sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            : rfqFilter === 'expiring' ? expiringList
            : rfqFilter === 'toprice' ? sortedOpen.filter((r: any) => !offeredRfqIds.has(r.id))
            // round-4 UX-188: the highest estimated value first (requests without an estimate last)
            : rfqFilter === 'top' ? [...sortedOpen].filter((r: any) => !offeredRfqIds.has(r.id)).sort((a: any, b: any) => estimateOf(b) - estimateOf(a))
            : sortedOpen
          const anyEstimate = openRfqs.some((r: any) => estimateOf(r) > 0)
          return (
          <div className="stagger">
            {/* فلاتر الطلبات — منها «تنتهي قريباً» */}
            {(openRfqs.length > 0 || smallRfqs.length > 0) && (
              <div className="flex gap-2 mb-3 flex-wrap">
                {[
                  { key: 'toprice', label: `${L('Not priced yet', 'ابھی قیمت نہیں دی', 'لم تُسعَّر بعد')} (${toPrice.length})` },
                  { key: 'expiring', label: `${L('Ending soon', 'جلد ختم ہونے والی', 'تنتهي قريباً')} (${expiringList.length})` },
                  ...(anyEstimate ? [{ key: 'top', label: L('Highest value', 'سب سے زیادہ مالیت', 'الأعلى قيمة') }] : []),
                  { key: 'all', label: `${L('All', 'سب', 'الكل')} (${openRfqs.length})` },
                  // 301: below my minimum order (soft rule): no notification, kept out of the lists above
                  ...(smallRfqs.length > 0 ? [{ key: 'small', label: `${L('Small requests', 'چھوٹی درخواستیں', 'طلبات صغيرة')} (${smallRfqs.length})` }] : []),
                ].map((f: any) => (
                  <button key={f.key} type="button" onClick={() => setRfqFilter(f.key)} aria-pressed={rfqFilter === f.key}
                    className={`min-h-[40px] px-3.5 rounded-full text-[13px] font-bold transition-all border ${rfqFilter === f.key ? 'text-white border-transparent' : 'bg-white text-gray-600 border-gray-200'}`}
                    style={rfqFilter === f.key ? { background: '#0B2438' } : {}}>
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {rfqFilter === 'small' && smallRfqs.length > 0 && (
              <p className="mb-3 flex flex-wrap items-center gap-x-2 rounded-xl border border-[#0B2438]/10 bg-[#0B2438]/[0.03] px-3 py-2 text-[13px] text-[#0B2438] leading-relaxed">
                <span>{Number(sellSettings?.min_order_value) > 0
                  ? L(`Requests estimated below your minimum order (${Number(sellSettings?.min_order_value).toLocaleString('en-US')} SAR). You are not notified about them; you can still price them.`, `آپ کے کم از کم آرڈر (${Number(sellSettings?.min_order_value).toLocaleString('en-US')} ریال) سے کم تخمینے والی درخواستیں۔ ان کی اطلاع نہیں آتی؛ آپ پھر بھی قیمت دے سکتے ہیں۔`, `طلبات قيمتها التقديرية أقل من حدّك الأدنى (${Number(sellSettings?.min_order_value).toLocaleString('en-US')} ر.س). لا يصلك إشعار بها، ويمكنك تسعيرها إن شئت.`)
                  : L('Requests estimated below your minimum order. You are not notified about them; you can still price them.', 'آپ کے کم از کم آرڈر سے کم تخمینے والی درخواستیں۔ ان کی اطلاع نہیں آتی؛ آپ پھر بھی قیمت دے سکتے ہیں۔', 'طلبات قيمتها التقديرية أقل من حدّك الأدنى. لا يصلك إشعار بها، ويمكنك تسعيرها إن شئت.')}</span>
                <button type="button" onClick={() => setSellOpen(true)} className="inline-flex items-center min-h-[44px] font-bold text-[#8F6820] underline">{L('Change the minimum', 'کم از کم بدلیں', 'غيّر الحد الأدنى')}</button>
              </p>
            )}
            {loadFailed && <LoadError onRetry={() => { load() }} className="mb-4" message={displayedRfqs.length ? staleMsg : undefined} />}
            {loadFailed && displayedRfqs.length === 0 ? null : displayedRfqs.length === 0 && openRfqs.length === 0 && rfqFilter !== 'expiring' && rfqFilter !== 'small' ? (
              /* owner 2026-11-27: no requests yet is a purposeful page, not white space */
              (() => {
                const ill: string[] = sellSections.length ? sellSections.slice(0, 5).map(s => s.key) : ['building', 'finishing', 'electrical', 'plumbing', 'tools']
                const btn = 'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl text-[13px] font-bold'
                return (
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="relative h-36 sm:h-44" aria-hidden>
                      <img src={sectionPhotoSrc(ill[0])} alt="" className="absolute inset-0 w-full h-full object-cover" />
                      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(7,24,39,.55) 0%,rgba(11,36,56,.88) 100%)' }} />
                      <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2 sm:gap-3">
                        {ill.map((k, i) => (
                          <span key={k} className="grid place-items-center w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#071827]/70 border border-[#D4A543]/40 backdrop-blur-sm" style={{ transform: i % 2 ? 'translateY(-8px)' : undefined }}>
                            <img src={sectionIconSrc(k)} alt="" className="w-9 h-9 sm:w-11 sm:h-11" />
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="p-5 sm:p-7 text-center">
                      <h3 className="text-lg font-extrabold text-[#0B2438]">{t.noRfqs}</h3>
                      {/* P1-A / study 3.6: routing is by what he sells and the buyer's area, not «in your city» */}
                      <p className="mt-1.5 text-sm text-gray-600 leading-relaxed max-w-md mx-auto">{isIndep
                        ? L('Buyers’ requests that match what you price will reach you here, and we will alert you as soon as one arrives.', 'آپ کی قیمت والی اشیاء سے مماثل خریداروں کی درخواستیں یہاں آئیں گی، اور آتے ہی ہم آپ کو بتائیں گے۔', 'ستصلك هنا طلبات المشترين التي تطابق ما تسعّره، وسننبّهك فور وصول أي طلب.')
                        : L('Buyers’ requests that match what you sell will reach you here, and we will alert you as soon as one arrives.', 'آپ کی فروخت سے مماثل خریداروں کی درخواستیں یہاں آئیں گی، اور آتے ہی ہم آپ کو بتائیں گے۔', 'ستصلك هنا طلبات المشترين التي تطابق ما تبيعه، وسننبّهك فور وصول أي طلب.')}</p>
                      <div className={`mt-5 grid ${PRICES_NUDGE ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2 max-w-xl mx-auto`}>
                        {!isMember && <Link href="/supplier/specialties" className={`${btn} text-white`} style={{ background: '#0B2438' }}><Pencil className="w-4 h-4" aria-hidden />{editSellWord}</Link>}
                        {!isMember && PRICES_NUDGE && <Link href="/supplier/prices" className={`${btn} text-[#071827]`} style={{ background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }}><Tag className="w-4 h-4" aria-hidden />{L('Add your saved prices', 'اپنی محفوظ قیمتیں شامل کریں', 'أضف أسعارك المحفوظة')}</Link>}
                        <Link href="/invite-friends" className={`${btn} text-[#0B2438] border border-[#0B2438]/25 bg-white ${isMember ? (PRICES_NUDGE ? 'sm:col-start-2' : 'sm:col-span-2') : ''}`}><UserPlus className="w-4 h-4" aria-hidden />{L('Invite buyers', 'خریداروں کو مدعو کریں', 'ادعُ مشترين')}</Link>
                      </div>
                    </div>
                  </div>
                )
              })()
            ) : displayedRfqs.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 sm:p-12 border border-gray-100 text-center">
                <div className="text-4xl mb-3">{rfqFilter === 'expiring' ? <Glyph e="⏰" /> : <Glyph e="📭" />}</div>
                <h3 className="text-lg font-bold mb-2" style={{ color: '#0B2438' }}>{rfqFilter === 'expiring' ? L('Nothing ending soon', 'کوئی درخواست جلد ختم نہیں ہو رہی', 'لا توجد طلبات تنتهي قريباً') : rfqFilter === 'toprice' && openRfqs.length > 0 ? L('You have priced every open request', 'آپ نے ہر کھلی درخواست کی قیمت دے دی ہے', 'سعّرتَ كل الطلبات المفتوحة') : t.noRfqs}</h3>
                <p className="text-sm text-gray-600">{rfqFilter === 'expiring' ? L('All open requests still have time.', 'تمام کھلی درخواستوں کے پاس ابھی کافی وقت ہے۔', 'ما زال لدى كل الطلبات المفتوحة متّسع من الوقت.') : rfqFilter === 'toprice' && openRfqs.length > 0 ? L('We will alert you as soon as a new matching request arrives.', 'نئی مماثل درخواست آتے ہی ہم آپ کو بتائیں گے۔', 'سننبّهك فور وصول طلب جديد مطابق.') : t.noRfqsSub}</p>
                {rfqFilter === 'toprice' && openRfqs.length > 0 && <button type="button" onClick={() => setRfqFilter('all')} className="inline-flex items-center mt-4 me-2 min-h-[44px] px-5 rounded-xl text-sm font-bold text-white" style={{ background: '#0B2438' }}>{L('Show all requests', 'تمام درخواستیں دکھائیں', 'عرض كل الطلبات')}</button>}
                {!isMember && rfqFilter !== 'expiring' && !(rfqFilter === 'toprice' && openRfqs.length > 0) && <Link href="/supplier/specialties" className="inline-flex items-center mt-4 min-h-[44px] px-5 rounded-xl text-sm font-bold text-white" style={{ background: '#0B2438' }}>{editSellWord}</Link>}
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedRfqs.map((rfq: any) => {
                  // P1-F: a compact two-line card. Line 1: the first of my materials × quantity (+N) and the estimated value;
                  // line 2: city · distance · time left · «N مواد لك». One gold «سعّر» and a small «ليس لدي».
                  const offered = offeredRfqIds.has(rfq.id)
                  const lines: any[] = Array.isArray(rfq._myLines) ? rfq._myLines : []
                  const firstLine = lines[0]
                  const myN = Number(rfq._myItemCount) || lines.length || 1
                  const moreN = Math.max(0, myN - 1)
                  const totalItems = Array.isArray(rfq.items) && rfq.items.length ? rfq.items.length : 1
                  const est = offered ? null : estimateInfo(rfq)
                  const km = kmTo(rfq)
                  const u = deadlineUrgency(rfq.expires_at); const st = urgencyStyle(u)
                  const sk = rfqSectionKey(rfq)
                  const fresh = isFresh(rfq)
                  const panelOpen = dismissFor === rfq.id
                  const href = `/supplier/dashboard/rfq/${rfq.id}`
                  const dot = <span aria-hidden className="text-gray-300">·</span>
                  return (
                    <div key={rfq.id} className={`bg-white rounded-2xl border shadow-sm transition-all hover:shadow-md ${fresh ? 'tsk-glow border-[#D4A543]' : 'border-gray-100'}`}>
                      <div className="flex items-center gap-3 p-3 sm:p-4">
                        <Link href={href} onClick={() => markSeen(rfq.id)} className="flex items-center gap-3 min-w-0 flex-1">
                          {sk
                            ? <img src={sectionIconSrc(sk)} alt="" aria-hidden className="w-11 h-11 shrink-0 rounded-xl" />
                            : <AppIcon name="orders" tone="brand" variant="tone" size={40} />}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2 min-w-0">
                              <span className="font-bold text-[#0B2438] line-clamp-1 break-words">
                                {fresh && <span className="inline-block align-middle w-2 h-2 me-1.5 rounded-full bg-[#D4A543]" role="img" aria-label={L('New', 'نیا', 'جديد')} />}
                                {firstLine
                                  ? <><AutoTr text={getProductLabel(firstLine.product_name, locale)} locale={locale} noToggle />{firstLine.quantity > 0 ? ` × ${firstLine.quantity} ${getUnitLabel(firstLine.unit, locale)}` : ''}{moreN > 0 ? ` ${L(`(+${moreN} more)`, `(+${moreN} مزید)`, `(+${arMaterials(moreN)})`)}` : ''}</>
                                  : cardTitle(rfq)}
                              </span>
                              {est && est.sum > 0 && (
                                <span className="shrink-0 text-[13px] font-extrabold text-[#0B2438] tabular-nums"
                                  title={est.known < est.of
                                    ? L(`Estimated value for ${est.known} of ${est.of} materials (what buyers pay)`, `${est.of} میں سے ${est.known} اشیاء کی اندازاً مالیت (جو خریدار ادا کرتے ہیں)`, `قيمة تقديرية لـ ${est.known} من ${arMaterials(est.of, 'obl')} (ما يدفعه المشترون)`)
                                    : L('Estimated value (what buyers pay)', 'اندازاً مالیت (جو خریدار ادا کرتے ہیں)', 'قيمة تقديرية (ما يدفعه المشترون)')}>
                                  ≈ {est.sum.toLocaleString('en-US')} <span className="text-[11px] font-bold text-gray-500">{t.sar}</span>
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[12.5px] text-gray-600 font-medium">
                              {(rfq.city || rfq.region) && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />{rfq.city || getRegionLabel(rfq.region, locale)}</span>}
                              {km != null && <>{dot}<span>{L(`~${km} km`, `~${km} کلومیٹر`, `نحو ${km} كم`)}</span></>}
                              {rfq.expires_at && <>{dot}<span className="inline-flex items-center gap-1 px-1.5 rounded-full font-bold" style={{ background: st.bg, color: st.fg }}><Clock className="w-3.5 h-3.5 shrink-0" aria-hidden />{L(`${formatTimeLeft(rfq.expires_at, 'en')} left`, `${formatTimeLeft(rfq.expires_at, 'ur')} باقی`, `ينتهي بعد ${formatTimeLeft(rfq.expires_at, 'ar', { case: 'gen' })}`)}</span></>}
                              {totalItems > 1 && <>{dot}<span className="inline-flex items-center gap-1"><Package className="w-3.5 h-3.5 shrink-0" aria-hidden />{L(`${myN} for you`, `${myN} آپ کے لیے`, `${arMaterials(myN)} لك`)}</span></>}
                              {/* 301: nobody covers it inside their range, so it reached the nearest sellers as a fallback */}
                              {rfq.out_of_range === true && <span className="inline-flex items-center gap-1 px-1.5 rounded-full font-bold bg-[#FBF5E6] text-[#8F6820]"><Truck className="w-3.5 h-3.5 shrink-0" aria-hidden />{L('Outside your usual range', 'آپ کی معمول کی حد سے باہر', 'خارج نطاقك المعتاد')}</span>}
                              {rfq.small === true && <span className="inline-flex items-center gap-1 px-1.5 rounded-full font-bold bg-gray-100 text-gray-600">{L('Small request', 'چھوٹی درخواست', 'طلب صغير')}</span>}
                            </div>
                            {!offered && withdrawnIds.has(rfq.id) && <div className="mt-1 text-[12px] font-bold text-[#8F6820]">{L('You have a withdrawn offer not sent yet; finish sending it', 'آپ کی ایک واپس لی گئی آفر ابھی نہیں بھیجی گئی؛ بھیجنا مکمل کریں', 'لديك عرض مسحوب لم يُرسل بعد، أكمل الإرسال')}</div>}
                          </div>
                        </Link>
                        <div className="flex flex-col items-stretch gap-1 shrink-0">
                          {offered
                            ? <span className="inline-flex items-center gap-1 min-h-[44px] text-[13px] font-bold text-[#0F6E56]"><Check className="w-4 h-4" aria-hidden />{t.offerSubmitted}{sentBy(offerByRfq[rfq.id]) ? <span className="block text-[11.5px] font-semibold text-gray-500">{sentBy(offerByRfq[rfq.id])}</span> : null}</span>
                            : crRequired
                              /* round-5 UX-007: without the commercial registration the card says so instead of the gold button */
                              ? <Link href={isMember ? href : '/settings?tab=docs'} className="inline-flex items-center justify-center min-h-[44px] px-3 rounded-xl text-[12.5px] font-bold text-[#0B2438] border-2 border-[#0B2438] bg-white whitespace-nowrap">{isMember ? L('Registration needed', 'رجسٹریشن درکار', 'يلزم السجل') : L('Add your registration', 'رجسٹریشن شامل کریں', 'أضف سجلك')}</Link>
                              : <Link href={href} onClick={() => markSeen(rfq.id)} className="inline-flex items-center justify-center gap-1 min-h-[44px] px-5 rounded-xl text-sm font-extrabold text-[#071827] whitespace-nowrap shadow-sm" style={{ background: 'linear-gradient(135deg,#F5C55B,#D4A543)' }}>{L('Price', 'قیمت دیں', 'سعّر')}</Link>}
                          {!offered && (
                            <button type="button" onClick={() => setDismissFor(panelOpen ? null : rfq.id)} aria-expanded={panelOpen}
                              className="inline-flex items-center justify-center min-h-[36px] px-2 rounded-lg text-[12px] font-bold text-gray-500 hover:text-[#0B2438] hover:bg-gray-50">
                              {L('Not for me', 'میرے پاس نہیں', 'ليس لدي')}
                            </button>
                          )}
                        </div>
                      </div>
                      {panelOpen && (
                        <div className="border-t border-gray-100 px-3 sm:px-4 py-3 animate-fade-in">
                          <p className="text-[12.5px] font-bold text-[#0B2438] mb-2">{L('Why? One tap hides the request.', 'کیوں؟ ایک ٹچ سے درخواست چھپ جائے گی۔', 'لماذا؟ نقرة واحدة تخفي الطلب.')}</p>
                          {/* round-2 UX-091: a team member hides it for the whole company */}
                          {isMember && <p className="text-[12px] font-semibold text-warn-text mb-2">{L('It will disappear from your whole company’s list.', 'یہ آپ کی پوری کمپنی کی فہرست سے ہٹ جائے گی۔', 'سيختفي من قائمة شركتك كلها.')}</p>}
                          <div className="flex flex-wrap gap-2" role="group" aria-label={L('Reason', 'وجہ', 'السبب')}>
                            {DISMISS_REASONS.map((r) => (
                              <button key={r.ar} type="button" disabled={dismissingId === rfq.id} onClick={() => quickDismiss(rfq, r.ar)}
                                className="inline-flex items-center min-h-[44px] px-3.5 rounded-full border border-gray-200 bg-white text-[13px] font-semibold text-[#0B2438] hover:border-[#D4A543] hover:bg-[#D4A543]/10 disabled:opacity-50">
                                {L(r.en, r.ur, r.ar)}
                              </button>
                            ))}
                            <button type="button" disabled={dismissingId === rfq.id} onClick={() => quickDismiss(rfq, null)}
                              className="inline-flex items-center min-h-[44px] px-3.5 rounded-full border border-gray-200 bg-white text-[13px] font-semibold text-gray-600 hover:border-[#D4A543] disabled:opacity-50">
                              {L('Another reason', 'کوئی اور وجہ', 'سبب آخر')}
                            </button>
                            <button type="button" onClick={() => setDismissFor(null)} className="inline-flex items-center min-h-[44px] px-3 text-[13px] font-bold text-gray-500 hover:text-[#0B2438]">{L('Go back', 'واپس', 'تراجع')}</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {/* round-7 UX-044: requests I hid stay reachable while they are open, and can be shown again */}
            {hiddenRfqs.length > 0 && (
              <div className="mt-3">
                <button type="button" onClick={() => setShowHidden(v => !v)} aria-expanded={showHidden}
                  className="inline-flex items-center gap-1 min-h-[44px] text-[13px] font-bold text-[#0B2438] underline underline-offset-2">
                  {L(`Hidden requests (${hiddenRfqs.length})`, `چھپائی گئی درخواستیں (${hiddenRfqs.length})`, `الطلبات المخفية (${hiddenRfqs.length})`)}
                  {showHidden ? <ChevronUp className="w-4 h-4" aria-hidden /> : <ChevronDown className="w-4 h-4" aria-hidden />}
                </button>
                {showHidden && (
                  <div className="mt-2 space-y-2">
                    {hiddenRfqs.map((r: any) => (
                      <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0B2438] line-clamp-1">{cardTitle(r)}</div>
                          {r.expires_at && <div className="text-[12px] text-gray-600">{L(`Pricing closes in ${formatTimeLeft(r.expires_at, 'en')}`, `قیمت دینے کی مہلت ${formatTimeLeft(r.expires_at, 'ur')} میں ختم ہوگی`, `تنتهي مهلة التسعير بعد ${formatTimeLeft(r.expires_at, 'ar', { case: 'gen' })}`)}</div>}
                        </div>
                        <button type="button" onClick={() => unhideRfq(r)}
                          className="inline-flex items-center min-h-[44px] px-4 rounded-xl text-[13px] font-bold text-white shrink-0" style={{ background: '#0B2438' }}>
                          {L('Show the request again', 'درخواست دوبارہ دکھائیں', 'إعادة إظهار الطلب')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          ); })()}

        {tab === 'offers' && (
          <div className="stagger">
            {myOffers.length > 0 && (
              <div className="flex gap-2 mb-4 flex-wrap" role="group" aria-label={L('Filter offers', 'آفرز فلٹر کریں', 'تصفية العروض')}>
                {([
                  { k: 'all', l: L('All', 'سب', 'الكل'), n: myOffers.length },
                  { k: 'pending', l: L('Waiting for the buyer', 'خریدار کے فیصلے کی منتظر', 'بانتظار قرار المشتري'), n: pending },
                  { k: 'won', l: L('Chosen', 'منتخب', 'اختيرت'), n: accepted },
                  { k: 'lost', l: L('Not chosen or ended', 'منتخب نہیں یا ختم', 'لم تُختر أو انتهت'), n: myOffers.filter((o: any) => { const k = outcomeOf(o); return k === 'lost' || k === 'cancelled' || k === 'expired' || k === 'closed' }).length },
                  { k: 'reply', l: L('Need your reply', 'آپ کے جواب کی منتظر', 'بحاجة لردّك'), n: myOffers.filter(needsMe).length },
                ] as const).map((f) => (
                  <button key={f.k} type="button" onClick={() => setOfferFilter(f.k)} aria-pressed={offerFilter === f.k}
                    className={`min-h-[44px] px-4 rounded-xl text-[13px] font-bold transition-all border ${offerFilter === f.k ? 'text-white border-transparent' : 'bg-white text-gray-600 border-gray-200'}`}
                    style={offerFilter === f.k ? { background: '#0B2438' } : {}}>
                    {f.l} ({f.n})
                  </button>
                ))}
                <Link href="/supplier/deals" className="inline-flex items-center gap-1 min-h-[44px] px-3 text-[13px] font-bold text-[#8F6820] hover:underline ms-auto">{L('My deals', 'میری ڈیلز', 'صفقاتي')} <span aria-hidden="true">{FWD}</span></Link>
              </div>
            )}
            {loadFailed && <LoadError onRetry={() => { load() }} className="mb-4" message={myOffers.length ? staleMsg : undefined} />}
            {loadFailed && myOffers.length === 0 ? null : myOffers.length > 0 && shownOffers.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center">
                <p className="text-sm text-gray-600">{L('No offers in this list.', 'اس فہرست میں کوئی آفر نہیں۔', 'لا توجد عروض في هذه القائمة.')}</p>
                <button type="button" onClick={() => setOfferFilter('all')} className="inline-flex items-center mt-4 min-h-[44px] px-5 rounded-xl text-sm font-bold text-white" style={{ background: '#0B2438' }}>{L('Show all offers', 'تمام آفرز دکھائیں', 'عرض كل العروض')}</button>
              </div>
            ) : myOffers.length === 0 ? (
              <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
                <div className="text-5xl mb-4 animate-float"><Glyph e="📤" /></div>
                <h3 className="text-lg font-bold mb-2" style={{ color: '#0B2438' }}>{t.noOffers}</h3>
                <p className="text-sm text-gray-500">{t.noOffersSub}</p>
                {/* round-5 UX-167: the way out of an empty list */}
                <button type="button" onClick={() => { setTab('rfqs'); setRfqFilter('toprice') }} className="inline-flex items-center gap-1 mt-4 min-h-[44px] px-5 rounded-xl text-sm font-bold text-[#071827]" style={{ background: '#D4A543' }}>{L('Browse requests', 'درخواستیں دیکھیں', 'تصفّح الطلبات')} <span aria-hidden="true">{FWD}</span></button>
              </div>
            ) : (
              <div className="space-y-3">
                {[...shownOffers].sort((a: any, b: any) => Number(needsMe(b)) - Number(needsMe(a))).map((offer: any) => { const oc = outcomeOf(offer); const gone = offerPriceExpired(offer); return (
                  /* round-8 UX-031: colour, link and action follow the outcome (a cancelled deal is never green nor «open the deal») */
                  /* round-8 UX-007: a pending offer whose price commitment ran out asks for a renewal */
                  <Link key={offer.id} href={`/supplier/dashboard/rfq/${offer.rfq_id}${oc === 'won' ? '#deal' : ''}`} className={`block bg-white rounded-2xl p-5 border shadow-sm transition-all hover:shadow-md hover:border-[#D4A543]/40 ${
                    oc === 'won' ? 'border-emerald-200 bg-emerald-50/50' :
                    oc === 'closed' ? 'border-red-200 bg-gray-50' :
                    gone ? 'border-2 border-[#D4A543]' :
                    oc !== 'pending' ? 'border-gray-200 bg-gray-50' : 'border-gray-100'
                  }`}>
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${
                          oc === 'won' ? 'bg-emerald-100' : oc !== 'pending' ? 'bg-gray-100 text-gray-500' : 'bg-[#D4A543]/10'
                        }`}>{oc === 'won' ? <Glyph e="✅" /> : oc !== 'pending' ? <Glyph e="📭" /> : <Glyph e="⏳" />}</div>
                        <div className="min-w-0">
                          <span className="font-bold line-clamp-2" style={{ color: '#0B2438' }}>{offer.rfq ? cardTitle(offer.rfq) : '—'}</span>
                          {offer.rfq?.sector && rfqSection(offer.rfq) && (
                            <span className="badge text-[12px] bg-[#0B2438]/5 text-[#0B2438] mx-2">{rfqSection(offer.rfq)}</span>
                          )}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-lg font-bold" style={{ color: '#0B2438' }}>{(+amountOf(offer).toFixed(2)).toLocaleString('en-US')} <span className="text-xs text-gray-500">{t.sar}</span></div>
                        {/* round-8 UX-020: one basis tag for the same offer on every screen (buyerBasisTag) */}
                        <div className="text-[12px] text-gray-500">{buyerBasisTag({ ...offer, supplier: { supplier_tier: profile?.supplier_tier, provider_type: profile?.provider_type } }, locale)}</div>
                        {gone
                          ? <span className="badge text-[12px] font-bold bg-white text-[#8F6820] border border-[#D4A543]">{L('Your price commitment has ended', 'قیمت کی پابندی ختم ہو گئی', 'انتهت صلاحية سعرك')}</span>
                          : <span className={`badge text-[12px] ${
                          oc === 'won' ? 'badge-green' : oc === 'closed' ? 'bg-red-50 text-red-800 border border-red-200' : oc !== 'pending' ? 'bg-gray-100 text-gray-600' : 'badge-amber'
                        }`}>{offerStatusLabel(offer)}</span>}
                        {/* the buyer is waiting on the supplier: a discount request or an unanswered question (same badges as the app) */}
                        {offerHasOpenDiscount(offer) && (
                          <span className="block mt-1 badge text-[12px] font-bold" style={{ background: '#D4A543', color: '#071827' }}><Glyph e="📉" /> {L('Buyer asked for a discount', 'خریدار نے رعایت مانگی', 'طلب المشتري خصماً')}</span>
                        )}
                        {offerHasOpenQuestion(offer) && (
                          <span className="block mt-1 badge text-[12px] font-bold" style={{ background: '#D4A54318', color: '#8F6820' }}><Glyph e="❓" /> {L('Buyer has a question', 'خریدار کا سوال', 'سؤال من المشتري')}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 font-medium">
                      {offer.delivery_days && <span><Glyph e="📦" /> {daysText(offer.delivery_days, locale)}</span>}
                      {offer.rfq?.region && <span><Glyph e="📍" /> {getRegionLabel(offer.rfq.region, locale)}</span>}
                      {sentBy(offer) && <span className="font-semibold text-gray-500">{sentBy(offer)}</span>}
                      {/* round-6 UX-142: the buyer opened my offer (offers.buyer_viewed_at, set by mark_offer_viewed) */}
                      {oc === 'pending' && !gone && offer.buyer_viewed_at && <span className="font-semibold text-[#0B2438]"><Glyph e="👁" /> {L(`The buyer viewed your offer · ${timeAgo(offer.buyer_viewed_at, 'en')}`, `خریدار نے آپ کی آفر دیکھی · ${timeAgo(offer.buyer_viewed_at, 'ur')}`, `اطّلع المشتري على عرضك · ${timeAgo(offer.buyer_viewed_at, 'ar')}`)}</span>}
                    </div>
                    {gone && <p className="mt-2 text-[13px] text-[#0B2438] leading-relaxed">{L('Renew the price so your offer can still be chosen.', 'قیمت کی تجدید کریں تاکہ آپ کی آفر منتخب ہو سکے۔', 'جدّد السعر ليبقى عرضك قابلاً للاختيار.')}</p>}
                    <div className="mt-2.5 text-[13px] font-bold flex items-center gap-1" style={{ color: '#8F6820' }}>
                      {oc === 'won'
                        ? L('Open the deal and the invoice', 'سودا اور انوائس کھولیں', 'افتح الصفقة والفاتورة')
                        : oc === 'closed' ? L('View the details', 'تفصیلات دیکھیں', 'عرض التفاصيل')
                        : gone ? L('Renew the price', 'قیمت کی تجدید کریں', 'جدّد السعر')
                        : needsMe(offer) ? L('Reply now', 'ابھی جواب دیں', 'ردّ الآن') : L('View my offer', 'میری آفر دیکھیں', 'اطّلع على عرضي')} <span aria-hidden="true">{FWD}</span>
                    </div>
                  </Link>
                ) })}
              </div>
            )}
          </div>
        )}
        </section>

        {/* ── P1-F: «نشاطي» (collapsible): the stats, sales, win rate, what you sell, tips and the alerts settings ── */}
        <section className="mt-2" aria-labelledby="sup-activity-h">
          <button type="button" onClick={toggleActivity} aria-expanded={activityOpen} aria-controls="sup-activity"
            className="w-full flex items-center justify-between gap-3 min-h-[56px] px-4 sm:px-5 rounded-2xl bg-white border border-gray-100 shadow-sm hover:border-[#D4A543]/40 transition">
            <span className="min-w-0 text-start">
              <span id="sup-activity-h" className="block font-extrabold text-[#0B2438]">{L('My activity', 'میری سرگرمی', 'نشاطي')}</span>
              <span className="block text-[12px] text-gray-500 truncate">{[
                `${L('Sales this month', 'اس ماہ کی فروخت', 'مبيعات هذا الشهر')}: ${thisMonth.sales.toLocaleString('en-US')} ${t.sar}`,
                winStats && Number(winStats.sent) >= 3 && winStats.win_rate !== null && winStats.win_rate !== undefined ? `${L('Win rate', 'کامیابی کی شرح', 'نسبة الفوز')}: ${Number(winStats.win_rate)}%` : null,
                pending > 0 ? L(`${pending} waiting for the buyer`, `${pending} خریدار کے منتظر`, `${pending} بانتظار المشتري`) : null,
              ].filter(Boolean).join(' · ')}</span>
            </span>
            {activityOpen ? <ChevronUp className="w-5 h-5 shrink-0 text-gray-500" aria-hidden /> : <ChevronDown className="w-5 h-5 shrink-0 text-gray-500" aria-hidden />}
          </button>
          {activityOpen && (
          <div id="sup-activity" className="mt-3 space-y-4 animate-fade-in">
        {/* ── four tiles, each opens its own list ── */}
        {(() => {
          const tiles: { key: string; icon: any; value: string; label: string; sub: string; hot: boolean; onClick?: () => void; href?: string }[] = [
            { key: 'new', icon: Inbox, value: String(toPrice.length), hot: toPrice.length > 0, onClick: goRequests,
              label: L('Waiting for your price', 'آپ کی قیمت کی منتظر', 'تنتظر تسعيرك'),
              sub: freshCount ? L(`${freshCount} new`, `${freshCount} نئی`, `منها ${freshCount} ${freshCount === 1 ? 'جديد' : 'جديدة'}`) : (isIndep ? L('Match what you price', 'آپ کی اشیاء سے مماثل', 'تطابق ما تسعّره') : L('Match what you sell', 'آپ کی فروخت سے مماثل', 'تطابق ما تبيعه')) },
            { key: 'pending', icon: Hourglass, value: String(pending), hot: false, onClick: () => goOffers('pending'),
              label: t.pendingOffers, sub: L('Your sent offers', 'آپ کی بھیجی گئی آفرز', 'عروضك المرسلة') },
            // deals after the award stay with the account owner: a team member sees the offers that need a reply instead
            isMember
              ? { key: 'reply', icon: Zap, value: String(replyCount), hot: replyCount > 0, onClick: () => goOffers('reply'),
                label: t.revenue, sub: L('Questions and discounts', 'سوالات اور رعایتیں', 'أسئلة وطلبات خصم') }
              : { key: 'deals', icon: Truck, value: String(dealsNeedingMe), hot: dealsNeedingMe > 0, href: '/supplier/deals',
                label: L('Deals needing your action', 'آپ کی کارروائی کے منتظر سودے', 'صفقات تنتظر إجراءك'), sub: L('Delivery, payment, problems', 'ڈیلیوری، ادائیگی، مسائل', 'تسليم، دفع، بلاغات') },
            { key: 'sales', icon: Wallet, value: thisMonth.sales ? thisMonth.sales.toLocaleString('en-US') : '0', hot: false, onClick: () => goOffers('won'),
              label: `${L('Sales this month', 'اس ماہ کی فروخت', 'مبيعات هذا الشهر')} ${vatTag}`, sub: t.sar },
          ]
          return (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {tiles.map(tl => {
                const Ico = tl.icon
                const cls = `group text-start flex flex-col justify-between gap-2 min-h-[104px] rounded-2xl p-4 border bg-white shadow-sm hover:shadow-md transition-all ${tl.hot ? 'border-[#D4A543] ring-1 ring-[#D4A543]/25' : 'border-gray-100'}`
                const inner = (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span className={`grid place-items-center w-10 h-10 rounded-xl ${tl.hot ? 'text-[#071827]' : 'text-[#0B2438] bg-[#0B2438]/[0.06]'}`} style={tl.hot ? { background: 'linear-gradient(135deg,#F5C55B,#D4A543)' } : undefined}><Ico className="w-5 h-5" aria-hidden /></span>
                      <span className="text-2xl font-extrabold tabular-nums text-[#0B2438] truncate">{tl.value}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-[#0B2438] leading-snug">{tl.label}</div>
                      <div className="text-[12px] text-gray-500 truncate">{tl.sub}</div>
                    </div>
                  </>
                )
                return tl.href
                  ? <Link key={tl.key} href={tl.href} className={cls}>{inner}</Link>
                  : <button key={tl.key} type="button" onClick={tl.onClick} className={cls}>{inner}</button>
              })}
            </div>
          )
        })()}

        <div className="grid lg:grid-cols-2 gap-4 items-start">
          <div className="space-y-4 min-w-0">
          {/* migration 299: «نسبة فوزك» (last 90 days), shown once at least 3 offers were sent */}
          {winStats && Number(winStats.sent) >= 3 && (() => {
            const sent = Number(winStats.sent) || 0, won = Number(winStats.won) || 0, lost = Number(winStats.lost) || 0
            const dec = won + lost // the rate is won / (won + lost): offers still waiting are not counted
            const rate = winStats.win_rate === null || winStats.win_rate === undefined ? null : Number(winStats.win_rate)
            const top = Array.isArray(winStats.top_reasons) && winStats.top_reasons.length ? String(winStats.top_reasons[0].reason) : null
            const avgRank = winStats.avg_rank === null || winStats.avg_rank === undefined ? null : Number(winStats.avg_rank)
            return (
              <div className="rounded-2xl p-5 border border-gray-100 bg-white shadow-sm">
                <h2 className="font-extrabold text-[#0B2438]">{L('Your win rate', 'آپ کی کامیابی کی شرح', 'نسبة فوزك')} <span className="text-[12px] font-semibold text-gray-500">{L('(last 90 days)', '(پچھلے 90 دن)', '(آخر 90 يوماً)')}</span></h2>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl font-extrabold tabular-nums text-[#0B2438]">{rate !== null ? rate + '%' : '—'}</span>
                  <span className="text-[13px] text-gray-600">{dec > 0
                    ? L(`won ${won} of ${dec} decided offers (${sent} sent)`, `فیصلہ شدہ ${dec} آفرز میں سے ${won} جیتیں (${sent} بھیجی گئیں)`, `فزت بـ ${won} من ${dec === 1 ? 'عرض واحد' : dec === 2 ? 'عرضين' : dec <= 10 ? dec + ' عروض' : dec + ' عرضاً'} قرّر فيها المشتري (أرسلت ${arCount(sent, 'عرضاً واحداً', 'عرضين', 'عروض', 'عرضاً')})`)
                    : L(`${sent} offers sent, none decided yet`, `${sent} آفرز بھیجی گئیں، ابھی کوئی فیصلہ نہیں`, `أرسلت ${arCount(sent, 'عرضاً واحداً', 'عرضين', 'عروض', 'عرضاً')}، ولم يقرّر المشتري في أيٍّ منها بعد`)}</span>
                </div>
                {avgRank !== null && <p className="text-[13px] text-gray-600 mt-1">{L(`Average rank of offers not chosen: ${avgRank}`, `منتخب نہ ہونے والی آفرز کا اوسط درجہ: ${avgRank}`, `متوسط ترتيب العروض التي لم تُختر: ${avgRank}`)}</p>}
                {top && <p className="text-[13px] text-[#8F6820] font-semibold mt-1">{L('Most common reason for not being chosen: ', 'منتخب نہ ہونے کی عام ترین وجہ: ', 'أكثر أسباب عدم الاختيار: ')}{lossReasonLabel(top, locale)}</p>}
              </div>
            )
          })()}

          {/* مبيعاتك (اختيار المالك: دائرة نتائج العروض + بطاقات بأسهم مقارنة بالشهر الماضي) — after the first offer */}
          {myOffers.length > 0 && (() => {
            // round-2 UX-010: cancelled / expired requests are not «not chosen» and stay out of the chart
            const rejected = lostCount
            const totalOffers = accepted + pending + rejected
            // one win-rate source on the page (my_win_stats, last 90 days): the same figure as «نسبة فوزك»
            const winPct = winStats && winStats.win_rate !== null && winStats.win_rate !== undefined && (Number(winStats.won) || 0) + (Number(winStats.lost) || 0) > 0 ? Number(winStats.win_rate) : null
            const C = 2 * Math.PI * 58
            const seg = (n: number) => (totalOffers ? (n / totalOffers) * C : 0)
            const parts = [
              { n: accepted, color: '#0F6E56', label: L('Chosen', 'منتخب', 'اختيرت') },
              { n: pending, color: '#D4A543', label: L('Waiting for the buyer', 'خریدار کے فیصلے کی منتظر', 'بانتظار قرار المشتري') },
              { n: rejected, color: '#B4B2A9', label: L('Not chosen', 'منتخب نہیں', 'لم تُختر') }, // neutral grey (UX-116)
            ]
            const thisM = months[months.length - 1], lastM = months[months.length - 2]
            const salesDelta = lastM.sales ? Math.round(((thisM.sales - lastM.sales) / lastM.sales) * 100) : null
            const dealsDelta = thisM.deals - lastM.deals
            const Arrow = ({ up, text }: { up: boolean; text: string }) => (
              <div className={`text-[11.5px] font-bold mt-0.5 ${up ? 'text-emerald-700' : 'text-gray-600'}`}>{up ? <Glyph e="📈" /> : <Glyph e="📉" />} {text}</div>
            )
            let offset = 0
            return (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 animate-fade-in">
                <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                  <div>
                    <h2 className="font-extrabold text-[#0B2438]">{L('Your sales', 'آپ کی فروخت', 'مبيعاتك')}</h2>
                    <p className="text-xs text-gray-500">{L('Your offers and this month vs last month', 'آپ کی آفرز اور اس ماہ کا موازنہ', 'نتائج عروضك، وهذا الشهر مقارنة بالشهر الماضي')}</p>
                  </div>
                  <Link href="/supplier/analytics" className="inline-flex items-center gap-1 min-h-[44px] text-[13px] font-bold text-[#8F6820] hover:underline">{L('Details', 'تفصیل', 'بالتفصيل')} <span aria-hidden="true">{FWD}</span></Link>
                </div>
                {/* donut: how many offers won, waiting, not chosen; win rate in the middle */}
                <div className="flex flex-col items-center">
                  <svg viewBox="0 0 160 160" className="w-36 h-36" role="img" aria-label={L(`Offers: ${accepted} chosen, ${pending} waiting, ${rejected} not chosen`, `آفرز: ${accepted} منتخب، ${pending} منتظر، ${rejected} منتخب نہیں`, `العروض: ${accepted} اختيرت، ${pending} بانتظار قرار المشتري، ${rejected} لم تُختر`)}>
                    <circle cx="80" cy="80" r="58" fill="none" stroke="#EEF1F5" strokeWidth="18" />
                    {totalOffers > 0 && parts.map((p, k) => {
                      const len = seg(p.n); const el = len > 0 ? (
                        <circle key={k} cx="80" cy="80" r="58" fill="none" stroke={p.color} strokeWidth="18"
                          strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)" />
                      ) : null
                      offset += len; return el
                    })}
                    <text x="80" y="80" textAnchor="middle" className="fill-[#0B2438]" style={{ fontSize: 28, fontWeight: 800 }}>{winPct !== null ? winPct + '%' : totalOffers}</text>
                    <text x="80" y="102" textAnchor="middle" className="fill-gray-500" style={{ fontSize: 12 }}>{winPct !== null ? L('win rate · 90 days', 'کامیابی · 90 دن', 'نسبة الفوز · 90 يوماً') : L('offers', 'آفرز', totalOffers >= 3 && totalOffers <= 10 ? 'عروض' : 'عرضاً')}</text>
                  </svg>
                  <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 mt-2 text-[12px] text-gray-600">
                    {parts.map(p => (
                      <span key={p.label} className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} />{p.label} <b className="text-[#0B2438]">{p.n}</b></span>
                    ))}
                  </div>
                </div>
                {/* number + arrow vs last month */}
                <div className="grid grid-cols-2 gap-2.5 mt-4">
                  <div className="rounded-xl bg-[#F6F7F9] p-3">
                    <div className="text-[11.5px] text-gray-500">{L('Sales this month', 'اس ماہ کی فروخت', 'مبيعات هذا الشهر')} {vatTag}</div>
                    <div className="text-lg font-extrabold text-[#0B2438] tabular-nums break-all">{thisM.sales.toLocaleString('en-US')} <span className="text-xs text-gray-500 font-bold">{t.sar}</span></div>
                    {salesDelta !== null
                      ? <Arrow up={salesDelta >= 0} text={L(`${Math.abs(salesDelta)}% vs last month`, `${Math.abs(salesDelta)}% پچھلے ماہ سے`, `${Math.abs(salesDelta)}% عن الشهر الماضي`)} />
                      : <div className="text-[11.5px] text-gray-500 mt-0.5">{L('No sales last month', 'پچھلے ماہ فروخت نہیں', 'لا مبيعات الشهر الماضي')}</div>}
                  </div>
                  <div className="rounded-xl bg-[#F6F7F9] p-3">
                    <div className="text-[11.5px] text-gray-500">{L('Deals this month', 'اس ماہ کی ڈیلز', 'صفقات هذا الشهر')}</div>
                    <div className="text-lg font-extrabold text-[#0B2438] tabular-nums">{thisM.deals}</div>
                    {dealsDelta !== 0
                      ? <Arrow up={dealsDelta > 0} text={L(`${Math.abs(dealsDelta)} ${dealsDelta > 0 ? 'more' : 'fewer'} than last month`, `پچھلے ماہ سے ${Math.abs(dealsDelta)} ${dealsDelta > 0 ? 'زیادہ' : 'کم'}`, `${arCount(Math.abs(dealsDelta), 'صفقة واحدة', 'صفقتان', 'صفقات', 'صفقة')} ${dealsDelta > 0 ? 'أكثر' : 'أقل'} من الشهر الماضي`)} />
                      : <div className="text-[11.5px] text-gray-500 mt-0.5">{L('Same as last month', 'پچھلے ماہ جتنی', 'مثل الشهر الماضي')}</div>}
                  </div>
                  <div className="rounded-xl bg-[#F6F7F9] p-3">
                    <div className="text-[11.5px] text-gray-500">{L('Deals value', 'سودوں کی مالیت', 'قيمة الصفقات')} {vatTag}</div>
                    <div className="text-base font-extrabold text-[#0B2438] tabular-nums break-all">{totalRevenue.toLocaleString('en-US')} <span className="text-xs text-gray-500 font-bold">{t.sar}</span></div>
                  </div>
                  <div className="rounded-xl bg-[#F6F7F9] p-3">
                    <div className="text-[11.5px] text-gray-500">{L('Average deal', 'اوسط ڈیل', 'متوسط الصفقة')}</div>
                    <div className="text-base font-extrabold text-[#0B2438] tabular-nums break-all">{avgDeal ? avgDeal.toLocaleString('en-US') : '—'} {avgDeal ? <span className="text-xs text-gray-500 font-bold">{t.sar}</span> : null}</div>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* round-5 UX-219: a pricing agent's limit per deal */}
          {!isMember && agentCap && agentCapProgress(agentCap)?.cap != null && (
            <div className="flex items-start gap-3 rounded-2xl p-4 border border-[#0B2438]/15 bg-white">
              <span className="text-xl shrink-0 text-[#8F6820]"><Glyph e="🛡" /></span>
              <div className="min-w-0">
                <div className="font-bold text-sm text-[#071827]">{L('Your limit per deal', 'فی سودا آپ کی حد', 'حدّ صفقاتك')}</div>
                <p className="text-[13px] text-gray-700 mt-0.5 leading-relaxed">{agentCapText(agentCap, locale)}</p>
              </div>
            </div>
          )}
          </div>

          <div className="space-y-4 min-w-0">
          {/* «ما تبيعه» / «ما تسعّره»: the sections he chose, as medallion chips */}
          {sellSections.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-extrabold text-[#0B2438]">{sellWord}</h2>
                <span className="text-[12px] text-gray-500">{L(`${sellSections.length} section${sellSections.length === 1 ? '' : 's'}`, `${sellSections.length} سیکشن`, arCount(sellSections.length, 'قسم واحد', 'قسمان', 'أقسام', 'قسماً'))}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {sellSections.map(s => (
                  <span key={s.key} className="inline-flex items-center gap-2 min-h-[44px] ps-1 pe-3 rounded-full border border-[#0B2438]/10 bg-[#0B2438]/[0.03]">
                    <img src={sectionIconSrc(s.key)} alt="" aria-hidden className="w-9 h-9 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-bold text-[#0B2438] leading-tight">{s.name}</span>
                      <span className="block text-[11.5px] text-gray-500 leading-tight">{s.picked >= s.of
                        ? L('All lists', 'تمام فہرستیں', 'كل القوائم')
                        : L(`${s.picked} of ${s.of} lists`, `${s.of} میں سے ${s.picked} فہرستیں`, `${s.picked} من ${s.of} قوائم`)}</span>
                    </span>
                  </span>
                ))}
              </div>
              {!isMember
                ? <Link href="/supplier/specialties" className="mt-3 inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl text-[13px] font-bold text-[#0B2438] border border-[#0B2438]/25 hover:bg-[#0B2438]/5"><Pencil className="w-4 h-4" aria-hidden />{editSellWord}</Link>
                : <p className="mt-3 text-[12.5px] text-gray-500">{L('The account owner edits this list.', 'یہ فہرست اکاؤنٹ کا مالک تبدیل کرتا ہے۔', 'يعدّل مالك الحساب هذه القائمة.')}</p>}
            </div>
          )}

          {/* round-7 UX-241: matching requests that ended this week without an offer */}
          {!isMember && missed > 0 && (
            <div className="rounded-2xl p-4 border border-[#0B2438]/15 bg-white">
              <p className="text-sm font-semibold text-[#0B2438] leading-relaxed">{L(
                `${missed} request${missed === 1 ? '' : 's'} matching what you sell ended this week without an offer from you.`,
                `اس ہفتے آپ کی فروخت سے مماثل ${missed} درخواستوں کی مہلت آپ کی آفر کے بغیر ختم ہو گئی۔`,
                `انتهت مهلة ${arCount(missed, 'طلب واحد', 'طلبين', 'طلبات', 'طلباً')} يطابق ما تبيعه هذا الأسبوع دون عرض منك.`)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link href="/settings?tab=notifications" className="inline-flex items-center min-h-[44px] px-4 rounded-xl text-[13px] font-bold text-white" style={{ background: '#0B2438' }}>{L('Turn on alerts to get requests at once', 'فوراً درخواستیں پانے کے لیے اطلاعات آن کریں', 'فعّل التنبيهات لتصلك الطلبات فوراً')}</Link>
                {PRICES_NUDGE && <Link href="/supplier/prices" className="inline-flex items-center min-h-[44px] px-4 rounded-xl text-[13px] font-bold text-[#0B2438] border border-[#0B2438]/30 bg-white">{L('Fill in your prices in advance', 'اپنی قیمتیں پہلے سے بھریں', 'املأ أسعارك مسبقاً')}</Link>}
              </div>
            </div>
          )}

          {/* round-7 UX-037: a saved VAT number waits for our team: a neutral note */}
          {!isMember && profile && profile.region && profile.vat_number && !profile.vat_verified_at && sellerKindOf(profile.provider_type) === 'company' && (
            <div role="status" className="rounded-2xl p-4 border border-[#0B2438]/15 bg-[#0B2438]/[0.03] flex items-start gap-3">
              <span className="text-xl shrink-0 text-[#0B2438]"><Glyph e="🧾" /></span>
              <p className="text-[13px] text-[#0B2438] leading-relaxed">{L('Your VAT number is being reviewed by the Taseerak team; the badge «Issues a VAT invoice» appears on your offers once it is verified.', 'آپ کا VAT نمبر تسعیرک ٹیم کے جائزے میں ہے؛ تصدیق کے بعد آپ کی آفرز پر «VAT انوائس جاری کرتا ہے» کا نشان ظاہر ہوگا۔', 'رقمك الضريبي قيد المراجعة لدى فريق تسعيرك، وتظهر شارة «يُصدر فاتورة ضريبية» على عروضك بعد التحقق منه.')}</p>
            </div>
          )}

          {/* «قوِّ ملفك» (owner 2026-12-07 review week 2; the TODO left in SellerWizard): what makes buyers trust
              the profile, beyond what pricing needs. Owner only; hidden once everything is done. */}
          {!isMember && profile && profile.region && (() => {
            const items = [
              ...(kindCompany ? [{ k: 'verified', ok: profile.verification_status === 'verified', href: '/settings?tab=docs',
                label: L('The «Verified» badge (commercial registration)', '«تصدیق شدہ» نشان (تجارتی رجسٹریشن)', 'شارة «موثّق» (السجل التجاري)') }] : []),
              ...(kindCompany ? [{ k: 'vat', ok: !!profile.vat_number || vatNotReg, href: '/settings?tab=profile#set-vat',
                label: L('VAT number, or «not registered»', 'VAT نمبر، یا «رجسٹرڈ نہیں»', 'الرقم الضريبي، أو «غير مسجّلة»') }] : []),
              ...(!isIndep ? [{ k: 'pin', ok: profile.latitude != null && profile.longitude != null, href: '/location',
                label: L('Your exact location on the map', 'نقشے پر آپ کا درست مقام', 'موقعك الدقيق على الخريطة') }] : []),
              { k: 'mobile', ok: !!profile.phone_verified_at, href: '/settings', label: L('A verified mobile number', 'تصدیق شدہ موبائل نمبر', 'رقم جوال موثّق') },
              { k: 'email', ok: !!(user?.email_confirmed_at || profile.email_verified_at), href: '/settings', label: L('A confirmed email', 'تصدیق شدہ ای میل', 'بريد إلكتروني مؤكّد') },
            ]
            const done = items.filter(i => i.ok).length
            if (done === items.length) return null
            return (
              <section aria-labelledby="sup-strength-h" className="rounded-2xl p-5 border border-gray-200 bg-white">
                <h2 id="sup-strength-h" className="font-extrabold text-[#0B2438] flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-[#D4A543]" aria-hidden />{L('Strengthen your profile', 'اپنی پروفائل مضبوط کریں', 'قوِّ ملفك')}</h2>
                <p className="mt-1 text-[13px] text-gray-600">{L('Buyers choose a complete profile with more confidence.', 'خریدار مکمل پروفائل کو زیادہ اعتماد سے چنتے ہیں۔', 'يختار المشترون الملف المكتمل بثقة أكبر.')}</p>
                <div className="mt-3 h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}
                  aria-label={L(`${done} of ${items.length} done`, `${items.length} میں سے ${done} مکمل`, `أُنجز ${done} من ${items.length}`)}>
                  <div className="h-full rounded-full" style={{ width: `${Math.round((done / items.length) * 100)}%`, background: 'linear-gradient(90deg,#D4A543,#F5C55B)' }} />
                </div>
                <ul className="mt-3 space-y-1">
                  {items.map(i => (
                    <li key={i.k}>
                      {i.ok ? (
                        <span className="flex items-center gap-2 min-h-[36px] text-[13px] text-gray-500"><Check className="w-4 h-4 text-[#0F6E56]" aria-hidden /><span className="line-through">{i.label}</span><span className="sr-only">{L('done', 'مکمل', 'مُنجز')}</span></span>
                      ) : (
                        <Link href={i.href} className="flex items-center justify-between gap-2 min-h-[44px] text-[13px] font-bold text-[#0B2438] hover:underline">
                          <span className="flex items-center gap-2"><span className="w-4 h-4 rounded-full border-2 border-[#D4A543]" aria-hidden />{i.label}</span>
                          <ArrowFwd className="w-4 h-4 shrink-0" aria-hidden />
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })()}

          {/* «كيف تفوز بالعروض؟» three short tips */}
          <div className="rounded-2xl p-5 border border-[#D4A543]/35" style={{ background: 'linear-gradient(160deg,#FFFBF1,#FFFFFF)' }}>
            <h2 className="font-extrabold text-[#0B2438] flex items-center gap-2"><Lightbulb className="w-5 h-5 text-[#D4A543]" aria-hidden />{L('How do you win offers?', 'آفرز کیسے جیتیں؟', 'كيف تفوز بالعروض؟')}</h2>
            <ol className="mt-3 space-y-3">
              {[
                { icon: Clock, title: L('Price quickly', 'جلد قیمت دیں', 'سعّر بسرعة'), body: L('Buyers often choose from the first offers; an early price raises your chance.', 'خریدار اکثر پہلی آفرز میں سے چنتے ہیں؛ جلد قیمت آپ کا موقع بڑھاتی ہے۔', 'يختار المشترون غالباً من العروض الأولى، والتسعير المبكر يرفع فرصتك.') },
                ...(PRICES_NUDGE ? [{ icon: Tag, title: L('Use saved prices', 'محفوظ قیمتیں استعمال کریں', 'استعمل أسعارك المحفوظة'), body: L('Saved prices fill the offer in one tap, so you reply in seconds.', 'محفوظ قیمتیں ایک ٹچ میں آفر بھر دیتی ہیں، تو آپ سیکنڈوں میں جواب دیتے ہیں۔', 'تملأ أسعارك المحفوظة العرض بلمسة، فتردّ في ثوانٍ.'), href: isMember ? undefined : '/supplier/prices' }] : []),
                { icon: Truck, title: L('A clear delivery time', 'واضح ڈیلیوری وقت', 'مدة توريد واضحة'), body: L('State a delivery time you can keep; buyers trust a clear, kept promise.', 'ایسا ڈیلیوری وقت لکھیں جو آپ نبھا سکیں؛ خریدار واضح وعدے پر بھروسہ کرتے ہیں۔', 'اذكر مدة توريد تلتزم بها، فالمشتري يثق بالوعد الواضح المُنجَز.') },
              ].map((tp, i) => {
                const Ico = tp.icon
                return (
                  <li key={i} className="flex items-start gap-3">
                    <span className="grid place-items-center w-9 h-9 shrink-0 rounded-xl bg-[#0B2438] text-[#F5C55B]"><Ico className="w-[18px] h-[18px]" aria-hidden /></span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-extrabold text-[#0B2438]">{tp.title}</div>
                      <p className="text-[12.5px] text-gray-600 leading-relaxed">{tp.body}</p>
                      {tp.href && Number(pricesCount) === 0 && <Link href={tp.href} className="inline-flex items-center gap-1 min-h-[44px] text-[12.5px] font-bold text-[#8F6820] hover:underline">{L('Add your prices', 'اپنی قیمتیں شامل کریں', 'أضف أسعارك')} <span aria-hidden="true">{FWD}</span></Link>}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>

          {/* round-8 UX-137: optional sound alert for a new request (owner only, per device) */}
          {!isMember && (
            <button type="button" role="switch" aria-checked={soundOn} onClick={toggleSound}
              className="w-full inline-flex items-center gap-3 min-h-[48px] px-4 rounded-2xl border border-gray-100 bg-white text-[13px] font-semibold text-[#0B2438] shadow-sm">
              <span className={`relative inline-block w-9 h-5 shrink-0 rounded-full transition-colors ${soundOn ? 'bg-[#D4A543]' : 'bg-gray-300'}`} aria-hidden>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${soundOn ? 'start-[1.1rem]' : 'start-0.5'}`} />
              </span>
              {L('Sound alert when a new request arrives', 'نئی درخواست آنے پر آواز سے اطلاع', 'تنبيه صوتي عند وصول طلب جديد')}
            </button>
          )}
          </div>
        </div>
          </div>
          )}
        </section>
      </div>
    </AppShell>
  )
}

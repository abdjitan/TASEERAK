'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react'
import { productImageUrl, specialtyImageUrl } from '@/lib/productImage'
import { createClient } from '@/lib/supabase/client'
import { SUB_CATEGORIES, hydrateTaxonomy, getProductLabel, taxonomyVersion, catalogOrder } from '@/types'
import { BROWSE_SECTIONS, pickerSubsOfSection, sectionOfSub, productsOfSub, type BrowseSection } from '@/lib/browseCategories'
import { SUPPLIER_PACKS, PICKER_SHOP_TYPES, packSpecialties, pickerTypeKeys, pickerRows, type SupplierPack, type ShopType } from '@/lib/supplierPacks'
import { Package, Trash2 } from 'lucide-react'
import { sectionName, sectorsFor } from '@/lib/sellers'
import { normalizeText } from '@/lib/normalize'
import { arCount, arMaterials } from '@/lib/text'

// «ماذا تبيع؟» — the one way a seller chooses what he sells, used by onboarding and /supplier/specialties.
// Third version (supplier study 2026-11-28, P1-C):
//   0. «اختر أنواع المواد الموجودة عندك» (was «ما نوع محلك؟»; a factory or company is not a shop, owner 2026-11-30): plain shop types (SHOP_TYPES), one tap each, combinable; a tap ticks the type's
//      lists (and narrows broad lists, e.g. heaters without water tanks) and the live line shows what reaches him;
//   1. a search box over material names and list names / keywords in every section; a result is ticked in place;
//   2. «عدّل بالتفصيل» opens the 10 browse sections; a section has «أبيع كل ما في القسم», its lists, and
//      the ready-made picks; the whole row of a list opens it (nothing is ticked on opening, owner
//      2026-11-27); inside, «اختر الكل» and the materials. Unticking every material unticks the list.
// One verb everywhere: «علِّم».
// Values (unchanged): `specialties` = the chosen sub-category keys (save_supplier_specialties and
// sectorsFor([], keys)); `excluded` = the Arabic names of the materials left unticked inside the chosen
// lists (save_supplier_excluded_products). Keys outside every section are kept as they are.
const GOLD = '#D4A543'
const NAVY = '#071827'

type Props = {
  specialties: string[]
  onChange: (next: string[]) => void
  /** the Arabic product names unticked inside the chosen lists */
  excluded?: string[]
  onExcludedChange?: (next: string[]) => void
  locale: string
  /** a pricing agent «prices» materials, he does not «sell» them */
  independent?: boolean
  /** read-only (a company team member) */
  disabled?: boolean
  /** count the open requests that match the choice now (get_supplier_feed) */
  showMatches?: boolean
  /** extra content under the picker (e.g. «لا تجد ما تبيعه؟») */
  extra?: React.ReactNode
}

// The section where most of a pack's keys sit: the pack is offered inside that section.
function packHome(p: SupplierPack): BrowseSection | null {
  const n: Record<string, number> = {}
  for (const [sector, keys] of Object.entries(p.specialties)) {
    for (const k of keys || []) {
      const sec = sectionOfSub(k, ((SUB_CATEGORIES as any)[sector] || {})[k]?.group || null)
      if (sec) n[sec] = (n[sec] || 0) + 1
    }
  }
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]
  return best ? (best[0] as BrowseSection) : null
}

// the materials of a list that a shop type leaves unticked (its `trim`)
function trimmedOut(t: ShopType, k: string): string[] {
  const rule = t.trim?.[k]
  if (!rule) return []
  return productsOfSub(k).filter(n => (rule.keep && !rule.keep.test(n)) || (rule.drop && rule.drop.test(n)))
}

type SearchHit = { kind: 'list'; key: string; sec: BrowseSection } | { kind: 'item'; key: string; name: string; sec: BrowseSection }

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function SellWhatPicker({ specialties, onChange, excluded = [], onExcludedChange, locale, independent = false, disabled = false, showMatches = false, extra }: Props) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (o: { ar: string; en: string; ur: string }) => (locale === 'en' ? o.en : locale === 'ur' ? o.ur : o.ar)
  const [ver, setVer] = useState(0)
  const [openSec, setOpenSec] = useState<BrowseSection | null>(null)
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [isPhone, setIsPhone] = useState(false)
  const [feed, setFeed] = useState<any[] | null>(null)
  const [query, setQuery] = useState('')
  // owner 2026-12-03: a kind card opens its lists in a sheet; the seller ticks them and presses «تم»
  const [openType, setOpenType] = useState<ShopType | null>(null)
  // second level inside the kind sheet: one list's materials, with pictures (owner 2026-12-03)
  const [openList, setOpenList] = useState<string | null>(null)
  const typeSheetRef = useRef<HTMLDivElement | null>(null)
  // a seller who already chose something sees the sections; a new one starts from the shop types
  const [showDetail, setShowDetail] = useState(() => specialties.length > 0)
  const cardRefs = useRef<Partial<Record<BrowseSection, HTMLButtonElement | null>>>({})
  const sheetRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  // fresh taxonomy (admin-added sub-categories show here without a redeploy)
  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        const { data } = await createClient().rpc('get_taxonomy')
        if (!off && Array.isArray(data) && data.length) { hydrateTaxonomy(data); setVer(v => v + 1) }
      } catch { /* bundled taxonomy */ }
    })()
    return () => { off = true }
  }, [])

  // phones get a sheet, wider screens a panel under the grid
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setIsPhone(mq.matches)
    on()
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])

  // open requests now (same feed as the dashboard); the count below is worked out from the choice
  useEffect(() => {
    if (!showMatches) return
    let off = false
    Promise.resolve(createClient().rpc('get_supplier_feed', { p_sectors: null, p_min_value: 0, p_limit: 150 }))
      .then(({ data, error }: any) => { if (!off && !error && Array.isArray(data)) setFeed(data) }, () => {})
    return () => { off = true }
  }, [showMatches])

  const tv = taxonomyVersion()
  // the lists of each section as the picker shows them (nails and anchors also under «العدد»)
  const subsBySection = useMemo(() => {
    const m = {} as Record<BrowseSection, ReturnType<typeof pickerSubsOfSection>>
    for (const s of BROWSE_SECTIONS) {
      const seen = new Set<string>()
      m[s.key] = pickerSubsOfSection(s.key).filter(x => (seen.has(x.key) ? false : (seen.add(x.key), true)))
    }
    return m
  }, [ver, tv]) // eslint-disable-line react-hooks/exhaustive-deps

  const keysBySection = useMemo(() => {
    const m = {} as Record<BrowseSection, string[]>
    for (const s of BROWSE_SECTIONS) m[s.key] = subsBySection[s.key].map(x => x.key)
    return m
  }, [subsBySection])

  const subLabel = useMemo(() => {
    const m: Record<string, string> = {}
    for (const s of BROWSE_SECTIONS) for (const x of subsBySection[s.key]) if (!m[x.key]) m[x.key] = pick(x)
    return m
  }, [subsBySection, locale]) // eslint-disable-line react-hooks/exhaustive-deps

  const packsBySection = useMemo(() => {
    const m: Partial<Record<BrowseSection, { p: SupplierPack; keys: string[] }[]>> = {}
    for (const p of SUPPLIER_PACKS) {
      const home = packHome(p)
      if (!home) continue
      const inSec = new Set(keysBySection[home] || [])
      const keys = packSpecialties(p).filter(k => inSec.has(k))
      // a pack that is the whole section adds nothing to «أبيع كل ما في القسم»
      if (keys.length < 2 || keys.length >= inSec.size) continue
      ;(m[home] = m[home] || []).push({ p, keys })
    }
    return m
  }, [keysBySection])

  // search index: every list (names in 3 languages + keywords) and every material, in each section it shows in
  const searchIndex = useMemo(() => {
    const lists: { key: string; sec: BrowseSection; label: string; words: string[] }[] = []
    const items: { key: string; name: string; sec: BrowseSection; text: string }[] = []
    const seenList = new Set<string>()
    const seenItem = new Set<string>()
    for (const s of BROWSE_SECTIONS) {
      for (const x of subsBySection[s.key]) {
        if (seenList.has(x.key)) continue
        seenList.add(x.key)
        const kw: string[] = ((SUB_CATEGORIES as any)[x.sector]?.[x.key]?.keywords || []) as string[]
        lists.push({ key: x.key, sec: s.key, label: normalizeText(`${x.ar} ${x.en} ${x.ur}`), words: kw.map(w => normalizeText(w)).filter(w => w.length >= 2) })
        for (const name of productsOfSub(x.key)) {
          const id = `${x.key}|${name}`
          if (seenItem.has(id)) continue
          seenItem.add(id)
          const shown = getProductLabel(name, locale)
          items.push({ key: x.key, name, sec: s.key, text: normalizeText(shown === name ? name : `${name} ${shown}`) })
        }
      }
    }
    return { lists, items }
  }, [subsBySection, locale])

  const hits: SearchHit[] = useMemo(() => {
    const q = normalizeText(query).trim()
    if (q.length < 2) return []
    const tokens = q.split(/\s+/).filter(Boolean)
    const has = (text: string) => tokens.every(t => text.includes(t))
    const lists = searchIndex.lists
      .filter(l => has(l.label) || l.words.some(w => tokens.every(t => w.includes(t))))
      .slice(0, 4)
      .map(l => ({ kind: 'list' as const, key: l.key, sec: l.sec }))
    const items = searchIndex.items
      .filter(i => has(i.text))
      .sort((a, b) => Number(b.text.startsWith(tokens[0])) - Number(a.text.startsWith(tokens[0])))
      .slice(0, 12)
      .map(i => ({ kind: 'item' as const, key: i.key, name: i.name, sec: i.sec }))
    return [...lists, ...items]
  }, [query, searchIndex])

  const sel = new Set(specialties)
  const excl = new Set(excluded)

  // ── changes ──
  function setExcluded(next: Set<string>) { onExcludedChange?.(Array.from(next)) }
  // tick / untick whole lists: their materials all come back ticked
  function setGroups(keys: string[], on: boolean) {
    if (on) onChange(Array.from(new Set([...specialties, ...keys])))
    else onChange(specialties.filter(k => !keys.includes(k)))
    const drop = new Set(keys.flatMap(k => productsOfSub(k)))
    if (excluded.some(n => drop.has(n))) setExcluded(new Set(excluded.filter(n => !drop.has(n))))
  }
  function toggleProduct(k: string, name: string) {
    const all = productsOfSub(k)
    if (!sel.has(k)) {
      // the list was unticked: this material alone is chosen
      onChange([...specialties, k])
      const next = new Set(excluded.filter(n => !all.includes(n)))
      for (const n of all) if (n !== name) next.add(n)
      setExcluded(next)
      return
    }
    const next = new Set(excl)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    if (all.length && all.every(n => next.has(n))) { setGroups([k], false); return } // nothing left: the list is unticked
    setExcluded(next)
  }

  // shop types: on when every list of the type is ticked; the card shows a tick as soon as one list of it is chosen
  const shopOn = (t: ShopType) => { const ks = pickerTypeKeys(t); return ks.length > 0 && ks.every(k => sel.has(k)) }
  const shopSome = (t: ShopType) => pickerTypeKeys(t).filter(k => sel.has(k)).length
  // «إلغاء الكل» of a kind: untick every list of it (owner 2026-12-03: choosing happens inside a list; outside only removes)
  function clearType(t: ShopType) { setGroups(pickerTypeKeys(t).filter(k => sel.has(k)), false) }
  // tick / untick one list of a kind (a fresh list keeps the kind's narrowing, e.g. heaters without water tanks)
  function tickInType(t: ShopType, k: string) {
    if (sel.has(k)) { setGroups([k], false); return }
    onChange([...specialties, k])
    const names = new Set(productsOfSub(k))
    const next = new Set(excluded.filter(n => !names.has(n)))
    for (const n of trimmedOut(t, k)) next.add(n)
    setExcluded(next)
  }
  function tapShop(t: ShopType) {
    const keys = pickerTypeKeys(t)
    if (shopOn(t)) {
      // off: untick its lists, except those another chosen type also holds
      const keep = new Set(PICKER_SHOP_TYPES.filter(o => o.id !== t.id && shopOn(o)).flatMap(pickerTypeKeys))
      setGroups(keys.filter(k => !keep.has(k)), false)
      return
    }
    // on: add the lists he has not ticked yet (the ones he already set up keep his own choice)
    const fresh = keys.filter(k => !sel.has(k))
    if (!fresh.length) return
    onChange([...specialties, ...fresh])
    const freshNames = new Set(fresh.flatMap(k => productsOfSub(k)))
    const next = new Set(excluded.filter(n => !freshNames.has(n)))
    for (const k of fresh) for (const n of trimmedOut(t, k)) next.add(n)
    setExcluded(next)
  }

  function openSection(sec: BrowseSection) {
    if (openSec === sec) { closeSection(); return }
    setOpenSec(sec); setOpenGroup(null)
  }
  function closeSection() {
    const sec = openSec
    setOpenSec(null); setOpenGroup(null)
    if (sec) setTimeout(() => cardRefs.current[sec]?.focus(), 0)
  }
  // the whole row opens / closes its materials. Owner 2026-11-27: opening a list ticks nothing; the
  // seller ticks what he sells, or uses «اختر الكل» at the top of the list
  function tapRow(k: string) {
    setOpenGroup(g => (g === k ? null : k))
  }

  // the sheet: focus inside, Tab stays inside, Escape closes, the page does not scroll behind it
  useEffect(() => {
    if (!openSec || !isPhone) return
    const el = sheetRef.current
    const first = el?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (!sheetRef.current) return
      if (e.key === 'Escape') { e.preventDefault(); escape(); return }
      if (e.key !== 'Tab') return
      const items = Array.from(sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!items.length) return
      const a = items[0], z = items[items.length - 1]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
      else if (!sheetRef.current.contains(document.activeElement)) { e.preventDefault(); a.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow }
  }, [openSec, isPhone]) // eslint-disable-line react-hooks/exhaustive-deps

  // the kind sheet: focus inside, Escape closes, no page scroll behind it
  useEffect(() => {
    if (!openType) return
    typeSheetRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); if (openListRef.current) setOpenList(null); else setOpenType(null) } }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [openType])
  const openListRef = useRef(openList)
  openListRef.current = openList
  useEffect(() => { setOpenList(null) }, [openType])
  // focus the first control of the level that just opened
  useEffect(() => { if (openType) setTimeout(() => typeSheetRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus(), 0) }, [openList]) // eslint-disable-line react-hooks/exhaustive-deps

  // the panel (wider screens): bring it into view when a section opens
  useEffect(() => {
    if (openSec && !isPhone) panelRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [openSec, isPhone])

  // Escape closes the innermost open part: a list's materials first, then the section
  const openGroupRef = useRef(openGroup)
  openGroupRef.current = openGroup
  function escape() {
    if (openGroupRef.current) setOpenGroup(null)
    else closeSection()
  }

  // ── what reaches him ──
  const chosenOrdered: string[] = []
  for (const s of BROWSE_SECTIONS) for (const k of keysBySection[s.key] || []) if (sel.has(k) && !chosenOrdered.includes(k)) chosenOrdered.push(k)

  // live match count (same rule as the dashboard feed, without the materials he unticked)
  let matches: number | null = null
  if (feed && specialties.length) {
    const secs = sectorsFor([], specialties)
    const now = Date.now()
    matches = feed.filter((r: any) => {
      if (r.expires_at && new Date(r.expires_at).getTime() < now) return false
      const its = Array.isArray(r.items) && r.items.length ? r.items : [{ sector: r.sector, sub_category: r.sub_category, product_name: r.product_name }]
      return its.some((it: any) => secs.includes(it.sector) && (!it.sub_category || sel.has(it.sub_category)) && !(it.product_name && excl.has(String(it.product_name))))
    }).length
  }

  const sep = locale === 'ar' || locale === 'ur' ? '، ' : ', '
  const MAX_NAMES = 8
  const shownNames = chosenOrdered.slice(0, MAX_NAMES).map(k => subLabel[k] || k)
  const moreNames = chosenOrdered.length - shownNames.length
  const listsLabel = (n: number) => L(`${n} list${n === 1 ? '' : 's'}`, `${n} فہرستیں`, arCount(n, 'قائمة واحدة', 'قائمتان', 'قوائم', 'قائمة'))
  const itemsLabel = (n: number) => L(`${n} item${n === 1 ? '' : 's'}`, `${n} اشیاء`, arMaterials(n))
  const question = independent ? L('What do you price?', 'آپ کس چیز کی قیمت دیتے ہیں؟', 'ما الذي تسعّره؟') : L('What do you sell?', 'آپ کیا بیچتے ہیں؟', 'ماذا تبيع؟')
  const tickBox = (on: boolean, size: 'sm' | 'md' = 'md') => (
    <span className={`${size === 'md' ? 'w-[22px] h-[22px] rounded-md' : 'w-5 h-5 rounded'} shrink-0 border-2 grid place-items-center`}
      style={on ? { background: GOLD, borderColor: GOLD, color: NAVY } : { borderColor: '#9CA3AF', background: '#fff' }} aria-hidden="true">
      {on && <Check className={size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'} strokeWidth={3} />}
    </span>
  )

  // ── one open section (shared by the panel and the sheet) ──
  function sectionBody(sec: BrowseSection) {
    const rows = subsBySection[sec] || []
    const packs = packsBySection[sec] || []
    const secKeys = keysBySection[sec] || []
    const have = secKeys.filter(k => sel.has(k)).length
    const full = secKeys.length > 0 && have === secKeys.length && !secKeys.some(k => productsOfSub(k).some(n => excl.has(n)))
    return (
      <>
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="flex items-center gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/images/section-icons/${sec}.webp`} alt="" aria-hidden="true" loading="lazy" className="w-10 h-10 shrink-0 object-contain" />
            <span id={`swp-title-${sec}`} className="font-bold text-[15px] leading-snug" style={{ color: NAVY }}>{sectionName(sec, locale)}</span>
            {have > 0 && <span className="text-[12px] font-bold rounded-full px-2 py-0.5 shrink-0" style={{ background: GOLD, color: NAVY }}>{listsLabel(have)}</span>}
          </span>
          <button type="button" onClick={closeSection} aria-label={L('Close the section', 'سیکشن بند کریں', 'إغلاق القسم')}
            className="w-11 h-11 shrink-0 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-[#071827]">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {/* «أبيع كل ما في القسم» */}
        <button type="button" role="switch" aria-checked={full} disabled={disabled} onClick={() => setGroups(secKeys, !full)}
          className="w-full min-h-[48px] mb-2.5 flex items-center justify-between gap-3 rounded-xl border-2 px-3 text-start transition-colors"
          style={full ? { borderColor: GOLD, background: 'rgba(212,165,67,0.10)' } : { borderColor: '#E5E7EB', background: '#fff' }}>
          <span className="text-[14px] font-bold" style={{ color: NAVY }}>
            {independent ? L('I price everything in this section', 'میں اس سیکشن کی ہر چیز کی قیمت دیتا ہوں', 'أسعّر كل ما في القسم') : L('I sell everything in this section', 'میں اس سیکشن کی ہر چیز بیچتا ہوں', 'أبيع كل ما في القسم')}
          </span>
          <span className="relative w-11 h-6 shrink-0 rounded-full transition-colors" style={{ background: full ? GOLD : '#D1D5DB' }} aria-hidden="true">
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${full ? 'start-[22px]' : 'start-0.5'}`} />
          </span>
        </button>
        <p className="text-[13px] text-gray-600 mb-2.5">
          {independent
            ? L('Or open a list and tick the materials you price, or use «Select all».', 'یا فہرست کھولیں اور جن اشیاء کی قیمت دیتے ہیں انہیں منتخب کریں، یا «سب منتخب کریں» دبائیں۔', 'أو افتح القائمة وعلِّم المواد التي تسعّرها، أو اضغط «اختر الكل».')
            : L('Or open a list and tick the materials you sell, or use «Select all».', 'یا فہرست کھولیں اور جو اشیاء بیچتے ہیں انہیں منتخب کریں، یا «سب منتخب کریں» دبائیں۔', 'أو افتح القائمة وعلِّم المواد التي تبيعها، أو اضغط «اختر الكل».')}
        </p>
        {packs.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            <span className="text-[12px] font-bold text-gray-600">{L('Ready-made:', 'تیار انتخاب:', 'اختيار جاهز:')}</span>
            {packs.map(({ p, keys }) => {
              const on = keys.every(k => sel.has(k))
              return (
                <button key={p.id} type="button" disabled={disabled} onClick={() => setGroups(keys, true)} aria-pressed={on}
                  className={`min-h-[44px] px-3 rounded-full text-[13px] font-semibold border transition-all ${on ? 'border-2 text-[#071827]' : 'bg-white border-gray-300 text-gray-700 hover:border-[#D4A543]'}`}
                  style={on ? { borderColor: GOLD, background: 'rgba(212,165,67,0.12)' } : {}}>
                  {pick(p)}
                </button>
              )
            })}
          </div>
        )}
        <ul className="space-y-1.5" aria-labelledby={`swp-title-${sec}`}>
          {rows.map(x => {
            const k = x.key
            const on = sel.has(k)
            const open = openGroup === k
            const all = productsOfSub(k)
            const kept = on ? all.filter(n => !excl.has(n)).length : 0
            const label = subLabel[k] || pick(x)
            const status = on
              ? (all.length ? L(`${kept} of ${all.length}`, `${all.length} میں سے ${kept}`, `${kept} من ${all.length}`) : L('chosen', 'منتخب', 'مختارة'))
              : (all.length ? itemsLabel(all.length) : '')
            return (
              <li key={k} className={`rounded-xl border-2 transition-colors ${on ? '' : 'border-gray-200 bg-white'}`}
                style={on ? { borderColor: GOLD, background: 'rgba(212,165,67,0.07)' } : {}}>
                {/* the whole row is one tap target: it opens the list */}
                <button type="button" disabled={disabled} onClick={() => tapRow(k)} aria-expanded={open} aria-controls={`swp-list-${k}`}
                  className="w-full min-h-[52px] flex items-center gap-3 ps-3 pe-3 text-start">
                  {tickBox(on)}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={specialtyImageUrl(k)} alt="" aria-hidden="true" loading="lazy" onError={(e: any) => { e.currentTarget.style.visibility = 'hidden' }}
                    className="w-9 h-9 shrink-0 rounded-lg object-contain bg-white border border-gray-100" />
                  <span className="flex-1 min-w-0 text-[14px] leading-snug">
                    <span className="font-bold" style={{ color: NAVY }}>{label}</span>
                    {status && <span className={`text-[12.5px] font-semibold ${on ? 'text-[#8F6820]' : 'text-gray-500'}`}> · {status}</span>}
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {open && (
                  <div id={`swp-list-${k}`} role="group" aria-label={label} className="px-3 pb-3">
                    <div className="flex items-center justify-between gap-2 border-t border-[#D4A543]/30 pt-1">
                      <span className="text-[12.5px] text-gray-600">
                        {all.length
                          ? (independent ? L('Tick what you price.', 'جس کی قیمت دیتے ہیں اسے منتخب کریں۔', 'علِّم ما تسعّره.') : L('Tick what you sell.', 'جو بیچتے ہیں اسے منتخب کریں۔', 'علِّم ما تبيعه.'))
                          : L('Tick the whole list.', 'پوری فہرست منتخب کریں۔', 'علِّم القائمة كلها.')}
                      </span>
                      {on && kept === all.length
                        ? <button type="button" disabled={disabled} onClick={() => setGroups([k], false)} className="min-h-[44px] px-2 text-[13px] font-bold text-[#8F6820] underline shrink-0">{L('Clear all', 'سب ہٹائیں', 'إلغاء الكل')}</button>
                        : <button type="button" disabled={disabled} onClick={() => setGroups([k], true)} className="min-h-[44px] px-2 text-[13px] font-bold text-[#8F6820] underline shrink-0">{L('Select all', 'سب منتخب کریں', 'اختر الكل')}</button>}
                    </div>
                    {all.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                        {all.map(n => {
                          const checked = on && !excl.has(n)
                          return (
                            <button key={n} type="button" role="checkbox" aria-checked={checked} disabled={disabled} onClick={() => toggleProduct(k, n)}
                              className={`flex items-center gap-2.5 min-h-[44px] px-2 rounded-lg text-start text-[13.5px] leading-snug hover:bg-white ${checked ? 'text-[#071827]' : 'text-gray-500'}`}>
                              {tickBox(checked, 'sm')}
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={productImageUrl(n, 80)} alt="" aria-hidden="true" loading="lazy" onError={(e: any) => { e.currentTarget.style.visibility = 'hidden' }}
                                className="w-9 h-9 shrink-0 rounded-md object-contain bg-white border border-gray-100" />
                              <span className="min-w-0">{getProductLabel(n, locale)}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                    <div className="flex justify-end mt-2">
                      <button type="button" onClick={() => setOpenGroup(null)}
                        className="min-h-[44px] min-w-[96px] px-5 rounded-xl text-[14px] font-bold shadow-sm" style={{ background: GOLD, color: NAVY }}>
                        {L('Done', 'ہو گیا', 'تم')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </>
    )
  }

  return (
    <div>
      {/* Step 0: the shop type */}
      <div className="mb-1.5">
        <h3 id="swp-shop-title" className="font-bold text-[15px]" style={{ color: NAVY }}>
          {independent ? L('Choose the kinds of materials you price', 'جن چیزوں کی قیمت دیتے ہیں ان کی قسمیں چنیں', 'اختر أنواع المواد التي تسعّرها') : L('Choose the kinds of materials you have', 'آپ کے پاس موجود سامان کی قسمیں چنیں', 'اختر أنواع المواد الموجودة عندك')}
        </h3>
        <p className="text-[12.5px] text-gray-600">{L('Tap each kind you have, pick its lists, then press «Done». Requests for what you pick reach you; you can change it later.', 'جو قسمیں آپ کے پاس ہیں سب دبائیں؛ ہم ان کا سامان منتخب کر دیں گے اور اس کی درخواستیں آپ تک پہنچیں گی۔ تفصیل بعد میں درست کر سکتے ہیں۔', 'اضغط كل نوع عندك واختر قوائمه، ثم اضغط «تم». تصلك طلبات ما تختاره، ويمكنك تعديله بعد ذلك.')}</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2" role="group" aria-labelledby="swp-shop-title">
        {PICKER_SHOP_TYPES.map(t => {
          const some = shopSome(t)
          const on = some > 0
          return (
            <button key={t.id} type="button" disabled={disabled} onClick={() => setOpenType(t)} aria-haspopup="dialog"
              aria-label={`${pick(t)}${on ? ` (${listsLabel(some)})` : ''}`}
              className={`relative flex flex-col items-start text-start gap-1 p-3 min-h-[92px] rounded-2xl border-2 transition-all disabled:cursor-default ${on ? 'shadow-sm' : 'bg-white border-gray-200 hover:border-[#D4A543]/60'}`}
              style={on ? { borderColor: GOLD, background: 'rgba(212,165,67,0.10)' } : {}}>
              <span className="flex items-center h-12" aria-hidden="true">
                {t.art.map((a, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={a} src={`/images/section-icons/${a}.webp`} alt="" loading="lazy"
                    className={`w-12 h-12 object-contain drop-shadow-sm ${i > 0 ? '-ms-4' : ''}`} />
                ))}
              </span>
              <span className="font-bold text-[13.5px] leading-snug" style={{ color: NAVY }}>{pick(t)}</span>
              {on
                ? <span className="text-[11.5px] font-bold text-[#8F6820] leading-snug">{listsLabel(some)}</span>
                : <span className="text-[11.5px] text-gray-500 leading-snug line-clamp-2">{pick(t.hint)}</span>}
              {on && (
                <span className="absolute top-2 end-2 w-6 h-6 grid place-items-center rounded-full" style={{ background: GOLD, color: NAVY }} aria-hidden="true">
                  <Check className="w-4 h-4" strokeWidth={2.5} />
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* the kind sheet: level 1 = the kind's lists (picture, count, a tick for the whole list, a tap opens it);
          level 2 = one list's materials as picture cards, sliding in from the side (owner 2026-12-03) */}
      {openType && (() => {
        const t = openType
        const rows = pickerRows(t)
        const someOn = shopSome(t) > 0
        // a row = one list, or a list with its shop twin (PICKER_TWINS); materials of all its keys
        const rowNames = (row: string[]) => (row.length === 1 ? productsOfSub(row[0]) : row.flatMap(k => productsOfSub(k)).sort(catalogOrder))
        const keptIn = (row: string[]) => row.reduce((s, k) => s + (sel.has(k) ? productsOfSub(k).filter(x => !excl.has(x)).length : 0), 0)
        const rtl = locale === 'ar' || locale === 'ur'
        const Back = rtl ? ChevronRight : ChevronLeft
        const Fwd = rtl ? ChevronLeft : ChevronRight
        const labelOf = (k: string) => subLabel[k] || (() => { for (const sec of Object.values(SUB_CATEGORIES as any) as any[]) if (sec?.[k]) return pick(sec[k]); return k })()
        const lk = openList
        const row = lk ? (rows.find(r => r[0] === lk) || [lk]) : []
        const all = lk ? rowNames(row) : []
        const keyOf: Record<string, string> = {}
        for (const k of row) for (const n of productsOfSub(k)) keyOf[n] = k
        const listOn = row.some(k => sel.has(k))
        const kept = lk ? keptIn(row) : 0
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/45" onClick={(e: any) => { if (e.target === e.currentTarget) setOpenType(null) }}>
            <div ref={typeSheetRef} role="dialog" aria-modal="true" aria-labelledby="swp-type-title"
              className="w-full sm:max-w-xl h-[85vh] sm:h-auto sm:max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-xl overflow-hidden">
              {!lk ? (
                <div key="lists" className="flex-1 min-h-0 flex flex-col animate-fade-in">
                  <div className="flex items-center justify-between gap-2 p-4 pb-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="flex items-center" aria-hidden="true">
                        {t.art.map((a, i) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={a} src={`/images/section-icons/${a}.webp`} alt="" className={`w-10 h-10 object-contain ${i > 0 ? '-ms-3' : ''}`} />
                        ))}
                      </span>
                      <span id="swp-type-title" className="font-bold text-[16px] leading-snug" style={{ color: NAVY }}>{pick(t)}</span>
                    </span>
                    <button type="button" onClick={() => setOpenType(null)} aria-label={L('Close', 'بند کریں', 'إغلاق')}
                      className="w-11 h-11 shrink-0 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100">
                      <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="px-4 flex items-center justify-between gap-2">
                    <p className="text-[13px] text-gray-600 py-2.5">{L('Open a list and choose its materials.', 'فہرست کھولیں اور اس کا سامان چنیں۔', 'افتح القائمة واختر موادّها.')}</p>
                    {someOn && (
                      <button type="button" disabled={disabled} onClick={() => clearType(t)}
                        className="min-h-[44px] px-2 text-[13px] font-bold text-[#B42318] underline shrink-0">
                        {L('Remove all', 'سب ہٹائیں', 'إلغاء الكل')}
                      </button>
                    )}
                  </div>
                  <ul className="flex-1 overflow-y-auto overscroll-contain px-4 pb-2 space-y-1.5" role="list" aria-labelledby="swp-type-title">
                    {rows.map(r => {
                      const k = r[0]
                      const on = r.some(x => sel.has(x))
                      const names = rowNames(r)
                      const n = names.length
                      const keptK = keptIn(r)
                      const label = labelOf(k)
                      return (
                        <li key={k} className={`flex items-stretch rounded-xl border-2 transition-colors ${on ? '' : 'border-gray-200 bg-white'}`}
                          style={on ? { borderColor: GOLD, background: 'rgba(212,165,67,0.08)' } : {}}>
                          {/* the tick only shows what was chosen inside the list (owner 2026-12-03: no ticking from outside) */}
                          <span className="w-11 shrink-0 grid place-items-center" aria-hidden="true">{on ? tickBox(true) : <span className="w-[22px]" />}</span>
                          {/* the row: opens the materials */}
                          <button type="button" disabled={disabled} onClick={() => setOpenList(k)}
                            className="flex-1 min-w-0 min-h-[60px] flex items-center gap-3 pe-1 text-start">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={specialtyImageUrl(k)} alt="" aria-hidden="true" loading="lazy"
                              onError={(e: any) => { const el = e.currentTarget; if (names[0] && !el.dataset.fb) { el.dataset.fb = '1'; el.src = productImageUrl(names[0], 96) } else el.style.visibility = 'hidden' }}
                              className="w-11 h-11 shrink-0 rounded-lg object-contain bg-white border border-gray-100" />
                            <span className="flex-1 min-w-0 text-[14px] leading-snug">
                              <span className="block font-bold" style={{ color: NAVY }}>{label}</span>
                              {n > 0 && <span className={`block text-[12.5px] ${on ? 'font-semibold text-[#8F6820]' : 'text-gray-500'}`}>
                                {on ? L(`${keptK} of ${n} chosen`, `${n} میں سے ${keptK} منتخب`, `${keptK} من ${n} مختارة`) : itemsLabel(n)}
                              </span>}
                            </span>
                            <Fwd className="w-5 h-5 shrink-0 text-gray-400" aria-hidden="true" />
                          </button>
                          {on && (
                            <button type="button" disabled={disabled} onClick={() => setGroups(r, false)}
                              aria-label={L(`Remove ${label}`, `${label} ہٹائیں`, `إزالة ${label}`)}
                              className="w-11 shrink-0 grid place-items-center text-gray-400 hover:text-[#B42318]">
                              <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  <div className="p-3 border-t border-gray-100" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
                    <button type="button" onClick={() => setOpenType(null)} className="w-full min-h-[48px] rounded-xl text-[15px] font-bold" style={{ background: GOLD, color: NAVY }}>
                      {L('Done', 'ہو گیا', 'تم')}
                    </button>
                  </div>
                </div>
              ) : (
                <div key={'list-' + lk} className="flex-1 min-h-0 flex flex-col animate-slide-in">
                  <div className="flex items-center gap-1 p-3 pb-2">
                    <button type="button" onClick={() => setOpenList(null)} aria-label={L('Back to the lists', 'فہرستوں پر واپس', 'رجوع إلى القوائم')}
                      className="w-11 h-11 shrink-0 grid place-items-center rounded-full text-[#0B2438] hover:bg-gray-100">
                      <Back className="w-6 h-6" aria-hidden="true" />
                    </button>
                    <span className="min-w-0 flex-1">
                      <span id="swp-type-title" className="block font-bold text-[16px] leading-snug truncate" style={{ color: NAVY }}>{labelOf(lk)}</span>
                      <span className="block text-[12px] text-gray-500">{pick(t)} · {listOn ? L(`${kept} of ${all.length} chosen`, `${all.length} میں سے ${kept} منتخب`, `${kept} من ${all.length} مختارة`) : itemsLabel(all.length)}</span>
                    </span>
                    <button type="button" disabled={disabled} onClick={() => setGroups(row, !(listOn && kept === all.length))}
                      className="min-h-[44px] px-2 text-[13px] font-bold text-[#8F6820] underline shrink-0">
                      {listOn && kept === all.length ? L('Clear all', 'سب ہٹائیں', 'إلغاء الكل') : L('Select all', 'سب منتخب کریں', 'اختر الكل')}
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-2">
                    {all.length === 0
                      ? <p className="p-3 text-[13px] text-gray-600">{L('This list has no separate materials; tick the whole list.', 'اس فہرست میں الگ اشیاء نہیں؛ پوری فہرست منتخب کریں۔', 'لا مواد منفصلة في هذه القائمة؛ علِّم القائمة كلها.')}</p>
                      : <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-labelledby="swp-type-title">
                          {all.map(n => {
                            const checked = sel.has(keyOf[n]) && !excl.has(n)
                            return (
                              <button key={n} type="button" role="checkbox" aria-checked={checked} disabled={disabled} onClick={() => toggleProduct(keyOf[n], n)}
                                className={`relative flex flex-col items-center text-center gap-1.5 p-2 pt-2.5 min-h-[124px] rounded-xl border-2 transition-colors ${checked ? '' : 'border-gray-200 bg-white'}`}
                                style={checked ? { borderColor: GOLD, background: 'rgba(212,165,67,0.08)' } : {}}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <span className="relative w-16 h-16 rounded-lg bg-gray-50 grid place-items-center overflow-hidden" aria-hidden="true">
                                  <Package className="w-7 h-7 text-gray-300 absolute" />
                                  <img src={productImageUrl(n, 160)} alt="" loading="lazy" onError={(e: any) => { e.currentTarget.style.visibility = 'hidden' }}
                                    className="relative w-16 h-16 object-contain bg-white" />
                                </span>
                                <span className={`text-[12.5px] leading-snug line-clamp-2 ${checked ? 'font-bold text-[#071827]' : 'text-gray-700'}`}>{getProductLabel(n, locale)}</span>
                                <span className="absolute top-1.5 start-1.5">{tickBox(checked, 'sm')}</span>
                              </button>
                            )
                          })}
                        </div>}
                  </div>
                  <div className="p-3 border-t border-gray-100" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
                    <button type="button" onClick={() => setOpenList(null)} className="w-full min-h-[48px] rounded-xl text-[15px] font-bold" style={{ background: GOLD, color: NAVY }}>
                      {L('Done', 'ہو گیا', 'تم')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* search across every section */}
      <div className="mt-3">
        <p className="text-[12.5px] font-semibold text-gray-700 mb-1">{independent ? L('Something missing? Type the material name:', 'کچھ رہ گیا؟ سامان کا نام لکھیں:', 'ينقصك شيء؟ اكتب اسم المادة:') : L('Something missing, or you sell one item? Type its name:', 'کچھ رہ گیا یا ایک ہی چیز بیچتے ہیں؟ اس کا نام لکھیں:', 'ينقصك شيء، أو تبيع مادة بعينها؟ اكتب اسمها:')}</p>
        <label htmlFor="swp-search" className="sr-only">{independent ? L('Search what you price', 'جس کی قیمت دیتے ہیں تلاش کریں', 'ابحث عمّا تسعّره') : L('Search what you sell', 'جو بیچتے ہیں تلاش کریں', 'ابحث عمّا تبيعه')}</label>
        <div className="relative">
          <Search className="w-[18px] h-[18px] absolute top-1/2 -translate-y-1/2 start-3 text-gray-400 pointer-events-none" aria-hidden="true" />
          <input id="swp-search" type="search" value={query} onChange={(e: any) => setQuery(e.target.value)} autoComplete="off"
            placeholder={independent ? L('Type what you price: nails, heater, tiles…', 'جس کی قیمت دیتے ہیں لکھیں: کیل، ہیٹر، ٹائل…', 'اكتب ما تسعّره: مسامير، سخان، بلاط…') : L('Type what you sell: nails, heater, tiles…', 'جو بیچتے ہیں لکھیں: کیل، ہیٹر، ٹائل…', 'اكتب ما تبيعه: مسامير، سخان، بلاط…')}
            className="w-full min-h-[48px] rounded-xl border-2 border-gray-200 bg-white ps-10 pe-10 text-[14px] focus:outline-none focus:border-[#D4A543]" />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label={L('Clear the search', 'تلاش صاف کریں', 'مسح البحث')}
              className="absolute top-1/2 -translate-y-1/2 end-1 w-10 h-10 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {normalizeText(query).trim().length >= 2 && (
          <div className="mt-1.5 rounded-xl border border-gray-200 bg-white p-1.5" role="group" aria-label={L('Search results', 'تلاش کے نتائج', 'نتائج البحث')}>
            {hits.length === 0 ? (
              <p className="px-2 py-2 text-[13px] text-gray-600">{L('Nothing found. Try another word, or open the sections below.', 'کچھ نہیں ملا۔ کوئی اور لفظ آزمائیں یا نیچے سیکشن کھولیں۔', 'لم نجد شيئاً. جرّب كلمة أخرى، أو افتح الأقسام أدناه.')}</p>
            ) : (<>
              <p className="px-2 pt-1 pb-1.5 text-[12px] text-gray-600">{independent ? L('Tick what you price.', 'جس کی قیمت دیتے ہیں اسے منتخب کریں۔', 'علِّم ما تسعّره.') : L('Tick what you sell.', 'جو بیچتے ہیں اسے منتخب کریں۔', 'علِّم ما تبيعه.')}</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {hits.map(h => {
                  const checked = h.kind === 'list' ? sel.has(h.key) : sel.has(h.key) && !excl.has(h.name)
                  const where = h.kind === 'list'
                    ? `${L('whole list', 'پوری فہرست', 'القائمة كلها')} · ${sectionName(h.sec, locale)}`
                    : `${subLabel[h.key] || h.key} · ${sectionName(h.sec, locale)}`
                  return (
                    <li key={h.kind === 'list' ? `l:${h.key}` : `i:${h.key}|${h.name}`}>
                      <button type="button" role="checkbox" aria-checked={checked} disabled={disabled}
                        onClick={() => (h.kind === 'list' ? setGroups([h.key], !sel.has(h.key)) : toggleProduct(h.key, h.name))}
                        className="w-full flex items-center gap-2.5 min-h-[48px] px-2 rounded-lg text-start hover:bg-gray-50">
                        {tickBox(checked, 'sm')}
                        <span className="min-w-0 leading-snug">
                          <span className={`block text-[13.5px] ${h.kind === 'list' ? 'font-bold' : 'font-semibold'}`} style={{ color: NAVY }}>
                            {h.kind === 'list' ? (subLabel[h.key] || h.key) : getProductLabel(h.name, locale)}
                          </span>
                          <span className="block text-[11.5px] text-gray-500">{where}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>)}
          </div>
        )}
      </div>

      {/* «عدّل بالتفصيل»: the sections, their lists and materials */}
      <button type="button" onClick={() => { setShowDetail(v => !v); if (showDetail) closeSection() }} aria-expanded={showDetail} aria-controls="swp-detail"
        className="mt-3 w-full min-h-[48px] flex items-center justify-between gap-2 rounded-xl border-2 border-[#0B2438]/15 bg-white px-3.5 text-start hover:border-[#D4A543]">
        <span className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 shrink-0 text-[#8F6820]" aria-hidden="true" />
          <span className="text-[14px] font-bold" style={{ color: NAVY }}>{L('Adjust in detail', 'تفصیل سے ترمیم کریں', 'عدّل بالتفصيل')}</span>
          <span className="text-[12px] text-gray-500 truncate">{L('sections, lists and materials', 'سیکشن، فہرستیں اور اشیاء', 'الأقسام والقوائم والمواد')}</span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-gray-500 transition-transform ${showDetail ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {showDetail && (
        <div id="swp-detail" className="mt-2.5">
          {/* the sections */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5" role="group" aria-label={question}>
            {BROWSE_SECTIONS.map(s => {
              const have = (keysBySection[s.key] || []).filter(k => sel.has(k)).length
              const on = have > 0
              const open = openSec === s.key
              return (
                <button key={s.key} ref={el => { cardRefs.current[s.key] = el }} type="button" disabled={disabled} onClick={() => openSection(s.key)}
                  aria-expanded={open} aria-controls={open ? 'swp-section' : undefined}
                  aria-label={`${pick(s)}${on ? ` (${listsLabel(have)})` : ''}`}
                  className={`relative flex flex-col items-center text-center gap-1 p-3 pt-3.5 min-h-[128px] rounded-2xl border-2 transition-all disabled:cursor-default ${on || open ? 'shadow-sm' : 'bg-white border-gray-200 hover:border-[#D4A543]/60'}`}
                  style={on ? { borderColor: GOLD, background: 'rgba(212,165,67,0.09)' } : open ? { borderColor: '#0B2438', background: '#fff' } : {}}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/images/section-icons/${s.key}.webp`} alt="" aria-hidden="true" loading="lazy" className="w-14 h-14 object-contain" />
                  <span className="font-bold text-[13.5px] leading-snug" style={{ color: NAVY }}>{pick(s)}</span>
                  {on
                    ? <span className="text-[12px] font-bold text-[#8F6820]">{listsLabel(have)}</span>
                    : <span className="text-[12px] text-gray-500 leading-snug line-clamp-2">{pick(s.hint)}</span>}
                  {on && (
                    <span className="absolute top-2 end-2 w-6 h-6 grid place-items-center rounded-full" style={{ background: GOLD, color: NAVY }} aria-hidden="true">
                      <Check className="w-4 h-4" strokeWidth={2.5} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* the open section: a panel under the grid, a sheet on phones */}
          {openSec && !isPhone && (
            <div ref={panelRef} id="swp-section" role="region" aria-labelledby={`swp-title-${openSec}`}
              onKeyDown={(e: any) => { if (e.key === 'Escape') { e.stopPropagation(); escape() } }}
              className="mt-3 rounded-2xl border-2 p-3.5 bg-white" style={{ borderColor: 'rgba(212,165,67,0.55)' }}>
              {sectionBody(openSec)}
            </div>
          )}
          {openSec && isPhone && (
            <div className="fixed inset-0 z-50 flex items-end bg-black/45" onClick={(e: any) => { if (e.target === e.currentTarget) closeSection() }}>
              <div ref={sheetRef} id="swp-section" role="dialog" aria-modal="true" aria-labelledby={`swp-title-${openSec}`}
                className="w-full max-h-[88vh] flex flex-col rounded-t-2xl bg-white shadow-xl">
                <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-2">{sectionBody(openSec)}</div>
                <div className="p-3 border-t border-gray-100" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
                  <button type="button" onClick={closeSection} className="w-full min-h-[48px] rounded-xl text-[15px] font-bold" style={{ background: GOLD, color: NAVY }}>
                    {L('Done', 'ہو گیا', 'تم')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* the live line */}
      <div role="status" aria-live="polite" className={`mt-3 rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed border ${chosenOrdered.length ? 'bg-[#0B2438]/5 border-[#0B2438]/10 text-[#0B2438]' : 'bg-warn-bg border-warn-border text-warn-text font-semibold'}`}>
        {chosenOrdered.length ? (<>
          <b>{L('You will receive requests for: ', 'آپ کو ان کی درخواستیں ملیں گی: ', 'ستصلك طلبات: ')}</b>{shownNames.join(sep)}
          {moreNames > 0 && L(` and ${moreNames} more`, ` اور ${moreNames} مزید`, ` و${listsLabel(moreNames)} أخرى`)}
          {matches != null && matches > 0 && (
            <span className="block mt-0.5 font-semibold text-[#8F6820]">
              {L(`${matches} open request${matches === 1 ? '' : 's'} match your choice now.`, `ابھی ${matches} کھلی درخواستیں آپ کے انتخاب سے ملتی ہیں۔`, `يطابق اختيارك الآن ${arCount(matches, 'طلبٌ مفتوح واحد', 'طلبان مفتوحان', 'طلبات مفتوحة', 'طلباً مفتوحاً')}.`)}
            </span>
          )}
        </>) : (independent
          ? L('Choose what you usually price, search, or tick at least one list in the sections; no requests reach you until you do.', 'جس کی عام طور پر قیمت دیتے ہیں اسے چنیں، تلاش کریں، یا سیکشن میں کم از کم ایک فہرست منتخب کریں؛ اس کے بغیر کوئی درخواست نہیں آئے گی۔', 'اختر ما تسعّره عادةً، أو ابحث، أو علِّم قائمة واحدة على الأقل في الأقسام، فلن تصلك طلبات قبل ذلك.')
          : L('Choose your shop type, search, or tick at least one list in the sections; no requests reach you until you do.', 'اپنی دکان کی قسم چنیں، تلاش کریں، یا سیکشن میں کم از کم ایک فہرست منتخب کریں؛ اس کے بغیر کوئی درخواست نہیں آئے گی۔', 'اختر نوع محلك، أو ابحث، أو علِّم قائمة واحدة على الأقل في الأقسام، فلن تصلك طلبات قبل ذلك.'))}
      </div>

      {extra && <div className="mt-3">{extra}</div>}
    </div>
  )
}

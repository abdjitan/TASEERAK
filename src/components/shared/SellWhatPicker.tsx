'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { productImageUrl, specialtyImageUrl } from '@/lib/productImage'
import { createClient } from '@/lib/supabase/client'
import { SUB_CATEGORIES, hydrateTaxonomy, getProductLabel, taxonomyVersion, catalogOrder } from '@/types'
import { BROWSE_SECTIONS, pickerSubsOfSection, productsOfSub, type BrowseSection } from '@/lib/browseCategories'
import { twinRows } from '@/lib/supplierPacks'
import { Package, Trash2 } from 'lucide-react'
import { sectionName, sectorsFor } from '@/lib/sellers'
import { normalizeText } from '@/lib/normalize'
import { arCount, arMaterials } from '@/lib/text'

// «ماذا تبيع؟» — the one way a seller chooses what he sells, used by onboarding and /supplier/specialties.
// Fourth version (owner 2026-12-03): one way only. The browse sections (the same 9 the buyer sees) are cards;
// a card opens a sheet from the bottom with the section's lists (picture, «N مواد», a bin to remove a chosen
// list, «إلغاء الكل»); a list opens its materials sliding in from the side, as picture cards with «اختر الكل».
// Choosing happens inside a list only. An engineering list and its shop twin show as one row (twinRows).
// Below: a search box over material names and list names / keywords; a result is ticked in place.
// The earlier shop-kind cards and «عدّل بالتفصيل» are gone (two ways to the same lists confused sellers).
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

type SearchHit = { kind: 'list'; key: string; sec: BrowseSection } | { kind: 'item'; key: string; name: string; sec: BrowseSection }

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function SellWhatPicker({ specialties, onChange, excluded = [], onExcludedChange, locale, independent = false, disabled = false, showMatches = false, extra }: Props) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (o: { ar: string; en: string; ur: string }) => (locale === 'en' ? o.en : locale === 'ur' ? o.ur : o.ar)
  const [ver, setVer] = useState(0)
  const [openSec, setOpenSec] = useState<BrowseSection | null>(null)
  const [feed, setFeed] = useState<any[] | null>(null)
  const [query, setQuery] = useState('')
  // second level inside the section sheet: one list's materials, with pictures (owner 2026-12-03)
  const [openList, setOpenList] = useState<string | null>(null)
  const cardRefs = useRef<Partial<Record<BrowseSection, HTMLButtonElement | null>>>({})
  const sheetRef = useRef<HTMLDivElement | null>(null)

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

  // a section: on as soon as one of its lists is chosen
  const secSome = (sec: BrowseSection) => (keysBySection[sec] || []).filter(k => sel.has(k)).length
  // «إلغاء الكل» of a section: untick every list of it (choosing happens inside a list; outside only removes)
  function clearSection(sec: BrowseSection) { setGroups((keysBySection[sec] || []).filter(k => sel.has(k)), false) }

  // the section sheet: focus inside, Escape goes back one level, no page scroll behind it
  useEffect(() => {
    if (!openSec) return
    sheetRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); if (openListRef.current) setOpenList(null); else closeSection() } }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [openSec]) // eslint-disable-line react-hooks/exhaustive-deps
  const openListRef = useRef(openList)
  openListRef.current = openList
  useEffect(() => { setOpenList(null) }, [openSec])
  // focus the first control of the level that just opened
  useEffect(() => { if (openSec) setTimeout(() => sheetRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus(), 0) }, [openList]) // eslint-disable-line react-hooks/exhaustive-deps
  function closeSection() {
    const sec = openSec
    setOpenSec(null)
    if (sec) setTimeout(() => cardRefs.current[sec]?.focus(), 0)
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

  return (
    <div>
      {/* the sections (owner 2026-12-03: one way only, the sections; a section opens its lists in a sheet
          from the bottom, a list opens its materials sliding in from the side) */}
      <div className="mb-1.5">
        <h3 id="swp-sec-title" className="font-bold text-[15px]" style={{ color: NAVY }}>
          {independent ? L('Choose the sections you price', 'جن سیکشن کی قیمت دیتے ہیں انہیں چنیں', 'اختر الأقسام التي تسعّرها') : L('Choose the sections you have', 'آپ کے پاس موجود سیکشن چنیں', 'اختر الأقسام الموجودة عندك')}
        </h3>
        <p className="text-[12.5px] text-gray-600">{L('Tap a section, open its lists, choose the materials, then press «Done». Requests for what you pick reach you; you can change it later.', 'سیکشن دبائیں، اس کی فہرستیں کھولیں، اشیاء چنیں اور «ہو گیا» دبائیں۔ جو چنیں گے اس کی درخواستیں آپ تک پہنچیں گی؛ بعد میں بدل سکتے ہیں۔', 'اضغط القسم وافتح قوائمه واختر المواد، ثم اضغط «تم». تصلك طلبات ما تختاره، ويمكنك تعديله بعد ذلك.')}</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2" role="group" aria-labelledby="swp-sec-title" aria-label={question}>
        {BROWSE_SECTIONS.map(s => {
          const some = secSome(s.key)
          const on = some > 0
          return (
            <button key={s.key} ref={el => { cardRefs.current[s.key] = el }} type="button" disabled={disabled} onClick={() => setOpenSec(s.key)} aria-haspopup="dialog"
              aria-label={`${pick(s)}${on ? ` (${listsLabel(some)})` : ''}`}
              className={`relative flex flex-col items-start text-start gap-1 p-3 min-h-[92px] rounded-2xl border-2 transition-all disabled:cursor-default ${on ? 'shadow-sm' : 'bg-white border-gray-200 hover:border-[#D4A543]/60'}`}
              style={on ? { borderColor: GOLD, background: 'rgba(212,165,67,0.10)' } : {}}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/images/section-icons/${s.key}.webp`} alt="" aria-hidden="true" loading="lazy" className="w-12 h-12 object-contain drop-shadow-sm" />
              <span className="font-bold text-[13.5px] leading-snug" style={{ color: NAVY }}>{pick(s)}</span>
              {on
                ? <span className="text-[11.5px] font-bold text-[#8F6820] leading-snug">{listsLabel(some)}</span>
                : <span className="text-[11.5px] text-gray-500 leading-snug line-clamp-2">{pick(s.hint)}</span>}
              {on && (
                <span className="absolute top-2 end-2 w-6 h-6 grid place-items-center rounded-full" style={{ background: GOLD, color: NAVY }} aria-hidden="true">
                  <Check className="w-4 h-4" strokeWidth={2.5} />
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* the section sheet: level 1 = the section's lists (picture, count, a tap opens it, a bin removes it);
          level 2 = one list's materials as picture cards, sliding in from the side */}
      {openSec && (() => {
        const sec = openSec
        const rows = twinRows(keysBySection[sec] || [])
        const someOn = secSome(sec) > 0
        const rtl = locale === 'ar' || locale === 'ur'
        const Back = rtl ? ChevronRight : ChevronLeft
        const Fwd = rtl ? ChevronLeft : ChevronRight
        const labelOf = (k: string) => subLabel[k] || (() => { for (const x of Object.values(SUB_CATEGORIES as any) as any[]) if (x?.[k]) return pick(x[k]); return k })()
        // a row = one list, or a list with its shop twin (PICKER_TWINS); materials of all its keys
        const rowNames = (row: string[]) => (row.length === 1 ? productsOfSub(row[0]) : row.flatMap(k => productsOfSub(k)).sort(catalogOrder))
        const keptIn = (row: string[]) => row.reduce((n, k) => n + (sel.has(k) ? productsOfSub(k).filter(x => !excl.has(x)).length : 0), 0)
        const lk = openList
        const row = lk ? (rows.find(r => r[0] === lk) || [lk]) : []
        const all = lk ? rowNames(row) : []
        const keyOf: Record<string, string> = {}
        for (const k of row) for (const n of productsOfSub(k)) keyOf[n] = k
        const listOn = row.some(k => sel.has(k))
        const kept = lk ? keptIn(row) : 0
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/45" onClick={(e: any) => { if (e.target === e.currentTarget) closeSection() }}>
            <div ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="swp-sheet-title"
              className="w-full sm:max-w-xl h-[85vh] sm:h-auto sm:max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-xl overflow-hidden animate-slide-up">
              {!lk ? (
                <div key="lists" className="flex-1 min-h-0 flex flex-col animate-fade-in">
                  <div className="flex items-center justify-between gap-2 p-4 pb-2">
                    <span className="flex items-center gap-2 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/images/section-icons/${sec}.webp`} alt="" aria-hidden="true" className="w-10 h-10 shrink-0 object-contain" />
                      <span id="swp-sheet-title" className="font-bold text-[16px] leading-snug" style={{ color: NAVY }}>{sectionName(sec, locale)}</span>
                    </span>
                    <button type="button" onClick={closeSection} aria-label={L('Close', 'بند کریں', 'إغلاق')}
                      className="w-11 h-11 shrink-0 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100">
                      <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="px-4 flex items-center justify-between gap-2">
                    <p className="text-[13px] text-gray-600 py-2.5">{L('Open a list and choose its materials.', 'فہرست کھولیں اور اس کا سامان چنیں۔', 'افتح القائمة واختر موادّها.')}</p>
                    {someOn && (
                      <button type="button" disabled={disabled} onClick={() => clearSection(sec)}
                        className="min-h-[44px] px-2 text-[13px] font-bold text-[#B42318] underline shrink-0">
                        {L('Remove all', 'سب ہٹائیں', 'إلغاء الكل')}
                      </button>
                    )}
                  </div>
                  <ul className="flex-1 overflow-y-auto overscroll-contain px-4 pb-2 space-y-1.5" role="list" aria-labelledby="swp-sheet-title">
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
                          {/* the tick only shows what was chosen inside the list (no ticking from outside) */}
                          <span className="w-11 shrink-0 grid place-items-center" aria-hidden="true">{on ? tickBox(true) : <span className="w-[22px]" />}</span>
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
                    <button type="button" onClick={closeSection} className="w-full min-h-[48px] rounded-xl text-[15px] font-bold" style={{ background: GOLD, color: NAVY }}>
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
                      <span id="swp-sheet-title" className="block font-bold text-[16px] leading-snug truncate" style={{ color: NAVY }}>{labelOf(lk)}</span>
                      <span className="block text-[12px] text-gray-500">{sectionName(sec, locale)} · {listOn ? L(`${kept} of ${all.length} chosen`, `${all.length} میں سے ${kept} منتخب`, `${kept} من ${all.length} مختارة`) : itemsLabel(all.length)}</span>
                    </span>
                    <button type="button" disabled={disabled} onClick={() => setGroups(row, !(listOn && kept === all.length))}
                      className="min-h-[44px] px-2 text-[13px] font-bold text-[#8F6820] underline shrink-0">
                      {listOn && kept === all.length ? L('Clear all', 'سب ہٹائیں', 'إلغاء الكل') : L('Select all', 'سب منتخب کریں', 'اختر الكل')}
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-2">
                    {all.length === 0
                      ? <p className="p-3 text-[13px] text-gray-600">{L('This list has no separate materials; use «Select all».', 'اس فہرست میں الگ اشیاء نہیں؛ «سب منتخب کریں» دبائیں۔', 'لا مواد منفصلة في هذه القائمة؛ اضغط «اختر الكل».')}</p>
                      : <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-labelledby="swp-sheet-title">
                          {all.map(n => {
                            const checked = sel.has(keyOf[n]) && !excl.has(n)
                            return (
                              <button key={n} type="button" role="checkbox" aria-checked={checked} disabled={disabled} onClick={() => toggleProduct(keyOf[n], n)}
                                className={`relative flex flex-col items-center text-center gap-1.5 p-2 pt-2.5 min-h-[124px] rounded-xl border-2 transition-colors ${checked ? '' : 'border-gray-200 bg-white'}`}
                                style={checked ? { borderColor: GOLD, background: 'rgba(212,165,67,0.08)' } : {}}>
                                <span className="relative w-16 h-16 rounded-lg bg-gray-50 grid place-items-center overflow-hidden" aria-hidden="true">
                                  <Package className="w-7 h-7 text-gray-300 absolute" />
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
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
              <p className="px-2 py-2 text-[13px] text-gray-600">{L('Nothing found. Try another word, or open the sections above.', 'کچھ نہیں ملا۔ کوئی اور لفظ آزمائیں یا اوپر سیکشن کھولیں۔', 'لم نجد شيئاً. جرّب كلمة أخرى، أو افتح الأقسام أعلاه.')}</p>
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
          ? L('Open a section and choose at least one material you price, or search; no requests reach you until you do.', 'کوئی سیکشن کھولیں اور کم از کم ایک چیز چنیں جس کی قیمت دیتے ہیں، یا تلاش کریں؛ اس کے بغیر کوئی درخواست نہیں آئے گی۔', 'افتح قسماً واختر مادة واحدة على الأقل تسعّرها، أو ابحث، فلن تصلك طلبات قبل ذلك.')
          : L('Open a section and choose at least one material, or search; no requests reach you until you do.', 'کوئی سیکشن کھولیں اور کم از کم ایک چیز چنیں، یا تلاش کریں؛ اس کے بغیر کوئی درخواست نہیں آئے گی۔', 'افتح قسماً واختر مادة واحدة على الأقل، أو ابحث، فلن تصلك طلبات قبل ذلك.'))}
      </div>

      {extra && <div className="mt-3">{extra}</div>}
    </div>
  )
}


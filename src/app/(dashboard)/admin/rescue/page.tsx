'use client'
// «طلبات تحتاج مساعدة» (owner 2026-12-07 review, week-1 item 3; migration 321). Open requests with
// fewer than 3 offers, no offer first then the oldest. For each: who was sent it, the buyer (tap to
// call), and suggested sellers (what they sell matches, nearest first, with tap-to-call). «أرسل له
// الطلب» makes the seller a recipient (he may price it even outside his range) and notifies him.

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import PageLoader from '@/components/shared/PageLoader'
import { useTranslation } from '@/i18n'

export default function AdminRescuePage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<any[]>([])
  const [filter, setFilter] = useState<'none' | 'few' | 'all'>('none')
  const [open, setOpen] = useState<string>('')
  const [cands, setCands] = useState<Record<string, any[]>>({})
  const [search, setSearch] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function load() {
    const { data, error } = await createClient().rpc('admin_rfqs_needing_help')
    if (error) { setMsg({ ok: false, text: L('Could not load the requests.', 'درخواستیں لوڈ نہیں ہو سکیں۔', 'تعذّر تحميل الطلبات.') }); return }
    setRows((data as any[]) || [])
  }

  useEffect(() => {
    (async () => {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { window.location.href = '/login'; return }
      const { data: ok } = await sb.rpc('is_admin')
      if (ok !== true) { window.location.href = '/'; return }
      await load()
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadCands(id: string, q?: string) {
    const { data, error } = await createClient().rpc('admin_rfq_supplier_candidates', { p_rfq_id: id, p_search: q || null })
    if (error) { setMsg({ ok: false, text: L('Could not load sellers.', 'سپلائرز لوڈ نہیں ہو سکے۔', 'تعذّر تحميل الموردين.') }); return }
    setCands((m) => ({ ...m, [id]: (data as any[]) || [] }))
  }

  function toggle(id: string) {
    if (open === id) { setOpen(''); return }
    setOpen(id)
    if (!cands[id]) loadCands(id)
  }

  async function send(rfqId: string, supplierId: string, name: string) {
    setBusy(supplierId); setMsg(null)
    const { error } = await createClient().rpc('admin_send_rfq_to_supplier', { p_rfq_id: rfqId, p_supplier_id: supplierId })
    setBusy('')
    if (error) { setMsg({ ok: false, text: error.message || L('Could not send.', 'نہیں بھیجا جا سکا۔', 'تعذّر الإرسال.') }); return }
    setMsg({ ok: true, text: L(`Sent to ${name}.`, `${name} کو بھیج دیا گیا۔`, `أُرسل الطلب إلى ${name}.`) })
    await Promise.all([loadCands(rfqId, search[rfqId]), load()])
  }

  if (loading) return <PageLoader />
  const shown = rows.filter((r: any) => filter === 'all' || (filter === 'none' ? r.offers === 0 : r.offers > 0))
  const none = rows.filter((r: any) => r.offers === 0).length
  const ago = (d: string) => {
    const h = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 3600000))
    return h < 1 ? L('under an hour ago', 'ایک گھنٹے سے کم', 'منذ أقل من ساعة') : h < 48 ? L(`${h} h ago`, `${h} گھنٹے پہلے`, `منذ ${h} ساعة`) : L(`${Math.round(h / 24)} days ago`, `${Math.round(h / 24)} دن پہلے`, `منذ ${Math.round(h / 24)} يوم`)
  }
  const left = (d: string | null) => {
    if (!d) return ''
    const h = Math.round((new Date(d).getTime() - Date.now()) / 3600000)
    return h <= 0 ? '' : h < 48 ? L(`closes in ${h} h`, `${h} گھنٹے میں بند`, `يُغلق بعد ${h} ساعة`) : L(`closes in ${Math.round(h / 24)} days`, `${Math.round(h / 24)} دن میں بند`, `يُغلق بعد ${Math.round(h / 24)} يوم`)
  }
  const tel = (p: string) => 'tel:' + String(p || '').replace(/[^\d+]/g, '')
  // WhatsApp from the admin's own phone, with the request ready to send (free; no Meta template needed)
  const wa = (p: string, r: any) => {
    let d = String(p || '').replace(/\D/g, '')
    if (d.startsWith('00')) d = d.slice(2)
    if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1)
    else if (/^5\d{8}$/.test(d)) d = '966' + d
    const where = [r.city, r.region].filter(Boolean).join('، ')
    const text = `السلام عليكم، معك فريق تسعيرك.\nلدينا طلب تسعير على «${r.label || 'مواد'}»${where ? ' في ' + where : ''} ينتظر عرض سعر.\nيمكنك الاطلاع عليه وتسعيره من هنا:\nhttps://taseerak.com/supplier/dashboard/rfq/${r.id}`
    return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
  }
  const kind = (c: any) => ['individual', 'broker', 'price_agent'].includes(c.provider_type) ? L('Pricing agent', 'قیمت ایجنٹ', 'وسيط تسعير')
    : c.supplier_tier === 'shop' ? L('Shop', 'دکان', 'محل') : L('Company', 'کمپنی', 'شركة')

  return (
    <AppShell title={L('Requests needing help', 'مدد کی منتظر درخواستیں', 'طلبات تحتاج مساعدة')} nav={getNav('admin', locale, '/admin/rescue')} dir={dir}>
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <h1 className="text-xl font-extrabold text-navy">{L('Requests needing help', 'مدد کی منتظر درخواستیں', 'طلبات تحتاج مساعدة')}</h1>
          <p className="text-sm text-gray-500 mt-1">{L('Open requests with fewer than 3 offers. Call a suitable seller, then send him the request: he is notified and may price it even outside his usual range.', '3 سے کم آفرز والی کھلی درخواستیں۔ مناسب سپلائر کو کال کریں، پھر اسے درخواست بھیجیں: اسے اطلاع ملے گی اور وہ اپنی حد سے باہر بھی قیمت دے سکتا ہے۔', 'طلبات مفتوحة وصلها أقل من 3 عروض. اتصل بمورد مناسب، ثم أرسل إليه الطلب: يصله إشعار ويمكنه تسعيره حتى خارج نطاقه المعتاد.')}</p>
          <div className="flex gap-2 mt-3 flex-wrap text-xs">
            {(['none', 'few', 'all'] as const).map((s) => (
              <button key={s} type="button" onClick={() => setFilter(s)} className={`min-h-[36px] px-3 py-1.5 rounded-lg border ${filter === s ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'border-gray-200 text-gray-600'}`}>
                {s === 'none' ? `${L('No offer', 'کوئی آفر نہیں', 'بلا عروض')} (${none})`
                  : s === 'few' ? `${L('1–2 offers', '1–2 آفرز', 'عرض أو عرضان')} (${rows.length - none})`
                  : `${L('All', 'سب', 'الكل')} (${rows.length})`}
              </button>
            ))}
          </div>
          {msg && <div className={`mt-3 text-sm ${msg.ok ? 'text-[#0F6E56]' : 'text-red-600'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>}
        </div>

        {shown.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center text-sm text-gray-500">{L('Nothing needs help right now.', 'ابھی کسی درخواست کو مدد کی ضرورت نہیں۔', 'لا توجد طلبات تحتاج مساعدة الآن.')}</div>
        ) : shown.map((r: any) => (
          <div key={r.id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-[#071827]">{r.label}</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${r.offers === 0 ? 'bg-red-50 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                {r.offers === 0 ? L('No offer', 'کوئی آفر نہیں', 'بلا عروض') : L(`${r.offers} offer(s)`, `${r.offers} آفر`, r.offers === 1 ? 'عرض واحد' : 'عرضان')}
              </span>
              <span className="text-xs text-gray-500 ms-auto">{ago(r.created_at)}{left(r.expires_at) ? ' · ' + left(r.expires_at) : ''}</span>
            </div>
            <div className="text-xs text-gray-600 flex flex-wrap gap-x-4 gap-y-1">
              <span>{[r.city, r.region].filter(Boolean).join('، ') || L('No city', 'شہر نہیں', 'بلا مدينة')}</span>
              <span>{L('Items', 'اشیاء', 'المواد')}: {r.item_count}</span>
              <span>{L('Sent to', 'بھیجی گئی', 'أُرسل إلى')}: {r.recipients} {L('sellers', 'سپلائرز', 'مورد')}</span>
              <span>{L('Buyer', 'خریدار', 'المشتري')}: <a href={`/admin/users/${r.buyer_id}`} className="underline">{r.buyer_name || '—'}</a>
                {r.buyer_phone && <> · <a href={tel(r.buyer_phone)} dir="ltr" className="font-bold text-[#8F6820] underline">{r.buyer_phone}</a></>}
              </span>
            </div>
            {Array.isArray(r.items) && r.items.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {r.items.map((n: string, i: number) => <span key={i} className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-xs">{n}</span>)}
                {r.item_count > r.items.length && <span className="text-xs text-gray-500">+{r.item_count - r.items.length}</span>}
              </div>
            )}
            <button type="button" onClick={() => toggle(r.id)} aria-expanded={open === r.id} className="min-h-[40px] px-4 rounded-lg bg-[#D4A543] text-[#071827] text-sm font-bold">
              {open === r.id ? L('Hide sellers', 'سپلائرز چھپائیں', 'إخفاء الموردين') : L('Find a seller', 'سپلائر تلاش کریں', 'ابحث عن مورد')}
            </button>
            {open === r.id && (
              <div className="space-y-2 border-t border-gray-100 pt-3">
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); loadCands(r.id, search[r.id]) }}>
                  <label htmlFor={`q-${r.id}`} className="sr-only">{L('Search sellers', 'سپلائر تلاش', 'ابحث عن مورد')}</label>
                  <input id={`q-${r.id}`} value={search[r.id] || ''} onChange={(e) => setSearch((m) => ({ ...m, [r.id]: e.target.value }))}
                    placeholder={L('Name, phone or city (empty = suggested)', 'نام، فون یا شہر (خالی = تجویز کردہ)', 'الاسم أو الجوال أو المدينة (فارغ = المقترحون)')}
                    className="flex-1 min-h-[40px] rounded-lg border border-gray-200 px-3 text-sm" />
                  <button type="submit" className="min-h-[40px] px-4 rounded-lg border border-gray-300 text-gray-700 text-sm font-bold">{L('Search', 'تلاش', 'بحث')}</button>
                </form>
                {!cands[r.id] ? <div className="text-xs text-gray-500">{L('Loading…', 'لوڈ ہو رہا ہے…', 'جارٍ التحميل…')}</div>
                  : cands[r.id].length === 0 ? <div className="text-xs text-gray-500">{L('No seller found.', 'کوئی سپلائر نہیں ملا۔', 'لا يوجد مورد مطابق.')}</div>
                  : cands[r.id].map((c: any) => (
                    <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 px-3 py-2 text-sm">
                      <a href={`/admin/users/${c.id}`} className="font-bold text-[#071827] underline">{c.name || '—'}</a>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-xs">{kind(c)}</span>
                      {c.verified && <span className="px-2 py-0.5 rounded-full bg-green-50 text-green-800 text-xs font-bold">{L('Verified', 'تصدیق شدہ', 'موثّق')}</span>}
                      {c.matches > 0 ? <span className="text-xs text-[#0F6E56] font-bold">{L(`sells ${c.matches} of the items`, `${c.matches} اشیاء بیچتا ہے`, `يبيع ${c.matches} من المواد`)}</span>
                        : <span className="text-xs text-gray-500">{L('not in what he sells', 'اس کی اشیاء میں نہیں', 'ليست ضمن ما يبيعه')}</span>}
                      <span className="text-xs text-gray-500">{[c.city, c.distance_km != null ? `${c.distance_km} ${L('km', 'کلومیٹر', 'كم')}` : ''].filter(Boolean).join(' · ')}</span>
                      {c.paused && <span className="text-xs text-amber-700">{L('paused', 'موقوف', 'موقوف')}</span>}
                      {c.phone && <a href={tel(c.phone)} dir="ltr" className="text-xs font-bold text-[#8F6820] underline">{c.phone}</a>}
                      {c.phone && <a href={wa(c.phone, r)} target="_blank" rel="noopener noreferrer" className="min-h-[32px] inline-flex items-center px-2.5 rounded-lg border border-[#0F6E56] text-[#0F6E56] text-xs font-bold">{L('WhatsApp', 'واٹس ایپ', 'واتساب')}</a>}
                      <span className="ms-auto">
                        {c.has_offer ? <span className="text-xs text-[#0F6E56] font-bold">{L('Has offered', 'آفر دے دی', 'قدّم عرضاً')}</span>
                          : c.is_recipient ? <span className="text-xs text-gray-500">{L('Already received it', 'پہلے سے موصول', 'وصله الطلب')}</span>
                          : <button type="button" disabled={busy === c.id} onClick={() => send(r.id, c.id, c.name || '')} className="min-h-[36px] px-3 rounded-lg bg-[#0B2438] text-white text-xs font-bold disabled:opacity-60">{L('Send him the request', 'اسے درخواست بھیجیں', 'أرسل إليه الطلب')}</button>}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </AppShell>
  )
}

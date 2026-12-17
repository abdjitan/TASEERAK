'use client'
// «الحسابات» (owner 2026-11-29): one place to find any account by name, phone (05… / 9665… / +9665…),
// e-mail, CR / unified number, VAT number, city or id prefix, filter by kind, and open the full admin
// page of the account (/admin/users/<id>). Reads admin_search_accounts (migration 307, admin + aal2 only).

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import PageLoader from '@/components/shared/PageLoader'
import { useTranslation } from '@/i18n'

const PAGE = 50
type RoleKey = '' | 'contractor' | 'supplier' | 'independent' | 'admin'

export default function AdminAccountsPage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [ready, setReady] = useState(false)
  const [q, setQ] = useState('')
  const [role, setRole] = useState<RoleKey>('')
  const [rows, setRows] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const reqId = useRef(0)

  useEffect(() => {
    (async () => {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { window.location.href = '/login'; return }
      const { data: ok } = await sb.rpc('is_admin')
      if (ok !== true) { window.location.href = '/'; return }
      const qq = new URLSearchParams(window.location.search).get('q')
      if (qq) setQ(qq)
      setReady(true)
    })()
  }, [])

  async function load(offset: number) {
    const my = ++reqId.current
    setBusy(true); setErr('')
    const { data, error } = await createClient().rpc('admin_search_accounts', {
      p_q: q.trim() || null, p_role: role || null, p_limit: PAGE, p_offset: offset,
    })
    if (my !== reqId.current) return // a newer search already started
    setBusy(false)
    if (error) { setErr(L('Could not load the accounts.', 'اکاؤنٹس لوڈ نہیں ہو سکے۔', 'تعذّر تحميل الحسابات.')); return }
    const list: any[] = data || []
    setRows((prev) => (offset === 0 ? list : [...prev, ...list]))
    setTotal(list.length ? Number(list[0].total_count) || 0 : offset === 0 ? 0 : total)
  }

  // debounced search on every change of the text or the kind
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => load(0), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, role, ready])

  const dt = (d: any) => (d ? new Date(d).toLocaleDateString(locale === 'en' ? 'en-GB' : 'ar-SA-u-ca-gregory-nu-latn') : '—')
  const nameOf = (r: any) => r.company_name_ar || r.full_name || r.company_name_en || L('No name', 'بے نام', 'بدون اسم')
  const isIndependent = (r: any) => r.role === 'supplier' && ['individual', 'broker', 'price_agent'].includes(r.provider_type)
  const kindLabel = (r: any) => r.role === 'admin' ? L('Admin', 'ایڈمن', 'إدارة')
    : r.role === 'contractor' ? L('Buyer', 'خریدار', 'مشتري')
    : isIndependent(r) ? L('Pricing agent', 'قیمت ایجنٹ', 'وسيط تسعير')
    : r.role === 'supplier' ? L('Supplier', 'سپلائر', 'مورّد') : (r.role || '—')
  const kindClass = (r: any) => r.role === 'admin' ? 'bg-[#071827] text-[#F5C55B]'
    : r.role === 'contractor' ? 'bg-[#0B2438]/10 text-[#0B2438]'
    : isIndependent(r) ? 'bg-[#D4A543]/15 text-[#9D7425]' : 'bg-[#0F6E56]/10 text-[#0F6E56]'
  const status = (r: any): { t: string; c: string } => {
    // a closed account (closed_at, migration 309; or the deleted.invalid address) is not «suspended» (review #2)
    if (r.closed_at || /@deleted\.invalid$/i.test(String(r.email || '')))
      return { t: L('Closed for good', 'مستقل طور پر بند', 'مغلق نهائياً'), c: 'bg-gray-200 text-gray-800' }
    if (r.is_active === false || (r.banned_until && new Date(r.banned_until).getTime() > Date.now()))
      return { t: L('Suspended', 'معطل', 'موقوف'), c: 'bg-red-100 text-red-700' }
    if (r.verification_status === 'verified') return { t: L('Verified', 'تصدیق شدہ', 'موثّق'), c: 'bg-emerald-100 text-emerald-700' }
    if (r.verification_status === 'rejected') return { t: L('Rejected', 'مسترد', 'مرفوض'), c: 'bg-red-50 text-red-600' }
    return { t: L('Under review', 'زیر جائزہ', 'قيد المراجعة'), c: 'bg-amber-100 text-amber-800' }
  }
  const telHref = (p: string) => 'tel:' + p.replace(/[^\d+]/g, '')

  const chips: { k: RoleKey; label: string }[] = [
    { k: '', label: L('All', 'سب', 'الكل') },
    { k: 'contractor', label: L('Buyers', 'خریدار', 'مشترون') },
    { k: 'supplier', label: L('Suppliers', 'سپلائرز', 'موردون') },
    { k: 'independent', label: L('Pricing agents', 'قیمت ایجنٹس', 'وسطاء تسعير') },
    { k: 'admin', label: L('Admins', 'ایڈمن', 'إدارة') },
  ]

  if (!ready) return <PageLoader />

  const Contact = ({ r }: { r: any }) => (
    <div className="flex flex-col gap-0.5 text-xs" dir="ltr">
      {r.email && <a href={'mailto:' + r.email} onClick={(e) => e.stopPropagation()} className="text-[#8F6820] hover:underline break-all">{r.email}</a>}
      {r.phone && <a href={telHref(r.phone)} onClick={(e) => e.stopPropagation()} className="text-[#0B2438] hover:underline">{r.phone}</a>}
      {r.contact_phone && r.contact_phone !== r.phone && <a href={telHref(r.contact_phone)} onClick={(e) => e.stopPropagation()} className="text-gray-500 hover:underline">{r.contact_phone}</a>}
      {!r.email && !r.phone && <span className="text-gray-400">—</span>}
    </div>
  )
  const Counts = ({ r }: { r: any }) => (
    <span className="text-xs text-gray-600 whitespace-nowrap">
      {r.role === 'contractor' ? L('Requests', 'درخواستیں', 'طلبات') + ': ' + r.rfqs_count
        : r.role === 'supplier' ? L('Offers', 'آفرز', 'عروض') + ': ' + r.offers_count : '—'}
    </span>
  )

  return (
    <AppShell title={L('Accounts', 'اکاؤنٹس', 'الحسابات')} nav={getNav('admin', locale, '/admin/accounts')} dir={dir}>
      <div className="max-w-6xl mx-auto" dir={dir}>
        <h1 className="text-xl font-bold text-[#0B2438] mb-3">{L('Accounts', 'اکاؤنٹس', 'الحسابات')}</h1>

        <input type="search" value={q} onChange={(e: any) => setQ(e.target.value)} autoFocus
          className="input-field w-full text-base min-h-[52px]"
          placeholder={L('Search by name, mobile number, email or CR number', 'نام، موبائل نمبر، ای میل یا سی آر نمبر سے تلاش کریں', 'ابحث بالاسم أو رقم الجوال أو البريد الإلكتروني أو السجل التجاري')} />

        <div className="flex gap-2 overflow-x-auto mt-3 pb-1">
          {chips.map((c) => (
            <button key={c.k || 'all'} type="button" onClick={() => setRole(c.k)} aria-pressed={role === c.k}
              className={`shrink-0 px-4 min-h-[40px] rounded-xl text-sm font-semibold ${role === c.k ? 'text-white bg-[#0B2438]' : 'bg-white text-gray-600 border border-gray-200'}`}>
              {c.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-gray-500 mt-3 mb-2" role="status">
          {busy && rows.length === 0 ? L('Searching…', 'تلاش جاری ہے…', 'جارٍ البحث…') : L(`${total} accounts`, `${total} اکاؤنٹس`, `${total} حساباً`)}
        </div>
        {err && <div role="alert" className="mb-3 border border-red-200 bg-red-50 text-red-800 text-sm rounded-xl p-3">{err}</div>}

        {/* wide screens: table */}
        <div className="hidden md:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F5F7FA] text-xs text-gray-500">
              <tr>
                <th className="text-start p-3">{L('Name', 'نام', 'الاسم')}</th>
                <th className="text-start p-3">{L('Contact', 'رابطہ', 'التواصل')}</th>
                <th className="text-start p-3">{L('City', 'شہر', 'المدينة')}</th>
                <th className="text-start p-3">{L('Joined', 'شمولیت', 'التسجيل')}</th>
                <th className="text-start p-3">{L('Last sign-in', 'آخری لاگ ان', 'آخر دخول')}</th>
                <th className="text-start p-3">{L('Activity', 'سرگرمی', 'النشاط')}</th>
                <th className="text-start p-3">{L('Status', 'حالت', 'الحالة')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const s = status(r)
                return (
                  <tr key={r.id} onClick={() => { window.location.href = `/admin/users/${r.id}` }}
                    className="border-t border-gray-50 hover:bg-[#D4A543]/5 cursor-pointer align-top">
                    <td className="p-3">
                      <Link href={`/admin/users/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-bold text-[#0B2438] hover:underline">{nameOf(r)}</Link>
                      {r.full_name && r.full_name !== nameOf(r) && <div className="text-xs text-gray-500">{r.full_name}</div>}
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${kindClass(r)}`}>{kindLabel(r)}</span>
                        {r.is_test && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">{L('Test', 'ٹیسٹ', 'تجريبي')}</span>}
                        {r.signup_platform && <span className="text-[11px] text-gray-600">{r.signup_platform === 'ios' ? L('iPhone', 'آئی فون', 'آيفون') : r.signup_platform === 'android' ? L('Android', 'اینڈرائیڈ', 'أندرويد') : L('Website', 'ویب سائٹ', 'الموقع')}</span>}
                        {r.commercial_registration && <span className="text-[11px] text-gray-500" dir="ltr">CR {r.commercial_registration}</span>}
                      </div>
                    </td>
                    <td className="p-3"><Contact r={r} /></td>
                    <td className="p-3 text-xs text-gray-700">{r.city || '—'}</td>
                    <td className="p-3 text-xs text-gray-700 whitespace-nowrap">{dt(r.created_at)}</td>
                    <td className="p-3 text-xs text-gray-700 whitespace-nowrap">{dt(r.last_sign_in_at)}</td>
                    <td className="p-3"><Counts r={r} /></td>
                    <td className="p-3"><span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${s.c}`}>{s.t}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* small screens: cards */}
        <div className="md:hidden space-y-2">
          {rows.map((r) => {
            const s = status(r)
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/admin/users/${r.id}`} className="font-bold text-[#0B2438] hover:underline min-w-0 break-words">{nameOf(r)}</Link>
                  <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full ${s.c}`}>{s.t}</span>
                </div>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${kindClass(r)}`}>{kindLabel(r)}</span>
                  {r.city && <span className="text-[11px] text-gray-500">{r.city}</span>}
                  <Counts r={r} />
                </div>
                <div className="mt-2"><Contact r={r} /></div>
                <div className="flex items-center justify-between mt-2 text-[11px] text-gray-500">
                  <span>{L('Joined', 'شمولیت', 'التسجيل')}: {dt(r.created_at)} · {L('Last sign-in', 'آخری لاگ ان', 'آخر دخول')}: {dt(r.last_sign_in_at)}</span>
                  <Link href={`/admin/users/${r.id}`} className="font-bold text-[#8F6820]">{L('Open', 'کھولیں', 'فتح')}</Link>
                </div>
              </div>
            )
          })}
        </div>

        {!busy && rows.length === 0 && !err && (
          <div className="text-center text-sm text-gray-500 py-10">{L('No matching accounts.', 'کوئی اکاؤنٹ نہیں ملا۔', 'لا توجد حسابات مطابقة.')}</div>
        )}
        {rows.length < total && (
          <div className="text-center mt-4">
            <button type="button" disabled={busy} onClick={() => load(rows.length)}
              className="px-6 min-h-[44px] rounded-xl text-sm font-bold border border-[#0B2438]/20 text-[#0B2438] bg-white disabled:opacity-50">
              {busy ? '…' : L('More', 'مزید', 'المزيد')}
            </button>
          </div>
        )}
      </div>
    </AppShell>
  )
}

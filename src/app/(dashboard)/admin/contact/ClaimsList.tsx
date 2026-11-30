'use client'
// «مطالبات الملكية» (owner 2026-11-30, migration 311): a seller whose shop/company name or CR is already
// registered to another account pressed «هذه المنشأة لي». The admin sees both accounts, checks the
// documents, changes the accounts from their user pages if needed, then closes the claim.

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function ClaimsList({ locale }: { locale: string }) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [rows, setRows] = useState<any[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<'open' | 'closed'>('open')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  async function load() {
    const sb = createClient()
    const { data, error } = await sb.from('business_claims').select('*').order('created_at', { ascending: false }).limit(500)
    if (error) { setErr(L('Could not load the claims.', 'دعوے لوڈ نہیں ہو سکے۔', 'تعذّر تحميل المطالبات.')); setRows([]); return }
    const list: any[] = data || []
    setRows(list)
    const n: Record<string, string> = {}
    for (const r of list) n[r.id] = r.admin_note || ''
    setNotes(n)
    const ids = Array.from(new Set(list.flatMap((r: any) => [r.claimant_id, r.holder_id]).filter(Boolean)))
    if (ids.length) {
      const { data: ps } = await sb.from('profiles').select('id, full_name, company_name_ar').in('id', ids)
      const m: Record<string, string> = {}
      for (const p of (ps || []) as any[]) m[p.id] = p.company_name_ar || p.full_name || p.id.slice(0, 8)
      setNames(m)
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [])

  async function decide(id: string, status: 'open' | 'resolved' | 'rejected') {
    setBusy(id); setErr('')
    const { error } = await createClient().rpc('admin_resolve_business_claim', { p_id: id, p_status: status, p_note: (notes[id] || '').trim() || null })
    setBusy('')
    if (error) { setErr(L('Could not save. Try again.', 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر الحفظ، حاول مرة أخرى.')); return }
    await load()
  }

  if (!rows) return <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center text-sm text-gray-500">{L('Loading…', 'لوڈ ہو رہا ہے…', 'جارٍ التحميل…')}</div>
  const shown = rows.filter((r: any) => (filter === 'open') === (r.status === 'open'))
  const reasonLabel = (k: string) => k === 'both' ? L('Name and CR', 'نام اور رجسٹریشن', 'الاسم والسجل') : k === 'cr' ? L('CR', 'رجسٹریشن', 'السجل التجاري') : L('Name', 'نام', 'الاسم')
  const fmt = (d: string) => { try { return new Date(d).toLocaleString(locale === 'en' ? 'en-GB' : 'ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }) } catch { return d } }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap text-xs">
        {(['open', 'closed'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setFilter(s)} className={`min-h-[36px] px-3 py-1.5 rounded-lg border ${filter === s ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'border-gray-200 text-gray-600'}`}>
            {s === 'open' ? `${L('Open', 'کھلے', 'مفتوحة')} (${rows.filter((r: any) => r.status === 'open').length})` : `${L('Closed', 'بند', 'مغلقة')} (${rows.filter((r: any) => r.status !== 'open').length})`}
          </button>
        ))}
      </div>
      {err && <div className="text-sm text-red-600" role="alert">{err}</div>}
      {shown.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center text-sm text-gray-500">{L('No claims.', 'کوئی دعویٰ نہیں۔', 'لا توجد مطالبات.')}</div>
      ) : shown.map((r: any) => (
        <div key={r.id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-extrabold text-[#071827]">«{r.business_name}»</span>
            {r.commercial_registration && <span dir="ltr" className="font-mono text-xs px-2 py-0.5 rounded bg-gray-100">{r.commercial_registration}</span>}
            <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-bold">{L('Taken', 'پہلے سے رجسٹرڈ', 'مسجّل مسبقاً')}: {reasonLabel(r.reason)}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${r.status === 'open' ? 'bg-amber-100 text-amber-800' : r.status === 'resolved' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
              {r.status === 'open' ? L('Open', 'کھلا', 'مفتوحة') : r.status === 'resolved' ? L('Resolved', 'حل ہو گیا', 'تمت المعالجة') : L('Rejected', 'مسترد', 'مرفوضة')}
            </span>
            <span className="text-xs text-gray-500 ms-auto">{fmt(r.created_at)}</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2 text-sm">
            <a href={`/admin/users/${r.claimant_id}`} className="rounded-xl border border-gray-200 p-3 hover:border-[#0B2438]">
              <span className="block text-xs text-gray-500">{L('Claimant (new account)', 'دعویدار (نیا اکاؤنٹ)', 'صاحب المطالبة (الحساب الجديد)')}</span>
              <span className="font-bold text-[#0B2438] underline">{names[r.claimant_id] || r.claimant_id.slice(0, 8)}</span>
            </a>
            {r.holder_id ? (
              <a href={`/admin/users/${r.holder_id}`} className="rounded-xl border border-gray-200 p-3 hover:border-[#0B2438]">
                <span className="block text-xs text-gray-500">{L('Current holder', 'موجودہ مالک', 'الحساب المسجّل حالياً')}</span>
                <span className="font-bold text-[#0B2438] underline">{names[r.holder_id] || r.holder_id.slice(0, 8)}</span>
              </a>
            ) : <div className="rounded-xl border border-gray-200 p-3 text-xs text-gray-500">{L('Holder no longer exists', 'مالک اب موجود نہیں', 'الحساب المسجّل لم يعد موجوداً')}</div>}
          </div>
          {r.note && <p className="text-sm text-gray-800 whitespace-pre-wrap break-words bg-gray-50 rounded-lg p-3">{r.note}</p>}
          <label htmlFor={`cn-${r.id}`} className="block text-xs font-bold text-gray-600">{L('Admin note (optional)', 'انتظامی نوٹ (اختیاری)', 'ملاحظة الإدارة (اختياري)')}</label>
          <textarea id={`cn-${r.id}`} value={notes[r.id] || ''} maxLength={1000} onChange={(e) => setNotes((m) => ({ ...m, [r.id]: e.target.value }))}
            className="w-full min-h-[60px] rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2">
            {r.status === 'open' ? (
              <>
                <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, 'resolved')} className="min-h-[40px] px-4 rounded-lg bg-[#0F6E56] text-white text-sm font-bold disabled:opacity-60">{L('Mark resolved', 'حل شدہ نشان زد کریں', 'تعليم «تمت المعالجة»')}</button>
                <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, 'rejected')} className="min-h-[40px] px-4 rounded-lg border border-gray-300 text-gray-700 text-sm font-bold disabled:opacity-60">{L('Reject', 'مسترد کریں', 'رفض')}</button>
              </>
            ) : (
              <button type="button" disabled={busy === r.id} onClick={() => decide(r.id, 'open')} className="min-h-[40px] px-4 rounded-lg border border-gray-300 text-gray-700 text-sm font-bold disabled:opacity-60">{L('Reopen', 'دوبارہ کھولیں', 'إعادة فتح')}</button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

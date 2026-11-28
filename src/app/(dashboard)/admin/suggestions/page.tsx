'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import AppShell from '@/components/shared/AppShell'
import PageLoader from '@/components/shared/PageLoader'
import { getNav } from '@/lib/nav'
import { formatDateTime } from '@/lib/deadline'
import { SUGGESTION_KINDS, SUGGESTION_STATUS } from '@/lib/suggestions'
import { fileHref } from '@/lib/fileHref'

// Admin: users' suggestions (migration 169). Setting a status notifies the author; the note is
// shown to them as «فريق تسعيرك: …».
export default function AdminSuggestionsPage() {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<any[]>([])
  const [names, setNames] = useState<Record<string, any>>({})
  const [filter, setFilter] = useState<string>('new')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  // «مواد خارج الكتالوج»: hand-written request lines a buyer chose an offer for (migration 174)
  const [tab, setTab] = useState<'suggestions' | 'gaps'>('suggestions')
  const [gaps, setGaps] = useState<any[]>([])
  const [votes, setVotes] = useState<Record<string, number>>({})

  async function load() {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { window.location.href = '/login'; return }
    const { data: me } = await supabase.from('profiles').select('role').eq('id', session.user.id).single()
    if (me?.role !== 'admin') { window.location.href = '/'; return }
    try { if (new URLSearchParams(window.location.search).get('tab') === 'gaps') setTab('gaps') } catch {}
    const { data: g } = await supabase.from('catalog_gaps').select('*, rfq:rfqs(ref_no)').order('created_at', { ascending: false }).limit(300)
    setGaps(g || [])
    const { data } = await supabase.from('suggestions').select('*').order('created_at', { ascending: false }).limit(300)
    const list = data || []
    setRows(list)
    const { data: vs } = await supabase.rpc('admin_suggestion_votes')
    const vm: Record<string, number> = {}; for (const v of vs || []) vm[v.suggestion_id] = Number(v.votes); setVotes(vm)
    const ids = [...new Set(list.map((r: any) => r.user_id))]
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, full_name, company_name_ar, role').in('id', ids)
      const m: Record<string, any> = {}; for (const p of ps || []) m[p.id] = p; setNames(m)
    }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function setStatus(r: any, status: string) {
    setBusy(r.id); setErr('')
    const supabase = createClient()
    const note = (notes[r.id] ?? r.admin_note ?? '').trim() || null
    const { error } = await supabase.from('suggestions').update({ status, admin_note: note }).eq('id', r.id)
    setBusy('')
    if (error) { setErr('تعذّر الحفظ — حاول مرة ثانية.'); return }
    setRows(prev => prev.map(x => x.id === r.id ? { ...x, status, admin_note: note } : x))
  }

  async function sendReply(r: any) {
    const note = (notes[r.id] ?? '').trim()
    if (!note) return
    setBusy(r.id); setErr('')
    const { error } = await createClient().from('suggestions').update({ admin_note: note }).eq('id', r.id)
    setBusy('')
    if (error) { setErr('تعذّر إرسال الرد، حاول مرة أخرى.'); return }
    setRows(prev => prev.map(x => x.id === r.id ? { ...x, admin_note: note } : x))
    setNotes(n => { const m = { ...n }; delete m[r.id]; return m })
  }

  // «أضِف إلى الكتالوج» really adds the product (materials, admin policy), then marks the line added (UX-129)
  async function addGapToCatalog(g: any) {
    setErr('')
    if (!g.sector) { setErr('لا يمكن الإضافة دون قطاع: أضِفها من «طلبات المواد» في لوحة الإدارة.'); return }
    const { error } = await createClient().from('materials').insert({ sector: g.sector, sub_category: g.sub_category || null, name: String(g.product_name || '').trim() })
    if (error && !/duplicate|unique/i.test(error.message || '')) { setErr('تعذّرت الإضافة إلى الكتالوج: ' + error.message); return }
    await setGap(g.id, 'added')
  }

  // «انشر للتصويت»: everyone sees the text (never the author) and can vote on it
  async function togglePublic(r: any) {
    setBusy(r.id); setErr('')
    const { error } = await createClient().from('suggestions').update({ is_public: !r.is_public }).eq('id', r.id)
    setBusy('')
    if (error) { setErr('تعذّر الحفظ — حاول مرة ثانية.'); return }
    setRows(prev => prev.map(x => x.id === r.id ? { ...x, is_public: !r.is_public } : x))
  }

  async function setGap(id: string, status: string) {
    const supabase = createClient()
    const { error } = await supabase.from('catalog_gaps').update({ status }).eq('id', id)
    if (error) { setErr('تعذّر الحفظ — حاول مرة ثانية.'); return }
    setGaps(prev => prev.map(x => x.id === id ? { ...x, status } : x))
  }

  if (loading) return <PageLoader />
  const counts: Record<string, number> = {}; for (const r of rows.filter(x => (x.body || "").trim())) counts[r.status] = (counts[r.status] || 0) + 1
  // 298: one-tap ratings without text are summarised, not listed one by one
  const rated = rows.filter(r => r.kind === 'experience' && r.rating)
  const rateCount = (n: number) => rated.filter(r => r.rating === n).length
  const MOMENTS: Record<string, string> = { rfq_sent: 'بعد إرسال طلب', offer_sent: 'بعد إرسال عرض', award: 'بعد الترسية', receipt: 'بعد الاستلام', deal_done: 'بعد إتمام الصفقة' }
  const RATES: Record<number, string> = { 3: 'جيدة', 2: 'مقبولة', 1: 'سيئة' }
  const listed = rows.filter(r => (r.body || '').trim())
  const shown = filter === 'all' ? listed : listed.filter(r => r.status === filter)

  return (
    <AppShell title="اقتراحات المستخدمين" nav={getNav('admin', 'ar', '/admin/suggestions')} dir="rtl">
      <div className="max-w-3xl mx-auto space-y-4">
        <div role="tablist" className="inline-flex p-1 rounded-xl bg-gray-100">
          {([['suggestions', 'اقتراحات المستخدمين'], ['gaps', `مواد خارج الكتالوج (${gaps.filter(g => g.status === 'new').length})`]] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`px-4 py-2 rounded-lg text-sm font-bold ${tab === k ? 'bg-white shadow-sm text-[#0B2438]' : 'text-gray-500'}`}>{l}</button>
          ))}
        </div>
        {tab === 'gaps' ? (
          <div className="space-y-2">
            <p className="text-xs text-gray-500">مواد كتبها المشترون بأنفسهم (ليست في الكتالوج) واختاروا لها عرضاً — أضف المناسب منها إلى الكتالوج.</p>
            {gaps.length === 0 && <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-6 text-center">لا توجد مواد بعد.</p>}
            {gaps.map(g => (
              <div key={g.id} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-[#0B2438]">{g.product_name}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{g.sector || '—'} · {g.sub_category || 'بلا تخصص'} · {g.quantity ?? '—'} {g.unit || ''} · {g.rfq?.ref_no ? 'RFQ-' + g.rfq.ref_no : ''} · {formatDateTime(g.created_at)}</div>
                  {g.photo_url && <a href={fileHref(g.photo_url)} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-[#8F6820] hover:underline">صورة المادة ←</a>}
                </div>
                <div className="flex gap-2 shrink-0">
                  {g.status === 'new' ? (<>
                    <button type="button" onClick={() => addGapToCatalog(g)} className="min-h-[44px] px-3 rounded-xl text-sm font-bold" style={{ background: '#D4A543', color: '#071827' }}>أضِف إلى الكتالوج</button>
                    <button type="button" onClick={() => setGap(g.id, 'ignored')} className="min-h-[44px] px-3 rounded-xl text-sm font-bold border border-gray-200 text-gray-600">تجاهل</button>
                  </>) : <span className="text-xs font-bold text-gray-500">{g.status === 'added' ? 'أُضيفت' : 'متجاهلة'}</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (<>
        {rated.length > 0 && (
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm text-sm">
            <span className="font-bold text-[#0B2438]">تقييم التجربة ({rated.length}):</span>{' '}
            <span className="text-[#0F6E56] font-bold">جيدة {rateCount(3)}</span> · <span className="text-[#8F6820] font-bold">مقبولة {rateCount(2)}</span> · <span className="text-red-700 font-bold">سيئة {rateCount(1)}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {[['new', 'جديدة'], ['planned', 'قيد التنفيذ'], ['done', 'تمّت'], ['declined', 'لن تُنفّذ'], ['all', 'الكل']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
              className={`px-3 py-1.5 rounded-full text-sm font-bold border ${filter === k ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'bg-white text-gray-600 border-gray-200'}`}>
              {l} ({k === 'all' ? listed.length : counts[k] || 0})
            </button>
          ))}
        </div>
        {err && <p role="alert" className="text-sm text-red-600 font-semibold">{err}</p>}
        {shown.length === 0 && <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-6 text-center">لا توجد اقتراحات في هذه القائمة.</p>}
        {shown.map(r => {
          const p = names[r.user_id]
          const k = SUGGESTION_KINDS.find(x => x.k === r.kind) || SUGGESTION_KINDS[3]
          const st = SUGGESTION_STATUS[r.status] || SUGGESTION_STATUS.new
          return (
            <div key={r.id} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                <span className="font-bold text-gray-600">{r.kind === 'experience' ? `تقييم تجربة: ${RATES[r.rating] || '—'}${r.moment && MOMENTS[r.moment] ? ' (' + MOMENTS[r.moment] + ')' : ''}` : k.ar} · {p ? (p.company_name_ar || p.full_name || '—') : '—'} ({p?.role === 'supplier' ? 'مورد' : 'مشتري'}) · {formatDateTime(r.created_at)}</span>
                <span className="flex items-center gap-2">{r.is_public && <span className="font-bold text-[#0B2438]">{votes[r.id] || 0} صوت</span>}<span className="font-bold px-2 py-0.5 rounded-full" style={{ color: st.tone, background: st.tone + '14' }}>{st.ar}</span></span>
              </div>
              <p className="text-sm text-gray-800 whitespace-pre-line">{r.body}</p>
              <textarea value={notes[r.id] ?? r.admin_note ?? ''} onChange={(e: any) => setNotes(n => ({ ...n, [r.id]: e.target.value }))} rows={2} maxLength={1000}
                className="input-field text-sm" placeholder="رد يظهر لصاحب الاقتراح (اختياري)" aria-label="الرد على الاقتراح" />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy === r.id || !(notes[r.id] ?? '').trim()} onClick={() => sendReply(r)}
                  className="min-h-[44px] px-3 rounded-xl text-sm font-bold text-white bg-[#0B2438] disabled:opacity-40">إرسال الرد</button>
                {[['planned', 'قيد التنفيذ'], ['done', 'تمّ التنفيذ'], ['declined', 'لن يُنفّذ']].map(([s, l]) => (
                  <button key={s} type="button" disabled={busy === r.id || r.status === s} onClick={() => setStatus(r, s)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold border border-gray-200 hover:border-[#0B2438] disabled:opacity-40">{l}</button>
                ))}
                <button type="button" disabled={busy === r.id} onClick={() => togglePublic(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${r.is_public ? 'border-[#0F6E56] text-[#0F6E56]' : 'border-gray-200'} disabled:opacity-40`}>{r.is_public ? 'منشور للتصويت (إخفاء)' : 'انشر للتصويت'}</button>
              </div>
            </div>
          )
        })}
        </>)}
      </div>
    </AppShell>
  )
}

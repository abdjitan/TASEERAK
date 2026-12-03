'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/shared/Logo'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import SupportThread from '@/components/shared/SupportThread'
import PageLoader from '@/components/shared/PageLoader'
import { APPROVAL_LABELS } from '@/lib/supplierScore'
import { tierLabel, COMPANY_ACTIVITIES } from '@/lib/sellers'
import Glyph from '@/components/shared/Glyph'
import { askConfirm } from '@/lib/askConfirm'
import AccountModeration from '@/components/admin/AccountModeration'
import ResetLinkButton from '@/components/admin/ResetLinkButton'
import { countryAr, outsideSaudi } from '@/lib/countries'

// the privileged admin actions go through /api/admin/action (owner 2026-11-29: the edge function's CORS blocked taseerak.com)
async function adminAction(body: any): Promise<{ data: any; error: any }> {
  try {
    const r = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? { data: j, error: null } : { data: j, error: { message: j?.error || String(r.status) } }
  } catch (e: any) { return { data: null, error: { message: e?.message || 'network' } } }
}


const RFQ_STATUS: Record<string, string> = { open: 'مفتوح', closed: 'مغلق', awarded: 'تمّ اختيار العرض', cancelled: '✕ ملغي', expired: 'منتهي' }
const OFFER_STATUS: Record<string, string> = { pending: 'بانتظار', submitted: 'مُقدّم', accepted: '✓ مقبول', rejected: '✕ مرفوض', withdrawn: '↩ مسحوب' }

// The request's real state, read from rfqs.status + expires_at: an offer stays «pending» in the DB after its
// request expired or was cancelled (owner 2026-11-29). Display only, no status is changed.
const pastDeadline = (r: any) => !!r?.expires_at && new Date(r.expires_at).getTime() < Date.now()
function rfqStateLabel(r: any): string {
  if (!r) return '—'
  if (r.status === 'expired') return 'انتهى الطلب دون اختيار'
  if (r.status === 'cancelled') return 'أُلغي الطلب'
  if (r.status === 'closed') return 'مغلق'
  if (r.status === 'draft') return 'مسودة'
  if (r.status === 'open') return pastDeadline(r) ? 'انتهى التسعير، بانتظار اختيار المشتري' : 'مفتوح للتسعير'
  return RFQ_STATUS[r.status] || r.status
}
function offerStateLabel(o: any): string {
  if (o.status === 'accepted' || o.status === 'rejected' || o.status === 'withdrawn') return OFFER_STATUS[o.status]
  const r = o.rfqs
  if (r?.status === 'expired') return 'انتهى الطلب دون اختيار'
  if (r?.status === 'cancelled') return 'أُلغي الطلب'
  if (r?.status === 'closed') return 'لم يُختر'
  if (r?.status === 'open' && pastDeadline(r)) return 'انتهى التسعير، بانتظار اختيار المشتري'
  return OFFER_STATUS[o.status] || o.status
}

export default function AdminUserDetail() {
  const params = useParams()
  const id = params?.id as string

  const [ok, setOk] = useState(false)
  const [loading, setLoading] = useState(true)
  const [p, setP] = useState<any>(null)
  const [authInfo, setAuthInfo] = useState<any>(null) // { email, phone, last_sign_in_at, ... }
  const [rfqs, setRfqs] = useState<any[]>([])
  const [projects, setProjects] = useState<any[]>([])
  const [myOffers, setMyOffers] = useState<any[]>([])
  const [convs, setConvs] = useState<any[]>([])
  const [convNames, setConvNames] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [phoneOv, setPhoneOv] = useState(false)
  const [phoneReason, setPhoneReason] = useState('')
  const [msg, setMsg] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [moderating, setModerating] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [pw, setPw] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [pwMsg, setPwMsg] = useState('')
  const [showPw, setShowPw] = useState(false)

  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { window.location.href = '/login'; return }
      const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      if (me?.role !== 'admin') { window.location.href = '/'; return }
      setOk(true)
      await loadAll(supabase)
      setLoading(false)
    })()
  }, [id])

  async function loadAll(supabase?: any) {
    const c = supabase || createClient()
    const { data: prof } = await c.from('profiles').select('*').eq('id', id).single()
    setP(prof)
    // sign-in facts (e-mail, phone, confirmations, last sign-in) via the admin RPC (migration 307)
    const { data: au } = await c.rpc('admin_account_auth', { p_user: id })
    setAuthInfo(Array.isArray(au) ? au[0] || null : au || null)
    // this account's conversations (the admin reads them through RLS: is_admin())
    const { data: cv } = await c.from('conversations')
      .select('id, contractor_id, supplier_id, rfq_id, last_message, last_message_at, created_at')
      .or(`contractor_id.eq.${id},supplier_id.eq.${id}`)
      .order('last_message_at', { ascending: false, nullsFirst: false }).limit(200)
    const list: any[] = cv || []
    setConvs(list)
    const others = Array.from(new Set(list.map((x: any) => (x.contractor_id === id ? x.supplier_id : x.contractor_id)).filter(Boolean)))
    if (others.length) {
      const { data: op } = await c.from('profiles').select('id, company_name_ar, full_name, company_name_en').in('id', others)
      const m: Record<string, string> = {}
      for (const o of (op || []) as any[]) m[o.id] = o.company_name_ar || o.full_name || o.company_name_en || '—'
      setConvNames(m)
    } else setConvNames({})
    // activity
    if (prof?.role === 'contractor') {
      const [{ data: rf }, { data: pr }] = await Promise.all([
        c.from('rfqs').select('*').eq('contractor_id', id).order('created_at', { ascending: false }),
        c.from('project_rfqs').select('*').eq('contractor_id', id).order('created_at', { ascending: false }),
      ])
      setRfqs(rf || []); setProjects(pr || [])
    } else if (prof?.role === 'supplier') {
      const { data: of } = await c.from('offers').select('*, rfqs(product_name, sector, region, status, expires_at, ref_no)').eq('supplier_id', id).order('created_at', { ascending: false })
      setMyOffers(of || [])
    }
  }

  async function setStatus(status: 'verified' | 'rejected', reason?: string) {
    setBusy(status)
    const c = createClient()
    // through the reviewed RPC: it checks the CR document, notifies the person and writes the audit log
    // (a direct profiles update did none of that — admin audit H1)
    const { error } = await c.rpc('admin_review_verification', { p_user_id: id, p_decision: status, p_reason: reason || null })
    if (error) { setMsg('تعذّر: ' + error.message); setBusy(''); return }
    setMsg(status === 'verified' ? '✓ تم التوثيق' : '✓ تم الرفض')
    setRejecting(false); setRejectReason('')
    await loadAll(); setBusy(''); clearMsg()
  }
  // the admin checked the VAT number by hand on ZATCA's site (migration 286, owner 2026-11-25); undo with false
  async function setVatVerified(on: boolean) {
    setBusy('vat')
    const { error } = await createClient().rpc('admin_set_vat_verified', { p_user: id, p_verified: on })
    if (error) { setMsg('تعذّر: ' + error.message); setBusy(''); return }
    setMsg(on ? 'سُجّل التحقق من الرقم الضريبي' : 'أُلغي التحقق من الرقم الضريبي')
    await loadAll(); setBusy(''); clearMsg()
  }
  // «تجاوز توثيق الجوال» (migration 313, owner 2026-12-03): the SMS code never arrives / a test account.
  // A reason is required and audited; false = undo.
  async function setPhoneVerified(on: boolean) {
    if (on && !phoneReason.trim()) { setMsg('اكتب سبب التجاوز أولاً'); return }
    if (!(await askConfirm(on ? 'توثيق رقم الجوال يدوياً دون رمز؟ استخدمه فقط إن كنت متأكداً أن الرقم لصاحب الحساب.' : 'إلغاء توثيق رقم الجوال؟ سيُطلب من صاحب الحساب توثيقه من جديد.', { danger: !on }))) return
    setBusy('phoneov')
    const { error } = await createClient().rpc('admin_set_phone_verified', { p_user: id, p_verified: on, p_reason: on ? phoneReason.trim() : 'undo' })
    if (error) { setMsg('تعذّر: ' + error.message); setBusy(''); return }
    setMsg(on ? '✓ وُثّق رقم الجوال يدوياً' : 'أُلغي توثيق رقم الجوال')
    setPhoneOv(false); setPhoneReason('')
    await loadAll(); setBusy(''); clearMsg()
  }
  async function setField(field: string, value: any) {
    setBusy(field)
    const c = createClient()
    const { error } = await c.from('profiles').update({ [field]: value }).eq('id', id)
    if (error) { setMsg('تعذّر الحفظ: ' + error.message); setBusy(''); return }
    setMsg('✓ تم الحفظ')
    await loadAll(); setBusy(''); clearMsg()
  }
  async function toggleActive() {
    const next = !(p?.is_active !== false)
    if (!(await askConfirm(next ? 'إعادة تفعيل هذا الحساب والسماح له بتسجيل الدخول؟' : 'إيقاف هذا الحساب؟ لن يتمكّن صاحبه من تسجيل الدخول حتى يُعاد تفعيله.', { danger: !next }))) return
    // is_active alone hid the account but did not stop sign-in: also ban/unban in Auth (admin function)
    try {
      const { data, error } = await adminAction({ action: 'set_banned', userId: id, banned: !next })
      if (error || !data?.ok) { setMsg('تعذّر تغيير حالة الدخول: ' + (data?.error || error?.message || '')); return }
    } catch (e: any) { setMsg('تعذّر تغيير حالة الدخول: ' + (e?.message || '')); return }
    await setField('is_active', next)
  }
  async function changePassword() {
    setPwMsg('')
    if ((pw || '').length < 8) { setPwMsg('8 أحرف على الأقل'); return }
    if (pw !== pwConfirm) { setPwMsg('غير متطابقتين'); return }
    setBusy('pw')
    try {
      const c = createClient()
      const { data, error } = await adminAction({ action: 'set_password', userId: id, newPassword: pw })
      if (data?.ok) { setMsg('✓ تم تغيير كلمة المرور'); setShowPw(false); setPw(''); setPwConfirm(''); clearMsg() }
      else setPwMsg('تعذّر: ' + (data?.error || error?.message || 'حاول مجدداً'))
    } catch (e: any) { setPwMsg('خطأ: ' + (e?.message || '')) }
    setBusy('')
  }
  // owner/review #29: the seller kind changes through admin_set_seller_kind (migration 309: audit log, the
  // seller is notified, a pending kind request is closed), never a direct provider_type update.
  async function changeSellerKind(value: string) {
    if (!value || value === (p?.provider_type || 'company')) return
    if (!(await askConfirm('تغيير نوع حساب هذا البائع؟ يُبلَّغ صاحب الحساب بالتغيير.'))) return
    setBusy('provider_type')
    const independent = value === 'individual'
    const { error } = await createClient().rpc('admin_set_seller_kind', {
      p_user: id, p_kind: independent ? 'independent' : 'company', p_activity: independent || value === 'company' ? null : value, p_note: null,
    })
    if (error) { setMsg('تعذّر الحفظ: ' + error.message); setBusy(''); return }
    setMsg('✓ تم الحفظ')
    await loadAll(); setBusy(''); clearMsg()
  }
  function clearMsg() { setTimeout(() => setMsg(''), 3500) }

  async function openDoc(val: string, bucket = 'verification') {
    if (!val) return
    // only a real https link or a signed storage link ever opens (a stored «javascript:» value never runs)
    if (val.toLowerCase().startsWith('https://')) { window.open(val, '_blank', 'noopener,noreferrer'); return }
    const c = createClient()
    const { data } = await c.storage.from(bucket).createSignedUrl(val, 3600)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  const dt = (d: any) => d ? new Date(d).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn') : '—'
  const dtt = (d: any) => d ? new Date(d).toLocaleString('ar-SA-u-ca-gregory-nu-latn') : '—'
  const sar = (n: any) => (n || n === 0) ? Number(n).toLocaleString('en-US') + ' ر.س' : '—'

  if (loading || !ok) return <PageLoader />
  if (!p) return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9]" dir="rtl">
      <div className="text-center"><div className="text-5xl mb-3"><Glyph e="🔍" /></div><div className="font-bold" style={{ color: '#0B2438' }}>الحساب غير موجود</div><Link href="/admin" className="text-sm text-[#8F6820] hover:underline mt-2 inline-block">← رجوع للوحة</Link></div>
    </div>
  )

  const Field = ({ label, children }: any) => (
    <div className="py-1.5 border-b border-gray-50 last:border-0">
      <div className="text-xs text-gray-400">{label}</div>
      <div className="text-sm text-gray-800 break-words">{children ?? '—'}</div>
    </div>
  )
  const Section = ({ title, icon, children }: any) => (
    <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
      <h3 className="text-sm font-bold mb-2 flex items-center gap-1.5" style={{ color: '#0B2438' }}>{icon} {title}</h3>
      <div>{children}</div>
    </div>
  )

  const isVerified = p.verification_status === 'verified'
  const active = p.is_active !== false
  // a closed account (delete_my_account / admin_close_account) is closed for good (PDPL, review #2):
  // profiles.closed_at (migration 309) or the deleted.invalid sign-in address of accounts closed before it.
  // No re-activate / password / reset-link tools for it.
  const closed = !!p.closed_at || /@deleted.invalid$/i.test(String(authInfo?.email || ''))
  const roleAr = (r: string) => r === 'contractor' ? 'مشتري' : r === 'supplier' ? 'مورد' : r === 'admin' ? 'إدارة' : r
  const knownKind = p.provider_type == null || p.provider_type === 'individual' || p.provider_type === 'company' || COMPANY_ACTIVITIES.some(a => a.k === p.provider_type)
  // a timed or permanent suspension (admin_ban_user) counts as suspended, not «active» (UX-127)
  const bannedUntil = p.banned_until && new Date(p.banned_until).getTime() > Date.now() ? p.banned_until : null
  const msgIsErr = /تعذّر|تعذر|خطأ|فشل/.test(msg)

  return (
    <AppShell title="تفاصيل المستخدم" nav={getNav('admin', 'ar', '/admin')} dir="rtl">
      <div className="max-w-5xl mx-auto">
        {/* owner 2026-11-29: a way back to where the admin came from (or the accounts list) */}
        <button type="button" onClick={() => { if (typeof window !== 'undefined' && window.history.length > 1) window.history.back(); else window.location.href = '/admin/accounts' }}
          className="mb-3 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-gray-200 bg-white text-sm font-bold text-[#0B2438] hover:border-[#D4A543]"><span aria-hidden>→</span> رجوع</button>
        {msg && <div role={msgIsErr ? 'alert' : 'status'} className={`mb-4 border text-sm rounded-xl p-3 ${msgIsErr ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>{msg}</div>}

        {/* Header */}
        <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm mb-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold text-white flex-shrink-0"
                style={{ background: p.role === 'contractor' ? '#0B2438' : '#9D7425' }}>{p.company_name_ar?.[0] || '?'}</div>
              <div>
                <div className="text-xl font-bold" style={{ color: '#0B2438' }}>{p.company_name_ar || '—'}</div>
                {p.company_name_en && <div className="text-sm text-gray-400">{p.company_name_en}</div>}
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className={`badge text-xs ${p.role === 'contractor' ? 'badge-navy' : 'badge-gray'}`}>{roleAr(p.role)}</span>
                  <span className={`badge text-xs ${isVerified ? 'badge-green' : p.verification_status === 'rejected' ? 'badge-red' : 'badge-amber'}`}>
                    {p.role === 'contractor' && p.verification_status !== 'rejected'
                      ? (isVerified ? '✓ مفعّل' : !p.phone_verified_at ? 'بانتظار توثيق الجوال' : !p.email_verified_at ? 'بانتظار توثيق البريد' : '✓ مفعّل')
                      : isVerified ? '✓ موثق' : p.verification_status === 'rejected' ? '✕ مرفوض' : 'قيد المراجعة'}
                  </span>
                  {closed && <span className="badge text-[12px] bg-gray-200 text-gray-800">مغلق نهائياً</span>}
                  {!closed && !active && <span className="badge text-[12px] bg-red-100 text-red-700"><Glyph e="⛔" /> موقوف</span>}
                  {!closed && active && bannedUntil && <span className="badge text-[12px] bg-red-100 text-red-700"><Glyph e="⛔" /> موقوف حتى {dt(bannedUntil)}</span>}
                  {(outsideSaudi(p.signup_country) || outsideSaudi(p.last_country)) && <span className="badge text-xs bg-warn-bg text-warn-text"><Glyph e="🌍" /> خارج السعودية</span>}
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  التسجيل من: <b>{[p.signup_city, countryAr(p.signup_country)].filter(Boolean).join('، ')}</b>
                  {p.last_country && <> · آخر دخول من: <b>{[p.last_city, countryAr(p.last_country)].filter(Boolean).join('، ')}</b>{p.last_location_at ? ' (' + new Date(p.last_location_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn') + ')' : ''}</>}
                  {p.cr_verification_source === 'wathq' && <span className="badge text-xs text-white" style={{ background: '#0F6E56' }}><Glyph e="🛡" /> واثق</span>}
                </div>
              </div>
            </div>

            {/* Quick actions */}
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {p.role !== 'contractor' && !isVerified && <button onClick={() => setStatus('verified')} disabled={busy === 'verified'} className="text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0F6E56' }}>{busy === 'verified' ? '...' : '✓ موافقة'}</button>}
              {p.role !== 'contractor' && p.verification_status !== 'rejected' && <button onClick={() => setRejecting(!rejecting)} className="text-xs px-4 py-2 rounded-xl font-semibold text-white bg-red-500 hover:bg-red-600">✕ رفض</button>}
              <Link href={`/admin/users/${id}/support`} className="text-sm px-4 py-2.5 rounded-xl font-bold shadow-sm hover:shadow-md" style={{ background: '#D4A543', color: '#071827' }}><Glyph e="👁" /> افتح الحساب كما يراه</Link>
              {!closed && p.role !== 'admin' && <button onClick={() => setShowPw(!showPw)} className="text-xs px-3 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"><Glyph e="🔑" /> كلمة المرور</button>}
              {closed || p.role === 'admin' ? null : active
                ? <button onClick={() => setModerating(!moderating)} className="text-xs px-3 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50">إيقاف / إلغاء الحساب</button>
                : <button onClick={toggleActive} disabled={busy === 'is_active'} className="text-xs px-3 py-2 rounded-xl border border-emerald-200 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50">✓ تفعيل الحساب</button>}
            </div>
          </div>

          {closed && <div className="mt-4 rounded-xl border border-gray-300 bg-gray-50 p-3 text-sm text-gray-700">هذا الحساب مغلق نهائياً: حُذفت بياناته الشخصية وأُغلق تسجيل الدخول، ولا يُعاد فتحه. تبقى صفقاته السابقة محفوظة للطرف الآخر.</div>}

          {!closed && p.role !== 'admin' && (moderating || (p.banned_until && new Date(p.banned_until).getTime() > Date.now())) && (
            <AccountModeration userId={id} bannedUntil={p.banned_until} banReason={p.ban_reason} onChanged={() => loadAll()} />
          )}

            {p.role === 'contractor' && (
              <div className={`rounded-xl border p-3 text-sm ${p.supplier_conversion_requested_at ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'}`}>
                <div className="font-bold text-[#0B2438]">تحويل الحساب إلى مورد</div>
                <div className="text-xs text-gray-600 mt-0.5">{p.supplier_conversion_requested_at
                  ? 'طلب المستخدم تحويل حسابه إلى مورد بتاريخ ' + new Date(p.supplier_conversion_requested_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn') + '.'
                  : 'لم يطلب المستخدم التحويل.'} يبقى الرقم والبريد نفسيهما، ويُكمل نوع الحساب والتخصصات بعد التحويل.</div>
                <button type="button" className="mt-2 px-3 py-1.5 rounded-lg text-white text-xs font-bold bg-[#0B2438]"
                  onClick={async () => {
                    if (!(await askConfirm('تحويل هذا الحساب إلى مورد؟ يُرفض إن كان لديه طلب مفتوح أو صفقة لم يُؤكَّد استلامها.'))) return
                    const { error } = await createClient().rpc('admin_convert_to_supplier', { p_user: id })
                    if (error) { alert(error.message); return }
                    loadAll()
                  }}>تحويل إلى مورد</button>
              </div>
            )}

          {/* Reject reason */}
          {rejecting && (
            <div className="mt-4 p-4 bg-red-50 rounded-xl border border-red-200">
              <label className="block text-xs font-bold text-red-700 mb-1.5">سبب الرفض (يُرسل للمستخدم)</label>
              <textarea value={rejectReason} onChange={(e: any) => setRejectReason(e.target.value)} className="input-field" rows={2} placeholder="اكتب السبب..." />
              <button onClick={() => setStatus('rejected', rejectReason)} disabled={!rejectReason || busy === 'rejected'} className="mt-2 text-xs px-4 py-2 rounded-xl font-semibold text-white bg-red-500 disabled:opacity-50">تأكيد الرفض</button>
            </div>
          )}

          {/* Password */}
          {showPw && !closed && p.role !== 'admin' && (
            <div className="mt-4 p-4 bg-amber-50 rounded-xl border border-amber-200">
              <ResetLinkButton userId={id} />
              <div className="text-xs text-amber-700 mb-2"><Glyph e="⚠" /> أو: تعيين كلمة مرور جديدة لهذا الحساب — أبلغ صاحبه بها.</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="text" value={pw} onChange={(e: any) => setPw(e.target.value)} className="input-field font-mono" placeholder="كلمة المرور الجديدة" dir="ltr" />
                <input type="text" value={pwConfirm} onChange={(e: any) => setPwConfirm(e.target.value)} className="input-field font-mono" placeholder="تأكيد" dir="ltr" />
              </div>
              {pwMsg && <div className="text-xs text-red-600 mt-2">{pwMsg}</div>}
              <button onClick={changePassword} disabled={busy === 'pw'} className="mt-2 text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0B2438' }}>{busy === 'pw' ? '...' : 'تعيين'}</button>
            </div>
          )}
        </div>

        {/* Details grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Section title="الهوية والسجل التجاري" icon={<Glyph e="🏛" />}>
            <Field label="الاسم (عربي)">{p.company_name_ar}</Field>
            <Field label="الاسم (إنجليزي)">{p.company_name_en}</Field>
            <Field label="رقم السجل التجاري">{p.commercial_registration}</Field>
            <Field label="الاسم الرسمي (واثق)">{p.cr_official_name}</Field>
            <Field label="النشاط (واثق)">{p.cr_activity}</Field>
            <Field label="حالة السجل">{p.cr_status}</Field>
            <Field label="إصدار / انتهاء السجل">{dt(p.cr_issue_date)} — {dt(p.cr_expiry_date)}</Field>
            <Field label="الرقم الضريبي">{p.vat_number ? <span dir="ltr" className="font-mono">{p.vat_number}</span> : null}</Field>
            {p.role === 'supplier' && p.vat_number && (
              <div className="rounded-xl border border-gray-200 bg-[#F5F7FA] p-3 text-sm space-y-2">
                {p.vat_verified_at
                  ? <div className="font-semibold text-[#0F6E56]">تحقّقت الإدارة من الرقم الضريبي في {dt(p.vat_verified_at)}</div>
                  : <div className="text-gray-700">لم يُتحقَّق من الرقم الضريبي بعد.</div>}
                <div className="flex flex-wrap items-center gap-2">
                  {p.vat_verified_at ? (
                    <button type="button" disabled={busy === 'vat'} onClick={() => setVatVerified(false)}
                      className="min-h-[44px] px-4 rounded-xl text-sm font-bold border border-gray-300 bg-white text-[#0B2438] disabled:opacity-50">
                      {busy === 'vat' ? '…' : 'إلغاء التحقق'}
                    </button>
                  ) : (
                    <button type="button" disabled={busy === 'vat'} onClick={() => setVatVerified(true)}
                      className="min-h-[44px] px-4 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: '#0B2438' }}>
                      {busy === 'vat' ? '…' : 'تحقّقتُ من الرقم في موقع هيئة الزكاة'}
                    </button>
                  )}
                  {/* manual check only: the admin opens ZATCA's VAT-number lookup (no scraping) */}
                  <a href="https://zatca.gov.sa/en/eServices/Pages/eServices-007.aspx" target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center min-h-[44px] font-bold text-[#8F6820] underline underline-offset-2">صفحة التحقق في هيئة الزكاة والضريبة والجمارك</a>
                </div>
              </div>
            )}
          </Section>

          <Section title="التواصل والحساب" icon={<Glyph e="✉" />}>
            <Field label="البريد الإلكتروني">{authInfo?.email
              ? <><a href={'mailto:' + authInfo.email} dir="ltr" className="text-[#8F6820] hover:underline">{authInfo.email}</a> <span className="text-xs text-gray-500">{authInfo.email_confirmed_at ? '(مؤكد ' + dt(authInfo.email_confirmed_at) + ')' : '(غير مؤكد)'}</span></>
              : authInfo?.placeholder_email ? <span className="text-gray-500">لا يوجد بريد (سُجّل بالجوال)</span> : '—'}</Field>
            <Field label="رقم الجوال (الملف)">{p.phone ? <><a href={'tel:' + String(p.phone).replace(/[^\d+]/g, '')} dir="ltr" className="text-[#0B2438] hover:underline">{p.phone}</a>{p.phone_verified_at ? <span className="text-xs text-gray-500"> (موثّق {dt(p.phone_verified_at)})</span> : null}</> : null}</Field>
            {p.role !== 'admin' && !closed && p.phone && (
              <div className="py-2">
                {p.phone_verified_at
                  ? <button type="button" disabled={busy === 'phoneov'} onClick={() => setPhoneVerified(false)} className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50">إلغاء توثيق الجوال</button>
                  : !phoneOv
                    ? <button type="button" onClick={() => setPhoneOv(true)} className="text-xs px-3 py-1.5 rounded-lg border border-[#D4A543] text-[#8F6820] hover:bg-[#D4A543]/10">تجاوز توثيق الجوال</button>
                    : <div className="rounded-xl border border-[#D4A543]/50 bg-[#D4A543]/5 p-3">
                        <p className="text-xs text-gray-700 mb-2">يُوثَّق الرقم <span dir="ltr">{p.phone}</span> دون رمز. يُسجَّل السبب باسمك، ويصل صاحب الحساب إشعار.</p>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {['لم يصله رمز التحقق وتأكدت من الرقم بالتواصل معه', 'حساب تجريبي'].map(r => (
                            <button key={r} type="button" onClick={() => setPhoneReason(r)} className={`text-xs px-2.5 py-1 rounded-full border ${phoneReason === r ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'bg-white border-gray-300 text-gray-700'}`}>{r}</button>
                          ))}
                        </div>
                        <input value={phoneReason} maxLength={300} onChange={e => setPhoneReason(e.target.value)} placeholder="سبب التجاوز (مطلوب)" className="input-field text-sm mb-2" />
                        <div className="flex gap-2">
                          <button type="button" disabled={busy === 'phoneov' || !phoneReason.trim()} onClick={() => setPhoneVerified(true)} className="text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0B2438' }}>{busy === 'phoneov' ? '...' : 'توثيق الرقم'}</button>
                          <button type="button" onClick={() => { setPhoneOv(false); setPhoneReason('') }} className="text-xs px-3 py-2 rounded-xl border border-gray-200 text-gray-600">تراجع</button>
                        </div>
                      </div>}
              </div>
            )}
            {authInfo?.phone && <Field label="رقم الجوال (الدخول)"><a href={'tel:+' + String(authInfo.phone).replace(/\D/g, '')} dir="ltr" className="text-[#0B2438] hover:underline">{authInfo.phone}</a><span className="text-xs text-gray-500">{authInfo.phone_confirmed_at ? ' (مؤكد ' + dt(authInfo.phone_confirmed_at) + ')' : ' (غير مؤكد)'}</span></Field>}
            {p.contact_phone && p.contact_phone !== p.phone && <Field label="جوال التواصل"><a href={'tel:' + String(p.contact_phone).replace(/[^\d+]/g, '')} dir="ltr" className="text-[#0B2438] hover:underline">{p.contact_phone}</a></Field>}
            <Field label="طرق الدخول">{Array.isArray(authInfo?.providers) && authInfo.providers.length ? authInfo.providers.join('، ') : null}</Field>
            <Field label="آخر دخول">{dtt(authInfo?.last_sign_in_at)}</Field>
            <Field label="تاريخ التسجيل">{dtt(p.created_at)}</Field>
            <Field label="آخر تحديث">{dtt(p.updated_at)}</Field>
            <Field label="معرّف الحساب (ID)"><span className="font-mono text-xs" dir="ltr">{p.id}</span></Field>
          </Section>

          <Section title="الموقع والعنوان الوطني" icon={<Glyph e="📍" />}>
            <Field label="المنطقة / المدينة">{[p.region, p.city].filter(Boolean).join(' / ') || '—'}</Field>
            <Field label="الحي">{p.district}</Field>
            <Field label="الشارع / رقم المبنى">{[p.street_name, p.building_number].filter(Boolean).join(' — ') || '—'}</Field>
            <Field label="الرمز البريدي / الرقم الإضافي">{[p.postal_code, p.additional_number].filter(Boolean).join(' — ') || '—'}</Field>
            <Field label="العنوان الوطني المختصر"><span className="font-mono" dir="ltr">{p.national_short_address || '—'}</span></Field>
            {p.latitude && p.longitude && (
              <Field label="الإحداثيات"><a href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`} target="_blank" rel="noreferrer" className="text-[#8F6820] hover:underline"><Glyph e="🗺" /> فتح على الخريطة</a></Field>
            )}
          </Section>

          <Section title="التصنيف" icon={<Glyph e="🏷" />}>
            <Field label="نوع الحساب">{roleAr(p.role)}</Field>
            {p.role === 'supplier' && (
              <div className="py-1.5 border-b border-gray-50">
                <div className="text-xs text-gray-400 mb-1">نوع الحساب · الفئة: <b className="text-[#0B2438]">{tierLabel(p.supplier_tier, 'ar')}</b> <span className="text-gray-300">(تلقائية)</span></div>
                <select value={p.provider_type || 'company'} disabled={busy === 'provider_type' || closed} onChange={(e: any) => changeSellerKind(e.target.value)} className="text-xs border border-[#0B2438]/20 text-[#0B2438] bg-[#0B2438]/5 rounded-lg px-2 py-1.5 disabled:opacity-50">
                  {/* review #46: an old value (broker, price_agent, workshop, online_store, dealer) shows as itself, not as the first option */}
                  {!knownKind && <option value={p.provider_type} disabled>{p.provider_type} (نوع قديم)</option>}
                  <option value="individual">وسيط تسعير (فرد)</option>
                  <option value="company">شركة (النشاط غير محدد)</option>
                  {COMPANY_ACTIVITIES.map(a => <option key={a.k} value={a.k}>{a.ar}</option>)}
                </select>
              </div>
            )}
            {p.role === 'contractor' && (
              <div className="py-1.5 border-b border-gray-50">
                <div className="text-xs text-gray-400 mb-1">درجة التصنيف (للمقاولين)</div>
                <select value={p.contractor_grade || ''} onChange={(e: any) => setField('contractor_grade', e.target.value || null)} className="text-xs border border-[#0B2438]/20 text-[#0B2438] bg-[#0B2438]/5 rounded-lg px-2 py-1.5">
                  <option value="">-- الدرجة --</option><option value="A">أ — فوق 100M</option><option value="B">ب — 30–100M</option><option value="C">ج — 5–30M</option><option value="D">د — أقل من 5M</option>
                </select>
              </div>
            )}
            {p.role === 'supplier' && (
              <div className="py-1.5 border-b border-gray-50">
                <div className="text-xs text-gray-400 mb-1.5"><Glyph e="🏅" /> اعتمادات المورد (تظهر للمشترين كدليل ثقة)</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(APPROVAL_LABELS).map(([key, label]) => {
                    const on = Array.isArray(p.approvals) && p.approvals.includes(key)
                    return (
                      <button key={key} type="button" disabled={busy === 'approvals'}
                        onClick={() => {
                          const cur = Array.isArray(p.approvals) ? p.approvals : []
                          const next = on ? cur.filter((x: string) => x !== key) : [...cur, key]
                          setField('approvals', next)
                        }}
                        className={`text-xs px-2.5 py-1 rounded-full border font-semibold transition-all ${on ? 'text-white border-transparent' : 'text-gray-500 border-gray-200 hover:border-gray-300'}`}
                        style={on ? { background: '#0F6E56' } : {}}>
                        {on ? '✓ ' : '+ '}{label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {p.role === 'supplier' && <Field label="الحد الأدنى للطلب">{p.min_order_value > 0 ? sar(p.min_order_value) : 'بدون'}</Field>}
            {p.role === 'supplier' && p.auto_classification && (
              <Field label="فحص التصنيف الآلي">
                <span className={p.auto_classification === 'match' ? 'text-emerald-600' : p.auto_classification === 'mismatch' ? 'text-red-600' : 'text-amber-600'}>
                  {p.auto_classification === 'match' ? 'مطابق' : p.auto_classification === 'mismatch' ? 'مشكوك' : 'يحتاج مراجعة'}
                  {p.auto_classification_confidence ? ` (${p.auto_classification_confidence}%)` : ''}{p.auto_classification_source === 'ai' ? ' — ذكاء' : ''}
                </span>
                {p.auto_classification_note && <div className="text-xs text-gray-500 mt-0.5">{p.auto_classification_note}</div>}
              </Field>
            )}
          </Section>

          <Section title="التوثيق والمستندات" icon={<Glyph e="📄" />}>
            <Field label="حالة التحقق">{isVerified ? 'موثق' : p.verification_status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}</Field>
            {p.rejection_reason && <Field label="سبب الرفض"><span className="text-red-600">{p.rejection_reason}</span></Field>}
            <Field label="مصدر التحقق">{p.cr_verification_source || '—'}{p.cr_verified_at ? ` (${dt(p.cr_verified_at)})` : ''}</Field>
            <div className="flex gap-2 mt-2 flex-wrap">
              {p.license_url && <button onClick={() => openDoc(p.license_url)} className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 text-[#8F6820] hover:bg-[#D4A543]/5"><Glyph e="📄" /> الرخصة</button>}
              {p.cr_url && <button onClick={() => openDoc(p.cr_url)} className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 text-[#8F6820] hover:bg-[#D4A543]/5"><Glyph e="📋" /> السجل</button>}
              {!p.license_url && !p.cr_url && <span className="text-xs text-gray-400">لا توجد مستندات مرفوعة</span>}
            </div>
          </Section>

          <Section title="الاشتراك والتقييم" icon={<Glyph e="⭐" />}>
            <Field label="الباقة">{p.subscription_plan || 'free'}{p.subscription_expires_at ? ` · حتى ${dt(p.subscription_expires_at)}` : ''}</Field>
            <Field label="التقييم">{p.rating_count > 0 ? `${Number(p.rating_avg).toFixed(1)} من 5 (${p.rating_count} تقييم)` : 'لا توجد تقييمات'}</Field>
            <Field label="حالة النشاط">{closed ? 'مغلق نهائياً' : !active ? 'موقوف' : bannedUntil ? 'موقوف حتى ' + dt(bannedUntil) : 'نشط'}</Field>
          </Section>
        </div>

        {/* Activity */}
        <div className="mt-5">
          {p.role === 'contractor' ? (
            <Section title={`النشاط — طلبات التسعير (${rfqs.length}) والمشاريع (${projects.length})`} icon={<Glyph e="📋" />}>
              {rfqs.length === 0 && projects.length === 0 ? <div className="text-sm text-gray-400 py-2">لا يوجد نشاط بعد</div> : (
                <div className="space-y-2">
                  {rfqs.map((r: any) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-xs bg-[#f4f6f9] rounded-lg p-2.5 flex-wrap">
                      <span className="font-semibold" style={{ color: '#0B2438' }}>{r.product_name}</span>
                      <span className="text-gray-500">{r.quantity} {r.unit}</span>
                      {r.ref_no && <span className="text-gray-500 font-mono" dir="ltr">RFQ-{r.ref_no}</span>}
                      <span className="badge text-xs badge-gray">{rfqStateLabel(r)}</span>
                      <span className="text-gray-500">ينتهي التسعير: {dtt(r.expires_at)}</span>
                      <span className="text-warn-text">{r.offer_count || 0} عرض</span>
                      <span className="text-gray-400">{dt(r.created_at)}</span>
                    </div>
                  ))}
                  {projects.map((pr: any) => (
                    <div key={pr.id} className="flex items-center justify-between gap-2 text-xs bg-[#D4A543]/5 rounded-lg p-2.5 flex-wrap">
                      <span className="font-semibold" style={{ color: '#0B2438' }}><Glyph e="🏗" /> {pr.title}</span>
                      <span className="badge text-xs badge-gray">{RFQ_STATUS[pr.status] || pr.status}</span>
                      <span className="text-gray-400">{dt(pr.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          ) : p.role === 'supplier' ? (
            <Section title={`النشاط — العروض المقدّمة (${myOffers.length})`} icon={<Glyph e="📨" />}>
              {myOffers.length === 0 ? <div className="text-sm text-gray-400 py-2">لا توجد عروض بعد</div> : (
                <div className="space-y-2">
                  {myOffers.map((o: any) => (
                    <div key={o.id} className="flex items-center justify-between gap-2 text-xs bg-[#f4f6f9] rounded-lg p-2.5 flex-wrap">
                      <span className="font-semibold" style={{ color: '#0B2438' }}>{o.rfqs?.product_name || 'طلب'}</span>
                      <span className="text-emerald-700 font-bold">{sar(o.total_price)}</span>
                      {o.delivery_days != null && <span className="text-gray-500"><Glyph e="⏱" /> {o.delivery_days} يوم</span>}
                      {o.rfqs?.ref_no && <span className="text-gray-500 font-mono" dir="ltr">RFQ-{o.rfqs.ref_no}</span>}
                      <span className="badge text-xs badge-gray">{offerStateLabel(o)}</span>
                      <span className="text-gray-500">ينتهي التسعير: {dtt(o.rfqs?.expires_at)}</span>
                      <span className="text-gray-400">{dt(o.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          ) : null}
        </div>

        {/* This account's conversations with buyers / suppliers (owner 2026-11-29: full access) */}
        <div className="mt-5">
          <Section title={`محادثاته (${convs.length})`} icon={<Glyph e="💬" />}>
            {convs.length === 0 ? <div className="text-sm text-gray-400 py-2">لا توجد محادثات</div> : (
              <div className="space-y-2">
                {convs.map((cv: any) => {
                  const other = cv.contractor_id === id ? cv.supplier_id : cv.contractor_id
                  return (
                    <div key={cv.id} className="flex items-center justify-between gap-2 text-xs bg-[#f4f6f9] rounded-lg p-2.5 flex-wrap">
                      <span className="font-semibold" style={{ color: '#0B2438' }}>
                        {cv.contractor_id === id ? 'مع المورد: ' : 'مع المشتري: '}
                        {other ? <Link href={`/admin/users/${other}`} className="hover:underline">{convNames[other] || '—'}</Link> : '—'}
                      </span>
                      <span className="text-gray-500 truncate max-w-[16rem]">{cv.last_message || ''}</span>
                      <span className="text-gray-400">{dtt(cv.last_message_at || cv.created_at)}</span>
                      <Link href={`/messages?c=${cv.id}`} className="font-bold text-[#8F6820] hover:underline">فتح المحادثة</Link>
                    </div>
                  )
                })}
              </div>
            )}
          </Section>
        </div>

        {/* Support / internal messaging with this user */}
        <div className="mt-5">
          <Section title="الرسائل / الدعم" icon={<Glyph e="💬" />}>
            <SupportThread userId={id} viewerRole="admin" />
          </Section>
        </div>
      </div>
    </AppShell>
  )
}

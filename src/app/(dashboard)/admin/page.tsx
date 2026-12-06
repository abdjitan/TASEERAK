'use client'

import { useState, useEffect } from 'react'
import UsageStats from '@/components/admin/UsageStats'
import Link from 'next/link'
import PageLoader from '@/components/shared/PageLoader'
import { createClient } from '@/lib/supabase/client'
import { fileHref } from '@/lib/fileHref'
import { dealStage } from '@/lib/dealStage'
import Logo from '@/components/shared/Logo'
import AppShell from '@/components/shared/AppShell'
import { SECTOR_LABELS, getGroupedSubCategories } from '@/types'
import { safeHttpUrl } from '@/lib/safeUrl'
import { tierLabel, COMPANY_ACTIVITIES } from '@/lib/sellers'
import { clearAllLocalDrafts } from '@/lib/localDraft'
import Glyph from '@/components/shared/Glyph'
import { countryAr, outsideSaudi } from '@/lib/countries'
import { getNav } from '@/lib/nav'
import { FEATURES } from '@/lib/features'
import { askConfirm } from '@/lib/askConfirm'

// the privileged admin actions go through /api/admin/action (owner 2026-11-29: the edge function's CORS blocked taseerak.com)
async function adminAction(body: any): Promise<{ data: any; error: any }> {
  try {
    const r = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? { data: j, error: null } : { data: j, error: { message: j?.error || String(r.status) } }
  } catch (e: any) { return { data: null, error: { message: e?.message || 'network' } } }
}


// Free official checks for the manual CR review (no scraping: the admin opens them himself).
// ZATCA's public VAT-registration check searches by VAT number OR the unified CR number (700…).
const ZATCA_VAT_CHECK = 'https://zatca.gov.sa/ar/eServices/Pages/eServices-007.aspx'
const QR_HINT = 'امسح رمز QR في شهادة السجل بجوالك: يجب أن يفتح صفحة رسمية تابعة لوزارة التجارة (mc.gov.sa) أو المركز السعودي للأعمال (business.sa) وتطابق بياناتها المستند.'

export default function AdminPanel() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('pending')
  const [launchUntil, setLaunchUntil] = useState<any>(null)
  const [users, setUsers] = useState<any[]>([])
  const [stats, setStats] = useState({ total: 0, contractors: 0, suppliers: 0, pending: 0, verified: 0 })
  const [actionLoading, setActionLoading] = useState('')
  const [msg, setMsg] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('') // '' | 'contractor' | 'supplier'
  const [rejectModal, setRejectModal] = useState<any>(null) // { id, name }
  const [rejectReason, setRejectReason] = useState('')
  const [materialReqs, setMaterialReqs] = useState<any[]>([])
  // Requests/offers overview + auth emails
  const [rfqs, setRfqs] = useState<any[]>([])
  const [offers, setOffers] = useState<any[]>([])
  const [projects, setProjects] = useState<any[]>([])
  const [projectItems, setProjectItems] = useState<any[]>([])
  const [emails, setEmails] = useState<any>({}) // { [userId]: { email, phone, last_sign_in_at, ... } }
  // a closed account (profiles.closed_at, migration 309; or the deleted.invalid sign-in address) stays closed (review #2)
  const isClosedAccount = (u: any) => !!u?.closed_at || /@deleted\.invalid$/i.test(String(emails[u?.id]?.email || ''))
  const [support, setSupport] = useState<any[]>([]) // all support_messages (admin reads all)
  const [objections, setObjections] = useState<any[]>([]) // cr_objections (fake-account reports)
  const [changeReqs, setChangeReqs] = useState<any[]>([]) // profile_change_requests (name/classification)
  const [kindReqs, setKindReqs] = useState<any[]>([]) // seller_kind_requests (305): independent ⇄ company after the first offer
  // launch switches: SMS down (282) and CR enforcement (305)
  const [smsDown, setSmsDown] = useState<boolean | null>(null)
  const [crEnforce, setCrEnforce] = useState<boolean | null>(null)
  const [crClaims, setCrClaims] = useState<any[]>([]) // cr_claims (171): someone asks for a CR held by another account
  const [crChecks, setCrChecks] = useState<any[]>([]) // cr_document_checks (172): AI reads of uploaded CRs, newest first
  const [expandedRfq, setExpandedRfq] = useState<any>(null)
  const [expandedProject, setExpandedProject] = useState<any>(null)
  // Admin password change
  const [pwModal, setPwModal] = useState<any>(null) // { id, name, email }
  const [pwValue, setPwValue] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [pwMsg, setPwMsg] = useState('')
  // dispute resolution: a required text with a preview of what both parties receive (UX-127)
  const [dispModal, setDispModal] = useState<any>(null) // { id, text }
  // cancel a deal by an admin decision, with a required reason (round-6 UX-003, migration 285 admin_close_deal)
  const [closeModal, setCloseModal] = useState<any>(null) // { id, text, label }
  // ?filter=stuck (from the owner dashboard «متأخرة» tile): only late deals, same rule as admin_overview (UX-128)
  const [dealFilter, setDealFilter] = useState('')

  useEffect(() => {
    async function init() {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { window.location.href = '/login'; return }

      // Check admin role
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).single()
      if (profile?.role !== 'admin') { window.location.href = '/'; return }

      setUser(session.user)
      const qTab = new URLSearchParams(window.location.search).get('tab')
      if (qTab) setTab(qTab)
      setDealFilter(new URLSearchParams(window.location.search).get('filter') || '')
      const qq = new URLSearchParams(window.location.search).get('q')
      if (qq) setSearch(qq)
      await loadData(supabase)
      setLoading(false)
    }
    init()
  }, [])

  async function loadData(supabase?: any) {
    const client = supabase || createClient()
    const { data: cfg } = await client.from('app_config').select('launch_free_until').maybeSingle()
    setLaunchUntil(cfg?.launch_free_until || null)
    // Bound the admin download so it doesn't pull the whole market to the browser (phase-0).
    // Analytics/queues run over the most-recent LIM rows; a fully paginated per-queue admin
    // redesign is a later roadmap item. Totals below come from exact count() queries so the
    // headline stats stay accurate regardless of this cap.
    const LIM = 2000
    const { data: allUsers } = await client.from('profiles').select('*').order('created_at', { ascending: false }).limit(LIM)
    setUsers(allUsers || [])
    const { data: mreqs } = await client.from('material_requests')
      .select('*, supplier:profiles!supplier_id(company_name_ar), requester:profiles!requested_by(company_name_ar, role)')
      .order('created_at', { ascending: false }).limit(LIM)
    setMaterialReqs(mreqs || [])

    // Requests / offers overview (admin can read all via RLS is_admin())
    const [{ data: rfqRows }, { data: offerData }, { data: projData }, { data: pItems }, { data: privRows }] = await Promise.all([
      client.from('rfqs').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('offers').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('project_rfqs').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('project_rfq_items').select('*').limit(LIM),
      client.from('rfq_private').select('rfq_id, delivery_location, delivery_geo').limit(LIM), // precise location (H2)
    ])
    const privById = new Map((privRows || []).map((x: any) => [x.rfq_id, x]))
    const rfqData = (rfqRows || []).map((r: any) => ({ ...r, ...(privById.get(r.id) || {}) }))
    setRfqs(rfqData || [])
    setOffers(offerData || [])
    setProjects(projData || [])
    setProjectItems(pItems || [])

    const [{ data: supp }, { data: objs }, { data: pcr }, { data: claims }, { data: checks }] = await Promise.all([
      client.from('support_messages').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('cr_objections').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('profile_change_requests').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('cr_claims').select('*').order('created_at', { ascending: false }).limit(LIM),
      client.from('cr_document_checks').select('id, profile_id, claim_id, file_path, extracted, flags, error, created_at').order('created_at', { ascending: false }).limit(LIM),
    ])
    setSupport(supp || [])
    const [{ data: kreqs }, { data: sd }, { data: ce }] = await Promise.all([
      client.from('seller_kind_requests').select('*').order('created_at', { ascending: false }).limit(500),
      client.rpc('sms_is_down'),
      client.rpc('cr_enforced'),
    ])
    setKindReqs(kreqs || [])
    setSmsDown(typeof sd === 'boolean' ? sd : null)
    setCrEnforce(typeof ce === 'boolean' ? ce : null)
    setObjections(objs || [])
    setChangeReqs(pcr || [])
    setCrClaims(claims || [])
    setCrChecks(checks || [])

    // Auth emails via the privileged edge function (non-blocking — cards still
    // render if this fails, e.g. function not yet deployed).
    try {
      const { data: ed } = await adminAction({ action: 'list_emails' })
      if (ed?.emails) setEmails(ed.emails)
    } catch {}

    // Accurate headline totals via exact count() (head:true → no rows transferred).
    const p = () => client.from('profiles').select('*', { count: 'exact', head: true })
    const [ct, cc, cs, cp, cv] = await Promise.all([
      p(), p().eq('role', 'contractor'), p().eq('role', 'supplier'),
      p().eq('verification_status', 'pending').neq('role', 'contractor'), p().eq('verification_status', 'verified'),
    ])
    setStats({
      total: ct.count || 0, contractors: cc.count || 0, suppliers: cs.count || 0,
      pending: cp.count || 0, verified: cv.count || 0,
    })
  }

  async function updateStatus(profileId: string, status: 'verified' | 'rejected', reason?: string) {
    setActionLoading(profileId)
    const supabase = createClient()
    // 171: one RPC (audit + notification). A CR held by another account comes back as an error.
    const { error } = await supabase.rpc('admin_review_verification', { p_user_id: profileId, p_decision: status, p_reason: reason || null })
    setMsg(error ? `تعذّر التنفيذ: ${error.message}` : `✓ تم ${status === 'verified' ? 'الموافقة' : 'الرفض'} بنجاح`)
    setTimeout(() => setMsg(''), error ? 8000 : 3000)
    await loadData()
    setActionLoading('')
    setRejectModal(null)
    setRejectReason('')
  }

  // مودال مراجعة/تعديل طلب المادة قبل الاعتماد
  const [matEdit, setMatEdit] = useState<any>(null) // الطلب الجاري مراجعته
  const [matName, setMatName] = useState('')
  const [matSector, setMatSector] = useState('')
  const [matGroup, setMatGroup] = useState('')
  const [matNote, setMatNote] = useState('')
  const [matAi, setMatAi] = useState(false) // جارٍ اقتراح التصنيف بالذكاء الاصطناعي
  const [matAiMsg, setMatAiMsg] = useState('')
  function openMatEdit(r: any) {
    setMatEdit(r); setMatName(r.name || ''); setMatSector(r.sector || 'civil'); setMatGroup(r.sub_category || ''); setMatNote(r.admin_note || ''); setMatAiMsg('')
  }

  // اقتراح القطاع/المجموعة بالذكاء الاصطناعي من اسم المادة ووصفها
  async function aiSuggestMaterial() {
    if (!matEdit) return
    setMatAi(true); setMatAiMsg('')
    try {
      const text = [matName, matEdit.description].filter(Boolean).join(' — ')
      const res = await fetch('/api/match-material', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
      const d = await res.json()
      if (d?.sector) { setMatSector(d.sector); if (d.sub_category) setMatGroup(d.sub_category); if (d.product_name) setMatName(d.product_name) }
      setMatAiMsg(d?.sub_category_label ? `✓ اقتراح: ${(SECTOR_LABELS as any)[d.sector] || d.sector} ← ${d.group_label}${d.source === 'ai' ? '' : ' (كلمات مفتاحية)'}` : 'لم نتمكن من الاقتراح — صنّف يدوياً')
    } catch { setMatAiMsg('تعذّر الاقتراح، حاول مجدداً') }
    finally { setMatAi(false) }
  }

  async function reviewMaterial(reqId: string, status: 'approved' | 'rejected', edits?: any) {
    setActionLoading(reqId)
    const supabase = createClient()
    if (status === 'approved') {
      // الاعتماد يضيف المادة فعلياً لقائمة المواد (catalog) عبر دالة آمنة — مع تعديلات الأدمن
      const { error } = await supabase.rpc('approve_material_request', {
        p_id: reqId,
        p_sector: edits?.sector || null, p_sub_category: edits?.group || null,
        p_name: edits?.name || null, p_admin_note: edits?.note || null,
      })
      if (error) { setMsg('تعذّر الاعتماد — حاول مجدداً'); setTimeout(() => setMsg(''), 3000); setActionLoading(''); return }
    } else {
      const reason = String(edits?.note || '').trim()
      if (!reason) { setMsg('تعذّر الرفض: اكتب سبب الرفض، فهو يصل إلى مقدّم الطلب.'); setTimeout(() => setMsg(''), 5000); setActionLoading(''); return }
      const { error } = await supabase.rpc('admin_reject_material_request', { p_id: reqId, p_reason: reason })
      if (error) { setMsg('تعذّر الرفض: ' + (error.message || 'خطأ')); setTimeout(() => setMsg(''), 8000); setActionLoading(''); return }
    }
    setMatEdit(null)
    setMsg(`✓ تم ${status === 'approved' ? 'قبول المادة وإضافتها' : 'رفض المادة وإبلاغ مقدّم الطلب'}`)
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  // 🤖 إعادة فحص تصنيف المورد (كلمات مفتاحية + ذكاء اصطناعي إن وُجد المفتاح)
  async function reclassify(profileId: string) {
    setActionLoading(profileId)
    try {
      const res = await fetch('/api/classify-supplier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supplierId: profileId }),
      })
      const j = await res.json()
      setMsg(j?.autoVerified ? '✓ تطابق واضح — تم التوثيق تلقائياً' : 'تم تحديث نتيجة الفحص')
    } catch {
      setMsg('تعذّر الفحص، حاول لاحقاً')
    }
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  // Admin sets a new password for ANY account (via the privileged edge function)
  async function changeUserPassword() {
    if (!pwModal) return
    setPwMsg('')
    if ((pwValue || '').length < 8) { setPwMsg('كلمة المرور يجب ألا تقل عن 8 أحرف'); return }
    if (pwValue !== pwConfirm) { setPwMsg('كلمتا المرور غير متطابقتين'); return }
    setActionLoading('pw-' + pwModal.id)
    try {
      const supabase = createClient()
      const { data, error } = await adminAction({ action: 'set_password', userId: pwModal.id, newPassword: pwValue })
      if (data?.ok) {
        setMsg(`✓ تم تغيير كلمة المرور لـ ${pwModal.name}`)
        setTimeout(() => setMsg(''), 3500)
        setPwModal(null); setPwValue(''); setPwConfirm('')
      } else {
        setPwMsg('تعذّر التغيير: ' + (data?.error || error?.message || 'حاول مجدداً'))
      }
    } catch (e: any) {
      setPwMsg('خطأ: ' + (e?.message || 'تعذّر الاتصال'))
    }
    setActionLoading('')
  }

  // Display helpers
  const RFQ_STATUS: Record<string, string> = { open: 'مفتوح', closed: 'مغلق', awarded: 'تمّ اختيار العرض', cancelled: '✕ ملغي', expired: 'منتهي' }
  const OFFER_STATUS: Record<string, string> = { pending: 'بانتظار', submitted: 'مُقدّم', accepted: '✓ مقبول', rejected: '✕ مرفوض', withdrawn: '↩ مسحوب' }
  const sar = (n: any) => (n || n === 0) ? Number(n).toLocaleString('en-US') + ' ر.س' : '—'
  const dt = (d: any) => d ? new Date(d).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn') : '—'

  // BOQ/shared files live in the now-private "licenses" bucket — open via the auth-gated
  // /api/file proxy, which signs a short-lived URL (handles both full URLs and bare paths) (H9).
  function openBoq(val: string) {
    if (!val) return
    window.open(fileHref(val), '_blank')
  }

  // Export the currently-filtered users to a CSV file (Excel-friendly, UTF-8 BOM)
  function exportCSV() {
    const rows = filtered.map((u: any) => ({
      الاسم: u.company_name_ar || '', 'الاسم (EN)': u.company_name_en || '',
      النوع: u.role === 'contractor' ? 'مشتري' : u.role === 'admin' ? 'إدارة' : 'مورد',
      البريد: emails[u.id]?.email || '', الجوال: u.phone || '',
      المنطقة: u.region || '', المدينة: u.city || '',
      'السجل التجاري': u.commercial_registration || '', 'الرقم الضريبي': u.vat_number || '',
      الفئة: u.supplier_tier || u.contractor_grade || '',
      'حالة التحقق': u.verification_status || '', نشط: u.is_active === false ? 'لا' : 'نعم',
      'تاريخ التسجيل': u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : '',
    }))
    const headers = Object.keys(rows[0] || { الاسم: '' })
    // SEC-15: neutralize spreadsheet formula injection (a company name like =HYPERLINK(...) would
    // otherwise execute when the admin opens the CSV in Excel) by prefixing risky leading chars.
    const esc = (v: any) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"` }
    const csv = [headers.map(esc).join(','), ...rows.map((r: any) => headers.map((h: any) => esc(r[h])).join(','))].join('\r\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `taseerak-users-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function resolveDispute(offerId: string, text: string) {
    const resolution = text.trim()
    if (!resolution) return
    setDispModal(null)
    setActionLoading('disp-' + offerId)
    const supabase = createClient()
    // عبر RPC خاصّ بالإدارة: يوثّق الحل ويُشعِر الطرفين (إشعار داخلي + web-push).
    const { error } = await supabase.rpc('admin_resolve_dispute', { p_offer_id: offerId, p_resolution: resolution })
    setMsg(error ? ('تعذّر حل النزاع: ' + (error.message || 'خطأ')) : '✓ تم حل النزاع وإشعار الطرفين')
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  async function closeDeal(offerId: string, text: string) {
    // no final full stop: the notice adds its own (round-7 UX-089)
    const reason = text.trim().replace(/[\s.。۔!؟?،,;:]+$/u, '')
    if (!reason) return
    setCloseModal(null)
    setActionLoading('close-' + offerId)
    const supabase = createClient()
    // the server stamps deal_closed_at/deal_closed_reason, resolves the open dispute and tells both parties
    const { error } = await supabase.rpc('admin_close_deal', { p_offer_id: offerId, p_reason: reason })
    setMsg(error ? ('تعذّر إلغاء الصفقة: ' + (error.message || 'خطأ')) : 'أُلغيت الصفقة وأُبلغ الطرفان')
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  async function resolveObjection(id: string, status: 'reviewed' | 'dismissed') {
    setActionLoading('obj-' + id)
    const supabase = createClient()
    await supabase.from('cr_objections').update({ status }).eq('id', id)
    setMsg(status === 'reviewed' ? '✓ تم وسم البلاغ كمراجَع' : '✕ تم رفض البلاغ')
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  async function resolveClaim(id: string, decision: 'approved' | 'rejected') {
    const note = prompt(decision === 'approved'
      ? 'سيُنقل السجل إلى صاحب الطلب ويعود صاحبه الحالي إلى «قيد المراجعة». ملاحظة (اختيارية):'
      : 'سبب الرفض (يظهر لصاحب الطلب، اختياري):')
    if (note === null) return // «إلغاء» cancels the whole action (UX-127)
    setActionLoading('claim-' + id)
    const supabase = createClient()
    const { error } = await supabase.rpc('admin_resolve_cr_claim', { p_claim_id: id, p_decision: decision, p_note: note || null })
    setMsg(error ? `تعذّر التنفيذ: ${error.message}` : decision === 'approved' ? '✓ نُقل السجل إلى صاحب الطلب' : '✕ رُفض الطلب')
    setTimeout(() => setMsg(''), error ? 8000 : 3000)
    await loadData()
    setActionLoading('')
  }

  // 172: AI read of an uploaded CR (helper only; manual when off / capped / unreadable)
  async function readCr(body: any, key: string) {
    setActionLoading(key)
    const r = await fetch('/api/verification/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => null)
    const why: any = { no_key: 'القراءة الآلية غير مفعّلة (لا يوجد مفتاح).', cap_reached: 'بلغت القراءة الآلية حدّها الشهري.', spend_unknown: 'تعذّر التحقق من حدّ التكلفة، راجِع يدوياً.', read_failed: 'تعذّرت قراءة المستند، راجِعه يدوياً.', file_unavailable: 'تعذّر فتح الملف.', file_type: 'نوع الملف غير مدعوم للقراءة.' }
    setMsg(j?.mode === 'ai' ? '✓ قُرئ المستند' : (why[j?.reason] || j?.message || 'تعذّرت القراءة'))
    setTimeout(() => setMsg(''), 5000)
    await loadData()
    setActionLoading('')
  }

  async function reviewChangeReq(id: string, approve: boolean) {
    let note = ''
    if (!approve) {
      const v = prompt('سبب الرفض (يظهر للمستخدم، اختياري):')
      if (v === null) return // «إلغاء» no longer rejects anyway (UX-127)
      note = v
    }
    setActionLoading('pcr-' + id)
    const supabase = createClient()
    const { data, error } = await supabase.rpc('review_profile_change', { p_id: id, p_approve: approve, p_note: note || null })
    if (error || !data?.ok) setMsg('تعذّر تنفيذ الإجراء')
    else setMsg(approve ? '✓ تم اعتماد التغيير وتطبيقه' : '✕ تم رفض الطلب')
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  // 305: approve / reject a seller's kind change (approve applies it and notifies the seller)
  async function decideKindReq(id: string, approve: boolean) {
    let note = ''
    if (!approve) {
      const v = prompt('سبب الرفض (يظهر للبائع، اختياري):')
      if (v === null) return
      note = v
    } else if (!(await askConfirm('اعتماد تغيير نوع الحساب وتطبيقه الآن؟'))) return
    setActionLoading('skr-' + id)
    const { error } = await createClient().rpc('admin_decide_seller_kind', { p_id: id, p_approve: approve, p_note: note || null })
    setMsg(error ? 'تعذّر تنفيذ الإجراء' : approve ? '✓ تم اعتماد تغيير نوع الحساب وتطبيقه' : '✕ تم رفض الطلب')
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  // launch switches (admin-only RPCs; aal2 enforced by is_admin)
  async function toggleSwitch(which: 'sms' | 'cr', on: boolean) {
    const q = which === 'sms'
      ? (on ? 'تفعيل وضع تعطّل الرسائل النصية؟ سيكفي البريد الموثّق للتصرّف دون جوال موثّق.' : 'إيقاف وضع تعطّل الرسائل النصية؟ سيعود توثيق الجوال مطلوباً.')
      : (on ? 'تفعيل إلزام السجل التجاري؟ لن تستطيع المحلات والشركات التي لم تضف سجلها التسعير، ولن يصل للمشتري أي عرض قبل السجل.' : 'إيقاف إلزام السجل التجاري؟ ستسعّر المحلات والشركات دون سجل مع تنبيه بإضافته.')
    if (!(await askConfirm(q, { danger: on }))) return
    setActionLoading('sw-' + which)
    const { error } = await createClient().rpc(which === 'sms' ? 'admin_set_sms_down' : 'admin_set_cr_enforce', which === 'sms' ? { p_down: on } : { p_on: on })
    setMsg(error ? 'تعذّر تغيير الإعداد' : '✓ تم تغيير الإعداد')
    setTimeout(() => setMsg(''), 3000)
    await loadData()
    setActionLoading('')
  }

  async function handleSignOut() {
    const supabase = createClient()
    clearAllLocalDrafts()
    await supabase.auth.signOut()
    window.location.href = '/login'
  }

  // open a private verification doc via a short-lived signed URL (admin reads all).
  // legacy values stored as full public URLs still open directly.
  async function openDoc(val: string) {
    if (!val) return
    if (val.toLowerCase().startsWith('https://')) { window.open(val, '_blank', 'noopener,noreferrer'); return } // never a «javascript:» value
    const supabase = createClient()
    const { data } = await supabase.storage.from('verification').createSignedUrl(val, 3600)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  if (loading) return <PageLoader />

  // Lookup maps for the requests/offers overview
  const profileById = Object.fromEntries(users.map((u: any) => [u.id, u]))
  const offersByRfq: any = {}
  offers.forEach((o: any) => { (offersByRfq[o.rfq_id] = offersByRfq[o.rfq_id] || []).push(o) })
  const itemsByProject: any = {}
  projectItems.forEach((i: any) => { (itemsByProject[i.project_rfq_id] = itemsByProject[i.project_rfq_id] || []).push(i) })
  const rfqCountBy: any = {}
  rfqs.forEach((r: any) => { rfqCountBy[r.contractor_id] = (rfqCountBy[r.contractor_id] || 0) + 1 })
  const offerCountBy: any = {}
  offers.forEach((o: any) => { offerCountBy[o.supplier_id] = (offerCountBy[o.supplier_id] || 0) + 1 })
  const nameOf = (id: string) => profileById[id]?.company_name_ar || profileById[id]?.full_name || '—'

  // Support conversations grouped by user (latest message + unread-from-user count)
  const convByUser: any = {}
  support.forEach((m: any) => {
    const g = convByUser[m.user_id] = convByUser[m.user_id] || { userId: m.user_id, last: '', lastAt: null, lastSender: '', unread: 0 }
    if (!g.lastAt || new Date(m.created_at) > new Date(g.lastAt)) { g.last = m.content; g.lastAt = m.created_at; g.lastSender = m.sender }
    if (m.sender === 'user' && !m.read_by_admin) g.unread++
  })
  const conversations: any[] = Object.values(convByUser).sort((a: any, b: any) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime())
  const totalUnread = conversations.reduce((s: number, c: any) => s + c.unread, 0)

  // Open deal disputes (for admin mediation)
  const rfqById: any = Object.fromEntries(rfqs.map((r: any) => [r.id, r]))
  const disputes = offers.filter((o: any) => o.dispute_status === 'open')
  const openObjections = objections.filter((o: any) => o.status === 'open')
  const openChangeReqs = changeReqs.filter((r: any) => r.status === 'pending')
  const openKindReqs = kindReqs.filter((r: any) => r.status === 'pending')
  const kindName = (pt: string) => (['individual', 'broker', 'price_agent'].includes(pt) ? 'وسيط تسعير (مستقل)' : (COMPANY_ACTIVITIES.find((a: any) => a.k === pt)?.ar || 'منشأة'))
  const openClaims = crClaims.filter((c: any) => c.status === 'open')
  // newest AI read per uploaded file (crChecks is newest-first)
  const checkFor = (filePath: string | null | undefined, claimId?: string) =>
    filePath ? crChecks.find((k: any) => k.file_path === filePath && (claimId ? k.claim_id === claimId : !k.claim_id)) : undefined
  const renderCheck = (k: any) => {
    if (!k) return null
    if (!k.extracted) return <div className="mt-2 text-xs text-gray-400"><Glyph e="🤖" /> تعذّرت القراءة الآلية ({dt(k.created_at)})، راجِع المستند يدوياً.</div>
    const f = k.flags || {}, x = k.extracted
    const warn = [f.not_cr_document && 'ليس شهادة سجل تجاري', f.cr_mismatch && 'الرقم يختلف عن رقم الحساب', f.name_mismatch && 'الاسم يختلف عن اسم الحساب', f.expired && 'السجل منتهي'].filter(Boolean)
    return (
      <div className={`mt-2 rounded-lg p-2.5 text-xs border ${warn.length ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
        <div className="font-bold mb-0.5"><Glyph e="🤖" /> قراءة آلية للمستند {warn.length ? '— تنبيه: ' + warn.join('، ') : '— لا تعارض'}</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5 text-gray-700">
          {x.entity_name && <span>الاسم: <b>{x.entity_name}</b></span>}
          {x.cr_number && <span dir="ltr">CR: <b>{x.cr_number}</b></span>}
          {x.expiry_date && <span>الانتهاء: {x.expiry_date}</span>}
          {x.city && <span>المدينة: {x.city}</span>}
          {x.activity && <span className="md:col-span-2">النشاط: {x.activity}</span>}
          <span>رمز QR: {x.has_qr ? 'ظاهر' : 'غير ظاهر'}</span>
        </div>
        <div className="mt-1 text-gray-400">مساعدة فقط: القرار بعد فتح المستند ومسح رمز QR.</div>
      </div>
    )
  }
  const crLabel = (v: string) => ((['company', 'shop', 'independent', 'manufacturer', 'commercial', 'local'].includes(v) ? { [v]: tierLabel(v, 'ar', false) } : {}) as any)[v] || (({ A: 'درجة أ', B: 'درجة ب', C: 'درجة ج', D: 'درجة د' } as any)[v] || v || '—')

  // ── Analytics (computed from already-loaded data) ──
  const dayKey = (d: any) => new Date(d).toISOString().slice(0, 10)
  const _today = new Date()
  const last30days = [...Array(30)].map((_: any, i: any) => { const d = new Date(_today); d.setDate(d.getDate() - (29 - i)); return dayKey(d) })
  const signupsByDay: any = {}
  users.forEach((u: any) => { if (u.created_at) { const k = dayKey(u.created_at); signupsByDay[k] = (signupsByDay[k] || 0) + 1 } })
  const signupSeries = last30days.map((k: any) => ({ day: k, n: signupsByDay[k] || 0 }))
  const maxSignup = Math.max(1, ...signupSeries.map((s: any) => s.n))
  const newLast7 = signupSeries.slice(-7).reduce((s: any, x: any) => s + x.n, 0)
  const newLast30 = signupSeries.reduce((s: any, x: any) => s + x.n, 0)
  const countBy = (arr: any[], key: string) => { const m: any = {}; arr.forEach((x: any) => { const v = x[key]; if (v) m[v] = (m[v] || 0) + 1 }); return Object.entries(m).sort((a: any, b: any) => b[1] - a[1]) }
  const topRegions = countBy(users, 'region').slice(0, 6)
  const topSectors = countBy(rfqs, 'sector').slice(0, 6)
  const tierBreakdown = countBy(users.filter((u: any) => u.role === 'supplier'), 'supplier_tier')
  const offersPerRfq = rfqs.length ? (offers.length / rfqs.length).toFixed(1) : '0'
  const isStuck = (o: any) => !o.received_at && o.dispute_status !== 'open' && !!o.accepted_at
    && new Date(o.accepted_at).getTime() + (Math.max(Number(o.delivery_days) || 3, 1) + 3) * 86400000 < Date.now()
  const dealsList = offers.filter((o: any) => o.status === 'accepted' && (dealFilter !== 'stuck' || isStuck(o)))
  const acceptedOffers = dealsList.length

  const rfqSearch = (r: any) => {
    if (!search) return true
    const q = search.trim()
    const num = q.replace(/^rfq-?/i, '').replace(/\D/g, '')
    if (num && /^\s*(rfq-?)?\d+\s*$/i.test(q)) return String(r.ref_no || '') === num
    return r.product_name?.includes(q) || r.title?.includes(q) || r.sector?.includes(q) || r.city?.includes(q)
      || nameOf(r.contractor_id)?.includes(q) || profileById[r.contractor_id]?.full_name?.includes(q)
  }
  const filteredRfqs = rfqs.filter(rfqSearch)
  const filteredProjects = projects.filter((p: any) => !search || p.title?.includes(search) || nameOf(p.contractor_id)?.includes(search))

  const filtered = users.filter((u: any) => {
    const matchSearch = !search || u.company_name_ar?.includes(search) || u.phone?.includes(search) || emails[u.id]?.email?.toLowerCase().includes(search.trim().toLowerCase())
    const matchRole = !roleFilter || u.role === roleFilter
    if (!matchSearch || !matchRole) return false
    if (tab === 'pending') return u.verification_status === 'pending' && u.role !== 'contractor'
    if (tab === 'verified') return u.verification_status === 'verified'
    if (tab === 'rejected') return u.verification_status === 'rejected'
    return true
  })

  // the full admin menu, the same as every other admin page (UX-127)
  const adminNav = getNav('admin', 'ar', '/admin')
  // errors read as errors (red), not as green success (UX-127)
  const msgIsErr = /تعذّر|تعذر|خطأ|فشل/.test(msg)
  const suspendedUntil = (u: any) => (u?.banned_until && new Date(u.banned_until).getTime() > Date.now() ? u.banned_until : null)
  const userIdByCr = (cr: any) => (cr ? users.find((x: any) => x.commercial_registration === cr)?.id : null)

  return (
    <AppShell title="لوحة الإدارة" userId={user?.id} nav={adminNav} onSignOut={handleSignOut} dir="rtl">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-bold" style={{ color: '#0B2438' }}>لوحة الإدارة</h1>
          <p className="text-gray-500 mt-1 text-sm">إدارة المستخدمين والتحقق من الرخص</p>
        </div>

        {/* Owner dashboard entry (admin_overview) */}
        <Link href="/admin/overview" className="mb-6 flex items-center justify-between gap-3 rounded-2xl p-4 sm:p-5 text-white shadow-sm hover:shadow-md transition-shadow" style={{ background: 'linear-gradient(135deg,#071827 0%,#0B2438 60%,#102E45 100%)' }}>
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 shrink-0 rounded-xl grid place-items-center text-xl" style={{ background: '#D4A543', color: '#0B2438' }}><Glyph e="📊" /></span>
            <span className="min-w-0">
              <span className="block font-extrabold text-base">لوحة المالك</span>
              <span className="block text-xs text-blue-100/70 truncate">المستخدمون والصفقات وسيولة السوق والمتصلون الآن وصحة النظام</span>
            </span>
          </span>
          <span className="shrink-0 text-sm font-bold px-3 py-1.5 rounded-xl" style={{ background: '#D4A543', color: '#0B2438' }}>افتح اللوحة</span>
        </Link>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8 stagger">
          {[
            { label: 'إجمالي المستخدمين', value: stats.total, icon: <Glyph e="👥" />, bg: '#0B2438', go: () => { setTab('all'); setRoleFilter('') } },
            { label: 'مشترون', value: stats.contractors, icon: <Glyph e="👷" />, bg: '#102E45', go: () => { setTab('all'); setRoleFilter('contractor') } },
            { label: 'موردون', value: stats.suppliers, icon: <Glyph e="🏪" />, bg: '#9D7425', go: () => { setTab('all'); setRoleFilter('supplier') } },
            { label: 'قيد المراجعة', value: stats.pending, icon: <Glyph e="⏳" />, bg: '#D4A543', go: () => { setTab('pending'); setRoleFilter('') } },
            { label: 'موثقون', value: stats.verified, icon: <Glyph e="✅" />, bg: '#0F6E56', go: () => { setTab('verified'); setRoleFilter('') } },
          ].map(({ label, value, icon, bg, go }) => (
            <button key={label} type="button" onClick={go}
              className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all text-right cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#D4A543]/40">
              <div className="flex items-start justify-between">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center text-base text-white" style={{ background: bg }}>{icon}</div>
                <div className="text-2xl font-bold" style={{ color: '#0B2438' }}>{value}</div>
              </div>
              <div className="text-xs text-gray-500 mt-2 font-medium flex items-center justify-between">
                <span>{label}</span>
                <span className="text-gray-300">↗</span>
              </div>
            </button>
          ))}
        </div>

        {msg && (
          <div role={msgIsErr ? 'alert' : 'status'} className={`mb-4 text-sm rounded-xl p-3 animate-fade-in border ${msgIsErr ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>{msg}</div>
        )}

        {/* Search + Tabs */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 mb-5">
          <div className="flex gap-2 overflow-x-auto sm:flex-wrap pb-1 -mx-1 px-1">
            {[
              { key: 'analytics', label: 'الإحصائيات' },
              { key: 'pending', label: `قيد المراجعة (${stats.pending})` },
              { key: 'verified', label: `موثقون (${stats.verified})` },
              { key: 'rejected', label: 'مرفوضون' },
              { key: 'all', label: `الكل (${stats.total})` },
              { key: 'rfqs', label: `طلبات التسعير (${rfqs.length + projects.length})` },
              { key: 'messages', label: `الرسائل${totalUnread ? ' (' + totalUnread + ')' : ''}` },
              { key: 'deals', label: `الصفقات (${acceptedOffers})` },
              { key: 'disputes', label: `النزاعات${disputes.length ? ' (' + disputes.length + ')' : ''}` },
              { key: 'claims', label: `طلبات السجل التجاري${openClaims.length ? ' (' + openClaims.length + ')' : ''}` },
              { key: 'objections', label: `بلاغات حسابات وهمية${openObjections.length ? ' (' + openObjections.length + ')' : ''}` },
              { key: 'changereqs', label: `طلبات التعديل${openChangeReqs.length + openKindReqs.length ? ' (' + (openChangeReqs.length + openKindReqs.length) + ')' : ''}` },
              { key: 'materials', label: `طلبات المواد (${materialReqs.filter((r: any) => r.status === 'pending').length})` },
            ].map((t: any) => (
              <button key={t.key} onClick={() => { setTab(t.key); setRoleFilter('') }}
                aria-pressed={tab === t.key}
                className={`shrink-0 whitespace-nowrap px-4 min-h-[44px] rounded-xl text-sm font-semibold transition-all ${tab === t.key ? 'text-white' : 'bg-white text-gray-600 border border-gray-200'}`}
                style={tab === t.key ? { background: '#0B2438' } : {}}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/admin/discover" className="text-xs px-3 py-2 rounded-xl font-semibold text-white whitespace-nowrap transition-all hover:shadow-md" style={{ background: '#0F6E56' }}><Glyph e="🔎" /> اكتشاف موردين</Link>
            {['pending', 'verified', 'rejected', 'all'].includes(tab) && filtered.length > 0 && (
              <button onClick={exportCSV} className="text-xs px-3 py-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 whitespace-nowrap transition-all">تصدير CSV</button>
            )}
            <input value={search} onChange={(e: any) => setSearch(e.target.value)}
              className="input-field w-full sm:max-w-xs text-sm" placeholder={tab === 'rfqs' ? 'بحث برقم الطلب (RFQ-2688) أو الاسم أو المدينة' : 'بحث بالاسم أو الجوال أو البريد'} />
            {tab !== 'rfqs' && tab !== 'materials' && (
              <Link href={search.trim() ? `/admin/accounts?q=${encodeURIComponent(search.trim())}` : '/admin/accounts'}
                className="text-xs px-3 py-2 rounded-xl font-semibold whitespace-nowrap border border-[#D4A543] text-[#8F6820] hover:bg-amber-50">بحث متقدم في الحسابات</Link>
            )}
          </div>
        </div>

        {/* Active role filter chip (set by clicking the stat cards) */}
        {roleFilter && tab !== 'rfqs' && tab !== 'materials' && (
          <div className="mb-4 flex items-center gap-2">
            <span className="text-xs text-gray-500">عرض:</span>
            <span className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-[#0B2438] text-white">
              {roleFilter === 'contractor' ? 'المشترون فقط' : 'الموردون فقط'} ({filtered.length})
              <button type="button" onClick={() => setRoleFilter('')} aria-label="إزالة التصفية" className="min-w-[44px] min-h-[44px] inline-grid place-items-center hover:text-[#F5C55B]"><Glyph e="✕" /></button>
            </span>
          </div>
        )}

        {/* Deals oversight — كل الصفقات المُرساة بمراحلها (إشراف الأدمن) */}
        {tab === 'deals' && dealFilter === 'stuck' && (
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="font-bold text-red-800">الصفقات المتأخرة فقط ({dealsList.length})</span>
            <button type="button" onClick={() => setDealFilter('')} className="min-h-[44px] px-3 rounded-xl border border-gray-200 bg-white font-bold text-[#0B2438]">عرض كل الصفقات</button>
          </div>
        )}
        {tab === 'deals' ? (
          dealsList.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center"><div className="text-5xl mb-3"><Glyph e="📦" /></div><p className="text-gray-500">لا صفقات مُرساة بعد.</p></div>
          ) : (
            <div className="space-y-2">
              {dealsList.map((o: any) => {
                const st = dealStage(o)
                const rfq = rfqById[o.rfq_id]
                const sup = profileById[o.supplier_id]
                return (
                  <div key={o.id} className="flex items-center justify-between gap-3 bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate" style={{ color: '#0B2438' }}>{rfq?.title || rfq?.product_name || 'صفقة'}</div>
                      <div className="text-xs text-gray-400 mt-0.5 truncate"><Glyph e="🏭" /> {sup?.company_name_ar || '—'} · {Number(o.total_price || 0).toLocaleString('en-US')} ر.س{o.invoice_number ? ` · ${o.invoice_number}` : ''}</div>
                    </div>
                    <div className="text-center rounded-xl px-3 py-2 shrink-0 min-w-[92px]" style={{ background: st.tone + '14', color: st.tone }}>
                      <div className="text-lg leading-none"><Glyph e={st.emoji} /></div>
                      <div className="text-xs font-bold leading-tight mt-0.5">{st.label.split('—')[0].trim()}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : tab === 'disputes' ? (
          disputes.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
              <div className="text-5xl mb-4"><Glyph e="🕊" /></div>
              <h3 className="text-lg font-bold" style={{ color: '#0B2438' }}>لا توجد نزاعات مفتوحة</h3>
              <p className="text-sm text-gray-400 mt-1">تظهر هنا النزاعات بين المشترين والموردين للوساطة</p>
            </div>
          ) : (
            <div className="space-y-3 stagger">
              {disputes.map((o: any) => {
                const r = rfqById[o.rfq_id]
                return (
                  <div key={o.id} className="bg-white rounded-2xl p-5 border border-red-200 shadow-sm">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="badge text-xs bg-red-100 text-red-700"><Glyph e="⚠" /> نزاع مفتوح</span>
                          <span className="font-bold" style={{ color: '#0B2438' }}>{r?.product_name || 'طلب'}</span>
                        </div>
                        <div className="text-xs text-gray-600 mt-1.5 grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1">
                          <span><Glyph e="🏢" /> المشتري: {r?.contractor_id ? <Link href={`/admin/users/${r.contractor_id}`} className="font-bold underline">{nameOf(r?.contractor_id)}</Link> : <b>—</b>}</span>
                          <span><Glyph e="🏪" /> المورد: <Link href={`/admin/users/${o.supplier_id}`} className="font-bold underline">{nameOf(o.supplier_id)}</Link></span>
                          <span><Glyph e="💰" /> القيمة: {sar(o.total_price)}</span>
                          <span><Glyph e="📅" /> فُتح: {dt(o.dispute_opened_at)}</span>
                        </div>
                        <div className="mt-2 bg-red-50 rounded-lg p-2.5 text-sm text-red-700"><Glyph e="📝" /> {o.dispute_reason}</div>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 text-[13px]">
                          <Link href={`/contractor/orders/${o.id}`} className="inline-flex items-center min-h-[44px] font-bold text-[#8F6820] hover:underline">فتح صفحة الصفقة</Link>
                          {r?.id && <Link href={`/contractor/rfq/${r.id}`} className="inline-flex items-center min-h-[44px] font-bold text-[#8F6820] hover:underline">فتح الطلب</Link>}
                        </div>
                        <div className="text-xs text-gray-400 mt-1.5">
                          التسليم: {o.supplier_delivered_at ? '✓' : '—'} · الاستلام: {o.received_at ? '✓' : '—'} · الدفع: {o.payment_status === 'paid' ? '✓' : '—'}
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 flex-shrink-0">
                        <button onClick={() => setDispModal({ id: o.id, text: '' })} disabled={actionLoading === 'disp-' + o.id || actionLoading === 'close-' + o.id}
                          className="text-sm min-h-[44px] px-4 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0B2438' }}>
                          {actionLoading === 'disp-' + o.id ? '...' : 'حل النزاع'}
                        </button>
                        {!o.deal_closed_at && (
                          <button onClick={() => setCloseModal({ id: o.id, text: '', label: r?.product_name || 'طلب' })} disabled={actionLoading === 'disp-' + o.id || actionLoading === 'close-' + o.id}
                            className="text-sm min-h-[44px] px-4 rounded-xl font-semibold border border-[#B42318] text-[#B42318] bg-white hover:bg-red-50 disabled:opacity-50">
                            {actionLoading === 'close-' + o.id ? '...' : 'إلغاء الصفقة'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : tab === 'claims' ? (
          crClaims.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
              <div className="text-5xl mb-4"><Glyph e="📋" /></div>
              <h3 className="text-lg font-bold" style={{ color: '#0B2438' }}>لا توجد طلبات</h3>
              <p className="text-sm text-gray-400 mt-1">تظهر هنا طلبات من يقول إن سجلاً تجارياً مسجّلاً في حساب آخر يخصّه</p>
            </div>
          ) : (
            <div className="space-y-3 stagger">
              {crClaims.map((c: any) => {
                const holder = profileById[c.holder_id]
                const claimant = profileById[c.claimant_id]
                const open = c.status === 'open'
                return (
                  <div key={c.id} className={`bg-white rounded-2xl p-5 border shadow-sm ${open ? 'border-amber-200' : 'border-gray-100 opacity-70'}`}>
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`badge text-xs ${open ? 'bg-amber-100 text-amber-700' : c.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                            {open ? 'طلب مفتوح' : c.status === 'approved' ? '✓ نُقل السجل' : c.status === 'withdrawn' ? 'سحبه صاحبه' : '✕ مرفوض'}
                          </span>
                          <span className="font-bold" style={{ color: '#0B2438' }} dir="ltr">سجل تجاري: {c.commercial_registration}</span>
                        </div>
                        <div className="text-xs text-gray-600 mt-1.5 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                          <span><Glyph e="🙍" /> صاحب الطلب: <b>{c.claimant_name}</b>{claimant ? ` (حساب: ${claimant.company_name_ar || '—'})` : ''}</span>
                          {c.claimant_contact && <span dir="ltr"><Glyph e="📞" /> {c.claimant_contact}</span>}
                          <span><Glyph e="🏢" /> الحساب الحالي: <b>{holder?.company_name_ar || '—'}</b>{holder ? ` · ${holder.verification_status === 'verified' ? 'موثّق' : holder.verification_status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}` : ''}</span>
                          <span><Glyph e="📅" /> {dt(c.created_at)}</span>
                        </div>
                        {c.holder_response
                          ? <div className="mt-2 bg-gray-50 rounded-lg p-2.5 text-sm text-gray-700"><Glyph e="💬" /> ردّ صاحب الحساب الحالي: {c.holder_response}</div>
                          : open && <div className="mt-2 text-xs text-gray-400">لم يردّ صاحب الحساب الحالي بعد.</div>}
                        {c.admin_note && <div className="mt-2 text-xs text-gray-500"><Glyph e="📝" /> ملاحظة الإدارة: {c.admin_note}</div>}
                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                          <button type="button" onClick={() => openDoc(c.file_path)}
                            className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 text-[#8F6820] hover:bg-[#D4A543]/5 transition-all">
                            <Glyph e="📋" /> سجل صاحب الطلب
                          </button>
                          {holder?.cr_url && (
                            <button type="button" onClick={() => openDoc(holder.cr_url)}
                              className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all">
                              <Glyph e="📋" /> سجل الحساب الحالي
                            </button>
                          )}
                          <a href={ZATCA_VAT_CHECK} target="_blank" rel="noopener noreferrer"
                            className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all">
                            <Glyph e="🧾" /> تحقق هيئة الزكاة (بالرقم الموحد)
                          </a>
                        </div>
                        {renderCheck(checkFor(c.file_path, c.id))}
                        {open && !checkFor(c.file_path, c.id) && (
                          <button type="button" onClick={() => readCr({ target: 'claim', claimId: c.id }, 'read-' + c.id)} disabled={actionLoading === 'read-' + c.id}
                            className="mt-2 text-xs px-3 py-1.5 rounded-lg border border-[#0B2438]/20 text-[#0B2438] hover:bg-[#0B2438]/5 disabled:opacity-50">
                            <Glyph e="🤖" /> {actionLoading === 'read-' + c.id ? '...' : 'قراءة آلية للمستند'}
                          </button>
                        )}
                        <div className="mt-1.5 text-xs text-gray-400">{QR_HINT}</div>
                      </div>
                      {open && (
                        <div className="flex flex-col gap-2 flex-shrink-0">
                          <button onClick={() => resolveClaim(c.id, 'approved')} disabled={actionLoading === 'claim-' + c.id}
                            className="text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0F6E56' }}>
                            {actionLoading === 'claim-' + c.id ? '...' : '✓ نقل السجل إليه'}
                          </button>
                          <button onClick={() => resolveClaim(c.id, 'rejected')} disabled={actionLoading === 'claim-' + c.id}
                            className="text-xs px-4 py-2 rounded-xl font-semibold border border-gray-200 text-gray-600 disabled:opacity-50">
                            ✕ رفض الطلب
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : tab === 'objections' ? (
          objections.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
              <div className="text-5xl mb-4"><Glyph e="🚩" /></div>
              <h3 className="text-lg font-bold" style={{ color: '#0B2438' }}>لا توجد بلاغات</h3>
              <p className="text-sm text-gray-400 mt-1">تظهر هنا بلاغات «هذا الحساب وهمي» المرسلة من صفحة التسجيل</p>
            </div>
          ) : (
            <div className="space-y-3 stagger">
              {objections.map((o: any) => (
                <div key={o.id} className={`bg-white rounded-2xl p-5 border shadow-sm ${o.status === 'open' ? 'border-red-200' : 'border-gray-100 opacity-70'}`}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`badge text-xs ${o.status === 'open' ? 'bg-red-100 text-red-700' : o.status === 'reviewed' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                          {o.status === 'open' ? 'بلاغ جديد' : o.status === 'reviewed' ? '✓ تمت المراجعة' : '✕ مرفوض'}
                        </span>
                        <span className="font-bold" style={{ color: '#0B2438' }} dir="ltr">سجل تجاري: {o.commercial_registration}</span>
                      </div>
                      <div className="text-xs text-gray-600 mt-1.5 grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1">
                        <span><Glyph e="🏢" /> الحساب المُبلَّغ عنه: {userIdByCr(o.commercial_registration)
                          ? <Link href={`/admin/users/${userIdByCr(o.commercial_registration)}`} className="font-bold underline">{o.existing_company || 'فتح الحساب'}</Link>
                          : <b>{o.existing_company || '—'}</b>}
                          {(() => { const ru = users.find((x: any) => x.id === userIdByCr(o.commercial_registration)); return ru ? <span className="ms-1 text-[12px]">({ru.verification_status === 'verified' ? 'موثّق' : ru.verification_status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'})</span> : null })()}</span>
                        <span><Glyph e="🙍" /> المُبلِّغ: <b>{o.reporter_name || '—'}</b></span>
                        {o.reporter_phone && <span dir="ltr"><Glyph e="📞" /> {o.reporter_phone}</span>}
                        {o.reporter_email && <span dir="ltr"><Glyph e="✉" /> {o.reporter_email}</span>}
                        <span><Glyph e="📅" /> {dt(o.created_at)}</span>
                      </div>
                      {o.reason && <div className="mt-2 bg-amber-50 rounded-lg p-2.5 text-sm text-amber-800"><Glyph e="📝" /> {o.reason}</div>}
                    </div>
                    {o.status === 'open' && (
                      <div className="flex flex-col gap-2 flex-shrink-0">
                        <button onClick={() => resolveObjection(o.id, 'reviewed')} disabled={actionLoading === 'obj-' + o.id}
                          className="text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0F6E56' }}>
                          {actionLoading === 'obj-' + o.id ? '...' : '✓ تمت المراجعة'}
                        </button>
                        <button onClick={() => resolveObjection(o.id, 'dismissed')} disabled={actionLoading === 'obj-' + o.id}
                          className="text-xs px-4 py-2 rounded-xl font-semibold border border-gray-200 text-gray-600 disabled:opacity-50">
                          ✕ رفض البلاغ
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : tab === 'changereqs' ? (<>
          {/* 305: seller kind change requests (independent ⇄ company after the first offer) */}
          {kindReqs.length > 0 && (
            <div className="mb-6">
              <h3 className="text-sm font-bold mb-2" style={{ color: '#0B2438' }}>طلبات تغيير نوع حساب البائع{openKindReqs.length ? ` (${openKindReqs.length} بانتظار القرار)` : ''}</h3>
              <div className="space-y-3">
                {kindReqs.slice(0, 50).map((r: any) => (
                  <div key={r.id} className={`bg-white rounded-2xl p-5 border shadow-sm ${r.status === 'pending' ? 'border-amber-200' : 'border-gray-100 opacity-70'}`}>
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`badge text-xs ${r.status === 'pending' ? 'bg-amber-100 text-amber-700' : r.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                            {r.status === 'pending' ? 'بانتظار المراجعة' : r.status === 'approved' ? 'معتمد' : 'مرفوض'}
                          </span>
                          <span className="badge badge-blue text-xs">تغيير نوع الحساب</span>
                          <Link href={`/admin/users/${r.supplier_id}`} className="font-bold hover:underline" style={{ color: '#0B2438' }}>{nameOf(r.supplier_id)}</Link>
                          <span className="text-xs text-gray-500">({offers.filter((o: any) => o.supplier_id === r.supplier_id).length} عرض)</span>
                        </div>
                        <div className="mt-2 text-sm flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-1 rounded-lg bg-gray-50 border border-gray-200 text-gray-500 line-through">{r.from_kind === 'independent' ? 'وسيط تسعير (مستقل)' : 'منشأة'}</span>
                          <span className="text-gray-400">←</span>
                          <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">{kindName(r.to_provider_type)}</span>
                        </div>
                        <div className="mt-2 bg-gray-50 rounded-lg p-2.5 text-sm text-gray-600 whitespace-pre-wrap break-words">{r.reason}</div>
                        <div className="text-xs text-gray-400 mt-1.5">{dt(r.created_at)}{r.admin_note ? ` · ملاحظة الإدارة: ${r.admin_note}` : ''}</div>
                      </div>
                      {r.status === 'pending' && (
                        <div className="flex flex-col gap-2 flex-shrink-0">
                          <button onClick={() => decideKindReq(r.id, true)} disabled={actionLoading === 'skr-' + r.id}
                            className="text-xs px-4 min-h-[44px] rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0F6E56' }}>
                            {actionLoading === 'skr-' + r.id ? '...' : 'اعتماد وتطبيق'}
                          </button>
                          <button onClick={() => decideKindReq(r.id, false)} disabled={actionLoading === 'skr-' + r.id}
                            className="text-xs px-4 min-h-[44px] rounded-xl font-semibold border border-gray-200 text-gray-600 disabled:opacity-50">
                            رفض مع ملاحظة
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {changeReqs.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
              <div className="text-5xl mb-4"><Glyph e="📝" /></div>
              <h3 className="text-lg font-bold" style={{ color: '#0B2438' }}>لا توجد طلبات تعديل</h3>
              <p className="text-sm text-gray-400 mt-1">تظهر هنا طلبات تغيير الاسم أو التصنيف المرسلة من المستخدمين</p>
            </div>
          ) : (
            <div className="space-y-3 stagger">
              {changeReqs.map((r: any) => {
                const isName = r.field === 'name'
                const oldL = isName ? (r.old_value || '—') : crLabel(r.old_value)
                const newL = isName ? r.new_value : crLabel(r.new_value)
                return (
                  <div key={r.id} className={`bg-white rounded-2xl p-5 border shadow-sm ${r.status === 'pending' ? 'border-amber-200' : 'border-gray-100 opacity-70'}`}>
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`badge text-xs ${r.status === 'pending' ? 'bg-amber-100 text-amber-700' : r.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                            {r.status === 'pending' ? 'بانتظار المراجعة' : r.status === 'approved' ? '✓ معتمد' : '✕ مرفوض'}
                          </span>
                          <span className="badge badge-blue text-xs">{isName ? 'تغيير الاسم' : 'تغيير التصنيف'}</span>
                          <span className="font-bold" style={{ color: '#0B2438' }}>{nameOf(r.user_id)}</span>
                        </div>
                        <div className="mt-2 text-sm flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-1 rounded-lg bg-gray-50 border border-gray-200 text-gray-500 line-through">{oldL}</span>
                          <span className="text-gray-400">←</span>
                          <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">{newL}</span>
                        </div>
                        {r.reason && <div className="mt-2 bg-gray-50 rounded-lg p-2.5 text-sm text-gray-600"><Glyph e="📝" /> {r.reason}</div>}
                        {safeHttpUrl(r.document_url) && <a href={safeHttpUrl(r.document_url)} target="_blank" rel="noreferrer" className="text-xs underline text-[#8F6820] mt-1 inline-block"><Glyph e="📎" /> مستند مرفق</a>}
                        <div className="text-xs text-gray-400 mt-1.5"><Glyph e="📅" /> {dt(r.created_at)}{r.admin_note ? ` · ملاحظة الإدارة: ${r.admin_note}` : ''}</div>
                      </div>
                      {r.status === 'pending' && (
                        <div className="flex flex-col gap-2 flex-shrink-0">
                          <button onClick={() => reviewChangeReq(r.id, true)} disabled={actionLoading === 'pcr-' + r.id}
                            className="text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0F6E56' }}>
                            {actionLoading === 'pcr-' + r.id ? '...' : '✓ اعتماد وتطبيق'}
                          </button>
                          <button onClick={() => reviewChangeReq(r.id, false)} disabled={actionLoading === 'pcr-' + r.id}
                            className="text-xs px-4 py-2 rounded-xl font-semibold border border-gray-200 text-gray-600 disabled:opacity-50">
                            ✕ رفض
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>) : tab === 'analytics' ? (
          <div className="space-y-6">
            {/* launch switches: SMS down (282) and commercial-registration enforcement (305) */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
              <div className="font-bold text-sm" style={{ color: '#0B2438' }}>مفاتيح التشغيل</div>
              {([
                { k: 'sms' as const, on: smsDown, title: 'تعطّل الرسائل النصية',
                  desc: smsDown ? 'مفعّل: يكفي البريد الموثّق للتصرّف دون جوال موثّق.' : 'متوقف: توثيق الجوال برمز نصي مطلوب كالمعتاد.' },
                { k: 'cr' as const, on: crEnforce, title: 'إلزام السجل التجاري للتسعير',
                  desc: crEnforce ? 'مفعّل: المحل أو الشركة دون سجل تجاري صالح يرى الطلبات ولا يستطيع التسعير.' : 'متوقف (فترة الإطلاق): المحل أو الشركة دون سجل يسعّر عادياً، ويظهر له تنبيه بإضافة السجل قبل التفعيل.' },
              ]).map((x) => (
                <div key={x.k} className="flex items-start justify-between gap-3 flex-wrap border-t border-gray-50 pt-3 first:border-0 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold" style={{ color: '#0B2438' }}>{x.title}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{x.on === null ? 'تعذّر قراءة الحالة.' : x.desc}</div>
                  </div>
                  <button type="button" role="switch" aria-checked={x.on === true} aria-label={x.title} disabled={x.on === null || actionLoading === 'sw-' + x.k}
                    onClick={() => toggleSwitch(x.k, !x.on)}
                    className={`shrink-0 min-h-[44px] px-4 rounded-xl text-xs font-bold border disabled:opacity-50 ${x.on ? 'text-white border-transparent' : 'bg-white text-gray-700 border-gray-200'}`}
                    style={x.on ? { background: '#0B2438' } : {}}>
                    {actionLoading === 'sw-' + x.k ? '...' : x.on ? 'مفعّل — إيقاف' : 'متوقف — تفعيل'}
                  </button>
                </div>
              ))}
            </div>
            <UsageStats />
            {/* وضع الإطلاق المجاني — التحكّم ببدء تحصيل رسوم الاشتراك؛ مخفي ما دامت الاشتراكات مطفأة (UX-166) */}
            {FEATURES.subscription && <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="font-bold text-sm mb-1" style={{ color: '#0B2438' }}><Glyph e="🎉" /> فترة الإطلاق المجانية</div>
              <div className="text-xs text-gray-500 mb-3">
                {(!launchUntil || new Date(launchUntil) > new Date())
                  ? `مفعّلة الآن — كل الميزات مجانية للموردين${launchUntil ? ` حتى ${new Date(launchUntil).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}` : ' (بلا تاريخ نهاية معلن)'}.`
                  : `انتهت في ${new Date(launchUntil).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')} — الباقات المدفوعة سارية.`}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input type="date" defaultValue={launchUntil ? new Date(launchUntil).toISOString().slice(0, 10) : ''}
                  onChange={async (e: any) => {
                    const s = createClient()
                    await s.from('app_config').update({ launch_free_until: e.target.value ? new Date(e.target.value + 'T23:59:59').toISOString() : null, updated_at: new Date().toISOString() }).eq('id', true)
                    await loadData()
                  }}
                  className="input-field max-w-[180px] text-sm" title="تاريخ نهاية فترة الإطلاق المجانية" />
                <button onClick={async () => { const s = createClient(); await s.from('app_config').update({ launch_free_until: null, updated_at: new Date().toISOString() }).eq('id', true); await loadData() }}
                  className="text-xs px-3 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">مجاني بلا تاريخ نهاية</button>
                <button onClick={async () => { if (!(await askConfirm('إنهاء فترة الإطلاق المجانية الآن وتفعيل الباقات المدفوعة؟', { danger: true }))) return; const s = createClient(); await s.from('app_config').update({ launch_free_until: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', true); await loadData() }}
                  className="text-xs px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50">إنهاء الآن</button>
              </div>
            </div>}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'تسجيلات آخر 7 أيام', value: newLast7, icon: '🆕', bg: '#0F6E56' },
                { label: 'تسجيلات آخر 30 يوم', value: newLast30, icon: <Glyph e="📈" />, bg: '#0B2438' },
                { label: 'طلبات التسعير', value: rfqs.length, icon: <Glyph e="📋" />, bg: '#D4A543' },
                { label: 'المشاريع (BOQ)', value: projects.length, icon: <Glyph e="🏗" />, bg: '#102E45' },
                { label: 'إجمالي العروض', value: offers.length, icon: <Glyph e="📨" />, bg: '#9D7425' },
                { label: 'عروض مقبولة', value: acceptedOffers, icon: <Glyph e="✅" />, bg: '#0F6E56' },
                { label: 'متوسط العروض/طلب', value: offersPerRfq, icon: <Glyph e="⚖" />, bg: '#0B2438' },
                { label: 'رسائل الدعم', value: support.length, icon: <Glyph e="💬" />, bg: '#D4A543' },
              ].map((k: any) => (
                <div key={k.label} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white" style={{ background: k.bg }}>{k.icon}</div>
                    <div className="text-2xl font-bold" style={{ color: '#0B2438' }}>{k.value}</div>
                  </div>
                  <div className="text-xs text-gray-500 mt-2">{k.label}</div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
              <h3 className="text-sm font-bold mb-4" style={{ color: '#0B2438' }}><Glyph e="📈" /> التسجيلات خلال آخر 30 يوماً</h3>
              <div className="flex items-end gap-1 h-40">
                {signupSeries.map((s: any) => (
                  <div key={s.day} className="flex-1 flex flex-col items-center justify-end" title={`${s.day}: ${s.n}`}>
                    <div className="w-full rounded-t transition-all" style={{ height: `${(s.n / maxSignup) * 100}%`, minHeight: s.n ? '4px' : '0', background: s.n ? '#D4A543' : 'transparent' }} />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-xs text-gray-400 mt-2">
                <span>{signupSeries[0]?.day}</span><span>اليوم →</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                <h3 className="text-sm font-bold mb-3" style={{ color: '#0B2438' }}><Glyph e="📍" /> أعلى المناطق</h3>
                {topRegions.length === 0 ? <div className="text-xs text-gray-400">—</div> : topRegions.map(([k, v]: any) => (
                  <div key={k} className="flex justify-between text-sm py-1 border-b border-gray-50 last:border-0"><span className="text-gray-600">{k}</span><span className="font-bold" style={{ color: '#0B2438' }}>{v}</span></div>
                ))}
              </div>
              <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                <h3 className="text-sm font-bold mb-3" style={{ color: '#0B2438' }}><Glyph e="🏷" /> أكثر القطاعات طلباً</h3>
                {topSectors.length === 0 ? <div className="text-xs text-gray-400">—</div> : topSectors.map(([k, v]: any) => (
                  <div key={k} className="flex justify-between text-sm py-1 border-b border-gray-50 last:border-0"><span className="text-gray-600">{k}</span><span className="font-bold" style={{ color: '#0B2438' }}>{v}</span></div>
                ))}
              </div>
              <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                <h3 className="text-sm font-bold mb-3" style={{ color: '#0B2438' }}><Glyph e="🏭" /> فئات الموردين</h3>
                {tierBreakdown.length === 0 ? <div className="text-xs text-gray-400">—</div> : tierBreakdown.map(([k, v]: any) => (
                  <div key={k} className="flex justify-between text-sm py-1 border-b border-gray-50 last:border-0"><span className="text-gray-600">{tierLabel(k, 'ar')}</span><span className="font-bold" style={{ color: '#0B2438' }}>{v}</span></div>
                ))}
              </div>
            </div>
          </div>
        ) : tab === 'messages' ? (
          conversations.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
              <div className="text-5xl mb-4"><Glyph e="💬" /></div>
              <h3 className="text-lg font-bold" style={{ color: '#0B2438' }}>لا توجد رسائل</h3>
              <p className="text-sm text-gray-400 mt-1">تظهر هنا رسائل المشترين والموردين</p>
            </div>
          ) : (
            <div className="space-y-3 stagger">
              {conversations.map((cv: any) => (
                <a key={cv.userId} href={`/admin/users/${cv.userId}`}
                  className="block bg-white rounded-2xl p-4 border border-gray-100 shadow-sm hover:shadow-md transition-all">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold flex-shrink-0"
                        style={{ background: profileById[cv.userId]?.role === 'supplier' ? '#9D7425' : '#0B2438' }}>
                        {nameOf(cv.userId)?.[0] || '?'}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm" style={{ color: '#0B2438' }}>{nameOf(cv.userId)}</div>
                        <div className="text-xs text-gray-500 truncate max-w-md">{cv.lastSender === 'admin' ? 'أنت: ' : ''}{cv.last}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      {cv.unread > 0 && <span className="text-xs font-bold text-[#071827] rounded-full px-2 py-0.5" style={{ background: '#D4A543' }}>{cv.unread} جديد</span>}
                      <span className="text-xs text-gray-400">{dt(cv.lastAt)}</span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )
        ) : tab === 'rfqs' ? (
          <div className="space-y-8">
            {/* Single RFQs */}
            <div>
              <h3 className="text-sm font-bold text-gray-500 mb-3"><Glyph e="📋" /> طلبات مفردة ({filteredRfqs.length})</h3>
              {filteredRfqs.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 border border-gray-100 text-center text-gray-400 text-sm">لا توجد طلبات تسعير مفردة</div>
              ) : (
                <div className="space-y-3 stagger">
                  {filteredRfqs.map((r: any) => {
                    const rOffers = offersByRfq[r.id] || []
                    const open = expandedRfq === r.id
                    return (
                      <div key={r.id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {r.ref_no && <span className="badge text-xs bg-[#D4A543]/20 text-[#8F6820] font-mono" dir="ltr">RFQ-{r.ref_no}</span>}
                              <span className="font-bold" style={{ color: '#0B2438' }}>{r.title || r.product_name}</span>
                              <span className="text-xs text-gray-400">{r.created_at ? new Date(r.created_at).toLocaleString('ar-SA-u-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</span>
                              {r.sector && <span className="badge text-xs badge-gray">{r.sector}</span>}
                              {r.sub_category && <span className="badge text-xs badge-gray">{r.sub_category}</span>}
                              <span className="badge text-xs badge-navy">{RFQ_STATUS[r.status] || r.status}</span>
                              <span className="badge text-xs bg-warn-bg text-warn-text">{rOffers.length} عرض</span>
                            </div>
                            <div className="text-xs text-gray-600 mt-1.5 grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1">
                              <span><Glyph e="🏢" /> المشتري: <a href={'/admin/users/' + r.contractor_id} className="font-bold underline">{nameOf(r.contractor_id)}</a>{r.hide_identity ? ' (هوية مخفية)' : ''}</span>
                              <span><Glyph e="📦" /> الكمية: {r.quantity} {r.unit}</span>
                              <span><Glyph e="💰" /> تقديري: {sar(r.estimated_value)}</span>
                              <span><Glyph e="📍" /> {r.region || '—'}{r.city ? ' / ' + r.city : ''}</span>
                              <span><Glyph e="🚚" /> {r.delivery_required ? ('توصيل: ' + (r.delivery_location || '—')) : 'استلام ذاتي'}</span>
                              <span><Glyph e="🧾" /> {r.vat_invoice_required ? 'فاتورة ضريبية' : 'بدون ضريبة'}</span>
                            </div>
                            {(r.target_tiers?.length || r.verified_only || r.nearby_only || r.reach) && (
                              <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                {(r.target_tiers || []).map((t: string) => <span key={t} className="badge text-xs bg-[#0B2438]/10 text-[#0B2438]">{tierLabel(t, 'ar')}</span>)}
                                {r.verified_only && <span className="badge text-xs bg-emerald-100 text-emerald-700">موثقون فقط</span>}
                                {r.reach ? <span className="badge text-xs bg-blue-100 text-[#8F6820]">{r.reach === 'near' ? 'قريب من المشتري (10 كم)' : r.reach === 'city' ? 'داخل المدينة' : r.reach === 'kingdom' ? 'كل أنحاء المملكة' : 'المنطقة كلها'}</span> : r.nearby_only && <span className="badge text-xs bg-blue-100 text-[#8F6820]">القريبون فقط</span>}
                              </div>
                            )}
                            {r.specification && <p className="text-xs text-gray-500 mt-1.5"><Glyph e="📋" /> {r.specification}</p>}
                            {r.notes && <p className="text-xs text-gray-400 mt-1"><Glyph e="📝" /> {r.notes}</p>}
                            <div className="text-xs text-gray-400 mt-1.5">أُنشئ: {dt(r.created_at)} · ينتهي: {dt(r.expires_at)}</div>
                          </div>
                          {rOffers.length > 0 && (
                            <button onClick={() => setExpandedRfq(open ? null : r.id)}
                              className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 flex-shrink-0">
                              {open ? '▲ إخفاء' : `▼ العروض (${rOffers.length})`}
                            </button>
                          )}
                        </div>
                        {open && rOffers.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
                            {rOffers.map((o: any) => (
                              <div key={o.id} className="bg-[#f4f6f9] rounded-xl p-3 text-xs">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold" style={{ color: '#0B2438' }}><Glyph e="🏪" /> {nameOf(o.supplier_id)}</span>
                                  <span className="badge text-xs badge-gray">{OFFER_STATUS[o.status] || o.status}</span>
                                  <span className="text-emerald-700 font-bold">{sar(o.total_price)}</span>
                                  {o.delivery_days != null && <span className="text-gray-500"><Glyph e="⏱" /> {o.delivery_days} يوم</span>}
                                  {o.po_number && <span className="text-gray-400">PO: {o.po_number}</span>}
                                </div>
                                {Array.isArray(o.extra_charges) && o.extra_charges.length > 0 && (
                                  <div className="text-gray-500 mt-1">رسوم إضافية: {o.extra_charges.map((e: any) => `${e.label || e.name || 'بند'}: ${sar(e.amount ?? e.value)}`).join(' · ')}</div>
                                )}
                                {o.notes && <div className="text-gray-400 mt-1"><Glyph e="📝" /> {o.notes}</div>}
                                {o.attachment_url && <button onClick={() => openBoq(o.attachment_url)} className="text-[#8F6820] hover:underline mt-1"><Glyph e="📎" /> {o.attachment_name || 'مرفق'}</button>}
                                <div className="text-xs text-gray-400 mt-1">{dt(o.created_at)}{o.accepted_at ? ` · قُبل: ${dt(o.accepted_at)}` : ''}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Project (BOQ) RFQs */}
            {filteredProjects.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-gray-500 mb-3"><Glyph e="🏗" /> مشاريع — جداول كميات BOQ ({filteredProjects.length})</h3>
                <div className="space-y-3 stagger">
                  {filteredProjects.map((p: any) => {
                    const items = itemsByProject[p.id] || []
                    const open = expandedProject === p.id
                    return (
                      <div key={p.id} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold" style={{ color: '#0B2438' }}><Glyph e="🏗" /> {p.title}</span>
                              <span className="badge text-xs badge-navy">{RFQ_STATUS[p.status] || p.status}</span>
                              <span className="badge text-xs bg-warn-bg text-warn-text">{items.length} بند</span>
                            </div>
                            <div className="text-xs text-gray-600 mt-1.5"><Glyph e="🏢" /> {nameOf(p.contractor_id)} · <Glyph e="📍" /> {p.region || '—'}{p.city ? ' / ' + p.city : ''}</div>
                            {p.notes && <p className="text-xs text-gray-400 mt-1"><Glyph e="📝" /> {p.notes}</p>}
                            <div className="text-xs text-gray-400 mt-1.5">أُنشئ: {dt(p.created_at)}</div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {p.boq_url && <button onClick={() => openBoq(p.boq_url)} className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 text-[#8F6820] hover:bg-[#D4A543]/5"><Glyph e="📄" /> BOQ</button>}
                            {items.length > 0 && <button onClick={() => setExpandedProject(open ? null : p.id)} className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">{open ? '▲ إخفاء' : '▼ البنود'}</button>}
                          </div>
                        </div>
                        {open && items.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-gray-100 overflow-x-auto">
                            <table className="w-full text-xs text-right">
                              <thead><tr className="text-gray-400"><th className="py-1 font-medium">البند</th><th className="font-medium">القطاع</th><th className="font-medium">الكمية</th><th className="font-medium">المواصفة</th></tr></thead>
                              <tbody>
                                {items.map((it: any) => (
                                  <tr key={it.id} className="border-t border-gray-50">
                                    <td className="py-1.5 text-gray-700">{it.product_name}</td>
                                    <td className="text-gray-500">{it.sector || '—'}</td>
                                    <td className="text-gray-500">{it.quantity} {it.unit}</td>
                                    <td className="text-gray-400">{it.specification || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        ) : tab === 'materials' ? (
          materialReqs.length === 0 ? (
            <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
              <div className="text-5xl mb-4"><Glyph e="📦" /></div>
              <h3 className="text-lg font-bold" style={{ color: '#0B2438' }}>لا توجد طلبات مواد</h3>
            </div>
          ) : (
            <div className="space-y-3 stagger">
              {materialReqs.map((r: any) => (
                <div key={r.id} className={`bg-white rounded-2xl p-5 border shadow-sm ${
                  r.status === 'pending' ? 'border-amber-200' : r.status === 'approved' ? 'border-emerald-200' : 'border-red-200'
                }`}>
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold" style={{ color: '#0B2438' }}>{r.name}</span>
                        {r.sector && <span className="badge text-xs badge-gray">{r.sector}</span>}
                        <span className={`badge text-xs ${
                          r.status === 'approved' ? 'badge-green' : r.status === 'rejected' ? 'badge-red' : 'badge-amber'
                        }`}>
                          {r.status === 'approved' ? '✓ مقبولة' : r.status === 'rejected' ? '✕ مرفوضة' : 'قيد المراجعة'}
                        </span>
                      </div>
                      {r.description && <p className="text-sm text-gray-500 mt-1"><Glyph e="📝" /> {r.description}</p>}
                      {r.spec_file_url && <a href={fileHref(r.spec_file_url)} target="_blank" rel="noreferrer" className="text-xs text-[#8F6820] underline mt-0.5 inline-block"><Glyph e="📎" /> مرفق تفاصيل المنتج ←</a>}
                      {r.admin_note && <p className="text-xs text-[#0F6E56] bg-emerald-50 rounded-lg px-2 py-1 mt-1 inline-block">ملاحظة الإدارة: {r.admin_note}</p>}
                      <div className="text-xs text-gray-400 mt-1">
                        من: {r.requester?.company_name_ar || r.supplier?.company_name_ar || '—'}
                        {r.requester?.role && ` (${r.requester.role === 'contractor' ? 'مشتري' : r.requester.role === 'supplier' ? 'مورد' : r.requester.role})`}
                        {r.sub_category && ` · مجموعة: ${r.sub_category}`} · {new Date(r.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                      </div>
                    </div>
                    {r.status === 'pending' && (
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button onClick={() => openMatEdit(r)} disabled={actionLoading === r.id}
                          className="text-xs px-4 py-2 rounded-xl font-semibold text-white disabled:opacity-50" style={{ background: '#0F6E56' }}>
                          ✎ مراجعة وتعديل
                        </button>
                        <button onClick={() => openMatEdit(r)} disabled={actionLoading === r.id}
                          className="text-xs px-4 py-2 rounded-xl font-semibold text-white bg-red-500 hover:bg-red-600 disabled:opacity-50">
                          ✕ رفض
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl p-16 border border-gray-100 text-center">
            <div className="text-5xl mb-4 animate-float"><Glyph e="📭" /></div>
            <h3 className="text-lg font-bold mb-2" style={{ color: '#0B2438' }}>لا يوجد مستخدمين</h3>
          </div>
        ) : (
          <div className="space-y-3 stagger">
            {tab === 'pending' && (
              <div className="bg-[#D4A543]/10 border border-[#D4A543]/30 rounded-xl p-3 text-[12px] text-[#5c4413] leading-relaxed">
                <b>قبل التوثيق:</b> افتح «السجل» وتأكد أن الرقم والاسم يطابقان الحساب وأن السجل ساري. {QR_HINT} ويمكن التحقق من التسجيل الضريبي عبر زر «تحقق هيئة الزكاة» (يُنسخ الرقم تلقائياً).
              </div>
            )}
            {filtered.map((u: any) => (
              <div key={u.id} className={`bg-white rounded-2xl p-5 border shadow-sm transition-all ${
                u.verification_status === 'pending' ? 'border-amber-200' :
                u.verification_status === 'verified' ? 'border-emerald-200' : 'border-red-200'
              }`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center text-xl font-bold text-white flex-shrink-0"
                      style={{ background: u.role === 'contractor' ? '#0B2438' : '#9D7425' }}>
                      {u.company_name_ar?.[0] || '?'}
                    </div>
                    <div>
                      <Link href={`/admin/users/${u.id}`} className="font-bold hover:underline decoration-dotted" style={{ color: '#0B2438' }}>{u.company_name_ar}</Link>
                      {u.company_name_en && <div className="text-xs text-gray-400">{u.company_name_en}</div>}
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <span className={`badge text-xs ${u.role === 'contractor' ? 'badge-navy' : 'badge-gray'}`}>
                          {u.role === 'contractor' ? 'مشتري' : u.role === 'admin' ? 'إدارة' : 'مورد'}
                        </span>
                        {u.role === 'contractor' && u.contractor_grade && (
                          <span className="badge text-xs bg-[#0B2438]/10 text-[#0B2438]">درجة {u.contractor_grade}</span>
                        )}
                        {u.role === 'supplier' && u.supplier_tier && (
                          <span className="badge text-xs bg-[#0B2438]/10 text-[#0B2438]">
                            {tierLabel(u.supplier_tier, 'ar')}
                          </span>
                        )}
                        {u.role === 'supplier' && u.auto_classification && (
                          <span className={`badge text-xs ${
                            u.auto_classification === 'match' ? 'bg-emerald-100 text-emerald-700' :
                            u.auto_classification === 'mismatch' ? 'bg-red-100 text-red-700' :
                            'bg-amber-100 text-amber-700'
                          }`} title={u.auto_classification_note || ''}>
                            {u.auto_classification === 'match' ? 'تصنيف مطابق' :
                             u.auto_classification === 'mismatch' ? 'تصنيف مشكوك ' : 'يحتاج مراجعة'}
                            {u.auto_classification_source === 'ai' ? ' (ذكاء)' : ''}
                          </span>
                        )}
                        {u.role === 'supplier' && u.min_order_value > 0 && (
                          <span className="badge text-xs badge-gray">حد أدنى: {Number(u.min_order_value).toLocaleString('en-US')} ر.س</span>
                        )}
                        <span className={`badge text-xs ${
                          u.verification_status === 'verified' ? 'badge-green' :
                          u.verification_status === 'rejected' ? 'badge-red' : 'badge-amber'
                        }`}>
                          {u.role === 'contractor' && u.verification_status !== 'rejected'
                            ? (u.verification_status === 'verified' ? '✓ مفعّل' : (!u.phone_verified_at ? 'بانتظار توثيق الجوال' : !u.email_verified_at ? 'بانتظار توثيق البريد' : '✓ مفعّل'))
                            : u.verification_status === 'verified' ? '✓ موثق' : u.verification_status === 'rejected' ? '✕ مرفوض' : 'قيد المراجعة'}
                        </span>
                        {(outsideSaudi(u.signup_country) || outsideSaudi(u.last_country)) && (
                          <span className="badge text-xs bg-warn-bg text-warn-text" title={'التسجيل: ' + countryAr(u.signup_country) + ' · آخر دخول: ' + countryAr(u.last_country)}>خارج السعودية</span>
                        )}
                        {u.cr_verification_source === 'wathq' && (
                          <span className="badge text-xs inline-flex items-center gap-0.5" style={{ background: '#0F6E56', color: '#fff' }}><Glyph e="🛡" /> واثق</span>
                        )}
                        {u.commercial_registration && (
                          <span className="text-xs text-gray-400">سجل: {u.commercial_registration}</span>
                        )}
                        {u.cr_official_name && (
                          <span className="text-xs text-emerald-600"><Glyph e="🏛" /> {u.cr_official_name}</span>
                        )}
                        {u.phone && <span className="text-xs text-gray-400"><Glyph e="📞" /> {u.phone}</span>}
                        {u.region && <span className="text-xs text-gray-400"><Glyph e="📍" /> {u.region}</span>}
                        {u.national_short_address && <span className="text-xs text-gray-400 font-mono" dir="ltr"><Glyph e="🏛" /> {u.national_short_address}</span>}
                      </div>
                      {u.role === 'supplier' && u.auto_classification_note && u.auto_classification !== 'match' && (
                        <div className={`text-xs mt-1.5 rounded-lg px-2 py-1 inline-block ${u.auto_classification === 'mismatch' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>
                          <Glyph e="🤖" /> {u.auto_classification_note}
                        </div>
                      )}
                      {/* Extra details */}
                      <div className="text-xs text-gray-500 mt-2 grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-0.5">
                        {emails[u.id]?.email && <span><Glyph e="✉" /> <span dir="ltr">{emails[u.id].email}</span>{emails[u.id]?.email_confirmed ? ' ✓' : ' (غير مؤكد)'}</span>}
                        {emails[u.id]?.last_sign_in_at && <span><Glyph e="🕐" /> آخر دخول: {dt(emails[u.id].last_sign_in_at)}</span>}
                        {u.role === 'contractor' && <span><Glyph e="📋" /> طلبات التسعير: {rfqCountBy[u.id] || 0}</span>}
                        {u.role === 'supplier' && <span><Glyph e="📨" /> العروض المقدّمة: {offerCountBy[u.id] || 0}</span>}
                        {u.vat_number && <span><Glyph e="🧾" /> الرقم الضريبي: {u.vat_number}</span>}
                        {FEATURES.subscription && u.subscription_plan && <span><Glyph e="💳" /> {u.subscription_plan}{u.subscription_expires_at ? ' · حتى ' + dt(u.subscription_expires_at) : ''}</span>}
                        {u.rating_count > 0 && <span><Glyph e="⭐" /> {Number(u.rating_avg).toFixed(1)} ({u.rating_count} تقييم)</span>}
                        {u.cr_expiry_date && <span><Glyph e="📅" /> انتهاء السجل: {dt(u.cr_expiry_date)}</span>}
                        {u.commercial_registration && <span dir="ltr"><Glyph e="📋" /> CR: {u.commercial_registration}</span>}
                        {isClosedAccount(u) ? <span className="text-gray-700 font-semibold">مغلق نهائياً</span>
                          : u.is_active === false && <span className="text-red-700 font-semibold"><Glyph e="⛔" /> حساب غير نشط</span>}
                        {suspendedUntil(u) && <span className="text-red-700 font-semibold"><Glyph e="⛔" /> موقوف حتى {dt(suspendedUntil(u))}</span>}
                      </div>
                      {u.cr_url && !String(u.cr_url).startsWith('http') && u.verification_status !== 'verified' && (
                        <>
                          {renderCheck(checkFor(u.cr_url))}
                          {!checkFor(u.cr_url) && (
                            <button type="button" onClick={() => readCr({ target: 'cr', profileId: u.id }, 'read-' + u.id)} disabled={actionLoading === 'read-' + u.id}
                              className="mt-2 text-xs px-3 py-1.5 rounded-lg border border-[#0B2438]/20 text-[#0B2438] hover:bg-[#0B2438]/5 disabled:opacity-50">
                              <Glyph e="🤖" /> {actionLoading === 'read-' + u.id ? '...' : 'قراءة آلية للسجل'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                    {/* Full detail page */}
                    <Link href={`/admin/users/${u.id}`} className="text-xs px-3 py-1.5 rounded-lg font-semibold text-white transition-all hover:shadow" style={{ background: '#0B2438' }}>
                      <Glyph e="👁" /> التفاصيل
                    </Link>
                    {/* License Links */}
                    {u.license_url && (
                      <button type="button" onClick={() => openDoc(u.license_url)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 text-[#8F6820] hover:bg-[#D4A543]/5 transition-all">
                        <Glyph e="📄" /> الرخصة
                      </button>
                    )}
                    {u.cr_url && (
                      <button type="button" onClick={() => openDoc(u.cr_url)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 text-[#8F6820] hover:bg-[#D4A543]/5 transition-all">
                        <Glyph e="📋" /> السجل
                      </button>
                    )}
                    {(u.vat_number || u.commercial_registration) && u.verification_status !== 'verified' && (
                      <a href={ZATCA_VAT_CHECK} target="_blank" rel="noopener noreferrer"
                        title={`ابحث بـ ${u.vat_number ? 'الرقم الضريبي ' + u.vat_number : 'الرقم الموحد ' + u.commercial_registration}`}
                        onClick={() => { try { navigator.clipboard?.writeText(u.vat_number || u.commercial_registration) } catch {} }}
                        className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all">
                        <Glyph e="🧾" /> تحقق هيئة الزكاة
                      </a>
                    )}
                    {u.latitude && u.longitude && (
                      <a href={`https://www.google.com/maps?q=${u.latitude},${u.longitude}`} target="_blank" rel="noopener noreferrer"
                        className="text-xs px-3 py-1.5 rounded-lg border border-emerald-200 text-emerald-600 hover:bg-emerald-50 transition-all">
                        <Glyph e="🗺" /> الموقع
                      </a>
                    )}

                    {/* 🤖 Re-run auto-classification */}
                    {u.role === 'supplier' && (
                      <button type="button" disabled={actionLoading === u.id} onClick={() => reclassify(u.id)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-[#0B2438]/20 text-[#0B2438] hover:bg-[#0B2438]/5 transition-all disabled:opacity-50">
                        <Glyph e="🤖" /> إعادة فحص
                      </button>
                    )}

                    {/* Seller kind / company activity (the tier is derived from it + verification) */}
                    {u.role === 'supplier' && (
                      <select
                        value={u.provider_type || 'company'}
                        disabled={isClosedAccount(u)}
                        onChange={async (e) => {
                          const v = e.target.value
                          if (!(await askConfirm('تغيير نوع حساب هذا البائع؟ تتغيّر فئته وما يظهر له تبعاً لذلك، ويُبلَّغ بالتغيير.', { okLabel: 'تغيير النوع' }))) return
                          const supabase = createClient()
                          // review #29: through admin_set_seller_kind (migration 309: audit log, notice to the seller,
                          // a pending kind request is closed), never a direct provider_type update
                          const independent = v === 'individual'
                          const { error } = await supabase.rpc('admin_set_seller_kind', {
                            p_user: u.id, p_kind: independent ? 'independent' : 'company', p_activity: independent || v === 'company' ? null : v, p_note: null,
                          })
                          setMsg(error ? 'تعذّر تغيير النوع: ' + error.message : '✓ تم تغيير نوع الحساب'); setTimeout(() => setMsg(''), 4000)
                          await loadData()
                        }}
                        title="نوع الحساب (الفئة تُحسب تلقائياً من النوع والتوثيق)"
                        className="text-xs border border-[#0B2438]/20 text-[#0B2438] bg-[#0B2438]/5 rounded-lg px-2 py-1.5 cursor-pointer disabled:opacity-50">
                        {/* review #46: an old value (broker, price_agent, workshop, online_store, dealer) shows as itself */}
                        {u.provider_type && u.provider_type !== 'individual' && u.provider_type !== 'company' && !COMPANY_ACTIVITIES.some(a => a.k === u.provider_type) &&
                          <option value={u.provider_type} disabled>{u.provider_type} (نوع قديم)</option>}
                        <option value="individual">وسيط تسعير (فرد)</option>
                        <option value="company">شركة (النشاط غير محدد)</option>
                        {COMPANY_ACTIVITIES.map(a => <option key={a.k} value={a.k}>{a.ar}</option>)}
                      </select>
                    )}

                    {/* review #49: the manual subscription select was removed (admin_set_subscription does not exist) */}

                    {/* Contractor Grade Selector */}
                    {u.role === 'contractor' && u.verification_status === 'verified' && (
                      <select
                        value={u.contractor_grade || ''}
                        onChange={async (e) => {
                          const v = e.target.value
                          if (!(await askConfirm('تغيير درجة هذا المقاول؟', { okLabel: 'تغيير الدرجة' }))) return
                          const supabase = createClient()
                          await supabase.from('profiles').update({ contractor_grade: v || null }).eq('id', u.id)
                          await loadData()
                        }}
                        className="text-xs border border-[#0B2438]/20 text-[#0B2438] bg-[#0B2438]/5 rounded-lg px-2 py-1.5 cursor-pointer">
                        <option value="">-- الدرجة --</option>
                        <option value="A">أ — فوق 100M</option>
                        <option value="B">ب — 30–100M</option>
                        <option value="C">ج — 5–30M</option>
                        <option value="D">د — أقل من 5M</option>
                      </select>
                    )}

                    {/* Approve/Reject: sellers only (buyers activate themselves once mobile + email are verified, 223) */}
                    {u.role !== 'contractor' && u.verification_status !== 'verified' && (
                      <button onClick={() => updateStatus(u.id, 'verified')}
                        disabled={actionLoading === u.id}
                        className="text-xs px-4 py-2 rounded-xl font-semibold text-white transition-all hover:shadow disabled:opacity-50"
                        style={{ background: '#0F6E56' }}>
                        {actionLoading === u.id ? '...' : '✓ موافقة'}
                      </button>
                    )}
                    {u.role !== 'contractor' && u.verification_status !== 'rejected' && (
                      <button onClick={() => { setRejectModal({ id: u.id, name: u.company_name_ar }); setRejectReason('') }}
                        disabled={actionLoading === u.id}
                        className="text-xs px-4 py-2 rounded-xl font-semibold text-white transition-all hover:shadow disabled:opacity-50 bg-red-500 hover:bg-red-600">
                        ✕ رفض
                      </button>
                    )}
                    {/* Admin: change this account's password (never on a closed or admin account, review #2) */}
                    {!isClosedAccount(u) && u.role !== 'admin' && <button type="button"
                      onClick={() => { setPwModal({ id: u.id, name: u.company_name_ar, email: emails[u.id]?.email }); setPwValue(''); setPwConfirm(''); setPwMsg('') }}
                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all">
                      <Glyph e="🔑" /> كلمة المرور
                    </button>}
                  </div>
                </div>

                <div className="text-xs text-gray-300 mt-2">
                  ID: {u.id} | تاريخ التسجيل: {new Date(u.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reject Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-7 max-w-md w-full shadow-2xl animate-slide-up" dir="rtl">
            <h3 className="text-lg font-bold mb-1" style={{ color: '#0B2438' }}>سبب الرفض</h3>
            <p className="text-sm text-gray-500 mb-4">
              رفض حساب <strong>{rejectModal.name}</strong> — سيتم إرسال السبب للمستخدم
            </p>

            <div className="space-y-3 mb-4">
              {[
                'مستندات غير واضحة أو ناقصة',
                'الرخصة البلدية أو رخصة النشاط منتهية الصلاحية',
                'بيانات السجل التجاري غير مطابقة',
                'السجل التجاري لا يشمل النشاط المطلوب',
                'صور المستندات غير مقروءة',
              ].map((reason: any) => (
                <button key={reason} type="button"
                  onClick={() => setRejectReason(reason)}
                  className={`w-full text-right px-4 py-3 rounded-xl border text-sm transition-all ${
                    rejectReason === reason
                      ? 'border-red-400 bg-red-50 text-red-700 font-semibold'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300'
                  }`}>
                  {reason}
                </button>
              ))}
            </div>

            <div className="mb-5">
              <label className="block text-xs font-bold text-gray-500 mb-1.5">أو اكتب سبب مخصص</label>
              <textarea value={rejectReason} onChange={(e: any) => setRejectReason(e.target.value)}
                className="input-field" rows={3}
                placeholder="أدخل سبب الرفض..." />
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => updateStatus(rejectModal.id, 'rejected', rejectReason)}
                disabled={!rejectReason || actionLoading === rejectModal.id}
                className="flex-1 py-3 rounded-xl font-bold text-white text-sm disabled:opacity-50 transition-all bg-red-500 hover:bg-red-600">
                {actionLoading === rejectModal.id ? '...' : '✕ تأكيد الرفض'}
              </button>
              <button onClick={() => { setRejectModal(null); setRejectReason('') }}
                className="flex-1 py-3 rounded-xl font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Modal (admin sets a new password for any account) */}
      {pwModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-7 max-w-md w-full shadow-2xl animate-slide-up" dir="rtl">
            <h3 className="text-lg font-bold mb-1" style={{ color: '#0B2438' }}><Glyph e="🔑" /> تغيير كلمة المرور</h3>
            <p className="text-sm text-gray-500">الحساب: <strong>{pwModal.name}</strong></p>
            {pwModal.email && <p className="text-xs text-gray-400 mb-3" dir="ltr">{pwModal.email}</p>}

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-700 my-4">
              <Glyph e="⚠" /> سيتم تعيين كلمة مرور جديدة لهذا الحساب فوراً — أبلغ صاحب الحساب بها بعد الحفظ.
            </div>

            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1.5">كلمة المرور الجديدة</label>
                <input type="text" value={pwValue} onChange={(e: any) => setPwValue(e.target.value)}
                  className="input-field font-mono" placeholder="8 أحرف على الأقل" dir="ltr" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1.5">تأكيد كلمة المرور</label>
                <input type="text" value={pwConfirm} onChange={(e: any) => setPwConfirm(e.target.value)}
                  className="input-field font-mono" placeholder="أعد كتابتها" dir="ltr" />
              </div>
            </div>

            {pwMsg && (
              <div className={`text-sm rounded-xl p-3 mb-4 ${pwMsg.includes('✓') ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>{pwMsg}</div>
            )}

            <div className="flex gap-3">
              <button onClick={changeUserPassword} disabled={actionLoading === 'pw-' + pwModal.id}
                className="flex-1 py-3 rounded-xl font-bold text-white text-sm disabled:opacity-50 transition-all" style={{ background: '#0B2438' }}>
                {actionLoading === 'pw-' + pwModal.id ? '...' : 'تعيين كلمة المرور'}
              </button>
              <button onClick={() => { setPwModal(null); setPwValue(''); setPwConfirm(''); setPwMsg('') }}
                className="flex-1 py-3 rounded-xl font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50">إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {/* مراجعة/تعديل طلب مادة قبل الاعتماد */}
      {matEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" dir="rtl" onClick={() => actionLoading !== matEdit.id && setMatEdit(null)}>
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e: any) => e.stopPropagation()}>
            <h3 className="text-lg font-bold mb-1" style={{ color: '#0B2438' }}>✎ مراجعة المادة المقترحة</h3>
            <p className="text-xs text-gray-400 mb-4">عدّل القطاع والمجموعة والاسم لتضعها في المكان الصحيح، ثم اعتمدها.</p>

            <label className="block text-xs font-bold text-gray-500 mb-1.5">اسم المادة</label>
            <input value={matName} onChange={(e: any) => setMatName(e.target.value)} className="input-field mb-2 text-sm" />

            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <button type="button" onClick={aiSuggestMaterial} disabled={matAi || !matName.trim()}
                className="text-xs font-bold px-3 py-1.5 rounded-lg text-white disabled:opacity-60" style={{ background: 'linear-gradient(135deg,#9D7425,#0B2438)' }}>
                {matAi ? 'جارٍ...' : 'اقترح التصنيف بالذكاء الاصطناعي'}
              </button>
              {matAiMsg && <span className="text-xs font-semibold text-emerald-700">{matAiMsg}</span>}
            </div>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1.5">القطاع</label>
                <select value={matSector} onChange={(e: any) => { setMatSector(e.target.value); setMatGroup('') }} className="input-field text-sm">
                  {Object.keys(SECTOR_LABELS).map((s: any) => <option key={s} value={s}>{(SECTOR_LABELS as any)[s]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1.5">التخصص</label>
                {/* the value is the specialty key (sub_category), grouped for reading: suppliers are routed by it */}
                <select value={matGroup} onChange={(e: any) => setMatGroup(e.target.value)} className="input-field text-sm">
                  <option value="">— اختر —</option>
                  {getGroupedSubCategories(matSector as any).map((g: any) => (
                    <optgroup key={g.group} label={g.ar}>
                      {g.subs.map((s: any) => <option key={s.key} value={s.key}>{s.ar}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            {matEdit.description && (
              <div className="mb-3 text-xs text-gray-500 bg-gray-50 rounded-lg p-2.5">
                <span className="font-bold text-gray-400">تفاصيل مقدّم الطلب:</span> {matEdit.description}
              </div>
            )}

            <label htmlFor="mat-note" className="block text-xs font-bold text-gray-600 mb-1.5">ملاحظة الإدارة، وهي سبب الرفض عند الرفض (مطلوبة للرفض، وتصل إلى مقدّم الطلب)</label>
            <textarea id="mat-note" value={matNote} onChange={(e: any) => setMatNote(e.target.value)} rows={2} className="input-field mb-4 text-sm" placeholder="مثال: نقلتها إلى مجموعة الخرسانة، أو: المادة موجودة باسم «…»" />

            <div className="flex gap-2">
              <button type="button" disabled={actionLoading === matEdit.id || !matName.trim() || !matGroup}
                onClick={() => reviewMaterial(matEdit.id, 'approved', { name: matName.trim(), sector: matSector, group: matGroup, note: matNote.trim() })}
                className="flex-1 py-2.5 rounded-xl font-bold text-white text-sm disabled:opacity-50" style={{ background: '#0F6E56' }}>
                {actionLoading === matEdit.id ? '...' : '✓ قبول وإضافة'}
              </button>
              <button type="button" disabled={actionLoading === matEdit.id || !matNote.trim()} title={!matNote.trim() ? 'اكتب سبب الرفض أولاً' : ''}
                onClick={() => reviewMaterial(matEdit.id, 'rejected', { note: matNote.trim() })}
                className="px-4 py-2.5 rounded-xl font-semibold text-white text-sm bg-red-500 hover:bg-red-600 disabled:opacity-50">✕ رفض</button>
              <button type="button" onClick={() => setMatEdit(null)} className="px-4 py-2.5 rounded-xl text-sm border border-gray-200 text-gray-600">إلغاء</button>
            </div>
            {!matGroup && <p className="text-xs text-amber-600 mt-2">اختر المجموعة قبل القبول حتى تظهر في المكان الصحيح.</p>}
          </div>
        </div>
      )}

      {/* حل النزاع: نص إلزامي مع معاينة ما يصل إلى الطرفين (UX-127) */}
      {dispModal && (
        <div className="fixed inset-0 z-[70] bg-[#071827]/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="disp-title" className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl">
            <h2 id="disp-title" className="text-lg font-bold text-[#071827]">حل النزاع</h2>
            <p className="text-sm text-gray-600 mt-1">اكتب ملخص الحل. يصل نصاً إلى المشتري والمورد مع إشعار، ولا يمكن الإرسال وهو فارغ.</p>
            <label htmlFor="disp-text" className="block text-xs font-bold text-gray-600 mt-3 mb-1.5">ملخص الحل (مطلوب)</label>
            <textarea id="disp-text" autoFocus rows={4} value={dispModal.text} onChange={(e: any) => setDispModal((d: any) => ({ ...d, text: e.target.value }))}
              className="input-field text-sm" placeholder="مثال: اتفق الطرفان على استبدال الكمية التالفة خلال ثلاثة أيام، دون رسوم إضافية." />
            {dispModal.text.trim() && (
              <div className="mt-3 rounded-xl border border-gray-200 bg-[#F5F7FA] p-3 text-sm">
                <div className="text-xs font-bold text-gray-600 mb-1">معاينة ما يصل إلى الطرفين</div>
                <div className="font-bold text-[#0B2438]">تم حل النزاع على صفقتك</div>
                <div className="text-gray-700 mt-0.5 whitespace-pre-wrap">{dispModal.text.trim()}</div>
              </div>
            )}
            <div className="flex gap-2 mt-4">
              <button type="button" disabled={!dispModal.text.trim() || actionLoading === 'disp-' + dispModal.id}
                onClick={() => resolveDispute(dispModal.id, dispModal.text)}
                className="flex-1 min-h-[44px] rounded-xl font-bold text-sm disabled:opacity-50" style={{ background: '#D4A543', color: '#071827' }}>
                إرسال الحل وإغلاق النزاع
              </button>
              <button type="button" onClick={() => setDispModal(null)} className="px-4 min-h-[44px] rounded-xl text-sm border border-gray-200 text-gray-700">إلغاء</button>
            </div>
          </div>
        </div>
      )}
      {/* إلغاء الصفقة بقرار الإدارة: سبب إلزامي يصل إلى الطرفين (round-6 UX-003) */}
      {closeModal && (
        <div className="fixed inset-0 z-[70] bg-[#071827]/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="close-title" className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl">
            <h2 id="close-title" className="text-lg font-bold text-[#071827]">إلغاء الصفقة</h2>
            <p className="text-sm text-gray-600 mt-1">تُلغى الصفقة نهائياً ويُغلق النزاع المفتوح، وتُرفض بعدها خطوات التسليم والفاتورة والدفع. يصل السبب إلى المشتري والمورد مع إشعار.</p>
            <label htmlFor="close-text" className="block text-xs font-bold text-gray-600 mt-3 mb-1.5">سبب الإلغاء (مطلوب)</label>
            <textarea id="close-text" autoFocus rows={3} maxLength={500} value={closeModal.text} onChange={(e: any) => setCloseModal((d: any) => ({ ...d, text: e.target.value }))}
              className="input-field text-sm" placeholder="مثال: تعذّر على المورد التوريد واتفق الطرفان على الإلغاء." />
            {closeModal.text.trim() && (
              <div className="mt-3 rounded-xl border border-gray-200 bg-[#F5F7FA] p-3 text-sm">
                <div className="text-xs font-bold text-gray-600 mb-1">معاينة ما يصل إلى الطرفين</div>
                <div className="font-bold text-[#0B2438]">أُلغيت الصفقة بقرار فريق تسعيرك</div>
                <div className="text-gray-700 mt-0.5 whitespace-pre-wrap">أُلغيت صفقة «{closeModal.label}» بقرار فريق تسعيرك: {closeModal.text.trim().replace(/[\s.。۔!؟?،,;:]+$/u, '').slice(0, 300)}.</div>
              </div>
            )}
            <div className="flex gap-2 mt-4">
              <button type="button" disabled={!closeModal.text.trim() || actionLoading === 'close-' + closeModal.id}
                onClick={() => closeDeal(closeModal.id, closeModal.text)}
                className="flex-1 min-h-[44px] rounded-xl font-bold text-sm text-white disabled:opacity-50" style={{ background: '#B42318' }}>
                إلغاء الصفقة وإبلاغ الطرفين
              </button>
              <button type="button" onClick={() => setCloseModal(null)} className="px-4 min-h-[44px] rounded-xl text-sm border border-gray-200 text-gray-700">رجوع</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  )
}

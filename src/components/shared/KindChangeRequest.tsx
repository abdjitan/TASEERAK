'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { sellerKindLabel, sellerKindOf, type SellerKind } from '@/lib/sellers'

// Migration 305: once a seller has sent any offer, switching between «وسيط تسعير» (independent) and a
// company/shop needs an admin's approval. set_seller_kind answers KIND_NEEDS_APPROVAL; this form sends
// request_seller_kind_change(p_to, p_reason) and shows the pending / rejected state of the last request.

type Req = { id: string; to_provider_type: string; status: 'pending' | 'approved' | 'rejected'; admin_note: string | null; created_at: string }

/** the seller's latest kind-change request (RLS: own rows only) */
export function useLatestKindRequest(enabled = true) {
  const [req, setReq] = useState<Req | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let on = true
    const sb = createClient()
    sb.auth.getSession().then(({ data: { session } }: any) => {
      if (!session) return
      return Promise.resolve(sb.from('seller_kind_requests').select('id, to_provider_type, status, admin_note, created_at')
        .eq('supplier_id', session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle())
        .then(({ data }: any) => { if (on) setReq(data || null) })
    }).catch(() => {})
    return () => { on = false }
  }, [enabled, tick])
  return { req, reload: () => setTick(t => t + 1) }
}

/** status line for the last request (pending, or rejected with the admin's note) */
export function KindRequestStatus({ req, locale }: { req: Req | null; locale: string }) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  if (!req || req.status === 'approved') return null
  const to = sellerKindLabel(sellerKindOf(req.to_provider_type), locale as any)
  if (req.status === 'pending') {
    return (
      <p role="status" className="text-[12.5px] font-semibold text-[#0B2438] bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
        {L(`Your request to change the account type to «${to}» is under review; you will be notified of the decision.`,
          `اکاؤنٹ کی قسم «${to}» میں بدلنے کی آپ کی درخواست زیرِ جائزہ ہے؛ فیصلے کی اطلاع آپ کو ملے گی۔`,
          `طلبك لتغيير نوع الحساب إلى «${to}» قيد المراجعة، وسيصلك إشعار بالقرار.`)}
      </p>
    )
  }
  return (
    <p className="text-[12.5px] text-gray-700 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2">
      {L(`Your request to change the account type to «${to}» was not approved.`, `اکاؤنٹ کی قسم «${to}» میں بدلنے کی آپ کی درخواست منظور نہیں ہوئی۔`, `لم تتم الموافقة على طلبك لتغيير نوع الحساب إلى «${to}».`)}
      {req.admin_note ? <> {L('Admin note:', 'انتظامیہ کا نوٹ:', 'ملاحظة الإدارة:')} {req.admin_note}</> : null}
    </p>
  )
}

/** «اطلب تغيير نوع الحساب»: a reason (5..500 letters) and a send button */
export default function KindChangeRequest({ to, locale, onSent, onCancel }: {
  to: SellerKind
  locale: string
  onSent?: () => void
  onCancel?: () => void
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)
  const toLabel = sellerKindLabel(to, locale as any)
  const len = reason.trim().length

  async function send() {
    if (busy) return
    setErr('')
    if (len < 5) { setErr(L('Write the reason (at least 5 letters).', 'وجہ لکھیں (کم از کم 5 حروف)۔', 'اكتب السبب (5 أحرف على الأقل).')); return }
    setBusy(true)
    const { error } = await createClient().rpc('request_seller_kind_change', { p_to: to, p_reason: reason.trim().slice(0, 500) })
    setBusy(false)
    if (error) {
      const h = (error as any).hint
      setErr(h === 'KIND_REQUEST_PENDING'
        ? L('You already have a request under review; you will be notified of the decision.', 'آپ کی ایک درخواست پہلے سے زیرِ جائزہ ہے؛ فیصلے کی اطلاع آپ کو ملے گی۔', 'لديك طلب قيد المراجعة، وسيصلك إشعار بالقرار.')
        : h === 'KIND_SELF_SERVICE'
        ? L('You can change this yourself; try again.', 'آپ یہ خود بدل سکتے ہیں؛ دوبارہ کوشش کریں۔', 'يمكنك تغيير ذلك بنفسك، فحاول مرة أخرى.')
        : h === 'PHONE_NOT_VERIFIED'
        ? L('Verify your mobile number first, then send the request.', 'پہلے اپنا موبائل نمبر تصدیق کریں، پھر درخواست بھیجیں۔', 'وثّق رقم جوالك أولاً، ثم أرسل الطلب.')
        : L('Could not send the request. Try again.', 'درخواست نہیں بھیجی جا سکی۔ دوبارہ کوشش کریں۔', 'تعذّر إرسال الطلب. حاول مرة أخرى.'))
      return
    }
    setSent(true)
    onSent?.()
  }

  if (sent) {
    return (
      <p role="status" className="text-[13px] font-semibold text-[#0F6E56] bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5">
        {L('Request sent. The admin will review it and you will be notified of the decision.', 'درخواست بھیج دی گئی۔ انتظامیہ جائزہ لے گی اور آپ کو فیصلے کی اطلاع ملے گی۔', 'أُرسل الطلب. ستراجعه الإدارة ويصلك إشعار بالقرار.')}
      </p>
    )
  }

  return (
    <div className="rounded-xl border border-[#0B2438]/15 bg-white p-3 space-y-2">
      <div className="text-[13px] font-bold text-[#0B2438]">{L('Request an account type change', 'اکاؤنٹ کی قسم بدلنے کی درخواست کریں', 'اطلب تغيير نوع الحساب')}</div>
      <p className="text-[12.5px] text-gray-600 leading-relaxed">
        {L(`You have already sent offers, so changing to «${toLabel}» needs the admin's approval. State the reason and you will be notified of the decision.`,
          `آپ پہلے آفرز بھیج چکے ہیں، اس لیے «${toLabel}» میں بدلنے کے لیے انتظامیہ کی منظوری ضروری ہے۔ وجہ لکھیں، فیصلے کی اطلاع آپ کو ملے گی۔`,
          `أرسلت عروضاً من قبل، لذا يحتاج التغيير إلى «${toLabel}» موافقة الإدارة. اذكر السبب وسيصلك إشعار بالقرار.`)}
      </p>
      <label htmlFor="kcr-reason" className="block text-[12.5px] font-bold text-gray-700">{L('Reason for the change', 'تبدیلی کی وجہ', 'سبب التغيير')}</label>
      <textarea id="kcr-reason" value={reason} onChange={(e: any) => setReason(e.target.value.slice(0, 500))} rows={3} maxLength={500}
        className="input-field text-base sm:text-sm"
        placeholder={to === 'independent'
          ? L('e.g. I closed the shop and now bring prices from shops', 'مثلاً میں نے دکان بند کر دی اور اب دکانوں سے قیمتیں لاتا ہوں', 'مثال: أغلقت المحل وأصبحت أجلب الأسعار من المحلات')
          : L('e.g. I opened my own shop', 'مثلاً میں نے اپنی دکان کھول لی ہے', 'مثال: افتتحت محلاً خاصاً بي')} />
      <div className="text-[11.5px] text-gray-500">{len}/500</div>
      {err && <p role="alert" className="text-[12.5px] text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={send} disabled={busy}
          className="min-h-[44px] px-4 rounded-xl text-[13px] font-extrabold disabled:opacity-50" style={{ background: '#D4A543', color: '#0B2438' }}>
          {busy ? L('Sending…', 'بھیجا جا رہا ہے…', 'جارٍ الإرسال…') : L('Send the request', 'درخواست بھیجیں', 'أرسل الطلب')}
        </button>
        {onCancel && <button type="button" onClick={onCancel} disabled={busy} className="min-h-[44px] px-4 rounded-xl text-[13px] font-bold border border-gray-200 text-gray-600">{L('Cancel', 'منسوخ کریں', 'إلغاء')}</button>}
      </div>
    </div>
  )
}

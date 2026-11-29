'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { SELLER_KINDS, COMPANY_ACTIVITIES, sellerKindOf, tierLabel, hasCompanyActivity, activityLabel, type SellerKind } from '@/lib/sellers'
import SellerIcon from '@/components/shared/SellerIcon'
import { askConfirm } from '@/lib/askConfirm'
import KindChangeRequest, { KindRequestStatus, useLatestKindRequest } from '@/components/shared/KindChangeRequest'

// The seller's account kind (independent / company) and, for a company, its activity. Saved
// immediately through set_seller_kind; the buyer-facing tier is derived by the DB from this and
// from CR verification, so it is shown here read-only with what it takes to reach "company".
// The kind (company ↔ pricing agent) can be switched here until the seller's first offer (302); after it,
// set_seller_kind answers KIND_NEEDS_APPROVAL and the seller sends a request with a reason that an admin
// approves or rejects (305). The company activity always stays self-service.
export default function SellerKindPicker({ providerType, supplierTier, locale, onChange, onVerify, verifyLocked, compact = false }: {
  providerType: string | null | undefined
  supplierTier: string | null | undefined
  locale: string
  onChange?: (providerType: string, supplierTier: string | null) => void
  /** round-6 UX-031: «وثّق الآن» saves the page first (onboarding passes save('/settings?tab=docs')); without it, a plain link */
  onVerify?: () => void
  /** round-7 UX-145: before the profile is complete there is no «وثّق الآن» yet */
  verifyLocked?: boolean
  /** onboarding: only the kind and the activity (the page shows the account-type note and verification itself) */
  compact?: boolean
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (o: any) => (locale === 'en' ? o.en : locale === 'ur' ? o.ur : o.ar)
  // nothing is pre-selected when the kind is still empty: one tap locks it, so it must be a real choice
  const [ptype, setPtype] = useState<string | null>(providerType || null)
  const [tier, setTier] = useState<string | null>(supplierTier || null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const kind: SellerKind | null = ptype ? sellerKindOf(ptype) : null
  const kindLocked = !!providerType || !!ptype
  // 305: the switch to the other kind (self-service before the first offer, else a request to the admin)
  const [reqTo, setReqTo] = useState<SellerKind | null>(null)
  const { req: lastReq, reload: reloadReq } = useLatestKindRequest(!compact && kindLocked)
  const reqPending = lastReq?.status === 'pending'

  // choosing the kind is final (migration 215): confirm first and say how to change it later
  async function chooseKind(k: SellerKind) {
    const name = pick(SELLER_KINDS[k])
    const ok = await askConfirm(
      L(`Your account type will be "${name}". After your first offer, changing it needs the admin's approval.`,
        `آپ کے اکاؤنٹ کی قسم «${name}» ہوگی۔ پہلی آفر کے بعد اسے بدلنے کے لیے انتظامیہ کی منظوری ضروری ہوگی۔`,
        `سيكون نوع حسابك «${name}». وبعد أول عرض ترسله، يحتاج تغييره إلى موافقة الإدارة.`),
      { title: L('Confirm the account type', 'اکاؤنٹ کی قسم کی تصدیق', 'تأكيد نوع الحساب'), okLabel: L('Confirm', 'تصدیق کریں', 'تأكيد النوع') })
    if (ok) save(k, k === 'company' ? 'company' : undefined)
  }

  async function save(nextKind: SellerKind, activity?: string) {
    setBusy(true); setErr('')
    const supabase = createClient()
    const { data, error } = await supabase.rpc('set_seller_kind', { p_kind: nextKind, p_activity: activity || null })
    if (error && ((error as any).hint === 'KIND_NEEDS_APPROVAL' || (error as any).hint === 'KIND_LOCKED') && kind && nextKind !== kind) {
      // 305: he has offers, so the switch goes to the admin as a request
      setReqTo(nextKind); setBusy(false); return
    }
    if (error) {
      setErr((error as any).hint === 'KIND_LOCKED'
        ? L('The account type can’t be changed directly. Request the change from Support; the admin reviews it.', 'اکاؤنٹ کی قسم براہ راست نہیں بدلی جا سکتی۔ سپورٹ سے درخواست کریں؛ انتظامیہ جائزہ لے گی۔', 'لا يمكن تغيير نوع الحساب مباشرة. اطلب التغيير من الدعم، وتراجعه الإدارة.')
        : L('Could not save. Try again.', 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر الحفظ. حاول مرة أخرى.'))
      setBusy(false); return
    }
    const np = String(data || (nextKind === 'independent' ? 'individual' : activity || 'company'))
    const { data: { user } } = await supabase.auth.getUser()
    const { data: p } = user ? await supabase.from('profiles').select('supplier_tier').eq('id', user.id).single() : { data: null }
    setPtype(np); setTier(p?.supplier_tier || null); setBusy(false); setReqTo(null)
    onChange?.(np, p?.supplier_tier || null)
  }

  return (
    <div className="space-y-3">
      {!(compact && kindLocked) && <div className="grid sm:grid-cols-2 gap-2">
        {(['company', 'independent'] as SellerKind[]).filter(k => !kindLocked || k === kind).map(k => {
          const on = kind === k
          const info = SELLER_KINDS[k]
          return (
            <button key={k} type="button" disabled={busy} aria-pressed={on}
              onClick={() => { if (!on && !kindLocked) chooseKind(k) }}
              className={`text-start p-3 min-h-11 rounded-xl border-2 transition-all disabled:opacity-60 ${on ? 'border-[#D4A543] bg-[#D4A543]/10' : 'border-gray-200 hover:border-gray-300 bg-white'}`}>
              <div className="font-bold text-sm text-navy"><SellerIcon name={info.icon} /> {pick(info)}</div>
              <div className="text-xs text-gray-500 mt-0.5 leading-relaxed">{pick(info.sub)}</div>
            </button>
          )
        })}
      </div>}
      {!kind && (
        <p className="text-xs text-[#8F6820] font-semibold">{L('Choose carefully: after your first offer, changing the account type needs the admin\'s approval.', 'احتیاط سے منتخب کریں: پہلی آفر کے بعد اکاؤنٹ کی قسم بدلنے کے لیے انتظامیہ کی منظوری ضروری ہوگی۔', 'اختر بعناية: بعد أول عرض ترسله، يحتاج تغيير نوع الحساب إلى موافقة الإدارة.')}</p>
      )}
      {kindLocked && !compact && kind && (
        <div className="space-y-2">
          <KindRequestStatus req={lastReq} locale={locale} />
          {reqTo ? (
            <KindChangeRequest to={reqTo} locale={locale} onSent={() => { reloadReq() }} onCancel={() => setReqTo(null)} />
          ) : !reqPending && (() => {
            const other: SellerKind = kind === 'company' ? 'independent' : 'company'
            return (
              <button type="button" disabled={busy} onClick={async () => {
                const name = pick(SELLER_KINDS[other])
                const ok = await askConfirm(
                  L(`Change your account type to "${name}"?`, `اپنے اکاؤنٹ کی قسم «${name}» میں بدلیں؟`, `تغيير نوع حسابك إلى «${name}»؟`),
                  { title: L('Change the account type', 'اکاؤنٹ کی قسم بدلیں', 'تغيير نوع الحساب'), okLabel: L('Change', 'بدلیں', 'غيّر النوع') })
                if (ok) save(other, other === 'company' ? 'company' : undefined)
              }} className="inline-flex items-center min-h-[44px] text-xs font-bold underline text-navy disabled:opacity-60">
                {L(`Change the account type to «${pick(SELLER_KINDS[other])}»`, `اکاؤنٹ کی قسم «${pick(SELLER_KINDS[other])}» میں بدلیں`, `تغيير نوع الحساب إلى «${pick(SELLER_KINDS[other])}»`)}
              </button>
            )
          })()}
        </div>
      )}

      {kind === 'company' && (
        <div>
          <p id="skp-activity" className="text-xs font-bold text-gray-600 mb-1.5">{L('What is your main activity?', 'آپ کی بنیادی سرگرمی کیا ہے؟', 'ما نشاطك الرئيسي؟')} *</p>
          {/* UX-038: the star is enforced: the generic «company» has no activity yet */}
          {/* #23: a legacy activity (dealer, workshop, online store) is known: shown as saved, not «required» */}
          {!COMPANY_ACTIVITIES.some(a => a.k === ptype) && hasCompanyActivity(ptype) && <p className="text-[12px] text-gray-600 mb-1.5">{L('Saved now: ', 'ابھی محفوظ: ', 'المحفوظ حالياً: ')}<b className="text-navy">{activityLabel(ptype, locale)}</b></p>}
          {!hasCompanyActivity(ptype) && <p className="text-[12px] font-semibold text-[#8F6820] mb-1.5">{L('Required: choose one to finish your profile.', 'ضروری: پروفائل مکمل کرنے کے لیے ایک منتخب کریں۔', 'مطلوب: اختر نشاطاً لإكمال ملفك.')}</p>}
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="skp-activity">
            {COMPANY_ACTIVITIES.map(a => {
              const on = ptype === a.k
              return (
                <button key={a.k} type="button" disabled={busy} aria-pressed={on} onClick={() => { if (!on) save('company', a.k) }}
                  className={`px-3 min-h-11 rounded-full text-xs font-bold border transition-all disabled:opacity-60 ${on ? 'bg-[#D4A543]/10 text-navy border-[#D4A543] border-2' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'}`}>
                  <SellerIcon name={a.icon} /> {pick(a)}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {kind && !compact && <div className="rounded-xl bg-gray-50 border border-gray-100 px-3 py-2.5 text-xs text-gray-600 leading-relaxed">
        <div>
          {L('How buyers see you:', 'خریدار آپ کو اس طرح دیکھتے ہیں:', 'تظهر للمشترين ضمن:')} <b className="text-navy">{tierLabel(tier, locale)}</b>
        </div>
        {/* round-2 UX-076: a shop never reaches the «companies & factories» tier, so it is promised the badge only */}
        {kind === 'company' && tier !== 'company' && (
          <div className="mt-1 text-gray-500">
            {ptype === 'retail_shop'
              ? L('Verify your commercial registration so your offers carry the «Verified» badge.', 'اپنی تجارتی رجسٹریشن کی تصدیق کریں تاکہ آپ کی آفرز پر «تصدیق شدہ» بیج آئے۔', 'وثّق سجلك التجاري لتحمل عروضك شارة «موثّق».')
              : L('Verify your commercial registration to appear under "Verified companies & factories".', 'تصدیق شدہ کمپنیوں اور فیکٹریوں میں آنے کے لیے اپنی تجارتی رجسٹریشن کی تصدیق کریں۔', 'وثّق سجلك التجاري لتظهر ضمن «شركات ومصانع موثّقة».')}
            {/* round-5 UX-163: the way to verification, one tap away */}
            {' '}{verifyLocked
              ? <span className="font-semibold text-gray-600">{L('Verify your registration after completing your profile.', 'پروفائل مکمل کرنے کے بعد اپنی رجسٹریشن کی تصدیق کریں۔', 'وثّق سجلك بعد إكمال ملفك.')}</span>
              : onVerify
              ? <button type="button" onClick={onVerify} className="inline-flex items-center min-h-[44px] font-bold underline text-[#8F6820]">{L('Verify now', 'ابھی تصدیق کریں', 'وثّق الآن')}</button>
              : <a href="/settings?tab=docs" className="inline-flex items-center min-h-[44px] font-bold underline text-[#8F6820]">{L('Verify now', 'ابھی تصدیق کریں', 'وثّق الآن')}</a>}
          </div>
        )}
        {kind === 'independent' && (
          <div className="mt-1 text-gray-500">
            {L('Your trust comes from your ratings. When you quote, say where the price comes from.',
              'آپ کا اعتماد آپ کی ریٹنگ سے بنتا ہے۔ آفر دیتے وقت بتائیں کہ قیمت کہاں سے ہے۔',
              'تُبنى ثقتك من تقييماتك. وعند تقديم أي عرض، حدّد مصدر السعر.')}
          </div>
        )}
      </div>}
      {err && <p className="text-xs text-red-600" role="alert">{err}</p>}
    </div>
  )
}

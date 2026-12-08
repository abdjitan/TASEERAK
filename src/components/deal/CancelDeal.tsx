'use client'
// Cancel a chosen deal before delivery (migration 322, owner 2026-12-07 review week 2):
// the buyer «إلغاء الصفقة», the seller «لا أستطيع التوريد». A reason is required; the other party is told,
// and when no live deal is left the request reopens with the other offers back (cancel_deal).
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Side = 'buyer' | 'supplier'
type Reason = { key: string; ar: string; en: string; ur: string }

const BUYER_REASONS: Reason[] = [
  { key: 'not_needed', ar: 'لم أعد بحاجة إلى المواد', en: 'I no longer need the materials', ur: 'مجھے اب سامان کی ضرورت نہیں' },
  { key: 'elsewhere', ar: 'اشتريتها من مكان آخر', en: 'I bought them elsewhere', ur: 'میں نے کہیں اور سے خرید لیا' },
  { key: 'unreachable', ar: 'لم أتمكّن من التواصل مع البائع', en: 'I could not reach the seller', ur: 'بیچنے والے سے رابطہ نہیں ہو سکا' },
  { key: 'terms', ar: 'تغيّر السعر أو موعد التوصيل', en: 'The price or delivery date changed', ur: 'قیمت یا ڈیلیوری کی تاریخ بدل گئی' },
]
const SUPPLIER_REASONS: Reason[] = [
  { key: 'stock', ar: 'نفدت الكمية لدي', en: 'I ran out of stock', ur: 'میرے پاس مال ختم ہو گیا' },
  { key: 'price', ar: 'تغيّر سعر المصدر', en: 'The source price changed', ur: 'ذریعے کی قیمت بدل گئی' },
  { key: 'area', ar: 'لا أستطيع التوصيل إلى موقع المشتري', en: 'I cannot deliver to the buyer’s location', ur: 'میں خریدار کے مقام تک ڈیلیور نہیں کر سکتا' },
  { key: 'time', ar: 'لا أستطيع التسليم في الموعد', en: 'I cannot deliver on time', ur: 'میں وقت پر ڈیلیور نہیں کر سکتا' },
]

/** The deal can still be cancelled: chosen, not delivered or received, nothing paid, no open report. */
export function canCancelDeal(offer: any): boolean {
  return !!offer && offer.status === 'accepted' && !offer.deal_closed_at && !offer.supplier_delivered_at
    && !offer.received_at && (offer.payment_status || 'unpaid') === 'unpaid' && offer.dispute_status !== 'open'
}

/** Who cancelled a closed deal, as one sentence (the grey bar on the deal pages). */
export function dealClosedText(offer: any, viewer: Side, locale: string, on?: string): string {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const when = on ? L(` on ${on}`, ` ${on} کو`, ` بتاريخ ${on}`) : ''
  const by = offer?.deal_closed_by
  if (by === 'buyer') return viewer === 'buyer'
    ? L(`You cancelled this deal${when}.`, `آپ نے یہ ڈیل${when} منسوخ کر دی۔`, `ألغيتَ هذه الصفقة${when}.`)
    : L(`The buyer cancelled this deal${when}. Do not deliver its goods.`, `خریدار نے یہ ڈیل${when} منسوخ کر دی۔ اس کا سامان نہ بھیجیں۔`, `ألغى المشتري هذه الصفقة${when}، فلا تسلّم بضاعتها.`)
  if (by === 'supplier') return viewer === 'supplier'
    ? L(`You withdrew from this deal${when}.`, `آپ نے${when} اس ڈیل سے معذرت کر لی۔`, `اعتذرتَ عن توريد هذه الصفقة${when}.`)
    : L(`The seller withdrew from this deal${when}.`, `بیچنے والے نے${when} اس ڈیل سے معذرت کر لی۔`, `اعتذر البائع عن توريد هذه الصفقة${when}.`)
  return L(`This deal was cancelled by a decision of the Taseerak team${when}.`, `یہ ڈیل${when} تسعیرک کی ٹیم کے فیصلے سے منسوخ کر دی گئی۔`, `أُلغيت هذه الصفقة بقرار فريق تسعيرك${when}.`)
}

export default function CancelDeal({ offer, side, locale, onDone }: {
  offer: any
  side: Side
  locale: string
  /** called with cancel_deal's result ({ reopened, revived, rfq_id }) */
  onDone: (r: any) => void
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (r: Reason) => (locale === 'en' ? r.en : locale === 'ur' ? r.ur : r.ar)
  const reasons = side === 'buyer' ? BUYER_REASONS : SUPPLIER_REASONS
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!canCancelDeal(offer)) return null

  const label = side === 'buyer' ? L('Cancel the deal', 'ڈیل منسوخ کریں', 'إلغاء الصفقة') : L('I can’t supply this', 'میں یہ فراہم نہیں کر سکتا', 'لا أستطيع التوريد')

  async function submit() {
    const chosen = reasons.find(r => r.key === key)
    const text = key === 'other' ? note.trim() : chosen ? chosen.ar + (note.trim() ? '، ' + note.trim() : '') : ''
    if (!text) { setErr(L('Choose a reason.', 'وجہ منتخب کریں۔', 'اختر السبب.')); return }
    setBusy(true); setErr('')
    const { data, error } = await createClient().rpc('cancel_deal', { p_offer_id: offer.id, p_side: side, p_reason: text.slice(0, 300) })
    setBusy(false)
    if (error) { setErr(error.message || L('Could not cancel. Try again.', 'منسوخ نہیں ہو سکی، دوبارہ کوشش کریں۔', 'تعذّر الإلغاء، حاول مرة أخرى.')); return }
    setOpen(false)
    onDone(data || {})
  }

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)}
      className="print:hidden inline-flex items-center min-h-[44px] px-4 rounded-xl text-sm font-bold border border-red-300 text-red-700 bg-white hover:bg-red-50">
      {label}
    </button>
  )

  return (
    <div className="print:hidden rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-3" role="group" aria-label={label}>
      <p className="text-sm font-bold text-[#0B2438]">
        {side === 'buyer'
          ? L('Why are you cancelling? The seller is told not to deliver, and your request reopens so you can choose another offer.', 'آپ کیوں منسوخ کر رہے ہیں؟ بیچنے والے کو سامان نہ بھیجنے کا کہا جائے گا، اور آپ کی درخواست دوبارہ کھل جائے گی تاکہ آپ دوسری آفر منتخب کر سکیں۔', 'لماذا تلغي الصفقة؟ سنُبلغ البائع ألا يسلّم البضاعة، ويُعاد فتح طلبك لتختار عرضاً آخر.')
          : L('Why can’t you supply it? The buyer is told at once and can choose another offer.', 'آپ کیوں فراہم نہیں کر سکتے؟ خریدار کو فوراً بتایا جائے گا اور وہ دوسری آفر منتخب کر سکے گا۔', 'لماذا لا تستطيع التوريد؟ سيصل الخبر إلى المشتري فوراً ليختار عرضاً آخر.')}
      </p>
      <div className="space-y-2">
        {[...reasons, { key: 'other', ar: 'سبب آخر', en: 'Another reason', ur: 'کوئی اور وجہ' }].map(r => (
          <label key={r.key} className={`flex items-center gap-2 min-h-[44px] px-3 rounded-xl border bg-white cursor-pointer text-sm ${key === r.key ? 'border-[#D4A543] ring-1 ring-[#D4A543]' : 'border-gray-200'}`}>
            <input type="radio" name={`cancel-${offer.id}`} value={r.key} checked={key === r.key} onChange={() => setKey(r.key)} className="accent-[#0B2438]" />
            <span>{pick(r)}</span>
          </label>
        ))}
      </div>
      <div>
        <label htmlFor={`cancel-note-${offer.id}`} className="block text-xs font-bold text-gray-600 mb-1">
          {key === 'other' ? L('Write the reason', 'وجہ لکھیں', 'اكتب السبب') : L('A note (optional)', 'نوٹ (اختیاری)', 'ملاحظة (اختياري)')}
        </label>
        <textarea id={`cancel-note-${offer.id}`} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)}
          className="w-full min-h-[60px] rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white" />
      </div>
      {err && <p className="text-sm text-red-700" role="alert">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={submit}
          className="min-h-[44px] px-4 rounded-xl text-sm font-extrabold text-white bg-red-700 disabled:opacity-60">
          {busy ? L('Cancelling…', 'منسوخ ہو رہی ہے…', 'جارٍ الإلغاء…') : side === 'buyer' ? L('Confirm cancelling', 'منسوخی کی تصدیق کریں', 'تأكيد الإلغاء') : L('Confirm I can’t supply', 'تصدیق کریں', 'تأكيد الاعتذار')}
        </button>
        <button type="button" disabled={busy} onClick={() => { setOpen(false); setErr('') }}
          className="min-h-[44px] px-4 rounded-xl text-sm font-bold border border-gray-300 text-gray-700 bg-white">
          {L('Keep the deal', 'ڈیل برقرار رکھیں', 'إبقاء الصفقة')}
        </button>
      </div>
    </div>
  )
}

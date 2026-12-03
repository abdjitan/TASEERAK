// «لماذا اخترت هذا العرض؟» (owner 2026-11-28, migration 299): an optional one-tap question in the
// buyer's confirm dialog before an award. The chosen keys are stored on the request
// (set_award_reasons) right before accept_offer / finalize_rfq_awards, and reach the suppliers who
// were not chosen as the reason in their notice. Never blocks the award: errors are ignored.

type Loc = 'ar' | 'en' | 'ur'
const pick = (l: string, en: string, ur: string, ar: string) => (l === 'en' ? en : l === 'ur' ? ur : ar)

export const AWARD_REASON_KEYS = ['price', 'delivery', 'quality', 'design', 'rating', 'specs', 'other'] as const

/** The chips and their title for askConfirm({ chips, chipsTitle, onChips }). */
// review 2026-11-29 #11: on a pickup request (rfq.delivery_required === false) the 'delivery' key reads «أسرع تجهيز».
// «سبب آخر» (owner 2026-12-03) opens an optional note (rfqs.award_reason_note, 300 chars). It is kept for the
// admin's insight only and never sent to suppliers (free text could carry a name or a phone number).
export function awardReasonChips(locale: Loc | string, opts?: { pickup?: boolean }): { chips: { key: string; label: string }[]; chipsTitle: string; noteKey: string; notePlaceholder: string } {
  const l = String(locale)
  return {
    chipsTitle: pick(l, 'Why did you choose this offer? (optional, helps suppliers improve)', 'آپ نے یہ آفر کیوں منتخب کی؟ (اختیاری، سپلائرز کو بہتر ہونے میں مدد دیتا ہے)', 'لماذا اخترت هذا العرض؟ (اختياري، يساعد الموردين على التحسّن)'),
    chips: [
      { key: 'price', label: pick(l, 'Lowest price', 'سب سے کم قیمت', 'السعر الأقل') },
      { key: 'delivery', label: opts?.pickup ? pick(l, 'Ready soonest', 'سب سے جلد تیار', 'أسرع تجهيز') : pick(l, 'Fastest delivery', 'تیز ترین ڈیلیوری', 'أسرع توصيل') },
      { key: 'quality', label: pick(l, 'Quality or brand', 'معیار یا برانڈ', 'الجودة أو الماركة') },
      { key: 'design', label: pick(l, 'Design', 'ڈیزائن', 'التصميم') },
      { key: 'rating', label: pick(l, 'Supplier rating', 'سپلائر کی ریٹنگ', 'تقييم المورد') },
      { key: 'specs', label: pick(l, 'Matches the specifications', 'تفصیلات سے مطابقت', 'مطابقة المواصفات') },
      { key: 'other', label: pick(l, 'Another reason', 'کوئی اور وجہ', 'سبب آخر') },
    ],
    noteKey: 'other',
    notePlaceholder: pick(l, 'What was the reason? (optional)', 'وجہ کیا تھی؟ (اختیاری)', 'ما السبب؟ (اختياري)'),
  }
}

/** Stores the buyer's reasons on the request; silent on any error (the award goes on). */
export async function saveAwardReasons(supabase: any, rfqId: string, keys: string[], note?: string): Promise<void> {
  const clean = keys.filter(k => (AWARD_REASON_KEYS as readonly string[]).includes(k))
  if (!rfqId || !clean.length) return
  const n = clean.includes('other') ? (note || '').trim().slice(0, 300) : ''
  try { await supabase.rpc('set_award_reasons', { p_rfq_id: rfqId, p_reasons: clean, ...(n ? { p_note: n } : {}) }) } catch { /* optional */ }
}

// حالة الصفقة بعد القبول — مرحلة موحّدة تُعرض للمقاول في قائمة العروض وصفحة التفاصيل.
// المراحل الأربع: 1) قبول العرض · 2) تسليم المورد (أو تجهيز الطلب للاستلام) · 3) استلام المقاول · 4) الدفع.
// المصدر: حقول جدول offers (accepted_at, supplier_delivered_at, received_at, payment_status, payment_confirmed_at, dispute_status).

export type DealStage = {
  step: number // 1..4 (0 عند وجود نزاع)
  key: 'accepted' | 'delivered' | 'received' | 'paid' | 'disputed' | 'advance_due' | 'closed'
  label: string // نص "وين صارت الطلبية"
  short: string // a short badge for lists and cards (UX-054): never «تم التسليم» before the buyer confirms
  emoji: string
  done: boolean // الصفقة مكتملة (مدفوعة وموثّقة)
  tone: string // لون المؤشّر (hex)
  payDue?: string | null // «آجل 30/60»: when the payment is due (ISO), after receipt (round-4 UX-034)
}

// «آجل 30/60 يوماً»: the payment falls due that many days after the buyer confirms receipt (round-4 UX-034).
const NET_DAYS: Record<string, number> = { net30: 30, net60: 60 }
export function payDueAt(offer: any): Date | null {
  const d = NET_DAYS[offer?.payment_terms]
  return d && offer?.received_at ? new Date(new Date(offer.received_at).getTime() + d * 86400000) : null
}
/** Credit terms: paying becomes the buyer's step only in the last 3 days before it is due. */
export function payDueSoon(offer: any, now: number = Date.now()): boolean {
  const due = payDueAt(offer)
  return !due || now >= due.getTime() - 3 * 86400000
}

// ── The expected delivery day (round-6 UX-001): ONE rule for the date and for the «late» check, on
// every screen. The offer's delivery_days are WORKING days counted in Riyadh from the day the offer was
// chosen, Fridays skipped. The supplier is late only once that whole Riyadh day has passed.
const riyadhYmd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }) // YYYY-MM-DD
const riyadhIsFriday = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Riyadh' }) === 'Fri'
export function expectedDeliveryDate(offer: any): Date | null {
  const n = Math.floor(Number(offer?.delivery_days) || 0)
  if (!(n > 0) || !offer?.accepted_at) return null
  const d = new Date(offer.accepted_at)
  if (isNaN(d.getTime())) return null
  let left = n
  while (left > 0) {
    d.setTime(d.getTime() + 86400000)
    if (!riyadhIsFriday(d)) left--
  }
  return d
}
/** The expected day is still to come or is today (Riyadh calendar). */
export function deliveryDueAhead(offer: any, now: number = Date.now()): boolean {
  const due = expectedDeliveryDate(offer)
  return !!due && riyadhYmd(new Date(now)) <= riyadhYmd(due)
}
/** The supplier is past the expected day and nothing was delivered or received, on a live deal. */
export function deliveryLate(offer: any, now: number = Date.now()): boolean {
  const due = expectedDeliveryDate(offer)
  if (!due || offer?.deal_closed_at || offer?.supplier_delivered_at || offer?.received_at) return false
  return riyadhYmd(new Date(now)) > riyadhYmd(due)
}
/** Whether the expected day is today in Riyadh. */
export function deliveryDueToday(offer: any, now: number = Date.now()): boolean {
  const due = expectedDeliveryDate(offer)
  return !!due && riyadhYmd(new Date(now)) === riyadhYmd(due)
}

export const DEAL_STEPS =['قبول', 'تسليم', 'استلام', 'دفع'] as const

// Labels per viewer and language. The supplier reads its own next step (persona review 2026-10-17:
// «بانتظار تأكيد استلامك» is the buyer's sentence and confused the seller).
type Who = 'buyer' | 'supplier'
const LABELS: Record<string, { buyer: [string, string, string]; supplier: [string, string, string] }> = {
  disputed: { buyer: ['بلاغ عن مشكلة — قيد المعالجة', 'Problem reported — being handled', 'مسئلہ رپورٹ ہوا — زیرِ کارروائی'], supplier: ['بلاغ عن مشكلة — قيد المعالجة', 'Problem reported — being handled', 'مسئلہ رپورٹ ہوا — زیرِ کارروائی'] },
  done: { buyer: ['تمّت الصفقة — مدفوعة وموثّقة', 'Deal complete — paid and confirmed', 'ڈیل مکمل — ادائیگی ہو گئی'], supplier: ['تمّت الصفقة — مدفوعة وموثّقة', 'Deal complete — paid and confirmed', 'ڈیل مکمل — ادائیگی ہو گئی'] },
  paid_pending: { buyer: ['دُفعت — بانتظار تأكيد المورد لاستلام الدفعة', 'Paid — waiting for the supplier to confirm', 'ادائیگی ہو گئی — سپلائر کی تصدیق کا انتظار'], supplier: ['دفع المشتري — أكّد استلامك للمبلغ', 'The buyer paid — confirm you received it', 'خریدار نے ادائیگی کر دی — رقم ملنے کی تصدیق کریں'] },
  received: { buyer: ['تمّ الاستلام — بانتظار الدفع', 'Received — waiting for payment', 'وصول ہو گیا — ادائیگی کا انتظار'], supplier: ['استلم المشتري البضاعة — بانتظار الدفع', 'The buyer received the goods — waiting for payment', 'خریدار کو سامان مل گیا — ادائیگی کا انتظار'] },
  delivered: { buyer: ['أكّد المورد التسليم — بانتظار تأكيد استلامك', 'The supplier delivered — confirm you received it', 'سپلائر نے ڈیلیور کر دیا — وصولی کی تصدیق کریں'], supplier: ['سلّمتَ البضاعة — بانتظار تأكيد المشتري', 'You delivered — waiting for the buyer to confirm', 'آپ نے ڈیلیور کر دیا — خریدار کی تصدیق کا انتظار'] },
  accepted: { buyer: ['تمّ اختيار العرض — بانتظار تسليم المورد', 'Offer chosen — waiting for delivery', 'آفر منتخب ہو گئی — ڈیلیوری کا انتظار'], supplier: ['اختارك المشتري: ارفع الفاتورة، ثم سلّم البضاعة', 'The buyer chose you: upload the invoice, then deliver the goods', 'خریدار نے آپ کو منتخب کیا: انوائس اپ لوڈ کریں، پھر سامان دیں'] },
  advance_due: { buyer: ['بانتظار دفعتك المقدّمة، ثم يسلّم المورد', 'Waiting for your advance payment, then the supplier delivers', 'آپ کی پیشگی ادائیگی کا انتظار، پھر سپلائر سامان دے گا'], supplier: ['بانتظار دفعة المشتري المقدّمة، ثم تسلّم البضاعة', 'Waiting for the buyer’s advance payment, then you deliver', 'خریدار کی پیشگی ادائیگی کا انتظار، پھر آپ سامان دیں'] },
  closed: { buyer: ['أُلغيت الصفقة', 'Deal cancelled', 'ڈیل منسوخ'], supplier: ['أُلغيت الصفقة', 'Deal cancelled', 'ڈیل منسوخ'] },
}
// review 2026-11-29 #11: a pickup request (rfq.delivery_required === false) has no delivery: the supplier gets the
// order ready and the buyer collects it, the same words as the deal steps (DealProtection).
const LABELS_PICKUP: Record<string, { buyer: [string, string, string]; supplier: [string, string, string] }> = {
  delivered: { buyer: ['جهّز المورد الطلب — استلمه وأكّد الاستلام', 'The supplier has the order ready — collect it and confirm', 'سپلائر نے آرڈر تیار کر دیا — وصول کریں اور تصدیق کریں'], supplier: ['جهّزتَ الطلب للاستلام — بانتظار استلام المشتري وتأكيده', 'The order is ready for pickup — waiting for the buyer to collect and confirm', 'آپ نے آرڈر تیار کر دیا — خریدار کے وصول کرنے اور تصدیق کا انتظار'] },
  accepted: { buyer: ['تمّ اختيار العرض — بانتظار تجهيز المورد للطلب', 'Offer chosen — waiting for the supplier to get the order ready', 'آفر منتخب ہو گئی — سپلائر کے آرڈر تیار کرنے کا انتظار'], supplier: ['اختارك المشتري: ارفع الفاتورة، ثم جهّز الطلب للاستلام', 'The buyer chose you: upload the invoice, then get the order ready for pickup', 'خریدار نے آپ کو منتخب کیا: انوائس اپ لوڈ کریں، پھر آرڈر وصولی کے لیے تیار کریں'] },
  advance_due: { buyer: ['بانتظار دفعتك المقدّمة، ثم يجهّز المورد الطلب', 'Waiting for your advance payment, then the supplier gets the order ready', 'آپ کی پیشگی ادائیگی کا انتظار، پھر سپلائر آرڈر تیار کرے گا'], supplier: ['بانتظار دفعة المشتري المقدّمة، ثم تجهّز الطلب للاستلام', 'Waiting for the buyer’s advance payment, then you get the order ready', 'خریدار کی پیشگی ادائیگی کا انتظار، پھر آپ آرڈر تیار کریں'] },
}
const SHORT_PICKUP: Record<string, { buyer: [string, string, string]; supplier: [string, string, string] }> = {
  delivered: { buyer: ['استلم الطلب وأكّد', 'Collect and confirm', 'وصول کریں اور تصدیق کریں'], supplier: ['بانتظار استلام المشتري', 'Waiting for the buyer to collect', 'خریدار کے وصول کرنے کا انتظار'] },
  accepted: { buyer: ['بانتظار تجهيز المورد', 'Waiting for the order to be ready', 'آرڈر تیار ہونے کا انتظار'], supplier: ['جهّز الطلب للاستلام', 'Get the order ready', 'آرڈر تیار کریں'] },
}
/** A pickup deal: the caller's flag, or rfq.delivery_required === false when the offer row carries it (joined rfq). */
export function isPickupDeal(offer: any): boolean {
  return offer?.pickup === true || offer?.delivery_required === false || offer?.rfq?.delivery_required === false || offer?.rfqs?.delivery_required === false
}
let PICK_CTX = false // set for the duration of one dealStage call
function lbl(k: string, who: Who, locale: string) { const t = (PICK_CTX && LABELS_PICKUP[k]) ? LABELS_PICKUP[k][who] : LABELS[k][who]; return locale === 'en' ? t[1] : locale === 'ur' ? t[2] : t[0] }

// The supplier already uploaded its invoice and has not delivered yet (UX-033): the next step is delivery.
const SUPPLIER_INVOICED: [string, string, string] = ['رفعتَ الفاتورة — أكّد التسليم عند إيصال البضاعة', 'You uploaded the invoice — confirm delivery when the goods arrive', 'آپ نے انوائس اپ لوڈ کر دی — سامان پہنچانے پر ڈیلیوری کی تصدیق کریں']
const SUPPLIER_INVOICED_PICKUP: [string, string, string] = ['رفعتَ الفاتورة — أكّد عندما يصبح الطلب جاهزاً للاستلام', 'You uploaded the invoice — confirm when the order is ready for pickup', 'آپ نے انوائس اپ لوڈ کر دی — آرڈر وصولی کے لیے تیار ہونے پر تصدیق کریں']

// Short badges per stage (UX-054), the same words on the web and in the app.
const SHORT: Record<string, { buyer: [string, string, string]; supplier: [string, string, string] }> = {
  disputed: { buyer: ['بلاغ قيد المعالجة', 'Problem being handled', 'مسئلہ زیرِ کارروائی'], supplier: ['بلاغ قيد المعالجة', 'Problem being handled', 'مسئلہ زیرِ کارروائی'] },
  done: { buyer: ['اكتملت الصفقة', 'Deal complete', 'ڈیل مکمل'], supplier: ['اكتملت الصفقة', 'Deal complete', 'ڈیل مکمل'] },
  paid_pending: { buyer: ['دُفع، بانتظار تأكيد المورد', 'Paid, waiting for the supplier', 'ادائیگی ہو گئی، سپلائر کا انتظار'], supplier: ['أكّد استلام المبلغ', 'Confirm the payment', 'رقم ملنے کی تصدیق کریں'] },
  received: { buyer: ['ادفع للمورد', 'Pay the supplier', 'سپلائر کو ادائیگی کریں'], supplier: ['بانتظار الدفع', 'Waiting for payment', 'ادائیگی کا انتظار'] },
  delivered: { buyer: ['أكّد الاستلام', 'Confirm receipt', 'وصولی کی تصدیق کریں'], supplier: ['بانتظار تأكيد المشتري', 'Waiting for the buyer', 'خریدار کی تصدیق کا انتظار'] },
  accepted: { buyer: ['بانتظار تسليم المورد', 'Waiting for delivery', 'ڈیلیوری کا انتظار'], supplier: ['سلّم البضاعة', 'Deliver the goods', 'سامان پہنچائیں'] },
  advance_due: { buyer: ['ادفع الدفعة المقدّمة', 'Pay the advance', 'پیشگی ادائیگی کریں'], supplier: ['بانتظار الدفعة المقدّمة', 'Waiting for the advance', 'پیشگی ادائیگی کا انتظار'] },
  closed: { buyer: ['أُلغيت الصفقة', 'Deal cancelled', 'ڈیل منسوخ'], supplier: ['أُلغيت الصفقة', 'Deal cancelled', 'ڈیل منسوخ'] },
}
function sh(k: string, who: Who, locale: string) { const t = (PICK_CTX && SHORT_PICKUP[k]) ? SHORT_PICKUP[k][who] : SHORT[k][who]; return locale === 'en' ? t[1] : locale === 'ur' ? t[2] : t[0] }
const pick = (t: [string, string, string], locale: string) => (locale === 'en' ? t[1] : locale === 'ur' ? t[2] : t[0])

export function dealStage(offer: any, who: Who = 'buyer', locale: string = 'ar', opts?: { pickup?: boolean }): DealStage {
  const prev = PICK_CTX
  PICK_CTX = opts?.pickup ?? isPickupDeal(offer)
  try { return stageOf(offer, who, locale) } finally { PICK_CTX = prev }
}

function stageOf(offer: any, who: Who, locale: string): DealStage {
  // closed by an admin decision (round-4 UX-088; needs offers.deal_closed_at from the server)
  if (offer?.deal_closed_at)
    return { step: 0, key: 'closed', label: lbl('closed', who, locale), short: sh('closed', who, locale), emoji: 'ℹ', done: false, tone: '#6B7280' }
  if (offer?.dispute_status === 'open')
    return { step: 0, key: 'disputed', label: lbl('disputed', who, locale), short: sh('disputed', who, locale), emoji: '⚠', done: false, tone: '#B42318' }

  const paid = offer?.payment_status === 'paid'

  if (paid && offer?.payment_confirmed_at && offer?.supplier_delivered_at && offer?.received_at)
    return { step: 4, key: 'paid', label: lbl('done', who, locale), short: sh('done', who, locale), emoji: '✅', done: true, tone: '#0F6E56' }

  if (offer?.received_at) {
    if (paid)
      return { step: 4, key: 'paid', label: lbl('paid_pending', who, locale), short: sh('paid_pending', who, locale), emoji: '💵', done: false, tone: '#0F6E56' }
    const due = payDueAt(offer)
    if (due) {
      // «آجل»: the label names the due date instead of asking for payment at once (round-4 UX-034)
      const dt = due.toLocaleDateString(locale === 'en' ? 'en-GB' : locale === 'ur' ? 'ur-PK-u-nu-latn' : 'ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' })
      // past the agreed date (round-5 UX-180): «تأخّر الدفع», for both sides
      if (Date.now() > due.getTime()) {
        const late = who === 'supplier'
          ? pick([`تأخّر الدفع — كان مستحقاً في ${dt}`, `Payment late — it was due on ${dt}`, `ادائیگی میں تاخیر — آخری تاریخ ${dt} تھی`], locale)
          : pick([`تأخّر الدفع — كان مستحقاً في ${dt}`, `Payment late — it was due on ${dt}`, `ادائیگی میں تاخیر — آخری تاریخ ${dt} تھی`], locale)
        return { step: 3, key: 'received', label: late, short: pick(['تأخّر الدفع', 'Payment late', 'ادائیگی میں تاخیر'], locale), emoji: '⏰', done: false, tone: '#9D7425', payDue: due.toISOString() }
      }
      const label = pick([`تمّ الاستلام — الدفع مستحق في ${dt}`, `Received — payment due on ${dt}`, `وصول ہو گیا — ادائیگی کی تاریخ ${dt}`], locale)
      const short = payDueSoon(offer) ? sh('received', who, locale) : pick([`الدفع مستحق في ${dt}`, `Payment due ${dt}`, `ادائیگی ${dt}`], locale)
      return { step: 3, key: 'received', label, short, emoji: '📥', done: false, tone: '#0B2438', payDue: due.toISOString() }
    }
    return { step: 3, key: 'received', label: lbl('received', who, locale), short: sh('received', who, locale), emoji: '📥', done: false, tone: '#0B2438' }
  }

  // «دفع مقدّم»: the buyer pays before the supplier delivers (round-4 UX-034)
  if (offer?.payment_terms === 'advance' && !paid && !offer?.supplier_delivered_at)
    return { step: 1, key: 'advance_due', label: lbl('advance_due', who, locale), short: sh('advance_due', who, locale), emoji: '💵', done: false, tone: '#D4A543' }

  if (offer?.supplier_delivered_at)
    return { step: 2, key: 'delivered', label: lbl('delivered', who, locale), short: sh('delivered', who, locale), emoji: '📦', done: false, tone: '#D4A543' }

  // the supplier uploaded its invoice already: its next step is delivery (UX-033; same key and step)
  const label = who === 'supplier' && (offer?.supplier_invoice_url || offer?.invoice_url) ? pick(PICK_CTX ? SUPPLIER_INVOICED_PICKUP : SUPPLIER_INVOICED, locale) : lbl('accepted', who, locale)
  return { step: 1, key: 'accepted', label, short: sh('accepted', who, locale), emoji: '🚚', done: false, tone: '#D4A543' }
}

/** What the buyer has to do at this stage, as a chip (null = waiting on the supplier) (UX-055). */
export function buyerTodo(st: DealStage | string, locale: string = 'ar'): string | null {
  const key = typeof st === 'string' ? st : st.key
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  if (key === 'delivered') return L('Your turn: confirm receipt', 'آپ کی باری: وصولی کی تصدیق کریں', 'مطلوب منك: تأكيد الاستلام')
  if (key === 'advance_due') return L('Your turn: the advance payment', 'آپ کی باری: پیشگی ادائیگی', 'مطلوب منك: الدفعة المقدّمة')
  // credit terms: the payment is the buyer's step only in the last 3 days before it is due (round-4 UX-034)
  if (key === 'received' && typeof st !== 'string' && st.payDue && Date.now() < new Date(st.payDue).getTime() - 3 * 86400000) return null
  if (key === 'received') return L('Your turn: pay the supplier and record it', 'آپ کی باری: سپلائر کو ادائیگی کریں اور درج کریں', 'مطلوب منك: الدفع للمورد وتسجيله')
  return null
}

/** The button text for the buyer's next action on a deal (UX-055): «أكّد الاستلام», «سجّل الدفع» or «تابع الصفقة». */
export function buyerActionLabel(st: DealStage | string, locale: string = 'ar'): string {
  const key = typeof st === 'string' ? st : st.key
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  if (key === 'delivered') return L('Confirm receipt', 'وصولی کی تصدیق کریں', 'أكّد الاستلام')
  if (key === 'received' && typeof st !== 'string' && st.payDue && Date.now() < new Date(st.payDue).getTime() - 3 * 86400000) return L('Follow the deal', 'ڈیل دیکھیں', 'تابع الصفقة')
  if (key === 'received' || key === 'advance_due') return L('Record the payment', 'ادائیگی درج کریں', 'سجّل الدفع')
  return L('Follow the deal', 'ڈیل دیکھیں', 'تابع الصفقة')
}

// One name per request status for the buyer, on every list and page (UX-048).
//   open        → «يستقبل العروض»
//   open, past the deadline → «انتهت المهلة — اختر عرضاً» (or «… — مدّد المهلة» with no offers yet)
//   chosen      → «الصفقة جارية» until every deal is paid and confirmed → «اكتملت الصفقة»
//   cancelled   → «ملغى»; ended with nothing chosen → «انتهى دون اختيار»
export type RfqStatusKey = 'open' | 'expired_choose' | 'expired_empty' | 'deal_ongoing' | 'deal_done' | 'cancelled' | 'ended'
export function rfqStatusLabel(
  rfq: any,
  opts: { dealStarted?: boolean; dealComplete?: boolean; hasOffers?: boolean; expired?: boolean },
  locale: string = 'ar',
): { key: RfqStatusKey; label: string } {
  const T = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  if (opts.dealComplete) return { key: 'deal_done', label: T('Deal complete', 'ڈیل مکمل', 'اكتملت الصفقة') }
  if (opts.dealStarted) return { key: 'deal_ongoing', label: T('Deal in progress', 'ڈیل جاری ہے', 'الصفقة جارية') }
  if (rfq?.status === 'cancelled') return { key: 'cancelled', label: T('Cancelled', 'منسوخ', 'ملغى') }
  if (rfq?.status === 'open') {
    if (!opts.expired) return { key: 'open', label: T('Receiving offers', 'آفرز آ رہی ہیں', 'يستقبل العروض') }
    return opts.hasOffers
      ? { key: 'expired_choose', label: T('Offer window ended — choose an offer', 'آفرز کی مہلت ختم — آفر منتخب کریں', 'انتهت مهلة العروض — اختر عرضاً') }
      : { key: 'expired_empty', label: T('Offer window ended — extend it', 'آفرز کی مہلت ختم — مہلت بڑھائیں', 'انتهت مهلة العروض — مدّدها') }
  }
  return { key: 'ended', label: T('Ended without a choice', 'انتخاب کے بغیر ختم', 'انتهى دون اختيار') }
}

// ── round-8 UX-090: one wording for a supplier's delivery time, on every screen:
// «خلال 3 أيام عمل (دون الجمعة)» (within = true, the default) or «3 أيام عمل (دون الجمعة)».
export function deliveryDaysText(days: any, locale: string = 'ar', within: boolean = true): string {
  const n = Math.floor(Number(days) || 0)
  if (locale === 'en') return `${within ? 'Within ' : ''}${n} working day${n === 1 ? '' : 's'} (Friday not counted)`
  if (locale === 'ur') return `${n} کاروباری ${n === 1 ? 'دن' : 'دنوں'}${within ? ' میں' : ''} (جمعہ کے علاوہ)`
  const r = n >= 100 ? n % 100 : n
  const ar = n === 1 ? 'يوم عمل واحد' : n === 2 ? (within ? 'يومَي عمل' : 'يوما عمل') : r >= 3 && r <= 10 ? `${n} أيام عمل` : `${n} يوم عمل`
  return `${within ? 'خلال ' : ''}${ar} (دون الجمعة)`
}

// ── round-8 UX-030: a deal waiting on the seller (owner), the same rule on the web and in the app:
// deliver it (accepted), confirm a payment the buyer recorded (paid, not confirmed), or answer a problem
// the BUYER reported (open dispute not opened by the seller). A closed deal never needs anyone.
export function supplierDealNeedsMe(d: any): boolean {
  if (!d || d.deal_closed_at) return false
  if (d.dispute_status === 'open') return !!d.dispute_by && d.dispute_by !== d.supplier_id
  if (d.payment_status === 'paid' && !d.payment_confirmed_at) return true
  const st = dealStage(d)
  return st.key === 'accepted' || (st.key === 'paid' && !st.done)
}
/** An open problem the buyer reported on this deal (shown first, with a red-outlined chip). */
export const buyerDisputeOpen = (d: any): boolean =>
  d?.dispute_status === 'open' && !d?.deal_closed_at && !!d?.dispute_by && d.dispute_by !== d.supplier_id
/** The chip for a buyer's open report: «بلاغ من المشتري — ردّ عليه». */
export function buyerDisputeChip(locale: string = 'ar'): string {
  return pick(['بلاغ من المشتري — ردّ عليه', 'Buyer reported a problem — reply', 'خریدار کی شکایت — جواب دیں'], locale)
}

// ── round-8 UX-032: the stage in the third person for a company team member (the account owner invoices,
// delivers and confirms payment), one wording on the web and in the app.
export function memberDealLabel(d: any, locale: string = 'ar', opts?: { pickup?: boolean }): string {
  const pk = opts?.pickup ?? isPickupDeal(d)
  const st = dealStage(d, 'supplier', locale, { pickup: pk })
  if (st.key === 'disputed' || st.key === 'closed' || st.done) return st.label
  if (st.key === 'advance_due' && pk) return pick(['بانتظار دفعة المشتري المقدّمة، ثم يجهّز صاحب الحساب الطلب للاستلام', 'Waiting for the buyer’s advance payment, then the account owner gets the order ready', 'خریدار کی پیشگی ادائیگی کا انتظار، پھر اکاؤنٹ کا مالک آرڈر تیار کرے گا'], locale)
  if (st.key === 'advance_due') return pick(['بانتظار دفعة المشتري المقدّمة، ثم يسلّم صاحب الحساب البضاعة', 'Waiting for the buyer’s advance payment, then the account owner delivers', 'خریدار کی پیشگی ادائیگی کا انتظار، پھر اکاؤنٹ کا مالک سامان دے گا'], locale)
  if (st.key === 'paid') return pick(['دفع المشتري، وبانتظار تأكيد صاحب الحساب لاستلام المبلغ', 'The buyer paid; waiting for the account owner to confirm the payment', 'خریدار نے ادائیگی کر دی؛ اکاؤنٹ کے مالک کی تصدیق کا انتظار'], locale)
  if (st.key === 'received') return pick(['استلم المشتري البضاعة، وبانتظار الدفع', 'The buyer received the goods; waiting for payment', 'خریدار کو سامان مل گیا؛ ادائیگی کا انتظار'], locale)
  if (st.key === 'delivered' && pk) return pick(['جهّز صاحب الحساب الطلب للاستلام، وبانتظار استلام المشتري وتأكيده', 'The account owner has the order ready for pickup; waiting for the buyer to collect and confirm', 'اکاؤنٹ کے مالک نے آرڈر وصولی کے لیے تیار کر دیا؛ خریدار کے وصول کرنے اور تصدیق کا انتظار'], locale)
  if (st.key === 'delivered') return pick(['أكّد صاحب الحساب التسليم، وبانتظار تأكيد المشتري', 'The account owner confirmed delivery; waiting for the buyer to confirm', 'اکاؤنٹ کے مالک نے ڈیلیوری کی تصدیق کر دی؛ خریدار کی تصدیق کا انتظار'], locale)
  if (deliveryLate(d) && pk) return pick(['تجاوز موعد تجهيز الطلب المتّفق عليه، ويتابعه صاحب الحساب.', 'The agreed ready date has passed; the account owner is following it up.', 'طے شدہ تیاری کی تاریخ گزر گئی، اکاؤنٹ کا مالک اسے دیکھ رہا ہے۔'], locale)
  if (deliveryLate(d)) return pick(['تجاوز موعد التوصيل المتّفق عليه، ويتابعه صاحب الحساب.', 'The agreed delivery date has passed; the account owner is following it up.', 'طے شدہ ڈیلیوری کی تاریخ گزر گئی، اکاؤنٹ کا مالک اسے دیکھ رہا ہے۔'], locale)
  return (d?.invoice_url || d?.supplier_invoice_url)
    ? (pk
      ? pick(['رفع صاحب الحساب الفاتورة، وبانتظار تجهيز الطلب للاستلام', 'The account owner uploaded the invoice; waiting for the order to be ready for pickup', 'اکاؤنٹ کے مالک نے انوائس اپ لوڈ کر دی؛ آرڈر کی تیاری کا انتظار'], locale)
      : pick(['رفع صاحب الحساب الفاتورة، وبانتظار التسليم', 'The account owner uploaded the invoice; waiting for delivery', 'اکاؤنٹ کے مالک نے انوائس اپ لوڈ کر دی؛ ڈیلیوری کا انتظار'], locale))
    : pick(['اختار المشتري الشركة، وبانتظار رفع صاحب الحساب للفاتورة', 'The buyer chose the company; waiting for the account owner to upload the invoice', 'خریدار نے کمپنی کو منتخب کیا؛ اکاؤنٹ کے مالک کی انوائس کا انتظار'], locale)
}
/** The one sentence a team member reads above the deals (UX-032). */
export function memberDealsNote(locale: string = 'ar'): string {
  return pick(['الصفقات بعد الترسية يديرها صاحب الحساب (الفاتورة والتسليم والدفع والتقييم)، ويمكنك متابعة مراحلها هنا.', 'After an award, deals are run by the account owner (invoice, delivery, payment and rating); you can follow their stages here.', 'ایوارڈ کے بعد ڈیلز اکاؤنٹ کا مالک چلاتا ہے (انوائس، ڈیلیوری، ادائیگی اور ریٹنگ)، آپ یہاں ان کے مراحل دیکھ سکتے ہیں۔'], locale)
}

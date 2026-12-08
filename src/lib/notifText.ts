// Notification texts in the reader's language (round-4 UX-021).
//
// The database writes every notification in Arabic (title + body) and, more and more, the
// notice's `kind` and its parameters in `data`. This file rebuilds the title and the body in
// ar / en / ur from `type` + `data.kind` + those parameters, so an Urdu-reading shop worker
// reads his notices in Urdu without the machine translation (AutoTr) and its «(ترجمہ)» tag.
//
// Rules:
// - Every parameter is read defensively. If a template needs a key that is missing, that part
//   (title or body) returns null and the caller shows the stored Arabic text (then AutoTr).
// - A title that needs no parameter is templated for old notices too (only the kind/type).
// - Arabic readers keep the stored text when there is one: it is what the server wrote (and
//   what WhatsApp sent); the Arabic template only fills in when the stored text is empty.
// - Self-contained on purpose (no imports): the mobile app mirrors this file as is.
//
// Parameters the server may put in `data` (all optional):
//   rfq_ref      request number (rfqs.ref_no)               item_name   first material (clean Arabic name)
//   item_count   number of materials in the request          rfq_label   ready label (fallback, Arabic)
//   amount       SAR amount shown to the reader (already VAT-adjusted for him)
//   vat          'incl' | 'excl' | 'final'  basis of `amount` (final = seller not VAT-registered)          until       ISO timestamp (deadline / validity)
//   city         request city (Arabic)                       offer_count offers received (rfq_deadline)
//   min_amount   cheapest full offer (rfq_deadline; key present with null = no full offer)
//   covered      materials an offer covers (also priced_count)  won / priced  materials won of those priced
//   note         the buyer's note (reduction request)        by          'buyer' | 'supplier' (dispute, payment_confirmed)
//   sender_name  who sent a message / question               source_invoice  true = agent's source-shop invoice
//   only_new     true = materials added to a request the supplier already had (new_rfq)
//   resolution   the recorded outcome (dispute_resolved)     material_name  suggested material (material_rejected)
//   reason       why (deal_closed, material_rejected)        until        also the suspension end (account_banned)
//   rank / of    lost offer's rank among comparable offers   gap_band     '0-5'|'5-10'|'10-20'|'20+' % above the chosen
//   reasons      buyer's award reasons (lost)                cheaper      true = the lost offer was cheaper
//   status / to  seller_kind: 'approved'|'rejected'|'set' / 'independent'|'company'; note = the admin's note (Arabic)

export type NotifLocale = 'ar' | 'en' | 'ur'
export type NotifLike = { type?: string | null; title?: string | null; body?: string | null; data?: any }
type Tri = { ar: string; en: string; ur: string }

const loc = (l: string): NotifLocale => (l === 'en' || l === 'ur' ? l : 'ar')

// ── small formatters (copies of the app helpers, kept here so the file has no imports) ──
function arCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one
  if (n === 2) return two
  const r = n >= 100 ? n % 100 : n
  return r >= 3 && r <= 10 ? `${n} ${few}` : `${n} ${many}`
}
const num = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const str = (v: any): string | null => {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s ? s : null
}

function money(v: number, l: NotifLocale): string {
  const n = Math.round(v).toLocaleString('en-US')
  return l === 'en' ? `${n} SAR` : l === 'ur' ? `${n} ریال` : `${n} ر.س`
}
// Owner 2026-11-23: a buyer never sees an amount before VAT. An older notice that carried a before-VAT
// amount (vat = 'excl', a VAT-registered seller) is shown with the 15% added, as «شامل الضريبة».
// A seller who is not VAT-registered (vat = 'final') shows «سعر نهائي» (round-6 UX-071).
function vatTag(d: any, l: NotifLocale): string {
  const v = str(d?.vat)
  if (v === 'incl' || v === 'excl') return l === 'en' ? ' (incl. VAT)' : l === 'ur' ? ' (VAT سمیت)' : ' (شامل الضريبة)'
  if (v === 'final') return l === 'en' ? ' (final price)' : l === 'ur' ? ' (حتمی قیمت)' : ' (سعر نهائي)'
  return ''
}
const buyerAmount = (v: number | null, d: any): number | null => (v !== null && str(d?.vat) === 'excl' ? v * 1.15 : v)
function when(v: any, l: NotifLocale): string | null {
  const s = str(v)
  if (!s) return null
  const t = new Date(s)
  if (isNaN(t.getTime())) return null
  const intl = l === 'en' ? 'en-GB' : l === 'ur' ? 'ur-PK-u-nu-latn' : 'ar-SA-u-ca-gregory-nu-latn'
  try {
    return t.toLocaleString(intl, { timeZone: 'Asia/Riyadh', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
  } catch {
    return null
  }
}
function materials(n: number, l: NotifLocale): string {
  if (l === 'en') return `${n} material${n === 1 ? '' : 's'}`
  if (l === 'ur') return `${n} اشیاء`
  return arCount(n, 'مادة واحدة', 'مادتان', 'مواد', 'مادة')
}
function offersCount(n: number, l: NotifLocale): string {
  if (l === 'en') return n === 1 ? 'one offer' : `${n} offers`
  if (l === 'ur') return n === 1 ? 'ایک آفر' : `${n} آفرز`
  return arCount(n, 'عرض واحد', 'عرضان', 'عروض', 'عرضاً')
}

/**
 * The request's name in the reader's language: «طلب رقم 123 · بلاط ومادتان أخريان» /
 * "Request #123 · بلاط + 2 more". Falls back to a ready Arabic `rfq_label`, else null.
 */
export function notifRfqLabel(d: any, locale: string): string | null {
  const l = loc(locale)
  const ref = str(d?.rfq_ref ?? d?.ref_no)
  const name = str(d?.item_name ?? d?.product_name)
  const count = num(d?.item_count)
  if (ref) {
    const more = count !== null && count > 1 ? count - 1 : 0
    let tail = ''
    if (name) {
      if (l === 'en') tail = ` · ${name}${more ? ` + ${more} more` : ''}`
      else if (l === 'ur') tail = ` · ${name}${more ? ` اور ${more} مزید` : ''}`
      else tail = ` · ${name}${more ? ' ' + arCount(more, 'ومادة أخرى', 'ومادتان أخريان', 'مواد أخرى', 'مادة أخرى').replace(/^(\d+)/, 'و$1') : ''}`
    }
    return (l === 'en' ? `Request #${ref}` : l === 'ur' ? `درخواست نمبر ${ref}` : `طلب رقم ${ref}`) + tail
  }
  return str(d?.rfq_label)
}

const q = (s: string, l: NotifLocale) => (l === 'en' ? `“${s}”` : `«${s}»`)

// ── a lost offer (migration 299): rank, price band and the buyer's optional reasons ──
// The supplier learns his rank among the comparable offers and how far his price was from the chosen
// one (a band), never who won or the winner's price.
export const LOSS_REASON_KEYS = ['price', 'delivery', 'quality', 'design', 'rating', 'specs', 'other'] as const
const LOSS_REASONS: Record<string, Tri> = {
  price: { ar: 'السعر الأقل', en: 'lower price', ur: 'کم قیمت' },
  delivery: { ar: 'سرعة التوصيل', en: 'faster delivery', ur: 'تیز ڈیلیوری' },
  quality: { ar: 'الجودة أو الماركة', en: 'quality or brand', ur: 'معیار یا برانڈ' },
  design: { ar: 'التصميم', en: 'design', ur: 'ڈیزائن' },
  rating: { ar: 'تقييم المورد', en: 'supplier rating', ur: 'سپلائر کی ریٹنگ' },
  specs: { ar: 'مطابقة المواصفات', en: 'matching the specifications', ur: 'تفصیلات سے مطابقت' },
  other: { ar: 'سبب آخر', en: 'another reason', ur: 'کوئی اور وجہ' },
  price_higher: { ar: 'سعر أعلى من المختار', en: 'price above the chosen one', ur: 'منتخب سے زیادہ قیمت' },
}
export function lossReasonLabel(key: string, locale: string): string {
  const t = LOSS_REASONS[key]
  return t ? t[loc(locale)] : key
}
const AR_ORD = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر']
function ordinal(n: number, l: NotifLocale): string {
  if (l === 'ar') return AR_ORD[n] || `رقم ${n}`
  if (l === 'ur') return `${n}`
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'
  return `${n}${s}`
}
function bandText(band: string, l: NotifLocale): string | null {
  if (band === '20+') return { ar: 'بأكثر من 20%', en: 'by more than 20%', ur: '20% سے زیادہ' }[l]
  const m = /^(\d+)-(\d+)$/.exec(band)
  if (!m) return null
  return { ar: `بنسبة ${m[1]}–${m[2]}%`, en: `by ${m[1]}–${m[2]}%`, ur: `${m[1]}–${m[2]}% تک` }[l]
}
/**
 * The texts of a lost offer from its params (data of a 'lost' notice, or the offer's loss_* columns:
 * rank/of/gap_band/reasons/cheaper or loss_rank/loss_of/loss_gap_band/loss_reasons/loss_cheaper).
 * rankLine: «كان ترتيب عرضك الثاني من 5» (null when unknown); reasonLine: why (null when unknown);
 * tip: a short hint for next time (null when none); priceHigher: the chosen offer was cheaper.
 */
export function lossSummary(d: any, locale: string): { rankLine: string | null; reasonLine: string | null; tip: string | null; priceHigher: boolean } {
  const l = loc(locale)
  const pick = (t: Tri) => t[l]
  const rank = num(d?.rank ?? d?.loss_rank), of = num(d?.of ?? d?.loss_of)
  const band = str(d?.gap_band ?? d?.loss_gap_band)
  const rawCheaper = d?.cheaper ?? d?.loss_cheaper
  const cheaper = rawCheaper === true || rawCheaper === 'true' ? true : rawCheaper === false || rawCheaper === 'false' ? false : null
  const rawReasons = d?.reasons ?? d?.loss_reasons
  const reasons = (Array.isArray(rawReasons) ? rawReasons : []).map((x: any) => String(x)).filter((x: string) => x !== 'other' && LOSS_REASONS[x])
  const rankLine = rank !== null && of !== null && rank >= 1 && of >= rank
    ? pick({ ar: `كان ترتيب عرضك ${ordinal(rank, 'ar')} من ${of}`, en: `Your offer ranked ${ordinal(rank, 'en')} of ${of}`, ur: `آپ کی آفر ${of} میں سے ${rank} نمبر پر تھی` })
    : null
  const bt = band ? bandText(band, l) : null
  const priceLine = bt ? pick({ ar: `سعرك أعلى من العرض المختار ${bt}.`, en: `Your price was higher than the chosen offer ${bt}.`, ur: `آپ کی قیمت منتخب آفر سے ${bt} زیادہ تھی۔` }) : null
  let reasonLine: string | null = null
  if (reasons.length) {
    const list = reasons.map((x: string) => LOSS_REASONS[x][l]).join(l === 'en' ? ', ' : '، ')
    reasonLine = pick({ ar: `اختار المشتري عرضاً آخر بسبب: ${list}.`, en: `The buyer chose another offer for: ${list}.`, ur: `خریدار نے دوسری آفر اس وجہ سے منتخب کی: ${list}۔` })
    if (priceLine) reasonLine += ' ' + priceLine
    else if (cheaper) reasonLine += ' ' + pick({ ar: 'وكان سعرك أقل من العرض المختار.', en: 'Your price was lower than the chosen offer.', ur: 'آپ کی قیمت منتخب آفر سے کم تھی۔' })
  } else if (priceLine) reasonLine = priceLine
  else if (cheaper === true) reasonLine = pick({ ar: 'كان سعرك أقل، واختار المشتري عرضاً آخر لأسباب غير السعر.', en: 'Your price was lower; the buyer chose another offer for reasons other than price.', ur: 'آپ کی قیمت کم تھی؛ خریدار نے قیمت کے علاوہ کسی وجہ سے دوسری آفر منتخب کی۔' })
  else if (cheaper === false) reasonLine = pick({ ar: 'اختار المشتري عرضاً آخر لأسباب غير السعر.', en: 'The buyer chose another offer for reasons other than price.', ur: 'خریدار نے قیمت کے علاوہ کسی وجہ سے دوسری آفر منتخب کی۔' })
  let tip: string | null = null
  if (band) tip = pick({ ar: 'جرّب مراجعة أسعارك لهذه المواد.', en: 'Consider reviewing your prices for these materials.', ur: 'ان اشیاء کی اپنی قیمتوں پر نظرثانی کریں۔' })
  else if (reasons.includes('delivery')) tip = pick({ ar: 'جرّب تقديم مدة توصيل أقصر في عروضك القادمة.', en: 'Try offering a shorter delivery time next time.', ur: 'اگلی بار کم ڈیلیوری وقت پیش کریں۔' })
  else if (reasons.includes('specs') || reasons.includes('quality')) tip = pick({ ar: 'وضّح الماركة والمواصفات في عرضك القادم.', en: 'State the brand and specifications clearly in your next offer.', ur: 'اگلی آفر میں برانڈ اور تفصیلات واضح کریں۔' })
  else if (reasons.includes('rating')) tip = pick({ ar: 'أكمل ملفك ووثّق نشاطك لرفع ثقة المشترين.', en: 'Complete your profile and verify your business to build buyer trust.', ur: 'خریداروں کا اعتماد بڑھانے کے لیے اپنا پروفائل مکمل اور کاروبار کی تصدیق کریں۔' })
  return { rankLine, reasonLine, tip, priceHigher: !!band }
}

// ── titles that need no parameter (also used for old notices) ──
const TITLES: Record<string, Tri> = {
  new_rfq: { ar: 'طلب تسعير جديد يطابق ما تبيعه', en: 'New price request matching what you sell', ur: 'آپ کی فروخت سے مماثل قیمت کی نئی درخواست' },
  rfq_offer: { ar: 'عرض سعر جديد', en: 'New price offer', ur: 'نئی قیمت کی آفر' },
  reduction_request: { ar: 'طلب تخفيض سعر', en: 'Price reduction requested', ur: 'قیمت کم کرنے کی درخواست' },
  reduction_response: { ar: 'تم تخفيض السعر', en: 'Price reduced', ur: 'قیمت کم کر دی گئی' },
  reduction_declined: { ar: 'ردّ المورد على طلب التخفيض', en: 'The supplier answered your reduction request', ur: 'سپلائر نے قیمت کم کرنے کی درخواست کا جواب دیا' },
  price_renewed: { ar: 'جدّد المورد سعره', en: 'The supplier renewed the price', ur: 'سپلائر نے قیمت کی تجدید کر دی' },
  info_request: { ar: 'طلب معلومات إضافية', en: 'More information requested', ur: 'مزید معلومات کی درخواست' },
  info_response: { ar: 'ردّ على طلب المعلومات', en: 'Reply to your information request', ur: 'معلومات کی درخواست کا جواب' },
  award: { ar: 'اختار المشتري عرضك', en: 'The buyer chose your offer', ur: 'خریدار نے آپ کی آفر منتخب کی' },
  lost: { ar: 'لم يُختر عرضك هذه المرة', en: 'Your offer was not chosen this time', ur: 'اس بار آپ کی آفر منتخب نہیں ہوئی' },
  not_selected: { ar: 'لم يُختر عرضك هذه المرة', en: 'Your offer was not chosen this time', ur: 'اس بار آپ کی آفر منتخب نہیں ہوئی' },
  // migration 308 (review #8): the buyer declined the offer and has chosen no other yet
  declined: { ar: 'لم يقبل المشتري عرضك', en: 'The buyer did not accept your offer', ur: 'خریدار نے آپ کی آفر قبول نہیں کی' },
  rfq_cancelled: { ar: 'أُلغي طلب التسعير', en: 'The price request was cancelled', ur: 'قیمت کی درخواست منسوخ ہو گئی' },
  extras_confirm: { ar: 'أكّد رسوم التوصيل للمواد التي فزت بها', en: 'Confirm delivery fees for the materials you won', ur: 'جیتی ہوئی اشیاء کی ڈیلیوری فیس کی تصدیق کریں' },
  extras_confirmed: { ar: 'أكّد المورد رسوم التوصيل', en: 'The supplier confirmed the delivery fees', ur: 'سپلائر نے ڈیلیوری فیس کی تصدیق کر دی' },
  invoice_attached: { ar: 'أرفق المورد فاتورته', en: 'The supplier attached the invoice', ur: 'سپلائر نے انوائس منسلک کر دی' },
  delivered: { ar: 'أكّد المورد التوصيل', en: 'The supplier confirmed delivery', ur: 'سپلائر نے ڈیلیوری کی تصدیق کر دی' },
  receipt_confirmed: { ar: 'أكّد المشتري الاستلام', en: 'The buyer confirmed receipt', ur: 'خریدار نے وصولی کی تصدیق کر دی' },
  paid: { ar: 'أكّد المشتري الدفع', en: 'The buyer confirmed payment', ur: 'خریدار نے ادائیگی کی تصدیق کر دی' },
  payment_confirmed: { ar: 'أكّد المورد استلام الدفعة', en: 'The supplier confirmed receiving the payment', ur: 'سپلائر نے ادائیگی وصول ہونے کی تصدیق کر دی' },
  rfq_deadline: { ar: 'انتهت مهلة العروض', en: 'The offers window has closed', ur: 'آفرز کی مدت ختم ہو گئی' },
  price_expiring: { ar: 'سعر أحد العروض ينتهي قريباً', en: 'An offer’s price expires soon', ur: 'ایک آفر کی قیمت جلد ختم ہو رہی ہے' },
  price_expiring_supplier: { ar: 'تنتهي صلاحية سعرك قريباً', en: 'Your price validity ends soon', ur: 'آپ کی قیمت کی مدت جلد ختم ہو رہی ہے' },
  rfq_changed: { ar: 'عدّل المشتري طلبه', en: 'The buyer changed the request', ur: 'خریدار نے درخواست میں تبدیلی کی' },
  deadline_extended: { ar: 'مُدّدت مهلة التسعير', en: 'The pricing deadline was extended', ur: 'قیمت دینے کی مدت بڑھا دی گئی' },
  rfq_expired: { ar: 'انتهى الطلب دون اختيار', en: 'The request ended without a choice', ur: 'درخواست کسی انتخاب کے بغیر ختم ہو گئی' },
  uncovered: { ar: 'طلب بلا مورد مطابق', en: 'A request with no matching supplier', ur: 'ایسی درخواست جس کا کوئی مطابق سپلائر نہیں' },
  deal_closed: { ar: 'أُلغيت الصفقة بقرار فريق تسعيرك', en: 'The deal was cancelled by the Taseerak team', ur: 'تسعیرک ٹیم نے ڈیل منسوخ کر دی' },
  // migration 322: a buyer or a seller cancels a chosen deal before delivery
  deal_cancelled_by_buyer: { ar: 'ألغى المشتري الصفقة', en: 'The buyer cancelled the deal', ur: 'خریدار نے ڈیل منسوخ کر دی' },
  deal_declined_by_supplier: { ar: 'اعتذر المورد عن التوريد', en: 'The seller can’t supply the order', ur: 'سپلائر آرڈر فراہم نہیں کر سکتا' },
  offer_revived: { ar: 'عاد عرضك قابلاً للاختيار', en: 'Your offer can be chosen again', ur: 'آپ کی آفر دوبارہ منتخب ہو سکتی ہے' },
  dispute_opened: { ar: 'بلاغ عن مشكلة في صفقة', en: 'A problem was reported in a deal', ur: 'ڈیل میں مسئلے کی اطلاع' },
  // round-8 UX-011: types that had no template
  dispute_resolved: { ar: 'سُجّلت نتيجة البلاغ', en: 'The report’s outcome was recorded', ur: 'شکایت کا نتیجہ درج ہو گیا' },
  account_banned: { ar: 'أُوقف حسابك مؤقتاً', en: 'Your account is suspended', ur: 'آپ کا اکاؤنٹ عارضی طور پر معطل ہے' },
  account_unbanned: { ar: 'أُعيد تفعيل حسابك', en: 'Your account is active again', ur: 'آپ کا اکاؤنٹ دوبارہ فعال ہو گیا' },
  material_rejected: { ar: 'لم تُعتمد المادة التي اقترحتها', en: 'The material you suggested was not approved', ur: 'آپ کی تجویز کردہ چیز منظور نہیں ہوئی' },
}

/** Which template a notice uses: its kind first, then its type (a few types carry no kind). */
export function notifKey(n: NotifLike): string {
  const d = n?.data || {}
  const kind = str(d.kind)
  const type = str(n?.type) || ''
  if (kind) return kind
  // types whose meaning is the same whatever the content
  if (['new_rfq', 'rfq_deadline', 'price_expiring', 'rfq_changed', 'dispute_opened', 'new_message', 'dispute_resolved', 'account_banned', 'account_unbanned', 'material_rejected'].includes(type)) return type
  // a plain rfq_offer is a new offer; old reduction notices had no kind, so the stored title decides
  if (type === 'rfq_offer' && (!str(n?.title) || String(n?.title).trim() === 'عرض سعر جديد')) return 'rfq_offer'
  // older notices written before their kind was stored: the exact stored title identifies them
  const byTitle = OLD_TITLES[String(n?.title || '').trim()]
  return byTitle || ''
}
const OLD_TITLES: Record<string, string> = {
  'اختار المشتري عرضك': 'award',
  // 'لم يُقبل عرضك' is not mapped (review #8): before 308 it was also the title of a plain decline,
  // whose stored body wrongly said another supplier was chosen; the stored text is shown as is.
  'لم يُختر عرضك': 'not_selected',
  'لم يُختر عرضك هذه المرة': 'not_selected',
  'أُلغي طلب التسعير': 'rfq_cancelled',
  'أكّد المورد رسوم التوصيل': 'extras_confirmed',
  'أرفق المورد فاتورته': 'invoice_attached',
  'أكّد المورد التوصيل': 'delivered',
  'أكّد المشتري الاستلام': 'receipt_confirmed',
  'طلب تخفيض سعر': 'reduction_request',
  'تم تخفيض السعر': 'reduction_response',
  'طلب معلومات إضافية': 'info_request',
  'رد على طلب المعلومات': 'info_response',
  'مُدّدت مهلة التسعير': 'deadline_extended',
  'انتهى الطلب دون اختيار': 'rfq_expired',
}

/** Body template; null when a key it needs is missing. */
function body(key: string, d: any, l: NotifLocale): string | null {
  const label = notifRfqLabel(d, l)
  const L = label ? q(label, l) : null
  const amount = buyerAmount(num(d?.amount), d)
  const amt = amount !== null ? money(amount, l) + vatTag(d, l) : null
  const until = when(d?.until, l)
  const pick = (t: Tri) => t[l]

  switch (key) {
    case 'new_rfq': {
      // P1-A (supplier study 2026-11-28): «طلب رقم 120 · بلاط ومادتان أخريان · الرياض · 3 مواد · آخر موعد للتسعير …»
      // Only documented params; each part is skipped when its param is missing.
      const name = str(d?.item_name ?? d?.product_name)
      const head = label || name
      if (!head) return null
      const city = str(d?.city)
      const count = num(d?.item_count)
      const parts = [head]
      if (city) parts.push(city)
      // the label already says «+ N more» when it carries both the number and the first material
      const labelHasCount = !!label && !!str(d?.rfq_ref ?? d?.ref_no) && !!name
      if (count !== null && count > 1 && !labelHasCount) parts.push(materials(count, l))
      if (until) parts.push(pick({ ar: `آخر موعد للتسعير ${until}`, en: `Pricing closes ${until}`, ur: `قیمت دینے کی آخری تاریخ ${until}` }))
      return parts.join(' · ')
    }
    case 'rfq_offer': {
      if (!L) return null
      const covered = num(d?.covered ?? d?.priced_count), count = num(d?.item_count)
      const partial = covered !== null && count !== null && covered < count
      const total = amt ? pick({ ar: ` بإجمالي ${amt}`, en: ` totalling ${amt}`, ur: `، کل ${amt}` }) : ''
      if (partial) return pick({
        ar: `وصلك عرض جديد على ${L} يغطي ${covered} من ${materials(count!, 'ar')}${total}.`,
        en: `You received a new offer on ${L} covering ${covered} of ${materials(count!, 'en')}${total}.`,
        ur: `${L} پر نئی آفر آئی ہے جو ${materials(count!, 'ur')} میں سے ${covered} کا احاطہ کرتی ہے${total}۔`,
      })
      return pick({ ar: `وصلك عرض جديد على ${L}${total}.`, en: `You received a new offer on ${L}${total}.`, ur: `${L} پر نئی آفر آئی ہے${total}۔` })
    }
    case 'reduction_request': {
      if (!L) return null
      const note = str(d?.note)
      const by = until ? pick({ ar: ` يمكنك الرد حتى ${until}.`, en: ` You can reply until ${until}.`, ur: ` آپ ${until} تک جواب دے سکتے ہیں۔` }) : ''
      const nt = note ? pick({ ar: ` ملاحظته: «${note}».`, en: ` Their note: “${note}”.`, ur: ` ان کا نوٹ: «${note}»۔` }) : ''
      return pick({
        ar: `يطلب المشتري تخفيض سعر عرضك على ${L}.`,
        en: `The buyer asks you to lower your offer on ${L}.`,
        ur: `خریدار ${L} پر آپ کی آفر کی قیمت کم کرنے کی درخواست کر رہا ہے۔`,
      }) + by + nt
    }
    case 'reduction_response':
      if (!L || !amt) return null
      return pick({ ar: `خفّض المورد سعر عرضه على ${L} إلى ${amt}.`, en: `The supplier lowered the offer on ${L} to ${amt}.`, ur: `سپلائر نے ${L} پر اپنی آفر کی قیمت کم کر کے ${amt} کر دی۔` })
    case 'reduction_declined':
      if (!L) return null
      return pick({
        ar: `اعتذر المورد عن تخفيض السعر في ${L}، ويبقى سعره الحالي أفضل ما يقدّمه.`,
        en: `The supplier could not lower the price on ${L}; the current price is their best.`,
        ur: `سپلائر ${L} پر قیمت کم نہیں کر سکا؛ موجودہ قیمت ہی اس کی بہترین پیشکش ہے۔`,
      })
    case 'price_renewed':
      if (!L || !until) return null
      return pick({ ar: `جدّد المورد التزامه بسعر عرضه على ${L} حتى ${until}.`, en: `The supplier renewed the price of the offer on ${L} until ${until}.`, ur: `سپلائر نے ${L} پر اپنی آفر کی قیمت ${until} تک برقرار رکھی ہے۔` })
    case 'info_request':
      if (!L) return null
      return pick({ ar: `يطلب المشتري معلومات إضافية عن عرضك على ${L}.`, en: `The buyer asks for more information about your offer on ${L}.`, ur: `خریدار ${L} پر آپ کی آفر کے بارے میں مزید معلومات چاہتا ہے۔` })
    case 'info_response':
      if (!L) return null
      return pick({ ar: `ردّ المورد على طلب المعلومات الإضافية في ${L}.`, en: `The supplier replied to your information request on ${L}.`, ur: `سپلائر نے ${L} پر آپ کی معلومات کی درخواست کا جواب دیا۔` })
    case 'award':
      if (!L) return null
      return pick({ ar: `اختار المشتري مواد من عرضك على ${L}. راجع الصفقة ونسّق التسليم معه.`, en: `The buyer chose materials from your offer on ${L}. Review the deal and arrange delivery.`, ur: `خریدار نے ${L} پر آپ کی آفر سے اشیاء منتخب کیں۔ ڈیل دیکھیں اور ڈیلیوری طے کریں۔` })
    case 'not_selected':
      if (!L) return null
      return pick({ ar: `اختار المشتري مورداً آخر في ${L}. افتح الطلب لترى الفرق عن السعر المختار.`, en: `The buyer chose another supplier for ${L}. Open the request to see how your price compares with the chosen one.`, ur: `خریدار نے ${L} کے لیے دوسرا سپلائر منتخب کیا۔ منتخب قیمت سے اپنا فرق دیکھنے کے لیے درخواست کھولیں۔` })
    case 'lost': {
      if (!L) return null
      const ls = lossSummary(d, l)
      const head = ls.rankLine
        ? pick({ ar: `${ls.rankLine} في ${L}.`, en: `${ls.rankLine} on ${L}.`, ur: `${L} میں ${ls.rankLine}۔` })
        : pick({ ar: `اختار المشتري عرضاً آخر في ${L}.`, en: `The buyer chose another offer on ${L}.`, ur: `خریدار نے ${L} میں دوسری آفر منتخب کی۔` })
      return ls.reasonLine ? `${head} ${ls.reasonLine}` : head
    }
    case 'declined':
      if (!L) return null
      return pick({
        ar: `لم يقبل المشتري عرضك على ${L}، ولم يختر عرضاً آخر بعد.`,
        en: `The buyer did not accept your offer on ${L}, and has not chosen another offer yet.`,
        ur: `خریدار نے ${L} پر آپ کی آفر قبول نہیں کی، اور ابھی کوئی دوسری آفر منتخب نہیں کی۔`,
      })
    case 'seller_kind': {
      // migrations 305/309: the admin decided a kind request ('approved'|'rejected') or set the kind ('set')
      const status = str(d?.status), to = str(d?.to)
      const note = (str(d?.note) || '').replace(/[\s.。۔!؟?،,;:]+$/u, '')
      const tail = note ? ` ${note}.` : ''
      if (status === 'rejected') return pick({ ar: 'يبقى نوع حسابك كما هو.', en: 'Your account type stays as it is.', ur: 'آپ کے اکاؤنٹ کی قسم وہی رہے گی۔' }) + tail
      if ((status === 'approved' || status === 'set') && (to === 'independent' || to === 'company')) {
        const kind = to === 'independent'
          ? { ar: 'وسيط تسعير', en: 'a price agent', ur: 'پرائس ایجنٹ' }
          : { ar: 'محل أو شركة', en: 'a shop or company', ur: 'دکان یا کمپنی' }
        return pick({
          ar: `أصبح حسابك حساب ${kind.ar}.`,
          en: `Your account is now ${kind.en} account.`,
          ur: `آپ کا اکاؤنٹ اب ${kind.ur} کا اکاؤنٹ ہے۔`,
        }) + tail
      }
      return null
    }
    case 'rfq_cancelled':
      if (!L) return null
      return pick({ ar: `ألغى المشتري ${L}، فأُغلق عرضك عليه.`, en: `The buyer cancelled ${L}, so your offer on it was closed.`, ur: `خریدار نے ${L} منسوخ کر دی، اس لیے آپ کی آفر بند ہو گئی۔` })
    case 'extras_confirm': {
      const won = num(d?.won), priced = num(d?.priced)
      if (!L || won === null || priced === null) return null
      return pick({
        ar: `اختارك المشتري لبعض المواد التي سعّرتها في ${L} (${won} من ${priced}). أكّد رسوم التوصيل والرسوم الإضافية لهذه المواد أو خفّضها.`,
        en: `The buyer chose you for some of the materials you priced in ${L} (${won} of ${priced}). Confirm or lower the delivery and extra fees for them.`,
        ur: `خریدار نے ${L} میں آپ کی قیمت والی کچھ اشیاء کے لیے آپ کو منتخب کیا (${priced} میں سے ${won})۔ ان کی ڈیلیوری اور اضافی فیس کی تصدیق کریں یا کم کریں۔`,
      })
    }
    case 'extras_confirmed':
      if (amount === null) return null
      if (amount === 0) return pick({ ar: 'أكّد المورد أن التوصيل بلا رسوم إضافية للمواد التي اخترتها منه.', en: 'The supplier confirmed delivery with no extra fees for the materials you chose.', ur: 'سپلائر نے تصدیق کی کہ آپ کی منتخب اشیاء کی ڈیلیوری پر کوئی اضافی فیس نہیں۔' })
      return pick({ ar: `أكّد المورد رسوماً إضافية بقيمة ${amt} للمواد التي اخترتها منه.`, en: `The supplier confirmed extra fees of ${amt} for the materials you chose.`, ur: `سپلائر نے آپ کی منتخب اشیاء کے لیے ${amt} اضافی فیس کی تصدیق کی۔` })
    case 'invoice_attached':
      if (!L) return null
      if (d?.source_invoice === true || d?.source_invoice === 'true') return pick({
        ar: `أرفق المورد فاتورة المحل الذي اشترى منه لصفقة ${L}، صادرةً باسمك. يمكنك تنزيلها من صفحة الصفقة.`,
        en: `The supplier attached the invoice of the shop they bought from for ${L}, issued in your name. Download it from the deal page.`,
        ur: `سپلائر نے ${L} کے لیے اس دکان کی انوائس منسلک کی جس سے خریداری کی، جو آپ کے نام پر ہے۔ اسے ڈیل کے صفحے سے ڈاؤن لوڈ کریں۔`,
      })
      return pick({ ar: `أرفق المورد الفاتورة الرسمية لصفقة ${L}. يمكنك تنزيلها من صفحة الصفقة.`, en: `The supplier attached the official invoice for ${L}. Download it from the deal page.`, ur: `سپلائر نے ${L} کی سرکاری انوائس منسلک کر دی۔ اسے ڈیل کے صفحے سے ڈاؤن لوڈ کریں۔` })
    case 'delivered':
      if (!L) return null
      return pick({ ar: `أكّد المورد توصيل ${L}. يرجى تأكيد الاستلام أو الإبلاغ عن مشكلة.`, en: `The supplier confirmed delivering ${L}. Please confirm receipt or report a problem.`, ur: `سپلائر نے ${L} کی ڈیلیوری کی تصدیق کی۔ براہ کرم وصولی کی تصدیق کریں یا مسئلہ رپورٹ کریں۔` })
    case 'receipt_confirmed':
      if (!L) return null
      return pick({ ar: `أكّد المشتري استلام ${L}. الخطوة التالية: الدفع، فأكّد استلام المبلغ من صفحة الصفقة عند وصوله.`, en: `The buyer confirmed receiving ${L}. Next step: payment. Confirm receiving the amount on the deal page when it arrives.`, ur: `خریدار نے ${L} کی وصولی کی تصدیق کی۔ اگلا قدم: ادائیگی۔ رقم پہنچنے پر ڈیل کے صفحے پر اس کی وصولی کی تصدیق کریں۔` })
    case 'paid':
      if (!L) return null
      return pick({ ar: `أكّد المشتري دفع مبلغ صفقة ${L}. أكّد استلام الدفعة من صفحة الصفقة.`, en: `The buyer confirmed paying for ${L}. Confirm you received the payment on the deal page.`, ur: `خریدار نے ${L} کی ادائیگی کی تصدیق کی۔ ڈیل کے صفحے پر ادائیگی وصول ہونے کی تصدیق کریں۔` })
    case 'payment_confirmed':
      if (!L) return null
      // the supplier recorded the cash himself: the buyer may not have paid yet, so no «complete» (round-6 UX-006)
      if (str(d?.by) === 'supplier') return pick({
        ar: `سجّل المورد أنه استلم مبلغ صفقة ${L}. إن لم تدفع بعد، تواصل مع المورد أو أبلغ عن مشكلة من صفحة الصفقة.`,
        en: `The supplier recorded receiving the payment for ${L}. If you have not paid yet, contact the supplier or report a problem from the deal page.`,
        ur: `سپلائر نے درج کیا کہ اسے ${L} کی رقم مل گئی ہے۔ اگر آپ نے ابھی ادائیگی نہیں کی تو سپلائر سے رابطہ کریں یا ڈیل کے صفحے سے مسئلہ رپورٹ کریں۔`,
      })
      return pick({ ar: `اكتملت صفقة ${L}. شكراً لاستخدامك تسعيرك.`, en: `The deal ${L} is complete. Thank you for using Taseerak.`, ur: `ڈیل ${L} مکمل ہو گئی۔ تسعیرک استعمال کرنے کا شکریہ۔` })
    case 'rfq_deadline': {
      const n = num(d?.offer_count)
      if (!L || n === null) return null
      if (n === 0) return pick({
        // round-7 UX-087: no promise of «other suppliers» (that does not happen); the same text in the 3 languages
        ar: `لم يصل أي عرض على ${L}. مدّد المهلة من صفحة الطلب ليحصل الموردون على وقت أطول للتسعير.`,
        en: `No offer arrived on ${L}. Extend the deadline from the request page to give suppliers more time to price.`,
        ur: `${L} پر کوئی آفر نہیں آئی۔ درخواست کے صفحے سے مدت بڑھائیں تاکہ سپلائرز کو قیمت دینے کے لیے زیادہ وقت ملے۔`,
      })
      const minN = buyerAmount(num(d?.min_amount), d)
      if (minN !== null) {
        const m = money(minN, l) + vatTag(d, l)
        return pick({
          ar: `وصلك ${offersCount(n, 'ar')} على ${L}، أقل عرض يغطي كل المواد ${m}. قارن العروض واختر الأنسب الآن.`,
          en: `You received ${offersCount(n, 'en')} on ${L}; the lowest offer covering all materials is ${m}. Compare and choose now.`,
          ur: `${L} پر ${offersCount(n, 'ur')} آئی ہیں؛ تمام اشیاء والی سب سے کم آفر ${m} ہے۔ ابھی موازنہ کر کے منتخب کریں۔`,
        })
      }
      // key present with null: no offer covers every material; key absent: unknown, keep the stored text
      if (d && Object.prototype.hasOwnProperty.call(d, 'min_amount')) return pick({
        ar: `وصلك ${offersCount(n, 'ar')} على ${L}، ولم يغطِّ أي عرض كل المواد؛ يمكنك اختيار الأفضل لكل مادة.`,
        en: `You received ${offersCount(n, 'en')} on ${L}; none covers every material, so you can choose the best for each one.`,
        ur: `${L} پر ${offersCount(n, 'ur')} آئی ہیں؛ کوئی آفر تمام اشیاء کا احاطہ نہیں کرتی، آپ ہر چیز کے لیے بہترین منتخب کر سکتے ہیں۔`,
      })
      return null
    }
    case 'price_expiring':
      if (!L) return null
      return until
        ? pick({ ar: `ينتهي التزام المورد بسعر عرضه على ${L} في ${until}. اختر قبل أن يتغيّر السعر.`, en: `The supplier’s price on ${L} is valid until ${until}. Choose before it changes.`, ur: `${L} پر سپلائر کی قیمت ${until} تک ہے۔ قیمت بدلنے سے پہلے منتخب کریں۔` })
        : pick({ ar: `ينتهي التزام المورد بسعر عرضه على ${L} خلال ساعات. اختر قبل أن يتغيّر السعر.`, en: `The supplier’s price on ${L} expires within hours. Choose before it changes.`, ur: `${L} پر سپلائر کی قیمت چند گھنٹوں میں ختم ہو رہی ہے۔ قیمت بدلنے سے پہلے منتخب کریں۔` })
    case 'price_expiring_supplier':
      if (!L || !until) return null
      return pick({ ar: `تنتهي صلاحية سعرك على ${L} في ${until}. جدّد السعر ليبقى عرضك قابلاً للاختيار.`, en: `Your price on ${L} is valid until ${until}. Renew it so your offer can still be chosen.`, ur: `${L} پر آپ کی قیمت کی مدت ${until} کو ختم ہو رہی ہے۔ قیمت کی تجدید کریں تاکہ آپ کی آفر منتخب ہو سکے۔` })
    case 'rfq_changed':
      if (!L) return null
      return pick({ ar: `عدّل المشتري طلبه، فسعّره من جديد: ${L}. تغيّرت المواد أو الكميات فأُلغي عرضك السابق.`, en: `The buyer changed the request, so price it again: ${L}. The materials or quantities changed, so your previous offer was cancelled.`, ur: `خریدار نے درخواست بدل دی، دوبارہ قیمت دیں: ${L}۔ اشیاء یا مقدار بدلنے سے آپ کی پچھلی آفر منسوخ ہو گئی۔` })
    case 'deadline_extended':
      if (!L || !until) return null
      return pick({ ar: `مدّد المشتري مهلة التسعير على ${L} حتى ${until}. يمكنك تقديم عرضك أو مراجعته حتى ذلك الموعد.`, en: `The buyer extended the pricing deadline on ${L} to ${until}. You can send or review your offer until then.`, ur: `خریدار نے ${L} کی قیمت دینے کی مدت ${until} تک بڑھا دی۔ آپ تب تک اپنی آفر بھیج یا دیکھ سکتے ہیں۔` })
    case 'rfq_expired':
      if (!L) return null
      return pick({ ar: `انتهى ${L} دون أن يختار المشتري عرضاً.`, en: `${L} ended without the buyer choosing an offer.`, ur: `${L} خریدار کے کسی آفر کو منتخب کیے بغیر ختم ہو گئی۔` })
    case 'deal_closed': {
      // migration 285 admin_close_deal; the reason is read from data.reason when the server adds it
      // round-7 UX-089: the reason's own final punctuation is dropped (no «..»), and the supplier keeps the
      // «do not deliver» line the Arabic text has. UX-217: «فريق تسعيرك», not «الإدارة» (a buyer's company).
      const reason = (str(d?.reason) || '').replace(/[\s.。۔!؟?،,;:]+$/u, '')
      if (!L || !reason) return null
      const toSupplier = String(d?.url || '').startsWith('/supplier')
      const tail = toSupplier ? pick({ ar: ' لا تسلّم بضاعة هذه الصفقة.', en: ' Do not deliver the goods for this deal.', ur: ' اس ڈیل کا سامان نہ بھیجیں۔' }) : ''
      return pick({ ar: `أُلغيت صفقة ${L} بقرار فريق تسعيرك: ${reason}.`, en: `The deal ${L} was cancelled by the Taseerak team: ${reason}.`, ur: `تسعیرک ٹیم نے ڈیل ${L} منسوخ کر دی: ${reason}۔` }) + tail
    }
    case 'deal_cancelled_by_buyer': {
      const reason = (str(d?.reason) || '').replace(/[\s.。۔!؟?،,;:]+$/u, '')
      if (!L || !reason) return null
      return pick({ ar: `ألغى المشتري صفقة ${L}: ${reason}. لا تسلّم بضاعة هذه الصفقة.`, en: `The buyer cancelled the deal ${L}: ${reason}. Do not deliver the goods for this deal.`, ur: `خریدار نے ڈیل ${L} منسوخ کر دی: ${reason}۔ اس ڈیل کا سامان نہ بھیجیں۔` })
    }
    case 'deal_declined_by_supplier': {
      const reason = (str(d?.reason) || '').replace(/[\s.。۔!؟?،,;:]+$/u, '')
      if (!L || !reason) return null
      const tail = d?.reopened ? (Number(d?.revived) > 0
        ? pick({ ar: ' أعدنا فتح طلبك، فاختر عرضاً آخر.', en: ' We reopened your request: choose another offer.', ur: ' ہم نے آپ کی درخواست دوبارہ کھول دی، دوسری آفر منتخب کریں۔' })
        : pick({ ar: ' أعدنا فتح طلبك ليصلك عروض جديدة.', en: ' We reopened your request so new offers can reach you.', ur: ' ہم نے آپ کی درخواست دوبارہ کھول دی تاکہ نئی آفرز آ سکیں۔' })) : ''
      return pick({ ar: `اعتذر المورد عن توريد ${L}: ${reason}.`, en: `The seller can’t supply ${L}: ${reason}.`, ur: `سپلائر ${L} فراہم نہیں کر سکتا: ${reason}۔` }) + tail
    }
    case 'offer_revived':
      if (!L) return null
      return pick({ ar: `أُلغيت الصفقة التي اختارها المشتري في ${L}، فعاد عرضك ضمن العروض التي يختار منها.`, en: `The deal the buyer chose on ${L} was cancelled, so your offer is among the ones he can choose again.`, ur: `${L} پر خریدار کی منتخب ڈیل منسوخ ہو گئی، اس لیے آپ کی آفر دوبارہ انتخاب میں شامل ہے۔` })
    case 'dispute_opened': {
      const by = str(d?.by)
      if (!L || (by !== 'buyer' && by !== 'supplier')) return null
      return by === 'buyer'
        ? pick({ ar: `أبلغ المشتري عن مشكلة في صفقة ${L}. سيتواصل فريق تسعيرك مع الطرفين.`, en: `The buyer reported a problem in the deal ${L}. The Taseerak team will contact both sides.`, ur: `خریدار نے ڈیل ${L} میں مسئلے کی اطلاع دی۔ تسعیرک ٹیم دونوں فریقوں سے رابطہ کرے گی۔` })
        : pick({ ar: `أبلغ المورد عن مشكلة في صفقة ${L}. سيتواصل فريق تسعيرك مع الطرفين.`, en: `The supplier reported a problem in the deal ${L}. The Taseerak team will contact both sides.`, ur: `سپلائر نے ڈیل ${L} میں مسئلے کی اطلاع دی۔ تسعیرک ٹیم دونوں فریقوں سے رابطہ کرے گی۔` })
    }
    case 'dispute_resolved': {
      if (!L) return null
      const note = (str(d?.resolution ?? d?.note) || '').replace(/[\s.。۔!؟?،,;:]+$/u, '')
      return note
        ? pick({ ar: `سجّل فريق تسعيرك نتيجة البلاغ في صفقة ${L}: ${note}.`, en: `The Taseerak team recorded the outcome of the report in the deal ${L}: ${note}.`, ur: `تسعیرک ٹیم نے ڈیل ${L} میں شکایت کا نتیجہ درج کیا: ${note}۔` })
        : pick({ ar: `سجّل فريق تسعيرك نتيجة البلاغ في صفقة ${L}. افتح الصفقة لتراها.`, en: `The Taseerak team recorded the outcome of the report in the deal ${L}. Open the deal to see it.`, ur: `تسعیرک ٹیم نے ڈیل ${L} میں شکایت کا نتیجہ درج کیا۔ اسے دیکھنے کے لیے ڈیل کھولیں۔` })
    }
    case 'account_banned':
      return until
        ? pick({ ar: `أوقف فريق تسعيرك حسابك حتى ${until}. افتح صفحة حالة الحساب لمعرفة التفاصيل.`, en: `The Taseerak team suspended your account until ${until}. Open the account status page for the details.`, ur: `تسعیرک ٹیم نے آپ کا اکاؤنٹ ${until} تک معطل کر دیا۔ تفصیل کے لیے اکاؤنٹ کی حالت کا صفحہ کھولیں۔` })
        : pick({ ar: 'أوقف فريق تسعيرك حسابك. افتح صفحة حالة الحساب لمعرفة التفاصيل.', en: 'The Taseerak team suspended your account. Open the account status page for the details.', ur: 'تسعیرک ٹیم نے آپ کا اکاؤنٹ معطل کر دیا۔ تفصیل کے لیے اکاؤنٹ کی حالت کا صفحہ کھولیں۔' })
    case 'account_unbanned':
      return pick({ ar: 'يمكنك الآن استخدام تسعيرك كالمعتاد.', en: 'You can use Taseerak as usual again.', ur: 'اب آپ تسعیرک معمول کے مطابق استعمال کر سکتے ہیں۔' })
    case 'material_rejected': {
      const name = str(d?.material_name ?? d?.item_name ?? d?.product_name)
      if (!name) return null
      const reason = (str(d?.reason) || '').replace(/[\s.。۔!؟?،,;:]+$/u, '')
      return pick({
        ar: `لم يعتمد فريق تسعيرك ${q(name, 'ar')}${reason ? `: ${reason}` : ''}.`,
        en: `The Taseerak team did not approve ${q(name, 'en')}${reason ? `: ${reason}` : ''}.`,
        ur: `تسعیرک ٹیم نے ${q(name, 'ur')} منظور نہیں کیا${reason ? `: ${reason}` : ''}۔`,
      })
    }
  }
  return null
}

/** Title template; null when there is none (or a key it needs is missing). */
function title(key: string, d: any, l: NotifLocale): string | null {
  if (key === 'new_rfq' && (d?.only_new === true || d?.only_new === 'true'))
    return { ar: 'أُضيفت مواد تناسبك إلى طلب تسعير', en: 'Materials that match what you sell were added to a request', ur: 'درخواست میں آپ کی فروخت سے مماثل اشیاء شامل کی گئیں' }[l]
  // 323: a request the buyer sent to this seller alone
  if (key === 'new_rfq' && (d?.direct === true || d?.direct === 'true'))
    return { ar: 'طلب تسعير موجّه إليك', en: 'A price request sent to you directly', ur: 'براہ راست آپ کو بھیجی گئی قیمت کی درخواست' }[l]
  // 301 fallback: a request sent outside the seller's usual range says so
  if (key === 'new_rfq' && (d?.out_of_range === true || d?.out_of_range === 'true'))
    return { ar: 'طلب تسعير خارج نطاقك المعتاد', en: 'A price request outside your usual range', ur: 'آپ کے معمول کے دائرے سے باہر قیمت کی درخواست' }[l]
  // P1-A: the city in the title when the server sends it («طلب تسعير جديد في الرياض»)
  if (key === 'new_rfq' && str(d?.city))
    return { ar: `طلب تسعير جديد في ${str(d?.city)}`, en: `New price request in ${str(d?.city)}`, ur: `${str(d?.city)} میں قیمت کی نئی درخواست` }[l]
  if (key === 'seller_kind') {
    const status = str(d?.status)
    if (status === 'approved') return { ar: 'تمت الموافقة على تغيير نوع حسابك', en: 'Your account type change was approved', ur: 'آپ کے اکاؤنٹ کی قسم کی تبدیلی منظور ہو گئی' }[l]
    if (status === 'rejected') return { ar: 'لم تتم الموافقة على تغيير نوع حسابك', en: 'Your account type change was not approved', ur: 'آپ کے اکاؤنٹ کی قسم کی تبدیلی منظور نہیں ہوئی' }[l]
    if (status === 'set') return { ar: 'غيّر فريق تسعيرك نوع حسابك', en: 'The Taseerak team changed your account type', ur: 'تسعیرک ٹیم نے آپ کے اکاؤنٹ کی قسم بدل دی' }[l]
    return null
  }
  if (key === 'payment_confirmed' && str(d?.by) === 'supplier')
    return { ar: 'سجّل المورد استلام المبلغ', en: 'The supplier recorded receiving the payment', ur: 'سپلائر نے رقم کی وصولی درج کی' }[l]
  if (key === 'team_question' || key === 'new_message') {
    const who = str(d?.sender_name)
    if (!who) return null
    // which request the message is about (round-6 UX-123)
    const ref = str(d?.rfq_ref ?? d?.ref_no)
    const about = ref ? { ar: ` · طلب رقم ${ref}`, en: ` · Request #${ref}`, ur: ` · درخواست نمبر ${ref}` }[l] : ''
    return key === 'new_message'
      ? { ar: `رسالة جديدة من ${who}${about}`, en: `New message from ${who}${about}`, ur: `${who} کا نیا پیغام${about}` }[l]
      : { ar: `سؤال من ${who}`, en: `Question from ${who}`, ur: `${who} کا سوال` }[l]
  }
  const t = TITLES[key]
  return t ? t[l] : null
}

// ── team copies (round-5 UX-109) ──
// A company team member gets a copy of the owner's work notices (data.team_copy = true). The
// actions below belong to the account owner only (deals after the choice, payment, fees), so the
// member reads an observer text instead of an instruction he has no button for.
const isTeamCopy = (d: any) => d?.team_copy === true || d?.team_copy === 'true' || d?.team_copy === 't' || d?.team_copy === '1'
function observer(key: string, type: string, d: any, l: NotifLocale): { title: string; body: string } | null {
  const label = notifRfqLabel(d, l)
  const L = label ? q(label, l) : null
  const pick = (t: Tri) => t[l]
  const k = key || type
  switch (k) {
    case 'paid':
      return {
        title: pick({ ar: 'أكّد المشتري الدفع', en: 'The buyer confirmed payment', ur: 'خریدار نے ادائیگی کی تصدیق کر دی' }),
        body: L
          ? pick({ ar: `أكّد المشتري دفع مبلغ صفقة ${L}، وبانتظار تأكيد صاحب الحساب لاستلام الدفعة.`, en: `The buyer confirmed paying for ${L}; the account owner will confirm receiving the payment.`, ur: `خریدار نے ${L} کی ادائیگی کی تصدیق کی؛ اکاؤنٹ کے مالک ادائیگی وصول ہونے کی تصدیق کریں گے۔` })
          : pick({ ar: 'أكّد المشتري دفع مبلغ صفقة، وبانتظار تأكيد صاحب الحساب لاستلام الدفعة.', en: 'The buyer confirmed paying for a deal; the account owner will confirm receiving the payment.', ur: 'خریدار نے ایک ڈیل کی ادائیگی کی تصدیق کی؛ اکاؤنٹ کے مالک ادائیگی وصول ہونے کی تصدیق کریں گے۔' }),
      }
    case 'extras_confirm':
      return {
        title: pick({ ar: 'اختار المشتري مواد من عرض الشركة', en: 'The buyer chose materials from the company’s offer', ur: 'خریدار نے کمپنی کی آفر سے اشیاء منتخب کیں' }),
        body: L
          ? pick({ ar: `اختار المشتري بعض المواد التي سعّرتها الشركة في ${L}، وبانتظار تأكيد صاحب الحساب لرسوم التوصيل.`, en: `The buyer chose some of the materials the company priced in ${L}; the account owner will confirm the delivery fees.`, ur: `خریدار نے ${L} میں کمپنی کی قیمت والی کچھ اشیاء منتخب کیں؛ اکاؤنٹ کے مالک ڈیلیوری فیس کی تصدیق کریں گے۔` })
          : pick({ ar: 'اختار المشتري بعض المواد التي سعّرتها الشركة، وبانتظار تأكيد صاحب الحساب لرسوم التوصيل.', en: 'The buyer chose some of the materials the company priced; the account owner will confirm the delivery fees.', ur: 'خریدار نے کمپنی کی قیمت والی کچھ اشیاء منتخب کیں؛ اکاؤنٹ کے مالک ڈیلیوری فیس کی تصدیق کریں گے۔' }),
      }
    case 'award':
    case 'offer_accepted':
      return {
        title: pick({ ar: 'اختار المشتري عرض الشركة', en: 'The buyer chose the company’s offer', ur: 'خریدار نے کمپنی کی آفر منتخب کی' }),
        body: L
          ? pick({ ar: `اختار المشتري مواد من عرض الشركة على ${L}. يتابع صاحب الحساب الصفقة والتسليم.`, en: `The buyer chose materials from the company’s offer on ${L}. The account owner handles the deal and delivery.`, ur: `خریدار نے ${L} پر کمپنی کی آفر سے اشیاء منتخب کیں۔ اکاؤنٹ کے مالک ڈیل اور ڈیلیوری سنبھالیں گے۔` })
          : pick({ ar: 'اختار المشتري مواد من عرض الشركة. يتابع صاحب الحساب الصفقة والتسليم.', en: 'The buyer chose materials from the company’s offer. The account owner handles the deal and delivery.', ur: 'خریدار نے کمپنی کی آفر سے اشیاء منتخب کیں۔ اکاؤنٹ کے مالک ڈیل اور ڈیلیوری سنبھالیں گے۔' }),
      }
    case 'not_selected':
      return {
        title: pick({ ar: 'لم يُختر عرض الشركة هذه المرة', en: 'The company’s offer was not chosen this time', ur: 'اس بار کمپنی کی آفر منتخب نہیں ہوئی' }),
        body: L
          ? pick({ ar: `اختار المشتري مورداً آخر في ${L}. افتح الطلب لترى الفرق عن السعر المختار.`, en: `The buyer chose another supplier for ${L}. Open the request to compare with the chosen price.`, ur: `خریدار نے ${L} کے لیے دوسرا سپلائر منتخب کیا۔ منتخب قیمت سے موازنہ کے لیے درخواست کھولیں۔` })
          : pick({ ar: 'اختار المشتري مورداً آخر في أحد طلبات الشركة.', en: 'The buyer chose another supplier on one of the company’s requests.', ur: 'خریدار نے کمپنی کی ایک درخواست پر دوسرا سپلائر منتخب کیا۔' }),
      }
    case 'declined':
      // migration 308 (review #8): declined, no other offer chosen yet
      return {
        title: pick({ ar: 'لم يقبل المشتري عرض الشركة', en: 'The buyer did not accept the company’s offer', ur: 'خریدار نے کمپنی کی آفر قبول نہیں کی' }),
        body: L
          ? pick({ ar: `لم يقبل المشتري عرض الشركة على ${L}، ولم يختر عرضاً آخر بعد.`, en: `The buyer did not accept the company’s offer on ${L}, and has not chosen another offer yet.`, ur: `خریدار نے ${L} پر کمپنی کی آفر قبول نہیں کی، اور ابھی کوئی دوسری آفر منتخب نہیں کی۔` })
          : pick({ ar: 'لم يقبل المشتري أحد عروض الشركة، ولم يختر عرضاً آخر بعد.', en: 'The buyer did not accept one of the company’s offers, and has not chosen another offer yet.', ur: 'خریدار نے کمپنی کی ایک آفر قبول نہیں کی، اور ابھی کوئی دوسری آفر منتخب نہیں کی۔' }),
      }
    case 'price_expiring_supplier':
      return {
        title: pick({ ar: 'تنتهي صلاحية سعر الشركة قريباً', en: 'The company’s price validity ends soon', ur: 'کمپنی کی قیمت کی مدت جلد ختم ہو رہی ہے' }),
        body: L
          ? pick({ ar: `تنتهي قريباً صلاحية سعر عرض الشركة على ${L}. يمكن تجديده من صفحة الطلب.`, en: `The company’s offer price on ${L} expires soon. It can be renewed from the request page.`, ur: `${L} پر کمپنی کی آفر کی قیمت جلد ختم ہو رہی ہے۔ اسے درخواست کے صفحے سے تجدید کیا جا سکتا ہے۔` })
          : pick({ ar: 'تنتهي قريباً صلاحية سعر أحد عروض الشركة.', en: 'One of the company’s offer prices expires soon.', ur: 'کمپنی کی ایک آفر کی قیمت جلد ختم ہو رہی ہے۔' }),
      }
    case 'reminder_deliver':
      return {
        title: pick({ ar: 'تذكير بتسليم صفقة', en: 'Delivery reminder for a deal', ur: 'ڈیل کی ڈیلیوری کی یاد دہانی' }),
        body: L
          ? pick({ ar: `لم يُسجَّل تسليم صفقة ${L} بعد، ويتابعه صاحب الحساب.`, en: `Delivery of ${L} is not recorded yet; the account owner follows it up.`, ur: `${L} کی ڈیلیوری ابھی درج نہیں ہوئی؛ اکاؤنٹ کے مالک اسے دیکھ رہے ہیں۔` })
          : pick({ ar: 'لم يُسجَّل تسليم إحدى صفقات الشركة بعد، ويتابعه صاحب الحساب.', en: 'Delivery of one of the company’s deals is not recorded yet; the account owner follows it up.', ur: 'کمپنی کی ایک ڈیل کی ڈیلیوری ابھی درج نہیں ہوئی؛ اکاؤنٹ کے مالک اسے دیکھ رہے ہیں۔' }),
      }
    case 'reminder_receipt':
      return {
        title: pick({ ar: 'بانتظار تأكيد المشتري للاستلام', en: 'Waiting for the buyer to confirm receipt', ur: 'خریدار کی وصولی کی تصدیق کا انتظار' }),
        body: L
          ? pick({ ar: `لم يؤكّد المشتري استلام صفقة ${L} بعد، ويتابعه صاحب الحساب.`, en: `The buyer has not confirmed receiving ${L} yet; the account owner follows it up.`, ur: `خریدار نے ${L} کی وصولی کی ابھی تصدیق نہیں کی؛ اکاؤنٹ کے مالک اسے دیکھ رہے ہیں۔` })
          : pick({ ar: 'لم يؤكّد المشتري استلام إحدى صفقات الشركة بعد، ويتابعه صاحب الحساب.', en: 'The buyer has not confirmed receiving one of the company’s deals yet; the account owner follows it up.', ur: 'خریدار نے کمپنی کی ایک ڈیل کی وصولی کی ابھی تصدیق نہیں کی؛ اکاؤنٹ کے مالک اسے دیکھ رہے ہیں۔' }),
      }
  }
  return null
}

/**
 * The texts of one notice for a reader. Each field is the templated text, or null when the
 * caller should show the stored Arabic text (through AutoTr for en/ur readers).
 */
export function notifText(n: NotifLike, locale: string): { title: string | null; body: string | null } {
  const l = loc(locale)
  const key = notifKey(n)
  const d = n?.data || {}
  // a team member's copy of an owner-only action reads as an observer text (Arabic too)
  if (isTeamCopy(d)) {
    try {
      const o = observer(key, str(n?.type) || '', d, l)
      if (o) return o
    } catch { /* fall through to the usual texts */ }
  }
  if (!key) return { title: null, body: null }
  let t: string | null = null, b: string | null = null
  try { t = title(key, d, l) } catch { t = null }
  try { b = body(key, d, l) } catch { b = null }
  // an Arabic reader keeps the server's own wording when there is one
  if (l === 'ar') {
    if (str(n?.title)) t = null
    if (str(n?.body)) b = null
  }
  return { title: t, body: b }
}

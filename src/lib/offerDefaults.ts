// Pricing defaults v0 (supplier study 2026-11-28, P1-D): the seller's last sent offer prefills the
// next one (availability, delivery cost mode, delivery days, price validity, VAT basis, payment terms).
// Client-only: read the newest `offers` row where supplier_id = acting_uid(). Shared with the mobile app.

export type DelivMode = 'included' | 'free' | 'amount'

export interface OfferDefaults {
  availability: string | null
  delivMode: DelivMode | null
  deliveryDays: number | null
  validityDays: number | null
  vatIncluded: boolean | null
  payTerms: string | null
  sourceType: string | null
}

/** The columns `defaultsFromOffer` reads (for the `select`). */
export const OFFER_DEFAULTS_COLUMNS = 'availability, delivery_days, item_prices, notes, extra_charges, price_valid_until, created_at, vat_included, payment_terms, source_type'

const VALIDITY_STEPS = [1, 3, 7, 30]
const AVAIL_KEYS = ['now', 'confirm', 'made_to_order']

/** Payment terms a pricing agent (independent seller) may offer: no credit (owner rule, 4.14). */
export function allowedPayTerm(key: string | null | undefined, independent: boolean): boolean {
  if (!key) return false
  return !(independent && (key === 'net30' || key === 'net60'))
}

export function defaultsFromOffer(o: any, independent: boolean): OfferDefaults | null {
  if (!o) return null
  // delivery cost: the extra charge «توصيل», or the fixed note lines the form writes
  const ex: any[] = Array.isArray(o.extra_charges) ? o.extra_charges : []
  const noteLines = String(o.notes || '').split('\n')
  const delivMode: DelivMode | null = ex.some((e: any) => e?.label === 'توصيل') ? 'amount'
    : noteLines.includes('التوصيل مشمول في السعر.') ? 'included'
    : noteLines.includes('التوصيل مجاني.') ? 'free' : null
  // delivery days: the offer's own value, else the longest time across its priced lines
  let days = Number(o.delivery_days) || 0
  if (!days && Array.isArray(o.item_prices)) {
    const ds = o.item_prices.map((p: any) => Number(p?.delivery_days) || 0).filter((d: number) => d > 0)
    if (ds.length) days = Math.max(...ds)
  }
  // validity: the nearest of the form's steps
  let validityDays: number | null = null
  if (o.price_valid_until && o.created_at) {
    const v = (new Date(o.price_valid_until).getTime() - new Date(o.created_at).getTime()) / 86400000
    if (Number.isFinite(v) && v > 0) validityDays = VALIDITY_STEPS.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), 3)
  }
  return {
    availability: AVAIL_KEYS.includes(o.availability) ? o.availability : null,
    delivMode,
    deliveryDays: days > 0 ? days : null,
    validityDays,
    vatIncluded: typeof o.vat_included === 'boolean' ? o.vat_included : null,
    payTerms: allowedPayTerm(o.payment_terms, independent) ? o.payment_terms : null,
    sourceType: o.source_type ? String(o.source_type) : null,
  }
}

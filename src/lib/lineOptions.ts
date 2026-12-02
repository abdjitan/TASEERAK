// Owner batch 2 (2026-11-28): two optional choices on a request line, shared by the web and the app.
//
//  1. Colour: on materials where the colour matters to the buyer (furniture, paint, tiles, curtains,
//     sanitary ware, doors…). The buyer taps a colour or writes another one; no choice = «أي لون».
//     Skipped when the product already has its own colour/finish spec field (cables, pipes, switches).
//  2. Furniture: «جاهز» (ready-made, from the showroom) or «تفصيل حسب الطلب» (made to order, with
//     optional dimensions; a design photo goes in the line's existing attachment).
//
// Line data (rfqs.items[i]):
//   color          = the colour in Arabic (one of COLORS[].ar or the buyer's own words)
//   furniture      = 'ready' | 'custom'
//   dims           = free text dimensions for a made-to-order piece («200×90×75 سم»)
// The same facts are written into items[i].specification (optionsText) so every place that shows the
// specification (supplier page, purchase order, notifications, the app) shows them with no extra code.
//
// Offer side (offers.item_prices[i]):
//   alternative    = true when the seller offers something different from the request (another colour,
//                    brand, size…); his `specification` then says what differs. Missing/false = matches.

import { getProductSpecs } from '@/types'

export const COLOR_SUBS: Set<string> = new Set([
  // furniture and joinery
  'custom_furniture', 'fitted_furniture', 'office_furniture', 'millwork', 'curtains', 'cubicles', 'kitchen_appliances',
  // paint
  'paint', 'store_paint',
  // floors and walls
  'tiles', 'marble', 'wood_floor', 'special_floor',
  // doors, windows, metalwork
  'wood_doors', 'aluminum', 'auto_doors', 'metal_features', 'store_handles',
  // sanitary
  'sanitary_ware', 'bath_accessories', 'faucets_mixers', 'shower_accessories', 'store_faucets',
  // decor lighting and switches
  'decor_lighting', 'switches',
])

export const FURNITURE_SUBS: Set<string> = new Set(['custom_furniture', 'fitted_furniture', 'office_furniture', 'millwork'])

// The dot colour is for the swatch only; the stored value is the Arabic name.
export const COLORS: { ar: string; en: string; ur: string; hex: string }[] = [
  { ar: 'أبيض', en: 'White', ur: 'سفید', hex: '#FFFFFF' },
  { ar: 'أسود', en: 'Black', ur: 'سیاہ', hex: '#1F2328' },
  { ar: 'رمادي', en: 'Grey', ur: 'سرمئی', hex: '#9AA0A6' },
  { ar: 'بيج', en: 'Beige', ur: 'بیج', hex: '#E8D9BF' },
  { ar: 'بني', en: 'Brown', ur: 'بھورا', hex: '#7A4E2D' },
  { ar: 'خشبي', en: 'Wood', ur: 'لکڑی جیسا', hex: '#B9874F' },
  { ar: 'ذهبي', en: 'Gold', ur: 'سنہری', hex: '#D4A543' },
  { ar: 'فضي', en: 'Silver', ur: 'چاندی جیسا', hex: '#C9CDD2' },
  { ar: 'أزرق', en: 'Blue', ur: 'نیلا', hex: '#2F5D9E' },
  { ar: 'أخضر', en: 'Green', ur: 'سبز', hex: '#3D7A55' },
]

export function colorLabel(ar: string, locale: string): string {
  const c = COLORS.find(x => x.ar === ar)
  if (!c) return ar
  return locale === 'en' ? c.en : locale === 'ur' ? c.ur : c.ar
}

// true when the product already asks its colour through its own spec fields
function hasOwnColorSpec(productName: string): boolean {
  try {
    return getProductSpecs(productName).some(f => f.key === 'color' || f.key === 'finish' || /اللون/.test(f.ar || ''))
  } catch { return false }
}

export function asksColor(productName: string, sub: string | null | undefined): boolean {
  return !!sub && COLOR_SUBS.has(sub) && !hasOwnColorSpec(productName)
}

export function isFurnitureSub(sub: string | null | undefined): boolean {
  return !!sub && FURNITURE_SUBS.has(sub)
}

// «اللون: أبيض، تفصيل حسب الطلب، المقاسات: 200×90 سم»: Arabic, for suppliers (translated on display)
export function optionsText(o: { color?: string; furniture?: 'ready' | 'custom'; dims?: string }): string {
  const parts: string[] = []
  const color = (o.color || '').trim()
  if (color) parts.push(`اللون: ${color}`)
  if (o.furniture === 'ready') parts.push('أثاث جاهز')
  if (o.furniture === 'custom') {
    parts.push('تفصيل حسب الطلب')
    const dims = (o.dims || '').trim()
    if (dims) parts.push(`المقاسات: ${dims}`)
  }
  return parts.join('، ')
}

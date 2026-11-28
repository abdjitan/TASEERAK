// Home buyer (owner 2026-11-28): no unit picker. The line's unit is set automatically and the
// quantity box is introduced by a natural question in that unit («كم متراً مربعاً تحتاج؟»).
// Count units (حبة/عدد/طقم…) need no question: the quantity is just a number.

type Loc = 'ar' | 'en' | 'ur' | string
type Q = { ar: string; en: string; ur: string }

const Q_BY_UNIT: Record<string, Q> = {
  'م²': { ar: 'كم متراً مربعاً تحتاج؟', en: 'How many square metres do you need?', ur: 'آپ کو کتنے مربع میٹر چاہئیں؟' },
  'م.ط': { ar: 'كم متراً تحتاج؟', en: 'How many metres do you need?', ur: 'آپ کو کتنے میٹر چاہئیں؟' },
  'متر': { ar: 'كم متراً تحتاج؟', en: 'How many metres do you need?', ur: 'آپ کو کتنے میٹر چاہئیں؟' },
  'م³': { ar: 'كم متراً مكعباً تحتاج؟', en: 'How many cubic metres do you need?', ur: 'آپ کو کتنے مکعب میٹر چاہئیں؟' },
  'جالون': { ar: 'كم جالوناً تحتاج؟', en: 'How many gallons do you need?', ur: 'آپ کو کتنے گیلن چاہئیں؟' },
  'كيس': { ar: 'كم كيساً تحتاج؟', en: 'How many bags do you need?', ur: 'آپ کو کتنی بوریاں چاہئیں؟' },
  'طن': { ar: 'كم طناً تحتاج؟', en: 'How many tonnes do you need?', ur: 'آپ کو کتنے ٹن چاہئیں؟' },
  'طن MT': { ar: 'كم طناً تحتاج؟', en: 'How many tonnes do you need?', ur: 'آپ کو کتنے ٹن چاہئیں؟' },
  'لفة': { ar: 'كم لفة تحتاج؟', en: 'How many rolls do you need?', ur: 'آپ کو کتنے رول چاہئیں؟' },
  'كرتون': { ar: 'كم كرتوناً تحتاج؟', en: 'How many cartons do you need?', ur: 'آپ کو کتنے کارٹن چاہئیں؟' },
  'لوح': { ar: 'كم لوحاً تحتاج؟', en: 'How many sheets do you need?', ur: 'آپ کو کتنی شیٹیں چاہئیں؟' },
  'لوحة': { ar: 'كم لوحاً تحتاج؟', en: 'How many sheets do you need?', ur: 'آپ کو کتنی شیٹیں چاہئیں؟' },
  'سطل': { ar: 'كم سطلاً تحتاج؟', en: 'How many buckets do you need?', ur: 'آپ کو کتنی بالٹیاں چاہئیں؟' },
  'لتر': { ar: 'كم لتراً تحتاج؟', en: 'How many litres do you need?', ur: 'آپ کو کتنے لیٹر چاہئیں؟' },
  'كغ': { ar: 'كم كيلوغراماً تحتاج؟', en: 'How many kilograms do you need?', ur: 'آپ کو کتنے کلوگرام چاہئیں؟' },
  'برميل': { ar: 'كم برميلاً تحتاج؟', en: 'How many drums do you need?', ur: 'آپ کو کتنے ڈرم چاہئیں؟' },
  'نقلة': { ar: 'كم نقلة تحتاج؟', en: 'How many truckloads do you need?', ur: 'آپ کو کتنے ٹرک لوڈ چاہئیں؟' },
  'طبلية': { ar: 'كم طبلية تحتاج؟', en: 'How many pallets do you need?', ur: 'آپ کو کتنے پیلٹ چاہئیں؟' },
  'ربطة': { ar: 'كم ربطة تحتاج؟', en: 'How many bundles do you need?', ur: 'آپ کو کتنے بنڈل چاہئیں؟' },
  'علبة': { ar: 'كم علبة تحتاج؟', en: 'How many boxes do you need?', ur: 'آپ کو کتنے ڈبے چاہئیں؟' },
  'سيخ': { ar: 'كم سيخاً تحتاج؟', en: 'How many bars do you need?', ur: 'آپ کو کتنی سلاخیں چاہئیں؟' },
  'يوم': { ar: 'كم يوماً تحتاج؟', en: 'How many days do you need?', ur: 'آپ کو کتنے دن چاہئیں؟' },
  'شهر': { ar: 'كم شهراً تحتاج؟', en: 'How many months do you need?', ur: 'آپ کو کتنے مہینے چاہئیں؟' },
  'ساعة': { ar: 'كم ساعة تحتاج؟', en: 'How many hours do you need?', ur: 'آپ کو کتنے گھنٹے چاہئیں؟' },
}
const FALLBACK: Q = { ar: 'كم تحتاج؟', en: 'How many do you need?', ur: 'آپ کو کتنا چاہیے؟' }

export function qtyQuestion(unit: string | undefined, locale: Loc): string {
  const q = (unit && Q_BY_UNIT[unit.trim()]) || FALLBACK
  return locale === 'en' ? q.en : locale === 'ur' ? q.ur : q.ar
}

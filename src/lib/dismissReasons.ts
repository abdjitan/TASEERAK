// Quick reasons a seller can pick when hiding a request («هذا الطلب لا يناسبني» / «ليس لدي»).
// One list for the dashboard and the request page. The Arabic text (`ar`) is what is stored in
// rfq_dismissals.reason, whatever the viewer's language, so admin reports group them reliably.
export type DismissReason = { ar: string; en: string; ur: string }

export const DISMISS_REASONS: DismissReason[] = [
  { ar: 'المواد غير متوفرة لدي', en: 'I do not have these materials', ur: 'یہ مال میرے پاس دستیاب نہیں' },
  { ar: 'الموقع بعيد عن نطاق توصيلي', en: 'Outside my delivery area', ur: 'میرے ڈیلیوری علاقے سے باہر' },
  { ar: 'الكمية صغيرة', en: 'The quantity is small', ur: 'مقدار کم ہے' },
  { ar: 'لا أبيع هذه المواد', en: 'Not what I sell', ur: 'میں یہ مال نہیں بیچتا' },
  { ar: 'المهلة قصيرة', en: 'The deadline is short', ur: 'مہلت کم ہے' },
]

export function dismissReasonLabel(r: DismissReason, locale: string): string {
  return locale === 'en' ? r.en : locale === 'ur' ? r.ur : r.ar
}

// «كيف عرفت عن تسعيرك؟» options (migration 336). Browser-free: shared with the mobile app.
export type HeardFrom = 'google' | 'whatsapp' | 'friend' | 'social' | 'invite' | 'other'

export const HEARD_OPTIONS: { key: HeardFrom; ar: string; en: string; ur: string }[] = [
  { key: 'google', ar: 'البحث في جوجل', en: 'Google search', ur: 'گوگل سرچ' },
  { key: 'whatsapp', ar: 'رسالة واتساب', en: 'WhatsApp message', ur: 'واٹس ایپ پیغام' },
  { key: 'friend', ar: 'صديق أو زميل', en: 'A friend or colleague', ur: 'دوست یا ساتھی' },
  { key: 'social', ar: 'مواقع التواصل الاجتماعي', en: 'Social media', ur: 'سوشل میڈیا' },
  { key: 'invite', ar: 'دعوة من تسعيرك', en: 'An invitation from Taseerak', ur: 'تسعیرک کی دعوت' },
  { key: 'other', ar: 'غير ذلك', en: 'Other', ur: 'دیگر' },
]

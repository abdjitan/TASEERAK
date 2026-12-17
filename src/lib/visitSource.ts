// First-touch visit source (migration 336): where a visitor came from the first time they opened
// the site. Kept on the device and sent with the sign-up metadata as `signup_source`; the DB
// trigger record_signup_source stores it on the profile. No personal data: only the utm_source /
// src parameter, the referring site's domain, the landing section, or 'direct'.
const KEY = 'tsk_visit_src'

export type HeardFrom = 'google' | 'whatsapp' | 'friend' | 'social' | 'invite' | 'other'

export const HEARD_OPTIONS: { key: HeardFrom; ar: string; en: string; ur: string }[] = [
  { key: 'google', ar: 'البحث في جوجل', en: 'Google search', ur: 'گوگل سرچ' },
  { key: 'whatsapp', ar: 'رسالة واتساب', en: 'WhatsApp message', ur: 'واٹس ایپ پیغام' },
  { key: 'friend', ar: 'صديق أو زميل', en: 'A friend or colleague', ur: 'دوست یا ساتھی' },
  { key: 'social', ar: 'مواقع التواصل الاجتماعي', en: 'Social media', ur: 'سوشل میڈیا' },
  { key: 'invite', ar: 'دعوة من تسعيرك', en: 'An invitation from Taseerak', ur: 'تسعیرک کی دعوت' },
  { key: 'other', ar: 'غير ذلك', en: 'Other', ur: 'دیگر' },
]

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9._:/-]/g, '').slice(0, 80)

export function captureVisitSource() {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(KEY)) return
    const q = new URLSearchParams(window.location.search)
    const utm = q.get('utm_source') || q.get('src') || q.get('source')
    let src = ''
    if (utm) src = clean(utm)
    else {
      let host = ''
      try { host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '' } catch {}
      const own = window.location.hostname.replace(/^www\./, '')
      if (host && host !== own) {
        if (/(^|\.)google\./.test(host)) src = 'google'
        else if (/(^|\.)bing\.com$/.test(host)) src = 'bing'
        else if (/whatsapp|wa\.me/.test(host)) src = 'whatsapp'
        else if (/facebook|fb\.|instagram|t\.co$|twitter|x\.com|linkedin|snapchat|tiktok|youtube/.test(host)) src = 'social:' + host
        else src = 'site:' + host
      } else if (window.location.pathname.startsWith('/join')) src = 'join_link'
      else src = 'direct'
    }
    localStorage.setItem(KEY, clean(src) || 'direct')
  } catch {}
}

export function getVisitSource(): string {
  if (typeof window === 'undefined') return ''
  try { return localStorage.getItem(KEY) || '' } catch { return '' }
}

import { NextRequest, NextResponse } from 'next/server'

// /app: one download link for invitations and posters. Android opens Google Play, iPhone/iPad the
// App Store; anything else (desktop, link-preview crawlers) gets the invite page in ?lang.
const PLAY = 'https://play.google.com/store/apps/details?id=com.taseerak.app'
const APP_STORE = 'https://apps.apple.com/sa/app/taseerak/id6838927849'

export function GET(req: NextRequest) {
  const ua = req.headers.get('user-agent') || ''
  if (/android/i.test(ua)) return NextResponse.redirect(PLAY, 302)
  if (/iphone|ipad|ipod/i.test(ua)) return NextResponse.redirect(APP_STORE, 302)
  const lang = req.nextUrl.searchParams.get('lang')
  const url = new URL('/invite', req.url)
  if (lang === 'ar' || lang === 'en' || lang === 'ur') url.searchParams.set('lang', lang)
  return NextResponse.redirect(url, 302)
}

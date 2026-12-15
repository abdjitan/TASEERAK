import { NextRequest, NextResponse } from 'next/server'

// /app: one download link for invitations and posters. Android opens Google Play, iPhone/iPad the
// App Store; anything else (desktop, link-preview crawlers) gets the seller sign-up page.
const PLAY = 'https://play.google.com/store/apps/details?id=com.taseerak.app'
const APP_STORE = 'https://apps.apple.com/sa/app/taseerak/id6838927849'

export function GET(req: NextRequest) {
  const ua = req.headers.get('user-agent') || ''
  if (/android/i.test(ua)) return NextResponse.redirect(PLAY, 302)
  if (/iphone|ipad|ipod/i.test(ua)) return NextResponse.redirect(APP_STORE, 302)
  return NextResponse.redirect(new URL('/join', req.url), 302)
}

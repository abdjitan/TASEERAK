'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getLaunchPhase } from '@/lib/launchPhase'

// Supplier-first phase (migration 325): a banner at the top of the hero invites sellers to register,
// with a waitlist link for buyers. Drawn in the page language and redrawn when the language changes.
const SUP_ID = 'tsk-supplier-phase'
function drawSupplierBanner() {
  try {
    const copy = document.querySelector('.hero-copy')
    if (!copy) return
    const lang = document.documentElement.lang
    const T = (en: string, ur: string, ar: string) => (lang === 'en' ? en : lang === 'ur' ? ur : ar)
    let el = document.getElementById(SUP_ID)
    if (!el) { el = document.createElement('div'); el.id = SUP_ID; copy.insertBefore(el, copy.firstChild) }
    el.setAttribute('style', 'margin:0 0 18px;padding:14px 16px;border-radius:16px;background:rgba(7,24,39,.72);border:1px solid rgba(212,165,67,.55);color:#fff;backdrop-filter:blur(6px)')
    el.innerHTML = ''
    const h = document.createElement('p'); h.style.cssText = 'margin:0;font-weight:800;font-size:17px;color:#F5C55B'
    h.textContent = T('Launch phase: we are welcoming suppliers first', 'آغاز کا مرحلہ: ہم پہلے سپلائرز کو خوش آمدید کہہ رہے ہیں', 'مرحلة الانطلاق: نستقبل الموردين أولاً')
    const p = document.createElement('p'); p.style.cssText = 'margin:6px 0 10px;font-size:14px;line-height:1.7;color:#E8EDF2'
    p.textContent = T('Register your shop or company for free and be among the first to receive price requests in your area.', 'اپنی دکان یا کمپنی مفت رجسٹر کریں اور اپنے علاقے میں قیمت کی درخواستیں پانے والوں میں سب سے پہلے بنیں۔', 'سجّل محلك أو شركتك مجاناً، وكن من أوائل من تصلهم طلبات التسعير في منطقتك.')
    const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center'
    const a = document.createElement('a'); a.href = '/join'; a.style.cssText = 'display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:12px;font-weight:800;background:linear-gradient(135deg,#F5C55B,#D4A543);color:#071827'
    a.textContent = T('Register as a supplier', 'سپلائر کے طور پر رجسٹر کریں', 'سجّل كمورد مجاناً')
    const b = document.createElement('a'); b.href = '/waitlist'; b.style.cssText = 'display:inline-flex;align-items:center;min-height:44px;font-weight:700;color:#fff;text-decoration:underline'
    b.textContent = T('A buyer? Join the waitlist', 'خریدار؟ انتظار کی فہرست میں شامل ہوں', 'مشترٍ؟ انضم إلى قائمة الانتظار')
    row.append(a, b); el.append(h, p, row)
  } catch {}
}

// A signed-in visitor sees «حسابي» instead of «تسجيل الدخول» + «ابدأ الآن» in the top bar
// (round-5 UX-128). The landing is static HTML, so the swap is done on its elements: the sign-in
// link is hidden and the «start» button becomes «My account» (its i18n key changes too, so a
// language switch keeps it). /login sends a signed-in user to their own home.
function markSignedIn() {
  try {
    document.querySelectorAll<HTMLElement>('a.js-login').forEach(a => { a.hidden = true; a.style.display = 'none' })
    document.querySelectorAll<HTMLAnchorElement>('header a[data-i18n="register"], nav a[data-i18n="register"], .nav a[data-i18n="register"]').forEach(a => {
      a.setAttribute('data-i18n', 'my_account')
      a.href = '/login'
      const lang = document.documentElement.lang
      a.textContent = lang === 'en' ? 'My account' : lang === 'ur' ? 'میرا اکاؤنٹ' : 'حسابي'
    })
  } catch {}
}

// Loads the design's landing script (canvas animation + i18n + scroll-reveal)
// and then fires DOMContentLoaded so its boot handler runs regardless of whether
// the page arrived via a full load or client-side navigation.
export default function LandingBoot() {
  useEffect(() => {
    let signedIn = false
    createClient().auth.getSession().then(({ data }: any) => {
      signedIn = !!data?.session
      if (signedIn) markSignedIn()
    }, () => {})
    let langObs: MutationObserver | null = null
    getLaunchPhase().then(ph => {
      if (ph !== 'suppliers') return
      drawSupplierBanner()
      langObs = new MutationObserver(() => drawSupplierBanner())
      langObs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    }, () => {})
    const id = 'taseerak-landing-app'
    if (document.getElementById(id)) return () => langObs?.disconnect()
    const s = document.createElement('script')
    s.id = id
    s.src = '/design/app.js'
    s.onload = () => {
      try { document.dispatchEvent(new Event('DOMContentLoaded')) } catch {}
      if (signedIn) markSignedIn()
    }
    document.body.appendChild(s)
    return () => langObs?.disconnect()
  }, [])
  return null
}

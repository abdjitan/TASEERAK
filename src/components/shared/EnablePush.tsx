'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from '@/i18n'
import { pushSupported, pushPermission, enablePush, disablePush, type PushState } from '@/lib/push'
import Glyph from '@/components/shared/Glyph'

const isIosBrowser = () => { try { const n: any = navigator; return /iPhone|iPad|iPod/i.test(n.userAgent) && !n.standalone && !window.matchMedia('(display-mode: standalone)').matches } catch { return false } }

// زر تفعيل إشعارات المتصفح. variant='card' للإعدادات، variant='nudge' للافتة باللوحة.
export default function EnablePush({ variant = 'card', iosHint = false }: { variant?: 'card' | 'nudge'; iosHint?: boolean }) {
  const [state, setState] = useState<PushState>('default')
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // the nudge can be put off for 14 days on this device
  const [later, setLater] = useState(false)
  const { locale } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)

  useEffect(() => {
    setState(pushPermission())
    try { const t = Number(localStorage.getItem('tsk_push_later') || 0); if (t && Date.now() - t < 14 * 864e5) setLater(true) } catch {}
    ;(async () => {
      if (!pushSupported()) return
      try {
        const reg = await navigator.serviceWorker.getRegistration()
        const sub = await reg?.pushManager.getSubscription()
        setSubscribed(!!sub)
      } catch (_) { /* ignore */ }
    })()
  }, [])

  async function turnOn() {
    setBusy(true); setErr('')
    const r = await enablePush()
    setBusy(false)
    setState(pushPermission())
    if (r.ok) { setSubscribed(true); return }
    setErr(r.error === 'denied' ? L('Notifications are blocked — allow them from the lock icon next to the address.', 'نوٹیفکیشن بلاک ہیں — ایڈریس کے ساتھ تالے کے نشان سے اجازت دیں۔', 'الإشعارات محظورة — اسمح بها من رمز القفل بجانب الرابط.')
      : r.error === 'dismissed' ? L('The browser did not show the request. Allow notifications from the lock icon next to the address, then try again.', 'براؤزر نے درخواست نہیں دکھائی۔ ایڈریس کے ساتھ تالے سے اجازت دیں، پھر دوبارہ کوشش کریں۔', 'لم يعرض المتصفح طلب الإذن. اسمح بالإشعارات من رمز القفل بجانب الرابط ثم حاول مجدداً.')
      : L('This browser could not turn on notifications. Try Chrome or Edge, or use the Taseerak app.', 'یہ براؤزر نوٹیفکیشن آن نہیں کر سکا۔ کروم یا ایج آزمائیں، یا تسعیرک ایپ استعمال کریں۔', 'تعذّر تفعيل الإشعارات في هذا المتصفح. جرّب كروم أو إيدج، أو استخدم تطبيق تسعيرك.'))
  }
  function putOff() { setLater(true); try { localStorage.setItem('tsk_push_later', String(Date.now())) } catch {} }
  async function turnOff() {
    setBusy(true); await disablePush(); setBusy(false); setSubscribed(false)
  }

  if (!pushSupported()) {
    // iPhone Safari: web push works only once the site is added to the Home Screen (owner 2026-12-06)
    if (variant === 'nudge' && iosHint && !later && isIosBrowser()) return (
      <div className="mb-4 flex items-stretch gap-2">
        <div className="flex-1 rounded-2xl p-4 text-white" style={{ background: 'linear-gradient(120deg,#071827,#102E45)' }}>
          <div className="font-extrabold text-sm"><Glyph e="🔔" /> {L('Get new requests as alerts on your iPhone', 'آئی فون پر نئی درخواستوں کے الرٹ پائیں', 'لتصلك الطلبات الجديدة كتنبيهات على الآيفون')}</div>
          <div className="text-[12px] text-[#E8EDF2] mt-1 leading-relaxed">{L('Tap the Share button in Safari, choose «Add to Home Screen», then open Taseerak from its icon and turn on alerts.', 'سفاری میں شیئر بٹن دبائیں، «Add to Home Screen» چنیں، پھر آئیکن سے تسعیرک کھول کر الرٹ آن کریں۔', 'اضغط زر المشاركة في سفاري، واختر «إضافة إلى الشاشة الرئيسية»، ثم افتح تسعيرك من أيقونته وفعّل التنبيهات.')}</div>
        </div>
        <button type="button" onClick={putOff} className="shrink-0 min-h-[44px] rounded-2xl px-3 text-[13px] font-bold border border-gray-200 bg-white text-gray-600 hover:text-gray-800">{L('Later', 'بعد میں', 'لاحقاً')}</button>
      </div>
    )
    if (variant === 'nudge') return null
    return <div className="text-xs text-gray-400"><Glyph e="🔔" /> {L('Browser notifications are not supported on this device/browser.', 'اس ڈیوائس/براؤزر پر براؤزر نوٹیفکیشن کی سہولت نہیں ہے۔', 'إشعارات المتصفح غير مدعومة على هذا الجهاز/المتصفح.')}</div>
  }

  const active = state === 'granted' && subscribed

  if (variant === 'nudge') {
    if (active || state === 'denied' || later) return null
    return (
      <div className="mb-4">
      <div className="flex items-stretch gap-2">
      <button onClick={turnOn} disabled={busy} className="flex-1 flex items-center justify-between gap-3 rounded-2xl p-4 text-white hover:shadow-lg transition-shadow disabled:opacity-60" style={{ background: 'linear-gradient(120deg,#071827,#102E45)' }}>
        <div className="text-start">
          <div className="font-extrabold text-sm"><Glyph e="🔔" /> {L('Turn on browser notifications', 'براؤزر نوٹیفکیشن آن کریں', 'فعّل إشعارات المتصفح')}</div>
          <div className="text-[12px] text-[#E8EDF2] mt-0.5">{L('Get new requests and offers instantly, even when the app is closed.', 'نئی درخواستیں اور آفرز فوراً ملیں گی، چاہے ایپ بند ہو۔', 'لتصلك الطلبات والعروض الجديدة فوراً حتى والتطبيق مغلق.')}</div>
        </div>
        <span className="shrink-0 text-sm font-bold rounded-full px-3 py-1.5 bg-[#D4A543] text-[#071827]">{busy ? '...' : L('Turn on', 'آن کریں', 'تفعيل')}</span>
      </button>
      <button type="button" onClick={putOff} className="shrink-0 min-h-[44px] rounded-2xl px-3 text-[13px] font-bold border border-gray-200 bg-white text-gray-600 hover:text-gray-800">{L('Later', 'بعد میں', 'لاحقاً')}</button>
      </div>
      {err && <p role="alert" className="text-xs font-semibold text-warn-text mt-2">{err}</p>}
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div>
        <div className="text-sm font-bold text-gray-700"><Glyph e="🔔" /> {L('Browser notifications', 'براؤزر نوٹیفکیشن', 'إشعارات المتصفح')}</div>
        <div className="text-[12px] text-gray-600 mt-0.5">
          {active ? L('On — you will get alerts even when the app is closed.', 'آن ہے — ایپ بند ہونے پر بھی الرٹ ملیں گے۔', 'مُفعّلة — ستصلك التنبيهات حتى والتطبيق مغلق.')
            : state === 'denied' ? L('Blocked — allow them in your browser site settings.', 'بلاک ہے — اپنے براؤزر کی سائٹ سیٹنگز سے آن کریں۔', 'محظورة — فعّلها من إعدادات الموقع في متصفحك.')
            : L('Turn them on to get new requests and offers instantly.', 'آن کریں تاکہ نئی درخواستیں اور آفرز فوراً ملیں۔', 'فعّلها لتصلك الطلبات والعروض الجديدة فوراً.')}
        </div>
      </div>
      {active ? (
        <button onClick={turnOff} disabled={busy} className="min-h-[44px] text-[13px] px-4 rounded-xl font-bold border border-gray-200 text-gray-600 disabled:opacity-50">{busy ? '...' : L('Turn off', 'بند کریں', 'إيقاف')}</button>
      ) : state !== 'denied' ? (
        <button onClick={turnOn} disabled={busy} className="min-h-[44px] text-[13px] px-4 rounded-xl font-bold text-white disabled:opacity-50" style={{ background: '#0B2438' }}>{busy ? '...' : L('Turn on', 'آن کریں', 'تفعيل')}</button>
      ) : null}
      {err && <p role="alert" className="basis-full text-xs font-semibold text-warn-text">{err}</p>}
    </div>
  )
}

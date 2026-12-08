'use client'
// A buyer invite link (/buyer-invite/<token>, migration 325). During the supplier-first phase it lets the
// owner's contacts sign up and send requests. The token is kept on the device and redeemed once a session
// exists (AppShell / quick page). Signed in already: redeemed now, then on to the request page.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import LanguageSwitcher from '@/components/shared/LanguageSwitcher'
import { rememberBuyerInvite, redeemPendingInvite, forgetLaunchPhase } from '@/lib/launchPhase'

export default function BuyerInvitePage() {
  const params = useParams()
  const token = String(params?.token || '')
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [state, setState] = useState<'loading' | 'valid' | 'invalid' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const sb = createClient()
        const { data, error } = await sb.rpc('check_buyer_invite', { p_token: token })
        if (error) throw error
        if (!alive) return
        if (!data) { setState('invalid'); return }
        rememberBuyerInvite(token)
        forgetLaunchPhase()
        const { data: { session } } = await sb.auth.getSession()
        if (session) { await redeemPendingInvite(); window.location.href = '/contractor/rfq/quick'; return }
        setState('valid')
      } catch { if (alive) setState('error') }
    })()
    return () => { alive = false }
  }, [token])

  return (
    <main dir={dir} className="min-h-screen bg-[#F7F8FA] grid place-items-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Link href="/"><img src="/taseerak-metallic-logo.webp" alt={L('Taseerak', 'تسعیرک', 'تسعيرك')} className="h-12 w-auto" /></Link>
          <LanguageSwitcher variant="minimal" />
        </div>
        {state === 'loading' && <p className="text-sm text-gray-600">{L('Checking the invitation…', 'دعوت چیک ہو رہی ہے…', 'جارٍ التحقق من الدعوة…')}</p>}
        {state === 'invalid' && (
          <div role="alert" className="space-y-3">
            <p className="font-extrabold text-navy">{L('This invitation is not valid', 'یہ دعوت درست نہیں', 'الدعوة غير صالحة')}</p>
            <p className="text-sm text-gray-600">{L('It may have been used up or stopped. You can join the waitlist instead.', 'یہ استعمال ہو چکی یا بند ہو سکتی ہے۔ آپ انتظار کی فہرست میں شامل ہو سکتے ہیں۔', 'ربما استُنفدت أو أوقفت. يمكنك الانضمام إلى قائمة الانتظار بدلاً منها.')}</p>
            <Link href="/waitlist" className="btn-orange text-sm inline-flex">{L('Join the waitlist', 'انتظار کی فہرست', 'قائمة الانتظار')}</Link>
          </div>
        )}
        {state === 'error' && (
          <div role="alert" className="space-y-3">
            <p className="text-sm text-gray-700">{L('Could not check the invitation because of the connection.', 'کنکشن کی وجہ سے دعوت چیک نہیں ہو سکی۔', 'تعذّر التحقق من الدعوة بسبب الاتصال.')}</p>
            <button type="button" onClick={() => window.location.reload()} className="btn-orange text-sm">{L('Try again', 'دوبارہ کوشش کریں', 'أعد المحاولة')}</button>
          </div>
        )}
        {state === 'valid' && (
          <div className="space-y-3">
            <p className="text-xl font-extrabold text-navy">{L('You are invited to Taseerak', 'آپ کو تسعیرک میں مدعو کیا گیا ہے', 'أنت مدعوّ إلى تسعيرك')}</p>
            <p className="text-sm text-gray-600">{L('Create your free buyer account, send your request, and compare offers from several suppliers.', 'اپنا مفت خریدار اکاؤنٹ بنائیں، درخواست بھیجیں، اور کئی سپلائرز کی آفرز کا موازنہ کریں۔', 'أنشئ حسابك المجاني كمشترٍ، وأرسل طلبك، وقارن عروض عدة موردين.')}</p>
            <div className="flex flex-col gap-2">
              <Link href="/register?role=contractor" className="btn-orange text-sm justify-center">{L('Create my account', 'میرا اکاؤنٹ بنائیں', 'أنشئ حسابي')}</Link>
              <Link href="/login?next=/contractor/rfq/quick" className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl text-sm font-bold border border-[#0B2438] text-[#0B2438]">{L('I have an account', 'میرا اکاؤنٹ ہے', 'لدي حساب')}</Link>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

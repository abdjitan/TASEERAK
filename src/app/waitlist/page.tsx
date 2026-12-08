'use client'
// Buyer waitlist page (migration 325), linked from the home page during the supplier-first phase.
import Link from 'next/link'
import { useTranslation } from '@/i18n'
import LanguageSwitcher from '@/components/shared/LanguageSwitcher'
import WaitlistForm from '@/components/shared/WaitlistForm'

export default function WaitlistPage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  return (
    <main dir={dir} className="min-h-screen bg-[#F7F8FA] grid place-items-center p-4">
      <div className="w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Link href="/"><img src="/taseerak-metallic-logo.webp" alt={L('Taseerak', 'تسعیرک', 'تسعيرك')} className="h-12 w-auto" /></Link>
          <LanguageSwitcher variant="minimal" />
        </div>
        <WaitlistForm locale={locale} />
        <p className="text-sm text-gray-600 text-center">
          {L('A shop or supplier?', 'دکان یا سپلائر؟', 'صاحب محل أو مورد؟')}{' '}
          <Link href="/join" className="font-extrabold text-[#9D7425] underline">{L('Register as a supplier', 'سپلائر کے طور پر رجسٹر کریں', 'سجّل كمورد')}</Link>
        </p>
      </div>
    </main>
  )
}

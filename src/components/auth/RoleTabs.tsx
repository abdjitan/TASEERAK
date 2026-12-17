'use client'
// Who is signing up, shown first and big (owner 2026-12-17): two cards, seller and buyer, each with a
// navy medallion and a metallic gold ring, in the brand's style (no cartoon art).
// In the supplier-first phase the buyer card leads to the waitlist, and says so.
import { Store, ClipboardList } from 'lucide-react'

type Role = 'supplier' | 'contractor'

function Medallion({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <span className="relative block w-[72px] h-[72px] sm:w-20 sm:h-20 mx-auto">
      <svg viewBox="0 0 80 80" className="absolute inset-0 w-full h-full" aria-hidden>
        <defs>
          <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F8DC8C" /><stop offset=".35" stopColor="#D4A543" />
            <stop offset=".6" stopColor="#9D7425" /><stop offset="1" stopColor="#F5C55B" />
          </linearGradient>
          <radialGradient id={`${id}-disc`} cx=".35" cy=".3" r=".8">
            <stop offset="0" stopColor="#174062" /><stop offset=".55" stopColor="#0B2438" /><stop offset="1" stopColor="#061420" />
          </radialGradient>
        </defs>
        <circle cx="40" cy="40" r="37" fill={`url(#${id}-disc)`} stroke={`url(#${id}-ring)`} strokeWidth="4" />
        <circle cx="40" cy="40" r="31" fill="none" stroke="#D4A543" strokeOpacity=".35" strokeWidth="1" />
        <path d="M14 30 A28 28 0 0 1 52 13" fill="none" stroke="#FFFFFF" strokeOpacity=".12" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="absolute inset-0 grid place-items-center" style={{ color: '#F1CF79' }}>{children}</span>
    </span>
  )
}

export default function RoleTabs({ value, onChange, locale, supplierPhase }: {
  value: Role; onChange: (r: Role) => void; locale: string; supplierPhase: boolean
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const tabs: { k: Role; title: string; sub: string; icon: React.ReactNode }[] = [
    { k: 'supplier', title: L('Supplier', 'سپلائر', 'مورد'), sub: L('I sell or price materials', 'میں سامان بیچتا یا قیمت دیتا ہوں', 'أبيع المواد أو أسعّرها'),
      icon: <Store className="w-8 h-8 sm:w-9 sm:h-9" strokeWidth={1.5} aria-hidden /> },
    { k: 'contractor', title: L('Buyer', 'خریدار', 'مشتري'), sub: supplierPhase ? L('Waitlist for now', 'فی الحال انتظار کی فہرست', 'قائمة الانتظار حالياً') : L('I request prices', 'میں قیمتیں منگواتا ہوں', 'أطلب الأسعار'),
      icon: <ClipboardList className="w-8 h-8 sm:w-9 sm:h-9" strokeWidth={1.5} aria-hidden /> },
  ]
  return (
    <div role="radiogroup" aria-label={L('Account type', 'اکاؤنٹ کی قسم', 'نوع الحساب')} className="grid grid-cols-2 gap-3 mb-6">
      {tabs.map(t => {
        const on = value === t.k
        return (
          <button key={t.k} type="button" role="radio" aria-checked={on} onClick={() => onChange(t.k)}
            className={`relative rounded-2xl border p-4 text-center transition-all ${on
              ? 'border-[#D4A543] bg-gradient-to-b from-[#0B2438] to-[#071827] shadow-[0_10px_28px_-12px_rgba(7,24,39,.65)]'
              : 'border-gray-200 bg-white hover:border-[#D4A543]/70'}`}>
            <Medallion id={`rt-${t.k}`}>{t.icon}</Medallion>
            <span className={`block mt-2.5 text-base font-extrabold ${on ? 'text-[#F5C55B]' : 'text-navy'}`}>{t.title}</span>
            <span className={`block text-[12px] mt-0.5 ${on ? 'text-[#C7CED6]' : 'text-ink-2'}`}>{t.sub}</span>
            {on && <span className="absolute top-2.5 start-2.5 w-5 h-5 rounded-full grid place-items-center" style={{ background: '#D4A543' }} aria-hidden>
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="#071827" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
            </span>}
          </button>
        )
      })}
    </div>
  )
}

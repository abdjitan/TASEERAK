'use client'
// Who is signing up, shown first and big (owner 2026-12-17): two illustrated tabs, seller and buyer.
// In the supplier-first phase the buyer tab leads to the waitlist, and says so.

type Role = 'supplier' | 'contractor'

function SellerArt() {
  return (
    <svg viewBox="0 0 96 72" className="w-full h-full" aria-hidden>
      <defs>
        <linearGradient id="rt-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F5C55B" /><stop offset="1" stopColor="#D4A543" /></linearGradient>
      </defs>
      <rect x="14" y="30" width="68" height="36" rx="3" fill="#102E45" />
      <path d="M10 30 L18 14 H78 L86 30 Z" fill="url(#rt-gold)" />
      <path d="M10 30 q8.5 8 17 0 q8.5 8 17 0 q8.5 8 17 0 q8.5 8 17 0 q4 4 8 0" fill="none" stroke="#9D7425" strokeWidth="2" />
      <rect x="22" y="40" width="22" height="26" rx="2" fill="#0B2438" stroke="#D4A543" strokeWidth="1.5" />
      <rect x="50" y="40" width="24" height="14" rx="2" fill="#0B2438" stroke="#D4A543" strokeWidth="1.5" />
      <rect x="54" y="45" width="6" height="9" fill="#F5C55B" opacity=".8" />
      <rect x="62" y="47" width="8" height="7" fill="#F5C55B" opacity=".55" />
      <g transform="translate(66 6) rotate(18)">
        <path d="M0 0 h16 l6 7 -6 7 h-16 z" fill="#FFFFFF" stroke="#D4A543" strokeWidth="1.5" />
        <circle cx="16" cy="7" r="1.8" fill="#D4A543" />
        <text x="7" y="10" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#0B2438">ر.س</text>
      </g>
    </svg>
  )
}

function BuyerArt() {
  return (
    <svg viewBox="0 0 96 72" className="w-full h-full" aria-hidden>
      <rect x="18" y="10" width="40" height="52" rx="4" fill="#FFFFFF" stroke="#102E45" strokeWidth="2" />
      <rect x="30" y="6" width="16" height="8" rx="2" fill="#D4A543" />
      {[22, 32, 42, 52].map((y, i) => (
        <g key={y}>
          <circle cx="27" cy={y} r="2.4" fill={i < 2 ? '#0F6E56' : '#CBD3DB'} />
          <rect x="33" y={y - 2} width={i % 2 ? 16 : 20} height="4" rx="2" fill="#CBD3DB" />
        </g>
      ))}
      <g transform="translate(54 30)">
        <rect x="0" y="0" width="30" height="12" rx="3" fill="#102E45" />
        <rect x="4" y="16" width="30" height="12" rx="3" fill="url(#rt-gold2)" />
        <defs><linearGradient id="rt-gold2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F5C55B" /><stop offset="1" stopColor="#D4A543" /></linearGradient></defs>
        <rect x="4" y="3.5" width="14" height="5" rx="2.5" fill="#F5C55B" />
        <rect x="8" y="19.5" width="14" height="5" rx="2.5" fill="#0B2438" />
        <circle cx="30" cy="22" r="7" fill="#0F6E56" stroke="#FFFFFF" strokeWidth="2" />
        <path d="M26.5 22 l2.5 2.5 4.5 -5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  )
}

export default function RoleTabs({ value, onChange, locale, supplierPhase }: {
  value: Role; onChange: (r: Role) => void; locale: string; supplierPhase: boolean
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const tabs: { k: Role; title: string; sub: string; art: React.ReactNode }[] = [
    { k: 'supplier', title: L('Supplier', 'سپلائر', 'مورد'), sub: L('I sell or price materials', 'میں سامان بیچتا یا قیمت دیتا ہوں', 'أبيع المواد أو أسعّرها'), art: <SellerArt /> },
    { k: 'contractor', title: L('Buyer', 'خریدار', 'مشترٍ'), sub: supplierPhase ? L('Waitlist for now', 'فی الحال انتظار کی فہرست', 'قائمة الانتظار حالياً') : L('I request prices', 'میں قیمتیں منگواتا ہوں', 'أطلب الأسعار'), art: <BuyerArt /> },
  ]
  return (
    <div role="radiogroup" aria-label={L('Account type', 'اکاؤنٹ کی قسم', 'نوع الحساب')} className="grid grid-cols-2 gap-3 mb-5">
      {tabs.map(t => {
        const on = value === t.k
        return (
          <button key={t.k} type="button" role="radio" aria-checked={on} onClick={() => onChange(t.k)}
            className={`relative rounded-2xl border-2 p-3 text-center transition-all ${on ? 'border-[#D4A543] bg-gradient-to-b from-[#FFF8E6] to-white shadow-[0_6px_18px_-8px_rgba(212,165,67,.55)]' : 'border-gray-200 bg-white opacity-75 hover:opacity-100 hover:border-[#D4A543]/60'}`}>
            {on && <span className="absolute top-2 start-2 w-5 h-5 rounded-full grid place-items-center" style={{ background: '#0F6E56' }} aria-hidden>
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
            </span>}
            <span className="block h-16 sm:h-20 mx-auto max-w-[120px]">{t.art}</span>
            <span className="block mt-1 text-base font-extrabold text-navy">{t.title}</span>
            <span className="block text-[12px] text-ink-2">{t.sub}</span>
          </button>
        )
      })}
    </div>
  )
}

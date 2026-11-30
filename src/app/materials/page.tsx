import type { Metadata } from 'next'
import Link from 'next/link'
import PublicHeader from '@/components/public/PublicHeader'
import PublicFooter from '@/components/public/PublicFooter'
import { PUBLIC_SECTIONS, sectionCatalog, totalPublicProducts, jsonLd } from '@/lib/publicCatalog'
import { siteUrl } from '@/lib/siteUrl'

// «دليل المواد»: the public, indexable catalog (owner 2026-11-30, search + AI visibility)
export const revalidate = 86400

export const metadata: Metadata = {
  title: 'دليل مواد البناء — اطلب عروض أسعار من عدة موردين في السعودية | تسعيرك',
  description: 'تصفّح مواد البناء والتشطيب والكهرباء والسباكة والتكييف والعدد والآليات، واطلب تسعير أي مادة مجاناً لتصلك عروض أسعار من عدة موردين في منطقتك، شاملة ضريبة القيمة المضافة.',
  alternates: { canonical: '/materials' },
  robots: { index: false, follow: true }, // owner 2026-11-30: Google shows only the home page
  openGraph: { title: 'دليل مواد البناء | تسعيرك', description: 'اطلب تسعير أي مادة بناء من عدة موردين في السعودية مجاناً.', url: '/materials' },
}

export default function MaterialsIndex() {
  const base = siteUrl()
  const total = totalPublicProducts()
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'تسعيرك', item: base },
        { '@type': 'ListItem', position: 2, name: 'دليل المواد', item: `${base}/materials` },
      ] },
      { '@type': 'ItemList', name: 'أقسام مواد البناء في تسعيرك', itemListElement: PUBLIC_SECTIONS.map((s, i) => ({
        '@type': 'ListItem', position: i + 1, name: s.ar, url: `${base}/materials/${s.key}` })) },
    ],
  }
  return (
    <div className="min-h-screen bg-[#F7F8FA]" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <PublicHeader />
      <main className="max-w-4xl mx-auto px-4 py-8">
        <nav aria-label="مسار التنقل" className="text-[13px] text-gray-500 mb-3"><Link href="/" className="hover:underline">الرئيسية</Link> / <span>دليل المواد</span></nav>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#071827] leading-snug">دليل مواد البناء</h1>
        <p className="mt-3 text-[15px] text-gray-700 leading-relaxed">
          تسعيرك منصة سعودية لطلب عروض أسعار مواد البناء. اختر المادة التي تحتاجها من بين أكثر من {total.toLocaleString('en-US')} مادة،
          وأرسل طلب تسعير واحداً مجاناً، فيصلك أكثر من عرض سعر من موردين ومحلات في منطقتك، والأسعار شاملة ضريبة القيمة المضافة.
        </p>
        <div className="mt-6 grid sm:grid-cols-2 gap-3">
          {PUBLIC_SECTIONS.map(s => {
            const c = sectionCatalog(s.key)
            return (
              <Link key={s.key} href={`/materials/${s.key}`} className="block bg-white rounded-2xl border border-gray-100 p-4 hover:border-[#D4A543] transition-colors">
                <h2 className="font-extrabold text-[#0B2438] text-[17px]">{s.ar}</h2>
                <p className="text-[13px] text-gray-600 mt-1 leading-relaxed">{s.hint.ar}</p>
                <p className="text-[12px] text-[#8F6820] font-bold mt-2">{c.products.length.toLocaleString('en-US')} مادة · {c.groups.length} مجموعة</p>
              </Link>
            )
          })}
        </div>
        <section className="mt-8 bg-white rounded-2xl border border-gray-100 p-5">
          <h2 className="font-extrabold text-[#0B2438] text-lg">كيف تحصل على أسعار موادك؟</h2>
          <ol className="mt-3 space-y-2 text-[14px] text-gray-700 leading-relaxed list-decimal ps-5">
            <li>اكتب ما تحتاجه، أو صوّر قائمة المواد، أو اخترها من الدليل، وحدّد الكمية ومدينة التسليم.</li>
            <li>يصل طلبك إلى الموردين المتخصصين في هذه المواد في منطقتك، فيرسلون أسعارهم شاملة الضريبة.</li>
            <li>قارن العروض واختر الأنسب لكل مادة، ثم تابع الصفقة والتوصيل من صفحة الطلب.</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/contractor/rfq/quick" className="inline-flex items-center min-h-[44px] px-5 rounded-xl font-bold text-[#071827]" style={{ background: '#D4A543' }}>اطلب تسعيراً مجاناً</Link>
            <Link href="/faq" className="inline-flex items-center min-h-[44px] px-4 rounded-xl font-bold text-[#0B2438] border border-gray-200 bg-white">الأسئلة الشائعة</Link>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  )
}

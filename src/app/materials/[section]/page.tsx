import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import PublicHeader from '@/components/public/PublicHeader'
import PublicFooter from '@/components/public/PublicFooter'
import { PUBLIC_SECTIONS, sectionInfo, sectionCatalog, productPath, requestHref, jsonLd } from '@/lib/publicCatalog'
import type { BrowseSection } from '@/lib/browseCategories'
import { siteUrl } from '@/lib/siteUrl'

export const revalidate = 86400
export const dynamicParams = false

export function generateStaticParams() {
  return PUBLIC_SECTIONS.map(s => ({ section: s.key }))
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params
  const s = sectionInfo(section)
  if (!s) return {}
  return {
    title: `${s.ar}: اطلب عروض أسعار من عدة موردين | تسعيرك`,
    description: `أسعار ${s.hint.ar} من موردين ومحلات في السعودية. أرسل طلب تسعير مجاناً على تسعيرك وقارن العروض شاملة الضريبة.`,
    alternates: { canonical: `/materials/${s.key}` },
    robots: { index: false, follow: true }, // owner 2026-11-30: Google shows only the home page
    openGraph: { title: `${s.ar} | تسعيرك`, url: `/materials/${s.key}` },
  }
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params
  const s = sectionInfo(section)
  if (!s) notFound()
  const { groups, products } = sectionCatalog(s.key as BrowseSection)
  const base = siteUrl()
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'تسعيرك', item: base },
        { '@type': 'ListItem', position: 2, name: 'دليل المواد', item: `${base}/materials` },
        { '@type': 'ListItem', position: 3, name: s.ar, item: `${base}/materials/${s.key}` },
      ] },
      { '@type': 'CollectionPage', name: s.ar, url: `${base}/materials/${s.key}`, inLanguage: 'ar',
        description: `اطلب عروض أسعار ${s.hint.ar} من عدة موردين في السعودية.`,
        isPartOf: { '@type': 'WebSite', name: 'تسعيرك', url: base } },
    ],
  }
  return (
    <div className="min-h-screen bg-[#F7F8FA]" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <PublicHeader />
      <main className="max-w-4xl mx-auto px-4 py-8">
        <nav aria-label="مسار التنقل" className="text-[13px] text-gray-500 mb-3">
          <Link href="/" className="hover:underline">الرئيسية</Link> / <Link href="/materials" className="hover:underline">دليل المواد</Link> / <span>{s.ar}</span>
        </nav>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#071827] leading-snug">{s.ar}</h1>
        <p className="mt-3 text-[15px] text-gray-700 leading-relaxed">
          {s.hint.ar}. اختر المادة لتعرف مواصفاتها الشائعة ووحدة طلبها، ثم أرسل طلب تسعير مجاناً، فيرد عليك الموردون المتخصصون في منطقتك بأسعارهم شاملة الضريبة.
          يضم هذا القسم {products.length.toLocaleString('en-US')} مادة.
        </p>
        <Link href={requestHref(s.key)} className="mt-4 inline-flex items-center min-h-[44px] px-5 rounded-xl font-bold text-[#071827]" style={{ background: '#D4A543' }}>اطلب تسعير مواد هذا القسم</Link>
        <div className="mt-6 space-y-4">
          {groups.map(g => (
            <section key={g.group} className="bg-white rounded-2xl border border-gray-100 p-4">
              <h2 className="font-extrabold text-[#0B2438] text-[16px]">{g.ar} <span className="text-[12px] font-semibold text-gray-500">({g.items.length})</span></h2>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {products.filter(p => p.group === g.group).map(p => (
                  <li key={p.slug}><Link href={productPath(s.key, p)} className="inline-flex items-center min-h-[36px] px-3 rounded-lg bg-gray-50 border border-gray-100 text-[13px] text-[#0B2438] hover:border-[#D4A543]">{p.name}</Link></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <nav aria-label="أقسام أخرى" className="mt-8">
          <h2 className="font-bold text-[#0B2438] mb-2">أقسام أخرى</h2>
          <div className="flex flex-wrap gap-2">
            {PUBLIC_SECTIONS.filter(x => x.key !== s.key).map(x => (
              <Link key={x.key} href={`/materials/${x.key}`} className="inline-flex items-center min-h-[40px] px-3 rounded-lg bg-white border border-gray-200 text-[13px] font-semibold text-[#0B2438]">{x.ar}</Link>
            ))}
          </div>
        </nav>
      </main>
      <PublicFooter />
    </div>
  )
}

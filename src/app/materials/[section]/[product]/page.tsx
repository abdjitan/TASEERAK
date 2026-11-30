import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import PublicHeader from '@/components/public/PublicHeader'
import PublicFooter from '@/components/public/PublicFooter'
import { sectionInfo, sectionCatalog, findProduct, productPath, publicImagePath, requestHref, jsonLd } from '@/lib/publicCatalog'
import type { BrowseSection } from '@/lib/browseCategories'
import { getProductSpecs, getDefaultUnit, getProductLabel } from '@/types'
import { siteUrl } from '@/lib/siteUrl'

// one public page per catalog material (owner 2026-11-30). Rendered on first visit, then cached a day.
export const revalidate = 86400
export const dynamicParams = true
export function generateStaticParams() { return [] as { section: string; product: string }[] }

type P = { params: Promise<{ section: string; product: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { section, product } = await params
  const p = findProduct(section, product)
  const s = sectionInfo(section)
  if (!p || !s) return {}
  const en = getProductLabel(p.name, 'en')
  return {
    title: `سعر ${p.name}: اطلب عروض أسعار من عدة موردين | تسعيرك`,
    description: `تبحث عن سعر ${p.name} في السعودية؟ أرسل طلب تسعير مجاناً على تسعيرك، فيصلك أكثر من عرض من موردين متخصصين في ${p.groupAr} في منطقتك، شامل ضريبة القيمة المضافة.${en !== p.name ? ` (${en})` : ''}`,
    alternates: { canonical: productPath(s.key, p) },
    robots: { index: false, follow: true }, // owner 2026-11-30: Google shows only the home page
    openGraph: { title: `سعر ${p.name} | تسعيرك`, url: productPath(s.key, p), images: [publicImagePath(s.key, p)] },
  }
}

export default async function ProductPage({ params }: P) {
  const { section, product } = await params
  const s = sectionInfo(section)
  const p = findProduct(section, product)
  if (!s || !p) notFound()
  const base = siteUrl()
  const url = `${base}${productPath(s.key, p)}`
  const en = getProductLabel(p.name, 'en')
  const unit = getDefaultUnit(p.name, p.sector)
  const specs = getProductSpecs(p.name).filter(f => f.key !== 'unit' && f.options.length)
  const unitField = getProductSpecs(p.name).find(f => f.key === 'unit')
  const units = unitField?.options?.length ? unitField.options : unit ? [unit] : []
  const related = sectionCatalog(s.key as BrowseSection).products.filter(x => x.group === p.group && x.slug !== p.slug).slice(0, 16)
  const img = `${base}${publicImagePath(s.key, p)}`

  const faq: [string, string][] = [
    [`كيف أعرف سعر ${p.name} اليوم؟`, `أرسل طلب تسعير على تسعيرك تذكر فيه الكمية ومدينة التسليم${specs.length ? ' والمواصفات التي تريدها' : ''}. يصل الطلب إلى الموردين المتخصصين في ${p.groupAr} في منطقتك، فيرسلون أسعارهم، وتقارن بينها وتختار الأنسب.`],
    ['هل الأسعار شاملة الضريبة؟', 'نعم. كل سعر يظهر للمشتري على تسعيرك شامل ضريبة القيمة المضافة (15%)، مع توضيح التوصيل أو الاستلام من المحل.'],
    ['هل الخدمة مجانية؟', 'طلب التسعير مجاني للمشتري، ولا يلزمك قبول أي عرض.'],
    ...(units.length ? [[`بأي وحدة يُطلب ${p.name}؟`, `الوحدة الشائعة: ${units.join('، ')}. ويمكنك اختيار الوحدة المناسبة عند الطلب.`] as [string, string]] : []),
  ]
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'تسعيرك', item: base },
        { '@type': 'ListItem', position: 2, name: 'دليل المواد', item: `${base}/materials` },
        { '@type': 'ListItem', position: 3, name: s.ar, item: `${base}/materials/${s.key}` },
        { '@type': 'ListItem', position: 4, name: p.name, item: url },
      ] },
      { '@type': 'WebPage', name: `سعر ${p.name}`, url, inLanguage: 'ar', ...(img ? { primaryImageOfPage: img } : {}),
        about: { '@type': 'Thing', name: p.name, ...(en !== p.name ? { alternateName: en } : {}) },
        potentialAction: { '@type': 'Action', name: `اطلب تسعير ${p.name}`, target: `${base}${requestHref(s.key, p.name)}` },
        isPartOf: { '@type': 'WebSite', name: 'تسعيرك', url: base } },
      { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  }
  return (
    <div className="min-h-screen bg-[#F7F8FA]" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <PublicHeader />
      <main className="max-w-4xl mx-auto px-4 py-8">
        <nav aria-label="مسار التنقل" className="text-[13px] text-gray-500 mb-3 break-words">
          <Link href="/" className="hover:underline">الرئيسية</Link> / <Link href="/materials" className="hover:underline">دليل المواد</Link> / <Link href={`/materials/${s.key}`} className="hover:underline">{s.ar}</Link> / <span>{p.groupAr}</span>
        </nav>
        <div className="bg-white rounded-2xl border border-gray-100 p-5 flex flex-col sm:flex-row gap-5">
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt={p.name} width={240} height={240} className="w-full sm:w-[240px] h-auto aspect-square object-contain rounded-xl bg-gray-50 shrink-0" />
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold text-[#071827] leading-snug break-words">طلب تسعير {p.name}</h1>
            {en !== p.name && <p dir="ltr" className="text-[13px] text-gray-500 mt-1 text-right">{en}</p>}
            <p className="mt-3 text-[15px] text-gray-700 leading-relaxed">
              اطلب سعر {p.name} من عدة موردين في السعودية بطلب واحد مجاني. يصل طلبك إلى الموردين والمحلات المتخصصين في {p.groupAr} في منطقتك، فيرسلون أسعارهم شاملة الضريبة، وتختار العرض الأنسب.
            </p>
            {units.length > 0 && <p className="mt-2 text-[14px] text-gray-700"><span className="font-bold text-[#0B2438]">وحدة الطلب:</span> {units.join('، ')}</p>}
            <Link href={requestHref(s.key, p.name)} className="mt-4 inline-flex items-center min-h-[48px] px-6 rounded-xl font-extrabold text-[#071827]" style={{ background: '#D4A543' }}>اطلب عروض أسعار مجاناً</Link>
          </div>
        </div>

        {specs.length > 0 && (
          <section className="mt-4 bg-white rounded-2xl border border-gray-100 p-5">
            <h2 className="font-extrabold text-[#0B2438] text-lg">المواصفات التي تحدّدها عند الطلب</h2>
            <dl className="mt-3 space-y-2 text-[14px]">
              {specs.map(f => (
                <div key={f.key} className="flex flex-wrap gap-x-2">
                  <dt className="font-bold text-[#0B2438]">{f.ar}:</dt>
                  <dd className="text-gray-700">{f.options.join('، ')}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <section className="mt-4 bg-white rounded-2xl border border-gray-100 p-5">
          <h2 className="font-extrabold text-[#0B2438] text-lg">أسئلة شائعة</h2>
          <div className="mt-3 space-y-3">
            {faq.map(([q, a]) => (
              <div key={q}>
                <h3 className="font-bold text-[#0B2438] text-[15px]">{q}</h3>
                <p className="text-[14px] text-gray-700 leading-relaxed mt-1">{a}</p>
              </div>
            ))}
          </div>
        </section>

        {related.length > 0 && (
          <section className="mt-4">
            <h2 className="font-bold text-[#0B2438] mb-2">مواد أخرى في {p.groupAr}</h2>
            <ul className="flex flex-wrap gap-1.5">
              {related.map(r => (
                <li key={r.slug}><Link href={productPath(s.key, r)} className="inline-flex items-center min-h-[36px] px-3 rounded-lg bg-white border border-gray-200 text-[13px] text-[#0B2438] hover:border-[#D4A543]">{r.name}</Link></li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-6 text-[13px]"><Link href={`/materials/${s.key}`} className="font-bold text-[#8F6820] underline">كل مواد {s.ar}</Link></p>
      </main>
      <PublicFooter />
    </div>
  )
}


import type { Metadata } from 'next'
import Link from 'next/link'
import PublicHeader from '@/components/public/PublicHeader'
import PublicFooter from '@/components/public/PublicFooter'
import { jsonLd } from '@/lib/publicCatalog'
import { siteUrl } from '@/lib/siteUrl'

// «الأسئلة الشائعة» (owner 2026-11-30): the questions people ask search engines and AI assistants,
// answered with what the platform really does (terms §7: payment and delivery are between the parties).
export const metadata: Metadata = {
  title: 'الأسئلة الشائعة: كيف تحصل على أسعار مواد البناء من عدة موردين | تسعيرك',
  description: 'كيف تقارن أسعار مواد البناء في السعودية، وكيف تصلك عروض من عدة موردين بطلب واحد مجاني، وكيف تنضم مورداً أو محلاً لتستقبل طلبات التسعير.',
  alternates: { canonical: '/faq' },
  robots: { index: false, follow: true }, // owner 2026-11-30: Google shows only the home page
}

const BUYER: [string, string][] = [
  ['ما هي تسعيرك؟', 'تسعيرك منصة سعودية لطلب عروض أسعار مواد البناء. يكتب المشتري ما يحتاجه (أو يصوّر قائمة المواد أو يختارها من الدليل)، فيصل الطلب إلى الموردين والمحلات المتخصصين في هذه المواد في منطقته، فيرسلون أسعارهم، ويقارن المشتري بينها ويختار الأنسب لكل مادة.'],
  ['كيف أقارن أسعار مواد البناء في السعودية؟', 'بدلاً من الاتصال بكل محل، أرسل طلب تسعير واحداً على تسعيرك بالمواد والكميات ومدينة التسليم. تصلك العروض في صفحة واحدة بسعر كل مادة وموعد التوصيل وشروط الدفع، فتقارن بينها مباشرة، ويمكنك اختيار أفضل سعر لكل مادة من مورد مختلف.'],
  ['هل طلب التسعير مجاني؟', 'نعم، طلب التسعير مجاني للمشتري، ولا يلزمك قبول أي عرض.'],
  ['هل الأسعار شاملة ضريبة القيمة المضافة؟', 'نعم. كل سعر يظهر للمشتري شامل ضريبة القيمة المضافة (15%).'],
  ['ما المواد التي يمكنني طلب تسعيرها؟', 'مواد البناء والإنشاءات (أسمنت، حديد تسليح، بلوك، خرسانة، عزل)، والتشطيبات (بلاط، رخام، دهانات، جبس، أبواب وشبابيك)، والكهرباء والإنارة، والسباكة، والتكييف والحريق، والعدد والسلامة، والآليات والمعدات الثقيلة، والحدائق والأعمال الخارجية، والأثاث حسب الطلب.'],
  ['هل يمكنني رفع جدول كميات أو صورة قائمة مواد؟', 'نعم. يمكنك تصوير القائمة أو رفع جدول الكميات، وتحوّله المنصة إلى بنود طلب تراجعها قبل الإرسال.'],
  ['كيف يتم الدفع والتوصيل؟', 'يتم الدفع والتسليم مباشرة بين المشتري والمورد حسب ما يتفقان عليه في العرض. تسعيرك لا تحتفظ بالمبالغ، لكنها توثّق الصفقة وتساعد في حلّ أي مشكلة.'],
  ['في أي مدن تعمل تسعيرك؟', 'تعمل في مناطق المملكة العربية السعودية، ويصل الطلب إلى الموردين الذين يغطون مدينة التسليم.'],
]
const SELLER: [string, string][] = [
  ['كيف أنضم مورداً أو محلاً؟', 'سجّل حساب مورد، واختر نوع نشاطك (محل أو شركة، أو وسيط تسعير يجلب الأسعار من السوق)، وحدّد المواد التي تبيعها ونطاق التوصيل، فتصلك طلبات التسعير المناسبة لك.'],
  ['هل يلزم سجل تجاري للتسعير؟', 'المحلات والشركات تضيف اسم المنشأة كما في السجل التجاري ورقمه. ويمكن إضافة الرقم لاحقاً وإرسال 3 عروض قبل إضافته.'],
]

export default function FaqPage() {
  const base = siteUrl()
  const all = [...BUYER, ...SELLER]
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url: `${base}/faq`,
    inLanguage: 'ar',
    mainEntity: all.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }
  const block = (title: string, items: [string, string][]) => (
    <section className="mt-6 bg-white rounded-2xl border border-gray-100 p-5">
      <h2 className="font-extrabold text-[#0B2438] text-lg">{title}</h2>
      <div className="mt-3 space-y-4">
        {items.map(([q, a]) => (
          <div key={q}>
            <h3 className="font-bold text-[#0B2438] text-[15px]">{q}</h3>
            <p className="text-[14px] text-gray-700 leading-relaxed mt-1">{a}</p>
          </div>
        ))}
      </div>
    </section>
  )
  return (
    <div className="min-h-screen bg-[#F7F8FA]" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <PublicHeader />
      <main className="max-w-4xl mx-auto px-4 py-8">
        <nav aria-label="مسار التنقل" className="text-[13px] text-gray-500 mb-3"><Link href="/" className="hover:underline">الرئيسية</Link> / <span>الأسئلة الشائعة</span></nav>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#071827]">الأسئلة الشائعة</h1>
        {block('للمشترين', BUYER)}
        {block('للموردين والمحلات', SELLER)}
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/contractor/rfq/quick" className="inline-flex items-center min-h-[44px] px-5 rounded-xl font-bold text-[#071827]" style={{ background: '#D4A543' }}>اطلب تسعيراً مجاناً</Link>
          <Link href="/materials" className="inline-flex items-center min-h-[44px] px-4 rounded-xl font-bold text-[#0B2438] border border-gray-200 bg-white">دليل المواد</Link>
          <Link href="/join/seller" className="inline-flex items-center min-h-[44px] px-4 rounded-xl font-bold text-[#0B2438] border border-gray-200 bg-white">انضم كمورد</Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  )
}

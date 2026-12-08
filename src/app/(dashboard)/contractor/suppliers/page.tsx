'use client'
// «موردوني» (migration 323, owner 2026-12-07 review week 2): the sellers a buyer saved or has had a deal
// with, so he can ask the same seller again: «اطلب منه» sends a request to him alone first (?to=),
// «اطلب السابق مرة أخرى» refills the last request for him (?from=&to=).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Star } from 'lucide-react'
import AppShell from '@/components/shared/AppShell'
import PageLoader from '@/components/shared/PageLoader'
import LoadError from '@/components/shared/LoadError'
import FavoriteSupplier from '@/components/deal/FavoriteSupplier'
import { getNav } from '@/lib/nav'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import { tierLabel } from '@/lib/sellers'
import { arCount } from '@/lib/text'

export default function MySuppliersPage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const lc = (locale === 'en' || locale === 'ur' ? locale : 'ar') as any
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  async function load() {
    setLoading(true); setFailed(false)
    const { data, error } = await createClient().rpc('get_my_suppliers')
    if (error) setFailed(true)
    else setRows(Array.isArray(data) ? data : [])
    setLoading(false)
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <PageLoader />

  const dateLocale = locale === 'en' ? 'en-GB' : locale === 'ur' ? 'ur-PK' : 'ar-SA'
  const dealsText = (n: number) => L(`${n} deal${n === 1 ? '' : 's'}`, `${n} ڈیل`, arCount(n, 'صفقة واحدة', 'صفقتان', 'صفقات', 'صفقة'))

  return (
    <AppShell title={L('My suppliers', 'میرے سپلائرز', 'موردوني')} nav={getNav('contractor', locale, '/contractor/suppliers')} dir={dir}>
      <div className="max-w-3xl mx-auto space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy">{L('My suppliers', 'میرے سپلائرز', 'موردوني')}</h1>
          <p className="mt-1 text-sm text-gray-600">{L('Suppliers you saved or dealt with. Ask one of them directly: your request reaches him alone first, and if he does not price it within a day we send it to other matching suppliers.', 'وہ سپلائرز جنہیں آپ نے محفوظ کیا یا جن سے ڈیل کی۔ ان میں سے کسی سے براہ راست پوچھیں: درخواست پہلے صرف اسی تک پہنچے گی، اور اگر وہ ایک دن میں قیمت نہ دے تو ہم اسے دوسرے متعلقہ سپلائرز کو بھیج دیں گے۔', 'الموردون الذين حفظتهم أو تعاملت معهم. اطلب من أحدهم مباشرة: يصل طلبك إليه وحده أولاً، وإن لم يسعّره خلال يوم نرسله إلى موردين مختصين آخرين.')}</p>
        </div>

        {failed ? <LoadError onRetry={load} /> : rows.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center">
            <p className="font-bold text-navy">{L('No suppliers yet', 'ابھی کوئی سپلائر نہیں', 'لا يوجد موردون بعد')}</p>
            <p className="mt-1 text-sm text-gray-600">{L('After you choose an offer, its supplier appears here. You can also tap «Add to my suppliers» on a deal or a supplier page.', 'آفر منتخب کرنے کے بعد اس کا سپلائر یہاں نظر آئے گا۔ آپ ڈیل یا سپلائر کے صفحے پر «میرے سپلائرز میں شامل کریں» بھی دبا سکتے ہیں۔', 'بعد أن تختار عرضاً يظهر مورده هنا. ويمكنك أيضاً الضغط على «أضِف إلى مورديّ» في صفحة الصفقة أو صفحة المورد.')}</p>
            <Link href="/contractor/rfq/quick" className="btn-orange text-sm mt-4 inline-flex">{L('Request a price', 'قیمت معلوم کریں', 'اطلب سعراً')}</Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {rows.map((r: any) => {
              const n = Number(r.deals) || 0
              const rating = Number(r.rating_avg) || 0
              return (
                <li key={r.supplier_id} className="rounded-2xl border border-gray-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/suppliers/${r.supplier_id}?from=/contractor/suppliers`} className="font-extrabold text-navy hover:underline" dir="auto">{r.name || L('Supplier', 'سپلائر', 'مورد')}</Link>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-gray-600">
                        <span>{tierLabel(r.supplier_tier, lc)}</span>
                        {r.city && <span dir="auto">{r.city}</span>}
                        {Number(r.rating_count) > 0 && (
                          <span className="inline-flex items-center gap-1 font-bold text-[#0B2438]">
                            <Star className="w-3.5 h-3.5" fill="#9D7425" stroke="#9D7425" aria-hidden /> {rating.toFixed(1)}
                          </span>
                        )}
                        {r.verified && <span className="font-bold text-[#0F6E56]">{L('Verified', 'تصدیق شدہ', 'موثّق')}</span>}
                      </div>
                      {n > 0 && (
                        <p className="mt-1 text-[13px] text-gray-600">
                          {dealsText(n)}{r.last_deal_at ? ` · ${L('last on', 'آخری', 'آخرها في')} ${new Date(r.last_deal_at).toLocaleDateString(dateLocale)}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/contractor/rfq/quick?to=${r.supplier_id}`} className="btn-orange text-sm">{L('Ask him for a price', 'ان سے قیمت پوچھیں', 'اطلب منه سعراً')}</Link>
                    {r.last_rfq_id && (
                      <Link href={`/contractor/rfq/quick?from=${r.last_rfq_id}&to=${r.supplier_id}`}
                        className="inline-flex items-center min-h-[44px] px-4 rounded-xl text-sm font-bold border border-[#0B2438] text-[#0B2438] bg-white hover:bg-[#0B2438]/5">
                        {L('Repeat the last request', 'پچھلی درخواست دوبارہ', 'اطلب السابق مرة أخرى')}
                      </Link>
                    )}
                    {r.last_offer_id && (
                      <Link href={`/contractor/orders/${r.last_offer_id}`}
                        className="inline-flex items-center min-h-[44px] px-4 rounded-xl text-sm font-bold text-[#0B2438] hover:underline">
                        {L('Last deal', 'آخری ڈیل', 'آخر صفقة')}
                      </Link>
                    )}
                    <FavoriteSupplier supplierId={r.supplier_id} locale={locale} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </AppShell>
  )
}

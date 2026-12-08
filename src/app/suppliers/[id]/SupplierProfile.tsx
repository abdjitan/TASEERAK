'use client'
// Public supplier profile body, translated (UX-115). Honest numbers (UX-115): «requests won», not
// «completed deals». No score out of 100 (round-6 UX-079): it wronged new suppliers; facts only.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Star } from 'lucide-react'
import { useTranslation } from '@/i18n'
import { getRegionLabel, CITIES_BY_REGION } from '@/types'
import { createClient } from '@/lib/supabase/client'
import { approvalLabel, isNewSupplier } from '@/lib/supplierScore'
import { arCount } from '@/lib/text'
import AutoTr from '@/components/shared/AutoTr'
import { tierLabel, tierIcon } from '@/lib/sellers'
import SellerIcon from '@/components/shared/SellerIcon'
import Glyph from '@/components/shared/Glyph'
import FavoriteSupplier from '@/components/deal/FavoriteSupplier'
import { getSectorLabel } from '@/types'
import { REVIEW_TAGS, splitReview } from '@/lib/reviews'

// The rating chips, stored in Arabic at the start of the comment («نقاط القوة: …»): shown as chips in
// the reader's language, and only the free text goes to the translation (round-5 UX-035).
// Same list as the deal page; to move into src/lib/reviews.ts (shared with the app).
// a same-site path only (the deal page passes ?from=/contractor/orders/<id>), UX-070
function safeFrom(v: string | null): string | null {
  if (!v || v[0] !== '/' || v[1] === '/' || /[\\\s]/.test(v)) return null
  return /^\/(contractor|supplier)\//.test(v) ? v.slice(0, 200) : null
}

export default function SupplierProfile({ s }: { s: any }) {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const lc = (locale === 'en' || locale === 'ur' ? locale : 'ar') as any
  const dateLocale = locale === 'en' ? 'en-GB' : locale === 'ur' ? 'ur-PK-u-nu-latn' : 'ar-SA-u-ca-gregory-nu-latn'
  const total = Number(s.total_offers) || 0
  const won = Number(s.won_deals) || 0
  const rating = Number(s.rating_avg) || 0
  const name = s.company_name_ar || L('Supplier', 'سپلائر', 'مورد')
  const fresh = isNewSupplier(s)
  const ratingCount = Number(s.rating_count) || 0
  const router = useRouter()
  const [from, setFrom] = useState<string | null>(null)
  const [canBack, setCanBack] = useState(false)
  useEffect(() => {
    try { setFrom(safeFrom(new URLSearchParams(window.location.search).get('from'))) } catch {}
    try { setCanBack(window.history.length > 1 && !!document.referrer && new URL(document.referrer).origin === window.location.origin) } catch {}
  }, [])
  const sectors: string[] = Array.isArray(s.sectors) ? s.sectors.filter(Boolean) : []
  // the city in the reader's language (round-7 UX-111; English name when known, else as saved)
  const cityRow = s.city ? ((CITIES_BY_REGION as any)[s.region] || []).find((c: any) => c.ar === s.city) : null
  const cityLabel = s.city ? (locale === 'en' && cityRow?.en ? cityRow.en : s.city) : ''
  // a signed-in seller does not get «request a price» (round-7 UX-166)
  const [viewerRole, setViewerRole] = useState<string | null>(null)
  useEffect(() => {
    const sb = createClient()
    sb.auth.getSession().then(async ({ data }: any) => {
      const uid = data?.session?.user?.id
      if (!uid) return
      const { data: p } = await sb.from('profiles').select('role').eq('id', uid).maybeSingle()
      setViewerRole(p?.role || null)
    }, () => {})
  }, [])

  return (
    <main className="max-w-3xl mx-auto px-4 py-8" dir={dir}>
      {/* back to the deal it was opened from; never to the directory, which is off (round-5 UX-070) */}
      {from ? (
        <Link href={from} className="inline-flex items-center gap-1 min-h-[44px] text-sm font-semibold text-[#0B2438] hover:underline">
          <span aria-hidden className="inline-block ltr:rotate-180">→</span> {L('Back to the deal', 'سودے پر واپس', 'العودة إلى الصفقة')}
        </Link>
      ) : (
        // opened from a shared link there is no page to go back to: «Home» then (round-6 UX-138)
        <div className="flex flex-wrap gap-x-4">
          {canBack && (
            <button type="button" onClick={() => router.back()} className="inline-flex items-center gap-1 min-h-[44px] text-sm font-semibold text-[#0B2438] hover:underline">
              <span aria-hidden className="inline-block ltr:rotate-180">→</span> {L('Back', 'واپس', 'رجوع')}
            </button>
          )}
          <Link href="/" className="inline-flex items-center min-h-[44px] text-sm font-semibold text-[#0B2438] hover:underline">{L('Home', 'ہوم', 'الرئيسية')}</Link>
        </div>
      )}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mt-4">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 shrink-0 grid place-items-center rounded-2xl text-2xl text-[#F5C55B]" style={{ background: '#0B2438' }}><SellerIcon name={s.supplier_tier ? tierIcon(s.supplier_tier) : 'store'} /></div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-extrabold" style={{ color: '#0B2438' }}>{name}</h1>
              {/* checked VAT number (round-7 UX-235; needs vat_verified_at from get_supplier_public) */}
              {!!s.vat_verified_at && (
                <span className="badge text-[12px]" style={{ background: '#0B243812', color: '#0B2438' }}>{L('Issues a tax invoice', 'ٹیکس انوائس جاری کرتا ہے', 'يُصدر فاتورة ضريبية')}</span>
              )}
              {s.verification_status === 'verified' && (
                <span className="badge text-[12px] inline-flex items-center gap-0.5" style={{ background: '#0F6E5614', color: '#0F6E56' }}>
                  <Check className="w-3 h-3" aria-hidden />{L('Commercial registration verified', 'تجارتی رجسٹریشن تصدیق شدہ', 'سجلّه التجاري موثّق')}
                </span>
              )}
            </div>
            <div className="text-sm text-gray-600 mt-1 flex items-center gap-3 flex-wrap">
              {/* the seller icon is in the medallion already: no second copy here (round-7 UX-235) */}
              <span>{s.supplier_tier ? tierLabel(s.supplier_tier, lc) : L('Supplier', 'سپلائر', 'مورد')}</span>
              {s.region && <span><Glyph e="📍" /> {getRegionLabel(s.region, locale)}{cityLabel ? ` · ${cityLabel}` : ''}</span>}
            </div>
          </div>
          {/* a supplier with almost no history: «new» (UX-104); no score circle any more (round-6 UX-079) */}
          {fresh && (
            <div className="shrink-0 text-center">
              <span className="inline-flex items-center rounded-full px-3 min-h-[32px] text-[12px] font-bold" style={{ background: '#EEF2F6', color: '#0B2438' }}>{L('New on the platform', 'پلیٹ فارم پر نیا', 'جديد على المنصة')}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 mt-6">
          {[
            { l: L('Rating', 'ریٹنگ', 'التقييم'), v: rating > 0 ? rating.toFixed(1) : '—', sub: ratingCount ? L(ratingCount === 1 ? '1 rating' : `${ratingCount} ratings`, `${ratingCount} ریٹنگز`, arCount(ratingCount, 'تقييم واحد', 'تقييمان', 'تقييمات', 'تقييماً')) : '' },
            { l: L('Offers sent', 'بھیجی گئی آفرز', 'العروض المقدَّمة'), v: total.toLocaleString('en-US'), sub: '' },
            { l: L('Requests won', 'جیتی گئی درخواستیں', 'طلبات فاز بها'), v: won.toLocaleString('en-US'), sub: '' },
          ].map((k: any) => (
            <div key={k.l} className="rounded-xl bg-[#f7f8fa] p-3 text-center">
              <div className="text-lg font-extrabold" style={{ color: '#0B2438' }}>{k.v}</div>
              <div className="text-[12px] text-gray-600">{k.l}</div>
              {k.sub && <div className="text-[12px] text-gray-600">{k.sub}</div>}
            </div>
          ))}
        </div>

        {/* what the supplier supplies (round-5 UX-071; needs sectors in get_supplier_public) */}
        {sectors.length > 0 && (
          <div className="mt-5">
            <div className="text-[13px] font-bold text-gray-700 mb-2">{L('What they supply', 'کیا سپلائی کرتے ہیں', 'ما يورّده')}</div>
            <div className="flex gap-1.5 flex-wrap">
              {sectors.map((sc: string) => <span key={sc} className="text-[13px] px-2.5 py-1 rounded-lg font-semibold" style={{ background: '#0B24380d', color: '#0B2438' }}>{getSectorLabel(sc as any, lc)}</span>)}
            </div>
          </div>
        )}

        {Array.isArray(s.approvals) && s.approvals.length > 0 && (
          <div className="mt-5">
            <div className="text-[13px] font-bold text-gray-700 mb-2"><Glyph e="🏅" /> {L('Approvals from major bodies', 'بڑے اداروں کی منظوریاں', 'اعتمادات جهات كبرى')}</div>
            <div className="flex gap-1.5 flex-wrap">
              {s.approvals.map((a: string) => <span key={a} className="text-[12px] px-2 py-1 rounded-lg" style={{ background: '#0B24380d', color: '#0B2438' }}><Glyph e="🏅" /> {approvalLabel(a, locale)}</span>)}
            </div>
          </div>
        )}

        {Array.isArray(s.recent_reviews) && s.recent_reviews.length > 0 && (
          <div className="mt-6 pt-5 border-t border-gray-100">
            <div className="text-[13px] font-bold text-gray-700 mb-3"><Glyph e="💬" /> {L('What buyers say', 'خریداروں کی رائے', 'آراء المشترين')}</div>
            <div className="space-y-3">
              {s.recent_reviews.map((rv: any, i: number) => { const rvs = splitReview(rv.comment); return (
                <div key={i} className="rounded-xl bg-[#f7f8fa] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-sm font-bold text-[#0B2438]" aria-label={L(`${rv.rating} out of 5`, `5 میں سے ${rv.rating}`, `${rv.rating} من 5`)}>
                      <Star className="w-4 h-4" fill="#9D7425" stroke="#9D7425" aria-hidden /> {rv.rating}/5
                    </div>
                    {rv.created_at && <span className="text-[12px] text-gray-600">{new Date(rv.created_at).toLocaleDateString(dateLocale)}</span>}
                  </div>
                  {rvs.tags.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap mt-1.5">
                      {rvs.tags.map(k => { const tg = REVIEW_TAGS.find(x => x.key === k)!; return <span key={k} className="text-[12px] px-2 py-0.5 rounded-full font-semibold bg-white border border-gray-200 text-[#0B2438]">{L(tg.en, tg.ur, tg.ar)}</span> })}
                    </div>
                  )}
                  {rvs.text && <p className="text-sm text-gray-700 mt-1.5 leading-relaxed"><AutoTr text={rvs.text} locale={locale} /></p>}
                </div>
              ) })}
            </div>
          </div>
        )}

        {viewerRole !== 'supplier' && (
        <div className="mt-6 pt-5 border-t border-gray-100 text-center">
          {/* migration 323: a request can go to this seller only («طلب موجّه»), or to every matching seller */}
          <p className="text-sm text-gray-600 mb-3">{L('Ask this supplier directly: your request reaches him alone first; if he does not price it within a day, we send it to other matching suppliers.', 'اس سپلائر سے براہ راست پوچھیں: آپ کی درخواست پہلے صرف اسی تک پہنچے گی؛ اگر وہ ایک دن میں قیمت نہ دے تو ہم اسے دوسرے متعلقہ سپلائرز کو بھیج دیں گے۔', 'اطلب من هذا المورد مباشرة: يصل طلبك إليه وحده أولاً، وإن لم يسعّره خلال يوم نرسله إلى موردين مختصين آخرين.')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={`/contractor/rfq/quick?to=${s.id}`} className="btn-orange text-sm">{L('Request from this supplier', 'اس سپلائر سے قیمت منگوائیں', 'اطلب من هذا المورد')}</Link>
            {viewerRole === 'contractor' && <FavoriteSupplier supplierId={s.id} locale={locale} />}
          </div>
          <p className="mt-3"><Link href="/contractor/rfq/quick" className="text-sm font-semibold text-[#0B2438] hover:underline">{L('Or ask all matching suppliers', 'یا تمام متعلقہ سپلائرز سے پوچھیں', 'أو اطلب من كل الموردين المختصين')}</Link></p>
        </div>
        )}
      </div>
      {s.member_since && <p className="text-center text-[12px] text-gray-600 mt-6">{L('Member since', 'رکن از', 'عضو منذ')} {new Date(s.member_since).toLocaleDateString(dateLocale)}</p>}
    </main>
  )
}

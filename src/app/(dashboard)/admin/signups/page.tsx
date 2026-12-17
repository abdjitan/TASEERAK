'use client'
// «التسجيلات» (migration 334, owner 2026-12-17): who signed up for real since the supplier invites,
// and from where: the website, iPhone (App Store) or Android (Google Play). Every account that existed
// before 2026-12-17 is a test account and is counted apart.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import PageLoader from '@/components/shared/PageLoader'
import { useTranslation } from '@/i18n'

const PLATFORMS: { key: string; label: string; sub: string }[] = [
  { key: 'web', label: 'الموقع', sub: 'taseerak.com' },
  { key: 'ios', label: 'آيفون', sub: 'App Store' },
  { key: 'android', label: 'أندرويد', sub: 'Google Play' },
  { key: 'unknown', label: 'غير معروف', sub: 'لم يفتح المنصة بعد التسجيل، أو يستخدم نسخة التطبيق 1.0.0' },
]
const HEARD: Record<string, string> = { google: 'البحث في جوجل', whatsapp: 'رسالة واتساب', friend: 'صديق أو زميل', social: 'مواقع التواصل', invite: 'دعوة من تسعيرك', other: 'غير ذلك', unknown: 'لم يُجب' }
// signup_source (migration 336): first-touch source captured by the site
const sourceLabel = (s?: string | null) => {
  if (!s || s === 'unknown') return 'غير مسجّل'
  if (s === 'direct') return 'دخول مباشر'
  if (s === 'google') return 'جوجل'
  if (s === 'bing') return 'بينج'
  if (s === 'whatsapp') return 'واتساب'
  if (s === 'join_link') return 'رابط دعوة الموردين'
  if (s.startsWith('social:')) return 'تواصل: ' + s.slice(7)
  if (s.startsWith('site:')) return 'موقع: ' + s.slice(5)
  return s
}
const platformLabel = (p?: string | null) => PLATFORMS.find(x => x.key === (p || 'unknown'))?.label || '—'
const roleLabel = (r: string) => (r === 'supplier' ? 'مورد' : r === 'contractor' ? 'مشتري' : r)
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

export default function AdminSignupsPage() {
  const { locale, dir } = useTranslation()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [d, setD] = useState<any>(null)

  useEffect(() => {
    (async () => {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { window.location.href = '/login'; return }
      const { data: ok } = await sb.rpc('is_admin')
      if (ok !== true) { window.location.href = '/'; return }
      const { data, error } = await sb.rpc('admin_signup_stats', { p_days: 30 })
      if (error) setError('تعذّر تحميل الإحصاءات.')
      setD(data || null)
      setLoading(false)
    })()
  }, [])

  if (loading) return <PageLoader />

  const totals: any[] = d?.totals || []
  const count = (f: (r: any) => boolean) => totals.filter(f).reduce((a, r) => a + Number(r.n || 0), 0)
  const real = (role: string, platform?: string) => count(r => !r.is_test && r.role === role && (!platform || r.platform === platform))
  const active: any[] = d?.active_7d || []
  const daily: any[] = d?.daily || []
  const recent: any[] = d?.recent || []
  const days = Array.from(new Set(daily.map(r => r.day))).sort().reverse()

  return (
    <AppShell title="التسجيلات" nav={getNav('admin', locale, '/admin/signups')} dir={dir}>
      <div className="max-w-5xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-extrabold text-navy">التسجيلات الحقيقية ومصدرها</h1>
          <p className="mt-1 text-sm text-ink-2">الحسابات الموجودة قبل 17 ديسمبر 2026 تجريبية وتُحسب منفصلة. المنصة والمصدر يُسجَّلان لحظة إنشاء الحساب.</p>
        </div>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(['supplier', 'contractor'] as const).map(role => (
            <section key={role} className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="font-bold text-navy">{role === 'supplier' ? 'موردون حقيقيون' : 'مشترون حقيقيون'}</h2>
                <span className="text-3xl font-extrabold tabular-nums text-navy">{real(role)}</span>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {PLATFORMS.map(p => (
                  <li key={p.key} className="flex items-center justify-between">
                    <span>{p.label} <span className="text-xs text-gray-500">{p.sub}</span></span>
                    <span className="font-bold tabular-nums">{real(role, p.key)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="font-bold text-navy">نشِطون آخر 7 أيام (حسابات حقيقية، حسب آخر منصة)</h2>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {PLATFORMS.map(p => (
              <div key={p.key} className="rounded-xl bg-gray-50 p-3">
                <div className="text-xs text-gray-600">{p.label}</div>
                <div className="text-2xl font-extrabold tabular-nums text-navy">{Number(active.find(a => a.platform === p.key)?.n || 0)}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-gray-600">حسابات تجريبية: {count(r => r.is_test)} (موردون {count(r => r.is_test && r.role === 'supplier')}، مشترون {count(r => r.is_test && r.role === 'contractor')}). تعمل عادياً، وطلباتها تصل للموردين التجريبيين فقط.</p>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-gray-200 bg-white p-4">
            <h2 className="font-bold text-navy">كيف عرفوا عن تسعيرك (إجابتهم)</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {(d?.heard || []).map((h: any) => (
                <li key={h.key} className="flex items-center justify-between"><span>{HEARD[h.key] || h.key}</span><span className="font-bold tabular-nums">{Number(h.n || 0)}</span></li>
              ))}
              {(d?.heard || []).length === 0 && <li className="text-gray-600">لا بيانات بعد.</li>}
            </ul>
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-4">
            <h2 className="font-bold text-navy">مصدر الزيارة الأولى (تلقائي)</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {(d?.sources || []).map((h: any) => (
                <li key={h.key} className="flex items-center justify-between"><span dir="auto">{sourceLabel(h.key)}</span><span className="font-bold tabular-nums">{Number(h.n || 0)}</span></li>
              ))}
              {(d?.sources || []).length === 0 && <li className="text-gray-600">لا بيانات بعد.</li>}
            </ul>
          </section>
        </div>

        <section className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="font-bold text-navy">التسجيل اليومي (آخر 30 يوماً)</h2>
          {days.length === 0 ? <p className="mt-2 text-sm text-gray-600">لا تسجيلات حقيقية بعد.</p> : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-gray-600 text-start"><th className="py-1.5 text-start font-semibold">اليوم</th><th className="py-1.5 text-start font-semibold">موردون</th><th className="py-1.5 text-start font-semibold">مشترون</th></tr></thead>
                <tbody>
                  {days.map(day => (
                    <tr key={day} className="border-t border-gray-100">
                      <td className="py-1.5 tabular-nums">{day}</td>
                      <td className="py-1.5 tabular-nums">{Number(daily.find(r => r.day === day && r.role === 'supplier')?.n || 0)}</td>
                      <td className="py-1.5 tabular-nums">{Number(daily.find(r => r.day === day && r.role === 'contractor')?.n || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="font-bold text-navy">آخر التسجيلات الحقيقية</h2>
          {recent.length === 0 ? <p className="mt-2 text-sm text-gray-600">لا أحد بعد. يظهر هنا كل من يسجّل من الآن.</p> : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-gray-600"><th className="py-1.5 text-start font-semibold">الاسم</th><th className="py-1.5 text-start font-semibold">النوع</th><th className="py-1.5 text-start font-semibold">سجّل من</th><th className="py-1.5 text-start font-semibold">كيف عرف</th><th className="py-1.5 text-start font-semibold">المصدر</th><th className="py-1.5 text-start font-semibold">آخر استخدام</th><th className="py-1.5 text-start font-semibold">تاريخ التسجيل</th></tr></thead>
                <tbody>
                  {recent.map(r => (
                    <tr key={r.id} className="border-t border-gray-100">
                      <td className="py-1.5"><Link href={`/admin/users/${r.id}`} className="font-semibold text-navy underline">{r.name}</Link>{r.founding && <span className="ms-2 rounded-md bg-[#D4A543]/15 px-1.5 py-0.5 text-[11px] font-bold text-[#7A5A1C]">مورد مؤسس</span>}</td>
                      <td className="py-1.5">{roleLabel(r.role)}</td>
                      <td className="py-1.5">{platformLabel(r.signup_platform)}</td>
                      <td className="py-1.5">{HEARD[r.heard_from || 'unknown']}</td>
                      <td className="py-1.5" dir="auto">{sourceLabel(r.signup_source)}</td>
                      <td className="py-1.5">{r.last_platform ? `${platformLabel(r.last_platform)}، ${fmt(r.last_seen_at)}` : '—'}</td>
                      <td className="py-1.5 tabular-nums">{fmt(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  )
}

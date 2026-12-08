'use client'
// «مرحلة الإطلاق» (migration 325, owner 2026-12-08): one switch between the full launch and the
// supplier-first phase, buyer invite links, and the buyer waitlist. Switching back to «الإطلاق الكامل»
// restores today's behaviour at once.
import { useEffect, useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import AppShell from '@/components/shared/AppShell'
import { getNav } from '@/lib/nav'
import PageLoader from '@/components/shared/PageLoader'
import { useTranslation } from '@/i18n'
import { askConfirm } from '@/lib/askConfirm'
import { forgetLaunchPhase, type LaunchPhase } from '@/lib/launchPhase'

export default function AdminLaunchPage() {
  const { locale, dir } = useTranslation()
  const [loading, setLoading] = useState(true)
  const [phase, setPhase] = useState<LaunchPhase | null>(null)
  const [invites, setInvites] = useState<any[]>([])
  const [waitlist, setWaitlist] = useState<any[]>([])
  const [note, setNote] = useState('')
  const [maxUses, setMaxUses] = useState('25')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState('')

  async function load() {
    const sb = createClient()
    const [{ data: ph }, { data: inv }, { data: wl }] = await Promise.all([
      sb.rpc('get_launch_phase'),
      sb.from('buyer_invites').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('buyer_waitlist').select('*').order('created_at', { ascending: false }).limit(1000),
    ])
    setPhase(ph === 'suppliers' ? 'suppliers' : ph === 'full' ? 'full' : null)
    setInvites(inv || [])
    setWaitlist(wl || [])
  }

  useEffect(() => {
    (async () => {
      const sb = createClient()
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { window.location.href = '/login'; return }
      const { data: ok } = await sb.rpc('is_admin')
      if (ok !== true) { window.location.href = '/'; return }
      await load()
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function flash(t: string) { setMsg(t); setTimeout(() => setMsg(''), 3000) }

  async function switchPhase(to: LaunchPhase) {
    const q = to === 'suppliers'
      ? 'تفعيل مرحلة الموردين أولاً؟ يسجّل الموردون ويسعّرون كالمعتاد. المشترون الحاليون يحتفظون بحقهم في الإرسال، والمشتري الجديد يتصفّح ويجهّز طلبه، وعند الإرسال ينضم إلى قائمة الانتظار ما لم يكن معه رابط دعوة.'
      : 'العودة إلى الإطلاق الكامل؟ يستطيع كل مشترٍ التسجيل وإرسال الطلبات فوراً، كما كان الوضع سابقاً.'
    if (!(await askConfirm(q, { danger: to === 'suppliers' }))) return
    setBusy('phase')
    const { error } = await createClient().rpc('admin_set_launch_phase', { p_phase: to })
    forgetLaunchPhase()
    setBusy('')
    flash(error ? 'تعذّر تغيير المرحلة' : 'تم تغيير المرحلة')
    await load()
  }

  async function createInvite() {
    setBusy('invite')
    const n = Math.max(1, Math.min(1000, parseInt(maxUses, 10) || 25))
    const { error } = await createClient().rpc('admin_create_buyer_invite', { p_note: note.trim() || null, p_max_uses: n })
    setBusy('')
    if (error) { flash('تعذّر إنشاء الرابط'); return }
    setNote('')
    await load()
  }

  async function setActive(token: string, active: boolean) {
    setBusy(token)
    await createClient().from('buyer_invites').update({ active }).eq('token', token)
    setBusy('')
    await load()
  }

  async function markContacted(id: string, on: boolean) {
    setBusy(id)
    await createClient().from('buyer_waitlist').update({ contacted_at: on ? new Date().toISOString() : null }).eq('id', id)
    setBusy('')
    await load()
  }

  const link = (t: string) => `${typeof window !== 'undefined' ? window.location.origin : 'https://taseerak.com'}/buyer-invite/${t}`
  async function copy(t: string) {
    try { await navigator.clipboard.writeText(link(t)); setCopied(t); setTimeout(() => setCopied(''), 2000) } catch {}
  }

  if (loading) return <PageLoader />
  const fmt = (d: string) => new Date(d).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')

  return (
    <AppShell title="مرحلة الإطلاق" nav={getNav('admin', locale, '/admin/launch')} dir={dir}>
      <div className="max-w-4xl mx-auto space-y-5">
        <h1 className="text-2xl font-extrabold text-navy">مرحلة الإطلاق</h1>
        {msg && <div role="status" className="rounded-xl bg-[#0B2438] text-white text-sm font-bold px-4 py-2">{msg}</div>}

        {/* the switch */}
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
          <h2 className="font-bold text-navy">المرحلة الحالية</h2>
          {phase === null ? <p className="text-sm text-red-700">تعذّر قراءة المرحلة.</p> : (
            <div className="grid sm:grid-cols-2 gap-3">
              {([
                { k: 'suppliers' as const, t: 'الموردون أولاً', d: 'يسجّل الموردون ويسعّرون. المشترون الحاليون وأصحاب روابط الدعوة يرسلون الطلبات، وغيرهم يتصفّح ثم ينضم إلى قائمة الانتظار عند الإرسال. تظهر في الصفحة الرئيسية دعوة الموردين للتسجيل.' },
                { k: 'full' as const, t: 'الإطلاق الكامل', d: 'الوضع المعتاد: كل مشترٍ يسجّل ويرسل طلباته مباشرة.' },
              ]).map(x => (
                <button key={x.k} type="button" disabled={busy === 'phase' || phase === x.k} onClick={() => switchPhase(x.k)}
                  className={`text-start rounded-2xl border-2 p-4 min-h-[44px] ${phase === x.k ? 'border-[#D4A543] bg-[#D4A543]/10' : 'border-gray-200 bg-white hover:border-[#0B2438]/40'} disabled:cursor-default`}>
                  <p className="font-extrabold text-navy">{x.t}{phase === x.k && <span className="ms-2 text-[12px] font-bold text-[#9D7425]">مفعّلة الآن</span>}</p>
                  <p className="mt-1 text-[13px] text-gray-600 leading-relaxed">{x.d}</p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* invites */}
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
          <h2 className="font-bold text-navy">روابط دعوة المشترين</h2>
          <p className="text-[13px] text-gray-600">أرسل الرابط إلى مقاولين تعرفهم: من يسجّل منه يرسل الطلبات حتى في مرحلة الموردين أولاً.</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm font-bold text-navy">ملاحظة (لمن هذا الرابط)
              <input value={note} onChange={e => setNote(e.target.value)} maxLength={120} className="input-field mt-1 w-64 max-w-full" placeholder="مثل: مقاولو الرياض" />
            </label>
            <label className="text-sm font-bold text-navy">عدد مرات الاستخدام
              <input value={maxUses} onChange={e => setMaxUses(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" className="input-field mt-1 w-28" />
            </label>
            <button type="button" onClick={createInvite} disabled={busy === 'invite'} className="btn-orange text-sm disabled:opacity-60">إنشاء رابط</button>
          </div>
          {invites.length === 0 ? <p className="text-sm text-gray-500">لا توجد روابط بعد.</p> : (
            <ul className="divide-y divide-gray-100">
              {invites.map(iv => (
                <li key={iv.token} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-navy" dir="auto">{iv.note || 'بلا ملاحظة'}</p>
                    <p className="text-[12px] text-gray-500">استُخدم {iv.uses} من {iv.max_uses} · {fmt(iv.created_at)} · {iv.active ? 'فعّال' : 'موقوف'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => copy(iv.token)} className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg text-[13px] font-bold border border-[#0B2438] text-[#0B2438]">
                      {copied === iv.token ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}{copied === iv.token ? 'نُسخ' : 'نسخ الرابط'}
                    </button>
                    <button type="button" disabled={busy === iv.token} onClick={() => setActive(iv.token, !iv.active)} className="min-h-[40px] px-3 rounded-lg text-[13px] font-bold border border-gray-200 text-gray-700">
                      {iv.active ? 'إيقاف' : 'تفعيل'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* waitlist */}
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
          <h2 className="font-bold text-navy">قائمة انتظار المشترين <span className="text-gray-500 font-normal">({waitlist.length})</span></h2>
          {waitlist.length === 0 ? <p className="text-sm text-gray-500">لا أحد في القائمة بعد.</p> : (
            <ul className="divide-y divide-gray-100">
              {waitlist.map(w => (
                <li key={w.id} className="py-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-navy" dir="auto">{w.name}{w.city ? ` · ${w.city}` : ''}</p>
                    <a href={`tel:${w.phone}`} className="text-[13px] font-bold text-[#0B2438] underline" dir="ltr">{w.phone}</a>
                    {w.needs && <p className="text-[13px] text-gray-600 mt-0.5" dir="auto">{w.needs}</p>}
                    <p className="text-[12px] text-gray-500">{fmt(w.created_at)}{w.contacted_at ? ` · تم التواصل ${fmt(w.contacted_at)}` : ''}</p>
                  </div>
                  <button type="button" disabled={busy === w.id} onClick={() => markContacted(w.id, !w.contacted_at)}
                    className={`min-h-[40px] px-3 rounded-lg text-[13px] font-bold border ${w.contacted_at ? 'border-[#0F6E56] text-[#0F6E56]' : 'border-gray-200 text-gray-700'}`}>
                    {w.contacted_at ? 'تم التواصل' : 'سجّل التواصل'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  )
}

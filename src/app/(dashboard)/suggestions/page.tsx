'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useTranslation } from '@/i18n'
import AppShell from '@/components/shared/AppShell'
import PageLoader from '@/components/shared/PageLoader'
import { getNav } from '@/lib/nav'
import { formatDateTime } from '@/lib/deadline'
import { Lightbulb, ChevronUp } from 'lucide-react'
import { SUGGESTION_KINDS, SUGGESTION_STATUS } from '@/lib/suggestions'
// «اقتراحاتك» (owner 2026-10-19): buyers and suppliers suggest features, missing materials or
// report problems; they see the status the admin sets (migration 169).
export default function SuggestionsPage() {
  const { locale, dir } = useTranslation()
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const pick = (o: { ar: string; en: string; ur: string }) => (locale === 'en' ? o.en : locale === 'ur' ? o.ur : o.ar)
  const [loading, setLoading] = useState(true)
  const [role, setRole] = useState('contractor')
  const [list, setList] = useState<any[]>([])
  const [kind, setKind] = useState<string>('feature')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // published suggestions everyone can vote on (181)
  const [board, setBoard] = useState<any[]>([])
  const [voting, setVoting] = useState('')
  // a failed load says so instead of an empty list (round-6 UX-118)
  const [listErr, setListErr] = useState(false)

  async function load() {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { window.location.href = '/login'; return }
    const [{ data: prof }, { data, error: listError }] = await Promise.all([
      supabase.from('profiles').select('role').eq('id', session.user.id).single(),
      supabase.from('suggestions').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(50),
    ])
    setRole(prof?.role || 'contractor'); setList((data || []).filter((x: any) => (x.body || '').trim())); setListErr(!!listError); setLoading(false)
    const { data: pub } = await supabase.rpc('list_public_suggestions')
    setBoard(pub || [])
  }
  useEffect(() => { load() }, [])

  async function send(e: any) {
    e.preventDefault()
    if (body.trim().length < 3) { setMsg({ ok: false, text: L('Write your suggestion first.', 'پہلے اپنی تجویز لکھیں۔', 'اكتب اقتراحك أولاً.') }); return }
    setSending(true); setMsg(null)
    const supabase = createClient()
    const { error } = await supabase.from('suggestions').insert({ kind, body: body.trim() })
    setSending(false)
    if (error) {
      setMsg({ ok: false, text: /rate_limited/.test(error.message || '') ? L('You reached today’s limit of suggestions. Try again tomorrow.', 'آج کی تجاویز کی حد پوری ہو گئی۔ کل دوبارہ کوشش کریں۔', 'بلغت الحد اليومي للاقتراحات. حاول غداً.') : L('Could not send. Try again.', 'نہیں بھیجا جا سکا، دوبارہ کوشش کریں۔', 'تعذّر الإرسال، حاول مرة أخرى.') })
      return
    }
    setBody(''); setMsg({ ok: true, text: L('Thank you. The team will read it.', 'شکریہ، ٹیم اسے پڑھے گی۔', 'شكراً لك، سيطّلع عليه فريق تسعيرك.') })
    load()
  }

  // the vote error shows inside the card that was tapped (round-4 UX-106)
  const [voteErr, setVoteErr] = useState('')
  const statusView = (k: string) => {
    const base = SUGGESTION_STATUS[k] || SUGGESTION_STATUS.new
    if (k === 'planned') return { ...base, ar: 'مُخطّط له', en: 'Planned', ur: 'منصوبے میں', tone: '#8F6820' }
    if (k === 'declined') return { ...base, tone: '#5B6B7C' }
    if (k === 'new') return { ...base, ar: 'وصل إلى الفريق، بانتظار المراجعة', en: 'Received by the team, awaiting review', ur: 'ٹیم تک پہنچ گئی، جائزے کا انتظار' }
    return base
  }
  async function vote(id: string) {
    setVoting(id); setVoteErr('')
    const { data, error } = await createClient().rpc('toggle_suggestion_vote', { p_id: id })
    setVoting('')
    // a failed vote says so instead of doing nothing (UX-142)
    if (error) { setVoteErr(id); return }
    setBoard(prev => prev.map(b => b.id === id ? { ...b, votes: Number(data) || 0, my_vote: !b.my_vote } : b))
  }

  if (loading) return <PageLoader variant="form" />
  const navRole = role === 'admin' ? 'admin' : role === 'supplier' ? 'supplier' : 'contractor'

  return (
    <AppShell title={L('Your suggestions', 'آپ کی تجاویز', 'اقتراحاتك')} nav={getNav(navRole, locale, '/suggestions')} dir={dir}>
      <div className="max-w-xl mx-auto space-y-5">
        <form onSubmit={send} className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-gray-100 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: '#D4A54322', color: '#8F6820' }}><Lightbulb className="w-5 h-5" /></span>
            <div>
              <h1 className="text-lg font-extrabold" style={{ color: '#0B2438' }}>{L('Help us improve Taseerak', 'تسعیرک کو بہتر بنانے میں مدد کریں', 'ساعدنا في تحسين تسعيرك')}</h1>
              <p className="text-sm text-gray-500 mt-1">{L('A feature you need, a material we don’t have, or a problem you met: tell us.', 'کوئی سہولت، غائب مواد یا مسئلہ: ہمیں بتائیں۔', 'ميزة تحتاجها، أو مادة غير موجودة، أو مشكلة واجهتك: أخبرنا بها.')}</p>
            </div>
          </div>
          <div role="radiogroup" aria-label={L('Type', 'قسم', 'النوع')} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SUGGESTION_KINDS.map(k => (
              <button key={k.k} type="button" role="radio" aria-checked={kind === k.k} onClick={() => setKind(k.k)}
                className={`min-h-[44px] rounded-xl border-2 text-sm font-bold ${kind === k.k ? 'border-[#D4A543] bg-[#D4A543]/10 text-[#0B2438]' : 'border-gray-200 bg-white text-gray-700'}`}>{pick(k)}</button>
            ))}
          </div>
          <label htmlFor="suggestion-body" className="sr-only">{L('Your suggestion', 'آپ کی تجویز', 'اقتراحك')}</label>
          <textarea id="suggestion-body" value={body} onChange={(e: any) => { setBody(e.target.value); if (msg) setMsg(null) }} maxLength={2000} rows={5} className="input-field"
            placeholder={kind === 'material' ? L('Which material, and how is it usually sold (unit, sizes)?', 'کون سی مواد، اور کیسے بکتی ہے؟', 'ما المادة، وكيف تُباع عادةً (الوحدة، المقاسات)؟') : L('Write your suggestion…', 'اپنی تجویز لکھیں…', 'اكتب اقتراحك…')} />
          {/* the suggestion may be published for votes (round-7 UX-160) */}
          <p className="text-[12px] text-gray-600 leading-relaxed">{L('The Taseerak team may publish your suggestion without your name so users can vote on it, so do not write phone numbers or personal details in it. For problems with a specific deal, use the support page.', 'تسعیرک کی ٹیم آپ کی تجویز آپ کے نام کے بغیر شائع کر سکتی ہے تاکہ صارفین اس پر ووٹ دیں، اس لیے اس میں فون نمبر یا ذاتی معلومات نہ لکھیں۔ کسی خاص سودے کے مسئلے کے لیے سپورٹ کا صفحہ استعمال کریں۔', 'قد ينشر فريق تسعيرك اقتراحك دون اسمك ليصوّت عليه المستخدمون، فلا تكتب فيه أرقام هواتف أو بيانات شخصية. وللمشكلات الخاصة بصفقة استخدم صفحة الدعم.')}{' '}<a href="/support" className="font-bold text-[#8F6820] underline">{L('Support', 'سپورٹ', 'الدعم')}</a></p>
          {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm font-semibold ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
          <button type="submit" disabled={sending} className="btn-primary w-full">
            {sending ? L('Sending…', 'بھیجا جا رہا ہے…', 'جارٍ الإرسال…') : L('Send suggestion', 'تجویز بھیجیں', 'أرسل الاقتراح')}
          </button>
        </form>

        {board.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-bold" style={{ color: '#0B2438' }}>{L('Vote on what we build next', 'اگلی سہولت کے لیے ووٹ دیں', 'صوّت على ما نبنيه تالياً')}</h2>
            {board.map(b => {
              const st = statusView(b.status)
              return (
                <div key={b.id} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm flex items-start gap-3">
                  <button type="button" onClick={() => vote(b.id)} disabled={voting === b.id} aria-pressed={!!b.my_vote}
                    aria-label={b.my_vote ? L('Remove my vote', 'ووٹ واپس لیں', 'ألغِ صوتي') : L('Vote', 'ووٹ دیں', 'صوّت')}
                    className={`shrink-0 w-14 min-h-[44px] rounded-xl border-2 py-1.5 text-center transition-colors disabled:opacity-50 ${b.my_vote ? 'border-[#D4A543] bg-[#D4A543]/10 text-[#0B2438]' : 'border-gray-200 text-[#0B2438] hover:border-[#D4A543]'}`}>
                    <ChevronUp className="w-4 h-4 mx-auto" strokeWidth={2.6} aria-hidden />
                    <div className="text-base font-extrabold leading-tight">{b.votes}</div>
                  </button>
                  <div className="min-w-0 flex-1">
                    <span className="text-[12px] font-bold px-2 py-0.5 rounded-full" style={{ color: st.tone, background: st.tone + '14' }}>{pick(st)}</span>
                    <p className="text-sm text-gray-700 mt-1.5 whitespace-pre-line">{b.body}</p>
                    {voteErr === b.id && <p role="alert" className="text-[13px] font-semibold text-[#B42318] mt-1.5">{L('Could not record your vote. Try again.', 'آپ کا ووٹ درج نہیں ہو سکا۔ دوبارہ کوشش کریں۔', 'تعذّر تسجيل صوتك، حاول مرة أخرى.')}</p>}
                    {b.admin_note && <p className="text-xs mt-1.5 text-gray-500"><b style={{ color: '#0B2438' }}>{L('Taseerak team:', 'تسعیرک ٹیم:', 'فريق تسعيرك:')}</b> {b.admin_note}</p>}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {listErr && (
          <p role="alert" className="text-sm text-[#B42318] bg-white border border-red-100 rounded-xl p-3">
            {L('We could not load your previous suggestions.', 'آپ کی پچھلی تجاویز لوڈ نہیں ہو سکیں۔', 'تعذّر تحميل اقتراحاتك السابقة.')}{' '}
            <button type="button" onClick={() => load()} className="inline-flex items-center min-h-[44px] font-bold underline">{L('Try again', 'دوبارہ کوشش کریں', 'إعادة المحاولة')}</button>
          </p>
        )}
        {list.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-bold" style={{ color: '#0B2438' }}>{L('Your previous suggestions', 'آپ کی پچھلی تجاویز', 'اقتراحاتك السابقة')}</h2>
            {list.map(s => {
              const st = statusView(s.status)
              const k = SUGGESTION_KINDS.find(x => x.k === s.kind) || SUGGESTION_KINDS[3]
              return (
                <div key={s.id} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-gray-500">{pick(k)} · {formatDateTime(s.created_at)}</span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ color: st.tone, background: st.tone + '14' }}>{pick(st)}</span>
                  </div>
                  <p className="text-sm text-gray-700 mt-2 whitespace-pre-line">{s.body}</p>
                  {s.admin_note && <p className="text-sm mt-2 rounded-xl bg-gray-50 border border-gray-100 p-2.5 text-gray-700"><b style={{ color: '#0B2438' }}>{L('Taseerak team:', 'تسعیرک ٹیم:', 'فريق تسعيرك:')}</b> {s.admin_note}</p>}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppShell>
  )
}

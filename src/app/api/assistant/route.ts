import { NextRequest, NextResponse } from 'next/server'
import { getRouteUser, createAdminSupabaseClient } from '@/lib/supabase/server'
import { overHourlyLimit, overGlobalDailyLimit, RATE_LIMITED_AR, overUserDailyLimit } from '@/lib/rateLimit'
import { aiText, AI_ENABLED, newTrace } from '@/lib/ai'
import { parseOrderText, MAX_ORDER_TEXT } from '@/lib/ai/parseOrder'
import { searchCities } from '@/lib/cityList'
import { detectSubCategory, getProductLabel, SECTOR_PRODUCTS, type Sector } from '@/types'

const CATALOG_NAMES = new Set<string>(Object.values(SECTOR_PRODUCTS).flat() as string[])

export const runtime = 'nodejs'
export const maxDuration = 45

const SYSTEM = `أنت «مساعد تسعيرك» — مساعد ذكي داخل منصة سعودية لتسعير مواد البناء وتوريدها اسمها «تسعيرك».
تساعد المشترين (مقاولين وأصحاب مشاريع وأفراداً) والموردين في:
- فهم كيفية استخدام المنصة (طلبات التسعير، العروض، اختيار العرض، أوامر الشراء، الرسائل، التوثيق).
- صياغة وتوضيح طلبات التسعير ومواصفات المواد.
- معرفة تصنيف مواد البناء والقطاع المناسب لها.
- نصائح عملية في الشراء والمقارنة بين الموردين.
- أسئلة عامة عن مواد ومعدات البناء في السوق السعودي.
أجب بلغة رسالة المستخدم (العربية الفصحى أو الإنجليزية أو الأردية) بإيجاز ووضوح وبأسلوب ودود، ودون رموز تعبيرية. استخدم نقاطاً عند الحاجة.
لا تخترع بيانات حساب المستخدم أو أرقاماً غير معطاة لك. لا تقدّم استشارات مالية أو قانونية مُلزِمة — وجّه المستخدم لمختص عند اللزوم.`

// owner 2026-12-15: what the assistant cannot answer goes to the team (the cloud operations monitor answers
// within about 2 hours and escalates to the admin what it cannot). The model never guesses account facts.
const HANDOFF_TOOL = `
تحويل السؤال إلى الفريق:
إذا لم تستطع الإجابة بثقة، فلا تخمّن. ومن ذلك: سؤال عن بيانات حساب المستخدم أو طلباته أو عروضه أو مدفوعاته، أو مشكلة تقنية أو خطأ، أو شكوى، أو طلب التحدث مع شخص من الفريق، أو معلومة عن المنصة لا تعرفها.
- في هذه الحالة أخبر المستخدم بجملة قصيرة أنك حوّلت سؤاله إلى فريق تسعيرك، وأن الرد سيصله إشعاراً خلال ساعات قليلة.
- ثم أضف في آخر ردك سطراً واحداً بهذا الشكل بالضبط ولا تشرحه:
<<HANDOFF>>{"summary":"ملخص واضح للسؤال أو المشكلة بالعربية في جملة أو جملتين، مع أي تفاصيل ذكرها المستخدم"}
- لا تستخدم التحويل للأسئلة العامة التي تعرف إجابتها، ولا لتجهيز طلبات التسعير.`

// owner 2026-12-10: the assistant prepares a buyer's request from a message («أريد طاولة») up to the review
// screen; the buyer checks it and sends it himself. Only buyers; the request is never sent from here.
const BUYER_TOOL = `
تجهيز طلب تسعير (للمشتري فقط):
إذا طلب المستخدم شراء مواد أو أثاث أو معدات أو تسعيرها (مثل «أريد طاولة» أو «أحتاج 50 كيس أسمنت»)، فأنت تجهّز له طلب التسعير، وهو يراجعه ويرسله بنفسه.
- اسأل بإيجاز وفي رسالة واحدة فقط عمّا ينقص فعلاً: الكمية إن لم تُذكر، والمقاس أو النوع إن كان ضرورياً للتسعير، والمدينة، وهل يريد التوصيل أم الاستلام من المورد، و«مع التركيب أو بدونه» للأشياء التي تُركَّب.
- لا تسأل أكثر من مرة واحدة. إذا لم يُجب المستخدم عن شيء فجهّز الطلب بما لديك، فصفحة الطلب ستطلب الناقص.
- عندما يكون الطلب جاهزاً، اكتب للمستخدم جملة قصيرة تقول إنك جهّزت الطلب وإن عليه مراجعته وإرساله، ثم أضف في آخر ردك سطراً واحداً بهذا الشكل بالضبط ولا تشرحه:
<<REQUEST>>{"items":["كل مادة في عنصر بالعربية مع الكمية والوحدة والمقاس، مثل: 50 كيس أسمنت مقاوم"],"city":"اسم المدينة بالعربية أو null","pickup":true أو false أو null,"install":true أو false أو null,"notes":"ملاحظة قصيرة للموردين أو null"}
- العناصر بالعربية الفصحى وبالأسماء التجارية السعودية، حتى لو كتب المستخدم بالإنجليزية أو الأردية.
- لا تخترع كمية: إن لم يذكرها المستخدم بعد السؤال فاكتب المادة بلا كمية.
- لا تقل إن الطلب أُرسل، فالمستخدم هو من يرسله.`

// the floating button asks first and hides itself while the assistant is switched off (UX-113)
export async function GET() {
  return NextResponse.json({ enabled: !!AI_ENABLED })
}

const fallback = (locale: string) => locale === 'en' ? 'The assistant cannot be reached right now. Please try again shortly.'
  : locale === 'ur' ? 'اسسٹنٹ سے ابھی رابطہ نہیں ہو سکا، تھوڑی دیر بعد کوشش کریں۔'
  : 'تعذّر الوصول إلى المساعد حالياً، حاول بعد قليل.'

const MARK = '<<REQUEST>>'
const HMARK = '<<HANDOFF>>'

// the handoff the model wrote after <<HANDOFF>> (removed from the visible reply)
function readHandoff(reply: string): { text: string; summary: string | null } {
  const i = reply.indexOf(HMARK)
  if (i < 0) return { text: reply, summary: null }
  const text = (reply.slice(0, i) + reply.slice(i + HMARK.length).replace(/^\s*\{[\s\S]*?\}/, '')).trim()
  const raw = reply.slice(i + HMARK.length)
  const a = raw.indexOf('{'), b = raw.indexOf('}', a)
  let summary: string | null = null
  try { if (a >= 0 && b > a) summary = String(JSON.parse(raw.slice(a, b + 1))?.summary || '').trim() || null } catch { summary = null }
  return { text, summary }
}

// File the question for the team in contact_messages (topic 'assistant'); the cloud monitor answers it.
async function fileHandoff(supabase: any, userId: string, email: string | null, summary: string, lastQ: string): Promise<boolean> {
  if (await overUserDailyLimit(supabase, 'assistant-handoff', userId, 5)) return false
  const { data: p } = await supabase.from('profiles').select('full_name, phone').eq('id', userId).maybeSingle()
  const name = (String(p?.full_name || '').trim() || 'مستخدم').slice(0, 100).padEnd(2, '.')
  const contact = (String(p?.phone || '').trim() || String(email || '').trim() || 'app-user').slice(0, 200).padEnd(5, '.')
  const body = ('[من المساعد الذكي] ' + summary + '\n\nسؤال المستخدم: ' + lastQ).slice(0, 2000).padEnd(10, '.')
  try {
    const admin = createAdminSupabaseClient()
    const { error } = await admin.from('contact_messages').insert({ user_id: userId, name, contact, topic: 'assistant', body })
    return !error
  } catch { return false }
}

// the request the model wrote after <<REQUEST>> (null when there is none or it does not parse)
function readRequest(reply: string): { text: string; req: any | null } {
  const i = reply.indexOf(MARK)
  if (i < 0) return { text: reply, req: null }
  const text = reply.slice(0, i).trim()
  const raw = reply.slice(i + MARK.length)
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}')
  if (a < 0 || b <= a) return { text, req: null }
  try { return { text, req: JSON.parse(raw.slice(a, b + 1)) } } catch { return { text, req: null } }
}

// The prepared request → a saved draft (rfq_drafts, the same shape as «احفظ كمسودة» on the request page).
async function saveDraft(supabase: any, userId: string, req: any): Promise<{ id: string; count: number } | null> {
  const list = (Array.isArray(req?.items) ? req.items : []).map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 30)
  if (!list.length) return null
  const parsed = await parseOrderText(supabase, list.join('\n').slice(0, MAX_ORDER_TEXT), newTrace())
  const install = req?.install === true ? { with_install: true } : req?.install === false ? { install_declined: true } : {}
  const items = parsed.items.filter((it: any) => it.product_name).map((it: any) => {
    const name = String(it.product_name).trim()
    const sector = (it.sector || 'supply_store') as Sector
    return {
      sector, product_name: name, sub_category: detectSubCategory(`${name} ${it.details || ''}`, sector),
      specification: it.details || '',
      quantity: it.quantity || null, unit: it.unit || '', specsObj: it.specs || {},
      ...install,
      custom: !CATALOG_NAMES.has(name),
    }
  })
  if (!items.length) return null
  const cityName = typeof req?.city === 'string' ? req.city.trim() : ''
  const c = cityName ? searchCities(cityName, 'ar')[0] : null
  const city = c && cityName && (c.ar === cityName || c.en.toLowerCase() === cityName.toLowerCase() || c.ar.includes(cityName)) ? c : null
  const data: any = {
    items, notes: typeof req?.notes === 'string' ? req.notes.trim().slice(0, 500) : '',
    deliveryRequired: req?.pickup === true ? false : req?.pickup === false ? true : null,
    ...(city ? { region: city.region, city: city.ar } : {}),
    from_assistant: true,
  }
  const first = getProductLabel(items[0].product_name, 'ar')
  const title = (items.length > 1 ? `${first} +${items.length - 1}` : first).slice(0, 80)
  const { data: row, error } = await supabase.from('rfq_drafts').insert({ contractor_id: userId, title, data }).select('id').single()
  if (error || !row) return null
  return { id: row.id, count: items.length }
}

export async function POST(req: NextRequest) {
  const { supabase: supabase, user } = await getRouteUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (await overHourlyLimit(supabase, 'assistant', user.id, 60)) return NextResponse.json({ error: RATE_LIMITED_AR }, { status: 429 })
  // a daily share per person, so one or two accounts can't use up the daily total for everyone (review 2026-12-13)
  if (await overUserDailyLimit(supabase, 'assistant', user.id, 120)) return NextResponse.json({ error: RATE_LIMITED_AR }, { status: 429 })
  // ceiling across all users per day, so many accounts together can't run up the AI bill
  if (await overGlobalDailyLimit('assistant', 2000)) return NextResponse.json({ error: RATE_LIMITED_AR, error_en: 'Too many requests right now, please try again later.' }, { status: 429 })

  let body: any = {}
  try { body = await req.json() } catch {}
  const locale = ['en', 'ur'].includes(body?.locale) ? body.locale : 'ar'
  if (!AI_ENABLED) {
    return NextResponse.json({ disabled: true, reply: locale === 'en' ? 'The assistant is not available at the moment.' : locale === 'ur' ? 'اسسٹنٹ فی الحال دستیاب نہیں۔' : 'المساعد غير متاح حالياً.' })
  }
  const msgs = Array.isArray(body?.messages) ? body.messages.slice(-12) : []
  const clean = msgs
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    // earlier assistant turns come from the client: keep them short so they can't carry a long injected script
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, m.role === 'assistant' ? 1200 : 2000) }))
  // the whole conversation stays under 8000 characters (oldest turns go first)
  while (clean.length > 1 && clean.reduce((t: number, m: any) => t + m.content.length, 0) > 8000) clean.shift()
  while (clean.length && clean[0].role !== 'user') clean.shift()
  if (!clean.length || clean[clean.length - 1].role !== 'user') {
    return NextResponse.json({ error: 'no user message' }, { status: 400 })
  }

  // buyers only: a supplier or the admin gets the plain assistant
  const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  const buyer = prof?.role === 'contractor'

  const raw = await aiText((buyer ? SYSTEM + BUYER_TOOL : SYSTEM) + HANDOFF_TOOL, clean, 1024)
  if (!raw) return NextResponse.json({ error: 'unavailable', reply: fallback(locale) }, { status: 503 })
  const ho = readHandoff(raw)
  if (ho.summary) {
    const ok = await fileHandoff(supabase, user.id, user.email || null, ho.summary, clean[clean.length - 1].content.slice(0, 800))
    const text = ho.text.split(MARK)[0].trim()
    if (ok) return NextResponse.json({ reply: text || (locale === 'en' ? 'I passed your question to the Taseerak team; the answer will reach you as a notification.' : locale === 'ur' ? 'آپ کا سوال ٹیم کو بھیج دیا گیا ہے، جواب اطلاع کے ذریعے آئے گا۔' : 'حوّلت سؤالك إلى فريق تسعيرك، وسيصلك الرد إشعاراً.'), handoff: true })
    return NextResponse.json({ reply: locale === 'en' ? 'I could not pass this to the team right now. Please use the Contact us page.' : locale === 'ur' ? 'ابھی ٹیم کو نہیں بھیج سکا، براہ کرم رابطہ کا صفحہ استعمال کریں۔' : 'تعذّر تحويل سؤالك إلى الفريق الآن، يمكنك مراسلتنا من صفحة «تواصل معنا».' })
  }
  const reply = ho.text
  if (!buyer) return NextResponse.json({ reply: reply.split(MARK)[0].trim() })

  const { text, req: request } = readRequest(reply)
  if (!request) return NextResponse.json({ reply: text || reply })
  // each draft also runs the list reader: count it like the request page does, and cap drafts per day
  const limited = await overHourlyLimit(supabase, 'quick-parse', user.id, 60) || await overUserDailyLimit(supabase, 'assistant-draft', user.id, 20)
  const draft = limited ? null : await saveDraft(supabase, user.id, request).catch(() => null)
  if (!draft) {
    return NextResponse.json({ reply: locale === 'en' ? 'I could not prepare the request this time. Write the items on the request page and I will help you there.'
      : locale === 'ur' ? 'اس بار درخواست تیار نہیں ہو سکی۔ اشیاء درخواست کے صفحے پر لکھیں۔'
      : 'تعذّر تجهيز الطلب هذه المرة. اكتب المواد في صفحة الطلب، ويمكنك سؤالي عن أي شيء.' })
  }
  return NextResponse.json({
    reply: text || (locale === 'en' ? 'Your request is ready. Review it and send it.' : locale === 'ur' ? 'آپ کی درخواست تیار ہے۔ دیکھ کر بھیج دیں۔' : 'جهّزت طلبك، راجعه وأرسله.'),
    action: { type: 'draft', href: `/contractor/rfq/quick?draft=${draft.id}&review=1`, count: draft.count },
  })
}

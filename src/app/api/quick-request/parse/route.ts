import { NextRequest, NextResponse } from 'next/server'
import { getRouteUser } from '@/lib/supabase/server'
import { overHourlyLimit, RATE_LIMITED_AR } from '@/lib/rateLimit'
import { newTrace } from '@/lib/ai'
import { labMode } from '@/lib/ai/lab'
import { parseOrderText, MAX_ORDER_TEXT } from '@/lib/ai/parseOrder'

// Quick request: the buyer types or dictates what they need the way they'd write it on
// WhatsApp ("10 اكياس اسمنت، 500 بلك 20، 2 طن حديد 12"). We turn it into editable lines.
//  1) rules first (numbers, units, Arabic-Indic digits, «ونص», «كيسين», sizes vs quantities) —
//     a line whose material is found in the catalog never reaches the AI (no cost, no wait);
//  2) the AI only for the lines left (dialect / Urdu / English words, unknown materials), and its
//     quantities must be numbers written in that line (no invented quantities);
//  3) every line is grounded in the catalog, its spec fields pre-filled from what was written,
//     and a missing unit gets the material's usual order unit.
export const maxDuration = 30


export async function POST(req: NextRequest) {
  const t0 = Date.now()
  const { supabase: supabase, user } = await getRouteUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (await overHourlyLimit(supabase, 'quick-parse', user.id, 60)) return NextResponse.json({ error: RATE_LIMITED_AR }, { status: 429 })

  const body = await req.json().catch(() => ({}))
  const text = String(body?.text || '').slice(0, MAX_ORDER_TEXT).trim()
  if (!text) return NextResponse.json({ items: [] })
  const lab = await labMode(req, supabase, user)
  const trace = newTrace()
  const r = await parseOrderText(supabase, text, trace)

  return NextResponse.json({
    items: r.items,
    ai: r.ai,
    ...(lab ? { lab: { ms: Date.now() - t0, rule_lines: r.ruleLines, ai_lines: r.aiLines, calls: trace.calls } } : {}),
  })
}

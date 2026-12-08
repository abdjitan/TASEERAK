// Launch phase (migration 325, owner 2026-12-08). The admin switches between:
//   'full'      = everyone signs up and sends requests (the default)
//   'suppliers' = supplier-first phase. Buyers browse and build a list, but sending needs buyer access:
//                 the buyers who existed when the phase began, invite-link buyers, or admin grants.
//                 Everyone else joins the waitlist.
// The database enforces it (rfqs insert trigger). These helpers only pick the right screen.
import { createClient } from '@/lib/supabase/client'

export type LaunchPhase = 'full' | 'suppliers'

const CACHE_KEY = 'tsk_launch_phase'
const INVITE_KEY = 'tsk_buyer_invite'
const TTL = 2 * 60 * 1000

export async function getLaunchPhase(): Promise<LaunchPhase> {
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null')
    if (c && (c.v === 'full' || c.v === 'suppliers') && Date.now() - c.at < TTL) return c.v
  } catch {}
  try {
    const { data, error } = await createClient().rpc('get_launch_phase')
    const v: LaunchPhase = !error && data === 'suppliers' ? 'suppliers' : 'full'
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ v, at: Date.now() })) } catch {}
    return v
  } catch { return 'full' }
}

export function forgetLaunchPhase() { try { sessionStorage.removeItem(CACHE_KEY) } catch {} }

/** True when the signed-in buyer may send a request now (always true in the full phase). */
export async function buyerCanSend(): Promise<boolean> {
  if ((await getLaunchPhase()) === 'full') return true
  await redeemPendingInvite()
  const { data, error } = await createClient().rpc('buyer_can_send')
  return error ? true /* the database still decides at insert */ : data === true
}

export function rememberBuyerInvite(token: string) { try { localStorage.setItem(INVITE_KEY, token) } catch {} }
export function hasPendingInvite(): boolean { try { return !!localStorage.getItem(INVITE_KEY) } catch { return false } }

/** Called once a session exists: turns a stored invite link into buyer access. */
export async function redeemPendingInvite(): Promise<void> {
  let token: string | null = null
  try { token = localStorage.getItem(INVITE_KEY) } catch {}
  if (!token) return
  try {
    const sb = createClient()
    const { data: { session } } = await sb.auth.getSession()
    if (!session) return
    await sb.rpc('redeem_buyer_invite', { p_token: token })
  } catch { return }
  // used or refused: either way the stored token has done its job
  try { localStorage.removeItem(INVITE_KEY) } catch {}
}

/** The insert error the database raises for a buyer without access. */
export const isWaitlistError = (msg?: string | null) => !!msg && msg.includes('buyer_waitlist')

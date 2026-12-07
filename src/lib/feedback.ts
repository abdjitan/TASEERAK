// «أفكارك تهمّنا» (owner 2026-11-28, migration 298). After a key moment a page calls
// askFeedback('rfq_sent'); the shell's FeedbackWidget shows a one-tap «كيف كانت تجربتك؟» prompt,
// at most once a week per device, and not for two weeks after the person closes it.
export type FeedbackMoment = 'rfq_sent' | 'offer_sent' | 'award' | 'receipt' | 'deal_done'

export const FEEDBACK_EVENT = 'taseerak:feedback-moment'
const KEY_SHOWN = 'ts_fb_shown'
const KEY_CLOSED = 'ts_fb_closed'
const WEEK = 7 * 24 * 3600 * 1000

function read(k: string): number {
  try { return Number(localStorage.getItem(k)) || 0 } catch { return 0 }
}
export function markFeedbackShown() { try { localStorage.setItem(KEY_SHOWN, String(Date.now())) } catch {} }
export function markFeedbackClosed() { try { localStorage.setItem(KEY_CLOSED, String(Date.now())) } catch {} }

export function feedbackDue(): boolean {
  const now = Date.now()
  return now - read(KEY_SHOWN) > WEEK && now - read(KEY_CLOSED) > 2 * WEEK
}

// owner 2026-12-06: after EVERY request sent (buyer) and offer sent (seller); «لاحقاً» only skips that one time
export const EVERY_TIME: string[] = ['rfq_sent', 'offer_sent']

/** ask after a key moment; a short delay lets the page's own success message show first */
export function askFeedback(moment: FeedbackMoment, delayMs?: number) {
  // the every-time moments wait longer, so the success screen («تم إرسال طلبك», «فعّل التنبيهات») is read first
  const wait = delayMs ?? (EVERY_TIME.includes(moment) ? 7000 : 1800)
  if (typeof window === 'undefined' || (!EVERY_TIME.includes(moment) && !feedbackDue())) return
  window.setTimeout(() => window.dispatchEvent(new CustomEvent(FEEDBACK_EVENT, { detail: { moment } })), wait)
}

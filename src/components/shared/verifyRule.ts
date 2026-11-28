// One rule for «is this account verified enough to act» (round-4 UX-067), shared by the middleware,
// the VerifyGate sheet and the support page. Pure TypeScript (the middleware runs on the edge).
//
// While `phone_verify_required()` is off (e.g. the SMS provider is down), nobody is held back.
// When it is on: every role needs only the verified mobile (owner 2026-11-28, supplier study P2-A: a seller
// who signs up with the phone code has no email; a verified phone counts as contact-verified, same rule as
// require_verified_phone in migration 302_seller_signup); the email is optional for everyone; an admin is
// never held back.

type P = { role?: string | null; phone_verified_at?: any; email_verified_at?: any } | null | undefined

/** A seller (role supplier) may act: verification switched off, or the mobile verified (the email is optional). */
export function isSellerVerified(p: P, phoneRequired: boolean | null | undefined): boolean {
  if (phoneRequired !== true) return true
  return !!p?.phone_verified_at
}

/** Any role may act (buyers: mobile only; admins always). */
export function isAccountVerified(p: P, phoneRequired: boolean | null | undefined): boolean {
  if (!p || p.role === 'admin' || phoneRequired !== true) return true
  if (p.role === 'supplier') return isSellerVerified(p, phoneRequired)
  return !!p.phone_verified_at
}

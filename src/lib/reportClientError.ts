// Sends a crash from an error screen to /api/client-error (once per message per page load).
// Never throws, never blocks the screen.
const sent = new Set<string>()
export function reportClientError(error: any) {
  try {
    const message = String(error?.message || error || '').slice(0, 400)
    const key = message + '|' + (error?.digest || '')
    if (!message || sent.has(key)) return
    sent.add(key)
    const payload = JSON.stringify({ message, digest: error?.digest || '', path: typeof location !== 'undefined' ? location.pathname : '' })
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      navigator.sendBeacon('/api/client-error', new Blob([payload], { type: 'application/json' }))
    } else {
      fetch('/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload, keepalive: true }).catch(() => {})
    }
  } catch { /* ignore */ }
}

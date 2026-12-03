'use client'
// Branded replacement for window.confirm / window.alert (UX audit 2026-11-21, 2026-11-23): the
// browser's grey dialog shows the site address and English OK/Cancel and ignores our design.
// askConfirm() opens a navy/gold modal and resolves true/false; notify() shows a message with one
// gold «حسناً» button and resolves when it is closed. Imperative on purpose, so a call site only
// changes `confirm(x)` → `await askConfirm(x)` and `alert(x)` → `notify(x)` (no provider to wire).
// Escape / backdrop = cancel; Enter = the focused button. With { dismissValue: null } a dismissal
// (Escape, a tap outside) resolves null instead, so «stay on the page» differs from the second button
// (round-7 UX-035: «leave without saving?» must not treat a tap outside as «leave»).
// A destructive confirm (danger) focuses «تراجع», so a stray Enter never deletes anything.
// Focus stays inside the open dialog (Tab cycles, the page behind is inert) and returns to the
// control that opened it when it closes (UX-106).
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Info, Check, AlertCircle, type LucideIcon } from 'lucide-react'

// chips (migration 299): an optional multi-choice question inside the dialog (e.g. «why this offer?»);
// onChips receives the chosen keys when the person confirms. Never required to confirm.
type Chip = { key: string; label: string }
// noteKey (owner 2026-12-03): when that chip is picked, a short optional text box opens under the chips; onNote gets its text on confirm.
type Opts = { danger?: boolean; okLabel?: string; cancelLabel?: string; title?: string; dismissValue?: null; chips?: Chip[]; chipsTitle?: string; onChips?: (keys: string[]) => void; noteKey?: string; notePlaceholder?: string; onNote?: (text: string) => void }
export type NotifyTone = 'info' | 'success' | 'error'
type NotifyOpts = { tone?: NotifyTone; okLabel?: string; title?: string }

function labels() {
  const lang = (typeof document !== 'undefined' && document.documentElement.lang) || 'ar'
  if (lang.startsWith('en')) return { ok: 'Confirm', cancel: 'Go back', done: 'OK', dir: 'ltr' as const }
  if (lang.startsWith('ur')) return { ok: 'تصدیق کریں', cancel: 'واپس', done: 'ٹھیک ہے', dir: 'rtl' as const }
  return { ok: 'تأكيد', cancel: 'تراجع', done: 'حسناً', dir: 'rtl' as const }
}

function Dialog({ message, opts, done }: { message: string; opts: Opts; done: (v: boolean | null) => void }) {
  const dismiss = opts.dismissValue === null ? null : false
  const okRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const l = labels()
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (k: string) => setPicked(p => (p.includes(k) ? p.filter(x => x !== k) : [...p, k]))
  const [note, setNote] = useState('')
  const noteOpen = !!opts.noteKey && picked.includes(opts.noteKey)
  const confirm = () => {
    if (opts.onChips && picked.length) { try { opts.onChips(picked) } catch { /* optional */ } }
    if (opts.onNote && noteOpen && note.trim()) { try { opts.onNote(note.trim().slice(0, 300)) } catch { /* optional */ } }
    done(true)
  }
  useEffect(() => {
    // destructive: the safe choice has the focus
    ;(opts.danger ? cancelRef.current : okRef.current)?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(dismiss) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [done, opts.danger, dismiss])
  return (
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-4 bg-[#071827]/60 backdrop-blur-sm" dir={l.dir}
      onClick={() => done(dismiss)} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-label={(opts.title || message).slice(0, 80)} onClick={e => e.stopPropagation()}
        className={`w-full max-w-sm rounded-2xl bg-white shadow-2xl border-t-4 ${opts.danger ? 'border-[#B42318]' : 'border-[#D4A543]'} p-5 animate-fade-in`}>
        {opts.title && <h2 className="text-base font-bold text-[#071827] mb-1.5">{opts.title}</h2>}
        <p className="text-[15px] leading-relaxed text-[#071827] whitespace-pre-line">{message}</p>
        {opts.chips && opts.chips.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#E7E2D6]">
            {opts.chipsTitle && <p className="text-[13px] font-semibold text-[#0B2438] mb-2">{opts.chipsTitle}</p>}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={opts.chipsTitle || undefined}>
              {opts.chips.map(c => {
                const on = picked.includes(c.key)
                return (
                  <button key={c.key} type="button" aria-pressed={on} onClick={() => toggle(c.key)}
                    className={`px-3 py-1.5 rounded-full text-[13px] border transition-colors ${on ? 'bg-[#0B2438] text-white border-[#0B2438]' : 'bg-white text-[#0B2438] border-[#D9D2C3] hover:border-[#D4A543]'}`}>
                    {c.label}
                  </button>
                )
              })}
            </div>
            {noteOpen && (
              <input type="text" value={note} maxLength={300} autoFocus onChange={e => setNote(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirm() } }}
                aria-label={opts.notePlaceholder || undefined} placeholder={opts.notePlaceholder}
                className="input-field text-base sm:text-sm mt-2 w-full" />
            )}
          </div>
        )}
        <div className="mt-5 flex gap-2">
          {/* the shared button classes (round-4 UX-103): gold main action, red only when destructive */}
          <button ref={okRef} type="button" onClick={confirm}
            className={`${opts.danger ? 'btn-danger' : 'btn-primary'} flex-1 text-sm`}>
            {opts.okLabel || l.ok}
          </button>
          <button ref={cancelRef} type="button" onClick={() => done(false)}
            className="btn-ghost flex-1 text-sm">
            {opts.cancelLabel || l.cancel}
          </button>
        </div>
      </div>
    </div>
  )
}

const TONE: Record<NotifyTone, { border: string; Icon: LucideIcon; fg: string; bg: string }> = {
  info: { border: '#D4A543', Icon: Info, fg: '#0B2438', bg: '#F5EEDC' },
  success: { border: '#0F6E56', Icon: Check, fg: '#0F6E56', bg: '#E3F2EC' },
  error: { border: '#B42318', Icon: AlertCircle, fg: '#B42318', bg: '#FDECEC' },
}

function Notice({ message, opts, done }: { message: string; opts: NotifyOpts; done: (v: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null)
  const l = labels()
  const t = TONE[opts.tone || 'info']
  useEffect(() => {
    okRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(true) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [done])
  return (
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-4 bg-[#071827]/60 backdrop-blur-sm" dir={l.dir}
      onClick={() => done(true)} role="presentation">
      <div role={opts.tone === 'error' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={(opts.title || message).slice(0, 80)} onClick={e => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border-t-4 p-5 animate-fade-in" style={{ borderTopColor: t.border }}>
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="w-8 h-8 shrink-0 rounded-full grid place-items-center" style={{ background: t.bg, color: t.fg }}><t.Icon className="w-4 h-4" strokeWidth={2.2} /></span>
          <div className="min-w-0">
            {opts.title && <h2 className="text-base font-bold text-[#071827] mb-1">{opts.title}</h2>}
            <p className="text-[15px] leading-relaxed text-[#071827] whitespace-pre-line">{message}</p>
          </div>
        </div>
        <button ref={okRef} type="button" onClick={() => done(true)}
          className="btn-primary mt-5 w-full text-sm">
          {opts.okLabel || l.done}
        </button>
      </div>
    </div>
  )
}

function mount(render: (done: (v: boolean | null) => void) => ReactElement): Promise<boolean | null> {
  if (typeof document === 'undefined') return Promise.resolve(false)
  return new Promise(resolve => {
    // remember where the focus was, make the page behind inert and keep Tab inside the dialog (UX-106)
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const host = document.createElement('div')
    document.body.appendChild(host)
    const behind = Array.from(document.body.children).filter(el => el !== host && !el.hasAttribute('inert')) as HTMLElement[]
    behind.forEach(el => el.setAttribute('inert', ''))
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const f = Array.from(host.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      if (!f.length) return
      const first = f[0], last = f[f.length - 1]
      const at = document.activeElement
      if (e.shiftKey && (at === first || !host.contains(at))) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (at === last || !host.contains(at))) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', trap)
    const root = createRoot(host)
    let settled = false
    const done = (v: boolean | null) => {
      if (settled) return
      settled = true
      document.removeEventListener('keydown', trap)
      behind.forEach(el => el.removeAttribute('inert'))
      resolve(v)
      setTimeout(() => {
        root.unmount(); host.remove()
        // unless the caller already moved the focus somewhere on purpose
        const now = document.activeElement
        if (opener && opener.isConnected && (!now || now === document.body)) { try { opener.focus() } catch {} }
      }, 0)
    }
    root.render(render(done))
  })
}

export function askConfirm(message: string, opts: Opts & { dismissValue: null }): Promise<boolean | null>
export function askConfirm(message: string, opts?: Opts): Promise<boolean>
export function askConfirm(message: string, opts: Opts = {}): Promise<boolean | null> {
  return mount(done => <Dialog message={message} opts={opts} done={done} />)
}

/** Branded replacement for window.alert: one gold «حسناً» button; resolves when closed. */
export function notify(message: string, opts: NotifyOpts = {}): Promise<void> {
  return mount(done => <Notice message={message} opts={opts} done={done} />).then(() => undefined)
}

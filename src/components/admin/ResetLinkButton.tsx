'use client'
// owner 2026-11-28: a one-time «set a new password» link for someone who forgot it (POST /api/admin/reset-link).
// The admin hands the link over (WhatsApp…); the person opens it and chooses the password himself.
import { useState } from 'react'

export default function ResetLinkButton({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState('')
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  async function make() {
    setBusy(true); setMsg(''); setLink(''); setCopied(false)
    const r = await fetch('/api/admin/reset-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok || !j?.link) { setMsg(j?.error === 'no_email' ? 'لا يوجد بريد إلكتروني لهذا الحساب، فهو يدخل برقم الجوال ولا يحتاج كلمة مرور.' : j?.error === 'closed' ? 'الحساب مغلق نهائياً.' : j?.error === 'admin_target' ? 'لا يُنشأ رابط لحساب إدارة.' : 'تعذّر إنشاء الرابط: ' + (j?.error || r.status)); return }
    setLink(j.link)
  }
  async function copy() { try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setCopied(false) } }
  return (
    <div className="mb-3 pb-3 border-b border-amber-200 space-y-2">
      <div className="text-xs text-[#0B2438] font-bold">الأفضل: رابط يختار به صاحب الحساب كلمة مروره بنفسه</div>
      <p className="text-xs text-gray-600">رابط لمرة واحدة صالح لمدة ساعة، يعمل على أي جهاز. أرسله لصاحب الحساب أو افتحه أنت إن كان الحساب حسابك.</p>
      <button type="button" onClick={make} disabled={busy} className="text-xs px-4 py-2 rounded-xl font-semibold text-white bg-[#0B2438] disabled:opacity-50">{busy ? '...' : 'إنشاء رابط إعادة تعيين كلمة المرور'}</button>
      {link && (
        <div className="flex flex-wrap items-center gap-2">
          <input readOnly value={link} dir="ltr" className="input-field text-xs flex-1 min-w-[200px]" onFocus={e => e.currentTarget.select()} aria-label="رابط إعادة تعيين كلمة المرور" />
          <button type="button" onClick={copy} className="text-xs px-3 py-2 rounded-xl font-semibold border border-[#0B2438]/30 bg-white">{copied ? 'نُسخ' : 'انسخ الرابط'}</button>
        </div>
      )}
      {msg && <p className="text-xs text-red-600">{msg}</p>}
    </div>
  )
}

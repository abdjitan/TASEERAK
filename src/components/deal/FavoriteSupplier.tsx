'use client'
// «أضِف إلى موردي» (migration 323, owner 2026-12-07 review week 2): a buyer keeps a seller in «موردوني»
// to ask him again directly. Rows are the buyer's own (RLS); only real sellers can be added.
import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

export default function FavoriteSupplier({ supplierId, locale, className = '' }: {
  supplierId: string
  locale: string
  className?: string
}) {
  const L = (en: string, ur: string, ar: string) => (locale === 'en' ? en : locale === 'ur' ? ur : ar)
  const [me, setMe] = useState<string | null>(null)
  const [fav, setFav] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    const sb = createClient()
    sb.auth.getSession().then(async ({ data }: any) => {
      const uid = data?.session?.user?.id
      if (!uid || uid === supplierId || !alive) return
      const { data: row } = await sb.from('favorite_suppliers').select('supplier_id').eq('buyer_id', uid).eq('supplier_id', supplierId).maybeSingle()
      if (!alive) return
      setMe(uid); setFav(!!row)
    }, () => {})
    return () => { alive = false }
  }, [supplierId])

  if (!me || fav === null) return null

  async function toggle() {
    if (busy || !me) return
    setBusy(true)
    const sb = createClient()
    const { error } = fav
      ? await sb.from('favorite_suppliers').delete().eq('buyer_id', me).eq('supplier_id', supplierId)
      : await sb.from('favorite_suppliers').insert({ buyer_id: me, supplier_id: supplierId })
    setBusy(false)
    if (!error) setFav(!fav)
  }

  return (
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={fav}
      className={`print:hidden inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-bold border bg-white disabled:opacity-60 ${fav ? 'border-[#D4A543] text-[#9D7425]' : 'border-[#0B2438] text-[#0B2438] hover:bg-[#0B2438]/5'} ${className}`}>
      <Star className="w-4 h-4" fill={fav ? '#D4A543' : 'none'} stroke={fav ? '#9D7425' : 'currentColor'} aria-hidden />
      {fav ? L('In my suppliers', 'میرے سپلائرز میں', 'ضمن مورديّ') : L('Add to my suppliers', 'میرے سپلائرز میں شامل کریں', 'أضِف إلى مورديّ')}
    </button>
  )
}

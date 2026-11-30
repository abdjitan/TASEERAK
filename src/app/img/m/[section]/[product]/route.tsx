import { ImageResponse } from 'next/og'
import { findProduct, sectionInfo } from '@/lib/publicCatalog'
import { productImageUrl } from '@/lib/productImage'

// The public catalog's material pictures, marked «taseerak.com» (owner 2026-11-30: protect what we show).
// The public pages link here instead of the storage file, so the clean original is never in their HTML.
// Each picture is drawn once and then served from the CDN cache.
export const revalidate = 2592000

const SIZE = 400
const toDataUrl = (buf: ArrayBuffer, type: string) => `data:${type};base64,${Buffer.from(buf).toString('base64')}`

export async function GET(req: Request, { params }: { params: Promise<{ section: string; product: string }> }) {
  const { section, product } = await params
  const p = sectionInfo(section) ? findProduct(section, product) : null
  const src = p ? productImageUrl(p.name, SIZE) : ''
  if (!src) return new Response('not found', { status: 404 })
  const origin = new URL(req.url).origin
  const [pic, logo] = await Promise.all([
    fetch(src, { headers: { accept: 'image/png,image/jpeg' } }),
    fetch(`${origin}/icons/icon-192.png`),
  ])
  const type = (pic.headers.get('content-type') || '').split(';')[0]
  if (!pic.ok || !/^image\/(png|jpeg)$/.test(type)) return new Response('not found', { status: 404 })
  const picUrl = toDataUrl(await pic.arrayBuffer(), type)
  const logoUrl = logo.ok ? toDataUrl(await logo.arrayBuffer(), 'image/png') : ''

  return new ImageResponse(
    (
      <div style={{ width: SIZE, height: SIZE, display: 'flex', position: 'relative', background: '#ffffff' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={picUrl} width={SIZE} height={SIZE} style={{ position: 'absolute', top: 0, left: 0, objectFit: 'contain' }} alt="" />
        <div style={{ position: 'absolute', top: 0, left: 0, width: SIZE, height: SIZE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ display: 'flex', fontSize: 46, fontWeight: 700, color: 'rgba(7,24,39,0.13)', transform: 'rotate(-30deg)', letterSpacing: 2 }}>taseerak.com</div>
        </div>
        <div style={{ position: 'absolute', right: 12, bottom: 12, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(7,24,39,0.78)', borderRadius: 10, padding: '5px 9px 5px 5px' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logoUrl ? <img src={logoUrl} width={26} height={26} style={{ borderRadius: 6 }} alt="" /> : null}
          <div style={{ display: 'flex', fontSize: 15, fontWeight: 700, color: '#F5C55B' }}>taseerak.com</div>
        </div>
      </div>
    ),
    { width: SIZE, height: SIZE, headers: { 'cache-control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400' } },
  )
}

import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/siteUrl'
import { PUBLIC_SECTIONS, sectionCatalog, productPath } from '@/lib/publicCatalog'

export const revalidate = 86400

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl()
  const now = new Date()
  const out: MetadataRoute.Sitemap = [
    { url: base, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    // /prices and /suppliers come back when the price board has data (FEATURES.priceBoard)
    { url: `${base}/materials`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${base}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/register`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/join/seller`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/join/company`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/deal-protection`, lastModified: now, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${base}/contact`, lastModified: now, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ]
  // the public catalog (owner 2026-11-30): every section and every material page
  for (const s of PUBLIC_SECTIONS) {
    out.push({ url: `${base}/materials/${s.key}`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 })
    for (const p of sectionCatalog(s.key).products) out.push({ url: `${base}${productPath(s.key, p)}`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 })
  }
  return out
}

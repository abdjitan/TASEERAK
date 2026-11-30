// Public, indexable catalog (owner 2026-11-30: be found and recommended by search engines and AI
// assistants). Built from the same display layer as the request page (browseCategories), so every
// product page leads to the real catalog. No prices here: nothing is shown that is not real data.

import { BROWSE_SECTIONS, getSectionGroups, type BrowseSection, type SectionGroup } from '@/lib/browseCategories'
import { productSlug } from '@/lib/productImage'
import type { Sector } from '@/types'

export type PublicProduct = { name: string; sector: Sector; slug: string; group: string; groupAr: string; groupEn: string }

// the sections shown publicly ('insulation' is a legacy key with no products)
export const PUBLIC_SECTIONS = BROWSE_SECTIONS.filter(s => s.key !== 'insulation')

export function sectionInfo(key: string) {
  return PUBLIC_SECTIONS.find(s => s.key === key) || null
}

// readable Arabic slug: letters and digits kept, everything else becomes one hyphen
export function nameSlug(name: string): string {
  return name
    .replace(/[ً-ْـ]/g, '')            // diacritics, tatweel
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90) || productSlug(name)
}

const CACHE = new Map<string, { groups: SectionGroup[]; products: PublicProduct[]; bySlug: Map<string, PublicProduct> }>()

export function sectionCatalog(section: BrowseSection) {
  const hit = CACHE.get(section)
  if (hit) return hit
  const groups = getSectionGroups(section).filter(g => g.items.length)
  const products: PublicProduct[] = []
  const bySlug = new Map<string, PublicProduct>()
  for (const g of groups) for (const it of g.items) {
    let slug = nameSlug(it.name)
    if (bySlug.has(slug)) slug = `${slug}-${productSlug(it.name).slice(0, 5)}`
    const p: PublicProduct = { name: it.name, sector: it.sector, slug, group: g.group, groupAr: g.ar, groupEn: g.en }
    products.push(p); bySlug.set(slug, p)
  }
  const v = { groups, products, bySlug }
  CACHE.set(section, v)
  return v
}

export function findProduct(section: string, slug: string): PublicProduct | null {
  if (!sectionInfo(section)) return null
  let s = slug
  try { s = decodeURIComponent(slug) } catch {}
  return sectionCatalog(section as BrowseSection).bySlug.get(s) || null
}

export function productPath(section: string, p: PublicProduct): string {
  return `/materials/${section}/${encodeURIComponent(p.slug)}`
}

// the material's picture on the public pages: the marked copy (src/app/img/m), never the storage original
export function publicImagePath(section: string, p: PublicProduct): string {
  return `/img/m/${section}/${encodeURIComponent(p.slug)}`
}

export function totalPublicProducts(): number {
  return PUBLIC_SECTIONS.reduce((n, s) => n + sectionCatalog(s.key).products.length, 0)
}

// the request page, opened on this material in the catalog guide
export function requestHref(section: string, q?: string): string {
  const qs = new URLSearchParams({ section })
  if (q) qs.set('q', q.slice(0, 80))
  return `/contractor/rfq/quick?${qs.toString()}`
}

export function jsonLd(data: unknown): string {
  // safe inside <script type="application/ld+json">
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

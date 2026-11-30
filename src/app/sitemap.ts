import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/siteUrl'

// owner 2026-11-30: a search result must always be the official home page, never an inner link.
// Only the home page is listed; the catalog pages are noindex and their material names are on the home page.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteUrl(), lastModified: new Date(), changeFrequency: 'weekly', priority: 1 }]
}

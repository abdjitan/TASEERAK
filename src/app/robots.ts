import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/siteUrl'

// صفحات خاصة خلف تسجيل الدخول — لا داعي لفهرستها
const PRIVATE = ['/api/', '/admin', '/contractor', '/supplier/', '/messages', '/settings', '/orders', '/project', '/onboarding']
// AI assistants' crawlers are welcome on the public pages (owner 2026-11-30: be recommended by AI)
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'anthropic-ai',
  'Google-Extended', 'PerplexityBot', 'Perplexity-User', 'Applebot-Extended', 'Bingbot', 'CCBot', 'meta-externalagent']

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl()
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      { userAgent: AI_BOTS, allow: ['/', '/materials', '/faq', '/llms.txt'], disallow: PRIVATE },
      // SEO-spy and bulk-copy crawlers: nothing (they are also refused by the middleware on the catalog)
      { userAgent: ['SemrushBot', 'AhrefsBot', 'MJ12bot', 'DotBot', 'BLEXBot', 'DataForSeoBot', 'serpstatbot', 'Bytespider', 'PetalBot'], disallow: '/' },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  }
}

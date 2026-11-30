// Protection for the public catalog (owner 2026-11-30: «اعمل اي شي يحمي»).
// The public pages (/materials, /faq, /llms.txt, catalog images) stay open to people and to the
// search/AI crawlers we want, but bulk copying is slowed down:
//  • known scraping tools and SEO-spy crawlers get 403
//  • one address opening pages faster than a person can read gets 429 for a minute
// The counters live in the middleware instance's memory: a first layer that stops naive bulk
// downloads at no cost (no database call on public pages). Search crawlers are exempt by user agent.

const BLOCKED_UA = /(python-requests|python-urllib|aiohttp|httpx|scrapy|curl\/|wget|go-http-client|okhttp|java\/|libwww|httrack|node-fetch|axios|undici|headlesschrome|phantomjs|puppeteer|playwright|selenium|semrushbot|ahrefsbot|mj12bot|dotbot|blexbot|dataforseobot|serpstatbot|bytespider|petalbot|zoominfobot|siteauditbot|screaming frog)/i

// crawlers we want (search engines and AI assistants): never rate-limited
const GOOD_BOTS = /(googlebot|google-inspectiontool|adsbot-google|googleother|bingbot|bingpreview|msnbot|duckduckbot|applebot|yandexbot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-searchbot|claude-user|anthropic-ai|perplexitybot|perplexity-user|ccbot|meta-externalagent|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot)/i

const WINDOWS: { ms: number; max: number }[] = [
  { ms: 60_000, max: 60 },        // a page plus its picture is 2 hits: ~30 pages a minute
  { ms: 10 * 60_000, max: 400 },  // ~200 pages in ten minutes
]
const hits = new Map<string, number[]>()

export type GuardResult = { ok: true } | { ok: false; status: 403 | 429 }

export function guardPublic(ip: string, ua: string, now = Date.now()): GuardResult {
  if (!ua || BLOCKED_UA.test(ua)) return { ok: false, status: 403 }
  if (GOOD_BOTS.test(ua)) return { ok: true }
  if (!ip) return { ok: true }
  if (hits.size > 20_000) hits.clear()
  const longest = WINDOWS[WINDOWS.length - 1].ms
  const list = (hits.get(ip) || []).filter(t => now - t < longest)
  list.push(now)
  hits.set(ip, list)
  for (const w of WINDOWS) {
    if (list.filter(t => now - t < w.ms).length > w.max) return { ok: false, status: 429 }
  }
  return { ok: true }
}

export function isPublicCatalogPath(path: string): boolean {
  return path === '/materials' || path.startsWith('/materials/') || path === '/faq' || path === '/llms.txt' || path.startsWith('/img/m/')
}

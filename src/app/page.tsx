import fs from 'fs'
import path from 'path'
import type { Metadata } from 'next'
import LandingBoot from '@/components/LandingBoot'
import { PUBLIC_SECTIONS, sectionCatalog } from '@/lib/publicCatalog'

export const metadata: Metadata = {
  title: 'تسعيرك | Taseerak — منصة التسعير والتوريد لمواد البناء',
  description: 'اطلب تسعيرة واحدة، ويتنافس عليها الموردون. منصة التسعير والتوريد لمواد البناء في السعودية.',
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// owner 2026-11-30: a search result is always the official home page (every other page is noindex),
// so the materials people search for are named here: each section with the materials of its groups.
function materialsBlock(): string {
  const rows = PUBLIC_SECTIONS.map(s => {
    const { groups, products } = sectionCatalog(s.key)
    const names: string[] = []
    for (const g of groups) for (const it of g.items.slice(0, 4)) if (names.length < 40) names.push(it.name)
    return `<details class="reveal"><summary>أسعار ${esc(s.ar)} <span style="opacity:.6;font-weight:400">(${products.length} مادة)</span></summary>`
      + `<p>${names.map(esc).join('، ')}، وغيرها. <a href="/contractor/rfq/quick?section=${s.key}">اطلب تسعير ${esc(s.ar)}</a></p></details>`
  }).join('')
  return `<section class="section faq" id="materials"><div class="wrap"><div class="section-head reveal">`
    + `<span class="eyebrow"><span class="dot"></span><span>دليل المواد</span></span>`
    + `<h2>أسعار مواد البناء من عدة موردين في السعودية</h2>`
    + `<p>اطلب سعر أي مادة من هذه المواد مجاناً، ويصلك أكثر من عرض من موردين ومحلات في منطقتك، شامل ضريبة القيمة المضافة.</p>`
    + `</div><div class="faq-list">${rows}</div></div></section>\n`
}

// The marketing landing is the high-fidelity design (hero canvas, live-offer card,
// BOQ demo, sections, footer). It uses the design's own stylesheet + script, which
// are served from /public/design. The markup lives in src/lib/landing.html and is
// read at build time and inlined here.
export default function LandingPage() {
  const MARK = '<!-- ============ BOQ FEATURE ============ -->'
  let html = fs.readFileSync(path.join(process.cwd(), 'src', 'lib', 'landing.html'), 'utf8')
  if (html.includes(MARK)) html = html.replace(MARK, materialsBlock() + MARK)
  return (
    <>
      <link rel="stylesheet" href="/design/styles.css" />
      <link rel="stylesheet" href="/design/master-brand.css" />
      <div id="taseerak-landing" dangerouslySetInnerHTML={{ __html: html }} />
      <LandingBoot />
    </>
  )
}

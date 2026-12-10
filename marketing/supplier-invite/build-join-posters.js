// Supplier-first phase posters (TASEERAK brief 2026-12-08): one language per poster (ar / en / ur),
// two sizes: chat 1080x1350 and WhatsApp Status 1080x1920. QR + link → https://taseerak.com/join.
// Copy follows the 2026-11-21 consumer-law rules: no superlatives, no promised request volume.
// Run from the repo root: node marketing/supplier-invite/build-join-posters.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const QRCode = require('qrcode');
const { storeBadges, LEGAL } = require('./badges');

const dir = __dirname;
const root = path.join(dir, '..', '..');
const out = path.join(dir, 'posters-join');
fs.mkdirSync(out, { recursive: true });

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const JOIN = 'https://taseerak.com/join';
const SHOW = 'taseerak.com/join';
const SECTIONS = ['building', 'plumbing', 'electrical', 'finishing', 'hvac_fire', 'tools'];
const SIZES = { chat: [1080, 1350], status: [1080, 1920] };

const T = {
  ar: {
    dir: 'rtl', font: "'IBM Plex Sans Arabic'",
    kicker: 'نستقبل الموردين الآن',
    title: 'سجّل محلك أو شركتك مجانًا',
    sub: 'وكن من أوائل من تصلهم طلبات التسعير في منطقتك',
    steps: ['يرسل المقاول أو المشتري قائمة المواد التي يحتاجها', 'يصلك الطلب بحسب تخصصك', 'تسعّر كل مادة من جوالك أو من الموقع'],
    perks: ['مجاناً خلال الإطلاق', 'أسعارك يراها صاحب الطلب فقط'],
    cta: 'سجّل الآن مجاناً',
    scan: 'امسح الرمز للتسجيل',
    avail: 'متوفر على',
    honest: 'نستقبل الموردين الآن استعداداً للإطلاق العام قريباً',
    secs: ['البناء', 'السباكة', 'الكهرباء', 'التشطيبات', 'التكييف والحريق', 'العدد والمعدات'],
  },
  en: {
    dir: 'ltr', font: "'Inter', 'IBM Plex Sans Arabic'",
    kicker: 'Now onboarding suppliers',
    title: 'List your shop<br>or company for free',
    sub: 'Be among the first to receive price requests in your area',
    steps: ['A contractor or buyer sends their materials list', 'The request reaches you by specialty', 'You price each item from your phone or the website'],
    perks: ['Free during the launch', 'Only the requester sees your prices'],
    cta: 'Register now, free',
    scan: 'Scan to register',
    avail: 'Available on',
    honest: 'We are onboarding suppliers now, ahead of our public launch',
    secs: ['Building', 'Plumbing', 'Electrical', 'Finishing', 'HVAC & Fire', 'Tools'],
  },
  ur: {
    dir: 'rtl', font: "'Noto Nastaliq Urdu', 'IBM Plex Sans Arabic'",
    kicker: 'ابھی سپلائرز کی رجسٹریشن جاری ہے',
    title: 'اپنی دکان یا کمپنی مفت رجسٹر کریں',
    sub: 'اور اپنے علاقے میں قیمت کی درخواستیں پانے والے پہلے سپلائرز میں شامل ہوں',
    steps: ['ٹھیکیدار یا خریدار مطلوبہ سامان کی فہرست بھیجتا ہے', 'درخواست آپ کی مہارت کے مطابق آپ تک پہنچتی ہے', 'آپ ہر آئٹم کی قیمت موبائل یا ویب سائٹ سے دیتے ہیں'],
    perks: ['لانچ کے دوران مفت', 'آپ کی قیمتیں صرف درخواست دینے والا دیکھتا ہے'],
    cta: 'ابھی مفت رجسٹر کریں',
    scan: 'رجسٹر کرنے کے لیے اسکین کریں',
    avail: 'دستیاب ہے',
    honest: 'عام لانچ کی تیاری میں ہم ابھی سپلائرز کو رجسٹر کر رہے ہیں',
    secs: ['تعمیرات', 'پلمبنگ', 'بجلی', 'فنشنگ', 'اے سی و فائر', 'اوزار'],
  },
};

function page(t, lang, W, H, a) {
  const ur = lang === 'ur';
  const tall = H > 1500;
  const heroH = tall ? 900 : 640;
  // Status: big type, phone readers glance for ~5 s.
  const s = (chat, status) => (tall ? status : chat);
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;background:#071827;overflow:hidden}
body{font-family:${t.font},sans-serif;color:#fff;position:relative}
.hero{position:absolute;inset:0 0 auto 0;height:${heroH}px;background:url(${a.hero}) center/cover}
.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,24,39,.35) 0%,rgba(7,24,39,.55) 45%,#071827 100%)}
.frame{position:absolute;inset:28px;border:1.5px solid rgba(212,165,67,.55);border-radius:28px;pointer-events:none}
.wrap{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;align-items:center;padding:${s(ur ? '52px 72px 48px' : '60px 72px 52px', ur ? '70px 72px 56px' : '76px 72px 60px')}}
.logo{width:${s(ur ? 190 : 220, 260)}px;filter:drop-shadow(0 8px 24px rgba(0,0,0,.55))}
.kicker{margin-top:${s(14, 24)}px;font-size:${s(ur ? 25 : 27, ur ? 30 : 32)}px;font-weight:600;color:#071827;background:linear-gradient(90deg,#D4A543,#F5C55B);padding:${ur ? '6px 28px 14px' : '8px 28px'};border-radius:999px}
h1{max-width:${s(860, 900)}px;margin-top:${s(ur ? 18 : 24, 40)}px;text-align:center;font-size:${s(ur ? 48 : lang === "en" ? 56 : 64, ur ? 60 : lang === "en" ? 76 : 84)}px;line-height:${ur ? 1.65 : 1.22};font-weight:700;color:#fff;text-shadow:0 4px 24px rgba(0,0,0,.5)}
.sub{margin-top:${s(ur ? 10 : 16, 26)}px;text-align:center;font-size:${s(ur ? 24 : 30, ur ? 30 : lang === "en" ? 33 : 38)}px;line-height:${ur ? 1.9 : 1.45};color:#F5C55B;font-weight:600;max-width:900px}
.steps{margin-top:${s(ur ? 22 : 34, 28)}px;display:flex;gap:20px;width:100%;${tall ? 'flex-direction:column;' : ''}}
.step{flex:1;background:linear-gradient(180deg,#102E45,#0B2438);border:1px solid rgba(212,165,67,.35);border-radius:22px;padding:${s(ur ? '18px 18px 14px' : '24px 22px', ur ? '14px 30px 20px' : lang === 'en' ? '18px 30px' : '26px 30px')};text-align:${tall ? 'start' : 'center'};${tall ? 'display:flex;align-items:center;gap:26px;' : ''}}
.num{width:58px;height:58px;${tall ? 'flex:none;' : 'margin:0 auto 14px;'}border-radius:50%;background:linear-gradient(135deg,#F5C55B,#9D7425);color:#071827;font:700 30px/58px 'Inter',sans-serif;text-align:center}
.step p{font-size:${s(ur ? 19 : lang === "en" ? 22 : 25, ur ? 26 : lang === "en" ? 29 : 34)}px;line-height:${ur ? 1.9 : 1.4};font-weight:500;color:#fff}
.perks{margin-top:${s(ur ? 22 : 28, 24)}px;display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
.perk{font-size:${s(ur ? 21 : 24, ur ? 26 : 30)}px;font-weight:600;color:#F5C55B;border:1.5px solid rgba(245,197,91,.6);border-radius:999px;padding:${ur ? '4px 24px 12px' : '9px 26px'}}
.secs{margin-top:${s(ur ? 20 : 28, 22)}px;width:100%;${tall ? "display:grid;grid-template-columns:repeat(3,1fr);row-gap:8px;justify-items:center" : "display:flex;justify-content:space-between"}}
.sec{width:140px;display:flex;flex-direction:column;align-items:center;gap:${ur ? 2 : 8}px}
.sec img{width:${s(ur ? 86 : 96, 92)}px;height:${s(ur ? 86 : 96, 92)}px;filter:drop-shadow(0 6px 14px rgba(0,0,0,.45))}
.sec span{font-size:${s(ur ? 17 : 19, ur ? 21 : 26)}px;font-weight:500;color:#C9D4DE;text-align:center;line-height:${ur ? 1.9 : 1.25};white-space:nowrap}
.bottom{margin-top:auto;width:100%;display:flex;${tall ? 'flex-wrap:wrap;row-gap:18px;' : ''}align-items:center;gap:30px;background:rgba(255,255,255,.04);border:1px solid rgba(212,165,67,.3);border-radius:24px;padding:${s('22px 28px', '24px 30px')}}
.qr{width:${s(160, 180)}px;height:${s(160, 180)}px;background:#fff;border-radius:14px;padding:12px;flex:none}
.qr svg{width:100%;height:100%;display:block}
.cta{flex:1;display:flex;flex-direction:column;gap:${ur ? 6 : 10}px}
.cta .big{font-size:${s(ur ? 32 : 38, ur ? 38 : 48)}px;font-weight:700;color:#F5C55B;line-height:${ur ? 1.8 : 1.2}}
.cta .site{font:700 ${s(36, 44)}px/1.1 'Inter',sans-serif;color:#fff;letter-spacing:.5px;direction:ltr;text-align:${t.dir === 'rtl' ? 'right' : 'left'}}
.cta .scan{font-size:${s(ur ? 18 : 21, ur ? 22 : 26)}px;color:#9FB0BF;line-height:${ur ? 1.9 : 1.3}}
.stores{display:flex;flex-direction:column;align-items:center;flex:none;gap:4px${tall ? ';width:100%;flex-direction:row;justify-content:center;gap:18px;padding-top:18px;border-top:1px solid rgba(212,165,67,.25)' : ''}}
.avail{font-size:${s(ur ? 17 : 19, ur ? 21 : 24)}px;color:#C9D4DE;line-height:${ur ? 1.9 : 1.3}}
.legal{margin-top:10px;font:500 ${s(13, 15)}px/1.3 'Inter',sans-serif;color:#6F8597;direction:ltr;text-align:center}
.honest{margin-top:${s(16, 28)}px;font-size:${s(ur ? 17 : 20, ur ? 21 : 25)}px;color:#8DA2B5;text-align:center;line-height:${ur ? 1.9 : 1.4}}
</style></head><body>
<div class="hero"></div><div class="frame"></div>
<div class="wrap">
  <img class="logo" src="${a.logo}" alt="Taseerak">
  <div class="kicker">${t.kicker}</div>
  <h1>${t.title}</h1>
  <p class="sub">${t.sub}</p>
  <div class="steps">${t.steps.map((x, i) => `<div class="step"><div class="num">${i + 1}</div><p>${x}</p></div>`).join('')}</div>
  <div class="perks">${t.perks.map((p) => `<span class="perk">${p}</span>`).join('')}</div>
  ${`<div class="secs">${a.icons.map((src, i) => `<div class="sec"><img src="${src}" alt=""><span>${t.secs[i]}</span></div>`).join('')}</div>`}
  <div class="bottom">
    <div class="qr">${a.qr}</div>
    <div class="cta"><div class="big">${t.cta}</div><div class="site">${SHOW}</div><div class="scan">${t.scan}</div></div>
    <div class="stores"><div class="avail">${t.avail}</div>${storeBadges(s(46, 58))}</div>
  </div>
  <div class="honest">${t.honest}</div>
  <div class="legal">${LEGAL}</div>
</div></body></html>`;
}

async function main() {
  const only = process.argv[2]; // optional: ar | en | ur
  const a = {};
  a.hero = 'data:image/jpeg;base64,' + (await sharp(path.join(root, 'public/hero/taseerak-market-city.webp')).resize(1080, 900, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer()).toString('base64');
  a.logo = 'data:image/png;base64,' + (await sharp(path.join(root, 'public/taseerak-metallic-logo.webp')).png().toBuffer()).toString('base64');
  a.qr = await QRCode.toString(JOIN, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#071827', light: '#FFFFFF' } });
  a.icons = [];
  for (const k of SECTIONS) a.icons.push('data:image/png;base64,' + (await sharp(path.join(root, `public/images/section-icons/${k}.webp`)).resize(220, 220).png().toBuffer()).toString('base64'));

  for (const [lang, t] of Object.entries(T)) {
    if (only && only !== lang) continue;
    for (const [size, [W, H]] of Object.entries(SIZES)) {
      const name = `join-${lang}-${size}`;
      const htmlPath = path.join(out, name + '.html');
      fs.writeFileSync(htmlPath, page(t, lang, W, H, a), 'utf8');
      const png = path.join(out, name + '.png');
      execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
        `--user-data-dir=${path.join(os.tmpdir(), 'taseerak-poster-chrome')}`,
        `--window-size=${W},${H}`, '--virtual-time-budget=8000', `--screenshot=${png}`, 'file:///' + htmlPath.replace(/\\/g, '/')], { stdio: 'ignore' });
      console.log(name, fs.existsSync(png) ? 'ok' : 'MISSING');
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });

// ONE trilingual supplier poster (owner via TASEERAK, 2026-12-10): Arabic lead, then English, then
// Urdu (Nastaliq), the same short message in each, official store badges, QR → taseerak.com/join.
// Sizes: chat 1080x1350, status 1080x1920, link card 1200x630 (for public/og-join.jpg, TASEERAK swaps it).
// Badges: the official, unmodified files in ./badges (google-play-en.png, app-store-en.svg). Until they
// are there, a dashed placeholder marks their place. No owner name anywhere; no promised orders.
// Run from the repo root: node marketing/supplier-invite/build-join-tri.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const QRCode = require('qrcode');

const dir = __dirname;
const root = path.join(dir, '..', '..');
const out = path.join(dir, 'posters-join');
fs.mkdirSync(out, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const JOIN = 'https://taseerak.com/join';
const SECTIONS = ['building', 'plumbing', 'electrical', 'finishing', 'hvac_fire', 'tools'];

const AR = { h: 'طلبات تسعير مواد البناء تصلك مباشرة', s: 'التسجيل مجاني خلال الإطلاق' };
const EN = { h: 'Building-material price requests, straight to you', s: 'Free registration during the launch' };
const UR = { h: 'تعمیراتی سامان کی قیمت کی درخواستیں براہِ راست آپ تک', s: 'لانچ کے دوران رجسٹریشن مفت' };
const LEGAL = 'Google Play and the Google Play logo are trademarks of Google LLC. App Store is a service mark of Apple Inc.';

const uri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;

function badges(a, h) {
  const one = (src, label) => src
    ? `<img src="${src}" style="height:${h}px;display:block" alt="${label}">`
    : `<div style="height:${h}px;width:${Math.round(h * 3.2)}px;border:2px dashed #F5C55B;border-radius:10px;color:#F5C55B;font:600 ${Math.round(h / 3.2)}px Inter;display:flex;align-items:center;justify-content:center">${label}</div>`;
  return `<div class="badges">${one(a.play, 'Google Play')}${one(a.apple, 'App Store')}</div>`;
}

function poster(a, W, H) {
  const tall = H > 1500;
  const s = (c, t) => (tall ? t : c);
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@500;600;700&family=Inter:wght@500;600;700;800&family=Noto+Nastaliq+Urdu:wght@500;700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;background:#071827;overflow:hidden;color:#fff}
.hero{position:absolute;inset:0 0 auto 0;height:${s(560, 820)}px;background:url(${a.hero}) center/cover}
.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,24,39,.3),rgba(7,24,39,.6) 50%,#071827)}
.frame{position:absolute;inset:26px;border:1.5px solid rgba(212,165,67,.55);border-radius:28px}
.wrap{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:${s('48px 70px 40px', '90px 70px 70px')}}
.logo{width:${s(200, 250)}px;filter:drop-shadow(0 8px 24px rgba(0,0,0,.55))}
.band{width:100%;text-align:center}
.ar{direction:rtl;font-family:'IBM Plex Sans Arabic'}
.ar h1{font-size:${s(62, 60)}px;line-height:1.3;font-weight:700;text-shadow:0 4px 24px rgba(0,0,0,.5)}
.ar p{margin-top:${s(12, 18)}px;font-size:${s(38, 46)}px;font-weight:700;color:#F5C55B}
.rule{width:62%;height:2px;margin:0 auto;background:linear-gradient(90deg,transparent,#D4A543,transparent)}
.en{font-family:Inter}
.en h2{font-size:${s(38, 37)}px;line-height:1.3;font-weight:700}
.en p{margin-top:${s(8, 12)}px;font-size:${s(28, 34)}px;font-weight:600;color:#F5C55B}
.ur{direction:rtl;font-family:'Noto Nastaliq Urdu'}
.ur h2{font-size:${s(36, 44)}px;line-height:1.95;font-weight:700}
.ur p{font-size:${s(28, 34)}px;line-height:1.9;font-weight:700;color:#F5C55B}
.icons{display:flex;justify-content:space-between;width:100%}
.icons img{width:${s(92, 120)}px;height:${s(92, 120)}px;filter:drop-shadow(0 6px 14px rgba(0,0,0,.45))}
.bottom{width:100%;display:flex;align-items:center;gap:30px;background:rgba(255,255,255,.04);border:1px solid rgba(212,165,67,.3);border-radius:24px;padding:${s('22px 26px', '30px 32px')};direction:ltr}
.qr{width:${s(190, 240)}px;height:${s(190, 240)}px;background:#fff;border-radius:14px;padding:12px;flex:none}
.qr svg{width:100%;height:100%;display:block}
.right{flex:1;display:flex;flex-direction:column;gap:${s(16, 22)}px}
.site{font:800 ${s(44, 52)}px/1.1 Inter;color:#fff}
.badges{display:flex;gap:16px;align-items:center}
.legal{margin-top:${s(12, 18)}px;font:500 ${s(13, 16)}px/1.3 Inter;color:#6F8597;text-align:center}
</style></head><body>
<div class="hero"></div><div class="frame"></div>
<div class="wrap">
  <img class="logo" src="${a.logo}" alt="Taseerak">
  <div class="band ar"><h1>${AR.h}</h1><p>${AR.s}</p></div>
  <div class="rule"></div>
  <div class="band en"><h2>${EN.h}</h2><p>${EN.s}</p></div>
  <div class="rule"></div>
  <div class="band ur"><h2>${UR.h}</h2><p>${UR.s}</p></div>
  <div class="icons">${a.icons.map((i) => `<img src="${i}" alt="">`).join('')}</div>
  <div class="bottom">
    <div class="qr">${a.qr}</div>
    <div class="right"><div class="site">taseerak.com/join</div>${badges(a, s(62, 74))}</div>
  </div>
  <div class="legal">${LEGAL}</div>
</div></body></html>`;
}

// Link card: no QR (it is shown inside chats as a preview), three short lines + badges.
function card(a) {
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@600;700&family=Inter:wght@600;700&family=Noto+Nastaliq+Urdu:wght@700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1200px;height:630px;overflow:hidden;color:#fff;background:#071827}
.bg{position:absolute;inset:0;background:url(${a.hero}) center/cover}
.bg:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(7,24,39,.55) 0%,rgba(7,24,39,.92) 45%,#071827 100%)}
.wrap{position:relative;z-index:2;height:100%;display:flex;align-items:center;gap:40px;padding:0 60px}
.logo{width:300px;flex:none;filter:drop-shadow(0 8px 24px rgba(0,0,0,.6))}
.txt{flex:1;text-align:center}
.ar{direction:rtl;font:700 46px/1.3 'IBM Plex Sans Arabic'}
.ar2{direction:rtl;margin-top:6px;font:700 30px 'IBM Plex Sans Arabic';color:#F5C55B}
.en{margin-top:18px;font:700 26px/1.3 Inter}
.ur{direction:rtl;margin-top:4px;font:700 24px/1.9 'Noto Nastaliq Urdu'}
.site{margin-top:14px;font:700 30px Inter;color:#F5C55B}
.badges{margin-top:16px;display:flex;gap:14px;justify-content:center}
</style></head><body><div class="bg"></div>
<div class="wrap"><img class="logo" src="${a.logo}" alt="Taseerak">
<div class="txt"><div class="ar">${AR.h}</div><div class="ar2">${AR.s}</div><div class="en">${EN.h}</div><div class="ur">${UR.h}</div>
<div class="site">taseerak.com/join</div>${badges(a, 52)}</div></div></body></html>`;
}

function shoot(name, html, W, H) {
  const htmlPath = path.join(out, name + '.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  const png = path.join(out, name + '.png');
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--user-data-dir=${path.join(os.tmpdir(), 'taseerak-poster-chrome')}`,
    `--window-size=${W},${H}`, '--virtual-time-budget=8000', `--screenshot=${png}`, 'file:///' + htmlPath.replace(/\\/g, '/')], { stdio: 'ignore' });
  console.log(name, fs.existsSync(png) ? 'ok' : 'MISSING');
}

async function main() {
  const a = {};
  a.hero = 'data:image/jpeg;base64,' + (await sharp(path.join(root, 'public/hero/taseerak-market-city.webp')).resize(1200, 820, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer()).toString('base64');
  a.logo = 'data:image/png;base64,' + (await sharp(path.join(root, 'public/taseerak-metallic-logo.webp')).png().toBuffer()).toString('base64');
  a.qr = await QRCode.toString(JOIN, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#071827', light: '#FFFFFF' } });
  a.icons = [];
  for (const k of SECTIONS) a.icons.push('data:image/png;base64,' + (await sharp(path.join(root, `public/images/section-icons/${k}.webp`)).resize(240, 240).png().toBuffer()).toString('base64'));
  const b = path.join(dir, 'badges');
  if (fs.existsSync(path.join(b, 'google-play-en.png'))) a.play = uri(path.join(b, 'google-play-en.png'), 'image/png');
  if (fs.existsSync(path.join(b, 'app-store-en.svg'))) a.apple = uri(path.join(b, 'app-store-en.svg'), 'image/svg+xml');
  shoot('join-tri-chat', poster(a, 1080, 1350), 1080, 1350);
  shoot('join-tri-status', poster(a, 1080, 1920), 1080, 1920);
  shoot('join-tri-card', card(a), 1200, 630);
}
main().catch((e) => { console.error(e); process.exit(1); });

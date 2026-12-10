// Official store badges for the posters, unmodified files from ./badges (downloaded by TASEERAK
// with the owner's approval, 2026-12-10). Equal visual height: the Google Play PNG (646x250) carries
// its own clear space (41 px around a 564x168 badge), so it is drawn taller; the Apple SVG has none,
// so it gets a quarter of its height as padding around it (Apple's minimum clear space).
const fs = require('fs');
const path = require('path');

const B = path.join(__dirname, 'badges');
const uri = (f, type) => `data:${type};base64,${fs.readFileSync(path.join(B, f)).toString('base64')}`;
const PLAY_FULL = 250 / 168; // image height per visible badge height
const LEGAL = 'Google Play and the Google Play logo are trademarks of Google LLC. App Store is a service mark of Apple Inc.';

function has() {
  return fs.existsSync(path.join(B, 'google-play-en.png')) && fs.existsSync(path.join(B, 'app-store-en.svg'));
}

// h = visible badge height in px; lang picks the Google Play file (ar → Arabic, others → English;
// Apple only offered the English file). dir: 'row' or 'column'.
function storeBadges(h, { lang = 'en', dir = 'row', justify = 'center' } = {}) {
  const play = uri(lang === 'ar' && fs.existsSync(path.join(B, 'google-play-ar.png')) ? 'google-play-ar.png' : 'google-play-en.png', 'image/png');
  const apple = uri('app-store-en.svg', 'image/svg+xml');
  const pad = Math.round(h / 4);
  const g = Math.round(h * PLAY_FULL);
  return `<div class="store-badges" style="display:flex;flex-direction:${dir};align-items:center;justify-content:${justify};direction:ltr">`
    + `<img src="${play}" alt="Get it on Google Play" style="height:${g}px;display:block">`
    + `<span style="padding:${pad}px;display:block"><img src="${apple}" alt="Download on the App Store" style="height:${h}px;display:block"></span>`
    + `</div>`;
}

module.exports = { has, storeBadges, LEGAL };

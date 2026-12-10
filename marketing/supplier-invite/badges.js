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

// h = visible artwork height in px. dir: 'row' or 'column'.
function storeBadges(h, { dir = 'row', justify = 'center' } = {}) {
  // English Google Play file everywhere so both badges match in language (owner 2026-12-10).
  // Its built-in transparent padding is clipped in CSS (artwork untouched) so both artwork boxes
  // are exactly h px tall; then the same clear space (h/4) is given around each.
  const play = uri('google-play-en.png', 'image/png');
  const apple = uri('app-store-en.svg', 'image/svg+xml');
  const pad = Math.round(h / 4);
  const g = h * PLAY_FULL;
  const cut = (g - h) / 2;
  const w = h * 564 / 168;
  const box = (inner, width) => `<span style="display:block;padding:${pad / 2}px"><span style="display:block;width:${width.toFixed(1)}px;height:${h}px;overflow:hidden">${inner}</span></span>`;
  return `<div class="store-badges" style="display:flex;flex-direction:${dir};align-items:center;justify-content:${justify};direction:ltr">`
    + box(`<img src="${play}" alt="Get it on Google Play" style="height:${g.toFixed(1)}px;margin:-${cut.toFixed(1)}px 0 0 -${cut.toFixed(1)}px;display:block">`, w)
    + box(`<img src="${apple}" alt="Download on the App Store" style="height:${h}px;display:block">`, h * 119.66407 / 40)
    + `</div>`;
}

module.exports = { has, storeBadges, LEGAL };

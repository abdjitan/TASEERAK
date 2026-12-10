// Supplier recruitment video (TASEERAK brief 2026-12-08): a seller gets a request in their specialty,
// prices each item, sends the offer, and is chosen for some items. 24 s. Prices are illustrative and
// the frame says so. Works in both 1080x1920 (Status/social) and 1920x1080 (/join web cut): the layout
// follows the composition size. MSA only, no superlatives, no promised request volume.
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, FONT, prog, pop, Phone, AppBar } from './theme';

const ITEMS = [
  { name: 'حديد تسليح ١٦ مم', qty: '٥ طن', price: '١٣٬٥٠٠', won: true },
  { name: 'أسمنت مقاوم', qty: '٢٠٠ كيس', price: '٣٬١٠٠', won: false },
  { name: 'بلك ٢٠ سم', qty: '٣٠٠٠ حبة', price: '٧٬٠٥٠', won: true },
  { name: 'رمل أحمر', qty: '٤ نقلات', price: '٢٬٣٢٠', won: false },
];
const TYPE_AT = [130, 175, 220, 265]; // frame each price is typed in
const SEND = 345;
const CHOSEN = 440;
const END = 560;

const LINES = [
  { from: 0, to: 110, text: 'طلب تسعير جديد في تخصصك' },
  { from: 110, to: 330, text: 'سعّر كل مادة على حدة' },
  { from: 330, to: 430, text: 'وأرسل عرضك من جوالك' },
  { from: 430, to: END, text: 'ويختار المشتري لكل مادة' },
];

const Line: React.FC<{ wide: boolean }> = ({ wide }) => {
  const f = useCurrentFrame();
  const l = LINES.find((x) => f >= x.from && f < x.to);
  if (!l) return null;
  const o = prog(f, l.from, l.from + 12) * (1 - prog(f, l.to - 10, l.to));
  const box: React.CSSProperties = wide
    ? { position: 'absolute', top: 380, right: 130, width: 900, textAlign: 'right' }
    : { position: 'absolute', top: 150, left: 70, right: 70, textAlign: 'center' };
  return (
    <div style={{ ...box, opacity: o, transform: `translateY(${(1 - o) * 24}px)`, fontSize: wide ? 82 : 76, fontWeight: 700, lineHeight: 1.3, color: C.white }}>
      {l.text}
    </div>
  );
};

// What the seller sees on the phone.
const Screen: React.FC = () => {
  const f = useCurrentFrame();
  const notif = pop(f, 30, 12) * (1 - prog(f, 100, 112));
  const list = prog(f, 100, 118);
  const sent = f >= SEND + 12;
  const btnPress = f >= SEND && f < SEND + 12 ? 0.94 : 1;
  const chosen = pop(f, CHOSEN, 12);
  return (
    <div style={{ position: 'absolute', inset: 0, direction: 'rtl', fontFamily: FONT, background: '#F5F7FA' }}>
      <AppBar title="طلبات التسعير" />
      {/* incoming request notification */}
      {notif > 0.01 && (
        <div style={{ position: 'absolute', top: 230 + (1 - notif) * -140, left: 26, right: 26, opacity: Math.min(1, notif * 1.4), background: C.white, borderRadius: 30, padding: '26px 30px', boxShadow: '0 14px 40px rgba(7,24,39,.18)', display: 'flex', gap: 22, alignItems: 'center' }}>
          <div style={{ width: 74, height: 74, borderRadius: 20, background: C.gold, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke={C.navy} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
          </div>
          <div>
            <div style={{ fontSize: 32, fontWeight: 700, color: C.navy }}>طلب تسعير جديد</div>
            <div style={{ fontSize: 26, color: '#4A5B6C', marginTop: 4 }}>٤ مواد · مواد البناء</div>
          </div>
        </div>
      )}
      {/* the request, priced item by item */}
      {list > 0 && (
        <div style={{ position: 'absolute', top: 214, left: 22, right: 22, opacity: list }}>
          {ITEMS.map((it, i) => {
            const typed = f >= TYPE_AT[i];
            const tp = pop(f, TYPE_AT[i], 13);
            const won = it.won && f >= CHOSEN;
            const lost = !it.won && f >= CHOSEN;
            return (
              <div key={i} style={{ background: C.white, borderRadius: 24, padding: '20px 24px', marginBottom: 14, border: `3px solid ${won ? C.gold : 'transparent'}`, boxShadow: '0 6px 18px rgba(7,24,39,.08)', opacity: lost ? 0.55 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 30, fontWeight: 700, color: C.navy }}>{it.name}</div>
                    <div style={{ fontSize: 24, color: '#5B6B7C', marginTop: 2 }}>{it.qty}</div>
                  </div>
                  {won ? (
                    <div style={{ transform: `scale(${chosen})`, background: C.gold, color: C.navy, fontSize: 24, fontWeight: 700, padding: '8px 18px', borderRadius: 999 }}>تم اختيار عرضك</div>
                  ) : null}
                </div>
                <div style={{ marginTop: 12, height: 70, borderRadius: 16, border: `2px solid ${typed ? C.green : '#D5DCE3'}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', background: '#FAFBFC' }}>
                  <span style={{ fontSize: 24, color: '#7A8794' }}>السعر (ريال)</span>
                  <span style={{ fontSize: 34, fontWeight: 700, color: C.navy, opacity: tp, transform: `scale(${0.7 + tp * 0.3})` }}>{typed ? it.price : ''}</span>
                </div>
              </div>
            );
          })}
          <div style={{ marginTop: 6, height: 100, borderRadius: 26, background: sent ? C.green : C.gold, color: sent ? C.white : C.navy, fontSize: 36, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, transform: `scale(${btnPress})`, opacity: prog(f, 280, 296) }}>
            {sent && <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke={C.white} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
            {sent ? 'تم إرسال عرضك' : 'إرسال العرض'}
          </div>
                  </div>
      )}
    </div>
  );
};

// Closing card for suppliers.
const End: React.FC<{ wide: boolean }> = ({ wide }) => {
  const f = useCurrentFrame();
  const bg = prog(f, END, END + 14);
  const logo = pop(f, END + 6, 12);
  const t = (d: number) => prog(f, END + d, END + d + 14);
  const shine = interpolate(f, [END + 30, END + 75], [-400, 1400], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (bg <= 0) return null;
  const txt = (d: number, s: React.CSSProperties, children: React.ReactNode) => (
    <div style={{ opacity: t(d), transform: `translateY(${(1 - t(d)) * 20}px)`, ...s }}>{children}</div>
  );
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, ${C.navy3} 0%, ${C.navy} 70%)`, opacity: bg, direction: 'rtl', fontFamily: FONT, alignItems: 'center', justifyContent: 'center', flexDirection: wide ? 'row' : 'column', gap: wide ? 90 : 40 }}>
      <div style={{ width: wide ? 480 : 500, height: wide ? 480 : 500, transform: `scale(${logo})`, overflow: 'hidden', position: 'relative', flexShrink: 0 }}>
        <Img src={staticFile('logo.webp')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: shine, width: 120, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent)', transform: 'skewX(-20deg)', mixBlendMode: 'overlay' }} />
      </div>
      <div style={{ textAlign: 'center', width: wide ? 900 : 940, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: wide ? 26 : 34 }}>
        {txt(16, { fontSize: wide ? 72 : 76, fontWeight: 700, color: C.white, lineHeight: 1.3 }, 'سجّل محلك أو شركتك')}
        {txt(28, { fontSize: wide ? 52 : 54, fontWeight: 700, color: C.gold2 }, 'التسجيل مجاني خلال الإطلاق')}
        {txt(40, { background: C.gold, color: C.navy, fontSize: wide ? 50 : 52, fontWeight: 700, padding: '22px 64px', borderRadius: 999, direction: 'ltr' }, 'taseerak.com/join')}
        {txt(52, { fontSize: wide ? 30 : 32, color: C.muted, lineHeight: 1.4 }, 'نستقبل الموردين الآن استعداداً للإطلاق العام قريباً')}
      </div>
    </AbsoluteFill>
  );
};

export const SupplierAd: React.FC = () => {
  const { width, height } = useVideoConfig();
  const wide = width > height;
  const f = useCurrentFrame();
  const phoneIn = pop(f, 0, 16);
  return (
    <AbsoluteFill style={{ direction: 'rtl', fontFamily: FONT, color: C.white, background: `linear-gradient(${wide ? '90deg' : '180deg'}, ${C.navy} 0%, ${C.navy3} 100%)` }}>
      <Line wide={wide} />
      {f < END + 14 && (
        <div style={{ opacity: phoneIn }}>
          <Phone x={wide ? 600 : 540} y={wide ? 540 + (1 - phoneIn) * 80 : 1110 + (1 - phoneIn) * 120} scale={wide ? 0.8 : 1.08}>
            <Screen />
          </Phone>
        </div>
      )}
      {f >= 110 && f < END && (
        <div style={{ position: 'absolute', ...(wide ? { right: 130, top: 640, width: 900, textAlign: 'right' } : { left: 0, right: 0, bottom: 46, textAlign: 'center' }), fontSize: wide ? 34 : 32, color: C.muted, opacity: prog(f, 110, 124) }}>أسعار توضيحية</div>
      )}
      <End wide={wide} />
    </AbsoluteFill>
  );
};

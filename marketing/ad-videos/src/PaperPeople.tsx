// Ad 1b «الورقة» with real-looking people: three AI-generated talking shots (fal.ai: Veo 3.1 Fast and
// Kling AI Avatar with an ElevenLabs voice, scripts in ai/) + the brand end card. ~27 s.
// The clips live in public/ai/ (gitignored: large binaries, regenerate with ai/step2-shots.mjs).
import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile } from 'remotion';
import { C, FONT, Rtl, Caption, EndCard } from './theme';

const SHOT = 240; // each clip is 8 s
const CLIPS = ['ai/shot1.mp4', 'ai/shot2.mp4', 'ai/shot3.mp4'];

// Headline per shot for sound-off viewers (not a transcript of the speech).
const HEADS = [
  { text: 'كل طلبية… اتصال بعد اتصال', color: C.white },
  { text: 'وكل محل بسعر مختلف', color: C.white },
  { text: 'صوّر القائمة… والعروض تأتيك', color: C.gold2 },
];

export const PaperPeopleAd: React.FC = () => (
  <Rtl style={{ background: C.navy }}>
    {CLIPS.map((src, i) => (
      <Sequence key={src} from={i * SHOT} durationInFrames={SHOT}>
        <AbsoluteFill>
          <OffthreadVideo src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
        <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(7,24,39,.55) 0%, transparent 22%, transparent 80%, rgba(7,24,39,.5) 100%)' }} />
        <Caption text={HEADS[i].text} from={8} to={SHOT - 4} top={150} size={70} color={HEADS[i].color} bg="rgba(7,24,39,.55)" />
      </Sequence>
    ))}
    <EndCard from={3 * SHOT} line="اطلب ما تحتاجه وقارن عروض عدة موردين" />
    {/* Platform rule (TikTok/Meta): label realistic AI content. */}
    <div style={{ position: 'absolute', bottom: 40, left: 0, right: 0, textAlign: 'center', fontFamily: FONT, fontSize: 26, color: 'rgba(255,255,255,.75)' }}>مشاهد مولّدة بالذكاء الاصطناعي</div>
  </Rtl>
);

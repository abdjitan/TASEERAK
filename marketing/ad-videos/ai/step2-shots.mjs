// Step 2 (~$3.4): the three talking shots of «الورقة», all from portrait-2 so it is the same man.
//  shot1  Veo 3.1 Fast i2v, 8 s, native audio: calling shops, nobody answers.
//  shot2  ElevenLabs v3 voice + Kling AI Avatar Pro lip-sync: he tells the camera the problem.
//  shot3  Veo 3.1 Fast i2v, 8 s, native audio: photographs the list, the offers arrive.
// Spoken lines are simple MSA (project rule); on-screen text is added later in Remotion.
import { run, save, spent } from './fal.mjs';
const IMG = 'https://v3b.fal.media/files/b/0ab31d30/oIcYicWclU-6THxd9c6_E_7a28d7155661405b98192de630575693.jpg';
const veo = (prompt) => ({ prompt, image_url: IMG, aspect_ratio: '9:16', resolution: '1080p', duration: '8s', generate_audio: true, negative_prompt: 'subtitles, captions, text overlay, music, distorted hands, extra fingers' });

const shot1 = run('fal-ai/veo3.1/fast/image-to-video', veo(
  'The man lifts the smartphone to his ear and waits, glancing at the handwritten list. He lowers the phone, taps another number, listens again, then sighs in frustration and says in Arabic, clearly, with a Saudi accent: "مغلق… والثاني لا يرد!" He shakes his head slightly. Realistic ambient construction-site sound: distant hammering, a concrete mixer, wind. Handheld documentary camera, natural light.'
), 1.2, 'shot1').then(async (o) => console.log('shot1', await save(o.video.url, 'shot1.mp4')));

const shot2 = (async () => {
  const tts = await run('fal-ai/elevenlabs/tts/eleven-v3', {
    text: 'كل طلبية القصة نفسها… أتصل بمحل بعد محل، وكل محل بسعر. ونصف يومي يضيع على الهاتف!',
    voice: 'Adam', language_code: 'ar', stability: 0.5,
  }, 0.02, 'shot2-voice');
  await save(tts.audio.url, 'shot2-voice.mp3');
  const av = await run('fal-ai/kling-video/ai-avatar/v2/pro', {
    image_url: IMG, audio_url: tts.audio.url,
    prompt: 'A tired but friendly Saudi contractor talks to the camera, slight head movements, natural blinking, expressive hands holding the paper.',
  }, 1.0, 'shot2');
  console.log('shot2', await save(av.video.url, 'shot2.mp4'));
})();

const shot3 = run('fal-ai/veo3.1/fast/image-to-video', veo(
  'The man holds the handwritten list flat and takes a photo of it with his smartphone. A moment later the phone chimes several times with notification sounds. He looks at the screen, his face lights up with a big relieved smile, and he says in Arabic, clearly, with a Saudi accent: "صوّرت الورقة… والعروض وصلتني!" Ambient construction-site sound. Handheld documentary camera, warm golden light.'
), 1.2, 'shot3').then(async (o) => console.log('shot3', await save(o.video.url, 'shot3.mp4')));

const res = await Promise.allSettled([shot1, shot2, shot3]);
for (const r of res) if (r.status === 'rejected') console.log('FAILED', r.reason?.message);
console.log('spent $' + spent().toFixed(2));

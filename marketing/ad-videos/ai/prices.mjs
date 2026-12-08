// Free call: checks the key works and prints the unit price of every model we may use.
import { auth } from './env.mjs';
const ids = ['bytedance/seedream/v5.5/text-to-image','fal-ai/kling-video/ai-avatar/v2/pro','fal-ai/kling-video/ai-avatar/v2/standard','fal-ai/veo3.1/fast','fal-ai/veo3.1/fast/image-to-video','kling/v4/image-to-video','fal-ai/elevenlabs/tts/eleven-v3','fal-ai/elevenlabs/text-to-dialogue/eleven-v3'];
const q = ids.map((i) => 'endpoint_id=' + encodeURIComponent(i)).join('&');
const r = await fetch('https://api.fal.ai/v1/models/pricing?' + q, { headers: auth });
console.log('HTTP', r.status);
console.log(JSON.stringify(await r.json(), null, 1));

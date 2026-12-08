// Step 1 ($0.06): two candidate portraits of the contractor; we pick one and reuse it in every shot.
import { run, save, spent } from './fal.mjs';
const prompt = 'Photorealistic vertical photo, medium close-up. A Saudi building contractor in his early 40s, neatly trimmed black beard, warm friendly face, wearing a white thobe and a red-and-white checkered shemagh, looking straight at the camera. In one hand a folded sheet of lined paper with an untidy handwritten list, in the other hand a smartphone. Background: a residential villa under construction in Riyadh at late afternoon, bare concrete columns, rebar, scaffolding, soft dust in warm golden light, shallow depth of field. Shot on a 35mm lens, natural skin texture, documentary realism. No readable text, no logos, no watermark.';
const out = await run('bytedance/seedream/v5.5/text-to-image', { prompt, image_size: { width: 1080, height: 1920 }, num_images: 2, output_format: 'jpeg' }, 0.06, 'portrait');
for (const [i, im] of out.images.entries()) console.log(await save(im.url, `portrait-${i + 1}.jpg`), im.url);
console.log('spent $' + spent().toFixed(2));

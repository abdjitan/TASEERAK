// Loads FAL_KEY from the repo's .env.local into process.env without ever printing it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
for (const line of fs.readFileSync(path.join(root, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^FAL_KEY=(.+)$/);
  if (m) process.env.FAL_KEY = m[1].trim().replace(/^["']|["']$/g, '');
}
if (!process.env.FAL_KEY) throw new Error('FAL_KEY missing in .env.local');
export const auth = { Authorization: `Key ${process.env.FAL_KEY}` };

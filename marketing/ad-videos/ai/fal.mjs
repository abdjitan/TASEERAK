// Tiny fal.ai queue client with a hard spend cap. Every paid call is logged to out/ai/ledger.json
// with its estimated cost; a call that would push the total past CAP is refused before it is sent.
import fs from 'node:fs';
import { auth } from './env.mjs';
export const CAP = 9.5; // owner approved $10 for this test
const DIR = 'out/ai';
fs.mkdirSync(DIR, { recursive: true });
const LEDGER = `${DIR}/ledger.json`;
const ledger = () => (fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : []);
export const spent = () => ledger().reduce((s, e) => s + e.cost, 0);

export async function run(id, input, cost, label) {
  if (spent() + cost > CAP) throw new Error(`refused ${label}: would reach $${(spent() + cost).toFixed(2)} > $${CAP}`);
  const sub = await (await fetch(`https://queue.fal.run/${id}`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(input) })).json();
  if (!sub.request_id) throw new Error(`${label}: submit failed ${JSON.stringify(sub).slice(0, 400)}`);
  fs.writeFileSync(LEDGER, JSON.stringify([...ledger(), { label, id, cost, at: new Date().toISOString(), request_id: sub.request_id }], null, 1));
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    const st = await (await fetch(sub.status_url, { headers: auth })).json();
    if (st.status === 'COMPLETED') break;
    if (st.status !== 'IN_QUEUE' && st.status !== 'IN_PROGRESS') throw new Error(`${label}: ${JSON.stringify(st).slice(0, 400)}`);
  }
  const out = await (await fetch(sub.response_url, { headers: auth })).json();
  fs.writeFileSync(`${DIR}/${label}.json`, JSON.stringify(out, null, 1));
  return out;
}

export async function save(url, file) {
  const b = Buffer.from(await (await fetch(url)).arrayBuffer());
  fs.writeFileSync(`${DIR}/${file}`, b);
  return `${DIR}/${file}`;
}

// One comic page with the character, painted by Nano Banana 3 with the character's master picture as reference, ready for
// comic/detect.mjs: four panels (one wide, two side by side, one wide) between white gutters, each with ONE empty bubble
// or caption box — the words are typed in later by code (comic/wrap.js), never painted. ≈ 50 credits.
// Usage: node comic/page.mjs cases/<case>/comic --panels "wide shot of … | close-up of … | … | …"
//        [--who "how the character looks, for consistency"] [--ref <master card>] [--canvas c] [--style "manhua, …"]
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from '../cut/cw.mjs';
import { card0, saveCard } from '../world/seam.mjs';

const argv = process.argv.slice(2), dir = argv[0].replace(/\/$/, '');
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
fs.mkdirSync(dir, { recursive: true });
// the reference and canvas default to the character's own (cases/<case>/puppet/cut-log.json)
const logPath = path.join(dir, '..', 'puppet', 'cut-log.json');
const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, 'utf8')) : {};
const ref = opt('ref') || log.cards?.master?.card, canvas = opt('canvas') || log.canvas;
const C = canvas ? ['--canvas', canvas] : [];
const panels = (opt('panels') || '').split('|').map(s => s.trim()).filter(Boolean);
if (panels.length !== 4) throw new Error('--panels needs four descriptions separated by |');
const who = opt('who') ? ` (${opt('who')})` : '';
const prompt = `A single full-colour anime comic page (${opt('style', 'manhua style, premium quality, consistent character')}) with exactly four panels in a clean layout separated by wide pure-white gutters: panel 1 spans the full width at the top, panels 2 and 3 sit side by side in the middle row, panel 4 spans the full width at the bottom. The character is the one in the reference picture${who}, same face, hair, outfit and accessories in every panel. ${panels.map((p, i) => `Panel ${i + 1}: ${p}.`).join(' ')} Each panel has ONE speech bubble or caption box drawn completely EMPTY (plain white, no text, no letters inside). Dramatic cinematic lighting, rich detail. No text anywhere on the page.`;
const r = card0(await cw(['image', prompt, '--model', 'gemini-nano-banana-3', '--ratio', '2:3', '--size', '2K', ...(ref ? ['--ref', ref] : []), '--title', `${path.basename(path.resolve(dir, '..'))} · comic page`, ...C]));
fs.writeFileSync(path.join(dir, 'gen.json'), JSON.stringify({ canvas, ref, card: r.id, credits: r.credits, prompt, panels }, null, 1));
const png = path.join(dir, 'page.png');
await saveCard(r.id, png, C);
await sharp(png).webp({ quality: 90 }).toFile(path.join(dir, 'page.webp'));
console.log(JSON.stringify({ page: png, card: r.id, credits: r.credits, next: `node comic/detect.mjs ${dir}` }));

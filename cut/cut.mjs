// One picture (or one sentence) → rig-ready parts, on your Flowith canvas, with Nano Banana 3.
// Usage:
//   node cut/cut.mjs <puppetDir> --prompt "an original anime girl, silver bob, …"   (make the master first)
//   node cut/cut.mjs <puppetDir> --image my-character.png                           (cut your own picture)
//   options: --model <id> (default gemini-nano-banana-3) --size 1K|2K --canvas <ref|url> --only a,b --concurrency 4
//            --extra wings,halo (parts of their own for wings and a floating halo; remembered in cut-log.json)
//   outfits: node cut/cut.mjs <puppetDir> --outfit wax --card <ref of the same picture in another outfit> [--only body]
//            cuts the parts that change with the outfit (default: body) from that picture → raw/body@wax.png
// Then: node cut/fit.mjs <puppetDir> && node cut/build-rig.mjs <puppetDir>
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from './cw.mjs';
import { MASTER, partsWith } from './prompts.mjs';

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = k => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : undefined; };
const MODEL = opt('model') || process.env.NB3_MODEL || 'gemini-nano-banana-3';
const SIZE = opt('size') || '1K';
const only = opt('only')?.split(',');
const conc = Number(opt('concurrency') || 4);
const name = path.basename(path.resolve(dir, '..')) === 'cases' ? path.basename(dir) : path.basename(path.resolve(dir, '..'));
fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
const logPath = path.join(dir, 'cut-log.json');
const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, 'utf8')) : { model: MODEL, size: SIZE, cards: {} };
const saveLog = () => fs.writeFileSync(logPath, JSON.stringify(log, null, 1));

const cardOf = res => { const c = res?.cards?.[0]; if (!c || c.status === 'failed' || !c.card) throw new Error(`no card: ${JSON.stringify(res).slice(0, 400)}`); return c; };

async function download(card, out) {
  const tmp = path.join(dir, '.dl', card); fs.mkdirSync(tmp, { recursive: true });
  let f;
  for (let attempt = 1; attempt <= 4 && !f; attempt++) { // saving right after making sometimes finds nothing yet
    if (attempt > 1) await new Promise(r => setTimeout(r, 4000 * attempt));
    await cw(['save', card, '--out', tmp, ...C], { quiet: true }).catch(e => console.error(`  save ${card}: ${e.message.slice(0, 200)}`));
    f = fs.readdirSync(tmp).filter(x => /\.(png|jpe?g|webp)$/i.test(x)).map(x => path.join(tmp, x)).sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
  }
  if (!f) throw new Error(`nothing saved for ${card}`);
  await sharp(f).png().toFile(out);
  return out;
}

// canvas
if (!log.canvas) {
  const c = opt('canvas');
  if (c) { await cw(['use', c]); log.canvas = c; }
  else { const r = await cw(['new', `vibe-puppet · ${name}`]); log.canvas = r.canvas?.ref || r.ref || r.canvas || r.url; }
  saveLog();
}
const C = ['--canvas', String(log.canvas)];

// master
const masterPng = path.join(dir, 'master.png');
// --pick n: use candidate n from cut/master.mjs as the master
if (opt('pick') && !log.cards.master) {
  const c = log.candidates?.[Number(opt('pick')) - 1]; if (!c) throw new Error(`no candidate ${opt('pick')}`);
  log.cards.master = { card: c.card, credits: c.credits }; saveLog();
  fs.copyFileSync(path.join(dir, 'candidates', `${opt('pick')}.png`), masterPng);
}
if (!log.cards.master) {
  if (opt('image')) {
    const r = await cw(['add', opt('image'), ...C]);
    log.cards.master = { card: (r.cards?.[0]?.card || r.cards?.[0]?.ref || r.card || r.ref) };
  } else {
    const r = await cw(['image', MASTER(opt('prompt')), '--model', MODEL, '--ratio', '2:3', '--size', SIZE, '--title', `${name} · master`, ...C]);
    const c = cardOf(r); log.cards.master = { card: c.card, credits: c.credits };
  }
  saveLog();
}
if (!fs.existsSync(masterPng)) await download(log.cards.master.card, masterPng);
console.error(`master ${log.cards.master.card}`);

// an outfit: the same picture (same face, hair, pose, framing) in other clothes; only the parts that change are cut from it
const OUT = opt('outfit');
let src = log.cards.master.card;
if (OUT) {
  log.outfits = log.outfits || {};
  if (!log.outfits[OUT]) {
    if (opt('card')) log.outfits[OUT] = { card: opt('card') };
    else if (opt('image')) { const r = await cw(['add', opt('image'), ...C]); log.outfits[OUT] = { card: r.cards?.[0]?.card || r.cards?.[0]?.ref || r.card || r.ref }; }
    else throw new Error('--outfit needs --card <ref> or --image <file>');
    saveLog();
  }
  src = log.outfits[OUT].card;
  const mp = path.join(dir, `master@${OUT}.png`);
  if (!fs.existsSync(mp)) await download(src, mp);
  console.error(`outfit ${OUT}: ${src}`);
}
const keyOf = p => OUT ? `${p}@${OUT}` : p;

// parts, a few at a time
// --redo a,b: make those parts again (e.g. after looking at qa.png)
for (const p of opt('redo')?.split(',') || []) { delete log.cards[p]; fs.rmSync(path.join(dir, 'raw', p + '.png'), { force: true }); }
if (opt('extra')) { log.extras = opt('extra').split(','); saveLog(); }
const PARTS = partsWith(log.extras);
const want = only || (OUT ? ['body'] : null);
const todo = Object.keys(PARTS).filter(p => (!want || want.includes(p)) && !fs.existsSync(path.join(dir, 'raw', keyOf(p) + '.png')));
let next = 0;
async function worker() {
  while (next < todo.length) {
    const p = todo[next++], k = keyOf(p);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        if (!log.cards[k]) { // a part already made (and paid for) is only downloaded again, never remade
          const r = await cw(['edit', src, PARTS[p], '--model', MODEL, '--transparent', '--format', 'png', '--size', SIZE, '--title', `${name} · ${k}`, ...C]);
          const c = cardOf(r);
          log.cards[k] = { card: c.card, credits: c.credits }; saveLog();
        }
        await download(log.cards[k].card, path.join(dir, 'raw', k + '.png'));
        console.error(`  ✓ ${k} (${log.cards[k].card})`);
        break;
      } catch (e) {
        console.error(`  ✗ ${k} attempt ${attempt}: ${e.message.slice(0, 300)}`);
        await new Promise(r => setTimeout(r, 5000 * attempt)); // NOT_FOUND right after a card is made is usually transient
      }
    }
  }
}
await Promise.all(Array.from({ length: Math.min(conc, todo.length) }, worker));
const spent = [...Object.values(log.cards), ...(log.candidates || []).filter((c, i) => c && c.card !== log.cards.master?.card)].reduce((s, c) => s + (Number(c?.credits) || 0), 0);
log.creditsTotal = spent; saveLog();
console.log(JSON.stringify({ canvas: log.canvas, parts: Object.keys(log.cards).length - 1, credits: spent }));

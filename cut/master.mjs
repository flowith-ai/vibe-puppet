// Make a few candidate master pictures for a character and lay them side by side, so you pick the best one
// before paying for the parts. Then: node cut/cut.mjs <puppetDir> --pick <n>
// Usage: node cut/master.mjs <puppetDir> --prompt "<an original character…>" [--look "<lighting and finish>"] [--bg "Plain flat very dark navy background"] [--n 3] [--size 2K] [--canvas <ref>]
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from './cw.mjs';
import { MASTER } from './prompts.mjs';

const argv = process.argv.slice(2), dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const n = Number(opt('n', 3)), SIZE = opt('size', '2K'), MODEL = opt('model', 'gemini-nano-banana-3');
const name = path.basename(path.resolve(dir, '..'));
fs.mkdirSync(path.join(dir, 'candidates'), { recursive: true });
const logPath = path.join(dir, 'cut-log.json');
const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, 'utf8')) : { model: MODEL, size: SIZE, cards: {} };
const save = () => fs.writeFileSync(logPath, JSON.stringify(log, null, 1));
if (!log.canvas) {
  if (opt('canvas')) log.canvas = opt('canvas');
  else { const r = await cw(['new', `vibe-puppet · ${name}`]); log.canvas = r.canvas?.ref || r.ref || r.canvas || r.url; }
  save();
}
const C = ['--canvas', String(log.canvas)];
log.prompt = opt('prompt'); log.look = opt('look'); log.bg = opt('bg'); log.candidates = log.candidates || [];
const prompt = MASTER(log.prompt, log.look || undefined, log.bg || undefined);
const start = log.candidates.length;
await Promise.all(Array.from({ length: n }, async (_, k) => {
  const i = start + k;
  const r = await cw(['image', prompt, '--model', MODEL, '--ratio', '2:3', '--size', SIZE, '--title', `${name} · master ${i + 1}`, ...C]);
  const c = r?.cards?.[0];
  if (!c?.card || c.status === 'failed') { console.error(`  ✗ candidate ${i + 1}: ${JSON.stringify(r).slice(0, 300)}`); return; }
  log.candidates[i] = { card: c.card, credits: c.credits, prompt: log.prompt, look: log.look }; save();   // per candidate: runs with different prompts share the sheet
  const tmp = path.join(dir, '.dl', c.card); fs.mkdirSync(tmp, { recursive: true });
  for (let a = 1; a <= 4; a++) {
    await cw(['save', c.card, '--out', tmp, ...C], { quiet: true }).catch(() => {});
    const f = fs.readdirSync(tmp).find(x => /\.(png|jpe?g|webp)$/i.test(x));
    if (f) { await sharp(path.join(tmp, f)).png().toFile(path.join(dir, 'candidates', `${i + 1}.png`)); break; }
    await new Promise(r => setTimeout(r, 4000 * a));
  }
  console.error(`  ✓ candidate ${i + 1} (${c.card})`);
}));
// side-by-side sheet
const files = log.candidates.map((c, i) => c && path.join(dir, 'candidates', `${i + 1}.png`)).filter(f => f && fs.existsSync(f));
const tiles = await Promise.all(files.map(f => sharp(f).resize(600, 900, { fit: 'cover' }).toBuffer()));
await sharp({ create: { width: 610 * tiles.length, height: 900, channels: 3, background: '#111' } })
  .composite(tiles.map((b, i) => ({ input: b, left: i * 610, top: 0 }))).jpeg({ quality: 88 }).toFile(path.join(dir, 'candidates.jpg'));
console.log(JSON.stringify({ canvas: log.canvas, candidates: log.candidates.length, sheet: path.join(dir, 'candidates.jpg') }));

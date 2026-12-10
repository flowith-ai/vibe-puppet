// A scene for the puppet to stand in: Nano Banana 3 paints it, then cuts it into depth layers for parallax.
// Usage: node cut/scene.mjs <sceneDir> --prompt "a cosy streamer bedroom at night, …" [--ratio 9:16] [--canvas c] [--layers far,mid,near]
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from './cw.mjs';
import { SCENE, SCENE_LAYERS } from './prompts.mjs';

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = k => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : undefined; };
const MODEL = opt('model') || 'gemini-nano-banana-3';
fs.mkdirSync(dir, { recursive: true });
const C = opt('canvas') ? ['--canvas', opt('canvas')] : [];
const save = async (card, out) => {
  const tmp = path.join(dir, '.dl', card); fs.mkdirSync(tmp, { recursive: true });
  await cw(['save', card, '--out', tmp, ...C], { quiet: true });
  const f = fs.readdirSync(tmp).map(x => path.join(tmp, x)).find(x => /\.(png|jpe?g|webp)$/i.test(x));
  if (!f) throw new Error(`nothing saved for ${card}`);
  await sharp(f).png().toFile(out);
};
const metaPath = path.join(dir, 'scene.json');
const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
if (!meta.plate) {
  const r = await cw(['image', SCENE(opt('prompt')), '--model', MODEL, '--ratio', opt('ratio') || '9:16', '--size', '2K', '--title', `scene · ${path.basename(dir)}`, ...C]);
  meta.plate = r.cards[0].card; fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
  await save(meta.plate, path.join(dir, 'plate.png'));
}
const want = (opt('layers') || 'far,mid,near').split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));
await Promise.all(want.map(async L => {
  if (fs.existsSync(path.join(dir, `${L}.png`))) return;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (!meta[L]) { // a layer already made (and paid for) is only downloaded again, never remade
        const r = await cw(['edit', meta.plate, SCENE_LAYERS[L], '--model', MODEL, '--transparent', '--format', 'png', '--size', '2K', '--title', `scene · ${path.basename(dir)} · ${L}`, ...C]);
        const c = r.cards?.[0]; if (!c?.card || c.status === 'failed') throw new Error(JSON.stringify(r).slice(0, 300));
        meta[L] = c.card; fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
      }
      await save(meta[L], path.join(dir, `${L}.png`));
      return;
    } catch (e) { console.error(`  ✗ ${L} attempt ${attempt}: ${e.message.slice(0, 300)}`); await sleep(5000 * attempt); }
  }
  throw new Error(`layer ${L} failed 3 times`);
}));
// The model leaves holes in the middle layer where near objects stood. Fill them from the plate, except
// where the far layer shows through (windows, sky), so parallax never reveals empty canvas.
if (want.includes('mid') && want.includes('far')) {
  const { width: w, height: h } = await sharp(path.join(dir, 'plate.png')).metadata();
  const raw = f => sharp(path.join(dir, f)).resize(w, h).ensureAlpha().raw().toBuffer();
  const [plate, far, mid] = await Promise.all([raw('plate.png'), raw('far.png'), raw('mid.png')]);
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h * 4; i += 4) {
    const fa = far[i + 3] / 255, ma = mid[i + 3] / 255, pa = 1 - fa; // plate fills what is neither window nor mid
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(mid[i + c] * ma + plate[i + c] * (1 - ma));
    out[i + 3] = Math.round(255 * (ma + (1 - ma) * pa));
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toFile(path.join(dir, 'room.png'));
}
// films load WebP copies: a 2K painted layer is ~12 MB as PNG, ~1 MB as WebP at this quality
for (const L of ['far', 'room', 'near', 'mid', 'desk']) {
  const src = path.join(dir, `${L}.png`);
  if (fs.existsSync(src)) await sharp(src).webp({ quality: 90, alphaQuality: 100, effort: 5 }).toFile(path.join(dir, `${L}.webp`));
}
const depth = { far: 0.05, mid: 0.35, room: 0.35, near: 0.9 };
const layers = want.map(L => L === 'mid' && fs.existsSync(path.join(dir, 'room.png')) ? 'room' : L).map(L => ({ src: `${L}.webp`, depth: depth[L] ?? 0.4 }));
fs.writeFileSync(path.join(dir, 'layers.json'), JSON.stringify(layers, null, 1));
meta.layers = layers; fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
console.log(JSON.stringify(meta));

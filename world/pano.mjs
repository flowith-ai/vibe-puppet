// A 360° world from one prompt: Nano Banana 3 paints an equirectangular panorama, then the wrap-around seam
// (where the right edge meets the left) is repaired: the picture is rolled half a turn so the seam sits in the
// middle, only a narrow strip over it is repainted (mask edit), and it is rolled back. The seam is measured
// before and after (mean colour step across the wrap vs. the picture's own column-to-column step).
// Usage: node world/pano.mjs <worldDir> --prompt "<the place, seen from the middle>" [--canvas c] [--size 2K]
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from '../cut/cw.mjs';
import { seamScore, roll, card0, saveCard, requestSeamFix, mergeSeamFix } from './seam.mjs';
export { seamScore };

const argv = process.argv.slice(2), dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
fs.mkdirSync(dir, { recursive: true });
const metaPath = path.join(dir, 'world.json');
const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
const saveMeta = () => fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
const C = opt('canvas') || meta.canvas ? ['--canvas', opt('canvas') || meta.canvas] : [];
if (opt('canvas')) meta.canvas = opt('canvas');
const MODEL = opt('model', 'gemini-nano-banana-3'), SIZE = opt('size', '2K');

const save = (card, out) => saveCard(card, out, C);

const raw = path.join(dir, 'pano-raw.png');
if (!meta.pano) {
  const prompt = `A seamless 360-degree equirectangular panorama (a full sphere, twice as wide as it is tall) seen from the very centre of this place: ${opt('prompt')}. The left and right edges join seamlessly into one continuous loop; the horizon runs exactly across the vertical middle; the top edge is the sky straight above (zenith) and the bottom edge is the ground straight below (nadir), with the usual equirectangular stretching near the top and bottom. No people, no text, no logo.`;
  let r;
  for (const ratio of ['2:1', '21:9']) {
    try { r = card0(await cw(['image', prompt, '--model', MODEL, '--ratio', ratio, '--size', SIZE, '--title', `world · ${path.basename(path.resolve(dir, '..'))} · panorama`, ...C])); meta.ratio = ratio; break; }
    catch (e) { console.error(`  ratio ${ratio}: ${e.message.slice(0, 200)}`); }
  }
  if (!r) throw new Error('no panorama');
  meta.pano = r.id; meta.credits = (meta.credits || 0) + (r.credits || 0); meta.prompt = opt('prompt'); saveMeta();
}
if (!fs.existsSync(raw)) await save(meta.pano, raw);
// make it exactly 2:1
const m = await sharp(raw).metadata();
const W2 = m.width, H2 = Math.round(W2 / 2);
const pano = path.join(dir, 'pano.png');
const freshPano = !fs.existsSync(pano); // e.g. a fresh clone (pano.png is git-ignored): rebuild it, repair included
if (freshPano) await sharp(raw).resize(W2, H2, { fit: 'fill' }).png().toFile(pano);
meta.seamBefore = meta.seamBefore || await seamScore(pano); saveMeta();
console.error(`  seam before: ${JSON.stringify(meta.seamBefore)}`);

if (meta.seamBefore.ratio > 1.6 && !meta.seamFix) {
  const rolled = path.join(dir, 'rolled.png'); await roll(pano, rolled);
  const r = await requestSeamFix(rolled, { C, model: MODEL, size: SIZE, ratio: meta.ratio || '2:1', title: 'world · seam repair' });
  meta.seamFix = r.id; meta.credits += r.credits || 0; saveMeta();
}
if (meta.seamFix && (!meta.seamAfter || freshPano)) {
  if (!fs.existsSync(path.join(dir, 'rolled.png'))) await roll(pano, path.join(dir, 'rolled.png'));
  const fixed = path.join(dir, 'rolled-fixed.png'); if (!fs.existsSync(fixed)) await save(meta.seamFix, fixed);
  meta.seamAfter = await mergeSeamFix(path.join(dir, 'rolled.png'), fixed, pano); saveMeta();
  console.error(`  seam after: ${JSON.stringify(meta.seamAfter)}`);
}
await sharp(pano).resize(Math.min(W2, 4096)).webp({ quality: 90 }).toFile(path.join(dir, 'pano.webp'));
console.log(JSON.stringify({ pano: path.join(dir, 'pano.webp'), ratio: meta.ratio, seamBefore: meta.seamBefore, seamAfter: meta.seamAfter, credits: meta.credits }));

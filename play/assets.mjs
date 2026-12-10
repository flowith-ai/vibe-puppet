// Art for Star Run from two Nano Banana 3 pictures (~100–150 credits):
//   sky.webp      a wide sky over a sea of clouds that loops left↔right (seam measured, repaired if visible)
//   clouds.webp   the cloud sea from the same picture with a soft top edge, for a faster parallax layer
//   sprites/*.png the comet-cloud she rides, a crystal cluster, a crystal pillar and the star pickup, painted
//                 glowing on black in one 2 × 2 sheet: each quarter is trimmed, and alpha comes from brightness
// Usage: node play/assets.mjs cases/<case> [--canvas c] [--sky "<what is far away>"] [--palette "<colours>"]
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from '../cut/cw.mjs';
import { seamScore, roll, card0, saveCard, requestSeamFix, mergeSeamFix } from '../world/seam.mjs';

const argv = process.argv.slice(2), caseDir = argv[0].replace(/\/$/, '');
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const dir = path.join(caseDir, 'game'); fs.mkdirSync(path.join(dir, 'sprites'), { recursive: true });
const metaPath = path.join(dir, 'game.json');
const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : { credits: 0 };
const saveMeta = () => fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
meta.canvas = opt('canvas') || meta.canvas;
if (!meta.canvas) { const w = path.join(caseDir, 'world', 'world.json'); if (fs.existsSync(w)) meta.canvas = JSON.parse(fs.readFileSync(w, 'utf8')).canvas; }
const C = meta.canvas ? ['--canvas', meta.canvas] : [];
const MODEL = 'gemini-nano-banana-3';
const PALETTE = opt('palette', 'midnight navy, violet, cyan and warm gold');
const STYLE = 'premium anime game key art, painterly, luminous, high detail';

// ---------- the sky ----------
const SKY = `A very wide side-scrolling game background, ${STYLE}: ${opt('sky', 'a vast sea of soft moonlit clouds under a deep starry night sky with the Milky Way and faint violet and teal aurora ribbons, a huge pale-gold full moon, and far away a tiny glass-domed observatory on a cloud-wrapped peak')}. Palette ${PALETTE}. The top of the cloud sea runs level across the whole picture at about 62% of the height; the lower part is soft rolling cloud tops. Evenly spread details with no single big subject at the left or right edge, so the left and right edges can join into one continuous loop. No characters, no text, no logo, no frame.`;
meta.prompts = { ...(meta.prompts || {}), sky: SKY };
if (!meta.sky) { const r = card0(await cw(['image', SKY, '--model', MODEL, '--ratio', '21:9', '--size', '2K', '--title', 'game · sky', ...C])); meta.sky = r.id; meta.credits += r.credits || 0; saveMeta(); }
const skyRaw = path.join(dir, 'sky-raw.png'), sky = path.join(dir, 'sky.png');
if (!fs.existsSync(skyRaw)) await saveCard(meta.sky, skyRaw, C);
const freshSky = !fs.existsSync(sky); // e.g. a fresh clone (sky.png is git-ignored): rebuild it, repair included
if (freshSky) fs.copyFileSync(skyRaw, sky);
meta.seamBefore ||= await seamScore(skyRaw); saveMeta();
console.error(`  sky seam: ${JSON.stringify(meta.seamBefore)}`);
if (meta.seamBefore.ratio > 1.6 && !meta.seamFix) {
  const rolled = path.join(dir, 'sky-rolled.png'); await roll(skyRaw, rolled);
  const r = await requestSeamFix(rolled, { C, model: MODEL, ratio: '21:9', strip: 0.09, title: 'game · sky seam' });
  meta.seamFix = r.id; meta.credits += r.credits || 0; saveMeta();
}
if (meta.seamFix && (!meta.seamAfter || freshSky)) {
  const rolled = path.join(dir, 'sky-rolled.png'); if (!fs.existsSync(rolled)) await roll(skyRaw, rolled);
  const fixed = path.join(dir, 'sky-fixed.png'); if (!fs.existsSync(fixed)) await saveCard(meta.seamFix, fixed, C);
  meta.seamAfter = await mergeSeamFix(path.join(dir, 'sky-rolled.png'), fixed, sky, { strip: 0.09 }); saveMeta();
  console.error(`  sky seam after: ${JSON.stringify(meta.seamAfter)}`);
}
await sharp(sky).webp({ quality: 88 }).toFile(path.join(dir, 'sky.webp'));
// the cloud sea as its own layer: the lower part of the sky with a soft top edge
{
  const m = await sharp(sky).metadata(), top = Math.round(m.height * 0.6), h = m.height - top; // below the distant peak
  const ramp = Buffer.from(`<svg width="${m.width}" height="${h}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset="0.3" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
  const mask = await sharp(ramp).greyscale().raw().toBuffer();
  const rgb = await sharp(sky).extract({ left: 0, top, width: m.width, height: h }).removeAlpha().raw().toBuffer();
  const rgba = Buffer.alloc(m.width * h * 4);
  for (let p = 0; p < m.width * h; p++) { rgba[p * 4] = rgb[p * 3]; rgba[p * 4 + 1] = rgb[p * 3 + 1]; rgba[p * 4 + 2] = rgb[p * 3 + 2]; rgba[p * 4 + 3] = mask[p]; }
  await sharp(rgba, { raw: { width: m.width, height: h, channels: 4 } }).webp({ quality: 86, alphaQuality: 80 }).toFile(path.join(dir, 'clouds.webp'));
}

// ---------- the sprites ----------
const ITEMS = [
  ['ride', 'top-left: a magical shooting-star cloud for a girl to ride, seen from the side and flying to the right: a wide, flat, surfboard-like swirl of glowing cyan and pale-gold stardust cloud, a bright white comet head at the front-right end, a sparkling tail streaming off to the left'],
  ['crystal', 'top-right: a cluster of glowing violet and pink crystals growing from a small dark rock, five or six sharp points of different heights, bright inner light, about as wide as it is tall'],
  ['pillar', 'bottom-left: a single tall slender glowing ice-blue crystal pillar standing upright, about three times as tall as it is wide, bright inner light'],
  ['star', 'bottom-right: a cute puffy five-pointed star charm, glowing warm gold with a soft halo and a little white sparkle'],
];
const SHEET = `Four separate 2D sprites for a dreamy night-sky runner game, ${STYLE}, arranged in a 2 × 2 grid, each one centred in its own quarter with generous empty space all around it so nothing touches or crosses into another quarter. On a pure solid black background (#000000) everywhere, no ground, no shadows, no grid lines, no text, no frames. Everything is bright and luminous so it reads on black. ${ITEMS.map(i => i[1]).join('; ')}. Palette ${PALETTE}.`;
meta.prompts.sheet = SHEET;
if (!meta.sheet) { const r = card0(await cw(['image', SHEET, '--model', MODEL, '--ratio', '1:1', '--size', '2K', '--title', 'game · sprites', ...C])); meta.sheet = r.id; meta.credits += r.credits || 0; saveMeta(); }
const sheet = path.join(dir, 'sheet.png');
if (!fs.existsSync(sheet)) await saveCard(meta.sheet, sheet, C);
{
  const { data, info } = await sharp(sheet).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, hw = Math.floor(W / 2), hh = Math.floor(H / 2);
  const sprites = {};
  for (const [q, [id]] of ITEMS.entries()) {
    const x0 = (q % 2) * hw, y0 = Math.floor(q / 2) * hh;
    // alpha from brightness: black → clear, bright → solid; colour un-premultiplied so glows keep their hue
    const rgba = Buffer.alloc(hw * hh * 4); let ax = hw, ay = hh, bx = 0, by = 0;
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const i = ((y0 + y) * W + x0 + x) * 3, r = data[i], g = data[i + 1], b = data[i + 2], mx = Math.max(r, g, b);
      // fade out near the quarter's border so nothing from a neighbour leaks in
      const edge = Math.min(x, y, hw - 1 - x, hh - 1 - y) / (hw * 0.03), fade = Math.min(1, edge);
      const a = Math.max(0, Math.min(1, (mx - 14) / 150)) * fade, o = (y * hw + x) * 4;
      if (a > 0.004) { rgba[o] = Math.min(255, r / Math.max(a, mx / 255)); rgba[o + 1] = Math.min(255, g / Math.max(a, mx / 255)); rgba[o + 2] = Math.min(255, b / Math.max(a, mx / 255)); rgba[o + 3] = Math.round(a * 255); }
      if (a > 0.08) { if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; }
    }
    const pad = Math.round(hw * 0.02), L = Math.max(0, ax - pad), T = Math.max(0, ay - pad), R = Math.min(hw - 1, bx + pad), B = Math.min(hh - 1, by + pad);
    const out = path.join(dir, 'sprites', `${id}.png`);
    await sharp(rgba, { raw: { width: hw, height: hh, channels: 4 } }).extract({ left: L, top: T, width: R - L + 1, height: B - T + 1 }).png().toFile(out);
    sprites[id] = { src: `sprites/${id}.png`, w: R - L + 1, h: B - T + 1 };
  }
  meta.sprites = sprites; saveMeta();
}
// what the runner reads
const sm = await sharp(sky).metadata();
fs.writeFileSync(path.join(dir, 'game.json'), JSON.stringify({ ...meta, layers: [{ src: 'sky.webp', depth: 0.06, size: [sm.width, sm.height] }, { src: 'clouds.webp', depth: 0.3, top: 0.6 }] }, null, 1));
console.log(JSON.stringify({ dir, seam: meta.seamAfter || meta.seamBefore, sprites: meta.sprites, credits: meta.credits }));

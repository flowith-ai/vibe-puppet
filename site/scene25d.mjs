// 2.5D scene for the official site: Nano Banana 3 paints a depth map of the scene (white = near), and a wide 16:9
// version of the same place (+ its depth map) for desktop screens. Each depth map is aligned to its picture
// (NB3 can shift or rescale a few pixels) by searching the best scale + offset of depth edges on picture edges.
// Then, free: the layers behind each picture (site/ldi.mjs: near things taken out and repainted, for the site's
// tears to show), and WebP copies the site loads.
// Usage: node site/scene25d.mjs cases/<n>/scene [--canvas <canvas>] [--no-wide] [--wide-prompt "…"]
// Cost: 50 credits per picture (2K): depth 50, wide 50, wide depth 50.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from '../cut/cw.mjs';
import { backLayers } from './ldi.mjs';

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = k => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : undefined; };
const MODEL = 'gemini-nano-banana-3';
const C = opt('canvas') ? ['--canvas', opt('canvas')] : [];
const metaPath = path.join(dir, 'scene.json');
const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
const saveMeta = () => fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));

const DEPTH = 'Turn this exact picture into its depth map: a grayscale image where brightness is distance — pure white is nearest to the camera, black is farthest (the sky and anything at infinity is black). Same canvas, same framing, every object exactly where it is with the same outline and size. Smooth gradients along floors, walls and surfaces that recede, crisp steps at the edges between near and far objects. Only grey values: no colours, no texture, no lighting, no shading, no text.';
const WIDE = opt('wide-prompt') || 'Recompose this exact place as a wide cinematic 16:9 establishing shot: the same location, objects, art style, lighting and colour palette, seen from the same spot but with the view extended to the left and right. Keep a clear foreground, middle ground and far background. Keep the centre of the frame open and uncluttered, because a character will stand there, waist up, in the centre foreground. No people, no characters, no text, no logo.';

async function save(card, out) {
  const tmp = path.join(dir, '.dl', card); fs.mkdirSync(tmp, { recursive: true });
  await cw(['save', card, '--out', tmp, ...C], { quiet: true });
  const f = fs.readdirSync(tmp).map(x => path.join(tmp, x)).find(x => /\.(png|jpe?g|webp)$/i.test(x));
  if (!f) throw new Error(`nothing saved for ${card}`);
  await sharp(f).png().toFile(out);
}
async function make(key, args, out) {
  if (!meta[key]) {
    const r = await cw(args);
    const c = r.cards?.[0]; if (!c?.card || c.status === 'failed') throw new Error(`${key}: ${JSON.stringify(r).slice(0, 400)}`);
    meta[key] = c.path || c.title || c.card; saveMeta(); // a fresh card's short ref may not resolve yet; its path does
  }
  if (!fs.existsSync(out)) await save(meta[key], out);
}

// edges of a grey image at a small size (Sobel magnitude, normalised)
async function edges(file, w, h, { grey = false } = {}) {
  const { data } = await sharp(file).resize(w, h, { fit: 'fill' }).greyscale().blur(grey ? 1.2 : 0.8).raw().toBuffer({ resolveWithObject: true });
  const e = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (dx, dy) => data[(y + dy) * w + x + dx];
    const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
    const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
    e[y * w + x] = Math.hypot(gx, gy);
  }
  let m = 0; for (const v of e) m += v; m /= e.length || 1;
  for (let i = 0; i < e.length; i++) e[i] = Math.min(4, e[i] / (m || 1));
  return e;
}
// best scale + offset (in the picture's pixels) that lays the depth map's edges on the picture's edges
async function align(pic, depth) {
  const { width: W, height: H } = await sharp(pic).metadata();
  const k = 6, w = Math.round(W / k), h = Math.round(H / k);
  const A = await edges(pic, w, h), dm = await sharp(depth).metadata();
  let best = { s: 1, dx: 0, dy: 0, score: -1 };
  for (let s = 0.96; s <= 1.0401; s += 0.01) {
    const sw = Math.round(w * s), sh = Math.round(h * s);
    const tmp = await sharp(depth).resize(sw, sh, { fit: 'fill' }).png().toBuffer();
    const B = await edges(tmp, sw, sh, { grey: true });
    for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
      // the depth picture scaled by s about the centre, then moved by dx, dy
      const ox = Math.round((sw - w) / 2) - dx, oy = Math.round((sh - h) / 2) - dy;
      let sc = 0, n = 0;
      for (let y = 12; y < h - 12; y += 2) for (let x = 12; x < w - 12; x += 2) {
        const bx = x + ox, by = y + oy; if (bx < 0 || by < 0 || bx >= sw || by >= sh) continue;
        sc += A[y * w + x] * B[by * sw + bx]; n++;
      }
      sc /= n || 1;
      if (sc > best.score) best = { s, dx, dy, score: sc };
    }
  }
  const at0 = await (async () => { const B = await edges(depth, w, h, { grey: true }); let sc = 0, n = 0; for (let y = 12; y < h - 12; y += 2) for (let x = 12; x < w - 12; x += 2) { sc += A[y * w + x] * B[y * w + x]; n++; } return sc / n; })();
  const fix = { scale: +best.s.toFixed(3), dx: best.dx * k, dy: best.dy * k, score: +best.score.toFixed(3), scoreAsIs: +at0.toFixed(3) };
  // apply on the full-size map: scale about the centre, shift, crop back to the picture's size (edges extended)
  const sw = Math.round(W * best.s), sh = Math.round(H * best.s);
  const big = await sharp(depth).resize(sw, sh, { fit: 'fill' }).greyscale()
    .extend({ top: 200, bottom: 200, left: 200, right: 200, extendWith: 'copy' }).png().toBuffer();
  const left = 200 + Math.round((sw - W) / 2) - fix.dx, top = 200 + Math.round((sh - H) / 2) - fix.dy;
  const out = await sharp(big).extract({ left, top, width: W, height: H }).png().toBuffer();
  return { fix, out };
}

async function depthFor(key, srcCard, pic, out, ratio) {
  const raw = out.replace(/\.png$/, '-raw.png');
  await make(key, ['edit', srcCard, DEPTH, '--model', MODEL, '--size', '2K', '--ratio', ratio, '--title', `${key === 'depth' ? '' : 'wide '}depth · ${NAME}`, ...C], raw);
  const { fix, out: buf } = await align(pic, raw);
  console.error(`  ${key}: aligned ${JSON.stringify(fix)}`);
  meta[key + 'Align'] = fix; saveMeta();
  await sharp(buf).greyscale().png().toFile(out);
  // the site loads a WebP copy at half size (depth is smooth: 8-bit grey, quality 92 is plenty)
  const { width } = await sharp(out).metadata();
  await sharp(out).resize(Math.round(width / 2)).webp({ quality: 92 }).toFile(out.replace(/\.png$/, '.webp'));
}

const NAME = path.basename(path.dirname(path.resolve(dir)));
const plate = path.join(dir, 'plate.png');
const jobs = [depthFor('depth', meta.plate, plate, path.join(dir, 'depth.png'), '9:16')];
if (!argv.includes('--no-wide')) jobs.push((async () => {
  const wide = path.join(dir, 'wide.png');
  await make('wide', ['edit', meta.plate, WIDE, '--model', MODEL, '--size', '2K', '--ratio', '16:9', '--title', `wide · ${NAME}`, ...C], wide);
  await sharp(wide).webp({ quality: 90, effort: 5 }).toFile(path.join(dir, 'wide.webp'));
  await depthFor('wideDepth', meta.wide, wide, path.join(dir, 'wide-depth.png'), '16:9');
})());
await Promise.all(jobs);
// the layers behind (free) and the plate as WebP
const plateWebp = path.join(dir, 'plate.webp');
if (!fs.existsSync(plateWebp)) await sharp(plate).webp({ quality: 90, effort: 5 }).toFile(plateWebp);
for (const [pic, dep, out] of [[plate, 'depth.png', 'back'], ...(argv.includes('--no-wide') ? [] : [[path.join(dir, 'wide.png'), 'wide-depth.png', 'wide-back']])]) {
  const r = await backLayers(pic, path.join(dir, dep), path.join(dir, out));
  meta[out] = r.layers; saveMeta();
  console.error(`  ${out}: ${r.layers.map(l => `t ${l.t} (${Math.round(l.repainted * 100)} % repainted)`).join(', ')}`);
}
console.log(JSON.stringify({ depth: meta.depth, wide: meta.wide, wideDepth: meta.wideDepth, align: [meta.depthAlign, meta.wideDepthAlign] }));

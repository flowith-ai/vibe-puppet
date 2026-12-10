// Making a picture loop left↔right: measure the wrap seam, and repair it by rolling the picture half a turn
// (the seam lands in the middle), repainting only a narrow strip over it (mask edit), keeping the original
// outside the strip (feathered) and rolling back. Shared by the 360° world and the runner's scrolling sky.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { cw } from '../cut/cw.mjs';

// seam score: colour step across the wrap, relative to the typical step between neighbouring columns (≈1 = invisible)
export async function seamScore(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, y0 = Math.floor(h * 0.1), y1 = Math.floor(h * 0.9);
  const col = (a, b) => { let s = 0; for (let y = y0; y < y1; y++) for (let c = 0; c < 3; c++) s += Math.abs(data[(y * w + a) * 3 + c] - data[(y * w + b) * 3 + c]); return s / ((y1 - y0) * 3); };
  let typ = 0; for (let k = 0; k < 16; k++) { const x = Math.floor((k + 0.5) * w / 16); typ += col(x, x + 1); }
  typ /= 16;
  return { wrap: +col(w - 1, 0).toFixed(2), typical: +typ.toFixed(2), ratio: +(col(w - 1, 0) / Math.max(0.5, typ)).toFixed(2) };
}

// move the picture half a turn: the wrap seam ends up in the middle
export async function roll(src, out) {
  const m = await sharp(src).metadata(), half = Math.floor(m.width / 2);
  const L = await sharp(src).extract({ left: 0, top: 0, width: half, height: m.height }).toBuffer();
  const R = await sharp(src).extract({ left: half, top: 0, width: m.width - half, height: m.height }).toBuffer();
  await sharp({ create: { width: m.width, height: m.height, channels: 3, background: '#000' } }).composite([{ input: R, left: 0, top: 0 }, { input: L, left: m.width - half, top: 0 }]).png().toFile(out);
}

// a card's first result (id + credits), or throw with what came back
export const card0 = r => { const c = r?.cards?.[0] || r?.added?.[0]; const id = c?.card || c?.ref; if (!id || c.status === 'failed') throw new Error(JSON.stringify(r).slice(0, 400)); return { id, credits: c.credits }; };

// download a card's picture as PNG (retries while the file is still being stored)
export async function saveCard(card, out, C = []) {
  const tmp = path.join(path.dirname(out), '.dl', card); fs.mkdirSync(tmp, { recursive: true });
  for (let a = 1; a <= 4; a++) {
    await cw(['save', card, '--out', tmp, ...C], { quiet: true }).catch(() => {});
    const f = fs.readdirSync(tmp).map(x => path.join(tmp, x)).find(x => /\.(png|jpe?g|webp)$/i.test(x));
    if (f) { await sharp(f).png().toFile(out); return out; }
    await new Promise(r => setTimeout(r, 4000 * a));
  }
  throw new Error(`nothing saved for ${card}`);
}

// ask for the repaint of the middle strip of a rolled picture; returns the card
export async function requestSeamFix(rolled, { C = [], model = 'gemini-nano-banana-3', size = '2K', ratio = '2:1', strip = 0.07, title = 'seam repair' } = {}) {
  const m = await sharp(rolled).metadata(), sw = Math.round(m.width * strip);
  const mask = rolled.replace(/\.png$/, '-mask.png');
  await sharp({ create: { width: m.width, height: m.height, channels: 3, background: '#000' } }).composite([{ input: { create: { width: sw, height: m.height, channels: 3, background: '#fff' } }, left: Math.round(m.width / 2 - sw / 2), top: 0 }]).png().toFile(mask);
  const up = card0(await cw(['add', rolled, ...C]));
  return card0(await cw(['edit', up.id, 'Repaint only the narrow vertical strip in the middle so the left and right halves continue into each other seamlessly: the same scenery, lines, lighting and style flowing straight across, no visible seam or join. Keep everything else exactly as it is.', '--mask', mask, '--model', model, '--size', size, '--ratio', ratio, '--title', title, ...C]));
}

// merge the repaired strip into the rolled original (feathered) and roll back into `out`
export async function mergeSeamFix(rolled, fixedFile, out, { strip = 0.07, feather = 0.02 } = {}) {
  const m = await sharp(rolled).metadata(), W = m.width, H = m.height;
  const a = await sharp(rolled).removeAlpha().raw().toBuffer(), b = await sharp(fixedFile).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const sw = Math.round(W * strip), fe = Math.round(W * feather), o = Buffer.alloc(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.abs(x - W / 2), k = Math.max(0, Math.min(1, (sw / 2 + fe - d) / fe)), i = (y * W + x) * 3;
    for (let c = 0; c < 3; c++) o[i + c] = Math.round(a[i + c] * (1 - k) + b[i + c] * k);
  }
  const merged = rolled.replace(/\.png$/, '-merged.png');
  await sharp(o, { raw: { width: W, height: H, channels: 3 } }).png().toFile(merged);
  await roll(merged, out);
  return seamScore(out);
}

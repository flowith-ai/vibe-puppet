// Write the lines into the empty bubbles of a comic page (a still to share, or for a web page).
// Usage: node comic/bake.mjs <comicDir> '["line for bubble 1", "…"]' [--out page-text.webp]   (bubbles in reading order)
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { fit } from './wrap.js';
const [dir, linesJson] = process.argv.slice(2);
const outName = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'page-text.webp';
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'comic.json'), 'utf8')), lines = JSON.parse(linesJson);
const bubbles = geo.panels.flatMap(p => p.bubbles.slice(0, 1));
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let svg = `<svg width="${geo.size[0]}" height="${geo.size[1]}" xmlns="http://www.w3.org/2000/svg">`;
bubbles.forEach((b, i) => {
  const text = lines[i]; if (!text) return;
  const r = b.text, { size: fs1, rows } = fit(text, r.w, r.h);
  const y0 = r.y + r.h / 2 - (rows.length - 1) * fs1 * 1.25 / 2;
  rows.forEach((row, k) => { svg += `<text x="${r.x + r.w / 2}" y="${y0 + k * fs1 * 1.25}" font-family="PingFang SC, Noto Sans SC, sans-serif" font-weight="800" font-size="${fs1}" fill="#16162a" text-anchor="middle" dominant-baseline="central">${esc(row)}</text>`; });
});
svg += '</svg>';
await sharp(path.join(dir, geo.page)).composite([{ input: Buffer.from(svg) }]).webp({ quality: 90 }).toFile(path.join(dir, outName));
console.log(path.join(dir, outName));

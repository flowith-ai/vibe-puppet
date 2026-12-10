// Find the panels and the (empty) speech bubbles on a comic page, in reading order.
// Panels: big connected non-white regions between the white gutters. Bubbles: enclosed white regions inside a
// panel (not touching its border), of bubble size. Writes comic.json and a preview with the boxes drawn on.
// Usage: node comic/detect.mjs <comicDir> [--page page.png] [--rtl]   (--rtl: right-to-left reading, manga style)
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const argv = process.argv.slice(2), dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const pagePath = path.join(dir, opt('page', 'page.png'));
const S = 4; // work at 1/4 size
const meta = await sharp(pagePath).metadata();
const PW = meta.width, PH = meta.height, w = Math.floor(PW / S), h = Math.floor(PH / S);
const { data } = await sharp(pagePath).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const white = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) white[p] = data[p * 3] > 232 && data[p * 3 + 1] > 232 && data[p * 3 + 2] > 232 ? 1 : 0;

function components(mask, x0 = 0, y0 = 0, x1 = w, y1 = h) {
  const seen = new Uint8Array(w * h), out = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const s = y * w + x; if (!mask[s] || seen[s]) continue;
    const st = [s]; seen[s] = 1; let n = 0, ax = x, ay = y, bx = x, by = y, edge = false;
    while (st.length) {
      const p = st.pop(), px = p % w, py = (p / w) | 0; n++;
      if (px < ax) ax = px; if (px > bx) bx = px; if (py < ay) ay = py; if (py > by) by = py;
      if (px <= x0 || py <= y0 || px >= x1 - 1 || py >= y1 - 1) edge = true;
      for (const q of [p - 1, p + 1, p - w, p + w]) { const qx = q % w, qy = (q / w) | 0; if (q < 0 || q >= w * h || Math.abs(qx - px) > 1 || qx < x0 || qx >= x1 || qy < y0 || qy >= y1) continue; if (mask[q] && !seen[q]) { seen[q] = 1; st.push(q); } }
    }
    out.push({ x: ax, y: ay, w: bx - ax + 1, h: by - ay + 1, n, edge });
  }
  return out;
}

// panels
const ink = white.map(v => 1 - v);
let panels = components(ink).filter(c => c.w * c.h > w * h * 0.03).map(c => ({ x: c.x, y: c.y, w: c.w, h: c.h }));
// reading order: rows by top edge (with tolerance), then left to right (or right to left)
panels.sort((a, b) => a.y - b.y);
const rows = [];
for (const p of panels) { const r = rows.find(r => Math.abs(r[0].y - p.y) < h * 0.04); if (r) r.push(p); else rows.push([p]); }
panels = rows.flatMap(r => r.sort((a, b) => argv.includes('--rtl') ? b.x - a.x : a.x - b.x));

// bubbles inside each panel: white blobs of bubble size and shape (one touching the border is fine if it is not a thin gutter strip)
for (const P of panels) {
  const bs = components(white, P.x + 2, P.y + 2, P.x + P.w - 2, P.y + P.h - 2)
    .filter(c => (!c.edge || Math.max(c.w / c.h, c.h / c.w) < 4) && c.n > P.w * P.h * 0.006 && c.n < P.w * P.h * 0.3 && c.n / (c.w * c.h) > 0.55);
  P.bubbles = bs.sort((a, b) => b.n - a.n).map(c => {
    const box = c.n / (c.w * c.h) > 0.9; // a rectangle (caption box) rather than an oval (speech bubble)
    const ins = box ? 0.1 : 0.2;        // text area inside the shape
    return { x: c.x * S, y: c.y * S, w: c.w * S, h: c.h * S, kind: box ? 'caption' : 'speech',
      text: { x: Math.round((c.x + c.w * ins) * S), y: Math.round((c.y + c.h * ins) * S), w: Math.round(c.w * (1 - 2 * ins) * S), h: Math.round(c.h * (1 - 2 * ins) * S) } };
  });
}
const out = { page: path.basename(pagePath), size: [PW, PH], panels: panels.map(p => ({ x: p.x * S, y: p.y * S, w: p.w * S, h: p.h * S, bubbles: p.bubbles })) };
fs.writeFileSync(path.join(dir, 'comic.json'), JSON.stringify(out, null, 1));

// preview
const rect = (r, c, sw) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;
const svg = `<svg width="${PW}" height="${PH}" xmlns="http://www.w3.org/2000/svg">${out.panels.map((p, i) => rect(p, '#ff2d6f', 10) + `<text x="${p.x + 20}" y="${p.y + 80}" font-size="72" font-family="Menlo" fill="#ff2d6f" font-weight="bold">${i + 1}</text>` + p.bubbles.map(b => rect(b, '#00c2ff', 8) + rect(b.text, '#00e08a', 5)).join('')).join('')}</svg>`;
await sharp(pagePath).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 80 }).toFile(path.join(dir, 'detect.jpg'));
console.log(JSON.stringify({ panels: out.panels.length, bubbles: out.panels.map(p => p.bubbles.length) }));

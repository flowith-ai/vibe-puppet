// Eyes drawn on wings, shut: from a picture of the same character with only those eyes closed (an edit of the
// master: "close every eye on the wings, keep everything else"), cut the shut eyes out where the edit changed the
// picture, each lined up with the master on the ring around it and matched to its colours, into one full-canvas
// layer (<dir>/wing-eyes.png) and their places (<dir>/wing-eyes.json). build-rig.mjs makes them parts that cover the
// open eyes until P.wingEyes opens them, one after another, and when she blinks.
// Usage: node cut/wing-eyes.mjs <puppetDir> <shut.png> [--min 0.0015]
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const [dir, shutFile] = process.argv.slice(2);
const MIN = Number(process.argv.includes('--min') ? process.argv[process.argv.indexOf('--min') + 1] : 0.0015);
const { data: M, info } = await sharp(path.join(dir, 'master.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const S = await sharp(shutFile).removeAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer();

// 1. where the edit changed the picture: a blurred difference at a quarter size, its large compact patches
const q = 4, w = Math.ceil(W / q), h = Math.ceil(H / q), D = new Float32Array(w * h);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  let s = 0, n = 0;
  for (let dy = 0; dy < q; dy++) for (let dx = 0; dx < q; dx++) { const X = x * q + dx, Y = y * q + dy; if (X >= W || Y >= H) continue; const i = (Y * W + X) * 3; s += (Math.abs(M[i] - S[i]) + Math.abs(M[i + 1] - S[i + 1]) + Math.abs(M[i + 2] - S[i + 2])) / 3; n++; }
  D[y * w + x] = s / n;
}
const blur = (A, r) => { const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x < w; x++) { if (x + r < w) s += A[y * w + x + r]; if (x - r - 1 >= 0) s -= A[y * w + x - r - 1]; if (x >= 0) t[y * w + x] = s / (2 * r + 1); } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { if (y + r < h) s += t[(y + r) * w + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x]; if (y >= 0) o[y * w + x] = s / (2 * r + 1); } } return o; };
const B = blur(D, 4), on = new Uint8Array(w * h);
for (let i = 0; i < w * h; i++) on[i] = B[i] > 40 ? 1 : 0;
const lab = new Int32Array(w * h), eyes = [];
for (let s0 = 0; s0 < w * h; s0++) {
  if (!on[s0] || lab[s0]) continue;
  const c = [s0]; lab[s0] = 1;
  for (let t = 0; t < c.length; t++) { const p = c[t], x = p % w; for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (n >= 0 && n < w * h && on[n] && !lab[n]) { lab[n] = 1; c.push(n); } }
  if (c.length < MIN * w * h) continue;
  let x0 = w, y0 = h, x1 = 0, y1 = 0; for (const p of c) { const x = p % w, y = (p / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (c.length / (bw * bh) < 0.35) continue;   // a long thin change (a redrawn strand) is not an eye
  eyes.push({ x: (x0 + x1 + 1) / 2 * q, y: (y0 + y1 + 1) / 2 * q, rx: bw * q * 0.5 * 1.12, ry: bh * q * 0.5 * 1.12 });
}
console.error(`${eyes.length} shut eyes found`);

// 2. each one lined up with the master on a ring around it, matched to its colours, feathered in
const out = Buffer.alloc(W * H * 4);
for (const e of eyes) {
  const inEll = (x, y, k) => ((x - e.x) / (e.rx * k)) ** 2 + ((y - e.y) / (e.ry * k)) ** 2;
  const X0 = Math.max(0, Math.floor(e.x - e.rx * 1.6)), X1 = Math.min(W - 1, Math.ceil(e.x + e.rx * 1.6)), Y0 = Math.max(0, Math.floor(e.y - e.ry * 1.6)), Y1 = Math.min(H - 1, Math.ceil(e.y + e.ry * 1.6));
  const ring = []; for (let y = Y0; y < Y1; y += 3) for (let x = X0; x < X1; x += 3) { const d = inEll(x, y, 1); if (d > 1.1 && d < 2.4) ring.push([x, y]); }
  const cost = (ox, oy) => { let s = 0, n = 0; for (const [x, y] of ring) { const X = x + ox, Y = y + oy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const i = (y * W + x) * 3, j = (Y * W + X) * 3; s += Math.abs(M[i] - S[j]) + Math.abs(M[i + 1] - S[j + 1]) + Math.abs(M[i + 2] - S[j + 2]); n++; } return n ? s / n : 1e9; };
  let best = [0, 0], bc = cost(0, 0);
  for (const step of [8, 3, 1]) { const [cx, cy] = best; for (let oy = -5 * step; oy <= 5 * step; oy += step) for (let ox = -5 * step; ox <= 5 * step; ox += step) { const c = cost(cx + ox, cy + oy); if (c < bc) { bc = c; best = [cx + ox, cy + oy]; } } }
  // colour: the shut picture's ring brought to the master's (a per-channel offset)
  const off = [0, 0, 0]; let n = 0;
  for (const [x, y] of ring) { const X = x + best[0], Y = y + best[1]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const i = (y * W + x) * 3, j = (Y * W + X) * 3; for (let c = 0; c < 3; c++) off[c] += M[i + c] - S[j + c]; n++; }
  for (let c = 0; c < 3; c++) off[c] /= Math.max(1, n);
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
    const d = Math.sqrt(inEll(x, y, 1)); if (d >= 1.15) continue;
    const a = d <= 0.95 ? 1 : (1.15 - d) / 0.2, X = Math.min(W - 1, Math.max(0, x + best[0])), Y = Math.min(H - 1, Math.max(0, y + best[1])), i = (y * W + x) * 4, j = (Y * W + X) * 3;
    for (let c = 0; c < 3; c++) out[i + c] = Math.max(0, Math.min(255, Math.round(S[j + c] + off[c])));
    out[i + 3] = Math.round(255 * a * a * (3 - 2 * a));
  }
  Object.assign(e, { shift: best, ringError: +(bc / 3).toFixed(1), colour: off.map(v => +v.toFixed(1)) });
  for (const k of ['x', 'y', 'rx', 'ry']) e[k] = Math.round(e[k]);
}
await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(dir, 'wing-eyes.png'));
fs.writeFileSync(path.join(dir, 'wing-eyes.json'), JSON.stringify({ eyes }, null, 1));
console.log(JSON.stringify(eyes));

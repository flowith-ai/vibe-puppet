// Lips rig: the mouth opens like a drawn mouth does — the upper lip stays, the lower lip drops, and the inside
// (teeth, dark, tongue) shows in the gap — instead of stretching one painted open mouth to every size.
// Stretching a big open "ah" reads as a grin on most faces (and on a calm, low-voiced character, as a gape);
// this keeps the character's own closed mouth and only opens it.
// Usage: node cut/lips.mjs <puppetDir> [--open 0.2] [--teeth-shade 0] [--off]
//   reads rig/mouth_X.png (the closed mouth) and rig/mouth_A.png (for the inside colours) and writes
//   rig/mouth_upper.png, rig/mouth_lower.png, rig/mouth_inner.png plus `lips` and three parts in puppet.json.
//   --open: the widest opening as a fraction of the mouth's width (0.2 is a calm talker, 0.3 a lively one)
//   --teeth-shade: 0..1, how far the upper teeth go toward the mouth's dark (0.5 for dark lips on a calm talker, where
//     a bright band right under the lip line reads as a white seam)
//   --off: take the lips out again (back to the stretched open mouth)
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const dir = process.argv[2];
const flag = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
if (!dir) { console.error('usage: lips.mjs <puppetDir> [--open 0.2] [--off]'); process.exit(1); }
const pj = path.join(dir, 'puppet.json');
const data = JSON.parse(fs.readFileSync(pj, 'utf8'));
data.parts = data.parts.filter(p => !p.lip);
if (process.argv.includes('--off')) { delete data.lips; fs.writeFileSync(pj, JSON.stringify(data, null, 1)); console.log('lips off'); process.exit(0); }

const X = data.parts.find(p => p.viseme === 'X');
if (!X) throw new Error('no closed mouth (viseme X) in puppet.json');
const { data: px, info } = await sharp(path.join(dir, X.src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const lum = (i) => 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];

// 1. the lip line: per column, the darkest opaque pixel; columns where it is clearly darker than the lips
const skin = []; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) skin.push(lum(i));
skin.sort((a, b) => a - b);
const light = skin[Math.floor(skin.length * 0.6)] || 200;
const cols = [];
for (let x = 0; x < W; x++) {
  let best = 1e9, by = -1;
  for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; if (px[i + 3] < 140) continue; const l = lum(i); if (l < best) { best = l; by = y; } }
  if (by < 0) { cols.push(null); continue; }
  // stroke thickness: contiguous pixels darker than half way to the lips
  const cut = (best + light) / 2; let t0 = by, t1 = by;
  while (t0 > 0 && px[((t0 - 1) * W + x) * 4 + 3] > 100 && lum(((t0 - 1) * W + x) * 4) < cut) t0--;
  while (t1 < H - 1 && px[((t1 + 1) * W + x) * 4 + 3] > 100 && lum(((t1 + 1) * W + x) * 4) < cut) t1++;
  cols.push({ y: (t0 + t1) / 2, t: t1 - t0 + 1, dark: light - best });
}
// the line runs where the column is clearly dark; corners are its ends
const strong = cols.map(c => c && c.dark > (light * 0.18));
let x0 = strong.indexOf(true), x1 = strong.lastIndexOf(true);
if (x0 < 0) throw new Error('could not find the lip line in ' + X.src);
// fill gaps by interpolation, then a wide median for the line's course (a darker lower-lip shadow can win a few
// columns where the line itself is faint), then look again for the darkest pixel close to that course only
const ys = cols.map((c, x) => (strong[x] ? c.y : null));
for (let x = x0; x <= x1; x++) if (ys[x] === null) { let a = x - 1, b = x + 1; while (b <= x1 && ys[b] === null) b++; ys[x] = ys[a] + (ys[b] - ys[a]) * (x - a) / (b - a); }
const median = (arr, r) => arr.map((v, x) => { if (x < x0 || x > x1) return null; const w = []; for (let k = -r; k <= r; k++) { const q = arr[x + k]; if (q !== null && q !== undefined) w.push(q); } w.sort((a, b) => a - b); return w[w.length >> 1]; });
const course = median(ys, 12);
const near = course.map((c, x) => {
  if (c === null) return null;
  let best = 1e9, by = c;
  for (let y = Math.max(0, Math.round(c) - 4); y <= Math.min(H - 1, Math.round(c) + 4); y++) { const i = (y * W + x) * 4; if (px[i + 3] < 140) continue; const l = lum(i); if (l < best) { best = l; by = y; } }
  return by;
});
const sm = median(near, 3);
const thick = (() => { const t = cols.slice(x0, x1 + 1).filter(Boolean).map(c => c.t).sort((a, b) => a - b); return t[t.length >> 1] || 3; })();
const lineAt = x => sm[Math.max(x0, Math.min(x1, Math.round(x)))];
// the stroke itself, per column, against the lip right above and below it (not against the skin: on dark red lips
// a threshold half way to the skin takes the lips' own shading for stroke). Split at the line + thick / 2 with that
// too-thick stroke, the upper lip carried a band of the lower lip's red, and the gap showed two lines
const stroke = sm.map((c, x) => {
  if (c === null || x < x0 || x > x1) return null;
  const L = y => { y = Math.max(0, Math.min(H - 1, y)); const i = (y * W + x) * 4; return px[i + 3] > 100 ? lum(i) : 255; };
  const d = L(c), cut = d + 0.5 * (Math.min(L(c - 6), L(c + 6)) - d); let t0 = c, t1 = c;
  while (t0 > 0 && c - t0 < 8 && L(t0 - 1) < cut) t0--;
  while (t1 < H - 1 && t1 - c < 8 && L(t1 + 1) < cut) t1++;
  return [t0, t1];
});
const bot = median(stroke.map(s => s && s[1]), 3);
const thin = (() => { const t = stroke.filter(Boolean).map(s => s[1] - s[0] + 1).sort((a, b) => a - b); return t[t.length >> 1] || thick; })();
const edgeAt = x => { const k = Math.max(x0, Math.min(x1, Math.round(x))); return bot[k] !== null && bot[k] !== undefined ? bot[k] + 0.5 : lineAt(x) + thick / 2; };

// 2. split: everything down to the bottom of the line is the upper lip (it stays); below is the lower lip (it drops).
//    A 2 px ramp keeps the cut soft. Outside the corners nothing moves, so it all stays with the upper lip.
const up = Buffer.from(px), lo = Buffer.from(px);
for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
  const i = (y * W + x) * 4;
  let k = 1; // share that belongs to the upper lip
  if (x >= x0 && x <= x1) { const edge = edgeAt(x); k = Math.max(0, Math.min(1, (edge + 1 - y) / 2)); }
  up[i + 3] = Math.round(px[i + 3] * k); lo[i + 3] = Math.round(px[i + 3] * (1 - k));
}
const base = path.join(dir, 'rig');
await sharp(up, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(base, 'mouth_upper.png'));
await sharp(lo, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(base, 'mouth_lower.png'));

// 3. the inside: colours from the painted open mouth (its teeth, its dark, its tongue), laid out top to bottom
//    as teeth | dark | tongue so the opening shows the upper teeth first, then the dark, then the tongue
const A = data.parts.find(p => p.viseme === 'A') || data.parts.find(p => p.viseme && p.viseme !== 'X');
let teeth = [244, 238, 232], dark = [74, 26, 32], tongue = [190, 96, 96];
if (A) {
  const { data: a } = await sharp(path.join(dir, A.src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pxs = []; for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 230) pxs.push([a[i], a[i + 1], a[i + 2]]);
  const L = p => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2], sat = p => Math.max(...p) - Math.min(...p);
  const byL = [...pxs].sort((p, q) => L(p) - L(q));
  const avg = arr => arr.length ? [0, 1, 2].map(c => Math.round(arr.reduce((s, p) => s + p[c], 0) / arr.length)) : null;
  teeth = avg(byL.slice(Math.floor(byL.length * 0.95))) || teeth;
  dark = avg(byL.slice(Math.floor(byL.length * 0.08), Math.floor(byL.length * 0.25))) || dark;
  const reds = pxs.filter(p => p[0] > p[1] + 40 && L(p) > L(dark) + 40 && L(p) < 200).sort((p, q) => sat(q) - sat(p));
  tongue = avg(reds.slice(0, Math.max(1, Math.floor(reds.length * 0.5)))) || tongue;
}
{ const s = Number(flag('--teeth-shade', 0)); if (s) teeth = teeth.map((v, c) => Math.round(v * (1 - s) + dark[c] * s)); }
// texture rows: 0..2/7 teeth, 2/7..5/7 dark, 5/7..1 tongue (the mesh maps the teeth rows to a fixed height)
const TW = 128, TH = 112, tex = Buffer.alloc(TW * TH * 4);
const mix = (a, b, k) => a.map((v, c) => Math.round(v * (1 - k) + b[c] * k));
for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
  const v = y / (TH - 1), u = x / (TW - 1), i = (y * TW + x) * 4;
  let c;
  if (v < 2 / 7) { const k = v / (2 / 7); c = mix(mix(teeth, dark, 0.12), mix(teeth, dark, 0.45), Math.pow(k, 2)); }        // teeth, shaded at their edge
  else if (v < 5 / 7) { const k = (v - 2 / 7) / (3 / 7); c = mix(mix(dark, [0, 0, 0], 0.25), dark, k); }    // throat dark at the top
  else { const k = (v - 5 / 7) / (2 / 7); const hump = 0.55 - 0.45 * Math.cos((u - 0.5) * Math.PI * 1.6); c = mix(dark, tongue, Math.min(1, Math.max(0, (k - hump * 0.5) * 2.2))); }
  // the corners of the inside are darker (shadow of the cheeks)
  c = mix(c, dark, Math.pow(Math.abs(u - 0.5) * 2, 3) * 0.6);
  tex[i] = c[0]; tex[i + 1] = c[1]; tex[i + 2] = c[2]; tex[i + 3] = 255;
}
await sharp(tex, { raw: { width: TW, height: TH, channels: 4 } }).png().toFile(path.join(base, 'mouth_inner.png'));

// 4. puppet.json: three parts at the closed mouth's place and depth, drawn inner → lower → upper
const line = []; const N = 24;
for (let k = 0; k <= N; k++) { const x = x0 + (x1 - x0) * k / N; line.push([+(X.x + x).toFixed(1), +(X.y + lineAt(x)).toFixed(1)]); }
const open = Number(flag('--open', 0.2));
data.lips = { line, thick: Math.min(thick, thin), open: +((x1 - x0) * open).toFixed(1), teeth: +Math.max(3, (x1 - x0) * 0.035).toFixed(1), colors: { teeth, dark, tongue } };
const z = X.z, at = data.parts.indexOf(X);
const mk = (id, lip, src, extra = {}) => ({ id, x: X.x, y: X.y, w: W, h: H, role: 'mouth', z, src, group: 'head', depth: X.depth, lip, ...extra });
const ys0 = line.map(p => p[1]);
data.parts.splice(at + 1, 0,
  mk('mouth_inner', 'inner', 'rig/mouth_inner.png', { x: line[0][0], y: Math.min(...ys0) - thick, w: line[N][0] - line[0][0], h: thick * 2 }),
  mk('mouth_lower', 'lower', 'rig/mouth_lower.png'),
  mk('mouth_upper', 'upper', 'rig/mouth_upper.png'));
fs.writeFileSync(pj, JSON.stringify(data, null, 1));
console.log(JSON.stringify({ corners: [X.x + x0, X.x + x1], width: x1 - x0, thick, open: data.lips.open, colors: data.lips.colors }));

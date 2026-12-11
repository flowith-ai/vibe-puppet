// Make model-cut parts rig-ready, then prove the rig matches the picture.
//  1. same canvas as the master (resize), real alpha (key out a flat background if the model gave none)
//  2. align each part to the master by normalised cross-correlation (models drift a few pixels)
//  3. place drawn-new parts (mouth shapes, closed eyes) on the parts they replace
//  4. QA: recompose the parts and compare with the master; flag empty, duplicate and drifting parts
// Usage: node cut/fit.mjs <puppetDir>   (reads <dir>/master.png and <dir>/raw/*.png, writes <dir>/parts, qa.json, qa.png)
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const dir = process.argv[2];
const master = await sharp(path.join(dir, 'master.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = master.info.width, H = master.info.height, M = master.data;
fs.mkdirSync(path.join(dir, 'parts'), { recursive: true });

async function load(file) {
  let img = sharp(file).ensureAlpha();
  const meta = await sharp(file).metadata();
  if (meta.width !== W || meta.height !== H) img = img.resize(W, H, { fit: 'fill' });
  const { data } = await img.raw().toBuffer({ resolveWithObject: true });
  return data;
}

function keyBackground(d) {
  // if the part has (almost) no transparency, treat the dominant border colour as background
  let opaque = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 250) opaque++;
  if (opaque / (W * H) < 0.97) return 'alpha';
  const counts = new Map();
  const add = (x, y) => { const i = (y * W + x) * 4; const k = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`; counts.set(k, (counts.get(k) || 0) + 1); };
  for (let x = 0; x < W; x += 2) { add(x, 0); add(x, H - 1); } for (let y = 0; y < H; y += 2) { add(0, y); add(W - 1, y); }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const [r, g, b] = best[0].split(',').map(v => v * 16 + 8);
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.hypot(d[i] - r, d[i + 1] - g, d[i + 2] - b);
    const a = Math.max(0, Math.min(1, (dist - 28) / 60));
    d[i + 3] = Math.round(a * 255);
    if (a > 0 && a < 1) for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, Math.round((d[i + c] - (1 - a) * [r, g, b][c]) / a)));
  }
  return `keyed ${best[0]}`;
}

function bounds(d) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return n ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n } : null;
}

// edge-based alignment: truncated chamfer distance between the part's edges and the master's edges.
// Flat-colour anime parts have no texture for correlation, but their outlines always match the master.
function edgesOf(d, alphaToo) {
  const g = new Float32Array(W * H), e = new Uint8Array(W * H);
  for (let i = 0, p = 0; p < W * H; i += 4, p++) { const a = alphaToo ? d[i + 3] / 255 : 1; g[p] = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * a + 128 * (1 - a); }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x;
    const gx = g[p + 1 - W] + 2 * g[p + 1] + g[p + 1 + W] - g[p - 1 - W] - 2 * g[p - 1] - g[p - 1 + W];
    const gy = g[p + W - 1] + 2 * g[p + W] + g[p + W + 1] - g[p - W - 1] - 2 * g[p - W] - g[p - W + 1];
    if (gx * gx + gy * gy > 60 * 60) e[p] = 1;
  }
  return e;
}
// distance to the nearest edge of a master picture; an outfit's parts (raw/body@wax.png) align to their own master (master@wax.png)
function dtOf(Mb) {
  const ME = edgesOf(Mb, false);
  const D = new Float32Array(W * H).fill(1e4);
  for (let p = 0; p < W * H; p++) if (ME[p]) D[p] = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (x > 0) D[p] = Math.min(D[p], D[p - 1] + 1); if (y > 0) { D[p] = Math.min(D[p], D[p - W] + 1); if (x > 0) D[p] = Math.min(D[p], D[p - W - 1] + 1.4); if (x < W - 1) D[p] = Math.min(D[p], D[p - W + 1] + 1.4); } }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const p = y * W + x; if (x < W - 1) D[p] = Math.min(D[p], D[p + 1] + 1); if (y < H - 1) { D[p] = Math.min(D[p], D[p + W] + 1); if (x < W - 1) D[p] = Math.min(D[p], D[p + W + 1] + 1.4); if (x > 0) D[p] = Math.min(D[p], D[p + W - 1] + 1.4); } }
  return D;
}
const DTS = { '': dtOf(M) };
let DT = DTS[''];
const outfitOf = n => n.includes('@') ? n.split('@')[1] : '';
async function useMasterOf(n) {
  const o = outfitOf(n), f = path.join(dir, `master@${o}.png`);
  if (o && !DTS[o] && fs.existsSync(f)) DTS[o] = dtOf(await load(f));
  DT = DTS[o] || DTS[''];
}
function align(d, R = 32) {
  const e = edgesOf(d, true), pts = [];
  for (let p = 0; p < W * H; p++) if (e[p]) pts.push(p % W, (p / W) | 0);
  const step = Math.max(1, Math.floor(pts.length / 2 / 6000)) * 2;
  const score = (dx, dy) => { let s = 0, n = 0; for (let k = 0; k < pts.length; k += step) { const X = pts[k] + dx, Y = pts[k + 1] + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) { s += 6; n++; continue; } s += Math.min(6, DT[Y * W + X]); n++; } return n ? s / n : 99; };
  const base = score(0, 0);
  let best = { dx: 0, dy: 0, s: base };
  for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const s = score(dx, dy); if (s < best.s - 1e-6) best = { dx, dy, s }; }
  const c = { ...best };
  for (let dy = c.dy - 2; dy <= c.dy + 2; dy++) for (let dx = c.dx - 2; dx <= c.dx + 2; dx++) { const s = score(dx, dy); if (s < best.s - 1e-6) best = { dx, dy, s }; }
  return { ...best, base, edges: pts.length / 2 };
}

// The model sometimes redraws a part zoomed in or out (a bald head twice the size). Search scale too:
// scale about the part's centre, then shift; keep it only if the outline then matches clearly better.
function alignScale(d) {
  const e = edgesOf(d, true), pts = [];
  let sx = 0, sy = 0;
  for (let p = 0; p < W * H; p++) if (e[p]) { pts.push(p % W, (p / W) | 0); sx += p % W; sy += (p / W) | 0; }
  const n = pts.length / 2; if (!n) return null;
  const cx = sx / n, cy = sy / n;
  const pick = (cap) => { const st = Math.max(1, Math.floor(n / cap)) * 2, o = []; for (let k = 0; k < pts.length; k += st) o.push(pts[k], pts[k + 1]); return o; };
  const score = (P, s, dx, dy) => { let t = 0, m = 0; for (let k = 0; k < P.length; k += 2) { const X = Math.round(cx + (P[k] - cx) * s + dx), Y = Math.round(cy + (P[k + 1] - cy) * s + dy); t += X < 0 || Y < 0 || X >= W || Y >= H ? 6 : Math.min(6, DT[Y * W + X]); m++; } return t / m; };
  const coarse = pick(1500);
  let best = { s: 1, dx: 0, dy: 0, v: score(coarse, 1, 0, 0) };
  for (let s = 0.4; s <= 1.25; s += 0.025) for (let dy = -160; dy <= 160; dy += 8) for (let dx = -120; dx <= 120; dx += 8) { const v = score(coarse, s, dx, dy); if (v < best.v) best = { s, dx, dy, v }; }
  const fine = pick(6000);
  let b2 = { ...best, v: score(fine, best.s, best.dx, best.dy) };
  for (let s = best.s - 0.025; s <= best.s + 0.025; s += 0.005) for (let dy = best.dy - 8; dy <= best.dy + 8; dy += 2) for (let dx = best.dx - 8; dx <= best.dx + 8; dx += 2) { const v = score(fine, s, dx, dy); if (v < b2.v) b2 = { s, dx, dy, v }; }
  return { ...b2, cx, cy };
}
function scaleAbout(d, s, cx, cy, dx, dy) {
  const o = Buffer.alloc(d.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = cx + (x - dx - cx) / s, Y = cy + (y - dy - cy) / s, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
    if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) continue;
    const i = (y * W + x) * 4, a = (y0 * W + x0) * 4, b = a + 4, c = a + W * 4, e = c + 4;
    for (let k = 0; k < 4; k++) o[i + k] = Math.round(d[a + k] * (1 - fx) * (1 - fy) + d[b + k] * fx * (1 - fy) + d[c + k] * (1 - fx) * fy + d[e + k] * fx * fy);
  }
  return o;
}

function shift(d, dx, dy) {
  if (!dx && !dy) return d;
  const o = Buffer.alloc(d.length);
  for (let y = 0; y < H; y++) { const Y = y + dy; if (Y < 0 || Y >= H) continue; for (let x = 0; x < W; x++) { const X = x + dx; if (X < 0 || X >= W) continue; d.copy(o, (Y * W + X) * 4, (y * W + x) * 4, (y * W + x) * 4 + 4); } }
  return o;
}

const DRAWN_NEW = { mouth_A: 'mouth_X', mouth_I: 'mouth_X', mouth_U: 'mouth_X', mouth_E: 'mouth_X', mouth_O: 'mouth_X', eyes_closed: 'lashes', eyes_happy: 'lashes' };
const rawDir = path.join(dir, 'raw');
const names = fs.readdirSync(rawDir).filter(f => f.endsWith('.png')).map(f => f.replace(/\.png$/, ''));
const parts = {}, report = {};
for (const n of names) {
  const d = await load(path.join(rawDir, n + '.png'));
  const how = keyBackground(d);
  parts[n] = d; report[n] = { alpha: how };
}
// Faint specks the model leaves behind (often in a corner) wreck bounds and pivots: drop near-invisible
// alpha, and small islands that touch the canvas edge.
function despeck(d) {
  for (let i = 3; i < d.length; i += 4) if (d[i] < 6) d[i] = 0;
  const S = 8, gw = Math.ceil(W / S), gh = Math.ceil(H / S), on = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 16) on[((y / S) | 0) * gw + ((x / S) | 0)] = 1;
  const seen = new Uint8Array(gw * gh), blobs = [];
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s]) continue;
    const st = [s], cells = []; seen[s] = 1; let edge = false;
    while (st.length) {
      const p = st.pop(), px = p % gw, py = (p / gw) | 0; cells.push(p);
      if (px === 0 || py === 0 || px === gw - 1 || py === gh - 1) edge = true;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const qx = px + ox, qy = py + oy, q = qy * gw + qx; if (qx >= 0 && qy >= 0 && qx < gw && qy < gh && on[q] && !seen[q]) { seen[q] = 1; st.push(q); } }
    }
    blobs.push({ cells, edge });
  }
  const total = blobs.reduce((a, b) => a + b.cells.length, 0);
  let dropped = 0;
  for (const b of blobs) {
    if (!b.edge || b.cells.length > Math.max(4, total * 0.01)) continue;
    for (const c of b.cells) { const cx = (c % gw) * S, cy = ((c / gw) | 0) * S; for (let y = cy; y < Math.min(H, cy + S); y++) for (let x = cx; x < Math.min(W, cx + S); x++) d[(y * W + x) * 4 + 3] = 0; }
    for (const c of b.cells) on[c] = 0;
    dropped++;
  }
  // faint pixels with nothing solid nearby
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4 + 3; if (!d[i]) continue;
    const cx = (x / S) | 0, cy = (y / S) | 0; let near = false;
    for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) { const qx = cx + ox, qy = cy + oy; if (qx >= 0 && qy >= 0 && qx < gw && qy < gh && on[qy * gw + qx]) { near = true; break; } }
    if (!near) { d[i] = 0; dropped++; }
  }
  return dropped;
}
for (const n of names) { const k = despeck(parts[n]); if (k) report[n].specks = k; }
for (const n of names) {
  if (DRAWN_NEW[n]) continue;
  await useMasterOf(n);
  const a = align(parts[n]);
  report[n].edgeDist = +a.base.toFixed(2);
  if (a.s < a.base - 0.05 && (a.dx || a.dy)) { parts[n] = shift(parts[n], a.dx, a.dy); report[n].shift = [a.dx, a.dy]; report[n].edgeDist = +a.s.toFixed(2); }
  if (report[n].edgeDist > 2.5) {
    const z = alignScale(parts[n]);
    if (z && Math.abs(z.s - 1) > 0.03 && z.v < Math.min(2.2, report[n].edgeDist * 0.7)) {
      parts[n] = scaleAbout(parts[n], z.s, z.cx, z.cy, z.dx, z.dy);
      report[n].rescaled = +z.s.toFixed(3); report[n].edgeDist = +z.v.toFixed(2);
      console.error(`  ${n}: redrawn at the wrong size, scaled by ${z.s.toFixed(3)} and moved ${z.dx},${z.dy}`);
    }
  }
  if (report[n].edgeDist > 2.5) report[n].warn = 'outline does not match the picture well';
}
// The model sometimes paints a patch of skin around a new mouth. Keep only the mouth itself: the largest
// blob of pixels clearly unlike the skin, plus a feathered margin; everything else goes transparent.
function skinColour() {
  const f = parts.face_base; if (!f) return null;
  const rs = [], gs = [], bs = [];
  for (let i = 0; i < f.length; i += 4 * 97) if (f[i + 3] > 250) { rs.push(f[i]); gs.push(f[i + 1]); bs.push(f[i + 2]); }
  const med = a => a.sort((x, y) => x - y)[a.length >> 1];
  return rs.length ? [med(rs), med(gs), med(bs)] : null;
}
function keepMouthOnly(d, skin) {
  const S = 4, gw = Math.ceil(W / S), gh = Math.ceil(H / S), core = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y += S) for (let x = 0; x < W; x += S) {
    const i = (y * W + x) * 4;
    if (d[i + 3] > 128 && Math.hypot(d[i] - skin[0], d[i + 1] - skin[1], d[i + 2] - skin[2]) > 55) core[(y / S) * gw + x / S] = 1;
  }
  // close small gaps (teeth between lip lines), then take the largest 8-connected blob on the coarse grid
  for (let pass = 0; pass < 3; pass++) {
    const c2 = core.slice();
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) { const p = y * gw + x; if (!core[p] && (core[p - 1] || core[p + 1] || core[p - gw] || core[p + gw])) c2[p] = 1; }
    core.set(c2);
  }
  const seen = new Uint8Array(gw * gh); let best = null;
  for (let s = 0; s < core.length; s++) {
    if (!core[s] || seen[s]) continue;
    const st = [s]; seen[s] = 1; let n = 0, x0 = gw, y0 = gh, x1 = 0, y1 = 0;
    while (st.length) {
      const p = st.pop(), px = p % gw, py = (p / gw) | 0; n++;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const qx = px + ox, qy = py + oy, q = qy * gw + qx; if (qx >= 0 && qy >= 0 && qx < gw && qy < gh && core[q] && !seen[q]) { seen[q] = 1; st.push(q); } }
    }
    if (!best || n > best.n) best = { n, x0: x0 * S, y0: y0 * S, x1: x1 * S + S, y1: y1 * S + S };
  }
  if (!best) return null;
  const mx = Math.max(10, (best.x1 - best.x0) * 0.18), my = Math.max(10, (best.y1 - best.y0) * 0.25);
  const cx = (best.x0 + best.x1) / 2, cy = (best.y0 + best.y1) / 2, rx = (best.x1 - best.x0) / 2 + mx, ry = (best.y1 - best.y0) / 2 + my;
  let removed = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; if (!d[i + 3]) continue;
    const r = Math.hypot((x - cx) / rx, (y - cy) / ry); // ellipse: 1 at the margin, feather 15% beyond
    const k = r <= 1 ? 1 : Math.max(0, 1 - (r - 1) / 0.15);
    if (k < 1) { const a = Math.round(d[i + 3] * k); if (a < d[i + 3]) removed++; d[i + 3] = a; }
  }
  return { removed, box: [best.x0, best.y0, best.x1 - best.x0, best.y1 - best.y0] };
}
const skin = skinColour();
for (const n of Object.keys(DRAWN_NEW)) {
  if (!n.startsWith('mouth') || !parts[n] || !skin) continue;
  const k = keepMouthOnly(parts[n], skin);
  if (k && k.removed > 50) report[n].trimmed = k.removed;
}
for (const [n, ref] of Object.entries(DRAWN_NEW)) {
  if (!parts[n] || !parts[ref]) continue;
  const b = bounds(parts[n]), r = bounds(parts[ref]);
  if (!b || !r) continue;
  // centre on the part it replaces; a mouth opens downward from the lip line
  const dx = Math.round(r.x + r.w / 2 - (b.x + b.w / 2));
  const dy = n.startsWith('mouth') ? Math.round(r.y + r.h * 0.4 - (b.y + b.h * 0.4)) : Math.round(r.y + r.h / 2 - (b.y + b.h / 2));
  parts[n] = shift(parts[n], dx, dy); report[n].placedOn = ref; report[n].shift = [dx, dy];
  report[n].sizeVsRef = +(b.w / r.w).toFixed(2);
  if (b.w / r.w > 2.6 || b.w / r.w < 0.25) report[n].warn = `size ${report[n].sizeVsRef}× the part it replaces; check it`;
}

// At rest the rig should be the picture itself. Where a part is the top layer and opaque, take the master's own
// pixels (the model repaints a little lighter, cooler or softer, and on a big canvas it shows); the rest of the
// part, hidden at rest and shown when things move, keeps the model's painting, first tone-matched to the master
// (gain and offset per channel) so the two meet without a seam. Each outfit is matched to its own master.
{
  const REST = ['wings', 'back_hair', 'body', 'front_hair', 'halo', 'eye_whites', 'irises', 'head_wings', 'third_eye'];
  const STACK = ['wings', 'back_hair', 'body', 'face_base', 'head_wings', 'eye_whites', 'irises', 'lashes', 'brows', 'mouth_X', 'front_hair', 'halo', 'third_eye'];
  const outfits = ['', ...new Set(names.filter(n => n.includes('@')).map(outfitOf))];
  const boxBlur = (a, r) => { const t = new Float32Array(W * H), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x < W; x++) { if (x + r < W) s += a[y * W + x + r]; if (x - r - 1 >= 0) s -= a[y * W + x - r - 1]; if (x >= 0) t[y * W + x] = s / (2 * r + 1); } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y < H; y++) { if (y + r < H) s += t[(y + r) * W + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * W + x]; if (y >= 0) o[y * W + x] = s / (2 * r + 1); } } return o; };
  for (const o of outfits) {
    const mf = o ? path.join(dir, `master@${o}.png`) : null;
    if (o && !fs.existsSync(mf)) continue;
    const Mo = o ? await load(mf) : M;
    // the master's background: the commonest border colour
    const cnt = new Map(); for (let x = 0; x < W; x += 3) for (const y of [0, H - 1]) { const i = (y * W + x) * 4, k = `${Mo[i] >> 3},${Mo[i + 1] >> 3},${Mo[i + 2] >> 3}`; cnt.set(k, (cnt.get(k) || 0) + 1); }
    const bg = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(v => v * 8 + 4);
    const dbg = (B, i) => Math.hypot(B[i] - bg[0], B[i + 1] - bg[1], B[i + 2] - bg[2]);
    const stack = STACK.map(sl => (o && parts[`${sl}@${o}`]) ? `${sl}@${o}` : parts[sl] ? sl : null);
    const top = new Int8Array(W * H).fill(-1);
    stack.forEach((n, k) => { if (!n) return; const d = parts[n]; for (let p = 0; p < W * H; p++) if (d[p * 4 + 3] > 24) top[p] = k; });
    for (const [k, n] of stack.entries()) {
      if (!n || !REST.includes(n.split('@')[0]) || outfitOf(n) !== o) continue;
      const d = parts[n];
      let m = new Float32Array(W * H), c = 0;
      for (let p = 0; p < W * H; p++) {
        const i = p * 4;
        if (top[p] !== k || d[i + 3] <= 230) continue;
        if (dbg(Mo, i) < 18 && dbg(d, i) > 40) continue; // the master shows background here: the part's outline is off, keep it
        m[p] = 1; c++;
      }
      if (c < 200) continue;
      // stay a couple of pixels inside the visible region, where the outlines may disagree
      for (let r = 0; r < 2; r++) { const m2 = m.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (m[p] && (!m[p - 1] || !m[p + 1] || !m[p - W] || !m[p + W])) m2[p] = 0; } m = m2; }
      // tone: one offset per channel, the median difference over visible pixels that show the same thing in both
      // (where the outlines disagree, an orange hair tip lands on a white strand: those are left out)
      const fit = [0, 1, 2].map(ch => {
        const v = []; for (let p = 0; p < W * H; p += 5) if (m[p]) { const i = p * 4, lp = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, lm = Mo[i] * 0.3 + Mo[i + 1] * 0.59 + Mo[i + 2] * 0.11; if (Math.abs(lp - lm) < 30) v.push(Mo[i + ch] - d[i + ch]); }
        if (v.length < 500 || /hair/.test(n)) return [1, 0]; // hair is lit from one side: what shows at rest is often its shadow, not its tint
        v.sort((x, y) => x - y); return [1, Math.max(-25, Math.min(25, v[v.length >> 1]))];
      });
      const w = boxBlur(boxBlur(m, 3), 3);
      for (let p = 0; p < W * H; p++) {
        const i = p * 4; if (!d[i + 3]) continue;
        for (let ch = 0; ch < 3; ch++) { const t = Math.max(0, Math.min(255, fit[ch][0] * d[i + ch] + fit[ch][1])); const k2 = m[p] ? w[p] : 0; d[i + ch] = Math.round(t * (1 - k2) + Mo[i + ch] * k2); }
      }
      report[n].rest = { fromPicture: +(c / Math.max(1, [...Array(1)].length) / (W * H)).toFixed(4), tone: fit.map(([g, b]) => [+g.toFixed(2), Math.round(b)]) };
    }
  }
}

// duplicates and empties
const hashes = {};
for (const n of names) {
  const b = bounds(parts[n]); report[n].coverage = b ? +(b.n / (W * H)).toFixed(4) : 0;
  if (!b) report[n].problem = 'empty';
  const h = crypto.createHash('md5').update(parts[n]).digest('hex');
  if (hashes[h]) report[n].problem = `duplicate of ${hashes[h]}`; else hashes[h] = n;
  await sharp(parts[n], { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(dir, 'parts', n + '.png'));
}

// recompose with open eyes and closed mouth, compare with the master where the rig draws
const ORDER = ['wings', 'back_hair', 'body', 'face_base', 'head_wings', 'eye_whites', 'irises', 'lashes', 'brows', 'mouth_X', 'front_hair', 'halo', 'third_eye'];
const comp = Buffer.alloc(W * H * 4);
for (const n of ORDER) {
  const d = parts[n]; if (!d) continue;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255; if (!a) continue;
    for (let c = 0; c < 3; c++) comp[i + c] = Math.round(d[i + c] * a + comp[i + c] * (1 - a));
    comp[i + 3] = Math.max(comp[i + 3], d[i + 3]);
  }
}
let sum = 0, cnt = 0, bad = 0;
const diff = Buffer.alloc(W * H * 4);
for (let i = 0; i < comp.length; i += 4) {
  if (comp[i + 3] < 128) { diff[i + 3] = 255; continue; }
  const e = (Math.abs(comp[i] - M[i]) + Math.abs(comp[i + 1] - M[i + 1]) + Math.abs(comp[i + 2] - M[i + 2])) / 3;
  sum += e; cnt++; if (e > 40) bad++;
  diff[i] = Math.min(255, e * 4); diff[i + 1] = Math.min(255, e * 1.5); diff[i + 2] = 40; diff[i + 3] = 255;
}
const qa = { canvas: [W, H], meanAbsError: +(sum / Math.max(1, cnt)).toFixed(2), badPixelRatio: +(bad / Math.max(1, cnt)).toFixed(4), parts: report };
qa.pass = qa.meanAbsError < 14 && qa.badPixelRatio < 0.06 && !Object.values(report).some(r => r.problem);
fs.writeFileSync(path.join(dir, 'qa.json'), JSON.stringify(qa, null, 1));
const th = Math.round(H / 3), tw = Math.round(W / 3);
const tile = async buf => sharp(buf, { raw: { width: W, height: H, channels: 4 } }).resize(tw, th).flatten({ background: '#ffffff' }).png().toBuffer();
await sharp({ create: { width: tw * 3, height: th, channels: 3, background: '#ffffff' } })
  .composite([{ input: await sharp(M, { raw: { width: W, height: H, channels: 4 } }).resize(tw, th).png().toBuffer(), left: 0, top: 0 }, { input: await tile(comp), left: tw, top: 0 }, { input: await tile(diff), left: tw * 2, top: 0 }])
  .png().toFile(path.join(dir, 'qa.png'));
console.log(JSON.stringify({ pass: qa.pass, meanAbsError: qa.meanAbsError, badPixelRatio: qa.badPixelRatio, problems: Object.entries(report).filter(([, r]) => r.problem).map(([n, r]) => `${n}: ${r.problem}`) }));

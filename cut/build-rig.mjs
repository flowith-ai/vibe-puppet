// Build a puppet.json from a folder of full-canvas, pixel-aligned part PNGs.
// Usage: node cut/build-rig.mjs <puppetDir> [--fade-edges] [--webp]   (expects <puppetDir>/parts/*.png, all the same size)
// Parts are trimmed to their alpha bounds; pivots (neck, head, waist, eyes) are derived from part bounds.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { mouthCorners } from './mouth-corners.mjs';
import { facesFromPicture, lockRest } from './lock.mjs';
import { wingRoot, wingPairs, firePart } from './wings.mjs';
import { pushPull } from '../site/ldi.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: build-rig.mjs <puppetDir>'); process.exit(1); }
const partsDir = path.join(dir, 'parts');
const outDir = path.join(dir, 'rig');
fs.mkdirSync(outDir, { recursive: true });

// Draw order and roles. A part file may be "brows" (both sides) or "brow_l"/"brow_r".
const ORDER = [
  ['wings', 'wings'], ['back_hair', 'hair'], ['body', 'body'], ['face_base', 'face'], ['head_wing', 'headWing'],
  ['eye_white', 'eyeWhite'], ['iris', 'iris'], ['lash', 'lash'], ['eyes_closed', 'eyesClosed'], ['eyes_happy', 'eyesHappy'],
  ['brow', 'brow'], ['mouth', 'mouth'], ['front_hair', 'hair'], ['halo', 'halo'], ['accessory', 'accessory'],
  // placed by build-rig itself (the indices above are what layers.json's z refers to)
  ['wing_eye', 'wingEye'], ['third_eye_shut', 'thirdEyeShut'], ['third_eye', 'thirdEye'],
];
const SPLIT = { eye_whites: 'eye_white', irises: 'iris', lashes: 'lash', lashes_lower: 'lash_lo', brows: 'brow', eyes_closed: 'eyes_closed', eyes_happy: 'eyes_happy' };

async function alphaBounds(buf, w, h, x0 = 0, x1 = w) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) {
    if (buf[(y * w + x) * 4 + 3] > 8) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

const files = fs.readdirSync(partsDir).filter(f => f.endsWith('.png'));
let W = 0, H = 0;
const raw = {};
for (const f of files) {
  const { data, info } = await sharp(path.join(partsDir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (!W) { W = info.width; H = info.height; }
  if (info.width !== W || info.height !== H) throw new Error(`${f} is ${info.width}x${info.height}, expected ${W}x${H}: parts must be full-canvas and aligned`);
  raw[f.replace(/\.png$/, '')] = data;
}

// face center decides left/right splits
const faceB = raw.face_base ? await alphaBounds(raw.face_base, W, H) : { x: W * 0.3, y: H * 0.2, w: W * 0.4, h: H * 0.3 };
const midX = Math.round(faceB.x + faceB.w / 2);

// The model paints the whole skull on face_base. Hidden under the hair at rest, it peeks out above the hair
// once the head turns (face and hair move by different amounts), so fade the face out above the forehead.
if (raw.face_base && raw.brows) {
  const bb = await alphaBounds(raw.brows, W, H);
  if (bb) {
    const cut = bb.y - 0.25 * faceB.w, fe = 0.06 * faceB.w;
    const f = raw.face_base = Buffer.from(raw.face_base);
    // ...except skin the picture itself shows (a high forehead seen through parted bangs): keep that
    const mp = path.join(dir, 'master.png'), fh = raw.front_hair;
    let keep = null;
    if (fs.existsSync(mp) && fh) {
      const { data: m, info } = await sharp(mp).ensureAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
      keep = new Uint8Array(W * H);
      for (let y = 0; y < Math.min(H, cut + fe); y++) for (let x = 0; x < W; x++) {
        const p = y * W + x, i = p * 4;
        if (f[i + 3] > 200 && fh[i + 3] < 60 && Math.abs(m[i] - f[i]) + Math.abs(m[i + 1] - f[i + 1]) + Math.abs(m[i + 2] - f[i + 2]) < 70) keep[p] = 1;
      }
      // only skin connected to the face below the fade (amber highlights in the hair can match skin colour)
      const y0 = Math.min(H - 1, Math.floor(cut + fe)), conn = new Uint8Array(W * H), st = [];
      for (let x = 0; x < W; x++) { const p = y0 * W + x; if (f[p * 4 + 3] > 200 && fh[p * 4 + 3] < 60) { conn[p] = 1; st.push(p); } }
      while (st.length) { const p = st.pop(), x = p % W, y = (p / W) | 0; for (const q of [p - 1, p + 1, p - W]) { if (q < 0 || conn[q] || (q % W) !== x + (q - p === 1 ? 1 : q - p === -1 ? -1 : 0)) continue; if (keep[q]) { conn[q] = 1; st.push(q); } } void y; }
      for (let p = 0; p < W * H; p++) keep[p] = keep[p] && conn[p] ? 1 : 0;
      // grow well under the hair so the kept skin meets the hair edge without a seam, and a fringe lifting on a
      // nod shows more forehead, not the back hair
      for (let r = 0; r < 26; r++) { const k2 = keep.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (!keep[p] && (keep[p - 1] || keep[p + 1] || keep[p - W] || keep[p + W])) k2[p] = 1; } keep = k2; }
      void info;
    }
    // a soft edge on the kept skin: a hard one shows as a jagged rim when the hair moves off it
    let soft = null;
    if (keep) { soft = new Float32Array(W * H); const y1 = Math.min(H, Math.ceil(cut + fe) + 8); for (let y = 0; y < y1; y++) for (let x = 0; x < W; x++) soft[y * W + x] = keep[y * W + x]; for (let pass = 0; pass < 2; pass++) { const t = soft.slice(); for (let y = 3; y < y1 - 3; y++) for (let x = 3; x < W - 3; x++) { let a = 0; for (let d = -3; d <= 3; d++) a += t[y * W + x + d]; soft[y * W + x] = a / 7; } const t2 = soft.slice(); for (let y = 3; y < y1 - 3; y++) for (let x = 3; x < W - 3; x++) { let a = 0; for (let d = -3; d <= 3; d++) a += t2[(y + d) * W + x]; soft[y * W + x] = a / 7; } } }
    for (let y = 0; y < Math.min(H, cut + fe); y++) { const k = Math.max(0, Math.min(1, (y - cut) / fe)); if (k >= 1) continue; for (let x = 0; x < W; x++) { const kk = soft ? Math.max(k, soft[y * W + x]) : k; const i = (y * W + x) * 4 + 3; f[i] = Math.round(f[i] * kk); } }
  }
}

// Where the bare face shows at rest (not under hair, eyes, brows or mouth), use the picture's own pixels: the
// model repaints the face flatter and lighter, and drops details (a beauty mark, blush, the key light). The painted
// face stays only where something covers it at rest, which is where a blink, a turn or an open mouth reveals it.
if (raw.face_base && fs.existsSync(path.join(dir, 'master.png'))) {
  const { data: m } = await sharp(path.join(dir, 'master.png')).ensureAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const f = raw.face_base = Buffer.from(raw.face_base);
  const cover = new Uint8Array(W * H);
  for (const [n0, d] of Object.entries(raw)) {
    if (n0.includes('@')) continue; // another outfit's part: not there at rest
    const n = n0;
    if (n === 'face_base' || n === 'body' || n === 'back_hair' || n === 'wings' || n === 'eyes_closed' || n === 'eyes_happy' || (n.startsWith('mouth_') && n !== 'mouth_X')) continue;
    for (let p = 0; p < W * H; p++) if (d[p * 4 + 3] > 24) cover[p] = 1;
  }
  // grow the covered areas a little, and keep off the face's own outline
  const grow = (a, r) => { for (let k = 0; k < r; k++) { const b = a.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (!a[p] && (a[p - 1] || a[p + 1] || a[p - W] || a[p + W])) b[p] = 1; } a = b; } return a; };
  let blocked = cover;
  const edge = new Uint8Array(W * H); for (let p = 0; p < W * H; p++) if (f[p * 4 + 3] < 230) edge[p] = 1;
  blocked = grow(blocked, 5); const eg = grow(edge, 6); for (let p = 0; p < W * H; p++) if (eg[p]) blocked[p] = 1;
  // feather: blur the 0/1 mask with a box filter twice
  let w = new Float32Array(W * H); for (let p = 0; p < W * H; p++) w[p] = blocked[p] ? 0 : 1;
  const box = (a, r) => { const o = new Float32Array(W * H), t = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x < W; x++) { if (x + r < W) s += a[y * W + x + r]; if (x - r - 1 >= 0) s -= a[y * W + x - r - 1]; if (x >= 0) t[y * W + x] = s / (2 * r + 1); } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y < H; y++) { if (y + r < H) s += t[(y + r) * W + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * W + x]; if (y >= 0) o[y * W + x] = s / (2 * r + 1); } } return o; };
  w = box(box(w, 4), 4);
  let n = 0;
  for (let p = 0; p < W * H; p++) { const k = blocked[p] ? 0 : w[p]; if (k <= 0.001 || f[p * 4 + 3] < 230) continue; for (let c = 0; c < 3; c++) f[p * 4 + c] = Math.round(f[p * 4 + c] * (1 - k) + m[p * 4 + c] * k); n++; }
  console.error(`  face: ${(n / Math.max(1, [...Array(W * H).keys()].filter(p => f[p * 4 + 3] > 230).length) * 100).toFixed(0)}% of the visible face taken from the picture`);
}

// --lock: the eyes, brows and lips cut from the picture itself, then every pixel that shows at rest made the
// picture's (cut/lock.mjs). Without it the parts are the model's drawings, which differ from the picture.
const LOCK = process.argv.includes('--lock');
const layersPath = path.join(dir, 'layers.json');
const LAYERS = fs.existsSync(layersPath) ? JSON.parse(fs.readFileSync(layersPath, 'utf8')) : {}, Z = LAYERS.z || {};
const wingsDrawn = raw.wings && Buffer.from(raw.wings);   // before --lock grows them: their gaps tell the pairs apart
if (LOCK && fs.existsSync(path.join(dir, 'master.png'))) {
  const { data: m } = await sharp(path.join(dir, 'master.png')).ensureAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const faces = facesFromPicture(raw, m, W, H, midX);
  const restShown = n => !n.includes('@') && n !== 'eyes_closed' && n !== 'eyes_happy' && !(n.startsWith('mouth_') && n !== 'mouth_X');
  // the same stack as the rig's below (a third eye sits just over the brows, under the front hair): locked in any
  // other order, the still is the picture only for the lock, and a strand of the model's hair stays on the forehead
  const zOf = n => Z[n] ?? (n === 'third_eye' ? (Z.brow ?? roleOf('brow').z) + 0.5 : roleOf(n).z + (n === 'irises' ? 0.1 : 0));
  const order = Object.keys(raw).filter(restShown).sort((a, b) => zOf(a) - zOf(b));
  console.error(`  rest order: ${order.join(' < ')}`);
  lockRest(raw, m, W, H, order, { fixed: faces ? ['eye_whites', 'irises', 'lashes', 'lashes_lower', 'brows', 'mouth_X'] : [], ...(LAYERS.crown ? { float: [] } : {}), solid: !!LAYERS.solid });
} else if (raw.eye_whites && raw.irises) {
  // The iris is clipped by its eye white so it can look around without leaving the eye. Models paint the white
  // smaller than the iris (the lashes hide the overlap), which would crop the iris; grow the white to cover it.
  const w = raw.eye_whites = Buffer.from(raw.eye_whites), ir = raw.irises;
  const rs = [], gs = [], bs = [];
  for (let i = 0; i < w.length; i += 4) if (w[i + 3] > 250 && ir[i + 3] < 10) { rs.push(w[i]); gs.push(w[i + 1]); bs.push(w[i + 2]); }
  const med = a => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 245;
  const sc = [med(rs), med(gs), med(bs)];
  for (let i = 0; i < w.length; i += 4) {
    if (ir[i + 3] <= w[i + 3]) continue;
    const a0 = w[i + 3] / 255, a1 = ir[i + 3] / 255;
    for (let c = 0; c < 3; c++) w[i + c] = Math.round((w[i + c] * a0 + sc[c] * (a1 - a0)) / a1);
    w[i + 3] = ir[i + 3];
  }
}

// eyes drawn on the wings, shut (cut/wing-eyes.mjs): one part each, over the wings, opened one after another
const wingEyes = [];
if (raw.wings && fs.existsSync(path.join(dir, 'wing-eyes.png'))) {
  const { data: E } = await sharp(path.join(dir, 'wing-eyes.png')).ensureAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const { eyes } = JSON.parse(fs.readFileSync(path.join(dir, 'wing-eyes.json'), 'utf8'));
  for (const [k, e] of eyes.entries()) {
    const b = Buffer.alloc(W * H * 4);
    for (let y = Math.max(0, e.y - e.ry * 1.2 | 0); y < Math.min(H, e.y + e.ry * 1.2); y++) for (let x = Math.max(0, e.x - e.rx * 1.2 | 0); x < Math.min(W, e.x + e.rx * 1.2); x++) { const i = (y * W + x) * 4; E.copy(b, i, i, i + 4); }
    raw[`wing_eye_${k}`] = b; wingEyes.push({ id: `wing_eye_${k}`, ...e });
  }
}
// several wings from one root (layers.json "wingPairs": true): a part per pair, each beating a little after the one above
let wingInfo = null;
if (raw.wings && LAYERS.wingPairs) {
  const root = LAYERS.wingRoot || wingRoot(wingsDrawn, W, H), r = wingPairs(raw.wings, W, H, root, { drawn: wingsDrawn });
  if (r.pairs.length > 1) { delete raw.wings; r.pairs.forEach((b, k) => { raw[`wings_${k}`] = b; }); }
  wingInfo = { root, half: r.half, pairOf: r.pairOf };
}
// layers.json "wingPin": 250: the wings hold still under the figure (hair in flames over them, in a dense picture)
// and beat only out beyond it: how much each place turns, by its distance from the figure, on a coarse grid
let wingPin = null;
if (wingInfo && LAYERS.wingPin) {
  const occ = new Uint8Array(W * H);
  for (const [n, d] of Object.entries(raw)) { if (/^wing/.test(n) || n.startsWith('mouth_') && n !== 'mouth_X' || /eyes_(closed|happy)/.test(n)) continue; for (let p = 0; p < W * H; p++) if (d[p * 4 + 3] > 128) occ[p] = 1; }
  const G = 32, gw = Math.ceil(W / G), gh = Math.ceil(H / G), D = LAYERS.wingPin;
  const pts = []; for (let y = 8; y < H - 8; y += 8) for (let x = 8; x < W - 8; x += 8) if (occ[y * W + x] && (!occ[y * W + x - 8] || !occ[y * W + x + 8] || !occ[(y - 8) * W + x] || !occ[(y + 8) * W + x])) pts.push([x, y]);
  const cells = [];
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = Math.min(W - 1, gx * G + G / 2), y = Math.min(H - 1, gy * G + G / 2);
    if (occ[y * W + x]) { cells.push(0); continue; }
    let d = 1e9; for (const [px, py] of pts) { const e = Math.abs(px - x) + Math.abs(py - y); if (e < d * 1.42) d = Math.min(d, Math.hypot(px - x, py - y)); }
    const t = Math.min(1, d / D); cells.push(+(t * t * (3 - 2 * t)).toFixed(2));
  }
  wingPin = { grid: G, w: gw, h: gh, v: cells };
  console.error(`  wings pinned under the figure, free ${D} px beyond it`);
}

// a part's fire (layers.json "glow": { "back_hair": 0.35 }): drawn again over it, added, flickering; the same box as
// the part it burns on, so it bends and sways exactly as that part does
const glowOf = {};
for (const [n, a] of Object.entries(LAYERS.glow || {})) {
  if (!raw[n]) continue;
  const f = firePart(raw[n], W, H); if (!f) continue;
  // not on the face: a lower part showing through it (around a third eye) would flicker as a patch on her skin
  const fb = raw.face_base ? await alphaBounds(raw.face_base, W, H) : null;
  if (fb) { const m = 24; for (let y = Math.max(0, fb.y - m); y < Math.min(H, fb.y + fb.h + m); y++) for (let x = Math.max(0, fb.x - m); x < Math.min(W, fb.x + fb.w + m); x++) f[(y * W + x) * 4 + 3] = 0; }
  const bb = await alphaBounds(raw[n], W, H);
  for (const [x, y] of [[bb.x, bb.y], [bb.x + bb.w - 1, bb.y], [bb.x, bb.y + bb.h - 1], [bb.x + bb.w - 1, bb.y + bb.h - 1]]) { const i = (y * W + x) * 4; f[i] = f[i + 1] = f[i + 2] = 0; f[i + 3] = Math.max(f[i + 3], 9); }
  raw[`${n}_glow`] = f; glowOf[`${n}_glow`] = { parent: n, alpha: a };
}

// an eye in the forehead, shut (P.thirdEye 0): the forehead under it, filled in from the skin around it, with a thin
// gold line down the middle where it opens. Under the eye, and gone by the time it is open, so the rest is the picture
if (raw.third_eye && fs.existsSync(path.join(dir, 'master.png'))) {
  const { data: m } = await sharp(path.join(dir, 'master.png')).ensureAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const e = raw.third_eye, b = await alphaBounds(e, W, H), pad = 24;
  const x0 = Math.max(0, b.x - pad), y0 = Math.max(0, b.y - pad), x1 = Math.min(W - 1, b.x + b.w + pad), y1 = Math.min(H - 1, b.y + b.h + pad), w = x1 - x0 + 1, h = y1 - y0 + 1;
  const V = new Float32Array(w * h * 3), cf = new Float32Array(w * h), on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * W + x0 + x) * 4, j = y * w + x; if (e[i + 3] > 24) on[j] = 1; }
  // grown a little, so the glow's faint edge goes too
  const near = on.slice(); for (let r = 0; r < 4; r++) { const nb = near.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const j = y * w + x; if (!near[j] && (near[j - 1] || near[j + 1] || near[j - w] || near[j + w])) nb[j] = 1; } near.set(nb); }
  for (let j = 0; j < w * h; j++) if (!near[j]) { const i = ((y0 + ((j / w) | 0)) * W + x0 + (j % w)) * 4; cf[j] = 1; for (let c = 0; c < 3; c++) V[j * 3 + c] = m[i + c]; }
  pushPull(V, cf, w, h, 3);
  let cx = 0, cn = 0, ly0 = h, ly1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * W + x0 + x) * 4; if (e[i + 3] > 230) { cx += x; cn++; ly0 = Math.min(ly0, y); ly1 = Math.max(ly1, y); } }
  cx = cn ? cx / cn : w / 2;
  const lc = (ly0 + ly1) / 2, half = Math.max(8, (ly1 - ly0) * 0.36), gold = [236, 186, 92];
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x; if (!near[j] && !(x > 0 && near[j - 1]) && !(x < w - 1 && near[j + 1])) continue;
    const i = ((y0 + y) * W + x0 + x) * 4, col = [V[j * 3], V[j * 3 + 1], V[j * 3 + 2]];
    // the line: tapered at its ends, a soft glow around a fine core
    const v = Math.abs(y - lc) / half, taper = v >= 1 ? 0 : Math.sqrt(1 - v * v), d = Math.abs(x - cx);
    const core = taper * Math.max(0, Math.min(1, 1.6 * taper + 0.4 - d)), glow = 0.35 * taper * Math.exp(-d * d / 18);
    const a = Math.min(1, core + glow);
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(col[c] * (1 - a) + gold[c] * a);
    out[i + 3] = near[j] ? 255 : 128;
  }
  raw.third_eye_shut = out;
}

// a brow never covers the eye's opening: pixels there that the lock gave the brow (the iris's own colour, at rest the
// picture all the same) would stay when the eye shuts. The white and the iris under it hold them
if (raw.brows && raw.eye_whites) {
  const b = raw.brows = Buffer.from(raw.brows); let n = 0;
  for (let p = 0; p < W * H; p++) if (b[p * 4 + 3] && (raw.eye_whites[p * 4 + 3] > 30 || raw.irises?.[p * 4 + 3] > 30)) { b[p * 4 + 3] = 0; n++; }
  if (n) console.error(`  brows: ${n} px over the eyes' opening left to the eyes`);
}
// closed and happy eyes are drawn new by the model, which leaves a catchlight's white speck in a shut eye: small
// bright specks inside them are filled from the colours around them
for (const n of ['eyes_closed', 'eyes_happy']) {
  if (!raw[n]) continue;
  const d = raw[n] = Buffer.from(raw[n]);
  const bright = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) { const i = p * 4; if (d[i + 3] > 128 && Math.min(d[i], d[i + 1], d[i + 2]) > 175 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 45) bright[p] = 1; }
  const seen = new Uint8Array(W * H); let fixed = 0;
  for (let s0 = 0; s0 < W * H; s0++) {
    if (!bright[s0] || seen[s0]) continue;
    const c = [s0]; seen[s0] = 1;
    for (let t = 0; t < c.length && c.length <= 80; t++) { const p = c[t], x = p % W; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W, p - W - 1, p - W + 1, p + W - 1, p + W + 1]) if (q >= 0 && q < W * H && bright[q] && !seen[q]) { seen[q] = 1; c.push(q); } }
    if (c.length > 80) continue;
    const set = new Set(c), ring = [0, 0, 0]; let rn = 0;
    for (const p of c) for (const q of [p - 2, p + 2, p - 2 * W, p + 2 * W]) if (q >= 0 && q < W * H && !set.has(q) && !bright[q] && d[q * 4 + 3] > 128) { for (let k = 0; k < 3; k++) ring[k] += d[q * 4 + k]; rn++; }
    if (rn < 3) continue;
    for (const p of c) for (let k = 0; k < 3; k++) d[p * 4 + k] = Math.round(ring[k] / rn);
    fixed += c.length;
  }
  if (fixed) console.error(`  ${n}: ${fixed} px of white specks filled`);
}

// --fade-edges: a part the canvas cuts off (huge wings, a crown above the frame, legs below it) fades out over the last
// few percent before the edge it touches, so a camera move or a wing beat never shows a straight cut
const FADE = process.argv.includes('--fade-edges') ? 0.045 : 0;
// --webp: the rig's pictures as WebP (a 4K rig is ~6× smaller; the browser and sharp read both)
const WEBP = process.argv.includes('--webp'), EXT = WEBP ? 'webp' : 'png';
async function fadeEdges(data) {
  const b = await alphaBounds(data, W, H); if (!b) return data;
  const F = Math.round(FADE * Math.min(W, H)), L = b.x <= 2, R = b.x + b.w >= W - 2, T = b.y <= 2, B = b.y + b.h >= H - 2;
  if (!(L || R || T || B)) return data;
  const d = Buffer.from(data), ss = v => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let k = 1; if (L) k *= ss(x / F); if (R) k *= ss((W - 1 - x) / F); if (T) k *= ss(y / F); if (B) k *= ss((H - 1 - y) / F);
    if (k < 1) { const i = (y * W + x) * 4 + 3; d[i] = Math.round(d[i] * k); }
  }
  return d;
}
const parts = [];
async function emit(id, data, x0 = 0, x1 = W) {
  if (FADE) data = await fadeEdges(data);
  const b = await alphaBounds(data, W, H, x0, x1);
  if (!b) return null;
  const pad = 2;
  const bx = Math.max(0, b.x - pad), by = Math.max(0, b.y - pad);
  const bw = Math.min(W - bx, b.w + pad * 2), bh = Math.min(H - by, b.h + pad * 2);
  // zero out pixels outside [x0,x1) for split parts, then extract
  let src = data;
  if (x0 !== 0 || x1 !== W) {
    src = Buffer.from(data);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < x0 || x >= x1) src[(y * W + x) * 4 + 3] = 0;
  }
  const img = sharp(src, { raw: { width: W, height: H, channels: 4 } }).extract({ left: bx, top: by, width: bw, height: bh });
  for (const e of ['png', 'webp']) fs.rmSync(path.join(outDir, `${id}.${e}`), { force: true });
  await (WEBP ? img.webp({ quality: 92, alphaQuality: 100, effort: 5 }) : img.png()).toFile(path.join(outDir, `${id}.${EXT}`));
  return { x: bx, y: by, w: bw, h: bh };
}

// a drawn-new part that fit.mjs flagged (e.g. a mouth twice the size of the face's own) is left out;
// the runtime falls back to the nearest shape that exists
const qaPath = path.join(dir, 'qa.json');
const qaParts = fs.existsSync(qaPath) ? JSON.parse(fs.readFileSync(qaPath, 'utf8')).parts || {} : {};
for (const [n, r] of Object.entries(qaParts)) if (r.warn && n.startsWith('mouth_') && n !== 'mouth_X' && raw[n]) { console.error(`  leaving out ${n}: ${r.warn}`); delete raw[n]; }
for (const [name, data] of Object.entries(raw)) {
  const base = SPLIT[name];
  if (base) {
    const l = await emit(`${base}_l`, data, 0, midX); if (l) parts.push({ id: `${base}_l`, ...l });
    const r = await emit(`${base}_r`, data, midX, W); if (r) parts.push({ id: `${base}_r`, ...r });
  } else {
    const b = await emit(name, data); if (b) parts.push({ id: name, ...b });
  }
}

function roleOf(id) {
  for (const [prefix, role] of ORDER) if (id === prefix || id.startsWith(prefix + '_') || id.startsWith(prefix)) return { role, z: ORDER.findIndex(o => o[0] === prefix) };
  return { role: 'accessory', z: ORDER.length };
}
// layers.json { "z": { "wings": 1.5 } } (read above): a character whose parts stack differently from the default
// (wings draped over the back hair like a shawl) says where; z is the default order's index, fractions go between
// outfits: a part cut from the same picture in other clothes is "<slot>@<outfit>" (body@wax); the part it replaces
// belongs to the outfit "base", and the runtime shows one outfit at a time (P.outfit)
const alt = new Set(parts.filter(p => p.id.includes('@')).map(p => p.id.split('@')[0]));
for (const p of parts) {
  const [slot, outfit] = p.id.split('@');
  if (outfit) Object.assign(p, { slot, outfit }); else if (alt.has(p.id)) Object.assign(p, { slot: p.id, outfit: 'base' });
}
for (const p of parts) {
  const { role, z } = roleOf(p.id);
  const sid = p.slot || p.id;
  p.role = role; p.z = z;
  p.src = `rig/${p.id}.${EXT}`;
  p.group = role === 'body' || role === 'wings' || role === 'wingEye' ? 'body' : 'head';
  if (Z[p.id] !== undefined) p.z = Z[p.id];
  const zOfRole = n => Z[n] ?? ORDER.findIndex(o => o[0] === n);
  if (/^wings_\d+$/.test(p.id)) { p.pair = Number(p.id.slice(6)); p.z = zOfRole('wings'); }
  if (role === 'wingEye') {
    const e = wingEyes.find(q => q.id === p.id);
    p.z = zOfRole('wings') + 0.05; p.pair = wingInfo ? wingInfo.pairOf(e.x, e.y) : 0;
  }
  if (role === 'thirdEye') p.z = zOfRole('brow') + 0.5;
  if (role === 'thirdEyeShut') p.z = zOfRole('brow') + 0.45;
  if (glowOf[p.id]) { const g = glowOf[p.id], par = parts.find(q => q.id === g.parent); p.glow = { alpha: g.alpha }; p.parent = g.parent; Object.assign(p, { role: roleOf(g.parent).role, z: (Z[g.parent] ?? roleOf(g.parent).z) + 0.01, group: par?.group || p.group }); }
  if (p.id.startsWith('mouth_')) p.viseme = p.id.slice(6);
  // eyes cut from the picture have their lash lines split: the upper lid comes down to blink, the lower one stays
  if (role === 'lash' && raw.lashes_lower) p.eyelid = p.id.startsWith('lash_lo') ? 'lower' : 'upper';
  if (/_l$/.test(p.id)) p.side = 'l'; if (/_r$/.test(p.id)) p.side = 'r';
  // depth: how much a part moves when the head turns (outline 0, features forward, back hair backward)
  p.depth = { hair: sid === 'back_hair' ? -0.1 : 0.3, face: 0, eyeWhite: 0.3, iris: 0.34, lash: 0.32, eyesClosed: 0.32, eyesHappy: 0.32, brow: 0.36, mouth: 0.28, accessory: 0.2, body: 0, wings: 0, halo: -0.05, headWing: 0.05, thirdEye: 0.3, thirdEyeShut: 0.3, wingEye: 0 }[role] ?? 0;
  // cut from the picture, the features are painted into the face's make-up: they turn exactly with the face's middle
  if (LOCK && ['lash', 'eyeWhite', 'eyesClosed', 'eyesHappy', 'brow', 'mouth'].includes(role)) p.depth = 0.3;
  // and the outline turns at depth 0 (the face's depth field falls off to it): what meets the outline in the picture
  // turns with it — the back hair at the silhouette, a halo where it crosses the hair at the sides, the wings at the
  // ears. At their own depths (back hair -0.1, halo -0.05, wings 0.05) a turn slid them off it and opened seams: a
  // sliver of the back hair's outline across the halo's rails, the wing off the ear's tip
  if (LOCK && (role === 'halo' || role === 'headWing' || (role === 'hair' && sid === 'back_hair'))) p.depth = 0;
  const hid = p.parent || sid;
  // layers.json "stillHair": true: the hair holds its shape (no spring, no wind): in a dense picture its layers only meet
  if (p.role === 'hair' && !LAYERS.stillHair) p.physics = { pin: hid === 'back_hair' ? 0.3 : 0.22, stiffness: hid === 'back_hair' ? 7 : 10, damping: 0.86, wind: hid === 'back_hair' ? 5 : 3.5 };
  if (p.parent) p.depth = parts.find(q => q.id === p.parent)?.depth ?? p.depth;
  // layers.json "crown": true: the halo is a crown worn on the head (with flames that meet the hair's): it does not
  // float, and it turns as the hair at its height does
  if (LAYERS.crown && p.role === 'halo') { p.still = true; p.depth = 0.3; }
}
// what a floating part shows over the parts above it in the picture (cut/lock.mjs: a halo's rail across the hair)
// is drawn above them all, and moves with that part
{ const top = Math.max(...parts.map(p => p.z)); for (const p of parts) if (p.id.endsWith('_over')) p.z = top + 0.5; }
parts.sort((a, b) => a.z - b.z);
// how far an upper lid comes down: most of the height of its eye's opening
for (const p of parts) if (p.eyelid === 'upper') { const wh = parts.find(q => q.id === `eye_white_${p.side}`); if (wh) p.drop = Math.round(wh.h * 0.8); }

// choose the one open mouth the runtime stretches for lip-sync: a real open mouth (dark inside), about as wide as
// the closed one, without a patch of skin around it and not a teeth-bared grin
const mouthX = parts.find(p => p.id === 'mouth_X');
let mouthChoice = null;
if (mouthX) {
  const skin = raw.face_base ? (() => { const d = raw.face_base; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 250) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return n ? [r / n, g / n, b / n] : null; })() : null;
  const scores = [];
  for (const p of parts.filter(q => q.viseme && q.viseme !== 'X')) {
    const { data } = await sharp(path.join(outDir, `${p.id}.${EXT}`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let n = 0, white = 0, dark = 0, skinN = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue; n++;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx > 225 && mx - mn < 30) white++;
      if (mx < 150) dark++;
      if (skin && Math.abs(r - skin[0]) + Math.abs(g - skin[1]) + Math.abs(b - skin[2]) < 40) skinN++;
    }
    const f = { white: white / n, dark: dark / n, skin: skinN / n, wide: p.w / mouthX.w, aspect: p.w / p.h };
    const score = f.skin * 3 + Math.max(0, f.white - 0.15) * 4 + Math.abs(f.wide - 1.15) + (f.aspect < 1.1 ? 1.1 - f.aspect : 0) + (f.aspect > 2.6 ? f.aspect - 2.6 : 0) - f.dark * 0.5;
    scores.push({ id: p.id, score: +score.toFixed(3), ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, +v.toFixed(2)])) });
  }
  scores.sort((a, b) => a.score - b.score);
  if (scores.length) { mouthChoice = { open: scores[0].id, candidates: scores }; console.error(`  lip-sync mouth: ${scores[0].id}  ${JSON.stringify(scores)}`); }
}

const faceP = faceB; // the face's full extent (skull included), measured before the forehead fade
const bodyP = parts.find(p => p.id === 'body');
const eyeL = parts.find(p => p.id === 'eye_white_l'), eyeR = parts.find(p => p.id === 'eye_white_r');
const center = b => b && [b.x + b.w / 2, b.y + b.h / 2];
const rig = {
  version: 1,
  canvas: { w: W, h: H },
  pivots: {
    head: center(faceP),
    neck: [faceP.x + faceP.w / 2, faceP.y + faceP.h * 0.92],
    waist: bodyP ? [bodyP.x + bodyP.w / 2, Math.min(H, bodyP.y + bodyP.h * 0.95)] : [W / 2, H],
    faceRadius: faceP.w / 2,
  },
  eyes: { l: center(eyeL), r: center(eyeR), size: eyeL ? Math.max(eyeL.w, eyeL.h) : 60 },
  // a face cut from the picture keeps its make-up around the eyes: its middle turns with the features
  ...(LOCK ? { faceDepth: 0.3, hangHair: true } : {}),
  ...(raw.lashes_lower ? { lids: true } : {}),
  ...(wingInfo ? { wingRoot: wingInfo.root.map(Math.round), wingHalf: Math.round(wingInfo.half), ...(LAYERS.wingPhase !== undefined ? { wingPhase: LAYERS.wingPhase } : {}) } : {}),
  ...(wingEyes.length ? { wingEyeCount: wingEyes.length } : {}),
  // layers.json "limits": { "yaw": 0.06 }: how far this rig turns (the runtime clamps the pose there)
  ...(LAYERS.limits ? { limits: LAYERS.limits } : {}),
  // layers.json "snapBlink": true: the eyes are open or shut, never between
  ...(LAYERS.snapBlink ? { snapBlink: true } : {}),
  ...(wingPin ? { wingPin } : {}),
  ...(mouthChoice ? { mouth: mouthChoice } : {}),
  ...(alt.size ? { outfits: ['base', ...new Set(parts.filter(p => p.outfit && p.outfit !== 'base').map(p => p.outfit))] } : {}),
  parts,
};
fs.writeFileSync(path.join(dir, 'puppet.json'), JSON.stringify(rig, null, 1));
if (mouthChoice) { const c = await mouthCorners(dir); if (c) console.error(`  mouth corners: closed y ${c.closed}, open ${c.open} into its picture`); }
console.log(`puppet.json: ${parts.length} parts, canvas ${W}x${H}, visemes ${parts.filter(p => p.viseme).map(p => p.viseme).join('')}`);

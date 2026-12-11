// Make the rig at rest match its picture, pixel for pixel.
// The image model redraws each part instead of copying it: a wing loses a lobe, a lash line moves down 10 px, a halo
// is painted whole in front of the hair it went behind, eye make-up turns into plain skin. Aligning the parts
// (fit.mjs) cannot fix a redraw. These two steps take what shows at rest from the picture itself, and keep the
// model's painting only where nothing shows until the rig moves (under the hair, under an eyelid, behind a wing).
//
//  facesFromPicture: the eyes, brows and mouth cut out of the picture. The eye opening is measured on the picture
//    (white of the eye and iris, convex like an almond); lashes, brows and lips are the picture minus a clean plate
//    (the skin around them filled in), so a blink or a brow lift shows skin and make-up under them, not a copy.
//  lockRest: for every pixel where the rig at rest still differs from the picture, give the pixel to the part the
//    picture shows there (the top part, or a lower one whose colour matches where an upper one covers it by
//    mistake), clear the parts above it, and take its colour from the picture; pixels no part covers (a wing lobe
//    the model left out) go to the part around them whose colour they share.
import { pushPull, smoothHoles } from '../site/ldi.mjs';

// ---------- masks on a W×H grid (Uint8Array 0/1) ----------
// chamfer distance (3-4) to the nearest set pixel, in pixels ×3
function dist(mask, W, H) {
  const INF = 1e9, d = new Float32Array(W * H);
  for (let p = 0; p < W * H; p++) d[p] = mask[p] ? 0 : INF;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; let v = d[p]; if (!v) continue;
    if (x > 0) v = Math.min(v, d[p - 1] + 3);
    if (y > 0) { v = Math.min(v, d[p - W] + 3); if (x > 0) v = Math.min(v, d[p - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[p - W + 1] + 4); }
    d[p] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const p = y * W + x; let v = d[p]; if (!v) continue;
    if (x < W - 1) v = Math.min(v, d[p + 1] + 3);
    if (y < H - 1) { v = Math.min(v, d[p + W] + 3); if (x < W - 1) v = Math.min(v, d[p + W + 1] + 4); if (x > 0) v = Math.min(v, d[p + W - 1] + 4); }
    d[p] = v;
  }
  return d;
}
export const grow = (m, W, H, r) => { if (r <= 0) return m.slice(); const d = dist(m, W, H), o = new Uint8Array(W * H); for (let p = 0; p < W * H; p++) o[p] = d[p] <= 3 * r ? 1 : 0; return o; };
export const shrink = (m, W, H, r) => { const inv = new Uint8Array(W * H); for (let p = 0; p < W * H; p++) inv[p] = m[p] ? 0 : 1; const g = grow(inv, W, H, r); for (let p = 0; p < W * H; p++) inv[p] = g[p] ? 0 : 1; return inv; };
// connected components (8-neighbour) of a mask: labels (0 = none) and the pixel lists
function components(m, W, H) {
  const lab = new Int32Array(W * H), comps = [];
  for (let s = 0; s < W * H; s++) {
    if (!m[s] || lab[s]) continue;
    const id = comps.length + 1, px = [s]; lab[s] = id;
    for (let k = 0; k < px.length; k++) {
      const p = px[k], x = p % W, y = (p / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const q = Y * W + X; if (m[q] && !lab[q]) { lab[q] = id; px.push(q); }
      }
    }
    comps.push(px);
  }
  return { lab, comps };
}
// convex hull (monotone chain) of points, filled into a mask
function fillHull(pts, W, H, out) {
  if (pts.length < 3) return;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  const hull = lo.slice(0, -1).concat(up.slice(0, -1));
  let y0 = H, y1 = 0; for (const [, y] of hull) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
    let a = Infinity, b = -Infinity;
    for (let i = 0; i < hull.length; i++) {
      const [x1, ya] = hull[i], [x2, yb] = hull[(i + 1) % hull.length];
      if ((ya <= y && yb >= y) || (yb <= y && ya >= y)) {
        if (ya === yb) { a = Math.min(a, x1, x2); b = Math.max(b, x1, x2); } else { const x = x1 + (y - ya) * (x2 - x1) / (yb - ya); a = Math.min(a, x); b = Math.max(b, x); }
      }
    }
    for (let x = Math.max(0, Math.ceil(a)); x <= Math.min(W - 1, Math.floor(b)); x++) out[y * W + x] = 1;
  }
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hueSat = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  let h = 0; if (c) h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [(h * 60 + 360) % 360, mx ? c / mx : 0, mx];
};

// ---------- the face features, from the picture ----------
// raw: { name: RGBA Buffer (full canvas) }, m: the picture as RGBA, both W×H. Changes raw in place.
export function facesFromPicture(raw, m, W, H, midX, log = console.error) {
  const need = ['face_base', 'eye_whites', 'irises', 'lashes'];
  if (need.some(n => !raw[n])) return null;
  // work in a window around the face
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
  const fb = raw.face_base;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fb[(y * W + x) * 4 + 3] > 128) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  const pad = 40; bx0 = Math.max(0, bx0 - pad); by0 = Math.max(0, by0 - pad); bx1 = Math.min(W - 1, bx1 + pad); by1 = Math.min(H - 1, by1 + pad);
  const w = bx1 - bx0 + 1, h = by1 - by0 + 1, N = w * h, G = p => ((by0 + ((p / w) | 0)) * W + bx0 + (p % w));
  const A = (n, t = 64) => { const o = new Uint8Array(N); const d = raw[n]; if (!d) return o; for (let p = 0; p < N; p++) o[p] = d[G(p) * 4 + 3] > t ? 1 : 0; return o; };
  const M = new Float32Array(N * 3); for (let p = 0; p < N; p++) { const i = G(p) * 4; M[p * 3] = m[i]; M[p * 3 + 1] = m[i + 1]; M[p * 3 + 2] = m[i + 2]; }
  const ew = A('eye_whites'), ir = A('irises', 128), la = A('lashes'), br = A('brows'), mx = A('mouth_X'), fh = A('front_hair', 128);
  const midL = midX - bx0;

  // the eye opening: an almond (convex) around the model's eye white and what the picture surely shows inside the
  // eye (the iris, the lit white of the eye). The white in shadow under the lid is as dark as the lash line, so
  // colour alone cannot find the opening; the lash part drawn over its rim covers the difference.
  const seed = grow(Uint8Array.from(ew, (v, p) => v | ir[p]), w, h, 8), irGate = grow(ir, w, h, 4);
  const cand = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (!seed[p]) continue;
    const [hu, s, v] = hueSat(M[p * 3], M[p * 3 + 1], M[p * 3 + 2]);
    if ((v > 150 && s < 0.12) || (irGate[p] && hu > 26 && hu < 75 && s > 0.3 && v > 60)) cand[p] = 1;
  }
  const core = shrink(cand, w, h, 1);   // thin strands of hair across the eye are not the eye
  const ewIn = A('eye_whites', 128);
  const O = new Uint8Array(N);
  for (const side of ['l', 'r']) {
    const pts = [];
    for (let p = 0; p < N; p++) {
      const x = p % w, y = (p / w) | 0; if ((side === 'l') !== (x < midL)) continue;
      if (ewIn[p] || core[p]) pts.push([x - 0.5, y - 0.5], [x + 0.5, y + 0.5]);
    }
    if (pts.length < 40) { log(`  eyes: no opening found on side ${side}`); continue; }
    fillHull(pts, w, h, O);
  }
  const nO = O.reduce((s, v) => s + v, 0);
  if (nO < 200) { log('  eyes: opening too small, leaving the eyes as cut'); return null; }

  // strands of hair across and around the eyes: the front hair's (on top at rest), so not part of any feature, of
  // the white of the eye or of the skin the plate is filled from
  const nearO = grow(Uint8Array.from(O, (v, p) => v | br[p] | mx[p]), w, h, 50), strand0 = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (!nearO[p] || (O[p] && !fh[p])) continue;   // inside the eye, grey-white is the white of the eye
    const [, s2, v] = hueSat(M[p * 3], M[p * 3 + 1], M[p * 3 + 2]);
    if ((fh[p] && s2 < 0.16 && v > 150) || (s2 < 0.12 && v > 168)) strand0[p] = 1;
  }
  const strand = grow(strand0, w, h, 1);
  // the lash lines and eyeliner: dark pixels connected to the opening's rim (under the front hair's mask too, close
  // to the opening: the model's hair mask is wider than its strands)
  const near = grow(O, w, h, 30), near8 = grow(O, w, h, 8), dark = new Uint8Array(N), lash = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (near[p] && (!fh[p] || near8[p]) && !strand[p] && Math.max(M[p * 3], M[p * 3 + 1], M[p * 3 + 2]) < 110) dark[p] = 1;
  const rim = grow(O, w, h, 3), st = [];
  for (let p = 0; p < N; p++) if (rim[p] && dark[p]) { lash[p] = 1; st.push(p); }
  while (st.length) { const p = st.pop(), x = p % w, y = (p / w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = Y * w + X; if (dark[q] && !lash[q]) { lash[q] = 1; st.push(q); } } }
  const Oin = shrink(O, w, h, 2);
  const Rl = grow(lash, w, h, 1), Rb = grow(br, w, h, 7), Rm = grow(mx, w, h, 6);
  for (let p = 0; p < N; p++) { if (Oin[p] || strand[p]) Rl[p] = 0; if (strand[p]) { Rb[p] = 0; Rm[p] = 0; } }
  // the clean plate: the picture with the eyes, lashes, brows, lips and the strands over them filled in from the skin
  const hole = new Uint8Array(N); for (let p = 0; p < N; p++) hole[p] = O[p] | Rl[p] | Rb[p] | Rm[p] | strand[p];
  const S = Float32Array.from(M), conf = new Float32Array(N); for (let p = 0; p < N; p++) conf[p] = hole[p] ? 0 : 1;
  pushPull(S, conf, w, h, 3); smoothHoles(S, hole, w, h, 3, 4);

  // a feature over the clean plate: alpha from how far the picture is from the skin, colour so that it composes back
  // (lines, dark: how much darker than the skin, so the eye shadow around a lash line stays on the face)
  const lum = (A3, p) => 0.3 * A3[p * 3] + 0.59 * A3[p * 3 + 1] + 0.11 * A3[p * 3 + 2];
  const feature = (name, R, D, dark) => {
    const d = raw[name] = Buffer.alloc(W * H * 4); let n = 0;
    for (let p = 0; p < N; p++) {
      if (!R[p]) continue;
      let e = 0; if (dark) e = lum(S, p) - lum(M, p) - 4; else for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(M[p * 3 + c] - S[p * 3 + c]));
      const a = clamp((e - 6) / D, 0, 1); if (a < 0.02) continue;
      const i = G(p) * 4;
      for (let c = 0; c < 3; c++) d[i + c] = clamp(Math.round(S[p * 3 + c] + (M[p * 3 + c] - S[p * 3 + c]) / a), 0, 255);
      d[i + 3] = Math.round(a * 255); n++;
    }
    return n;
  };
  // the lash lines split at the middle of the opening: the upper lid comes down to blink, the lower one stays
  const midY = new Float32Array(w).fill(NaN);
  for (let x = 0; x < w; x++) { let a = -1, b = -1; for (let y = 0; y < h; y++) if (O[y * w + x]) { if (a < 0) a = y; b = y; } if (a >= 0) midY[x] = (a + b) / 2; }
  for (const side of [0, 1]) {   // past the corners, the middle of the nearest column of the opening
    const xs = []; for (let x = 0; x < w; x++) if (!isNaN(midY[x]) && ((x < midL) === (side === 0))) xs.push(x);
    if (!xs.length) continue; const x0 = xs[0], x1 = xs.at(-1);
    const lo = side === 0 ? 0 : midL, hi = side === 0 ? midL : w;
    for (let x = lo; x < hi; x++) if (isNaN(midY[x])) midY[x] = x < x0 ? midY[x0] : midY[x1];
  }
  const RlU = new Uint8Array(N), RlD = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (Rl[p]) { const x = p % w, y = (p / w) | 0; if (!isNaN(midY[x]) && y > midY[x]) RlD[p] = 1; else RlU[p] = 1; }
  feature('lashes_lower', RlD, 40, true);
  const nl = feature('lashes', RlU, 40, true), nb = raw.brows ? feature('brows', Rb, 34) : 0, nm = raw.mouth_X ? feature('mouth_X', Rm, 34) : 0;

  // the iris: the picture's where it shows, the model's painting where the lids hide it (for looking around)
  const irA = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (!O[p]) continue;
    const [hu, s, v] = hueSat(M[p * 3], M[p * 3 + 1], M[p * 3 + 2]);
    if (irGate[p] && !Rl[p] && !strand[p] && !(v > 150 && s < 0.12)) irA[p] = 1;   // in the model's iris circle, not white of the eye, lash or hair
    void hu;
  }
  const iri = raw.irises = Buffer.from(raw.irises);
  for (let p = 0; p < N; p++) if (irA[p]) { const i = G(p) * 4; for (let c = 0; c < 3; c++) iri[i + c] = M[p * 3 + c]; iri[i + 3] = 255; }
  // the white of the eye: exactly the opening (it also clips the iris), the picture's white with the iris filled in
  const Wc = Float32Array.from(M), wconf = new Float32Array(N); for (let p = 0; p < N; p++) wconf[p] = O[p] && !irA[p] && !Rl[p] && !strand[p] ? 1 : 0;
  pushPull(Wc, wconf, w, h, 3);
  const ewd = raw.eye_whites = Buffer.alloc(W * H * 4);
  for (let p = 0; p < N; p++) { if (!O[p]) continue; const i = G(p) * 4; for (let c = 0; c < 3; c++) ewd[i + c] = clamp(Math.round(Wc[p * 3 + c]), 0, 255); ewd[i + 3] = 255; }
  // the face under them: the clean plate
  const f = raw.face_base = Buffer.from(raw.face_base);
  for (let p = 0; p < N; p++) if (hole[p]) { const i = G(p) * 4; if (f[i + 3] < 8) continue; for (let c = 0; c < 3; c++) f[i + c] = clamp(Math.round(S[p * 3 + c]), 0, 255); }
  log(`  face from the picture: eye openings ${nO} px, lashes ${nl}, brows ${nb}, lips ${nm}`);
  return { O, box: [bx0, by0, w, h] };
}

// ---------- the rig at rest = the picture ----------
// order: names bottom → top of the parts that show at rest. The iris is clipped by the white of the eye.
// fixed: parts already made from the picture (facesFromPicture): they are never recoloured, extended or forced
// fill a part's pixels under a thin band (where a rail crossed the hair) along the strands: the strand direction comes
// from the picture around the band (structure tensor), each pixel walks both ways along it out of the band and
// blends what it finds there
function fillAlong(D, band, m, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let p = 0; p < W * H; p++) if (band[p] && D[p * 4 + 3] >= 128) { const x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return;
  const M = 40; x0 = Math.max(1, x0 - M); y0 = Math.max(1, y0 - M); x1 = Math.min(W - 2, x1 + M); y1 = Math.min(H - 2, y1 + M);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, J = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  const lum = q => 0.3 * m[q * 4] + 0.59 * m[q * 4 + 1] + 0.11 * m[q * 4 + 2];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = (y0 + y) * W + x0 + x; if (band[q] || D[q * 4 + 3] < 128 || band[q - 1] || band[q + 1] || band[q - W] || band[q + W]) continue;
    const gx = lum(q + 1) - lum(q - 1), gy = lum(q + W) - lum(q - W), j = y * w + x;
    J[0][j] = gx * gx; J[1][j] = gx * gy; J[2][j] = gy * gy; J[3][j] = 1;
  }
  const R = 12;
  for (const A of J) {   // box blur, rows then columns
    const t = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -R; x < w; x++) { if (x + R < w) s += A[y * w + x + R]; if (x - R - 1 >= 0) s -= A[y * w + x - R - 1]; if (x >= 0) t[y * w + x] = s; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -R; y < h; y++) { if (y + R < h) s += t[(y + R) * w + x]; if (y - R - 1 >= 0) s -= t[(y - R - 1) * w + x]; if (y >= 0) A[y * w + x] = s; } }
  }
  const ok = (X, Y) => X >= 0 && Y >= 0 && X < W && Y < H && !band[Y * W + X] && D[(Y * W + X) * 4 + 3] >= 128;
  const out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y, q = Y * W + X, j = y * w + x; if (!band[q] || D[q * 4 + 3] < 128) continue;
    let dx = 0, dy = 1;
    if (J[3][j] > 8) { const th = 0.5 * Math.atan2(2 * J[1][j], J[0][j] - J[2][j]) + Math.PI / 2; dx = Math.cos(th); dy = Math.sin(th); }
    const walk = s => { for (let t = 1; t <= 60; t += 0.5) { const XX = Math.round(X + s * dx * t), YY = Math.round(Y + s * dy * t); if (XX < 0 || YY < 0 || XX >= W || YY >= H) return null; if (ok(XX, YY)) return [XX, YY, t]; if (!band[YY * W + XX] && D[(YY * W + XX) * 4 + 3] < 128) return null; } return null; };
    let a = walk(1), b = walk(-1);
    if (!a && !b) { dx = 0; dy = 1; a = walk(1); b = walk(-1); }
    if (!a && !b) continue;
    const col = e => { const i = (e[1] * W + e[0]) * 4; return [D[i], D[i + 1], D[i + 2]]; };
    const ca = a && col(a), cb = b && col(b), wa = a ? 1 / a[2] : 0, wb = b ? 1 / b[2] : 0;
    out.push([q, [0, 1, 2].map(c => Math.round(((ca ? ca[c] : 0) * wa + (cb ? cb[c] : 0) * wb) / (wa + wb)))]);
  }
  for (const [q, c] of out) for (let k = 0; k < 3; k++) D[q * 4 + k] = c[k];
}

export function lockRest(raw, m, W, H, order, { log = console.error, tau = 6, fixed = [], float = order.filter(n => /halo/.test(n)), solid = false } = {}) {
  const N = W * H, L = order.length, P = order.map(n => raw[n] = Buffer.from(raw[n])), P0 = P.map(b => Buffer.from(b));
  // a part that moves on its own (a halo) and shows over a part above it in the picture (its rail across the hair)
  // is not let through a hole in that part (the hole would slide over the hair once the halo floats): those pixels
  // go to "<name>_over", drawn above everything, and the part above keeps its own drawing
  const fl = order.map(n => float.includes(n)), OV = order.map((n, k) => fl[k] ? Buffer.alloc(N * 4) : null), lifted = new Array(L).fill(0);
  const lift = (o, p) => { const i = p * 4; for (let c = 0; c < 3; c++) OV[o][i + c] = P[o][i + c] = m[i + c]; OV[o][i + 3] = P[o][i + 3] = 255; lifted[o]++; };
  const iIr = order.indexOf('irises'), iEw = order.indexOf('eye_whites');
  const kind = order.map(n => /hair/.test(n) ? 'hair' : ''), skin = order.map(n => n === 'face_base');
  const fix = order.map(n => fixed.includes(n));
  // how far off a part's own drawing may be and still claim a pixel: a halo is redrawn with its rails a few px
  // elsewhere (without this its pieces end up painted on the hair and travel with it)
  const PATCH = [0, -2, 2, -2 * W, 2 * W];
  const reach = order.map(n => /halo|wing/.test(n) && !/head/.test(n) ? 10 : n === 'front_hair' ? 6 : 3);
  // the background: the picture's border colour
  const bs = [[], [], []];
  for (let x = 0; x < W; x += 7) for (const y of [2, 3]) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) bs[c].push(m[i + c]); }
  for (let y = 0; y < H; y += 7) for (const x of [2, W - 3]) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) bs[c].push(m[i + c]); }
  const bg = bs.map(a => a.sort((x, y) => x - y)[a.length >> 1]);
  const effA = (k, p) => k === iIr && iEw >= 0 ? P[k][p * 4 + 3] * P[iEw][p * 4 + 3] / 65025 : P[k][p * 4 + 3] / 255;
  const comp = (p, upto, out) => { out[0] = bg[0]; out[1] = bg[1]; out[2] = bg[2]; for (let k = 0; k < upto; k++) { const a = effA(k, p); if (a <= 0) continue; const i = p * 4; for (let c = 0; c < 3; c++) out[c] = out[c] * (1 - a) + P[k][i + c] * a; } return out; };
  const figure = new Uint8Array(N), bgPix = new Uint8Array(N);
  for (let p = 0; p < N; p++) { const i = p * 4; const e = Math.max(Math.abs(m[i] - bg[0]), Math.abs(m[i + 1] - bg[1]), Math.abs(m[i + 2] - bg[2])); if (e > 10) figure[p] = 1; else if (e <= 6) bgPix[p] = 1; }
  // ...but where a part is drawn that dark itself (a black dress the colour of the background), the pixel is the part's
  { let kept = 0; for (let p = 0; p < N; p++) { if (!bgPix[p]) continue; const i = p * 4; for (let k = 0; k < L; k++) { if (P0[k][i + 3] < 128) continue; if ((Math.abs(P0[k][i] - m[i]) + Math.abs(P0[k][i + 1] - m[i + 1]) + Math.abs(P0[k][i + 2] - m[i + 2])) / 3 <= 30) { bgPix[p] = 0; figure[p] = 1; kept++; break; } } }
    if (kept) log(`  rest lock: ${kept} px of the background's colour where a part is drawn as dark kept on it`); }
  // ...and a dark lash pixel that happens to be the background's colour is not background: only what joins the
  // border, or a wide enough patch (between an arm and the waist), is let through to whatever is behind the puppet
  { const { comps: bc } = components(bgPix, W, H); let inner = 0;
    for (const c of bc) { if (c.length >= 2000 || c.some(p => { const x = p % W, y = (p / W) | 0; return x < 2 || y < 2 || x >= W - 2 || y >= H - 2; })) continue; for (const p of c) { bgPix[p] = 0; figure[p] = 1; } inner += c.length; }
    if (inner) log(`  rest lock: ${inner} px of the background's colour inside the figure kept on the parts`); }
  const C = [0, 0, 0], B = [0, 0, 0];
  const poor = new Uint8Array(N), poorTop = new Int8Array(N).fill(-1);
  const stats = { checked: 0, bg: 0, top: 0, buried: 0, extended: 0, redrawn: 0, uncovered: 0 }, owner = new Int8Array(N).fill(-1), unc = new Uint8Array(N);
  const buriedBy = new Array(L).fill(0);
  // candidates top → bottom: parts covering this pixel or within 3 px of it (a silhouette the model drew a little
  // off), scored by the closest colour they have within 3 px (a 1-3 px misfit is not a mismatch)
  const scoreAt = (p, skip) => {
    const x = p % W, y = (p / W) | 0;
    let top = -1; const ds = new Float32Array(L).fill(Infinity);
    for (let k = L - 1; k >= 0; k--) {
      const covers = effA(k, p) > 0.5, r = reach[k];
      if (covers && top < 0) top = k;
      if (fix[k] && !covers || skip?.[k]) continue;
      // a small patch (the pixel and four at 2 px), not one colour: a dark hair line must not pass for a gold rail
      let d = Infinity;
      for (let dy = -r; dy <= r; dy++) { const Y = y + dy; if (Y < 2 || Y >= H - 2) continue; for (let dx = -r; dx <= r; dx++) {
        const X = x + dx; if (X < 2 || X >= W - 2) continue; const q = Y * W + X;
        if (P[k][q * 4 + 3] < 128) continue;
        let e = 0;
        for (const o of PATCH) { const j = (q + o) * 4, jm = (p + o) * 4; e += P[k][j + 3] < 128 ? 80 : (Math.abs(P[k][j] - m[jm]) + Math.abs(P[k][j + 1] - m[jm + 1]) + Math.abs(P[k][j + 2] - m[jm + 2])) / 3; if (e >= d * 5) break; }
        e /= 5; if (e < d) d = e;
      } }
      if (d === Infinity) continue;
      ds[k] = d + (covers ? 0 : 4);
    }
    return { top, ds };
  };
  for (let p = 0; p < N; p++) {
    comp(p, L, C); const i = p * 4;
    const D = (Math.abs(C[0] - m[i]) + Math.abs(C[1] - m[i + 1]) + Math.abs(C[2] - m[i + 2])) / 3;
    if (D <= tau) continue;
    stats.checked++;
    if (bgPix[p]) { for (let k = 0; k < L; k++) P[k][i + 3] = 0; stats.bg++; continue; }
    const { top, ds } = scoreAt(p);
    // the top-most part whose drawing matches nearly as well as the best one does
    let bestD = Infinity; for (let k = 0; k < L; k++) if (ds[k] < bestD) bestD = ds[k];
    if (bestD === Infinity) { if (figure[p]) unc[p] = 1; continue; }
    let best = -1; for (let k = L - 1; k >= 0; k--) if (ds[k] <= bestD + 8) { best = k; break; }
    const bestS = bestD;
    if (bestS > 26) { poor[p] = 1; poorTop[p] = top; continue; }   // nothing is drawn like it here: decided per patch below
    // hair over hair: recolour the upper lock, never punch a hole in it (a hole slides over the hair under it)
    if (top >= 0 && best < top && kind[best] && kind[best] === kind[top]) best = top;
    if (best === iIr && effA(iIr, p) <= 0.5) best = iEw >= 0 ? iEw : best;
    owner[p] = best;
    if (best === top) { if (bestS > 32) stats.redrawn++; else stats.top++; } else if (top >= 0 && best < top) { stats.buried++; buriedBy[top]++; } else stats.extended++;
  }
  // pixels no part's drawing matches (the model put a halo rail 12 px higher): each patch goes to the part near it
  // that has its colours (a gold rail's highlights are in the halo, not in the hair whose dark lines look alike)
  {
    const { comps } = components(poor, W, H), R2 = 14;
    for (const c of comps) {
      const step = Math.max(1, Math.floor(c.length / 1500)), hits = new Float64Array(L); let n = 0;
      for (let s2 = 0; s2 < c.length; s2 += step) {
        const p = c[s2], x = p % W, y = (p / W) | 0, i = p * 4; n++;
        for (let k = 0; k < L; k++) {
          let ok = false;
          for (let dy = -R2; dy <= R2 && !ok; dy += 2) { const Y = y + dy; if (Y < 0 || Y >= H) continue; for (let dx = -R2; dx <= R2; dx += 2) { const X = x + dx; if (X < 0 || X >= W) continue; const j = (Y * W + X) * 4; if (P[k][j + 3] < 128) continue; if (Math.abs(P[k][j] - m[i]) + Math.abs(P[k][j + 1] - m[i + 1]) + Math.abs(P[k][j + 2] - m[i + 2]) < 36) { ok = true; break; } } }
          if (ok) hits[k]++;
        }
      }
      let mx = 0; for (let k = 0; k < L; k++) mx = Math.max(mx, hits[k] / n);
      for (let k = 0; k < L; k++) if (fix[k]) hits[k] = 0;
      let o = -1; if (mx >= 0.3) for (let k = L - 1; k >= 0; k--) if (hits[k] / n >= mx - 0.08) { o = k; break; }
      for (const p of c) {
        const t = poorTop[p], k = o >= 0 ? o : t;
        if (k < 0) { if (figure[p]) unc[p] = 1; continue; }
        owner[p] = k;
        if (k === t) stats.redrawn++; else if (t >= 0 && k < t) { stats.buried++; buriedBy[t]++; } else stats.extended++;
      }
    }
  }
  // a floating part is lifted over the parts above it only where it is seen to pass in front of them, i.e. joined to
  // where it shows; anything else it matched under them (forehead skin near a rail the model drew behind the head)
  // goes to the best of the other parts
  for (const [h] of order.entries()) {
    if (!fl[h]) continue;
    const cand = new Uint8Array(N), vis = new Uint8Array(N);
    for (let p = 0; p < N; p++) { if (owner[p] === h) { let up = false; for (let k = L - 1; k > h; k--) if (!fix[k] && effA(k, p) > 0.5) { up = true; break; } if (up) cand[p] = 1; else vis[p] = 1; } else if (effA(h, p) > 0.5 && figure[p]) { let up = false; for (let k = L - 1; k > h; k--) if (effA(k, p) > 0.5) { up = true; break; } if (!up) vis[p] = 1; } }
    const near = grow(vis, W, H, 3), { comps: cc } = components(cand, W, H), skip = fl.map(Boolean);
    let moved = 0;
    for (const c of cc) {
      if (c.some(p => near[p])) continue;
      for (const p of c) {
        const { top, ds } = scoreAt(p, skip);
        let bestD = Infinity; for (let k = 0; k < L; k++) if (ds[k] < bestD) bestD = ds[k];
        let best = top; if (bestD <= 26) for (let k = L - 1; k >= 0; k--) if (ds[k] <= bestD + 8) { best = k; break; }
        if (top >= 0 && best < top && kind[best] && kind[best] === kind[top]) best = top;
        owner[p] = best; moved++;
      }
    }
    if (moved) log(`  rest lock: ${moved} px ${order[h]} matched under other parts away from where it shows → given to them`);
  }
  // a part buried under another only in specks is noise: keep the top there
  {
    const bur = new Uint8Array(N), burF = new Uint8Array(N);
    for (let p = 0; p < N; p++) if (owner[p] >= 0) { for (let k = L - 1; k > owner[p]; k--) if (effA(k, p) > 0.5) { if (fl[owner[p]] || kind[k] === 'hair' && skin[owner[p]]) burF[p] = 1; else bur[p] = 1; break; } }
    // a floating part over another makes no hole, so its thin lines (a halo's rails) stay; and the skin seen between
    // strands of hair is a gap in the hair (painted onto the strands it would travel with them): only specks go back
    { const { comps: fc } = components(burF, W, H); for (const c of fc) if (c.length < 24) for (const p of c) bur[p] = 1; }
    // ...and so is one in thin lines (a wing's veins redrawn elsewhere, matched by dark strands of the hair under
    // it): a hole only where a lower part shows over an area, at least 7 px across
    const opened = grow(shrink(bur, W, H, 3), W, H, 3);
    for (let p = 0; p < N; p++) opened[p] &= bur[p];
    const { comps } = components(opened, W, H), keepHole = new Uint8Array(N);
    for (const c of comps) if (c.length >= 200) for (const p of c) keepHole[p] = 1;
    const bh = grow(keepHole, W, H, 3);   // with the thin rim around a kept hole
    let reverted = 0;
    for (let p = 0; p < N; p++) if (bur[p] && !bh[p]) { let t = -1; for (let k = L - 1; k >= 0; k--) if (effA(k, p) > 0.5) { t = k; break; } if (t >= 0 && !fix[t]) { owner[p] = t; reverted++; } }
    log(`  rest lock: ${reverted} px of specks and thin lines kept on the part over them`);
  }
  const write = (p, o, a) => {
    const i = p * 4;
    if (fix[o]) { for (let k = o + 1; k < L; k++) if (!fix[k] && !(k === iEw && o === iIr)) P[k][i + 3] = 0; return; }
    for (let k = o + 1; k < L; k++) if (!(k === iEw && o === iIr)) P[k][i + 3] = 0;
    comp(p, o, B);
    let ok = a > 0.02;
    if (ok) { const c3 = [0, 1, 2].map(c => (m[i + c] - (1 - a) * B[c]) / a); if (c3.some(v => v < -4 || v > 259)) ok = false; else for (let c = 0; c < 3; c++) P[o][i + c] = clamp(Math.round(c3[c]), 0, 255); }
    if (!ok) { for (let c = 0; c < 3; c++) P[o][i + c] = m[i + c]; P[o][i + 3] = 255; if (o === iIr && iEw >= 0) P[iEw][i + 3] = 255; }
  };
  const under = (o, p) => { for (let k = L - 1; k > o; k--) if (!fix[k] && effA(k, p) > 0.5) return true; return false; };
  for (let p = 0; p < N; p++) if (owner[p] >= 0) { const o = owner[p], a = effA(o, p); if (fl[o] && under(o, p)) lift(o, p); else if (a > 0.5 || fix[o]) write(p, o, a); else { P[o][p * 4 + 3] = 255; if (o === iIr && iEw >= 0) P[iEw][p * 4 + 3] = 255; write(p, o, 1); } }
  // a halo's gold left on the hair (its rails drawn elsewhere by the model, so the hair claimed them): saturated
  // gold within reach of the halo goes back to the halo, with the dark outline along it; the hair there is cleared
  for (const [h, name] of order.entries()) {
    if (!fl[h]) continue;   // a crown worn on the head (not floating) is decided by its drawing like any part
    const near = grow(Uint8Array.from({ length: N }, (_, p) => P[h][p * 4 + 3] > 64 ? 1 : 0), W, H, 24), gold = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      if (!near[p] || bgPix[p]) continue;
      let on = -1; for (let k = L - 1; k > h; k--) if (P[k][p * 4 + 3] > 128) { on = k; break; }
      if (on < 0 || !kind[on]) continue;   // only what sits on the hair
      const i = p * 4, [hu, sat, v] = hueSat(m[i], m[i + 1], m[i + 2]);
      if (hu > 18 && hu < 55 && sat > 0.42 && v > 70) gold[p] = 1;
    }
    // ...only gold that touches the halo where it shows (a gold strand of the hair next to a rail stays the hair's)
    { const vis = new Uint8Array(N); for (let p = 0; p < N; p++) { const i = p * 4; if (P[h][i + 3] < 128) continue; let cov = !!OV[h]?.[i + 3]; if (!cov) { cov = true; for (let k = h + 1; k < L; k++) if (P[k][i + 3] > 128) { cov = false; break; } } if (cov) vis[p] = 1; }
      const near2 = grow(vis, W, H, 2), { comps: gc } = components(gold, W, H);
      for (const c of gc) if (!c.some(p => near2[p])) for (const p of c) gold[p] = 0; }
    const g2 = grow(gold, W, H, 3); let n = 0;
    for (let p = 0; p < N; p++) {
      if (!g2[p]) continue; const i = p * 4;
      if (!gold[p] && Math.max(m[i], m[i + 1], m[i + 2]) > 90) continue;   // only the dark outline next to the gold
      let on = -1; for (let k = L - 1; k > h; k--) if (P[k][i + 3] > 128) { on = k; break; }
      if (on < 0 || !kind[on]) continue;
      if (fl[h]) { for (let k = h + 1; k < L; k++) if (kind[k]) P0[k].copy(P[k], i, i, i + 4); lift(h, p); lifted[h]--; n++; continue; }   // the hair gets its own drawing back
      for (let k = h + 1; k < L; k++) P[k][i + 3] = 0;
      P[h][i] = m[i]; P[h][i + 1] = m[i + 1]; P[h][i + 2] = m[i + 2]; P[h][i + 3] = 255; n++;
    }
    log(`  rest lock: ${n} px of ${name} taken back from the hair`);
  }
  // pixels no part covers: cut into patches along colour edges (a wing lobe and the dress hem it touches are told
  // apart), each big patch goes to the part around it whose colour it shares, small and thin ones (a wing's veins)
  // to what their neighbours went to
  const dBg = dist(bgPix, W, H), added = [];
  const lab = new Int32Array(N), comps = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!unc[s0] || lab[s0]) continue;
    const id = comps.length + 1, px = [s0]; lab[s0] = id;
    for (let t = 0; t < px.length; t++) {
      const p = px[t], x = p % W, i = p * 4;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
        if (q < 0 || q >= N || !unc[q] || lab[q]) continue;
        const j = q * 4; if (Math.abs(m[i] - m[j]) + Math.abs(m[i + 1] - m[j + 1]) + Math.abs(m[i + 2] - m[j + 2]) >= 28) continue;
        lab[q] = id; px.push(q);
      }
    }
    comps.push(px);
  }
  const segOwner = new Int32Array(comps.length + 1).fill(-1);
  const thin = c => { if (c.length < 300) return true; let bx0 = W, by0 = H, bx1 = 0, by1 = 0; for (const p of c) { const x = p % W, y = (p / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; } return c.length / Math.max(1, Math.min(bx1 - bx0 + 1, by1 - by0 + 1)) < 4 || c.length < 0.12 * (bx1 - bx0 + 1) * (by1 - by0 + 1) && Math.min(bx1 - bx0, by1 - by0) < 12; };
  let lost = 0; const leftBg = new Uint8Array(N);
  // the background seen through a translucent wing (a lobe in shadow, a dark pane of stained glass): a few levels off
  // the background, it goes with the wing around it once the patches around it are decided, or it would stay behind
  // as a smudge when the wing beats
  const wingK = order.map(n => /wing/.test(n) && !/head/.test(n)), nearBg = new Uint8Array(comps.length + 1);
  if (wingK.some(Boolean)) for (const [j, c] of comps.entries()) {
    let mr = 0, mg = 0, mb = 0; for (const p of c) { mr += m[p * 4]; mg += m[p * 4 + 1]; mb += m[p * 4 + 2]; }
    if (Math.max(Math.abs(mr / c.length - bg[0]), Math.abs(mg / c.length - bg[1]), Math.abs(mb / c.length - bg[2])) <= 16) nearBg[j + 1] = 1;
  }
  // big patches: the part around it whose colour it shares
  for (const [j, c] of comps.entries()) {
    if (thin(c) || segOwner[j + 1] !== -1 || nearBg[j + 1]) continue;
    const j0 = j;
    let mr = 0, mg = 0, mb = 0; for (const p of c) { mr += m[p * 4]; mg += m[p * 4 + 1]; mb += m[p * 4 + 2]; } mr /= c.length; mg /= c.length; mb /= c.length;
    const votes = new Float64Array(L);
    for (const p of c) {
      const x = p % W, y = (p / W) | 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const q = Y * W + X; if (lab[q]) continue;
        for (let k = L - 1; k >= 0; k--) if (effA(k, q) > 0.5) { const e = (Math.abs(m[q * 4] - mr) + Math.abs(m[q * 4 + 1] - mg) + Math.abs(m[q * 4 + 2] - mb)) / 3; votes[k === iIr ? iEw : k] += 1 / (1 + e / 18); break; }
      }
    }
    const vs = votes.reduce((a2, b2) => a2 + b2, 0) || 1;
    let cx0 = W, cy0 = H, cx1 = 0, cy1 = 0; for (const p of c) { const x = p % W, y = (p / W) | 0; if (x < cx0) cx0 = x; if (x > cx1) cx1 = x; if (y < cy0) cy0 = y; if (y > cy1) cy1 = y; }
    let o = -1, v = 0;
    // the parts around it, looked for further out until there is one (a wing tip in a corner the model's wing stops short of)
    for (const E of [150, 400, 900]) {
    if (o >= 0) break;
    const bx0 = Math.max(0, cx0 - E), by0 = Math.max(0, cy0 - E), bx1 = Math.min(W - 1, cx1 + E), by1 = Math.min(H - 1, cy1 + E);
    const st = Math.max(4, Math.round(Math.sqrt((bx1 - bx0) * (by1 - by0) / 4000)));
    for (let k = 0; k < L; k++) {
      if (fix[k]) continue;
      // parts it touches, or that are close (a lobe may touch only the dress and the other lobe's patches)
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = by0; y <= by1; y += st) for (let x = bx0; x <= bx1; x += st) { const q = y * W + x; if (lab[q] || P[k][q * 4 + 3] < 200) continue; r += P[k][q * 4]; g += P[k][q * 4 + 1]; b += P[k][q * 4 + 2]; n++; }
      if (n < 20) continue;
      const dcol = (Math.abs(r / n - mr) + Math.abs(g / n - mg) + Math.abs(b / n - mb)) / 3;
      const sc = (0.3 + votes[k] / vs) / (1 + dcol / 25);
      if (sc > v) { v = sc; o = k; }
    }
    }
    segOwner[j + 1] = o;
  }
  // then, until nothing changes: small and thin patches take the owner most of their border goes to (their
  // neighbours' patches or the parts there); the background-dark ones only a wing
  const border = (j, c, onlyWing) => {
    const cnt = new Float64Array(L);
    for (const p of c) {
      const x = p % W;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
        if (q < 0 || q >= N || lab[q] === j + 1) continue;
        if (lab[q]) { const so = segOwner[lab[q]]; if (so >= 0 && (!onlyWing || wingK[so])) cnt[so]++; }
        else for (let k = L - 1; k >= 0; k--) if (effA(k, q) > 0.5) { if (!fix[k] && (!onlyWing || wingK[k])) cnt[k === iIr ? iEw : k] += onlyWing ? 1 : 0.5; break; }
      }
    }
    let o = -1, v = 0; for (let k = 0; k < L; k++) if (cnt[k] > v) { v = cnt[k]; o = k; }
    return o;
  };
  for (let pass = 0; pass < 12; pass++) {
    let changed = 0;
    for (const [j, c] of comps.entries()) { if (segOwner[j + 1] !== -1) continue; const o = border(j, c, !!nearBg[j + 1]); if (o >= 0) { segOwner[j + 1] = o; changed++; } }
    if (!changed) break;
  }
  // what is left of it near a wing but touching only the dress or the hair is let go: the background shows there
  // (a few levels off at rest) instead of a smudge that stays put when the wing moves away
  if (wingK.some(Boolean)) {
    const wm = new Uint8Array(N); for (let p = 0; p < N; p++) for (let k = 0; k < L; k++) if (wingK[k] && P0[k][p * 4 + 3] > 128) { wm[p] = 1; break; }
    const nearW = grow(wm, W, H, 200); let dropped = 0;
    for (const [j, c] of comps.entries()) if (nearBg[j + 1] && segOwner[j + 1] === -1 && c.some(p => nearW[p])) { segOwner[j + 1] = -2; dropped += c.length; }
    if (dropped) log(`  rest lock: ${dropped} px of background seen through a wing left to the background`);
  }
  for (const [j, c] of comps.entries()) if (segOwner[j + 1] === -1) { const o = border(j, c, false); if (o >= 0) segOwner[j + 1] = o; }
  for (const [j, c] of comps.entries()) {
    const o = segOwner[j + 1];
    if (o === -2) { for (const p of c) leftBg[p] = 1; continue; }
    if (o < 0) { lost += c.length; continue; }
    for (const p of c) { const a = dBg[p] > 6 ? 1 : clamp(Math.max(Math.abs(m[p * 4] - bg[0]), Math.abs(m[p * 4 + 1] - bg[1]), Math.abs(m[p * 4 + 2] - bg[2])) / 40, 0.05, 1); if (P[o][p * 4 + 3] / 255 > a) continue; P[o][p * 4 + 3] = Math.round(a * 255); write(p, o, a); }
    stats.uncovered += c.length;
    (added[o] ||= []).push(c);
  }
  // what was added from the picture has nothing behind the parts over it (a wing lobe the model left out ends at
  // the dress): carry it on under them for a margin, so a wing beat or a sway opens no gap
  const BLEED = 40;
  for (const [o, cs] of added.entries()) {
    if (!cs) continue;
    const U = new Uint8Array(N); let n0 = 0; for (const c of cs) for (const p of c) { U[p] = 1; n0++; }
    if (n0 < 200) continue;
    const near = grow(U, W, H, BLEED), band = new Uint8Array(N);
    let x0 = W, y0 = H, x1 = 0, y1 = 0, nb = 0;
    for (let p = 0; p < N; p++) {
      if (!near[p] || P[o][p * 4 + 3] >= 128) continue;
      let hid = false; for (let k = o + 1; k < L; k++) if (effA(k, p) > 0.9) { hid = true; break; }
      if (!hid) continue;
      band[p] = 1; nb++; const x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (!nb) continue;
    x0 = Math.max(0, x0 - BLEED); y0 = Math.max(0, y0 - BLEED); x1 = Math.min(W - 1, x1 + BLEED); y1 = Math.min(H - 1, y1 + BLEED);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, V = new Float32Array(w * h * 3), cf = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y0 + y) * W + x0 + x, j = y * w + x; if (P[o][q * 4 + 3] >= 200 && !band[q]) { cf[j] = 1; for (let c = 0; c < 3; c++) V[j * 3 + c] = P[o][q * 4 + c]; } }
    pushPull(V, cf, w, h, 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y0 + y) * W + x0 + x; if (!band[q]) continue; const j = y * w + x; for (let c = 0; c < 3; c++) P[o][q * 4 + c] = clamp(Math.round(V[j * 3 + c]), 0, 255); P[o][q * 4 + 3] = 255; }
    log(`  rest lock: ${order[o]} carried on ${nb} px under the parts over it`);
  }
  log(`  rest lock: ${stats.checked} px differed (bg ${stats.bg}, top part recoloured ${stats.top}, redrawn ${stats.redrawn}, a lower part shows ${stats.buried}, a part extended ${stats.extended}, uncovered ${stats.uncovered}${lost ? `, ${lost} left` : ''})`);
  log(`  rest lock: cleared over a lower part: ${order.map((n, k) => buriedBy[k] ? `${n} ${buriedBy[k]}` : '').filter(Boolean).join(', ')}`);
  // under what was lifted, the parts above keep the model's drawing, whose strands do not meet the picture's around
  // it: fill each column across the band from the picture's pixels just above and below (a rail is a thin band)
  for (const [h] of order.entries()) {
    if (!OV[h]) continue;
    // with the dark outline along what was lifted (left on the hair it would stay behind as a ghost of the rail)
    const om = () => Uint8Array.from({ length: N }, (_, p) => OV[h][p * 4 + 3] ? 1 : 0);
    const g1 = grow(om(), W, H, 1), g = grow(om(), W, H, 3);
    for (let p = 0; p < N; p++) {
      const i = p * 4; if (!g[p] || OV[h][i + 3]) continue;
      // the rail's outline as dark as the background was cleared off every part: it goes with the rail, the hair under it comes back
      if (bgPix[p]) { let back = false; for (let k = h + 1; k < L; k++) if (kind[k] && P0[k][i + 3] > 128) { P[k][i + 3] = P0[k][i + 3]; back = true; } if (back) lift(h, p); continue; }
      if (!under(h, p)) continue; if (g1[p] || Math.max(m[i], m[i + 1], m[i + 2]) <= 140) lift(h, p);
    }
    const band = om();
    for (let k = h + 1; k < L; k++) if (!fix[k]) fillAlong(P[k], band, m, W, H);
  }
  // the face under what covers it at rest (hair, lashes, brows) is clean skin, filled from the face that shows around
  // it: what the picture had there (stray strands copied into the face, the roots of lashes the lash line did not
  // take) would show the moment a lid comes down or the hair sways. Under a part that only half covers, that part is
  // recoloured so the rest stays the picture
  const fI = order.indexOf('face_base');
  if (fI >= 0) {
    const F = P[fI], cov = new Float32Array(N);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let p = 0; p < N; p++) {
      if (F[p * 4 + 3] < 200) continue;
      let t = 1; for (let k = fI + 1; k < L; k++) t *= 1 - effA(k, p);
      cov[p] = 1 - t;
      if (cov[p] >= 0.5) { const x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 >= 0) {
      x0 = Math.max(0, x0 - 8); y0 = Math.max(0, y0 - 8); x1 = Math.min(W - 1, x1 + 8); y1 = Math.min(H - 1, y1 + 8);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, V = new Float32Array(w * h * 3), cf = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y0 + y) * W + x0 + x, j = y * w + x; if (F[q * 4 + 3] >= 200 && cov[q] < 0.5) { cf[j] = 1; for (let c = 0; c < 3; c++) V[j * 3 + c] = F[q * 4 + c]; } }
      pushPull(V, cf, w, h, 3);
      let n = 0, kept = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const q = (y0 + y) * W + x0 + x, j = y * w + x, i = q * 4; if (F[i + 3] < 200 || cov[q] < 0.5) continue;
        const old = [F[i], F[i + 1], F[i + 2]];
        for (let c = 0; c < 3; c++) F[i + c] = clamp(Math.round(V[j * 3 + c]), 0, 255);
        if (cov[q] < 0.995) {   // the top part over it takes up the difference, if it can
          let T = -1; for (let k = L - 1; k > fI; k--) if (effA(k, q) > 0.02) { T = k; break; }
          const a = T >= 0 ? effA(T, q) : 0; let ok = a > 0.3;
          if (ok) { comp(q, T, B); const c3 = [0, 1, 2].map(c => (m[i + c] - (1 - a) * B[c]) / a); if (c3.some(v => v < -3 || v > 258)) ok = false; else for (let c = 0; c < 3; c++) P[T][i + c] = clamp(Math.round(c3[c]), 0, 255); }
          if (!ok) { for (let c = 0; c < 3; c++) F[i + c] = old[c]; kept++; continue; }
        }
        n++;
      }
      log(`  rest lock: ${n} px of face under the parts over it made clean skin (${kept} kept where a half cover could not take it)`);
    }
  }
  // no hole into whatever is behind the puppet inside the figure: a pixel of the picture still uncovered goes to the
  // part its neighbours went to, in the picture's colour (a film's light or embers must not show through her)
  // ...and with solid (layers.json "solid": true; for a still-haired rig on a dark background, where line art is the
  // background's colour) a thin gap between covered pixels (the dark line art between strands, the tip of a brow) is
  // a hole too, wherever it is: it would let what is behind the puppet show through as a crack. Off by default: where
  // hair sways, a real gap between strands must stay see-through
  { let left = 0, filled = 0, thinGaps = 0; const hole = new Uint8Array(N), cv = new Uint8Array(N), tAt = new Float32Array(N);
    for (let p = 0; p < N; p++) { let t = 1; for (let k = 0; k < L; k++) t *= 1 - effA(k, p); tAt[p] = t; if (t <= 0.5) cv[p] = 1; }
    // only the big parts take what solid closes (never an eye, a lash, a brow or a mouth: they move on their own)
    const big = order.map(n => /hair|body|wing|halo|crown|dress/.test(n) && !/_over$/.test(n));
    const GAP = 5; let cl = null, out = null;
    if (solid) { cl = grow(cv, W, H, GAP); for (let p = 0; p < N; p++) cl[p] = 1 - cl[p]; out = grow(cl, W, H, GAP); }   // out: outside the closing of what is covered
    const gapOnly = new Uint8Array(N);
    for (let p = 0; p < N; p++) { if (tAt[p] <= 0.5) continue; const gap = solid && !out[p]; if (gap || figure[p] && !leftBg[p]) { hole[p] = 1; left++; if (gap && (!figure[p] || leftBg[p])) { thinGaps++; gapOnly[p] = 1; } } }
    if (thinGaps) log(`  rest lock: ${thinGaps} px of thin gaps between parts (under ${2 * GAP} px) closed`);
    for (let pass = 0; pass < 40 && left; pass++) {
      const done = [];
      for (let p = 0; p < N; p++) {
        if (!hole[p]) continue; const x = p % W, cnt = new Float32Array(L);
        for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) { if (q < 0 || q >= N || hole[q]) continue; for (let k = L - 1; k >= 0; k--) if (effA(k, q) > 0.5) { if (!fix[k] && (!gapOnly[p] || big[k])) cnt[k]++; break; } }
        let o = -1, v = 0; for (let k = 0; k < L; k++) if (cnt[k] > v) { v = cnt[k]; o = k; }
        if (o >= 0) done.push([p, o]);
      }
      if (!done.length) break;
      for (const [p, o] of done) { P[o][p * 4 + 3] = 255; write(p, o, 1); hole[p] = 0; left--; filled++; }
    }
    if (filled) log(`  rest lock: ${filled} px inside the figure no part covered given to the part around them`);
    // inside the figure (more than a couple of pixels in from its outline) nothing is see-through either: where the
    // picture's pixel is a part's colour mixed with the background's (dark line art between strands), the top part
    // there takes it whole, in the picture's colour, so a film's light behind her never shows through as cracks
    const inner = solid ? grow(cl, W, H, GAP + 2) : null; let made = 0;
    for (let p = 0; p < N && solid; p++) {
      if (inner[p]) continue; let t = 1; for (let k = 0; k < L; k++) t *= 1 - effA(k, p); if (t <= 0.02) continue;
      let o = -1; for (let k = L - 1; k >= 0; k--) if (effA(k, p) > 0.02) { o = k; break; }
      if (o < 0 || fix[o] || o === iIr || !big[o]) continue;
      P[o][p * 4 + 3] = 255; write(p, o, 1); made++;
    }
    if (made) log(`  rest lock: ${made} px see-through inside the figure made solid`); }
  // no seam along an edge: under the edge of a part that covers another at rest, the part below goes on for UNDER px,
  // opaque, in the colour it shows next to it. The still does not change (the cover is opaque there), but a film draws
  // the rig at a fractional scale and offset, where the cover's edge pixel is sampled half see-through: if the part
  // below ended exactly there (or had other colours there), the background showed as a thin line, around a patch of
  // face or a mouth. tools/audit.mjs renders the rig half a pixel off to find these
  // With solid only: a rig whose parts hardly move against each other (a hero pose, still hair). Where a head turns,
  // the cover moves away by more than UNDER and what was carried on shows as a band the picture does not have
  { const UNDER = solid ? 2 : 0, vis = new Int8Array(N).fill(-1); let n = 0;
    for (let p = 0; p < N && UNDER; p++) for (let k = L - 1; k >= 0; k--) if (effA(k, p) > 0.5) { vis[p] = k; break; }
    const free = order.map((_, k) => !fix[k] && k !== iIr && !fl[k]);
    for (let q = 0; q < N && UNDER; q++) {
      const j = vis[q]; if (j <= 0) continue;
      const x = q % W, y = (q / W) | 0;
      // the nearest pixel around where a lower part shows
      let best = -1, bd = 99;
      for (let dy = -UNDER; dy <= UNDER; dy++) for (let dx = -UNDER; dx <= UNDER; dx++) {
        const d = dx * dx + dy * dy; if (!d || d >= bd || d > UNDER * UNDER + 1) continue;
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const p = Y * W + X, k = vis[p]; if (k < 0 || k >= j || !free[k]) continue;
        best = p; bd = d;
      }
      if (best < 0) continue;
      const k = vis[best], i = q * 4, b = best * 4;
      const far = u => Math.max(Math.abs(P[u][i] - P[k][b]), Math.abs(P[u][i + 1] - P[k][b + 1]), Math.abs(P[u][i + 2] - P[k][b + 2])) > 24;
      // that part, and whatever lies between it and the cover here (a dress drawn black under a patch of face): from
      // the top down, each hidden entirely at rest by the parts over it is made the colour shown next to it
      for (let u = k; u < j; u++) {
        let tu = 1; for (let w = u + 1; w < L; w++) tu *= 1 - effA(w, q);
        if (tu > 0.02) continue;
        if (u === k) { if (P[k][i + 3] >= 250 && !far(k)) continue; for (let c = 0; c < 3; c++) P[k][i + c] = P[k][b + c]; P[k][i + 3] = 255; n++; }
        else if (free[u] && P[u][i + 3] > 5 && far(u)) { for (let c = 0; c < 3; c++) P[u][i + c] = P[k][b + c]; n++; }
      }
    }
    if (n) log(`  rest lock: ${n} px carried on under the edges of the parts over them (no seam at a fractional offset)`);
    // the same under a part that half covers: what the model painted black where nothing was meant to show (a dress
    // under the face) was made up for by a lighter colour on the part over it. At a fractional offset that balance
    // breaks and the black shows as cracks. It becomes the picture's colour, and the part over it is solved again so
    // the still stays the same (never the face's clean skin: it is meant to differ from the picture under hair)
    let nb = 0;
    for (let q = 0; q < N && solid; q++) {
      const i = q * 4; if (Math.max(m[i], m[i + 1], m[i + 2]) < 90) continue;
      // from the top: the parts that half cover, down to the first that covers (u)
      let t = 1, u = -1, j = -1, wj = 0;
      for (let k = L - 1; k >= 0; k--) {
        const a = effA(k, q); if (a <= 0.02) continue;
        if (a >= 0.9) { u = k; break; }
        if (free[k] && t * a > wj) { j = k; wj = t * a; }   // the half cover that weighs most takes up the change
        t *= 1 - a;
      }
      if (u < 0 || j < 0 || t < 0.02 || t > 0.98 || !free[u] || skin[u]) continue;
      if (Math.max(P[u][i], P[u][i + 1], P[u][i + 2]) > 40) continue;
      const wu = t * effA(u, q), c3 = [0, 1, 2].map(c => P[j][i + c] - wu * (m[i + c] - P[u][i + c]) / wj);
      if (c3.some(v => v < -3 || v > 258)) continue;
      for (let c = 0; c < 3; c++) { P[u][i + c] = m[i + c]; P[j][i + c] = clamp(Math.round(c3[c]), 0, 255); } nb++;
    }
    if (nb) log(`  rest lock: ${nb} px of black under a part that half covers it made the picture's colour`);
    // last, pixel for pixel: wherever the still is still off the picture (a sliver of the model's white hair left on
    // the forehead, which no step above took), the top part there is recoloured so that it is not. A 64 px cell's
    // mean hides a sliver like that; a close-up does not
    let nf = 0;
    for (let q = 0; q < N; q++) {
      const i = q * 4; if (OV.some(o => o && o[i + 3])) continue;
      comp(q, L, C); if (Math.max(Math.abs(C[0] - m[i]), Math.abs(C[1] - m[i + 1]), Math.abs(C[2] - m[i + 2])) <= 16) continue;
      let T = -1; for (let k = L - 1; k >= 0; k--) if (effA(k, q) > 0.02) { T = k; break; }
      if (T < 0 || !free[T]) continue; const a = effA(T, q); if (a < 0.5) continue;
      comp(q, T, B); const c3 = [0, 1, 2].map(c => (m[i + c] - (1 - a) * B[c]) / a);
      if (c3.some(v => v < -3 || v > 258)) continue;
      for (let c = 0; c < 3; c++) P[T][i + c] = clamp(Math.round(c3[c]), 0, 255); nf++;
    }
    if (nf) log(`  rest lock: ${nf} px still off the picture recoloured on the part on top`); }
  const over = [];
  for (const [k, n] of order.entries()) if (OV[k]) { let c = 0; for (let p = 0; p < N; p++) if (OV[k][p * 4 + 3]) c++; if (c) { raw[`${n}_over`] = OV[k]; over.push(`${n}_over`); log(`  rest lock: ${c} px of ${n} over the parts above it → ${n}_over`); } }
  return { bg, stats, over };
}

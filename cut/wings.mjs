// Several wings from one root (a seraph's six, a moth's four), and a part's fire.
//  wingPairs: the wings part cut into pairs by the angle they leave the root at (each pair beats on its own, a little
//             after the one above), the root found where the wings meet behind the body
//  firePart:  the flames of a part (bright, warm, saturated) as a layer drawn again over it, added: the runtime
//             flickers it and makes it waver like heat; frozen it is invisible, so the rig at rest stays the picture
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// the root: on the middle line, the height from which the wings leave at the most clearly separate angles
export function wingRoot(D, W, H) {
  let best = [W / 2, H / 2], bs = -1;
  for (let y = Math.round(H * 0.25); y <= H * 0.75; y += Math.round(H / 120)) {
    const { cuts, depth } = angles(D, W, H, [W / 2, y], 6);
    const sc = cuts.length * 10 + depth;
    if (sc > bs) { bs = sc; best = [W / 2, y]; }
  }
  return best;
}

function angles(D, W, H, [rx, ry], step) {
  const BINS = 180, hist = new Float64Array(BINS), ang = (x, y) => Math.atan2(Math.abs(x - rx), -(y - ry)) * 180 / Math.PI;
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    const i = (y * W + x) * 4; if (D[i + 3] < 128) continue;
    const r = Math.hypot(x - rx, y - ry); if (r < W * 0.12) continue;
    hist[Math.min(BINS - 1, Math.floor(ang(x, y)))] += r;
  }
  const sm = hist.map((_, i) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) if (i + k >= 0 && i + k < BINS) { s += hist[i + k]; n++; } return s / n; });
  const mx = Math.max(...sm), cuts = []; let depth = 0;
  for (let i = 8; i < BINS - 8; i++) {
    if (sm[i] > sm[i - 1] || sm[i] > sm[i + 1]) continue;
    const l = Math.max(...sm.slice(Math.max(0, i - 40), i)), r = Math.max(...sm.slice(i + 1, i + 41));
    if (sm[i] < 0.45 * Math.min(l, r) && Math.min(l, r) > 0.15 * mx && (!cuts.length || i - cuts.at(-1) > 12)) { cuts.push(i); depth += 1 - sm[i] / Math.min(l, r); }
  }
  return { cuts, depth, ang };
}

// D: the wings to cut; drawn: the wings as the model drew them (their gaps are clean; D may have been grown over them)
export function wingPairs(D, W, H, root, { log = console.error, drawn = D } = {}) {
  const [rx, ry] = root, BINS = 180, hist = new Float64Array(BINS);
  // angle off straight up, 0…180°, the same for both sides (a pair is mirrored)
  const ang = (x, y) => Math.atan2(Math.abs(x - rx), -(y - ry)) * 180 / Math.PI;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const i = (y * W + x) * 4; if (drawn[i + 3] < 128) continue;
    const r = Math.hypot(x - rx, y - ry); if (r < W * 0.12) continue;   // near the root every wing overlaps
    hist[Math.min(BINS - 1, Math.floor(ang(x, y)))] += r;          // far out, where the wings are apart, counts more
  }
  const sm = hist.map((_, i) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) if (i + k >= 0 && i + k < BINS) { s += hist[i + k]; n++; } return s / n; });
  const mx = Math.max(...sm);
  // the gaps between wings: local minima well below the wings on both sides of them
  const cuts = [];
  for (let i = 8; i < BINS - 8; i++) {
    if (sm[i] > sm[i - 1] || sm[i] > sm[i + 1]) continue;
    const l = Math.max(...sm.slice(Math.max(0, i - 40), i)), r = Math.max(...sm.slice(i + 1, i + 41));
    if (sm[i] < 0.45 * Math.min(l, r) && Math.min(l, r) > 0.15 * mx && (!cuts.length || i - cuts.at(-1) > 12)) cuts.push(i);
  }
  const pairOf = a => cuts.filter(c => a >= c).length;
  const n = cuts.length + 1, out = Array.from({ length: n }, () => Buffer.alloc(W * H * 4));
  let half = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; if (!D[i + 3]) continue;
    D.copy(out[pairOf(ang(x, y))], i, i, i + 4);
    half = Math.max(half, Math.abs(x - rx));
  }
  log(`  wings: ${n} pairs from the root (${Math.round(rx)}, ${Math.round(ry)}), cut at ${cuts.join('°, ')}°`);
  return { pairs: out, half, pairOf: (x, y) => pairOf(ang(x, y)) };
}

export function firePart(D, W, H) {
  const out = Buffer.alloc(W * H * 4); let n = 0;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4; if (D[i + 3] < 128) continue;
    const r = D[i], g = D[i + 1], b = D[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
    let h = 0; if (mx > mn) { h = mx === r ? 60 * ((g - b) / (mx - mn)) : mx === g ? 60 * (2 + (b - r) / (mx - mn)) : 60 * (4 + (r - g) / (mx - mn)); if (h < 0) h += 360; }
    if (h < 12 || h > 58) continue;
    const k = clamp((mx - 150) / 80, 0, 1) * clamp((s - 0.3) / 0.3, 0, 1); if (k < 0.05) continue;
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = Math.round(255 * k * D[i + 3] / 255); n++;
  }
  return n ? out : null;
}

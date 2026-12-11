// The layers behind the picture, for the official site's 2.5D (a layered depth image).
// The site draws the picture as a surface that follows its depth map and tears it where the depth jumps (an
// edge between a near thing and what is behind it) instead of stretching it. What a tear reveals is drawn from
// these layers: the same picture with everything nearer than a threshold taken out and repainted from what is
// around it (colour and depth, push-pull filling), so a tear shows the floor, wall or sky that was behind.
// The thresholds are chosen where the depth edges are: each one is put where it separates the two sides of the
// most edges not yet separated, so every edge has a layer in which its near side is gone.
// Free (no model calls). Usage: node site/ldi.mjs <picture> <depth> <outPrefix> [--layers 3]
//   → <outPrefix>-<i>.webp (colour) and <outPrefix>-<i>-depth.webp (white = near), farthest first, and the
//     thresholds as JSON on stdout.
import sharp from 'sharp';

// push-pull: fill V (C channels) where conf = 0 from the pixels where conf = 1
export function pushPull(V, conf, W, H, C) {
  const levels = [{ V, conf, w: W, h: H }];
  while (levels.at(-1).w > 1 || levels.at(-1).h > 1) {
    const L = levels.at(-1), w = Math.max(1, Math.ceil(L.w / 2)), h = Math.max(1, Math.ceil(L.h / 2));
    const V2 = new Float32Array(w * h * C), c2 = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sc = 0; const o = y * w + x;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const X = 2 * x + dx, Y = 2 * y + dy; if (X >= L.w || Y >= L.h) continue;
        const j = Y * L.w + X, c = L.conf[j]; if (!c) continue;
        sc += c; for (let k = 0; k < C; k++) V2[o * C + k] += c * L.V[j * C + k];
      }
      if (sc > 0) for (let k = 0; k < C; k++) V2[o * C + k] /= sc;
      c2[o] = Math.min(1, sc);
    }
    levels.push({ V: V2, conf: c2, w, h });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], U = levels[l + 1];
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const o = y * L.w + x, c = L.conf[o]; if (c >= 1) continue;
      const fx = Math.min(U.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(U.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(U.w - 1, x0 + 1), y1 = Math.min(U.h - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
      for (let k = 0; k < C; k++) {
        const s = (U.V[(y0 * U.w + x0) * C + k] * (1 - ax) + U.V[(y0 * U.w + x1) * C + k] * ax) * (1 - ay) + (U.V[(y1 * U.w + x0) * C + k] * (1 - ax) + U.V[(y1 * U.w + x1) * C + k] * ax) * ay;
        L.V[o * C + k] = c * L.V[o * C + k] + (1 - c) * s;
      }
      L.conf[o] = 1;
    }
  }
  return V;
}

// a box blur (three passes ≈ Gaussian) of the repainted pixels only; the picture's own pixels stay as they are
export function smoothHoles(V, hole, W, H, C, r) {
  const tmp = new Float32Array(V.length), src = new Float32Array(V);
  const pass = (from, to, horiz) => {
    const n = horiz ? W : H, lines = horiz ? H : W, acc = new Float64Array(C);
    for (let l = 0; l < lines; l++) {
      const at = k => (horiz ? l * W + k : k * W + l) * C;
      acc.fill(0);
      for (let k = -r; k <= r; k++) { const q = at(Math.min(n - 1, Math.max(0, k))); for (let c = 0; c < C; c++) acc[c] += from[q + c]; }
      for (let k = 0; k < n; k++) {
        const o = at(k); for (let c = 0; c < C; c++) to[o + c] = acc[c] / (2 * r + 1);
        const qa = at(Math.min(n - 1, k + r + 1)), qr = at(Math.max(0, k - r)); for (let c = 0; c < C; c++) acc[c] += from[qa + c] - from[qr + c];
      }
    }
  };
  let a = src, b = tmp;
  for (let i = 0; i < 3; i++) { pass(a, b, true); pass(b, a, false); }
  for (let p = 0; p < W * H; p++) if (hole[p]) for (let c = 0; c < C; c++) V[p * C + c] = a[p * C + c];
}

export async function backLayers(picFile, depthFile, outPrefix, { layers = 3, step = 0.06, margin = 0.025, grow = 3 } = {}) {
  const { data: pic, info } = await sharp(picFile).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const { data: dep } = await sharp(depthFile).resize(W, H, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const d = new Float32Array(N); for (let i = 0; i < N; i++) d[i] = dep[i] / 255;

  // the depth edges, as (far, near) pairs: a step of more than `step` within 2 pixels
  const edges = [];
  for (let y = 2; y < H - 2; y += 3) for (let x = 2; x < W - 2; x += 3) {
    let lo = 1, hi = 0;
    for (let dy = -2; dy <= 2; dy += 2) for (let dx = -2; dx <= 2; dx += 2) { const v = d[(y + dy) * W + x + dx]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo > step) edges.push([lo, hi]);
  }
  // thresholds, greedily: each splits the most edges not yet split (with a margin on both sides)
  const T = [], split = new Uint8Array(edges.length);
  for (let k = 0; k < layers; k++) {
    // the middle of the run of thresholds that split the most: as far from both sides as it can be
    let bestN = 0, run = [];
    for (let t = 0.03; t <= 0.97; t += 0.01) {
      let n = 0; for (let e = 0; e < edges.length; e++) if (!split[e] && edges[e][0] + margin < t && t < edges[e][1] - margin) n++;
      if (n > bestN) { bestN = n; run = [t]; } else if (n === bestN && n > 0 && run.length && Math.abs(t - 0.01 - run.at(-1)) < 1e-6) run.push(t);
    }
    const best = run.length ? run[run.length >> 1] : -1;
    if (best < 0 || bestN < edges.length * 0.01) break;
    T.push(+best.toFixed(2));
    for (let e = 0; e < edges.length; e++) if (edges[e][0] + margin < best && best < edges[e][1] - margin) split[e] = 1;
  }
  T.sort((a, b) => a - b);

  const out = [];
  for (const [i, t] of T.entries()) {
    // take out everything nearer than t (and a few pixels around it: its anti-aliased fringe), repaint from the rest
    let hole = new Uint8Array(N); for (let p = 0; p < N; p++) hole[p] = d[p] > t ? 1 : 0;
    for (let g = 0; g < grow; g++) {
      const h2 = new Uint8Array(hole);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (!hole[p] && (hole[p - 1] || hole[p + 1] || hole[p - W] || hole[p + W])) h2[p] = 1; }
      hole = h2;
    }
    const V = new Float32Array(N * 4), conf = new Float32Array(N);
    for (let p = 0; p < N; p++) { V[p * 4] = pic[p * 3]; V[p * 4 + 1] = pic[p * 3 + 1]; V[p * 4 + 2] = pic[p * 3 + 2]; V[p * 4 + 3] = d[p]; conf[p] = hole[p] ? 0 : 1; }
    pushPull(V, conf, W, H, 4);
    smoothHoles(V, hole, W, H, 4, 6);   // push-pull leaves faint blocks; soften the repainted part only
    const rgb = Buffer.alloc(N * 3), dd = Buffer.alloc(N);
    let n = 0;
    for (let p = 0; p < N; p++) {
      for (let k = 0; k < 3; k++) rgb[p * 3 + k] = Math.max(0, Math.min(255, Math.round(V[p * 4 + k])));
      dd[p] = Math.round(255 * Math.max(0, Math.min(d[p], V[p * 4 + 3])));   // never nearer than the picture
      n += hole[p];
    }
    await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 86, effort: 5 }).toFile(`${outPrefix}-${i}.webp`);
    await sharp(dd, { raw: { width: W, height: H, channels: 1 } }).webp({ quality: 92 }).toFile(`${outPrefix}-${i}-depth.webp`);
    out.push({ t, repainted: +(n / N).toFixed(3) });
  }
  return { width: W, height: H, edges: edges.length, layers: out };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2), li = a.indexOf('--layers');
  console.log(JSON.stringify(await backLayers(a[0], a[1], a[2], { layers: li > 0 ? Number(a[li + 1]) : 3 })));
}

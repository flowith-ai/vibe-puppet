// Head turns between the front hair, the face and the neck. A turn moves the front hair (nearer) further than the face,
// and the face further than the neck, so what each one covered at rest shows at its edges. Two things went wrong there:
//  1. the front hair's mask ran a few pixels over the face's edge, the jaw line and the collar, and the lock painted
//     them as the picture has them: the hair carried a piece of the jaw line and of the collar's gold trim away with it
//     (a second line beside the jaw, the trim twice). Trim: near its holes, the front part lets go of every pixel where
//     what is under it is already the picture there, and of every pixel the picture shows as something other than
//     hair (an outline, skin, the black and gold of a collar: not a light, colourless grey), which the face or the body
//     under it takes over with the picture's colour (unchanged at rest)
//  2. behind it, the back hair as the model redrew it (whiter, other strands) showed as a pale sliver down the side of
//     the neck. Underlay: where the front part covers the back one near its holes, the back part takes the picture's
//     pixels (the same hair, a little further over)
// At rest nothing changes. Runs again safely.
// Usage: node cut/underlay.mjs <puppetDir> --box x,y,w,h [--part back_hair] [--front front_hair] [--band 64] [--trim 16] [--shade]
//   box: around the face and the neck (canvas px); inside it, where the front part is see-through is a hole
//   band: how far from a hole the back part is given the picture (px); trim: how far from a hole the front part may let
//   go (px; 0: no trim). Pixels a part above the front one covers at rest (an earring) are left alone
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';

const dir = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
if (!dir || !arg('box')) { console.error('usage: underlay.mjs <puppetDir> --box x,y,w,h [--part back_hair] [--front front_hair] [--band 64] [--trim 16]'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(path.join(dir, 'puppet.json'), 'utf8'));
const BAND = Number(arg('band', 64)), TRIM = Number(arg('trim', 16));
const backP = data.parts.find(q => q.id === arg('part', 'back_hair')), frontP = data.parts.find(q => q.id === arg('front', 'front_hair'));
const { data: M, info: MI } = await sharp(path.join(dir, 'master.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = MI.width, H = MI.height;
const load = async p => {   // a part at canvas scale: { d: RGBA, w, h }
  const { data: d, info } = await sharp(path.join(dir, p.src)).ensureAlpha().resize(p.w, p.h, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  return { d, w: info.width, h: info.height };
};
const at = (p, L, X, Y) => { const x = X - p.x, y = Y - p.y; return x >= 0 && y >= 0 && x < L.w && y < L.h ? (y * L.w + x) * 4 : -1; };
const [bx, by, bw, bh] = arg('box').split(',').map(Number);
const x0 = Math.max(0, bx), y0 = Math.max(0, by), x1 = Math.min(W, bx + bw), y1 = Math.min(H, by + bh);
const FL = await load(frontP);
// above the front part (earrings, a halo over the hair): left alone
const above = new Uint8Array(W * H);
for (const q of data.parts) if ((q.z ?? 0) > (frontP.z ?? 0)) { const L = await load(q); for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) { const j = at(q, L, X, Y); if (j >= 0 && L.d[j + 3] > 25) above[Y * W + X] = 1; } }
// holes of the front part inside the box, and each pixel's distance to one (chessboard, two passes)
function holes() {
  const hole = new Uint8Array(W * H), D = new Float32Array(W * H).fill(1e9);
  for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) { const j = at(frontP, FL, X, Y), i = Y * W + X; if (j < 0 || FL.d[j + 3] <= 25) { hole[i] = 1; D[i] = 0; } }
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; if (x > x0) D[i] = Math.min(D[i], D[i - 1] + 1); if (y > y0) D[i] = Math.min(D[i], D[i - W] + 1); if (x > x0 && y > y0) D[i] = Math.min(D[i], D[i - W - 1] + 1.414); if (x < x1 - 1 && y > y0) D[i] = Math.min(D[i], D[i - W + 1] + 1.414); }
  for (let y = y1 - 1; y >= y0; y--) for (let x = x1 - 1; x >= x0; x--) { const i = y * W + x; if (x < x1 - 1) D[i] = Math.min(D[i], D[i + 1] + 1); if (y < y1 - 1) D[i] = Math.min(D[i], D[i + W] + 1); if (x < x1 - 1 && y < y1 - 1) D[i] = Math.min(D[i], D[i + W + 1] + 1.414); if (x > x0 && y < y1 - 1) D[i] = Math.min(D[i], D[i + W - 1] + 1.414); }
  return { hole, D };
}
const save = async (p, L) => { const f = path.join(dir, p.src), tmp = f + '.tmp.webp'; await sharp(L.d, { raw: { width: L.w, height: L.h, channels: 4 } }).webp({ lossless: true }).toFile(tmp); fs.renameSync(tmp, f); };
if ((await sharp(path.join(dir, frontP.src)).metadata()).width !== frontP.w || (await sharp(path.join(dir, backP.src)).metadata()).width !== backP.w) { console.error('the parts are not at canvas scale'); process.exit(1); }

// 1. trim: what the parts under the front one show at rest (the hair behind, the wings, the body, the face; not the
//    eyes and mouth, which have states), alpha-over in z order
let trimmed = 0;
if (TRIM > 0) {
  const { D } = holes(), under = [];
  for (const q of [...data.parts].sort((a, b) => (a.z ?? 0) - (b.z ?? 0))) if ((q.z ?? 0) < (frontP.z ?? 0) && ['hair', 'wings', 'body', 'headWing', 'face'].includes(q.role)) under.push({ q, L: await load(q) });
  const hairLike = m => { const mx = Math.max(M[m], M[m + 1], M[m + 2]), mn = Math.min(M[m], M[m + 1], M[m + 2]); return mx - mn < 22 && (M[m] + M[m + 1] + M[m + 2]) / 3 > 90; };
  const taken = new Set();
  for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) {
    const i = Y * W + X, jf = at(frontP, FL, X, Y); if (jf < 0 || FL.d[jf + 3] <= 25 || above[i] || D[i] > TRIM) continue;
    let r = 0, g = 0, b = 0, a = 0;
    for (const { q, L } of under) { const j = at(q, L, X, Y); if (j < 0) continue; const k = L.d[j + 3] / 255; r = L.d[j] * k + r * (1 - k); g = L.d[j + 1] * k + g * (1 - k); b = L.d[j + 2] * k + b * (1 - k); a = k + a * (1 - k); }
    const m = i * 3;
    if (a > 0.98 && Math.max(Math.abs(r - M[m]), Math.abs(g - M[m + 1]), Math.abs(b - M[m + 2])) <= 12) { FL.d[jf + 3] = 0; trimmed++; continue; }
    if (hairLike(m)) continue;
    // not hair: the face or the body under it (the topmost of them that is solid there) takes it
    // (made solid where its own edge was soft: the outer half of the jaw line stayed in the hair, a ragged dark edge)
    let top = null; for (const u of under) { if (u.q.role !== 'face' && u.q.role !== 'body') continue; const j = at(u.q, u.L, X, Y); if (j >= 0 && u.L.d[j + 3] > 25) top = { u, j }; }
    if (!top) continue;
    // nothing between that part and the front one may show here (it would cover the picture's colour)
    let covered = false; for (const u of under) { if ((u.q.z ?? 0) <= (top.u.q.z ?? 0)) continue; const j = at(u.q, u.L, X, Y); if (j >= 0 && u.L.d[j + 3] > 25) covered = true; }
    if (covered) continue;
    top.u.L.d[top.j] = M[m]; top.u.L.d[top.j + 1] = M[m + 1]; top.u.L.d[top.j + 2] = M[m + 2]; top.u.L.d[top.j + 3] = 255; taken.add(top.u);
    FL.d[jf + 3] = 0; trimmed++;
  }
  if (trimmed) await save(frontP, FL);
  for (const u of taken) await save(u.q, u.L);
}
// 2. underlay: the back part takes the picture where the front part covers it, near a hole. Where the front part is
//    see-through in part (its soft edge) and the back one is right under it, both take the picture's colour (so the
//    two together still give the picture at rest)
const { hole, D } = holes(), BL = await load(backP);
const between = [];
for (const q of data.parts) if ((q.z ?? 0) > (backP.z ?? 0) && (q.z ?? 0) < (frontP.z ?? 0)) between.push({ q, L: await load(q) });
let n = 0, soft = 0;
for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) {
  const i = Y * W + X, jf = at(frontP, FL, X, Y), jb = at(backP, BL, X, Y);
  if (jb < 0 || jf < 0 || above[i] || hole[i] || D[i] > BAND) continue;
  const m = i * 3, fa = FL.d[jf + 3];
  if (fa < 230) {
    if (between.some(({ q, L }) => { const j = at(q, L, X, Y); return j >= 0 && L.d[j + 3] > 25; })) continue;
    FL.d[jf] = M[m]; FL.d[jf + 1] = M[m + 1]; FL.d[jf + 2] = M[m + 2]; soft++;
  }
  BL.d[jb] = M[m]; BL.d[jb + 1] = M[m + 1]; BL.d[jb + 2] = M[m + 2]; BL.d[jb + 3] = 255; n++;
}
// behind the holes (the face, the neck) the back part is still the model's (pale) hair; a turn moves it out past the
// neck's edge. Each row: the first 40 px into a hole take the hair just outside it, mirrored (strands keep running)
const MIR = 40; let mirrored = 0;
for (let Y = y0; Y < y1; Y++) {
  let X = x0;
  while (X < x1) {
    if (!hole[Y * W + X]) { X++; continue; }
    let e = X; while (e + 1 < x1 && hole[Y * W + e + 1]) e++;
    for (let x = X; x <= e; x++) {
      const dl = x - X, dr = e - x, d = Math.min(dl, dr); if (d >= MIR) continue;
      const src = dl <= dr ? X - 1 - dl : e + 1 + dr; if (src < x0 || src >= x1 || hole[Y * W + src] || above[Y * W + src]) continue;
      const jb = at(backP, BL, x, Y), js = at(backP, BL, src, Y); if (jb < 0 || js < 0) continue;
      // only where it is hidden at rest (the face or the neck solid over it)
      if (!between.some(({ q, L }) => { const j = at(q, L, x, Y); return j >= 0 && L.d[j + 3] > 250; })) continue;
      BL.d[jb] = BL.d[js]; BL.d[jb + 1] = BL.d[js + 1]; BL.d[jb + 2] = BL.d[js + 2]; BL.d[jb + 3] = 255; mirrored++;
    }
    X = e + 1;
  }
}
await save(backP, BL); if (soft) await save(frontP, FL);
// 3. shade (--shade): the body's neck under the face, where it shows when the face turns over it: the colour just
//    under the jaw (its shadow), carried up each column, so a turn shows more of that shadow, not a pale wedge of
//    whatever the hidden neck was filled with. Only skin-coloured shadow is carried (not an outline, not a collar)
let shaded = 0;
if (process.argv.includes('--shade')) {
  const bodyP = data.parts.find(q => q.role === 'body'), faceP = data.parts.find(q => q.role === 'face');
  const BD = await load(bodyP), FC = await load(faceP), UP = 60;
  const fa = (X, Y) => { const j = at(faceP, FC, X, Y); return j < 0 ? 0 : FC.d[j + 3]; };
  // the shadow under the jaw in each column, then a median over the columns either side (one column catching a
  // highlight drew a pale stripe up the hidden neck)
  const edges = [];
  for (let X = x0; X < x1; X++) for (let Y = y0 + 1; Y < y1 - 4; Y++) {
    if (!(fa(X, Y - 1) > 250 && fa(X, Y) <= 250)) continue;        // the face's lower edge in this column
    const jb0 = at(bodyP, BD, X, Y + 3); if (jb0 < 0 || BD.d[jb0 + 3] < 250) continue;
    let c = null; for (let k = 3; k <= 8; k++) { const m = ((Y + k) * W + X) * 3, mx = Math.max(M[m], M[m + 1], M[m + 2]), mn = Math.min(M[m], M[m + 1], M[m + 2]), lum = (M[m] + M[m + 1] + M[m + 2]) / 3;
      if (lum > 70 && mx - mn < 90 && M[m] >= M[m + 2]) { c = [M[m], M[m + 1], M[m + 2]]; break; } }
    if (c) edges.push({ X, Y, c });
  }
  const med = a => a.sort((p, q) => p - q)[a.length >> 1];
  for (const E of edges) {
    const nb = edges.filter(F => Math.abs(F.X - E.X) <= 6 && Math.abs(F.Y - E.Y) <= 12), c = [0, 1, 2].map(k => med(nb.map(F => F.c[k])));
    const { X, Y } = E;
    for (let k = 1; k <= UP; k++) { const Yk = Y - k, j = at(bodyP, BD, X, Yk); if (j < 0 || BD.d[j + 3] < 250 || fa(X, Yk) <= 250) break;
      BD.d[j] = c[0]; BD.d[j + 1] = c[1]; BD.d[j + 2] = c[2]; shaded++; }
    // and under the jaw's soft edge (partly see-through at rest): only where the hidden neck is lighter than the
    // shadow (it showed as a dotted pale line along the jaw); the rest still within the audit's tolerance
    const lc = (c[0] + c[1] + c[2]) / 3;
    for (let k = 0; k < 4 && fa(X, Y + k) > 0; k++) { const j = at(bodyP, BD, X, Y + k); if (j < 0 || BD.d[j + 3] < 250) continue;
      if ((BD.d[j] + BD.d[j + 1] + BD.d[j + 2]) / 3 > lc + 15) { BD.d[j] = c[0]; BD.d[j + 1] = c[1]; BD.d[j + 2] = c[2]; shaded++; } }
  }
  if (shaded) await save(bodyP, BD);
}
console.log(JSON.stringify({ front: frontP.id, trimmed, back: backP.id, underlaid: n, softEdge: soft, mirrored, shaded, band: BAND }));

// A pendant (an earring, a charm) cut out of the part it is painted on, so it can swing about its hook.
// The pendant's pixels are the picture's own (the rig at rest stays the picture); under it, the part it was painted
// on is filled down its strands (vertically, the way hair runs) so a swing shows hair, not a hole.
// Usage: node cut/pendant.mjs <puppetDir> --id earring_l --box x,y,w,h --pivot x,y [--under front_hair] [--off]
//   box: a generous box around the pendant (canvas pixels); pivot: where it hangs from (the hook)
//   the pendant is told from what is around it by colour: metal and gems (saturated), and the dark outline next to
//   them; each row is filled between its outermost pendant pixels (a cage's bars take what is seen through them)
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const dir = process.argv[2], arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
const id = arg('id'), underId = arg('under') || 'front_hair';
if (!dir || !id) { console.error('usage: pendant.mjs <puppetDir> --id <id> --box x,y,w,h --pivot x,y [--under front_hair] [--off]'); process.exit(1); }
const pj = path.join(dir, 'puppet.json'), data = JSON.parse(fs.readFileSync(pj, 'utf8'));
const old = data.parts.find(p => p.id === id);
const under = data.parts.find(p => p.id === underId);
// the part under it is restored from its copy before the pendant was first cut out (so this can run again)
const keep = path.join(dir, 'rig', `${underId}.before-pendants.webp`);
if (process.argv.includes('--off')) {
  data.parts = data.parts.filter(p => p.id !== id); fs.writeFileSync(pj, JSON.stringify(data, null, 1));
  console.log(`${id} off (${underId} keeps its fill; restore it from ${keep} when no pendant is left)`); process.exit(0);
}
const [bx, by, bw, bh] = arg('box').split(',').map(Number), [px, py] = arg('pivot').split(',').map(Number);
const { data: M, info: MI } = await sharp(path.join(dir, 'master.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = MI.width, at = (x, y) => (y * W + x) * 3;

// 1. pendant pixels: saturated (metal, gems), then the dark outline within 3 px of them
const sat = new Uint8Array(bw * bh), mask = new Uint8Array(bw * bh);
for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
  const i = at(bx + x, by + y), r = M[i], g = M[i + 1], b = M[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if ((r > b + 80 && mx - mn > 80) || (r > g + 90 && r > 100)) sat[y * bw + x] = 1;   // gold, a red gem (not skin)
}
for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
  if (sat[y * bw + x]) { mask[y * bw + x] = 1; continue; }
  const i = at(bx + x, by + y), l = 0.3 * M[i] + 0.59 * M[i + 1] + 0.11 * M[i + 2]; if (l > 95) continue;
  let near = false; for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < bw && Y < bh && sat[Y * bw + X]) { near = true; break; } }
  if (near) mask[y * bw + x] = 1;
}
// 2. each row filled between its outermost metal pixels (an outline next to the hook — the ear lobe's — is not
//    the pendant: spanned to it, a stub of it swung with the earring), then two pixels more all round
for (let y = 0; y < bh; y++) { let a = -1, b = -1; for (let x = 0; x < bw; x++) if (sat[y * bw + x]) { if (a < 0) a = x; b = x; } if (a >= 0) for (let x = a; x <= b; x++) mask[y * bw + x] = 1;
  for (let x = 0; x < bw; x++) if (mask[y * bw + x] && !sat[y * bw + x] && (a < 0 || x < a - 3 || x > b + 3)) mask[y * bw + x] = 0; }
const grow = (m, n) => { let cur = m; for (let k = 0; k < n; k++) { const nx = new Uint8Array(cur); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (!cur[y * bw + x]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < bw && Y < bh && cur[Y * bw + X]) { nx[y * bw + x] = 1; break; } } cur = nx; } return cur; };
const pm = grow(mask, 2);
// and the dark of its outline or shadow just outside that (a cage's widest ring): left on the part under it, it stayed
// behind as a line when the pendant swung
{ const near = grow(pm, 4); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const k = y * bw + x; if (pm[k] || !near[k]) continue; const i = at(bx + x, by + y); if (0.3 * M[i] + 0.59 * M[i + 1] + 0.11 * M[i + 2] < 120) pm[k] = 1; } }
let x0 = bw, y0 = bh, x1 = -1, y1 = -1, n = 0;
for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (pm[y * bw + x]) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
if (!n) throw new Error('no pendant found in the box');
const tw = x1 - x0 + 1, th = y1 - y0 + 1, tex = Buffer.alloc(tw * th * 4);
for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const m = pm[(y + y0) * bw + x + x0]; if (!m) continue; const i = at(bx + x0 + x, by + y0 + y), j = (y * tw + x) * 4; tex[j] = M[i]; tex[j + 1] = M[i + 1]; tex[j + 2] = M[i + 2]; tex[j + 3] = 255; }
const src = `rig/${id}.webp`;
await sharp(tex, { raw: { width: tw, height: th, channels: 4 } }).webp({ lossless: true }).toFile(path.join(dir, src));

// 3. the part under it: filled down its strands where the pendant is (exactly there: around it, it stays the picture)
if (!fs.existsSync(keep)) fs.copyFileSync(path.join(dir, under.src), keep);
const U = await sharp(path.join(dir, under.src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const ud = U.data, uw = U.info.width, uh = U.info.height, sx = uw / under.w, sy = uh / under.h;
const hole = pm, inHole = (X, Y) => { const x = X - bx, y = Y - by; return x >= 0 && y >= 0 && x < bw && y < bh && hole[y * bw + x]; };
let filled = 0;
// filled from its edge inwards, a ring at a time, from the hair around it (light strands only while there are any:
// the ear and the jaw's outline next to a hook would bleed dark into it), the strands' own direction (down) weighing
// twice. A swing only ever shows a few pixels inside the edge, and there it continues the hair around it
const hx0 = Math.max(0, Math.floor((bx - under.x) * sx)), hy0 = Math.max(0, Math.floor((by - under.y) * sy));
const hx1 = Math.min(uw - 1, Math.ceil((bx + bw - under.x) * sx)), hy1 = Math.min(uh - 1, Math.ceil((by + bh - under.y) * sy));
const todo = new Uint8Array(uw * uh);
for (let y = hy0; y <= hy1; y++) for (let x = hx0; x <= hx1; x++) { const X = Math.floor(under.x + x / sx), Y = Math.floor(under.y + y / sy); if (inHole(X, Y) && ud[(y * uw + x) * 4 + 3]) todo[y * uw + x] = 1; }
const light = j => { const r = ud[j], g = ud[j + 1], b = ud[j + 2]; return ud[j + 3] >= 230 && 0.3 * r + 0.59 * g + 0.11 * b > 110 && Math.max(r, g, b) - Math.min(r, g, b) < 45; };
for (let pass = 0, left = 1; left && pass < 400; pass++) {
  const strict = pass < 300, done = [];
  left = 0;
  for (let y = hy0; y <= hy1; y++) for (let x = hx0; x <= hx1; x++) {
    const k = y * uw + x; if (!todo[k]) continue; left++;
    let sw = 0; const acc = [0, 0, 0];
    for (const [dx, dy, w] of [[0, -1, 2], [0, 1, 2], [-1, 0, 1], [1, 0, 1], [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7]]) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= uw || Y >= uh || todo[Y * uw + X]) continue;
      const j = (Y * uw + X) * 4; if (ud[j + 3] < 230 || (strict && !light(j))) continue;
      for (let c = 0; c < 3; c++) acc[c] += ud[j + c] * w; sw += w;
    }
    if (sw >= 1.5 || (!strict && sw > 0)) done.push([k, acc.map(v => Math.round(v / sw))]);
  }
  for (const [k, c] of done) { const j = k * 4; ud[j] = c[0]; ud[j + 1] = c[1]; ud[j + 2] = c[2]; ud[j + 3] = 255; todo[k] = 0; filled++; }
  if (!done.length && !strict) break;
}
const tmp = path.join(dir, under.src + '.tmp.webp');
await sharp(ud, { raw: { width: uw, height: uh, channels: 4 } }).webp({ lossless: true }).toFile(tmp);
fs.renameSync(tmp, path.join(dir, under.src));

// 4. puppet.json: over the part it was painted on, turning with the head at the outline's depth
data.parts = data.parts.filter(p => p.id !== id);
const part = { id, x: bx + x0, y: by + y0, w: tw, h: th, role: 'pendant', z: (under.z ?? 12) + 0.2, src, group: 'head', depth: 0, pendant: { pivot: [px, py], len: +(by + y0 + th * 0.62 - py).toFixed(1) } };
data.parts.splice(data.parts.indexOf(under) + 1, 0, part);
fs.writeFileSync(pj, JSON.stringify(data, null, 1));
console.log(JSON.stringify({ id, box: [part.x, part.y, tw, th], px: n, pivot: [px, py], len: part.pendant.len, filled }));

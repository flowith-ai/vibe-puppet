// The picture's background taken back out of a locked part, so the part sits on any film background.
// A lock makes every pixel that shows at rest the picture's, and a thin part over the background (a halo's ring, the
// gaps between its rails, a flame's glow, the smoke off a wick) owns background pixels with it: on the picture's own
// grey they vanish, on any other background they show as grey boxes and specks. Here each pixel a little brighter than
// the background is split into a colour and an alpha that give the same pixel back over that background (so the rig
// at rest is still the picture, the audit's frozen still unchanged), and the background itself becomes clear.
// Darker pixels (outlines, a wick) and anything far from the background stay as they are.
// Usage: node cut/unbg.mjs <puppetDir> --parts halo,candle_flame [--bg r,g,b] [--soft 3,40] [--mode alpha] [--box x,y,w,h]
//   bg: the picture's background (default: its border's median); soft: how much brighter than the background (in
//   levels, the largest channel) a pixel starts to be the part's and is all the part's
//   --mode alpha: light over the background (a flame's glow), every pixel as see-through as it can be and still give the
//   same pixel back (the glow fades into any background; with soft, the brighter glow stayed opaque and showed the edge
//   of the box it was cut in). Not for a solid thing (a gold ring would turn see-through): limit it with --box (canvas px)
// Not for a part with large dark areas near the background's grey (a black dress): it would turn see-through.
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';

const dir = process.argv[2], arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
if (!dir || !arg('parts')) { console.error('usage: unbg.mjs <puppetDir> --parts a,b [--bg r,g,b] [--soft 3,40]'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(path.join(dir, 'puppet.json'), 'utf8'));
const [s0, s1] = (arg('soft') || '3,40').split(',').map(Number);
let B = arg('bg')?.split(',').map(Number);
if (!B) {   // the median of the picture's border
  const { data: M, info } = await sharp(path.join(dir, 'master.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const ch = [[], [], []], W = info.width, H = info.height, add = (x, y) => { const i = (y * W + x) * 3; for (let c = 0; c < 3; c++) ch[c].push(M[i + c]); };
  for (let x = 0; x < W; x += 4) { add(x, 2); add(x, H - 3); } for (let y = 0; y < H; y += 4) { add(2, y); add(W - 3, y); }
  B = ch.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
}
const MODE = arg('mode') || 'soft', BOX = arg('box')?.split(',').map(Number);
const ss = v => { const t = Math.max(0, Math.min(1, (v - s0) / (s1 - s0))); return t * t * (3 - 2 * t); };
for (const id of arg('parts').split(',')) {
  const p = data.parts.find(q => q.id === id); if (!p) { console.error(`no part ${id}`); continue; }
  const file = path.join(dir, p.src), { data: U, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let cleared = 0, soft = 0;
  const sx = info.width / p.w, sy = info.height / p.h;
  for (let i = 0; i < U.length; i += 4) {
    const a0 = U[i + 3] / 255; if (a0 === 0) continue;
    if (BOX) { const q = i / 4, X = p.x + (q % info.width) / sx, Y = p.y + Math.floor(q / info.width) / sy; if (X < BOX[0] || Y < BOX[1] || X >= BOX[0] + BOX[2] || Y >= BOX[1] + BOX[3]) continue; }
    if (MODE === 'alpha') {
      // a dark thing (a wick, an outline: no channel above the background) stays solid; a warm glow whose blue is
      // under the background's is light all the same (left solid, it showed as dots, and the rim light lit them)
      const lo2 = Math.min(U[i] - B[0], U[i + 1] - B[1], U[i + 2] - B[2]), hi2 = Math.max(U[i] - B[0], U[i + 1] - B[1], U[i + 2] - B[2]);
      if (lo2 < -8 && hi2 < 3) continue;
      // the least alpha that gives the pixel back over the background (each channel's colour within 0…255); a channel
      // under the background's asks for at most 0.5 (a glow pixel with no blue at all would have to be solid: a lone
      // dot the rim light lit; given back a few levels short in that one channel instead)
      const up = Math.max(0, ...[0, 1, 2].map(c => U[i + c] >= B[c] ? (U[i + c] - B[c]) / (255 - B[c]) : 0));
      const dn = Math.max(0, ...[0, 1, 2].map(c => U[i + c] < B[c] ? (B[c] - U[i + c]) / B[c] : 0));
      const k = Math.max(up, Math.min(dn, 0.5));
      if (k < 0.004) { U[i + 3] = 0; cleared++; continue; } if (k >= 1) continue;
      for (let c = 0; c < 3; c++) U[i + c] = Math.max(0, Math.min(255, Math.round(B[c] + (U[i + c] - B[c]) / k)));
      U[i + 3] = Math.round(a0 * k * 255); soft++; continue;
    }
    const d = Math.max(U[i] - B[0], U[i + 1] - B[1], U[i + 2] - B[2]), lo = Math.min(U[i] - B[0], U[i + 1] - B[1], U[i + 2] - B[2]);
    if (d < s0 && lo >= -8) { U[i + 3] = 0; cleared++; continue; }   // the background (and its noise)
    if (lo < -8 || d >= s1) continue;                       // darker than the background (an outline), or the part's own
    // never less alpha than it takes to give the pixel back (a pixel just over the background with a tiny k needs a colour past 255)
    const kmin = Math.max(...[0, 1, 2].map(c => U[i + c] >= B[c] ? (U[i + c] - B[c]) / (255 - B[c]) : (B[c] - U[i + c]) / B[c]));
    const k = Math.max(ss(d), kmin); if (k >= 1) continue;
    // C = k·F + (1 − k)·B over the background: F = B + (C − B) / k
    for (let c = 0; c < 3; c++) U[i + c] = Math.max(0, Math.min(255, Math.round(B[c] + (U[i + c] - B[c]) / k)));
    U[i + 3] = Math.round(a0 * k * 255); soft++;
  }
  const tmp = file + '.tmp.webp';
  await sharp(U, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ lossless: true }).toFile(tmp);
  fs.renameSync(tmp, file);
  console.log(JSON.stringify({ part: id, bg: B, cleared, soft }));
}

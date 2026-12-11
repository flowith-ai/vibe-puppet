// Join a big part cut in two boxes (cut.mjs --crop … --suffix _l / _r) into one: each half keeps its own side of a
// vertical seam, blended over a band where the boxes overlap. Usage: node cut/join.mjs <puppetDir> <part> [seamX] [band]
import sharp from 'sharp';
import path from 'path';
const [dir, part, sx, bw] = process.argv.slice(2);
const raw = n => sharp(path.join(dir, 'raw', `${n}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const L = await raw(`${part}_l`), R = await raw(`${part}_r`), W = L.info.width, H = L.info.height;
const seam = Number(sx ?? W / 2), band = Number(bw ?? 60), out = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const t = Math.max(0, Math.min(1, (x - seam + band / 2) / band)), i = (y * W + x) * 4;
  const aL = L.data[i + 3] * (1 - t), aR = R.data[i + 3] * t, a = aL + aR;
  if (a <= 0) continue;
  for (let c = 0; c < 3; c++) out[i + c] = Math.round((L.data[i + c] * aL + R.data[i + c] * aR) / a);
  out[i + 3] = Math.round(Math.min(255, a));
}
await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(dir, 'raw', `${part}.png`));
console.log(path.join(dir, 'raw', `${part}.png`));

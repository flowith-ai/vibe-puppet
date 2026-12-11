// Where the corners of the mouth are, in the closed mouth (canvas y) and in the open mouth the lip-sync stretches
// (y inside its picture), so the runtime opens the mouth from the closed mouth's corners instead of from the middle
// of its box: a smiling closed mouth has its corners well above its middle, and an open mouth hung from the middle
// sits low on the face. Per column, the darkest opaque pixel is the line; the corners are the median of the outer
// columns (more than 30 % of the width from the middle).
// Usage: node cut/mouth-corners.mjs <puppetDir>   (build-rig.mjs runs it too)
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export async function cornerY(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, ys = [];
  for (let x = 0; x < W; x++) {
    if (Math.abs(x - W / 2) <= W * 0.3) continue;
    let best = 1e9, by = -1;
    for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; if (data[i + 3] < 140) continue; const l = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; if (l < best) { best = l; by = y; } }
    if (by >= 0) ys.push(by);
  }
  ys.sort((a, b) => a - b);
  return ys.length ? ys[ys.length >> 1] : null;
}

export async function mouthCorners(dir) {
  const pj = path.join(dir, 'puppet.json'), data = JSON.parse(fs.readFileSync(pj, 'utf8'));
  const X = data.parts.find(p => p.viseme === 'X'), O = data.parts.find(p => p.id === data.mouth?.open);
  if (!X || !O) return null;
  const cx = await cornerY(path.join(dir, X.src)), co = await cornerY(path.join(dir, O.src));
  if (cx === null || co === null) return null;
  data.mouth.corners = { closed: X.y + cx, open: co };
  fs.writeFileSync(pj, JSON.stringify(data, null, 1));
  return data.mouth.corners;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(await mouthCorners(process.argv[2])));

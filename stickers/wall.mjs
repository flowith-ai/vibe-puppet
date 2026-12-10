// A sticker wall clip for films: the eight looping stickers on white chat tiles in a 3 × 3 grid (the middle one is a
// name badge), popping in one after another. Needs the frames kept by `node stickers/make.mjs <case> --keep`.
// Writes a clip dir (frames/ + clip.mp4 + clip.json) that a film can use in "clips".
// Usage: node stickers/wall.mjs cases/<case> <outDir> [--seconds 2] [--name VELA] [--w 1080 --h 1920]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';

const argv = process.argv.slice(2), dir = argv[0].replace(/\/$/, ''), out = argv[1];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const W = Number(opt('w', 1080)), H = Number(opt('h', 1920)), FPS = 30, N = Math.round(Number(opt('seconds', 2)) * FPS);
const name = opt('name', path.basename(dir).toUpperCase());
const ids = ['hi', 'yay', 'wink', 'huh', 'hmph', 'nod', 'no', 'night'];
const seqs = ids.map(id => { const d = path.join(dir, 'stickers', `.${id}-frames`); if (!fs.existsSync(d)) throw new Error(`no frames in ${d}: run stickers/make.mjs ${dir} --keep`); return fs.readdirSync(d).filter(f => f.endsWith('.png')).sort().map(f => path.join(d, f)); });
const cell = Math.floor(W * 0.305), gap = Math.floor(W * 0.022), gw = cell * 3 + gap * 2, x0 = Math.floor((W - gw) / 2), y0 = Math.floor(H * 0.5 - gw / 2 + H * 0.02);
const slots = [0, 1, 2, 3, 5, 6, 7, 8]; // the middle (4) is the badge
const fdir = path.join(out, 'frames'); fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir, { recursive: true });

const bg = await sharp(Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><defs>
  <radialGradient id="g" cx="50%" cy="35%" r="80%"><stop offset="0" stop-color="#2a2f6e"/><stop offset="0.55" stop-color="#121538"/><stop offset="1" stop-color="#070818"/></radialGradient>
  <filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="${cell * 0.03}" stdDeviation="${cell * 0.04}" flood-color="#000" flood-opacity="0.45"/></filter></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <g filter="url(#s)"><rect x="${x0 + (cell + gap)}" y="${y0 + (cell + gap)}" width="${cell}" height="${cell}" rx="${cell * 0.12}" fill="#0d1030" stroke="#f2d08a" stroke-width="${cell * 0.012}"/></g>
  <text x="${x0 + (cell + gap) + cell / 2}" y="${y0 + (cell + gap) + cell * 0.47}" text-anchor="middle" font-family="Avenir Next, PingFang SC, sans-serif" font-weight="900" font-size="${cell * 0.2}" fill="#ffffff" letter-spacing="${cell * 0.01}">${name}</text>
  <text x="${x0 + (cell + gap) + cell / 2}" y="${y0 + (cell + gap) + cell * 0.68}" text-anchor="middle" font-family="PingFang SC, sans-serif" font-weight="700" font-size="${cell * 0.1}" fill="#f2d08a">表情包 · ${ids.length} 个</text>
</svg>`)).png().toBuffer();
const tile = await sharp(Buffer.from(`<svg width="${cell}" height="${cell}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" rx="${cell * 0.12}" fill="#fbf9ff"/></svg>`)).png().toBuffer();
const backOut = k => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };

for (let f = 0; f < N; f++) {
  const t = f / FPS, layers = [];
  for (let i = 0; i < slots.length; i++) {
    const k = Math.max(0, Math.min(1, (t - 0.06 * i) / 0.28)); if (k <= 0) continue;
    const s = 0.35 + 0.65 * backOut(k), size = Math.max(8, Math.round(cell * s)), col = slots[i] % 3, row = Math.floor(slots[i] / 3);
    const cx = x0 + col * (cell + gap) + cell / 2, cy = y0 + row * (cell + gap) + cell / 2;
    const frame = seqs[i][f % seqs[i].length];
    const stick = await sharp(frame).resize(Math.round(size * 0.98), Math.round(size * 0.98)).toBuffer();
    const t1 = await sharp(tile).resize(size, size).composite([{ input: stick, gravity: 'center' }]).png().toBuffer();
    layers.push({ input: t1, left: Math.round(cx - size / 2), top: Math.round(cy - size / 2) });
  }
  await sharp(bg).composite(layers).jpeg({ quality: 92 }).toFile(path.join(fdir, `${String(f + 1).padStart(5, '0')}.jpg`));
}
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.jpg'), '-c:v', 'libx264', '-crf', '15', '-pix_fmt', 'yuv420p', path.join(out, 'clip.mp4')]);
const meta = { frames: 'frames', count: N, fps: FPS, len: N / FPS, audio: null, size: [W, H], source: 'stickers/wall.mjs' };
fs.writeFileSync(path.join(out, 'clip.json'), JSON.stringify(meta, null, 1));
console.log(JSON.stringify(meta));

// Animated sticker pack from a rigged puppet: eight expressions, each a 2-second loop with a caption,
// rendered by the real player with a transparent background, exported as GIF and animated WebP, plus a sheet.
// No credits: it only uses the rig. Usage: node stickers/make.mjs cases/<case> [--size 360] [--keep]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';
import { pathToFileURL } from 'url';

const argv = process.argv.slice(2), dir = argv[0].replace(/\/$/, '');
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const S = Number(opt('size', 360)), FPS = 15, DUR = 2;
const out = path.join(dir, 'stickers'); fs.mkdirSync(out, { recursive: true });
const rig = JSON.parse(fs.readFileSync(path.join(dir, 'puppet', 'puppet.json'), 'utf8'));
const [hx, hy] = rig.pivots.head, R = rig.pivots.faceRadius, { w: CW, h: CH } = rig.canvas;
const scale = (S * 0.25) / R; // face radius = a quarter of the sticker, the whole head in frame
const x = S / 2 + (CW / 2 - hx) * scale, y = S * 0.4 + (CH / 2 - hy) * scale;

// a loop is keys at 0 … DUR that end where they start
const loop = (fn, n = 16) => Array.from({ length: n + 1 }, (_, i) => ({ t: +(i * DUR / n).toFixed(3), ...fn(i / n), ease: 'linear' }));
const talk = (pattern) => { const open = [], form = []; for (let k = 0; k < DUR * 100; k++) { const [o, f] = pattern(k / 100); open.push(+o.toFixed(2)); form.push(f); } return { keys: [], rate: 100, open, form }; };
const sin = (p, n = 1, ph = 0) => Math.sin((p * n + ph) * Math.PI * 2);
let STICKERS = [
  { id: 'hi', text: '嗨～', color: '#ffd166', head: loop(p => ({ roll: 0.09 * sin(p), bounce: 10 * Math.abs(sin(p)), smile: 0, brow: 0.4 })), mouth: talk(t => [t < 0.9 ? Math.max(0, Math.sin(t * Math.PI / 0.9)) * 0.75 : 0, 0.2]) },
  { id: 'yay', text: '好耶！', color: '#ff7eb6', head: loop(p => ({ smile: 1, bounce: 26 * Math.abs(sin(p, 2)), roll: 0.05 * sin(p, 2), brow: 0.6 })), mouth: talk(t => [0.55 + 0.15 * Math.abs(Math.sin(t * Math.PI * 2)), 0.5]) },
  { id: 'wink', text: '嘿嘿', color: '#8fe3ff', head: loop(p => ({ wink: p > 0.2 && p < 0.75 ? 1 : 0, roll: -0.1 * Math.sin(Math.min(1, p * 2) * Math.PI / 2) * (p < 0.85 ? 1 : 0), yaw: 0.15 * sin(p, 1, 0.25) * 0.4, smile: 0, brow: 0.3 })), mouth: talk(() => [0, 0]) },
  { id: 'huh', text: '欸？', color: '#b9a2ff', head: loop(p => ({ roll: 0.16 * Math.min(1, p * 4) * (p < 0.9 ? 1 : 0), brow: 1, gx: 0.5, yaw: 0.12 })), mouth: talk(t => [t > 0.1 ? 0.75 : 0.75 * t / 0.1, -0.9]) },
  { id: 'hmph', text: '哼！', color: '#ff6b6b', head: loop(p => ({ yaw: -0.55 * Math.min(1, p * 5) * (p < 0.92 ? 1 : 0), pitch: -0.12, brow: -1, gx: -0.8 })), mouth: talk(() => [0, 0]) },
  { id: 'nod', text: '嗯嗯', color: '#7ee0a1', head: loop(p => ({ pitch: 0.28 * Math.max(0, sin(p, 2)), smile: 1, brow: 0.2 })), mouth: talk(() => [0, 0]) },
  { id: 'no', text: '不要', color: '#ffa94d', head: loop(p => ({ yaw: 0.45 * sin(p, 2), brow: -0.4, roll: 0.03 * sin(p, 2) })), mouth: talk(t => [0.25 + 0.1 * Math.sin(t * 9), -0.4]) },
  { id: 'night', text: '晚安', color: '#9fb8ff', head: loop(p => ({ blink: 1, pitch: 0.18 + 0.06 * sin(p), roll: 0.1 * sin(p), smile: 0 })), mouth: talk(() => [0, 0]) },
];

// a case's own set (cases/<case>/stickers.mjs: export default ({ loop, talk, sin }) => [ … ], export const sheet, stroke):
// its own words and moves, a sticker in another form (rig: 'puppet-climax'), a framing of its own
// (frame: { radius: face radius as a share of the sticker, y: where the head sits })
let SHEET = { r: 246, g: 242, b: 255, alpha: 1 }, STROKE = '#1b1530';
const own = path.join(dir, 'stickers.mjs');
if (fs.existsSync(own)) { const m = await import(pathToFileURL(path.resolve(own)).href); STICKERS = m.default({ loop, talk, sin }); if (m.sheet) SHEET = m.sheet; if (m.stroke) STROKE = m.stroke; }
const frameOf = st => {
  const rg = st.rig && st.rig !== 'puppet' ? JSON.parse(fs.readFileSync(path.join(dir, st.rig, 'puppet.json'), 'utf8')) : rig;
  const [hx, hy] = rg.pivots.head, R = rg.pivots.faceRadius, { w: CW, h: CH } = rg.canvas, fr = st.frame || {};
  const scale = (S * (fr.radius ?? 0.25)) / R;
  return { src: '../' + (st.rig || 'puppet'), scale, x: S / 2 + (CW / 2 - hx) * scale, y: S * (fr.y ?? 0.4) + (CH / 2 - hy) * scale };
};
const results = [];
for (const st of STICKERS) {
  const vf = path.join(out, `.${st.id}-mouth.json`); fs.writeFileSync(vf, JSON.stringify(st.mouth));
  const head = st.head.map(k => ({ life: 0.6, ...k }));
  const film = {
    fps: FPS, width: S, height: S, duration: DUR, transparent: true, background: { color: '#000000' },
    puppet: { ...frameOf(st), seed: 2 }, head, lines: [{ t: 0, dur: DUR, text: '', hideCaption: true, visemes: path.basename(vf) }],
    overlays: [{ t0: 0, t1: DUR + 1, in: 0.01, css: 'display:flex;justify-content:center;align-items:flex-end;padding-bottom:' + Math.round(S * 0.04) + 'px', html: `<div style="font:${st.weight ?? 900} ${Math.round(S * (st.size ?? 0.17))}px ${st.family ?? "'PingFang SC','Noto Sans SC',sans-serif"};color:${st.color};-webkit-text-stroke:${Math.round(S * 0.022)}px ${STROKE};paint-order:stroke fill;letter-spacing:.04em;transform:rotate(${st.rot ?? -4}deg)">${st.text}</div>` }],
  };
  const fp = path.join(out, `.${st.id}.json`); fs.writeFileSync(fp, JSON.stringify(film));
  const fdir = path.join(out, `.${st.id}-frames`); fs.rmSync(fdir, { recursive: true, force: true });
  execFileSync('node', ['film/render.mjs', fp, '--frames', fdir, '--to', String(DUR * FPS - 1)], { stdio: ['ignore', 'ignore', 'inherit'] });
  const gif = path.join(out, `${st.id}.gif`), webp = path.join(out, `${st.id}.webp`);
  // GIF at chat-sticker size (240 px, 128 colours) so it stays a few hundred KB; WebP keeps the full size
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.png'), '-vf', 'scale=240:240:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=alpha_threshold=128:dither=bayer:bayer_scale=4', '-loop', '0', gif]);
  const frames = fs.readdirSync(fdir).filter(f => f.endsWith('.png')).sort().map(f => path.join(fdir, f));
  try { await sharp(frames, { join: { animated: true } }).webp({ quality: 82, alphaQuality: 90, loop: 0, delay: Math.round(1000 / FPS) }).toFile(webp); }
  catch { execFileSync('img2webp', ['-loop', '0', '-lossy', '-q', '82', '-d', String(Math.round(1000 / FPS)), ...frames, '-o', webp]); }
  results.push({ id: st.id, text: st.text, gif: fs.statSync(gif).size, webp: fs.statSync(webp).size, frame: path.join(fdir, '00012.png') });
  console.error(`  ✓ ${st.id} ${st.text}  gif ${(fs.statSync(gif).size / 1024).toFixed(0)} KB  webp ${(fs.statSync(webp).size / 1024).toFixed(0)} KB`);
}
// a sheet of all eight on a soft background (for previews and the template card)
const cell = S, cols = 4, rows = Math.ceil(results.length / cols);
const tiles = await Promise.all(results.map(async (r, i) => ({ input: await sharp(r.frame).toBuffer(), left: (i % cols) * cell, top: Math.floor(i / cols) * cell })));
await sharp({ create: { width: cols * cell, height: rows * cell, channels: 4, background: SHEET } }).composite(tiles).png().toFile(path.join(out, 'sheet.png'));
// --keep leaves the transparent PNG frames (.<id>-frames/) for compositing, e.g. a sticker wall in a film
if (!argv.includes('--keep')) for (const st of STICKERS) { fs.rmSync(path.join(out, `.${st.id}-frames`), { recursive: true, force: true }); }
console.log(JSON.stringify({ stickers: results.map(({ frame, ...r }) => r), sheet: path.join(out, 'sheet.png') }));

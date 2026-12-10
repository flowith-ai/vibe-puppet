// Pose sheet: one picture that shows whether a rig works — rest, every mouth shape, a blink, head turns,
// a nod and the exploded layer stack — rendered by the real player, so what you see is what films get.
// Usage: node tools/pose-sheet.mjs cases/<case> [out.png]   (uses <case>/puppet and, if present, <case>/scene)
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';

const dir = process.argv[2].replace(/\/$/, '');
const out = process.argv[3] || path.join(dir, 'out', 'pose-sheet.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
const hasScene = fs.existsSync(path.join(dir, 'scene', 'layers.json'));
const layers = hasScene ? JSON.parse(fs.readFileSync(path.join(dir, 'scene', 'layers.json'), 'utf8')).filter(l => !/near/.test(l.src)).map(l => ({ ...l, src: 'scene/' + l.src })) : [];
const poses = [
 ['rest', {}], ['A', { v: 'A' }], ['I', { v: 'I' }], ['U', { v: 'U' }], ['E', { v: 'E' }], ['O', { v: 'O' }],
 ['blink', { blink: 1 }], ['yaw −', { yaw: -0.8 }], ['yaw +', { yaw: 0.8 }], ['nod', { pitch: 0.8, roll: 0.12 }], ['brow', { brow: 1, v: 'O' }], ['layers', { explode: 1 }],
];
// one second per pose; visemes come from a generated track, head keys hold for the whole second
const vis = poses.map(([, p], i) => ({ t: i + 0.0, v: p.v || 'X' }));
const head = poses.flatMap(([, p], i) => [{ t: i + 0.01, yaw: p.yaw || 0, pitch: p.pitch || 0, roll: p.roll || 0, brow: p.brow || 0, blink: p.blink || 0, life: 0, ease: 'linear' }, { t: i + 0.99, yaw: p.yaw || 0, pitch: p.pitch || 0, roll: p.roll || 0, brow: p.brow || 0, blink: p.blink || 0, life: 0 }]);
const xray = poses.flatMap(([, p], i) => [{ t: i + 0.01, explode: p.explode || 0, wire: p.explode ? 1 : 0, ease: 'linear' }, { t: i + 0.99, explode: p.explode || 0, wire: p.explode ? 1 : 0 }]);
const film = {
  fps: 30, width: 720, height: 1080, duration: poses.length,
  background: { color: '#20202a', layers },
  puppet: { src: 'puppet', x: 360, y: 600, scale: 0.47, seed: 1, xray, xrayStyle: { fontSize: 26, spread: 0.55 } },
  head, lines: [{ t: 0, text: '', visemes: '.pose-sheet-vis.json', dur: poses.length, hideCaption: true }],
  camera: poses.map((_, i) => ({ t: i + 0.01, zoom: i === poses.length - 1 ? 0.75 : 1, y: i === poses.length - 1 ? 120 : 0, ease: 'linear' })),
};
fs.writeFileSync(path.join(dir, '.pose-sheet-vis.json'), JSON.stringify(vis));
const fp = path.join(dir, '.pose-sheet.json');
fs.writeFileSync(fp, JSON.stringify(film));
const shots = await Promise.all(poses.map((_, i) => new Promise((res, rej) => {
  import('child_process').then(({ execFile }) => execFile('node', ['film/render.mjs', fp, path.join(dir, '.pose-sheet.mp4'), '--still', String(i + 0.5)], (e, so) => e ? rej(e) : res(so.trim().split('\n').pop())));
})));
const tw = 360, th = 540, cols = 6;
const tiles = [];
for (const [i, f] of shots.entries()) {
  tiles.push({ input: await sharp(f).resize(tw, th).png().toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * th });
  tiles.push({ input: Buffer.from(`<svg width="${tw}" height="44"><rect width="${tw}" height="44" fill="rgba(0,0,0,.55)"/><text x="14" y="31" font-size="24" font-family="Menlo" fill="#fff">${poses[i][0]}</text></svg>`), left: (i % cols) * tw, top: Math.floor(i / cols) * th });
  fs.unlinkSync(f);
}
await sharp({ create: { width: cols * tw, height: Math.ceil(shots.length / cols) * th, channels: 3, background: '#000' } }).composite(tiles).png().toFile(out);
for (const f of ['.pose-sheet.json', '.pose-sheet-vis.json']) fs.rmSync(path.join(dir, f), { force: true });
console.log(out);

// Prepare a trailer's footage: cut every clip the edit uses out of the rendered formats into numbered JPEGs
// (full frame, or 360 × 640 tiles for the wall, the strobe and the orbit), the sticker loops, and the lip-sync
// scope data. Writes each clip's frame count back into trailer.json. Free: nothing here calls a model.
// Usage: node showcase/prep.mjs cases/vela [--only name,name]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';
import { decode } from '../voice/visemes.mjs';

const dir = process.argv[2].replace(/\/$/, '');
const only = (() => { const i = process.argv.indexOf('--only'); return i > 0 ? process.argv[i + 1].split(',') : null; })();
const tp = path.join(dir, 'trailer', 'trailer.json');
const TR = JSON.parse(fs.readFileSync(tp, 'utf8'));
const clipsDir = path.join(dir, 'trailer', 'clips');

for (const [name, c] of Object.entries(TR.clips)) {
  if ((only && !only.includes(name)) || c.generated) continue;   // sticker loops are made below
  const out = path.join(clipsDir, name); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const src = path.join(dir, c.src);
  if (!fs.existsSync(src)) throw new Error(`${name}: no ${src} (render that format first)`);
  const [sw, sh] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src], { encoding: 'utf8' }).trim().split(',').map(Number);
  const landscape = sw > sh;
  const vf = c.tile ? (landscape ? 'crop=ih*9/16:ih,scale=360:640' : 'scale=360:640') + ',fps=30' : (landscape ? 'scale=1920:1080' : 'scale=1080:1920') + ',fps=30';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.from), '-t', String(c.len), '-i', src, '-vf', vf, '-q:v', c.tile ? '4' : '2', path.join(out, '%05d.jpg')]);
  c.count = fs.readdirSync(out).filter(f => f.endsWith('.jpg')).length;
  console.log(`${name.padEnd(12)} ${c.count} frames${c.tile ? ' (tile)' : ''}`);
}

// sticker loops: the animated WebPs, each frame flattened onto a panel
if (!only || only.includes('stickers')) {
  for (const s of TR.stickers) {
    const out = path.join(clipsDir, 'st_' + s); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
    const f = path.join(dir, 'stickers', s + '.webp');
    const meta = await sharp(f, { animated: true }).metadata();
    for (let i = 0; i < meta.pages; i++) {
      await sharp(f, { page: i }).resize(420, 420).flatten({ background: TR.stickerBg || '#121733' }).jpeg({ quality: 92 }).toFile(path.join(out, String(i + 1).padStart(5, '0') + '.jpg'));
    }
    TR.clips['st_' + s] = { count: meta.pages, fps: Math.round(1000 / (meta.delay?.[0] || 66)), generated: 'sticker' };
  }
  console.log(`stickers     ${TR.stickers.length} loops`);
}

// lip-sync scope: the voice's loudness envelope and the mouth track, for the lines in the VTuber section
if (TR.scope) {
  const segs = [];
  for (const L of TR.voice) {
    if (!(L.at >= 12 && L.at < 15.5)) continue;
    const pcm = decode(path.join(dir, L.src), 16000), hop = 160;
    const env = [];
    for (let k = Math.round(L.offset * 100); k < Math.round((L.offset + L.len) * 100); k++) { let e = 0; for (let i = k * hop; i < (k + 1) * hop && i < pcm.length; i++) e += pcm[i] * pcm[i]; env.push(Math.sqrt(e / hop)); }
    const mx = Math.max(...env) || 1;
    // the mouth track of that line (voice/NN.json), found by its start
    const film = JSON.parse(fs.readFileSync(path.join(dir, 'film.json'), 'utf8'));
    const line = film.lines.find(x => Math.abs((x.t - film.voiceTrack.t) - L.offset) < 0.4);
    const m = line ? JSON.parse(fs.readFileSync(path.join(dir, line.visemes), 'utf8')) : { open: [] };
    const lead = Math.round(((line?.t ?? 0) - film.voiceTrack.t - L.offset) * 100);
    const open = Array.from({ length: env.length }, (_, k) => m.open[k - lead] ?? 0);
    segs.push({ t: L.at, rate: 100, env: env.map(v => +(v / mx).toFixed(3)), open });
  }
  fs.writeFileSync(path.join(dir, 'trailer', TR.scope), JSON.stringify({ segments: segs }));
  console.log(`scope        ${segs.length} segments`);
}
fs.writeFileSync(tp, JSON.stringify(TR, null, 1));

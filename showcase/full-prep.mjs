// The long version's footage: every chapter's clip as numbered JPEGs (720 × 1280 portrait, 1280 × 720 landscape),
// the 13 parts trimmed to their pixels for the parts grid, and what the page needs to know about them
// (frame counts, lengths, aspect) in trailer/full/gen.json. The sticker loops come from showcase/prep.mjs.
// Usage: node showcase/full-prep.mjs cases/vela [--only id,id]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';

const dir = process.argv[2].replace(/\/$/, '');
const onlyArg = process.argv.indexOf('--only'), only = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : null;
const PLAN = JSON.parse(fs.readFileSync(path.join(dir, 'trailer', 'full.json'), 'utf8'));
const OUT = path.join(dir, 'trailer', 'full');
const genPath = path.join(OUT, 'gen.json');
fs.mkdirSync(OUT, { recursive: true });
const gen = fs.existsSync(genPath) ? JSON.parse(fs.readFileSync(genPath, 'utf8')) : { clips: {} };
const probe = f => { const [w, h, d] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0:s=,', f], { encoding: 'utf8' }).trim().split(/[\n,]+/).map(Number); return { w, h, d }; };

for (const ch of PLAN.chapters) for (const it of ch.items || []) {
  if (it.kind !== 'clip' || (only && !only.includes(it.id))) continue;
  const src = path.join(dir, it.src), info = probe(src), land = info.w > info.h;
  const len = it.len ?? info.d, out = path.join(OUT, it.id);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-ss', String(it.from || 0), '-t', String(len), '-i', src, '-vf', `fps=30,scale=${land ? '1280:720' : '720:1280'}:flags=lanczos`, '-q:v', '3', path.join(out, '%05d.jpg')]);
  const count = fs.readdirSync(out).length;
  gen.clips[it.id] = { count, len: +(count / 30).toFixed(3), aspect: +(info.w / info.h).toFixed(4) };
  console.log(`${it.id.padEnd(9)} ${count} frames  ${(count / 30).toFixed(2)} s  ${land ? 'landscape' : 'portrait'}`);
}

// the parts, trimmed, for the parts grid (chapter 00)
if (!only || only.includes('parts')) {
  const pdir = path.join(dir, 'puppet', 'parts'), pout = path.join(OUT, 'parts');
  fs.rmSync(pout, { recursive: true, force: true }); fs.mkdirSync(pout, { recursive: true });
  gen.parts = [];
  // full.json "parts": which of them the grid shows (it holds 15), in that order
  for (const f of PLAN.parts ? PLAN.parts.map(p => p + '.png') : fs.readdirSync(pdir).filter(f => f.endsWith('.png')).sort()) {
    const buf = await sharp(path.join(pdir, f)).trim({ threshold: 1 }).resize(420, 420, { fit: 'inside' }).png().toBuffer();
    const m = await sharp(buf).metadata();
    fs.writeFileSync(path.join(pout, f), buf);
    gen.parts.push({ id: f.replace(/\.png$/, ''), w: m.width, h: m.height });
  }
  console.log(`parts     ${gen.parts.length}`);
}
// the source picture as a JPEG, for the title and end chapters
if (!fs.existsSync(path.join(OUT, 'master.jpg'))) await sharp(path.join(dir, 'puppet', 'master.png')).resize({ height: 1100 }).jpeg({ quality: 88 }).toFile(path.join(OUT, 'master.jpg'));
fs.writeFileSync(genPath, JSON.stringify(gen, null, 1));

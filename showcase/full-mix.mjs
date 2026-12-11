// The long version's sound, on the same clock as the picture (showcase/full-plan.js): each case's own sound track
// where it has one (voices, its music), a music bed under the chapters that have none, a whoosh on every chapter
// change and a soft tick as each bullet comes in. Two loudness passes land it on −14 LUFS, true peak ≤ −1.5 dB.
// Usage: node showcase/full-mix.mjs cases/vela [out.wav]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { render, wav } from './sfx.mjs';
import { timeline, WIPE } from './full-plan.js';

const dir = process.argv[2].replace(/\/$/, '');
const out = process.argv[3] || path.join(dir, 'trailer', 'out', 'full-mix.wav');
fs.mkdirSync(path.dirname(out), { recursive: true });
const PLAN = JSON.parse(fs.readFileSync(path.join(dir, 'trailer', 'full.json'), 'utf8'));
const GEN = JSON.parse(fs.readFileSync(path.join(dir, 'trailer', 'full', 'gen.json'), 'utf8'));
const { chapters: CH, total: END } = timeline(PLAN, GEN);

// ---------- what plays when ----------
const parts = []; // { src, offset, at, len, volume, fadeIn, fadeOut }
for (const C of CH) {
  if (C.bed) {
    const own = C.items.find(it => it.audio), end = own ? own.t0 : C.t1;
    const r = { src: C.bed.src, offset: C.bed.offset, at: C.t0, len: end - C.t0, volume: C.bed.volume ?? 0.55, bed: true };
    const p = parts.at(-1);
    if (p?.bed && p.src === r.src && Math.abs(p.at + p.len - r.at) < 0.01 && Math.abs(p.offset + p.len - r.offset) < 0.01) p.len += r.len;
    else parts.push(r);
  }
  for (const it of C.items) {
    if (!it.audio) continue;
    const a = it.audio === 'self' ? { src: it.src, offset: it.from || 0 } : it.audio;
    parts.push({ src: a.src, offset: a.offset, at: it.t0, len: it.len, volume: a.volume ?? 1 });
  }
}

// ---------- sound design ----------
// full.json "sfx": false: none of it (only the cases' own sound and the beds)
const ev = [];
if (PLAN.sfx !== false) CH.forEach((C, i) => {
  if (i > 0) ev.push({ at: C.t0 - 0.12, kind: 'whoosh', gain: 0.32, len: WIPE + 0.2, up: false, seed: 10 + i });
  (C.bullets || []).forEach((b, k) => ev.push({ at: C.body + b.at, kind: 'tick', gain: 0.07, freq: 2200 + k * 260, seed: 40 + i * 5 + k, pan: 0.45 }));
});
if (PLAN.sfx !== false) ev.push({ at: 0.02, kind: 'impact', gain: 0.35, len: 1.4, seed: 3 });
const sfxWav = path.join(path.dirname(out), 'full-sfx.wav');
fs.writeFileSync(sfxWav, wav(render(ev, END + 1)));

// ---------- the mix ----------
const inputs = [], filters = [], labels = [];
parts.forEach((p, i) => {
  inputs.push('-i', path.join(dir, p.src));
  const fi = p.bed ? (p.at < 0.01 ? 0.05 : 0.5) : 0.02, fo = p.bed ? 0.7 : 0.08;
  filters.push(`[${i}:a]atrim=start=${p.offset}:end=${p.offset + p.len},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,` +
    `afade=t=in:st=0:d=${fi},afade=t=out:st=${Math.max(0, p.len - fo)}:d=${fo},adelay=${Math.round(p.at * 1000)}:all=1,volume=${p.volume}[a${i}]`);
  labels.push(`[a${i}]`);
});
inputs.push('-i', sfxWav);
filters.push(`[${parts.length}:a]aformat=sample_rates=48000:channel_layouts=stereo[sfx]`);
filters.push(`${labels.join('')}[sfx]amix=inputs=${labels.length + 1}:normalize=0:dropout_transition=0,atrim=end=${END},afade=t=out:st=${END - 1.2}:d=1.2[mix]`);
const raw = out.replace(/\.wav$/, '.raw.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[mix]', '-ar', '48000', raw]);
const m = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${raw}" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'`], { encoding: 'utf8' });
const j = JSON.parse(m);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=192000,alimiter=limit=0.7:attack=2:release=60:level=false,aresample=48000`, out]); // a true-peak guard: the cases' own tracks are already loud
fs.rmSync(raw);
console.log(`${out}  (${parts.length} sound parts, ${ev.length} sound-design events; measured ${j.input_i} LUFS → −14)`);
for (const p of parts) console.log(`  ${p.at.toFixed(2).padStart(7)}  ${p.len.toFixed(2).padStart(6)} s  ${p.bed ? 'bed ' : '    '} ${p.src}@${p.offset}`);

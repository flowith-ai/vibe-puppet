// The long version's sound, on the same clock as the picture (showcase/full-plan.js): each case's own sound track
// where it has one (voices, its music), a music bed under the chapters that have none, a whoosh on every chapter
// change and a soft tick as each bullet comes in. Two loudness passes land it on −14 LUFS, true peak ≤ −1.5 dB.
// Usage: node showcase/full-mix.mjs cases/vela [out.wav]
// full.json "bgm": [{ src, until: chapter id | from: chapter id, lead, fade, volume }]: one score under the whole film
// (tools/bed.mjs), not a bed per chapter: it runs from the start until a chapter that brings its own music, and comes
// back under a later chapter; whatever else sounds (voices, effects) pushes it down (a sidechain), it never stops.
// "sfx": { wipe: { src, vol, lead }, events: [{ ch, at, src, vol, offset, len }] }: generated sounds (one per card),
// a whoosh into every chapter and sounds at times in a chapter (at: seconds from its footage, or from its start
// with "from": "start"); true: the synthesized set of showcase/sfx.mjs; false: none.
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
const dur = f => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, f)], { encoding: 'utf8' }));
const chap = id => { const C = CH.find(c => c.id === id); if (!C) throw new Error('no chapter ' + id); return C; };
for (const B of PLAN.bgm || []) {
  const at = B.from ? chap(B.from).t0 - (B.lead ?? 1) : (B.at ?? 0), end = B.until ? chap(B.until).t0 + (B.fade ?? 1) / 2 : END;
  parts.push({ src: B.src, offset: B.offset ?? 0, at, len: Math.min(end - at, dur(B.src) - (B.offset ?? 0)), volume: B.volume ?? 0.5, bed: true, fi: B.from ? (B.lead ?? 1) : 0.05, fo: B.fade ?? 1 });
}
for (const C of CH) {
  if (C.bed && !PLAN.bgm) {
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

// generated effects, laid like the cases' own sound
if (PLAN.sfx && typeof PLAN.sfx === 'object') {
  const W = PLAN.sfx.wipe;
  if (W) CH.forEach((C, i) => { if (i > 0) parts.push({ src: W.src, offset: 0, at: Math.max(0, C.t0 - (W.lead ?? 0.6)), len: dur(W.src), volume: W.vol ?? 0.4 }); });
  for (const e of PLAN.sfx.events || []) { const C = chap(e.ch); parts.push({ src: e.src, offset: e.offset || 0, at: (e.from === 'start' ? C.t0 : C.body) + e.at, len: e.len ?? dur(e.src) - (e.offset || 0), volume: e.vol ?? 0.6 }); }
}

// ---------- sound design ----------
// full.json "sfx": false: none of it (only the cases' own sound and the beds)
const ev = [];
const SYNTH = PLAN.sfx === undefined || PLAN.sfx === true;
if (SYNTH) CH.forEach((C, i) => {
  if (i > 0) ev.push({ at: C.t0 - 0.12, kind: 'whoosh', gain: 0.32, len: WIPE + 0.2, up: false, seed: 10 + i });
  (C.bullets || []).forEach((b, k) => ev.push({ at: C.body + b.at, kind: 'tick', gain: 0.07, freq: 2200 + k * 260, seed: 40 + i * 5 + k, pan: 0.45 }));
});
if (SYNTH) ev.push({ at: 0.02, kind: 'impact', gain: 0.35, len: 1.4, seed: 3 });
const sfxWav = path.join(path.dirname(out), 'full-sfx.wav');
fs.writeFileSync(sfxWav, wav(render(ev, END + 1)));

// ---------- the mix ----------
const inputs = [], filters = [], labels = [];
parts.forEach((p, i) => {
  inputs.push('-i', path.join(dir, p.src));
  const fi = p.fi ?? (p.bed ? (p.at < 0.01 ? 0.05 : 0.5) : 0.02), fo = p.fo ?? (p.bed ? 0.7 : 0.08);
  filters.push(`[${i}:a]atrim=start=${p.offset}:end=${p.offset + p.len},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,` +
    `afade=t=in:st=0:d=${fi},afade=t=out:st=${Math.max(0, p.len - fo)}:d=${fo},adelay=${Math.round(p.at * 1000)}:all=1,volume=${p.volume},apad=whole_dur=${END + 0.5}[a${i}]`);
  labels.push(`[a${i}]`);
});
inputs.push('-i', sfxWav);
// every part runs to the end (silence after it): with parts ending early, amix sometimes ended the whole mix with
// the first of them (the same command: 35 s one run, 142 s the next)
filters.push(`[${parts.length}:a]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${END + 0.5}[sfx]`);
if (PLAN.bgm) {
  // the score under it all, pressed down while anything else sounds (voices, effects, a case's own track)
  const beds = parts.map((p, i) => p.bed ? `[a${i}]` : null).filter(Boolean), fg = parts.map((p, i) => p.bed ? null : `[a${i}]`).filter(Boolean);
  filters.push(`${beds.join('')}amix=inputs=${beds.length}:normalize=0:dropout_transition=0[bedmix]`);
  filters.push(`${fg.join('')}[sfx]amix=inputs=${fg.length + 1}:normalize=0:dropout_transition=0,asplit=2[fgm][key]`);
  filters.push(`[bedmix][key]sidechaincompress=threshold=${PLAN.duckThreshold ?? 0.03}:ratio=${PLAN.duck ?? 4}:attack=20:release=450[bedduck]`);
  filters.push(`[fgm][bedduck]amix=inputs=2:normalize=0:dropout_transition=0,atrim=end=${END},afade=t=out:st=${END - 1.2}:d=1.2[mix]`);
} else
filters.push(`${labels.join('')}[sfx]amix=inputs=${labels.length + 1}:normalize=0:dropout_transition=0,atrim=end=${END},afade=t=out:st=${END - 1.2}:d=1.2[mix]`);
const raw = out.replace(/\.wav$/, '.raw.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[mix]', '-ar', '48000', raw]);
const got = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw], { encoding: 'utf8' }));
if (Math.abs(got - END) > 0.25) throw new Error(`the mix is ${got.toFixed(2)} s, the film ${END.toFixed(2)} s`);
const m = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${raw}" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'`], { encoding: 'utf8' });
const j = JSON.parse(m);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=192000,alimiter=limit=0.7:attack=2:release=60:level=false,aresample=48000`, out]); // a true-peak guard: the cases' own tracks are already loud
fs.rmSync(raw);
console.log(`${out}  (${parts.length} sound parts, ${ev.length} sound-design events; measured ${j.input_i} LUFS → −14)`);
for (const p of parts) console.log(`  ${p.at.toFixed(2).padStart(7)}  ${p.len.toFixed(2).padStart(6)} s  ${p.bed ? 'bed ' : '    '} ${p.src}@${p.offset}`);

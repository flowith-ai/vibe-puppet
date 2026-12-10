// The trailer's sound: the score (from its first beat), the voices sliced out of each format's voice track,
// clip sounds, and a sound-design track synthesised on the same beat grid as the picture (showcase/sfx.mjs).
// The score ducks under the voices; two loudness passes land the mix on −14 LUFS, true peak ≤ −1.5 dB.
// Usage: node showcase/mix.mjs cases/vela [out.wav]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { render, wav } from './sfx.mjs';

const dir = process.argv[2].replace(/\/$/, '');
const out = process.argv[3] || path.join(dir, 'trailer', 'out', 'mix.wav');
fs.mkdirSync(path.dirname(out), { recursive: true });
const TR = JSON.parse(fs.readFileSync(path.join(dir, 'trailer', 'trailer.json'), 'utf8'));
const BEAT = 60 / TR.music.bpm, OFF = TR.music.firstBeat - TR.music.start, B = k => OFF + k * BEAT, BAR = n => B(4 * n);
const END = TR.duration;

// ---------- sound design, on the grid ----------
const ev = [];
const add = (at, kind, o = {}) => ev.push({ at, kind, ...o });
// hook
add(B(0) - 0.01, 'impact', { gain: 0.9, seed: 1 }); add(B(0), 'glitch', { gain: 0.5, len: 0.22, seed: 2 });
for (let k = 1; k < 16; k++) add(B(0) + k * BEAT / 4, 'tick', { gain: 0.09, freq: 1800 + (k % 4) * 600, seed: k, pan: (k % 2 ? -0.4 : 0.4) }); // the read-out
add(B(4) - 0.32, 'whoosh', { gain: 0.6, len: 0.4, up: true, seed: 3 });
add(B(4), 'impact', { gain: 0.5, len: 1.0, seed: 4 }); add(B(4), 'glitch', { gain: 0.4, seed: 5 });
for (let i = 0; i < 13; i++) add(B(4) + 0.22 + i * 0.05, 'tick', { gain: 0.12, freq: 2600 + i * 90, seed: 10 + i, pan: 0.5 }); // labels
add(B(8), 'whoosh', { gain: 0.5, len: 1.3, up: false, seed: 6 });
add(B(11) - 0.05, 'riser', { gain: 0.55, len: B(12) - B(11) + 0.05, seed: 7 });
add(B(12), 'impact', { gain: 0.45, len: 0.9, seed: 8 }); add(B(12), 'glitch', { gain: 0.45, seed: 9 });
for (let i = 0; i < 13; i++) add(B(12) + 0.08 + Math.pow(i / 12, 0.7) * 0.75, 'tick', { gain: 0.14, freq: 1500 + i * 70, seed: 30 + i }); // layers snapping
add(B(16) - 0.45, 'whoosh', { gain: 0.7, len: 0.48, up: true, seed: 11 });
add(B(16) - 0.01, 'impact', { gain: 1.0, len: 1.8, seed: 12 });
// mosaic
add(BAR(5) - 0.05, 'whoosh', { gain: 0.5, len: 0.7, up: false, seed: 13 });
for (let i = 0; i < 8; i++) add(BAR(5) + 0.15 + i * BEAT / 2, 'shutter', { gain: 0.35, seed: 40 + i, pan: (i % 2 ? 0.5 : -0.5) });
for (let i = 0; i < 16; i++) add(BAR(6) - 0.1 + i * BEAT / 4, 'shutter', { gain: 0.22, seed: 60 + i, pan: Math.sin(i) * 0.7 });
add(BAR(6) + BEAT * 2, 'riser', { gain: 0.5, len: BAR(7) - BAR(6) - BEAT * 2, seed: 14 });
// the formats: a hit and a whoosh on every cut
for (const s of TR.sections) { add(BAR(s.bar) - 0.18, 'whoosh', { gain: 0.38, len: 0.3, up: true, seed: 80 + s.bar }); add(BAR(s.bar), 'glitch', { gain: 0.3, len: 0.12, seed: 90 + s.bar }); }
add(BAR(7), 'impact', { gain: 0.5, len: 1, seed: 15 });
// strobe and the breakdown
for (let i = 0; i < 8; i++) add(BAR(18) + i * BEAT / 2, 'tick', { gain: 0.22, freq: 900 + i * 150, seed: 100 + i });
add(BAR(18), 'impact', { gain: 0.45, len: 0.8, seed: 16 });
add(BAR(19), 'glitch', { gain: 0.35, len: 0.3, seed: 17 });
add(BAR(19) + 0.1, 'riser', { gain: 0.75, len: BAR(20) - BAR(19) - 0.1, seed: 18 });
// the planet, the end
add(BAR(20) - 0.01, 'impact', { gain: 1.0, len: 2.0, seed: 19 }); add(BAR(20), 'whoosh', { gain: 0.5, len: 1.4, up: false, seed: 20 });
for (let i = 0; i < 3; i++) add(BAR(21) + i * BEAT, 'tick', { gain: 0.25, freq: 1200 + i * 400, seed: 120 + i });
add(BAR(23) - 0.3, 'whoosh', { gain: 0.4, len: 0.5, up: true, seed: 21 });
add(BAR(24), 'whoosh', { gain: 0.35, len: 0.9, up: false, seed: 22 });
add(B(4 * 27) - 0.01, 'impact', { gain: 0.9, len: 2.2, seed: 23 }); add(B(4 * 27), 'glitch', { gain: 0.4, len: 0.25, seed: 24 });

const sfxWav = path.join(path.dirname(out), 'sfx.wav');
fs.writeFileSync(sfxWav, wav(render(ev, END + 1)));

// ---------- the mix ----------
const inputs = [], filters = [];
const input = (f) => { inputs.push('-i', f); return inputs.length / 2 - 1; };
const M = TR.music, mi = input(path.join(dir, M.src));
filters.push(`[${mi}:a]atrim=start=${M.start},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=${M.volume ?? 0.9}[mus]`);
const vox = [];
for (const [i, V] of [...TR.voice, ...(TR.sfxClips || [])].entries()) {
  const k = input(path.join(dir, V.src));
  filters.push(`[${k}:a]atrim=start=${V.offset}:end=${V.offset + V.len},asetpts=PTS-STARTPTS,afade=t=out:st=${Math.max(0, V.len - 0.08)}:d=0.08,aformat=sample_rates=48000:channel_layouts=stereo,adelay=${Math.round(V.at * 1000)}:all=1,volume=${V.volume ?? 1.25}[v${i}]`);
  vox.push(`[v${i}]`);
}
const si = input(sfxWav);
filters.push(`[${si}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.8[sfx]`);
filters.push(`${vox.join('')}amix=inputs=${vox.length}:normalize=0:dropout_transition=0,asplit=2[vx][sc]`);
filters.push(`[mus][sc]sidechaincompress=threshold=0.025:ratio=5:attack=15:release=380[mduck]`);
filters.push(`[mduck][vx][sfx]amix=inputs=3:normalize=0:dropout_transition=0,atrim=end=${END},afade=t=out:st=${END - 0.6}:d=0.6[mix]`);
const raw = out.replace(/\.wav$/, '.raw.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[mix]', '-ar', '48000', raw]);
const m = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${raw}" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'`], { encoding: 'utf8' });
const j = JSON.parse(m);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`, out]);
fs.rmSync(raw);
console.log(`${out}  (${ev.length} sound-design events, ${vox.length} voices; measured ${j.input_i} LUFS → −14)`);

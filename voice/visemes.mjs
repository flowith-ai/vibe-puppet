// Language-agnostic lip-sync: audio → mouth shapes (X closed, A I U E O) with timings.
// Decodes with ffmpeg, finds voiced frames by energy, estimates the first two formants from an LPC
// envelope and picks the nearest vowel. Works on Chinese, Japanese and English TTS alike.
// Usage: node voice/visemes.mjs in.wav [out.json] [--fps 30]   → [{t, v}] change points + a QA summary
import { execFileSync } from 'child_process';
import fs from 'fs';

export function decode(file, sr = 16000) {
  const buf = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function lpc(frame, order) {
  const n = frame.length, r = new Float64Array(order + 1);
  for (let k = 0; k <= order; k++) { let s = 0; for (let i = k; i < n; i++) s += frame[i] * frame[i - k]; r[k] = s; }
  if (r[0] <= 1e-9) return null;
  r[0] *= 1.0001;
  const a = new Float64Array(order + 1); a[0] = 1; let e = r[0];
  for (let i = 1; i <= order; i++) {
    let acc = r[i]; for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / e; const prev = a.slice();
    for (let j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
    a[i] = k; e *= 1 - k * k; if (e <= 0) return null;
  }
  return a;
}

function formants(a, sr) {
  // LPC envelope peaks between 200 and 3500 Hz
  const N = 256, env = [];
  for (let b = 0; b < N; b++) {
    const w = Math.PI * b / N; let re = 0, im = 0;
    for (let k = 0; k < a.length; k++) { re += a[k] * Math.cos(k * w); im -= a[k] * Math.sin(k * w); }
    env.push(1 / Math.max(1e-9, re * re + im * im));
  }
  const peaks = [];
  for (let b = 1; b < N - 1; b++) {
    const f = b * sr / 2 / N;
    if (f < 200 || f > 3500) continue;
    if (env[b] > env[b - 1] && env[b] >= env[b + 1]) peaks.push(f);
  }
  return peaks;
}

const VOWELS = { A: [800, 1250], E: [520, 1900], I: [320, 2300], O: [520, 900], U: [340, 780] };

export function analyse(pcm, { sr = 16000, fps = 30 } = {}) {
  const hop = Math.round(sr / 100), win = Math.round(sr * 0.03);
  const frames = [];
  for (let s = 0; s + win < pcm.length; s += hop) {
    const f = new Float64Array(win);
    let e = 0;
    for (let i = 0; i < win; i++) { const x = pcm[s + i] - 0.95 * (pcm[s + i - 1] || 0); const h = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (win - 1)); f[i] = x * h; e += pcm[s + i] * pcm[s + i]; }
    frames.push({ t: s / sr, db: 10 * Math.log10(e / win + 1e-12), f });
  }
  const dbs = frames.map(f => f.db).sort((a, b) => a - b);
  const floor = dbs[Math.floor(dbs.length * 0.1)], peak = dbs[Math.floor(dbs.length * 0.98)];
  const thr = Math.max(floor + 12, peak - 30);
  const lab = frames.map(fr => {
    if (fr.db < thr) return 'X';
    const a = lpc(fr.f, 14); if (!a) return 'X';
    const pk = formants(a, sr); if (pk.length < 2) return 'A';
    const [f1, f2] = pk;
    let best = 'A', bd = 1e18;
    for (const [v, [F1, F2]] of Object.entries(VOWELS)) { const d = ((f1 - F1) / 250) ** 2 + ((f2 - F2) / 600) ** 2; if (d < bd) { bd = d; best = v; } }
    // quiet voiced frames read as smaller shapes
    const loud = (fr.db - thr) / Math.max(1, peak - thr);
    if (loud < 0.18 && best === 'A') best = 'E';
    return best;
  });
  // resample to the film frame rate with a majority vote, then hold each shape ≥ 2 frames
  const n = Math.ceil(frames.length * hop / sr * fps);
  const out = [];
  for (let k = 0; k < n; k++) {
    const t0 = k / fps, t1 = (k + 1) / fps, votes = {};
    for (let j = Math.floor(t0 * 100); j < Math.min(lab.length, Math.ceil(t1 * 100)); j++) votes[lab[j]] = (votes[lab[j]] || 0) + 1;
    const open = Object.entries(votes).filter(([v]) => v !== 'X').reduce((s, [, c]) => s + c, 0);
    const total = Object.values(votes).reduce((s, c) => s + c, 0) || 1;
    out.push(open / total >= 0.5 ? Object.entries(votes).filter(([v]) => v !== 'X').sort((a, b) => b[1] - a[1])[0][0] : 'X');
  }
  for (let k = 1; k < out.length - 1; k++) if (out[k] !== out[k - 1] && out[k] !== out[k + 1]) out[k] = out[k - 1];
  // natural speech: insert a brief close between long runs of the same open shape (syllable beats)
  let run = 0;
  for (let k = 1; k < out.length; k++) { run = out[k] === out[k - 1] && out[k] !== 'X' ? run + 1 : 0; if (run === 6) { out[k] = out[k] === 'A' ? 'E' : 'X'; run = 0; } }
  const keys = [];
  out.forEach((v, k) => { if (!keys.length || keys[keys.length - 1].v !== v) keys.push({ t: +(k / fps).toFixed(3), v }); });
  if (keys[keys.length - 1].v !== 'X') keys.push({ t: +(out.length / fps).toFixed(3), v: 'X' });
  // QA: voiced 10 ms frames vs open-mouth film frames
  const voiced = lab.filter(v => v !== 'X').length / lab.length, openF = out.filter(v => v !== 'X').length / out.length;
  return { keys, qa: { duration: +(pcm.length / sr).toFixed(3), voicedRatio: +voiced.toFixed(3), openRatio: +openF.toFixed(3), shapes: [...new Set(out)].join('') } };
}

if (process.argv[1] && process.argv[1].endsWith('visemes.mjs')) {
  const [, , inp, outp] = process.argv;
  const fpsI = process.argv.indexOf('--fps');
  const res = analyse(decode(inp), { fps: fpsI > 0 ? Number(process.argv[fpsI + 1]) : 30 });
  if (outp) fs.writeFileSync(outp, JSON.stringify(res.keys));
  console.log(JSON.stringify(res.qa));
}

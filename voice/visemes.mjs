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

// ---------- continuous mouth: how open (0..1) and how round/wide (-1 round … 1 wide), 100 values a second ----------
// Jaw opening follows loudness and the first formant (F1 rises as the jaw drops: "ah" ≈ 800 Hz, "ee"/"oo" ≈ 300 Hz);
// lip shape follows the second formant (F2 high = spread, low = rounded). Smoothed with a fast attack and a
// slower release so every syllable opens and closes, and shifted a little earlier: mouths lead the sound.
export function mouthTrack(pcm, { sr = 16000, lead = 0.035 } = {}) {
  const hop = Math.round(sr / 100), win = Math.round(sr * 0.03), n = Math.floor((pcm.length - win) / hop);
  const amp = new Float64Array(n), db = new Float64Array(n), F1 = new Float64Array(n), F2 = new Float64Array(n);
  // amplitude of the speech band (one-pole high-pass ~250 Hz takes out rumble and breath)
  let hp = 0, prev = 0; const band = new Float32Array(pcm.length); const kHP = Math.exp(-2 * Math.PI * 250 / sr);
  for (let i = 0; i < pcm.length; i++) { hp = kHP * (hp + pcm[i] - prev); prev = pcm[i]; band[i] = hp; }
  for (let k = 0; k < n; k++) {
    const s = k * hop; let e = 0; const f = new Float64Array(win);
    for (let i = 0; i < win; i++) { const x = pcm[s + i] - 0.95 * (pcm[s + i - 1] || 0); f[i] = x * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (win - 1))); e += band[s + i] * band[s + i]; }
    amp[k] = Math.sqrt(e / win); db[k] = 20 * Math.log10(amp[k] + 1e-9);
    const a = lpc(f, 14); const pk = a ? formants(a, sr) : [];
    F1[k] = pk[0] || 0; F2[k] = pk[1] || 0;
  }
  const sorted = [...db].sort((a, b) => a - b);
  const floor = sorted[Math.floor(n * 0.1)], top = sorted[Math.floor(n * 0.98)];
  const thr = Math.max(floor + 12, top - 32);
  const ref = [...amp].sort((a, b) => a - b)[Math.floor(n * 0.97)] || 1;
  // speaker-relative formant ranges (a child, a woman and a man have different absolute formants)
  const voiced = [...Array(n).keys()].filter(k => db[k] >= thr && F1[k] && F2[k]);
  const pct = (arr, q) => { const v = voiced.map(k => arr[k]).sort((a, b) => a - b); return v[Math.floor(q * (v.length - 1))] || 0; };
  const f1lo = pct(F1, 0.2), f1hi = pct(F1, 0.9), f2mid = pct(F2, 0.5), f2span = Math.max(150, (pct(F2, 0.85) - pct(F2, 0.15)) / 2);
  // local peak over ±150 ms: dips between syllables read as the mouth closing again
  const loc = new Float64Array(n);
  for (let k = 0; k < n; k++) { let m = 0; for (let j = Math.max(0, k - 15); j <= Math.min(n - 1, k + 15); j++) m = Math.max(m, amp[j]); loc[k] = m || 1; }
  const rawO = new Float64Array(n), rawF = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    if (db[k] < thr) { rawO[k] = 0; rawF[k] = 0; continue; }
    const loud = Math.min(1, amp[k] / ref) ** 0.6, beat = (amp[k] / loc[k]) ** 1.6;            // level and syllable beats
    const jaw = F1[k] ? 0.5 + 0.5 * Math.min(1, Math.max(0, (F1[k] - f1lo) / Math.max(80, f1hi - f1lo))) : 0.7; // vowel height
    rawO[k] = loud * (0.35 + 0.65 * beat) * jaw;
    rawF[k] = F2[k] ? Math.max(-1, Math.min(1, (F2[k] - f2mid) / f2span)) : 0;
  }
  // the loudest syllables open fully, ordinary ones about two thirds
  const on = [...rawO].filter(v => v > 0).sort((a, b) => a - b), norm = on[Math.floor(on.length * 0.92)] || 1;
  for (let k = 0; k < n; k++) rawO[k] = Math.min(1, rawO[k] / norm);
  // smooth: open with a fast attack / slower release, form with a plain moving average
  const open = new Float64Array(n), form = new Float64Array(n);
  const att = 1 - Math.exp(-1 / 2.0), rel = 1 - Math.exp(-1 / 4.5); // time constants in 10 ms frames
  let o = 0; for (let k = 0; k < n; k++) { o += (rawO[k] - o) * (rawO[k] > o ? att : rel); open[k] = o; }
  for (let k = 0; k < n; k++) { let s = 0, w = 0; for (let j = -6; j <= 6; j++) { const q = k + j; if (q < 0 || q >= n || rawO[q] === 0) continue; s += rawF[q]; w++; } form[k] = w ? s / w : 0; }
  const shift = Math.round(lead * 100);
  const O = [], Fm = [];
  for (let k = 0; k < n; k++) {
    const q = Math.min(n - 1, k + shift);
    let v = open[q]; v = v < 0.1 ? 0 : (v - 0.1) / 0.9;  // shut fully between words
    O.push(+Math.min(1, v).toFixed(2)); Fm.push(+form[q].toFixed(2));
  }
  return { rate: 100, open: O, form: Fm };
}

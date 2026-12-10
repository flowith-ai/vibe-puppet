// Beat grid of a music track, to cut a film on the music: tempo (autocorrelation of the spectral-flux onset
// envelope), beats (dynamic programming, Ellis 2007), downbeats (the bar phase where the low end hits hardest)
// and loudness per bar (to find the drop and the breakdown).
// Usage: node tools/beats.mjs music.wav [--bpm 120 (prior)] [--json out.json]
import fs from 'fs';
import { execFileSync } from 'child_process';

const argv = process.argv.slice(2), file = argv[0];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const SR = 22050, N = 2048, HOP = 512, FR = SR / HOP;
const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const x = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);

function fft(re, im) { // in place, radix 2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const nF = Math.floor((x.length - N) / HOP), half = N / 2, lowBin = Math.round(150 / (SR / N));
const onset = new Float32Array(nF), low = new Float32Array(nF), rms = new Float32Array(nF);
let prev = new Float32Array(half);
for (let f = 0; f < nF; f++) {
  const re = new Float32Array(N), im = new Float32Array(N); let e = 0;
  for (let i = 0; i < N; i++) { const v = x[f * HOP + i]; re[i] = v * win[i]; e += v * v; }
  rms[f] = Math.sqrt(e / N);
  fft(re, im);
  let s = 0, sl = 0;
  for (let k = 1; k < half; k++) { const m = Math.log1p(100 * Math.hypot(re[k], im[k])), d = m - prev[k]; if (d > 0) { s += d; if (k <= lowBin) sl += d; } prev[k] = m; }
  onset[f] = s; low[f] = sl;
}
// normalise: subtract a local mean (≈0.5 s), keep the positive part
const hp = a => { const o = new Float32Array(a.length), w = Math.round(FR * 0.25); for (let i = 0; i < a.length; i++) { let m = 0, c = 0; for (let j = Math.max(0, i - w); j <= Math.min(a.length - 1, i + w); j++) { m += a[j]; c++; } o[i] = Math.max(0, a[i] - m / c); } const sd = Math.sqrt(o.reduce((s, v) => s + v * v, 0) / o.length) || 1; return o.map(v => v / sd); };
const O = hp(onset), L = hp(low);

// tempo: autocorrelation over 70–180 BPM with a log-normal prior around the expected tempo. The envelope is
// smoothed first: onsets are one-frame spikes on a 23 ms grid, and a beat that is not a whole number of frames
// (120 BPM = 21.5 frames) would otherwise pull the peak to the nearest whole lag (22 → 117.4 BPM).
const prior = Number(opt('bpm', 120));
const Os = O.map((_, i) => { let a = 0, w = 0; for (let j = -4; j <= 4; j++) { const v = O[i + j]; if (v === undefined) continue; const g = Math.exp(-0.5 * (j / 1.6) ** 2); a += v * g; w += g; } return a / w; });
let best = { score: -1 };
for (let bpm = 70; bpm <= 180; bpm += 0.1) {
  const lag = 60 * FR / bpm; let ac = 0;
  for (let i = Math.ceil(lag) + 1; i < nF; i++) { const j = i - lag, j0 = Math.floor(j), fr = j - j0; ac += Os[i] * (Os[j0] * (1 - fr) + Os[j0 + 1] * fr); }
  const score = ac / (nF - lag) * Math.exp(-0.5 * (Math.log2(bpm / prior) / 0.5) ** 2);
  if (score > best.score) best = { bpm, score };
}
const P = 60 * FR / best.bpm;
// beats: DP, each beat is worth its onset strength minus a penalty for straying from the period
const score = new Float32Array(nF), back = new Int32Array(nF).fill(-1), ALPHA = 400;
for (let i = 0; i < nF; i++) {
  let m = 0, a = -1;
  for (let j = Math.max(0, Math.round(i - 2 * P)); j <= i - Math.round(P / 2); j++) { const v = score[j] - ALPHA * Math.log((i - j) / P) ** 2; if (v > m || a < 0) { m = v; a = j; } }
  score[i] = O[i] + (a >= 0 ? Math.max(0, m) : 0); back[i] = a >= 0 && m > 0 ? a : -1;
}
let end = 0; for (let i = Math.max(0, nF - Math.round(P)); i < nF; i++) if (score[i] > score[end]) end = i;
const beatsF = []; for (let i = end; i >= 0; i = back[i]) beatsF.unshift(i);
const beats = beatsF.map(f => +((f * HOP + N / 2) / SR).toFixed(3));
// the tempo as measured from the beats themselves: least-squares line through beat k at time t_k
{ const n = beats.length, mk = (n - 1) / 2, mt = beats.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0; beats.forEach((t, k) => { sxy += (k - mk) * (t - mt); sxx += (k - mk) ** 2; }); if (n > 3) best.bpm = +(60 / (sxy / sxx)).toFixed(2); }
// downbeats: the phase (of 4) whose beats carry the most low-end onset
const phase = [0, 1, 2, 3].map(p => beatsF.filter((_, k) => k % 4 === p).reduce((s, f) => s + Math.max(L[f], L[f - 1] || 0, L[f + 1] || 0), 0));
const ph = phase.indexOf(Math.max(...phase));
const downbeats = beats.filter((_, k) => k % 4 === ph);
// loudness per bar (dB RMS)
const bars = downbeats.map((t, k) => { const a = Math.round(t * FR), b = Math.round((downbeats[k + 1] ?? t + 4 * P / FR) * FR); let e = 0, c = 0; for (let i = a; i < Math.min(b, nF); i++) { e += rms[i] * rms[i]; c++; } return { t, db: +(10 * Math.log10(e / Math.max(1, c) + 1e-12)).toFixed(1) }; });
const res = { bpm: best.bpm, period: +(60 / best.bpm).toFixed(4), beats, downbeats, bars };
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(res, null, 1));
console.log(`bpm ${best.bpm}  period ${res.period}s  ${beats.length} beats  first beat ${beats[0]}  downbeat phase ${ph}`);
console.log('bars:', bars.map(b => `${b.t.toFixed(2)}(${b.db})`).join(' '));

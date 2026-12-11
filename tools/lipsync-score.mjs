// Lip-sync oracle on a rendered film: per frame, how much open mouth is visible (pixels of the mouth's red-dark
// inside, in a box around the mouth) against how loud the voice is in that frame. Prints the correlation at the
// best lag (positive lag = mouth leads the sound), how often the mouth jumps, and how often it is open in silence.
// Usage: node tools/lipsync-score.mjs film.mp4 --box x,y,w,h [--from s --len s] [--diff]
// --diff: the open mouth measured as the pixels that differ from the first frame's (closed, silent) mouth instead of
// by colour — for red lips, or a mouth in front of fire, where "red-dark" is everywhere
import { execFileSync } from 'child_process';
const a = process.argv.slice(2), f = a[0];
const flag = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const [bx, by, bw, bh] = flag('box').split(',').map(Number), from = flag('from', '0'), len = flag('len', '10');
const fps = 30;
const v = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', from, '-t', len, '-i', f, '-vf', `crop=${bw}:${bh}:${bx}:${by}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 30 });
const N = Math.floor(v.length / (bw * bh * 3)), area = [];
const DIFF = a.includes('--diff'), F = bw * bh * 3;
for (let k = 0; k < N; k++) { let n = 0; for (let i = k * F; i < (k + 1) * F; i += 3) { if (DIFF) { const j = i - k * F; if (Math.abs(v[i] - v[j]) + Math.abs(v[i + 1] - v[j + 1]) + Math.abs(v[i + 2] - v[j + 2]) > 90) n++; continue; } const r = v[i], g = v[i + 1], b = v[i + 2]; if (r - g > 45 && r < 235 && g < 170) n++; } area.push(n); }
const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', from, '-t', len, '-i', f, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const s = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4), spf = 16000 / fps, loud = [];
for (let k = 0; k < N; k++) { let e = 0; for (let i = Math.round(k * spf); i < Math.round((k + 1) * spf) && i < s.length; i++) e += s[i] * s[i]; loud.push(Math.sqrt(e / spf)); }
const corr = (x, y) => { const n = x.length, mx = x.reduce((p, q) => p + q, 0) / n, my = y.reduce((p, q) => p + q, 0) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } return sxy / Math.sqrt(sxx * syy + 1e-12); };
let best = [-2, 0];
for (let lag = -4; lag <= 4; lag++) { const x = [], y = []; for (let k = 0; k < N; k++) { const j = k + lag; if (j >= 0 && j < N) { x.push(area[k]); y.push(loud[j]); } } const c = corr(x, y); if (c > best[0]) best = [c, lag]; }
const base = [...area].sort((p, q) => p - q)[Math.floor(N * 0.05)]; for (let k = 0; k < N; k++) area[k] = Math.max(0, area[k] - base);
if (a.includes('--print')) console.log(area.join(' '), '\n', loud.map(x => x.toFixed(3)).join(' '));
const mxA = Math.max(...area) || 1, qs = [...loud].sort((p, q) => p - q), silent = qs[Math.floor(N * 0.15)] * 2;
let jumps = 0; for (let k = 1; k < N; k++) if (Math.abs(area[k] - area[k - 1]) / mxA > 0.5) jumps++;
const openInSilence = area.filter((x, k) => loud[k] < silent && x / mxA > 0.15).length / Math.max(1, loud.filter(l => l < silent).length);
console.log(JSON.stringify({ frames: N, corr: +best[0].toFixed(3), lagFrames: -best[1], bigJumpsPerSec: +(jumps / (N / fps)).toFixed(2), openInSilence: +openInSilence.toFixed(3) }));

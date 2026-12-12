// Give a film's lines one consistent voice and a lip-sync track.
// The whole script is spoken in one Seed Audio call (one voice, natural pacing), then split back into
// lines at the pauses; each line gets its start, length, caption timing and mouth shapes from the audio.
// Usage: node voice/say.mjs cases/<case>/film.json [--local]   (--local: macOS `say`, free, for drafts)
// film.voice = { style: "young woman, bright and warm, a little fast", start: 0.6, gap: 0.45 }
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { cw } from '../cut/cw.mjs';
import { analyse, decode, mouthTrack } from './visemes.mjs';

const argv = process.argv.slice(2);
const filmPath = argv[0];
const film = JSON.parse(fs.readFileSync(filmPath, 'utf8'));
const base = path.dirname(filmPath);
const vdir = path.join(base, film.voiceDir || 'voice'); fs.mkdirSync(vdir, { recursive: true });
const V = film.voice || {};
const lines = film.lines.filter(L => !L.silent);
const script = lines.map(L => L.say || L.text);
const wav = path.join(vdir, 'script.wav');
const sig = JSON.stringify([argv.includes('--local') ? 'local' : 'seed', V.style, script]);

if (!fs.existsSync(wav) || V._sig !== sig) {
  if (argv.includes('--local')) {
    execFileSync('say', ['-v', V.local || 'Tingting', '-o', wav.replace(/\.wav$/, '.aiff'), script.join('[[slnc 450]]')]);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', wav.replace(/\.wav$/, '.aiff'), '-ar', '44100', '-ac', '1', wav]);
  } else {
    const who = V.voices?.length ? `用 @audio1 里这个人的声音（同一个人、同样的音色）说，` : '';
    const prompt = `${who}${V.style || '年轻女声，自然亲切'}。按顺序逐句说出下面每一句台词，一字不改，句与句之间停顿约半秒，不要背景音乐和音效：\n${script.map(s => `“${s}”`).join('\n')}`;
    const r = await cw(['call', 'generate_audio', JSON.stringify({ canvasId: film.canvas, title: `${film.title || 'film'} · voice`, prompt, kind: 'voiceover', ...(V.voices ? { voices: V.voices } : {}) })]);
    const ans = r.answer || r;
    const card = ans.card?.ref || ans.card || ans.cardRef || ans.ref;
    if (!card) throw new Error('voice failed: ' + JSON.stringify(r).slice(0, 500));
    const C = film.canvas ? ['--canvas', film.canvas] : [];
    await cw(['wait', ans.taskId || card, ...C], { timeout: 900 });
    const tmp = path.join(base, '.dl', path.basename(vdir)); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    await cw(['save', card, '--out', tmp, ...C], { quiet: true });
    const f = fs.readdirSync(tmp).map(x => path.join(tmp, x)).find(x => /\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(x));
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', f, '-ar', '44100', '-ac', '1', wav]);
    V.card = card;
  }
  V._sig = sig;
}

// Speech runs, split at the pauses. Real pauses are not always silent (a breathy voice, room tone): a pause is a
// dip in the smoothed loudness at least 12 dB under the speech around it (±0.3 s) lasting 80 ms or more.
// Each pause keeps its depth, so the line fitting below can prefer the clearest ones.
const total = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }));
const pauses = (() => {
  const p = decode(wav), hop = 160, raw = [];
  for (let s = 0; s + hop < p.length; s += hop) { let e = 0; for (let i = 0; i < hop; i++) e += p[s + i] * p[s + i]; raw.push(10 * Math.log10(e / hop + 1e-12)); }
  const n = raw.length, db = raw.map((_, k) => { let a = 0, c = 0; for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) { a += raw[j]; c++; } return a / c; });
  const top = [...db].sort((a, b) => a - b)[Math.floor(n * 0.9)];
  const out = []; let k = 0;
  while (k < n) {
    let m = -Infinity; for (let j = Math.max(0, k - 30); j <= Math.min(n - 1, k + 30); j++) m = Math.max(m, db[j]);
    const depth = Math.min(m, top) - db[k];
    if (depth >= 12 || db[k] < top - 40) {
      let e = k; while (e + 1 < n && (Math.min(m, top) - db[e + 1] >= 12 || db[e + 1] < top - 40)) e++;
      if ((e - k + 1) >= 8) { let lo = 0; for (let j = k; j <= e; j++) lo = Math.max(lo, Math.min(m, top) - db[j]); out.push({ a: k / 100, b: (e + 1) / 100, depth: lo }); }
      k = e + 1;
    } else k++;
  }
  return out;
})();
let segs = []; { let cur = 0; for (const P of pauses) { if (P.a - cur > 0.12) segs.push([cur, P.a, P]); cur = P.b; } if (total - cur > 0.12) segs.push([cur, total, null]); }
// voice.breaks: [s, …] (one fewer than the lines, seconds into script.wav): where the lines part, when the fit below
// gets a take wrong (lines with many pauses of their own: "This? A snuffer. For candles… and"); no new take is made
if (V.breaks?.length === lines.length - 1) {
  const B = [-Infinity, ...V.breaks, Infinity];
  segs = lines.map((_, n) => { const r = segs.filter(([x, y]) => (x + y) / 2 > B[n] && (x + y) / 2 < B[n + 1]); if (!r.length) throw new Error(`no speech for line ${n + 1} between the breaks`); return [r[0][0], r.at(-1)[1]]; });
}
// fit the speech runs to the lines. Lines can have pauses inside them ("……", commas), so do not just merge
// across the shortest pauses: choose the line breaks (dynamic programming over the pauses) so that each line's
// share of the speaking time matches its share of the characters, preferring the longer pauses.
const weight = t => [...t.replace(/[\s，。！？、,.!?…—~～：；“”"'()（）]/g, '')].length || 1;
const want = lines.map(L => weight(L.say || L.text)), wsum = want.reduce((a, b) => a + b, 0);
if (segs.length > lines.length) {
  const M = segs.length, N = lines.length, speech = segs.reduce((a, [x, y]) => a + y - x, 0);
  const durOf = (i, j) => segs.slice(i, j + 1).reduce((a, [x, y]) => a + y - x, 0); // speech time of runs i..j
  const gapAfter = i => (segs[i + 1][0] - segs[i][1]) * (1 + (segs[i][2]?.depth || 9) / 15); // longer and deeper pauses score higher
  const maxGap = Math.max(...segs.slice(0, -1).map((_, i) => gapAfter(i)));
  // best[n][j]: cost of putting runs 0..j into lines 0..n
  const best = Array.from({ length: N }, () => new Array(M).fill(Infinity)), from = Array.from({ length: N }, () => new Array(M).fill(-1));
  const lineCost = (n, i, j) => (durOf(i, j) / speech - want[n] / wsum) ** 2 * 40 - (j < M - 1 ? gapAfter(j) / maxGap : 0);
  for (let j = 0; j < M; j++) best[0][j] = lineCost(0, 0, j);
  for (let n = 1; n < N; n++) for (let j = n; j < M; j++) for (let i = n; i <= j; i++) {
    const c = best[n - 1][i - 1] + lineCost(n, i, j); if (c < best[n][j]) { best[n][j] = c; from[n][j] = i; }
  }
  const out = []; let j = M - 1;
  for (let n = N - 1; n >= 0; n--) { const i = n ? from[n][j] : 0; out.unshift([segs[i][0], segs[j][1]]); j = i - 1; }
  segs = out;
}
while (segs.length < lines.length) {
  let k = 0; segs.forEach((g, i) => { if (g[1] - g[0] > segs[k][1] - segs[k][0]) k = i; });
  const m = (segs[k][0] + segs[k][1]) / 2; segs.splice(k, 1, [segs[k][0], m], [m, segs[k][1]]);
}

const pcm = decode(wav);
const { keys } = analyse(pcm, { fps: film.fps || 30 });
const MT = mouthTrack(pcm);
const start = V.start ?? 0.6;
lines.forEach((L, i) => {
  const [a, b] = segs[i];
  L.t = +(start + a).toFixed(3); L.dur = +(b - a).toFixed(3);
  const vis = keys.filter(k => k.t >= a - 0.02 && k.t < b + 0.05).map(k => ({ t: +Math.max(0, k.t - a).toFixed(3), v: k.v }));
  if (!vis.length || vis[vis.length - 1].v !== 'X') vis.push({ t: +(b - a).toFixed(3), v: 'X' });
  const vf = path.join(vdir, `${String(i + 1).padStart(2, '0')}.json`);
  const i0 = Math.max(0, Math.round(a * MT.rate)), i1 = Math.min(MT.open.length, Math.round((b + 0.05) * MT.rate));
  fs.writeFileSync(vf, JSON.stringify({ keys: vis, rate: MT.rate, open: MT.open.slice(i0, i1), form: MT.form.slice(i0, i1) }));
  L.visemes = path.relative(base, vf); delete L.audio;
});
film.voiceTrack = { src: path.relative(base, wav), t: start };
film.voice = V;
if (film.autoDuration) film.duration = +(start + total + (film.tail ?? 1.5)).toFixed(2);
fs.writeFileSync(filmPath, JSON.stringify(film, null, 1));
console.log(JSON.stringify({ lines: lines.length, segments: segs.length, audio: +total.toFixed(2), duration: film.duration }));

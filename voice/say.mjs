// Give a film's lines one consistent voice and a lip-sync track.
// The whole script is spoken in one Seed Audio call (one voice, natural pacing), then split back into
// lines at the pauses; each line gets its start, length, caption timing and mouth shapes from the audio.
// Usage: node voice/say.mjs cases/<case>/film.json [--local]   (--local: macOS `say`, free, for drafts)
// film.voice = { style: "young woman, bright and warm, a little fast", start: 0.6, gap: 0.45 }
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { cw } from '../cut/cw.mjs';
import { analyse, decode } from './visemes.mjs';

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

// speech segments from the pauses
const err = execFileSync('sh', ['-c', `ffmpeg -i "${wav}" -af silencedetect=noise=-38dB:d=0.22 -f null - 2>&1 || true`], { encoding: 'utf8' });
const total = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }));
const sil = []; let s0 = null;
for (const ln of err.split('\n')) { const a = ln.match(/silence_start: ([\d.]+)/), b = ln.match(/silence_end: ([\d.]+)/); if (a) s0 = +a[1]; if (b && s0 !== null) { sil.push([s0, +b[1]]); s0 = null; } }
if (s0 !== null) sil.push([s0, total]);
let segs = []; let cur = 0;
for (const [a, b] of sil) { if (a - cur > 0.12) segs.push([cur, a]); cur = b; }
if (total - cur > 0.12) segs.push([cur, total]);
// fit the number of segments to the number of lines: merge across the shortest pauses, split the longest
while (segs.length > lines.length) {
  let k = 0, best = 1e9; for (let i = 0; i < segs.length - 1; i++) { const g = segs[i + 1][0] - segs[i][1]; if (g < best) { best = g; k = i; } }
  segs.splice(k, 2, [segs[k][0], segs[k + 1][1]]);
}
while (segs.length < lines.length) {
  let k = 0; segs.forEach((g, i) => { if (g[1] - g[0] > segs[k][1] - segs[k][0]) k = i; });
  const m = (segs[k][0] + segs[k][1]) / 2; segs.splice(k, 1, [segs[k][0], m], [m, segs[k][1]]);
}

const { keys } = analyse(decode(wav), { fps: film.fps || 30 });
const start = V.start ?? 0.6;
lines.forEach((L, i) => {
  const [a, b] = segs[i];
  L.t = +(start + a).toFixed(3); L.dur = +(b - a).toFixed(3);
  const vis = keys.filter(k => k.t >= a - 0.02 && k.t < b + 0.05).map(k => ({ t: +Math.max(0, k.t - a).toFixed(3), v: k.v }));
  if (!vis.length || vis[vis.length - 1].v !== 'X') vis.push({ t: +(b - a).toFixed(3), v: 'X' });
  const vf = path.join(vdir, `${String(i + 1).padStart(2, '0')}.json`);
  fs.writeFileSync(vf, JSON.stringify(vis)); L.visemes = path.relative(base, vf); delete L.audio;
});
film.voiceTrack = { src: path.relative(base, wav), t: start };
film.voice = V;
if (film.autoDuration) film.duration = +(start + total + (film.tail ?? 1.5)).toFixed(2);
fs.writeFileSync(filmPath, JSON.stringify(film, null, 1));
console.log(JSON.stringify({ lines: lines.length, segments: segs.length, audio: +total.toFixed(2), duration: film.duration }));

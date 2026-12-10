// Voice oracle: cut each line's segment out of the voice track and transcribe it on its own with whisper.cpp
// (whisper-cli + a ggml model, e.g. WHISPER_MODEL=.work/models/ggml-small.bin). Every segment must contain its line.
// Usage: node tools/voice-check.mjs cases/<case>/film.json [--lang zh]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
const fp = process.argv[2], film = JSON.parse(fs.readFileSync(fp, 'utf8')), base = path.dirname(fp);
const lang = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : 'zh';
const model = process.env.WHISPER_MODEL || '.work/models/ggml-small.bin';
const wav = path.join(base, film.voiceTrack.src), t0 = film.voiceTrack.t, tmp = path.join('.work', 'voice-check'); fs.mkdirSync(tmp, { recursive: true });
const DIG = '〇一二三四五六七八九';
const norm = s => [...s.replace(/[0-9]/g, d => DIG[d]).replace(/[\s﹐﹑，。！？、,.!?…—~～：；“”"'()（）\[\]?]/g, '')];
// longest common subsequence: how much of the line is heard in the segment
const lcs = (a, b) => { const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0)); for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = a[i - 1] === b[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]); return d[a.length][b.length]; };
let worst = 1;
film.lines.filter(L => !L.silent).forEach((L, i) => {
  const f = path.join(tmp, `${i + 1}.wav`);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', String(Math.max(0, L.t - t0 - 0.05)), '-t', String(L.dur + 0.1), '-i', wav, '-ar', '16000', '-ac', '1', f]);
  const heard = execFileSync('whisper-cli', ['-m', model, '-l', lang, '-nt', '-np', ...(lang === 'zh' ? ['--prompt', '以下是普通话的句子，使用简体中文。'] : []), '-f', f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const a = norm(L.say || L.text), b = norm(heard), m = lcs(a, b);
  const recall = m / a.length, precision = b.length ? m / b.length : 0; worst = Math.min(worst, recall, precision);
  console.log(`${String(i + 1).padStart(2)} ${(recall * 100).toFixed(0).padStart(3)}% heard / ${(precision * 100).toFixed(0).padStart(3)}% belongs   ${L.text}  ←  ${heard}`);
});
console.log(JSON.stringify({ worst: +worst.toFixed(2), pass: worst >= 0.75 }));

// A continuous music bed of any length from one track: ranges of it (cut on bar lines, tools/beats.mjs) played one after
// another with short equal-power crossfades, so a long film has one score that never stops, and its big hit can be
// put on a picture event (start the range that holds the hit so many seconds before the event).
// Usage: node tools/bed.mjs music.wav --plan "0.05-13.30,1.86-13.30,13.30-35.60" --out bed.wav [--xfade 0.06] [--len 120]
//   --len: trim (with a 1.5 s fade) to this length. Prints where each range starts in the bed.
import { execFileSync } from 'child_process';

const a = process.argv.slice(2), src = a[0];
const opt = (k, d) => { const i = a.indexOf('--' + k); return i > 0 ? a[i + 1] : d; };
const XF = Number(opt('xfade', 0.06)), out = opt('out'), LEN = opt('len') ? Number(opt('len')) : null;
const R = opt('plan').split(',').map(r => r.split('-').map(Number));
if (!src || !out || !R.length) { console.error('usage: bed.mjs music.wav --plan "a-b,c-d" --out bed.wav [--xfade s] [--len s]'); process.exit(1); }
const f = [], map = [];
let t = 0;
R.forEach(([s, e], i) => {
  f.push(`[0:a]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS[r${i}]`);
  map.push({ range: `${s}-${e}`, at: +t.toFixed(3) }); t += e - s - (i < R.length - 1 ? XF : 0);
});
let last = 'r0';
for (let i = 1; i < R.length; i++) { f.push(`[${last}][r${i}]acrossfade=d=${XF}:c1=qsin:c2=qsin[x${i}]`); last = `x${i}`; }
if (LEN) f.push(`[${last}]atrim=end=${LEN},afade=t=out:st=${LEN - 1.5}:d=1.5[o]`), last = 'o';
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-filter_complex', f.join(';'), '-map', `[${last}]`, '-ar', '48000', '-ac', '2', out]);
console.log(JSON.stringify({ out, seconds: +(LEN ?? t).toFixed(3), ranges: map }));

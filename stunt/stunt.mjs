// Video-model stunts locked to code frames: render the film's own frame at --at (and a pose at --end),
// hand them to a video model as first (and last) frame, and cut the clip back into the film.
// Because the clip starts (and ends) on frames the code drew, the cut in and out is invisible.
// Usage: node stunt/stunt.mjs cases/<case>/film.json --name fly --at 8 --prompt "…" [--end 8 --endfilm other.json]
//        [--model happywan-prime] [--duration 5] [--resolution 720p] [--hold 5]
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { cw } from '../cut/cw.mjs';

const argv = process.argv.slice(2);
const filmPath = argv[0];
const opt = k => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : undefined; };
const film = JSON.parse(fs.readFileSync(filmPath, 'utf8'));
const base = path.dirname(filmPath);
const name = opt('name') || 'stunt';
const dir = path.join(base, 'stunt', name); fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
const at = Number(opt('at'));
const still = (fp, t) => execFileSync('node', ['film/render.mjs', fp, path.join(dir, 'k.mp4'), '--still', String(t)], { encoding: 'utf8' }).trim().split('\n').pop();

const first = still(filmPath, at);
fs.renameSync(first, path.join(dir, 'first.png'));
const C = film.canvas ? ['--canvas', film.canvas] : [];
const addCard = async f => {
  const r = await cw(['add', f, ...C]);
  const ref = r.added?.[0]?.ref || r.cards?.[0]?.card || r.cards?.[0]?.ref || r.card || r.ref;
  if (!ref) throw new Error('could not add ' + f + ': ' + JSON.stringify(r).slice(0, 300));
  return ref;
};
const firstCard = await addCard(path.join(dir, 'first.png'));
const args = ['video', opt('prompt'), '--first', firstCard, '--duration', opt('duration') || '5', '--resolution', opt('resolution') || '720p', '--ratio', film.width > film.height ? '16:9' : '9:16', ...C];
if (opt('model')) args.push('--model', opt('model'));
if (opt('end')) {
  const last = still(opt('endfilm') || filmPath, Number(opt('end')));
  fs.renameSync(last, path.join(dir, 'last.png'));
  args.push('--last', await addCard(path.join(dir, 'last.png')));
}
const r = await cw(args, { timeout: 1500 });
const c = r.cards?.[0]; if (!c?.card || c.status === 'failed') throw new Error('video failed: ' + JSON.stringify(r).slice(0, 800));
const tmp = path.join(dir, '.dl'); fs.mkdirSync(tmp, { recursive: true });
await cw(['save', c.card, '--out', tmp, ...C], { quiet: true });
const mp4 = fs.readdirSync(tmp).map(x => path.join(tmp, x)).find(x => /\.(mp4|mov|webm)$/i.test(x));
fs.copyFileSync(mp4, path.join(dir, 'clip.mp4'));
for (const f of fs.readdirSync(path.join(dir, 'frames'))) fs.unlinkSync(path.join(dir, 'frames', f));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(dir, 'clip.mp4'), '-vf', `scale=${film.width}:${film.height}:force_original_aspect_ratio=increase,crop=${film.width}:${film.height}`, '-q:v', '2', path.join(dir, 'frames', '%05d.jpg')]);
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(dir, 'clip.mp4'), '-vn', '-ac', '2', '-ar', '44100', path.join(dir, 'clip.wav')], { stdio: 'ignore' });
const count = fs.readdirSync(path.join(dir, 'frames')).length;
const fpsOut = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', path.join(dir, 'clip.mp4')], { encoding: 'utf8' }).trim().split('/').reduce((a, b) => a / b));
const meta = { name, card: c.card, credits: c.credits, at, size: [film.width, film.height], count, fps: fpsOut, seconds: +(count / fpsOut).toFixed(2), first: 'first.png', last: opt('end') ? 'last.png' : null, prompt: opt('prompt'), model: opt('model') || 'default' };
fs.writeFileSync(path.join(dir, 'stunt.json'), JSON.stringify(meta, null, 1));
console.log(JSON.stringify(meta));

// Turn any video (a game recording, another film, a video-model shot) into a clip or insert for a film.
// Keeps the excerpt as clip.mp4 (small, goes in git) and unpacks it to frames/ scaled to the film's size
// (big, git-ignored: the renderer unpacks again whenever frames/ is missing).
// Usage: node film/frames.mjs <video> <outDir> [--w 1080 --h 1920] [--from s] [--len s]
//        node film/frames.mjs --unpack <dir>      (frames/ from <dir>/clip.mp4 and its clip.json or stunt.json)
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a], { stdio: ['ignore', 'ignore', 'inherit'] });

export function unpack(dir) {
  const metaFile = ['clip.json', 'stunt.json'].map(f => path.join(dir, f)).find(f => fs.existsSync(f));
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  const [W, H] = meta.size || [1080, 1920];
  fs.rmSync(path.join(dir, 'frames'), { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'frames'));
  ff('-i', path.join(dir, 'clip.mp4'), '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', path.join(dir, 'frames', '%05d.jpg'));
  return fs.readdirSync(path.join(dir, 'frames')).length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--unpack') { console.log(unpack(args[1]), 'frames'); process.exit(0); }
  const [src, dir, ...rest] = args;
  const flag = (k, d) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : d; };
  const W = Number(flag('w', 1080)), H = Number(flag('h', 1920));
  const from = flag('from'), len = flag('len');
  fs.mkdirSync(dir, { recursive: true });
  const cut = [...(from ? ['-ss', from] : []), ...(len ? ['-t', len] : [])];
  ff(...cut, '-i', src, '-c:v', 'libx264', '-crf', '15', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', path.join(dir, 'clip.mp4'));
  let audio = null;
  try { execFileSync('ffmpeg', ['-loglevel', 'quiet', '-y', '-i', path.join(dir, 'clip.mp4'), '-vn', '-ac', '2', '-ar', '48000', path.join(dir, 'audio.wav')], { stdio: 'ignore' }); audio = 'audio.wav'; } catch { /* silent video */ }
  const fps = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', src], { encoding: 'utf8' }).trim().split('/').reduce((a, b) => a / b));
  fs.writeFileSync(path.join(dir, 'clip.json'), JSON.stringify({ size: [W, H] }));
  const count = unpack(dir);
  const meta = { frames: 'frames', count, fps: +fps.toFixed(3), len: +(count / fps).toFixed(3), audio, size: [W, H], source: path.basename(src), from: from ? +from : 0 };
  fs.writeFileSync(path.join(dir, 'clip.json'), JSON.stringify(meta, null, 1));
  console.log(JSON.stringify(meta));
}

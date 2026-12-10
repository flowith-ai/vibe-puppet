// Put a video in a device frame for a film: the picture with rounded corners and a thin bezel, over a blurred,
// darkened copy of itself filling the frame. For showing a website in a phone, or a landscape game in a vertical film.
// Usage: node film/device.mjs <in.mp4> <out.mp4> [--w 1080 --h 1920] [--scale 0.78] [--crop x,y,w,h] [--cy 0.56]
//        [--from s --len s]
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';

const argv = process.argv.slice(2), [src, out] = argv;
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const W = Number(opt('w', 1080)), H = Number(opt('h', 1920)), cy = Number(opt('cy', 0.56));
const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src], { encoding: 'utf8' }).trim().split(',').map(Number);
const [cx0, cy0, cw, ch] = opt('crop') ? opt('crop').split(',').map(Number) : [0, 0, ...probe];
const fw = Math.round(W * Number(opt('scale', 0.78)) / 2) * 2, fh = Math.round(fw * ch / cw / 2) * 2;   // the screen inside the bezel
const bez = Math.round(W * 0.014), r = Math.round(Math.min(fw, fh) * 0.07);
const X = Math.round((W - fw) / 2), Y = Math.round(H * cy - fh / 2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'device-'));
// screen mask (rounded) and bezel (a dark ring with a soft highlight and shadow)
await sharp(Buffer.from(`<svg width="${fw}" height="${fh}" xmlns="http://www.w3.org/2000/svg"><rect width="${fw}" height="${fh}" rx="${r}" fill="#fff"/></svg>`)).greyscale().png().toFile(path.join(tmp, 'mask.png'));
await sharp(Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><defs><filter id="s" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="${bez * 1.5}" stdDeviation="${bez * 2.2}" flood-color="#000" flood-opacity="0.55"/></filter></defs>
  <g filter="url(#s)"><rect x="${X - bez}" y="${Y - bez}" width="${fw + 2 * bez}" height="${fh + 2 * bez}" rx="${r + bez}" fill="none" stroke="#14151f" stroke-width="${bez * 2}"/></g>
  <rect x="${X - bez * 1.5}" y="${Y - bez * 1.5}" width="${fw + 3 * bez}" height="${fh + 3 * bez}" rx="${r + bez * 1.5}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="${Math.max(1, bez * 0.25)}"/></svg>`)).png().toFile(path.join(tmp, 'bezel.png'));
const cut = [...(opt('from') ? ['-ss', opt('from')] : []), ...(opt('len') ? ['-t', opt('len')] : [])];
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...cut, '-i', src, '-i', path.join(tmp, 'mask.png'), '-i', path.join(tmp, 'bezel.png'), '-filter_complex',
  `[0:v]crop=${cw}:${ch}:${cx0}:${cy0},split[a][b];` +
  `[a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=${Math.round(W / 30)},eq=brightness=-0.14:saturation=1.15[bg];` +
  `[b]scale=${fw}:${fh},format=rgba[fg0];[1:v]format=gray,scale=${fw}:${fh}[m];[fg0][m]alphamerge[fg];` +
  `[bg][fg]overlay=${X}:${Y}[v1];[v1][2:v]overlay=0:0,format=yuv420p[v]`,
  '-map', '[v]', '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', out], { stdio: ['ignore', 'ignore', 'inherit'] });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ out, screen: [X, Y, fw, fh] }));

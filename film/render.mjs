// Deterministic render: headless Chrome steps the film frame by frame, ffmpeg encodes and mixes the audio.
// Usage: node film/render.mjs cases/<case>/film.json [out.mp4] [--from f] [--to f] [--still t]
import puppeteer from 'puppeteer-core';
import { findChrome, chromeArgs } from './chrome.mjs';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { startServer } from './serve.mjs';
import { resolveCues, timeMap } from './cues.js';

const args = process.argv.slice(2);
const filmPath = args[0];
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = args[1] && !args[1].startsWith('--') ? args[1] : path.join(path.dirname(filmPath), 'out', path.basename(filmPath).replace(/\.json$/, '') + '.mp4');
const film = resolveCues(JSON.parse(fs.readFileSync(filmPath, 'utf8')));
const TM = timeMap(film);
const FPS = film.fps || 30, N = Math.round(TM.total * FPS);
const from = Number(flag('--from', 0)), to = Number(flag('--to', N - 1));
const still = flag('--still', null);
const framesDir = flag('--frames', null); // write PNG frames instead of a film (transparent when film.transparent)
fs.mkdirSync(path.dirname(out), { recursive: true });

// clips and inserts keep only clip.mp4 in git: unpack frames that are missing
{
  const { unpack } = await import('./frames.mjs');
  const dirs = new Set([...(film.clips || []), ...(film.inserts || [])].map(c => path.join(path.dirname(filmPath), path.dirname(c.frames))));
  for (const d of dirs) if (!fs.existsSync(path.join(d, 'frames', '00001.jpg')) && fs.existsSync(path.join(d, 'clip.mp4'))) console.error(`unpacked ${unpack(d)} frames in ${d}`);
}
const CHROME = findChrome();
const { srv, port } = await startServer(0);
const rel = path.relative(process.cwd(), filmPath).split(path.sep).join('/');
let browser, page;
async function open() {
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: [...chromeArgs(), '--autoplay-policy=no-user-gesture-required', '--font-render-hinting=none'] });
  page = await browser.newPage();
  page.on('console', m => { if ((m.type() === 'error' || process.env.DEBUG) && !/Failed to load resource/.test(m.text())) console.error('[page]', m.text()); });
  page.on('pageerror', e => console.error('[pageerror]', e.message));
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) console.error('[http]', r.status(), r.url()); });
  await page.setViewport({ width: film.width, height: film.height, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/film/player.html?render=1&film=${encodeURIComponent(rel)}`);
  await page.waitForFunction('window.__ready === true', { timeout: 120000 });
  await page.evaluate(() => document.fonts.ready);
}
await open();

if (still !== null) {
  const f = Math.round(Number(still) * FPS);
  await page.evaluate(f => window.seek(f), f);
  const png = out.replace(/\.mp4$/, '') + `.t${still}.png`;
  await page.screenshot({ path: png });
  console.log(png);
  await browser.close(); srv.close(); process.exit(0);
}

if (framesDir) {
  fs.mkdirSync(framesDir, { recursive: true });
  for (let f = from; f <= to; f++) {
    await page.evaluate(f => window.seek(f), f);
    await page.screenshot({ path: path.join(framesDir, `${String(f - from + 1).padStart(5, '0')}.png`), omitBackground: !!film.transparent });
  }
  console.log(`${framesDir}  ${to - from + 1} frames`);
  await browser.close(); srv.close(); process.exit(0);
}

// audio graph, in output time. Sounds on the film's clock (voice, lines, sfx, clips) are cut around inserts;
// insert sound and music run on the output clock. Everything is mixed and brought to -14 LUFS.
const base = path.dirname(filmPath);
const ainputs = [], filters = [];
const T0 = from / FPS;
// every input is padded with silence to the film's length: amix in ffmpeg 9 sometimes ends the whole mix when an
// early input ends, and -shortest would then cut the picture (or the tail would go silent)
const PAD = ((to - from + 1) / FPS + 0.5).toFixed(3);
function place(src, filmStart, { volume = 1, film = true, offset = 0, len = null } = {}) {
  const parts = film ? TM.pieces(filmStart) : [{ from: offset, to: len !== null ? offset + len : null, at: filmStart }];
  for (const p of parts) {
    const skip = Math.max(0, T0 - p.at);                // render starts after this piece began
    if (p.to !== null && p.from + skip >= p.to) continue;
    ainputs.push(path.join(base, src)); const k = ainputs.length;
    const trim = `atrim=start=${(p.from + skip).toFixed(3)}${p.to !== null ? `:end=${p.to.toFixed(3)}` : ''}`;
    filters.push(`[${k}:a]${trim},asetpts=PTS-STARTPTS,adelay=${Math.max(0, Math.round((p.at - T0) * 1000))}:all=1,volume=${volume},apad=whole_dur=${PAD}[a${k}]`);
  }
}
if (film.voiceTrack) place(film.voiceTrack.src, film.voiceTrack.t, { volume: film.voiceTrack.volume ?? 1 });
(film.lines || []).forEach(L => { if (L.audio) place(L.audio, L.t, { volume: L.volume ?? 1 }); });
(film.clips || []).forEach(Cl => { if (Cl.audio) place(Cl.audio, Cl.t0, { volume: Cl.volume ?? 0.7 }); });
// sfx: { src, t, volume, outputTime, offset (seconds into the file), len } — offset/len slice a longer file (outputTime only)
(film.sfx || []).forEach(S => place(S.src, S.t, { volume: S.volume ?? 0.8, film: !S.outputTime, offset: S.offset || 0, len: S.len ?? null }));
TM.inserts.forEach(I => { if (I.audio) place(I.audio, TM.outAt(I), { volume: I.volume ?? 0.8, film: false, offset: I.offset || 0, len: I.len }); });
// music: { src, volume, start (seconds into the track), at (output second it comes in), fadeIn, duck }
// duck: ratio of a sidechain compressor keyed by everything else (voices, sfx), so speech sits on top of the score
let musicK = null;
if (film.music) {
  const M = film.music, at = Math.max(0, (M.at || 0) - T0), skip = (M.start || 0) + Math.max(0, T0 - (M.at || 0));
  ainputs.push(path.join(base, M.src)); const k = ainputs.length;
  filters.push(`[${k}:a]atrim=start=${skip},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${M.fadeIn ?? (M.at ? 1.2 : 0.01)},adelay=${Math.round(at * 1000)}:all=1,volume=${M.volume ?? 0.3},afade=t=out:st=${Math.max(0, (to - from) / FPS - 1.5)}:d=1.5,apad=whole_dur=${PAD}[a${k}]`);
  musicK = k;
}
const ff = ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-'];
for (const a of ainputs) ff.push('-i', a);
if (ainputs.length) {
  const labels = ainputs.map((_, i) => `[a${i + 1}]`).join('');
  const others = ainputs.map((_, i) => i + 1).filter(k => k !== musicK);
  let mix = `${labels}amix=inputs=${ainputs.length}:normalize=0:dropout_transition=0`;
  if (musicK && film.music.duck && others.length) {
    filters.push(`${others.map(k => `[a${k}]`).join('')}amix=inputs=${others.length}:normalize=0:dropout_transition=0,aformat=sample_rates=48000:channel_layouts=stereo,asplit=2[vox][sc]`);
    filters.push(`[a${musicK}]aformat=sample_rates=48000:channel_layouts=stereo[mus];[mus][sc]sidechaincompress=threshold=${film.music.duckThreshold ?? 0.03}:ratio=${film.music.duck}:attack=20:release=450[mduck]`);
    mix = `[vox][mduck]amix=inputs=2:normalize=0:dropout_transition=0`;
  }
  ff.push('-filter_complex', `${filters.join(';')};${mix},loudnorm=I=-14:TP=-1.5:LRA=11,apad[aout]`, '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-shortest');
}
ff.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out);
const enc = spawn('ffmpeg', ff, { stdio: ['pipe', 'inherit', 'pipe'] });
let errTail = ''; enc.stderr.on('data', d => { errTail = (errTail + d).slice(-3000); });

const t0 = Date.now();
let crashes = 0;
for (let f = from; f <= to; f++) {
  let buf;
  try {
    await page.evaluate(f => window.seek(f), f);
    buf = await page.screenshot({ type: 'png', optimizeForSpeed: true });
  } catch (e) {
    // the browser died (GPU or memory): frames depend only on their number, so reopen and carry on here
    if (++crashes > 3) throw e;
    console.error(`\n[render] browser lost at frame ${f} (${e.message.slice(0, 80)}); reopening`);
    try { await browser.close(); } catch { }
    await open(); f--; continue;
  }
  if (!enc.stdin.write(buf)) await new Promise(r => enc.stdin.once('drain', r));
  if ((f - from) % (FPS * 2) === 0) process.stderr.write(`\rframe ${f}/${to} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
enc.stdin.end();
const code = await new Promise(r => enc.on('close', r));
await browser.close(); srv.close();
if (code !== 0) { console.error(errTail); process.exit(code); }
// second loudness pass: measure the mix, then apply a linear gain so the film lands on -14 LUFS exactly
if (ainputs.length) {
  const { execFileSync } = await import('child_process');
  const m = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${out}" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'`], { encoding: 'utf8' });
  const j = JSON.parse(m);
  const tmp = out.replace(/\.mp4$/, '.ln.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', out, '-c:v', 'copy', '-af', `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, out);
}
console.log(`\n${out}  ${(to - from + 1)} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

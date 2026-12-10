// Render the trailer: headless Chrome steps showcase/index.html frame by frame into ffmpeg, then the sound
// (showcase/mix.mjs) is laid under it. Usage:
//   node showcase/render.mjs cases/vela [out.mp4] [--from f] [--to f] [--still t[,t…]] [--no-audio] [--crf 16] [--nohud]
//   --page full: the long version instead (showcase/full.html, 1920 × 1080, sound by showcase/full-mix.mjs)
import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { findChrome, chromeArgs } from '../film/chrome.mjs';
import { startServer } from '../film/serve.mjs';

const args = process.argv.slice(2);
const dir = args[0].replace(/\/$/, '');
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PAGE = flag('--page', 'index');
const out = args[1] && !args[1].startsWith('--') ? args[1] : path.join(dir, 'trailer', 'out', PAGE === 'full' ? 'full.mp4' : 'trailer.mp4');
fs.mkdirSync(path.dirname(out), { recursive: true });
const FPS = 30;
let N, to;
const from = Number(flag('--from', 0));
const still = flag('--still', null);

const { srv, port } = await startServer(0);
let browser, page;
async function open() {
  browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 600000, args: [...chromeArgs(), '--font-render-hinting=none', '--disable-lcd-text'] });
  page = await browser.newPage();
  page.on('console', m => { if ((m.type() === 'error' || process.env.DEBUG) && !/Failed to load resource/.test(m.text())) console.error('[page]', m.text()); });
  page.on('pageerror', e => console.error('[pageerror]', e.message));
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) console.error('[http]', r.status(), r.url()); });
  const [w, h] = PAGE === 'full' ? [1920, 1080] : [1080, 1920];
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/showcase/${PAGE}.html?render=1&case=${encodeURIComponent(dir)}${args.includes('--nohud') ? '&nohud=1' : ''}`);
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
}
await open();
N = Math.round(await page.evaluate(() => window.__total) * FPS); to = Number(flag('--to', N - 1));

if (still !== null) {
  for (const s of still.split(',')) {
    const f = Math.round(Number(s) * FPS);
    // hair physics runs forward: step through the second before the still so it is the same as in the film
    for (let k = Math.max(0, f - 20); k <= f; k++) await page.evaluate(k => window.seek(k), k);
    const png = out.replace(/\.mp4$/, '') + `.t${s}.png`;
    await page.screenshot({ path: png });
    console.log(png);
  }
  await browser.close(); srv.close(); process.exit(0);
}

const silent = out.replace(/\.mp4$/, '.video.mp4');
const enc = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', flag('--crf', '16'), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', silent], { stdio: ['pipe', 'inherit', 'pipe'] });
let errTail = ''; enc.stderr.on('data', d => { errTail = (errTail + d).slice(-3000); });
const t0 = Date.now();
let crashes = 0;
for (let f = from; f <= to; f++) {
  let buf;
  try {
    if (f === from && from > 0) for (let k = Math.max(0, from - 30); k < from; k++) await page.evaluate(k => window.seek(k), k);
    await page.evaluate(f => window.seek(f), f);
    buf = await page.screenshot({ type: 'png', optimizeForSpeed: true });
  } catch (e) {
    if (++crashes > 3) throw e;
    console.error(`\n[render] browser lost at frame ${f} (${e.message.slice(0, 80)}); reopening`);
    try { await browser.close(); } catch { }
    await open(); for (let k = Math.max(0, f - 30); k < f; k++) await page.evaluate(k => window.seek(k), k); f--; continue;
  }
  if (!enc.stdin.write(buf)) await new Promise(r => enc.stdin.once('drain', r));
  if ((f - from) % 30 === 0) process.stderr.write(`\rframe ${f}/${to} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
enc.stdin.end();
const code = await new Promise(r => enc.on('close', r));
await browser.close(); srv.close();
if (code !== 0) { console.error(errTail); process.exit(code); }
if (args.includes('--no-audio') || from > 0) { fs.renameSync(silent, out); console.log(`\n${out}  ${to - from + 1} frames (no sound) in ${((Date.now() - t0) / 1000).toFixed(0)}s`); process.exit(0); }
const wav = path.join(dir, 'trailer', 'out', PAGE === 'full' ? 'full-mix.wav' : 'mix.wav');
execFileSync('node', [PAGE === 'full' ? 'showcase/full-mix.mjs' : 'showcase/mix.mjs', dir, wav], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]);
fs.rmSync(silent);
console.log(`\n${out}  ${to - from + 1} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

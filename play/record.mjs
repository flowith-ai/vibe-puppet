// Screenshot or record a play page headlessly through its deterministic window.seek(frame).
//   node play/record.mjs "play/runner.html?demo=1" out.mp4 --seconds 15 --fps 30 --w 1080 --h 1920
//   node play/record.mjs "play/vtuber.html?demo=1&wire=1" shots/x.png --at 2.5 --w 1080 --h 1350
// Page query gets w, h and fps added. A .png output takes one frame (--at seconds); .mp4 records --seconds.
import puppeteer from 'puppeteer-core';
import { findChrome, chromeArgs } from '../film/chrome.mjs';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startServer } from '../film/serve.mjs';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const pageRel = args[0], out = args[1];
const W = Number(flag('--w', 1280)), H = Number(flag('--h', 720)), FPS = Number(flag('--fps', 30));
const CHROME = findChrome();
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });

const { srv, port } = await startServer(0);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs() });
const page = await browser.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => errors.push(`[pageerror] ${e.message}`));
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
const sep = pageRel.includes('?') ? '&' : '?';
await page.goto(`http://127.0.0.1:${port}/${pageRel}${sep}w=${W}&h=${H}&fps=${FPS}`);
await page.waitForFunction('window.__ready === true', { timeout: 60000 });

if (out.endsWith('.png')) {
  await page.evaluate(f => window.seek(f), Math.round(Number(flag('--at', 1)) * FPS));
  await page.screenshot({ path: out });
  console.log(out);
} else {
  const N = Math.round(Number(flag('--seconds', 15)) * FPS);
  const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < N; f++) {
    await page.evaluate(f => window.seek(f), f);
    const buf = await page.screenshot({ type: 'png', optimizeForSpeed: true });
    if (!enc.stdin.write(buf)) await new Promise(r => enc.stdin.once('drain', r));
  }
  enc.stdin.end(); await new Promise(r => enc.on('close', r));
  console.log(out, N, 'frames');
}
if (errors.length) console.log('page messages:\n' + errors.join('\n'));
await browser.close(); srv.close();

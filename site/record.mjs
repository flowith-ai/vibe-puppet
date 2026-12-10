// Record (or screenshot) the official site's scripted visit, frame by frame through window.seek(frame).
//   node site/record.mjs cases/vela/site.json docs/media/site.mp4 --w 540 --h 960 --dpr 2       (phone, 1080×1920)
//   node site/record.mjs cases/vela/site.json docs/media/site-desktop.mp4 --w 1600 --h 900 --dpr 1.2   (1920×1080)
//   node site/record.mjs cases/vela/site.json shots/x.png --at 1.5,4,9 --w 540 --h 960 --dpr 2           (stills)
// --seconds defaults to the visit's own length; --crf 20.
import puppeteer from 'puppeteer-core';
import { findChrome, chromeArgs } from '../film/chrome.mjs';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { startServer } from '../film/serve.mjs';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [siteJson, out] = args;
const W = Number(flag('--w', 540)), H = Number(flag('--h', 960)), DPR = Number(flag('--dpr', 2)), FPS = Number(flag('--fps', 30));
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
const { srv, port } = await startServer(0);
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: [...chromeArgs(), '--font-render-hinting=none', '--hide-scrollbars'] });
const page = await browser.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => errors.push(`[pageerror] ${e.message}`));
page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`[http ${r.status()}] ${r.url()}`); });
await page.setViewport({ width: W, height: H, deviceScaleFactor: DPR });
await page.goto(`http://127.0.0.1:${port}/site/index.html?site=${encodeURIComponent(siteJson)}&demo=1&fps=${FPS}`);
await page.waitForFunction('window.__ready === true', { timeout: 180000 }).catch(e => { console.log(errors.join('\n')); throw e; });
await page.evaluate(() => document.fonts.ready);
const dur = Number(flag('--seconds', await page.evaluate(() => window.__duration)));

if (out.endsWith('.png') || out.endsWith('.jpg')) {
  const ats = String(flag('--at', '1')).split(',').map(Number);
  for (const at of ats) {
    await page.evaluate(f => window.seek(f), Math.round(at * FPS));
    const p = ats.length > 1 ? out.replace(/(\.\w+)$/, `-${at}$1`) : out;
    await page.screenshot({ path: p, type: p.endsWith('.jpg') ? 'jpeg' : 'png', quality: p.endsWith('.jpg') ? 90 : undefined });
    console.log(p);
  }
} else {
  const N = Math.round(dur * FPS);
  const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-vf', `scale=${Math.round(W * DPR / 2) * 2}:${Math.round(H * DPR / 2) * 2}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', flag('--crf', '20'), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let f = 0; f < N; f++) {
    await page.evaluate(f => window.seek(f), f);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95, optimizeForSpeed: true });
    if (!enc.stdin.write(buf)) await new Promise(r => enc.stdin.once('drain', r));
    if (f % 60 === 0) process.stderr.write(`  ${f}/${N} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
  }
  enc.stdin.end(); await new Promise(r => enc.on('close', r));
  console.log(out, N, 'frames', dur.toFixed(2), 's');
}
if (errors.length) console.log('page messages:\n' + [...new Set(errors)].slice(0, 30).join('\n'));
await browser.close(); srv.close();

// The vertical intro poster (showcase/poster.html) as a picture: 1080 × 1920 laid out, shot at 2× → 2160 × 3840.
// Usage: node showcase/poster.mjs [out.png]   (default docs/media/intro.png, plus a .jpg next to it)
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import { findChrome, chromeArgs } from '../film/chrome.mjs';
import { startServer } from '../film/serve.mjs';
import fs from 'fs';
import { execFileSync } from 'child_process';

const out = process.argv[2] || 'docs/media/intro.png';
// what the page shows besides docs/media: the parts as full-canvas layers, faces from the pose sheet, the master as a JPEG
const C = 'cases/vela', F = `${C}/trailer/full`;
fs.mkdirSync(`${F}/layers`, { recursive: true }); fs.mkdirSync(`${F}/faces`, { recursive: true });
for (const n of ['back_hair', 'body', 'face_base', 'eye_whites', 'irises', 'lashes', 'eyes_closed', 'eyes_happy', 'brows', 'mouth_X', 'mouth_A', 'mouth_O', 'front_hair'])
  if (!fs.existsSync(`${F}/layers/${n}.png`)) await sharp(`${C}/puppet/parts/${n}.png`).resize(480, 720).png().toFile(`${F}/layers/${n}.png`);
if (!fs.existsSync(`${C}/out/pose-sheet.png`)) execFileSync('node', ['tools/pose-sheet.mjs', C], { stdio: 'inherit' });
const cells = { rest: [0, 0], open60: [2, 0], oh: [4, 0], ee: [5, 0], blink: [6, 0], smile: [0, 1], wink: [1, 1], yaw: [3, 1] }; // pose-sheet cells, 360 × 540
for (const [n, [c, r]] of Object.entries(cells)) if (!fs.existsSync(`${F}/faces/${n}.jpg`)) await sharp(`${C}/out/pose-sheet.png`).extract({ left: c * 360 + 75, top: r * 540 + 70, width: 210, height: 250 }).jpeg({ quality: 92 }).toFile(`${F}/faces/${n}.jpg`);
if (!fs.existsSync(`${F}/master.jpg`)) await sharp(`${C}/puppet/master.png`).resize({ height: 1100 }).jpeg({ quality: 88 }).toFile(`${F}/master.jpg`);
const { srv, port } = await startServer(0);
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: [...chromeArgs(), '--font-render-hinting=none'] });
const page = await browser.newPage();
page.on('pageerror', e => console.error('[pageerror]', e.message));
page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) console.error('[http]', r.status(), r.url()); });
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 2 });
await page.goto(`http://127.0.0.1:${port}/showcase/poster.html`);
await page.waitForFunction('window.__ready === true', { timeout: 60000 });
await new Promise(r => setTimeout(r, 400));
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 1080, height: 1920 } });
await browser.close(); srv.close();
const jpg = out.replace(/\.png$/, '.jpg');
await sharp(out).jpeg({ quality: 90, mozjpeg: true }).toFile(jpg);
console.log(out, jpg);

// The live demo for GitHub Pages: the characters' official sites as a static folder.
// Each site is opened in headless Chrome at phone and desktop size and walked through (its scripted visit, every
// half second), and every file it asks this repo's server for — code, libraries, fonts, pictures — is copied into
// the folder, so it holds exactly what the sites use. The site code finds the repo root from its own URL, so the
// same files work at / locally and at /vibe-puppet/ on Pages.
// Usage: node tools/build-pages.mjs [out]   (default .work/pages); then push that folder to the gh-pages branch.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { findChrome, chromeArgs } from '../film/chrome.mjs';
import { startServer } from '../film/serve.mjs';

const OUT = process.argv[2] || '.work/pages';
const SITES = [['vela', 'cases/vela/site.json'], ['shen', 'cases/shen/site.json']];
const VIEWS = [{ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { width: 1600, height: 900, deviceScaleFactor: 1 }];

const { srv, port } = await startServer(0);
const origin = `http://127.0.0.1:${port}`;
const used = new Set();
const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 600000, args: chromeArgs() });
for (const [name, json] of SITES) for (const view of VIEWS) {
  const page = await browser.newPage();
  page.on('request', r => { const u = new URL(r.url()); if (u.origin === origin) used.add(decodeURIComponent(u.pathname)); });
  page.on('pageerror', e => console.error(`[${name}] pageerror`, e.message));
  await page.setViewport(view);
  await page.goto(`${origin}/site/index.html?site=${encodeURIComponent(json)}&demo=1&fps=30`);
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  const dur = await page.evaluate(() => window.__duration);
  for (let t = 0; t <= dur; t += 0.5) await page.evaluate(f => window.seek(f), Math.round(t * 30));
  await page.evaluate(() => document.fonts.ready);
  await page.close();
  console.log(`${name} ${view.width}×${view.height}: ${used.size} files so far`);
}
await browser.close(); srv.close();

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const p of [...used].sort()) {
  const src = p.replace(/^\//, '');
  if (!src || !fs.existsSync(src) || fs.statSync(src).isDirectory()) continue;
  fs.mkdirSync(path.join(OUT, path.dirname(src)), { recursive: true });
  fs.copyFileSync(src, path.join(OUT, src)); bytes += fs.statSync(src).size;
}
// the landing page: straight into Vela's site; Shen's is one link away
fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>vibe-puppet · live demo</title>
<meta http-equiv="refresh" content="0; url=site/index.html?site=cases/vela/site.json">
<p><a href="site/index.html?site=cases/vela/site.json">Vela · 星空偶像</a> · <a href="site/index.html?site=cases/shen/site.json">沈既白 · 深夜电台</a> · <a href="https://github.com/flowith-ai/vibe-puppet">GitHub</a></p>\n`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
fs.copyFileSync('LICENSE', path.join(OUT, 'LICENSE')); fs.copyFileSync('ASSETS.md', path.join(OUT, 'ASSETS.md'));
console.log(`${OUT}: ${used.size} files, ${(bytes / 1048576).toFixed(1)} MB`);

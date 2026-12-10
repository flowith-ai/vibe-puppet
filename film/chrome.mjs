// Find a Chrome/Chromium to drive headless: $CHROME, then the usual install places.
// None found: `npx @puppeteer/browsers install chrome@stable` and point CHROME at what it prints.
import fs from 'fs';
import os from 'os';
import path from 'path';

export function findChrome() {
  const home = os.homedir();
  const tries = [
    process.env.CHROME,
    // Playwright / Puppeteer caches (newest first)
    ...['Library/Caches/ms-playwright', '.cache/ms-playwright', '.cache/puppeteer/chrome'].flatMap(d => {
      const root = path.join(home, d); if (!fs.existsSync(root)) return [];
      return fs.readdirSync(root).sort().reverse().flatMap(v => [
        path.join(root, v, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(root, v, 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(root, v, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
        path.join(root, v, 'chrome-linux64/chrome'), path.join(root, v, 'chrome-linux/chrome'),
      ]);
    }),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean);
  const hit = tries.find(p => fs.existsSync(p));
  if (!hit) throw new Error('No Chrome found. Install one (npx @puppeteer/browsers install chrome@stable) and set CHROME=/path/to/chrome');
  return hit;
}
// GPU flags differ by platform: Metal on macOS, SwiftShader elsewhere (always works headless)
export const chromeArgs = () => process.platform === 'darwin'
  ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// Thin wrapper over Flowith's canvas-cowork CLI (every call is priced like a card made by hand).
// Set FLOWITH_HOME to keep a sign-in per account (default: <repo>/.cw), CW to point at a local CLI build.
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the CLI: $CW, a local copy in .tools/, else the published package through npx
const LOCAL = process.env.CW || path.join(ROOT, '.tools/package/dist/canvas-cowork.mjs');
const [BIN, PRE] = fs.existsSync(LOCAL) ? ['node', [LOCAL]] : ['npx', ['-y', '@flowith/canvas-cowork@2']];
const HOME = process.env.FLOWITH_HOME || path.join(ROOT, '.cw');

export function cw(args, { timeout = 900, quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const full = [...PRE, ...args, '--json', '--timeout', String(timeout)];
    if (!quiet) process.stderr.write(`  cw ${args.map(a => (a.length > 70 ? a.slice(0, 67) + '…' : a)).join(' ')}\n`);
    execFile(BIN, full, { env: { ...process.env, FLOWITH_HOME: HOME }, maxBuffer: 1 << 26, timeout: (timeout + 60) * 1000 }, (err, stdout, stderr) => {
      let json = null;
      try { json = JSON.parse(stdout); } catch { const m = stdout.match(/\{[\s\S]*\}\s*$/); if (m) try { json = JSON.parse(m[0]); } catch {} }
      if (err && !json) return reject(new Error(`cw ${args[0]} failed: ${(stderr || err.message).slice(-1500)}`));
      resolve(json ?? { raw: stdout });
    });
  });
}

// pull card refs out of whatever shape a command answers with
export function cardsOf(res) {
  const out = [];
  const walk = v => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v.ref === 'string' && (v.path || v.kind || v.status || v.title)) out.push(v);
    for (const k of Object.keys(v)) if (typeof v[k] === 'object') walk(v[k]);
  };
  walk(res);
  const seen = new Set();
  return out.filter(c => !seen.has(c.ref) && seen.add(c.ref));
}

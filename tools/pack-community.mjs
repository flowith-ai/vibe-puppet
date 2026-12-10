// Pack the Flowith community template from this repo: .work/community/vibe-puppet/{publish.json, release-note.md, template/}.
// template/ = the repo's tracked files (git ls-files, so nothing ignored gets in) + project.json, PROJECT.md,
// film.mp4, poster.jpg, LICENSES.md and samples/. Check it with the team's community/tools/check.mjs before publishing.
// Usage: node tools/pack-community.mjs
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const OUT = '.work/community/vibe-puppet', T = path.join(OUT, 'template');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(T, { recursive: true });
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean)
  .filter(f => !f.startsWith('community/') && !f.startsWith('docs/media/'));
for (const f of files) { if (!fs.existsSync(f)) continue; fs.mkdirSync(path.join(T, path.dirname(f)), { recursive: true }); fs.copyFileSync(f, path.join(T, f)); }
fs.copyFileSync('community/project.json', path.join(T, 'project.json'));
fs.copyFileSync('community/PROJECT.md', path.join(T, 'PROJECT.md'));
fs.copyFileSync('docs/media/showcase.mp4', path.join(T, 'film.mp4'));
fs.copyFileSync('docs/media/poster.jpg', path.join(T, 'poster.jpg'));
fs.mkdirSync(path.join(T, 'samples'));
for (const n of ['kiko', 'dango', 'qingluan', 'rin']) fs.copyFileSync(`docs/media/${n}.mp4`, path.join(T, 'samples', `${n}.mp4`));
fs.mkdirSync(path.join(T, 'docs/media'), { recursive: true });
for (const f of fs.readdirSync('docs/media')) if (/\.(gif|jpg)$/.test(f)) fs.copyFileSync(`docs/media/${f}`, path.join(T, 'docs/media', f));
fs.writeFileSync(path.join(T, 'LICENSES.md'), `# Licences\n\n## Code\n\n${fs.readFileSync('LICENSE', 'utf8')}\n${fs.readFileSync('ASSETS.md', 'utf8').replace(/^# /m, '## ')}`);
fs.copyFileSync('community/publish.json', path.join(OUT, 'publish.json'));
fs.copyFileSync('community/release-note.md', path.join(OUT, 'release-note.md'));
let n = 0, bytes = 0; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } }; walk(T);
console.log(`${T}: ${n} files, ${(bytes / 1048576).toFixed(1)} MB`);

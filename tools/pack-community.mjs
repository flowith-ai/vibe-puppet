// Pack a Flowith community template from this repo: .work/community/<folder>/{publish.json, release-note.md, template/}.
// Two templates: suite (一张图，一个 IP: every module) and vtuber (一张图，虚拟主播: the talking film only).
// template/ = the repo's tracked files (git ls-files, so nothing ignored gets in; the vtuber pack leaves out the other modules'
// case assets) + project.json, PROJECT.md, film.mp4, poster.jpg, LICENSES.md and samples/.
// Check it with the team's community/tools/check.mjs before publishing.
// Usage: node tools/pack-community.mjs suite|vtuber
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const NAME = process.argv[2] || 'suite';
const CFG = {
  suite: { film: 'docs/media/showcase.mp4', poster: 'docs/media/poster.jpg', samples: ['vtuber', 'radio', 'card', 'world', 'comic', 'game', 'site', 'full'], leaveOut: [] },
  vtuber: { film: 'docs/media/vtuber.mp4', poster: 'docs/media/vtuber-poster.jpg', samples: ['radio'],
    leaveOut: ['cases/vela/showcase', 'cases/vela/world', 'cases/vela/comic', 'cases/vela/game', 'cases/vela/stunt', 'cases/vela/stickers', 'cases/vela/showcase-voice', 'cases/vela/music/showcase', 'cases/vela/trailer', 'showcase/', 'docs/TRAILER.md'] },
}[NAME];
if (!CFG) throw new Error('usage: node tools/pack-community.mjs suite|vtuber');
const SRC = path.join('community', NAME), pub = JSON.parse(fs.readFileSync(path.join(SRC, 'publish.json'), 'utf8'));
const OUT = path.join('.work/community', pub.folder), T = path.join(OUT, 'template');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(T, { recursive: true });
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean)
  .filter(f => !f.startsWith('community/') && !f.startsWith('docs/media/') && !CFG.leaveOut.some(p => f.startsWith(p)));
for (const f of files) { if (!fs.existsSync(f)) continue; fs.mkdirSync(path.join(T, path.dirname(f)), { recursive: true }); fs.copyFileSync(f, path.join(T, f)); }
for (const f of ['project.json', 'PROJECT.md']) fs.copyFileSync(path.join(SRC, f), path.join(T, f));
fs.copyFileSync(CFG.film, path.join(T, 'film.mp4'));
fs.copyFileSync(CFG.poster, path.join(T, 'poster.jpg'));
fs.mkdirSync(path.join(T, 'samples'));
for (const n of CFG.samples) fs.copyFileSync(`docs/media/${n}.mp4`, path.join(T, 'samples', `${n}.mp4`));
fs.mkdirSync(path.join(T, 'docs/media'), { recursive: true });
for (const f of fs.readdirSync('docs/media')) if (/\.(gif|jpg)$/.test(f)) fs.copyFileSync(`docs/media/${f}`, path.join(T, 'docs/media', f));
fs.writeFileSync(path.join(T, 'LICENSES.md'), `# Licences\n\n## Code\n\n${fs.readFileSync('LICENSE', 'utf8')}\n${fs.readFileSync('ASSETS.md', 'utf8').replace(/^# /m, '## ')}`);
fs.copyFileSync(path.join(SRC, 'publish.json'), path.join(OUT, 'publish.json'));
fs.copyFileSync(path.join(SRC, 'release-note.md'), path.join(OUT, 'release-note.md'));
let n = 0, bytes = 0; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } }; walk(T);
console.log(`${T}: ${n} files, ${(bytes / 1048576).toFixed(1)} MB`);

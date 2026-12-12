// Make a score for a film with Seed Audio on the film's canvas and save it next to the film.
// Usage: node tools/music.mjs cases/<case>/film.json --seconds 54 --prompt "…" [--out music/score.wav]
//        [--kind sfx|ambience]: a sound effect or an ambience instead (one sound per card, laid on the film's clock in code)
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { cw } from '../cut/cw.mjs';

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : undefined; };
const filmPath = argv[0], film = JSON.parse(fs.readFileSync(filmPath, 'utf8')), base = path.dirname(filmPath);
const out = path.join(base, opt('out') || 'music/score.wav'); fs.mkdirSync(path.dirname(out), { recursive: true });
const C = film.canvas ? ['--canvas', film.canvas] : [];
const r = await cw(['call', 'generate_audio', JSON.stringify({ canvasId: film.canvas, title: `${film.title || 'film'} · ${opt('kind') || 'music'}${opt('kind') ? ' · ' + path.basename(out, path.extname(out)) : ''}`, prompt: opt('prompt'), kind: opt('kind') || 'music', durationSeconds: Number(opt('seconds') || 30) })]);
const ans = r.answer || r, card = ans.card?.ref || ans.card || ans.cardRef || ans.ref;
if (!card) throw new Error('music failed: ' + JSON.stringify(r).slice(0, 500));
await cw(['wait', ans.taskId || card, ...C], { timeout: 900 });
const tmp = path.join(base, '.dl', 'music-' + card); fs.mkdirSync(tmp, { recursive: true });
await cw(['save', card, '--out', tmp, ...C], { quiet: true });
const f = fs.readdirSync(tmp).map(x => path.join(tmp, x)).find(x => /\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(x));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', f, '-ar', '48000', '-ac', '2', out]);
const secs = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8' }));
// what made it, next to it (music/score.wav → music/score.json)
fs.writeFileSync(out.replace(/\.[a-z0-9]+$/i, '.json'), JSON.stringify({ card, kind: opt('kind') || 'music', prompt: opt('prompt'), seconds: Number(opt('seconds') || 30), actualSeconds: +secs.toFixed(2) }, null, 1));
console.log(JSON.stringify({ card, out, seconds: +secs.toFixed(2) }));

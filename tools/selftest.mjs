// Self-test: the checks that keep the pipeline honest, all offline and free (no Flowith calls).
//   1. timing maths: cue resolution and inserts (film time ⇄ output time, sound pieces)
//   2. alignment: parts shifted by known amounts are put back exactly (cut/fit.mjs)
//   3. lip-sync: synthetic vowels come back as the right mouth shapes (voice/visemes.mjs)
//   4. determinism: the same frame rendered twice is pixel-identical, and frames differ when they should
// Usage: npm test   (needs Chrome and ffmpeg)
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';
import { resolveCues, timeMap } from '../film/cues.js';
import { analyse } from '../voice/visemes.mjs';

let failed = 0;
const ok = (cond, what, detail = '') => { console.log(`${cond ? '✓' : '✗'} ${what}${detail ? ' — ' + detail : ''}`); if (!cond) failed++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// 1. timing --------------------------------------------------------------------------------------
{
  const f = resolveCues({
    autoDuration: true, tail: 1, voice: { start: 0.5, gap: 0.5 },
    lines: [{ text: 'a', t: 0.5, dur: 2 }, { text: 'b', t: 3, dur: 1 }, { text: 'c', t: 5, dur: 2 }],
    head: [{ cueEnd: 2, dt: 0.2, yaw: 1 }, { cue: 1, yaw: 0 }],
    overlays: [{ cue: 2, until: 3, dt1: 0.1, html: '' }],
    inserts: [{ cueEnd: 1, dt: 0.25, frames: 'x', count: 30, fps: 30, len: 1 }, { cueEnd: 1, dt: 0.25, frames: 'y', count: 60, fps: 30, len: 2 }],
  });
  ok(f.duration === 8, 'autoDuration from the last line', `${f.duration}`);
  ok(f.head[0].t === 0.5 && near(f.head[1].t, 4.2), 'cue keys resolve and stay sorted', JSON.stringify(f.head.map(k => k.t)));
  ok(f.overlays[0].t0 === 3 && near(f.overlays[0].t1, 7.1), 'spans take t0/t1 from cues');
  const T = timeMap(f);
  ok(near(T.total, 11), 'inserts lengthen the output', `${T.total}`);
  const a = T.toFilm(2.5), b = T.toFilm(3.0), c = T.toFilm(4.0), d = T.toFilm(6.0);
  ok(a.t === 2.5 && !a.insert, 'before an insert, film time = output time');
  ok(b.insert?.frames === 'x' && near(b.local, 0.25) && b.t === 2.75, 'inside the first insert the film is frozen', JSON.stringify(b));
  ok(c.insert?.frames === 'y' && near(c.local, 0.25), 'back-to-back inserts play in order', JSON.stringify(c));
  ok(near(d.t, 3.0) && !d.insert, 'after the inserts the film resumes where it stopped', JSON.stringify(d));
  ok(near(T.toOut(3.0), 6.0) && near(T.outAt(T.inserts[1]), 3.75), 'output time of film moments and inserts');
  const p = T.pieces(0.5);
  ok(p.length === 2 && near(p[0].to, 2.25) && near(p[1].at, 5.75), 'a voice track is cut around inserts', JSON.stringify(p));
}

// 2. alignment -----------------------------------------------------------------------------------
{
  const dir = '.work/selftest/fit'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
  execFileSync('node', ['tools/make-test-puppet.mjs', path.join(dir, 'src')], { stdio: 'ignore' });
  const parts = fs.readdirSync(path.join(dir, 'src/parts')).filter(f => f.endsWith('.png'));
  // the master is the recomposed picture; each part is shifted the way a model drifts
  const order = ['back_hair', 'body', 'face_base', 'eye_white_l', 'eye_white_r', 'iris_l', 'iris_r', 'lash_l', 'lash_r', 'brow_l', 'brow_r', 'mouth_X', 'front_hair'];
  const meta = await sharp(path.join(dir, 'src/parts', parts[0])).metadata();
  await sharp({ create: { width: meta.width, height: meta.height, channels: 4, background: '#eef2f4' } })
    .composite(order.filter(n => parts.includes(n + '.png')).map(n => ({ input: path.join(dir, 'src/parts', n + '.png') }))).png().toFile(path.join(dir, 'master.png'));
  const shifts = { back_hair: [7, -5], body: [-4, 9], face_base: [12, 3], front_hair: [-9, -11] };
  for (const [n, [dx, dy]] of Object.entries(shifts)) {
    const grown = await sharp(path.join(dir, 'src/parts', n + '.png')).extend({ top: Math.max(0, dy), bottom: Math.max(0, -dy), left: Math.max(0, dx), right: Math.max(0, -dx), background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    await sharp(grown).extract({ left: Math.max(0, -dx), top: Math.max(0, -dy), width: meta.width, height: meta.height }).png().toFile(path.join(dir, 'raw', n + '.png'));
  }
  execFileSync('node', ['cut/fit.mjs', dir], { stdio: 'ignore' });
  const qa = JSON.parse(fs.readFileSync(path.join(dir, 'qa.json'), 'utf8'));
  for (const [n, [dx, dy]] of Object.entries(shifts)) {
    const s = qa.parts[n].shift || [0, 0];
    ok(s[0] === -dx && s[1] === -dy, `alignment undoes a (${dx}, ${dy}) drift on ${n}`, `found ${JSON.stringify(s)}`);
  }
}

// 3. lip-sync ------------------------------------------------------------------------------------
{
  // source-filter vowels: a 120 Hz glottal pulse train through formant resonators (F1, F2, F3)
  const sr = 16000, F = { A: [800, 1250], I: [320, 2300], O: [520, 900], E: [520, 1900], U: [340, 780] }, seq = ['A', 'I', 'O', 'E', 'U'];
  const reson = (x, f, bw) => { const r = Math.exp(-Math.PI * bw / sr), c = 2 * r * Math.cos(2 * Math.PI * f / sr), y = new Float32Array(x.length); for (let n = 0; n < x.length; n++) y[n] = x[n] + c * (y[n - 1] || 0) - r * r * (y[n - 2] || 0); return y; };
  const seg = Math.round(sr * 0.45), gap = Math.round(sr * 0.25);
  const pcm = new Float32Array((seg + gap) * seq.length + gap);
  seq.forEach((v, k) => {
    let x = new Float32Array(seg); for (let n = 0; n < seg; n += Math.round(sr / 120)) x[n] = 1;
    for (const [f, bw] of [[F[v][0], 70], [F[v][1], 90], [2600, 120]]) x = reson(x, f, bw);
    let m = 0; for (const s of x) m = Math.max(m, Math.abs(s));
    const at = gap + k * (seg + gap); for (let n = 0; n < seg; n++) pcm[at + n] = 0.5 * x[n] / m * Math.min(1, n / 200, (seg - n) / 200);
  });
  const { keys } = analyse(pcm, { sr, fps: 30 });
  const at = t => { let v = 'X'; for (const x of keys) if (x.t <= t) v = x.v; return v; };
  const got = seq.map((_, k) => { const t0 = (gap + k * (seg + gap)) / sr, c = {}; for (let t = t0 + 0.05; t < t0 + seg / sr - 0.05; t += 1 / 30) { const v = at(t); if (v !== 'X') c[v] = (c[v] || 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || 'X'; });
  ok(got.join('') === seq.join(''), 'synthetic vowels map to their mouth shapes', `${seq.join('')} → ${got.join('')}`);
  const closed = [0.1, 0.83, 1.53].every(t => at(t) === 'X');
  ok(closed, 'the mouth is shut in the pauses');
}

// 4. determinism ---------------------------------------------------------------------------------
{
  const still = t => execFileSync('node', ['film/render.mjs', 'cases/_test/film.json', '.work/selftest/r.mp4', '--still', String(t)], { encoding: 'utf8' }).trim().split('\n').pop();
  const raw = async f => (await sharp(f).raw().toBuffer());
  const a = await raw(still(1.5)); const b = await raw(still(1.5)); const c = await raw(still(2.5));
  let same = 0, diff = 0; for (let i = 0; i < a.length; i++) { same += Math.abs(a[i] - b[i]); diff += Math.abs(a[i] - c[i]); }
  ok(same === 0, 'the same frame renders pixel-identical twice', `sum |Δ| = ${same}`);
  ok(diff / a.length > 0.2, 'different moments render differently', `mean |Δ| = ${(diff / a.length).toFixed(2)}`);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

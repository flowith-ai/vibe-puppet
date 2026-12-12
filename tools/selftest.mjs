// Self-test: the checks that keep the pipeline honest, all offline and free (no Flowith calls).
//   1. timing maths: cue resolution and inserts (film time ⇄ output time, sound pieces)
//   2. alignment: parts shifted by known amounts are put back exactly (cut/fit.mjs)
//   3. lip-sync: synthetic vowels come back as the right mouth shapes (voice/visemes.mjs)
//   4. determinism: the same frame rendered twice is pixel-identical, and frames differ when they should
//   5. continuous mouth: jaw opening follows the vowel (A wide open, I/U less), lip form follows F2 (I wide, U round)
//   6. tools: comic bubble wrapping keeps phrases whole, the loop-seam score, the beat tracker on a click track
//   7. lips rig: the lip line is found on a drawn mouth, the split is lossless, the lower lip drops and the inside fills the gap
//   8. mouth corners: the corners of a drawn smile are measured where they are (the open mouth hangs from them)
//   9. 2.5D layers: a near thing is taken out of the layer behind and repainted from what is around it; a receding floor is kept
//  10. the rig at rest = the picture (cut/lock.mjs): redrawn parts locked back, a wing lobe, a halo rail over the hair
//  11. several wings from one root, a solid lock (no cracks in the figure), the face box for --face-crop
//  12. a pendant cut out of the hair it hangs over: the picture's own pixels, and hair (no metal) left under it
//  13. unbg: the background a locked part owned is taken out (the rig at rest unchanged), and a glow goes see-through
// Usage: npm test   (needs Chrome and ffmpeg)
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import sharp from 'sharp';
import { resolveCues, timeMap } from '../film/cues.js';
import { analyse, mouthTrack } from '../voice/visemes.mjs';
import { fit as fitBubble, phrases } from '../comic/wrap.js';
import { seamScore } from '../world/seam.mjs';
import { cornerY } from '../cut/mouth-corners.mjs';
import { backLayers } from '../site/ldi.mjs';
import { lockRest } from '../cut/lock.mjs';
import { wingRoot, wingPairs } from '../cut/wings.mjs';
import { faceBox } from '../cut/face-box.mjs';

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
  // 5. the continuous mouth on the same vowels: median opening and form over the middle of each vowel
  const M = mouthTrack(pcm, { sr });
  const mid = (arr, k) => { const t0 = (gap + k * (seg + gap)) / sr, v = []; for (let t = t0 + 0.12; t < t0 + seg / sr - 0.12; t += 0.01) v.push(arr[Math.round(t * M.rate)]); v.sort((a, b) => a - b); return v[v.length >> 1]; };
  const op = Object.fromEntries(seq.map((v, k) => [v, mid(M.open, k)])), fm = Object.fromEntries(seq.map((v, k) => [v, mid(M.form, k)]));
  const fmt = o => Object.entries(o).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' ');
  ok(op.A > 0.5 && op.A > op.I && op.A > op.U, 'the jaw opens most on A', fmt(op));
  ok(fm.I > 0.2 && fm.U < -0.2 && fm.I > fm.A && fm.A > fm.U, 'lip form: I wide, U round', fmt(fm));
  const pause = [0.12, 0.85, 1.55].map(t => M.open[Math.round(t * M.rate)]);
  ok(pause.every(v => v < 0.05), 'the continuous mouth is shut in the pauses', pause.map(v => v.toFixed(2)).join(' '));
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

// 6. tools -----------------------------------------------------------------------------------------
{
  const text = '今晚想听歌，还是听我讲星星的故事？', w = fitBubble(text, 260, 200, 44, 20);
  const bounds = new Set(); let n = 0; for (const p of phrases(text)) bounds.add(n += [...p].length);
  let at = 0; const cuts = w.rows.slice(0, -1).map(r => at += [...r].length);
  ok(w.rows.join('') === text && w.rows.length >= 2 && cuts.every(c => bounds.has(c)), 'bubble text wraps at phrase breaks', JSON.stringify(w.rows) + ` @${w.size}px`);
  // a textured picture that loops (whole cycles across the width) vs the same texture cut short (a jump at the wrap)
  const W = 400, H = 100, mk = (stretch, name) => { const r = (() => { let s = 7; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })(), b = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x * stretch / W, v = 128 + 55 * Math.sin(2 * Math.PI * (7 * u + y / 40)) + 35 * Math.sin(2 * Math.PI * 13 * u) + 30 * (r() - 0.5); b.fill(Math.max(0, Math.min(255, Math.round(v))), (y * W + x) * 3, (y * W + x) * 3 + 3); }
    return sharp(b, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`.work/selftest/seam-${name}.png`); };
  fs.mkdirSync('.work/selftest', { recursive: true }); await mk(1, 'loop'); await mk(0.93, 'cut');
  const sa = await seamScore('.work/selftest/seam-loop.png'), sb = await seamScore('.work/selftest/seam-cut.png');
  ok(sa.ratio < 1.6 && sb.ratio > 1.6, 'the seam score tells a loop from a cut', `${sa.ratio} vs ${sb.ratio}`);
  // a click track at 120 BPM with louder low downbeats, starting at 0.3 s
  const sr = 22050, secs = 12, pcm = new Float32Array(sr * secs);
  for (let k = 0; 0.3 + k * 0.5 < secs - 0.1; k++) { const at = Math.round((0.3 + k * 0.5) * sr), down = k % 4 === 0; for (let n = 0; n < sr * 0.08; n++) pcm[at + n] += Math.exp(-n / (sr * 0.02)) * (down ? 0.9 * Math.sin(2 * Math.PI * 60 * n / sr) : 0.35 * Math.sin(2 * Math.PI * 1500 * n / sr)); }
  const wav = '.work/selftest/clicks.wav', hdr = Buffer.alloc(44), data = Buffer.alloc(pcm.length * 2);
  pcm.forEach((v, i) => data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), i * 2));
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22); hdr.writeUInt32LE(sr, 24); hdr.writeUInt32LE(sr * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(data.length, 40);
  fs.writeFileSync(wav, Buffer.concat([hdr, data]));
  execFileSync('node', ['tools/beats.mjs', wav, '--json', '.work/selftest/beats.json'], { stdio: 'ignore' });
  const bt = JSON.parse(fs.readFileSync('.work/selftest/beats.json', 'utf8'));
  ok(Math.abs(bt.bpm - 120) <= 1.5, 'the beat tracker finds the tempo', `${bt.bpm} BPM`);
  ok(bt.downbeats.length >= 4 && bt.downbeats.every(t => Math.abs(((t - 0.3) % 2 + 2) % 2) < 0.06 || Math.abs(((t - 0.3) % 2 + 2) % 2 - 2) < 0.06), 'downbeats land on the accented clicks', bt.downbeats.slice(0, 5).join(' '));
}

// 7. lips rig -------------------------------------------------------------------------------------
{
  // a closed mouth with a known smile line: lips colour inside an ellipse, a 3 px dark line y = 38 + 10·((x−100)/60)²
  const dir = '.work/selftest/lips', W = 200, H = 80, X0 = 500, Y0 = 600;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'rig'), { recursive: true });
  const curve = x => 38 + 10 * ((x - 100) / 60) ** 2;
  const mouth = Buffer.alloc(W * H * 4), open = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, inE = ((x - 100) / 78) ** 2 + ((y - 42) / 30) ** 2 < 1;
    const onLine = x >= 40 && x <= 160 && Math.abs(y - curve(x)) <= 1;
    mouth.set(onLine ? [90, 40, 44, 255] : inE ? [232, 168, 160, 255] : [0, 0, 0, 0], i);
    open.set(!inE ? [0, 0, 0, 0] : y < 30 ? [246, 242, 236, 255] : y < 52 ? [70, 24, 30, 255] : [196, 92, 96, 255], i);
  }
  const png = (b, f) => sharp(b, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(dir, 'rig', f));
  await png(mouth, 'mouth_X.png'); await png(open, 'mouth_A.png');
  const part = (id, viseme) => ({ id, viseme, x: X0, y: Y0, w: W, h: H, z: 10, depth: 0.5, role: 'mouth', group: 'head', src: `rig/${id}.png` });
  fs.writeFileSync(path.join(dir, 'puppet.json'), JSON.stringify({ parts: [part('mouth_X', 'X'), part('mouth_A', 'A')] }));
  execFileSync('node', ['cut/lips.mjs', dir], { stdio: 'ignore' });
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'puppet.json'), 'utf8')), L = data.lips;
  const xs = L.line.map(p => p[0]), err = Math.max(...L.line.map(([x, y]) => Math.abs(y - (Y0 + curve(x - X0)))));
  ok(Math.abs(xs[0] - (X0 + 40)) <= 2 && Math.abs(xs.at(-1) - (X0 + 160)) <= 2 && err <= 1.01, 'the lip line is found on a drawn mouth', `corners ${xs[0] - X0}…${xs.at(-1) - X0}, max error ${err.toFixed(2)} px`);
  const [up, lo] = await Promise.all(['mouth_upper.png', 'mouth_lower.png'].map(f => sharp(path.join(dir, 'rig', f)).raw().toBuffer()));
  let lost = 0; for (let i = 3; i < mouth.length; i += 4) lost = Math.max(lost, Math.abs(up[i] + lo[i] - mouth[i]));
  ok(lost <= 1, 'split at the line, the two lips add up to the closed mouth', `max alpha error ${lost}`);
  ok(data.parts.filter(p => p.lip).map(p => p.lip).join() === 'inner,lower,upper', 'the inside is drawn under the lips');
  // geometry: the rig's own maths, on that line
  const { Puppet } = await import('../runtime/puppet.js');
  const pz = Object.create(Puppet.prototype); pz.lips = { ...L, x0: xs[0], x1: xs.at(-1), cx: (xs[0] + xs.at(-1)) / 2 };
  const cx = pz.lips.cx, ln = pz.lipLine(cx), inner = { vx: 16, vy: 8 };
  const shut = pz.lipState({ mouthOpen: 0 }), ah = pz.lipState({ mouthOpen: 0.85, mouthForm: 0.1 });
  const at = (S, lip, x, y, v = 0) => pz.lipPoint(S, lip, x, y, v, inner);
  ok([['upper', ln - 1], ['lower', ln + 3]].every(([lip, y]) => at(shut, lip, cx, y)[1] === y) && shut.alpha === 0, 'silent, the lips stay shut and the inside is hidden');
  const dropMid = at(ah, 'lower', cx, ln + 3)[1] - (ln + 3), dropCorner = at(ah, 'lower', xs[0] + 1, ln + 3)[1] - (ln + 3), lift = (ln - 1) - at(ah, 'upper', cx, ln - 1)[1];
  ok(dropMid > 0.6 * ah.gap && dropCorner < 0.15 * dropMid && lift < dropMid / 3, 'on A the lower lip drops, most in the middle; the upper lip barely moves', `drop ${dropMid.toFixed(1)} px (corner ${dropCorner.toFixed(1)}), lift ${lift.toFixed(1)} px`);
  const top = at(ah, 'inner', cx, 0, 0)[1], bot = at(ah, 'inner', cx, 0, 16 * 7)[1];
  ok(top <= ln - lift + 0.01 && bot >= ln + L.thick / 2 + dropMid, 'the inside fills the gap between the lips', `${top.toFixed(1)} → ${bot.toFixed(1)}`);
  const width = S => at(S, 'lower', xs.at(-1), ln)[0] - at(S, 'lower', xs[0], ln)[0];
  ok(width(pz.lipState({ mouthOpen: 0.6, mouthForm: -1 })) < width(pz.lipState({ mouthOpen: 0.6, mouthForm: 1 })), 'oo draws the corners in, ee spreads them');
}

// 8. mouth corners --------------------------------------------------------------------------------
{
  // a smile: a 3 px dark line y = 20 + 12·((x−100)/90)² across the lips; the corners are its outer columns
  const W = 200, H = 50, dir = '.work/selftest/corners', buf = Buffer.alloc(W * H * 4);
  fs.mkdirSync(dir, { recursive: true });
  const curve = x => 20 + 12 * ((x - 100) / 90) ** 2;
  for (let y = 0; y < H; y++) for (let x = 10; x <= 190; x++) buf.set(Math.abs(y - curve(x)) <= 1 ? [80, 36, 40, 255] : Math.abs(y - curve(x)) < 9 ? [230, 166, 158, 255] : [0, 0, 0, 0], (y * W + x) * 4);
  await sharp(buf, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${dir}/smile.png`);
  const outer = []; for (let x = 10; x <= 190; x++) if (Math.abs(x - W / 2) > W * 0.3) outer.push(Math.round(curve(x)));
  outer.sort((a, b) => a - b);
  const got = await cornerY(`${dir}/smile.png`), want = outer[outer.length >> 1];
  ok(Math.abs(got - want) <= 1, 'the corners of a drawn smile are found where they are', `y ${got} (drawn ${want}; the middle of the line is at ${curve(100)})`);
}

// 9. 2.5D layers ----------------------------------------------------------------------------------
{
  // a far blue wall (depth 0.1), a near red block (0.9) in front of it, and a floor receding into the wall
  const W = 240, H = 160, dir = '.work/selftest/ldi', pic = Buffer.alloc(W * H * 3), dep = Buffer.alloc(W * H);
  fs.mkdirSync(dir, { recursive: true });
  const block = (x, y) => x >= 80 && x < 160 && y >= 40 && y < 100, floor = y => y >= 120;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const d = block(x, y) ? 0.9 : floor(y) ? 0.1 + 0.4 * (y - 120) / 40 : 0.1;
    dep[i] = Math.round(d * 255);
    pic.set(block(x, y) ? [220, 40, 40] : floor(y) ? [120, 100, 80] : [30, 60, 150], i * 3);
  }
  await sharp(pic, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${dir}/pic.png`);
  await sharp(dep, { raw: { width: W, height: H, channels: 1 } }).png().toFile(`${dir}/depth.png`);
  const r = await backLayers(`${dir}/pic.png`, `${dir}/depth.png`, `${dir}/back`, { layers: 2 });
  ok(r.layers.length === 1 && r.layers[0].t > 0.12 && r.layers[0].t < 0.88, 'one layer behind, its threshold between the wall and the block', JSON.stringify(r.layers));
  const bc = await sharp(`${dir}/back-0.webp`).removeAlpha().raw().toBuffer(), bd = await sharp(`${dir}/back-0-depth.webp`).greyscale().raw().toBuffer();
  let inBlock = 0, nb = 0, onFloor = 0, nf = 0, nearer = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, diff = k => Math.abs(bc[i * 3 + k] - pic[i * 3 + k]);
    if (block(x, y) && x > 86 && x < 154 && y > 46 && y < 94) { inBlock += Math.abs(bc[i * 3] - 30) + Math.abs(bc[i * 3 + 1] - 60) + Math.abs(bc[i * 3 + 2] - 150); nb++; }
    if (floor(y) && y > 124) { onFloor += diff(0) + diff(1) + diff(2); nf++; }
    if (bd[i] > dep[i] + 3) nearer++;
  }
  ok(inBlock / nb / 3 < 12, 'behind the block, the layer shows the wall (repainted from around it)', `mean error ${(inBlock / nb / 3).toFixed(1)} of 255`);
  ok(onFloor / nf / 3 < 4 && nearer === 0, 'a receding floor is no depth edge: kept as it is; nothing in the layer is nearer than the picture', `floor error ${(onFloor / nf / 3).toFixed(1)}, nearer pixels ${nearer}`);
}

// 10. the rig at rest = the picture (cut/lock.mjs) ------------------------------------------------------
{
  // the picture: a cream wing with a second lobe, a black dress over it, a gold rail behind a lock of hair
  const W = 220, H = 180, N = W * H, bg = [34, 34, 34];
  const wing = (x, y) => ((x - 70) / 45) ** 2 + ((y - 70) / 30) ** 2 < 1, lobe = (x, y) => ((x - 60) / 30) ** 2 + ((y - 125) / 25) ** 2 < 1;
  const dress = (x, y) => x >= 90 && x < 150 && y >= 40, hair = (x, y) => x >= 150 && x < 190 && y >= 10 && y < 90, rail = (x, y) => y >= 30 && y < 36 && x >= 120 && x < 215;
  const cream = [222, 208, 190], black = [12, 10, 10], gold = [214, 160, 60], grey = [200, 196, 192];
  const pic = Buffer.alloc(N * 4), part = () => Buffer.alloc(N * 4), put = (b, p, c) => { b[p * 4] = c[0]; b[p * 4 + 1] = c[1]; b[p * 4 + 2] = c[2]; b[p * 4 + 3] = 255; };
  const halo = part(), wings = part(), body = part(), hairP = part();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    put(pic, p, hair(x, y) ? grey : dress(x, y) ? black : rail(x, y) ? gold : wing(x, y) || lobe(x, y) ? cream : bg);
    if (rail(x, y)) put(halo, p, gold);                                        // the whole rail, as cut
    if (wing(x - 4, y + 2)) put(wings, p, [232, 214, 200]);                   // redrawn: 4 px off, a little lighter, no lobe
    if (dress(x, y)) put(body, p, black);
    if (x >= 140 && x < 190 && y >= 10 && y < 90) put(hairP, p, grey);        // drawn 10 px wider, over the rail
  }
  const raw = { halo, wings, body, front_hair: hairP };
  lockRest(raw, pic, W, H, ['halo', 'wings', 'body', 'front_hair'], { log: () => {} });
  let err = 0, lobeW = 0, lobeN = 0, railH = 0, railN = 0;
  for (let p = 0; p < N; p++) {
    let c = [...bg]; for (const n of ['halo', 'wings', 'body', 'front_hair', 'halo_over']) { if (!raw[n]) continue; const a = raw[n][p * 4 + 3] / 255; c = c.map((v, k) => v * (1 - a) + raw[n][p * 4 + k] * a); }
    err += (Math.abs(c[0] - pic[p * 4]) + Math.abs(c[1] - pic[p * 4 + 1]) + Math.abs(c[2] - pic[p * 4 + 2])) / 3;
    const x = p % W, y = (p / W) | 0;
    if (lobe(x, y) && !wing(x, y) && !dress(x, y)) { lobeN++; if (raw.wings[p * 4 + 3] > 128) lobeW++; }
    if (rail(x, y) && x >= 142 && x < 148) { railN++; if (raw.halo_over?.[p * 4 + 3] > 128 && raw.front_hair[p * 4 + 3] > 128 && raw.front_hair[p * 4] > 150) railH++; }
  }
  ok(err / N < 1.5, 'at rest the rig is the picture, whatever the parts were drawn like', `mean error ${(err / N).toFixed(2)} of 255`);
  ok(lobeW / lobeN > 0.9, 'a wing lobe no part has goes to the wing, not to the dress it touches', `${lobeW}/${lobeN} px`);
  ok(railH / railN > 0.9, 'a halo rail the picture shows across the hair goes over it (halo_over); the hair under it stays hair', `${railH}/${railN} px`);
}

// 11. wings in pairs, a solid lock, the face box -----------------------------------------------------------
{
  // three pairs of wings, mirrored, leaving a root behind the body at different angles (off straight up)
  const W = 600, H = 600, R = [300, 330], D = Buffer.alloc(W * H * 4), pairs = [[18, 52], [78, 108], [132, 162]];
  const pairAt = (x, y) => { const r = Math.hypot(x - R[0], y - R[1]), a = Math.atan2(Math.abs(x - R[0]), -(y - R[1])) * 180 / Math.PI; return r < 40 || r > 270 ? -1 : pairs.findIndex(([a0, a1]) => a >= a0 && a < a1); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = pairAt(x, y); if (k >= 0) D.set([200 - 40 * k, 180, 160, 255], (y * W + x) * 4); }
  const root = wingRoot(D, W, H), r = wingPairs(D, W, H, R, { log: () => {} });
  let right = 0, n = 0;
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const k = pairAt(x, y); if (k < 0) continue; n++; if (r.pairs[k][(y * W + x) * 4 + 3] === 255) right++; }
  ok(Math.abs(root[1] - R[1]) <= 40, 'the wings\' root is found where they leave the body at the most separate angles', `y ${root[1]} (drawn at ${R[1]})`);
  ok(r.pairs.length === 3 && right / n > 0.99, 'the wings are cut into their three pairs by angle', `${r.pairs.length} pairs, ${right}/${n} px in the right one`);
}
{
  // two strands with a 3 px line of the background's colour between them (line art on a dark picture)
  const W = 80, H = 60, N = W * H, bg = [24, 9, 6], hairC = [230, 225, 220], line = x => x >= 39 && x < 42;
  const pic = Buffer.alloc(N * 4), hair = Buffer.alloc(N * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, inF = x >= 20 && x < 60 && y >= 10 && y < 50; pic.set([...(inF && !line(x) ? hairC : bg), 255], p * 4); if (inF && !line(x)) hair.set([...hairC, 255], p * 4); }
  const leak = solid => { const raw = { front_hair: Buffer.from(hair) }; lockRest(raw, pic, W, H, ['front_hair'], { log: () => {}, solid }); let l = 0, err = 0; for (let y = 12; y < 48; y++) for (let x = 39; x < 42; x++) l += 1 - raw.front_hair[(y * W + x) * 4 + 3] / 255; for (let p = 0; p < N; p++) { const a = raw.front_hair[p * 4 + 3] / 255; for (let c = 0; c < 3; c++) err += Math.abs(bg[c] * (1 - a) + raw.front_hair[p * 4 + c] * a - pic[p * 4 + c]) / 3; } return { l: l / (36 * 3), err: err / N }; };
  const a = leak(false), b = leak(true);
  ok(b.l < 0.02 && b.err < 1.5, 'solid: a thin line of the background\'s colour inside the figure is no crack (nothing behind shows through), rest unchanged', `see-through ${(b.l * 100).toFixed(1)}%, error ${b.err.toFixed(2)}; without solid ${(a.l * 100).toFixed(0)}%`);
}
{
  const dir = fs.mkdtempSync('/tmp/vp-face-'), W = 400, H = 600;
  await sharp({ create: { width: W, height: H, channels: 3, background: '#333' } }).png().toFile(`${dir}/master.png`);
  const f = Buffer.alloc(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - 200, y - 150) < 50) f.set([230, 200, 180, 255], (y * W + x) * 4);
  await sharp(f, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${dir}/face.png`);
  const b = await faceBox(`${dir}/master.png`, `${dir}/face.png`);
  ok(b[2] === b[3] && b[2] >= 200 && b[2] <= 216 && Math.abs(b[0] + b[2] / 2 - 200) <= 4 && Math.abs(b[1] + b[3] / 2 - 150) <= 4, '--face-crop: a square about twice the face, centred on it', JSON.stringify(b));
  const f2 = Buffer.alloc(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - 30, y - 30) < 25) f2.set([230, 200, 180, 255], (y * W + x) * 4);
  await sharp(f2, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${dir}/face2.png`);
  const c = await faceBox(`${dir}/master.png`, `${dir}/face2.png`);
  ok(c[0] === 0 && c[1] === 0, '--face-crop: a face in a corner gets a box kept inside the picture', JSON.stringify(c));
  fs.rmSync(dir, { recursive: true, force: true });
}

// 12. pendant ---------------------------------------------------------------------------------------
{
  // light hair with darker strands down it, a gold bar earring (dark outline) hanging from (100, 40) over it
  const dir = fs.mkdtempSync('/tmp/vp-pend-'), W = 200, H = 300, pic = Buffer.alloc(W * H * 3), hair = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, strand = x % 9 === 0, gold = x >= 94 && x <= 106 && y >= 40 && y <= 200, edge = !gold && x >= 92 && x <= 108 && y >= 38 && y <= 202;
    const c = gold ? [214, 168, 60] : edge ? [40, 28, 18] : strand ? [168, 162, 156] : [206, 200, 192];
    pic.set(c, i); hair.set([...c, 255], (y * W + x) * 4);
  }
  fs.mkdirSync(`${dir}/rig`);
  await sharp(pic, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${dir}/master.png`);
  await sharp(hair, { raw: { width: W, height: H, channels: 4 } }).webp({ lossless: true }).toFile(`${dir}/rig/front_hair.webp`);
  fs.writeFileSync(`${dir}/puppet.json`, JSON.stringify({ parts: [{ id: 'front_hair', role: 'hair', x: 0, y: 0, w: W, h: H, z: 12, group: 'head', depth: 0.3, src: 'rig/front_hair.webp' }] }));
  execFileSync('node', ['cut/pendant.mjs', dir, '--id', 'ear', '--box', '70,20,60,220', '--pivot', '100,40'], { stdio: 'ignore' });
  const pj = JSON.parse(fs.readFileSync(`${dir}/puppet.json`, 'utf8')), P = pj.parts.find(q => q.id === 'ear');
  const e = await sharp(`${dir}/${P.src}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), u = await sharp(`${dir}/rig/front_hair.webp`).ensureAlpha().raw().toBuffer();
  // at rest: the hair, then the pendant over it, is the picture
  let err = 0, gold = 0, covered = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, ex = x - P.x, ey = y - P.y, inE = ex >= 0 && ey >= 0 && ex < e.info.width && ey < e.info.height ? e.data[(ey * e.info.width + ex) * 4 + 3] / 255 : 0;
    for (let c = 0; c < 3; c++) { const top = inE ? e.data[(ey * e.info.width + ex) * 4 + c] : 0, v = u[(y * W + x) * 4 + c] * (1 - inE) + top * inE; err = Math.max(err, Math.abs(v - pic[i + c])); }
    if (inE) { covered++; const j = (y * W + x) * 4; if (u[j] > u[j + 2] + 60 || u[j] < 120) gold++; }
  }
  ok(err <= 1 && P.pendant && Math.abs(P.pendant.pivot[0] - 100) < 1, 'a pendant at rest: the hair and the pendant over it are the picture', `max error ${err}, ${covered} px cut out`);
  ok(covered > 13 * 160 && gold === 0, 'under a pendant, the hair it hung over (no metal or outline left to show when it swings)', `${gold} metal / outline px left of ${covered}`);
  fs.rmSync(dir, { recursive: true, force: true });
}

// 13. unbg ------------------------------------------------------------------------------------------
{
  // a locked halo part that owns the picture's grey background: a gold ring, a dark outline, a soft glow fading into the grey;
  // and a flame whose glow (in its own box) goes see-through in alpha mode
  const dir = fs.mkdtempSync('/tmp/vp-unbg-'), W = 160, H = 120, B = [32, 32, 33], pic = Buffer.alloc(W * H * 3), part = Buffer.alloc(W * H * 4);
  const kind = (x, y) => {
    const r = Math.hypot(x - 60, y - 60);
    if (r >= 30 && r <= 36) return { c: [214, 168, 60], t: 'gold' };
    if (r >= 28 && r < 30 || r > 36 && r <= 38) return { c: [12, 8, 6], t: 'line' };
    if (r > 38 && r < 50) { const g = (50 - r) / 12; return { c: B.map((b, i) => Math.round(b + g * ([255, 190, 90][i] - b) * 0.25)), t: 'glow' }; }
    const f = Math.hypot((x - 130) / 14, (y - 60) / 30);
    // a warm glow: its blue falls under the background's (it is light all the same, not an outline)
    if (x >= 110 && f < 1) return { c: B.map((b, i) => Math.round(b + (1 - f) * ([255, 170, 12][i] - b))), t: 'flame' };
    return { c: B, t: 'bg' };
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const { c } = kind(x, y); pic.set(c, (y * W + x) * 3); part.set([...c, 255], (y * W + x) * 4); }
  fs.mkdirSync(`${dir}/rig`);
  await sharp(pic, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${dir}/master.png`);
  await sharp(part, { raw: { width: W, height: H, channels: 4 } }).webp({ lossless: true }).toFile(`${dir}/rig/halo.webp`);
  fs.writeFileSync(`${dir}/puppet.json`, JSON.stringify({ parts: [{ id: 'halo', role: 'halo', x: 0, y: 0, w: W, h: H, z: 0, src: 'rig/halo.webp' }] }));
  execFileSync('node', ['cut/unbg.mjs', dir, '--parts', 'halo', '--box', '0,0,105,120'], { stdio: 'ignore' });
  execFileSync('node', ['cut/unbg.mjs', dir, '--parts', 'halo', '--mode', 'alpha', '--box', '105,0,55,120'], { stdio: 'ignore' });
  const u = await sharp(`${dir}/rig/halo.webp`).ensureAlpha().raw().toBuffer();
  let err = 0, bgLeft = 0, solidLost = 0, flameSeen = 0, flameOpaque = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = (y * W + x) * 4, a = u[j + 3] / 255, t = kind(x, y).t;
    for (let c = 0; c < 3; c++) err = Math.max(err, Math.abs(u[j + c] * a + B[c] * (1 - a) - pic[(y * W + x) * 3 + c]));
    if (t === 'bg' && a > 0) bgLeft++;
    if ((t === 'gold' || t === 'line') && a < 1) solidLost++;
    if (t === 'flame' && a > 0) { flameSeen++; if (a === 1) flameOpaque++; }
  }
  ok(err <= 2, 'unbg: over the picture\'s own background the part is still the picture (the lock holds)', `max error ${err.toFixed(1)}`);
  ok(bgLeft === 0 && solidLost === 0, 'unbg: the background it owned is clear, the ring and its outline stay solid', `${bgLeft} bg px left, ${solidLost} solid px made see-through`);
  ok(flameSeen > 500 && flameOpaque < flameSeen * 0.05, 'unbg --mode alpha: a glow is see-through all the way out (no edge of the box it was cut in)', `${flameOpaque} of ${flameSeen} flame px opaque`);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

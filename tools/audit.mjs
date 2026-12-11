// Audit a rig against its picture, at 1:1. A rig passes when, frozen (life 0, no wind), it renders the picture: no
// 64 px cell of the still differs from master.png by more than 10 (of 255, mean over the cell). The rest is for eyes:
// 20 poses at full size (face and whole body), a blink / gaze / turn sequence of the eyes, and which part shows each
// pixel at rest.
// Usage: node tools/audit.mjs cases/<n> [--rig puppet] [--only rest]   → cases/<n>/out/audit-<rig>/…, JSON on stdout
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { execFile } from 'child_process';

const argv = process.argv.slice(2), dir = argv[0].replace(/\/$/, '');
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d; };
const RIG = opt('rig', 'puppet'), ONLY = opt('only');
const out = path.join(dir, 'out', `audit-${RIG}`); fs.mkdirSync(out, { recursive: true });
const rig = JSON.parse(fs.readFileSync(path.join(dir, RIG, 'puppet.json'), 'utf8')), W = rig.canvas.w, H = rig.canvas.h;
const master = path.join(dir, RIG, 'master.png');
const R = rig.pivots.faceRadius, [hx, hy] = rig.pivots.head;
const clampBox = (x, y, w, h) => { x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); return { left: x, top: y, width: Math.min(W - x, Math.round(w)), height: Math.min(H - y, Math.round(h)) }; };
const faceBox = clampBox(hx - 1.1 * R, hy - 1.25 * R, 2.2 * R, 2.1 * R);
const eyeBox = (() => { const l = rig.eyes.l, r = rig.eyes.r, s = rig.eyes.size; return clampBox(l[0] - s * 1.1, l[1] - s * 0.9, r[0] - l[0] + s * 2.2, s * 1.6); })();

// render the given poses (head keys) at 1:1, one still each; returns the PNG paths in order
async function render(name, poses, { vis, shift = 0 } = {}) {
  const K = ['yaw', 'pitch', 'roll', 'brow', 'blink', 'smile', 'wink', 'gx', 'gy', 'body', 'flap', 'halo'];
  const head = poses.flatMap((p, i) => [0.01, 0.99].map(d => ({ t: i + d, ...Object.fromEntries(K.map(k => [k, p[k] || 0])), life: p.life || 0, wind: p.wind || 0, ...(d < 0.5 ? { ease: 'linear' } : {}) })));
  const film = { fps: 30, width: W, height: H, duration: poses.length, background: { color: '#' + (await bgHex()) }, puppet: { src: RIG, x: W / 2 + shift, y: H / 2 + shift, scale: 1, seed: 3 }, head, lines: [] };
  if (vis) {
    const rate = 100, open = [], form = []; poses.forEach(p => { for (let k = 0; k < rate; k++) { open.push(p.o || 0); form.push(p.f || 0); } });
    fs.writeFileSync(path.join(dir, `.audit-${RIG}-${name}-vis.json`), JSON.stringify({ keys: [{ t: 0, v: 'X' }], rate, open, form }));
    film.lines = [{ t: 0, text: '', visemes: `.audit-${RIG}-${name}-vis.json`, dur: poses.length, hideCaption: true }];
  }
  const fp = path.join(dir, `.audit-${RIG}-${name}.json`); fs.writeFileSync(fp, JSON.stringify(film));
  const one = i => new Promise((res, rej) => execFile('node', ['film/render.mjs', fp, path.join(out, `${name}.mp4`), '--still', String(i + (poses[i].life ? 0.3 : 0.5))], { maxBuffer: 1e7 }, (e, so) => e ? rej(e) : res(so.trim().split('\n').pop())));
  const files = []; for (let i = 0; i < poses.length; i += 4) files.push(...await Promise.all(poses.slice(i, i + 4).map((_, k) => one(i + k))));
  for (const f of [fp, path.join(dir, `.audit-${RIG}-${name}-vis.json`)]) fs.rmSync(f, { force: true });
  return files;
}
let BG = null;
async function bgHex() {   // the picture's own background, so a frozen still can be compared pixel for pixel
  if (BG) return BG;
  // the picture's border colour, as cut/lock.mjs takes it (all four edges)
  const { data, info } = await sharp(master).removeAlpha().raw().toBuffer({ resolveWithObject: true }), v = [[], [], []], iw = info.width, ih = info.height;
  for (let x = 0; x < iw; x += 7) for (const y of [2, 3]) for (let c = 0; c < 3; c++) v[c].push(data[(y * iw + x) * 3 + c]);
  for (let y = 0; y < ih; y += 7) for (const x of [2, iw - 3]) for (let c = 0; c < 3; c++) v[c].push(data[(y * iw + x) * 3 + c]);
  return (BG = v.map(a => a.sort((p, q) => p - q)[a.length >> 1].toString(16).padStart(2, '0')).join(''));
}
const label = (t, w) => Buffer.from(`<svg width="${w}" height="34"><rect width="${w}" height="34" fill="rgba(0,0,0,.6)"/><text x="10" y="24" font-size="20" font-family="Menlo" fill="#fff">${t}</text></svg>`);
async function sheet(files, titles, box, tw, cols, file) {
  const th = Math.round(box.height * tw / box.width), comp = [];
  for (const [i, f] of files.entries()) {
    const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
    comp.push({ input: await sharp(f).extract(box).resize(tw, th).png().toBuffer(), left: x, top: y }, { input: label(titles[i], tw), left: x, top: y });
  }
  await sharp({ create: { width: cols * tw, height: Math.ceil(files.length / cols) * th, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 88 }).toFile(file);
}

const result = { rig: RIG, canvas: [W, H] };
// 1. rest = picture
{
  const [still] = await render('rest', [{}]);
  const A = await sharp(still).removeAlpha().raw().toBuffer(), M = await sharp(master).removeAlpha().resize(W, H).raw().toBuffer();
  const C = 64, gw = Math.ceil(W / C), gh = Math.ceil(H / C), err = new Float64Array(gw * gh), cnt = new Float64Array(gw * gh), heat = Buffer.alloc(W * H * 3);
  // a picture painted on a background with its own shading (rays, a vignette): where the rig shows nothing and the
  // picture is within a few levels of the background colour, that is background, not a part the rig lost
  const bgc = (await bgHex()).match(/../g).map(h => parseInt(h, 16)), near = (B, i) => Math.max(Math.abs(B[i] - bgc[0]), Math.abs(B[i + 1] - bgc[1]), Math.abs(B[i + 2] - bgc[2]));
  let bgSkipped = 0, px40 = 0, face40 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, k = ((y / C) | 0) * gw + ((x / C) | 0);
    let e = (Math.abs(A[i] - M[i]) + Math.abs(A[i + 1] - M[i + 1]) + Math.abs(A[i + 2] - M[i + 2])) / 3;
    if (e && near(A, i) <= 2 && near(M, i) <= 16) { e = 0; bgSkipped++; }
    err[k] += e; cnt[k]++;
    if (Math.max(Math.abs(A[i] - M[i]), Math.abs(A[i + 1] - M[i + 1]), Math.abs(A[i + 2] - M[i + 2])) > 40 && e) { px40++; if (x >= faceBox.left && y >= faceBox.top && x < faceBox.left + faceBox.width && y < faceBox.top + faceBox.height) face40++; }
    const g = (M[i] + M[i + 1] + M[i + 2]) / 9; heat[i] = Math.min(255, g + e * 3); heat[i + 1] = g; heat[i + 2] = g;
  }
  const cells = [...err].map((e, k) => ({ e: e / cnt[k], x: (k % gw) * C, y: ((k / gw) | 0) * C })).sort((a, b) => b.e - a.e);
  await sharp(heat, { raw: { width: W, height: H, channels: 3 } }).resize(Math.min(1360, W)).jpeg({ quality: 85 }).toFile(path.join(out, 'rest-diff.jpg'));
  fs.renameSync(still, path.join(out, 'rest.png'));
  result.rest = { backgroundPx: bgSkipped, px40, face40, over10: cells.filter(c => c.e > 10).length, over20: cells.filter(c => c.e > 20).length, cells: cells.length, worst: cells.slice(0, 6).map(c => ({ ...c, e: +c.e.toFixed(1) })) };
  result.pass = result.rest.over10 === 0;
}
// 1b. no seams between the parts: a film draws the rig at a fractional scale and offset, where each part's texture is
// sampled between its pixels. Rendered half a pixel off, the rig must match the picture sampled the same way (the mean
// of each 2 × 2): a part that ends exactly under the edge of the part over it lets the background through there, a
// thin line around a face patch or a mouth that the whole-pixel still above cannot show
{
  const [still] = await render('seams', [{}], { shift: 0.5 });
  const A = await sharp(still).removeAlpha().raw().toBuffer(), M = await sharp(master).removeAlpha().resize(W, H).raw().toBuffer();
  const T = 20, heat = Buffer.alloc(W * H * 3); let n = 0, face = 0;
  const inFace = (x, y) => x >= faceBox.left && y >= faceBox.top && x < faceBox.left + faceBox.width && y < faceBox.top + faceBox.height;
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
    const i = (y * W + x) * 3; let e = 0;
    for (let c = 0; c < 3; c++) { const r = (M[i + c] + M[i - 3 + c] + M[i - W * 3 + c] + M[i - W * 3 - 3 + c]) / 4; e = Math.max(e, Math.abs(A[i + c] - r)); }
    const g = (M[i] + M[i + 1] + M[i + 2]) / 9; heat[i] = g; heat[i + 1] = Math.min(255, g + (e > T ? 200 : 0)); heat[i + 2] = g;
    if (e > T) { n++; if (inFace(x, y)) face++; }
  }
  await sharp(heat, { raw: { width: W, height: H, channels: 3 } }).extract(faceBox).jpeg({ quality: 88 }).toFile(path.join(out, 'seams-face.jpg'));
  await sharp(heat, { raw: { width: W, height: H, channels: 3 } }).resize(Math.min(1360, W)).jpeg({ quality: 85 }).toFile(path.join(out, 'seams.jpg'));
  fs.renameSync(still, path.join(out, 'seams.png'));
  result.seams = { px: n, face, threshold: T };
}
// 2. which part shows each pixel at rest
{
  const top = new Int16Array(W * H).fill(-1);
  const pal = [[230, 25, 75], [60, 180, 75], [255, 225, 25], [0, 130, 200], [245, 130, 48], [145, 30, 180], [70, 240, 240], [240, 50, 230], [210, 245, 60], [250, 190, 212], [0, 128, 128], [220, 190, 255], [170, 110, 40], [255, 250, 200], [128, 0, 0], [170, 255, 195], [128, 128, 0], [255, 215, 180], [0, 0, 128], [128, 128, 128], [255, 255, 255]];
  const shown = rig.parts.filter(p => !['eyesClosed', 'eyesHappy', 'wingEye', 'glow'].includes(p.role) && !(p.viseme && p.viseme !== 'X') && (!p.outfit || p.outfit === 'base'));
  for (const [k, p] of shown.entries()) {
    const d = await sharp(path.join(dir, RIG, p.src)).ensureAlpha().raw().toBuffer();
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (d[(y * p.w + x) * 4 + 3] > 128) top[(p.y + y) * W + p.x + x] = k;
  }
  const M = await sharp(master).removeAlpha().resize(W, H).raw().toBuffer(), o = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { const g = (M[i * 3] + M[i * 3 + 1] + M[i * 3 + 2]) / 3, c = top[i] < 0 ? [0, 0, 0] : pal[top[i] % pal.length]; for (let j = 0; j < 3; j++) o[i * 3 + j] = Math.round(c[j] * 0.55 + g * 0.45); }
  const legend = shown.map((p, k) => `<tspan x="10" dy="26" fill="rgb(${pal[k % pal.length].join(',')})">${p.id}</tspan>`).join('');
  const img = await sharp(o, { raw: { width: W, height: H, channels: 3 } }).resize(Math.min(1024, W)).png().toBuffer();
  await sharp(img).composite([{ input: Buffer.from(`<svg width="240" height="${shown.length * 26 + 20}"><rect width="240" height="100%" fill="rgba(0,0,0,.7)"/><text font-size="20" font-family="Menlo">${legend}</text></svg>`), left: 0, top: 0 }]).jpeg({ quality: 88 }).toFile(path.join(out, 'owners.jpg'));
}
if (ONLY !== 'rest') {
  // 3. twenty poses
  const poses = [
    ['rest', {}], ['blink 40%', { blink: 0.4 }], ['blink 60%', { blink: 0.6 }], ['blink', { blink: 1 }], ['smile', { smile: 1, o: 0.3, f: 0.4 }],
    ['wink', { wink: 1 }], ['open 60%', { o: 0.6 }], ['open 100%', { o: 1 }], ['oh', { o: 0.7, f: -0.9 }], ['gaze ←↑', { gx: -1, gy: -0.7 }],
    ['gaze →↓', { gx: 1, gy: 0.7 }], ['yaw −0.6', { yaw: -0.6 }], ['yaw +0.6', { yaw: 0.6 }], ['nod+roll', { pitch: 0.5, roll: 0.12 }], ['pitch −0.5', { pitch: -0.5 }],
    ['brow', { brow: 1 }], ['body roll', { body: 0.08 }], ['flap', { flap: 1 }], ['halo up', { halo: 1 }], ['idle', { life: 1, wind: 1 }],
  ];
  const files = await render('poses', poses.map(p => p[1]), { vis: true });
  await sheet(files, poses.map(p => p[0]), faceBox, 380, 5, path.join(out, 'poses-face.jpg'));
  await sheet(files, poses.map(p => p[0]), { left: 0, top: 0, width: W, height: H }, 340, 5, path.join(out, 'poses-full.jpg'));
  files.forEach((f, i) => fs.renameSync(f, path.join(out, `pose-${String(i).padStart(2, '0')}.png`)));
  // 4. the eyes
  const eyes = [[0], [0.15], [0.3], [0.45], [0.6], [1]].map(([b]) => [`blink ${b}`, { blink: b }]).concat([['smile', { smile: 1 }], ['wink', { wink: 1 }], ['gaze ←↑', { gx: -1, gy: -0.6 }], ['gaze →↓', { gx: 1, gy: 0.6 }], ['yaw +0.5', { yaw: 0.5 }], ['yaw −0.5', { yaw: -0.5 }]]);
  const ef = await render('eyes', eyes.map(e => e[1]));
  await sheet(ef, eyes.map(e => e[0]), eyeBox, 600, 2, path.join(out, 'eyes.jpg'));
  ef.forEach(f => fs.rmSync(f, { force: true }));
}
for (const f of fs.readdirSync(out)) if (f.endsWith('.mp4')) fs.rmSync(path.join(out, f));
console.log(JSON.stringify(result, null, 1));
console.error(`${result.pass ? 'PASS' : 'FAIL'} rest: ${result.rest.over10} of ${result.rest.cells} cells off by more than 10, ${result.rest.px40} px by more than 40 (${result.rest.face40} on the face); seams half a pixel off: ${result.seams.px} px (${result.seams.face} on the face) → ${out}`);

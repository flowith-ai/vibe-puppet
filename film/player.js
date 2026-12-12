// Film player: one puppet (or several), a parallax scene, captions, overlays and pre-rendered clips,
// all evaluated as a pure function of the frame number so headless rendering is deterministic.
// window.seek(frame) renders a frame; window.__film holds the loaded film.
import { Application, Container, Sprite, Assets, Texture, Graphics, Rectangle, Text } from '../vendor/pixi.min.mjs';
import { rimFilter, blurFilter, finishFilters, Particles } from './fx.js';
import { HoloCard } from '../holo/card.js';
import { World360 } from '../world/view.js';
import { fit as fitBubble } from '../comic/wrap.js';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { XRay } from '../play/lib.js';
import { resolveCues, timeMap } from './cues.js';

const qs = new URLSearchParams(location.search);
const filmUrl = qs.get('film');
const base = filmUrl.slice(0, filmUrl.lastIndexOf('/'));
const film = resolveCues(await (await fetch('/' + filmUrl)).json());
const W = film.width, H = film.height, FPS = film.fps || 30;

const stageEl = document.getElementById('stage');
const overlay = document.getElementById('overlay');
stageEl.style.width = W + 'px'; stageEl.style.height = H + 'px';
const app = new Application();
await app.init({ width: W, height: H, background: film.background?.color || '#0d0f16', backgroundAlpha: film.transparent ? 0 : 1, antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: 1 });
if (film.transparent) { document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent'; }
stageEl.prepend(app.canvas);
if (!qs.has('render')) { const s = Math.min(innerWidth / W, innerHeight / H); stageEl.style.transform = `scale(${s})`; }

// ---------- easing + keyframes ----------
const EASE = { linear: x => x, in: x => x * x * x, out: x => 1 - Math.pow(1 - x, 3), inOut: x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, back: x => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2) };
function track(keys, t, field, dflt = 0) {
  if (!keys || !keys.length) return dflt;
  const ks = keys.filter(k => k[field] !== undefined);
  if (!ks.length) return dflt;
  if (t <= ks[0].t) return ks[0][field];
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i - 1], b = ks[i], e = EASE[b.ease || 'inOut'] || EASE.inOut;
      return a[field] + (b[field] - a[field]) * e((t - a.t) / Math.max(1e-6, b.t - a.t));
    }
  }
  return ks[ks.length - 1][field];
}

// ---------- world ----------
// a 360° panorama behind everything (screen space): film.world = { src, t0, t1, keys: [{ t, yaw, pitch, fov, d, roll }] }
let pano = null;
if (film.world) { pano = new World360(await Assets.load(`/${base}/${film.world.src}`), W, H, { pole: film.world.pole }); app.stage.addChild(pano); }
const world = new Container(); app.stage.addChild(world);
const bgLayers = [];
for (const L of film.background?.layers || []) {
  const s = new Sprite(await Assets.load(`/${base}/${L.src}`));
  const sc = Math.max(W / s.texture.width, H / s.texture.height) * (L.scale || 1.12);
  s.anchor.set(0.5); s.scale.set(sc); s.position.set(W / 2, H / 2);
  if (L.blur) s.filters = [blurFilter(L.blur)]; // depth of field
  world.addChild(s); bgLayers.push({ s, L });
}
// ---------- comic page: film.comic = { src, data (comic.json), scale, bubbles: [{ panel, text, cue | t, cps, size }] } ----------
let comic = null;
if (film.comic) {
  const Cm = film.comic, geo = await (await fetch(`/${base}/${Cm.data}`)).json(), [PW, PH] = geo.size;
  const page = new Container(), sp = new Sprite(await Assets.load(`/${base}/${Cm.src}`)); sp.width = PW; sp.height = PH; page.addChild(sp);
  const sc = Cm.scale ?? W / PW; page.scale.set(sc); page.pivot.set(PW / 2, PH / 2); page.position.set(W / 2, H / 2);
  world.addChild(page);
  const texts = (Cm.bubbles || []).map(B => {
    const bb = geo.panels[B.panel - 1]?.bubbles[B.bubble ?? 0]; if (!bb) return null;
    const r = bb.text, F = fitBubble(B.text, r.w, r.h, B.size || 72);
    const tx = new Text({ text: '', style: { fontFamily: 'PingFang SC, Noto Sans SC, sans-serif', fontWeight: '800', fontSize: F.size, fill: B.color || '#16162a', align: 'center', lineHeight: F.size * 1.25 } });
    B._rows = F.rows;
    tx.anchor.set(0.5); tx.position.set(r.x + r.w / 2, r.y + r.h / 2); page.addChild(tx);
    const L = B.cue ? film.lines[B.cue - 1] : null;
    return { B, tx, t0: B.t ?? (L ? L.t : 0), dur: L?.dur };
  }).filter(Boolean);
  // camera keys that name a panel are turned into x / y / zoom here
  for (const k of film.camera || []) if (k.panel) {
    const P = geo.panels[k.panel - 1], cx = (P.x + P.w / 2 - PW / 2) * sc, cy = (P.y + P.h / 2 - PH / 2) * sc;
    const fit = k.fit ?? 0.92, zx = W / (P.w * sc), zy = H / (P.h * sc);
    k.x = cx + (k.dx || 0); k.y = cy + (k.dy || 0); k.zoom = (k.cover ? Math.max(zx, zy) : Math.min(zx, zy)) * fit;
  }
  comic = { page, texts };
}
const particles = [];
for (const P of film.fx?.particles || []) if (P.src) P.texture = await Assets.load(`/${base}/${P.src}`); // a moth's own picture
const addParticles = where => { for (const P of film.fx?.particles || []) if ((P.layer || 'back') === where) { const c = new Particles(P, W, H); world.addChild(c); particles.push(c); } };
addParticles('back');
// dim: a screen-wide veil over the background (film.dim keys {t, a, color}) to make the puppet pop
const dimG = new Graphics(); dimG.rect(-W * 2, -H * 2, W * 5, H * 5).fill({ color: film.dimColor || 0x07060f }); dimG.alpha = 0; world.addChild(dimG);
const actors = [];
for (const A of film.actors || (film.puppet ? [{ ...film.puppet, id: 'main' }] : [])) {
  const pup = await loadPuppet(`/${base}/${A.src}`);
  const c = pup.data.canvas;
  let holder = pup, xr = null;
  if (A.xray) { const w = XRay.wrap(pup); holder = w.outer; xr = { x: new XRay(pup, A.xrayStyle || {}), ...w }; pup.pivot.set(c.w / 2, c.h / 2); }
  else pup.pivot.set(c.w / 2, c.h / 2);
  world.addChild(holder);
  if (A.rim) holder.filters = [rimFilter(A.rim)]; // the scene's lights on the puppet's edges
  if (A.wind !== undefined) pup.wind = A.wind;
  if (A.mouth === 'shapes') { pup.mouth = null; pup.shapesOnly = true; } // the old six-shape switching, for comparison
  // fade: [from, to] as fractions of the puppet's height — its lower body fades out (for back rows, insets);
  // edges: a fraction of the canvas over which all four sides fade out (wings the picture cuts at its border)
  if (A.fade || A.edges || A.oval) pup.mask = edgeMask(pup, c, A);
  // clip: [x, y, w, h] in the film's world: the actor is only seen inside that box (a cell of a grid)
  if (A.clip) { const cc = new Container(), i = world.getChildIndex(holder); world.addChildAt(cc, i); cc.addChild(holder); const g = new Graphics(); g.rect(...A.clip).fill({ color: 0xffffff }); world.addChild(g); cc.mask = g; }
  // forms: the same character as another rig (a transformation), from F.t on. Its head is put where this one's is;
  // it appears at the peak of a flash (F.fx: "ignite" | "flash"), its wings grow out from their root, then the eyes on
  // the wings and in the forehead open one after another (F.unfold, F.eyes [start, duration], F.third, in seconds)
  const forms = [];
  for (const F of A.forms || []) {
    const fp = await loadPuppet(`/${base}/${F.src}`), fc = fp.data.canvas;
    fp.pivot.set(fc.w / 2, fc.h / 2); world.addChild(fp);
    if (F.fade || F.edges || F.oval) fp.mask = edgeMask(fp, fc, F);
    if (A.rim) fp.filters = [rimFilter(A.rim)];
    const b = pup.data.pivots, f = fp.data.pivots, k = (b.faceRadius / f.faceRadius) * (F.scale || 1);
    forms.push({ F, pup: fp, k, b: [b.head[0] - c.w / 2, b.head[1] - c.h / 2], f: [f.head[0] - fc.w / 2, f.head[1] - fc.h / 2], life: lifeTrack(film.duration, A.seed || 7) });
  }
  // candles: [[x, y], …] wick tips on the puppet's halo (its canvas), lit one after another over ignite: [t0, t1];
  // each flame rides on the halo as it floats (the puppet's own warp), pops in and flickers
  const flames = [];
  if (A.candles) {
    const fl = flameTextures();
    for (const [i, [cx, cy]] of A.candles.entries()) {
      const glow = new Sprite(fl.glow), core = new Sprite(fl.core);
      glow.anchor.set(0.5, 0.62); core.anchor.set(0.5, 0.94); glow.blendMode = core.blendMode = 'add';
      pup.addChild(glow); pup.addChild(core); flames.push({ i, cx, cy, glow, core });
    }
  }
  actors.push({ A, pup, holder, xr, forms, flames, life: lifeTrack(film.duration, A.seed || 7) });
}
// oval: [cy, r, soft] — an almond of light around her (a mandorla): outside an ellipse of the canvas's shape, r of
// its size (1 = touching its sides) and centred cy down it, the puppet fades out over soft of the ellipse's radius
function edgeMask(pup, c, { fade, edges, oval }) {
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N), e = edges || 0;
  const ss = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N;
    let a = e ? ss(Math.min(u, 1 - u) / e) * ss(Math.min(v, 1 - v) / e) : 1;
    if (fade) a *= v <= fade[0] ? 1 : v >= fade[1] ? 0 : 1 - ss((v - fade[0]) / (fade[1] - fade[0]));
    if (oval) { const [cy, r, soft] = oval, d = Math.hypot((u - 0.5) / (0.5 * r), (v - cy) / (0.5 * r)); a *= 1 - ss((d - (1 - soft)) / soft); }
    img.data.set([255, 255, 255, Math.round(255 * a)], (y * N + x) * 4);
  }
  g.putImageData(img, 0, 0);
  const mk = new Sprite(Texture.from(cv)); mk.width = c.w; mk.height = c.h; pup.addChild(mk); return mk;
}
function flameTextures() {
  const core = document.createElement('canvas'); core.width = 64; core.height = 192;
  const g = core.getContext('2d'), gr = g.createRadialGradient(32, 150, 2, 32, 130, 70);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,236,150,1)'); gr.addColorStop(0.6, 'rgba(255,150,40,0.85)'); gr.addColorStop(1, 'rgba(220,70,10,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(44, 60, 60, 120, 32, 182); g.bezierCurveTo(4, 120, 20, 60, 32, 4); g.fill();
  const glow = document.createElement('canvas'); glow.width = glow.height = 256;
  const h = glow.getContext('2d'), hr = h.createRadialGradient(128, 128, 0, 128, 128, 128);
  hr.addColorStop(0, 'rgba(255,200,110,0.55)'); hr.addColorStop(0.4, 'rgba(255,140,40,0.18)'); hr.addColorStop(1, 'rgba(255,100,20,0)');
  h.fillStyle = hr; h.fillRect(0, 0, 256, 256);
  return { core: Texture.from(core), glow: Texture.from(glow) };
}
// the light a form appears in: a gold-white bloom over the whole frame, peaking on the frame the rigs swap
const flashTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d'), gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  for (const [o, c] of [[0, '255,252,238,1'], [0.12, '255,246,220,1'], [0.28, '255,224,168,0.92'], [0.45, '255,190,105,0.7'], [0.62, '255,155,60,0.5'], [0.8, '255,128,36,0.36'], [1, '255,112,24,0.3']]) gr.addColorStop(o, `rgba(${c})`);
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512); return Texture.from(cv); })();
const flashes = actors.flatMap(a => a.forms.filter(f => f.F.fx).map(f => f.F));
let flashS = null;
// ...grained (a smooth gradient over a dark frame bands in 8 bits), and a ring of light thrown out from her as it peaks
let flashFin = null, rings = [];
if (flashes.length) {
  flashS = new Sprite(flashTex); flashS.anchor.set(0.5); flashS.blendMode = 'add'; flashS.width = W * 1.6; flashS.height = H * 1.6; flashS.position.set(W / 2, H / 2); flashS.alpha = 0;
  flashFin = finishFilters({ grain: 0.05 }); flashS.filters = flashFin.filters;
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d'), gr = g.createRadialGradient(256, 256, 150, 256, 256, 256);
  gr.addColorStop(0, 'rgba(255,190,90,0)'); gr.addColorStop(0.55, 'rgba(255,214,150,0.9)'); gr.addColorStop(0.7, 'rgba(255,170,70,0.45)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512); const rt = Texture.from(cv);
  for (const a of actors) for (const f of a.forms) if (f.F.fx && f.F.ring !== false) { const r = new Sprite(rt); r.anchor.set(0.5); r.blendMode = 'add'; r.visible = false; rings.push({ a, f, r }); }
}
const fgLayers = [];
for (const L of film.foreground?.layers || []) {
  const s = new Sprite(await Assets.load(`/${base}/${L.src}`));
  const sc = Math.max(W / s.texture.width, H / s.texture.height) * (L.scale || 1.12);
  s.anchor.set(0.5); s.scale.set(sc); s.position.set(W / 2, H / 2); if (L.blur) s.filters = [blurFilter(L.blur)]; world.addChild(s); fgLayers.push({ s, L });
}
addParticles('front');
// finishing on the film world only (inserted video-model shots were made from finished frames already)
const FIN = finishFilters(film.fx || {});
if (FIN.filters.length) { world.filterArea = new Rectangle(0, 0, W, H); world.filters = FIN.filters; }
// holo cards: a live puppet in a foil card, tilted / moved by keys { t, tx, ty, x, y, s, rot, a }
const cardLayer = new Container(); app.stage.addChild(cardLayer);
const cards = [];
for (const C of film.cards || []) {
  const pup = await loadPuppet(`/${base}/${C.puppet}`);
  const art = await Promise.all((C.art || []).map(async L => ({ texture: await Assets.load(`/${base}/${L.src}`), depth: L.depth, scale: L.scale })));
  const card = new HoloCard(app.renderer, { ...C, art, puppet: pup });
  cardLayer.addChild(card); cards.push({ C, card });
}
// full-screen clips (video-model shots pre-extracted to frames)
const clipSprite = new Sprite(Texture.EMPTY); clipSprite.anchor.set(0.5); clipSprite.position.set(W / 2, H / 2); app.stage.addChild(clipSprite);
for (const { r } of rings) app.stage.addChild(r);
if (flashS) app.stage.addChild(flashS);
const clipCache = new Map();
async function clipTexture(clip, t) {
  const i = Math.min(clip.count - 1, Math.max(0, Math.floor((t - clip.t0 + (clip.offset || 0)) * (clip.fps || 24))));
  const url = `/${base}/${clip.frames}/${String(i + 1).padStart(5, '0')}.jpg`;
  if (!clipCache.has(url)) { clipCache.set(url, await Assets.load(url)); if (clipCache.size > 8) { const k = clipCache.keys().next().value; Assets.unload(k); clipCache.delete(k); } }
  return clipCache.get(url);
}

// ---------- lines: visemes + captions ----------
for (const L of film.lines || []) {
  const v = L.visemes ? await (await fetch(`/${base}/${L.visemes}`)).json() : [];
  // new voice files: { keys, rate, open, form } (continuous mouth); old ones: a list of viseme keys
  L.vis = Array.isArray(v) ? v : v.keys || []; L.mouth = Array.isArray(v) ? null : v;
  L.dur = L.dur || (L.vis.length ? L.vis[L.vis.length - 1].t + 0.2 : 2);
}
function visemeAt(t, actorId) {
  for (const L of film.lines || []) {
    if ((L.actor || 'main') !== actorId || L.lipsync === false) continue; // lipsync:false = voice-over, mouth stays shut
    const lt = t - L.t;
    if (lt < 0 || lt > L.dur) continue;
    let v = 'X';
    for (const k of L.vis) { if (k.t <= lt) v = k.v; else break; }
    let open, form;
    if (L.mouth) { const q = lt * L.mouth.rate, i = Math.floor(q), f = q - i, at = (a, j) => a[Math.min(a.length - 1, Math.max(0, j))] ?? 0;
      open = at(L.mouth.open, i) * (1 - f) + at(L.mouth.open, i + 1) * f; form = at(L.mouth.form, i) * (1 - f) + at(L.mouth.form, i + 1) * f;
      // mouthScale: how wide the loudest syllable opens (a calm line on a rig whose drawn open mouth is a wide one)
      open *= L.mouthScale ?? 1; }
    return { v, line: L, lt, open, form };
  }
  return null;
}
const capEl = document.createElement('div'); capEl.className = 'cap'; overlay.appendChild(capEl);
const cap = film.captions || {};
// captions: { bottom, size, inset (each side, a fraction of the width: keep clear of a phone app's buttons) };
// a line's sub: the same line in a second language, smaller, under it
Object.assign(capEl.style, { bottom: (cap.bottom ?? 0.12) * H + 'px', fontSize: (cap.size || 0.034) * H + 'px' });
if (cap.inset !== undefined) capEl.style.left = capEl.style.right = cap.inset * 100 + '%';
const capSub = document.createElement('span'); capSub.className = 'sub';
if (cap.subSize) capSub.style.fontSize = cap.subSize * H + 'px';
const ovEls = (film.overlays || []).map(o => { const d = document.createElement('div'); d.innerHTML = o.html; d.style.cssText = `position:absolute;inset:0;${o.css || ''}`; overlay.appendChild(d); return { o, d }; });

// ---------- seek ----------
const TM = timeMap(film);
let lastFrame = -1;
async function seek(frame) {
  const m = TM.toFilm(frame / FPS), t = m.t;   // output time -> film time (inserts pause the film)
  if (frame <= lastFrame) { for (const a of actors) for (const pp of [a.pup, ...a.forms.map(f => f.pup)]) { pp.time = 0; for (const s of pp.sim.values()) Object.assign(s, { ox: 0, oy: 0, vx: 0, vy: 0, last: null }); } lastFrame = -1; }
  // catch up physics if frames were skipped
  for (let f = lastFrame + 1; f <= frame; f++) await poseAll(TM.toFilm(f / FPS).t, f === frame);
  lastFrame = frame;
  const cam = film.camera || [];
  const zoom = track(cam, t, 'zoom', 1), cx = track(cam, t, 'x', 0), cy = track(cam, t, 'y', 0), rot = track(cam, t, 'rot', 0);
  world.pivot.set(W / 2 + cx, H / 2 + cy); world.position.set(W / 2, H / 2); world.scale.set(zoom); world.rotation = rot;
  // the finishing filters work on the screen: Pixi reads filterArea in the world's own coordinates, so a fixed
  // (0, 0, W, H) moved with the camera and left the bare background as a band at the edge (a camera lowered 40 px
  // under a dark veil showed a grey strip along the top) and the vignette off centre. Each frame it is the screen
  if (world.filters?.length) {
    const c = Math.cos(rot), s = Math.sin(rot), xs = [], ys = [];
    for (const [X, Y] of [[0, 0], [W, 0], [0, H], [W, H]]) { const dx = (X - W / 2) / zoom, dy = (Y - H / 2) / zoom; xs.push(W / 2 + cx + dx * c + dy * s); ys.push(H / 2 + cy - dx * s + dy * c); }
    const x0 = Math.floor(Math.min(...xs)) - 1, y0 = Math.floor(Math.min(...ys)) - 1;
    world.filterArea = new Rectangle(x0, y0, Math.ceil(Math.max(...xs)) + 1 - x0, Math.ceil(Math.max(...ys)) + 1 - y0);
  }
  dimG.alpha = track(film.dim || [], t, 'a', 0);
  if (flashS) {   // rises over 0.5 s to cover the frame on the swap, holds a moment, falls off over 1.1 s
    let a = 0; for (const F of flashes) { const d = t - F.t, rise = F.rise ?? 0.5, fall = F.fall ?? 1.1; if (d > -rise && d < 0) a = Math.max(a, Math.pow((d + rise) / rise, 2.2)); else if (d >= 0 && d < fall) a = Math.max(a, d < 0.07 ? 1 : Math.pow(1 - (d - 0.07) / (fall - 0.07), 1.6)); }
    flashS.alpha = a; flashS.visible = a > 0.003; flashFin.frame(frame);
  }
  for (const { a, f, r } of rings) {   // from her head out past the frame over F.ring s (1.3), fading as it goes
    const d = t - f.F.t, dur = typeof f.F.ring === 'number' ? f.F.ring : 1.3; r.visible = d >= 0 && d < dur; if (!r.visible) continue;
    const u = d / dur, e = 1 - Math.pow(1 - u, 2.4), g = { x: W / 2 + (f.pup.position.x + f.f[0] * f.pup.scale.x - W / 2 - cx) * zoom, y: H / 2 + (f.pup.position.y + f.f[1] * f.pup.scale.y - H / 2 - cy) * zoom };
    r.position.set(g.x, g.y); r.width = r.height = (0.15 + 2.6 * e) * Math.max(W, H); r.alpha = 0.85 * Math.pow(1 - u, 1.4);
  }
  const pa = track(film.fxAlpha || [], t, 'a', 1); // fxAlpha keys fade the particles (e.g. off while she is still a picture)
  for (const p of particles) { p.at(t); p.alpha = pa; }
  FIN.frame(frame);
  if (comic) for (const T of comic.texts) {
    // type the words on at the pace of the voice line (or cps characters a second)
    const chars = [...T.B.text], cps = T.B.cps || (T.dur ? chars.length / Math.max(0.3, T.dur * 0.85) : 14);
    let n = t < T.t0 ? 0 : Math.min(chars.length, Math.floor((t - T.t0) * cps) + 1);
    const s2 = T.B._rows.map(row => { const k = Math.min(n, [...row].length); n -= k; return [...row].slice(0, k).join(''); }).filter((r, i, a) => r || i === 0).join('\n');
    if (T.tx.text !== s2) T.tx.text = s2;
  }
  if (pano) {
    const Wd = film.world, k = Wd.keys || [];
    pano.visible = t >= (Wd.t0 ?? 0) && t < (Wd.t1 ?? 1e9);
    pano.view({ yaw: track(k, t, 'yaw', 0), pitch: track(k, t, 'pitch', 0), roll: track(k, t, 'roll', 0), fov: track(k, t, 'fov', 75), d: track(k, t, 'd', 0) });
  }
  for (const { C, card } of cards) {
    const on = t >= (C.t0 ?? 0) && t < (C.t1 ?? 1e9); card.visible = on; if (!on) continue;
    const k = C.keys || [];
    const vm = visemeAt(t, C.id || 'card');
    const P = { smile: track(k, t, 'smile', 0), wink: track(k, t, 'wink', 0) };
    if (vm && vm.open !== undefined) { P.mouthOpen = vm.open; P.mouthForm = vm.form; }
    card.update(t, [track(k, t, 'tx', 0), track(k, t, 'ty', 0)], P);
    card.position.set(track(k, t, 'x', W / 2), track(k, t, 'y', H / 2)); card.scale.set(track(k, t, 's', 1)); card.rotation = track(k, t, 'rot', 0); card.alpha = track(k, t, 'a', 1);
  }
  const bgA = track(film.bgAlpha || [], t, 'a', 1); for (const { s } of bgLayers) s.alpha = bgA;
  const fgA = track(film.fgAlpha || film.bgAlpha || [], t, 'a', 1); for (const { s } of fgLayers) s.alpha = fgA;
  for (const { s, L } of [...bgLayers, ...fgLayers]) s.position.set(W / 2 + cx * (1 - (L.depth ?? 0.2)), H / 2 + cy * (1 - (L.depth ?? 0.2)));
  // clips
  const clip = m.insert ? { ...m.insert, t0: 0 } : (film.clips || []).find(c => t >= c.t0 && t < c.t1);
  const ct = m.insert ? m.local : t;
  clipSprite.visible = !!clip;
  if (clip) { const tx = await clipTexture(clip, ct); clipSprite.texture = tx; const sc = Math.max(W / tx.width, H / tx.height) * track(clip.zoom || [], ct, 'z', 1); clipSprite.scale.set(sc); }
  // an insert dissolves in and out over a few frames: underneath, the film is frozen on the very pose the
  // shot starts and ends on, so the dissolve only hides the video codec's softness
  if (m.insert) {
    const fi = m.insert.fadeIn ?? m.insert.fade ?? 0.13, fo = m.insert.fadeOut ?? m.insert.fade ?? 0.13;
    clipSprite.alpha = Math.min(1, fi > 0 ? (m.local + 1 / FPS) / fi : 1, fo > 0 ? (m.insert.len - m.local) / fo : 1);
  } else clipSprite.alpha = 1;
  overlay.style.visibility = m.insert && !m.insert.keepOverlays ? 'hidden' : 'visible';
  // captions
  const vm = (film.lines || []).find(L => t >= L.t && t <= L.t + L.dur + 0.15);
  capEl.textContent = vm && !vm.hideCaption ? vm.text : '';
  if (vm && !vm.hideCaption && vm.sub) { capSub.textContent = vm.sub; capEl.appendChild(capSub); }
  capEl.style.opacity = vm ? 1 : 0;
  for (const { o, d } of ovEls) {
    const on = t >= o.t0 && t < o.t1;
    d.style.visibility = on ? 'visible' : 'hidden';
    if (on) { const k = Math.min(1, (t - o.t0) / (o.in || 0.35)), out = Math.min(1, (o.t1 - t) / (o.out || 0.3)), a = Math.min(k, out); d.style.opacity = a; d.style.transform = o.slide ? `translateY(${(1 - EASE.out(k)) * o.slide}px)` : ''; d.style.setProperty('--p', ((t - o.t0) / (o.t1 - o.t0)).toFixed(4)); }
  }
  app.render();
}
async function poseAll(t, last) {
  for (const a of actors) {
    const id = a.A.id || 'main';
    const keys = (film.tracks || {})[id] || film.head || [];
    const P = DEFAULT_PARAMS();
    P.yaw = track(keys, t, 'yaw', 0); P.pitch = track(keys, t, 'pitch', 0); P.roll = track(keys, t, 'roll', 0);
    P.bodyRoll = track(keys, t, 'body', 0); P.brow = track(keys, t, 'brow', 0); P.bounce = track(keys, t, 'bounce', 0);
    P.gazeX = track(keys, t, 'gx', 0); P.gazeY = track(keys, t, 'gy', 0);
    // life: how alive the idle motion is (0 = frozen like the original picture, 1 = normal)
    const amp = track(keys, t, 'life', 1);
    P.idle = amp; // the wings' and the halo's idle drift too
    a.pup.wind = track(keys, t, 'wind', a.A.wind ?? 1);
    const Q = lifeAt(t, a.life, { ...DEFAULT_PARAMS(), viseme: 'X' });
    for (const k of ['breath', 'bodyRoll', 'yaw', 'pitch', 'roll', 'gazeX', 'gazeY']) P[k] += Q[k] * amp;
    P.blink = Math.max(amp >= 0.5 ? Q.blink : 0, track(keys, t, 'blink', 0));
    const vm = visemeAt(t, id);
    P.smile = track(keys, t, 'smile', 0); P.wink = track(keys, t, 'wink', 0);
    P.flap = track(keys, t, 'flap', 0); P.haloLift = track(keys, t, 'halo', 0); // wings and a halo, on rigs that have them
    for (const k of ['unfold', 'wingEyes', 'thirdEye']) P[k] = track(keys, t, k, 1); // a form's wings and eyes (keys override)
    // outfits / forms: the actor's "outfit" to start with, then "outfits": [{ t, to, dur }] changes (a cross-fade over dur)
    const chg = (a.A.outfits || []).filter(c => c.t <= t);
    if (chg.length) { const c = chg.at(-1); P.outfit = c.to; P.outfitFrom = chg.length > 1 ? chg.at(-2).to : (a.A.outfit || 'base'); P.outfitMix = Math.min(1, (t - c.t) / (c.dur || 1e-3)); }
    else if (a.A.outfit) P.outfit = a.A.outfit;
    if (vm) {
      P.viseme = vm.v;
      if (vm.open !== undefined && !a.pup.shapesOnly) { P.mouthOpen = vm.open; P.mouthForm = vm.form; }
      const o = vm.open ?? (vm.v === 'X' ? 0 : 0.6);
      // talking moves the head a little and lifts the brows on the loud syllables
      P.pitch += Math.sin(vm.lt * 7.3) * 0.015 * Math.min(1, o * 2) + o * 0.012; P.brow += o * 0.14;
    }
    a.pup.time = t - 1 / FPS; a.pup.pose(P, 1 / FPS);
    const x = track(a.A.path || [], t, 'x', a.A.x), y = track(a.A.path || [], t, 'y', a.A.y), sc = track(a.A.path || [], t, 's', a.A.scale || 1);
    a.holder.position.set(x, y); a.holder.scale.set(sc);
    const on = t >= (a.A.t0 ?? 0) && t < (a.A.t1 ?? 1e9), cur = a.forms.filter(f => f.F.t <= t).at(-1);
    a.holder.visible = on && !cur;
    a.holder.alpha = track(a.A.alpha || [], t, 'a', 1); // fade an actor in / out
    if (a.flames.length) {
      const [t0, t1] = a.A.ignite || [0, 0], n = a.flames.length, Pp = a.pup.params, R = a.pup.data.pivots.faceRadius, T = a.pup.time;
      const halo = a.pup.data.parts.find(q => q.role === 'halo'), hd = halo?.depth ?? -0.05;
      const dy = -R * (0.035 * (Pp.idle ?? 1) * Math.sin(T * 2 * Math.PI / 3.4) + 0.2 * (Pp.haloLift || 0));
      for (const fl of a.flames) {
        const ti = t0 + (n > 1 ? fl.i * (t1 - t0) / (n - 1) : 0), u = (t - ti) / 0.22;
        const k = Math.max(0, Math.min(1.25, u <= 0 ? 0 : u >= 1 ? 1 : 1.15 * u - 0.15 * u * u + 0.2 * Math.sin(u * Math.PI)));
        const [wx, wy] = a.pup.warp(fl.cx, fl.cy + dy, hd, 'head', Pp);
        const fk = 1 + 0.09 * Math.sin(t * 13.1 + fl.i * 1.7) + 0.05 * Math.sin(t * 23.3 + fl.i);
        fl.core.position.set(wx + 1.5 * Math.sin(t * 9.7 + fl.i), wy); fl.core.scale.set(0.42 * k, 0.5 * k * fk); fl.core.visible = k > 0.01;
        fl.glow.position.set(wx, wy); fl.glow.scale.set(1.1 * k * fk); fl.glow.alpha = 0.9; fl.glow.visible = k > 0.01;
      }
    }
    for (const f of a.forms) {
      const vis = on && f === cur; f.pup.visible = vis;
      if (!vis && t > f.F.t + 0.5 && f !== cur) continue;
      const d = t - f.F.t, ease = (t0, dur) => dur > 0 ? Math.max(0, Math.min(1, (d - t0) / dur)) : d >= t0 ? 1 : 0;
      const Q = { ...P, unfold: track(keys, t, 'unfold', ease(0, f.F.unfold ?? 1.4)), wingEyes: track(keys, t, 'wingEyes', ease(...(f.F.eyes || [1.0, 1.6]))), thirdEye: track(keys, t, 'thirdEye', ease(...(f.F.third || [2.4, 0.6]))) };
      f.pup.time = t - 1 / FPS; f.pup.pose(Q, 1 / FPS);
      const fs = sc * f.k; f.pup.position.set(x + f.b[0] * sc - f.f[0] * fs, y + f.b[1] * sc - f.f[1] * fs); f.pup.scale.set(fs); f.pup.alpha = a.holder.alpha;
    }
    if (a.xr) {
      const ex = track(a.A.xray, t, 'explode', 0), wi = track(a.A.xray, t, 'wire', 0);
      a.xr.x.explode = ex; a.xr.x.explodeTarget = ex; a.xr.x.showWire = wi > 0.5;
      a.xr.x.update(0, a.xr.outer, a.xr.inner); a.xr.outer.scale.set(sc, sc * (1 - 0.45 * a.xr.x.e));
    }
  }
}
window.__film = film;
window.__total = TM.total;
window.seek = seek;
await seek(0);
window.__ready = true;
if (!qs.has('render')) { let f = 0; const tick = async () => { await seek(f); f = (f + 1) % Math.round(TM.total * FPS); setTimeout(tick, 1000 / FPS); }; tick(); }

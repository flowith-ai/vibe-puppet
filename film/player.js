// Film player: one puppet (or several), a parallax scene, captions, overlays and pre-rendered clips,
// all evaluated as a pure function of the frame number so headless rendering is deterministic.
// window.seek(frame) renders a frame; window.__film holds the loaded film.
import { Application, Container, Sprite, Assets, Texture, Graphics } from '../vendor/pixi.min.mjs';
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
await app.init({ width: W, height: H, background: film.background?.color || '#0d0f16', antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: 1 });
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
const world = new Container(); app.stage.addChild(world);
const bgLayers = [];
for (const L of film.background?.layers || []) {
  const s = new Sprite(await Assets.load(`/${base}/${L.src}`));
  const sc = Math.max(W / s.texture.width, H / s.texture.height) * (L.scale || 1.12);
  s.anchor.set(0.5); s.scale.set(sc); s.position.set(W / 2, H / 2);
  world.addChild(s); bgLayers.push({ s, L });
}
// dim: a screen-wide veil over the background (film.dim keys {t, a, color}) to make the puppet pop
const dimG = new Graphics(); dimG.rect(-W * 2, -H * 2, W * 5, H * 5).fill({ color: film.dimColor || 0x07060f }); dimG.alpha = 0; world.addChild(dimG);
const actors = [];
for (const A of film.actors || [{ ...film.puppet, id: 'main' }]) {
  const pup = await loadPuppet(`/${base}/${A.src}`);
  const c = pup.data.canvas;
  let holder = pup, xr = null;
  if (A.xray) { const w = XRay.wrap(pup); holder = w.outer; xr = { x: new XRay(pup, A.xrayStyle || {}), ...w }; pup.pivot.set(c.w / 2, c.h / 2); }
  else pup.pivot.set(c.w / 2, c.h / 2);
  world.addChild(holder);
  if (A.wind !== undefined) pup.wind = A.wind;
  // fade: [from, to] as fractions of the puppet's height — its lower body fades out (for back rows, insets)
  if (A.fade) {
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256;
    const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#fff'); gr.addColorStop(A.fade[0], '#fff'); gr.addColorStop(A.fade[1], 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const mk = new Sprite(Texture.from(cv)); mk.width = c.w; mk.height = c.h; pup.addChild(mk); pup.mask = mk;
  }
  actors.push({ A, pup, holder, xr, life: lifeTrack(film.duration, A.seed || 7) });
}
const fgLayers = [];
for (const L of film.foreground?.layers || []) {
  const s = new Sprite(await Assets.load(`/${base}/${L.src}`));
  const sc = Math.max(W / s.texture.width, H / s.texture.height) * (L.scale || 1.12);
  s.anchor.set(0.5); s.scale.set(sc); s.position.set(W / 2, H / 2); world.addChild(s); fgLayers.push({ s, L });
}
// full-screen clips (video-model shots pre-extracted to frames)
const clipSprite = new Sprite(Texture.EMPTY); clipSprite.anchor.set(0.5); clipSprite.position.set(W / 2, H / 2); app.stage.addChild(clipSprite);
const clipCache = new Map();
async function clipTexture(clip, t) {
  const i = Math.min(clip.count - 1, Math.max(0, Math.floor((t - clip.t0 + (clip.offset || 0)) * (clip.fps || 24))));
  const url = `/${base}/${clip.frames}/${String(i + 1).padStart(5, '0')}.jpg`;
  if (!clipCache.has(url)) { clipCache.set(url, await Assets.load(url)); if (clipCache.size > 8) { const k = clipCache.keys().next().value; Assets.unload(k); clipCache.delete(k); } }
  return clipCache.get(url);
}

// ---------- lines: visemes + captions ----------
for (const L of film.lines || []) {
  L.vis = L.visemes ? await (await fetch(`/${base}/${L.visemes}`)).json() : [];
  L.dur = L.dur || (L.vis.length ? L.vis[L.vis.length - 1].t + 0.2 : 2);
}
function visemeAt(t, actorId) {
  for (const L of film.lines || []) {
    if ((L.actor || 'main') !== actorId || L.lipsync === false) continue; // lipsync:false = voice-over, mouth stays shut
    const lt = t - L.t;
    if (lt < 0 || lt > L.dur) continue;
    let v = 'X';
    for (const k of L.vis) { if (k.t <= lt) v = k.v; else break; }
    return { v, line: L, lt };
  }
  return null;
}
const capEl = document.createElement('div'); capEl.className = 'cap'; overlay.appendChild(capEl);
const cap = film.captions || {};
Object.assign(capEl.style, { bottom: (cap.bottom ?? 0.12) * H + 'px', fontSize: (cap.size || 0.034) * H + 'px' });
const ovEls = (film.overlays || []).map(o => { const d = document.createElement('div'); d.innerHTML = o.html; d.style.cssText = `position:absolute;inset:0;${o.css || ''}`; overlay.appendChild(d); return { o, d }; });

// ---------- seek ----------
const TM = timeMap(film);
let lastFrame = -1;
async function seek(frame) {
  const m = TM.toFilm(frame / FPS), t = m.t;   // output time -> film time (inserts pause the film)
  if (frame <= lastFrame) { for (const a of actors) { a.pup.time = 0; for (const s of a.pup.sim.values()) Object.assign(s, { ox: 0, oy: 0, vx: 0, vy: 0, last: null }); } lastFrame = -1; }
  // catch up physics if frames were skipped
  for (let f = lastFrame + 1; f <= frame; f++) await poseAll(TM.toFilm(f / FPS).t, f === frame);
  lastFrame = frame;
  const cam = film.camera || [];
  const zoom = track(cam, t, 'zoom', 1), cx = track(cam, t, 'x', 0), cy = track(cam, t, 'y', 0), rot = track(cam, t, 'rot', 0);
  world.pivot.set(W / 2 + cx, H / 2 + cy); world.position.set(W / 2, H / 2); world.scale.set(zoom); world.rotation = rot;
  dimG.alpha = track(film.dim || [], t, 'a', 0);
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
    a.pup.wind = track(keys, t, 'wind', a.A.wind ?? 1);
    const Q = lifeAt(t, a.life, { ...DEFAULT_PARAMS(), viseme: 'X' });
    for (const k of ['breath', 'bodyRoll', 'yaw', 'pitch', 'roll', 'gazeX', 'gazeY']) P[k] += Q[k] * amp;
    P.blink = Math.max(amp >= 0.5 ? Q.blink : 0, track(keys, t, 'blink', 0));
    const vm = visemeAt(t, id);
    if (vm) { P.viseme = vm.v; P.pitch += Math.sin(vm.lt * 7.3) * 0.02 * (vm.v === 'X' ? 0 : 1); P.brow += vm.v === 'A' || vm.v === 'O' ? 0.12 : 0; }
    a.pup.time = t - 1 / FPS; a.pup.pose(P, 1 / FPS);
    const x = track(a.A.path || [], t, 'x', a.A.x), y = track(a.A.path || [], t, 'y', a.A.y), sc = track(a.A.path || [], t, 's', a.A.scale || 1);
    a.holder.position.set(x, y); a.holder.scale.set(sc);
    a.holder.visible = t >= (a.A.t0 ?? 0) && t < (a.A.t1 ?? 1e9);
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

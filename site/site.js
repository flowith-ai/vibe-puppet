// One picture → the character's official site: a live hero (she looks at your cursor, winks when clicked) over the
// parallax scene, her profile, the holo card (tilt), her 360° world (drag), the comic and the sticker pack.
// ?site=cases/vela/site.json   ·   &demo=1: a scripted visit (scroll + cursor) driven by window.seek(frame) for recording
import { Application, Assets, Sprite, Container } from '../vendor/pixi.min.mjs';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { HoloCard } from '../holo/card.js';
import { World360 } from '../world/view.js';
import { Particles, rimFilter } from '../film/fx.js';

const qs = new URLSearchParams(location.search);
const url = qs.get('site') || 'cases/vela/site.json';
const base = '/' + url.slice(0, url.lastIndexOf('/'));
const S = await (await fetch('/' + url)).json();
const demo = qs.has('demo'), FPS = Number(qs.get('fps') || 30);
if (demo) document.body.classList.add('demo');
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
document.title = `${S.name} · 官网`;
$('name').textContent = S.name; $('tag').textContent = S.tagline;
$('profile').innerHTML = S.profile.map(([k, v]) => `<div class="row"><b>${k}</b><span>${v}</span></div>`).join('');
$('quote').textContent = S.quote || '';
$('comicImg').src = `${base}/${S.comic}`;
$('stickerGrid').innerHTML = S.stickers.map(s => `<img src="${base}/${s}" alt="">`).join('');
if (S.theme) for (const [k, v] of Object.entries(S.theme)) document.documentElement.style.setProperty('--' + k, v);

async function makeApp(canvas) {
  const app = new Application();
  await app.init({ canvas, resizeTo: canvas.parentElement, antialias: true, backgroundAlpha: 0, autoStart: false, preserveDrawingBuffer: true, resolution: Math.min(2, devicePixelRatio) });
  return app;
}

// ---------- hero: scene layers + live puppet + sparkles ----------
const hero = await makeApp($('heroCanvas'));
const HW = () => hero.screen.width, HH = () => hero.screen.height;
const layers = [];
for (const L of S.scene.layers) { const s = new Sprite(await Assets.load(`${base}/${L.src}`)); s.anchor.set(0.5); hero.stage.addChild(s); layers.push({ s, L }); }
const pup = await loadPuppet(`${base}/${S.puppet}`);
const c = pup.data.canvas; pup.pivot.set(c.w / 2, c.h);
if (S.rim) pup.filters = [rimFilter(S.rim)];
const front = [];
for (const L of S.scene.front || []) { const s = new Sprite(await Assets.load(`${base}/${L.src}`)); s.anchor.set(0.5); front.push({ s, L }); }
hero.stage.addChild(pup); for (const f of front) hero.stage.addChild(f.s);
const sparkles = new Particles({ kind: 'sparkle', count: 22, colors: ['#ffffff', '#ffe6a8', '#bfe6ff'], size: [10, 30], speed: [0, -12], alpha: [0.4, 1], twinkle: 0.7, seed: 9 }, 1600, 1600);
hero.stage.addChild(sparkles);
const life = lifeTrack(3600, 4);
const [hx, hy] = pup.data.pivots.head;
let look = [0, 0], react = -9;

// ---------- card ----------
const cardApp = await makeApp($('cardCanvas'));
const cardJson = await (await fetch(`${base}/${S.card}`)).json();
const card = new HoloCard(cardApp.renderer, { ...cardJson, art: await Promise.all(cardJson.art.map(async L => ({ texture: await Assets.load(`${base}/${L.src}`), depth: L.depth, scale: L.scale }))), puppet: await loadPuppet(`${base}/${cardJson.puppet}`) });
cardApp.stage.addChild(card);
let tilt = [0, 0], tiltT = [0, 0];

// ---------- world ----------
const worldApp = await makeApp($('worldCanvas'));
const pano = new World360(await Assets.load(`${base}/${S.world}`), worldApp.screen.width, worldApp.screen.height, { pole: 0.06 });
worldApp.stage.addChild(pano);
let yaw = S.worldYaw ?? -40, dragging = null;

// ---------- input ----------
let pointer = [innerWidth / 2, innerHeight * 0.4];
addEventListener('pointermove', e => { pointer = [e.clientX, e.clientY]; if (dragging !== null) { yaw = dragging.y0 - (e.clientX - dragging.x0) * 0.25; } });
$('heroCanvas').addEventListener('pointerdown', () => { react = now; });
$('worldCanvas').addEventListener('pointerdown', e => { dragging = { x0: e.clientX, y0: yaw }; });
addEventListener('pointerup', () => { dragging = null; });

let now = 0;
function frame(t, dt) {
  now = t;
  const sy = scrollY;
  // hero layout + parallax
  const W = HW(), H = HH();
  for (const { s, L } of layers) { const sc = Math.max(W / s.texture.width, H / s.texture.height) * 1.15; s.scale.set(sc); s.position.set(W / 2 + (pointer[0] / innerWidth - 0.5) * -30 * L.depth, H / 2 + sy * (L.depth ?? 0.2) * 0.5); }
  for (const { s, L } of front) { const sc = Math.max(W / s.texture.width, H / s.texture.height) * 1.15; s.scale.set(sc); s.position.set(W / 2 + (pointer[0] / innerWidth - 0.5) * -60, H / 2 - sy * 0.25); }
  const ps = Math.min(W * 1.05 / c.w, H * 0.8 / (c.h * 0.75));
  pup.scale.set(ps); pup.position.set(W / 2, H * 1.04 + sy * 0.2);
  sparkles.at(t); sparkles.scale.set(Math.max(W, H) / 1600);
  // she looks at the cursor
  const fx = W / 2 + (hx - c.w / 2) * ps, fy = pup.position.y + (hy - c.h) * ps - sy;
  const want = [clamp((pointer[0] - fx) / (W * 0.5), -1, 1), clamp((pointer[1] - fy) / (H * 0.5), -1, 1)];
  look = look.map((v, i) => v + (want[i] - v) * Math.min(1, dt * 5));
  const P = lifeAt(t, life, { ...DEFAULT_PARAMS() });
  P.yaw += look[0] * 0.45; P.pitch += look[1] * 0.3; P.gazeX = look[0] * 0.9; P.gazeY = look[1] * 0.6;
  const since = t - react;
  if (since < 1.2) { P.wink = since < 0.45 ? 1 : 0; P.smile = since > 0.3 ? 1 : 0; P.brow = 0.4; }
  pup.time = t - dt; pup.pose(P, dt);
  // card tilts toward the cursor while it is on screen
  const cr = $('cardCanvas').getBoundingClientRect();
  tiltT = [clamp((pointer[0] - (cr.left + cr.width / 2)) / (cr.width * 0.5), -1, 1), clamp((pointer[1] - (cr.top + cr.height / 2)) / (cr.height * 0.5), -1, 1)];
  tilt = tilt.map((v, i) => v + (tiltT[i] - v) * Math.min(1, dt * 6));
  const cs = Math.min(cardApp.screen.width * 0.82 / card.W, cardApp.screen.height * 0.86 / card.H);
  card.scale.set(cs); card.position.set(cardApp.screen.width / 2, cardApp.screen.height / 2);
  card.update(t, tilt, null, dt);
  // world: slow drift unless dragged
  if (dragging === null && !demo) yaw += dt * 4;
  pano.resize(worldApp.screen.width, worldApp.screen.height);
  pano.view({ yaw, pitch: 4, fov: 85 });
  hero.render(); cardApp.render(); worldApp.render();
}

// ---------- the scripted visit (for recording) ----------
const tops = () => Object.fromEntries(['hero', 'about', 'card', 'world', 'comic', 'stickers'].map(id => [id, $(id).offsetTop]));
const PLAN = [ // [time, section, extra scroll px]
  [0, 'hero', 0], [3.2, 'hero', 0], [4.4, 'about', 0], [5.6, 'about', 0], [6.8, 'card', 0], [9.4, 'card', 0], [10.6, 'world', 0], [12.8, 'world', 0], [14.0, 'comic', 0], [15.2, 'comic', 0], [16.4, 'stickers', 0], [18, 'stickers', 0],
];
function scripted(t) {
  const T = tops();
  let y = 0;
  for (let i = 1; i < PLAN.length; i++) { const [t0, a, ea] = PLAN[i - 1], [t1, b, eb] = PLAN[i]; if (t <= t1) { const k = ease(clamp((t - t0) / (t1 - t0), 0, 1)); y = (T[a] + ea) * (1 - k) + (T[b] + eb) * k; break; } y = T[b] + eb; }
  window.scrollTo(0, y);
  const W = innerWidth, H = innerHeight;
  // cursor: circles the hero, clicks her, sweeps across the card, drags the world
  let px = W / 2, py = H * 0.45;
  if (t < 3.2) { px = W / 2 + Math.sin(t * 1.9) * W * 0.36; py = H * 0.38 + Math.sin(t * 1.3 + 1) * H * 0.2; if (t > 2.3) { px = W * 0.5; py = H * 0.33; } }
  else if (t > 6.8 && t < 9.6) { const k = (t - 6.8) / 2.8; px = W * (0.15 + 0.7 * k); py = H * (0.4 + 0.25 * Math.sin(k * Math.PI * 2)); }
  else if (t > 10.6 && t < 12.8) { const k = (t - 10.6) / 2.2; px = W * (0.75 - 0.5 * k); py = H * 0.5; }
  pointer = [px, py];
  if (t >= 2.4 && react < 2.3) react = 2.4;
  if (t > 10.6 && t < 12.8) yaw = (S.worldYaw ?? -40) + ((t - 10.6) / 2.2) * 70;
  const cur = $('cursor'); cur.style.left = px + 'px'; cur.style.top = py + 'px';
}

window.__ready = true;
if (demo) {
  let last = -1;
  window.seek = f => { const t = f / FPS; if (f <= last) { last = -1; } scripted(t); frame(t, 1 / FPS); last = f; };
  window.seek(0);
} else {
  let t = 0; const tick = () => { t += 1 / 60; frame(t, 1 / 60); requestAnimationFrame(tick); }; tick();
}

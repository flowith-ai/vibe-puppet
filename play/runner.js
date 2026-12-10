// Banana Run: the puppet surfs a banana board through a side-scrolling run. Space / click to jump, twice for a
// double jump. The hair is the real spring physics of the rig, so every jump and landing swings it.
// ?puppet=cases/<name>/puppet  ?bg=cases/<name>/scene (reads layers.json: [{src, depth}])  ?demo=1 (auto-play,
// headless-safe)  ?w=&h= fixed size  ?fps=30 (window.seek(frame) = frame/fps seconds of a fixed 1/60 s simulation)
// ?seed=n  for a different course.
import { Application, Container, Graphics, Sprite, TilingSprite, Texture, Assets } from '../vendor/pixi.min.mjs';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { qs, puppetBase, clamp, rng, fromRoot } from './lib.js';

const demo = qs.has('demo');
const fixed = qs.has('w') && qs.has('h');
const FPS = Number(qs.get('fps')) || 30;
const SEED = Number(qs.get('seed')) || 2026;
const STEP = 1 / 60;
if (demo) document.body.classList.add('demo');
const $ = id => document.getElementById(id);

const W = fixed ? Number(qs.get('w')) : innerWidth, H = fixed ? Number(qs.get('h')) : innerHeight;
const app = new Application();
await app.init({ width: W, height: H, background: '#120d24', antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: fixed ? 1 : Math.min(2, devicePixelRatio), autoDensity: !fixed });
$('app').appendChild(app.canvas);

const U = H / 720;                       // unit scale: tuned at 720 px tall
const GROUND = H * 0.8;
const PX = Math.min(W * 0.24, H * 0.42);  // player x

// ---------- background ----------
const bg = new Container(); app.stage.addChild(bg);
const layers = [];
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return Texture.from(c); }
async function buildBackground() {
  const sceneDir = qs.get('bg');
  if (sceneDir) {
    try {
      const base = fromRoot(sceneDir);
      const list = await (await fetch(`${base}/layers.json`)).json();
      for (const L of list) {
        // scene layers are single pictures, not tiles: lay each next to its mirror image so it repeats seamlessly
        const img = (await Assets.load(`${base}/${L.src}`)).source.resource;
        const tex = canvasTex(img.width * 2, img.height, (g, w, h) => { g.drawImage(img, 0, 0); g.save(); g.translate(w, 0); g.scale(-1, 1); g.drawImage(img, 0, 0); g.restore(); });
        const ts = new TilingSprite({ texture: tex, width: W, height: H });
        const s = H / tex.height; ts.tileScale.set(s); bg.addChild(ts); layers.push({ ts, depth: L.depth ?? 0.3 });
      }
      return;
    } catch (e) { console.warn('scene layers not found, using generated background', e); }
  }
  const r = rng(SEED + 1);
  const sky = canvasTex(4, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#140f33'); gr.addColorStop(0.55, '#4b2a7a'); gr.addColorStop(0.82, '#ff6f9c'); gr.addColorStop(1, '#ffc27a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const skyS = new Sprite(sky); skyS.width = W; skyS.height = GROUND + 4; bg.addChild(skyS);
  const stars = canvasTex(1024, 512, (g, w, h) => { for (let i = 0; i < 160; i++) { const y = r() * h * 0.7; g.globalAlpha = 0.3 + r() * 0.7 * (1 - y / h); g.fillStyle = '#fff'; g.beginPath(); g.arc(r() * w, y, r() * 1.6 + 0.4, 0, 7); g.fill(); } });
  const st = new TilingSprite({ texture: stars, width: W, height: GROUND }); st.tileScale.set(GROUND / 512); bg.addChild(st); layers.push({ ts: st, depth: 0.03 });
  const sun = new Graphics().circle(W * 0.72, GROUND * 0.68, H * 0.16).fill({ color: 0xffd38a, alpha: 0.9 }); bg.addChild(sun);
  for (let k = 0; k < 4; k++) sun.rect(W * 0.72 - H * 0.17, GROUND * 0.68 + H * (0.03 + k * 0.035), H * 0.34, H * 0.012).fill({ color: 0x4b2a7a, alpha: 0.9 });
  const hillCols = ['#6a3d9a', '#4a2a78', '#2e1b55'], depths = [0.15, 0.32, 0.55];
  hillCols.forEach((col, i) => {
    const hh = 512, tex = canvasTex(2048, hh, (g, w, h) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      const base = h * (0.35 + i * 0.12), amp = h * (0.22 - i * 0.04), f1 = (2 + i) * Math.PI * 2 / w, f2 = (5 + i * 2) * Math.PI * 2 / w, ph = r() * 6;
      for (let x = 0; x <= w; x += 8) g.lineTo(x, base - Math.sin(x * f1 + ph) * amp - Math.sin(x * f2) * amp * 0.35);
      g.lineTo(w, h); g.closePath(); g.fill();
      if (i === 2) { g.fillStyle = 'rgba(255,220,140,.55)'; for (let j = 0; j < 40; j++) g.fillRect(r() * w, h * (0.6 + r() * 0.3), 4, 6); }
    });
    const ts = new TilingSprite({ texture: tex, width: W, height: GROUND * 0.62 }); ts.tileScale.set(GROUND * 0.62 / hh); ts.y = GROUND * 0.38; bg.addChild(ts); layers.push({ ts, depth: depths[i] });
  });
  const groundTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#1b1035'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,111,156,.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 2); g.lineTo(w, 2); g.stroke(); g.strokeStyle = 'rgba(255,111,156,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); for (let y = 30; y < h; y += 46) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } });
  const gr = new TilingSprite({ texture: groundTex, width: W, height: H - GROUND }); gr.y = GROUND; gr.tileScale.set((H - GROUND) / 256 * 1.1); bg.addChild(gr); layers.push({ ts: gr, depth: 1 });
}
await buildBackground();

// ---------- actors ----------
const world = new Container(); app.stage.addChild(world);
const pup = await loadPuppet(puppetBase());
const C = pup.data.canvas;
const PS = (H * 0.36) / C.h;                    // puppet scale: bust ≈ 36% of the screen height
pup.pivot.set(C.w / 2, C.h); pup.scale.set(PS);
const board = new Graphics();
function drawBoard() {
  const w = C.w * PS * 0.95, h = 26 * U;
  board.clear();
  board.ellipse(0, h * 0.9, w * 0.46, h * 0.35).fill({ color: 0xffb3d1, alpha: 0.25 });
  board.moveTo(-w / 2, 0).bezierCurveTo(-w * 0.25, h * 1.25, w * 0.25, h * 1.25, w / 2, -h * 0.2).bezierCurveTo(w * 0.2, h * 0.45, -w * 0.2, h * 0.45, -w / 2, 0).fill(0xffd84d).stroke({ width: 3 * U, color: 0xb88700 });
  board.circle(-w / 2, 0, 5 * U).fill(0x5a3a10); board.circle(w / 2, -h * 0.2, 5 * U).fill(0x5a3a10);
}
drawBoard();
const trail = new Graphics();
world.addChild(trail, pup, board);
const objLayer = new Container(); world.addChild(objLayer);

function bananaG(s) { const g = new Graphics(); g.moveTo(-18 * s, -6 * s).bezierCurveTo(-8 * s, 16 * s, 12 * s, 16 * s, 20 * s, -10 * s).bezierCurveTo(8 * s, 4 * s, -6 * s, 4 * s, -18 * s, -6 * s).fill(0xffe14d).stroke({ width: 2.5 * s, color: 0xb88700 }); g.circle(-18 * s, -6 * s, 3 * s).fill(0x5a3a10); return g; }
function obstacleG(o) {
  const g = new Graphics();
  if (o.kind === 'crate') { g.rect(-o.w / 2, -o.h, o.w, o.h).fill(0x9b5e2c).stroke({ width: 3 * U, color: 0x5b3310 }); g.moveTo(-o.w / 2, -o.h).lineTo(o.w / 2, 0).moveTo(o.w / 2, -o.h).lineTo(-o.w / 2, 0).stroke({ width: 3 * U, color: 0x5b3310 }); }
  else if (o.kind === 'spikes') { const n = 3; for (let i = 0; i < n; i++) { const x0 = -o.w / 2 + i * o.w / n; g.moveTo(x0, 0).lineTo(x0 + o.w / n / 2, -o.h).lineTo(x0 + o.w / n, 0).closePath(); } g.fill(0xdfe7ff).stroke({ width: 2.5 * U, color: 0x7c86b8 }); }
  else { g.roundRect(-o.w / 2, -o.h, o.w, o.h, 8 * U).fill(0x2a1b4d).stroke({ width: 4 * U, color: 0x7cf7ff }); g.rect(-o.w / 2 + 6 * U, -o.h + 10 * U, o.w - 12 * U, 6 * U).fill({ color: 0x7cf7ff, alpha: 0.6 }); }
  return g;
}

// ---------- simulation (deterministic) ----------
let S;
function reset() {
  S = { t: 0, r: rng(SEED), x: 0, speed: 430 * U, y: GROUND, vy: 0, ground: true, jumps: 2, alive: true, deadT: 0,
        obs: [], bananas: [], nextObs: 700 * U, nextBan: 420 * U, score: 0, nb: 0, jumpT: -9, landT: -9, eatT: -9, dbl: false, wasUp: false, idc: 0, runs: (S?.runs || 0) + 1 };
  pup.time = 0; for (const s of pup.sim.values()) Object.assign(s, { ox: 0, oy: 0, vx: 0, vy: 0, last: null });
}
const life = lifeTrack(3600, 9);
const hitbox = () => ({ x0: PX - C.w * PS * 0.22, x1: PX + C.w * PS * 0.22, y0: S.y - C.h * PS * 0.78, y1: S.y });
function jump() {
  if (!S.alive) return;
  if (S.ground) { S.vy = -1000 * U; S.ground = false; S.jumps = 1; S.jumpT = S.t; S.dbl = false; hairKick(0, 520); }
  else if (S.jumps > 0) { S.vy = -880 * U; S.jumps = 0; S.jumpT = S.t; S.dbl = true; hairKick(-30, 600); }
}
function hairKick(dx, dy) { for (const s of pup.sim.values()) { s.vx += dx; s.vy += dy; } }
function spawn() {
  const r = S.r;
  if (S.x >= S.nextObs) {
    const k = r(), kind = k < 0.4 ? 'crate' : k < 0.72 ? 'spikes' : 'tall';
    const dims = { crate: [64, 64], spikes: [96, 42], tall: [52, 132] }[kind];
    S.obs.push({ id: S.idc++, kind, x: S.x + W + 80 * U, w: dims[0] * U, h: dims[1] * U });
    S.nextObs = S.x + (460 + r() * 520) * U * (S.speed / (430 * U)) ** 0.6;
  }
  if (S.x >= S.nextBan) {
    const n = 3 + Math.floor(r() * 3), high = r() < 0.5, x0 = S.x + W + 40 * U;
    for (let i = 0; i < n; i++) {
      const fx = i / (n - 1 || 1);
      S.bananas.push({ id: S.idc++, x: x0 + i * 60 * U, y: GROUND - (high ? 210 + Math.sin(fx * Math.PI) * 90 : 70) * U, got: false });
    }
    S.nextBan = S.x + (520 + r() * 620) * U;
  }
}
function autopilot() {
  const hb = hitbox(), reach = S.speed * 0.36;
  const next = S.obs.find(o => o.x - S.x + o.w / 2 > PX - C.w * PS * 0.2);
  if (!next) return;
  const dx = next.x - S.x - PX;
  if (S.ground && dx > 0 && dx < reach) jump();
  else if (!S.ground && !S.dbl && next.kind === 'tall' && S.vy > -150 * U && dx > -next.w && dx < reach * 0.7 && hb.y1 > GROUND - next.h - 20 * U) jump();
}
function step() {
  S.t += STEP;
  if (!S.alive) { S.deadT += STEP; if (demo && S.deadT > 1.4) reset(); return; }
  S.speed = Math.min(900 * U, S.speed + 7 * U * STEP);
  S.x += S.speed * STEP;
  S.score = Math.floor(S.x / (12 * U)) + S.nb * 50;
  // vertical
  const g = (S.vy < 0 && !S.dbl ? 2500 : 2900) * U;
  S.vy += g * STEP; S.y += S.vy * STEP;
  if (!S.wasUp && S.vy > 0 && !S.ground) { S.wasUp = true; hairKick(0, -260); }
  if (S.y >= GROUND) { if (!S.ground) { S.landT = S.t; hairKick(-40, 360); } S.y = GROUND; S.vy = 0; S.ground = true; S.jumps = 2; S.wasUp = false; S.dbl = false; }
  // airflow: hair streams back
  for (const s of pup.sim.values()) s.ox += (-26 - s.ox) * 0.03;
  spawn();
  if (demo) autopilot();
  const hb = hitbox();
  for (const o of S.obs) {
    const ox = o.x - S.x;
    if (ox + o.w / 2 > hb.x0 + 10 * U && ox - o.w / 2 < hb.x1 - 10 * U && hb.y1 > GROUND - o.h + 6 * U) { S.alive = false; S.deadT = 0; hairKick(60, -300); }
  }
  for (const b of S.bananas) {
    if (b.got) continue;
    const bx = b.x - S.x;
    if (bx > hb.x0 - 10 * U && bx < hb.x1 + 10 * U && b.y > hb.y0 && b.y < hb.y1 + 10 * U) { b.got = true; S.nb++; S.eatT = S.t; }
  }
  S.obs = S.obs.filter(o => o.x - S.x > -200 * U);
  S.bananas = S.bananas.filter(b => b.x - S.x > -100 * U && !(b.got && S.t - S.eatT > 0.3));
}

// ---------- puppet acting ----------
function params() {
  const t = S.t, P = DEFAULT_PARAMS();
  lifeAt(t, life, P);
  P.yaw = 0.32 + P.yaw * 0.4; P.gazeX = 0.7;
  const next = S.obs.find(o => o.x - S.x > PX);
  P.gazeY = next ? clamp((GROUND - next.h - (S.y - C.h * PS * 0.6)) / (H * 0.5), -0.6, 0.8) : 0.2;
  P.roll = clamp(-S.vy / (6000 * U), -0.16, 0.16);
  P.bodyRoll = 0.035 + clamp(S.vy / (9000 * U), -0.06, 0.06);
  P.bounce = S.ground ? Math.sin(t * 11) * 6 : 0;
  const sinceJump = t - S.jumpT, sinceLand = t - S.landT, sinceEat = t - S.eatT;
  if (sinceJump < 0.32) P.viseme = S.dbl ? 'O' : 'A';
  if (sinceJump > 0.04 && sinceJump < 0.13) P.blink = 1;
  if (sinceLand < 0.6) P.pitch += 0.38 * Math.exp(-sinceLand * 7) * Math.cos(sinceLand * 9);
  if (sinceEat < 0.22) { P.viseme = 'E'; P.brow = 0.6; }
  if (!S.alive) { P.viseme = 'O'; P.brow = 1; P.blink = S.deadT > 0.15 && S.deadT < 0.25 ? 1 : 0; P.roll = -0.12; P.yaw = -0.2; }
  return P;
}

// ---------- draw ----------
const objG = new Map();
let shake = 0;
function draw() {
  for (const L of layers) L.ts.tilePosition.x = -S.x * L.depth / (L.ts.tileScale.x || 1);
  const sh = !S.alive && S.deadT < 0.3 ? (1 - S.deadT / 0.3) * 10 * U : 0;
  world.position.set(Math.sin(S.t * 80) * sh, Math.cos(S.t * 67) * sh);
  board.position.set(PX, S.y - 6 * U + (S.ground ? Math.sin(S.t * 11) * 2 * U : 0));
  board.rotation = clamp(S.vy / (8000 * U), -0.12, 0.12);
  pup.position.set(PX, board.position.y - 4 * U);
  // speed trail
  trail.clear();
  for (let i = 0; i < 6; i++) { const y = board.position.y - (10 + i * 22) * U, len = (60 + ((S.t * 900 + i * 37) % 80)) * U * (S.speed / (430 * U)); trail.moveTo(PX - C.w * PS * 0.5 - len, y).lineTo(PX - C.w * PS * 0.45, y); }
  trail.stroke({ width: 3 * U, color: 0xffffff, alpha: 0.22 });
  const alive = new Set();
  for (const o of S.obs) { alive.add(o.id); let g = objG.get(o.id); if (!g) { g = obstacleG(o); objLayer.addChild(g); objG.set(o.id, g); } g.position.set(o.x - S.x, GROUND); }
  for (const b of S.bananas) {
    alive.add(b.id); let g = objG.get(b.id);
    if (!g) { g = bananaG(U * 1.2); objLayer.addChild(g); objG.set(b.id, g); }
    const k = b.got ? (S.t - S.eatT) / 0.3 : 0;
    g.position.set(b.x - S.x + (b.got ? k * 60 * U : 0), b.y - (b.got ? k * 90 * U : Math.sin(S.t * 4 + b.id) * 6 * U));
    g.rotation = Math.sin(S.t * 3 + b.id) * 0.25; g.alpha = 1 - k; g.scale.set(1 + k * 0.6);
  }
  for (const [id, g] of objG) if (!alive.has(id)) { g.destroy(); objG.delete(id); }
  $('score').textContent = S.score.toLocaleString();
  $('nb').textContent = S.nb;
  $('over').style.display = !S.alive && !demo ? 'flex' : 'none';
  if (!S.alive) $('final').textContent = `得分 ${S.score.toLocaleString()} · 🍌 ${S.nb}`;
  app.render();
}

function advance(steps) {
  for (let i = 0; i < steps; i++) { step(); pup.pose(params(), STEP); }
}

reset();
// deterministic seek for recording: frame n → n/FPS seconds of simulation from the start
let simFrames = 0;
window.seek = async frame => {
  const target = Math.round(frame * 60 / FPS);
  if (target < simFrames) { S.runs = 0; reset(); simFrames = 0; for (const g of objG.values()) g.destroy(); objG.clear(); }
  advance(target - simFrames); simFrames = target;
  draw();
};

if (demo) await window.seek(0);
else {
  const press = e => { if (e.type === 'keydown' && !['Space', 'ArrowUp', 'KeyW'].includes(e.code)) return; e.preventDefault?.(); if (!S.alive) return; jump(); };
  addEventListener('keydown', press); addEventListener('pointerdown', e => { if (e.target.id !== 'again') press(e); });
  $('again').onclick = () => reset();
  let prev = performance.now(), acc = 0;
  const loop = now => { acc += Math.min(0.1, (now - prev) / 1000); prev = now; let n = 0; while (acc >= STEP) { acc -= STEP; n++; } advance(n); draw(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
window.__ready = true;

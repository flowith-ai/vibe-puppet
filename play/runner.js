// Star Run: the puppet rides a glowing comet board through a side-scrolling run, collecting stars. Space / click to jump, twice for a
// double jump. The hair is the real spring physics of the rig, so every jump and landing swings it.
// ?puppet=cases/<name>/puppet  ?bg=cases/<name>/scene (reads layers.json: [{src, depth}])  ?demo=1 (auto-play,
// headless-safe)  ?w=&h= fixed size  ?fps=30 (window.seek(frame) = frame/fps seconds of a fixed 1/60 s simulation)
// ?seed=n  for a different course.  ?game=cases/<name>/game: painted art from play/assets.mjs (a looping sky over a
// cloud sea, the comet cloud she rides, crystal obstacles and star pickups) instead of the drawn placeholder look.
import { Application, Container, Graphics, Sprite, TilingSprite, Texture, Assets } from '../vendor/pixi.min.mjs';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { qs, puppetBase, clamp, rng, fromRoot } from './lib.js';
import { Particles, particleTexture } from '../film/fx.js';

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
document.documentElement.style.setProperty('--u', String(fixed ? U : 1));
// painted art (optional)
let G = null;
if (qs.get('game')) {
  try { const base = fromRoot(qs.get('game')); G = await (await fetch(`${base}/game.json`)).json(); G.base = base; G.tex = {};
    for (const [id, sp] of Object.entries(G.sprites || {})) G.tex[id] = await Assets.load(`${base}/${sp.src}`); }
  catch (e) { console.warn('game art not found, using the drawn look', e); G = null; }
}
const GROUND = H * 0.8;
const PX = Math.min(W * 0.24, H * 0.42);  // player x

// ---------- background ----------
const bg = new Container(); app.stage.addChild(bg);
const layers = [];
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return Texture.from(c); }
let mist = null;
async function buildBackground() {
  if (G) {
    // the sky (loops), then the cloud sea again, bigger and faster, then a low mist in front of the course
    const skyT = await Assets.load(`${G.base}/sky.webp`), s = H / skyT.height;
    const sky = new TilingSprite({ texture: skyT, width: W, height: H }); sky.tileScale.set(s); bg.addChild(sky); layers.push({ ts: sky, depth: 0.05 });
    bg.addChild(new Particles({ kind: 'sparkle', count: 26, colors: ['#ffffff', '#ffe6a8', '#bfe6ff'], size: [8 * U, 22 * U], speed: [-6 * U, 0], alpha: [0.3, 0.9], twinkle: 0.8, seed: 5 }, W, H * 0.55));
    const clT = await Assets.load(`${G.base}/clouds.webp`);
    const cl = new TilingSprite({ texture: clT, width: W, height: clT.height * s * 1.25 - 3 }); cl.tileScale.set(s * 1.25); cl.y = H - cl.height + H * 0.1; cl.tilePosition.y = -3; // (tiles repeat vertically too: keep the opaque bottom row off the top edge) bg.addChild(cl); layers.push({ ts: cl, depth: 0.3 });
    mist = new TilingSprite({ texture: clT, width: W, height: clT.height * s * 1.7 - 3 }); mist.tileScale.set(s * 1.7); mist.y = H * 0.8; mist.tilePosition.y = -3; layers.push({ ts: mist, depth: 1.25 });
    return;
  }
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
const PS = (H * (G ? 0.42 : 0.36)) / C.h;     // puppet scale: bust ≈ 40% of the screen height
pup.pivot.set(C.w / 2, C.h); pup.scale.set(PS);
const board = new Graphics();
function drawBoard() {
  const w = C.w * PS * 0.95, h = 26 * U;
  board.clear();
  // a comet board: a glowing glass deck with a cyan underglow and a gold rim
  board.ellipse(0, h * 1.1, w * 0.5, h * 0.45).fill({ color: 0x7fe3ff, alpha: 0.22 });
  board.ellipse(0, h * 1.0, w * 0.36, h * 0.28).fill({ color: 0xbff4ff, alpha: 0.35 });
  board.roundRect(-w / 2, -h * 0.1, w, h * 0.7, h * 0.35).fill({ color: 0x1b2a5c, alpha: 0.95 }).stroke({ width: 3 * U, color: 0xf2d08a });
  board.roundRect(-w / 2 + 8 * U, h * 0.05, w - 16 * U, h * 0.18, h * 0.09).fill({ color: 0x9fe8ff, alpha: 0.85 });
  board.circle(w / 2 - 10 * U, h * 0.25, 4 * U).fill(0xffe6a8);
}
drawBoard();
const trail = new Graphics();
// the comet cloud she rides (painted): levelled (the art flies up to the right), wide enough to hide where the bust ends
let ride = null, rideGlow = null;
const sparks = new Container();
if (G?.tex.ride) {
  ride = new Sprite(G.tex.ride); ride.anchor.set(0.46, 0.5); ride.scale.set(C.w * PS * 1.75 / ride.texture.width);
  rideGlow = new Sprite(G.tex.ride); rideGlow.anchor.set(0.46, 0.5); rideGlow.scale.set(ride.scale.x * 1.08); rideGlow.blendMode = 'add'; rideGlow.alpha = 0.45;
}
world.addChild(trail, sparks, pup, ...(ride ? [ride, rideGlow] : [board]));
const objLayer = new Container(); world.addChild(objLayer);
if (mist) app.stage.addChild(mist);
// stardust shed by the comet: world-space sparks that hang where they were dropped and fade
const SPARK_N = 90, sparkPool = [];
if (ride) for (let i = 0; i < SPARK_N; i++) { const sp = new Sprite(particleTexture('sparkle')); sp.anchor.set(0.5); sp.blendMode = 'add'; sp.visible = false; sparks.addChild(sp); sparkPool.push(sp); }

function starG(s) {
  const g = new Graphics(), pts = [];
  for (let i = 0; i < 10; i++) { const r = (i % 2 ? 8 : 19) * s, a = -Math.PI / 2 + i * Math.PI / 5; pts.push(Math.cos(a) * r, Math.sin(a) * r); }
  g.circle(0, 0, 24 * s).fill({ color: 0xffe6a8, alpha: 0.18 });
  g.poly(pts).fill(0xffd86b).stroke({ width: 2.5 * s, color: 0xb8862a });
  g.circle(-4 * s, -5 * s, 3 * s).fill({ color: 0xffffff, alpha: 0.85 });
  return g;
}
function obstacleG(o) {
  if (G) { // painted crystals: drawn a little larger than the hitbox (the glow), sunk into the cloud
    const tall = o.kind === 'tall', sp = new Sprite(G.tex[tall ? 'pillar' : 'crystal']);
    sp.anchor.set(0.5, tall ? 0.96 : 0.9); sp.scale.set(tall ? o.h * 1.15 / sp.texture.height : o.w * 1.55 / sp.texture.width);
    if (o.flip) sp.scale.x *= -1;
    return sp;
  }
  const g = new Graphics();
  if (o.kind === 'crate') { // a crystal block
    g.roundRect(-o.w / 2, -o.h, o.w, o.h, 6 * U).fill({ color: 0x3b2a6e, alpha: 0.92 }).stroke({ width: 3 * U, color: 0xf2d08a });
    g.moveTo(-o.w / 2 + 6 * U, -o.h + 8 * U).lineTo(o.w / 2 - 10 * U, -o.h * 0.35).stroke({ width: 3 * U, color: 0xc9b6ff, alpha: 0.7 });
    g.circle(o.w * 0.2, -o.h * 0.7, 4 * U).fill({ color: 0xffffff, alpha: 0.8 });
  }
  else if (o.kind === 'spikes') { const n = 3; for (let i = 0; i < n; i++) { const x0 = -o.w / 2 + i * o.w / n; g.moveTo(x0, 0).lineTo(x0 + o.w / n / 2, -o.h).lineTo(x0 + o.w / n, 0).closePath(); } g.fill(0xdfe7ff).stroke({ width: 2.5 * U, color: 0x7c86b8 }); }
  else { g.roundRect(-o.w / 2, -o.h, o.w, o.h, 8 * U).fill(0x2a1b4d).stroke({ width: 4 * U, color: 0x7cf7ff }); g.rect(-o.w / 2 + 6 * U, -o.h + 10 * U, o.w - 12 * U, 6 * U).fill({ color: 0x7cf7ff, alpha: 0.6 }); }
  return g;
}

// ---------- simulation (deterministic) ----------
let S;
function reset() {
  S = { t: 0, r: rng(SEED), x: 0, speed: 430 * U, y: GROUND, vy: 0, ground: true, jumps: 2, alive: true, deadT: 0,
        obs: [], stars: [], nextObs: 700 * U, nextStar: 420 * U, score: 0, nb: 0, jumpT: -9, landT: -9, eatT: -9, dbl: false, wasUp: false, idc: 0, runs: (S?.runs || 0) + 1 };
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
    const dims = (G ? { crate: [70, 74], spikes: [62, 62], tall: [46, 140] } : { crate: [64, 64], spikes: [96, 42], tall: [52, 132] })[kind];
    S.obs.push({ id: S.idc++, kind, x: S.x + W + 80 * U, w: dims[0] * U, h: dims[1] * U, flip: k > 0.55 });
    S.nextObs = S.x + (460 + r() * 520) * U * (S.speed / (430 * U)) ** 0.6;
  }
  if (S.x >= S.nextStar) {
    const n = 3 + Math.floor(r() * 3), high = r() < 0.5, x0 = S.x + W + 40 * U;
    for (let i = 0; i < n; i++) {
      const fx = i / (n - 1 || 1);
      S.stars.push({ id: S.idc++, x: x0 + i * 60 * U, y: GROUND - (high ? 210 + Math.sin(fx * Math.PI) * 90 : 70) * U, got: false });
    }
    S.nextStar = S.x + (520 + r() * 620) * U;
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
  // stardust from the comet's tail (world space, so it trails behind as she runs)
  if (ride && Math.round(S.t / STEP) % 2 === 0) { const q = S.dust || (S.dust = []), rr = S.dr || (S.dr = rng(SEED + 7)); q.push({ x: S.x + PX - C.w * PS * (0.55 + rr() * 0.25), y: S.y - (rr() * 34 - 6) * U, t: S.t, s: (10 + rr() * 22) * U, c: rr() < 0.5 ? 0xbff4ff : rr() < 0.6 ? 0xffe6a8 : 0xffffff, vy: (rr() - 0.6) * 30 * U }); if (q.length > SPARK_N) q.shift(); }
  // airflow: hair streams back
  for (const s of pup.sim.values()) s.ox += (-26 - s.ox) * 0.03;
  spawn();
  if (demo) autopilot();
  const hb = hitbox();
  for (const o of S.obs) {
    const ox = o.x - S.x;
    if (ox + o.w / 2 > hb.x0 + 10 * U && ox - o.w / 2 < hb.x1 - 10 * U && hb.y1 > GROUND - o.h + 6 * U) { S.alive = false; S.deadT = 0; hairKick(60, -300); }
  }
  for (const b of S.stars) {
    if (b.got) continue;
    const bx = b.x - S.x;
    if (bx > hb.x0 - 10 * U && bx < hb.x1 + 10 * U && b.y > hb.y0 && b.y < hb.y1 + 10 * U) { b.got = true; S.nb++; S.eatT = S.t; }
  }
  S.obs = S.obs.filter(o => o.x - S.x > -200 * U);
  S.stars = S.stars.filter(b => b.x - S.x > -100 * U && !(b.got && S.t - S.eatT > 0.3));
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
  if (ride) {
    const bob = Math.sin(S.t * 3.2) * 5 * U;
    pup.position.set(PX, S.y - 10 * U + bob);
    ride.position.set(PX + C.w * PS * 0.12, S.y - 2 * U + bob); ride.rotation = 0.27 + board.rotation;
    rideGlow.position.copyFrom(ride.position); rideGlow.rotation = ride.rotation; rideGlow.alpha = 0.35 + 0.15 * Math.sin(S.t * 7);
    const q = S.dust || [];
    sparkPool.forEach((sp, i) => { const d = q[i]; if (!d) { sp.visible = false; return; } const age = S.t - d.t, life = 0.9; sp.visible = age < life; if (!sp.visible) return;
      sp.position.set(d.x - S.x, d.y + d.vy * age); sp.tint = d.c; sp.alpha = (1 - age / life) ** 1.5; sp.scale.set(d.s / 128 * (1 - 0.5 * age / life)); sp.rotation = age * 2; });
  }
  // speed trail
  trail.clear();
  if (!ride)
  for (let i = 0; i < 6; i++) { const y = board.position.y - (10 + i * 22) * U, len = (60 + ((S.t * 900 + i * 37) % 80)) * U * (S.speed / (430 * U)); trail.moveTo(PX - C.w * PS * 0.5 - len, y).lineTo(PX - C.w * PS * 0.45, y); }
  if (!ride) trail.stroke({ width: 3 * U, color: 0xffffff, alpha: 0.22 });
  const alive = new Set();
  for (const o of S.obs) { alive.add(o.id); let g = objG.get(o.id); if (!g) { g = obstacleG(o); objLayer.addChild(g); objG.set(o.id, g); } g.position.set(o.x - S.x, GROUND); }
  for (const b of S.stars) {
    alive.add(b.id); let g = objG.get(b.id);
    if (!g) { if (G?.tex.star) { g = new Sprite(G.tex.star); g.anchor.set(0.5); g.baseScale = 50 * U / g.texture.width; } else g = starG(U * 1.2); objLayer.addChild(g); objG.set(b.id, g); }
    const k = b.got ? (S.t - S.eatT) / 0.3 : 0;
    g.position.set(b.x - S.x + (b.got ? k * 60 * U : 0), b.y - (b.got ? k * 90 * U : Math.sin(S.t * 4 + b.id) * 6 * U));
    g.rotation = Math.sin(S.t * 3 + b.id) * 0.25; g.alpha = 1 - k; g.scale.set((g.baseScale || 1) * (1 + k * 0.6));
  }
  for (const [id, g] of objG) if (!alive.has(id)) { g.destroy(); objG.delete(id); }
  $('score').textContent = S.score.toLocaleString();
  $('nb').textContent = S.nb;
  $('over').style.display = !S.alive && !demo ? 'flex' : 'none';
  if (!S.alive) $('final').textContent = `得分 ${S.score.toLocaleString()} · ★ ${S.nb}`;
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

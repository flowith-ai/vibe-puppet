// One picture → the character's official site, in 2.5D.
// A fixed WebGL canvas (Three.js) renders one scene per section — the hero in 2.5D (Nano Banana 3 depth maps: a surface
// that tears instead of stretching over layers repainted behind it, lit by the pointer, assembled from a point cloud),
// the parts exploding into a 3D stack, her portrait as a point cloud, the holo card, the 360° world, the comic
// in depth, the floating sticker pack — and crosses between them with gl-transitions as you scroll. The DOM on top
// is only type and HUD. Smooth scroll: Lenis. Kinetic type: GSAP + SplitText, scrubbed by scroll.
// ?site=cases/vela/site.json · &demo=1: a scripted visit driven by window.seek(frame), for recording (no wall clock)
import { THREE, Composer, loadTransitions } from './gl.js';
import { PuppetSource, buildHero, buildMaking, buildProfile, buildCard, buildWorld, buildComic, buildStickers } from './scenes.js';
import { gsap } from 'gsap';
import { SplitText } from 'gsap/SplitText.js';
import Lenis from 'lenis';
gsap.registerPlugin(SplitText);

const qs = new URLSearchParams(location.search);
const url = qs.get('site') || 'cases/vela/site.json';
const ROOT = new URL('../', import.meta.url).pathname; // the repo root: '/' locally, '/vibe-puppet/' on GitHub Pages
const base = ROOT + url.slice(0, url.lastIndexOf('/'));
const S = await (await fetch(ROOT + url)).json();
const demo = qs.has('demo'), FPS = Number(qs.get('fps') || 30);
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eio = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
if (demo) document.body.classList.add('demo');
if (S.theme) for (const [k, v] of Object.entries(S.theme)) document.documentElement.style.setProperty('--' + k, v);
const loadPct = n => { $('loadPct').textContent = String(Math.round(n)).padStart(3, '0'); };
loadPct(4);

// ---------- copy ----------
document.title = `${S.name} · 官网`;
$('brandName').textContent = S.name;
$('heroNo').textContent = S.no || 'N°001'; $('heroRole').textContent = S.role || 'VIRTUAL IDOL';
$('heroTag').innerHTML = S.tagline.replace(/\n/g, '<br>'); $('heroLive').textContent = S.live || '';
$('ctaLive').querySelector('span').textContent = S.ctaLive || '进入直播间';
$('ctaCard').querySelector('span').textContent = S.card ? (S.ctaCard || '收藏她的卡') : (S.ctaCard || '看看是怎么做的');
const cta = S.cta || {};
$('ctaFlowith').href = cta.flowith || 'https://flowith.io'; $('ctaGit').href = cta.github || 'https://github.com/flowith-ai/vibe-puppet';
$('pfTitle').textContent = S.profileTitle || '关于她';
$('pfRows').innerHTML = (S.profile || []).map(([k, v], i) => `<div class="row"><i>${String(i + 1).padStart(2, '0')}</i><span>${k}</span><em>${v}</em></div>`).join('');
$('pfQuote').textContent = S.quote || '';
if (S.worldTitle) $('worldTitle').textContent = S.worldTitle;
if (S.comicTitle) $('comicTitle').innerHTML = S.comicTitle.replace(/\n/g, '<br>');
$('credits').innerHTML = (S.credits || ['CHARACTER · SCENE · DEPTH — NANO BANANA 3', 'RIG · FILM · SITE — VIBE-PUPPET (MIT)', 'THREE.JS · PIXIJS · GSAP · LENIS · GL-TRANSITIONS']).join('<br>');
// sections that have nothing to show for this character are dropped
const has = { card: !!S.card, world: !!S.world, comic: !!S.comic, stickers: !!(S.stickers && S.stickers.length) };
for (const [id, ok] of Object.entries(has)) if (!ok) $(id).remove();
const secEls = [...document.querySelectorAll('.sec')];
secEls.forEach((el, i) => { el.style.height = el.dataset.h + 'vh'; const k = el.querySelector('.k-no'); if (k) k.textContent = String(i + 1).padStart(2, '0'); });
$('secTot').textContent = String(secEls.length).padStart(2, '0');
// marquee, barcode, rail ticks
const MQ = (S.marquee || [`ONE PICTURE`, `NANO BANANA 3`, `DEPTH MAP → 2.5D`, `PARTS → MESH → SPRINGS`, `LIP-SYNC FROM THE VOICE`, `HOLO CARD`, `360° WORLD`, `MOTION COMIC`, `STICKERS`, `VIBE-PUPPET`]);
$('marquee').innerHTML = [0, 1, 2].map(() => MQ.map(s => `<b>${s}</b>`).join('<i>✦</i>')).join('<i>✦</i>');
{ let h = 0; for (const ch of S.name + (S.no || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; let x = 0, out = ''; while (x < 120) { h = (h * 1103515245 + 12345) >>> 0; const w = 1 + (h >>> 28) % 3; if ((h >>> 20) & 1) out += `<rect x="${x}" y="0" width="${w}" height="18"/>`; x += w + 1; } $('barcode').innerHTML = out; }
$('ticks').innerHTML = Array.from({ length: 41 }, (_, i) => `<i class="${i % 10 === 0 ? 'major' : ''}" style="top:${i * 2.5}%;width:${i % 10 === 0 ? 22 : i % 2 ? 6 : 12}px"></i>`).join('');
{ let h = ''; for (let d = -360; d <= 720; d += 5) { const x = (d + 360) * 4; h += `<i class="${d % 45 === 0 ? 'major' : ''}" style="left:${x}px;height:${d % 45 === 0 ? 14 : 7}px"></i>`; if (d % 45 === 0) { const n = ((d % 360) + 360) % 360, c = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n]; h += `<b class="${c ? 'card' : ''}" style="left:${x}px">${c || String(n).padStart(3, '0')}</b>`; } } $('compassStrip').innerHTML = h; }

// ---------- WebGL ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // pictures pass through untouched, like Pixi
THREE.ColorManagement.enabled = false;
const composer = new Composer(renderer);
let W = innerWidth, H = innerHeight;
const DPR = Math.min(demo ? 2 : 1.5, devicePixelRatio || 1);   // live: 1.5× is sharp enough for the 3D and keeps it smooth (the type is DOM)
renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
composer.setSize(Math.round(W * DPR), Math.round(H * DPR));
const TRANS = { making: ['Blueprint', { paper: [0.02, 0.05, 0.12, 1], ink: [0.62, 0.86, 1, 1], grid: 0.4 }], profile: ['Ascii', { colored: false, ink: [0.62, 0.86, 1, 1], background: [0.02, 0.024, 0.05, 1], cellSize: 0.028 }],
  card: ['GlintDissolve', { tint: [1, 0.92, 0.72] }], world: ['Wormhole', {}], comic: ['ComicPanels', { gutterColor: [0.96, 0.95, 0.92, 1], borderColor: [0.02, 0.024, 0.05, 1] }],
  stickers: ['TileShuffle', { tray: [0.02, 0.024, 0.05, 1], tiles: 4 }], outro: ['WarpSpeed', { streakColor: [0.95, 0.86, 0.6, 1], flash: 0.35 }] };
await loadTransitions(Object.values(TRANS).map(t => t[0]));
await document.fonts.load('900 100px Unbounded'); await document.fonts.load('400 20px "JetBrains Mono"'); await document.fonts.load(`900 40px "Noto Sans SC"`, S.name + '她是怎么被拆开的');
loadPct(15);

const modeOf = () => (W / H >= 1 ? 'wide' : 'portrait');
const puppetUrl = `${base}/${S.puppet}`;
const texH = Math.min(2048, Math.round(H * DPR * (modeOf() === 'wide' ? 1.45 : 1.05)));
const src = await PuppetSource.create(puppetUrl, S, texH);
src.render(0, 1 / 30, [0, 0]);
loadPct(30);
const heroes = {};
const getHero = async m => heroes[m] || (heroes[m] = await buildHero(S, base, src, m));
let hero = await getHero(modeOf());
loadPct(45);
const scenes = { hero };
const [making, card, world, comic, stickers] = await Promise.all([
  buildMaking(S, base, puppetUrl),
  has.card ? buildCard(S, base) : null,
  has.world ? buildWorld(S, base, Math.round(W * DPR), Math.round(H * DPR)) : null,
  has.comic ? buildComic(S, base) : null,
  has.stickers ? buildStickers(S, base) : null,
]);
Object.assign(scenes, { making, card, world, comic, stickers, profile: buildProfile(S, src) });
loadPct(85);
$('mkParts').textContent = making.stats.parts;
$('mkStats').innerHTML = [['LAYERS', making.stats.layers], ['PARTS', making.stats.parts], ['MESH VERTS', making.stats.verts.toLocaleString('en')], ['SPRINGS', making.stats.springs], ['SOURCE', '1 IMG'], ['MODEL', 'NB3']].map(([k, v]) => `<span>${k}</span><b data-v="${v}">${v}</b>`).join('');
if (stickers) { $('stkCount').textContent = stickers.names.length; $('stkNames').innerHTML = stickers.names.map(n => `<span>${n}</span>`).join(''); }
if (comic) $('panelTot').textContent = String(comic.count).padStart(2, '0');
if (card) $('cardSpec').innerHTML = `<div><span>CARD</span><b>${card.json.no || 'No.001'} · ${card.json.badge || 'SSR'}</b></div><div><span>FOIL</span><b>HOLO · GLITTER · GLARE</b></div><div><span>TILT</span><b id="tiltTxt">+0.00 / +0.00</b></div>`;
function layoutAll() {
  for (const k of Object.keys(scenes)) scenes[k]?.layout(W, H);
}
layoutAll();

// ---------- kinetic type ----------
const splits = new Map();
for (const h of document.querySelectorAll('h2.split')) {
  const sp = new SplitText(h, { type: 'lines,chars', linesClass: 'ln', charsClass: 'ch' });
  const tl = gsap.timeline({ paused: true }).from(sp.chars, { yPercent: 120, rotate: 6, opacity: 0, duration: 0.7, stagger: 0.035, ease: 'expo.out' });
  splits.set(h.closest('.sec').id, tl);
}
const tagSplit = new SplitText($('heroTag'), { type: 'chars', charsClass: 'ch' });
const heroTL = gsap.timeline({ paused: true })
  .from('.hero-kicker', { opacity: 0, x: -30, duration: 0.6, ease: 'expo.out' }, 1.85)
  .from(tagSplit.chars, { opacity: 0, yPercent: 60, filter: 'blur(8px)', duration: 0.6, stagger: 0.05, ease: 'expo.out' }, 2.05)
  .from('.hero-live', { opacity: 0, y: 16, duration: 0.5, ease: 'expo.out' }, 2.4)
  .from('.hero-foot .btn', { opacity: 0, y: 20, duration: 0.5, stagger: 0.08, ease: 'expo.out' }, 2.5)
  .from('.bar, .corner, .rail, .readout', { opacity: 0, duration: 0.6, stagger: 0.05 }, 0.15);
const blockTL = new Map();
for (const el of secEls) {
  if (el.id === 'hero') continue;
  const tl = gsap.timeline({ paused: true });
  const kick = el.querySelector('.kicker'); if (kick) tl.from(kick, { opacity: 0, x: -24, duration: 0.5, ease: 'expo.out' }, 0);
  const rest = el.querySelectorAll('.lede, .panel .row, .quote, .stats > *, .spec > div, .tags span, .panelno, .cta-row .btn, .credits');
  if (rest.length) tl.from(rest, { opacity: 0, y: 18, duration: 0.5, stagger: 0.04, ease: 'expo.out' }, 0.25);
  blockTL.set(el.id, tl);
}
// mono "decode" effect for numbers (deterministic per frame)
const GLY = '01#$%&*+<>/\\|=ABCDEFXYZ';
function decode(el, k, f) { const v = el.dataset.v ?? el.textContent; el.dataset.v = v; el.textContent = [...v].map((ch, i) => (i / v.length < k || ch === ' ' ? ch : GLY[(f * 7 + i * 13) % GLY.length])).join(''); }

// ---------- scroll model ----------
let tops = [], hs = [];
function measure() { tops = secEls.map(e => e.offsetTop); hs = secEls.map(e => e.offsetHeight); }
measure();
const ids = secEls.map(e => e.id);
const sceneFor = id => id === 'outro' ? 'hero' : id;
function state(y) {
  const n = secEls.length, vh = H;
  let a = 0; for (let i = 0; i < n; i++) if (y >= tops[i] - vh * 0.0001) a = i;
  const p = i => clamp((y - tops[i]) / Math.max(1, hs[i] - vh), 0, 1);
  const enter = i => clamp((y - (tops[i] - vh)) / hs[i], 0, 1);
  // crossing into the next section: from when its top enters the screen until it reaches the top
  let tr = 0, b = -1;
  if (a + 1 < n && y > tops[a + 1] - vh) { b = a + 1; tr = clamp((y - (tops[a + 1] - vh)) / vh, 0, 1); }
  return { a, b, tr, p, enter };
}

// ---------- input ----------
const ptr = { raw: [0, 0], s: [0, 0], px: [W / 2, H / 2] };
let react = -99, worldDrag = 0, dragging = null, gyro = null, cardTiltDemo = null;
if (!demo) {
  addEventListener('pointermove', e => { ptr.px = [e.clientX, e.clientY]; ptr.raw = [e.clientX / W * 2 - 1, e.clientY / H * 2 - 1]; if (dragging) worldDrag = dragging.d0 - (e.clientX - dragging.x0) * 0.25; });
  addEventListener('pointerdown', e => { const st = state(scrollY); const id = ids[st.a]; if (id === 'hero' && st.p(st.a) < 0.3) react = now; if (id === 'world') dragging = { x0: e.clientX, d0: worldDrag }; });
  addEventListener('pointerup', () => { dragging = null; });
  addEventListener('deviceorientation', e => { if (e.gamma == null) return; gyro = [clamp(e.gamma / 30, -1, 1), clamp((e.beta - 45) / 30, -1, 1)]; });
  $('ctaCard').addEventListener('click', () => { const i = ids.indexOf(has.card ? 'card' : 'making'); lenis?.scrollTo(tops[i], { duration: 2.2 }); });
  addEventListener('resize', () => { location.reload(); });
}

// ---------- the frame ----------
let now = 0, lastY = 0, fno = 0, seeking = false;
const vec = new THREE.Vector3();
const fmt = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(3);
function frame(t, dt, y) {
  now = t; fno++;
  const st = state(y), vel = (y - lastY) / Math.max(1e-3, dt) / H; lastY = y;
  const want = gyro || ptr.raw;
  for (let i = 0; i < 2; i++) ptr.s[i] += (want[i] - ptr.s[i]) * Math.min(1, dt * 4);
  const c = { pointer: ptr.s, Hpx: H * DPR, intro: t, worldDrag, cardTilt: cardTiltDemo, dt, jump: seeking };
  const draw = [st.a]; if (st.b >= 0) draw.push(st.b);
  const view = [];
  for (const i of draw) {
    const id = ids[i], sc = scenes[sceneFor(id)];
    if (!sc) continue;
    const cc = { ...c, enter: st.enter(i) };
    if (id === 'outro') { cc.outro = ss(0, 0.55, st.enter(i)); cc.intro = 99; }
    if (sceneFor(id) === 'hero') {
      const hp = id === 'outro' ? 0 : st.p(i);
      // the puppet looks where the pointer is (the hero) or at you (the end)
      src.render(t, dt, id === 'outro' ? [0, -0.1] : [ptr.s[0], ptr.s[1]], { react: t - react, smile: id === 'outro' ? ss(0.4, 0.6, cc.outro) : 0 });
      sc.update(t, hp, cc);
    } else sc.update(t, st.p(i), cc, dt);
    view.push({ scene: sc.scene, camera: sc.camera, clear: sc.clear });
  }
  const toId = st.b >= 0 ? ids[st.b] : null;
  const T = toId ? TRANS[toId] : null;
  const ca = clamp(Math.abs(vel) * 0.0035, 0, 0.006);
  composer.render(view[0], view[1], st.tr, T?.[0], T?.[1], { ca, time: t, grain: demo ? 0.028 : 0.05, scan: 0.03, vig: 0.4 });
  hud(t, y, st);
}

// ---------- HUD ----------
const rail = $('rail'), railMark = $('railMark');
const labelsEl = $('labels'), leaders = $('leaders');
let labelNodes = null;
function hud(t, y, st) {
  const total = Math.max(1, document.documentElement.scrollHeight - H);
  const g = clamp(y / total, 0, 1);
  railMark.style.top = (g * rail.offsetHeight) + 'px'; $('railPct').textContent = String(Math.round(g * 100)).padStart(3, '0');
  const cur = st.b >= 0 && st.tr > 0.5 ? st.b : st.a;
  $('secNo').textContent = String(cur + 1).padStart(2, '0'); $('secName').textContent = secEls[cur].dataset.name;
  const cam = scenes[sceneFor(ids[cur])]?.camera;
  if (cam) { $('rX').textContent = fmt(cam.position.x); $('rY').textContent = fmt(cam.position.y); $('rZ').textContent = fmt(cam.position.z); }
  $('rD').textContent = ids[cur] === 'hero' ? 'NB3 · 2.5D' : ids[cur] === 'making' ? 'Z-STACK' : ids[cur] === 'world' ? '360° EQR' : '3D';
  $('rF').textContent = String(Math.round(t * FPS)).padStart(6, '0');
  $('marquee').style.transform = `translateX(${-((t * 38 + y * 0.12) % ($('marquee').scrollWidth / 3))}px)`;
  const cr = $('cross'); cr.style.transform = `translate(${ptr.px[0]}px, ${ptr.px[1]}px)`; $('crossTxt').textContent = `X${String(Math.round(ptr.px[0])).padStart(4, '0')} Y${String(Math.round(ptr.px[1])).padStart(4, '0')}`;
  // hero copy: intro timeline by time, fades as the camera pushes in
  const hi = ids.indexOf('hero');
  heroTL.progress(clamp(t / heroTL.duration(), 0, 1));
  const hp = st.p(hi), fade = 1 - ss(0.12, 0.45, hp);
  document.querySelector('#hero .hero-foot').style.opacity = fade; document.querySelector('#hero .hero-kicker').style.opacity = fade;
  // section headlines and blocks: animate in while the section arrives
  for (const [i, id] of ids.entries()) {
    const en = clamp((y - (tops[i] - H * 0.75)) / (H * 0.9), 0, 1);
    splits.get(id)?.progress(en); blockTL.get(id)?.progress(clamp((en - 0.15) / 0.85, 0, 1));
  }
  const mi = ids.indexOf('making');
  if (mi >= 0) for (const el of document.querySelectorAll('#mkStats b')) decode(el, clamp((y - (tops[mi] - H * 0.3)) / (H * 0.6), 0, 1), Math.round(t * FPS));
  // making-of callouts
  const show = mi >= 0 ? (st.a === mi ? ss(0.16, 0.34, st.p(mi)) * (1 - st.tr) : 0) : 0;
  labelsEl.style.opacity = leaders.style.opacity = show;
  if (show > 0.01) callouts(); else if (labelNodes) leaders.innerHTML = '';
  // world compass
  const wi = ids.indexOf('world');
  const cv = wi >= 0 ? (st.a === wi ? 1 - st.tr : st.b === wi ? st.tr : 0) * ss(0.35, 0.55, st.enter(wi)) : 0;
  $('compass').style.opacity = cv;
  if (cv > 0.01) { const yaw = ((scenes.world.state.yaw % 360) + 360) % 360; $('compassStrip').style.transform = `translateX(${$('compass').offsetWidth / 2 - (yaw + 360) * 4}px)`; $('compassDeg').textContent = String(Math.round(yaw)).padStart(3, '0') + '°'; }
  if (comic) $('panelNo').textContent = String(comic.panel + 1).padStart(2, '0');
  // the hero's survey (named spots, live distances) while the room assembles
  const sv = st.a === hi ? hero.state.survey * (1 - st.tr) : 0;
  $('survey').style.opacity = sv;
  if (sv > 0.01) surveyTags();
  if (card && $('tiltTxt')) $('tiltTxt').textContent = `${fmt(card.tilt[0]).slice(0, 5)} / ${fmt(card.tilt[1]).slice(0, 5)}`;
}
let tagNodes = null;
function surveyTags() {
  const A = hero.surveyAt(W, H);
  if (!tagNodes) {
    tagNodes = A.map(a => { const d = document.createElement('div'); d.className = 'tg'; d.innerHTML = `<b>${a.name}</b><i></i>`; $('surveyTags').appendChild(d); return d; });
    $('surveyWorld').innerHTML = `${S.hero?.world || 'WORLD 01'}<br><span>${hero.points.toLocaleString('en')} POINTS · DEPTH NB3 · ${String(Math.round(now * FPS)).padStart(3, '0')}</span>`;
  }
  $('surveyWorld').querySelector('span').textContent = `${hero.points.toLocaleString('en')} POINTS · DEPTH NB3 · FRAME ${String(Math.round(now * FPS)).padStart(3, '0')}`;
  let svg = '';
  A.forEach((a, i) => {
    const el = tagNodes[i], left = a.x > W * 0.72, up = a.y > H * 0.2;
    const ex = a.x + (left ? -1 : 1) * 26, ey = a.y + (up ? -26 : 26), lx = ex + (left ? -1 : 1) * 16;
    el.querySelector('i').textContent = Number.isFinite(a.dist) ? `${a.dist.toFixed(2)} m` : '∞';
    el.style.left = left ? '' : (lx + 6) + 'px'; el.style.right = left ? (W - lx + 6) + 'px' : ''; el.style.top = (ey - 9) + 'px';
    svg += `<rect x="${(a.x - 4).toFixed(1)}" y="${(a.y - 4).toFixed(1)}" width="8" height="8"/><path d="M${a.x.toFixed(1)} ${(a.y + (up ? -4 : 4)).toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)} L${lx.toFixed(1)} ${ey.toFixed(1)}"/>`;
  });
  $('surveyLines').innerHTML = svg;
}
function callouts() {
  const A = making.anchors(W, H);
  if (!labelNodes) { labelNodes = A.map((G, i) => { const d = document.createElement('div'); d.className = 'lb'; d.innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b> ${G.name[0]}${G.n > 1 ? ' ×' + G.n : ''}<em>${G.name[1]}</em><small>${G.info}</small>`; labelsEl.appendChild(d); return d; }); }
  const narrow = W / H < 1, m = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--m')) || 20;
  const [fx] = making.center(W, H), half = Math.min(W * 0.3, H * 0.62);
  const colL = narrow ? m + 12 : fx - half, colR = narrow ? W - m - 12 : Math.min(W - m - 130, fx + half);
  const gap = narrow ? 30 : 46;
  const sides = [[], []];
  A.forEach((a, i) => sides[a.x < W / 2 ? 0 : 1].push({ a, i }));
  let svg = '';
  sides.forEach((list, s) => {
    list.sort((p, q) => p.a.y - q.a.y);
    let yPrev = H * (narrow ? 0.3 : 0.14) - gap;
    for (const it of list) { it.y = Math.max(it.a.y, yPrev + gap); yPrev = it.y; }
    // keep clear of the headline (left, below) and the stats (right, below)
    const over = yPrev - H * (narrow ? 0.72 : s ? 0.6 : 0.5); if (over > 0) for (const it of list) it.y -= over;
    for (const it of list) {
      const el = labelNodes[it.i], x = s ? colR : colL;
      el.className = 'lb' + (s ? ' r' : '');
      el.style.left = s ? '' : x + 'px'; el.style.right = s ? (W - x) + 'px' : ''; el.style.top = (it.y - 9) + 'px';
      const ex = s ? x - 14 : x + (el.offsetWidth || 120) + 14, kx = s ? x - (el.offsetWidth || 120) - 14 : ex;
      const lx = s ? kx : ex;
      svg += `<path d="M${it.a.x.toFixed(1)} ${it.a.y.toFixed(1)} L${(lx + (s ? -18 : 18)).toFixed(1)} ${it.y.toFixed(1)} L${lx.toFixed(1)} ${it.y.toFixed(1)}"/><circle cx="${it.a.x.toFixed(1)}" cy="${it.a.y.toFixed(1)}" r="3"/>`;
    }
  });
  leaders.innerHTML = svg;
}

// ---------- run ----------
$('loader').classList.add('done'); loadPct(100);
if (demo) $('loader').style.display = 'none';
window.__ready = true; window.__scenes = scenes;
let lenis = null;
if (demo) {
  // the scripted visit: [seconds, scroll position] keys, eased; plus the pointer's path and clicks
  const vh = H, key = [[0, 0]]; let T = 0;
  const at = (dt, y) => { T += dt; key.push([T, y]); };
  const marks = {};
  const DUR = { making: 2.3, profile: 1.7, card: 1.9, world: 2.5, comic: 2.8, stickers: 1.7, outro: 1.5 };
  at(4.4, 0); marks.heroEnd = T; at(1.9, tops[0] + hs[0] - vh);
  for (let i = 1; i < secEls.length; i++) { const id = ids[i]; at(0.8, tops[i]); marks[id] = T; at(DUR[id] || 1.8, tops[i] + hs[i] - vh); marks[id + 'End'] = T; }
  at(1.2, tops[secEls.length - 1] + hs[secEls.length - 1] - vh);
  window.__duration = T;
  const yAt = t => { for (let i = 1; i < key.length; i++) if (t <= key[i][0]) { const [t0, y0] = key[i - 1], [t1, y1] = key[i]; return y0 + (y1 - y0) * eio(clamp((t - t0) / (t1 - t0), 0, 1)); } return key[key.length - 1][1]; };
  const cursor = $('cursor');
  let last = -1;
  window.seek = f => {
    const t = f / FPS;
    if (f <= last) { lastY = yAt(t); }
    seeking = f !== last + 1;   // a jump in the recording (stills): no gliding from where it was
    const y = Math.round(yAt(t));
    window.scrollTo(0, y);
    // pointer: wanders over the hero, clicks her, then tilts the card, drags the world
    let px = W * 0.5, py = H * 0.45;
    // over the hero the pointer is a light: it sweeps the room (its shadows swing), then comes to click her
    if (t < marks.heroEnd) { px = W * (0.5 + 0.36 * Math.sin(t * 1.25 - 0.6)); py = H * (0.5 + 0.2 * Math.sin(t * 0.9 + 0.4)); if (t > 3.5) { const k = eio(clamp((t - 3.5) / 0.4, 0, 1)); px = px + (W * 0.5 - px) * k; py = py + (H * (W > H ? 0.36 : 0.34) - py) * k; } }
    else { px = W * (0.5 + 0.28 * Math.sin(t * 0.9)); py = H * (0.5 + 0.12 * Math.sin(t * 0.7)); }
    cardTiltDemo = null;
    if (marks.card && t > marks.card - 0.8 && t < marks.cardEnd + 0.4) { const k = (t - marks.card + 0.8) / (marks.cardEnd - marks.card + 1.2) * Math.PI * 2; px = W * (0.5 + 0.34 * Math.sin(k)); py = H * (0.5 + 0.22 * Math.sin(k * 2)); cardTiltDemo = [Math.sin(k) * 1.0, Math.sin(k * 2) * 0.8]; }
    if (marks.world && t > marks.world) worldDrag = -eio(clamp((t - marks.world - 0.6) / 1.6, 0, 1)) * 70;
    ptr.px = [px, py]; ptr.raw = [px / W * 2 - 1, py / H * 2 - 1];
    if (t >= 3.95 && react < 0) react = 3.95;
    if (f <= last) { ptr.s = [...ptr.raw]; }
    cursor.style.transform = `translate(${px}px, ${py}px) scale(${t > 3.9 && t < 4.1 ? 0.82 : 1})`; cursor.style.opacity = t < 3.45 ? 0 : 1;
    frame(t, 1 / FPS, y); last = f;
  };
  window.seek(0);
} else {
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
  const t0 = performance.now(); let prev = t0;
  // if frames stay slow after the intro (under ~35 fps for 2 s), the hero drops its marched shadows
  let slow = 0, low = false;
  const tick = ms => {
    lenis.raf(ms); const dt = Math.min(0.05, (ms - prev) / 1000); prev = ms;
    if (!low && ms - t0 > 3500) { slow = dt > 1 / 35 ? slow + dt : Math.max(0, slow - dt); if (slow > 2) { low = true; for (const h of Object.values(heroes)) h.lowPower(); } }
    frame((ms - t0) / 1000, dt || 1 / 60, lenis.scroll); requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

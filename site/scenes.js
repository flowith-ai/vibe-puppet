// The site's WebGL scenes. Each returns { scene, camera, update(t, p, ctx), ... } and is rendered by the composer.
// Pixi (the puppet, the holo card, the 360° world) renders off-screen into canvases that become Three textures,
// so every picture on the page goes through the same depth, transitions and finishing.
import { THREE, depthPlane, flatMaterial, textTexture, particles, loadTex, coverFrame } from './gl.js';
import { Application, Assets } from '../vendor/pixi.min.mjs';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { HoloCard } from '../holo/card.js';
import { World360, planetToInside } from '../world/view.js';
import { rimFilter } from '../film/fx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eio = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const eout = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const lerp = (a, b, k) => a + (b - a) * k;

async function pixiApp(w, h) {
  const app = new Application();
  await app.init({ width: w, height: h, backgroundAlpha: 0, antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: 1 });
  return app;
}
function canvasTex(canvas) { const t = new THREE.CanvasTexture(canvas); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t; }
// pixels of an image at a small size, for statistics and point sampling
async function pixels(src, w, h) {
  const img = src instanceof HTMLCanvasElement || src instanceof HTMLImageElement ? src : await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h); return g.getImageData(0, 0, w, h).data;
}

// ---------- the live puppet, rendered off-screen ----------
export class PuppetSource {
  static async create(url, S, texH = 1600) {
    const pup = await loadPuppet(url), c = pup.data.canvas, m = 0.08; // margin for swinging hair
    const k = texH / (c.h * (1 + 2 * m)), w = Math.round(c.w * (1 + 2 * m) * k), h = Math.round(c.h * (1 + 2 * m) * k);
    const app = await pixiApp(w, h);
    pup.scale.set(k); pup.position.set(c.w * m * k, c.h * m * k);
    if (S.rim) pup.filters = [rimFilter(S.rim)];
    app.stage.addChild(pup);
    const src = new PuppetSource(); Object.assign(src, { pup, app, k, m, w, h, c, tex: canvasTex(app.canvas), life: lifeTrack(3600, 4), look: [0, 0] });
    return src;
  }
  get aspect() { return this.w / this.h; }
  // t, dt, look target [-1..1, -1..1], extras: { react (s since click), smile, wink }
  render(t, dt, want, ex = {}) {
    this.look = this.look.map((v, i) => v + (want[i] - v) * Math.min(1, dt * 5));
    const P = lifeAt(t, this.life, { ...DEFAULT_PARAMS() });
    P.yaw += this.look[0] * 0.45; P.pitch += this.look[1] * 0.3; P.gazeX = this.look[0] * 0.9; P.gazeY = this.look[1] * 0.6;
    const since = ex.react ?? 99;
    if (since < 1.3) { P.wink = since < 0.5 ? 1 : 0; P.smile = since > 0.32 ? 1 : 0; P.brow = 0.4; }
    if (ex.smile) P.smile = Math.max(P.smile || 0, ex.smile);
    this.pup.time = t - dt; this.pup.pose(P, dt);
    this.app.render(); this.tex.needsUpdate = true;
  }
}

// ---------- hero: the 2.5D scene ----------
const PUP_FRAG = `precision highp float;
uniform sampler2D uMap; uniform float uOpacity; uniform float uReveal; uniform vec3 uScanColor; uniform float uTime; uniform float uBlur;
in vec2 vUv; out vec4 outColor;
void main() {
  vec4 c = texture(uMap, vUv, uBlur);   // the browser un-premultiplies the Pixi canvas on upload
  float y = vUv.y;
  float shown = smoothstep(uReveal + 0.004, uReveal - 0.004, y);
  float edge = smoothstep(0.005, 0.0, abs(y - uReveal)) * step(0.001, uReveal) * step(uReveal, 0.999);
  float holo = (1.0 - shown) * c.a * (0.10 + 0.08 * step(0.5, fract(y * 220.0))) ;
  vec3 col = c.rgb * shown + uScanColor * (holo + edge * 1.6 * c.a);
  float a = c.a * shown + (holo + edge * c.a) * 0.9;
  outColor = vec4(col, a * uOpacity);
}`;
const PUP_VERT = `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export async function buildHero(S, base, src, mode) {
  const H = S.hero || {}, M = H[mode] || {};
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
  const DF = 26, DN = 5, Dof = d => lerp(DF, DN, d);
  const planes = [];
  let frameAspect;
  if (mode === 'wide') {
    const [map, dep] = await Promise.all([loadTex(`${base}/${M.plate || S.scene.wide}`), loadTex(`${base}/${M.depth || S.scene.wideDepth}`)]);
    frameAspect = map.image.width / map.image.height;
    const basePl = depthPlane(map, dep, { near: DN, far: DF, order: 0 });
    scene.add(basePl); planes.push(basePl);
    for (const sl of M.slices || []) {
      const m = depthPlane(map, dep, { near: DN, far: DF, slice: [sl.from, sl.to], edge: sl.edge, order: sl.after === 'puppet' ? 40 : 20 });
      scene.add(m); planes.push(m);
    }
  } else {
    // portrait: the painted layers (far / room / near), each a relief clamped to the depths it really shows
    const dep = await loadTex(`${base}/${S.scene.depth}`);
    const layers = S.scene.layers;
    const maps = await Promise.all(layers.map(L => loadTex(`${base}/scene/${L.src}`)));
    frameAspect = maps[0].image.width / maps[0].image.height;
    const sw = 96, sh = Math.round(96 / frameAspect);
    const dpx = await pixels(`${base}/${S.scene.depth}`, sw, sh);
    const apx = await Promise.all(layers.map(L => pixels(`${base}/scene/${L.src}`, sw, sh)));
    layers.forEach((L, i) => {
      const vals = [];
      for (let p = 0; p < sw * sh; p++) {
        if (apx[i][p * 4 + 3] < 128) continue;
        if (apx.slice(i + 1).some(a => a[p * 4 + 3] >= 128)) continue; // covered by a nearer layer
        vals.push(dpx[p * 4] / 255);
      }
      vals.sort((a, b) => a - b);
      const q = f => vals.length ? vals[Math.floor(f * (vals.length - 1))] : L.depth;
      // the nearest layer stays flat (relief there only stretches its cut-out edges toward the lens)
      const cl = i === layers.length - 1 && layers.length > 1 ? [q(0.5), q(0.5)] : [q(0.06), q(0.94)];
      const order = i === 0 ? 0 : i === layers.length - 1 ? 40 : 20;
      const m = depthPlane(maps[i], dep, { near: DN, far: DF, clamp: cl, order });
      scene.add(m); planes.push(m);
    });
  }
  // title letters, each its own plane between the far planes and the nearer ones
  const T = M.title || {}, word = H.title || S.name;
  const font = (H.titleFont || '900 {px}px Unbounded');
  await document.fonts.load(font.replace('{px}', 260), word);
  const letters = [...word].map(ch => ({ ch, ...textTexture(ch === ' ' ? '·' : ch, { font: font.replace('{px}', 260), color: H.titleColor || '#f4f1ea', pad: 0.05 }) }));
  const ctx2 = document.createElement('canvas').getContext('2d'); ctx2.font = font.replace('{px}', 260); if (H.titleSpacing) ctx2.letterSpacing = H.titleSpacing + 'px';
  const total = ctx2.measureText(word).width;
  let acc = 0;
  for (const L of letters) {
    const adv = ctx2.measureText(L.ch).width;
    L.cx = (acc + adv / 2) / total; acc += adv + (H.titleSpacing || 0);
    const mat = flatMaterial(L.tex); L.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); L.mesh.renderOrder = 10; L.mesh.frustumCulled = false;
    scene.add(L.mesh);
  }
  // the puppet
  const pmat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PUP_VERT, fragmentShader: PUP_FRAG, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uMap: { value: src.tex }, uOpacity: { value: 1 }, uReveal: { value: 1 }, uScanColor: { value: new THREE.Color(S.theme?.cyan || '#9fdcff') }, uTime: { value: 0 }, uBlur: { value: 0 } } });
  const pmesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pmat); pmesh.renderOrder = 30; pmesh.frustumCulled = false; scene.add(pmesh);
  // particles: behind her and in front of her
  const PS = H.particles || {};
  const back = particles({ count: PS.count || 260, box: [26, 34, 18], vel: PS.vel || [0.05, 0.22, 0], size: PS.size || 30, colors: PS.colors, kind: PS.kind || 'sparkle', seed: 3 });
  back.position.set(0, 0, -11); back.renderOrder = 25; scene.add(back);
  const front = particles({ count: Math.round((PS.count || 260) * 0.35), box: [12, 16, 6], vel: PS.vel || [0.05, 0.22, 0], size: (PS.size || 30) * 1.2, colors: PS.colors, kind: PS.kind || 'sparkle', seed: 7 });
  front.position.set(0, 0, -3.2); front.renderOrder = 45; scene.add(front);

  const P = M.puppet || { x: 0.5, top: 0.17, height: 0.9, depth: 0.72 };
  const Dp = Dof(P.depth ?? 0.72), Dt = Dof(T.depth ?? 0.1);
  let F = null;
  function layout(W, Hh) {
    camera.aspect = W / Hh; camera.updateProjectionMatrix();
    F = coverFrame(camera, frameAspect, M.focusY ?? 0.5);
    for (const m of planes) { m.material.uniforms.uFrame.value.set(F.fw, F.fh); m.material.uniforms.uOffset.value.set(0, F.oy); }
    // puppet: its canvas (with margin) placed by the top of the drawing and its height, in frame fractions
    const fullH = P.height * F.fh, fullW = fullH * (src.c.w / src.c.h);
    const cx = (P.x - 0.5) * F.fw, top = (0.5 - P.top) * F.fh + F.oy;
    pmesh.userData.rest = { x: cx * Dp, y: (top - fullH / 2) * Dp, w: fullW * (1 + 2 * src.m) * Dp, h: fullH * (1 + 2 * src.m) * Dp };
    pmesh.scale.set(pmesh.userData.rest.w, pmesh.userData.rest.h, 1); pmesh.position.set(pmesh.userData.rest.x, pmesh.userData.rest.y, -Dp);
    // title: total width T.width of the frame, centred on T.y
    const tw = (T.width ?? 0.86) * F.fw;
    for (const L of letters) {
      const h = tw * (L.h / total), w = h * L.aspect;
      L.rest = { x: ((T.x ?? 0.5) - 0.5) * F.fw + (L.cx - 0.5) * tw, y: (0.5 - (T.y ?? 0.2)) * F.fh + F.oy, w, h };
    }
  }
  const S0 = { reveal: 0 };
  function update(t, p, c) {
    // intro (seconds since the page opened) and scroll (p: 0 at rest … 1 pushed in)
    const it = c.intro ?? 99;
    const bright = lerp(0.18, 1, ss(0.1, 1.3, it)) * (c.outro ? lerp(1, 0.55, c.outro) : 1);
    const scan = it < 2.2 ? lerp(1.05, -0.05, ss(0.15, 1.9, it)) : -1;
    const dolly = eio(clamp(p, 0, 1)) * (Dp - 4.2);
    const [px, py] = c.pointer;
    const idle = [Math.sin(t * 0.31) * 0.06, Math.sin(t * 0.23 + 1) * 0.04];
    const ok = c.outro ? eio(c.outro) : 0;
    camera.position.set(px * 0.32 + idle[0], -py * 0.22 + idle[1], -dolly + ok * 1.2);
    camera.lookAt(0, 0, -Dp);
    const focus = Dp - dolly + ok * 1.2;
    for (const m of planes) {
      const u = m.material.uniforms;
      u.uFocus.value = focus; u.uDof.value = Math.min(1.9, 0.35 + p * 1.6) + ok * 3.2; u.uBright.value = bright * (1 - ok * 0.35); u.uScan.value = scan; u.uNearFade.value = 2.2;
      u.uSat.value = c.outro ? lerp(1, 0.7, c.outro) : 1;
    }
    // puppet
    const r = pmesh.userData.rest;
    S0.reveal = ss(0.55, 1.6, it);
    pmat.uniforms.uReveal.value = S0.reveal; pmat.uniforms.uBlur.value = 0;
    pmat.uniforms.uOpacity.value = 1;
    pmesh.position.set(r.x + (mode === 'wide' ? ok * F.fw * 0.2 * Dp : 0), r.y - (mode === 'wide' ? 0 : ok * F.fh * 0.08 * Dp), -Dp);
    // title: letters rise in, then drift apart and away as the camera pushes in
    letters.forEach((L, i) => {
      const k = eout((it - 0.75 - i * 0.09) / 0.7), out = ss(0.05, 0.75, p);
      const spread = 1 + out * 0.6, D = Dt;
      L.mesh.position.set((L.rest.x * spread) * D, (L.rest.y - (1 - k) * L.rest.h * 0.6 + out * L.rest.h * (0.25 + 0.12 * i)) * D, -D + out * (i - (letters.length - 1) / 2) * 0.8);
      L.mesh.scale.set(L.rest.w * D, L.rest.h * D, 1);
      L.mesh.material.uniforms.uOpacity.value = clamp(k, 0, 1) * (1 - out * 0.9) * (1 - ok * 0.75);
      L.mesh.material.uniforms.uBlur.value = (1 - k) * 4 + out * 3;
    });
    for (const pts of [back, front]) { pts.material.uniforms.uTime.value = t; pts.material.uniforms.uScale.value = c.Hpx / 1080 * 1.1; pts.material.uniforms.uOpacity.value = ss(0.3, 1.5, it); }
  }
  return { scene, camera, layout, update, mode, Dp, planes, pmesh, letters, get frame() { return F; } };
}

// ---------- how she's made: the parts in a 3D stack ----------
const NAMES = { back_hair: ['BACK HAIR', '后发'], body: ['BODY', '身体'], face: ['FACE', '脸'], eyeWhite: ['EYE WHITE', '眼白'], iris: ['IRIS', '虹膜'], lash: ['LASHES', '睫毛'], brow: ['BROWS', '眉毛'], mouth: ['MOUTH', '嘴'], front_hair: ['FRONT HAIR', '前发'] };
export async function buildMaking(S, base, puppetUrl) {
  const data = await (await fetch(`${puppetUrl}/puppet.json`)).json();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const cw = data.canvas.w, ch = data.canvas.h, U = 1 / 1000;
  const parts = data.parts.filter(p => !['eyesClosed', 'eyesHappy'].includes(p.role) && !(p.viseme && p.viseme !== 'X'));
  const zs = [...new Set(parts.map(p => p.z))].sort((a, b) => a - b);
  const group = new THREE.Group(); scene.add(group);
  const items = [];
  await Promise.all(parts.map(async p => {
    const tex = await loadTex(`${puppetUrl}/${p.src}`);
    const seg = p.role === 'hair' ? [11, 15] : p.role === 'body' || p.role === 'face' ? [7, 7] : [1, 1];
    const geo = new THREE.PlaneGeometry(p.w * U, p.h * U, ...seg);
    const mat = flatMaterial(tex);
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: S.theme?.cyan || '#9fdcff', transparent: true, opacity: 0, depthTest: false }));
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(p.w * U, p.h * U)), new THREE.LineBasicMaterial({ color: '#f4f1ea', transparent: true, opacity: 0, depthTest: false }));
    const g = new THREE.Group(); g.add(mesh, wire, frame);
    g.position.set((p.x + p.w / 2 - cw / 2) * U, -(p.y + p.h / 2 - ch / 2) * U, 0);
    group.add(g);
    items.push({ p, g, mesh, wire, frame, rank: zs.indexOf(p.z) });
  }));
  items.sort((a, b) => a.p.z - b.p.z || a.p.x - b.p.x);
  items.forEach((it, i) => { it.mesh.renderOrder = it.wire.renderOrder = it.frame.renderOrder = i; });
  // a scanning slab that travels through the stack
  const slab = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(cw * U * 1.08, ch * U * 1.04)), new THREE.LineBasicMaterial({ color: S.theme?.gold || '#f2d08a', transparent: true, opacity: 0, depthTest: false }));
  slab.renderOrder = 200; group.add(slab);
  const dust = particles({ count: 160, box: [8, 8, 8], vel: [0, 0.05, 0], size: 14, colors: ['#9fdcff', '#f4f1ea'], kind: 'dust', seed: 21 });
  dust.position.z = 0; dust.renderOrder = 300; scene.add(dust);
  // the labels: one per kind of part (a left/right pair shares one)
  const groups = [];
  for (const it of items) {
    const key = it.p.role === 'hair' ? it.p.id : it.p.role;
    if (!NAMES[key] || groups.some(g => g.key === key)) continue;
    const n = items.filter(o => (o.p.role === 'hair' ? o.p.id : o.p.role) === key).length;
    const meshInfo = it.p.role === 'hair' ? `MESH 12×16 · SPRING K${it.p.physics?.stiffness ?? ''}` : ['eyeWhite', 'iris', 'lash'].includes(it.p.role) ? 'RIGID · MASKED' : it.p.role === 'mouth' ? 'LIP-SYNC · CONTINUOUS' : 'MESH 8×8';
    groups.push({ key, it, n, name: NAMES[key], info: `${it.p.w}×${it.p.h}PX · ${meshInfo}` });
  }
  const verts = items.reduce((s, it) => s + (it.p.role === 'hair' ? 12 * 16 : ['body', 'face'].includes(it.p.role) ? 64 : 4), 0);
  const stats = { layers: data.parts.length, parts: items.length, verts, springs: data.parts.filter(p => p.physics).length };
  let fit = 5;
  function layout(W, H) {
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const th = Math.tan(THREE.MathUtils.degToRad(15));
    const needH = ch * U * 1.12, needW = cw * U * (camera.aspect > 1 ? 1.9 : 1.08);
    fit = Math.max(needH / (2 * th), needW / (2 * th * camera.aspect));
  }
  function update(t, p, c) {
    const e = eio(ss(0.02, 0.42, p)), swing = eio(ss(0.5, 1, p));
    const [px, py] = c.pointer;
    group.rotation.set(0.14 * e - py * 0.06, -0.72 * e + 0.95 * swing * e - px * 0.12 + Math.sin(t * 0.4) * 0.03, 0);
    const spread = 0.26 * e;
    for (const it of items) {
      it.g.position.z = (it.rank - (zs.length - 1) / 2) * spread;
      it.wire.material.opacity = 0.42 * e; it.frame.material.opacity = 0.35 * e;
    }
    // the slab passes through the stack; the part it crosses lights up
    const sz = lerp(((zs.length - 1) / 2 + 0.6) * 0.3, -((zs.length - 1) / 2 + 0.6) * 0.3, ss(0.42, 0.98, p));
    slab.position.z = sz; slab.material.opacity = ss(0.4, 0.5, p) * (1 - ss(0.95, 1, p)) * 0.9;
    for (const it of items) { const hit = Math.exp(-Math.pow((it.g.position.z - sz) / 0.12, 2)) * slab.material.opacity; it.mesh.material.uniforms.uTint.value.setRGB(1 + hit * 0.5, 1 + hit * 0.6, 1 + hit * 0.8); it.wire.material.opacity = Math.max(it.wire.material.opacity, hit); }
    camera.position.set(0, 0.04, fit * (1 + 0.12 * e));
    if (camera.aspect > 1) camera.position.x = 0;
    camera.lookAt(0, 0, 0);
    dust.material.uniforms.uTime.value = t; dust.material.uniforms.uScale.value = c.Hpx / 1080; dust.material.uniforms.uOpacity.value = 0.7;
  }
  // screen positions of the label anchors (for the DOM callouts)
  const v = new THREE.Vector3();
  function center(W, H) { v.set(0, 0, 0); group.localToWorld(v); v.project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }
  function anchors(W, H) {
    scene.updateMatrixWorld();
    return groups.map(G => { v.set(0, 0, 0); G.it.mesh.localToWorld(v); v.project(camera); return { ...G, x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H }; });
  }
  return { scene, camera, layout, update, anchors, center, stats, clear: 0x05060d };
}

// ---------- profile: her picture as a cloud of points that assembles ----------
const PC_VERT = `
uniform float uK; uniform float uTime; uniform float uSize; uniform float uWave;
in vec3 aStart; in vec3 aCol; in float aDelay;
out vec3 vCol; out float vA;
void main() {
  float k = clamp((uK - aDelay * 0.45) / 0.55, 0.0, 1.0);
  k = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0;
  vec3 p = mix(aStart, position, k);
  p.z += sin(p.y * 6.0 - uTime * 1.6) * 0.025 * uWave + sin(p.x * 9.0 + uTime) * 0.01 * uWave;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize / -mv.z * (0.75 + 0.5 * k);
  vCol = aCol; vA = 0.35 + 0.65 * k;
}`;
const PC_FRAG = `precision highp float; in vec3 vCol; in float vA; out vec4 outColor;
void main() { vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(q)); outColor = vec4(min(vec3(1.0), vCol * 1.25), a * vA); }`;
export function buildProfile(S, src) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const sw = 240, sh = Math.round(240 / src.aspect);
  const c2 = document.createElement('canvas'); c2.width = sw; c2.height = sh;
  const g = c2.getContext('2d', { willReadFrequently: true }); g.drawImage(src.app.canvas, 0, 0, sw, sh);
  const px = g.getImageData(0, 0, sw, sh).data;
  const pos = [], start = [], col = [], del = [];
  let s = 99; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const Wu = 1.664 * (1 + 2 * src.m), Hu = Wu / src.aspect;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = (y * sw + x) * 4; if (px[i + 3] < 140) continue;
    const a = px[i + 3] / 255, R = px[i] / 255 / a, G = px[i + 1] / 255 / a, B = px[i + 2] / 255 / a;
    const l = 0.3 * R + 0.59 * G + 0.11 * B;
    pos.push((x / sw - 0.5) * Wu, (0.5 - y / sh) * Hu, (l - 0.5) * 0.18 + (r() - 0.5) * 0.03);
    const th = r() * 6.283, ph = Math.acos(2 * r() - 1), rad = 2.5 + r() * 4;
    start.push(Math.sin(ph) * Math.cos(th) * rad, Math.cos(ph) * rad * 0.8, Math.sin(ph) * Math.sin(th) * rad - 1);
    col.push(Math.min(1, R * 1.05), Math.min(1, G * 1.05), Math.min(1, B * 1.1));
    del.push(clamp(y / sh * 0.8 + r() * 0.2, 0, 1));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aStart', new THREE.Float32BufferAttribute(start, 3));
  geo.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('aDelay', new THREE.Float32BufferAttribute(del, 1));
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PC_VERT, fragmentShader: PC_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uSize: { value: 8 }, uWave: { value: 0 } } });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  const fig = new THREE.Group(); fig.add(pts); scene.add(fig);
  // a receding floor grid and two rings: the "observatory" she stands in
  const grid = new THREE.GridHelper(24, 48, 0x9fdcff, 0x9fdcff); grid.material.transparent = true; grid.material.opacity = 0.12; grid.position.y = -Hu * 0.42; scene.add(grid);
  const ring = (rad, op) => { const pts2 = []; for (let i = 0; i <= 256; i++) { const a = i / 256 * 6.283; pts2.push(new THREE.Vector3(Math.cos(a) * rad, 0, Math.sin(a) * rad)); } const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts2), new THREE.LineBasicMaterial({ color: S.theme?.gold || '#f2d08a', transparent: true, opacity: op })); l.position.y = -Hu * 0.42 + 0.001; scene.add(l); return l; };
  const rings = [ring(1.2, 0.5), ring(1.6, 0.25)];
  const count = pos.length / 3;
  let fit = 5, shiftX = 0, shiftY = 0;
  function layout(W, H) {
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const th = Math.tan(THREE.MathUtils.degToRad(15));
    fit = Math.max(Hu * 0.9 / (2 * th), Wu * (camera.aspect > 1 ? 2.2 : 1.05) / (2 * th * camera.aspect));
    shiftX = camera.aspect > 1 ? -Wu * 0.42 : 0; shiftY = camera.aspect > 1 ? 0 : Hu * 0.12;
    mat.uniforms.uSize.value = 3.0 * H / 1080 * fit * (220 / sw) * (camera.aspect > 1 ? 1 : 1.1);
  }
  function update(t, p, c) {
    const k = ss(0.0, 0.55, c.enter ?? p);
    mat.uniforms.uK.value = k; mat.uniforms.uTime.value = t; mat.uniforms.uWave.value = ss(0.5, 1, k) * (0.6 + 0.4 * Math.sin(t * 0.7));
    fig.position.x = shiftX; fig.position.y = shiftY; fig.rotation.y = (p - 0.5) * 0.5 - c.pointer[0] * 0.15;
    rings.forEach((l, i) => { l.position.x = shiftX; l.rotation.y = t * (i ? -0.12 : 0.18); });
    grid.position.x = shiftX;
    camera.position.set(c.pointer[0] * 0.2, 0.25 - c.pointer[1] * 0.12, fit);
    camera.lookAt(0, 0, 0);
  }
  return { scene, camera, layout, update, count, clear: 0x05060d };
}

// ---------- the holo card ----------
export async function buildCard(S, base) {
  const J = await (await fetch(`${base}/${S.card}`)).json();
  const art = await Promise.all((J.art || []).map(async L => ({ texture: await Assets.load(`${base}/${L.src}`), depth: L.depth, scale: L.scale })));
  const pup = await loadPuppet(`${base}/${J.puppet}`);
  const CW = 1000, CH = 1320;
  const app = await pixiApp(CW, CH);
  const card = new HoloCard(app.renderer, { ...J, art, puppet: pup });
  card.position.set(CW / 2, CH / 2); app.stage.addChild(card);
  const tex = canvasTex(app.canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const mat = flatMaterial(tex);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(CW / CH * 2, 2), mat); plane.renderOrder = 10; scene.add(plane);
  const halo = particles({ count: 220, box: [7, 9, 6], vel: [0, 0.12, 0], size: 22, colors: ['#ffffff', S.theme?.gold || '#f2d08a', S.theme?.cyan || '#9fdcff', '#ffb3d9'], kind: 'sparkle', seed: 33 });
  halo.position.z = 0; halo.renderOrder = 20; scene.add(halo);
  const back = particles({ count: 200, box: [16, 20, 10], vel: [0, 0.08, 0], size: 18, colors: ['#9fdcff', '#f4f1ea'], kind: 'dust', seed: 34 });
  back.position.z = -6; back.renderOrder = 1; scene.add(back);
  // two orbit rings with ticks behind the card
  const rings = [];
  for (const [rad, ticks, col, op] of [[1.55, 72, S.theme?.gold || '#f2d08a', 0.55], [1.85, 120, '#f4f1ea', 0.22]]) {
    const v = [];
    for (let i = 0; i < 256; i++) { const a0 = i / 256 * 6.283, a1 = (i + 1) / 256 * 6.283; v.push(Math.cos(a0) * rad, Math.sin(a0) * rad, 0, Math.cos(a1) * rad, Math.sin(a1) * rad, 0); }
    for (let i = 0; i < ticks; i++) { const a = i / ticks * 6.283, l = i % 6 === 0 ? 0.09 : 0.04; v.push(Math.cos(a) * rad, Math.sin(a) * rad, 0, Math.cos(a) * (rad + l), Math.sin(a) * (rad + l), 0); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false })); l.renderOrder = 5; scene.add(l); rings.push(l);
  }
  let fit = 5;
  const tilt = [0, 0];
  function layout(W, H) {
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const th = Math.tan(THREE.MathUtils.degToRad(15));
    fit = Math.max(2.0 / 0.7 / (2 * th), (CW / CH * 2) / 0.8 / (2 * th * camera.aspect));
  }
  function update(t, p, c, dt) {
    const want = c.cardTilt || [c.pointer[0] * 0.95, c.pointer[1] * 0.9];
    for (let i = 0; i < 2; i++) tilt[i] += (want[i] - tilt[i]) * Math.min(1, (dt || 1 / 30) * 6);
    card.update(t, tilt, null, dt || 1 / 30); app.render(); tex.needsUpdate = true;
    const k = eout(ss(0, 0.32, c.enter ?? p));
    plane.position.set(0, lerp(-1.4, 0, k) + Math.sin(t * 0.9) * 0.03, 0); plane.rotation.z = lerp(-0.18, 0, k);
    mat.uniforms.uOpacity.value = ss(0, 0.2, c.enter ?? p);
    rings.forEach((l, i) => { l.rotation.set(1.15 + tilt[1] * 0.12, tilt[0] * 0.2, t * (i ? -0.08 : 0.12)); l.position.y = -0.1; l.material.opacity = (i ? 0.22 : 0.55) * k; });
    for (const pts of [halo, back]) { pts.material.uniforms.uTime.value = t; pts.material.uniforms.uScale.value = c.Hpx / 1080; pts.material.uniforms.uOpacity.value = k; }
    camera.position.set(c.pointer[0] * 0.25, -c.pointer[1] * 0.18, fit); camera.lookAt(0, 0, 0);
  }
  return { scene, camera, layout, update, tilt, clear: 0x05060d, json: J };
}

// ---------- her 360° world ----------
export async function buildWorld(S, base, W0, H0) {
  const tex0 = await Assets.load(`${base}/${S.world}`);
  let app = await pixiApp(W0, H0);
  const pano = new World360(tex0, W0, H0, { pole: 0.06 }); app.stage.addChild(pano);
  const tex = canvasTex(app.canvas); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flatMaterial(tex, { premul: false })); scene.add(plane);
  const state = { yaw: S.worldYaw ?? -40 };
  function layout(W, H) { app.renderer.resize(W, H); pano.resize(W, H); }
  function update(t, p, c) {
    const k = eio(ss(0.3, 0.72, c.enter ?? p));
    const v = planetToInside(k, { yaw0: (S.worldYaw ?? -40) - 60, spin: 60, fovIn: 84, fovPlanet: 122, pitchIn: 2 });
    const drag = c.worldDrag || 0;
    state.yaw = v.yaw + drag + ss(0.5, 1, p) * 70 + Math.sin(t * 0.2) * 2;
    state.pitch = v.pitch + (k > 0.99 ? -c.pointer[1] * 6 : 0);
    pano.view({ yaw: state.yaw, pitch: state.pitch, fov: v.fov, d: v.d });
    app.render(); tex.needsUpdate = true;
  }
  return { scene, camera, layout, update, state, clear: 0x05060d };
}

// ---------- the comic page in depth: panels float apart, the camera reads them in order ----------
const HT_FRAG = `precision highp float; uniform float uTime; uniform vec3 uInk; uniform vec3 uDot; uniform vec2 uRes; in vec2 vUv; out vec4 outColor;
void main() {
  vec2 p = vUv * uRes / 14.0; mat2 r = mat2(0.7071, -0.7071, 0.7071, 0.7071); vec2 q = r * p;
  vec2 cell = fract(q) - 0.5;
  float shade = 0.5 + 0.5 * sin(vUv.x * 3.0 + uTime * 0.2) * sin(vUv.y * 2.0 - uTime * 0.15);
  float rad = 0.12 + 0.28 * shade * (1.0 - vUv.y * 0.6);
  float d = smoothstep(rad + 0.04, rad - 0.04, length(cell));
  outColor = vec4(mix(uInk, uDot, d * 0.55), 1.0);
}`;
export async function buildComic(S, base) {
  const geo = await (await fetch(`${base}/${S.comicData}`)).json();
  const tex = await loadTex(`${base}/${S.comic}`);
  const [PW, PH] = geo.size, U = 1 / 1000;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.999, 1.0); }`, fragmentShader: HT_FRAG, depthTest: false, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uInk: { value: new THREE.Color('#05060d') }, uDot: { value: new THREE.Color(S.theme?.cyan || '#9fdcff').multiplyScalar(0.35) }, uRes: { value: new THREE.Vector2(1, 1) } } }));
  bg.renderOrder = -10; bg.frustumCulled = false; scene.add(bg);
  const page = new THREE.Group(); scene.add(page);
  const sub = (x, y, w, h, z, order, tint = 1) => {
    const g = new THREE.PlaneGeometry(w * U, h * U); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / PW, 1 - (y + (1 - uv.getY(i)) * h) / PH);
    const m = new THREE.Mesh(g, flatMaterial(tex)); m.material.uniforms.uTint.value.setScalar(tint);
    m.position.set((x + w / 2 - PW / 2) * U, -(y + h / 2 - PH / 2) * U, z); m.renderOrder = order; m.frustumCulled = false; page.add(m); return m;
  };
  const paper = sub(0, 0, PW, PH, 0, 0, 0.42);
  const panels = geo.panels.map((P, i) => ({ P, m: sub(P.x, P.y, P.w, P.h, 0, 10 + i), bubbles: P.bubbles.map((B, j) => sub(B.x - 6, B.y - 6, B.w + 12, B.h + 12, 0, 30 + i * 4 + j)) }));
  // ink frame lines around each panel (they float with it)
  for (const it of panels) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(it.P.w * U, it.P.h * U)), new THREE.LineBasicMaterial({ color: S.theme?.gold || '#f2d08a', transparent: true, opacity: 0, depthTest: false })); e.renderOrder = 25; it.m.add(e); it.edge = e; }
  let fitPage = 5;
  function layout(W, H) {
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const th = Math.tan(THREE.MathUtils.degToRad(15));
    fitPage = Math.max(PH * U * 1.15 / (2 * th), PW * U * 1.15 / (2 * th * camera.aspect));
    bg.material.uniforms.uRes.value.set(W, H);
  }
  const views = () => {
    const th = Math.tan(THREE.MathUtils.degToRad(15));
    return panels.map(({ P }) => ({ x: (P.x + P.w / 2 - PW / 2) * U, y: -(P.y + P.h / 2 - PH / 2) * U, d: Math.max(P.h * U * 1.25 / (2 * th), P.w * U * 1.12 / (2 * th * camera.aspect)) }));
  };
  let current = 0;
  function update(t, p, c) {
    const e = eio(ss(0.0, 0.14, p)) * (1 - eio(ss(0.9, 1, p)) * 0.6);
    paper.position.z = -0.45 * e;
    panels.forEach((it, i) => { it.m.position.z = (0.05 + 0.1 * ((i * 37) % 3)) * e; it.edge.material.opacity = 0.8 * e; it.bubbles.forEach(b => { b.position.z = it.m.position.z + 0.22 * e; }); });
    const V = views(), n = V.length;
    // the reading path: overview → each panel → overview
    const over = { x: 0, y: 0, d: fitPage * 1.05 };
    const seg = clamp((p - 0.14) / 0.76, 0, 1) * n;   // 0..n across the panels
    let a, b, k;
    if (p < 0.14) { a = over; b = V[0]; k = eio(ss(0.04, 0.14, p)); current = 0; }
    else if (p > 0.9) { a = V[n - 1]; b = over; k = eio(ss(0.9, 1, p)); current = n - 1; }
    else { const i = Math.min(n - 1, Math.floor(seg)), f = seg - i; current = i; const hold = ss(0.55, 1, f); a = V[i]; b = V[Math.min(n - 1, i + 1)]; k = i === n - 1 ? 0 : eio(hold); }
    const x = lerp(a.x, b.x, k), y = lerp(a.y, b.y, k), d = lerp(a.d, b.d, k) * (1 + Math.sin(k * Math.PI) * 0.18);
    page.rotation.set(-0.12 * e + c.pointer[1] * 0.05, 0.22 * e * Math.cos(p * 3) + c.pointer[0] * 0.08, 0);
    camera.position.set(x + c.pointer[0] * 0.05, y - c.pointer[1] * 0.04, d); camera.lookAt(x, y, 0);
    bg.material.uniforms.uTime.value = t;
  }
  return { scene, camera, layout, update, get panel() { return current; }, count: geo.panels.length, clear: 0x05060d };
}

// ---------- the sticker pack, floating at many depths ----------
async function decodeFrames(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  if (!('ImageDecoder' in window)) { const img = await createImageBitmap(new Blob([buf])); return { frames: [img], delays: [100] }; }
  const dec = new ImageDecoder({ data: buf, type: url.endsWith('.gif') ? 'image/gif' : 'image/webp' });
  await dec.tracks.ready; const n = dec.tracks.selectedTrack.frameCount;
  const frames = [], delays = [];
  for (let i = 0; i < n; i++) { const { image } = await dec.decode({ frameIndex: i }); frames.push(await createImageBitmap(image)); delays.push((image.duration || 100000) / 1000); image.close(); }
  return { frames, delays };
}
export async function buildStickers(S, base) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  const list = S.stickers;
  const items = await Promise.all(list.map(async (f, i) => {
    const { frames, delays } = await decodeFrames(`${base}/${f}`);
    const c = document.createElement('canvas'); c.width = frames[0].width; c.height = frames[0].height;
    const tex = canvasTex(c); const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flatMaterial(tex)); mesh.frustumCulled = false;
    const name = f.split('/').pop().replace(/\.\w+$/, '').toUpperCase();
    const lab = textTexture(`${String(i + 1).padStart(2, '0')}  ${name}`, { font: '400 64px "JetBrains Mono"', color: '#f4f1ea', pad: 0.2, letterSpacing: 10 });
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(lab.aspect * 0.12, 0.12), flatMaterial(lab.tex)); lm.position.set(0, -0.6, 0); mesh.add(lm);
    const fr = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.08, 1.08)), new THREE.LineBasicMaterial({ color: '#f4f1ea', transparent: true, opacity: 0.25, depthTest: false })); mesh.add(fr);
    const total = delays.reduce((a, b) => a + b, 0);
    return { c, g: c.getContext('2d'), tex, mesh, frames, delays, total, name, last: -1 };
  }));
  // a wall of stickers in depth (2 × 4 on a phone, 4 × 2 on a wide screen); each floats at its own depth
  items.forEach((it, i) => { it.mesh.renderOrder = 100 + i; scene.add(it.mesh); });
  const dust = particles({ count: 260, box: [10, 12, 14], vel: [0, 0.1, 0], size: 16, colors: ['#f2d08a', '#9fdcff', '#ffffff'], kind: 'sparkle', seed: 55 });
  dust.position.z = -4; dust.renderOrder = 200; scene.add(dust);
  let fit = 6, cols = 4;
  function layout(W, H) {
    camera.aspect = W / H; camera.updateProjectionMatrix();
    cols = camera.aspect > 1 ? 4 : 2; const rows = Math.ceil(items.length / cols), gap = 1.22;
    items.forEach((it, i) => { const cx = i % cols, cy = Math.floor(i / cols); it.home = new THREE.Vector3((cx - (cols - 1) / 2) * gap, ((rows - 1) / 2 - cy) * gap, ((i * 53) % 5 - 2) * 0.28); });
    const th = Math.tan(THREE.MathUtils.degToRad(16));
    fit = Math.max(rows * gap * 1.12 / (2 * th), cols * gap * (camera.aspect > 1 ? 1.75 : 1.1) / (2 * th * camera.aspect));
    shift = camera.aspect > 1 ? cols * gap * 0.22 : 0;
  }
  let shift = 0;
  function update(t, p, c) {
    const k = eout(ss(0, 0.45, c.enter ?? p));
    for (const [i, it] of items.entries()) {
      // the frame of the animation for this moment (deterministic)
      let ms = ((t * 1000 + i * 137) % it.total), f = 0; while (ms > it.delays[f] && f < it.frames.length - 1) { ms -= it.delays[f]; f++; }
      if (f !== it.last) { it.g.clearRect(0, 0, it.c.width, it.c.height); it.g.drawImage(it.frames[f], 0, 0); it.tex.needsUpdate = true; it.last = f; }
      const h = it.home, d = clamp(k * 1.6 - i * 0.08, 0, 1);    // each one flies in from deep, in order
      it.mesh.position.set(h.x, h.y + Math.sin(t * 1.1 + i * 1.7) * 0.04, h.z - (1 - eout(d)) * 9);
      it.mesh.scale.setScalar(1);
      it.mesh.rotation.set(Math.sin(t * 0.6 + i) * 0.1, Math.sin(t * 0.5 + i * 2) * 0.16 - c.pointer[0] * 0.12, Math.sin(t * 0.4 + i) * 0.04);
      const op = ss(0, 0.5, d);
      it.mesh.material.uniforms.uOpacity.value = op; it.mesh.children.forEach(ch => { if (ch.material.uniforms) ch.material.uniforms.uOpacity.value = op; else ch.material.opacity = 0.3 * op; });
    }
    const orbit = (p - 0.5) * 0.35 - c.pointer[0] * 0.08;
    const dist = fit * (1.06 - 0.1 * eio(clamp(p, 0, 1)));
    camera.position.set(Math.sin(orbit) * dist - shift, -c.pointer[1] * 0.2 + (camera.aspect > 1 ? 0 : -0.35), Math.cos(orbit) * dist); camera.lookAt(-shift, camera.aspect > 1 ? 0 : -0.35, 0);
    dust.material.uniforms.uTime.value = t; dust.material.uniforms.uScale.value = c.Hpx / 1080;
  }
  return { scene, camera, layout, update, names: items.map(i => i.name), clear: 0x05060d };
}

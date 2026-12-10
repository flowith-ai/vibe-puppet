// vibe-puppet trailer — "一张图，能变成什么？" as code. 1080 × 1920, 30 fps, cut on a 140 BPM score.
// ?case=cases/vela  ·  window.seek(frame) renders one frame (headless rendering: showcase/render.mjs)
import * as THREE from 'three';
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase.js';
import { SplitText } from 'gsap/SplitText.js';
import * as E from './engine.js';
import { Hud } from './hud.js';

gsap.registerPlugin(CustomEase, SplitText);
gsap.ticker.sleep(); // no wall clock: every timeline is seeked by frame
const qs = new URLSearchParams(location.search);
const CASE = qs.get('case') || 'cases/vela';
const TR = await (await fetch(`/${CASE}/trailer/trailer.json`)).json(); TR.case = CASE;
const FPS = 30, { W, H } = E;
const stage = document.getElementById('stage');
if (!qs.has('render')) { const s = Math.min(innerWidth / W, innerHeight / H); stage.style.transform = `scale(${s})`; }

// ---------- the beat grid (video seconds) ----------
const BEAT = 60 / TR.music.bpm, OFF = TR.music.firstBeat - TR.music.start;
const B = k => OFF + k * BEAT, BAR = n => B(4 * n);
const END = TR.duration;

// ---------- renderer and shared passes ----------
const renderer = E.makeRenderer(document.getElementById('gl'));
await E.loadTransitions();
const rtA = E.makeRT(), rtB = E.makeRT(), rtHero = E.makeRT();
const rtMix = new THREE.WebGLRenderTarget(W, H, { samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
const copy = new E.Pass(new THREE.ShaderMaterial({ uniforms: { tex: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D tex; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tex, vUv); }', depthTest: false }));
const finish = new E.Pass(E.finishMaterial());
const transPass = new E.Pass(new THREE.MeshBasicMaterial());

// ---------- assets ----------
const PJ = await (await fetch(`/${CASE}/puppet/puppet.json`)).json();
const CW = PJ.canvas.w, CH = PJ.canvas.h;
const live = await E.LivePuppet.create(`/${CASE}/puppet`, { res: 0.9, seed: 4, rim: TR.rim, duration: END + 2 });
const seqs = {};
for (const [k, c] of Object.entries(TR.clips)) seqs[k] = new E.FrameSeq(`${CASE}/trailer/clips/${k}`, c.count, c.fps || 30, c.keep || 10, k.startsWith('st_') || k === 'stickers_t');
const tex = {};
await Promise.all([
  ['master', `/${CASE}/puppet/master.png`], ['far', `/${CASE}/scene/far.webp`], ['room', `/${CASE}/scene/room.webp`], ['near', `/${CASE}/scene/near.webp`],
  ['pano', `/${CASE}/world/pano.webp`], ...PJ.parts.map(p => ['part:' + p.id, `/${CASE}/puppet/${p.src}`]),
].map(async ([k, u]) => { tex[k] = await E.imageTexture(u); }));
// voice lines placed on the trailer clock (for the live puppet's mouth)
const mouthLines = [];
for (const L of TR.voice) if (L.mouth) mouthLines.push({ t: L.at, m: await E.loadMouth(`/${CASE}/${L.mouth}`) });

// ---------- state animated by the master timeline ----------
const S = {
  // hero camera: orbit around a target
  cam: { yaw: 0, pitch: 0, dist: 4658, tx: 0, ty: 0, tz: 0, fov: 30, roll: 0 },
  hero: { herDim: 0, master: 1, scan: 0, scanA: 1, parts: 0, explode: 0, wire: 0, labels: 0, live: 0, far: 0, room: 0, near: 0, farZ: -4200, roomZ: -1700, nearZ: 1500, dust: 0, dim: 0, rimEdge: 0 },
  pup: { life: 0, yaw: 0, pitch: 0, roll: 0, smile: 0, wink: 0, blink: 0, brow: 0, gx: 0, gy: 0, body: 0 },
  fin: { ca: 0.6, glow: 0.32, grain: 0.05, vignette: 0.34, flash: 0, glitch: 0, scan: 0, fade: 0, shakeX: 0, shakeY: 0, sat: 1 },
  mos: { zoom: 1, x: 0, y: 0, flip: 0, grid2: 0, dive: 0, dimText: 0 },
  planet: { rot: 0, camY: 520, lookY: 420, dist: 2300, orbit: 0, her: 0, spin: 0, burst: 0, collapse: 0 },
  clipZoom: 1, clipPan: 0,
};

// ======================================================================================
// HERO: the picture → its layers in 3D → alive in her world
// ======================================================================================
const hero = (() => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#05060d');
  const cam = new THREE.PerspectiveCamera(30, W / H, 10, 60000);
  const toW = (x, y) => [x - CW / 2, CH / 2 - y]; // puppet canvas px → world
  // background layers (big planes far behind, scaled to cover the view at their depth)
  const layer = (key, z) => { const t = tex[key]; const m = new THREE.Mesh(new THREE.PlaneGeometry(t.userData.w, t.userData.h), E.cardMaterial({ tex: t })); m.position.z = z; m.renderOrder = -10; scene.add(m); return m; };
  const far = layer('far', -4200), room = layer('room', -1700), near = layer('near', 1500); near.renderOrder = 50;
  const dustBack = E.particleField({ n: 360, box: [9000, 12000, 6000], center: [0, 0, -3000], size: [20, 90], seed: 5, colors: ['#ffffff', '#ffe6a8', '#9fdcff', '#c7a6ff'] }); dustBack.renderOrder = -5; scene.add(dustBack);
  const dustFront = E.particleField({ n: 120, box: [5000, 7000, 2400], center: [0, 0, 1800], size: [10, 60], seed: 9 }); dustFront.renderOrder = 60; scene.add(dustFront);
  // the picture itself, with the scan / dither read-out
  const master = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), E.cardMaterial({ tex: tex.master })); master.renderOrder = 1; scene.add(master);
  // the parts, one plane each, at rest exactly where the rig puts them
  // every part Nano Banana 3 painted, including the ones hidden at rest (closed / happy eyes, open mouths): those
  // show only while the stack is apart
  const show = PJ.parts.filter(p => !p.lip);
  const hidden = p => ['eyesClosed', 'eyesHappy'].includes(p.role) || (p.viseme !== undefined && p.viseme !== 'X');
  const kind = p => p.id.replace(/_(l|r)$/, '');
  const levels = [...new Set(show.map(kind))];
  const wireMat = new THREE.LineBasicMaterial({ color: 0x7cf7ff, transparent: true, opacity: 0, depthTest: false });
  const dotMat = new THREE.PointsMaterial({ color: 0xffe14d, size: 4, sizeAttenuation: false, transparent: true, opacity: 0, depthTest: false });
  const parts = show.map((p, i) => {
    const g = new THREE.Group(); const [x, y] = toW(p.x + p.w / 2, p.y + p.h / 2); g.position.set(x, y, 0);
    const mat = E.cardMaterial({ tex: tex['part:' + p.id] });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), mat); g.add(m);
    const nx = p.role === 'hair' ? 12 : 8, ny = p.role === 'hair' ? 16 : 8;
    const grid = new THREE.PlaneGeometry(p.w, p.h, nx - 1, ny - 1);
    const w = new THREE.LineSegments(new THREE.WireframeGeometry(grid), wireMat); g.add(w);
    const d = new THREE.Points(grid, dotMat); d.visible = p.w * p.h > 300000; g.add(d);
    g.renderOrder = 10 + i; m.renderOrder = 10 + i; w.renderOrder = 200 + i; d.renderOrder = 300 + i;
    scene.add(g);
    return { p, g, m, mat, lvl: levels.indexOf(kind(p)), rest: [x, y], extra: hidden(p) };
  });
  // the live puppet
  const liveMesh = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), E.cardMaterial({ tex: live.texture })); liveMesh.renderOrder = 20; scene.add(liveMesh);
  const GAP = 165, N = levels.length;
  const zOf = (lvl, e) => (lvl - (N - 1) / 2) * GAP * E.clamp(e * 1.35 - (lvl / N) * 0.35);
  return {
    scene, cam, parts, levels, N,
    render(t, target) {
      const h = S.hero, c = S.cam;
      // camera on an orbit around the target
      const yaw = THREE.MathUtils.degToRad(c.yaw), pitch = THREE.MathUtils.degToRad(c.pitch);
      cam.fov = c.fov; cam.updateProjectionMatrix();
      cam.position.set(c.tx + Math.sin(yaw) * Math.cos(pitch) * c.dist, c.ty + Math.sin(pitch) * c.dist, c.tz + Math.cos(yaw) * Math.cos(pitch) * c.dist);
      cam.up.set(Math.sin(c.roll), Math.cos(c.roll), 0); cam.lookAt(c.tx, c.ty, c.tz);
      // layers: cover the view at their depth
      const cover = (m, z, a) => { m.visible = a > 0.003; if (!m.visible) return; m.position.z = z; const d = Math.max(400, c.dist + c.tz - z); const vh = 2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * d * 1.22; const tw = m.geometry.parameters.width, th = m.geometry.parameters.height; const s = Math.max(vh / th, vh * W / H / tw); m.scale.set(s, s, 1); m.position.x = c.tx * (1 - 0.0); m.position.y = c.ty + 0; m.material.uniforms.opacity.value = a; m.material.uniforms.bright.value = 1 - h.dim; };
      cover(far, h.farZ, h.far); cover(room, h.roomZ, h.room); cover(near, h.nearZ, h.near);
      for (const d of [dustBack, dustFront]) { d.material.uniforms.time.value = t; d.material.uniforms.opacity.value = h.dust; d.visible = h.dust > 0.003; }
      master.visible = h.master > 0.003; master.material.uniforms.opacity.value = h.master; master.material.uniforms.scan.value = h.scan; master.material.uniforms.time.value = t;
      for (const P of parts) {
        P.g.visible = h.parts > 0.003; if (!P.g.visible) continue;
        P.g.position.z = zOf(P.lvl, h.explode);
        P.mat.uniforms.opacity.value = h.parts * (P.extra ? E.smooth(0.04, 0.35, h.explode) * E.smooth(10, 22, Math.abs(c.yaw)) : 1); P.mat.uniforms.edge.value = h.wire * 0.5;
      }
      wireMat.opacity = h.wire * 0.5; dotMat.opacity = h.wire * 0.6;
      liveMesh.visible = h.live > 0.003; liveMesh.material.uniforms.opacity.value = h.live; liveMesh.material.uniforms.bright.value = 1 - (h.herDim || 0);
      if (liveMesh.visible || S.pupAlways) live.pose(t, { ...S.pup, ...mouthOf(t) });
      renderer.setRenderTarget(target); renderer.render(scene, cam);
    },
    // screen position of a part's anchor (for the labels)
    project(P, dx = 0) {
      const v = new THREE.Vector3(P.rest[0] + P.p.w / 2 + dx, P.rest[1], P.g.position.z).project(cam);
      return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, front: v.z < 1 };
    },
  };
})();
const mouthOf = t => { const m = E.mouthAt(mouthLines, t); return m ? { mouthOpen: m.open, mouthForm: m.form } : {}; };

// ======================================================================================
// MOSAIC: her shot shrinks into one tile of a wall of everything she became
// ======================================================================================
const mosaic = (() => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#05060d');
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -5000, 5000);
  const TW = W, TH = H, G = 44; // tile = one screen; gap
  const tiles = [];
  // 5 × 5 wall; the middle is the live hero render, the rest are the formats (repeated at other moments)
  const order = TR.mosaic;
  for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
    const center = r === 0 && c === 0;
    const ring = Math.max(Math.abs(r), Math.abs(c));
    const name = center ? null : order[((r + 2) * 5 + (c + 2)) % order.length];
    const mat = E.screenMaterial({ world: true });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), mat);
    m.position.set(c * (TW + G), -r * (TH + G), 0); scene.add(m);
    tiles.push({ r, c, ring, name, mat, m, center, off: E.hash(r, c) * 3 });
  }
  return {
    scene, cam, tiles,
    async prepare(t) {
      for (const T of tiles) {
        if (T.center || (T.ring === 2 && t < BAR(6) - 0.2)) continue;
        T.tx = T.dive ? await seqs.vtuberA.tex(Math.max(0, t - BAR(7))) : await seqs[T.name + '_t'].tex(Math.max(0, t - BAR(5)) + T.off);
      }
    },
    render(t, target) {
      S.mos.diveFn?.();
      const M = S.mos;
      cam.zoom = 1 / M.zoom; cam.position.set(M.x, M.y, 100); cam.updateProjectionMatrix();
      const diveK = E.clamp((t - (BAR(6) + BEAT * 2)) / (BAR(7) - BAR(6) - BEAT * 2));
      for (const T of tiles) {
        // ring 1 flips in from BAR 5, ring 2 from BAR 6, one tile per 8th note
        const k = T.ring === 0 ? 1 : T.ring === 1 ? E.clamp((M.flip * 8 - ((T.r + 1) * 3 + (T.c + 1)) * 0.75) / 1.5) : E.clamp((M.grid2 * 16 - ((T.r + 2) * 5 + (T.c + 2)) * 0.6) / 2);
        T.m.visible = k > 0.001;
        T.m.rotation.y = (1 - E.expoOut(k)) * Math.PI * 0.5 * (T.c >= 0 ? 1 : -1);
        T.m.scale.setScalar(0.9 + 0.1 * E.expoOut(k));
        T.mat.uniforms.alpha.value = E.clamp(k * 3);
        T.mat.uniforms.tex.value = T.center ? rtHero.texture : T.tx;
        T.mat.uniforms.aspect.value = T.center ? W / H : (T.tx?.image ? T.tx.image.width / T.tx.image.height : 9 / 16);
        T.mat.uniforms.dim.value = T.center ? 0 : 0.08 + 0.5 * S.mos.dimText;
        T.mat.uniforms.zoom.value = T.dive ? 1.12 : 1;
      }
      renderer.setRenderTarget(target); renderer.render(scene, cam);
    },
    screenOf(T) { // tile centre on screen
      const x = (T.m.position.x - S.mos.x) / S.mos.zoom + W / 2, y = H / 2 - (T.m.position.y - S.mos.y) / S.mos.zoom;
      return { x, y, w: (TW / S.mos.zoom), h: (TH / S.mos.zoom) };
    },
  };
})();

// ======================================================================================
// CLIP: one format's footage, full bleed or inset over its own blur
// ======================================================================================
function clipShot({ seq, t0, speed = 1, start = 0, mode = 0, inset = 0.86, zoom = null }) {
  const pass = new E.Pass(E.screenMaterial());
  let tx = null;
  return {
    async prepare(t) { tx = await seqs[seq].tex(start + (t - t0) * speed); },
    render(t, target) {
      const u = pass.material.uniforms; u.tex.value = tx; u.aspect.value = tx.image.width / tx.image.height; u.mode.value = mode; u.inset.value = inset;
      const lt = (t - t0);
      u.zoom.value = zoom ? zoom(lt) : 1 + 0.035 * lt; u.pan.value.set(0, 0);
      pass.render(renderer, target);
    },
  };
}
// stickers: eight loops popping onto a grid on the eighth notes
const stickerShot = (() => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#05060d');
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -100, 100);
  const cells = TR.stickers.map((name, i) => {
    const mat = E.cardMaterial({ radius: 0.12 }); mat.uniforms.aspect.value = 1;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(330, 330), mat);
    const c = i % 2, r = Math.floor(i / 2);
    m.position.set((c - 0.5) * 360, 960 - (560 + r * 352), 0); scene.add(m);
    return { name, m, mat, i };
  });
  return {
    async prepare(t) { for (const C of cells) C.tx = await seqs['st_' + C.name].tex((t - BAR(17)) % 2); },
    render(t, target) {
      const lt = t - BAR(17);
      for (const C of cells) {
        const k = E.clamp((lt - C.i * BEAT / 2) / 0.22);
        C.m.visible = k > 0; C.mat.uniforms.tex.value = C.tx;
        const s = E.backOut(k, 2.6); C.m.scale.set(s, s, 1); C.m.rotation.z = (1 - k) * (C.i % 2 ? 0.3 : -0.3);
        C.mat.uniforms.opacity.value = E.clamp(k * 2);
      }
      renderer.setRenderTarget(target); renderer.render(scene, cam);
    },
  };
})();
// strobe: the formats cut on the sixteenth notes
function strobeShot({ t0, names }) {
  const pass = new E.Pass(E.screenMaterial()); let tx;
  return {
    async prepare(t) { const k = Math.floor((t - t0) / (BEAT / 2)); tx = await seqs[names[k % names.length] + '_t'].tex(1 + (t - t0)); },
    render(t, target) { const u = pass.material.uniforms; u.tex.value = tx; u.aspect.value = tx.image.width / tx.image.height; u.mode.value = 0; const k = ((t - t0) / (BEAT / 2)) % 1; u.zoom.value = 1.12 - 0.1 * E.expoOut(k); pass.render(renderer, target); },
  };
}
// the breakdown: the source picture, small, alone
const stillShot = (() => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#030308');
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -100, 100);
  const mat = E.cardMaterial({ tex: tex.master }); const m = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), mat); scene.add(m);
  return {
    async prepare() {},
    render(t, target) {
      const lt = t - BAR(19), k = E.expoOut(E.clamp(lt / 1.2));
      const s = (0.26 + 0.05 * lt / 1.7) * (0.85 + 0.15 * k); m.scale.set(s, s, 1); m.position.y = 40;
      mat.uniforms.opacity.value = E.clamp(lt / 0.15);
      mat.uniforms.scan.value = lt > 1.25 ? (lt - 1.25) / 0.45 : -1; // read-out sweeps it just before the drop
      renderer.setRenderTarget(target); renderer.render(scene, cam);
    },
  };
})();

// ======================================================================================
// GALAXY: every format, as a spiral of tiles around her, above her world; at the end they all fall into her
// ======================================================================================
const planet = (() => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#03030a');
  const cam = new THREE.PerspectiveCamera(34, W / H, 10, 90000);
  const R = 1500;
  const globe = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 64), new THREE.MeshBasicMaterial({ map: tex.pano }));
  globe.position.set(0, -R - 1250, -300); scene.add(globe);
  const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 64, 32), new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color('#8fd8ff') }, a: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 c; uniform float a; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.4); gl_FragColor = vec4(c * f * 1.6 * a, f * a); }' }));
  atm.position.copy(globe.position); scene.add(atm);
  const stars = E.particleField({ n: 1400, box: [40000, 40000, 40000], center: [0, 0, -8000], size: [10, 70], seed: 21 }); scene.add(stars);
  const motes = E.particleField({ n: 500, box: [9000, 3000, 9000], center: [0, -200, 0], size: [10, 46], seed: 23, colors: ['#ffe6a8', '#9fdcff', '#ffffff'] }); scene.add(motes);
  // a glow behind her
  const glowT = E.dotTexture(128);
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowT, color: '#6fc8ff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
  aura.scale.set(3600, 3600, 1); aura.renderOrder = 18; scene.add(aura);
  const aura2 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowT, color: '#ffd58a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
  aura2.scale.set(1700, 1700, 1); aura2.renderOrder = 19; scene.add(aura2);
  // her, the lower body fading out, always facing us
  const herMat = E.cardMaterial({ tex: live.texture, fade: [0.6, 0.86] });
  const her = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), herMat); her.scale.setScalar(0.78); her.renderOrder = 30; scene.add(her);
  // the galaxy: three arms of a log spiral, one tile per slot, the formats taking turns
  const names = TR.ring, N = 168, tiles = [];
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, arm = i % 3, h = E.hash(i, 7);
    const r = 1250 + 4600 * Math.pow(u, 0.85), th = arm * Math.PI * 2 / 3 + 1.7 * Math.log(r / 1250) + (h - 0.5) * 0.35;
    const w = (300 + 220 * E.hash(i, 3)) * (0.7 + 0.6 * u);
    const mat = E.screenMaterial({ world: true });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 16 / 9), mat); scene.add(m);
    tiles.push({ m, mat, n: names[i % names.length], u, r, th, y: (E.hash(i, 11) - 0.5) * 380 * (0.5 + u), d: E.hash(i, 5) });
  }
  const center = new THREE.Vector3(0, 120, 0), tmp = new THREE.Vector3();
  let txs = {};
  return {
    async prepare(t) { txs = {}; for (const n of names) txs[n] = await seqs[n + '_t'].tex(0.3 + (t - BAR(20)) * 0.9); },
    render(t, target) {
      const L = S.planet;
      // camera on an orbit around her
      const yaw = THREE.MathUtils.degToRad(L.orbit);
      cam.position.set(Math.sin(yaw) * L.dist, L.camY, Math.cos(yaw) * L.dist); cam.lookAt(0, L.lookY, 0);
      globe.rotation.y = L.rot; globe.rotation.x = 0.3;
      her.position.copy(center); her.quaternion.copy(cam.quaternion);
      aura.position.copy(center).add(tmp.set(0, 260, -30)); aura.quaternion.copy(cam.quaternion);
      aura2.position.copy(center).add(tmp.set(0, 380, -20)); aura2.quaternion.copy(cam.quaternion);
      aura.material.opacity = 0.5 * L.her; aura2.material.opacity = 0.32 * L.her;
      herMat.uniforms.opacity.value = L.her;
      // view-space depth of her: tiles nearer than her draw over her
      const herZ = tmp.copy(center).applyMatrix4(cam.matrixWorldInverse).z;
      for (const T of tiles) {
        const burst = E.expoOut(E.clamp((L.burst - T.u * 0.35) / 0.65));
        const fall = E.clamp((L.collapse - T.d * 0.35) / 0.65), fe = fall * fall * fall;
        const th = T.th + L.spin * Math.pow(1400 / T.r, 0.8);
        const r = T.r * (0.15 + 0.85 * burst) * (1 - fe);
        T.m.position.set(Math.cos(th) * r, center.y - 260 + T.y * (1 - fe), Math.sin(th) * r);
        T.m.quaternion.copy(cam.quaternion);
        const sc = (0.3 + 0.7 * burst) * (1 - fe * 0.9); T.m.scale.set(sc, sc, 1);
        T.m.visible = burst > 0.002 && fe < 0.995;
        const vz = T.m.position.clone().applyMatrix4(cam.matrixWorldInverse).z;
        T.m.renderOrder = vz > herZ ? 40 : 10;
        const u = T.mat.uniforms; u.tex.value = txs[T.n]; u.aspect.value = 9 / 16; u.alpha.value = E.clamp(burst * 3) * (1 - fe);
        u.dim.value = 0.04 + 0.25 * T.u;
      }
      if (L.her > 0.01) live.pose(t, { ...S.pup, ...mouthOf(t) });
      stars.material.uniforms.time.value = t; motes.material.uniforms.time.value = t;
      renderer.setRenderTarget(target); renderer.render(scene, cam);
    },
  };
})();

// ======================================================================================
// the edit
// ======================================================================================
const SH = {
  hero: { async prepare() {}, render: (t, rt) => hero.render(t, rt) },
  mosaic: { prepare: t => mosaic.prepare(t), render: (t, rt) => { hero.render(t, rtHero); mosaic.render(t, rt); } },
  vtuberA: clipShot({ seq: 'vtuberA', t0: BAR(7), zoom: lt => 1.12 + 0.02 * lt }),
  vtuberB: clipShot({ seq: 'vtuberB', t0: BAR(8), zoom: lt => 1.14 + 0.02 * lt }),
  radio: clipShot({ seq: 'radio', t0: BAR(9), zoom: lt => 1.12 + 0.02 * lt }),
  card: clipShot({ seq: 'card', t0: BAR(11), speed: TR.clips.card.speed }),
  world: clipShot({ seq: 'world', t0: BAR(12), speed: TR.clips.world.speed, zoom: lt => 1.0 }),
  comic: clipShot({ seq: 'comic', t0: BAR(13) }),
  game: clipShot({ seq: 'game', t0: BAR(15), mode: 1, inset: 0.98, zoom: lt => 1.0 + 0.02 * lt }),
  site: clipShot({ seq: 'site', t0: BAR(16), zoom: lt => 1.0 }),
  stickers: stickerShot,
  strobe: strobeShot({ t0: BAR(18), names: TR.ring }),
  still: stillShot,
  planet,
  hero2: { async prepare() {}, render: (t, rt) => hero.render(t, rt) },
};
const EDL = [
  ['hero', 0, BAR(5)], ['mosaic', BAR(5), BAR(7)],
  ['vtuberA', BAR(7), BAR(8), ['GlitchDisplace', 0.16]], ['vtuberB', BAR(8), BAR(9), ['PixelStretch', 0.42, { direction: [0, 1], stretch: 0.6 }]],
  ['radio', BAR(9), BAR(11), ['LensPush', 0.36, { direction: [-1, 0] }]], ['card', BAR(11), BAR(12), ['CrossZoom', 0.4, { strength: 0.5 }]],
  ['world', BAR(12), BAR(13), ['ComicPanels', 0.5]], ['comic', BAR(13), BAR(15), ['StripDatamoshGlitch', 0.34]],
  ['game', BAR(15), BAR(16), ['WhipPan', 0.3, { direction: [1, 0] }]], ['site', BAR(16), BAR(17), ['TileShuffle', 0.4]],
  ['stickers', BAR(17), BAR(18)], ['strobe', BAR(18), BAR(19)], ['still', BAR(19), BAR(20)],
  ['planet', BAR(20), BAR(23)], ['hero2', BAR(23), END],
];
// EDL entry i has the transition INTO entry i+1, centred on the cut
function active(t) {
  const i = EDL.findIndex(e => t >= e[1] && t < e[2]); const cur = EDL[Math.max(0, i)];
  const nx = EDL[i + 1], pv = EDL[i - 1];
  if (nx && cur[3] && t > cur[2] - cur[3][1] / 2) return { a: cur[0], b: nx[0], tr: cur[3], p: (t - (cur[2] - cur[3][1] / 2)) / cur[3][1] };
  if (pv && pv[3] && t < cur[1] + pv[3][1] / 2) return { a: pv[0], b: cur[0], tr: pv[3], p: (t - (cur[1] - pv[3][1] / 2)) / pv[3][1] };
  return { a: cur[0] };
}

// ======================================================================================
// choreography (GSAP, seeked by frame)
// ======================================================================================
const tl = gsap.timeline({ paused: true, defaults: { ease: 'expo.out', immediateRender: false } });
CustomEase.create('snap', 'M0,0 C0.12,0 0.1,1.12 0.42,1.04 0.62,0.99 0.8,1 1,1');
const D0 = (CH / 2) / Math.tan(THREE.MathUtils.degToRad(15)) * 1.02;   // the picture fills the height
const DA = (H / 0.56 / 2) / Math.tan(THREE.MathUtils.degToRad(15));     // the film framing
const set = (o, v, at) => tl.set(o, v, at);
const to = (o, v, at) => tl.to(o, v, at);
const fromTo = (o, a, b, at) => tl.fromTo(o, a, b, at);
// hook
set(S.cam, { dist: D0 * 0.9, yaw: 0, pitch: 0, ty: 0, tx: 0 }, 0);
fromTo(S.cam, { dist: D0 * 0.86 }, { dist: D0 * 1.04, duration: 1.6, ease: 'expo.out' }, B(0));
fromTo(S.fin, { flash: 0.85, ca: 7 }, { flash: 0, ca: 0.6, duration: 0.45, ease: 'power2.out' }, B(0));
fromTo(S.hero, { scan: 0 }, { scan: 1.02, duration: B(4) - B(0) - 0.05, ease: 'power1.inOut' }, B(0) + 0.05);
fromTo(S.cam, { yaw: 0 }, { yaw: -14, duration: B(4) - B(0), ease: 'sine.inOut' }, B(0));
// explode
fromTo(S.hero, { master: 1 }, { master: 0, duration: 0.12, ease: 'none' }, B(4) - 0.02);
fromTo(S.hero, { parts: 0 }, { parts: 1, duration: 0.08, ease: 'none' }, B(4) - 0.04);
fromTo(S.hero, { explode: 0 }, { explode: 1, duration: 1.5, ease: 'expo.out' }, B(4));
fromTo(S.hero, { wire: 0 }, { wire: 1, duration: 0.5, ease: 'power2.out' }, B(4) + 0.05);
fromTo(S.hero, { labels: 0 }, { labels: 1, duration: 0.6, ease: 'none' }, B(4) + 0.2);
fromTo(S.cam, { yaw: -14, dist: D0 * 1.04, pitch: 0 }, { yaw: -38, pitch: 7, dist: D0 * 1.3, duration: 1.7, ease: 'expo.out' }, B(4));
fromTo(S.fin, { glitch: 0.7, ca: 5 }, { glitch: 0, ca: 0.6, duration: 0.3, ease: 'power2.out' }, B(4));
// swing across her, the stack opening further, then a dive into it
fromTo(S.cam, { yaw: -38, pitch: 7, dist: D0 * 1.3 }, { yaw: 34, pitch: -4, dist: D0 * 1.12, duration: B(11) - B(8), ease: 'sine.inOut' }, B(8));
fromTo(S.hero, { explode: 1 }, { explode: 1.18, duration: B(11) - B(8), ease: 'sine.inOut' }, B(8));
fromTo(S.cam, { yaw: 34, pitch: -4, dist: D0 * 1.12, ty: 0 }, { yaw: 12, pitch: 0, dist: 260, ty: 260, duration: B(12) - B(11), ease: 'power3.in' }, B(11));
fromTo(S.fin, { ca: 0.6 }, { ca: 5, duration: B(12) - B(11), ease: 'power3.in' }, B(11));
// out again, and the layers snap back into one picture
fromTo(S.cam, { dist: 260, ty: 260, yaw: 12 }, { dist: D0 * 1.0, ty: 0, yaw: 0, duration: B(14) - B(12), ease: 'expo.out' }, B(12));
fromTo(S.fin, { ca: 5, glitch: 0.45, flash: 0.5 }, { ca: 0.6, glitch: 0, flash: 0, duration: 0.3, ease: 'power2.out' }, B(12));
fromTo(S.hero, { explode: 1.18 }, { explode: 0, duration: B(14) - B(12) + 0.1, ease: 'snap' }, B(12) + 0.05);
fromTo(S.hero, { labels: 1 }, { labels: 0, duration: 0.4, ease: 'power2.in' }, B(10));
fromTo(S.hero, { wire: 1 }, { wire: 0, duration: 0.5, ease: 'power2.in' }, B(12) + 0.3);
fromTo(S.cam, { dist: D0 * 1.0 }, { dist: D0 * 0.93, duration: B(16) - B(14), ease: 'sine.inOut' }, B(14));
// the drop: she lives, her world flies in
fromTo(S.hero, { parts: 1, live: 0 }, { parts: 0, live: 1, duration: 0.04, ease: 'none' }, B(16) - 0.04);
set(S.pup, { life: 0 }, 0);
fromTo(S.pup, { life: 0 }, { life: 1, duration: 0.6, ease: 'none' }, B(16));
fromTo(S.cam, { dist: D0 * 0.93, ty: 0 }, { dist: DA, ty: -70, duration: 1.4, ease: 'expo.out' }, B(16));
fromTo(S.hero, { far: 0, farZ: -16000, room: 0, roomZ: -7000, near: 0, nearZ: 4800, dust: 0 }, { far: 1, farZ: -4200, room: 1, roomZ: -1700, near: 1, nearZ: 1500, dust: 1, duration: 1.1, ease: 'expo.out' }, B(16));
fromTo(S.fin, { flash: 0.9, ca: 9, glitch: 0.5, shakeY: 26 }, { flash: 0, ca: 0.6, glitch: 0, shakeY: 0, duration: 0.5, ease: 'power3.out' }, B(16));
fromTo(S.pup, { yaw: 0, pitch: 0, brow: 0 }, { yaw: 0.42, pitch: -0.1, brow: 0.5, duration: 0.35, ease: 'power3.out' }, B(16) + 0.05);
fromTo(S.pup, { yaw: 0.42, pitch: -0.1, brow: 0.5 }, { yaw: -0.05, pitch: 0.02, brow: 0.2, duration: 0.7, ease: 'expo.out' }, B(17) + 0.1);
fromTo(S.pup, { smile: 0 }, { smile: 1, duration: 0.05, ease: 'none' }, B(18));
fromTo(S.pup, { smile: 1, wink: 0 }, { smile: 0, wink: 1, duration: 0.05, ease: 'none' }, B(19) + 0.1);
fromTo(S.pup, { wink: 1 }, { wink: 0, duration: 0.05, ease: 'none' }, B(19) + 0.55);
fromTo(S.cam, { yaw: 0 }, { yaw: 9, duration: BAR(5) - B(16), ease: 'sine.inOut' }, B(16));
// mosaic
set(S.mos, { zoom: 1, x: 0, y: 0, flip: 0, grid2: 0 }, BAR(5));
fromTo(S.mos, { zoom: 1 }, { zoom: 3.35, duration: 1.1, ease: 'expo.inOut' }, BAR(5));
fromTo(S.mos, { flip: 0 }, { flip: 1, duration: BEAT * 4, ease: 'none' }, BAR(5) + 0.15);
fromTo(S.mos, { zoom: 3.35 }, { zoom: 5.4, duration: 1.2, ease: 'expo.inOut' }, BAR(6) - 0.2);
fromTo(S.mos, { grid2: 0 }, { grid2: 1, duration: BEAT * 4, ease: 'none' }, BAR(6) - 0.1);
// dive into the top-left tile (the VTuber)
const diveT = mosaic.tiles.find(T => T.r === -1 && T.c === -1);
diveT.dive = true;
// the dive: zoom in log space so it accelerates evenly, the pan locked to it
const dive = { k: 0 };
fromTo(dive, { k: 0 }, { k: 1, duration: BAR(7) - BAR(6) - BEAT * 2, ease: 'power3.in', onUpdate: null }, BAR(6) + BEAT * 2);
S.mos.diveFn = () => { if (dive.k <= 0) return; const z0 = 5.4, z = Math.exp(Math.log(z0) * (1 - dive.k)); S.mos.zoom = z; const a = (z0 - z) / (z0 - 1); S.mos.x = diveT.m.position.x * a; S.mos.y = diveT.m.position.y * a; };
// clips: gentle push-ins handled per shot; finishing hits on the cuts
for (const [, t0] of EDL.slice(2)) fromTo(S.fin, { ca: 3.5, glitch: 0.25 }, { ca: 0.6, glitch: 0, duration: 0.22, ease: 'power2.out' }, t0);
// strobe: a flash on every sixteenth
for (let k = 0; k < 8; k++) fromTo(S.fin, { flash: 0.22 }, { flash: 0, duration: BEAT / 2 - 0.02, ease: 'power2.out' }, BAR(18) + k * BEAT / 2);
set(S.fin, { sat: 0.12 }, BAR(18)); set(S.fin, { sat: 1 }, BAR(19));
// breakdown
fromTo(S.fin, { scan: 0 }, { scan: 0.12, duration: 0.2 }, BAR(19));
set(S.fin, { scan: 0 }, BAR(20));
// galaxy
set(S.planet, { rot: 0, her: 0, burst: 0, collapse: 0, spin: 0, orbit: -8, camY: 520, lookY: 420, dist: 2300 }, BAR(20) - 0.01);
fromTo(S.planet, { her: 0 }, { her: 1, duration: 0.25, ease: 'power2.out' }, BAR(20));
fromTo(S.planet, { burst: 0 }, { burst: 1, duration: 1.6, ease: 'none' }, BAR(20));
fromTo(S.planet, { camY: 520, lookY: 420, dist: 2300, orbit: -8 }, { camY: 4300, lookY: -350, dist: 9200, orbit: 14, duration: BAR(22) - BAR(20), ease: 'expo.inOut' }, BAR(20));
fromTo(S.planet, { orbit: 14, dist: 9200, camY: 4300 }, { orbit: 30, dist: 8400, camY: 3400, duration: BAR(23) - BAR(22), ease: 'sine.inOut' }, BAR(22));
fromTo(S.planet, { rot: 0 }, { rot: 1.4, duration: BAR(23) - BAR(20), ease: 'none' }, BAR(20));
fromTo(S.planet, { spin: 0 }, { spin: 2.6, duration: BAR(23) - BAR(20), ease: 'power1.in' }, BAR(20));
fromTo(S.planet, { collapse: 0 }, { collapse: 1, duration: BEAT * 2, ease: 'power2.in' }, BAR(23) - BEAT * 2);
fromTo(S.fin, { flash: 1, ca: 10, shakeY: 34 }, { flash: 0, ca: 0.6, shakeY: 0, duration: 0.7, ease: 'power3.out' }, BAR(20));
fromTo(S.fin, { glow: 0.32 }, { glow: 0.62, duration: 0.6, ease: 'power2.out' }, BAR(20));
fromTo(S.fin, { glow: 0.62 }, { glow: 0.32, duration: 0.3, ease: 'power2.out' }, BAR(23));
fromTo(S.fin, { flash: 0 }, { flash: 0.9, duration: BEAT * 2, ease: 'power4.in' }, BAR(23) - BEAT * 2);
fromTo(S.fin, { flash: 0.9 }, { flash: 0, duration: 0.45, ease: 'power3.out' }, BAR(23));
// goodnight + end card (the hero stage again: close, then out)
set(S.cam, { yaw: -6, pitch: 2, dist: DA * 0.62, ty: 300, tz: 0, tx: 0 }, BAR(23) - 0.01);
set(S.hero, { far: 1, room: 1, near: 1, dust: 1, farZ: -4200, roomZ: -1700, nearZ: 1500, live: 1, parts: 0, master: 0, explode: 0, wire: 0, labels: 0, dim: 0, herDim: 0 }, BAR(23) - 0.01);
set(S.pup, { life: 1, yaw: 0, pitch: 0, smile: 0, wink: 0, brow: 0.15 }, BAR(23) - 0.01);
fromTo(S.cam, { yaw: -6, dist: DA * 0.62 }, { yaw: 4, dist: DA * 0.56, duration: BAR(24) - BAR(23), ease: 'sine.inOut' }, BAR(23));
fromTo(S.pup, { smile: 0, wink: 0 }, { smile: 0, wink: 1, duration: 0.06, ease: 'none' }, BAR(24) - 0.35);
fromTo(S.pup, { wink: 1 }, { wink: 0, duration: 0.06, ease: 'none' }, BAR(24) + 0.3);
fromTo(S.cam, { dist: DA * 0.56, ty: 300, tx: 0, yaw: 4 }, { dist: DA * 1.15, ty: 430, tx: -760, yaw: -8, duration: END - BAR(24), ease: 'expo.out' }, BAR(24));
fromTo(S.hero, { dim: 0, herDim: 0 }, { dim: 0.68, herDim: 0.22, duration: 0.8, ease: 'power2.out' }, BAR(24));
fromTo(S.fin, { flash: 0.95, glitch: 0.6, ca: 9 }, { flash: 0, glitch: 0, ca: 0.6, duration: 0.6, ease: 'power3.out' }, B(4 * 27));
fromTo(S.fin, { fade: 0 }, { fade: 1, duration: END - B(4 * 27) - 0.25, ease: 'power2.in' }, B(4 * 27) + 0.25);

// ---------- type and HUD ----------
const hud = new Hud(document.getElementById('hud'), { tl, B, BAR, BEAT, END, S, hero, mosaic, TR, FPS });
if (qs.has('nohud')) document.getElementById('hud').style.display = 'none'; // the picture alone (the long video's chapter 00)
await hud.build();

// ======================================================================================
// seek
// ======================================================================================
let busy = false;
async function seek(frame) {
  busy = true;
  const t = frame / FPS;
  tl.seek(t, false);
  const A = active(t);
  const shA = SH[A.a], shB = A.b ? SH[A.b] : null;
  await shA.prepare(t); if (shB) await shB.prepare(t);
  shA.render(t, rtA);
  if (shB) {
    shB.render(t, rtB);
    const m = E.transitionMaterial(A.tr[0], A.tr[2] || {});
    m.uniforms.from.value = rtA.texture; m.uniforms.to.value = rtB.texture; m.uniforms.progress.value = E.clamp(A.p);
    transPass.scene.children[0].material = m; transPass.render(renderer, rtMix);
  } else { copy.material.uniforms.tex.value = rtA.texture; copy.render(renderer, rtMix); }
  const F = finish.material.uniforms, f = S.fin;
  F.tex.value = rtMix.texture; F.time.value = t; F.ca.value = f.ca; F.glow.value = f.glow; F.grain.value = f.grain; F.vignette.value = f.vignette;
  F.flash.value = f.flash; F.glitch.value = f.glitch; F.scan.value = f.scan; F.fade.value = f.fade; F.shake.value.set(f.shakeX, f.shakeY * Math.sin(t * 90)); F.sat.value = f.sat;
  finish.render(renderer, null);
  hud.update(t, A);
  busy = false;
}
window.__total = END;
window.__fps = FPS;
window.seek = seek;
await document.fonts.ready;
await seek(0);
window.__ready = true;
if (!qs.has('render')) {
  let f = Number(qs.get('f') || 0);
  const tick = async () => { await seek(f); f = (f + 1) % Math.round(END * FPS); setTimeout(tick, 1000 / FPS); };
  if (!qs.has('still')) tick(); else seek(Math.round(Number(qs.get('still')) * FPS));
}

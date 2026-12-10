// Trailer engine: a deterministic WebGL compositor for vertical films made of code.
// Shots render into render targets; cuts between them are GLSL transitions from gl-transitions; a finishing
// pass adds chromatic aberration, glow, grain, vignette, flashes and glitches. Everything is a pure function of
// the frame number (plus fixed-step hair physics), so headless Chrome can step it frame by frame.
import * as THREE from 'three';
import { Application, Container } from '../vendor/pixi.min.mjs';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { rimFilter } from '../film/fx.js';

export const W = 1080, H = 1920;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const expoOut = x => x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
export const expoInOut = x => x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2;
export const backOut = (x, s = 1.70158) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export const hash = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- renderer and passes ----------
export function makeRenderer(canvas) {
  THREE.ColorManagement.enabled = false; // pictures pass through untouched: a compositor, not a lit 3D scene
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' });
  r.setPixelRatio(1); r.setSize(W, H, false);
  r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping;
  return r;
}
export const makeRT = (o = {}) => new THREE.WebGLRenderTarget(W, H, { samples: 4, depthBuffer: true, ...o });
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Pass {
  constructor(material) { this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.material = material; this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)); }
  render(r, target) { r.setRenderTarget(target); r.render(this.scene, this.cam); }
}

// a gl-transitions transition as a three.js material (its GLSL declares its own uniforms)
let GLT = null;
export async function loadTransitions() { if (!GLT) GLT = await (await fetch('/node_modules/gl-transitions/gl-transitions.json')).json(); return GLT; }
const val = (v, type) => type === 'vec2' ? new THREE.Vector2(...v) : type === 'vec3' ? new THREE.Vector3(...v) : type === 'vec4' ? new THREE.Vector4(...v) : type === 'bool' ? !!v : v;
const matCache = new Map();
export function transitionMaterial(name, params = {}) {
  const key = name + JSON.stringify(params);
  if (matCache.has(key)) return matCache.get(key);
  const def = GLT.find(t => t.name === name);
  if (!def) throw new Error('no transition ' + name);
  const uniforms = { from: { value: null }, to: { value: null }, progress: { value: 0 }, ratio: { value: W / H } };
  for (const [k, type] of Object.entries(def.paramsTypes || {})) uniforms[k] = { value: val(params[k] ?? def.defaultParams[k], type) };
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D from; uniform sampler2D to; uniform float progress; uniform float ratio;
      vec4 getFromColor(vec2 uv){ return texture2D(from, uv); } vec4 getToColor(vec2 uv){ return texture2D(to, uv); }
      ${def.glsl}
      void main(){ gl_FragColor = transition(vUv); }` });
  matCache.set(key, m);
  return m;
}

// finishing: shake, glitch slices, chromatic aberration, a cheap glow from the mip chain, vignette, grain, scanlines, flash
export function finishMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, time: { value: 0 }, res: { value: new THREE.Vector2(W, H) }, ca: { value: 0.6 }, glow: { value: 0.35 }, glowT: { value: 0.62 },
      vignette: { value: 0.32 }, grain: { value: 0.045 }, scan: { value: 0 }, flash: { value: 0 }, flashColor: { value: new THREE.Vector3(1, 1, 1) }, glitch: { value: 0 }, shake: { value: new THREE.Vector2() },
      fade: { value: 0 }, sat: { value: 1 } },
    vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: `precision highp float; varying vec2 vUv;
      uniform sampler2D tex; uniform float time, ca, glow, glowT, vignette, grain, scan, flash, glitch, fade, sat; uniform vec2 res, shake; uniform vec3 flashColor;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv + shake / res;
        if (glitch > 0.0) {
          float band = floor(uv.y * 36.0 + h(vec2(floor(time * 24.0), 3.0)) * 8.0);
          float r = h(vec2(band, floor(time * 24.0)));
          if (r < glitch * 0.55) uv.x += (h(vec2(band, time)) - 0.5) * 0.16 * glitch;
          if (r > 1.0 - glitch * 0.25) uv.y += (h(vec2(band, 7.0)) - 0.5) * 0.02 * glitch;
        }
        vec2 d = uv - 0.5; float r2 = dot(d, d);
        vec2 off = d * (ca + glitch * 6.0) * (0.0025 + r2 * 0.012);
        vec3 c = vec3(texture2D(tex, uv + off).r, texture2D(tex, uv).g, texture2D(tex, uv - off).b);
        vec3 g = texture2D(tex, uv, 4.0).rgb * 0.5 + texture2D(tex, uv, 6.0).rgb * 0.5;
        c += max(g - glowT, 0.0) * glow * 2.2;
        float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, sat);
        c *= 1.0 - vignette * smoothstep(0.18, 0.95, length(d * vec2(1.0, 0.75)) * 1.25);
        c *= 1.0 - scan * (0.5 + 0.5 * sin(uv.y * res.y * 1.5708));
        c += (h(uv * res + fract(time * 7.13) * 91.7) - 0.5) * grain;
        c = mix(c, flashColor, flash);
        c = mix(c, vec3(0.0), fade);
        gl_FragColor = vec4(c, 1.0);
      }` });
}

// ---------- footage: a folder of numbered JPEGs as textures ----------
export class FrameSeq {
  constructor(dir, count, fps = 30, keep = 8, loop = false) { this.dir = dir; this.count = count; this.fps = fps; this.keep = keep; this.loop = loop; this.cache = new Map(); this.aspect = 9 / 16; }
  index(t) { const i = Math.floor(t * this.fps + 1e-4); return this.loop ? ((i % this.count) + this.count) % this.count : clamp(i, 0, this.count - 1); }
  async tex(t) {
    const i = this.index(t);
    let tx = this.cache.get(i);
    if (!tx) {
      const img = new Image(); img.src = `/${this.dir}/${String(i + 1).padStart(5, '0')}.jpg`; await img.decode();
      tx = new THREE.Texture(img); tx.needsUpdate = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 4;
      this.aspect = img.width / img.height;
      this.cache.set(i, tx);
      while (this.cache.size > this.keep) { const k = this.cache.keys().next().value; this.cache.get(k).dispose(); this.cache.delete(k); }
    }
    return tx;
  }
}
export async function imageTexture(url, mips = true) {
  const img = new Image(); img.src = url; await img.decode();
  const t = new THREE.Texture(img); t.needsUpdate = true; t.anisotropy = 8;
  if (mips) { t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; }
  t.userData.w = img.width; t.userData.h = img.height;
  return t;
}

// ---------- the live character: a PixiJS puppet drawn offscreen, shared with three.js as a texture ----------
export class LivePuppet {
  static async create(base, { res = 0.8, rim = null, seed = 4, duration = 120 } = {}) {
    const lp = new LivePuppet();
    const pup = await loadPuppet(base);
    const { w, h } = pup.data.canvas;
    lp.cw = w; lp.ch = h; lp.pup = pup; lp.res = res;
    lp.app = new Application();
    await lp.app.init({ width: Math.round(w * res), height: Math.round(h * res), backgroundAlpha: 0, antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: 1 });
    const holder = new Container(); holder.addChild(pup); holder.scale.set(res);
    if (rim) holder.filters = [rimFilter(rim)];
    lp.app.stage.addChild(holder);
    lp.texture = new THREE.CanvasTexture(lp.app.canvas);
    lp.texture.minFilter = THREE.LinearFilter; lp.texture.generateMipmaps = false;
    lp.life = lifeTrack(duration, seed);
    lp.lastT = null;
    return lp;
  }
  // P: head keys for this time (yaw, pitch, roll, smile, wink, blink, brow, life, gx, gy, mouthOpen, mouthForm, impulse)
  pose(t, K = {}) {
    const P = DEFAULT_PARAMS(), amp = K.life ?? 1;
    for (const k of ['yaw', 'pitch', 'roll', 'brow', 'smile', 'wink', 'bounce']) P[k] = K[k] || 0;
    P.bodyRoll = K.body || 0; P.gazeX = K.gx || 0; P.gazeY = K.gy || 0;
    const Q = lifeAt(t, this.life, { ...DEFAULT_PARAMS(), viseme: 'X' });
    for (const k of ['breath', 'bodyRoll', 'yaw', 'pitch', 'roll', 'gazeX', 'gazeY']) P[k] += Q[k] * amp;
    P.blink = Math.max(amp >= 0.5 ? Q.blink : 0, K.blink || 0);
    if (K.mouthOpen !== undefined) { P.mouthOpen = K.mouthOpen; P.mouthForm = K.mouthForm || 0; P.pitch += K.mouthOpen * 0.012; P.brow += K.mouthOpen * 0.12; }
    // fixed-step physics from the last frame (or from scratch when stepping backwards); twice in one frame: draw once
    const dt = 1 / 30;
    if (this.lastT !== null && Math.abs(t - this.lastT) < 1e-6) return;
    if (this.lastT === null || t < this.lastT - 1e-6) { this.pup.resetPhysics(); this.lastT = t - dt; }
    if (K.impulse) this.pup.impulse(K.impulse[0], K.impulse[1]);
    this.pup.time = t - dt; this.pup.pose(P, Math.max(dt, Math.min(0.5, t - this.lastT)));
    this.lastT = t;
    this.app.renderer.render(this.app.stage);
    this.texture.needsUpdate = true;
  }
}

// lip-sync data for a voice line: { open, form } arrays at `rate` per second
export async function loadMouth(url) { const v = await (await fetch(url)).json(); return Array.isArray(v) ? null : v; }
export function mouthAt(lines, t) {
  for (const L of lines) {
    const lt = t - L.t; if (lt < 0 || !L.m) continue;
    const q = lt * L.m.rate, i = Math.floor(q), f = q - i, n = L.m.open.length;
    if (i >= n) continue;
    const at = (a, j) => a[Math.min(n - 1, Math.max(0, j))] ?? 0;
    return { open: at(L.m.open, i) * (1 - f) + at(L.m.open, i + 1) * f, form: at(L.m.form, i) * (1 - f) + at(L.m.form, i + 1) * f };
  }
  return null;
}

// ---------- materials ----------
// a picture on a quad: cover / contain (on its own blurred copy) / zoom & pan, rounded corners, opacity
export function screenMaterial({ world = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, aspect: { value: 9 / 16 }, mode: { value: 0 }, zoom: { value: 1 }, pan: { value: new THREE.Vector2() }, alpha: { value: 1 }, inset: { value: 0.86 }, radius: { value: 34 }, dim: { value: 0 }, bg: { value: new THREE.Vector3(0.02, 0.024, 0.05) } },
    vertexShader: world ? 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }' : VERT,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    fragmentShader: `precision highp float; varying vec2 vUv;
      uniform sampler2D tex; uniform float aspect, mode, zoom, alpha, inset, radius, dim; uniform vec2 pan; uniform vec3 bg;
      const float SA = ${(W / H).toFixed(6)};
      vec2 cover(vec2 uv, float a){ vec2 s = a > SA ? vec2(SA / a, 1.0) : vec2(1.0, a / SA); return (uv - 0.5) * s + 0.5; }
      void main(){
        vec2 uv = (vUv - 0.5) / zoom + 0.5 + pan;
        vec4 c;
        if (mode < 0.5) { c = texture2D(tex, cover(uv, aspect)); }
        else {
          // the footage inset (contain at 'inset' of the width, rounded), over a blurred, darkened cover of itself
          vec3 b = texture2D(tex, cover(uv, aspect), 5.5).rgb * 0.42;
          vec2 S = vec2(${W}.0, ${H}.0), px = uv * S, c0 = S * 0.5;
          vec2 sz = vec2(S.x * inset, S.x * inset / aspect);
          vec2 q = (px - (c0 - sz * 0.5)) / sz;
          vec2 e = abs(px - c0) - sz * 0.5 + radius;
          float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - radius;
          float inside = 1.0 - smoothstep(-1.0, 1.0, d);
          float shadow = (1.0 - smoothstep(0.0, 70.0, d)) * 0.6;
          vec3 f = texture2D(tex, clamp(q, 0.0, 1.0)).rgb;
          float rim = (1.0 - smoothstep(0.0, 2.5, abs(d + 1.5))) * 0.55;
          c = vec4(mix(b * (1.0 - shadow), f, inside) + rim, 1.0);
        }
        c.rgb *= 1.0 - dim;
        gl_FragColor = vec4(c.rgb, c.a * alpha);
      }` });
}

// a textured card in 3D with optional rounded corners, a lower-body fade, and a tint/dither "scan" look
export function cardMaterial({ tex = null, radius = 0, fade = null, opacity = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { tex: { value: tex }, radius: { value: radius }, aspect: { value: 1 }, opacity: { value: opacity }, fadeA: { value: fade ? fade[0] : 2 }, fadeB: { value: fade ? fade[1] : 3 },
      scan: { value: -1 }, scanSoft: { value: 0.006 }, tint: { value: new THREE.Vector3(0.62, 0.86, 1.0) }, time: { value: 0 }, bright: { value: 1 }, edge: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    fragmentShader: `precision highp float; varying vec2 vUv;
      uniform sampler2D tex; uniform float radius, aspect, opacity, fadeA, fadeB, scan, scanSoft, time, bright, edge; uniform vec3 tint;
      float bayer(vec2 p){ vec2 q = mod(floor(p), 4.0); int i = int(q.x + q.y * 4.0);
        float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
        for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0; return 0.0; }
      void main(){
        vec4 c = texture2D(tex, vUv);
        if (radius > 0.0) { vec2 p = (vUv - 0.5) * vec2(aspect, 1.0); vec2 e = abs(p) - vec2(aspect, 1.0) * 0.5 + radius; float d = length(max(e, 0.0)) - radius; c.a *= 1.0 - smoothstep(-0.003, 0.003, d); }
        c.a *= 1.0 - smoothstep(fadeA, fadeB, 1.0 - vUv.y);
        // below the scan line: a cyan ordered-dither read-out of the picture
        if (scan >= 0.0) {
          float below = smoothstep(scan - scanSoft, scan + scanSoft, 1.0 - vUv.y);
          float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          float dth = step(bayer(gl_FragCoord.xy / 3.0), l * 1.15);
          vec3 x = mix(vec3(0.02, 0.03, 0.07), tint, dth);
          c.rgb = mix(c.rgb, x, below);
          float line = exp(-pow((1.0 - vUv.y - scan) / 0.0035, 2.0));
          c.rgb += vec3(0.6, 0.95, 1.0) * line * 1.6 * step(0.01, c.a);
        }
        c.rgb *= bright;
        c.rgb += edge * vec3(0.6, 0.9, 1.0) * (1.0 - smoothstep(0.0, 0.25, c.a)) * step(0.02, c.a);
        gl_FragColor = vec4(c.rgb, c.a * opacity);
      }` });
}

// soft round sprites for particles
export function dotTexture(size = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv); return t;
}
export function particleField({ n = 600, box = [6000, 9000, 6000], center = [0, 0, 0], colors = ['#ffffff', '#ffe6a8', '#9fdcff'], size = [8, 40], seed = 3 }) {
  const r = rng(seed), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n), ph = new Float32Array(n);
  const C = colors.map(c => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    pos[i * 3] = center[0] + (r() - 0.5) * box[0]; pos[i * 3 + 1] = center[1] + (r() - 0.5) * box[1]; pos[i * 3 + 2] = center[2] + (r() - 0.5) * box[2];
    const c = C[Math.floor(r() * C.length)]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    sz[i] = size[0] + Math.pow(r(), 3) * (size[1] - size[0]); ph[i] = r() * 6.283;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(sz, 1)); g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: dotTexture() }, time: { value: 0 }, opacity: { value: 1 }, scale: { value: 1200 }, drift: { value: new THREE.Vector3(0, 40, 0) } },
    vertexShader: `attribute float size; attribute float phase; attribute vec3 color; varying vec3 vC; varying float vA; uniform float time, scale; uniform vec3 drift;
      void main(){ vec3 p = position + drift * time + vec3(sin(time * 0.7 + phase) * 30.0, cos(time * 0.5 + phase) * 20.0, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = size * scale / -mv.z; vC = color; vA = 0.55 + 0.45 * sin(time * 2.3 + phase * 3.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float opacity; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA * opacity); }`,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false;
  return pts;
}

// WebGL pieces of the official site (Three.js): depth-relief image planes (Nano Banana 3 depth maps turned into
// real 3D surfaces), particles at many depths, text planes, and the full-screen composite that runs a
// gl-transition between two scenes and finishes the frame (chromatic aberration on fast scroll, grain, scanlines).
import * as THREE from 'three';

export { THREE };
const loader = new THREE.TextureLoader();
export const loadTex = url => new Promise((res, rej) => loader.load(url, t => { t.anisotropy = 8; res(t); }, undefined, rej));

// ---------- an image plane whose surface follows a depth map ----------
// The picture is laid out on a "frame" defined at unit distance from the camera (uFrame: size, uOffset: centre).
// Every vertex sits at the distance its depth asks for (white = uDNear, black = uDFar) and is scaled by that
// distance, so with the camera at rest the picture lands exactly where it would as a flat image; as soon as
// the camera moves, near things move more than far things — per pixel, not per layer.
const DEPTH_VERT = `
uniform sampler2D uDepth; uniform float uUseDepth; uniform vec2 uClamp; uniform float uDNear; uniform float uDFar;
uniform vec2 uFrame; uniform vec2 uOffset; uniform vec4 uRect;
out vec2 vUv; out float vDist; out float vDepth;
void main() {
  vec2 uv = uRect.xy + uv * uRect.zw;          // a sub-rectangle of the picture (comic panels), else the whole
  vUv = uv;
  float d = uUseDepth > 0.5 ? clamp(texture(uDepth, uv).r, uClamp.x, uClamp.y) : uClamp.x;
  vDepth = d;
  float D = mix(uDFar, uDNear, d);
  vec2 f = (uv - 0.5) * uFrame + uOffset;
  vec4 wp = modelMatrix * vec4(f * D, -D, 1.0);
  vec4 mv = viewMatrix * wp;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const DEPTH_FRAG = `
precision highp float;
uniform sampler2D uMap; uniform sampler2D uDepth; uniform float uOpacity; uniform float uFocus; uniform float uDof;
uniform vec2 uSlice; uniform float uNearFade; uniform vec3 uTint; uniform float uBright; uniform float uSat;
uniform vec2 uEdge; uniform float uScan; uniform vec3 uScanColor;
in vec2 vUv; in float vDist; in float vDepth;
out vec4 outColor;
void main() {
  // depth of field: farther from the focus distance, blurrier (a mip bias — cheap and smooth)
  float bias = uDof * abs(vDist - uFocus) / max(uFocus, 0.001);
  vec4 c = texture(uMap, vUv, min(bias, 5.0));
  float dd = texture(uDepth, vUv).r;
  if (uSlice.y > 0.0) c.a *= smoothstep(uSlice.x, uSlice.y, dd);
  if (uEdge.y > 0.0) c.a *= smoothstep(uEdge.x, uEdge.y, abs(vUv.x - 0.5));   // a slice kept only toward the sides
  // things that come close to the lens fade out instead of filling the screen
  c.a *= smoothstep(uNearFade * 0.35, uNearFade, vDist);
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  c.rgb = mix(vec3(l), c.rgb, uSat) * uTint * uBright;
  // depth scan: a contour of light sweeping from near to far through the depth map (LiDAR-style)
  if (uScan > -0.5) {
    float w = abs(dd - uScan);
    c.rgb = mix(c.rgb, uScanColor, smoothstep(0.014, 0.0, w) * 0.85 * c.a); c.rgb += uScanColor * smoothstep(0.14, 0.0, w) * 0.22 * step(uScan, dd) * c.a;
  }
  outColor = vec4(c.rgb, c.a * uOpacity);
}`;
export function depthPlane(map, depth, o = {}) {
  const seg = o.seg || [160, 240];
  const geo = new THREE.PlaneGeometry(1, 1, seg[0], seg[1]);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uMap: { value: map }, uDepth: { value: depth || map }, uUseDepth: { value: depth ? 1 : 0 }, uClamp: { value: new THREE.Vector2(...(o.clamp || [0, 1])) },
      uDNear: { value: o.near ?? 4 }, uDFar: { value: o.far ?? 14 }, uFrame: { value: new THREE.Vector2(1, 1) }, uOffset: { value: new THREE.Vector2(0, 0) },
      uRect: { value: new THREE.Vector4(...(o.rect || [0, 0, 1, 1])) }, uOpacity: { value: 1 }, uFocus: { value: 8 }, uDof: { value: 0 },
      uSlice: { value: new THREE.Vector2(...(o.slice || [0, 0])) }, uNearFade: { value: 0.6 }, uTint: { value: new THREE.Color(1, 1, 1) }, uBright: { value: 1 }, uSat: { value: 1 },
      uEdge: { value: new THREE.Vector2(...(o.edge || [0, 0])) }, uScan: { value: -1 }, uScanColor: { value: new THREE.Color('#9fdcff') },
    },
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = o.order ?? 0;
  return m;
}

// a flat textured quad standing at distance D on the frame (puppet, title letters): rect = [x, y, w, h] in frame units
const FLAT_FRAG = `
precision highp float;
uniform sampler2D uMap; uniform float uOpacity; uniform float uBlur; uniform vec3 uTint; uniform float uPremul;
in vec2 vUv; out vec4 outColor;
void main() { vec4 c = texture(uMap, vUv, uBlur); if (uPremul > 0.5 && c.a > 0.0) c.rgb /= c.a; outColor = vec4(c.rgb * uTint, c.a * uOpacity); }`;
const FLAT_VERT = `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export function flatMaterial(map, o = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: FLAT_VERT, fragmentShader: FLAT_FRAG, transparent: true, depthTest: false, depthWrite: false,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMap: { value: map }, uOpacity: { value: 1 }, uBlur: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uPremul: { value: o.premul ? 1 : 0 } },
  });
}

// ---------- text drawn into a texture (fonts must be loaded first) ----------
export function textTexture(text, { font = '900 200px Unbounded', color = '#fff', pad = 0.18, stroke = null, strokeWidth = 0, glow = null, letterSpacing = 0 } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = font; if (letterSpacing) g.letterSpacing = letterSpacing + 'px';
  const m = g.measureText(text), size = parseFloat(font.match(/(\d+(?:\.\d+)?)px/)[1]);
  const w = Math.ceil(m.width + size * pad * 2), h = Math.ceil(size * (1 + pad * 2));
  c.width = w; c.height = h;
  g.font = font; if (letterSpacing) g.letterSpacing = letterSpacing + 'px';
  g.textBaseline = 'middle'; g.textAlign = 'center';
  if (glow) { g.shadowColor = glow; g.shadowBlur = size * 0.12; }
  if (stroke) { g.lineWidth = strokeWidth; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(text, w / 2, h / 2 + size * 0.04); }
  if (color) { g.fillStyle = color; g.fillText(text, w / 2, h / 2 + size * 0.04); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  return { tex: t, aspect: w / h, w, h };
}

// ---------- particles: points spread through depth, drifting and twinkling (deterministic in t) ----------
const P_VERT = `
uniform float uTime; uniform float uScale; uniform vec3 uBox; uniform vec3 uVel; uniform float uSize;
in vec3 aSeed; in vec3 aCol; in float aSize;
out vec3 vCol; out float vTw; out float vA;
void main() {
  vec3 p = position + uVel * uTime * (0.6 + aSeed.x * 0.8);
  p.x += sin(uTime * (0.3 + aSeed.y) + aSeed.z * 6.28) * 0.15 * uBox.x * 0.05;
  p = mod(p + uBox * 0.5, uBox) - uBox * 0.5;     // wrap inside the box
  p.z -= uBox.z * 0.5;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  gl_PointSize = uSize * aSize * uScale / max(dist, 0.3);
  vTw = 0.55 + 0.45 * sin(uTime * (1.0 + aSeed.y * 2.5) + aSeed.x * 40.0);
  vCol = aCol;
  vA = smoothstep(0.4, 1.6, dist);
}`;
const P_FRAG = `
precision highp float;
uniform float uOpacity; uniform float uKind;
in vec3 vCol; in float vTw; in float vA; out vec4 outColor;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a;
  if (uKind > 1.5) {            // rain: a thin vertical streak
    a = smoothstep(0.06, 0.0, abs(q.x)) * smoothstep(0.5, 0.1, abs(q.y)) * 0.9;
  } else if (uKind > 0.5) {     // sparkle: soft core and a four-point glint
    float r = length(q);
    a = exp(-r * r * 60.0) + (smoothstep(0.03, 0.0, abs(q.x)) + smoothstep(0.03, 0.0, abs(q.y))) * smoothstep(0.5, 0.0, r) * 0.6;
  } else {                      // dust / bokeh: soft disc
    float r = length(q);
    a = smoothstep(0.5, 0.1, r) * 0.8;
  }
  outColor = vec4(vCol, clamp(a * vTw * vA * uOpacity, 0.0, 1.0));
}`;
export function particles({ count = 400, box = [20, 30, 24], vel = [0, 0.25, 0], size = 26, colors = ['#ffffff', '#f2d08a', '#9fdcff'], kind = 'sparkle', seed = 3 } = {}) {
  let s = seed >>> 0 || 1; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pos = new Float32Array(count * 3), sd = new Float32Array(count * 3), col = new Float32Array(count * 3), sz = new Float32Array(count);
  const cs = colors.map(c => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    pos.set([(r() - 0.5) * box[0], (r() - 0.5) * box[1], (r() - 0.5) * box[2]], i * 3);
    sd.set([r(), r(), r()], i * 3);
    const c = cs[Math.floor(r() * cs.length)]; col.set([c.r, c.g, c.b], i * 3);
    sz[i] = 0.35 + Math.pow(r(), 3) * 1.6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 3));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: P_VERT, fragmentShader: P_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uBox: { value: new THREE.Vector3(...box) }, uVel: { value: new THREE.Vector3(...vel) }, uSize: { value: size }, uOpacity: { value: 1 }, uKind: { value: kind === 'rain' ? 2 : kind === 'sparkle' ? 1 : 0 } },
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  return pts;
}

// ---------- composite: scene A → (gl-transition) → scene B, then finishing ----------
const QUAD_VERT = `out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`;
// the gl-transitions format: implement vec4 transition(vec2 uv) with getFromColor / getToColor, progress, ratio.
// Each transition is one .glsl file whose parameters are uniforms with their defaults in a "// = value" comment.
const GLSL = new Map();
export async function loadTransitions(names) {
  await Promise.all(names.map(async n => { if (!GLSL.has(n)) GLSL.set(n, await (await fetch(new URL(`../node_modules/gl-transitions/transitions/${n}.glsl`, import.meta.url))).text()); }));
}
function transitionMaterial(name, params = {}) {
  const src = GLSL.get(name);
  if (!src) throw new Error(`gl-transition ${name} not loaded`);
  const uniforms = { uFrom: { value: null }, uTo: { value: null }, progress: { value: 0 }, ratio: { value: 1 } };
  for (const m of src.matchAll(/^\s*uniform\s+(\w+)\s+(\w+)\s*;\s*\/\/\s*=\s*(.+)$/gm)) {
    const [, type, key, def] = m;
    let v = key in params ? params[key] : (type === 'bool' ? /true/.test(def) : type.startsWith('ivec') || type.startsWith('vec') ? (def.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number) : Number(def.match(/-?\d*\.?\d+(?:e-?\d+)?/)?.[0] ?? 0));
    if (Array.isArray(v)) { if (v.length === 1) v = Array(Number(type.slice(-1))).fill(v[0]); v = v.length === 2 ? new THREE.Vector2(...v) : v.length === 3 ? new THREE.Vector3(...v) : new THREE.Vector4(...v); }
    uniforms[key] = { value: v };
  }
  const body = src.replace(/^\s*precision[^;]*;/gm, '');
  const frag = `precision highp float;
uniform sampler2D uFrom; uniform sampler2D uTo; uniform float progress; uniform float ratio;
vec4 getFromColor(vec2 uv) { return texture(uFrom, uv); }
vec4 getToColor(vec2 uv) { return texture(uTo, uv); }
${body}
in vec2 vUv; out vec4 outColor;
void main() { outColor = transition(vUv); }`;
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
}
const POST_FRAG = `
precision highp float;
uniform sampler2D uTex; uniform float uCA; uniform float uTime; uniform float uGrain; uniform float uScan; uniform vec2 uRes; uniform float uVig; uniform float uFlash;
in vec2 vUv; out vec4 outColor;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec2 d = (vUv - 0.5);
  vec2 off = d * uCA;                       // chromatic aberration grows toward the edges
  vec3 c = vec3(texture(uTex, vUv + off).r, texture(uTex, vUv).g, texture(uTex, vUv - off).b);
  float v = 1.0 - uVig * smoothstep(0.35, 0.95, length(d * vec2(1.0, 0.85)) * 1.25);
  c *= v;
  c += uFlash;
  float n = hash(vUv * uRes + fract(uTime * 7.13) * 91.7) - 0.5;
  c += n * uGrain;
  c *= 1.0 - uScan * (0.5 + 0.5 * sin(vUv.y * uRes.y * 3.14159 * 0.5));
  outColor = vec4(c, 1.0);
}`;
export class Composer {
  constructor(renderer) {
    this.r = renderer;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    this.quad.frustumCulled = false;
    this.qscene = new THREE.Scene(); this.qscene.add(this.quad); this.qcam = new THREE.Camera();
    this.rt = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.UnsignedByteType }));
    this.trans = new Map();
    this.post = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD_VERT, fragmentShader: POST_FRAG, depthTest: false, depthWrite: false,
      uniforms: { uTex: { value: null }, uCA: { value: 0 }, uTime: { value: 0 }, uGrain: { value: 0.06 }, uScan: { value: 0.035 }, uRes: { value: new THREE.Vector2(1, 1) }, uVig: { value: 0.35 }, uFlash: { value: 0 } } });
  }
  setSize(w, h) { for (const t of this.rt) t.setSize(w, h); this.post.uniforms.uRes.value.set(w, h); this.w = w; this.h = h; }
  transition(name, params) { const k = name + JSON.stringify(params || {}); if (!this.trans.has(k)) this.trans.set(k, transitionMaterial(name, params)); return this.trans.get(k); }
  // a: { scene, camera }, b: optional, p: 0..1, name: gl-transition, fx: { ca, time, grain, scan, vig, flash }
  render(a, b, p, name, params, fx = {}) {
    const r = this.r;
    r.setRenderTarget(this.rt[0]); r.setClearColor(a.clear ?? 0x05060d, 1); r.clear(); r.render(a.scene, a.camera);
    let src = this.rt[0];
    if (b && p > 0) {
      r.setRenderTarget(this.rt[1]); r.setClearColor(b.clear ?? 0x05060d, 1); r.clear(); r.render(b.scene, b.camera);
      const m = this.transition(name, params);
      m.uniforms.uFrom.value = this.rt[0].texture; m.uniforms.uTo.value = this.rt[1].texture; m.uniforms.progress.value = p; m.uniforms.ratio.value = this.w / this.h;
      this.quad.material = m; r.setRenderTarget(this.rt[2]); r.render(this.qscene, this.qcam); src = this.rt[2];
    }
    const u = this.post.uniforms;
    u.uTex.value = src.texture; u.uCA.value = fx.ca || 0; u.uTime.value = fx.time || 0; u.uGrain.value = fx.grain ?? 0.06; u.uScan.value = fx.scan ?? 0.035; u.uVig.value = fx.vig ?? 0.35; u.uFlash.value = fx.flash || 0;
    this.quad.material = this.post; r.setRenderTarget(null); r.render(this.qscene, this.qcam);
  }
}

// camera framing: the frame (an image of aspect fa) covers the viewport at unit distance
export function coverFrame(camera, fa, focusY = 0.5) {
  const vh = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), vw = vh * camera.aspect;
  const fh = Math.max(vh, vw / fa), fw = fh * fa;
  // focusY: which part of a frame taller than the screen stays in view (0 top … 1 bottom)
  const oy = (fh - vh) * (focusY - 0.5);
  return { fw, fh, ox: 0, oy, vw, vh };
}

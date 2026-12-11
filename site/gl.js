// WebGL pieces of the official site (Three.js): the picture as a surface in depth that tears instead of stretching,
// lit by the pointer (Nano Banana 3 depth maps), its point cloud, particles at many depths, text planes, and the composite that runs a
// gl-transition between two scenes and finishes the frame (chromatic aberration on fast scroll, grain, scanlines).
import * as THREE from 'three';

export { THREE };
const loader = new THREE.TextureLoader();
export const loadTex = url => new Promise((res, rej) => loader.load(url, t => { t.anisotropy = 8; res(t); }, undefined, rej));

// ---------- the picture as a surface in depth ----------
// The picture is laid out on a "frame" at unit distance from the camera (uFrame: size, uOffset: centre). Every
// vertex sits at the distance its depth asks for (white = uDNear, black = uDFar) and is scaled by it, so from the
// camera's rest position the picture lands exactly where it would as a flat image; when the camera moves, near
// things move more than far ones, per pixel.
// Where the depth jumps, a surface would stretch across the gap (the rubbery look of cheap 2.5D). It tears there
// instead: a triangle that covers much more of the screen than it did at rest fades out, and the layers behind
// show through (site/ldi.mjs: the same picture with its near things repainted from what was behind them).
// Light: a point light (the pointer) shades the picture with normals from the depth map and glints, and its
// shadows are marched through the depth map from each pixel to the light; the puppet's cut-out casts one too.
// Reveal: nearest first, the picture appears from near to far behind a glowing contour (uReveal 1 → 0).
// Each vertex's depth: on a smooth surface, the average around it (the depth map's noise would make surfaces
// shimmer as the camera moves); at an edge, snapped to the near or the far side, whichever it is closer to, so
// no vertex hangs in the air between the two (those make thin stretched streaks that are not torn).
const RELIEF_VERT = `
uniform sampler2D uDepth; uniform vec2 uDTexel; uniform float uDNear; uniform float uDFar; uniform vec2 uFrame; uniform vec2 uOffset;
out vec2 vUv; out vec2 vRest; out vec3 vPos;
float vertexDepth(vec2 uv) {
  float c = textureLod(uDepth, uv, 0.0).r, lo = c, hi = c, sum = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    float v = textureLod(uDepth, uv + vec2(float(i), float(j)) * uDTexel * 1.5, 0.0).r;
    lo = min(lo, v); hi = max(hi, v); sum += v;
  }
  if (hi - lo < 0.035) return sum / 9.0;
  return c - lo < hi - c ? lo : hi;
}
void main() {
  vUv = uv;
  float D = mix(uDFar, uDNear, vertexDepth(uv));
  vec2 f = (uv - 0.5) * uFrame + uOffset;
  vRest = f;
  vec4 wp = modelMatrix * vec4(f * D, -D, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const RELIEF_FRAG = `
precision highp float;
uniform sampler2D uMap; uniform sampler2D uDepth; uniform vec2 uTexel; uniform float uDNear; uniform float uDFar; uniform vec2 uFrame; uniform vec2 uOffset;
uniform float uOpacity; uniform float uFocus; uniform float uDof; uniform vec3 uTint; uniform float uBright; uniform float uSat;
uniform vec2 uSlice; uniform vec2 uEdge; uniform sampler2D uMask; uniform float uUseMask;
uniform float uTear; uniform float uPxPerUnit; uniform float uReveal; uniform vec3 uScanColor;
uniform vec3 uLightPos; uniform vec3 uLightColor; uniform float uLightK; uniform float uLightR; uniform float uAmbient; uniform float uSpec; uniform vec3 uCam;
uniform float uShadow; uniform sampler2D uPup; uniform vec4 uPupRect; uniform float uPupZ; uniform float uPupShadow;
in vec2 vUv; in vec2 vRest; in vec3 vPos; out vec4 outColor;
float dAt(vec2 uv, float lod) { return textureLod(uDepth, uv, lod).r; }
float distOf(float d) { return mix(uDFar, uDNear, d); }
vec3 posAt(vec2 uv, float lod) { float D = distOf(dAt(uv, lod)); return vec3(((uv - 0.5) * uFrame + uOffset) * D, -D); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  float d = dAt(vUv, 0.0);
  float a = 1.0;
  // slices: soft where they start, and the one below runs on, opaque, under that soft edge (were both soft
  // there, the layers behind would show through the seam)
  if (uSlice.x > 0.0) a *= smoothstep(uSlice.x - 0.008, uSlice.x + 0.008, d);
  if (uSlice.y < 1.0) a *= step(d, uSlice.y + 0.012);
  if (uEdge.y > 0.0) a *= smoothstep(uEdge.x, uEdge.y, abs(vUv.x - 0.5));
  if (uUseMask > 0.5) a *= texture(uMask, vUv).a;
  a *= smoothstep(uReveal - 0.012, uReveal + 0.012, d);               // nearest first
  if (uTear > 0.5) {
    // how much of the picture (at rest) one screen pixel covers: 1 where nothing stretches, ≪ 1 across a gap
    vec2 ex = dFdx(vRest) * uPxPerUnit, ey = dFdy(vRest) * uPxPerUnit;
    a *= smoothstep(0.4, 0.7, abs(ex.x * ey.y - ex.y * ey.x));
  }
  if (a < 0.004) discard;
  // depth of field: farther from the focus distance, blurrier (a mip bias)
  float bias = uDof * abs(distOf(d) - uFocus) / max(uFocus, 0.001);
  vec3 albedo = texture(uMap, vUv, min(bias, 4.0)).rgb;
  vec3 col = albedo * uAmbient;
  float recv = smoothstep(0.07, 0.2, d);   // the sky is at infinity: the light neither reaches it nor shades it
  if (uLightK > 0.0 && recv > 0.0) {
    vec3 P = posAt(vUv, 0.0);
    vec3 L = uLightPos - P; float dist = length(L); vec3 l = L / dist;
    float att = 1.0 / (1.0 + (dist / uLightR) * (dist / uLightR));
    if (uLightK * att > 0.015) {   // far from the light it adds nothing worth the work
    // normals from a softened depth map, so edges catch the light as a rim instead of a seam
    vec2 e = uTexel * 8.0;
    vec3 dx = posAt(vUv + vec2(e.x, 0.0), 3.2) - posAt(vUv - vec2(e.x, 0.0), 3.2);
    vec3 dy = posAt(vUv + vec2(0.0, e.y), 3.2) - posAt(vUv - vec2(0.0, e.y), 3.2);
    vec3 N = normalize(mix(normalize(cross(dx, dy)), vec3(0.0, 0.0, 1.0), 0.25));
    float diff = max((dot(N, l) + 0.25) / 1.25, 0.0);
    vec3 V = normalize(uCam - P), Hh = normalize(l + V);
    float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
    float spec = pow(max(dot(N, Hh), 0.0), 28.0) * smoothstep(0.4, 0.9, lum);
    float occ = 0.0;
    if (uShadow > 0.5 && uLightK * att > 0.06) {
      // from a little off the surface (no self-shadowing), with a fixed offset (noise reads as grain on lit things)
      vec3 P0 = P + N * 0.18;
      float j = 0.5 + 0.35 * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5);   // a little interleaved jitter: no bands
      for (int i = 0; i < SHADOW_STEPS; i++) {
        float s = (float(i) + j) / float(SHADOW_STEPS);
        vec3 Q = mix(P0, uLightPos, 0.03 + s * 0.94);
        float dq = -Q.z;
        vec2 quv = (Q.xy / dq - uOffset) / uFrame + 0.5;
        if (quv.x < 0.0 || quv.x > 1.0 || quv.y < 0.0 || quv.y > 1.0) break;
        float g = dq - distOf(dAt(quv, 0.0));   // > 0: something nearer stands between this point and the light
        occ = max(occ, smoothstep(0.12, 0.5, g) * (1.0 - smoothstep(1.6, 3.2, g)));
      }
      if (uPupShadow > 0.0) {                    // her cut-out, where the ray crosses her plane
        float k = (-uPupZ - P.z) / (uLightPos.z - P.z);
        if (k > 0.0 && k < 1.0) {
          vec2 X = mix(P, uLightPos, k).xy, puv = (X - uPupRect.xy) / uPupRect.zw + 0.5;
          if (puv.x > 0.0 && puv.x < 1.0 && puv.y > 0.0 && puv.y < 1.0) occ = max(occ, textureLod(uPup, puv, 3.0).a * uPupShadow);
        }
      }
    }
    float sh = 1.0 - occ * 0.88;
    col += recv * (albedo * uLightColor * (uLightK * diff * att * sh) + uLightColor * (uSpec * spec * att * sh));
    }
  }
  float l2 = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l2), col, uSat) * uTint * uBright;
  // the reveal's contour of light
  col += uScanColor * smoothstep(0.009, 0.0, abs(d - uReveal)) * step(0.001, uReveal) * step(uReveal, 0.999) * 0.75;
  outColor = vec4(col, a * uOpacity);
}`;
export function reliefPlane(map, depth, o = {}) {
  const img = map.image, cell = o.cell || 4;
  const geo = new THREE.PlaneGeometry(1, 1, Math.round(img.width / cell), Math.round(img.height / cell));
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: RELIEF_VERT, fragmentShader: RELIEF_FRAG.replace(/SHADOW_STEPS/g, String(o.steps || 20)),
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uMap: { value: map }, uDepth: { value: depth }, uTexel: { value: new THREE.Vector2(1 / img.width, 1 / img.height) }, uDTexel: { value: new THREE.Vector2(1 / depth.image.width, 1 / depth.image.height) },
      uDNear: { value: o.near ?? 5 }, uDFar: { value: o.far ?? 26 }, uFrame: { value: new THREE.Vector2(1, 1) }, uOffset: { value: new THREE.Vector2(0, 0) },
      uOpacity: { value: 1 }, uFocus: { value: 8 }, uDof: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uBright: { value: 1 }, uSat: { value: 1 },
      uSlice: { value: new THREE.Vector2(...(o.slice || [0, 1])) }, uEdge: { value: new THREE.Vector2(...(o.edge || [0, 0])) },
      uMask: { value: o.mask || map }, uUseMask: { value: o.mask ? 1 : 0 },
      uTear: { value: o.tear === false ? 0 : 1 }, uPxPerUnit: { value: 1000 }, uReveal: { value: 0 }, uScanColor: { value: new THREE.Color('#9fdcff') },
      uLightPos: { value: new THREE.Vector3(0, 0, -6) }, uLightColor: { value: new THREE.Color('#ffd9a0') }, uLightK: { value: 0 }, uLightR: { value: 5 }, uAmbient: { value: 1 }, uSpec: { value: 0.6 }, uCam: { value: new THREE.Vector3() },
      uShadow: { value: o.shadow ? 1 : 0 }, uPup: { value: o.pup || map }, uPupRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uPupZ: { value: 10 }, uPupShadow: { value: 0 },
    },
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = o.order ?? 0;
  return m;
}

// the same picture as a cloud of points (the intro): each point at its pixel's depth, drifting in from scattered
// positions, gone wherever the picture itself has been revealed
const PTS_VERT = `
uniform sampler2D uDepth; uniform sampler2D uMap; uniform float uDNear; uniform float uDFar; uniform vec2 uFrame; uniform vec2 uOffset;
uniform float uCell; uniform vec2 uCellUv; uniform float uPxPerUnit; uniform float uReveal; uniform float uAppear;
in vec2 aUv; in float aSeed;
out vec3 vCol; out float vA;
void main() {
  vec2 uv = aUv + (vec2(fract(aSeed * 13.7), fract(aSeed * 29.3)) - 0.5) * uCellUv;   // jittered: no screen-door grid
  float d = textureLod(uDepth, uv, 0.0).r, D = mix(uDFar, uDNear, d);
  vec3 p = vec3(((uv - 0.5) * uFrame + uOffset) * D, -D);
  float k = clamp((uAppear - aSeed * 0.55) / 0.45, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
  p += (1.0 - k) * vec3(sin(aSeed * 91.7), cos(aSeed * 53.3) * 0.6, -3.0 * fract(aSeed * 7.13)) * (0.4 + 0.08 * D);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, uCell * D / -mv.z * uPxPerUnit * 0.95);
  vCol = textureLod(uMap, uv, 1.0).rgb;
  vA = k * (1.0 - smoothstep(uReveal - 0.012, uReveal + 0.012, d));
}`;
const PTS_FRAG = `precision highp float; uniform float uOpacity; in vec3 vCol; in float vA; out vec4 outColor;
void main() { vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.32, max(abs(q.x), abs(q.y))); if (a * vA < 0.01) discard; outColor = vec4(min(vec3(1.0), vCol * 1.15 + 0.03), a * vA * uOpacity); }`;
export function reliefPoints(map, depth, o = {}) {
  const img = map.image, cols = Math.round(img.width / (o.stride || 4)), rows = Math.round(img.height / (o.stride || 4));
  const uv = new Float32Array(cols * rows * 2), seed = new Float32Array(cols * rows);
  let s = 7; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) { uv[i * 2] = (x + 0.5) / cols; uv[i * 2 + 1] = 1 - (y + 0.5) / rows; seed[i] = r(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
  geo.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: PTS_VERT, fragmentShader: PTS_FRAG, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uMap: { value: map }, uDepth: { value: depth }, uDNear: { value: o.near ?? 5 }, uDFar: { value: o.far ?? 26 }, uFrame: { value: new THREE.Vector2(1, 1) }, uOffset: { value: new THREE.Vector2() },
      uCell: { value: 1 / cols }, uCellUv: { value: new THREE.Vector2(1 / cols, 1 / rows) }, uPxPerUnit: { value: 1000 }, uReveal: { value: 1.05 }, uAppear: { value: 0 }, uOpacity: { value: 1 } },
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = o.order ?? 5;
  pts.userData.count = cols * rows;
  return pts;
}

// a small light you can see: a soft glow and a four-point glint (additive), standing where the light is
const GLOW_FRAG = `precision highp float; uniform vec3 uColor; uniform float uOpacity; uniform float uTime; in vec2 vUv; out vec4 outColor;
void main() { vec2 q = vUv - 0.5; float r = length(q);
  float g = exp(-r * r * 160.0) * 0.75 + exp(-r * r * 16.0) * 0.2;
  float rot = uTime * 0.4; vec2 qr = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * q;
  g += (smoothstep(0.008, 0.0, abs(qr.x)) * smoothstep(0.45, 0.0, abs(qr.y)) + smoothstep(0.008, 0.0, abs(qr.y)) * smoothstep(0.45, 0.0, abs(qr.x))) * 0.4;
  outColor = vec4(uColor * g * uOpacity, 1.0); }`;
export function lightGlow(color = '#ffd9a0') {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: GLOW_FRAG,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 }, uTime: { value: 0 } } }));
  m.frustumCulled = false; return m;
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

// Film look: the finishing that makes a cut-out character sit in a lit world.
//   rim light   a coloured edge light on the puppet from the scene's light sources (custom shader)
//   bloom       highlights glow (pixi-filters AdvancedBloomFilter)
//   grade       contrast / saturation / gamma / colour balance (pixi-filters AdjustmentFilter)
//   depth blur  far layers out of focus (pixi-filters KawaseBlurFilter)
//   particles   bokeh, sparkles, dust, rain, petals — positions are a pure function of time, so renders repeat
//   vignette + grain (pixi-filters OldFilmFilter with sepia and scratches off; grain seeded by the frame)
// Everything is described in film.fx / actor.rim / layer.blur; see docs/FILM.md.
import { Filter, GlProgram, Container, Sprite, Texture } from '../vendor/pixi.min.mjs';
import { AdvancedBloomFilter, AdjustmentFilter, KawaseBlurFilter, OldFilmFilter } from '../vendor/pixi-filters.mjs';

const VERT = `in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}
vec2 filterTextureCoord(void) { return aPosition * (uOutputFrame.zw * uInputSize.zw); }
void main(void) { gl_Position = filterVertexPosition(); vTextureCoord = filterTextureCoord(); }`;

// Two rim lights: light comes FROM direction d, so an edge is lit where the puppet ends on that side.
const RIM_FRAG = `in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform vec2 uDir1; uniform vec3 uCol1; uniform float uW1; uniform float uS1;
uniform vec2 uDir2; uniform vec3 uCol2; uniform float uW2; uniform float uS2;
float edge(vec2 dir, float w) {
  float a = 0.0;
  for (int i = 1; i <= 8; i++) a += texture(uTexture, vTextureCoord + dir * uInputSize.zw * w * float(i) / 8.0).a;
  return 1.0 - a / 8.0;
}
void main(void) {
  vec4 c = texture(uTexture, vTextureCoord);
  vec3 add = vec3(0.0);
  if (uS1 > 0.0) add += uCol1 * uS1 * edge(uDir1, uW1);
  if (uS2 > 0.0) add += uCol2 * uS2 * edge(uDir2, uW2);
  // only on what is solid: a see-through glow (a flame's light) and the faint seam where two parts meet inside it are
  // not an edge of the figure (lit, they drew the outline of the box the flame was cut in)
  finalColor = vec4(c.rgb + add * c.a * smoothstep(0.55, 1.0, c.a), c.a);
}`;

const hex = c => { const n = typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const norm = ([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

// rim: [{ from: [x, y] (direction the light comes from, screen space), color, width (px), strength }]
export function rimFilter(rims) {
  const r = (rims || []).slice(0, 2);
  const u = {};
  [0, 1].forEach(i => {
    const R = r[i] || { from: [1, 0], color: '#ffffff', width: 1, strength: 0 };
    u[`uDir${i + 1}`] = { value: norm(R.from), type: 'vec2<f32>' };
    u[`uCol${i + 1}`] = { value: hex(R.color || '#ffffff'), type: 'vec3<f32>' };
    u[`uW${i + 1}`] = { value: R.width ?? 8, type: 'f32' };
    u[`uS${i + 1}`] = { value: R.strength ?? 0.8, type: 'f32' };
  });
  return new Filter({ glProgram: GlProgram.from({ vertex: VERT, fragment: RIM_FRAG, name: 'rim-light' }), resources: { rimUniforms: u }, padding: 0 });
}

export function blurFilter(strength) { return new KawaseBlurFilter({ strength, quality: 5, clamp: true }); }

// whole-frame finishing: grade → bloom → vignette/grain
export function finishFilters(fx = {}) {
  const out = [];
  if (fx.grade) { const g = fx.grade; out.push(new AdjustmentFilter({ gamma: g.gamma ?? 1, contrast: g.contrast ?? 1, saturation: g.saturation ?? 1, brightness: g.brightness ?? 1, red: g.red ?? 1, green: g.green ?? 1, blue: g.blue ?? 1 })); }
  if (fx.bloom) { const b = fx.bloom; out.push(new AdvancedBloomFilter({ threshold: b.threshold ?? 0.6, bloomScale: b.strength ?? 0.8, brightness: b.brightness ?? 1, blur: b.blur ?? 8, quality: 6 })); }
  let film = null;
  if (fx.vignette || fx.grain) {
    film = new OldFilmFilter({ sepia: 0, scratch: 0, scratchDensity: 0, noise: fx.grain ?? 0, noiseSize: 1, vignetting: fx.vignette ?? 0, vignettingAlpha: fx.vignetteAlpha ?? 0.7, vignettingBlur: 0.35, seed: 0.5 });
    out.push(film);
  }
  return { filters: out, frame: f => { if (film) film.seed = ((f * 0.61803398875) % 1); } };
}

// ---------- particles ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const texCache = {};
export function particleTexture(kind) {
  if (texCache[kind]) return texCache[kind];
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  if (kind === 'sparkle') {
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(255,255,255,0.8)'); r.addColorStop(0.4, 'rgba(255,255,255,0.08)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[S, 3], [3, S]]) { const l = g.createLinearGradient(w > h ? 0 : S / 2, w > h ? S / 2 : 0, w > h ? S : S / 2, w > h ? S / 2 : S); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,0.95)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect((S - w) / 2, (S - h) / 2, w, h); }
  } else if (kind === 'rain') {
    const l = g.createLinearGradient(0, 0, 0, S); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = l; g.fillRect(S / 2 - 1.5, 0, 3, S);
  } else if (kind === 'petal') {
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(S / 2, S / 2, S * 0.42, S * 0.22, 0.5, 0, Math.PI * 2); g.fill();
  } else { // bokeh / dust: soft disc
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    const hard = kind === 'bokeh';
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(hard ? 0.72 : 0.3, `rgba(255,255,255,${hard ? 0.75 : 0.35})`); r.addColorStop(hard ? 0.86 : 1, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
  }
  return (texCache[kind] = Texture.from(c));
}

// spec: { kind: 'bokeh'|'sparkle'|'dust'|'rain'|'petal', count, colors: ['#fff'], size: [min, max] px,
//         speed: [vx, vy] px/s, spread: 0..1 (speed variety), twinkle: Hz, alpha: [min, max], seed, blend: 'add'|'normal' }
//         t: [t0, t1] (any kind): when they are there (they fade in and out over 0.6 s at its ends)
// kind 'moth': a picture's own moth (src: a sprite, the player loads it) rising out of an area: [x, y, w, h] (film px),
//   each one living life: [min, max] s, fading in and out, beating its wings (flap: beats/s) and drifting.
//   Each comes back from another spot of the area
export class Particles extends Container {
  constructor(spec, W, H) {
    super();
    this.spec = spec; this.W = W; this.H = H;
    const r = rng(spec.seed || 11), cols = (spec.colors || ['#ffffff']).map(c => parseInt(String(c).replace('#', ''), 16));
    const [s0, s1] = spec.size || [6, 18], [a0, a1] = spec.alpha || [0.35, 0.9], [vx, vy] = spec.speed || [0, -20], sp = spec.spread ?? 0.5;
    this.p = [];
    const moth = spec.kind === 'moth';
    for (let i = 0; i < (spec.count || 40); i++) {
      const s = new Sprite(moth ? spec.texture : particleTexture(spec.kind || 'bokeh')); s.anchor.set(0.5);
      s.tint = cols[Math.floor(r() * cols.length)]; s.blendMode = spec.blend === 'normal' ? 'normal' : 'add';
      const size = s0 + (s1 - s0) * r() ** 1.6;
      const q = { s, x0: r() * W, y0: r() * H, vx: vx * (1 - sp + 2 * sp * r()), vy: vy * (1 - sp + 2 * sp * r()), size, a: a0 + (a1 - a0) * r(), ph: r() * 6.283, tw: (spec.twinkle ?? 0.6) * (0.6 + 0.8 * r()), sway: (spec.sway ?? 12) * r(), rot: (r() - 0.5) * 2 };
      if (moth) { const [l0, l1] = spec.life || [3, 5]; Object.assign(q, { i, k: size / spec.texture.width, life: l0 + (l1 - l0) * r(), off: r(), flap: (spec.flap ?? 3) * (0.75 + 0.5 * r()) }); }
      else if (spec.kind === 'rain') s.scale.set(size / 128 * 0.4, size / 128 * 3); else s.scale.set(size / 128);
      this.addChild(s); this.p.push(q);
    }
  }
  at(t) {
    const { W, H } = this, m = 80, [t0, t1] = this.spec.t || [-1e9, 1e9];
    const win = Math.max(0, Math.min(1, (t - t0) / 0.6, (t1 - t) / 0.6));   // spec.t: [t0, t1], any kind: fades in and out at its ends
    this.visible = win > 0;
    if (this.spec.kind === 'moth') {
      const [ax, ay, aw, ah] = this.spec.area || [0, H * 0.6, W, H * 0.4], fr = v => v - Math.floor(v);
      for (const q of this.p) {
        const c = t / q.life + q.off, n = Math.floor(c), u = c - n, age = u * q.life;
        const x0 = ax + fr(Math.sin(n * 12.9898 + q.i * 78.233) * 43758.5453) * aw, y0 = ay + fr(Math.sin(n * 39.346 + q.i * 11.135) * 24634.634) * ah;
        q.s.position.set(x0 + q.vx * age + Math.sin(age * 1.3 + q.ph) * q.sway, y0 + q.vy * age);
        q.s.alpha = q.a * win * Math.pow(Math.sin(Math.PI * u), 0.8);
        q.s.scale.set(q.k * (0.18 + 0.82 * Math.abs(Math.cos(age * q.flap * Math.PI + q.ph))), q.k);
        q.s.rotation = 0.18 * Math.sin(age * 0.9 + q.ph) + q.vx * 0.004;
      }
      return;
    }
    for (const q of this.p) {
      const x = q.x0 + q.vx * t + Math.sin(t * 0.7 + q.ph) * q.sway, y = q.y0 + q.vy * t;
      q.s.position.set(((x % (W + 2 * m)) + (W + 2 * m)) % (W + 2 * m) - m, ((y % (H + 2 * m)) + (H + 2 * m)) % (H + 2 * m) - m);
      q.s.alpha = q.a * win * (this.spec.twinkle === 0 ? 1 : 0.55 + 0.45 * Math.sin(t * q.tw * 6.283 + q.ph));
      if (this.spec.kind === 'petal' || this.spec.kind === 'sparkle') q.s.rotation = q.rot * t + q.ph;
    }
  }
}

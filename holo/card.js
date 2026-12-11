// Holo trading card: a live puppet (it blinks, breathes, talks) inside a card whose foil reacts to the angle.
// The card face is drawn into a texture every frame (art layers with parallax, the puppet, the frame and text),
// then mapped onto a perspective-projected grid and shaded: rainbow diffraction that slides with the tilt,
// glitter that flashes at certain angles, a moving glare, rounded corners. The character itself gets little foil.
// Used by the film player (film.cards) and by holo/index.html (mouse / phone gyro).
import { Container, Mesh, MeshGeometry, Shader, RenderTexture, Graphics, Text, Sprite, FillGradient, BlurFilter, UniformGroup } from '../vendor/pixi.min.mjs';
import { DEFAULT_PARAMS, lifeAt, lifeTrack } from '../runtime/puppet.js';

const VERT = `in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

const FRAG = `precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uChar;
uniform vec2 uTilt;
uniform float uFoil;
uniform float uGlitter;
uniform float uGlare;
uniform float uPattern;
uniform vec2 uSize;
uniform float uRadius;
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec4 c = texture(uTexture, vUV);
  float ch = texture(uChar, vUV).a;
  vec2 p = vUV * uSize;
  vec2 q = abs(p - uSize * 0.5) - (uSize * 0.5 - vec2(uRadius));
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  float inside = 1.0 - smoothstep(-1.0, 1.0, d);
  vec3 col = c.a > 0.001 ? c.rgb / c.a : vec3(0.0);
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float ang = clamp(length(uTilt) * 1.6, 0.0, 1.0);
  // diffraction foil: the hue slides across the card as it turns
  float band = (vUV.x * 0.8 + vUV.y * 1.3) * 1.5 + uTilt.x * 1.5 - uTilt.y * 1.1;
  vec3 rb = hue(fract(band));
  float lines = 0.5 + 0.5 * sin((vUV.x * 0.7 - vUV.y) * 260.0 + uTilt.x * 24.0);
  float foil = uFoil * (1.0 - ch * 0.85) * (0.3 + 0.7 * ang) * mix(1.0, 0.55 + 0.45 * lines, uPattern);
  col = mix(col, col + rb * (0.2 + lum * 0.8) * 0.85, foil);
  // glitter: tiny cells that catch the light at their own angle
  vec2 cell = floor(p / 4.0);
  float h = hash(cell);
  float spark = step(0.994, h) * pow(max(0.0, sin(h * 91.0 + uTilt.x * 17.0 + uTilt.y * 13.0)), 16.0) * ang;
  col += spark * uGlitter * (1.0 - ch * 0.9) * 1.8;
  // glare: a soft highlight that travels against the tilt
  vec2 gc = vec2(0.5 + uTilt.x * 0.7, 0.45 + uTilt.y * 0.7);
  vec2 dg = (vUV - gc) * vec2(1.0, 0.65);
  col += exp(-dot(dg, dg) * 6.0) * uGlare * 0.22 * (1.0 - ch * 0.7);
  col = clamp(col, 0.0, 1.0);
  float a = c.a * inside;
  finalColor = vec4(col * a, a);
}`;

const toNum = c => typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16);

export class HoloCard extends Container {
  // renderer: app.renderer; o: { w, h, art: [{ texture, depth, scale }], puppet, place: { x, y, scale }, name, title, no,
  //   rarity, theme: { gold, accent, plate, text }, foil, glitter, glare, pattern, maxAngle (deg), seed }
  constructor(renderer, o) {
    super();
    this.r = renderer; this.o = o;
    const W = this.W = o.w || 750, H = this.H = o.h || 1050;
    this.rt = RenderTexture.create({ width: W, height: H, resolution: 1, antialias: true });
    this.crt = RenderTexture.create({ width: W, height: H, resolution: 1 });
    // card face
    this.face = new Container();
    this.layers = (o.art || []).map(L => { const s = new Sprite(L.texture); s.anchor.set(0.5); const sc = Math.max(W / s.texture.width, H / s.texture.height) * (L.scale || 1.15); s.scale.set(sc); this.face.addChild(s); return { s, L }; });
    if (o.puppet) {
      const pp = this.pup = o.puppet, c = pp.data.canvas, pl = o.place || {};
      pp.pivot.set(c.w / 2, c.h); this.pupScale = (pl.scale || 0.95) * W / c.w;
      pp.scale.set(this.pupScale); this.face.addChild(pp);
      this.life = lifeTrack(600, o.seed || 5);
    }
    const th = { gold: '#f2d08a', accent: '#8fdcff', plate: '#0a0e26', text: '#ffffff', ...(o.theme || {}) };
    this.frame = this.drawFrame(th);
    this.face.addChild(this.frame);
    // the puppet alone, for the foil mask
    this.charLayer = new Container();
    // shadow + card mesh
    this.shadow = new Graphics().roundRect(-W / 2, -H / 2, W, H, W * 0.045).fill({ color: 0x000000, alpha: 0.55 });
    this.shadow.filters = [new BlurFilter({ strength: 28, quality: 4 })];
    this.addChild(this.shadow);
    const NX = 24, NY = 32; this.NX = NX; this.NY = NY;
    const uvs = new Float32Array(NX * NY * 2), idx = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { uvs[(j * NX + i) * 2] = i / (NX - 1); uvs[(j * NX + i) * 2 + 1] = j / (NY - 1); }
    for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i, b = a + 1, c2 = a + NX, d = c2 + 1; idx.push(a, b, c2, b, d, c2); }
    this.uvs = uvs;
    this.geo = new MeshGeometry({ positions: new Float32Array(NX * NY * 2), uvs, indices: new Uint32Array(idx) });
    this.u = {
      uTilt: { value: [0, 0], type: 'vec2<f32>' }, uFoil: { value: o.foil ?? 1, type: 'f32' }, uGlitter: { value: o.glitter ?? 1, type: 'f32' },
      uGlare: { value: o.glare ?? 1, type: 'f32' }, uPattern: { value: o.pattern ?? 0.6, type: 'f32' }, uSize: { value: [W, H], type: 'vec2<f32>' }, uRadius: { value: W * 0.045, type: 'f32' },
    };
    const group = new UniformGroup(this.u);
    const shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG, name: 'holo-card' }, resources: { uTexture: this.rt.source, uChar: this.crt.source, holo: group } });
    this.uni = group.uniforms; // writes here reach the GPU
    this.mesh = new Mesh({ geometry: this.geo, shader });
    this.addChild(this.mesh);
    this.time = 0;
  }

  drawFrame(th) {
    const { W, H, o } = this, g = new Container(), b = W * 0.035;
    const gold = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, colorStops: [{ offset: 0, color: th.gold }, { offset: 0.45, color: '#fff4d2' }, { offset: 0.55, color: th.gold }, { offset: 1, color: '#9a6b2a' }] });
    // outer ring as a stroke so the art shows inside
    const ring = new Graphics().roundRect(b / 2, b / 2, W - b, H - b, W * 0.04).stroke({ width: b, fill: gold });
    const inner = new Graphics().roundRect(b * 1.35, b * 1.35, W - b * 2.7, H - b * 2.7, W * 0.025).stroke({ width: 2, color: toNum(th.accent), alpha: 0.9 });
    g.addChild(ring, inner);
    // name plate
    const ph = H * 0.15, py = H - b * 1.35 - ph;
    const plate = new Graphics().roundRect(b * 1.35, py, W - b * 2.7, ph, W * 0.02).fill({ color: toNum(th.plate), alpha: 0.78 })
      .moveTo(b * 1.35 + 20, py).lineTo(W - b * 1.35 - 20, py).stroke({ width: 3, fill: gold });
    g.addChild(plate);
    const name = new Text({ text: o.name || '', style: { fontFamily: 'Avenir Next, PingFang SC, Noto Sans SC, sans-serif', fontWeight: '800', fontSize: W * 0.085, fill: th.text, letterSpacing: 2, dropShadow: { color: '#000', alpha: 0.6, blur: 6, distance: 0 } } });
    name.position.set(b * 2.2, py + ph * 0.12); g.addChild(name);
    const sub = new Text({ text: o.title || '', style: { fontFamily: 'PingFang SC, Noto Sans SC, sans-serif', fontWeight: '500', fontSize: W * 0.036, fill: th.accent, letterSpacing: 3 } });
    sub.position.set(b * 2.25, py + ph * 0.62); g.addChild(sub);
    const stars = new Text({ text: '★'.repeat(o.rarity ?? 5), style: { fontFamily: 'sans-serif', fontSize: W * 0.045, fill: gold, letterSpacing: 4, dropShadow: { color: '#000', alpha: 0.5, blur: 4, distance: 0 } } });
    stars.anchor.set(1, 0); stars.position.set(W - b * 2.2, py + ph * 0.18); g.addChild(stars);
    if (o.no) { const no = new Text({ text: o.no, style: { fontFamily: 'Menlo, monospace', fontSize: W * 0.028, fill: th.text, alpha: 0.85 } }); no.anchor.set(1, 0); no.position.set(W - b * 2.2, py + ph * 0.66); g.addChild(no); }
    if (o.badge) {
      const t = new Text({ text: o.badge, style: { fontFamily: 'Avenir Next, PingFang SC, sans-serif', fontWeight: '800', fontSize: W * 0.03, fill: th.plate, letterSpacing: 2 } });
      const pad = 12, bw = t.width + pad * 2, bh = t.height + 8;
      const bg = new Graphics().roundRect(b * 2, b * 2, bw, bh, bh / 2).fill(gold); t.position.set(b * 2 + pad, b * 2 + 4); g.addChild(bg, t);
    }
    return g;
  }

  // t: seconds; tilt: [-1..1, -1..1]; P: optional puppet params (talking, expression) merged over its idle life
  update(t, tilt = [0, 0], P = null, dt = 1 / 30) {
    const { W, H, o } = this, [tx, ty] = tilt;
    for (const { s, L } of this.layers) s.position.set(W / 2 - tx * W * 0.05 * (L.depth ?? 0.3), H / 2 - ty * H * 0.04 * (L.depth ?? 0.3));
    if (this.pup) {
      const pl = o.place || {};
      const Q = lifeAt(t, this.life, { ...DEFAULT_PARAMS(), ...(P || {}) });
      Q.yaw += tx * 0.35; Q.pitch += -ty * 0.25; Q.gazeX = -tx * 0.6; Q.gazeY = -ty * 0.4;
      this.pup.time = t - dt; this.pup.pose(Q, dt);
      this.pup.position.set(W * (pl.x ?? 0.5) + tx * W * 0.03, H * (pl.y ?? 1.0) + ty * H * 0.02);
    }
    this.r.render({ container: this.face, target: this.rt, clear: true });
    if (this.pup) { // the puppet alone, same place, for the foil mask
      const parent = this.pup.parent, i = parent.getChildIndex(this.pup);
      this.charLayer.addChild(this.pup); this.r.render({ container: this.charLayer, target: this.crt, clear: true }); parent.addChildAt(this.pup, i);
    }
    // perspective projection of the card grid
    const max = (o.maxAngle ?? 22) * Math.PI / 180, ry = tx * max, rx = -ty * max, f = H * 2.4;
    const pos = new Float32Array(this.NX * this.NY * 2), cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    for (let k = 0; k < this.NX * this.NY; k++) {
      const x = (this.uvs[k * 2] - 0.5) * W, y = (this.uvs[k * 2 + 1] - 0.5) * H;
      const x1 = x * cy, z1 = -x * sy, y2 = y * cx - z1 * sx, z2 = y * sx + z1 * cx, s = f / (f + z2);
      pos[k * 2] = x1 * s; pos[k * 2 + 1] = y2 * s;
    }
    this.geo.positions = pos;
    this.uni.uTilt = new Float32Array([tx, ty]);
    this.shadow.position.set(-tx * 40, 36 - ty * 30); this.shadow.alpha = 0.8;
  }
}

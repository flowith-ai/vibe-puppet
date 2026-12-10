// vibe-puppet runtime: a Live2D-style puppet built from Nano Banana 3 parts, drawn with PixiJS meshes.
// Every part is a textured grid whose vertices are moved on the CPU each frame: head turn (2.5D parallax
// warp), roll, breathing, body sway, hair spring physics. Eyes are rigid sprites with an alpha-masked iris.
// Everything is a pure function of the parameters plus a fixed-step physics state, so frames are reproducible.
import { Container, MeshPlane, Sprite, Assets } from '../vendor/pixi.min.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// a mouth-shape letter as [opening, form] for the continuous mouth
export const VISEME_SHAPE = { X: [0, 0], A: [0.85, 0.1], E: [0.55, 0.45], I: [0.35, 0.9], O: [0.7, -0.7], U: [0.4, -1] };

export async function loadPuppet(base) {
  const data = await (await fetch(`${base}/puppet.json`)).json();
  const tex = {};
  await Promise.all(data.parts.map(async p => { tex[p.id] = await Assets.load(`${base}/${p.src}`); }));
  return new Puppet(data, tex);
}

export const DEFAULT_PARAMS = () => ({
  yaw: 0, pitch: 0, roll: 0,         // head, yaw/pitch in -1..1 (≈ ±30°), roll in radians
  bodyRoll: 0, breath: 0,             // body sway (radians) and breathing phase value (-1..1)
  blink: 0,                           // 0 open … 1 closed
  gazeX: 0, gazeY: 0,                 // -1..1
  brow: 0,                            // -1 frown … 1 raised
  viseme: 'X',                        // X (closed) A I U E O — used when mouthOpen is not set
  mouthOpen: undefined,               // 0 shut … 1 wide open (continuous lip-sync)
  mouthForm: 0,                       // -1 rounded ("oo") … 1 spread ("ee")
  smile: 0,                           // 0 … 1: happy closed eyes (^ ^) when the rig has them
  wink: 0,                            // -1 left eye shut … 1 right eye shut
  bounce: 0,                          // vertical body offset in canvas px (jumps, nods)
  ox: 0, oy: 0,                       // whole-puppet travel in canvas px, for hair inertia only
});

export class Puppet extends Container {
  constructor(data, tex) {
    super();
    this.data = data;
    this.items = [];
    this.sim = new Map();
    const { pivots } = data;
    for (const p of data.parts) {
      const t = tex[p.id];
      if (['eyeWhite', 'iris', 'lash', 'eyesClosed', 'eyesHappy'].includes(p.role)) {
        const s = new Sprite(t);
        s.anchor.set(0.5, p.role === 'eyesClosed' || p.role === 'eyesHappy' ? 0.5 : 0.38);
        const it = { p, s, rigid: true, rest: [p.x + p.w * 0.5, p.y + p.h * s.anchor.y] };
        this.addChild(s); this.items.push(it);
      } else {
        const isHair = p.role === 'hair';
        const vx = isHair ? 12 : 8, vy = isHair ? 16 : 8;
        const m = new MeshPlane({ texture: t, verticesX: vx, verticesY: vy });
        m.autoResize = false;
        const pos = m.geometry.positions;
        const rest = new Float32Array(pos.length);
        for (let i = 0; i < pos.length; i += 2) { rest[i] = p.x + pos[i]; rest[i + 1] = p.y + pos[i + 1]; }
        const it = { p, m, rest, out: new Float32Array(pos.length), vx, vy };
        if (isHair) {
          const pinY = p.y + p.h * p.physics.pin;
          it.w = new Float32Array(pos.length / 2);
          for (let i = 0; i < it.w.length; i++) it.w[i] = Math.pow(clamp((rest[i * 2 + 1] - pinY) / (p.y + p.h - pinY), 0, 1), 1.5);
          it.pin = [p.x + p.w / 2, pinY];
          this.sim.set(p.id, { ox: 0, oy: 0, vx: 0, vy: 0, last: null });
        }
        this.addChild(m); this.items.push(it);
      }
    }
    // iris masks: a clone of each eye white, transformed with it
    this.masks = {};
    for (const side of ['l', 'r']) {
      const white = this.items.find(i => i.p.id === `eye_white_${side}`);
      const iris = this.items.find(i => i.p.id === `iris_${side}`);
      if (white && iris) {
        const mk = new Sprite(white.s.texture); mk.anchor.copyFrom(white.s.anchor);
        this.addChild(mk); iris.s.mask = mk; this.masks[side] = { mk, white };
      }
    }
    // mouth shapes the rig lacks fall back to the nearest one it has
    const have = new Set(data.parts.filter(p => p.viseme).map(p => p.viseme));
    const NEAR = { A: 'EOIX', E: 'IAOX', I: 'EAX', O: 'UAEX', U: 'OEX', X: '' };
    this.visemeOf = v => have.has(v) ? v : [...(NEAR[v] || '')].find(c => have.has(c)) || 'X';
    // continuous mouth: the closed line plus ONE open mouth that is stretched to any opening and width
    const byV = v => this.items.find(i => i.p.viseme === v);
    const pick = data.mouth?.open ? this.items.find(i => i.p.id === data.mouth.open) : ['E', 'A', 'O', 'I', 'U'].map(byV).find(Boolean);
    const closed = byV('X');
    if (closed && pick) {
      const c = closed.p, o = pick.p;
      this.mouth = { closed, open: pick, cx: c.x + c.w / 2, line: c.y + c.h * 0.5, wClosed: c.w, ow: o.w, oh: o.h, ocx: o.x + o.w / 2, otop: o.y };
      for (const it of this.items) if (it.p.viseme !== undefined && it !== closed && it !== pick) it.m.visible = false;
    }
    this.happy = this.items.find(i => i.p.role === 'eyesHappy');
    this.params = DEFAULT_PARAMS();
    this.time = 0;
    this.pose(this.params, 0);
  }

  // canvas-space warp of a rest point for a part of the given depth / group
  warp(x, y, depth, group, P) {
    const { head: [hx, hy], neck: [nx, ny], waist: [wx, wy], faceRadius: R } = this.data.pivots;
    if (group === 'head') {
      const dx = x - hx, dy = y - hy;
      const ux = clamp(dx / (R * 1.25), -1, 1), uy = clamp(dy / (R * 1.5), -1, 1);
      const sx = 1 - ux * ux * 0.55, sy = 1 - uy * uy * 0.55;
      x = hx + dx * (1 - 0.14 * P.yaw * ux) + P.yaw * R * 0.42 * (depth + 0.22 * sx);
      y = hy + dy * (1 - 0.1 * P.pitch * uy) + P.pitch * R * 0.3 * (depth + 0.22 * sy);
      if (P.roll) { const c = Math.cos(P.roll), s = Math.sin(P.roll), ax = x - nx, ay = y - ny; x = nx + ax * c - ay * s; y = ny + ax * s + ay * c; }
    }
    // body: breathing scales about the waist, sway rotates about it, bounce lifts everything
    const k = 1 + P.breath * 0.007;
    let bx = wx + (x - wx) * (1 + P.breath * 0.002), by = wy + (y - wy) * k;
    if (P.bodyRoll) { const c = Math.cos(P.bodyRoll), s = Math.sin(P.bodyRoll), ax = bx - wx, ay = by - wy; bx = wx + ax * c - ay * s; by = wy + ax * s + ay * c; }
    return [bx, by - P.bounce];
  }

  // advance hair physics by dt seconds with fixed substeps
  step(P, dt) {
    const sub = 1 / 240;
    for (const it of this.items) {
      if (it.p.role !== 'hair') continue;
      const st = this.sim.get(it.p.id), ph = it.p.physics;
      let [ax, ay] = this.warp(it.pin[0], it.pin[1], it.p.depth, 'head', P);
      ax += P.ox || 0; ay += P.oy || 0; // whole-puppet travel (jumps, walks) also swings the hair
      if (st.last) { st.ox -= ax - st.last[0]; st.oy -= ay - st.last[1]; }
      st.last = [ax, ay];
      for (let t = 0; t < dt - 1e-9; t += sub) {
        const h = Math.min(sub, dt - t);
        const fx = -ph.stiffness * 6 * st.ox, fy = -ph.stiffness * 6 * st.oy;
        st.vx = (st.vx + fx * h) * Math.pow(ph.damping, h * 60);
        st.vy = (st.vy + fy * h) * Math.pow(ph.damping, h * 60);
        st.ox += st.vx * h; st.oy += st.vy * h;
      }
      st.ox = clamp(st.ox, -90, 90); st.oy = clamp(st.oy, -60, 60);
    }
  }

  resetPhysics() { this.time = 0; for (const s of this.sim.values()) Object.assign(s, { ox: 0, oy: 0, vx: 0, vy: 0, last: null }); }
  impulse(dx, dy) { for (const s of this.sim.values()) { s.vx += dx; s.vy += dy; } }
  setIrisMask(on) { for (const side in this.masks) { const iris = this.items.find(i => i.p.id === `iris_${side}`); if (iris) iris.s.mask = on ? this.masks[side].mk : null; this.masks[side].mk.visible = on; } this._maskOn = on; }

  pose(P, dt = 1 / 30) {
    this.params = P; this.time += dt;
    if (dt > 0) this.step(P, dt);
    const T = this.time;
    for (const it of this.items) {
      const p = it.p;
      if (it.rigid) {
        let [rx, ry] = it.rest;
        if (p.role === 'iris') { const e = this.data.eyes.size; rx += P.gazeX * e * 0.16; ry += P.gazeY * e * 0.1; }
        const [x, y] = this.warp(rx, ry, p.depth, 'head', P);
        it.s.position.set(x, y);
        it.s.rotation = P.roll + P.bodyRoll;
        // per-eye blink (a wink shuts one side); smile swaps in the happy closed eyes when the rig has them
        const side = /_l$/.test(p.id) ? 'l' : /_r$/.test(p.id) ? 'r' : null;
        const bl = Math.max(P.blink, side === 'l' ? -Math.min(0, P.wink || 0) : side === 'r' ? Math.max(0, P.wink || 0) : 0);
        const happy = this.happy && (P.smile || 0) > 0.5, shut = bl > 0.62;
        const open = p.role !== 'eyesClosed' && p.role !== 'eyesHappy';
        it.s.visible = p.role === 'eyesHappy' ? happy : happy ? false : open ? !shut : shut;
        it.s.scale.set(1 - Math.abs(P.yaw) * 0.08, open ? 1 - bl * 0.9 : 1);
        continue;
      }
      const M = this.mouth;
      let mo = null; // continuous mouth: [scaleX, scaleY, top] for the open shape
      if (p.viseme !== undefined) {
        if (!M) it.m.visible = p.viseme === this.visemeOf(P.viseme);
        else {
          const [op, fm] = P.mouthOpen !== undefined ? [P.mouthOpen, P.mouthForm || 0] : (VISEME_SHAPE[P.viseme] || [0, 0]);
          const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
          if (it === M.closed) { it.m.alpha = 1 - ss(0.09, 0.15, op); it.m.visible = it.m.alpha > 0.01; }
          else if (it === M.open) {
            it.m.alpha = ss(0.05, 0.11, op); it.m.visible = it.m.alpha > 0.01;
            const w = (M.wClosed * 0.92 + (M.ow - M.wClosed * 0.92) * Math.sqrt(op)) * (fm >= 0 ? 1 + 0.06 * fm : 1 + 0.3 * fm);
            const h = M.oh * Math.max(0.16, op) * (fm < 0 ? 1 - 0.22 * fm : 1 - 0.12 * fm);
            mo = [w / M.ow, h / M.oh, M.line - h * 0.12];
          } else continue;
        }
      }
      // the jaw drops a little with the mouth
      const jaw = M && p.role === 'face' ? (P.mouthOpen !== undefined ? P.mouthOpen : (VISEME_SHAPE[P.viseme] || [0])[0]) * this.data.pivots.faceRadius * 0.028 : 0;
      const r = it.rest, o = it.out;
      const st = this.sim.get(p.id);
      const browDy = p.role === 'brow' ? -P.brow * this.data.eyes.size * 0.22 : 0;
      for (let i = 0, v = 0; i < r.length; i += 2, v++) {
        let x = r[i], y = r[i + 1] + browDy;
        if (mo) { x = M.ocx + (x - M.ocx) * mo[0]; y = mo[2] + (y - M.otop) * mo[1]; }
        if (jaw && y > M.line) y += jaw * clamp((y - M.line) / (this.data.pivots.faceRadius * 0.25), 0, 1);
        if (st) {
          const w = it.w[v];
          const col = (x - p.x) / p.w;
          const wk = p.physics.wind * (this.wind ?? 1); // this.wind: a scene's breeze (ink-wash cliffs, sea wind)
          const wind = Math.sin(T * 1.7 + col * 2.4 + p.z) * wk + Math.sin(T * 0.9 + col * 5.1) * wk * 0.4;
          // hair hangs: lower vertices resist head roll (gravity) and lag behind head motion
          const [pxn, pyn] = it.pin, g = -(P.roll + P.bodyRoll) * 0.55 * w;
          const ax = x - pxn, ay = y - pyn;
          x = pxn + ax * Math.cos(g) - ay * Math.sin(g) + (st.ox + wind) * w;
          y = pyn + ax * Math.sin(g) + ay * Math.cos(g) + st.oy * w * 0.6;
        }
        const [wx, wy] = this.warp(x, y, p.depth, p.group, P);
        o[i] = wx; o[i + 1] = wy;
      }
      it.m.geometry.positions = o;
    }
    for (const side in this.masks) {
      const { mk, white } = this.masks[side];
      mk.position.copyFrom(white.s.position); mk.rotation = white.s.rotation; mk.scale.copyFrom(white.s.scale); mk.visible = this._maskOn !== false && white.s.visible;
    }
  }
}

// ---------- procedural life: blinking, breathing, idle sway, saccades (deterministic for a seed) ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function lifeTrack(duration, seed = 7) {
  const r = rng(seed), blinks = [], saccades = [];
  for (let t = 0.6 + r() * 1.5; t < duration; t += 2.2 + r() * 3.2) { blinks.push(t); if (r() < 0.18) blinks.push(t + 0.28); }
  for (let t = 0.3; t < duration; t += 0.9 + r() * 2.4) saccades.push([t, (r() - 0.5) * 0.7, (r() - 0.5) * 0.35]);
  return { blinks, saccades };
}

export function lifeAt(t, life, P) {
  P.breath = Math.sin(t * 2 * Math.PI / 3.6);
  P.bodyRoll += Math.sin(t * 0.7) * 0.006 + Math.sin(t * 1.9) * 0.003;
  P.yaw += Math.sin(t * 0.53) * 0.05 + Math.sin(t * 1.31) * 0.02;
  P.pitch += Math.sin(t * 0.71 + 1) * 0.035;
  P.roll += Math.sin(t * 0.61 + 2) * 0.018;
  let b = 0;
  for (const bt of life.blinks) { const d = t - bt; if (d >= 0 && d < 0.2) b = Math.max(b, d < 0.07 ? d / 0.07 : d < 0.11 ? 1 : 1 - (d - 0.11) / 0.09); }
  P.blink = Math.max(P.blink, b);
  let g = [0, 0];
  for (const s of life.saccades) if (s[0] <= t) g = [s[1], s[2]];
  P.gazeX += g[0]; P.gazeY += g[1];
  return P;
}

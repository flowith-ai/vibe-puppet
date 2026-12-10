// Shared helpers for the play pages: query params, seeded RNG, filters, puppet x-ray (mesh wireframe + exploded view).
import { Container, Graphics, Text } from '../vendor/pixi.min.mjs';

export const qs = new URLSearchParams(location.search);
// the repo root as a URL, so pages work both on the local server (/) and on GitHub Pages (/vibe-puppet/)
export const ROOT = new URL('../', import.meta.url).href.replace(/\/$/, '');
export const fromRoot = p => ROOT + '/' + p.replace(/^\/+|\/+$/g, '');
export const puppetBase = () => fromRoot(qs.get('puppet') || 'cases/vela/puppet');
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// One-euro filter (Casiez et al.): smooth when still, responsive when moving.
export class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.6, dCutoff = 1) { Object.assign(this, { minCutoff, beta, dCutoff, x: null, dx: 0 }); }
  alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(v, dt) {
    if (this.x === null) { this.x = v; return v; }
    const dv = (v - this.x) / dt;
    this.dx += this.alpha(this.dCutoff, dt) * (dv - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += this.alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }
}

// Deterministic "talking" viseme stream: bursts of speech separated by pauses.
export function talkTrack(duration, seed = 11) {
  const r = rng(seed), keys = [];
  let t = 0.6;
  const shapes = ['A', 'A', 'E', 'I', 'O', 'U', 'A', 'E', 'X'];
  while (t < duration) {
    const end = t + 1.4 + r() * 2.4;
    while (t < end) { keys.push({ t, v: shapes[Math.floor(r() * shapes.length)] }); t += 0.085 + r() * 0.09; if (r() < 0.12) { keys.push({ t, v: 'X' }); t += 0.12; } }
    keys.push({ t, v: 'X' });
    t += 0.7 + r() * 1.6;
  }
  return keys;
}
export function talkAt(keys, t) { let v = 'X'; for (const k of keys) { if (k.t <= t) v = k.v; else break; } return v; }

// ---------- X-ray: wireframe of every MeshPlane + exploded layer stack ----------
// Works on a Puppet instance from runtime/puppet.js without changing it: it is applied after pose().
export class XRay {
  constructor(pup, opts = {}) {
    this.pup = pup;
    this.opts = { fontSize: 20, names: {}, color: 0xe8f6ff, ...opts };
    this.wire = new Graphics();
    pup.addChild(this.wire);
    this.labels = new Container();
    this.showWire = false;
    this.explode = 0;           // 0..1 animated amount
    this.explodeTarget = 0;
    this.texts = new Map();
  }
  // wrap: the puppet must sit inside two containers so the stack can be tilted (outer squash, inner rotate)
  static wrap(pup) {
    const outer = new Container(), inner = new Container();
    outer.addChild(inner); inner.addChild(pup);
    return { outer, inner };
  }
  update(dt, outer, inner) {
    const k = this.explodeTarget > this.explode ? 1 : -1;
    this.explode = clamp(this.explode + k * dt * 1.4, 0, 1);
    if (Math.abs(this.explode - this.explodeTarget) < 0.002) this.explode = this.explodeTarget;
    const e = this.explode < 0.5 ? 4 * this.explode ** 3 : 1 - Math.pow(-2 * this.explode + 2, 3) / 2;
    const theta = -0.62 * e, squash = 1 - 0.45 * e;
    inner.rotation = theta; outer.scale.y = squash;
    const items = this.pup.items;
    // layer order = draw order; spread them up the screen
    // one level per kind of part: left/right pairs share a level, and parts that are hidden right now
    // (the other mouth shapes, the closed eyes) take none, so the stack has no gaps
    const kind = it => it.p.id.replace(/_(l|r)$/, '').replace(/^mouth_.*/, 'mouth');
    const shown = it => (it.m ? it.m.visible : it.s.visible) || it.p.role === 'iris';
    const levels = []; for (const it of items) if (shown(it) && !levels.includes(kind(it))) levels.push(kind(it));
    this.levels = levels;
    const n = levels.length, gap = this.pup.data.canvas.h * (this.opts.spread ?? 0.72) / Math.max(1, n - 1) * e;
    // the iris is clipped by its eye white; pulled apart, the clip would hide it, so drop masks while exploded
    for (const side in this.pup.masks) {
      const { mk } = this.pup.masks[side], iris = items.find(i => i.p.id === `iris_${side}`);
      if (iris) { const want = e > 0.01 ? null : mk; if (iris.s.mask !== want) iris.s.mask = want; mk.visible = !want ? false : mk.visible; }
    }
    items.forEach(it => {
      let i = levels.indexOf(kind(it)); if (i < 0) i = levels.length; // hidden parts ride with the top
      const d = (i - (n - 1) / 2) * gap;            // screen-vertical offset (pre-squash space)
      // local offset whose image after rotate(theta) then squash is straight up the screen
      const sy = -d / squash, c = Math.cos(-theta), s = Math.sin(-theta);
      const ox = -sy * s, oy = sy * c;
      it._xo = ox; it._yo = oy;
      if (it.m) it.m.position.set(ox, oy);
      else { it.s.position.x += ox; it.s.position.y += oy; }
    });
    for (const side in this.pup.masks) { const { mk, white } = this.pup.masks[side]; mk.position.copyFrom(white.s.position); if (e > 0.01) mk.visible = false; }
    this.e = e;
    this.drawWire();
    this.drawLabels(e, outer);
  }
  drawWire() {
    const g = this.wire; g.clear();
    if (!this.showWire) return;
    for (const it of this.pup.items) {
      if (!it.m || !it.m.visible) continue;
      const pos = it.m.geometry.positions, idx = it.m.geometry.indices, ox = it._xo || 0, oy = it._yo || 0;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 2, b = idx[i + 1] * 2, c = idx[i + 2] * 2;
        g.moveTo(pos[a] + ox, pos[a + 1] + oy).lineTo(pos[b] + ox, pos[b + 1] + oy).lineTo(pos[c] + ox, pos[c + 1] + oy).closePath();
      }
    }
    g.stroke({ width: 1.6, color: 0x7cf7ff, alpha: 0.55 });
    for (const it of this.pup.items) {
      if (!it.m || !it.m.visible) continue;
      const pos = it.m.geometry.positions, ox = it._xo || 0, oy = it._yo || 0;
      for (let i = 0; i < pos.length; i += 2) g.circle(pos[i] + ox, pos[i + 1] + oy, 2.6);
    }
    g.fill({ color: 0xffe14d, alpha: 0.85 });
  }
  drawLabels(e, outer) {
    if (!this.labels.parent && outer.parent) outer.parent.addChild(this.labels);
    this.labels.visible = e > 0.05;
    this.labels.alpha = clamp((e - 0.4) / 0.6, 0, 1);
    if (!this.labels.visible) return;
    const seen = new Set();
    for (const tx of this.texts.values()) tx.visible = false;
    this.pup.items.forEach(it => {
      const name = it.p.id.replace(/_(l|r)$/, '').replace(/^mouth_.*/, 'mouth');
      if (seen.has(name) || !(this.levels || []).includes(name)) return; seen.add(name);
      let tx = this.texts.get(name);
      if (!tx) { tx = new Text({ text: this.opts.names[name] || name, style: { fontFamily: 'Menlo, "PingFang SC", monospace', fontSize: this.opts.fontSize, fill: this.opts.color, fontWeight: '700', stroke: { color: 0x0b0d18, width: Math.max(2, this.opts.fontSize / 6) } } }); tx.anchor.set(0, 0.5); this.labels.addChild(tx); this.texts.set(name, tx); }
      tx.visible = true;
      // one column right of the face: the stack is tilted, so a shared column keeps the labels evenly spaced
      const { head, faceRadius: R = 300 } = this.pup.data.pivots;
      const p = it.p, cx = head[0] + R * 1.1 + (it._xo || 0), cy = head[1] + (it._yo || 0); // evenly spaced, in stack order
      const gp = this.pup.toGlobal({ x: cx, y: cy });
      const lp = this.labels.parent.toLocal(gp);
      tx.position.set(lp.x + 14, lp.y);
    });
  }
}

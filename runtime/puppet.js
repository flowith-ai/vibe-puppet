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
  flap: 0,                            // wings (rigs that have them): -1 folded … 0 slow breathing … 1 spread high
  haloLift: 0,                        // halo (rigs that have one): extra float in face radii (it flares up when she is happy)
  outfit: 'base',                     // rigs with outfits (puppet.json "outfits"): which one she wears
  outfitFrom: undefined,              // …and during a change, the one she had on: the two cross-fade by outfitMix 0 → 1,
  outfitMix: 1,                       //    the new wings unfolding from their root as they come in
  unfold: 1,                          // wings grown out from their root: 0 folded small behind her … 1 full (a form appearing)
  wingEyes: 1,                        // eyes drawn on the wings (rigs with wing eyes): 0 all shut … 1 all open, one after another
  thirdEye: 1,                        // an eye in the forehead (rigs that have one): 0 shut … 1 open
  idle: 1,                            // the wings', the halo's and the flames' own drift (0: still, like the picture)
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
      if (p.eyelid === 'upper' && data.lids) {
        // an upper lash line cut from the picture is a lid: it comes down in the middle of the eye and stays pinned at
        // the corners (the eyeliner's wing does not drop with it), so it is a mesh bent by the blink
        const m = new MeshPlane({ texture: t, verticesX: 14, verticesY: 4 }); m.autoResize = false;
        const pos = m.geometry.positions, rest = new Float32Array(pos.length), kx = p.w / t.width, ky = p.h / t.height;
        for (let i = 0; i < pos.length; i += 2) { rest[i] = p.x + pos[i] * kx; rest[i + 1] = p.y + pos[i + 1] * ky; }
        const it = { p, m, rest, out: new Float32Array(pos.length), lid: true };
        this.addChild(m); this.items.push(it);
      } else if (['eyeWhite', 'iris', 'lash', 'eyesClosed', 'eyesHappy'].includes(p.role)) {
        const s = new Sprite(t);
        // with split lids (data.lids) the white closes towards its lower edge, where the lower lid stays
        s.anchor.set(0.5, p.role === 'eyesClosed' || p.role === 'eyesHappy' ? 0.5 : p.role === 'eyeWhite' && data.lids ? 0.92 : 0.38);
        const it = { p, s, rigid: true, rest: [p.x + p.w * 0.5, p.y + p.h * s.anchor.y] };
        this.addChild(s); this.items.push(it);
      } else {
        const isHair = p.role === 'hair' && !!p.physics, soft = p.role === 'hair' || p.role === 'wings' || p.role === 'wingEye' || !!p.glow, warpFace = p.role === 'face' && data.faceDepth;
        // data.neckFollow: the body's grid is dense down its length (a row every 32 px), so its neck can bend with the
        // head over the few dozen pixels between the jaw and the collar
        const neckBody = p.role === 'body' && data.neckFollow;
        const vx = soft || warpFace || neckBody ? (neckBody ? 16 : 14) : p.lip ? 16 : 8,
          vy = neckBody ? Math.max(8, Math.ceil(p.h / 32)) : soft || warpFace ? 16 : p.lip === 'inner' ? 8 : p.lip ? 6 : 8;
        const m = new MeshPlane({ texture: t, verticesX: vx, verticesY: vy });
        m.autoResize = false;
        const pos = m.geometry.positions;
        const rest = new Float32Array(pos.length);
        // a part's box may differ from its picture's size (the lips' inside is a small swatch stretched over the mouth)
        const kx = p.w / t.width, ky = p.h / t.height;
        for (let i = 0; i < pos.length; i += 2) { rest[i] = p.x + pos[i] * kx; rest[i + 1] = p.y + pos[i + 1] * ky; }
        const it = { p, m, rest, out: new Float32Array(pos.length), vx, vy };
        if (p.glow) m.blendMode = 'add';   // a part's own fire, drawn again over it and flickering
        if (isHair) {
          const pinY = p.y + p.h * p.physics.pin;
          it.w = new Float32Array(pos.length / 2);
          for (let i = 0; i < it.w.length; i++) it.w[i] = Math.pow(clamp((rest[i * 2 + 1] - pinY) / (p.y + p.h - pinY), 0, 1), 1.5);
          it.pin = [p.x + p.w / 2, pinY];
          this.sim.set(p.id, { ox: 0, oy: 0, vx: 0, vy: 0, last: null });
        }
        // a pendant (cut/pendant.mjs: an earring) swings about its hook: a damped pendulum driven by the hook's motion
        if (p.pendant) { it.pin = p.pendant.pivot; this.sim.set(p.id, { ox: 0, oy: 0, vx: 0, vy: 0, last: null }); }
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
        // the white's alpha clips the iris (Pixi's default reads the mask's red channel, which dims the iris to the
        // white's brightness)
        this.addChild(mk); iris.s.setMask({ mask: mk, channel: 'alpha' }); this.masks[side] = { mk, white };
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
    // lips rig (cut/lips.mjs): the closed mouth split at its line; the upper lip stays, the lower drops, the inside shows
    const lipItems = Object.fromEntries(this.items.filter(i => i.p.lip).map(i => [i.p.lip, i]));
    if (data.lips && lipItems.inner && lipItems.upper && lipItems.lower) {
      const L = data.lips, xs = L.line.map(p => p[0]);
      this.lips = { ...L, ...lipItems, x0: xs[0], x1: xs[xs.length - 1], cx: (xs[0] + xs[xs.length - 1]) / 2 };
      this.mouth = { lips: true, line: L.line.reduce((s, p) => s + p[1], 0) / L.line.length };
      for (const it of this.items) if (it.p.viseme !== undefined) it.m.visible = false;
    } else if (closed && pick) {
      const c = closed.p, o = pick.p;
      this.mouth = { closed, open: pick, cx: c.x + c.w / 2, line: c.y + c.h * 0.5, wClosed: c.w, ow: o.w, oh: o.h, ocx: o.x + o.w / 2, otop: o.y, corners: data.mouth?.corners };
      for (const it of this.items) if (it.p.viseme !== undefined && it !== closed && it !== pick) it.m.visible = false;
    }
    // faceDepth (rigs cut from the picture): the middle of the face (eyes, nose, mouth and the make-up around them)
    // turns with the features instead of staying flat under them; the outline, ears and jaw stay put
    if (data.faceDepth) {
      const R = data.pivots.faceRadius, eL = data.eyes.l, eR = data.eyes.r;
      const cx = eL && eR ? (eL[0] + eR[0]) / 2 : data.pivots.head[0], cy = (eL && eR ? (eL[1] + eR[1]) / 2 : data.pivots.head[1]) + R * 0.22;
      const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
      // the hair in front and the wings at the ears follow the same profile: the fringe over the forehead turns with
      // it, the locks down the cheeks and past the ears stay with the outline (they are as deep as it is), so a turn
      // slides no hair over the ears or open the hair's window onto the forehead
      for (const it of this.items) {
        const role = it.p.role, hair = (role === 'hair' || role === 'halo' && it.p.still) && it.p.depth > 0;
        if (role !== 'face' && !hair && role !== 'headWing' || !it.rest) continue;
        const d0 = role === 'face' ? it.p.depth : 0, d1 = role === 'face' ? data.faceDepth : hair ? it.p.depth : 0;
        it.dv = new Float32Array(it.rest.length / 2);
        for (let v = 0; v < it.dv.length; v++) {
          // up the forehead it falls off slowly: the skin the hair frames there turns with the hair, not with the outline
          const dy = it.rest[v * 2 + 1] - cy, u = Math.hypot((it.rest[v * 2] - cx) / (R * 0.78), dy / (R * (dy < 0 ? 1.9 : 0.98)));
          // flat over the eyes and brows (they are rigid sprites at one depth: a slope under them slides the make-up off
          // the lash line), falling off between the outer corners and the outline
          it.dv[v] = d0 + (d1 - d0) * (1 - ss(0.72, 1.12, u));
        }
      }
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
      if (it.p.pendant) {
        // the hook moves, the pendant's weight stays behind (ox: how far, px at its length), then swings back
        const st = this.sim.get(it.p.id), L = Math.max(40, it.p.pendant.len || it.p.h * 0.6);
        let [ax] = this.warp(it.pin[0], it.pin[1], it.p.depth, it.p.group || 'head', P); ax += P.ox || 0;
        // the hook carries some of it along (a stiff hook, a short chain): free, a fast sway threw a lantern earring
        // 19° onto the jaw and showed what was under it
        if (st.last) st.ox -= (ax - st.last[0]) * 0.55;
        st.last = [ax, 0];
        const k = 9.8 * 60 / L;   // a pendulum's own pace: shorter ones swing faster
        for (let t = 0; t < dt - 1e-9; t += sub) { const h = Math.min(sub, dt - t); st.vx = (st.vx - k * st.ox * h) * Math.pow(0.93, h * 60); st.ox += st.vx * h; }
        const lim = L * 0.16;     // at most ~9°: there it stops and falls back, no bounce off a wall
        if (Math.abs(st.ox) > lim) { st.ox = Math.sign(st.ox) * lim; if (st.vx * st.ox > 0) st.vx = 0; }
        continue;
      }
      if (it.p.role !== 'hair' || !it.p.physics) continue;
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

  // ---------- lips rig ----------
  // how open the mouth is this frame: the gap at the middle of the lips (px), the width scale, the teeth band
  lipState(P) {
    if (this._ls && this._ls.P === P) return this._ls;
    const L = this.lips;
    const [o, fm] = P.mouthOpen !== undefined ? [P.mouthOpen, P.mouthForm || 0] : (VISEME_SHAPE[P.viseme] || [0, 0]);
    const op = clamp(o, 0, 1);
    const gap = L.open * op * (1 - 0.2 * fm);                          // "oh" opens taller, "ee" flatter
    const sx = 1 + (fm < 0 ? 0.16 * fm : 0.05 * fm) * Math.min(1, op * 1.6); // "oo" draws the corners in
    const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    return (this._ls = { P, op, gap, sx, lift: 0.15, alpha: ss(0.02, 0.07, op) });
  }
  lipLine(x) {
    const L = this.lips, n = L.line.length - 1, u = clamp((x - L.x0) / (L.x1 - L.x0), 0, 1) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i;
    return L.line[i][1] * (1 - f) + L.line[i + 1][1] * f;
  }
  lipBell(x) { const L = this.lips, u = (x - L.x0) / (L.x1 - L.x0); return u <= 0 || u >= 1 ? 0 : Math.pow(Math.sin(Math.PI * u), 0.7); }
  // one rest vertex of a lip part → where it is with the mouth open
  lipPoint(S, lip, x, y, v, it) {
    const L = this.lips, b = this.lipBell(x), ln = this.lipLine(x), half = L.thick / 2;
    const up = S.lift * S.gap * b, down = (1 - S.lift) * S.gap * b;
    if (lip === 'upper') y -= up * clamp(1 - (ln - y) / (L.thick * 6), 0, 1);  // only the lip near the line lifts
    else if (lip === 'lower') y += down;
    else {
      // the inside: top under the line, bottom at the dropped lower lip; rows 0..2 of 7 are the upper teeth
      const row = Math.floor(v / it.vx) / (it.vy - 1), top = ln - up, bot = ln + half + down + 2.5;
      const tH = Math.min(L.teeth, (bot - top) * 0.4), k = 2 / 7;
      y = row <= k ? top + (row / k) * tH : top + tH + ((row - k) / (1 - k)) * (bot - top - tH);
    }
    return [L.cx + (x - L.cx) * S.sx, y];
  }

  // how shut an eye is (a wink shuts one side); data.snapBlink: open or shut, never between (an anime blink, for a rig
  // whose lids only hold together at rest and closed)
  blinkOf(P, side) {
    const b = Math.max(P.blink || 0, side === 'l' ? -Math.min(0, P.wink || 0) : side === 'r' ? Math.max(0, P.wink || 0) : 0);
    return this.data.snapBlink ? (b > 0.5 ? 1 : 0) : b;
  }
  resetPhysics() { this.time = 0; for (const s of this.sim.values()) Object.assign(s, { ox: 0, oy: 0, vx: 0, vy: 0, last: null }); }
  impulse(dx, dy) { for (const s of this.sim.values()) { s.vx += dx; s.vy += dy; } }
  setIrisMask(on) { for (const side in this.masks) { const iris = this.items.find(i => i.p.id === `iris_${side}`); if (iris) { if (on) iris.s.setMask({ mask: this.masks[side].mk, channel: 'alpha' }); else iris.s.mask = null; } this.masks[side].mk.visible = on; } this._maskOn = on; }

  pose(P, dt = 1 / 30) {
    // a rig made for one pose (data.limits, e.g. a dense picture whose layers only hold together near it) turns no
    // further than it holds together
    if (this.data.limits) { P = { ...P }; for (const [k, v] of Object.entries(this.data.limits)) if (typeof P[k] === 'number') P[k] = clamp(P[k], -v, v); }
    this.params = P; this.time += dt;
    if (dt > 0) this.step(P, dt);
    const T = this.time;
    for (const it of this.items) {
      const p = it.p;
      if (it.rigid) {
        // per-eye blink (a wink shuts one side); smile swaps in the happy closed eyes when the rig has them
        const side = /_l$/.test(p.id) ? 'l' : /_r$/.test(p.id) ? 'r' : null;
        const bl = this.blinkOf(P, side);
        let [rx, ry] = it.rest;
        if (p.role === 'iris') { const e = this.data.eyes.size; rx += P.gazeX * e * 0.16; ry += P.gazeY * e * 0.1; }
        if (p.eyelid === 'upper') ry += bl * (p.drop || 0);
        const [x, y] = this.warp(rx, ry, p.depth, 'head', P);
        it.s.position.set(x, y);
        it.s.rotation = P.roll + P.bodyRoll;
        const happy = this.happy && (P.smile || 0) > 0.5, shut = bl > 0.62;
        const open = p.role !== 'eyesClosed' && p.role !== 'eyesHappy';
        it.s.visible = p.role === 'eyesHappy' ? happy : happy ? false : open ? !shut : shut;
        // closing: the white (which clips the iris) and the lashes narrow; the iris keeps its shape and is covered
        const sy = !open || p.role === 'iris' || p.eyelid === 'lower' ? 1 : p.eyelid === 'upper' ? 1 - bl * 0.3 : this.data.lids ? 1 - bl * 0.95 : 1 - bl * 0.9;
        // foreshortened as the face under it is (the warp's own slope at this point), so its edges stay on the make-up
        const { head: [hx, hy], faceRadius: R } = this.data.pivots, ux = clamp((rx - hx) / (R * 1.25), -1, 1), uy = clamp((ry - hy) / (R * 1.5), -1, 1);
        it.s.scale.set(1 - 0.28 * P.yaw * ux, sy * (1 - 0.2 * P.pitch * uy));
        continue;
      }
      if (it.lid) {
        const side = /_l$/.test(p.id) ? 'l' : 'r', bl = this.blinkOf(P, side);
        const happy = this.happy && (P.smile || 0) > 0.5;
        it.m.visible = !happy && bl <= 0.62;
        if (!it.m.visible) continue;
        const wh = this.data.parts.find(q => q.id === `eye_white_${side}`) || p, x0 = wh.x, x1 = wh.x + wh.w, ay = p.y + p.h * 0.38;
        const r = it.rest, o = it.out;
        for (let i = 0; i < r.length; i += 2) {
          const t = (2 * (r[i] - x0) / (x1 - x0)) - 1, k = Math.sqrt(clamp(1 - t * t, 0, 1));   // 1 over the middle of the eye, 0 at its corners
          const y = ay + (r[i + 1] - ay) * (1 - bl * 0.3 * k) + bl * (p.drop || 0) * k;
          [o[i], o[i + 1]] = this.warp(r[i], y, p.depth, 'head', P);
        }
        it.m.geometry.positions = o;
        continue;
      }
      let unfold = 1;
      if (p.outfit) {
        const to = P.outfit || 'base', mix = P.outfitFrom && P.outfitFrom !== to ? clamp(P.outfitMix ?? 1, 0, 1) : 1;
        const a = p.outfit === to ? mix : p.outfit === P.outfitFrom ? 1 - mix : 0;
        it.m.alpha = a; it.m.visible = a > 0.005; if (!it.m.visible) continue;
        if (p.outfit === to && p.role === 'wings') unfold = 0.35 + 0.65 * (1 - Math.pow(1 - mix, 3));
      }
      const M = this.mouth;
      let mo = null; // continuous mouth: [scaleX, scaleY, top] for the open shape
      const LS = p.lip ? this.lipState(P) : null;
      if (LS && p.lip === 'inner') { it.m.alpha = LS.alpha; it.m.visible = LS.alpha > 0.01; }
      if (p.viseme !== undefined) {
        if (this.lips) continue; // the lips rig replaces the mouth pictures
        if (!M) it.m.visible = p.viseme === this.visemeOf(P.viseme);
        else {
          const [op, fm] = P.mouthOpen !== undefined ? [P.mouthOpen, P.mouthForm || 0] : (VISEME_SHAPE[P.viseme] || [0, 0]);
          const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
          if (it === M.closed) { it.m.alpha = 1 - ss(0.09, 0.15, op); it.m.visible = it.m.alpha > 0.01; }
          else if (it === M.open) {
            it.m.alpha = ss(0.05, 0.11, op); it.m.visible = it.m.alpha > 0.01;
            const w = (M.wClosed * 0.92 + (M.ow - M.wClosed * 0.92) * Math.sqrt(op)) * (fm >= 0 ? 1 + 0.06 * fm : 1 + 0.3 * fm);
            const h = M.oh * Math.max(0.16, op) * (fm < 0 ? 1 - 0.22 * fm : 1 - 0.12 * fm);
            // hang the open mouth from the closed mouth's corners (they drop a little as it opens), so a smile opens
            // where it is; without measured corners, from just above the middle of the closed mouth
            mo = [w / M.ow, h / M.oh, M.corners ? M.corners.closed + h * 0.06 - M.corners.open * (h / M.oh) : M.line - h * 0.12];
          } else continue;
        }
      }
      // the jaw drops a little with the mouth
      const jaw = M && p.role === 'face' ? (P.mouthOpen !== undefined ? P.mouthOpen : (VISEME_SHAPE[P.viseme] || [0])[0]) * this.data.pivots.faceRadius * 0.028 : 0;
      const r = it.rest, o = it.out;
      const st = this.sim.get(p.id);
      const browDy = p.role === 'brow' ? -P.brow * this.data.eyes.size * 0.22 : 0;
      // wings open and close slowly about their root between the shoulder blades; a halo floats
      const R = this.data.pivots.faceRadius, ss3 = v => { const q = clamp(v, 0, 1); return q * q * (3 - 2 * q); };
      // wings (and the eyes drawn on them) turn about their root; pairs of a rig with several (p.pair) beat one after
      // another; a form appearing grows them out from the root (P.unfold)
      const isWing = p.role === 'wings' || p.role === 'wingEye', pr = p.pair || 0;
      if (isWing) unfold *= 0.3 + 0.7 * (1 - Math.pow(1 - clamp(P.unfold ?? 1, 0, 1), 3));
      const wing = isWing ? { rx: this.data.wingRoot?.[0] ?? this.data.pivots.head[0], ry: this.data.wingRoot?.[1] ?? this.data.pivots.neck[1] + R * 0.5, half: this.data.wingHalf || p.w / 2,
        // data.wingPhase 0: the pairs beat as one (wings that overlap edge to edge in the picture tear apart otherwise)
        a: 0.03 * (P.idle ?? 1) * Math.sin(T * 2 * Math.PI / 4.8 - pr * (this.data.wingPhase ?? 0.7)) + P.breath * 0.012 + 0.16 * (P.flap || 0) * (1 + (this.data.wingPhase ?? 0.7) / 0.7 * 0.12 * pr) } : null;
      // an eye on a wing: the shut one drawn over the open one; they open one after another (P.wingEyes) and blink with her
      if (p.role === 'wingEye') {
        const n = this.data.wingEyeCount || 1, st0 = (p.eyeOrder ?? 0) / n * 0.7, o = ss3(((P.wingEyes ?? 1) - st0) / 0.3);
        it.m.alpha = Math.max(1 - o, ss3(((P.blink || 0) - 0.35) / 0.3)); it.m.visible = it.m.alpha > 0.01; if (!it.m.visible) continue;
      }
      // an eye in the forehead opens sideways out of a line down the brow (where the other form wears a gold line)
      const te = p.role === 'thirdEye' ? ss3(P.thirdEye ?? 1) : null;
      if (te !== null) { it.m.alpha = Math.min(1, te * 2); it.m.visible = te > 0.01; if (!it.m.visible) continue; }
      // the forehead under it, shut: there until the eye is all but open (it covers what the eye hid in the picture)
      if (p.role === 'thirdEyeShut') { it.m.alpha = 1 - ss3((ss3(P.thirdEye ?? 1) - 0.75) / 0.25); it.m.visible = it.m.alpha > 0.01; if (!it.m.visible) continue; }
      // a part's fire: flickers (still when the puppet is still, so a frozen frame is the picture); it does not move off
      // the part it burns on, or the fire painted over the face and the hair would tear away from it
      const gl = p.glow ? clamp(P.idle ?? 1, 0, 1) : 0;
      if (p.glow) {
        const ph = (p.x + p.y) * 0.013, fl = 0.55 + 0.25 * Math.sin(T * 7.3 + ph) + 0.12 * Math.sin(T * 13.7 + ph * 2.1) + 0.08 * Math.sin(T * 23.9 + ph * 3.3);
        it.m.alpha = (p.glow.alpha ?? 0.55) * fl * gl; it.m.visible = it.m.alpha > 0.005; if (!it.m.visible) continue;
      }
      // a pendant's angle: its swing, a slow idle sway at its own pace (a long chain slower than an earring; none when
      // still) and gravity against the roll of what it hangs from (the head's and the body's, or the body's)
      const pend = p.pendant ? (() => { const L = Math.max(40, p.pendant.len || p.h * 0.6), per = 2 * Math.PI * Math.sqrt(L / (9.8 * 60)), a = Math.atan2(st.ox, L) + 0.03 * (P.idle ?? 1) * Math.sin(T * 2 * Math.PI / per + p.x * 0.01) - 0.8 * ((p.group === 'body' ? 0 : P.roll) + P.bodyRoll); return { c: Math.cos(a), s: Math.sin(a), px: p.pendant.pivot[0], py: p.pendant.pivot[1] }; })() : null;
      // a candle's flame (cut/pendant.mjs --motion flame): at the wick it stays; its tip sways, it stretches and dims as
      // it flickers. A moth's wings (--motion flutter): they breathe up and down from their lower edge, and every few
      // seconds beat quickly. Both still when the puppet is still (the picture)
      const kd = clamp(P.idle ?? 1, 0, 1), dph = p.x * 0.031;
      const fla = p.flame && kd > 0 ? { bx: p.flame.base[0], by: p.flame.base[1], h: p.flame.h,
        sx: kd * (0.5 * Math.sin(T * 8.1 + dph) + 0.3 * Math.sin(T * 13.9 + dph * 1.7) + 0.2 * Math.sin(T * 21.3 + dph * 2.3)),
        sy: 1 + kd * (0.07 * Math.sin(T * 10.7 + dph) + 0.04 * Math.sin(T * 17.1 + dph * 1.3)) } : null;
      if (p.flame) { const g = 1 - kd * 0.09 * (0.5 + 0.5 * Math.sin(T * 12.3 + dph)); it.m.tint = Math.round(g * 255) * 0x10101; }
      const flu = p.flutter && kd > 0 ? (() => { const tb = (T + dph) % 5.5, burst = tb < 0.66 ? 0.1 * Math.pow(Math.sin(tb * Math.PI / 0.22), 2) * Math.sin(Math.PI * tb / 0.66) : 0;
        return { rx: p.flutter.root[0], top: p.flutter.top, bot: p.flutter.bottom, s: kd * (0.025 * Math.sin(T * 2 * Math.PI / 2.3 + dph) + burst) }; })() : null;
      const haloDy = p.role === 'halo' && !p.still ? -R * (0.035 * (P.idle ?? 1) * Math.sin(T * 2 * Math.PI / 3.4) + 0.2 * (P.haloLift || 0)) : 0;
      const neckBody = p.role === 'body' && this.data.neckFollow;
      for (let i = 0, v = 0; i < r.length; i += 2, v++) {
        let x = r[i], y = r[i + 1] + browDy + haloDy;
        if (te !== null) x = p.x + p.w / 2 + (x - p.x - p.w / 2) * Math.max(0.04, te);
        if (wing) {
          // data.wingPin: held still under the figure, turning only out beyond it
          const WP = this.data.wingPin, pin = WP ? WP.v[clamp(Math.floor(r[i + 1] / WP.grid), 0, WP.h - 1) * WP.w + clamp(Math.floor(r[i] / WP.grid), 0, WP.w - 1)] : 1;
          const dx = (x - wing.rx) * unfold, dy = (y - wing.ry) * unfold, side = Math.sign(dx), t = -side * wing.a * pin * Math.pow(clamp(Math.abs(dx) / wing.half, 0, 1), 0.7);
          x = wing.rx + dx * Math.cos(t) - dy * Math.sin(t); y = wing.ry + dx * Math.sin(t) + dy * Math.cos(t);
        }
        if (mo) { x = M.ocx + (x - M.ocx) * mo[0]; y = mo[2] + (y - M.otop) * mo[1]; }
        if (LS) [x, y] = this.lipPoint(LS, p.lip, x, y, v, it);
        if (jaw && y > M.line) y += jaw * clamp((y - M.line) / (this.data.pivots.faceRadius * 0.25), 0, 1);
        if (fla && r[i + 1] < fla.by) { const d = fla.by - r[i + 1], u = clamp(d / fla.h, 0, 1); x += fla.sx * fla.h * 0.06 * Math.pow(u, 1.6); y -= d * (fla.sy - 1); }
        if (flu) { const w = clamp((flu.bot - r[i + 1]) / (flu.bot - flu.top), 0, 1), wx = clamp((flu.rx - r[i]) / Math.max(1, flu.rx - p.x), 0, 1); y -= flu.s * (flu.bot - r[i + 1]) * (0.4 + 0.6 * wx); x -= flu.s * 0.35 * (flu.rx - r[i]) * w; }
        if (pend) { const dx = x - pend.px, dy = y - pend.py; x = pend.px + dx * pend.c - dy * pend.s; y = pend.py + dx * pend.s + dy * pend.c; }
        else if (st) {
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
        let [wx, wy] = this.warp(x, y, it.dv ? it.dv[v] : p.depth, p.group, P);
        // data.neckFollow { y: [full, none], half, fall }: the neck turns with the head under the jaw and not at all at
        // the collar (canvas y), within half (± px of the neck pivot), fading out over fall px beside it. A neck that
        // stayed with the body while the jaw turned showed its own outline past the jaw and a wedge of the skin under it
        if (neckBody) {
          const NF = this.data.neckFollow, [y0, y1] = NF.y, nx = this.data.pivots.neck[0];
          const w = ss3((y1 - r[i + 1]) / (y1 - y0)) * clamp(1 - (Math.abs(r[i] - nx) - NF.half) / NF.fall, 0, 1);
          if (w > 0) { const [hx, hy] = this.warp(x, y, 0, 'head', P); wx += (hx - wx) * w; wy += (hy - wy) * w; }
        }
        // long hair (data.hangHair): below the chin it hangs from the shoulders, so a turn of the head moves its
        // ends less (the strands over the chest and arms stay with the body instead of sliding over it)
        if (this.data.hangHair && p.role === 'hair') {
          const ny = this.data.pivots.neck[1], R = this.data.pivots.faceRadius, k = clamp(1 - (r[i + 1] - ny) / (R * 2.2), 0.2, 1);
          if (k < 1) { const [bx, by] = this.warp(x, y, 0, 'body', P); wx = bx + (wx - bx) * k; wy = by + (wy - by) * k; }
        }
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

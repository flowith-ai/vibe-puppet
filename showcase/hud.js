// Type and HUD for the trailer: DOM over the WebGL picture. Animated two ways, both pure functions of time:
// GSAP tweens on the master timeline (reveals, wipes, counters' values), and per-frame effects (decoding text,
// pinned labels, scopes, timecode) that read the time and the timeline's state.
import { gsap } from 'gsap';
import { SplitText } from 'gsap/SplitText.js';
import { clamp, hash, expoOut } from './engine.js';

const GLYPHS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ#%&*+=/<>[]{}アイウエオカキクケコ星光图层';
const pad = (n, k = 2) => String(Math.floor(n)).padStart(k, '0');
const tc = (t, fps) => `${pad(t / 3600)}:${pad(t / 60 % 60)}:${pad(t % 60)}:${pad(Math.round(t * fps) % fps)}`;

export class Hud {
  constructor(root, ctx) { this.root = root; this.c = ctx; this.fx = []; this.texts = []; }
  el(html, cls = '', css = '') { const d = document.createElement('div'); d.className = cls; d.style.cssText = css; d.innerHTML = html; this.root.appendChild(d); this.texts.push(d.textContent); return d; }
  // visible between t0 and t1, with fades
  span(el, t0, t1, fi = 0.18, fo = 0.18) { this.fx.push(t => { const a = Math.min(clamp((t - t0) / fi), clamp((t1 - t) / fo)); el.style.opacity = a; el.style.visibility = a > 0.001 ? 'visible' : 'hidden'; }); }
  // characters slide up inside a mask, then out (GSAP SplitText + stagger on the master timeline)
  reveal(el, t0, t1, { stagger = 0.03, dur = 0.55, out = 0.3, from = 110 } = {}) {
    const st = new SplitText(el, { type: 'chars,lines', mask: 'chars' });
    const { tl } = this.c;
    tl.fromTo(st.chars, { yPercent: from }, { yPercent: 0, duration: dur, ease: 'expo.out', stagger }, t0);
    if (t1 !== null) tl.fromTo(st.chars, { yPercent: 0 }, { yPercent: -from, duration: out, ease: 'expo.in', stagger: stagger * 0.5, immediateRender: false }, t1 - out);
    this.span(el, t0 - 0.01, t1 ?? 1e9, 0.01, 0.01);
    return st;
  }
  // text that resolves out of random glyphs, character by character (seeded: the same frame always reads the same)
  decode(el, text, t0, dur = 0.6, t1 = 1e9, seed = 1) {
    const chars = [...text];
    this.fx.push(t => {
      if (t < t0 || t > t1) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = 'visible';
      const k = (t - t0) / dur, f = Math.floor(t * 30);
      el.textContent = chars.map((ch, i) => { const d = i / chars.length; if (k >= d + 0.25 || ch === ' ') return ch; if (k < d) return ''; return GLYPHS[Math.floor(hash(f + i * 7, seed) * GLYPHS.length)]; }).join('');
    });
  }
  // a number that counts up between t0 and t0 + dur
  count(el, t0, dur, to, fmt = v => pad(v, 2), from = 0) { this.fx.push(t => { const k = expoOut(clamp((t - t0) / dur)); el.textContent = fmt(from + (to - from) * k); }); }
  wipe(el, t0, dur = 0.5, dir = 'x') { this.c.tl.fromTo(el, { clipPath: dir === 'x' ? 'inset(0 100% 0 0)' : 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: dur, ease: 'expo.out' }, t0); }

  async build() {
    const { B, BAR, BEAT, END, TR, FPS } = this.c;
    const R = this.root;
    // ---------- frame furniture ----------
    const scT = this.el('', 'scrim top'), scB = this.el('', 'scrim bot');
    this.fx.push(t => { const on = t > BAR(7) - 0.05 && t < BAR(18) ? 1 : 0; scT.style.opacity = on; scB.style.opacity = on * 0.85; });
    for (const k of ['tl', 'tr', 'bl', 'br']) this.el('', 'corner ' + k);
    const top = this.el(`<span>VIBE—PUPPET <i>/</i> <span class="dim">一张图，能变成什么？</span></span><span class="rec" id="tcode"></span>`, 'topbar mono');
    const tcEl = top.querySelector('#tcode');
    this.fx.push(t => { tcEl.textContent = tc(t, FPS); });
    // ruler + playhead
    const ru = this.el('', 'ruler');
    const nBeats = Math.floor((END - B(0)) / BEAT);
    for (let k = 0; k <= nBeats; k += 1) { const i = document.createElement('i'); i.className = 'tick' + (k % 4 === 0 ? ' bar' : ''); i.style.left = (B(k) / END * 100) + '%'; i.style.height = (k % 16 === 0 ? 26 : k % 4 === 0 ? 16 : 8) + 'px'; ru.appendChild(i); }
    const fill = document.createElement('i'); fill.className = 'fill'; ru.appendChild(fill);
    const head = document.createElement('i'); head.className = 'head'; ru.appendChild(head);
    this.fx.push(t => { const p = t / END * 100; head.style.left = p + '%'; fill.style.width = p + '%'; });
    const bot = this.el(`<span id="secl"></span><span id="fcount"></span>`, 'botbar mono');
    const secl = bot.querySelector('#secl'), fcount = bot.querySelector('#fcount');
    const N = Math.round(END * FPS);
    const SECS = [[0, 'SEC 00 · <b>INPUT</b>'], [B(4), 'SEC 00 · <b>CUT · 13 PARTS</b>'], [B(16), 'SEC 00 · <b>RIG · LIVE</b>'], [BAR(5), 'SEC 00 · <b>ONE IMAGE → ALL</b>'],
      ...TR.sections.map((s, i) => [BAR(s.bar), `SEC ${pad(i + 1)} · <b>${s.en}</b>`]), [BAR(18), 'SEC 09 · <b>RECAP</b>'], [BAR(19), 'SEC 10 · <b>SOURCE</b>'], [BAR(20), 'SEC 11 · <b>ONE IP</b>'], [BAR(23), 'SEC 12 · <b>GOODNIGHT</b>']];
    this.fx.push(t => { let s = SECS[0][1]; for (const [t0, v] of SECS) if (t >= t0) s = v; if (secl.innerHTML !== s) secl.innerHTML = s; fcount.textContent = `F ${pad(t * FPS, 4)} / ${pad(N, 4)} · ${FPS} FPS`; });
    const corners = [...R.querySelectorAll('.corner')];
    this.fx.push(t => {
      const end = clamp((B(4 * 27) - t) / 0.3);
      const inClips = t > BAR(7) - 0.1 && t < BAR(18) - 0.05 ? 0 : 1;   // the formats have their own titles and captions
      for (const e of [top, ru, bot]) e.style.opacity = end * inClips;
      for (const e of corners) e.style.opacity = end;
    });

    // ---------- captions for the lines she says over the trailer's own pictures ----------
    for (const L of TR.voice.filter(v => v.caption)) {
      const c = this.el(L.text, 'center', `bottom:${L.capBottom ?? 250}px;font:900 64px/1.2 var(--zh);letter-spacing:.02em;text-shadow:0 4px 30px rgba(0,0,0,.8),0 0 2px #000`);
      this.span(c, L.at, L.at + L.dur + 0.25, 0.08, 0.2);
    }

    // ---------- HOOK ----------
    const one = this.el('', 'abs', 'left:96px;top:150px');
    one.innerHTML = '<div class="huge" id="h1">1<span style="font-size:.5em;letter-spacing:0"> 张图</span></div>';
    this.reveal(one.querySelector('#h1'), B(0), B(4) - 0.05, { stagger: 0.05 });
    const src = this.el(`<div class="kv"><span>SOURCE</span><span id="s_f"></span><span>SIZE</span><span>${TR.source.size}</span><span>MODEL</span><span>NANO BANANA 3</span><span>READ-OUT</span><span id="s_scan"></span></div>`, '', 'left:96px;top:520px');
    this.decode(src.querySelector('#s_f'), TR.source.file, B(0) + 0.1, 0.5, 1e9, 3);
    this.fx.push(t => { src.querySelector('#s_scan').textContent = pad(clamp(this.c.S.hero.scan) * 100, 3) + '%'; });
    this.span(src, B(0) + 0.05, B(4), 0.1, 0.12);
    // the explode: a count and one label per layer, pinned to it in 3D
    const cut = this.el(`<div class="stat"><span id="c_n">00</span><small>PARTS · 部件 · ALL PAINTED BY NANO BANANA 3</small></div>`, '', 'left:96px;top:150px');
    this.count(cut.querySelector('#c_n'), B(4), 1.4, this.c.hero.levels.length);
    this.span(cut, B(4), B(12) + 0.3, 0.05, 0.25);
    const NAMES = TR.partNames;
    // exploded-view callouts: one label per layer in a column on the right, a leader line to the layer itself
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', 1080); svg.setAttribute('height', 1920); svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
    R.appendChild(svg);
    const pins = this.c.hero.levels.map((lv, i) => {
      const P = this.c.hero.parts.find(p => p.lvl === i);
      const d = this.el(`<span class="k">${pad(i + 1)}</span>${lv.toUpperCase()}<span class="zh">${NAMES[lv] || ''}</span>`, 'pin');
      const pl = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', '#9fdcff'); pl.setAttribute('stroke-width', '1.6'); svg.appendChild(pl);
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('r', '5'); c.setAttribute('fill', '#05060d'); c.setAttribute('stroke', '#f2d08a'); c.setAttribute('stroke-width', '2'); svg.appendChild(c);
      return { P, d, pl, c, i };
    });
    this.fx.push(t => {
      const a = this.c.S.hero.labels, H = this.c.S.hero;
      const vis = pins.map(p => ({ ...p, s: this.c.hero.project(p.P, -p.P.p.w / 2), k: clamp(a * 1.6 - p.i / pins.length * 0.6) }))
        .filter(p => p.k > 0.01 && p.s.front && H.parts > 0.01 && (!p.P.extra || Math.abs(this.c.S.cam.yaw) > 14));
      for (const p of pins) { const on = vis.some(v => v.i === p.i); p.d.style.visibility = on ? 'visible' : 'hidden'; p.pl.style.visibility = p.c.style.visibility = on ? 'visible' : 'hidden'; }
      vis.sort((x, y) => x.s.y - y.s.y);
      const y0 = 330, y1 = 1580, X = 742;
      vis.forEach((p, j) => {
        const sy = vis.length > 1 ? y0 + (y1 - y0) * j / (vis.length - 1) : (y0 + y1) / 2;
        const ax = Math.min(p.s.x, X - 60), ay = p.s.y;
        p.pl.setAttribute('points', `${ax},${ay} ${X - 40},${sy} ${X},${sy}`);
        p.c.setAttribute('cx', ax); p.c.setAttribute('cy', ay);
        p.pl.style.opacity = p.c.style.opacity = p.d.style.opacity = p.k;
        p.d.style.left = (X + 10) + 'px'; p.d.style.top = (sy - 11) + 'px';
      });
    });
    const lines2 = this.el('<div class="big outline" id="h2">可现在，</div><div class="big" id="h3">你看。</div>', 'abs', 'left:96px;top:150px');
    this.reveal(lines2.querySelector('#h2'), B(14) - 0.05, B(16) - 0.02, { stagger: 0.04, out: 0.12 });
    this.reveal(lines2.querySelector('#h3'), TR.voice[1].at + 0.45, B(16) - 0.02, { stagger: 0.05, out: 0.12 });
    // alive: the rig's live parameters, streaming
    const rig = this.el(`<div class="chip"><span class="rec">LIVE RIG</span></div><div class="kv" style="margin-top:20px" id="rigkv"></div>`, '', 'left:96px;top:150px');
    const kv = rig.querySelector('#rigkv');
    this.fx.push(t => {
      if (t < B(16) || t > BAR(5)) return;
      const p = this.c.S.pup, f = v => (v >= 0 ? '+' : '') + v.toFixed(3);
      kv.innerHTML = [['HEAD.YAW', f(p.yaw + Math.sin(t * 0.53) * 0.05)], ['HEAD.PITCH', f(p.pitch + Math.sin(t * 0.71 + 1) * 0.035)], ['EYE.SMILE', f(p.smile)], ['EYE.WINK', f(p.wink)], ['HAIR.SPRING', f(Math.sin(t * 5.1) * 0.4 * Math.exp(-(t - B(16)) * 1.2))], ['BREATH', f(Math.sin(t * 2 * Math.PI / 3.6))]].map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
    });
    this.span(rig, B(16) + 0.1, BAR(5) + 0.2, 0.12, 0.15);
    this.wipe(rig, B(16) + 0.1, 0.5);

    // ---------- MOSAIC ----------
    const ms = this.el('<div class="big" id="m1" style="font-size:168px">一张图</div><div class="big" id="m2" style="font-size:168px">→ 一整个 <span class="gold">IP</span></div>', 'abs', 'left:96px;top:700px;text-shadow:0 8px 60px rgba(0,0,0,.7)');
    this.c.tl.fromTo(this.c.S.mos, { dimText: 0 }, { dimText: 1, duration: 0.3, ease: 'power2.out' }, BAR(5) + 0.3);
    this.c.tl.fromTo(this.c.S.mos, { dimText: 1 }, { dimText: 0, duration: 0.3, ease: 'power2.in' }, BAR(6) + BEAT * 2 - 0.2);
    this.reveal(ms.querySelector('#m1'), BAR(5) + 0.35, BAR(6) + BEAT * 2, { stagger: 0.05 });
    this.reveal(ms.querySelector('#m2'), BAR(5) + 0.6, BAR(6) + BEAT * 2, { stagger: 0.04 });
    const fm = this.el(`<div class="stat"><span id="f_n">00</span><small>FORMATS · 8 种形态 · SAME RIG</small></div>`, '', 'left:96px;top:150px');
    this.count(fm.querySelector('#f_n'), BAR(5) + 0.15, BEAT * 4, 8);
    this.span(fm, BAR(5) + 0.1, BAR(7) - 0.35, 0.1, 0.2);
    // captions under the tiles of the wall
    const caps = this.c.mosaic.tiles.filter(T => !T.center).map(T => ({ T, d: this.el(`<b>${pad(TR.mosaic.indexOf(T.name) + 1)}</b>${T.dive ? 'VTUBER' : TR.labels[T.name]}`, 'tilecap') }));
    this.fx.push(t => {
      const on = t > BAR(5) + 0.4 && t < BAR(7) - 0.5;
      for (const { T, d } of caps) {
        if (!on || !T.m.visible) { d.style.visibility = 'hidden'; continue; }
        const s = this.c.mosaic.screenOf(T); const fs = Math.max(10, Math.min(26, s.w * 0.07));
        d.style.visibility = s.x > -200 && s.x < 1280 && s.y + s.h / 2 < 1640 && s.y + s.h / 2 > 200 ? 'visible' : 'hidden';
        d.style.fontSize = fs + 'px'; d.style.left = (s.x - s.w / 2) + 'px'; d.style.top = (s.y + s.h / 2 + fs * 0.5) + 'px';
        d.style.opacity = T.mat.uniforms.alpha.value;
      }
    });

    // ---------- SECTIONS ----------
    TR.sections.forEach((s, i) => {
      const t0 = BAR(s.bar), t1 = BAR(s.bar + s.bars);
      const d = this.el(`<div class="row"><div class="idx" id="ix">${pad(i + 1)}<small>/08</small></div><div class="ttl" id="tt">${s.zh}</div></div><div class="rule" id="ru"></div><div class="sub mono" id="sb">${s.sub}</div>`, 'sect');
      this.reveal(d.querySelector('#ix'), t0 + 0.04, t1 - 0.05, { stagger: 0.05, dur: 0.5, out: 0.18 });
      this.reveal(d.querySelector('#tt'), t0 + 0.1, t1 - 0.05, { stagger: 0.035, dur: 0.5, out: 0.18 });
      this.c.tl.fromTo(d.querySelector('#ru'), { scaleX: 0 }, { scaleX: 1, duration: 0.7, ease: 'expo.out' }, t0 + 0.08);
      this.c.tl.fromTo(d.querySelector('#ru'), { scaleX: 1 }, { scaleX: 0, duration: 0.2, ease: 'expo.in', immediateRender: false }, t1 - 0.22);
      this.decode(d.querySelector('#sb'), s.sub, t0 + 0.2, 0.55, t1 - 0.05, i + 11);
      this.span(d, t0, t1, 0.01, 0.05);
      // one fact per section, bottom left
      if (s.fact) { const f = this.el(`<div class="chip gold">${s.fact}</div>`, '', `left:96px;top:356px`); this.span(f, t0 + 0.35, t1 - 0.05, 0.1, 0.1); this.wipe(f, t0 + 0.35, 0.45); }
    });
    // lip-sync scope in the VTuber section: her mouth track against her voice
    const scope = this.el('<canvas class="scope" width="440" height="150"></canvas><div class="mono" style="margin-top:10px;font-size:17px"><i>━ VOICE</i> &nbsp;<b>━ MOUTH</b> &nbsp;<span class="dim">r 0.92</span></div>', '', 'left:544px;bottom:250px;padding:18px 20px;background:rgba(5,6,13,.55);border:1.5px solid rgba(244,241,234,.35)');
    const sc = scope.querySelector('canvas').getContext('2d');
    const SD = TR.scope ? await (await fetch(`/${this.c.TR.case}/trailer/${TR.scope}`)).json() : null;
    this.fx.push(t => {
      const on = SD && t >= BAR(7) && t < BAR(9);
      scope.style.visibility = on ? 'visible' : 'hidden'; if (!on) return;
      scope.style.opacity = Math.min(clamp((t - BAR(7)) / 0.2), clamp((BAR(9) - t) / 0.2));
      const SW = 440; sc.clearRect(0, 0, SW, 150);
      sc.strokeStyle = 'rgba(244,241,234,.25)'; sc.lineWidth = 1; sc.beginPath(); sc.moveTo(0, 75); sc.lineTo(SW, 75); sc.stroke();
      const span = 1.6, n = 160; // the last 1.6 s
      for (const [key, col, w] of [['env', '#9fdcff', 2], ['open', '#f2d08a', 3]]) {
        sc.strokeStyle = col; sc.lineWidth = w; sc.beginPath();
        for (let k = 0; k <= n; k++) {
          const tt = t - span + span * k / n; let v = 0;
          for (const seg of SD.segments) { const q = Math.round((tt - seg.t) * seg.rate); if (q >= 0 && q < seg[key].length) v = seg[key][q]; }
          const y = key === 'env' ? 75 - v * 68 * (k % 2 ? 1 : -1) : 140 - v * 130;
          k ? sc.lineTo(k / n * SW, y) : sc.moveTo(0, y);
        }
        sc.stroke();
      }
      sc.fillStyle = '#ff3d6e'; sc.fillRect(SW - 2, 0, 2, 150);
    });

    // ---------- STROBE ----------
    const sb = this.el('<div class="huge" style="font-size:300px;text-shadow:0 10px 80px rgba(0,0,0,.6)" id="sb1">一张图</div>', 'center', 'top:760px');
    this.span(sb, BAR(18), BAR(19) - 0.02, 0.01, 0.02);
    const sbn = this.el('', 'center disp gold', 'top:1150px;font-size:64px;text-shadow:0 6px 40px rgba(0,0,0,.7)');
    this.fx.push(t => { if (t < BAR(18) || t >= BAR(19)) { sbn.style.visibility = 'hidden'; return; } sbn.style.visibility = 'visible'; const k = Math.floor((t - BAR(18)) / (BEAT / 2)); sbn.textContent = TR.labels[TR.ring[k % TR.ring.length]]; });

    // ---------- SOURCE (breakdown) ----------
    const all = this.el('<div class="big" id="a1" style="font-size:128px">全部，</div><div class="big" id="a2" style="font-size:128px">来自这<span class="gold">一张图</span>。</div>', 'abs', 'left:96px;top:190px');
    this.reveal(all.querySelector('#a1'), BAR(19) + 0.1, BAR(20) - 0.01, { stagger: 0.06, out: 0.1 });
    this.reveal(all.querySelector('#a2'), BAR(19) + 0.45, BAR(20) - 0.01, { stagger: 0.05, out: 0.1 });
    const srcTag = this.el(`<span>${TR.source.file}</span> &nbsp;<span class="dim">${TR.source.size}</span>`, 'mono center', 'top:1380px');
    this.span(srcTag, BAR(19) + 0.5, BAR(20) - 0.01, 0.2, 0.02);
    const cross = this.el('', 'cross', 'left:540px;top:1000px'); this.span(cross, BAR(19) + 0.2, BAR(20) - 0.01, 0.2, 0.02);

    // ---------- ONE IP (planet) ----------
    const ip = this.el('<div class="big" id="p1">一张图，</div><div class="big" id="p2">一个 <span class="gold">IP</span>。</div>', 'abs', 'left:96px;top:150px');
    this.reveal(ip.querySelector('#p1'), BAR(20) + 0.25, BAR(23) - 0.05, { stagger: 0.05 });
    this.reveal(ip.querySelector('#p2'), BAR(20) + 0.5, BAR(23) - 0.05, { stagger: 0.05 });
    const stats = this.el(`<div style="display:flex;gap:56px">
      <div class="stat"><span id="n1">0</span><small>张图 · IMAGE</small></div>
      <div class="stat"><span id="n2">00</span><small>个部件 · PARTS</small></div>
      <div class="stat"><span id="n3">0</span><small>种形态 · FORMATS</small></div></div>`, '', 'left:96px;bottom:210px');
    this.count(stats.querySelector('#n1'), BAR(21), 0.6, 1, v => String(Math.round(v)));
    this.count(stats.querySelector('#n2'), BAR(21) + BEAT, 0.9, this.c.hero.levels.length);
    this.count(stats.querySelector('#n3'), BAR(21) + BEAT * 2, 0.9, 8, v => String(Math.round(v)));
    this.span(stats, BAR(21) - 0.05, BAR(23) - 0.05, 0.15, 0.15);
    this.wipe(stats, BAR(21) - 0.05, 0.8);

    // ---------- END CARD ----------
    const t0 = BAR(24) + 0.15, tEnd = END - 0.2;
    const logo = this.el('<div class="disp" id="l1" style="font-size:150px">VIBE—</div><div class="disp" id="l2" style="font-size:150px">PUPPET</div>', 'abs', 'left:90px;top:230px;text-shadow:0 10px 60px rgba(0,0,0,.6)');
    this.reveal(logo.querySelector('#l1'), t0, null, { stagger: 0.05 });
    this.reveal(logo.querySelector('#l2'), t0 + 0.15, null, { stagger: 0.05 });
    const tag = this.el('<div class="serif" id="g1" style="font-size:72px">一张图，一个 IP。</div>', 'abs', 'left:96px;top:590px;text-shadow:0 6px 40px rgba(0,0,0,.7)');
    this.reveal(tag.querySelector('#g1'), t0 + 0.5, null, { stagger: 0.04 });
    const cta = this.el(`<div style="display:flex;flex-direction:column;gap:22px;align-items:flex-start">
      <div class="chip solid">在 FLOWITH 做同款 ↗</div>
      <div class="chip">开源 · MIT</div>
      <div class="chip">GITHUB.COM/FLOWITH-AI/VIBE-PUPPET</div>
      <div class="mono dim" style="margin-top:8px;font-size:18px">NANO BANANA 3 × PIXIJS × THREE.JS × GSAP × GL-TRANSITIONS</div></div>`, '', 'left:96px;bottom:200px');
    this.span(cta, t0 + 0.8, tEnd, 0.1, 0.4); this.wipe(cta, t0 + 0.8, 0.7);
    for (const e of [logo, tag]) this.span(e, t0, tEnd, 0.01, 0.4);

    // preload every glyph we will draw, in every face
    const pre = document.getElementById('preload');
    const allText = this.texts.join('') + TR.voice.map(v => v.text).join('') + '0123456789+-.%:/·→—↗ABCDEFGHIJKLMNOPQRSTUVWXYZ' + GLYPHS;
    pre.innerHTML = ['var(--zh);font-weight:900', 'var(--zh);font-weight:500', 'var(--serif);font-weight:900', 'var(--disp);font-weight:900', 'var(--disp);font-weight:700', 'var(--mono);font-weight:500', 'var(--mono);font-weight:700']
      .map(f => `<span style="font-family:${f}">${allText.replace(/</g, '')}</span>`).join('');
    await document.fonts.ready;
  }
  update(t) { for (const f of this.fx) f(t); }
}

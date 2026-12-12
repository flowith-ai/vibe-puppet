// vibe-puppet · the long version: every case played whole, one chapter each, on one grid —
// the screen on the left, a panel on the right that says what the case is, what it does (bullets that come in
// as the case shows them), which tools make it and what it costs, and where we are in the film.
// Stepped frame by frame like the trailer: window.seek(frame) is a pure function of the frame number.
import { timeline, fmt, WIPE } from './full-plan.js';

const qs = new URLSearchParams(location.search);
const CASE = qs.get('case') || 'cases/vela';
const FPS = 30, SW = 1104, SH = 984;
const PLAN = await (await fetch(`/${CASE}/trailer/full.json`)).json();
const GEN = await (await fetch(`/${CASE}/trailer/full/gen.json`)).json();
const TR = await (await fetch(`/${CASE}/trailer/trailer.json`)).json();
const { chapters: CH, total: TOTAL } = timeline(PLAN, GEN);
const NUMBERED = CH.filter(c => c.no !== undefined);

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const expoOut = x => x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
const expoInOut = x => x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const norm = p => { const out = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
const partName = id => TR.partNames?.[id] || TR.partNames?.[id.replace(/es$/, '')] || TR.partNames?.[id.replace(/s$/, '')] || '';

// ---------- what the screen shows at time t ----------
function content(C, t) {
  if (!C.items.length) return { type: 'cover', key: 'cover', src: `/${CASE}/trailer/full/master.jpg`, local: t - C.t0, len: C.t1 - C.t0 };
  let it = C.items[0], local = 0;
  if (t >= C.body) for (const x of C.items) if (t >= x.t0) { it = x; local = Math.min(t, x.t1 - 1e-4) - x.t0; }
  const base = { item: it, local, len: it.len };
  if (it.kind === 'clip') { const g = GEN.clips[it.id]; return { ...base, type: 'clip', key: 'clip:' + it.id, aspect: g.aspect, src: `/${CASE}/trailer/full/${it.id}/${String(Math.min(g.count - 1, Math.floor(local * FPS + 1e-4)) + 1).padStart(5, '0')}.jpg` }; }
  if (it.kind === 'image') return { ...base, type: 'image', key: 'img:' + it.src, src: `/${CASE}/${it.src}` };
  return { ...base, type: it.kind, key: it.kind };
}

// ---------- painting a layer ----------
const imgs = new Map();
async function decoded(el, src) { if (el.dataset.src === src) return; el.dataset.src = src; el.src = src; try { await el.decode(); } catch { } }
async function natural(src) { if (!imgs.has(src)) { const im = new Image(); im.src = src; await im.decode(); imgs.set(src, [im.naturalWidth, im.naturalHeight]); } return imgs.get(src); }

async function paint(L, c) {
  if (L.dataset.key !== c.key) {
    L.dataset.key = c.key;
    if (c.type === 'parts') {
      const P = GEN.parts, cols = 5, gap = 16, cw = 192, chh = 268, rows = Math.ceil(P.length / cols), y0 = (SH - rows * chh - (rows - 1) * gap) / 2 - 12;
      L.innerHTML = `<img class="bd" src="/${CASE}/trailer/full/master.jpg"><div class="grid">${P.map((p, i) => {
        const r = Math.floor(i / cols), inRow = Math.min(cols, P.length - r * cols), x0 = (SW - inRow * cw - (inRow - 1) * gap) / 2;
        return `<div class="cell" data-i="${i}" style="left:${x0 + (i % cols) * (cw + gap)}px;top:${y0 + r * (chh + gap)}px;width:${cw}px;height:${chh}px"><img src="/${CASE}/trailer/full/parts/${p.id}.png"><div class="cap"><b>${String(i + 1).padStart(2, '0')}</b>${esc(partName(p.id))}</div></div>`;
      }).join('')}</div>`;
    } else if (c.type === 'stickers') {
      const S = TR.stickers, cols = 4, gap = 24, cw = 240, chh = 286, x0 = (SW - cols * cw - (cols - 1) * gap) / 2, y0 = (SH - 2 * chh - gap) / 2 - 10;
      L.innerHTML = `<img class="bd" src="/${CASE}/trailer/full/master.jpg"><div class="grid">${S.map((s, i) =>
        `<div class="cell sticker" data-i="${i}" style="left:${x0 + (i % cols) * (cw + gap)}px;top:${y0 + Math.floor(i / cols) * (chh + gap)}px;width:${cw}px;height:${chh}px"><img style="left:0;top:0;transform:none;width:${cw}px;height:${cw}px;max-width:none;max-height:none"><div class="cap"><b>${String(i + 1).padStart(2, '0')}</b>${esc(s)}</div></div>`).join('')}</div>`;
    } else {
      L.innerHTML = `<img class="bd"><img class="main">`;
    }
  }
  if (c.type === 'parts') {
    for (const el of L.querySelectorAll('.cell')) { const e = expoOut(clamp((c.local - 0.15 - 0.16 * Number(el.dataset.i)) / 0.45)); el.style.opacity = e; el.style.transform = `translateY(${(1 - e) * 26}px)`; }
    return;
  }
  if (c.type === 'stickers') {
    const jobs = [];
    for (const el of L.querySelectorAll('.cell')) {
      const i = Number(el.dataset.i), name = TR.stickers[i], g = TR.clips['st_' + name], e = expoOut(clamp((c.local - 0.1 * i) / 0.45));
      el.style.opacity = e; el.style.transform = `translateY(${(1 - e) * 26}px)`;
      const f = Math.floor(Math.max(0, c.local - 0.1 * i) * g.fps) % g.count;
      jobs.push(decoded(el.querySelector('img'), `/${CASE}/trailer/clips/st_${name}/${String(f + 1).padStart(5, '0')}.jpg`));
    }
    await Promise.all(jobs);
    return;
  }
  const bd = L.querySelector('.bd'), m = L.querySelector('.main');
  await Promise.all([decoded(bd, c.src), decoded(m, c.src)]);
  let w, h, radius = false;
  if (c.type === 'clip') {
    if (c.aspect < 1) { h = SH; w = SH * c.aspect; radius = true; } else { w = SW; h = SW / c.aspect; }
  } else {
    const [nw, nh] = await natural(c.src), pad = c.type === 'cover' ? 0 : 48, k = Math.min((SW - 2 * pad) / nw, (SH - 2 * pad) / nh);
    w = nw * k; h = nh * k; radius = true;
  }
  const z = c.type === 'cover' ? 1 + 0.035 * clamp(c.local / c.len) : 1;
  m.className = 'main' + (radius ? ' portrait' : '');
  Object.assign(m.style, { width: `${w}px`, height: `${h}px`, left: `${(SW - w) / 2}px`, top: `${(SH - h) / 2}px`, transform: `scale(${z})` });
}

// ---------- the panel ----------
const panel = document.getElementById('panel');
const progressHTML = () => `<div class="progress"><div class="lbl"><span class="next"></span><span class="tc"></span></div><div class="segs">${(() => {
  const span = NUMBERED.reduce((s, c) => s + (c.t1 - c.t0), 0), gap = 4, Wd = 624 - gap * (NUMBERED.length - 1); let x = 0;
  return NUMBERED.map(c => { const w = Wd * (c.t1 - c.t0) / span, h = `<span class="segno" data-id="${c.id}" style="left:${x}px">${c.no}</span><div class="seg" data-id="${c.id}" style="left:${x}px;width:${w}px"><i></i></div>`; x += w + gap; return h; }).join('');
})()}</div></div>`;
const meta = `<div class="meta" data-in="0"><span>${esc(PLAN.meta || 'VIBE—PUPPET · 一张图，一个 IP · 完整版')}</span><span class="clock"></span></div>`;
function panelHTML(C) {
  if (C.kind === 'title') return `${meta}
    <div class="lockup" data-in="0.05">VIBE<span class="dash">—</span><br>PUPPET</div>
    <div class="tsub" data-in="0.25">${esc(C.zh)}</div>
    <div class="desc" data-in="0.4" style="top:388px">${esc(C.desc)}</div>
    <ul class="toc">${NUMBERED.map((c, i) => `<li data-in="${0.7 + i * 0.07}"><b>${c.no}</b><span>${esc(c.zh)}</span><em>${esc(c.en.split(' · ')[0])}</em><i>${fmt(c.t1 - c.t0)}</i></li>`).join('')}</ul>
    <div class="chips" data-in="1.5" style="top:880px"><span class="chip">开源 · MIT</span><span class="chip">GITHUB.COM/FLOWITH-AI/VIBE-PUPPET</span></div>`;
  if (C.kind === 'end') return `${meta}
    <div class="big" data-in="0.05">${C.big || '一张图，<br>一个 IP。'}</div>
    <div class="desc" data-in="0.3" style="top:330px">${esc(C.desc)}</div>
    <ul class="links"><li data-in="0.5"><b>代码</b><span>github.com/flowith-ai/vibe-puppet</span></li><li data-in="0.6"><b>做同款</b><span class="zh">Flowith 社区 · 一张图，一个 IP</span></li><li data-in="0.7"><b>许可</b><span class="zh">代码 MIT · 示例素材署名可再创作</span></li></ul>
    <div class="credits" data-in="0.9">${PLAN.credits || 'Nano Banana 3 · GPT Image 2 · Seed Audio · HappyWan · PixiJS<br>three.js · GSAP · gl-transitions · Lenis · FFmpeg'}</div>
    ${progressHTML()}`;
  return `${meta}
    <div class="no" data-in="0">${C.no}<small>/ ${NUMBERED.at(-1).no}</small></div>
    <div class="zh" data-in="0.1">${esc(C.zh)}</div>
    <div class="en" data-in="0.2">${esc(C.en)}</div>
    <div class="rule" data-rule="0.25"></div>
    <div class="desc" data-in="0.35">${esc(C.desc)}</div>
    <ul class="bullets">${(C.bullets || []).map((b, i) => `<li data-at="${C.body - C.t0 + b.at}"><b>${String.fromCharCode(65 + i)}</b><span>${esc(b.text)}</span></li>`).join('')}</ul>
    <ul class="spec" data-in="0.5"><li><b>工具</b><span>${esc(C.tool)}</span></li><li><b>积分</b><span class="cost">${esc(C.cost)}</span></li></ul>
    ${progressHTML()}`;
}
let shown = null;
function updatePanel(C, t) {
  if (shown !== C.id) { panel.innerHTML = panelHTML(C); shown = C.id; }
  const L = t - C.t0, out = 1 - clamp((t - (C.t1 - 0.28)) / 0.28) * (C.kind === 'end' ? 0 : 1);
  for (const el of panel.querySelectorAll('[data-in]')) { const e = expoOut(clamp((L - Number(el.dataset.in)) / 0.6)); el.style.opacity = e * out; el.style.transform = `translateY(${(1 - e) * 28}px)`; }
  for (const el of panel.querySelectorAll('[data-rule]')) { const e = expoOut(clamp((L - Number(el.dataset.rule)) / 0.7)); el.style.transform = `scaleX(${e})`; el.style.opacity = out; }
  const lis = [...panel.querySelectorAll('[data-at]')]; let now = -1;
  lis.forEach((el, i) => { const p = clamp((L - Number(el.dataset.at)) / 0.5), e = expoOut(p); el.style.opacity = e * out; el.style.transform = `translateX(${(1 - e) * 22}px)`; if (p > 0) now = i; });
  lis.forEach((el, i) => el.classList.toggle('now', i === now));
  const clock = panel.querySelector('.clock'); if (clock) clock.textContent = `${fmt(t)} / ${fmt(TOTAL)}`;
  const pr = panel.querySelector('.progress');
  if (pr) {
    pr.style.opacity = out;
    for (const c of NUMBERED) {
      const f = clamp((t - c.t0) / (c.t1 - c.t0)), cur = t >= c.t0 && t < c.t1;
      const seg = pr.querySelector(`.seg[data-id="${c.id}"]`); seg.classList.toggle('cur', cur); seg.querySelector('i').style.width = `${f * 100}%`;
      pr.querySelector(`.segno[data-id="${c.id}"]`).classList.toggle('cur', cur);
    }
    const nx = CH[CH.indexOf(C) + 1];
    pr.querySelector('.next').innerHTML = nx ? `NEXT · <b>${nx.no ? nx.no + ' ' : ''}${esc(nx.no ? nx.zh : '片尾')}</b>` : 'THE END';
    pr.querySelector('.tc').textContent = C.items.length ? `${fmt(Math.max(0, t - C.body))} / ${fmt(C.t1 - C.body)}` : '';
  }
}

// ---------- the tag on the screen ----------
const tag = document.getElementById('tag');
function updateTag(c) {
  let s;
  if (c.type === 'cover') s = `<b>■</b> ${CASE}/puppet/master.png · 原图`;
  else if (c.item.label) s = `<b>■</b> ${esc(c.item.label)}`;
  else if (c.type === 'stickers') s = `<b>■</b> ${CASE}/stickers · ${TR.stickers.length} × webp / gif`;
  else s = `<b>▶</b> ${esc(norm(`${CASE}/${c.item.src}`))} · ${fmt(c.local)} / ${fmt(c.len)}`;
  if (tag.innerHTML !== s) tag.innerHTML = s;
}

// ---------- seek ----------
const under = document.getElementById('under'), over = document.getElementById('over'), edge = document.getElementById('edge');
function chapterAt(t) { for (const c of CH) if (t < c.t1) return c; return CH.at(-1); }
async function seek(frame) {
  const t = Math.min(frame / FPS, TOTAL - 1e-4), C = chapterAt(t), i = CH.indexOf(C);
  const cur = content(C, t);
  let below = null, clip = 0, alpha = 1;
  if (i > 0 && t - C.t0 < WIPE) { const P = CH[i - 1]; below = content(P, P.t1 - 1e-3); clip = 1 - expoInOut((t - C.t0) / WIPE); }
  else if (cur.item && cur.item !== C.items[0] && cur.local < 0.4) { const k = C.items.indexOf(cur.item), pi = C.items[k - 1]; below = content(C, pi.t1 - 1e-3); alpha = expoOut(cur.local / 0.4); }
  await Promise.all([paint(over, cur), below ? paint(under, below) : null]);
  under.style.visibility = below ? 'visible' : 'hidden';
  over.style.clipPath = clip > 0 ? `inset(0 0 0 ${clip * SW}px)` : 'none';
  over.style.opacity = alpha;
  edge.style.opacity = clip > 0 && clip < 1 ? 1 : 0; edge.style.left = `${clip * SW}px`;
  updateTag(cur);
  updatePanel(C, t);
}

// glyphs for every text, so no subset is fetched mid-render
const pre = document.getElementById('preload');
const allText = JSON.stringify(PLAN) + JSON.stringify(TR.partNames) + '0123456789:/·—NEXTEND片尾■▶ABCD代码做同款许可示例素材署名可再创作开源社区工具积分' + TR.stickers.join('');
pre.innerHTML = [['--zh', 500], ['--zh', 700], ['--zh', 900], ['--serif', 900], ['--mono', 500], ['--mono', 700], ['--disp', 700], ['--disp', 900]]
  .map(([f, w]) => `<span style="font-family:var(${f});font-weight:${w}">${esc(allText)}</span>`).join('');
await document.fonts.ready;
await new Promise(r => setTimeout(r, 300)); await document.fonts.ready;

window.__total = TOTAL;
window.__fps = FPS;
window.seek = seek;
await seek(0);
window.__ready = true;
if (!qs.has('render')) {
  let f = Math.round(Number(qs.get('t') || 0) * FPS);
  const tick = async () => { await seek(f); f = (f + 1) % Math.round(TOTAL * FPS); setTimeout(tick, 1000 / FPS); };
  if (!qs.has('still')) tick(); else seek(Math.round(Number(qs.get('still')) * FPS));
}

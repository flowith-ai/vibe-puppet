// Interactive holo card: ?card=cases/vela/card.json  (&demo=1: a scripted tilt loop for recording)
import { Application, Assets } from '../vendor/pixi.min.mjs';
import { loadPuppet } from '../runtime/puppet.js';
import { HoloCard } from './card.js';

const qs = new URLSearchParams(location.search);
const url = qs.get('card') || 'cases/vela/card.json';
const base = url.slice(0, url.lastIndexOf('/'));
const C = await (await fetch('/' + url)).json();
const app = new Application();
await app.init({ resizeTo: window, backgroundAlpha: 0, antialias: true, autoDensity: true, resolution: Math.min(2, devicePixelRatio) });
document.body.prepend(app.canvas);
const pup = await loadPuppet(`/${base}/${C.puppet}`);
const art = await Promise.all((C.art || []).map(async L => ({ texture: await Assets.load(`/${base}/${L.src}`), depth: L.depth, scale: L.scale })));
const card = new HoloCard(app.renderer, { ...C, art, puppet: pup });
app.stage.addChild(card);
const fit = () => { const s = Math.min(innerWidth * 0.86 / card.W, innerHeight * 0.82 / card.H); card.scale.set(s); card.position.set(innerWidth / 2, innerHeight / 2); };
addEventListener('resize', fit); fit();

let target = [0, 0], tilt = [0, 0], last = -1e9, smile = 0, wink = 0;
const demo = qs.has('demo');
addEventListener('pointermove', e => { target = [(e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2]; last = performance.now(); });
addEventListener('pointerdown', () => { wink = 1; smile = 1; });
addEventListener('dblclick', async () => { const img = await app.renderer.extract.base64(app.stage); const a = document.createElement('a'); a.href = img; a.download = 'holo-card.png'; a.click(); });
const gyroBtn = document.getElementById('gyro');
const onTilt = e => { if (e.gamma == null) return; target = [Math.max(-1, Math.min(1, e.gamma / 30)), Math.max(-1, Math.min(1, (e.beta - 45) / 30))]; last = performance.now(); };
if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { gyroBtn.style.display = 'block'; gyroBtn.onclick = async () => { if (await DeviceOrientationEvent.requestPermission() === 'granted') { addEventListener('deviceorientation', onTilt); gyroBtn.remove(); } }; }
else addEventListener('deviceorientation', onTilt);

let t = 0;
const frame = dt => {
  t += dt;
  if (demo) target = [Math.sin(t * 0.9) * 0.8, Math.sin(t * 0.6 + 1) * 0.45];
  else if (performance.now() - last > 2500) target = [Math.sin(t * 0.5) * 0.35, Math.sin(t * 0.37) * 0.2]; // idle sway
  tilt = tilt.map((v, i) => v + (target[i] - v) * Math.min(1, dt * 6));
  smile = Math.max(0, smile - dt * 0.8); wink = Math.max(0, wink - dt * 2.5);
  card.update(t, tilt, { smile: smile > 0.4 ? 1 : 0, wink: wink > 0.3 ? 1 : 0 }, dt);
};
window.__ready = true;
if (qs.has('render')) window.seek = f => { t = 0; for (let i = 0; i <= f; i++) frame(1 / 30); app.render(); };
else app.ticker.add(tk => frame(Math.min(0.05, tk.deltaMS / 1000)));

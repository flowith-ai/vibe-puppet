// VTuber page: the puppet follows your face (MediaPipe FaceLandmarker), or performs by itself when there is
// no camera. ?bg=transparent for an OBS browser source, ?demo=1 for the self-running mode (headless-safe),
// ?wire=1 / ?explode=1 to open the x-ray views, ?puppet=cases/<name>/puppet to swap the character,
// ?w=&h= for a fixed canvas size, ?flip=1 if head turns come out mirrored, ?fps=30 for window.seek(frame).
import { Application } from '../vendor/pixi.min.mjs';
import { loadPuppet, DEFAULT_PARAMS, lifeTrack, lifeAt } from '../runtime/puppet.js';
import { qs, puppetBase, clamp, OneEuro, talkTrack, talkAt, rng, XRay } from './lib.js';

const transparent = qs.get('bg') === 'transparent';
const demo = qs.has('demo');
const fixed = qs.has('w') && qs.has('h');
const FPS = Number(qs.get('fps')) || 30;
const FLIP = qs.get('flip') === '1' ? -1 : 1;
if (transparent) document.body.classList.add('transparent');
if (qs.has('clean') || demo) document.body.classList.add('clean');
const $ = id => document.getElementById(id);
const status = s => { $('status').textContent = s; };

const app = new Application();
await app.init({
  width: fixed ? Number(qs.get('w')) : innerWidth, height: fixed ? Number(qs.get('h')) : innerHeight,
  background: '#0d0f16', backgroundAlpha: transparent ? 0 : 1, antialias: true, preserveDrawingBuffer: true, autoStart: false, resolution: fixed ? 1 : Math.min(2, devicePixelRatio),
  autoDensity: !fixed,
});
$('app').appendChild(app.canvas);

const pup = await loadPuppet(puppetBase());
const { outer, inner } = XRay.wrap(pup);
app.stage.addChild(outer);
const xray = new XRay(pup);
xray.showWire = qs.get('wire') === '1';
xray.explodeTarget = qs.get('explode') === '1' ? 1 : 0;
$('wire').checked = xray.showWire; $('explode').checked = xray.explodeTarget === 1;
$('wire').onchange = e => { xray.showWire = e.target.checked; };
$('explode').onchange = e => { xray.explodeTarget = e.target.checked ? 1 : 0; };

let home = null;
function layout() {
  const W = app.renderer.width / app.renderer.resolution, H = app.renderer.height / app.renderer.resolution;
  const c = pup.data.canvas;
  const s = Math.min(W * 0.92 / c.w, H * 0.98 / c.h);
  pup.pivot.set(c.w / 2, c.h / 2);
  pup.scale.set(s);
  outer.position.set(W / 2, H - c.h * s / 2 + c.h * s * 0.02);
  home = { y: outer.position.y, H };
}
// while exploded, slide the stack to the middle of the screen
function settle() { const e = xray.e || 0; outer.position.y = home.y + (home.H / 2 - home.y) * e; inner.scale.set(1 - 0.24 * e); }
layout();
if (!fixed) addEventListener('resize', () => { app.renderer.resize(innerWidth, innerHeight); layout(); });

// ---------- self-running performance (also the fallback with no camera) ----------
const DUR = 600, life = lifeTrack(DUR, 7), talk = talkTrack(DUR, 11);
const gest = (() => { const r = rng(5), ks = []; for (let t = 0; t < DUR; t += 2.2 + r() * 2.8) ks.push({ t, yaw: (r() - 0.5) * 0.7, roll: (r() - 0.5) * 0.16, pitch: (r() - 0.5) * 0.25 }); return ks; })();
function gestAt(t, f) {
  let i = 0; while (i < gest.length - 1 && gest[i + 1].t <= t) i++;
  const a = gest[i], b = gest[Math.min(i + 1, gest.length - 1)], span = Math.max(0.001, b.t - a.t);
  const x = clamp((t - a.t) / Math.min(span, 0.9), 0, 1), e = x * x * (3 - 2 * x);
  return a[f] + (b[f] - a[f]) * e;
}
function autoParams(t) {
  const P = DEFAULT_PARAMS();
  P.yaw = gestAt(t, 'yaw'); P.roll = gestAt(t, 'roll'); P.pitch = gestAt(t, 'pitch');
  lifeAt(t, life, P);
  P.viseme = talkAt(talk, t);
  if (P.viseme !== 'X') { P.pitch += Math.sin(t * 6.1) * 0.03; P.brow += 0.15; }
  return P;
}

// ---------- face tracking ----------
let landmarker = null, video = $('cam'), faceOn = false, lastSeen = -1e9, faceP = null;
const F = { yaw: new OneEuro(1.5, 0.8), pitch: new OneEuro(1.5, 0.8), roll: new OneEuro(1.5, 0.8), blink: new OneEuro(3, 2), gx: new OneEuro(2, 1), gy: new OneEuro(2, 1), brow: new OneEuro(1.5, 1), jaw: new OneEuro(4, 2) };

async function startFace() {
  status('加载面捕模型…');
  let vision, wasm;
  try { vision = await import('../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'); wasm = new URL('../node_modules/@mediapipe/tasks-vision/wasm', import.meta.url).href; }
  catch { vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/vision_bundle.mjs'); wasm = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'; }
  const fileset = await vision.FilesetResolver.forVisionTasks(wasm);
  let model = new URL('./models/face_landmarker.task', import.meta.url).href;
  if (!(await fetch(model, { method: 'HEAD' }).then(r => r.ok).catch(() => false))) model = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
  landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate: 'GPU' }, runningMode: 'VIDEO', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
  status('请求摄像头…');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  video.srcObject = stream; await video.play(); video.style.display = 'block';
  faceOn = true; status('面捕中（看不到脸时自动演）');
}
function stopFace() {
  faceOn = false; video.style.display = 'none';
  video.srcObject?.getTracks().forEach(t => t.stop()); video.srcObject = null;
  status('自动演中');
}
$('face').onchange = async e => {
  if (e.target.checked) { try { await startFace(); } catch (err) { console.warn(err); e.target.checked = false; status('没有摄像头或未授权，继续自动演'); } }
  else stopFace();
};

const bs = (cats, name) => cats.find(c => c.categoryName === name)?.score || 0;
function readFace(now, dt) {
  if (!faceOn || !landmarker || video.readyState < 2) return null;
  const res = landmarker.detectForVideo(video, now);
  if (!res.faceBlendshapes?.length || !res.facialTransformationMatrixes?.length) return null;
  const m = res.facialTransformationMatrixes[0].data, c = res.faceBlendshapes[0].categories;
  // rotation from the column-major 4x4 matrix
  const yaw = Math.atan2(m[8], m[10]), pitch = Math.asin(clamp(-m[9], -1, 1)), roll = Math.atan2(m[1], m[0]);
  const blink = Math.max(bs(c, 'eyeBlinkLeft'), bs(c, 'eyeBlinkRight'));
  const jaw = bs(c, 'jawOpen'), funnel = bs(c, 'mouthFunnel'), pucker = bs(c, 'mouthPucker');
  const smile = (bs(c, 'mouthSmileLeft') + bs(c, 'mouthSmileRight')) / 2, stretch = (bs(c, 'mouthStretchLeft') + bs(c, 'mouthStretchRight')) / 2;
  const browUp = bs(c, 'browInnerUp') * 1.2 + (bs(c, 'browOuterUpLeft') + bs(c, 'browOuterUpRight')) * 0.4 - (bs(c, 'browDownLeft') + bs(c, 'browDownRight')) * 0.6;
  const gx = ((bs(c, 'eyeLookOutRight') + bs(c, 'eyeLookInLeft')) - (bs(c, 'eyeLookOutLeft') + bs(c, 'eyeLookInRight'))) / 2;
  const gy = ((bs(c, 'eyeLookDownLeft') + bs(c, 'eyeLookDownRight')) - (bs(c, 'eyeLookUpLeft') + bs(c, 'eyeLookUpRight'))) / 2;
  const j = F.jaw.filter(jaw, dt);
  let v = 'X';
  if (j > 0.07 || funnel > 0.3 || pucker > 0.4) {
    if (pucker > 0.45 || funnel > 0.4) v = j > 0.22 ? 'O' : 'U';
    else if (smile > 0.35 || stretch > 0.3) v = j > 0.2 ? 'E' : 'I';
    else v = j > 0.24 ? 'A' : 'E';
  }
  return {
    yaw: clamp(F.yaw.filter(-yaw * FLIP / 0.5, dt), -1, 1),
    pitch: clamp(F.pitch.filter(pitch / 0.45, dt), -1, 1),
    roll: clamp(F.roll.filter(-roll * FLIP, dt), -0.45, 0.45),
    blink: clamp((F.blink.filter(blink, dt) - 0.22) / 0.45, 0, 1),
    gazeX: clamp(F.gx.filter(-gx * FLIP * 1.6, dt), -1, 1), gazeY: clamp(F.gy.filter(gy * 1.6, dt), -1, 1),
    brow: clamp(F.brow.filter(browUp, dt), -1, 1), viseme: v,
  };
}

// ---------- frame ----------
let t = 0;
function frame(dt, now) {
  t += dt;
  let P;
  const f = readFace(now, dt);
  if (f) { lastSeen = t; faceP = f; }
  if (faceOn && faceP && t - lastSeen < 1.2) {
    P = DEFAULT_PARAMS(); Object.assign(P, faceP);
    const s = DEFAULT_PARAMS(); lifeAt(t, life, s);
    P.breath = s.breath; P.bodyRoll = s.bodyRoll + P.roll * 0.22;
  } else P = autoParams(t);
  pup.pose(P, dt);
  xray.update(dt, outer, inner);
  settle();
  app.render();
}

// deterministic stepping for recording / screenshots (self-running mode only)
let last = -1;
window.seek = async frameNo => {
  if (frameNo <= last) { t = 0; last = -1; pup.time = 0; for (const s of pup.sim.values()) Object.assign(s, { ox: 0, oy: 0, vx: 0, vy: 0, last: null }); xray.explode = 0; }
  for (let i = last + 1; i <= frameNo; i++) {
    if (i < frameNo) { t += 1 / FPS; pup.pose(autoParams(t), 1 / FPS); xray.update(1 / FPS, outer, inner); settle(); }
    else frame(1 / FPS, 0);
  }
  last = frameNo;
};

if (demo) { await window.seek(0); }
else {
  let prev = performance.now();
  const loop = now => { const dt = Math.min(0.05, (now - prev) / 1000); prev = now; frame(dt, now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  if (qs.get('face') === '1') { $('face').checked = true; $('face').onchange({ target: $('face') }); }
}
window.__ready = true;

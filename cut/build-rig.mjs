// Build a puppet.json from a folder of full-canvas, pixel-aligned part PNGs.
// Usage: node cut/build-rig.mjs <puppetDir>   (expects <puppetDir>/parts/*.png, all the same size)
// Parts are trimmed to their alpha bounds; pivots (neck, head, waist, eyes) are derived from part bounds.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const dir = process.argv[2];
if (!dir) { console.error('usage: build-rig.mjs <puppetDir>'); process.exit(1); }
const partsDir = path.join(dir, 'parts');
const outDir = path.join(dir, 'rig');
fs.mkdirSync(outDir, { recursive: true });

// Draw order and roles. A part file may be "brows" (both sides) or "brow_l"/"brow_r".
const ORDER = [
  ['back_hair', 'hair'], ['body', 'body'], ['face_base', 'face'],
  ['eye_white', 'eyeWhite'], ['iris', 'iris'], ['lash', 'lash'], ['eyes_closed', 'eyesClosed'],
  ['brow', 'brow'], ['mouth', 'mouth'], ['front_hair', 'hair'], ['accessory', 'accessory'],
];
const SPLIT = { eye_whites: 'eye_white', irises: 'iris', lashes: 'lash', brows: 'brow' };

async function alphaBounds(buf, w, h, x0 = 0, x1 = w) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) {
    if (buf[(y * w + x) * 4 + 3] > 8) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

const files = fs.readdirSync(partsDir).filter(f => f.endsWith('.png'));
let W = 0, H = 0;
const raw = {};
for (const f of files) {
  const { data, info } = await sharp(path.join(partsDir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (!W) { W = info.width; H = info.height; }
  if (info.width !== W || info.height !== H) throw new Error(`${f} is ${info.width}x${info.height}, expected ${W}x${H}: parts must be full-canvas and aligned`);
  raw[f.replace(/\.png$/, '')] = data;
}

// face center decides left/right splits
const faceB = raw.face_base ? await alphaBounds(raw.face_base, W, H) : { x: W * 0.3, y: H * 0.2, w: W * 0.4, h: H * 0.3 };
const midX = Math.round(faceB.x + faceB.w / 2);

// The model paints the whole skull on face_base. Hidden under the hair at rest, it peeks out above the hair
// once the head turns (face and hair move by different amounts), so fade the face out above the forehead.
if (raw.face_base && raw.brows) {
  const bb = await alphaBounds(raw.brows, W, H);
  if (bb) {
    const cut = bb.y - 0.25 * faceB.w, fe = 0.06 * faceB.w;
    const f = raw.face_base = Buffer.from(raw.face_base);
    for (let y = 0; y < Math.min(H, cut + fe); y++) { const k = Math.max(0, Math.min(1, (y - cut) / fe)); if (k >= 1) continue; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4 + 3; f[i] = Math.round(f[i] * k); } }
  }
}

// The iris is clipped by its eye white so it can look around without leaving the eye. Models paint the white
// smaller than the iris (the lashes hide the overlap), which would crop the iris; grow the white to cover it.
if (raw.eye_whites && raw.irises) {
  const w = raw.eye_whites = Buffer.from(raw.eye_whites), ir = raw.irises;
  const rs = [], gs = [], bs = [];
  for (let i = 0; i < w.length; i += 4) if (w[i + 3] > 250 && ir[i + 3] < 10) { rs.push(w[i]); gs.push(w[i + 1]); bs.push(w[i + 2]); }
  const med = a => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 245;
  const sc = [med(rs), med(gs), med(bs)];
  for (let i = 0; i < w.length; i += 4) {
    if (ir[i + 3] <= w[i + 3]) continue;
    const a0 = w[i + 3] / 255, a1 = ir[i + 3] / 255;
    for (let c = 0; c < 3; c++) w[i + c] = Math.round((w[i + c] * a0 + sc[c] * (a1 - a0)) / a1);
    w[i + 3] = ir[i + 3];
  }
}

const parts = [];
async function emit(id, data, x0 = 0, x1 = W) {
  const b = await alphaBounds(data, W, H, x0, x1);
  if (!b) return null;
  const pad = 2;
  const bx = Math.max(0, b.x - pad), by = Math.max(0, b.y - pad);
  const bw = Math.min(W - bx, b.w + pad * 2), bh = Math.min(H - by, b.h + pad * 2);
  // zero out pixels outside [x0,x1) for split parts, then extract
  let src = data;
  if (x0 !== 0 || x1 !== W) {
    src = Buffer.from(data);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < x0 || x >= x1) src[(y * W + x) * 4 + 3] = 0;
  }
  await sharp(src, { raw: { width: W, height: H, channels: 4 } }).extract({ left: bx, top: by, width: bw, height: bh }).png().toFile(path.join(outDir, `${id}.png`));
  return { x: bx, y: by, w: bw, h: bh };
}

// a drawn-new part that fit.mjs flagged (e.g. a mouth twice the size of the face's own) is left out;
// the runtime falls back to the nearest shape that exists
const qaPath = path.join(dir, 'qa.json');
const qaParts = fs.existsSync(qaPath) ? JSON.parse(fs.readFileSync(qaPath, 'utf8')).parts || {} : {};
for (const [n, r] of Object.entries(qaParts)) if (r.warn && n.startsWith('mouth_') && n !== 'mouth_X' && raw[n]) { console.error(`  leaving out ${n}: ${r.warn}`); delete raw[n]; }
for (const [name, data] of Object.entries(raw)) {
  const base = SPLIT[name];
  if (base) {
    const l = await emit(`${base}_l`, data, 0, midX); if (l) parts.push({ id: `${base}_l`, ...l });
    const r = await emit(`${base}_r`, data, midX, W); if (r) parts.push({ id: `${base}_r`, ...r });
  } else {
    const b = await emit(name, data); if (b) parts.push({ id: name, ...b });
  }
}

function roleOf(id) {
  for (const [prefix, role] of ORDER) if (id === prefix || id.startsWith(prefix + '_') || id.startsWith(prefix)) return { role, z: ORDER.findIndex(o => o[0] === prefix) };
  return { role: 'accessory', z: ORDER.length };
}
for (const p of parts) {
  const { role, z } = roleOf(p.id);
  p.role = role; p.z = z;
  p.src = `rig/${p.id}.png`;
  p.group = role === 'body' ? 'body' : 'head';
  if (p.id.startsWith('mouth_')) p.viseme = p.id.slice(6);
  if (/_l$/.test(p.id)) p.side = 'l'; if (/_r$/.test(p.id)) p.side = 'r';
  // depth: how much a part moves when the head turns (outline 0, features forward, back hair backward)
  p.depth = { hair: p.id === 'back_hair' ? -0.1 : 0.3, face: 0, eyeWhite: 0.3, iris: 0.34, lash: 0.32, eyesClosed: 0.32, brow: 0.36, mouth: 0.28, accessory: 0.2, body: 0 }[role] ?? 0;
  if (role === 'hair') p.physics = { pin: p.id === 'back_hair' ? 0.3 : 0.22, stiffness: p.id === 'back_hair' ? 7 : 10, damping: 0.86, wind: p.id === 'back_hair' ? 5 : 3.5 };
}
parts.sort((a, b) => a.z - b.z);

const faceP = faceB; // the face's full extent (skull included), measured before the forehead fade
const bodyP = parts.find(p => p.id === 'body');
const eyeL = parts.find(p => p.id === 'eye_white_l'), eyeR = parts.find(p => p.id === 'eye_white_r');
const center = b => b && [b.x + b.w / 2, b.y + b.h / 2];
const rig = {
  version: 1,
  canvas: { w: W, h: H },
  pivots: {
    head: center(faceP),
    neck: [faceP.x + faceP.w / 2, faceP.y + faceP.h * 0.92],
    waist: bodyP ? [bodyP.x + bodyP.w / 2, Math.min(H, bodyP.y + bodyP.h * 0.95)] : [W / 2, H],
    faceRadius: faceP.w / 2,
  },
  eyes: { l: center(eyeL), r: center(eyeR), size: eyeL ? Math.max(eyeL.w, eyeL.h) : 60 },
  parts,
};
fs.writeFileSync(path.join(dir, 'puppet.json'), JSON.stringify(rig, null, 1));
console.log(`puppet.json: ${parts.length} parts, canvas ${W}x${H}, visemes ${parts.filter(p => p.viseme).map(p => p.viseme).join('')}`);

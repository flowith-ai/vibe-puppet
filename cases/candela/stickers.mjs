// Candela's own sticker set (stickers/make.mjs reads it): her voice, not a bouncy idol's — slow smiles, a wink, a raised
// brow, and two in her second form. Serif type, no tilt; a dark sheet (her second form's rig was cut on black).
export const sheet = { r: 20, g: 12, b: 8, alpha: 1 };
export const stroke = '#1a0c06';
const type = { family: "'Songti SC','STSong',serif", weight: 900, rot: 0, size: 0.16 };
const day = { frame: { radius: 0.2, y: 0.5 } }, seraph = { rig: 'puppet-climax', frame: { radius: 0.17, y: 0.66 } };
export default ({ loop, talk, sin }) => [
  { id: 'evening', text: '晚上好', color: '#ffd27a', ...type, ...day, head: loop(p => ({ roll: 0.06 * sin(p), smile: 0.5, brow: 0.15, blink: p > 0.55 && p < 0.68 ? 1 : 0 })), mouth: talk(t => [t < 0.8 ? Math.max(0, Math.sin(t * Math.PI / 0.8)) * 0.5 : 0, 0.1]) },
  { id: 'hmm', text: '嗯哼', color: '#ff9a5c', ...type, ...day, head: loop(p => ({ wink: p > 0.25 && p < 0.7 ? 1 : 0, smile: 0.7, roll: -0.06 * Math.sin(Math.min(1, p * 2) * Math.PI / 2) * (p < 0.85 ? 1 : 0), brow: 0.25 })), mouth: talk(() => [0, 0]) },
  { id: 'good', text: '真乖', color: '#f2d08a', ...type, ...day, head: loop(p => ({ pitch: 0.16 * Math.max(0, sin(p, 2)), smile: 1, roll: 0.04 * sin(p) })), mouth: talk(() => [0, 0]) },
  { id: 'again', text: '再说一遍？', color: '#ffb36b', ...type, size: 0.13, ...day, head: loop(p => ({ roll: 0.12 * Math.min(1, p * 4) * (p < 0.9 ? 1 : 0), yaw: 0.12, brow: 0.9, gx: -0.6, smile: 0.3 })), mouth: talk(() => [0, 0]) },
  { id: 'no', text: '不许', color: '#ff7a5c', ...type, ...day, head: loop(p => ({ yaw: 0.28 * sin(p, 2), brow: -0.6, roll: 0.02 * sin(p, 2), smile: 0.1 })), mouth: talk(t => [0.15 + 0.08 * Math.sin(t * 7), -0.3]) },
  { id: 'night', text: '晚安', color: '#e8c38a', ...type, ...day, head: loop(p => ({ blink: 1, pitch: 0.12 + 0.05 * sin(p), roll: 0.08 * sin(p), smile: 0.4 })), mouth: talk(() => [0, 0]) },
  { id: 'light', text: '照亮你', color: '#ffcf6a', ...type, ...seraph, head: loop(p => ({ smile: 0.45, flap: 0.18 + 0.12 * sin(p) })), mouth: talk(t => [t < 0.9 ? Math.max(0, Math.sin(t * Math.PI / 0.9)) * 0.45 : 0, 0.1]) },
  { id: 'blaze', text: '燃起来了', color: '#ff8a2a', ...type, size: 0.14, ...seraph, head: loop(p => ({ smile: 0.2, flap: 0.35 * Math.abs(sin(p, 2)) })), mouth: talk(() => [0, 0]) },
];

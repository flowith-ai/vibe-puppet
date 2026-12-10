// Draws a simple synthetic character as aligned full-canvas part PNGs, to test the runtime
// before real Nano Banana 3 parts exist. Not used in production.
import sharp from 'sharp';
import fs from 'fs';
const W = 1024, H = 1536, out = process.argv[2] || 'cases/_test/puppet';
fs.mkdirSync(out + '/parts', { recursive: true });
const cx = 512, fy = 560;
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`);
const parts = {
  back_hair: `<path d="M262 520 C250 250 774 250 762 520 L790 1050 C700 1110 324 1110 234 1050 Z" fill="#3a2a5e"/>`,
  body: `<rect x="462" y="760" width="100" height="120" fill="#f2d3c0"/><path d="M300 900 C330 830 694 830 724 900 L780 1536 L244 1536 Z" fill="#e9eef8"/><path d="M450 860 L512 960 L574 860 Z" fill="#d23c5a"/>`,
  face_base: `<ellipse cx="${cx}" cy="${fy}" rx="230" ry="260" fill="#f7dccb"/><ellipse cx="282" cy="${fy+10}" rx="26" ry="44" fill="#f2cdb9"/><ellipse cx="742" cy="${fy+10}" rx="26" ry="44" fill="#f2cdb9"/><path d="M505 640 q7 14 14 0" stroke="#d9a891" stroke-width="5" fill="none"/>`,
  eye_white_l: `<ellipse cx="420" cy="590" rx="62" ry="50" fill="#ffffff"/>`,
  eye_white_r: `<ellipse cx="604" cy="590" rx="62" ry="50" fill="#ffffff"/>`,
  iris_l: `<circle cx="420" cy="595" r="38" fill="#4b6fd1"/><circle cx="420" cy="595" r="17" fill="#141a33"/><circle cx="406" cy="580" r="9" fill="#fff"/>`,
  iris_r: `<circle cx="604" cy="595" r="38" fill="#4b6fd1"/><circle cx="604" cy="595" r="17" fill="#141a33"/><circle cx="590" cy="580" r="9" fill="#fff"/>`,
  lash_l: `<path d="M352 585 Q420 520 488 585" stroke="#20182e" stroke-width="10" fill="none" stroke-linecap="round"/>`,
  lash_r: `<path d="M536 585 Q604 520 672 585" stroke="#20182e" stroke-width="10" fill="none" stroke-linecap="round"/>`,
  eyes_closed: `<path d="M356 600 Q420 640 484 600" stroke="#20182e" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M540 600 Q604 640 668 600" stroke="#20182e" stroke-width="9" fill="none" stroke-linecap="round"/>`,
  brows: `<path d="M360 500 Q420 470 480 495" stroke="#3a2a5e" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M544 495 Q604 470 664 500" stroke="#3a2a5e" stroke-width="12" fill="none" stroke-linecap="round"/>`,
  mouth_X: `<path d="M480 700 Q512 712 544 700" stroke="#b04a5a" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  mouth_A: `<ellipse cx="512" cy="708" rx="34" ry="30" fill="#7a2034"/><ellipse cx="512" cy="724" rx="20" ry="9" fill="#e07a8a"/>`,
  mouth_I: `<rect x="470" y="696" width="84" height="18" rx="9" fill="#7a2034"/><rect x="476" y="697" width="72" height="7" fill="#fff"/>`,
  mouth_U: `<ellipse cx="512" cy="706" rx="16" ry="16" fill="#7a2034"/>`,
  mouth_E: `<ellipse cx="512" cy="706" rx="36" ry="17" fill="#7a2034"/><rect x="484" y="692" width="56" height="7" fill="#fff"/>`,
  mouth_O: `<ellipse cx="512" cy="708" rx="24" ry="27" fill="#7a2034"/>`,
  front_hair: `<path d="M282 560 C270 300 754 300 742 560 C700 430 640 420 600 470 C580 420 540 420 512 480 C480 420 440 420 420 470 C380 420 320 430 282 560 Z" fill="#4a3676"/><path d="M282 520 L250 860 L300 860 L320 560 Z" fill="#4a3676"/><path d="M742 520 L774 860 L724 860 L704 560 Z" fill="#4a3676"/>`,
};
for (const [k, v] of Object.entries(parts)) await sharp(svg(v)).png().toFile(`${out}/parts/${k}.png`);
console.log('parts', Object.keys(parts).length);

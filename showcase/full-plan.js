// The long version's clock, shared by the page (showcase/full.js) and the mix (showcase/full-mix.mjs):
// chapters one after the other; a chapter with footage holds its first frame for `hold` seconds while its
// title comes in, then plays its items back to back. Title and end chapters are just `len` long.
export const WIPE = 0.55;
export function timeline(PLAN, GEN) {
  const HOLD = PLAN.hold ?? 1;
  const chapters = [];
  let t = 0;
  for (const ch of PLAN.chapters) {
    const C = { ...ch, t0: t, items: [] };
    if (!ch.items) { C.body = t; C.t1 = t + ch.len; }
    else {
      let u = t + HOLD; C.body = u;
      for (const it of ch.items) {
        const len = it.len ?? GEN.clips[it.id].len;
        C.items.push({ ...it, len, t0: u, t1: u + len });
        u += len;
      }
      C.t1 = u;
    }
    chapters.push(C);
    t = C.t1;
  }
  return { chapters, total: t };
}
export const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

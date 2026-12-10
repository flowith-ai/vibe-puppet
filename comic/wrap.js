// Chinese-aware line breaking for speech bubbles (browser and Node): break between phrases first (after
// punctuation; an ellipsis opens the phrase it leads into), never start a line with closing punctuation, and choose
// the largest font size that fits the box — preferring a smaller size over breaking inside a phrase.
const CLOSE = '，。！？、：；）》」』’”,.!?:;)~～';
export function phrases(text) {
  const out = []; let cur = '';
  for (const ch of text) {
    if (ch === '…' && cur && !cur.endsWith('…')) { out.push(cur); cur = ''; }
    cur += ch;
    if (CLOSE.includes(ch)) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out.reduce((a, p) => { if (a.length && [...p].every(c => CLOSE.includes(c))) a[a.length - 1] += p; else a.push(p); return a; }, []);
}
export function wrap(text, per) {
  const rows = []; let row = '', broken = false;
  const len = s => [...s].length;
  for (const p of phrases(text)) {
    if (len(row) + len(p) <= per) { row += p; continue; }
    if (row) { rows.push(row); row = ''; }
    let rest = [...p];
    while (rest.length > per) {
      let cut = per; while (cut > 1 && CLOSE.includes(rest[cut])) cut--;
      rows.push(rest.slice(0, cut).join('')); rest = rest.slice(cut); broken = true;
    }
    row = rest.join('');
  }
  if (row) rows.push(row);
  return { rows, broken };
}
export function fit(text, w, h, max = 72, min = 14) {
  for (const allowBreak of [false, true]) {
    for (let size = Math.min(max, h * 0.55); size >= min; size -= 1) {
      const { rows, broken } = wrap(text, Math.max(1, Math.floor(w / (size * 1.02))));
      if (broken && !allowBreak) continue;
      if (rows.length * size * 1.25 <= h) return { size: Math.round(size), rows };
    }
  }
  return { size: min, rows: wrap(text, Math.max(1, Math.floor(w / min))).rows };
}

// Cue timing: anything in a film can be timed against the script instead of the clock, so a new voice take
// (different pacing) never needs re-keying.  { "cue": 3, "dt": 0.2 } = 0.2 s after line 3 starts;
// { "cueEnd": 3 } = when line 3 ends.  Spans (overlays, clips, actors) take t0 from cue/cueEnd and t1 from
// "until" (end of that line) / "untilStart" (start of that line) / "len" (seconds), each plus "dt1".
// Lines without audio timing yet get an estimate from their length, so drafts play before any voice exists.
// Shared by the browser player and the Node renderer.
export function resolveCues(film) {
  const lines = film.lines || [];
  let t = film.voice?.start ?? 0.6;
  for (const L of lines) {
    if (L.t === undefined) L.t = +t.toFixed(3);
    if (L.dur === undefined && !L.visemes) L.dur = Math.max(1, [...(L.say || L.text || '')].length * 0.21);
    t = L.t + (L.dur ?? 2) + (film.voice?.gap ?? 0.45);
  }
  const lineAt = (n, end) => {
    const L = lines[n - 1]; if (!L) throw new Error(`cue ${n}: there is no line ${n}`);
    return L.t + (end ? (L.dur ?? 2) : 0);
  };
  const r3 = x => +x.toFixed(3);
  const span = o => 'html' in o || 'frames' in o || 'src' in o && ('t1' in o || 'until' in o || 'len' in o) || 'until' in o || 'untilStart' in o || 'len' in o;
  const walk = o => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    const hasCue = o.cue !== undefined || o.cueEnd !== undefined;
    if (hasCue) {
      const start = r3(lineAt(o.cue ?? o.cueEnd, o.cue === undefined) + (o.dt || 0));
      if (span(o)) o.t0 = start; else o.t = start;
    }
    // a span's end can follow the script even when its start is a plain time
    if (span(o) && (hasCue || o.t0 !== undefined)) {
      if (o.until !== undefined) o.t1 = r3(lineAt(o.until, true) + (o.dt1 || 0));
      else if (o.untilStart !== undefined) o.t1 = r3(lineAt(o.untilStart, false) + (o.dt1 || 0));
      else if (o.len !== undefined && o.t0 !== undefined) o.t1 = r3(o.t0 + o.len);
    }
    for (const [k, v] of Object.entries(o)) if (k !== 'lines' && v && typeof v === 'object') walk(v);
  };
  walk(film);
  // keyframe lists must stay in time order after cue resolution
  const sortKeys = a => Array.isArray(a) && a.length && a.every(k => k && typeof k === 'object' && 't' in k) && a.sort((x, y) => x.t - y.t);
  sortKeys(film.camera); sortKeys(film.head);
  for (const k of Object.values(film.tracks || {})) sortKeys(k);
  for (const A of film.actors || [film.puppet].filter(Boolean)) { sortKeys(A.path); sortKeys(A.xray); }
  if (film.autoDuration && lines.length) {
    const end = Math.max(...lines.map(L => L.t + (L.dur ?? 2)));
    film.duration = +(end + (film.tail ?? 1.5)).toFixed(2);
  }
  return film;
}

// Inserts: video-model shots that pause the film. While one plays the film's clock stops (voice, puppet,
// captions, everything), then resumes exactly where it was, so the shot can start and end on the film's own
// frames. Film time is the script's clock; output time is the finished video's.
//   inserts: [{ "cue": 5, "dt": 0.6, "frames": "stunt/fly/frames", "count": 121, "fps": 24, "len": 5.04, "audio": "stunt/fly/clip.wav" }]
export function timeMap(film) {
  const ins = (film.inserts || []).filter(i => i.len > 0).map(i => ({ ...i, at: i.t0 ?? i.at ?? 0 })).sort((a, b) => a.at - b.at);
  const toFilm = tOut => {
    let shift = 0;
    for (const i of ins) {
      if (tOut < i.at + shift) break;
      if (tOut < i.at + shift + i.len) return { t: i.at, insert: i, local: tOut - i.at - shift };
      shift += i.len;
    }
    return { t: tOut - shift };
  };
  const toOut = tFilm => tFilm + ins.reduce((s, i) => s + (tFilm >= i.at ? i.len : 0), 0);
  const outAt = i => i.at + ins.reduce((s, j) => s + (j.at < i.at || (j.at === i.at && ins.indexOf(j) < ins.indexOf(i)) ? j.len : 0), 0);
  // a sound that runs on film time, starting at film time s: the pieces it plays in, in output time
  const pieces = s => {
    const cuts = [...new Set(ins.filter(i => i.at > s).map(i => i.at))], out = [];
    let a = s;
    for (const c of [...cuts, Infinity]) { out.push({ from: a - s, to: c === Infinity ? null : c - s, at: toOut(a) }); a = c; }
    return out;
  };
  return { inserts: ins, toFilm, toOut, outAt, pieces, total: film.duration + ins.reduce((s, i) => s + i.len, 0) };
}

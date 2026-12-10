// Sound design from code: impacts, whooshes, risers, glitches, ticks and shutters synthesised sample by sample
// (seeded noise, so the same events always make the same file). render(events, seconds) → stereo Float32 at 48 kHz.
export const SR = 48000;
function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }
const clampi = (v, a, b) => Math.max(a, Math.min(b, v));

// one-pole filters
const lp = (k) => { let y = 0; return x => (y += k * (x - y)); };
const hpf = (k) => { let y = 0, px = 0; return x => { y = k * (y + x - px); px = x; return y; }; };
const kOf = f => 1 - Math.exp(-2 * Math.PI * f / SR);

const VOICES = {
  // a deep drop with a transient on top
  impact({ gain = 1, len = 1.6, seed = 1 }) {
    const n = Math.round(len * SR), out = new Float32Array(n), r = rng(seed), f = lp(kOf(900));
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, fr = 32 + 46 * Math.exp(-t * 9);
      ph += 2 * Math.PI * fr / SR;
      const sub = Math.sin(ph) * Math.exp(-t * 2.6) * 0.95;
      const body = f(r()) * Math.exp(-t * 18) * 1.6;
      const click = i < 240 ? r() * (1 - i / 240) * 0.7 : 0;
      out[i] = (sub + body + click) * gain;
    }
    return out;
  },
  // band-passed noise swept up or down, panned across
  whoosh({ gain = 1, len = 0.6, up = true, seed = 2 }) {
    const n = Math.round(len * SR), out = new Float32Array(n * 2), r = rng(seed);
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const p = i / n, env = Math.sin(Math.PI * Math.pow(p, up ? 1.6 : 0.6)) ** 2;
      const fc = up ? 300 + 5200 * p * p : 5500 - 5200 * Math.sqrt(p), k = kOf(fc);
      a += k * (r() - a); b += k * (a - b);
      const s = (a - b) * env * 2.4 * gain, pan = up ? p : 1 - p;
      out[i * 2] = s * Math.cos(pan * Math.PI / 2) * 1.2; out[i * 2 + 1] = s * Math.sin(pan * Math.PI / 2) * 1.2;
    }
    out.stereo = true;
    return out;
  },
  // noise and a gliding tone that climb into the next hit
  riser({ gain = 1, len = 1.7, seed = 3 }) {
    const n = Math.round(len * SR), out = new Float32Array(n), r = rng(seed), h = hpf(0.97);
    let ph = 0, ph2 = 0;
    for (let i = 0; i < n; i++) {
      const p = i / n, env = Math.pow(p, 2.2) * (i > n - 200 ? (n - i) / 200 : 1);
      ph += 2 * Math.PI * (220 + 1600 * p * p) / SR; ph2 += 2 * Math.PI * (330 + 2400 * p * p) / SR;
      out[i] = (h(r()) * 0.6 + Math.sin(ph) * 0.18 + Math.sin(ph2) * 0.1) * env * gain;
    }
    return out;
  },
  // bitcrushed bursts and square chirps
  glitch({ gain = 1, len = 0.18, seed = 4 }) {
    const n = Math.round(len * SR), out = new Float32Array(n), r = rng(seed);
    let hold = 0, v = 0, ph = 0, f = 400 + Math.abs(r()) * 3000, seg = 0;
    for (let i = 0; i < n; i++) {
      if (seg-- <= 0) { seg = Math.round((0.012 + Math.abs(r()) * 0.03) * SR); f = 200 + Math.abs(r()) * 4000; }
      if (hold-- <= 0) { hold = 6 + Math.round(Math.abs(r()) * 20); v = Math.round(r() * 3) / 3; }
      ph += f / SR;
      const sq = (ph % 1) < 0.5 ? 1 : -1;
      out[i] = (v * 0.6 + sq * 0.25) * gain * (1 - i / n) * 0.5;
    }
    return out;
  },
  // a short UI tick
  tick({ gain = 1, freq = 2400, len = 0.05, seed = 5 }) {
    const n = Math.round(len * SR), out = new Float32Array(n), r = rng(seed);
    for (let i = 0; i < n; i++) { const t = i / SR; out[i] = (Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 90) * 0.5 + (i < 90 ? r() * 0.5 * (1 - i / 90) : 0)) * gain; }
    return out;
  },
  // a camera shutter: two clicks
  shutter({ gain = 1, seed = 6 }) {
    const n = Math.round(0.09 * SR), out = new Float32Array(n), r = rng(seed), f = lp(kOf(3500));
    for (let i = 0; i < n; i++) { const t = i / SR; const c1 = t < 0.008 ? 1 - t / 0.008 : 0, c2 = t > 0.045 && t < 0.055 ? 1 - (t - 0.045) / 0.01 : 0; out[i] = f(r()) * (c1 + c2 * 0.7) * 1.4 * gain; }
    return out;
  },
};

// events: [{ at, kind, gain, ...params }] → interleaved stereo Float32Array
export function render(events, seconds) {
  const n = Math.ceil(seconds * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (const e of events) {
    const buf = VOICES[e.kind](e), st = !!buf.stereo;
    const i0 = Math.round(e.at * SR), pan = e.pan ?? 0, gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
    if (st) { for (let i = 0; i < buf.length / 2; i++) { const j = i0 + i; if (j < 0 || j >= n) continue; L[j] += buf[i * 2]; R[j] += buf[i * 2 + 1]; } }
    else for (let i = 0; i < buf.length; i++) { const j = i0 + i; if (j < 0 || j >= n) continue; L[j] += buf[i] * gl * 1.41; R[j] += buf[i] * gr * 1.41; }
  }
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { out[i * 2] = Math.tanh(L[i]); out[i * 2 + 1] = Math.tanh(R[i]); }
  return out;
}

export function wav(samples, channels = 2) {
  const n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(channels, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * channels * 2, 28); buf.writeUInt16LE(channels * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(clampi(Math.round(samples[i] * 32767), -32768, 32767), 44 + i * 2);
  return buf;
}

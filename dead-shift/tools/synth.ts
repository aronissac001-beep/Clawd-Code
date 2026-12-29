// Original sound effects, drawn from noise and simple tones, for the cases where
// the source game's sound has no usable licence.
type Voice = (t: number, noise: () => number) => number;
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));
const saw = (p: number) => 2 * (p % 1) - 1;
/** Four seconds of a tune: [beat, semitones above A3, beats long] at eight beats to the phrase. All our own. */
const TUNES: Record<string, [number, number, number][]> = {
  bells: [[0, 15, 1], [1, 19, 1], [2, 22, 1.5], [3.5, 20, 0.5], [4, 19, 1], [5, 15, 1], [6, 17, 2]],
  reed: [[0, 3, 1.5], [1.5, 7, 0.5], [2, 10, 1], [3, 8, 1], [4, 7, 1.5], [5.5, 5, 0.5], [6, 3, 1.8]],
  strings: [[0, 0, 0.5], [0.5, 7, 0.5], [1, 12, 1], [2, 10, 0.5], [2.5, 7, 0.5], [3, 5, 1], [4, 3, 0.5], [4.5, 7, 0.5], [5, 10, 1], [6, 7, 1.8]],
};
const tune = (id: string, tone: (t: number, f: number, len: number) => number): Voice => (t) => { let a = 0; for (const [b, s, n] of TUNES[id]) { const at = t - b / 2; if (at >= 0 && at < 2.4) a += tone(at, 220 * 2 ** (s / 12), n / 2); } return a * Math.min(1, (4 - t) / 0.08); };
const VOICES: Record<string, [number, number, Voice]> = { // seconds, low-pass 0..1, voice
  tune_bells: [4, 0.7, tune('bells', (t, f) => Math.exp(-t / 0.5) * Math.min(1, t / 0.002) * (Math.sin(2 * Math.PI * f * t) * 0.3 + Math.sin(2 * Math.PI * f * 3.9 * t) * 0.07 * Math.exp(-t / 0.08)))],
  tune_reed: [4, 0.35, tune('reed', (t, f, n) => t > n ? 0 : Math.min(1, t / 0.05) * Math.min(1, (n - t) / 0.06) * (saw(f * t + 0.004 * Math.sin(t * 34)) * 0.22 + Math.sin(2 * Math.PI * f * t) * 0.12))],
  tune_strings: [4, 0.45, tune('strings', (t, f) => Math.exp(-t / 0.4) * Math.min(1, t / 0.003) * (saw(f * t) * 0.2 + Math.sin(2 * Math.PI * f * t) * 0.2))],
  chant: [1.5, 0.3, (t, n) => { const e = Math.sin(Math.min(1, t / 1.5) * Math.PI) ** 0.8; let a = 0; for (const f of [98, 98.7, 146.6, 196.4]) a += Math.sin(2 * Math.PI * f * t + 1.6 * Math.sin(t * 11 + f)); return e * (a * 0.16 + n() * 0.35 * Math.max(0, Math.sin(t * 27)) ** 2); }],
  woke: [3.6, 0.2, (t, n) => { const e = Math.min(1, t / 0.9) * Math.exp(-Math.max(0, t - 1.8) / 0.7), f = 41 - 5 * t; return e * (saw(f * t) * 0.7 + saw(f * 1.498 * t) * 0.45 + Math.sin(2 * Math.PI * f * 0.5 * t) * 0.6 + n() * 0.35 * (0.5 + 0.5 * Math.sin(t * 23))) * (0.75 + 0.25 * Math.sin(t * 17 + 3 * Math.sin(t * 2.1))); }],
  chitter: [0.5, 0.2, (t, n) => { const p = t * 26, q = p - Math.floor(p); return Math.exp(-q * 9) * (n() * 0.8 + Math.sin(t * 9000) * 0.3) * Math.sin(Math.min(1, t / 0.5) * Math.PI); }],
  groan1: [1.4, 0.22, (t, n) => { const e = Math.sin(Math.min(1, t / 1.4) * Math.PI), f = 82 + 14 * Math.sin(t * 3.1) - 18 * t; return e * (saw(f * t) * 0.8 + saw(f * 1.51 * t) * 0.25 + n() * 0.5) * (0.6 + 0.4 * Math.sin(t * 47)); }],
  groan2: [1.1, 0.26, (t, n) => { const e = Math.min(1, t / 0.2) * Math.exp(-Math.max(0, t - 0.5) / 0.22), f = 104 - 32 * t; return e * (saw(f * t) * 0.8 + n() * 0.7) * (0.55 + 0.45 * Math.sin(t * 61 + 2 * Math.sin(t * 9))); }],
  groan3: [1.5, 0.18, (t, n) => { const e = Math.sin(Math.min(1, t / 1.5) * Math.PI) ** 0.7, f = 66 + 22 * Math.sin(t * 2.2); return e * (saw(f * t) * 1 + saw(f * 2.02 * t) * 0.2 + n() * 0.6) * (0.6 + 0.4 * Math.sin(t * 35)); }],
  flash: [0.5, 0.9, (t, n) => env(t, 0.001, 0.02) * n() * 0.9 + env(t, 0.004, 0.16) * Math.sin(2 * Math.PI * (2600 + 1800 * t) * t) * 0.12],
  stomp: [0.34, 0.16, (t, n) => env(t, 0.002, 0.05) * (Math.sin(2 * Math.PI * (74 - 60 * t) * t) * 1.3 + n() * 0.5) + env(Math.max(0, t - 0.1), 0.01, 0.05) * (t > 0.1 ? 1 : 0) * n() * 0.35],
  hydraulic: [0.7, 0.3, (t, n) => Math.sin(Math.min(1, t / 0.7) * Math.PI) ** 0.6 * (saw((90 + 160 * t) * t) * 0.18 + Math.sin(2 * Math.PI * (380 + 420 * t) * t) * 0.12 + n() * 0.25)],
  clunk: [0.16, 0.35, (t, n) => env(t, 0.001, 0.012) * n() * 0.7 + env(Math.max(0, t - 0.06), 0.001, 0.02) * (t > 0.06 ? 1 : 0) * (Math.sin(t * 1100) * 0.5 + n() * 0.4)],
  pickup: [0.12, 0.25, (t, n) => env(t, 0.02, 0.025) * n() * 0.6],
  rustle1: [0.26, 0.4, (t, n) => env(t, 0.05, 0.06) * n() * (0.4 + 0.4 * Math.sin(t * 95))],
  rustle2: [0.3, 0.32, (t, n) => env(t, 0.04, 0.08) * n() * (0.4 + 0.4 * Math.sin(t * 71 + 1))],
  rustle3: [0.22, 0.46, (t, n) => env(t, 0.03, 0.05) * n() * (0.4 + 0.4 * Math.sin(t * 120 + 2))],
  cloth: [0.34, 0.18, (t, n) => env(t, 0.09, 0.08) * n() * 0.9],
  whoosh: [0.28, 0.12, (t, n) => Math.sin(Math.min(1, t / 0.28) * Math.PI) ** 2 * n() * 1.6],
  slip: [0.5, 0.6, (t) => env(t, 0.01, 0.16) * Math.sin(2 * Math.PI * (420 * t + 900 * t * t)) * 0.5 + (t > 0.34 ? env(t - 0.34, 0.002, 0.04) * Math.sin(t * 480) : 0)],
  buckle: [0.1, 0.5, (t, n) => env(t, 0.001, 0.01) * n() * 0.6 + env(t, 0.001, 0.02) * Math.sin(t * 9000) * 0.2],
  unbuckle: [0.12, 0.5, (t, n) => env(t, 0.001, 0.008) * n() * 0.5 + (t > 0.05 ? env(t - 0.05, 0.001, 0.01) * n() * 0.4 : 0)],
  honk: [0.42, 0.45, (t) => { const f = 330 * (1 - 0.12 * Math.min(1, t / 0.4)); return Math.min(1, t / 0.015) * (t < 0.3 ? 1 : Math.exp(-(t - 0.3) / 0.03)) * (saw(f * t) * 0.35 + saw(f * 1.012 * t) * 0.35 + saw(f * 2 * t) * 0.15); }],
  gasp: [0.9, 0.2, (t, n) => Math.sin(Math.min(1, t / 0.9) * Math.PI) * n() * (0.7 + 0.3 * Math.sin(t * 60)) * 1.3],
  hiss: [0.6, 0.6, (t, n) => env(t, 0.02, 0.2) * n() * 0.5],
  glass: [0.18, 0.8, (t, n) => env(t, 0.001, 0.05) * (Math.sin(t * 14500) * 0.35 + Math.sin(t * 21000) * 0.2) + env(t, 0.001, 0.008) * n() * 0.5],
  ignite: [0.6, 0.14, (t, n) => env(t, 0.06, 0.18) * n() * 2.2],
  down: [0.7, 0.4, (t) => env(t, 0.01, 0.35) * saw(210 * t - 110 * t * t) * 0.4],
  up: [0.35, 0.4, (t) => env(t, 0.02, 0.18) * Math.sin(2 * Math.PI * (300 * t + 500 * t * t)) * 0.45],
  sear: [0.3, 0.6, (t, n) => env(t, 0.005, 0.09) * (n() * 0.4 + saw((900 - 1500 * t) * t) * 0.35)],
  zap: [0.35, 0.8, (t, n) => env(t, 0.002, 0.14) * n() * (Math.sin(t * 700) > 0 ? 0.7 : 0.1)],
  shot: [0.35, 0.45, (t, n) => env(t, 0.001, 0.05) * n() * 1.4 + env(t, 0.001, 0.09) * Math.sin(t * 520) * 0.6],
  fist1: [0.16, 0.2, (t, n) => env(t, 0.002, 0.035) * (n() * 1.4 + Math.sin(t * 620) * 0.8)],
  fist2: [0.16, 0.16, (t, n) => env(t, 0.002, 0.04) * (n() * 1.5 + Math.sin(t * 520) * 0.9)],
  club: [0.22, 0.3, (t, n) => env(t, 0.001, 0.045) * (n() * 0.9 + Math.sin(t * 900) * 0.6) + env(t, 0.001, 0.06) * Math.sin(t * 5200) * 0.12],
  slice: [0.24, 0.75, (t, n) => env(t, 0.03, 0.05) * n() * 0.6 * (0.5 + 0.5 * Math.sin(t * 5000)) + (t > 0.07 ? env(t - 0.07, 0.002, 0.03) * n() * 0.5 : 0)],
  miss: [0.2, 0.16, (t, n) => Math.sin(Math.min(1, t / 0.2) * Math.PI) ** 3 * n() * 1.5],
  crack: [0.4, 0.5, (t, n) => env(t, 0.001, 0.05) * n() * 0.8 + env(t, 0.001, 0.14) * (Math.sin(t * 1900) * 0.3 + Math.sin(t * 2870) * 0.25)],
  spark: [0.3, 0.85, (t, n) => env(t, 0.001, 0.12) * (n() > 0.55 ? n() * 0.8 : 0)],
  ratchet: [0.5, 0.5, (t, n) => env((t * 14) % 1 / 14, 0.001, 0.008) * n() * 0.7],
  weld: [0.9, 0.5, (t, n) => Math.min(1, t / 0.05) * Math.min(1, (0.9 - t) / 0.1) * n() * (0.35 + 0.3 * Math.sin(t * 380) * Math.sin(t * 61))],
  snip: [0.16, 0.7, (t, n) => env(t, 0.001, 0.012) * n() * 0.5 + (t > 0.07 ? env(t - 0.07, 0.001, 0.01) * n() * 0.8 : 0)],
  gust: [1.5, 0.09, (t, n) => Math.sin((t / 1.5) * Math.PI) * n() * (1.7 + 0.6 * Math.sin(t * 9))],
  charge: [0.9, 0.5, (t) => Math.min(1, t / 0.1) * Math.min(1, (0.9 - t) / 0.05) * Math.sin(2 * Math.PI * (260 * t + 420 * t * t)) * 0.32],
  siren: [1.4, 0.5, (t) => Math.min(1, t / 0.02) * Math.min(1, (1.4 - t) / 0.05) * saw(((t * 2.2) % 1 < 0.5 ? 620 : 480) * t) * 0.28],
  klaxon: [0.9, 0.6, (t) => Math.min(1, t / 0.01) * Math.min(1, (0.9 - t) / 0.06) * (saw(311 * t) * 0.24 + saw((t < 0.45 ? 466 : 370) * t) * 0.24)],
  announce: [1.5, 0.5, (t) => [[0, 523], [0.22, 659], [0.44, 784]].reduce((a, [s, f]) => a + (t > s ? env(t - s, 0.01, 0.32) * (Math.sin(2 * Math.PI * f * t) * 0.3 + Math.sin(4 * Math.PI * f * t) * 0.08) : 0), 0)],
  alert: [1.6, 0.4, (t) => Math.min(1, t / 0.02) * Math.min(1, (1.6 - t) / 0.08) * (((t * 2.5) % 1) < 0.6 ? 1 : 0.15) * (saw(392 * t) * 0.18 + saw(466 * t) * 0.16)],
  briefing: [2.6, 0.3, (t, n) => [[0, 98], [0.55, 92.5], [1.1, 73.4]].reduce((a, [s, f]) => a + (t > s ? env(t - s, 0.02, 0.6) * (saw(f * t) * 0.24 + Math.sin(2 * Math.PI * f * 2 * t) * 0.16) : 0), 0) + env(t, 0.5, 0.5) * n() * 0.12],
  body1: [0.3, 0.12, (t, n) => env(t, 0.003, 0.07) * (n() * 1.6 + Math.sin(t * 330))],
  body2: [0.34, 0.1, (t, n) => env(t, 0.003, 0.08) * (n() * 1.7 + Math.sin(t * 280)) + (t > 0.13 ? env(t - 0.13, 0.002, 0.04) * n() * 0.8 : 0)],
  pry: [0.42, 0.4, (t, n) => env(t, 0.05, 0.12) * saw((240 + 160 * Math.sin(t * 30)) * t) * 0.3 + (t > 0.3 ? env(t - 0.3, 0.001, 0.03) * n() : 0)],
  hum: [0.45, 0.5, (t) => env(t, 0.03, 0.22) * (saw(95 * t) * 0.3 + saw((190 + 300 * t) * t) * 0.2)],
  squeak: [0.22, 0.7, (t) => env(t, 0.02, 0.09) * Math.sin(2 * Math.PI * (1500 * t + 260 * Math.sin(t * 22))) * 0.4],
};
export function synth(name: string, rate: number): Buffer {
  const v = VOICES[name];
  if (!v) throw new Error(`no such sound: ${name}`);
  let seed = 1234567, low = 0;
  const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed / 2 ** 31) - 1; };
  const n = Math.round(v[0] * rate), out = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) { low += (v[2](i / rate, noise) - low) * v[1]; out.writeInt16LE(Math.max(-1, Math.min(1, low)) * 22000 | 0, i * 2); }
  return out;
}

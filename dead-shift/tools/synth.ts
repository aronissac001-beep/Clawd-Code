// Original sound effects, drawn from noise and simple tones, for the cases where
// the source game's sound has no usable licence.
type Voice = (t: number, noise: () => number) => number;
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));
const saw = (p: number) => 2 * (p % 1) - 1;
const VOICES: Record<string, [number, number, Voice]> = { // seconds, low-pass 0..1, voice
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

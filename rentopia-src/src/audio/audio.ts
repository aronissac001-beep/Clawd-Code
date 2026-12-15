// All sound is synthesised with WebAudio at runtime: no audio files.
// iOS only allows audio after a user gesture, so unlock() runs on the first tap.

let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let musicBus: GainNode;
let noiseBuf: AudioBuffer;
let muted = localStorage.getItem('rentopia:muted') === '1';
let musicOn = localStorage.getItem('rentopia:music') !== '0';
let musicTimer: ReturnType<typeof setTimeout> | null = null;

export function isMuted() { return muted; }
export function isMusicOn() { return musicOn; }

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.8;
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.22;
    musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Play a silent buffer to fully unlock on iOS.
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050);
    s.connect(ctx.destination);
    s.start(0);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('rentopia:muted', m ? '1' : '0');
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
}

export function setMusic(on: boolean) {
  musicOn = on;
  localStorage.setItem('rentopia:music', on ? '1' : '0');
  if (on) startMusic();
  else stopMusic();
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else ctx.resume().catch(() => {});
});

// ---------------------------------------------------------------- building blocks

function env(g: GainNode, t: number, a: number, peak: number, d: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; at?: number; slide?: number; attack?: number; bus?: GainNode } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + (opts.at ?? 0);
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(freq * opts.slide, t + dur);
  env(g, t, opts.attack ?? 0.005, opts.vol ?? 0.3, dur);
  o.connect(g).connect(opts.bus ?? sfxBus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, opts: { freq?: number; q?: number; vol?: number; at?: number; type?: BiquadFilterType } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + (opts.at ?? 0);
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.value = opts.freq ?? 2000;
  f.Q.value = opts.q ?? 1;
  const g = ctx.createGain();
  env(g, t, 0.002, opts.vol ?? 0.3, dur);
  s.connect(f).connect(g).connect(sfxBus);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
}

// ---------------------------------------------------------------- effects

export const sfx = {
  tap() { tone(880, 0.06, { type: 'triangle', vol: 0.12 }); },
  error() { tone(180, 0.18, { type: 'square', vol: 0.08 }); tone(150, 0.2, { type: 'square', vol: 0.08, at: 0.09 }); },
  shake() { for (let k = 0; k < 4; k++) noise(0.04, { freq: 3000, q: 4, vol: 0.12, at: k * 0.06 }); },
  diceHit(n: number) {
    const v = 0.35 / n;
    noise(0.05, { freq: 2500, q: 3, vol: v });
    tone(1200 + Math.random() * 400, 0.03, { type: 'square', vol: v * 0.3 });
    noise(0.04, { freq: 1800, q: 5, vol: v * 0.7, at: 0.03 });
  },
  hop(i: number) { tone(420 + (i % 8) * 35, 0.08, { type: 'sine', vol: 0.16, slide: 1.4 }); },
  land() { tone(140, 0.14, { type: 'sine', vol: 0.35, slide: 0.6 }); noise(0.08, { freq: 500, vol: 0.12, type: 'lowpass' }); },
  coin() { tone(1567, 0.09, { type: 'square', vol: 0.06 }); tone(2093, 0.22, { type: 'square', vol: 0.06, at: 0.07 }); },
  pay() { tone(988, 0.08, { type: 'triangle', vol: 0.12 }); tone(740, 0.14, { type: 'triangle', vol: 0.12, at: 0.08 }); },
  cash() { for (let k = 0; k < 6; k++) tone(1400 + Math.random() * 900, 0.12, { type: 'square', vol: 0.04, at: k * 0.05 }); tone(523, 0.4, { type: 'triangle', vol: 0.15, at: 0.05 }); },
  buy() { [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.28, { type: 'triangle', vol: 0.16, at: k * 0.07 })); },
  build() { noise(0.06, { freq: 400, vol: 0.4, type: 'lowpass' }); tone(196, 0.12, { vol: 0.3 }); tone(1046, 0.3, { type: 'triangle', vol: 0.1, at: 0.08 }); },
  jail() {
    [220, 311, 466, 587].forEach((f) => tone(f, 1.0, { type: 'square', vol: 0.05 }));
    noise(0.3, { freq: 3500, q: 8, vol: 0.15 });
  },
  unjail() { tone(660, 0.1, { type: 'triangle', vol: 0.15 }); tone(990, 0.2, { type: 'triangle', vol: 0.15, at: 0.08 }); },
  card() { noise(0.25, { freq: 4000, q: 0.6, vol: 0.12, type: 'highpass' }); tone(784, 0.2, { type: 'sine', vol: 0.1, at: 0.15 }); },
  payday() { [523, 659, 784, 1047, 1319].forEach((f, k) => tone(f, 0.25, { type: 'triangle', vol: 0.14, at: k * 0.06 })); this.cash(); },
  gavel() { noise(0.05, { freq: 900, q: 2, vol: 0.5 }); tone(260, 0.12, { vol: 0.3, slide: 0.7 }); },
  bid() { tone(1318, 0.07, { type: 'triangle', vol: 0.12 }); },
  turn() { tone(880, 0.3, { type: 'sine', vol: 0.15 }); tone(1320, 0.4, { type: 'sine', vol: 0.1, at: 0.1 }); },
  tick() { tone(1500, 0.03, { type: 'square', vol: 0.05 }); },
  alarm() { tone(440, 0.15, { type: 'sawtooth', vol: 0.08 }); tone(440, 0.15, { type: 'sawtooth', vol: 0.08, at: 0.22 }); },
  bankrupt() { [392, 370, 349, 262].forEach((f, k) => tone(f, 0.35, { type: 'triangle', vol: 0.15, at: k * 0.22 })); },
  whoosh() { noise(0.45, { freq: 800, q: 0.7, vol: 0.2 }); },
  trade() { tone(660, 0.12, { type: 'triangle', vol: 0.12 }); tone(880, 0.12, { type: 'triangle', vol: 0.12, at: 0.1 }); },
  win() {
    const seq = [523, 659, 784, 1047, 784, 1047, 1319];
    seq.forEach((f, k) => tone(f, 0.35, { type: 'triangle', vol: 0.18, at: k * 0.13 }));
    [262, 330, 392].forEach((f) => tone(f, 1.6, { type: 'sine', vol: 0.12, at: 0.9, attack: 0.1 }));
  },
};

// ---------------------------------------------------------------- music
// A gentle generative loop: warm electric-piano chords, a soft bass and a sparse
// pentatonic melody over a ii-V-I-vi progression in F. Original composition.

const CHORDS = [
  [55, 58, 62, 65], // Gm7
  [48, 52, 55, 58], // C7
  [53, 57, 60, 64], // Fmaj7
  [50, 53, 57, 60], // Dm7
];
const SCALE = [65, 67, 69, 72, 74, 77, 79, 81];
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

let bar = 0;
let nextBarAt = 0;

function epiano(m: number, t: number, dur: number, vol: number) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o2.type = 'triangle';
  o.frequency.value = mtof(m);
  o2.frequency.value = mtof(m) * 2.001;
  const g2 = ctx.createGain();
  g2.gain.value = 0.18;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(vol * 0.4, t + 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  o2.connect(g2).connect(g);
  g.connect(musicBus);
  o.start(t); o2.start(t);
  o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}

function scheduleBar() {
  if (!ctx || !musicOn) return;
  const beat = 60 / 84;
  const t0 = Math.max(nextBarAt, ctx.currentTime + 0.05);
  const chord = CHORDS[bar % CHORDS.length];
  chord.forEach((m, k) => epiano(m, t0 + k * 0.012, beat * 3.6, 0.05));
  epiano(chord[0] - 12, t0, beat * 1.8, 0.09);
  epiano(chord[0] - 12 + 7, t0 + beat * 2, beat * 1.8, 0.07);
  // Sparse melody, seeded by the bar so it repeats in a pleasant 8-bar phrase.
  for (let b = 0; b < 4; b++) {
    const r = Math.sin((bar % 8) * 12.9898 + b * 78.233) * 43758.5453;
    const f = r - Math.floor(r);
    if (f < 0.45) continue;
    const note = SCALE[Math.floor(f * 100) % SCALE.length];
    epiano(note, t0 + b * beat + (f > 0.8 ? beat / 2 : 0), beat * 1.2, 0.035);
  }
  // Brushed shaker on the off-beats.
  for (let b = 0; b < 8; b++) {
    if (b % 2 === 0) continue;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6000;
    const g = ctx.createGain();
    const t = t0 + (b * beat) / 2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.025, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    s.connect(f).connect(g).connect(musicBus);
    s.start(t, Math.random());
    s.stop(t + 0.1);
  }
  nextBarAt = t0 + beat * 4;
  bar++;
  musicTimer = setTimeout(scheduleBar, (nextBarAt - ctx.currentTime - 0.4) * 1000);
}

export function startMusic() {
  if (!ctx || !musicOn || musicTimer) return;
  nextBarAt = ctx.currentTime + 0.1;
  scheduleBar();
}

export function stopMusic() {
  if (musicTimer) clearTimeout(musicTimer);
  musicTimer = null;
}

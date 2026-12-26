// v0.10.1 MART: the sound of machines (owner MART). Render time only: nothing here reads or writes the sim.
//
//   MV              what the renderer saw this frame. js/engine/art/machines2.js adds to it while it draws, so a machine
//                   off screen, on another level or under a paused clock is silent without any search:
//                     n    turning machines drawn, each weighted by its power share (0-1)
//                     x    the sum of their screen-plane x, by the same weight (world units; x / n is where they sit)
//                     w    how many machines were drawn at all (tests, the frame log)
//                     cue  short sounds to play: { k: a voice name, x } (a lever thrown, a gate dropped, the bell)
//   cue(k, x)       ask for a short sound at world x (at most CUES a frame; the rest are dropped)
//   machineVoice(eng, name, out, t)   the voices 'clunk', 'gateshut' and 'machbell' for audio.js voice(); 0 for any other
//   loopTarget(n)   the gear loop's gain for a weighted count n (pure; at most LOOP_MAX, so it sits under everything)
//   machineSound    .tick(engine, view, saver): once a frame after the draw. Plays the cues through engine.play (Sound,
//                   Effects volume and the voice cap apply) and holds one looping source on the effects bus, panned to
//                   the machines in view; the source is released IDLE seconds after the last one stops.

const CUES = 4, IDLE = 5, SR = 22050, LOOP_S = 2;
export const LOOP_MAX = 0.075;
export const MV = { n: 0, x: 0, w: 0, cue: [] };
export function cue(k, x) { if (MV.cue.length < CUES) MV.cue.push({ k, x }); }
export const MACHINE_SFX = Object.freeze(['clunk', 'gateshut', 'machbell']);
export const loopTarget = (n) => (n > 0 ? LOOP_MAX * Math.min(1, 0.35 + n / 12) : 0);

/** The short voices. Returns the length in seconds, or 0 when the name is not one of them. */
export function machineVoice(eng, name, out, t) {
  const r = 0.96 + Math.random() * 0.08;   // sound only, as every voice in audio.js
  switch (name) {
    case 'clunk':      // a lever thrown: the wooden knock, then the catch falling into its iron notch
      eng.osc('triangle', 210 * r, 95, t, 0.07, out, 0.26, 0.002); eng.noiseBurst(t, 0.03, out, 0.12, 'bandpass', 1500 * r, 0, 1.5);
      eng.osc('square', 1240 * r, 900, t + 0.055, 0.03, out, 0.03, 0.001); eng.osc('sine', 130 * r, 70, t + 0.055, 0.07, out, 0.16, 0.002);
      return 0.14;
    case 'gateshut':   // a gate or sluice landing in its seat
      eng.noiseBurst(t, 0.12, out, 0.05, 'bandpass', 700 * r, 1100, 4); eng.osc('sine', 105 * r, 48, t + 0.1, 0.16, out, 0.3, 0.003);
      eng.noiseBurst(t + 0.1, 0.06, out, 0.1, 'lowpass', 900, 300, 1);
      return 0.28;
    case 'machbell':   // a small bronze bell: a strike and four inharmonic partials
      for (const [f, a, d] of [[740, 0.13, 0.8], [1480 * 1.007, 0.06, 0.5], [2009, 0.05, 0.35], [3120, 0.025, 0.2]]) eng.osc('sine', f, f * 0.998, t, d, out, a, 0.002);
      eng.noiseBurst(t, 0.02, out, 0.06, 'highpass', 3000, 0, 1);
      return 0.85;
    default: return 0;
  }
}

/** Two seconds of a slow gear train: a soft wooden tooth 8 times, every fourth one heavier, over an axle's low rub. */
function loopBuffer(c) {
  const n = SR * LOOP_S, buf = c.createBuffer(1, n, SR), d = buf.getChannelData(0);
  let q = 0x2f6e2b1, lo = 0;
  const rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 2147483648 - 1; };
  for (let i = 0; i < n; i++) { lo += (rnd() - lo) * 0.02; const e = Math.min(1, i / 600, (n - i) / 600); d[i] = lo * 0.9 * e; }
  for (let k = 0; k < 8; k++) {
    const at = (k * n) / 8, big = k % 4 === 0, f = big ? 150 : 235 + (k & 1) * 30, len = SR * (big ? 0.11 : 0.06);
    for (let i = 0; i < len; i++) { const t = i / SR; d[at + i] += (Math.sin(6.2832 * f * t) * (big ? 0.55 : 0.32) + rnd() * 0.12 * Math.exp(-t * 160)) * Math.exp(-t * (big ? 34 : 60)) * Math.min(1, i / 30); }
  }
  return buf;
}

class MachineSound {
  constructor() { this.c = null; this.buf = null; this.src = null; this.gain = null; this.pan = null; this.quiet = 0; this.next = 0; this.st = { made: 0, dropped: 0, cues: 0, target: 0 }; }
  stop() {
    if (!this.src) return;
    try { this.src.stop(); this.src.disconnect(); this.gain.disconnect(); if (this.pan) this.pan.disconnect(); } catch (_) { /* gone */ }
    this.src = this.gain = this.pan = null; this.st.dropped++;
  }
  tick(eng, view = null, saver = false) {
    const n = MV.n, x = n > 0 ? MV.x / n : 0, cues = MV.cue;
    MV.n = MV.x = MV.w = 0;
    if (!eng || !eng.ready || eng.muted || !eng.sfxBus) { cues.length = 0; this.stop(); return; }
    const c = eng.ctx, now = c.currentTime;
    const cx = view ? (view.x0 + view.x1) / 2 : 0, hw = view ? Math.max(1, (view.x1 - view.x0) / 2) : 1;
    const panOf = (wx) => (view ? Math.max(-1, Math.min(1, (wx - cx) / hw)) * 0.7 : 0);
    for (const q of cues) { eng.play(q.k, { vol: q.k === 'machbell' ? 0.7 : 0.6, pan: panOf(q.x) }); this.st.cues++; }
    cues.length = 0;
    if (this.c !== c) { this.stop(); this.c = c; this.buf = null; }   // a rebuilt engine
    if (now < this.next) return;
    this.next = now + 0.25;
    const g = saver ? 0 : loopTarget(n);
    this.st.target = g;
    if (!this.src) {
      if (g <= 0) return;
      if (!this.buf) this.buf = loopBuffer(c);
      this.src = c.createBufferSource(); this.src.buffer = this.buf; this.src.loop = true;
      this.gain = c.createGain(); this.gain.gain.value = 0;
      this.pan = c.createStereoPanner ? c.createStereoPanner() : null;
      this.src.connect(this.gain);
      if (this.pan) { this.gain.connect(this.pan); this.pan.connect(eng.sfxBus); } else this.gain.connect(eng.sfxBus);
      this.src.start(now); this.st.made++; this.quiet = now;
    }
    this.gain.gain.setTargetAtTime(g, now, 0.35);
    if (g > 0) { this.quiet = now; if (this.pan) this.pan.pan.setTargetAtTime(panOf(x), now, 0.2); }
    else if (now - this.quiet > IDLE) this.stop();
  }
}
export const machineSound = new MachineSound();

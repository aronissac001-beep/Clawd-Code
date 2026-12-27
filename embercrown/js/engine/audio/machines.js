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
    flowSound.tick(eng, view, saver);   // v0.10.2 FART: steam and pipes in view
    modernSound.tick(eng, view, saver);   // v0.11.0 MART: dynamos and compressors in view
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

// ---- v0.10.2 FART: steam, pipes and engines (owner FART) ---------------------------------------------------------------
// Two more loops and four short voices, by the same rules as above: only what is drawn is heard, all of it on the effects
// bus, quiet, panned to where it stands, silent when the clock stands still or under Battery saver.
//
//   FV              what the renderer saw this frame (js/engine/art/pipes3.js adds to it while it draws):
//                     hiss, hx   escaping steam and air, 0-1 a source, and the x of it by the same weight
//                     chug, cx   engines, each weighted by its speed 0-1, and their x; top: the fastest one's speed
//   flowVoice(eng, name, out, t)   'drip', 'reliefwhistle', 'pipeburst', 'valveturn' for audio.js voice(); 0 for any other
//   hissTarget(n), chugTarget(n), chugRate(v)   the loops' gains and the engine's pace for its speed (pure)
//   flowSound       .tick(...) is called by machineSound.tick
export const FV = { hiss: 0, hx: 0, chug: 0, cx: 0, top: 0 };
export const FLOW_SFX = Object.freeze(['drip', 'reliefwhistle', 'pipeburst', 'valveturn']);
export const HISS_MAX = 0.05, CHUG_MAX = 0.06;
export const hissTarget = (n) => (n > 0 ? HISS_MAX * Math.min(1, 0.25 + n / 3) : 0);
export const chugTarget = (n) => (n > 0 ? CHUG_MAX * Math.min(1, 0.5 + n / 4) : 0);
/** The loop holds four strokes at 1; an idling engine takes about one a second, a full one about four. */
export const chugRate = (v) => 0.5 + 1.1 * Math.max(0, Math.min(1, v));

export function flowVoice(eng, name, out, t) {
  const r = 0.94 + Math.random() * 0.12;
  switch (name) {
    case 'drip':           // one drop into a shallow puddle: a quick rise, and a smaller one after it
      eng.osc('sine', 620 * r, 1180 * r, t, 0.045, out, 0.1, 0.002); eng.osc('sine', 900 * r, 1500 * r, t + 0.07, 0.03, out, 0.035, 0.002);
      return 0.12;
    case 'reliefwhistle':  // a relief valve lifting: a breathy two-note whistle that settles, over a rush of steam
      eng.osc('sine', 1560 * r, 1880 * r, t, 0.7, out, 0.035, 0.09); eng.osc('triangle', 2090 * r, 2340 * r, t + 0.03, 0.6, out, 0.014, 0.12);
      eng.noiseBurst(t, 0.8, out, 0.07, 'bandpass', 3400, 2200, 1.2);
      return 0.85;
    case 'pipeburst':      // a seam giving way: a crack, a low knock, then the rush
      eng.noiseBurst(t, 0.05, out, 0.3, 'bandpass', 1900 * r, 700, 1); eng.osc('sine', 170 * r, 52, t, 0.22, out, 0.32, 0.002);
      eng.osc('square', 940 * r, 520, t + 0.01, 0.05, out, 0.05, 0.001); eng.noiseBurst(t + 0.04, 0.7, out, 0.12, 'highpass', 2600, 1500, 0.8);
      return 0.8;
    case 'valveturn':      // an iron handle a quarter round: a dry squeak and a stop
      eng.osc('sawtooth', 410 * r, 560 * r, t, 0.09, out, 0.03, 0.02); eng.noiseBurst(t, 0.09, out, 0.04, 'bandpass', 2200 * r, 1500, 5);
      eng.osc('triangle', 240 * r, 120, t + 0.1, 0.06, out, 0.1, 0.002);
      return 0.18;
    default: return 0;
  }
}
/** Two seconds of steam escaping: high, soft noise with a slow uneven breath. The ends meet. */
function hissBuffer(c) {
  const n = SR * LOOP_S, buf = c.createBuffer(1, n, SR), d = buf.getChannelData(0), over = 1200;
  let q = 0x51c9a77, lo = 0, lo2 = 0;
  const raw = new Float32Array(n + over), rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 2147483648 - 1; };
  for (let i = 0; i < n + over; i++) { const w = rnd(); lo += (w - lo) * 0.32; lo2 += (lo - lo2) * 0.7; raw[i] = (w - lo2) * 0.42; }
  for (let i = 0; i < n; i++) { const a = i < over ? i / over : 1, w = raw[i] * a + (i < over ? raw[n + i] * (1 - a) : 0); d[i] = w * (0.82 + 0.18 * Math.sin((i / n) * 6.2832 * 3)); }
  return buf;
}
/** Two seconds of an engine: four strokes, each an exhaust chuff and the soft knock of the crosshead. */
function chugBuffer(c) {
  const n = SR * LOOP_S, buf = c.createBuffer(1, n, SR), d = buf.getChannelData(0);
  let q = 0x3ad4b1, lo = 0;
  const rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 2147483648 - 1; };
  for (let k = 0; k < 4; k++) {
    const at = (k * n) / 4, amp = k % 2 ? 0.78 : 1, len = SR * 0.3;
    for (let i = 0; i < len; i++) { const t = i / SR; lo += (rnd() - lo) * 0.16; d[at + i] += amp * (lo * 1.5 * Math.min(1, t / 0.02) * Math.exp(-t * 11) + Math.sin(6.2832 * (78 - 60 * t) * t) * 0.5 * Math.exp(-t * 20)); }
    const kn = at + SR * 0.26; for (let i = 0; i < SR * 0.05; i++) { const t = i / SR; d[kn + i] += Math.sin(6.2832 * 330 * t) * 0.16 * Math.exp(-t * 90) * Math.min(1, i / 20); }
  }
  return buf;
}
/** One looping source, made when it is first wanted and let go IDLE seconds after it was last heard. */
class FlowLoop {
  constructor(make) { this.make = make; this.c = null; this.buf = null; this.src = null; this.gain = null; this.pan = null; this.quiet = 0; this.next = 0; }
  stop() { if (!this.src) return; try { this.src.stop(); this.src.disconnect(); this.gain.disconnect(); if (this.pan) this.pan.disconnect(); } catch (_) { /* gone */ } this.src = this.gain = this.pan = null; }
  to(eng, g, pan, rate) {
    const c = eng.ctx, now = c.currentTime;
    if (this.c !== c) { this.stop(); this.c = c; this.buf = null; this.next = 0; }
    if (now < this.next) return;
    this.next = now + 0.2;
    if (!this.src) {
      if (g <= 0) return;
      if (!this.buf) this.buf = this.make(c);
      this.src = c.createBufferSource(); this.src.buffer = this.buf; this.src.loop = true;
      this.gain = c.createGain(); this.gain.gain.value = 0; this.src.connect(this.gain);
      this.pan = c.createStereoPanner ? c.createStereoPanner() : null;
      if (this.pan) { this.gain.connect(this.pan); this.pan.connect(eng.sfxBus); } else this.gain.connect(eng.sfxBus);
      this.src.start(now); this.quiet = now;
    }
    this.gain.gain.setTargetAtTime(g, now, g > 0 ? 0.3 : 0.15);
    if (g > 0) { this.quiet = now; if (this.pan) this.pan.pan.setTargetAtTime(pan, now, 0.2); if (rate) this.src.playbackRate.setTargetAtTime(rate, now, 0.4); }
    else if (now - this.quiet > IDLE) this.stop();
  }
}
class FlowSound {
  constructor() { this.hiss = new FlowLoop(hissBuffer); this.chug = new FlowLoop(chugBuffer); this.st = { hiss: 0, chug: 0, rate: 0 }; }
  tick(eng, view = null, saver = false) {
    const h = FV.hiss, hx = h > 0 ? FV.hx / h : 0, e = FV.chug, ex = e > 0 ? FV.cx / e : 0, top = FV.top;
    FV.hiss = FV.hx = FV.chug = FV.cx = FV.top = 0;
    if (!eng || !eng.ready || eng.muted || !eng.sfxBus) { this.hiss.stop(); this.chug.stop(); return; }
    const cx = view ? (view.x0 + view.x1) / 2 : 0, hw = view ? Math.max(1, (view.x1 - view.x0) / 2) : 1;
    const panOf = (wx) => (view ? Math.max(-1, Math.min(1, (wx - cx) / hw)) * 0.7 : 0);
    this.st.hiss = saver ? 0 : hissTarget(h); this.st.chug = saver ? 0 : chugTarget(e); this.st.rate = chugRate(top);
    this.hiss.to(eng, this.st.hiss, panOf(hx), 0); this.chug.to(eng, this.st.chug, panOf(ex), this.st.rate);
  }
}
export const flowSound = new FlowSound();

// ---- v0.11.0 MART: dynamos, compressors, breakers, sprayers and arcs (owner MART) ----------------------------------------
// Two loops and three short voices, by the same rules as above: only what is drawn is heard, on the effects bus, quiet,
// panned to where it stands, silent when the clock stands still or under Battery saver.
//
//   DV              what the renderer saw this frame (js/engine/render/modernfx.js adds to it): hum, hx dynamos by how much
//                   they make 0-1 and the x of it by that weight; chuff, cx compressors the same; top the fastest one
//   modernVoice(eng, name, out, t)   'arcspark', 'sprayhiss', 'breaker' for audio.js voice(); 0 for any other
//   humTarget(n), chuffTarget(n), chuffRate(v)   the loops' gains and the compressor's pace (pure)
//   modernSound     .tick(...) is called by machineSound.tick
export const DV = { hum: 0, hx: 0, chuff: 0, cx: 0, top: 0 };
export const MODERN_SFX = Object.freeze(['arcspark', 'sprayhiss', 'breaker']);
export const HUM_MAX = 0.04, CHUFF_MAX = 0.05;
export const humTarget = (n) => (n > 0 ? HUM_MAX * Math.min(1, 0.45 + n / 5) : 0);
export const chuffTarget = (n) => (n > 0 ? CHUFF_MAX * Math.min(1, 0.55 + n / 4) : 0);
/** The loop holds three strokes in two seconds at 1. */
export const chuffRate = (v) => 0.55 + 0.6 * Math.max(0, Math.min(1, v));
export function modernVoice(eng, name, out, t) {
  const r = 0.95 + Math.random() * 0.1;   // sound only
  switch (name) {
    case 'arcspark':     // a strike: a dry snap, a short buzz that falls away, two small ticks after it
      eng.noiseBurst(t, 0.025, out, 0.3, 'highpass', 2600, 0, 0.8); eng.osc('sawtooth', 190 * r, 92, t, 0.16, out, 0.09, 0.001);
      eng.noiseBurst(t + 0.01, 0.17, out, 0.1, 'bandpass', 4200 * r, 1700, 1.4);
      eng.noiseBurst(t + 0.2, 0.012, out, 0.07, 'highpass', 3800, 0, 1); eng.noiseBurst(t + 0.27, 0.01, out, 0.045, 'highpass', 4400, 0, 1);
      return 0.32;
    case 'sprayhiss':    // the brass rose opens: a small valve, then a fine hiss that thins out
      eng.osc('triangle', 520 * r, 300, t, 0.03, out, 0.05, 0.001); eng.noiseBurst(t + 0.02, 0.75, out, 0.07, 'highpass', 4600, 6200, 0.7);
      eng.noiseBurst(t + 0.02, 0.4, out, 0.03, 'bandpass', 2300 * r, 1500, 1);
      return 0.8;
    case 'breaker':      // a brass switch falling over: two clicks close together and a small ring
      eng.osc('square', 1500 * r, 700, t, 0.012, out, 0.07, 0.001); eng.noiseBurst(t, 0.018, out, 0.16, 'bandpass', 2100 * r, 0, 1.6);
      eng.osc('triangle', 330 * r, 140, t + 0.035, 0.05, out, 0.16, 0.001); eng.osc('sine', 1870 * r, 1850, t + 0.04, 0.16, out, 0.02, 0.002);
      return 0.22;
    default: return 0;
  }
}
/** Two seconds of a dynamo: a low even hum with its brushes' faint rustle. Whole turns only, so the ends meet. */
function humBuffer(c) {
  const n = SR * LOOP_S, buf = c.createBuffer(1, n, SR), d = buf.getChannelData(0), over = 900;
  let q = 0x1d872b41, lo = 0;
  const raw = new Float32Array(n + over);
  for (let i = 0; i < n + over; i++) { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; const w = q / 2147483648 - 1; lo += (w - lo) * 0.5; raw[i] = w - lo; }
  for (let i = 0; i < n; i++) {
    const t = (i / SR) * 6.2832, a = i < over ? i / over : 1, w = raw[i] * a + (i < over ? raw[n + i] * (1 - a) : 0);
    d[i] = (Math.sin(t * 73) * 0.5 + Math.sin(t * 146) * 0.3 + Math.sin(t * 219.5) * 0.12 + Math.sin(t * 292) * 0.08) * (0.9 + 0.1 * Math.sin(t * 1.5)) + w * 0.05 * (0.6 + 0.4 * Math.sin(t * 9));
  }
  return buf;
}
/** Two seconds of a compressor: three strokes, each a soft in-breath, a round thump and a short puff. */
function chuffBuffer(c) {
  const n = SR * LOOP_S, buf = c.createBuffer(1, n, SR), d = buf.getChannelData(0), step = Math.floor(n / 3);
  let q = 0x2ab91f7, lo = 0, hi = 0;
  const rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 2147483648 - 1; };
  for (let k = 0; k < 3; k++) {
    const at = k * step;
    for (let i = 0; i < SR * 0.24; i++) { const u = i / (SR * 0.24); lo += (rnd() - lo) * 0.25; d[at + i] += lo * 0.35 * Math.sin(u * Math.PI); }
    const b0 = at + Math.floor(SR * 0.27);
    for (let i = 0; i < SR * 0.26; i++) { const t = i / SR; hi += (rnd() - hi) * 0.42; d[b0 + i] += Math.sin(6.2832 * (92 - 90 * t) * t) * 0.6 * Math.exp(-t * 26) * Math.min(1, i / 40) + hi * 0.55 * Math.exp(-t * 17) * Math.min(1, t / 0.03); }
  }
  return buf;
}
class ModernSound {
  constructor() { this.hum = new FlowLoop(humBuffer); this.chuff = new FlowLoop(chuffBuffer); this.st = { hum: 0, chuff: 0, rate: 0 }; }
  tick(eng, view = null, saver = false) {
    const h = DV.hum, hx = h > 0 ? DV.hx / h : 0, e = DV.chuff, ex = e > 0 ? DV.cx / e : 0, top = DV.top;
    DV.hum = DV.hx = DV.chuff = DV.cx = DV.top = 0;
    if (!eng || !eng.ready || eng.muted || !eng.sfxBus) { this.hum.stop(); this.chuff.stop(); return; }
    const cx = view ? (view.x0 + view.x1) / 2 : 0, hw = view ? Math.max(1, (view.x1 - view.x0) / 2) : 1;
    const panOf = (wx) => (view ? Math.max(-1, Math.min(1, (wx - cx) / hw)) * 0.7 : 0);
    this.st.hum = saver ? 0 : humTarget(h); this.st.chuff = saver ? 0 : chuffTarget(e); this.st.rate = chuffRate(top);
    this.hum.to(eng, this.st.hum, panOf(hx), 0); this.chuff.to(eng, this.st.chuff, panOf(ex), this.st.rate);
  }
}
export const modernSound = new ModernSound();
export const machineSound = new MachineSound();

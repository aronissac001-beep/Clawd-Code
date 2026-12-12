// The hold's composer (v0.8 SND, docs/FEATURES-v08.md F9). Pure and Node-testable: from a seed (the hold's seed, the
// season and the band; scoreSeed) and a theme row (audio/themes.js SCORE) it writes 8-bar phrases of note events.
// The same inputs always give the same phrase. It has its own small PRNG (mulberry32): it never touches the sim's
// random streams or any sim state, and no Math.random.
//
//   scoreSeed(holdSeed, season, key)   -> uint32: the seed of one theme in one hold and season
//   scoreParams(seed, theme)           -> { bpm, root }: the hold's tempo and tonic for a theme (from its ranges)
//   makePool(cap?)                     -> a reusable phrase record { n, ev[cap], chords[8], bars, p }; ev items are
//                                         { time, pitch, dur, vel, voice, inst, rate, fill } (time and dur in steps
//                                         from the phrase start; pitch MIDI, 0 for unpitched percussion; vel 0-1
//                                         (percussion carries its row's level);
//                                         voice 'mel' | 'bass' | 'arp' | 'ten' | 'nite' | 'perc')
//   phrase(seed, theme, bar, out?)     -> out filled with the 8-bar phrase that holds `bar` (bar 0 = the deck's first),
//                                         events sorted by time. Without `out` a fresh pool is returned.
//   resolution(seed, theme, out?)      -> a 4-bar cadence to the tonic (the war theme's resolve)
//   inMode(pitch, root, mode)          -> true when the MIDI pitch is a degree of the mode on that root
//   voicesAt(pool, step, tail?)        -> notes sounding at a step (each held dur + tail steps): the voice-cap check
//
// The writing: a motif bank of three 2-bar motifs per theme (rhythm from the theme's grammar, a contour of steps and
// leaps; fixed for the hold, so its tunes come back), a form per phrase (AA'BA'', ABA'C, ...), strong beats on chord
// tones, the last note on the tonic (even phrases) or the fifth (odd: a half close). Bass, arpeggio, the tension
// ostinato, the night line and the percussion come from the theme's cells, picked per phrase.

import { MODES, RHYTHMS, SCORE } from './themes.js';

export const PHRASE_BARS = 8;
export const POOL_CAP = 384;

/** mulberry32: a small, fast 32-bit PRNG. Returns a function giving floats in [0, 1). */
export function mulberry32(a) {
  let s = a >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Mix integers into one uint32 (order matters). */
export function mix32(...xs) {
  let h = 0x811c9dc5;
  for (const x of xs) { h = Math.imul(h ^ (x >>> 0), 0x01000193); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; }
  return h >>> 0;
}
const keyCode = (k) => { let h = 7; const s = String(k); for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h >>> 0; };
/** The seed of one theme of one hold in one season. */
export function scoreSeed(holdSeed, season, key) { return mix32(holdSeed >>> 0, ((season | 0) % 4 + 4) % 4, keyCode(key)); }

const themeOf = (th) => (typeof th === 'string' ? SCORE[th] : th);
/** The hold's tempo and tonic for a theme. */
export function scoreParams(seed, theme) {
  const th = themeOf(theme), r = mulberry32(mix32(seed, 0x7e3a));
  const bpm = th.tempo[0] + Math.floor(r() * (th.tempo[1] - th.tempo[0] + 1));
  const root = th.roots[0] + Math.floor(r() * (th.roots[1] - th.roots[0] + 1));
  return { bpm, root };
}

/** A reusable phrase record (the deck keeps one: no allocation per phrase or per frame). */
export function makePool(cap = POOL_CAP) {
  const ev = new Array(cap);
  for (let i = 0; i < cap; i++) ev[i] = { time: 0, pitch: 0, dur: 0, vel: 0, voice: '', inst: '', rate: 1, fill: false };
  return { n: 0, ev, chords: [0, 0, 0, 0, 0, 0, 0, 0], bars: PHRASE_BARS, p: -1, cap };
}
function push(out, time, pitch, dur, vel, voice, inst, rate = 1, fill = false) {
  if (out.n >= out.cap) return;
  const e = out.ev[out.n++];
  e.time = time; e.pitch = pitch; e.dur = dur; e.vel = vel; e.voice = voice; e.inst = inst; e.rate = rate; e.fill = fill;
}
/** MIDI of a scale degree (may be negative or above 6) on a base. */
function degPitch(base, scale, d) { const o = Math.floor(d / 7); return base + 12 * o + scale[d - 7 * o]; }
/** Fold a pitch into [lo, hi] by octaves (stays in the mode). */
function fold(m, lo, hi) { while (m > hi) m -= 12; while (m < lo) m += 12; return m; }
/** The octave of a root at or above lo. */
function baseAt(root, lo) { return root + 12 * Math.ceil((lo - root) / 12); }
const VEL = { x: 1, o: 0.62, '-': 0.32 };
const CHORD_TONE = [0, 2, 4, 7];
const FORMS = [['A', 'A1', 'B', 'A2'], ['A', 'B', 'A1', 'C'], ['A', 'B', 'A', 'B1'], ['A', 'A1', 'C', 'A2'], ['B', 'A', 'B1', 'A2']];

/** The theme's motif bank for this seed: three 2-bar motifs, each { len[], deg[] } (steps, degrees from the chord). */
function motifs(seed, th) {
  const r = mulberry32(mix32(seed, 0x6d0f)), cells = RHYTHMS[th.rhythm] || RHYTHMS.flow, bank = [];
  for (let m = 0; m < 3; m++) {
    const len = [], deg = [];
    for (let b = 0; b < 2; b++) { const c = cells[Math.floor(r() * cells.length)]; for (const x of c) len.push(x); }
    let d = [0, 2, 4][Math.floor(r() * 3)] + (m === 1 ? 2 : 0);
    for (let k = 0; k < len.length; k++) {
      deg.push(d);
      const leap = r() * 100 < th.leap;
      const mv = leap ? (r() < 0.5 ? -1 : 1) * (2 + Math.floor(r() * 3)) : (r() < 0.5 ? -1 : 1) * (1 + (r() < 0.25 ? 1 : 0));
      d += mv;
      if (d > 9) d -= 3; if (d < -2) d += 3;   // keep the line near home
    }
    bank.push({ len, deg });
  }
  return bank;
}
const nearestTone = (d, chord) => {
  let best = d, bd = 99;
  for (let k = -1; k <= 1; k++) for (const ct of [0, 2, 4]) { const x = chord + ct + 7 * k + 7 * Math.floor(d / 7); const dd = Math.abs(x - d); if (dd < bd) { bd = dd; best = x; } }
  return best;
};

/** The 8-bar phrase that holds `bar`. */
export function phrase(seed, theme, bar, out = makePool()) {
  const th = themeOf(theme), p = Math.floor(Math.max(0, bar | 0) / PHRASE_BARS);
  const { root } = scoreParams(seed, th), scale = MODES[th.mode], B = th.bar, spb = th.spb;
  const r = mulberry32(mix32(seed, p, 0x51a3));
  out.n = 0; out.p = p; out.bars = PHRASE_BARS;
  // harmony: one bank row, 2 bars a chord
  const row = th.prog[Math.floor(r() * th.prog.length)];
  for (let b = 0; b < PHRASE_BARS; b++) out.chords[b] = row[b >> 1];
  // melody: a form over four 2-bar units
  const bank = motifs(seed, th), form = FORMS[Math.floor(r() * FORMS.length)];
  const mBase = baseAt(root, th.reg[0]), [lo, hi] = th.reg;
  for (let u = 0; u < 4; u++) {
    const f = form[u], mo = bank[f.charCodeAt(0) - 65], vr = f.length > 1 ? +f[1] : 0;
    const shift = vr === 1 ? [1, 2, -1, -2][Math.floor(r() * 4)] : 0;
    let at = u * 2 * B;
    const last = mo.len.length - 1;
    for (let k = 0; k <= last; k++) {
      const len = mo.len[k], t = at; at += len;
      const b = Math.floor(t / B), chord = out.chords[b];
      let d = mo.deg[k] + shift + chord;
      if (t % (spb * 2) === 0) d = nearestTone(d, chord);
      const end = u === 3 && k === last;
      if (end) d = p % 2 === 0 ? 7 * Math.round(d / 7) : 4 + 7 * Math.round((d - 4) / 7);
      if (!end && k > 0 && len <= spb && r() * 100 < th.rest) continue;   // breathe
      const vel = (k === 0 ? 0.95 : 0.78) + r() * 0.1;
      push(out, t, fold(degPitch(mBase, scale, d), lo, hi), len, vel, 'mel', th.v.mel);
    }
  }
  // bass, tension, arpeggio, night: cells per bar, one choice per phrase
  const bBase = baseAt(root, th.bassReg[0]), [blo, bhi] = th.bassReg;
  const pick = (arr) => (arr && arr.length ? arr[Math.floor(r() * arr.length)] : null);
  const bassC = [pick(th.bass), pick(th.bass)], tenC = pick(th.ten), arpC = th.v.arp ? [pick(th.arp), pick(th.arp)] : null, niteC = pick(th.nite);
  const roots = (ch, cell, b, voice, inst, vel, maxLen, octUp) => {
    for (let s = 0; s < cell.length && s < B; s++) {
      const c = cell[s];
      if (c === '.') continue;
      let n = s + 1; while (n < cell.length && cell[n] === '.') n++;
      const off = c === '5' ? 4 : c === '8' ? 7 : c === '2' ? 1 : 0;
      const m = fold(degPitch(bBase, scale, ch + off) + octUp, blo + octUp, bhi + octUp);
      push(out, b * B + s, m, Math.min(n - s, maxLen), vel * (s === 0 ? 1.1 : 0.9), voice, inst);
    }
  };
  for (let b = 0; b < PHRASE_BARS; b++) {
    const ch = out.chords[b];
    roots(ch, bassC[b & 1], b, 'bass', th.v.bass, 0.8, spb * 4, 0);
    if (tenC) roots(ch, tenC, b, 'ten', th.v.ten, 0.75, 2, 0);
    if (arpC) {
      const cell = arpC[b & 1];
      for (let s = 0; s < cell.length && s < B; s++) {
        const c = cell[s]; if (c === '.') continue;
        push(out, b * B + s, fold(degPitch(mBase, scale, ch + CHORD_TONE[+c]) + 12, lo, hi + 12), 2, 0.6 + r() * 0.2, 'arp', th.v.arp);
      }
    }
    if (niteC) for (let s = 0; s < niteC.length && s < B; s++) {
      const c = niteC[s]; if (c === '.') continue;
      push(out, b * B + s, fold(degPitch(mBase, scale, ch + CHORD_TONE[+c]) + 12, lo, hi + 12), spb + 2, 0.7 + r() * 0.2, 'nite', th.v.nite);
    }
  }
  // percussion: one cell per bar (a fill closes the phrase now and then)
  const fillBar = r() < 0.5;
  for (const P of th.perc) {
    const off = Math.floor(r() * P.cells.length);
    for (let b = 0; b < PHRASE_BARS; b++) {
      const fill = !!(P.fill && fillBar && b === PHRASE_BARS - 1);
      const cell = fill ? P.fill : P.cells[(b + off) % P.cells.length];
      for (let s = 0; s < cell.length && s < B; s++) {
        const v = VEL[cell[s]]; if (!v) continue;
        const pitch = P.pitched ? fold(degPitch(mBase, scale, out.chords[b] + CHORD_TONE[Math.floor(r() * 4)]) + 12, lo, hi + 12) : 0;
        push(out, b * B + s, pitch, 1, v * P.lv * (s === 0 ? 1.05 : 1), 'perc', P.i, P.rate ? P.rate / 100 : 1, fill);
      }
    }
  }
  sortPool(out);
  return out;
}

/** A 4-bar close on the tonic: the war theme's resolve once the last sighted foe is gone. */
export function resolution(seed, theme, out = makePool()) {
  const th = themeOf(theme), { root } = scoreParams(seed, th), scale = MODES[th.mode], B = th.bar;
  out.n = 0; out.p = -1; out.bars = 4;
  const ch = [5, 4, 0, 0];
  for (let b = 0; b < PHRASE_BARS; b++) out.chords[b] = ch[Math.min(3, b)];
  const mBase = baseAt(root, th.reg[0]), bBase = baseAt(root, th.bassReg[0]);
  const line = [[0, 4, 4], [B / 2, 3, 4], [B, 2, 4], [B + B / 2, 1, 4], [2 * B, 0, 2 * B]];
  for (const [t, d, len] of line) push(out, t, fold(degPitch(mBase, scale, d), th.reg[0], th.reg[1]), len, 0.85 - t / (8 * B), 'mel', th.v.mel);
  for (let b = 0; b < 4; b++) push(out, b * B, fold(degPitch(bBase, scale, ch[b]), th.bassReg[0], th.bassReg[1]), b < 2 ? B : 2 * B, 0.8 - 0.12 * b, 'bass', th.v.bass);
  push(out, 0, 0, 1, 0.45, 'perc', 'kick'); push(out, B, 0, 1, 0.3, 'perc', 'kick'); push(out, 2 * B, 0, 1, 0.2, 'perc', 'tom');
  sortPool(out);
  return out;
}

/** Insertion sort of the used events by time (stable: voices keep their order within a step). */
function sortPool(out) {
  const ev = out.ev;
  for (let i = 1; i < out.n; i++) {
    const x = ev[i]; let j = i - 1;
    while (j >= 0 && ev[j].time > x.time) { ev[j + 1] = ev[j]; j--; }
    ev[j + 1] = x;
  }
}

/** True when a MIDI pitch is a degree of `mode` on `root`. */
export function inMode(pitch, root, mode) { const sc = MODES[mode] || mode; return sc.includes((((pitch - root) % 12) + 12) % 12); }
/** Notes sounding at a step (each held for its dur plus `tail` steps of release). */
export function voicesAt(out, step, tail = 2) {
  let n = 0;
  for (let i = 0; i < out.n; i++) { const e = out.ev[i]; if (e.time <= step && step < e.time + e.dur + tail) n++; }
  return n;
}

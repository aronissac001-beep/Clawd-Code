// v0.10.3 AART: the sound of alchemy (owner AART). Render time only: nothing here reads or writes the sim. It works as the
// machine sounds do (audio/machines.js): js/engine/render/alchfx.js asks for a sound while it draws, so what is off screen, on
// another level or under a paused clock is silent without any search. All of it is quiet and panned to where it happened.
//
//   ALCH_SFX                the voices: glass breaking, a splash, a frost crack, a healing chime, a blast's thump, a puff, a squeak
//   alchVoice(eng, name, out, t)   for audio.js voice(): plays one and returns its length, or 0 when the name is not one of them
//   alchCue(k, x, vol)      ask for one at world x; the same voice at most once in GAP seconds, at most CUES a frame
//   alchSound               .tick(engine, view): once a frame after the draw (audio/ambience.js, beside machineSound.tick)

const CUES = 4, GAP = 0.12;
export const AV = { cue: [] };
export const ALCH_SFX = Object.freeze(['mixglass', 'mixsplash', 'frostcrack', 'mendchime', 'blastthump', 'poof', 'squeak']);
export const ALCH_VOL = Object.freeze({ mixglass: 0.45, mixsplash: 0.45, frostcrack: 0.5, mendchime: 0.5, blastthump: 0.75, poof: 0.5, squeak: 0.5 });
export function alchCue(k, x, vol = 1) { if (AV.cue.length < CUES && !AV.cue.some((q) => q.k === k)) AV.cue.push({ k, x, vol }); }

export function alchVoice(eng, name, out, t) {
  const r = 0.94 + Math.random() * 0.12;   // sound only, as every voice in audio.js
  switch (name) {
    case 'mixglass':     // a thin flask breaking: a bright snap and three shards that ring and stop
      eng.noiseBurst(t, 0.05, out, 0.16, 'highpass', 3800, 0, 0.8);
      for (const [f, d, at, a] of [[2650, 0.16, 0, 0.05], [3480, 0.12, 0.03, 0.04], [4310, 0.1, 0.075, 0.028]]) eng.osc('sine', f * r, f * r * 0.985, t + at, d, out, a, 0.001);
      return 0.24;
    case 'mixsplash':    // liquid on stone: a soft slap and a few drops after it
      eng.noiseBurst(t, 0.13, out, 0.13, 'bandpass', 950 * r, 420, 0.9);
      eng.osc('sine', 520 * r, 880 * r, t + 0.09, 0.05, out, 0.05, 0.003); eng.osc('sine', 760 * r, 1240 * r, t + 0.16, 0.04, out, 0.03, 0.003);
      return 0.24;
    case 'frostcrack':   // ice taking hold: a dry creak that climbs, then two small cracks
      eng.osc('triangle', 820 * r, 1950 * r, t, 0.13, out, 0.05, 0.02); eng.noiseBurst(t, 0.12, out, 0.05, 'bandpass', 5200, 7600, 3);
      eng.noiseBurst(t + 0.12, 0.022, out, 0.16, 'bandpass', 3300 * r, 0, 2); eng.noiseBurst(t + 0.19, 0.016, out, 0.1, 'bandpass', 4400 * r, 0, 2);
      return 0.26;
    case 'mendchime':    // three soft notes up a chord, no strike
      [523.25, 659.25, 783.99].forEach((f, i) => { eng.osc('sine', f, f, t + i * 0.085, 0.55, out, 0.075, 0.03); eng.osc('sine', f * 2, f * 2, t + i * 0.085, 0.3, out, 0.018, 0.03); });
      return 0.75;
    case 'blastthump':   // a low push of air, then stones settling. No crackle: a blast lights nothing
      eng.osc('sine', 118 * r, 34, t, 0.34, out, 0.42, 0.003); eng.noiseBurst(t, 0.2, out, 0.22, 'lowpass', 620, 130, 0.8);
      for (let k = 0; k < 4; k++) eng.noiseBurst(t + 0.2 + k * 0.075, 0.03, out, 0.05 - k * 0.009, 'bandpass', (720 + k * 210) * r, 0, 2.5);
      return 0.6;
    case 'poof':         // a soft puff of powder
      eng.noiseBurst(t, 0.2, out, 0.12, 'bandpass', 520 * r, 1500, 0.7); eng.osc('sine', 260 * r, 430 * r, t, 0.1, out, 0.05, 0.02);
      return 0.22;
    case 'squeak':       // a small animal that did not expect this
      eng.osc('triangle', 1180 * r, 1900 * r, t, 0.07, out, 0.05, 0.008); eng.osc('triangle', 1900 * r, 1350 * r, t + 0.07, 0.08, out, 0.045, 0.004);
      eng.osc('triangle', 1420 * r, 1980 * r, t + 0.2, 0.06, out, 0.03, 0.006);
      return 0.27;
    default: return 0;
  }
}

class AlchSound {
  constructor() { this.last = new Map(); this.c = null; this.st = { cues: 0, dropped: 0 }; }
  tick(eng, view = null) {
    const q = AV.cue;
    if (!q.length) return;
    if (!eng || !eng.ready || eng.muted || !eng.sfxBus) { q.length = 0; return; }
    const now = eng.ctx.currentTime, cx = view ? (view.x0 + view.x1) / 2 : 0, hw = view ? Math.max(1, (view.x1 - view.x0) / 2) : 1;
    if (this.c !== eng.ctx) { this.c = eng.ctx; this.last.clear(); }
    for (const e of q) {
      if (now - (this.last.get(e.k) ?? -9) < GAP) { this.st.dropped++; continue; }
      this.last.set(e.k, now);
      eng.play(e.k, { vol: (ALCH_VOL[e.k] || 0.4) * Math.min(1, e.vol), pan: view ? Math.max(-1, Math.min(1, (e.x - cx) / hw)) * 0.7 : 0 });
      this.st.cues++;
    }
    q.length = 0;
  }
}
export const alchSound = new AlchSound();

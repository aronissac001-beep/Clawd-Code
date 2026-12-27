// Web Audio synthesis: every sound and all music are generated at runtime.
// iOS rule: the AudioContext must be created/resumed synchronously inside a
// user gesture, so unlock() is called directly from the first tap handler.
//
// Music is layered. Each mode (menu, day, dusk, night, blood, and one theme per act
// boss) is a short original composition in a church mode, played by a "deck" with
// three layers: a drone/pad (4 persistent oscillators retuned on chord changes), a
// pulse (drums and bass) and a melody (phrases plus an optional arpeggio). Changing
// mode crossfades the old deck out while a new one fades in on its own clock.
// setIntensity(0..1) opens the pad filter, thickens the drum patterns and lifts the
// pulse layer; boss phases raise its floor, the tempo and (phase 3) the key.
// Notes are one-shot buffers rendered once at start (one source + one gain per
// note, released on 'ended') and scheduled ahead on the audio clock.
//
// The colony (Stage 1b): installColonySounds(renderer) subscribes the raid, combat and digging sounds
// to the C8 events (see the section after `audio`).
//
// The hold's score (W5.7, EMBERCROWN-WORLD.md 6.6; driven by audio/ambience.js): one theme per season (thaw,
// highsun, ashfall, deepcold) with vertical layers set by setLayers({ pulse, tension, night, depth }): pulse (drums
// and bass) follows work and bustle, tension adds a low ostinato and opens the pad, night a sparse bell line and a
// softer melody, depth drops the high voices (the pad's top voice, the arpeggio, the melody an octave down). Season
// themes crossfade over 2 bars, and their layers move with a 2-bar time constant. sting(name) plays a short motif
// in the playing key: season, snow, storm, birth, death, beast. The colony's work events feed takeBustle(); the
// sim's lightning queues a cue for the ambience's thunder.
//
// v0.8 SND (docs/FEATURES-v08.md F9): the hold's score is composed, not written out. The season themes, the depth themes
// (stone, caverns, ember) and the war theme are rows of audio/themes.js SCORE; a composed deck asks audio/composer.js
// for an 8-bar phrase (a pooled record, once per phrase) from the hold's seed, the season and the theme, and schedules
// its events on the layers above (mel and arp on mel, bass and percussion on pulse, ten, nite). setHold(seed, season)
// names the hold; setMode(key) picks the theme (the same key and seed keep the deck). Leaving the war theme resolves it:
// a 4-bar close to the tonic while it fades. At most MUSIC_VOICES music notes sound at once (the lowest priority drops
// first); notes are scheduled LOOKAHEAD ahead on the audio clock and release their nodes through one shared handler.
// audioMix(settings) maps Sound, Music, Music: Off / Quiet / Full, Music volume, Effects volume, Battery saver and
// Reduce motion (softer stingers, no drum fills) onto applyMix; old settings with one Volume give it to both.

import { on as onEvent } from '../game/core/events.js';
import { TILE, W as MAP_W } from '../game/core/grid.js';
import { SCORE, MODES, INSTRUMENTS } from './audio/themes.js';
import { machineVoice, MACHINE_SFX } from './audio/machines.js';   // v0.10.1 MART (machine sounds)
import { flowVoice, FLOW_SFX } from './audio/machines.js';   // v0.10.2 FART (steam and pipes)
import { modernVoice, MODERN_SFX } from './audio/machines.js';   // v0.11.0 MART (current)
import { alchVoice, ALCH_SFX } from './audio/alchemy.js';   // v0.10.3 AART (mixtures)
import { phrase, resolution, makePool, scoreParams, scoreSeed, PHRASE_BARS } from './audio/composer.js';

// v0.8.7: the work sounds a busy hold repeats (pick, hammer, chisel, axe, saw) are spaced a little wider and each
// strike varies a little in loudness (WORK_SFX), so ten miners read as a hold at work, not a machine gun
const SFX_GAP = { clunk: 0.12, gateshut: 0.15, machbell: 0.6, warhorn: 2.5, drums: 1.6, bellows: 0.8, dig: 0.14, ore: 0.14, saw: 0.22, chisel: 0.14, door: 0.25, rockfall: 0.12, slay: 0.08, streak: 0.25, lump: 0.5, hammer: 0.14, chop: 0.15, pick: 0.15, clash: 0.05, bow: 0.06, bite: 0.07, gain: 0.15, thud: 0.08, impact: 0.05, death: 0.05, bolt: 0.08, spawn: 0.12, hit: 0.06 };
const WORK_SFX = new Set(['dig', 'ore', 'saw', 'chisel', 'hammer', 'chop', 'pick']);
const PRIORITY = { warhorn: 5, drums: 5, click: 3, ok: 3, error: 3, horn: 4, blood: 4, nova: 4, banner: 4, dawn: 4, defeat: 5, build: 3, place: 3, coin: 3, hearth: 4, trained: 3, slay: 3, streak: 3, lump: 3 };
const LOOKAHEAD = 0.5;    // seconds of music scheduled ahead of the audio clock (F9: 0.5 s)
const MUSIC_VOICES = 24;  // music notes sounding at once (F9); low-priority voices drop first near the cap
const QUIET = 0.4;        // Music: Quiet scales the score by this
const FADE = 2.6;         // crossfade length between modes

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = { music: 0.55, sfx: 0.8 };
    this.muted = false;
    this.last = Object.create(null);
    this.voiceEnds = [];
    this.maxVoices = 14;
    this.mode = 'menu';
    this.decks = [];          // the live deck is last; earlier ones are fading out
    this.inst = null;         // pre-rendered instrument buffers
    this.iTarget = 0;         // intensity asked for by the game (0..1)
    this.intensity = 0;       // smoothed intensity
    this.bossPhase = 1;
    this.solo = null;         // test hook: 'pad' | 'pulse' | 'mel' plays one layer only
    this.live = 0;            // music note nodes currently alive (sources + their gains)
    this.made = 0;            // music note nodes created in total
    this.lastT = 0;
    this.layers = { pulse: 0.5, tension: 0, night: 0, depth: 0 };   // the hold score's layers (W5.7)
    this.stingBus = null; this.lastSting = -99;
    this.cues = [];           // colony cues for the ambience (lightning), drained by Ambience.tick
    this.bustleN = 0;         // work events since the last takeBustle()
    this.r = null;            // the colony renderer (installColonySounds)
    this.hold = { seed: 0, season: 0 };   // v0.8 SND: the hold the score is composed for (setHold)
    this.modeSeed = 0;        // the composed seed of the playing mode
    this.musicLevel = 'full'; // Music: off | quiet | full (audioMix)
    this.calm = false;        // Reduce motion: softer stingers, no drum fills
    this.peak = 0;            // the most music voices seen at once (stats, tests)
    this.dropped = 0;         // music notes dropped by the voice cap
    this.vEnd = new Float64Array(MUSIC_VOICES);   // the voice table (note): when each slot frees
    const eng = this;
    this.endNote = function endNote(ev) {   // one shared onended handler: no closure per note
      const src = (ev && ev.target) || this;
      eng.live -= 2;
      try { src.disconnect(); if (src.ecG) src.ecG.disconnect(); } catch (_) { /* gone */ }
      src.ecG = null;
    };
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.build();
        // Rendering the instruments takes a few hundred ms on a phone: one at a time between frames, after the gesture
        // returns (all at once, the first tap of a session hung); the music starts when the last one is there.
        const making = instrumentMaker(this.ctx), next = () => { try { const r = making.next(); if (r.done) this.inst = this.inst || r.value; else setTimeout(next, 16); } catch (_) { /* music stays silent */ } };
        setTimeout(next, 30);
      }
      if (this.ctx.state !== 'running') this.ctx.resume();
      // A silent buffer played inside the gesture fully unlocks older iOS.
      const b = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = b; src.connect(this.ctx.destination); src.start(0);
    } catch (_) { this.ctx = null; }
  }

  build() {
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 1;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicGain(); this.musicBus.connect(this.master);
    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.stingBus = null; this.decks = []; this.vEnd.fill(0);
    const m = this.mode; this.mode = null;
    this.setMode(m, true);
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() {
    if (!this.ctx || this.ctx.state === 'running') return;
    // Decks keep their own clocks; update() re-anchors any that fell behind.
    const p = this.ctx.resume();
    if (p && p.catch) p.catch(() => { /* needs a gesture: dom.js unlocks on the next tap */ });
  }
  musicGain() { return this.vol.music * 0.42 * (this.musicLevel === 'quiet' ? QUIET : this.musicLevel === 'off' ? 0 : 1); }
  setVolumes(music, sfx) {
    this.vol.music = music; this.vol.sfx = sfx;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(this.musicGain(), this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
  }
  /** v0.8 SND: apply audioMix(settings): volumes, mute, Music: Off / Quiet / Full, Reduce motion. */
  applyMix(m) {
    if (!m) return;
    this.musicLevel = m.level === 'off' || m.level === 'quiet' ? m.level : 'full';
    this.calm = !!m.calm;
    this.setVolumes(m.music, m.sfx);
    this.setMuted(!!m.muted);
  }
  /** v0.8 SND: the hold the score is composed for (its seed) and the season; the playing theme follows on setMode. */
  setHold(seed, season) { this.hold.seed = seed >>> 0; this.hold.season = ((season | 0) % 4 + 4) % 4; }
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  // ---- Effects ---------------------------------------------------------------------
  /** opts: { vol (0-1), pan (-1..1) } */
  play(name, opts = {}) {
    if (!this.ready || this.muted) return;
    const c = this.ctx, now = c.currentTime;
    const gap = SFX_GAP[name] || 0.03;
    if (this.last[name] && now - this.last[name] < gap) return;
    const pr = PRIORITY[name] || 1;
    this.voiceEnds = this.voiceEnds.filter((t) => t > now);
    if (this.voiceEnds.length >= this.maxVoices && pr < 3) return;
    if (this.voiceEnds.length >= this.maxVoices + 4) return;
    this.last[name] = now;
    const out = c.createGain();
    out.gain.value = (opts.vol ?? 1) * (WORK_SFX.has(name) ? 0.78 + Math.random() * 0.22 : 1);
    let node = out;
    if (opts.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan)); out.connect(p); node = p; }
    node.connect(this.sfxBus);
    const dur = this.voice(name, out, now) || 0.3;
    this.voiceEnds.push(now + dur);
    setTimeout(() => { try { node.disconnect(); if (node !== out) out.disconnect(); } catch (_) { /* gone */ } }, (dur + 0.2) * 1000);
  }

  osc(type, f0, f1, t, dur, out, peak = 0.3, attack = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(peak, t + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(out);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }
  noiseBurst(t, dur, out, peak, ftype, f0, f1, q = 1) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = ftype; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(gn); gn.connect(out);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  voice(name, out, t) {
    const r = () => 0.94 + Math.random() * 0.12;
    switch (name) {
      case 'click': this.osc('sine', 900 * r(), 620, t, 0.06, out, 0.18); return 0.08;
      case 'ok': this.osc('triangle', 660, 660, t, 0.08, out, 0.16); this.osc('triangle', 990, 990, t + 0.06, 0.12, out, 0.14); return 0.2;
      case 'error': this.osc('square', 220, 170, t, 0.16, out, 0.06); return 0.18;
      case 'hammer': this.noiseBurst(t, 0.06, out, 0.22, 'bandpass', 2200 * r(), 0, 1.2); this.osc('sine', 190 * r(), 90, t, 0.08, out, 0.25); return 0.1;
      // Colony slice (doc 14.6 row D): digging, an ore strike, the carpenter's saw, the mason's chisel, doors.
      // A pick biting rock: a dull knock under a gritty crunch, then a trickle of grit.
      case 'dig': this.osc('sine', 120 * r(), 60, t, 0.09, out, 0.3); this.noiseBurst(t, 0.07, out, 0.24, 'bandpass', 1300 * r(), 700, 1.4); this.noiseBurst(t + 0.05, 0.16, out, 0.06, 'highpass', 3500, 0, 0.8); return 0.22;
      // A strike on an ore vein: the knock plus a bright metallic ring with inharmonic partials.
      case 'ore': this.osc('sine', 130 * r(), 65, t, 0.08, out, 0.26); for (const f of [1760, 2490, 3310]) this.osc('sine', f * r(), f * 0.99, t + 0.005, 0.38, out, 0.045, 0.002); this.noiseBurst(t, 0.05, out, 0.12, 'bandpass', 4200, 0, 2); return 0.42;
      // One saw stroke: band-passed noise that sweeps up (push) then down (pull).
      case 'saw': this.noiseBurst(t, 0.16, out, 0.16, 'bandpass', 1600 * r(), 3200, 3); this.noiseBurst(t + 0.17, 0.15, out, 0.13, 'bandpass', 3000 * r(), 1500, 3); return 0.34;
      // A mallet on a chisel: a wooden tock and a short steel tick.
      case 'chisel': this.osc('triangle', 420 * r(), 300, t, 0.05, out, 0.18); this.osc('square', 2900 * r(), 2700, t + 0.004, 0.03, out, 0.03); this.noiseBurst(t, 0.04, out, 0.1, 'highpass', 4000, 0, 1); return 0.08;
      // A door: a creaking hinge glide, then the soft knock of the leaf meeting its frame.
      case 'door': this.osc('sawtooth', 210 * r(), 330, t, 0.22, out, 0.025, 0.05); this.noiseBurst(t, 0.2, out, 0.03, 'bandpass', 900, 1400, 6); this.osc('sine', 95 * r(), 60, t + 0.24, 0.1, out, 0.12); this.noiseBurst(t + 0.24, 0.06, out, 0.06, 'lowpass', 700, 0, 1); return 0.36;
      // The mined tile breaking free: a low thump and tumbling stones.
      case 'rockfall': this.osc('sine', 80 * r(), 40, t, 0.2, out, 0.32); for (let i = 0; i < 4; i++) this.noiseBurst(t + 0.04 + i * 0.05, 0.06, out, 0.09 - i * 0.015, 'bandpass', (900 - i * 120) * r(), 0, 1.6); return 0.3;
      // Stage 1b, the first night (doc 14.7 row D). The Hollow horn: a low, hoarse call from the threat's
      // edge (two detuned saws a fifth apart, swelling through a closing filter, sagging a semitone at
      // the end like a breath running out), over a breathy hiss.
      case 'warhorn': {
        const c = this.ctx;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 4;
        f.frequency.setValueAtTime(180, t); f.frequency.linearRampToValueAtTime(760, t + 0.9); f.frequency.linearRampToValueAtTime(420, t + 2.2); f.frequency.linearRampToValueAtTime(160, t + 3);
        const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.11, t + 0.5); gn.gain.setValueAtTime(0.11, t + 1.9); gn.gain.exponentialRampToValueAtTime(0.0001, t + 3.1);
        f.connect(gn); gn.connect(out);
        const lfo = c.createOscillator(); lfo.frequency.value = 4.2; const lg = c.createGain(); lg.gain.value = 1.6; lfo.connect(lg);
        for (const fr of [73.4, 74.1, 110]) {
          const o = c.createOscillator(); o.type = 'sawtooth';
          o.frequency.setValueAtTime(fr * 0.9, t); o.frequency.linearRampToValueAtTime(fr, t + 0.4); o.frequency.setValueAtTime(fr, t + 2); o.frequency.linearRampToValueAtTime(fr * 0.944, t + 3);
          lg.connect(o.frequency); o.connect(f); o.start(t); o.stop(t + 3.2);
        }
        lfo.start(t); lfo.stop(t + 3.2);
        this.noiseBurst(t + 0.1, 2.6, out, 0.02, 'bandpass', 500, 300, 1.5);
        return 3.2;
      }
      // The Hollow drums: a war rhythm on deep skins (DUM . DUM DUM . DUM . DUM), each a pitch-dropping
      // thump with a slap of noise, the last one heaviest.
      case 'drums': {
        const hits = [[0, 1], [0.36, 0.7], [0.54, 0.8], [0.9, 0.75], [1.26, 1.15]];
        for (const [dt, v] of hits) {
          const r0 = r();
          this.osc('sine', 82 * r0, 38, t + dt, 0.32, out, 0.26 * v, 0.003);
          this.osc('triangle', 150 * r0, 70, t + dt, 0.12, out, 0.07 * v, 0.002);
          this.noiseBurst(t + dt, 0.09, out, 0.07 * v, 'lowpass', 900, 200, 1);
        }
        return 1.7;
      }
      // The bloomery bellows: a breath of air pushed through (band-passed noise swelling and falling).
      case 'bellows': this.noiseBurst(t, 0.5, out, 0.12, 'bandpass', 380 * r(), 900, 1.2); this.noiseBurst(t + 0.45, 0.3, out, 0.05, 'highpass', 2500, 0, 0.7); return 0.8;
      case 'chop': this.noiseBurst(t, 0.09, out, 0.25, 'bandpass', 900 * r(), 500, 2); this.osc('triangle', 150 * r(), 90, t, 0.07, out, 0.2); return 0.11;
      case 'pick': this.osc('square', 1900 * r(), 1700, t, 0.05, out, 0.05); this.noiseBurst(t, 0.05, out, 0.15, 'highpass', 3000, 0, 1); return 0.07;
      case 'coin': this.osc('sine', 1320, 1320, t, 0.12, out, 0.16); this.osc('sine', 1760, 1760, t + 0.07, 0.22, out, 0.14); return 0.3;
      case 'gain': this.osc('sine', 1250 * r(), 1500, t, 0.05, out, 0.05); return 0.06;
      case 'bow': this.osc('triangle', 330 * r(), 180, t, 0.06, out, 0.15); this.noiseBurst(t + 0.01, 0.12, out, 0.08, 'highpass', 2500, 6000, 0.7); return 0.14;
      case 'bolt': this.osc('sine', 500 * r(), 1100, t, 0.18, out, 0.1); this.noiseBurst(t, 0.2, out, 0.1, 'lowpass', 1800, 500, 0.8); return 0.22;
      case 'clash': for (const f of [1250, 1830, 2610]) this.osc('square', f * r(), f * 0.9, t, 0.12, out, 0.025); this.noiseBurst(t, 0.07, out, 0.18, 'bandpass', 3200, 0, 2); return 0.14;
      case 'bite': this.noiseBurst(t, 0.07, out, 0.2, 'lowpass', 900, 300, 1); this.osc('sine', 130 * r(), 70, t, 0.08, out, 0.18); return 0.09;
      case 'thud': this.osc('sine', 95 * r(), 48, t, 0.16, out, 0.35); this.noiseBurst(t, 0.1, out, 0.2, 'lowpass', 500, 150, 1); return 0.18;
      case 'impact': this.noiseBurst(t, 0.04, out, 0.08, 'bandpass', 1500, 0, 1); return 0.05;
      // A killing blow: a low thump under a bright cut.
      case 'slay': this.osc('sine', 150 * r(), 45, t, 0.18, out, 0.4); this.noiseBurst(t, 0.09, out, 0.22, 'bandpass', 2600 * r(), 900, 1.4); this.osc('triangle', 880 * r(), 440, t + 0.01, 0.09, out, 0.06); return 0.2;
      // Kill streak: a rising pair of bright notes.
      case 'streak': this.osc('triangle', 784, 784, t, 0.12, out, 0.12); this.osc('triangle', 1175, 1175, t + 0.08, 0.2, out, 0.12); return 0.3;
      // The dawn income lump: a short cascade of coins.
      case 'lump': [1320, 1568, 1760, 2093].forEach((f, i) => this.osc('sine', f * r(), f * r(), t + i * 0.06, 0.16, out, 0.09)); return 0.4;
      case 'death': this.noiseBurst(t, 0.32, out, 0.16, 'lowpass', 1400, 180, 1.5); this.osc('sine', 260 * r(), 70, t, 0.3, out, 0.1); return 0.34;
      case 'fall': this.osc('sine', 300, 120, t, 0.35, out, 0.18); this.osc('triangle', 220, 90, t + 0.05, 0.4, out, 0.1); return 0.45;
      case 'spawn': this.noiseBurst(t, 0.5, out, 0.08, 'bandpass', 300, 900, 3); this.osc('sine', 80, 60, t, 0.5, out, 0.08, 0.15); return 0.52;
      case 'place': this.osc('triangle', 240, 120, t, 0.1, out, 0.25); this.noiseBurst(t, 0.06, out, 0.12, 'lowpass', 1200, 0, 1); return 0.12;
      case 'demolish': this.noiseBurst(t, 0.5, out, 0.3, 'lowpass', 1200, 120, 1); this.osc('sine', 110, 40, t, 0.45, out, 0.3); return 0.5;
      case 'build': [523, 659, 784].forEach((f, i) => this.osc('triangle', f, f, t + i * 0.07, 0.25, out, 0.13)); return 0.45;
      case 'trained': this.osc('triangle', 392, 392, t, 0.12, out, 0.14); this.osc('triangle', 587, 587, t + 0.1, 0.22, out, 0.14); return 0.35;
      case 'nova': {
        const c = this.ctx;
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.4);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + 0.25); f.frequency.exponentialRampToValueAtTime(300, t + 0.8);
        const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.22, t + 0.05); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
        o.connect(f); f.connect(gn); gn.connect(out); o.start(t); o.stop(t + 0.9);
        this.noiseBurst(t, 0.7, out, 0.25, 'bandpass', 600, 3000, 0.8);
        this.osc('sine', 70, 40, t, 0.7, out, 0.4);
        return 0.9;
      }
      case 'banner': [392, 523, 659].forEach((f, i) => this.osc('sawtooth', f, f, t + i * 0.09, 0.45, out, 0.05, 0.03)); return 0.7;
      case 'horn': {
        const c = this.ctx;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
        f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1100, t + 0.6); f.frequency.linearRampToValueAtTime(500, t + 2.4);
        const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.25, t + 0.35); gn.gain.setValueAtTime(0.25, t + 1.6); gn.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
        f.connect(gn); gn.connect(out);
        const lfo = c.createOscillator(); lfo.frequency.value = 5; const lg = c.createGain(); lg.gain.value = 2.5; lfo.connect(lg);
        for (const fr of [110, 110.7, 165]) {
          const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(fr * 0.94, t); o.frequency.linearRampToValueAtTime(fr, t + 0.3);
          lg.connect(o.frequency); o.connect(f); o.start(t); o.stop(t + 2.7);
        }
        lfo.start(t); lfo.stop(t + 2.7);
        return 2.7;
      }
      case 'blood': {
        for (const fr of [55, 55.6, 82.4]) this.osc('sawtooth', fr, fr * 0.98, t, 3.8, out, 0.07, 0.8);
        this.noiseBurst(t, 3, out, 0.05, 'lowpass', 200, 120, 2);
        return 3.9;
      }
      case 'dawn': [523, 659, 784, 1046].forEach((f, i) => this.osc('sine', f, f, t + i * 0.12, 1.6, out, 0.09, 0.08)); return 2.1;
      case 'hearth': this.osc('sine', 70, 40, t, 0.4, out, 0.4); this.noiseBurst(t, 0.3, out, 0.2, 'lowpass', 400, 100, 1); return 0.4;
      case 'defeat': [392, 349, 311, 233].forEach((f, i) => this.osc('triangle', f, f * 0.99, t + i * 0.35, 1.1, out, 0.13, 0.03)); return 2.5;
      // ---- v0.10.1 MART: the machine voices (audio/machines.js) ----
      case 'clunk': case 'gateshut': case 'machbell': return machineVoice(this, name, out, t);
      // ---- v0.10.2 FART: steam and pipe voices (audio/machines.js) ----
      case 'drip': case 'reliefwhistle': case 'pipeburst': case 'valveturn': return flowVoice(this, name, out, t);
      // ---- v0.10.3 AART: glass, splashes, frost, chimes, blasts and puffs (audio/alchemy.js) ----
      case 'mixglass': case 'mixsplash': case 'frostcrack': case 'mendchime': case 'blastthump': case 'poof': case 'squeak': return alchVoice(this, name, out, t);
      // ---- v0.11.0 MART: an arc, a sprayer, a breaker (audio/machines.js) ----
      case 'arcspark': case 'sprayhiss': case 'breaker': return modernVoice(this, name, out, t);
      default: this.osc('sine', 600, 500, t, 0.05, out, 0.08); return 0.06;
    }
  }


  // ---- Music ---------------------------------------------------------------------------
  /** menu | day | dusk | night | blood | boss-gloomwyrm | boss-colossus | boss-hollowking | silent */
  setMode(mode, instant = false) {
    // v0.8 SND: a composed theme is its key plus the hold's seed and season (the same pair keeps the deck)
    const seed = SCORE[mode] ? scoreSeed(this.hold.seed, this.hold.season, mode) : 0;
    if (mode === this.mode && seed === this.modeSeed) return;
    const wasBoss = !!(this.mode && THEMES[this.mode] && THEMES[this.mode].boss);
    this.mode = mode; this.modeSeed = seed;
    const theme = mode === 'silent' ? null : SCORE[mode] ? composedTheme(mode, seed) : (THEMES[mode] || THEMES.night);
    if (theme && theme.boss && !wasBoss) this.bossPhase = 1;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // a season theme of the hold crosses over 2 of its bars (6.6); other modes over FADE
    let fade = instant ? 0.05 : theme && theme.hold ? barsDur(theme, 2) : FADE;
    // leaving the war theme (the last sighted foe is gone): it resolves over 4 bars while the next theme comes in
    const live = this.decks.length ? this.decks[this.decks.length - 1] : null;
    const resolve = !instant && live && !live.endT && live.th.war && !(theme && theme.war);
    if (resolve) fade = live.resolve(t);
    // silence also shortens a long crossfade already under way
    for (const d of this.decks) {
      if (resolve && d === live) continue;
      if (!d.endT || (!theme && d.endT > t + FADE)) d.fadeOut(t, instant ? 0.05 : theme && theme.hold ? fade : FADE * 0.8);
    }
    while (this.decks.length > 2) this.decks.shift().destroy();
    if (theme) this.decks.push(new Deck(this, theme, t + 0.06, fade));
  }
  /** The hold score's layers, each 0-1 (missing keys keep their value): pulse, tension, night, depth. */
  setLayers(o) {
    if (!o) return;
    const L = this.layers, c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    for (const k of ['pulse', 'tension', 'night', 'depth']) if (typeof o[k] === 'number' && isFinite(o[k])) L[k] = c01(o[k]);
  }
  /** Work events counted since the last call (the ambience's bustle meter). */
  takeBustle() { const n = this.bustleN; this.bustleN = 0; return n; }
  /** A short motif in the playing key (6.6 stingers). Returns true when it played. */
  sting(name) {
    const S = STINGS[name];
    if (!S || !this.ready || !this.inst || this.muted || this.vol.music <= 0.001) return false;
    const c = this.ctx, now = c.currentTime;
    if (now - this.lastSting < 4) return false;
    this.lastSting = now;
    const d = this.decks[this.decks.length - 1], th = d && !d.endT && d.th.hold ? d.th : (this.stingTh || (this.stingTh = composedTheme('thaw', scoreSeed(this.hold.seed, 0, 'thaw'))));
    if (!this.stingBus) { this.stingBus = c.createGain(); this.stingBus.gain.value = 0.9; this.stingBus.connect(this.musicBus); }
    const sd = 60 / th.bpm / 2, a = this.inst[S.inst], lv = S.lv * (this.calm ? 0.6 : 1);
    for (const [at, dg, len] of S.n) {
      const t = now + 0.05 + at * sd, m = degMidi(th, dg) + S.oct;
      this.note(a, midiHz(m) / a.base, t, lv, this.stingBus, a.sus ? t + len * sd : t + len * sd + 0.6, a.sus ? 0.2 : 0.5, 3);
    }
    return true;
  }
  /** Danger from the game (enemies near the Hearth, its damage): 0 calm .. 1 desperate. */
  setIntensity(v) { this.iTarget = Math.max(0, Math.min(1, +v || 0)); }
  /** Boss fight phase 1-3: raises the intensity floor and the tempo; phase 3 lifts the key. */
  setBossPhase(p) { this.bossPhase = Math.max(1, Math.min(3, p | 0)); }
  /** Debug/test counters for the music system. */
  stats() {
    const d = this.decks.length ? this.decks[this.decks.length - 1] : null, th = d && !d.endT ? d.th : null;
    return { mode: this.mode, decks: this.decks.length, live: this.live, made: this.made, intensity: +this.intensity.toFixed(3), phase: this.bossPhase, state: this.ctx ? this.ctx.state : 'none', layers: { ...this.layers },
      // v0.8 SND: the composed theme playing, its tempo and tonic, the phrase, the voices and the settings applied
      theme: th ? th.key || this.mode : null, name: th && th.def ? th.def.name : null, seed: th && th.composed ? th.seed : null, bpm: th ? th.bpm : null, root: th ? th.root : null,
      phrase: d && d.th.composed ? d.pp : null, war: !!(th && th.war), resolving: this.decks.some((x) => x.resBar >= 0), voices: this.voicesNow(), peak: this.peak, dropped: this.dropped,
      level: this.musicLevel, calm: this.calm, vol: { ...this.vol }, hold: { ...this.hold } };
  }

  /** Music voices sounding now (the voice table). */
  voicesNow() { const t = this.ctx ? this.ctx.currentTime : 0; let n = 0; for (let i = 0; i < MUSIC_VOICES; i++) if (this.vEnd[i] > t) n++; return n; }
  /** All instruments at once (offline renders, tests). */
  makeInstruments() { if (!this.ctx || this.inst) return; const m = instrumentMaker(this.ctx); let r = m.next(); while (!r.done) r = m.next(); this.inst = r.value; }

  /** Called every frame. Cheap: it only schedules what falls inside the lookahead. */
  update() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dt = Math.min(1, Math.max(0, now - this.lastT)); this.lastT = now;
    this.intensity += (this.iTarget - this.intensity) * Math.min(1, dt * 0.6);
    if (!this.ready) return;
    this.pump(now + LOOKAHEAD);
  }

  pump(until) {
    const now = this.ctx.currentTime;
    for (let i = this.decks.length - 1; i >= 0; i--) {
      const d = this.decks[i];
      if (d.endT && now >= d.endT) { d.destroy(); this.decks.splice(i, 1); }
    }
    for (const d of this.decks) d.run(until, now);
  }

  /**
   * One music note: a buffer source and its gain, both released when it ends (one shared handler). pr: priority 1-3;
   * near MUSIC_VOICES the low ones drop first, at the cap every note does. Returns false when dropped.
   */
  note(ins, rate, t, vel, out, end = 0, rel = 0.1, pr = 2) {
    // the voice table: the end time of each of MUSIC_VOICES slots (a note holds one from its start to its end)
    const ve = this.vEnd;
    let busy = 0, free = -1;
    for (let i = 0; i < MUSIC_VOICES; i++) { if (ve[i] > t) busy++; else if (free < 0) free = i; }
    if (free < 0 || (pr < 2 && busy >= MUSIC_VOICES - 4) || (pr < 3 && busy >= MUSIC_VOICES - 2)) { this.dropped++; return false; }
    ve[free] = end ? end + rel : t + ins.buf.duration / Math.max(0.05, rate);
    if (busy + 1 > this.peak) this.peak = busy + 1;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = ins.buf; src.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = vel;
    src.connect(g); g.connect(out);
    src.start(t);
    if (end) {
      g.gain.setValueAtTime(vel, end); g.gain.linearRampToValueAtTime(0, end + rel);
      src.stop(end + rel + 0.01);
    }
    this.live += 2; this.made += 2;
    src.ecG = g;
    src.onended = this.endNote;
    return true;
  }
}

// ---- Decks: one playing theme with its three layers ----------------------------------------
const VEL = { x: 1, o: 0.62, '-': 0.32 };
const VOICE_LV = Object.freeze({ mel: 0.28, arp: 0.2, bass: 0.4, ten: 0.4, nite: 0.17 });   // composed voices' note levels
const CHORD_TONE = [0, 2, 4, 7];
const BOSS_FLOOR = [0.45, 0.7, 0.92];

class Deck {
  constructor(eng, theme, t0, fade) {
    this.eng = eng; this.th = theme;
    const c = eng.ctx;
    this.out = c.createGain();
    this.out.gain.setValueAtTime(0, t0); this.out.gain.linearRampToValueAtTime(1, t0 + fade);
    this.out.connect(eng.musicBus);
    this.g = {};
    for (const k of theme.hold ? ['pad', 'pulse', 'mel', 'ten', 'nite'] : ['pad', 'pulse', 'mel']) { const g = c.createGain(); g.gain.value = 0; g.connect(this.out); this.g[k] = g; }
    // Drone/pad: four persistent voices through one breathing low-pass filter.
    const P = theme.pad;
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = P.q || 0.9;
    this.filter.frequency.value = P.lo; this.filter.connect(this.g.pad);
    this.lfo = c.createOscillator(); this.lfo.frequency.value = P.lfo || 0.1;
    this.lfoG = c.createGain(); this.lfoG.gain.value = P.lo * 0.25;
    this.lfo.connect(this.lfoG); this.lfoG.connect(this.filter.frequency);
    this.voices = [];
    const waves = P.w || ['sine', 'sawtooth', 'sawtooth', 'triangle'], mix = P.mix || [0.5, 0.24, 0.2, 0.14];
    for (let i = 0; i < 4; i++) {
      const o = c.createOscillator(); o.type = waves[i];
      if (i === 1) o.detune.value = -6; else if (i === 2) o.detune.value = 7;
      const g = c.createGain(); g.gain.value = mix[i];
      o.connect(g); g.connect(this.filter);
      o.start(t0); this.voices.push({ o, g });
    }
    this.lfo.start(t0);
    this.n = 0; this.nextT = t0; this.endT = 0; this.applied = -1; this.firstChord = true; this.lsig = '';
    // v0.8 SND: a composed deck keeps one pooled phrase record (pp: its phrase index, -2 the resolution; pi: the next
    // event); resBar >= 0 once the war theme resolves from that bar
    this.pool = theme.composed ? makePool() : null; this.pp = -1; this.pi = 0; this.resBar = -1;
    this.setChord(theme.prog[0], t0);
    this.applyLevel(t0, true);
  }

  level() {
    const th = this.th, e = this.eng;
    if (th.fixedI !== undefined) return th.fixedI;
    let I = Math.max(e.intensity, th.minI || 0);
    if (th.boss) I = Math.max(I, BOSS_FLOOR[e.bossPhase - 1]);
    return Math.min(1, I);
  }
  shift() { return this.th.boss && this.eng.bossPhase >= 3 ? (this.th.p3 ?? 1) : 0; }
  stepDur() { const th = this.th; return 60 / (th.bpm * (th.boss ? 1 + 0.05 * (this.eng.bossPhase - 1) : 1)) / th.spb; }

  applyLevel(t, force) {
    const I = this.level();
    if (this.th.hold) { this.applyHold(t, force, I); return; }
    if (!force && Math.abs(I - this.applied) < 0.03) return;
    this.applied = I;
    const th = this.th, solo = this.eng.solo, tc = force ? 0.01 : 0.7;
    const lv = (k, v) => (solo && solo !== k ? 0 : v);
    this.g.pad.gain.setTargetAtTime(lv('pad', th.lv.pad * (1 - 0.15 * I)), t, tc);
    this.g.pulse.gain.setTargetAtTime(lv('pulse', th.lv.pulse * (0.55 + 0.45 * I)), t, tc);
    this.g.mel.gain.setTargetAtTime(lv('mel', th.lv.mel * (0.85 + 0.2 * I)), t, tc);
    const cut = th.pad.lo * Math.pow(th.pad.hi / th.pad.lo, I);
    this.filter.frequency.setTargetAtTime(cut, t, tc);
    this.lfoG.gain.setTargetAtTime(cut * 0.25, t, tc);
  }

  /** The hold score's mix: the layers move with a 2-bar time constant. */
  applyHold(t, force, I) {
    const L = this.eng.layers, q = (v) => Math.round(v * 32);
    const sig = `${q(I)}|${q(L.pulse)}|${q(L.tension)}|${q(L.night)}|${q(L.depth)}`;
    if (!force && sig === this.lsig) return;
    this.lsig = sig; this.applied = I;
    const th = this.th, solo = this.eng.solo, tc = force ? 0.01 : barsDur(th, 2) / 3;
    const lv = (k, v) => (solo && solo !== k ? 0 : v);
    this.g.pad.gain.setTargetAtTime(lv('pad', th.lv.pad * (1 + 0.3 * L.tension) * (1 - 0.15 * I)), t, tc);
    this.g.pulse.gain.setTargetAtTime(lv('pulse', th.lv.pulse * (0.15 + 0.85 * L.pulse) * (0.6 + 0.4 * I)), t, tc);
    this.g.mel.gain.setTargetAtTime(lv('mel', th.lv.mel * (1 - 0.55 * L.night) * (1 - 0.45 * L.depth)), t, tc);
    this.g.ten.gain.setTargetAtTime(lv('ten', th.lv.ten * L.tension), t, tc);
    this.g.nite.gain.setTargetAtTime(lv('nite', th.lv.nite * L.night), t, tc);
    // depth drops the pad's top voice and darkens the filter; tension opens it
    const P = th.pad, mix = P.mix || [0.5, 0.24, 0.2, 0.14];
    this.voices[3].g.gain.setTargetAtTime(mix[3] * (1 - L.depth), t, tc);
    const open = Math.max(I, 0.7 * L.tension), cut = P.lo * Math.pow(P.hi / P.lo, open) * (1 - 0.45 * L.depth);
    this.filter.frequency.setTargetAtTime(cut, t, tc);
    this.lfoG.gain.setTargetAtTime(cut * 0.25, t, tc);
  }

  setChord(deg, t) {
    const th = this.th, tr = this.shift(), P = th.pad;
    const oct = 12 * (P.oct ?? 1);
    const root = degMidi(th, deg) + oct + tr;
    const fifth = P.power ? root + 7 : degMidi(th, deg + 4) + oct + tr;
    const top = P.power ? root + 12 : P.cluster ? root + 13 : degMidi(th, deg + 2) + oct + 12 + tr;
    const notes = [root - 12, root, fifth, top];
    for (let i = 0; i < 4; i++) {
      const f = this.voices[i].o.frequency, hz = midiHz(notes[i]);
      if (this.firstChord) f.setValueAtTime(hz, t); else f.setTargetAtTime(hz, t, 0.09);
    }
    this.firstChord = false;
  }

  /**
   * The war theme's close (v0.8 SND): from the next bar a 4-bar cadence to the tonic, holding its level for 2 bars and
   * fading over the last 2. Returns the seconds the next theme takes to come in (4 bars).
   */
  resolve(t) {
    const th = this.th, B = th.bar, sd = this.stepDur(), four = barsDur(th, 4);
    const bar = Math.ceil(this.n / B), tb = Math.max(t, this.nextT + (bar * B - this.n) * sd);
    this.resBar = bar;
    const g = this.out.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.9, tb + four / 2); g.linearRampToValueAtTime(0, tb + four);
    this.endT = tb + four + 0.05;
    return four;
  }

  fadeOut(t, dur) {
    const g = this.out.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + dur);
    this.endT = t + dur + 0.05;
  }

  destroy() {
    for (const v of this.voices) { try { v.o.stop(); } catch (_) { /* not started */ } v.o.disconnect(); v.g.disconnect(); }
    try { this.lfo.stop(); } catch (_) { /* not started */ }
    this.lfo.disconnect(); this.lfoG.disconnect(); this.filter.disconnect();
    for (const k in this.g) this.g[k].disconnect();
    this.out.disconnect();
    this.voices = [];
  }

  run(until, now) {
    if (!this.eng.inst) { if (this.nextT < now + 0.05) this.nextT = now + 0.05; return; }
    if (this.nextT < now - 0.25) this.nextT = now + 0.05; // fell behind (stall, tab switch): skip ahead
    this.applyLevel(now, false);
    const lim = this.endT ? Math.min(until, this.endT) : until;
    const e = this.eng, silent = e.muted || e.vol.music <= 0.001;
    while (this.nextT < lim) {
      this.step(this.n, this.nextT, silent);
      this.nextT += this.stepDur();
      this.n++;
    }
  }

  /** v0.8 SND: one step of a composed deck: compose once per phrase, then play the events that fall on this step. */
  stepC(n, t, silent) {
    const th = this.th, B = th.bar, s = n % B, bar = Math.floor(n / B), pool = this.pool;
    let at;
    if (this.resBar >= 0 && bar >= this.resBar) {
      if (bar - this.resBar >= 4) return;
      if (this.pp !== -2) { resolution(th.seed, th.def, pool); this.pp = -2; this.pi = 0; }
      at = (bar - this.resBar) * B + s;
    } else {
      const p = Math.floor(bar / PHRASE_BARS);
      if (p !== this.pp) { phrase(th.seed, th.def, bar, pool); this.pp = p; this.pi = 0; }
      at = (bar % PHRASE_BARS) * B + s;
    }
    if (s === 0) this.setChord(pool.chords[Math.min(7, (at / B) | 0)], t);
    const e = this.eng, L = e.layers, deep = L.depth > 0.5, solo = e.solo, sd = this.stepDur(), ev = pool.ev;
    while (this.pi < pool.n && ev[this.pi].time <= at) {
      const x = ev[this.pi++];
      if (silent || x.time < at) continue;
      this.playEv(x, t, sd, L, deep, solo);
    }
  }
  /** Route one composed event to its layer (the depth layer drops the arpeggio and lowers the melody). */
  playEv(x, t, sd, L, deep, solo) {
    const e = this.eng, tr = this.shift(), v = x.voice;
    let g, lv, pr, oct = 0;
    if (v === 'mel') { g = 'mel'; lv = VOICE_LV.mel; pr = 3; if (deep) oct = -12; }
    else if (v === 'arp') { if (deep) return; g = 'mel'; lv = VOICE_LV.arp; pr = 1; }
    else if (v === 'bass') { g = 'pulse'; lv = VOICE_LV.bass; pr = 3; }
    else if (v === 'perc') { if (x.fill && e.calm) return; g = 'pulse'; lv = 1; pr = 2; }
    else if (v === 'ten') { if (L.tension <= 0.04) return; g = 'ten'; lv = VOICE_LV.ten; pr = 2; }
    else if (v === 'nite') { if (L.night <= 0.04) return; g = 'nite'; lv = VOICE_LV.nite; pr = 1; if (deep) oct = -12; }
    else return;
    if (solo && solo !== g) return;
    const a = e.inst[x.inst];
    if (!a) return;
    const rate = x.pitch ? midiHz(x.pitch + oct + tr) / a.base : x.rate;
    const end = v === 'perc' ? 0 : a.sus ? t + x.dur * sd * 0.94 : t + Math.min(x.dur * sd + 0.5, a.buf.duration);
    e.note(a, rate, t, x.vel * lv, this.g[g], end, a.sus ? 0.14 : 0.4, pr);
  }

  step(n, t, silent) {
    if (this.th.composed) { this.stepC(n, t, silent); return; }
    const th = this.th, e = this.eng, B = th.bar, s = n % B, bar = Math.floor(n / B);
    const ci = Math.floor(bar / th.bpc) % th.prog.length, deg = th.prog[ci];
    if (s === 0 && bar % th.bpc === 0) this.setChord(deg, t);
    if (silent) return;
    const I = this.level(), tr = this.shift(), sd = this.stepDur(), ins = e.inst, solo = e.solo;
    // Pulse: drums (patterns thicken as intensity rises) and the bass.
    if (!solo || solo === 'pulse') {
      const fillBar = bar % 4 === 3 && I > 0.55;
      for (const d of th.drums) {
        if (I < (d.min || 0)) continue;
        const pat = fillBar && d.fill ? d.fill : d.p;
        const v = VEL[pat[s % pat.length]];
        if (!v) continue;
        const hum = d.i === 'hat' || d.i === 'shaker' ? 1 + (Math.random() - 0.5) * 0.06 : 1;
        e.note(ins[d.i], (d.rate || 1) * hum, t, v * d.lv * (s === 0 ? 1.1 : 1), this.g.pulse);
      }
      const bc = th.bass.p[s % th.bass.p.length];
      if (bc !== '.') {
        const off = bc === '1' ? 0 : bc === '3' ? 2 : bc === '5' ? 4 : bc === '7' ? 6 : 7;
        const m = degMidi(th, deg + off) + (th.bass.oct || 0) + tr;
        e.note(ins.bass, midiHz(m) / ins.bass.base, t, th.bass.lv * (s === 0 ? 1.1 : 0.9), this.g.pulse, t + sd * 3.5, 0.12);
      }
    }
    const Lh = th.hold ? e.layers : null, deep = !!Lh && Lh.depth > 0.5;
    if (Lh) {
      // tension: a low ostinato on chord tones; night: a sparse bell line (each scheduled only while audible)
      const TN = th.ten, NT = th.nite;
      if (TN && Lh.tension > 0.04 && (!solo || solo === 'ten')) {
        const bc = TN.p[s % TN.p.length];
        if (bc !== '.') {
          const off = bc === '1' ? 0 : bc === '2' ? 1 : bc === '3' ? 2 : bc === '5' ? 4 : 7, a = ins[TN.inst];
          const m = degMidi(th, deg + off) + (TN.oct || 0) + tr;
          e.note(a, midiHz(m) / a.base, t, TN.lv * (s === 0 ? 1.1 : 0.85), this.g.ten, t + sd * (TN.len || 1.6), 0.1);
        }
      }
      if (NT && Lh.night > 0.04 && (!solo || solo === 'nite')) {
        const ch = NT.p[s % NT.p.length];
        if (ch !== '.') {
          const a = ins[NT.inst], m = degMidi(th, deg + CHORD_TONE[+ch]) + NT.oct - (deep ? 12 : 0) + tr;
          e.note(a, midiHz(m) / a.base, t, NT.lv * (0.8 + Math.random() * 0.25), this.g.nite, t + sd * 6, 0.5);
        }
      }
    }
    if (solo && solo !== 'mel') return;
    // Melody: hand-written modal phrases, plus an optional arpeggio (the depth layer drops it).
    const A = th.arp;
    if (A && !deep && I >= (A.min || 0)) {
      const ch = A.p[s % A.p.length];
      if (ch !== '.') {
        const m = degMidi(th, deg + CHORD_TONE[+ch]) + A.oct + tr, a = ins[A.inst];
        e.note(a, midiHz(m) / a.base, t, A.lv * (0.8 + Math.random() * 0.25), this.g.mel, t + sd * 4, 0.25);
      }
    }
    const M = th.mel;
    const key = M.order[Math.floor(bar / M.bars) % M.order.length];
    const ph = M.ph[key];
    if (!ph) return;
    const nt = ph[(bar % M.bars) * B + s];
    if (!nt) return;
    let [dg, len, acc] = nt;
    if (!acc && I < 0.3 && Math.random() < 0.12) return;            // breathe when calm
    if (!acc && len <= 2 && Math.random() < 0.08) dg += Math.random() < 0.5 ? 1 : -1; // small ornament
    const a = ins[M.inst], m = degMidi(th, dg) + M.oct + tr - (deep ? 12 : 0);
    const sus = a.sus ? t + len * sd * 0.94 : t + len * sd + 0.9;
    const vel = M.lv * (acc ? 1.15 : 1);
    e.note(a, midiHz(m) / a.base, t, vel, this.g.mel, sus, a.sus ? 0.14 : 0.5);
    if (M.double && I >= M.double) e.note(a, midiHz(m - 12) / a.base, t, vel * 0.5, this.g.mel, sus, a.sus ? 0.14 : 0.5);
  }
}

// ---- Compositions (all original) -------------------------------------------------------------
// root: the tonic in the bass octave (MIDI). prog: chord scale degrees, bpc bars each.
// Drum patterns: one char per step: x accent, o normal, - ghost, . rest; min = intensity it enters at.
// Bass pattern: 1/3/5/7 chord tones, 8 the octave. Phrases: "degree/steps" tokens, '-' rest, '!' accent.
const SC = {
  dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10],
  harm: [0, 2, 3, 5, 7, 8, 11], phrygian: [0, 1, 3, 5, 7, 8, 10], phrydom: [0, 1, 4, 5, 7, 8, 10], locrian: [0, 1, 3, 5, 6, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
};
export const THEMES = {
  // "Ember Hall": slow D dorian bells over a warm pad.
  menu: {
    bpm: 60, spb: 2, bar: 8, root: 38, scale: SC.dorian, prog: [0, 3, 0, 6], bpc: 2, fixedI: 0.2,
    pad: { lo: 380, hi: 760, lfo: 0.07, mix: [0.5, 0.22, 0.18, 0.16] },
    lv: { pad: 0.24, pulse: 1.30, mel: 1.57 },
    drums: [{ i: 'tom', p: 'x.......', lv: 0.35, rate: 0.8 }, { i: 'shaker', p: '....-...', lv: 0.25 }],
    bass: { p: '1.......', lv: 0.35 },
    mel: { inst: 'bell', oct: 24, bars: 2, order: 'ABDC', lv: 0.32, ph: { A: '4/2! 7/2 6/1 4/1 2/2 4/4 -/4', B: '3/2! 5/2 6/2 7/2 5/4 -/4', D: '4/2! 7/2 9/2 8/2 7/4 -/4', C: '6/2! 4/2 2/2 1/2 0/6 -/2' } },
  },
  // "Hearthward Morning": G mixolydian, plucked arpeggio, a light frame drum, a flute song.
  day: {
    bpm: 88, spb: 4, bar: 16, root: 43, scale: SC.mixo, prog: [0, 6, 3, 0], bpc: 2,
    pad: { lo: 600, hi: 1400, lfo: 0.09, mix: [0.45, 0.2, 0.18, 0.14] },
    lv: { pad: 0.25, pulse: 1.30, mel: 0.74 },
    drums: [
      { i: 'kick', p: 'x.......o.......', lv: 0.55 },
      { i: 'shaker', p: '..-...-...-...o.', lv: 0.3 },
      { i: 'snare', p: '....o.......o...', lv: 0.22, min: 0.3 },
      { i: 'tom', p: '..............o-', lv: 0.3, min: 0.5, rate: 1.3 },
    ],
    bass: { p: '1.....5.1.......', lv: 0.42 },
    arp: { inst: 'pluck', p: '0.1.2.1.3.2.1.2.', oct: 24, lv: 0.22 },
    mel: { inst: 'lead', oct: 12, bars: 2, order: 'ABCD----', lv: 0.3, ph: { A: '7/4! 9/4 11/6 9/2 7/8 -/8', B: '6/4! 8/4 10/6 8/2 6/4 5/4 -/8', C: '3/4! 5/4 7/4 8/4 9/8 -/8', D: '9/2 8/2 7/4! 4/4 5/4 7/12 -/4' } },
  },
  // "Lengthening Shadows": A aeolian, a heartbeat kick and falling bells.
  dusk: {
    bpm: 72, spb: 4, bar: 16, root: 45, scale: SC.aeolian, prog: [0, 5, 3, 4], bpc: 2, minI: 0.15,
    pad: { lo: 350, hi: 900, lfo: 0.12, mix: [0.5, 0.24, 0.2, 0.12] },
    lv: { pad: 0.26, pulse: 1.47, mel: 1.06 },
    drums: [
      { i: 'kick', p: 'x..o............', lv: 0.6 },
      { i: 'hat', p: '..-...-...-...-.', lv: 0.18, min: 0.3 },
      { i: 'tom', p: '........o.......', lv: 0.3, min: 0.45, rate: 0.9 },
    ],
    bass: { p: '1...............', lv: 0.4 },
    mel: { inst: 'bell', oct: 12, bars: 2, order: 'ABCD', lv: 0.3, ph: { A: '7/6! 6/2 4/8 -/16', B: '5/6! 4/2 2/8 -/16', C: '3/6! 5/2 7/8 -/16', D: '4/6! 6/2 8/4 7/4 -/16' } },
  },
  // "The Hollow Watch": D harmonic minor, toms that build into a march.
  night: {
    bpm: 96, spb: 4, bar: 16, root: 38, scale: SC.harm, prog: [0, 5, 3, 4], bpc: 2,
    pad: { lo: 300, hi: 1500, lfo: 0.15 },
    lv: { pad: 0.24, pulse: 0.92, mel: 0.57 },
    drums: [
      { i: 'kick', p: 'x.....x...x.....', lv: 0.6 },
      { i: 'tom', p: '....o.......o.-.', fill: '....o...o.o.oooo', lv: 0.4, min: 0.15 },
      { i: 'hat', p: '-.-.-.-.-.-.-.-.', lv: 0.2, min: 0.4 },
      { i: 'hat', p: '.-.-.-.-.-.-.-.-', lv: 0.14, min: 0.75 },
      { i: 'snare', p: '....x.......x...', lv: 0.32, min: 0.65 },
    ],
    bass: { p: '1.1...1.5...1.8.', lv: 0.42 },
    mel: { inst: 'lead', oct: 12, bars: 2, order: 'ABCD-BCD', lv: 0.28, double: 0.85, ph: { A: '7/4! 8/2 9/2 8/4 7/4 6/4 7/12', B: '5/4! 7/4 9/8 8/4 7/4 5/8', C: '3/4! 5/4 7/4 9/4 10/8 9/4 7/4', D: '6/4! 4/4 6/4 8/4 7/8 -/8' } },
  },
  // "Red Moon Rising": E phrygian dominant, a clustered pad and pounding toms.
  blood: {
    bpm: 108, spb: 4, bar: 16, root: 40, scale: SC.phrydom, prog: [0, 1, 0, 6], bpc: 2, minI: 0.5,
    pad: { cluster: true, lo: 260, hi: 1100, lfo: 0.22, mix: [0.5, 0.24, 0.2, 0.1] },
    lv: { pad: 0.25, pulse: 0.63, mel: 1.09 },
    drums: [
      { i: 'kick', p: 'x..x..x...x..x..', lv: 0.62 },
      { i: 'tom', p: 'o...o...o...o.o.', fill: 'o.o.o.o.oooooooo', lv: 0.4, rate: 0.85 },
      { i: 'snare', p: '....x.......x..x', lv: 0.32, min: 0.3 },
      { i: 'hat', p: '-o-o-o-o-o-o-o-o', lv: 0.18, min: 0.5 },
      { i: 'bone', p: '.x.....x..x.....', lv: 0.22, min: 0.6 },
    ],
    bass: { p: '1..1..1...1..1..', lv: 0.45 },
    mel: { inst: 'brass', oct: 12, bars: 2, order: 'ABCD', lv: 0.3, double: 0.8, ph: { A: '7/4! 8/4 9/8 8/4 7/12', B: '8/4! 9/4 10/8 9/4 8/4 7/8', C: '4/2! 5/2 4/2 3/2 2/8 1/4 0/12', D: '6/4! 5/4 3/4 1/4 2/16' } },
  },
  // "Grey Wings" (the Gloomwyrm): E phrygian in a galloping 12/8, horn calls.
  'boss-gloomwyrm': {
    bpm: 96, spb: 3, bar: 12, root: 40, scale: SC.phrygian, prog: [0, 1, 0, 1, 5, 6, 1, 0], bpc: 1, boss: true,
    pad: { lo: 300, hi: 1800, lfo: 0.18 },
    lv: { pad: 0.25, pulse: 0.84, mel: 1.07 },
    drums: [
      { i: 'kick', p: 'x.....x..x..', lv: 0.62 },
      { i: 'tom', p: 'o..o..o..o.o', fill: 'o.oo.oo.oooo', lv: 0.42, min: 0.3, rate: 0.9 },
      { i: 'snare', p: '......x.....', lv: 0.34, min: 0.4 },
      { i: 'hat', p: '-.--.--.--.-', lv: 0.16, min: 0.55 },
      { i: 'bone', p: '..x.....x..x', lv: 0.2, min: 0.75 },
    ],
    bass: { p: '1.....1..5..', lv: 0.45 },
    mel: { inst: 'brass', oct: 12, bars: 2, order: 'ABCD', lv: 0.32, double: 0.7, ph: { A: '7/3! 8/3 7/3 4/3 7/6 8/6', B: '7/3! 9/3 10/3 9/3 8/6 7/6', C: '5/3! 7/3 9/3 7/3 6/6 5/6', D: '8/6! 7/3 6/3 7/12' } },
  },
  // "The Walking Ossuary" (the Bone Colossus): B locrian over power-chord organ, half-time slams.
  'boss-colossus': {
    bpm: 68, spb: 4, bar: 16, root: 35, scale: SC.locrian, prog: [0, 1, 6, 1], bpc: 2, boss: true,
    pad: { power: true, w: ['sine', 'square', 'sawtooth', 'square'], mix: [0.55, 0.14, 0.2, 0.1], lo: 220, hi: 900, lfo: 0.06 },
    lv: { pad: 0.23, pulse: 0.74, mel: 1.68 },
    drums: [
      { i: 'kick', p: 'x.......x.x.....', lv: 0.7 },
      { i: 'tom', p: 'x...........o.o.', fill: 'x.......o.o.oooo', lv: 0.5, rate: 0.7 },
      { i: 'snare', p: '........x.......', lv: 0.36, min: 0.2 },
      { i: 'bone', p: '..x...x...x...x.', lv: 0.24, min: 0.45 },
      { i: 'hat', p: '-.-.-.-.-.-.-.-.', lv: 0.14, min: 0.7 },
    ],
    bass: { p: '1.......1.1.....', lv: 0.5 },
    mel: { inst: 'brass', oct: 24, bars: 2, order: 'ABCD', lv: 0.3, double: 0.75, ph: { A: '7/8! 8/8 7/4 6/4 4/8', B: '7/8! 8/8 9/4 8/4 7/8', C: '6/8! 7/4 8/4 9/8 8/8', D: '11/8! 10/8 8/8 7/8' } },
  },
  // ---- The hold's season themes (W5.7) are composed since v0.8 SND: audio/themes.js SCORE and composedTheme below.
  // "Crown of Ash" (the Hollow King): F# harmonic minor, driving, bells over a choir pad.
  'boss-hollowking': {
    bpm: 124, spb: 4, bar: 16, root: 42, scale: SC.harm, prog: [0, 5, 3, 4], bpc: 2, boss: true,
    pad: { w: ['sine', 'triangle', 'triangle', 'sawtooth'], mix: [0.5, 0.26, 0.22, 0.1], lo: 400, hi: 2000, lfo: 0.25 },
    lv: { pad: 0.24, pulse: 0.64, mel: 0.54 },
    drums: [
      { i: 'kick', p: 'x..x..x.x..x..x.', lv: 0.6 },
      { i: 'hat', p: '-o-o-o-o-o-o-o-o', lv: 0.16, min: 0.3 },
      { i: 'snare', p: '....x.......x...', fill: '....x.......x.xx', lv: 0.34, min: 0.4 },
      { i: 'tom', p: '.......o......oo', lv: 0.36, min: 0.6, rate: 1.1 },
      { i: 'bone', p: 'x..x..x...x..x..', lv: 0.18, min: 0.8 },
    ],
    bass: { p: '1.8.1.8.1.8.1.8.', lv: 0.4 },
    arp: { inst: 'bell', p: '0.1.2.3.2.1.2.3.', oct: 24, lv: 0.14, min: 0.6 },
    mel: { inst: 'lead', oct: 24, bars: 2, order: 'ABCD', lv: 0.28, double: 0.8, ph: { A: '4/2! 5/2 4/2 3/2 2/4 1/4 0/4 1/2 2/2 4/8', B: '5/4! 7/4 9/4 7/4 5/8 4/8', C: '3/2! 4/2 5/4 7/4 8/4 9/8 7/8', D: '6/4! 4/4 6/4 8/4 6/8 -/8' } },
  },
};
// Parse phrases into per-step lookups: index = step within the phrase -> [degree, steps, accent].
for (const k in THEMES) {
  const M = THEMES[k].mel;
  if (!M) continue;
  const size = M.bars * THEMES[k].bar;
  for (const p in M.ph) {
    const arr = new Array(size).fill(null);
    let at = 0;
    for (const tok of M.ph[p].trim().split(/\s+/)) {
      const [d, l] = tok.replace('!', '').split('/');
      const len = +l || 1;
      if (d !== '-' && at < size) arr[at] = [+d, len, tok.includes('!')];
      at += len;
    }
    M.ph[p] = arr; M.ph[p].steps = at;
  }
}

/**
 * v0.8 SND: the deck's theme record of a composed theme (audio/themes.js SCORE row `key`) for one seed: the hold's
 * tempo and tonic, the pad, the levels. hold: true (the layered score); composed: true (composer.js writes its notes).
 */
export function composedTheme(key, seed) {
  const d = SCORE[key];
  if (!d) return null;
  const { bpm, root } = scoreParams(seed >>> 0, d);
  return { hold: true, composed: true, key, seed: seed >>> 0, def: d, war: !!d.war, bpm, spb: d.spb, bar: d.bar, root, scale: MODES[d.mode], prog: [0], bpc: 1, pad: d.pad, lv: d.lv };
}

/** Seconds of n bars of a theme. */
function barsDur(th, n) { return (n * th.bar * 60) / th.bpm / th.spb; }
/** Stingers (6.6): [eighth-note offset, scale degree, length in eighths]; played in the playing season theme's key. */
const STINGS = Object.freeze({
  season: { inst: 'bell', oct: 24, lv: 0.3, n: [[0, 0, 2], [1, 2, 2], [2, 4, 2], [3, 7, 6]] },
  snow: { inst: 'bell', oct: 24, lv: 0.26, n: [[0, 9, 1], [1, 8, 1], [2, 7, 1], [3, 4, 6]] },
  storm: { inst: 'brass', oct: 12, lv: 0.3, n: [[0, 0, 4], [4, 1, 2], [6, 0, 6]] },
  birth: { inst: 'pluck', oct: 24, lv: 0.3, n: [[0, 4, 1], [1, 7, 1], [2, 9, 1], [3, 11, 5]] },
  death: { inst: 'lead', oct: 12, lv: 0.28, n: [[0, 4, 3], [3, 3, 3], [6, 1, 3], [9, 0, 8]] },
  beast: { inst: 'brass', oct: 0, lv: 0.34, n: [[0, 0, 2], [2, 0, 1], [3, 1, 6], [9, 0, 8]] },
});
export const STING_NAMES = Object.freeze(Object.keys(STINGS));
export const SEASON_THEMES = Object.freeze(['thaw', 'highsun', 'ashfall', 'deepcold']);

/**
 * v0.8 SND: the settings (js/game/save/settings.js) as the mix: { music, sfx, ambience (0-1 levels), score (the
 * composed music on), level ('off' | 'quiet' | 'full'), saver, calm, muted }. Music volume and Effects volume are -1
 * (or absent) in older settings: both then take the old single Volume. The Music switch silences music and ambience;
 * Music: Off silences only the score; Battery saver keeps the score off (the ambience runs at half rate).
 */
export function audioMix(st) {
  const o = st && typeof st === 'object' ? st : {};
  const master = typeof o.volume === 'number' ? o.volume : 80;
  const vol = (k) => { const v = typeof o[k] === 'number' && o[k] >= 0 ? o[k] : master; return Math.max(0, Math.min(100, v)) / 100; };
  const mv = vol('musicVolume'), fv = vol('effectsVolume');
  const level = o.musicLevel === 'off' || o.musicLevel === 'quiet' ? o.musicLevel : 'full';
  const musicOn = o.music !== false, soundOn = o.sound !== false;
  return { music: musicOn ? mv : 0, sfx: soundOn ? fv : 0, ambience: musicOn ? mv : 0, score: musicOn && level !== 'off' && !o.batterySaver,
    level, saver: !!o.batterySaver, calm: !!o.reduceMotion, muted: !soundOn && !musicOn };
}

function degMidi(th, d) { const sc = th.scale, o = Math.floor(d / 7); return th.root + 12 * o + sc[((d % 7) + 7) % 7]; }
function midiHz(n) { return 440 * Math.pow(2, (n - 69) / 12); }

// ---- Instruments: rendered once into short buffers (pitched ones are transposed by playbackRate) --
/** Renders the instruments in short steps (one, or a third of a second of a rich one) and returns them all. */
function* instrumentMaker(c) {
  const sr = c.sampleRate, TAU = Math.PI * 2;
  let seed = 0x2f6b1d;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const STEP = 16383;
  const mk = (secs, fn) => { const m = mkSlow(secs, function* (d, n) { fn(d, n); }); return m.next().value; };
  const mkSlow = function* (secs, fn) {
    const n = Math.ceil(secs * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
    yield* fn(d, n);
    let pk = 0; for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
    const k = pk > 0 ? 0.85 / pk : 1, tail = Math.min(n, Math.ceil(0.03 * sr));
    for (let i = 0; i < n; i++) d[i] *= k;
    for (let i = 0; i < tail; i++) d[n - 1 - i] *= i / tail;
    return b;
  };
  const TN = 2048;
  const table = (amps) => { const t = new Float32Array(TN + 1); for (let i = 0; i <= TN; i++) { let v = 0; for (let h = 0; h < amps.length; h++) v += amps[h] * Math.sin(TAU * (h + 1) * i / TN); t[i] = v; } return t; };
  const look = (t, ph) => { const x = ph * TN, i = x | 0, f = x - i; return t[i] + (t[i + 1] - t[i]) * f; };
  const tone = (secs, base, amps, envFn, extra) => {
    const tb = table(amps);
    return mk(secs, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (extra ? extra(t) : 1) * base / sr; ph -= Math.floor(ph); d[i] = look(tb, ph) * envFn(t); } });
  };
  const I = {};
  I.kick = { base: 1, buf: mk(0.42, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (46 + 120 * Math.exp(-t * 30)) / sr; d[i] = Math.sin(TAU * ph) * Math.min(1, t / 0.002) * Math.exp(-t * 8) + (t < 0.006 ? rnd() * 0.3 * (1 - t / 0.006) : 0); } }) };
  yield;
  I.snare = { base: 1, buf: mk(0.26, (d, n) => { let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, z = rnd(); lp += (z - lp) * 0.35; d[i] = (z - lp) * Math.exp(-t * 18) * 0.8 + Math.sin(TAU * 190 * t) * Math.exp(-t * 25) * 0.5; } }) };
  yield;
  I.hat = { base: 1, buf: mk(0.07, (d, n) => { let p1 = 0, p2 = 0; for (let i = 0; i < n; i++) { const t = i / sr, z = rnd(), h1 = z - p1; p1 = z; const h2 = h1 - p2; p2 = h1; d[i] = h2 * Math.exp(-t * 70); } }) };
  yield;
  I.shaker = { base: 1, buf: mk(0.14, (d, n) => { let p1 = 0; for (let i = 0; i < n; i++) { const t = i / sr, z = rnd(); d[i] = (z - p1) * Math.min(1, t / 0.025) * Math.exp(-t * 30); p1 = z; } }) };
  yield;
  I.tom = { base: 1, buf: mk(0.6, (d, n) => { let ph = 0, lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (82 + 50 * Math.exp(-t * 14)) / sr; lp += (rnd() - lp) * 0.08; d[i] = Math.sin(TAU * ph) * Math.min(1, t / 0.003) * Math.exp(-t * 6) + lp * Math.exp(-t * 20) * 0.6; } }) };
  yield;
  I.bone = { base: 1, buf: mk(0.09, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.sin(TAU * 1150 * t) * 0.7 + Math.sin(TAU * 1730 * t) * 0.4 + Math.sin(TAU * 2900 * t) * 0.2) * Math.exp(-t * 55); } }) };
  // Plucked string (Karplus-Strong).
  const KN = Math.round(sr / 261.63);
  yield;
  I.pluck = { base: sr / KN, buf: mk(1.6, (d, n) => {
    let lp = 0, mean = 0;
    for (let i = 0; i < KN; i++) { lp += (rnd() - lp) * 0.5; d[i] = lp; mean += lp; }
    mean /= KN; for (let i = 0; i < KN; i++) d[i] -= mean;
    for (let i = KN; i < n; i++) d[i] = 0.498 * (d[i - KN] + (i - KN - 1 >= 0 ? d[i - KN - 1] : 0));
  }) };
  yield;
  I.bell = { base: 523.25, buf: yield* mkSlow(2.4, function* (d, n) {
    const P = [1, 2, 2.76, 4.07, 5.43], A = [1, 0.45, 0.3, 0.16, 0.08], D = [1.6, 2.6, 3.6, 5.5, 8];
    for (let i = 0; i < n; i++) { if (!(i & STEP)) yield; const t = i / sr; let v = 0; for (let k = 0; k < 5; k++) v += A[k] * Math.exp(-t * D[k]) * Math.sin(TAU * 523.25 * P[k] * t); d[i] = v * Math.min(1, t / 0.002); }
  }) };
  // Soft flute-like lead with delayed vibrato and a breath.
  yield;
  I.lead = { base: 440, sus: true, buf: (() => {
    const tb = table([1, 0.35, 0.18, 0.1, 0.05, 0.03]);
    return mk(2.2, (d, n) => { let ph = 0, lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; const vib = 1 + 0.006 * Math.min(1, Math.max(0, (t - 0.18) / 0.3)) * Math.sin(TAU * 5.2 * t); ph += 440 * vib / sr; ph -= Math.floor(ph); lp += (rnd() - lp) * 0.2; d[i] = look(tb, ph) * Math.min(1, t / 0.05) * Math.exp(-t * 0.7) + lp * 0.05 * Math.exp(-t * 8); } });
  })() };
  // Horn: brightens as it swells, with a small pitch scoop.
  yield;
  I.brass = { base: 220, sus: true, buf: (() => {
    const dk = table([1, 0.45, 0.2, 0.08]), br = table([1, 0.85, 0.7, 0.55, 0.42, 0.32, 0.24, 0.18, 0.12, 0.08]);
    return mk(1.8, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += 220 * (1 - 0.025 * Math.exp(-t * 25)) / sr; ph -= Math.floor(ph); const b = Math.min(1, t / 0.07) * (0.35 + 0.65 * Math.exp(-t * 2.2)); d[i] = (look(dk, ph) * (1 - b) + look(br, ph) * b) * Math.min(1, t / 0.04) * Math.exp(-t * 0.8); } });
  })() };
  yield;
  I.bass = { base: 55, buf: tone(1.4, 55, [1, 0.6, 0.35, 0.2, 0.1, 0.05], (t) => Math.min(1, t / 0.006) * Math.exp(-t * 2.2)) };
  // v0.8 SND: the score's own voices from their recipes (audio/themes.js INSTRUMENTS): additive partials and envelopes
  for (const k in INSTRUMENTS) {
    const R = INSTRUMENTS[k], P = R.parts;
    I[k] = { base: R.base, sus: !!R.sus, buf: yield* mkSlow(R.secs, function* (d, n) {
      const ph = new Float64Array(P.length);
      for (let i = 0; i < n; i++) {
        if (!(i & STEP)) yield;
        const t = i / sr;
        const vib = R.vib && t >= R.vib[2] ? 1 + R.vib[1] * Math.sin(TAU * R.vib[0] * t) : 1;
        const bend = R.drop ? 1 + R.drop[0] * Math.exp(-t * R.drop[1]) : 1;
        let v = 0;
        for (let q = 0; q < P.length; q++) { ph[q] += (R.base * P[q][0] * vib * bend) / sr; ph[q] -= Math.floor(ph[q]); v += P[q][1] * Math.exp(-t * P[q][2]) * Math.sin(TAU * ph[q]); }
        if (R.noise) v += rnd() * R.noise[0] * Math.exp(-t * R.noise[1]);
        d[i] = v * Math.min(1, t / Math.max(0.0005, R.att));
      }
    }) };
  }
  return I;
}

/** Every sound effect name voice() knows (the colony slice: dig, ore, saw, chisel, door, rockfall, hammer; 1b: warhorn, drums, clash, bite, thud, bellows). */
export const SFX_NAMES = Object.freeze(['click', 'ok', 'error', 'hammer', 'dig', 'ore', 'saw', 'chisel', 'door', 'rockfall', 'chop', 'pick', 'coin', 'gain', 'bow', 'bolt',
  'clash', 'bite', 'thud', 'impact', 'slay', 'streak', 'lump', 'death', 'fall', 'spawn', 'place', 'demolish', 'build', 'trained', 'nova', 'banner', 'horn', 'blood',
  'dawn', 'hearth', 'defeat', 'warhorn', 'drums', 'bellows', ...MACHINE_SFX, ...FLOW_SFX, ...ALCH_SFX, ...MODERN_SFX]);

export const audio = new AudioEngine();

// ---- The colony's sounds (Stage 1b, owner D) ---------------------------------------------------------
// Lives here (not in fx.js, the roguelite's event juice) so the colony build ships no roguelite
// modules. The colony sim emits C8 events (js/game/core/events.js); the shell dispatches them once per drawn
// frame. installColonySounds(renderer) subscribes once (idempotent; the latest renderer wins) and plays:
//   raidWarn (the Omen)            the Hollow horn, distant (panned toward the threat's edge when known)
//   raidStage 'sighted'            the horn again, softer;  'imminent' the drums;  'active' horn + drums
//   wounded / downed / died        a blow (clash; a hound's bite), a colonist going down (thud), a death
//   mined                          the slice sound: dig (ore: the ringing strike)
// Positional sounds use the renderer's view (world units): full volume on screen, falling off beyond
// it, panned by the screen x. Render-time only: nothing here touches sim state.
const SND = { r: null, on: false };
const sndState = () => (SND.r && SND.r.state) || null;
function sndAt(name, x, y, vol = 1) {
  const r = SND.r, v = r && r.view;
  if (!v || !isFinite(x) || !isFinite(y)) { audio.play(name, { vol: vol * 0.7 }); return; }
  const cx = (v.x0 + v.x1) / 2, hw = Math.max(1, (v.x1 - v.x0) / 2), hh = Math.max(1, (v.y1 - v.y0) / 2);
  const dx = Math.max(0, Math.abs(x - cx) - hw), dy = Math.max(0, Math.abs(y - (v.y0 + v.y1) / 2) - hh);
  const fall = 1 / (1 + Math.hypot(dx, dy) / (8 * TILE));
  if (fall < 0.12) return;
  audio.play(name, { vol: vol * fall, pan: Math.max(-1, Math.min(1, (x - cx) / hw)) * 0.7 });
}
const colAt = (id) => { const s = sndState(); if (!s) return null; for (const c of s.col) if (c.id === id) return c; return null; };
function edgePan(raidId) {
  const s = sndState(), r = SND.r, v = r && r.view;
  if (!s || !v) return 0;
  let edge = null;
  for (const q of s.st.queue || []) if (q.id === raidId && q.plan && q.plan.edge) edge = q.plan.edge;
  if (!edge) for (const rd of s.raids) if (rd.id === raidId && rd.edge) edge = rd.edge;
  if (!edge) return 0;
  const x = ((edge.i % MAP_W) + 0.5) * TILE, cx = (v.x0 + v.x1) / 2;
  return Math.max(-1, Math.min(1, (x - cx) / Math.max(1, (v.x1 - v.x0) * 1.5)));
}
/** Subscribe the colony's event sounds (call with the live renderer; safe to call again). */
export function installColonySounds(renderer) {
  SND.r = renderer; audio.r = renderer;
  if (SND.on) return;
  SND.on = true;
  // W5.7: work and bustle (the score's pulse layer) and the lightning cue (the ambience's thunder, panned to the strike)
  const busy = () => { audio.bustleN++; };
  for (const n of ['mined', 'built', 'crafted', 'hauled', 'harvested', 'butchered']) onEvent(n, busy);
  onEvent('lightning', (e) => {
    const i = e.data && e.data.i, v = SND.r && SND.r.view;
    let pan = 0;
    if (v && typeof i === 'number') { const x = ((i % MAP_W) + 0.5) * TILE, cx = (v.x0 + v.x1) / 2; pan = Math.max(-1, Math.min(1, (x - cx) / Math.max(1, (v.x1 - v.x0) / 2))) * 0.7; }
    if (audio.cues.length < 8) audio.cues.push({ k: 'lightning', pan });
  });
  onEvent('raidWarn', (e) => audio.play('warhorn', { vol: 0.75, pan: edgePan(e.data && e.data.raidId) }));
  onEvent('raidStage', (e) => {
    const st = e.data && e.data.stage, pan = edgePan(e.data && e.data.raidId);
    if (st === 'sighted') audio.play('warhorn', { vol: 0.5, pan });
    else if (st === 'imminent') audio.play('drums', { vol: 0.8, pan });
    else if (st === 'active') { audio.play('warhorn', { vol: 1, pan }); setTimeout(() => audio.play('drums', { vol: 1, pan }), 900); }
  });
  onEvent('wounded', (e) => { const c = colAt(e.data && e.data.id); if (c) sndAt(e.data.kind === 'bite' ? 'bite' : 'clash', c.x, c.y, 0.8); });
  onEvent('downed', (e) => { const c = colAt(e.data && e.data.id); if (c) sndAt('thud', c.x, c.y, 1); });
  onEvent('died', (e) => { if (e.data && e.data.kind === 'foe') audio.play('impact', { vol: 0.6 }); else audio.play('death', { vol: 0.9 }); });
  onEvent('mined', (e) => { const i = e.data && e.data.i; if (i === undefined) return; sndAt(e.data.ore ? 'ore' : 'dig', ((i % MAP_W) + 0.5) * TILE, (((i / MAP_W) | 0) + 0.5) * TILE, 0.55); });
}


/**
 * Test helper: render a music mode (or one layer of it) offline and measure it.
 * opts: { seconds, layer: 'pad'|'pulse'|'mel'|'ten'|'nite'|null, intensity, phase, sampleRate; v0.8 SND composed themes:
 * seed (the hold), season, layers ({ pulse, tension, night, depth }) }
 * Resolves to { rms, peak, notes, voices } (notes = note nodes created; voices = the most music notes at once).
 */
export async function renderMusicOffline(mode, opts = {}) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const secs = opts.seconds || 8, sr = opts.sampleRate || 22050;
  const eng = new AudioEngine();
  eng.ctx = new OAC(2, Math.ceil(secs * sr), sr);
  eng.solo = opts.layer || null;
  eng.iTarget = eng.intensity = opts.intensity ?? 0.5;
  eng.mode = null; eng.build(); eng.makeInstruments();
  eng.setHold(opts.seed ?? 1, opts.season ?? 0);
  eng.setLayers(opts.layers || { pulse: 0.7, tension: 0.4, night: 0.4, depth: 0 });
  eng.setMode(mode, true);
  eng.setBossPhase(opts.phase || 1);
  eng.decks.forEach((d) => d.applyLevel(0, true));
  eng.pump(secs);
  const buf = await eng.ctx.startRendering();
  const ch = buf.getChannelData(0), skip = Math.floor(sr * 0.5);
  let sum = 0, pk = 0;
  for (let i = skip; i < ch.length; i++) { const v = ch[i]; sum += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); }
  return { rms: Math.sqrt(sum / Math.max(1, ch.length - skip)), peak: pk, notes: eng.made / 2, voices: eng.peak };
}

/**
 * Test helper: render one sound effect offline and measure it (the contact sheet and tests check
 * that every slice SFX makes sound). Resolves to { name, dur, rms, peak }.
 */
export async function renderSfxOffline(name, opts = {}) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const sr = opts.sampleRate || 22050, secs = opts.seconds || 1;
  const eng = new AudioEngine();
  eng.ctx = new OAC(1, Math.ceil(secs * sr), sr);
  eng.mode = 'silent'; eng.build();
  const out = eng.ctx.createGain(); out.connect(eng.sfxBus);
  const dur = eng.voice(name, out, 0.01) || 0;
  const buf = await eng.ctx.startRendering();
  const ch = buf.getChannelData(0);
  let sum = 0, pk = 0;
  for (let i = 0; i < ch.length; i++) { const v = ch[i]; sum += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); }
  return { name, dur, rms: +Math.sqrt(sum / ch.length).toFixed(4), peak: +pk.toFixed(3) };
}

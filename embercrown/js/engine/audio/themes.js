// The hold's soundtrack as data (v0.8 SND, docs/FEATURES-v08.md F9). Parameter tables only: composer.js writes the
// notes from these and the hold's seed; audio.js plays them through its decks and renders the instruments. All of it
// is original material: modes, ranges, rhythm grammars and recipes, never a written-out tune. No audio files.
//
//   MODES              mode name -> semitone steps of its 7 degrees
//   RHYTHMS            grammar name -> one-bar rhythm cells (note lengths in steps; each cell fills one bar)
//   SCORE              theme key -> theme row (below); SCORE_KEYS its keys in a fixed order
//   SEASON_KEYS        the surface theme of each season (0 Thaw .. 3 Deepcold)
//   DEPTH_KEYS         the band (audio/ambience.js ambienceBand) -> its theme key ('surface' follows the season)
//   INSTRUMENTS        voice recipes the score adds to audio.js's instruments: additive partials and envelopes
//
// A theme row:
//   name               a label for the debug state
//   mode               a MODES key;  roots [lo, hi] the tonic's MIDI range (bass octave), one picked per hold
//   tempo [lo, hi]     BPM range, one picked per hold;  spb steps per beat;  bar steps per bar
//   reg [lo, hi]       the melody's MIDI range;  bassReg [lo, hi] the bass range
//   rhythm             a RHYTHMS key for the melody;  rest 0-100 the chance (percent) a short note rests
//   leap 0-100         the chance a melody move is a leap (a third or more) rather than a step
//   prog               chord banks: each row 4 scale degrees (2 bars each) for an 8-bar phrase
//   pad                the drone/pad (audio.js Deck): lo/hi filter Hz, lfo Hz, mix of 4 voices, power (open fifths)
//   lv                 layer levels: pad, pulse, mel, ten (tension), nite (night)
//   v                  instruments of the voices: mel, bass, arp (null: none), ten, nite
//   arp                the arpeggio's chord-tone cells (0-3, '.' rest) per bar
//   bass               bass cells ('1' root, '5' fifth, '8' octave, '.' rest) per bar
//   ten / nite         the tension ostinato and the night line cells (as bass / as arp)
//   perc               [{ i (instrument), cells [pattern per bar: x accent, o normal, - ghost, . rest], lv, fill? }]
//   war                true: the danger theme (audio.js resolves it over 4 bars when the last sighted foe is gone)

export const MODES = Object.freeze({
  ionian: Object.freeze([0, 2, 4, 5, 7, 9, 11]),
  dorian: Object.freeze([0, 2, 3, 5, 7, 9, 10]),
  phrygian: Object.freeze([0, 1, 3, 5, 7, 8, 10]),
  lydian: Object.freeze([0, 2, 4, 6, 7, 9, 11]),
  mixolydian: Object.freeze([0, 2, 4, 5, 7, 9, 10]),
  aeolian: Object.freeze([0, 2, 3, 5, 7, 8, 10]),
});

// One-bar rhythm cells (16-step bars unless named for 8). Longer notes close a cell more often than they open it.
export const RHYTHMS = Object.freeze({
  flow: [[4, 4, 4, 4], [4, 2, 2, 8], [2, 2, 4, 8], [6, 2, 4, 4], [8, 4, 4], [4, 4, 8], [2, 2, 2, 2, 4, 4], [12, 4], [16]],
  lilt: [[2, 2, 4, 2, 2, 4], [4, 2, 2, 4, 4], [3, 3, 2, 4, 4], [2, 2, 2, 2, 8], [4, 4, 4, 4], [6, 2, 8], [3, 1, 4, 8]],
  fall: [[6, 2, 8], [8, 8], [4, 4, 8], [12, 4], [16], [6, 2, 4, 4]],
  sparse8: [[4, 4], [2, 2, 4], [8], [6, 2], [3, 1, 4]],
  drift8: [[8], [6, 2], [4, 4], [8]],
  march: [[4, 4, 4, 4], [2, 2, 4, 4, 4], [4, 2, 2, 4, 4], [3, 1, 4, 3, 1, 4], [8, 4, 4], [2, 2, 2, 2, 8]],
});

const T = (o) => Object.freeze(o);
export const SCORE = Object.freeze({
  // ---- the seasons (surface) ----
  thaw: T({
    name: 'Thaw', mode: 'dorian', roots: [38, 43], tempo: [74, 86], spb: 4, bar: 16, reg: [62, 81], bassReg: [33, 52],
    rhythm: 'flow', rest: 12, leap: 25, prog: [[0, 3, 0, 4], [0, 6, 3, 0], [0, 4, 6, 3], [3, 0, 6, 4]],
    pad: { lo: 520, hi: 1300, lfo: 0.08, mix: [0.45, 0.22, 0.18, 0.15] },
    lv: { pad: 0.22, pulse: 0.95, mel: 0.55, ten: 0.45, nite: 0.32 },
    v: { mel: 'lead', bass: 'bass', arp: 'pluck', ten: 'bass', nite: 'bell' },
    arp: ['0...1...2...3.2.', '0.1.2...1.......'], bass: ['1.......5.......', '1.....1.5.......'],
    ten: ['1.1.....1.5.....'], nite: ['..2.........1...', '......0.........'],
    perc: [{ i: 'kick', cells: ['x.......o.......', 'x.......x.......'], lv: 0.45 }, { i: 'shaker', cells: ['..-...-...-...-.', '..-...-...o...-.'], lv: 0.25 },
      { i: 'tom', cells: ['................', '..............o.'], lv: 0.25, fill: '..........o.o.o.' }],
  }),
  highsun: T({
    name: 'Highsun', mode: 'ionian', roots: [40, 45], tempo: [88, 100], spb: 4, bar: 16, reg: [64, 84], bassReg: [33, 52],
    rhythm: 'lilt', rest: 8, leap: 30, prog: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 3, 1, 4], [5, 3, 4, 0]],
    pad: { lo: 640, hi: 1600, lfo: 0.1, mix: [0.45, 0.2, 0.18, 0.16] },
    lv: { pad: 0.2, pulse: 0.95, mel: 0.52, ten: 0.42, nite: 0.3 },
    v: { mel: 'lead', bass: 'bass', arp: 'pluck', ten: 'bass', nite: 'bell' },
    arp: ['0.2.1.3.0.2.1.3.', '0.1.2.3.2.1.0...'], bass: ['1...5...8...5...', '1...1...5...8...'],
    ten: ['1.1.1.1.5.5.1...'], nite: ['0.......2.......'],
    perc: [{ i: 'kick', cells: ['x...o...x...o...'], lv: 0.5 }, { i: 'shaker', cells: ['-.o.-.o.-.o.-.o.', '-.o.-.o.-.o.o.o.'], lv: 0.22 },
      { i: 'snare', cells: ['....o.......o...'], lv: 0.2 }, { i: 'tom', cells: ['................'], lv: 0.28, fill: '............o.o.' }],
  }),
  ashfall: T({
    name: 'Ashfall', mode: 'aeolian', roots: [38, 42], tempo: [64, 74], spb: 4, bar: 16, reg: [60, 79], bassReg: [31, 50],
    rhythm: 'fall', rest: 15, leap: 20, prog: [[0, 5, 2, 6], [0, 3, 4, 0], [0, 5, 3, 4], [5, 6, 0, 0]],
    pad: { lo: 400, hi: 1000, lfo: 0.11, mix: [0.5, 0.24, 0.2, 0.12] },
    lv: { pad: 0.24, pulse: 1.0, mel: 0.7, ten: 0.45, nite: 0.32 },
    v: { mel: 'bell', bass: 'bass', arp: null, ten: 'bass', nite: 'pluck' },
    arp: [], bass: ['1.......1...5...', '1...............'],
    ten: ['1..1..1.5..5..1.'], nite: ['...0.......2....'],
    perc: [{ i: 'kick', cells: ['x.....o.........', 'x...............'], lv: 0.55 }, { i: 'hat', cells: ['..-...-...-...-.'], lv: 0.15 },
      { i: 'tom', cells: ['........o.......', '................'], lv: 0.28 }],
  }),
  deepcold: T({
    name: 'Deepcold', mode: 'phrygian', roots: [36, 40], tempo: [50, 58], spb: 2, bar: 8, reg: [62, 81], bassReg: [28, 48],
    rhythm: 'sparse8', rest: 20, leap: 15, prog: [[0, 1, 0, 6], [0, 3, 1, 0], [0, 6, 5, 1]],
    pad: { lo: 300, hi: 820, lfo: 0.05, mix: [0.52, 0.22, 0.18, 0.14] },
    lv: { pad: 0.26, pulse: 1.1, mel: 0.95, ten: 0.5, nite: 0.36 },
    v: { mel: 'bell', bass: 'bass', arp: null, ten: 'bass', nite: 'pluck' },
    arp: [], bass: ['1.......', '1...5...'], ten: ['1...5...'], nite: ['..1.....'],
    perc: [{ i: 'tom', cells: ['x.......'], lv: 0.3, rate: 70 }, { i: 'shaker', cells: ['....-...', '........'], lv: 0.18 }],
  }),
  // ---- the depths (the viewed band) ----
  // stone: the season's colour an octave down, a slow pulse
  stone: T({
    name: 'Stone', mode: 'aeolian', roots: [33, 38], tempo: [52, 60], spb: 2, bar: 8, reg: [52, 72], bassReg: [26, 45],
    rhythm: 'drift8', rest: 18, leap: 12, prog: [[0, 6, 5, 6], [0, 3, 0, 4], [0, 5, 6, 0]],
    pad: { lo: 260, hi: 700, lfo: 0.05, mix: [0.55, 0.24, 0.2, 0.06] },
    lv: { pad: 0.28, pulse: 1.0, mel: 0.75, ten: 0.5, nite: 0.3 },
    v: { mel: 'lead', bass: 'bass', arp: null, ten: 'bass', nite: 'bell' },
    arp: [], bass: ['1.......', '1.....5.'], ten: ['1...1...'], nite: ['....2...'],
    perc: [{ i: 'tom', cells: ['x.......', 'x...o...'], lv: 0.32, rate: 60 }],
  }),
  // caverns: open fifths, drips as the percussion
  caverns: T({
    name: 'Caverns', mode: 'dorian', roots: [36, 41], tempo: [58, 68], spb: 2, bar: 8, reg: [64, 86], bassReg: [28, 48],
    rhythm: 'sparse8', rest: 25, leap: 35, prog: [[0, 4, 0, 3], [0, 6, 4, 0], [0, 3, 6, 4]],
    pad: { lo: 380, hi: 900, lfo: 0.07, mix: [0.5, 0.26, 0.22, 0.12], power: true },
    lv: { pad: 0.26, pulse: 0.9, mel: 1.3, ten: 0.45, nite: 0.4 },
    v: { mel: 'chime', bass: 'drone', arp: 'drip', ten: 'bass', nite: 'bell' },
    arp: ['.3...1..', '..2...0.', '.....3..'], bass: ['1.......'], ten: ['1.5.1.5.'], nite: ['......1.'],
    perc: [{ i: 'drip', cells: ['..x...-.', '.-..x...', '....-..x'], lv: 0.35, pitched: true }],
  }),
  // ---- v0.8 W4-SHIP (glue): the Hollow Reach, the caverns' theme at a lower register and a slower pulse ----
  reach: T({
    name: 'Reach', mode: 'dorian', roots: [31, 36], tempo: [50, 58], spb: 2, bar: 8, reg: [57, 79], bassReg: [24, 43],
    rhythm: 'sparse8', rest: 30, leap: 30, prog: [[0, 4, 0, 3], [0, 6, 4, 0], [0, 3, 6, 4]],
    pad: { lo: 300, hi: 760, lfo: 0.05, mix: [0.56, 0.26, 0.2, 0.08], power: true },
    lv: { pad: 0.28, pulse: 0.85, mel: 1.2, ten: 0.45, nite: 0.36 },
    v: { mel: 'chime', bass: 'drone', arp: 'drip', ten: 'bass', nite: 'bell' },
    arp: ['.3...1..', '..2...0.', '.....3..'], bass: ['1.......'], ten: ['1.5.1.5.'], nite: ['......1.'],
    perc: [{ i: 'drip', cells: ['..x...-.', '.-..x...', '....-..x'], lv: 0.3, pitched: true }],
  }),
  // ember: a low drone, metallic hits
  ember: T({
    name: 'Ember', mode: 'phrygian', roots: [31, 36], tempo: [60, 70], spb: 4, bar: 16, reg: [55, 74], bassReg: [24, 43],
    rhythm: 'fall', rest: 20, leap: 18, prog: [[0, 1, 0, 1], [0, 6, 1, 0], [0, 1, 5, 1]],
    pad: { lo: 220, hi: 760, lfo: 0.09, mix: [0.6, 0.22, 0.2, 0.06], power: true },
    lv: { pad: 0.3, pulse: 1.0, mel: 0.62, ten: 0.5, nite: 0.28 },
    v: { mel: 'brass', bass: 'drone', arp: null, ten: 'bass', nite: 'chime' },
    arp: [], bass: ['1...............', '1.......1.......'], ten: ['1..1..1.5..1..1.'], nite: ['........0.......'],
    perc: [{ i: 'anvil', cells: ['x.......o.......', 'x.....o...o.....', 'x...........o...'], lv: 0.3 }, { i: 'kick', cells: ['x...............', 'x.......x.......'], lv: 0.5 }],
  }),
  // ---- danger: only while the hold can see a foe ----
  war: T({
    name: 'War', mode: 'aeolian', roots: [38, 43], tempo: [104, 116], spb: 4, bar: 16, reg: [60, 81], bassReg: [28, 48], war: true,
    rhythm: 'march', rest: 5, leap: 30, prog: [[0, 5, 6, 4], [0, 6, 5, 4], [0, 3, 6, 4], [0, 5, 3, 4]],
    pad: { lo: 300, hi: 1500, lfo: 0.15, mix: [0.5, 0.24, 0.22, 0.1], power: true },
    lv: { pad: 0.24, pulse: 1.0, mel: 0.6, ten: 0.5, nite: 0.2 },
    v: { mel: 'brass', bass: 'bass', arp: null, ten: 'bass', nite: 'bell' },
    arp: [], bass: ['1.1...1.5...1.8.', '1..1..1.1..1..5.'], ten: ['1.1.1.1.1.1.5.5.'], nite: ['0...............'],
    perc: [{ i: 'kick', cells: ['x.....x...x.....', 'x..x..x...x.....'], lv: 0.6 }, { i: 'tom', cells: ['....o.......o.-.', '....o...o...o.o.'], lv: 0.4, fill: '....o...o.o.oooo' },
      { i: 'snare', cells: ['....x.......x...'], lv: 0.3 }, { i: 'hat', cells: ['-.-.-.-.-.-.-.-.'], lv: 0.16 }],
  }),
});
export const SCORE_KEYS = Object.freeze(['thaw', 'highsun', 'ashfall', 'deepcold', 'stone', 'caverns', 'ember', /* v0.8 W4-SHIP */ 'reach', 'war']);
export const SEASON_KEYS = Object.freeze(['thaw', 'highsun', 'ashfall', 'deepcold']);
/** The theme of a viewed band: the surface and the soil follow the season. */
export const DEPTH_KEYS = Object.freeze({ surface: null, soil: null, stone: 'stone', caverns: 'caverns', ember: 'ember' });

// ---- the voices the score adds (rendered once by audio.js renderRecipe; pitched by playbackRate) ----
// base: Hz of the rendered note; secs: length; parts: [ratio, amplitude, decay per second]; att: attack s;
// vib: [rate Hz, depth, delay s]; drop: [pitch fall ratio, per second] (a struck metal bends down); noise: [amp, decay]
export const INSTRUMENTS = Object.freeze({
  // a reed-organ drone: steady, slow to speak (sustained: audio.js stops it at the note's end)
  drone: T({ base: 55, secs: 3.2, sus: true, att: 0.35, parts: [[1, 1, 0.25], [2, 0.5, 0.3], [3, 0.32, 0.4], [4, 0.14, 0.5], [6, 0.06, 0.8]], vib: [0.3, 0.002, 0] }),
  // glass chime: bright, quick, a long soft tail
  chime: T({ base: 523.25, secs: 2.6, att: 0.003, parts: [[1, 1, 1.4], [3.01, 0.32, 2.6], [5.03, 0.12, 4.2], [7.1, 0.05, 6]] }),
  // a water drop in a cave: a falling sine blip with a pitched ring
  drip: T({ base: 880, secs: 0.6, att: 0.001, parts: [[1, 1, 9], [2.02, 0.2, 14]], drop: [0.35, 30] }),
  // a struck bar of metal: inharmonic partials, a hammer's noise
  anvil: T({ base: 220, secs: 1.4, att: 0.001, parts: [[1, 0.7, 3], [2.76, 0.6, 4], [5.4, 0.45, 6], [8.93, 0.25, 9], [13.3, 0.12, 12]], noise: [0.4, 60] }),
});
// ---- v0.8 W4-SHIP (glue): a level band (js/data/levels.js id) whose theme differs from its kind's: the Reach ----
export const BAND_KEYS = Object.freeze({ reach: 'reach' });

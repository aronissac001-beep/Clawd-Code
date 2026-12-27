// The critters sheet (owner D; EMBERCROWN-WORLD.md 7.2 item 8, 6.5 rows wind sway, debris and critters; G19).
// Every frame is a small grid of palette colours drawn once here and packed into ONE sheet canvas, so
// js/engine/render/critters.js draws each critter, shadow and debris mote with a single drawImage from it: no
// arc, gradient, blur, filter or text call per frame. Original art, lit from the top left, 1 px ink outline on
// the bodies that need it to read against grass (docs/ART-STYLE.md).
//
// Pure (node tests and tools):
//   CF                 frame indexes by name (CF.BIRD_UP ...); CRIT_FRAMES the names in sheet order
//   critterLayout()    (built once) { frames: [{ name, w, h, ax, ay, px: Uint8Array (palette index + 1, 0 clear) }],
//                      rects: Int16Array(n * 6) [sx, sy, w, h, ax, ay] native px, sw, sh, cols: [hex] }
// Browser (or a canvas factory set with setCritterCanvasFactory):
//   critterSheet()     the sheet canvas (native px: 1 canvas px per art px; baked on first call, cached)
//   swayFrame(sp, dir) the baked sway frame of a plant sprite (6.5 wind sway): the top 45 % (the canopy or the
//                      crop's head) shifted 1 art px toward dir (+1 east, -1 west); same box as sp; cached per
//                      sprite canvas (a WeakMap, so a sprite dropped from the LRU drops its frame too)
//   idleFrame(sp, flip) the idle pose of an animal sprite (7.2 item 8 "graze, sniff"): the head end (the
//                      front 42 % of the box, above the legs) lowered 1 art px; cached the same way
//   wadeFrame(sp, n)   someone standing in water n art px deep: the picture n lower, what is under water left out and
//                      a pale line where the water meets them; same box as sp; cached the same way
//   critterMemory()    bytes held by the sheet and the derived frames
//   critterArtSamples(doc)  contact-sheet figures (every frame at 4x on night and on grass)
import { PAL, RAMP } from './palette.js';
import { readPixels } from '../sprites.js';

const P = PAL;
// palette of the sheet: one char per colour in the frame strings ('.' clear)
const KEY = {
  k: P.ink, n: P.night, s: P.slate1, m: P.slate2, M: P.mist, w: P.bone, F: P.frost,
  b: P.umber1, B: P.umber2, t: P.tan, y: P.sand, p: P.peach,
  r: P.ember1, o: P.orange, g: P.gold, f: P.flame,
  G: P.moss3, l: P.moss2, L: P.leaf, h: P.shallow, a: P.water, e: P.teal, v: P.violet, R: P.rose, q: P.plum0, Q: P.plum1, x: P.stone1,
};
const CHARS = Object.keys(KEY);
const COLS = CHARS.map((c) => KEY[c]);

/**
 * Frames: name, rows (equal length), anchor x, anchor y (native px from the top left), outline (1 px ink), alpha (1).
 * Birds and fliers anchor at their body; ground critters at their feet; the shadow at its middle.
 */
const DEFS = [
  // ---- day: a flock of small birds (3/4 view from above), shadow, a perching bird that pecks ---------------
  ['BIRD_UP', ['M.....M', '.MM.MM.', '..mMm..', '...m...'], 3, 2, false],
  ['BIRD_DOWN', ['.......', '..mMm..', '.MMMMM.', 'M..m..M'], 3, 1, false],
  ['BIRD_GLIDE', ['.......', '.MM.MM.', 'M.mMm.M', '...m...'], 3, 2, false],
  ['SHADOW', ['.kkkkk.', 'kkkkkkk', '.kkkkk.'], 3, 1, false, 0.26],
  ['PERCH', ['...BB..', '..BkBg.', '.BBBB..', 'BBBpB..', '.BBp...', '..g.g..'], 3, 5, true],
  ['PERCH_PECK', ['.......', '..BB...', '.BBBB..', 'BBBpBB.', '.BBpBkg', '..g.g..'], 3, 5, true],
  ['PERCH_FLY', ['B.....B', '.BB.BB.', '..BkBg.', '..BpB..', '...B...'], 3, 3, true],
  // butterflies: two wing colourings, wings open and closed
  ['FLY_A_OPEN', ['RR.RR', 'RgkgR', '.RkR.', '.R.R.'], 2, 2, false],
  ['FLY_A_SHUT', ['.....', '.RkR.', '..k..', '.....'], 2, 2, false],
  ['FLY_B_OPEN', ['gg.gg', 'gokog', '.gkg.', '.g.g.'], 2, 2, false],
  ['FLY_B_SHUT', ['.....', '.gkg.', '..k..', '.....'], 2, 2, false],
  // the heron: standing, and the strike (head down to the water)
  ['HERON', ['....MM....', '...MMkgg..', '....M.....', '....M.....', '...MM.....', '..MMMs....', '.MMMMs....', 'MMMMss....', '.MMMs.....', '..sMs.....', '...k......', '...k......', '..kk......'], 3, 12, true],
  ['HERON_STRIKE', ['..........', '..........', '..........', '..........', '...MM.....', '..MMMs....', '.MMMMsMM..', 'MMMMss..M.', '.MMMs....M', '..sMs....M', '...k.....k', '...k.....g', '..kk.....g'], 3, 12, true],
  // ---- night: fireflies (emissive), moths, bats --------------------------------------------------------------
  ['FIREFLY_ON', ['.g.', 'gfg', '.g.'], 1, 1, false],
  ['FIREFLY_DIM', ['...', '.o.', '...'], 1, 1, false],
  ['MOTH_OPEN', ['MyyM', '.yy.'], 2, 1, false],
  ['MOTH_SHUT', ['.MM.', '.yy.'], 2, 1, false],
  ['BAT_UP', ['q.....q', 'qq.k.qq', '..qkq..'], 3, 1, false],
  ['BAT_DOWN', ['...k...', '.qqkqq.', 'q.....q'], 3, 1, false],
  // ---- water and wet ground: a fish rise (3 rings), frogs ------------------------------------------------------
  ['RISE_0', ['.....', '.MwM.', '..h..'], 2, 1, false],
  ['RISE_1', ['..hhh..', '.h...h.', '..hhh..'], 3, 1, false],
  ['RISE_2', ['...h.h...', '.h.....h.', 'h.......h', '.h.....h.', '...h.h...'], 4, 2, false],
  ['FROG', ['.G.G.', 'GkGkG', 'lGGGl', '.l.l.'], 2, 3, true],
  ['FROG_HOP', ['.G.G.', 'GkGkG', '.GGG.', 'l...l', 'l...l'], 2, 4, true],
  // ---- underground: cave crickets, teal spores (emissive), dust motes, falling grit, ember sparks -------------
  ['CRICKET', ['b.....b', '.b.BB..', '..BBBBk', '.b.b.b.'], 3, 3, false],
  ['CRICKET_HOP', ['.b...b.', '..BBBBk', '.b...b.', 'b.....b'], 3, 3, false],
  ['SPORE_ON', ['.e.', 'eFe', '.e.'], 1, 1, false],
  ['SPORE_DIM', ['...', '.e.', '...'], 1, 1, false],
  ['MOTE', ['w'], 0, 0, false],
  ['GRIT', ['x', 'm'], 0, 0, false],
  ['SPARK_ON', ['f.', 'go'], 0, 0, false],
  ['SPARK_DIM', ['o.', '.r'], 0, 0, false],
  // ---- debris (6.5): leaves (Ashfall), petals (Thaw), flakes (blizzard), dust (drought), ash (ashfall) ----------
  ['LEAF_0', ['og.', '.ro'], 1, 1, false],
  ['LEAF_1', ['.o.', 'gr.', '.o.'], 1, 1, false],
  ['PETAL_0', ['R.', 'pR'], 1, 1, false],
  ['PETAL_1', ['pR', '..'], 1, 0, false],
  ['FLAKE_0', ['.F.', 'FwF', '.F.'], 1, 1, false],
  ['FLAKE_1', ['wF', 'Fw'], 1, 1, false],
  ['DUST_0', ['yt'], 1, 0, false],
  ['DUST_1', ['t.', '.y'], 1, 1, false],
  ['ASH_0', ['m', 'o'], 0, 0, false],
  ['ASH_1', ['Mm'], 0, 0, false],
];
export const CRIT_FRAMES = Object.freeze(DEFS.map((d) => d[0]));
/** Frame index by name. */
export const CF = Object.freeze(Object.fromEntries(CRIT_FRAMES.map((n, i) => [n, i])));

let LAYOUT = null;
/** The sheet layout (pure; built once): frames as palette grids and their packed rects. */
export function critterLayout() {
  if (LAYOUT) return LAYOUT;
  const frames = [];
  for (const [name, rows, ax, ay, outline, al = 1] of DEFS) {
    const h0 = rows.length, w0 = rows[0].length, o = outline ? 1 : 0, w = w0 + 2 * o, h = h0 + 2 * o;
    const px = new Uint8Array(w * h);
    for (let y = 0; y < h0; y++) {
      if (rows[y].length !== w0) throw new Error(`critter frame ${name}: row ${y} is ${rows[y].length} wide, not ${w0}`);
      for (let x = 0; x < w0; x++) { const ch = rows[y][x]; if (ch === '.') continue; const ci = CHARS.indexOf(ch); if (ci < 0) throw new Error(`critter frame ${name}: colour '${ch}'`); px[(y + o) * w + x + o] = ci + 1; }
    }
    if (outline) { // the ink outline around every opaque pixel (4-neighbours), drawn into the clear margin
      const ink = CHARS.indexOf('k') + 1, src = px.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (src[y * w + x]) continue;
        if ((x > 0 && src[y * w + x - 1]) || (x < w - 1 && src[y * w + x + 1]) || (y > 0 && src[(y - 1) * w + x]) || (y < h - 1 && src[(y + 1) * w + x])) px[y * w + x] = ink;
      }
    }
    frames.push({ name, w, h, ax: ax + o, ay: ay + o, px, al });
  }
  // shelf packing, 64 px wide, 1 px gutters (no bleed at any scale with smoothing off)
  const SW = 64, rects = new Int16Array(frames.length * 6);
  let x = 0, y = 0, rowH = 0;
  frames.forEach((f, i) => {
    if (x + f.w > SW) { x = 0; y += rowH + 1; rowH = 0; }
    rects.set([x, y, f.w, f.h, f.ax, f.ay], i * 6);
    x += f.w + 1; if (f.h > rowH) rowH = f.h;
  });
  LAYOUT = { frames, rects, sw: SW, sh: y + rowH, cols: COLS };
  return LAYOUT;
}

// ---- browser: the baked sheet and the derived frames -------------------------------------------------------
let makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** Tools: a canvas factory for environments without document (node-canvas, OffscreenCanvas). */
let custom = false;
export function setCritterCanvasFactory(fn) { makeCanvas = fn; custom = !!fn; }
const canDraw = () => custom || typeof document !== 'undefined';
let SHEET = null, bytes = 0;
/** The critter sheet canvas (native px), or null without a canvas. */
export function critterSheet() {
  if (SHEET) return SHEET;
  if (!canDraw()) return null;
  const L = critterLayout(), c = makeCanvas(L.sw, L.sh), g = c && c.getContext ? c.getContext('2d') : null;
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  L.frames.forEach((f, i) => {
    const sx = L.rects[i * 6], sy = L.rects[i * 6 + 1];
    g.globalAlpha = f.al;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const v = f.px[y * f.w + x];
      if (!v) continue;
      let e = x; while (e + 1 < f.w && f.px[y * f.w + e + 1] === v) e++;
      g.fillStyle = COLS[v - 1]; g.fillRect(sx + x, sy + y, e - x + 1, 1);
      x = e;
    }
  });
  SHEET = c; bytes += L.sw * L.sh * 4;
  return SHEET;
}

const SWAY = new WeakMap(), IDLE = new WeakMap(), WADE = new WeakMap();
const WATERLINE = '#bcd1d3';   // the foam of the water's edge (ground.js bakeFoam)
let derivedBytes = 0;
/** A copy of sprite sp with a rectangle of its canvas moved by (dx, dy) canvas px (the derived frames). */
function derive(sp, x0, y0, x1, y1, dx, dy) {
  const c0 = sp.c, cw = c0.width, ch = c0.height;
  const c = makeCanvas(cw, ch), g = c && c.getContext ? c.getContext('2d') : null;
  if (!g) return sp;
  g.imageSmoothingEnabled = false;
  g.drawImage(c0, 0, 0);
  g.clearRect(x0, y0, x1 - x0, y1 - y0);
  g.drawImage(c0, x0, y0, x1 - x0, y1 - y0, x0 + dx, y0 + dy, x1 - x0, y1 - y0);
  derivedBytes += cw * ch * 4;
  return { c, w: sp.w, h: sp.h, ax: sp.ax, ay: sp.ay, k: sp.k };
}
/** The sway frame of a plant sprite: its top 45 % moved 1 art px toward dir (cached per sprite canvas). */
export function swayFrame(sp, dir) {
  if (!sp || !sp.c || !canDraw()) return sp;
  let e = SWAY.get(sp.c);
  if (!e) { e = [null, null]; SWAY.set(sp.c, e); }
  const k = dir < 0 ? 0 : 1;
  if (!e[k]) {
    const px = Math.max(1, Math.round(sp.c.width / Math.max(1, sp.w / 2))); // canvas px per art px
    e[k] = derive(sp, 0, 0, sp.c.width, Math.max(1, Math.round(sp.c.height * 0.45)), dir < 0 ? -px : px, 0);
  }
  return e[k];
}
/** The idle (graze) pose of an animal sprite: the head end above the legs lowered 1 art px (cached). */
export function idleFrame(sp, flip) {
  if (!sp || !sp.c || !canDraw()) return sp;
  let e = IDLE.get(sp.c);
  if (!e) { e = [null, null]; IDLE.set(sp.c, e); }
  const k = flip ? 1 : 0;
  if (!e[k]) {
    const cw = sp.c.width, ch = sp.c.height, px = Math.max(1, Math.round(cw / Math.max(1, sp.w / 2)));
    const legs = Math.max(1, Math.round(ch * (sp.ay / Math.max(1, sp.h)) - 5 * px)); // rows above the legs
    const x0 = flip ? 0 : Math.floor(cw * 0.58), x1 = flip ? Math.ceil(cw * 0.42) : cw;
    e[k] = derive(sp, x0, 0, x1, legs, 0, px);
  }
  return e[k];
}
/** The feet of a sprite: the last canvas row with two solid pixels side by side (the shadow under them is a checker), and what it spans. */
function feetOf(c) {
  const w = c.width, d = readPixels(c, w, c.height), solid = (x, y) => d[(y * w + x) * 4 + 3] > 200;
  for (let y = c.height - 1; y >= 0; y--) for (let x = 0; x < w - 1; x++) if (solid(x, y) && solid(x + 1, y)) return y + 1;
  return c.height;
}
/** Someone in water n art px deep (cached per sprite canvas). */
export function wadeFrame(sp, n) {
  if (!sp || !sp.c || !canDraw()) return sp;
  let e = WADE.get(sp.c);
  if (!e) { e = []; WADE.set(sp.c, e); }
  if (!e[n]) {
    const c0 = sp.c, cw = c0.width, ch = c0.height, px = Math.max(1, Math.round(cw / Math.max(1, sp.w / 2))), foot = feetOf(c0), keep = Math.max(px, foot - n * px);
    const c = makeCanvas(cw, ch), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(c0, 0, 0, cw, keep, 0, n * px, cw, keep);
    // the line of the water: as wide as the body where it goes in, a pixel more on each side
    const d = readPixels(c, cw, ch), y = Math.min(ch, keep + n * px) - 1;
    let a = cw, b = -1;
    for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3] > 200) { if (x < a) a = x; b = x; }
    if (b >= a) { g.fillStyle = WATERLINE; g.fillRect(a - px, y + 1 - px, b - a + 1 + 2 * px, px); }
    derivedBytes += cw * ch * 4;
    e[n] = { ...sp, c, k: sp.k && `${sp.k}:w${n}`, flash: undefined, rim: null };
  }
  return e[n];
}
/** Bytes held by the sheet and the derived sway, idle and wading frames. */
export const critterMemory = () => bytes + derivedBytes;

/** Contact-sheet figures: every frame at 4x on night and on grass. */
export function critterArtSamples(doc = document) {
  const L = critterLayout(), sheet = critterSheet(), figures = [], keys = [];
  if (!sheet) return { figures, keys };
  const S = 4;
  for (const [bg, name] of [[P.night, 'night'], [RAMP.grass[2], 'grass']]) {
    const c = doc.createElement('canvas');
    c.width = L.sw * S; c.height = L.sh * S;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(sheet, 0, 0, L.sw, L.sh, 0, 0, c.width, c.height);
    c.style.width = `${L.sw * 2}px`; c.style.imageRendering = 'pixelated';
    const f = doc.createElement('figure');
    f.appendChild(c);
    const cap = doc.createElement('figcaption'); cap.innerHTML = `<b>critters.sheet.${name}</b> ${L.frames.length} frames, ${L.sw} x ${L.sh} px`;
    f.appendChild(cap); figures.push(f); keys.push(`critters.sheet.${name}`);
  }
  return { figures, keys };
}

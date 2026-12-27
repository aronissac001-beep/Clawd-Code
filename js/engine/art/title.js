// The title picture (owner D; docs/ART-STYLE.md; the live title, W7.5): a hill at dusk, cut open like a doll's house.
// On top a small house with lit windows and a smoking chimney, a gate in the flank, behind it the hall with its hearth
// and a few people, below it a miner at the ore and the stores; under all of it dark rock, where the menu stands. The
// sky shows the season, the weather and the time of day of the hold last played, and the gate, the hall's walls, the
// roof and the lamps are made of what that hold's age can make. Drawn in code as pixel art, 1 art px = 2 pt like the
// frames of the screen (larger screens: a whole multiple), smoothing off, every pixel opaque or clear. The colours are
// KPAL and KIN (kindled.js, palette.js) and their shades by the hour and the light of the fires.
//
// Layers, baked once per size and scene into native canvases:
//   sky (flat bands; stars, sun or moon) | aurora (4 frames: clear Deepcold or cold-snap nights) | clouds (3 shapes,
//   drifting) | far ridge | near ridge (they pan by 3 and 1 whole px over a slow 48 s sway) | snow, rain or ash |
//   fog | the hill with its rooms (never moves) | what lives in it (4 frames: fire, breath, the miner's swing) | smoke.
// A frame is about 20 drawImage calls: well under the 2 ms budget (12.9 W7.5). Browser only (nothing runs at import).
//   mountTitleArt(host, scene)   fill `host` (the title's .ec-title-bg) with the canvas and keep it live at 10 fps
//                         (not under Reduce motion, the OS setting or the game's, nor Battery saver: then the
//                         scene is drawn once at t = 0 and never moves). Returns { canvas, setSeason(s),
//                         setScene(scene), drawAt(t) -> ms, stats() -> { frames, p95, max, bake }, destroy() }.
//   paintTitle(p, w, h, frame, scene)   paint the whole scene at t = 0 through a Px painter of w x h native px
//                         (contact sheet); frame (0..3) picks the living parts' frame.
//   drawWordmark(scale)   a canvas with the game's name in cut gold letters and "THE HOLD" under it (the title's head)
//   titleSceneOfCard(card)   the scene of a hold card (slots.cardOf): { season, hour, weather, era }.
// scene: { season, hour, weather, era }. season 0 Thaw, 1 Highsun, 2 Ashfall, 3 Deepcold (time.js SEASON_NAMES);
// hour 0-23 (dawn 5-7, day 8-16, dusk 17-20, night 21-4); weather a weather.js kind ('clear', 'rain', 'snow',
// 'storm', 'blizzard', 'fog', 'coldsnap', 'drought', 'heatwave', 'ashfall'); era 1-5 (js/game/colony/era.js). Any of
// them null or absent: the first-run defaults (Highsun's green, dusk, a clear sky, the age of the crown).

import { KIN as G0, rgbOf } from './palette.js';
import { KPAL as K, KIN as M0 } from './kindled.js';
import { colonistSprite } from './people.js';

/** A small integer hash (render only; stable across frames so the scene never shimmers). */
const hash = (x, y = 0) => { let n = (x * 374761393 + y * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** 1-D value noise (0..1) on a lattice of s px. */
const vnoise = (x, s, k) => { const g = Math.floor(x / s), f = x / s - g, u = f * f * (3 - 2 * f), a = hash(g, k); return a + (hash(g + 1, k) - a) * u; };
const vnoise2 = (x, y, s, k) => { const gy = Math.floor(y / s), f = y / s - gy, u = f * f * (3 - 2 * f), a = vnoise(x, s, k + gy * 7); return a + (vnoise(x, s, k + (gy + 1) * 7) - a) * u; };
const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- the scene: season, time of day, weather, age -------------------------------------------------------------
/** What a season changes on the hill: grass [shade, body, light], crowns [gap, shade, body, light], snow, specks. */
const LOOKS = Object.freeze([
  Object.freeze({ grass: G0.grass, leaf: G0.leafSpring, snow: 0, peak: 0.5, speck: K.peach }),    // Thaw: blossom in the grass
  Object.freeze({ grass: G0.grass, leaf: G0.leaf, snow: 0, peak: 0.3, speck: null }),             // Highsun
  Object.freeze({ grass: G0.moss, leaf: G0.leafAutumn, snow: 0, peak: 0.45, speck: K.orange }),   // Ashfall: leaves on the ground
  Object.freeze({ grass: Object.freeze([K.slate3, K.mist, K.frost, K.bone]), leaf: null, snow: 1, peak: 1, speck: null }),   // Deepcold
]);
/** The look of a season index (anything else: Highsun's green). */
export const titleLook = (season) => (Number.isInteger(season) && season >= 0 && season < 4 ? LOOKS[season] : LOOKS[1]);

export const TITLE_PHASES = Object.freeze(['dawn', 'day', 'dusk', 'night']);
/** The phase of an hour (anything not 0-23: dusk, the first-run scene). */
export const phaseOfHour = (h) => (!Number.isInteger(h) || h < 0 || h > 23 ? 'dusk' : h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'dusk' : 'night');
const OVERCAST = new Set(['rain', 'storm', 'snow', 'blizzard', 'fog', 'ashfall']);
const KINDS = new Set(['clear', 'rain', 'snow', 'coldsnap', 'drought', 'storm', 'blizzard', 'fog', 'heatwave', 'ashfall']);

/** The scene of a hold card ({ day, hour, sky, era } from slots.cardOf; null: the first-run scene). */
export function titleSceneOfCard(c) {
  if (!c) return { season: null, hour: null, weather: null, era: null };
  return { season: Math.floor((c.day || 0) / 10) % 4, hour: Number.isInteger(c.hour) ? c.hour : null, weather: typeof c.sky === 'string' ? c.sky : null, era: c.era >= 1 && c.era <= 5 ? c.era : null };
}

/** Normalise a scene into the knobs the painters read. */
export function titleScene(o = {}) {
  const season = o && Number.isInteger(o.season) && o.season >= 0 && o.season < 4 ? o.season : null;
  const hour = o && Number.isInteger(o.hour) && o.hour >= 0 && o.hour < 24 ? o.hour : null;
  const weather = o && KINDS.has(o.weather) ? o.weather : null;
  const era = o && Number.isInteger(o.era) && o.era >= 1 && o.era <= 5 ? o.era : 3;
  const phase = phaseOfHour(hour), look = titleLook(season), wk = weather || '';
  let precip = null, heavy = false;
  if (wk === 'snow' || wk === 'blizzard') { precip = 'snow'; heavy = wk === 'blizzard'; }
  else if (wk === 'rain' || wk === 'storm') { precip = 'rain'; heavy = wk === 'storm'; }
  else if (wk === 'ashfall') precip = 'ash';
  else if (!weather && season === 3) precip = 'snow-light';   // the season's own sky
  else if (!weather && season === 2) precip = 'ash-light';
  const overcast = OVERCAST.has(wk);
  return Object.freeze({
    season, hour, weather, era, phase, look, precip, heavy, overcast, fog: wk === 'fog', storm: wk === 'storm' || wk === 'blizzard', ash: wk === 'ashfall',
    aurora: phase === 'night' && !overcast && (season === 3 || wk === 'coldsnap'),
    key: `${season}|${phase}|${wk}|${era}`,
  });
}

// ---- colours ---------------------------------------------------------------------------------------------------
const hex = (r, g, b) => '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
const mix = (a, b, k) => { const p = rgbOf(a), q = rgbOf(b); return hex(Math.round(p[0] + (q[0] - p[0]) * k), Math.round(p[1] + (q[1] - p[1]) * k), Math.round(p[2] + (q[2] - p[2]) * k)); };
/** Sky stops top to horizon, far and near ridges [body, lit edge], clouds [shade, body, lit], and what the hour lays over the hill: [colour, strength]. */
function colours(sc) {
  const ph = sc.phase, dark = ph === 'night' || ph === 'dusk';
  if (sc.ash) return { sky: [K.umber0, K.umber1, K.umber2, K.stone1], far: [K.umber1, K.stone0], near: [K.umber0, K.umber1], cloud: [K.umber0, K.umber1, K.stone0], veil: [K.umber0, 0.4], smoke: K.stone0 };
  if (sc.overcast) {
    return dark || ph === 'dawn'
      ? { sky: [K.ink, K.night, K.slate0, K.slate1], far: [K.slate0, K.slate1], near: [K.night, K.slate0], cloud: [K.night, K.slate0, K.slate1], veil: [K.ink, ph === 'night' ? 0.56 : 0.42], smoke: K.slate1 }
      : { sky: [K.slate0, K.slate1, K.slate2, K.slate3], far: [K.slate2, K.slate3], near: [K.slate1, K.slate2], cloud: [K.slate1, K.slate2, K.slate3], veil: [K.slate0, 0.22], smoke: K.slate3 };
  }
  if (ph === 'dawn') return { sky: [K.plum0, K.plum1, K.rose, K.peach], far: [K.rose, K.peach], near: [K.plum1, K.rose], cloud: [K.plum1, K.rose, K.peach], veil: [K.plum0, 0.26], smoke: K.peach };
  if (ph === 'day') return { sky: [K.deep, K.water, K.shallow, K.frost], far: [K.shallow, K.frost], near: [mix(K.water, K.moss1, 0.5), mix(K.shallow, K.moss2, 0.5)], cloud: [K.slate3, K.mist, K.bone], veil: [K.ink, 0], smoke: K.mist };
  if (ph === 'night') return { sky: [K.ink, K.ink, K.night, K.slate0], far: [K.slate0, K.slate1], near: [K.night, K.slate0], cloud: [K.night, K.slate0, K.slate1], veil: [K.ink, 0.6], smoke: K.slate1 };
  return { sky: [K.night, K.plum0, K.plum1, K.rose, K.orange], far: [mix(K.plum1, K.rose, 0.4), K.rose], near: [K.plum0, K.plum1], cloud: [K.plum1, K.rose, mix(K.rose, K.orange, 0.5)], veil: [K.night, 0.36], smoke: mix(K.plum1, K.slate2, 0.4) };
}
/** What an age builds with: wall [joint, shade, body, light] and its courses, posts, roof, gate, trim, the light and its frame. */
const AGES = Object.freeze([null,
  { wall: M0.walnut, course: 'plank', post: M0.wood, roof: [K.umber1, K.tan, K.sand], house: M0.wood, gate: M0.wood, trim: M0.wood[3], lamp: 'torch' },
  { wall: M0.stone, course: 'block', post: M0.iron, roof: [K.night, K.slate1, K.slate2], house: M0.stone, gate: M0.iron, trim: M0.ember[2], lamp: 'torch' },
  { wall: ['#494761', '#645b61', '#7c7378', '#928888'], course: 'block', post: M0.slate, roof: [K.deep, M0.blue[1], M0.blue[2]], house: M0.limestone, gate: M0.slate, trim: M0.brass[2], lamp: 'candle' },
  { wall: ['#4f2020', mix(M0.clay[0], M0.clay[1], 0.4), M0.clay[1], mix(M0.clay[1], M0.clay[2], 0.6)], course: 'brick', post: M0.copper, roof: [M0.copper[0], M0.copper[1], M0.copper[2]], house: M0.clay, gate: M0.brass, trim: M0.brass[2], lamp: 'gas' },
  { wall: ['#132624', '#24423f', '#315451', '#416662'], course: 'panel', post: M0.steel, roof: ['#132624', '#24423f', '#416662'], house: M0.limestone, gate: M0.steel, trim: '#749f99', lamp: 'bulb' },
]);

// ---- the painter's sheet: opaque or clear pixels in memory, laid on a canvas at the end ------------------------
const NUM = new Map();
const num = (c) => { let v = NUM.get(c); if (v === undefined) { const [r, g, b] = rgbOf(c); v = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0; NUM.set(c, v); } return v; };
class Sheet {
  constructor(w, h, ox = 0, oy = 0) { this.w = w; this.h = h; this.ox = ox; this.oy = oy; this.d = new Uint32Array(w * h); this.tint = null; }
  c(col) { return num(this.tint ? this.tint(col) : col); }
  px(x, y, col) { x += this.ox; y += this.oy; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = this.c(col); }
  rect(x, y, w, h, col) {
    const v = this.c(col), x0 = Math.max(0, x + this.ox), x1 = Math.min(this.w, x + w + this.ox), y0 = Math.max(0, y + this.oy), y1 = Math.min(this.h, y + h + this.oy);
    for (let j = y0; j < y1; j++) this.d.fill(v, j * this.w + x0, Math.max(j * this.w + x0, j * this.w + x1));
  }
  hl(x, y, w, col) { this.rect(x, y, w, 1, col); }
  vl(x, y, h, col) { this.rect(x, y, 1, h, col); }
  ellipse(cx, cy, rx, ry, col) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      const v = (y + 0.5 - cy) / ry;
      if (v * v > 1) continue;
      const hw = rx * Math.sqrt(1 - v * v), x0 = Math.round(cx - hw), x1 = Math.round(cx + hw);
      if (x1 > x0) this.rect(x0, y, x1 - x0, 1, col);
    }
  }
  /** Rows of letters, each a colour of `map` ('.' leaves the pixel). */
  pic(x, y, rows, map) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const col = map[rows[j][i]]; if (col) this.px(x + i, y + j, col); } }
  toCanvas() {
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    const g = c.getContext('2d'), img = g.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.d);
    g.putImageData(img, 0, 0);
    return c;
  }
}

// ---- the lie of the land ----------------------------------------------------------------------------------------
/** The fixed points at w x h: cx the middle of the hall, gy its floor (the foot of the hill), low the floor below. */
function geo(w, h) {
  const wide = w > h * 1.3;
  const cx = wide ? Math.round(Math.min(w * 0.27, 150)) : Math.round(w / 2), gy = Math.round(h * (wide ? 0.655 : 0.385));
  return { w, h, wide, cx, gy, low: gy + 36, hall: [cx - 44, gy - 27, cx + 46, gy], mine: [cx - 60, gy + 14, cx + 3, gy + 36], store: [cx + 13, gy + 14, cx + 54, gy + 36], shaft: [cx + 4, gy + 3, cx + 12, gy + 36], gate: [cx - 53, gy - 17, cx - 44, gy] };
}
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Height of the hill over the foot at u px from the middle; flat under the house (u 24..46), a cliff at the gate. */
function hillAt(u) {
  if (u < -53) return Math.round((vnoise(u + 900, 19, 5) - 0.6) * 6 * clamp((-u - 66) / 12, 0, 1));
  const x = u > 24 && u < 47 ? 24 : u >= 47 ? u - 23 : u;
  let y = u < -46 ? 38 * ease((u + 54) / 8) : 38 + 16 * Math.sin((Math.PI * clamp((x + 46) / 104, 0, 1)));
  if (u >= 47) y = (38 + 16 * Math.sin(Math.PI * (70 / 104))) * (1 - ease((u - 47) / 62)) + 7 * vnoise(u + 40, 31, 9) * ease((u - 70) / 30);
  if (!(u > 22 && u < 49)) y += Math.round((hash(Math.floor(u / 3), 7) - 0.5) * 2);
  return Math.round(y);
}

// ---- painters ---------------------------------------------------------------------------------------------------
/** Star k of a night sky; null where the name stands, so that no star reads as a letter's mark. */
function star(G, k) {
  const x = Math.floor(hash(k, 81) * G.w), y = Math.floor(hash(k, 83) * G.gy * 0.72);
  return y < (G.wide ? 38 : 56) && (G.wide ? x < 146 : Math.abs(x - G.w / 2) < 86) ? null : [x, y];
}
function paintSky(p, G, sc, C) {
  const { w, h, gy, cx } = G, end = gy - 2, stops = C.sky, n = stops.length - 1, band = 4;
  for (let y = 0; y < h; y += band) {
    const u = clamp((y + band / 2) / end, 0, 0.999) * n, i = Math.floor(u);
    p.rect(0, y, w, band, mix(stops[i], stops[i + 1], ease(u - i)));
  }
  if (sc.phase === 'night' && !sc.overcast) {
    for (let k = 0; k < Math.round((w * gy) / 190); k++) { const r = hash(k, 85), at = star(G, k); if (at) p.px(at[0], at[1], r < 0.15 ? K.bone : r < 0.5 ? K.slate3 : K.slate1); }
    const mx = cx + 66, my = Math.max(12, gy - 78);   // the moon, a thin crescent
    p.ellipse(mx, my, 6, 6, K.bone); p.ellipse(mx - 2.6, my - 1.6, 5.2, 5.2, mix(stops[0], stops[2], 0.5));
  } else if (!sc.overcast && (sc.phase === 'dusk' || sc.phase === 'dawn')) {
    const sx = cx - 62, sy = gy - 30, lit = sc.phase === 'dusk' ? [K.orange, K.gold, K.flame] : [K.peach, K.sand, K.flame];   // a low sun behind the ridges
    for (let r = 3; r > 0; r--) { const at = clamp(sy / end, 0, 0.999) * n, i = Math.floor(at); p.ellipse(sx, sy, 9 + r * 7, 8 + r * 6, mix(mix(stops[i], stops[i + 1], ease(at - i)), lit[0], 0.34 - r * 0.08)); }
    p.ellipse(sx, sy, 8, 8, lit[1]); p.ellipse(sx - 0.5, sy - 0.5, 6, 6, lit[2]);
  }
}

/** The aurora curtain, frame f of 4: two quiet bands of teal and leaf green. */
function paintAurora(p, G, f, C) {
  const { w, gy } = G, sky = mix(C.sky[0], C.sky[2], 0.4);
  for (let x = 0; x < w; x++) {
    const ph = (f * TAU) / 4, top = Math.round(gy * 0.14 + Math.sin(x * 0.045 + ph) * gy * 0.045 + Math.sin(x * 0.13 - ph) * 2);
    const len = Math.round(gy * 0.2 + Math.sin(x * 0.09 + ph * 2) * gy * 0.05);
    for (let t = 0; t < len; t += 2) { const u = t / len; p.rect(x, top + t, 1, 2, mix(sky, u < 0.12 ? K.violet : u < 0.5 ? K.teal : K.leaf, 0.42 * (1 - Math.floor(u * 6) / 6))); }
  }
}

/** Cloud shape k (0-2) at (x, y): shade below, body, a lit crown to the top left. */
const CLOUDS = [[26, 7, [[7, 5, 6, 2.4], [15, 3.8, 7, 3.4], [21, 5.4, 4.4, 1.9]]], [40, 9, [[9, 6.6, 8, 2.8], [20, 4.6, 10, 4.4], [31, 6.4, 8, 2.8]]], [54, 11, [[11, 7.6, 10, 3], [24, 5.2, 12, 5], [38, 6.6, 11, 4.2], [47, 8.4, 6, 2]]]];
function paintCloud(p, x, y, k, cc) {
  const blobs = CLOUDS[k][2];
  for (const [bx, by, rx, ry] of blobs) p.ellipse(x + bx + 1, y + by + 1, rx, ry, cc[0]);
  for (const [bx, by, rx, ry] of blobs) p.ellipse(x + bx, y + by, rx, ry, cc[1]);
  for (const [bx, by, rx, ry] of blobs) if (ry > 3) p.ellipse(x + bx - 1, y + by - 1, rx - 2.4, Math.max(0.8, ry - 1.6), cc[2]);
}
/** The clouds of a scene: [shape, y, x0 (0..1), speed px/s]. Few of them keep to the low sky, clear of the name. */
function cloudList(G, sc) {
  const n = sc.storm ? 7 : sc.overcast ? 6 : sc.fog ? 2 : sc.phase === 'night' ? 1 : 3, out = [];
  for (let i = 0; i < n; i++) out.push([(i + 1) % 3, Math.round(G.gy * (n > 3 ? 0.1 + 0.5 * hash(i, 61) : 0.36 + 0.26 * hash(i, 61))), hash(i, 65), (sc.storm ? 4 : 1.4) / (0.6 + 1.2 * hash(i, 63))]);
  return out;
}
const cloudX = (c, w, t) => { const cw = CLOUDS[c[0]][0] + 2; return mod(Math.floor(c[2] * (w + cw) + t * c[3]), w + cw) - cw; };

const P0 = 6;   // the ridges are painted this much wider on each side, for their sway
/** The far mountains (k 0) or the wooded hills before them (k 1). */
function paintRidge(p, G, k, sc, C) {
  const { w, h, gy } = G, [body, edge] = k ? C.near : C.far, white = mix(edge, K.bone, sc.phase === 'night' ? 0.18 : 0.5);
  for (let x = -P0; x < w + P0; x++) {
    let top;
    if (k) top = Math.round(gy - 6 - 16 * vnoise(x + 300, 41, 91) - 3 * vnoise(x, 11, 95) - Math.abs(((x + 600) % 5) - 2) * -0.9 - (hash(Math.floor((x + 600) / 5), 3) * 3));
    else { const a = Math.abs((mod(x + 24, 74)) - 37) / 37, b = Math.abs(mod(x + 70, 58) - 29) / 29; top = Math.round(gy - 14 - Math.max(34 * (1 - a), 27 * (1 - b)) - 2 * hash(x >> 1, 93)); }
    p.rect(x, top, 1, h, body);
    if (k) { p.px(x, top, edge); continue; }
    const snow = Math.round((gy - 14 - top) * 0.36 * sc.look.peak * 1.6 - 5 + 2 * hash(x >> 1, 97));
    p.px(x, top, edge);
    if (!sc.ash && snow > 0) p.rect(x, top, 1, snow, white);
  }
}

const TREE_INK = K.ink;
/** A pine: s half width at the foot, three tiers, its right side in shade. */
function pine(p, x, y, s, snow) {
  const R = G0.conifer, th = s + 1, H = th * 3 - 2;
  const half = (j) => { const t = Math.min(2, Math.floor(j / th)), f = (j - t * th) / th; return Math.round(0.6 + t * s * 0.2 + f * s * (0.55 + t * 0.12)); };
  for (let j = -1; j <= H; j++) { const a = half(clamp(j, 0, H - 1)); p.hl(x - a - 1, y - 2 - H + j, a * 2 + 3, TREE_INK); }
  p.rect(x - 1, y - 2, 3, 2, TREE_INK); p.rect(x, y - 2, 1, 2, K.umber2);
  for (let j = 0; j < H; j++) {
    const a = half(j), t = Math.floor(j / th), f = j - t * th, yy = y - 2 - H + j;
    p.hl(x - a, yy, a * 2 + 1, R[1]);
    p.hl(x - a, yy, Math.max(1, a), R[2]);
    if (a > 1) p.px(x - a, yy, R[3]);
    if (f === 0 && t > 0) p.hl(x - a + 1, yy, a * 2, R[0]);
    if (snow && f < 3 && t < 3) p.hl(x - a, yy, a + (f === 0 ? 1 : 0), f < 2 ? K.bone : K.mist);
  }
}
/** A round tree in the season's leaf; bare and white in Deepcold. */
function roundTree(p, x, y, r, sc) {
  const L = sc.look.leaf;
  p.rect(x - 1, y - r, 4, r, TREE_INK); p.rect(x, y - r, 2, r, K.umber2); p.vl(x, y - r, r, K.umber3);
  if (!L) {   // bare twigs with snow on them
    for (const [dx, dy] of [[-5, -4], [-3, -7], [1, -9], [5, -7], [6, -3]]) for (let k = 0; k <= 6; k++) { const X = x + Math.round((dx * k) / 6), Y = y - r + 1 + Math.round((dy * k) / 6); p.px(X, Y, K.umber1); p.px(X, Y - 1, K.mist); }
    return;
  }
  const cy = y - r - Math.round(r * 0.7), B = [[0, 0, r], [-r * 0.7, r * 0.35, r * 0.62], [r * 0.75, r * 0.4, r * 0.6]];
  for (const [dx, dy, q] of B) p.ellipse(x + 1 + dx, cy + dy, q + 1.2, q * 0.86 + 1.2, TREE_INK);
  for (const [dx, dy, q] of B) p.ellipse(x + 1 + dx, cy + dy, q, q * 0.86, L[1]);
  for (const [dx, dy, q] of B) p.ellipse(x + 0.4 + dx, cy + dy - 0.8, q * 0.84, q * 0.66, L[2]);
  for (const [dx, dy, q] of B) p.ellipse(x - 0.6 + dx - q * 0.2, cy + dy - q * 0.34, q * 0.42, q * 0.28, L[3]);
}

/** The hill, the ground and the rock under it: everything solid, before the rooms are cut out. */
function paintEarth(p, G, sc) {
  const { w, h, cx, gy } = G, look = sc.look, g = look.grass, d = G0.dirt, R = G0.rock.granite, U = G0.rock.unknown;
  // three quiet shades of rock, each darker with depth in twelve steps
  const rock = [mix(R.top[0], R.top[1], 0.7), R.top[1], mix(R.top[2], R.rim, 0.05)].map((c) => Array.from({ length: 13 }, (_, i) => mix(c, U.top[0], i / 12)));
  for (let x = 0; x < w; x++) {
    const top = gy - hillAt(x - cx), soil = 9 + Math.round(3 * vnoise(x, 13, 21)) - (x > cx - 54 && x < cx - 40 ? 4 : 0);
    for (let y = top; y < h; y++) {
      const dep = y - top;
      let c;
      if (dep < 3 + (hash(x >> 1, 15) < 0.4 ? 1 : 0)) c = dep === 0 ? g[3] : dep === 1 ? g[2] : g[1];
      else if (dep < soil) c = dep < 5 ? d[0] : hash(x >> 1, y >> 1) < 0.07 ? d[3] : dep > soil - 3 ? d[0] : d[1];
      else {
        const n = vnoise2(x, y, 14, 40) * 0.7 + vnoise2(x, y, 5, 60) * 0.3, down = clamp((y - gy) / (h - gy), 0, 1);
        c = dep === soil ? K.ink : rock[n < 0.4 ? 0 : n < 0.62 ? 1 : 2][Math.round((0.1 + 0.8 * down) * 12)];
      }
      p.px(x, y, c);
    }
  }
  if (look.speck) for (let x = 0; x < w; x++) if (hash(x, 41) < 0.09) p.px(x, gy - hillAt(x - cx) + 1, look.speck);
}

/** What grows on it, and the house on top. */
function paintTop(p, G, sc) {
  const { cx, gy, w } = G, at = (u) => gy - hillAt(u) + 1, snow = sc.look.snow;
  const pines = [[-92, 8], [-80, 6], [72, 7], [84, 9], [97, 7]];
  for (let u = 116; u < w - cx + 10; u += 11 + Math.floor(hash(u, 2) * 12)) pines.push([u, 6 + Math.floor(hash(u, 6) * 4)]);
  for (let u = -110; u > -cx - 10; u -= 11 + Math.floor(hash(u, 2) * 12)) pines.push([u, 6 + Math.floor(hash(u, 6) * 4)]);
  for (const [u, s] of pines) pine(p, cx + u, at(u), s, snow);
  roundTree(p, cx - 24, at(-24), 7, sc);
  pine(p, cx + 58, at(58), 5, snow);
  house(p, cx + 26, at(30) - 1, sc);
}

/** The house on the hill: 19 px wide, its foot at y. */
function house(p, x, y, sc) {
  const A = AGES[sc.era], W = A.house, ink = K.ink, wd = 19, hh = 12;
  p.rect(x - 1, y - hh - 1, wd + 2, hh + 1, ink);
  p.rect(x, y - hh, wd, hh, W[1]);
  p.rect(x, y - hh, 5, hh, W[2]); p.vl(x, y - hh, hh, W[3]);
  if (sc.era === 1) for (let j = 2; j < hh; j += 3) p.hl(x, y - hh + j, wd, W[0]);
  else for (let j = 2; j < hh; j += 3) for (let i = (j % 2) * 3; i < wd; i += 6) p.hl(x + i, y - hh + j, 3, W[j % 2 ? 2 : 0]);
  // the roof: a gable, lit from the left
  const [r0, r1, r2] = A.roof;
  for (let j = 0; j < 9; j++) { const a = 2 + j; p.hl(x + 9 - a, y - hh - 9 + j, a * 2 + 1, ink); }
  for (let j = 1; j < 9; j++) { const a = 1 + j; p.hl(x + 9 - a, y - hh - 9 + j, a * 2 + 1, j % 3 === 2 ? r0 : r1); p.hl(x + 9 - a, y - hh - 9 + j, a, j % 3 === 2 ? r1 : r2); }
  p.hl(x - 2, y - hh, wd + 4, ink);
  if (sc.look.snow) for (let j = 1; j < 7; j++) p.hl(x + 9 - 1 - j, y - hh - 9 + j, j + 1, K.bone);
  // door and two windows (their light is drawn with what lives)
  p.rect(x + 7, y - 8, 5, 8, ink); p.rect(x + 8, y - 7, 3, 7, M0.walnut[1]); p.vl(x + 8, y - 7, 7, M0.walnut[2]); p.px(x + 10, y - 4, A.trim);
  for (const wx of [2, 14]) p.rect(x + wx - 1, y - 9, 5, 6, ink);
  // the mast: a pennant, a stack or a lamp
  if (sc.era === 4) { p.rect(x + 15, y - hh - 11, 4, 9, ink); p.rect(x + 16, y - hh - 10, 2, 8, M0.brass[1]); p.vl(x + 16, y - hh - 10, 8, M0.brass[3]); }
  else { p.vl(x + 9, y - hh - 17, 9, ink); p.pic(x + 10, y - hh - 17, ['kkkkkk.', 'abbbbak', 'abbbak.', 'aaaak..', 'kkkk...'], { k: ink, a: sc.era === 3 ? M0.blue[1] : sc.era === 5 ? '#416662' : M0.cloth[1], b: sc.era === 3 ? M0.blue[2] : sc.era === 5 ? '#749f99' : M0.cloth[2] }); }
}

/** Cut a room into the rock: a lit rim, the dark line, then the room itself. */
function cut(p, [x0, y0, x1, y1], rim) {
  p.rect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4, rim);
  p.rect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2, K.ink);
}
/** A back wall in an age's courses. */
function wall(p, [x0, y0, x1, y1], A) {
  const W = A.wall;
  p.rect(x0, y0, x1 - x0, y1 - y0, W[2]);
  if (A.course === 'plank') for (let x = x0; x < x1; x += 6) { p.vl(x, y0, y1 - y0, W[0]); p.vl(x + 1, y0, y1 - y0, W[3]); if (hash(x, 5) < 0.5) p.vl(x + 3, y0 + 4, 9, W[1]); }
  else if (A.course === 'panel') for (let x = x0; x < x1; x += 15) { p.vl(x, y0, y1 - y0, W[0]); p.vl(x + 1, y0, y1 - y0, W[3]); p.hl(x, y0 + 13, 15, W[0]); p.hl(x + 1, y0 + 14, 14, W[3]); p.px(x + 3, y0 + 3, W[3]); p.px(x + 12, y0 + 3, W[3]); }
  else {
    const H = A.course === 'brick' ? 4 : 6, B = A.course === 'brick' ? 9 : 13;
    for (let y = y0, r = 0; y < y1; y += H, r++) {
      p.hl(x0, y, x1 - x0, W[1]);
      for (let x = x0 + (r % 2 ? B >> 1 : 0); x < x1; x += B) { p.rect(x, y, 1, Math.min(H, y1 - y), W[1]); if (hash(x, y) < 0.3) p.rect(x + 1, y + 1, Math.min(B - 1, x1 - x - 1), Math.min(H - 1, y1 - y - 1), hash(y, x) < 0.5 ? W[3] : W[1]); }
    }
  }
}
function floor(p, x0, x1, y, stone) {
  const F = stone ? G0.slab : G0.plank;
  p.hl(x0, y, x1 - x0, F[4]); p.rect(x0, y + 1, x1 - x0, 1, F[2]); p.hl(x0, y + 2, x1 - x0, F[1]);
  for (let x = x0 + 8; x < x1; x += 17) p.rect(x, y, 1, 3, F[0]);
}

/** The rooms and all that stands still in them. */
function paintRooms(p, G, sc) {
  const { cx, gy, low } = G, A = AGES[sc.era], rim = mix(G0.rock.granite.rim, G0.rock.granite.top[1], 0.45), ink = K.ink;
  const [hx0, hy0, hx1] = G.hall;
  // the dark lines first, so that the rooms run into one another
  for (const r of [G.hall, G.gate, G.shaft, G.mine, G.store]) p.rect(r[0] - 2, r[1] - 2, r[2] - r[0] + 4, r[3] - r[1] + 6, rim);
  for (const r of [G.hall, G.gate, G.shaft, G.mine, G.store]) p.rect(r[0] - 1, r[1] - 1, r[2] - r[0] + 2, r[3] - r[1] + 4, ink);
  // the hall: posts and a beam, the hearth with its flue, a table, a banner, a shelf
  wall(p, G.hall, A);
  for (const u of [-36, 4, 34]) { p.rect(cx + u - 1, hy0, 4, 27, ink); p.rect(cx + u, hy0, 2, 27, A.post[1]); p.vl(cx + u, hy0, 27, A.post[2]); }
  p.rect(hx0, hy0, hx1 - hx0, 2, A.post[2]); p.hl(hx0, hy0, hx1 - hx0, A.post[3]); p.hl(hx0, hy0 + 2, hx1 - hx0, ink);
  if (sc.era >= 3) p.hl(hx0, hy0 + 3, hx1 - hx0, A.trim);
  hearth(p, cx - 7, gy, A);
  banner(p, cx - 26, hy0 + 5, sc.era);
  shelf(p, cx + 37, gy);
  floor(p, G.gate[0], hx1, gy, false);
  // the gate: posts, a lintel, the age's trim; the door stands open
  const [x0, y0, x1] = G.gate, D = A.gate;
  p.rect(x0, y0, x1 - x0, gy - y0, mix(A.wall[1], ink, 0.45));
  p.rect(x0 - 1, y0 - 4, x1 - x0 + 2, 5, ink); p.rect(x0, y0 - 3, x1 - x0, 3, D[1]); p.hl(x0, y0 - 3, x1 - x0, D[3]); p.hl(x0 + 2, y0 - 1, x1 - x0 - 4, A.trim);
  p.rect(x0 - 1, y0, 3, gy - y0, ink); p.vl(x0, y0, gy - y0, D[2]);
  // the ladder down
  const L = G.shaft;
  p.rect(L[0], L[1] - 3, L[2] - L[0], L[3] - L[1] + 3, G0.rock.granite.face[0]);
  for (const x of [L[0] + 1, L[2] - 2]) p.vl(x, L[1] - 6, L[3] - L[1] + 6, M0.wood[2]);
  for (let y = L[1] - 4; y < L[3] - 1; y += 4) p.hl(L[0] + 1, y, L[2] - L[0] - 2, M0.wood[3]);
  // below: the mine, rough and bare, with its seam; the stores, boarded
  const F = G0.rock.granite.face, [mx0, my0, mx1, my1] = G.mine;
  for (let x = mx0; x < mx1; x++) for (let y = my0; y < my1; y++) { const n = vnoise2(x, y, 6, 300); p.px(x, y, n < 0.42 ? mix(F[1], F[2], 0.4) : n < 0.7 ? F[2] : mix(F[2], F[3], 0.4)); }
  for (let x = mx0; x < mx1; x++) { const t = Math.round(3 * vnoise(x, 7, 77)) + (x < mx0 + 3 ? 4 - (x - mx0) : 0); p.rect(x, my0 - 1, 1, t, ink); }
  p.rect(cx - 33, my0, 4, 22, ink); p.rect(cx - 32, my0, 2, 22, M0.wood[1]); p.vl(cx - 32, my0, 22, M0.wood[2]); p.rect(cx - 41, my0 + 1, 20, 4, ink); p.rect(cx - 40, my0 + 2, 18, 2, M0.wood[1]); p.hl(cx - 40, my0 + 2, 18, M0.wood[3]);
  crystals(p, mx0, my1); heap(p, mx0 + 34, my1, M0.ember);
  wall(p, G.store, { wall: M0.walnut, course: 'plank' });
  barrel(p, cx + 17, my1); barrel(p, cx + 26, my1); crate(p, cx + 36, my1); crate(p, cx + 45, my1); crate(p, cx + 41, my1 - 8);
  floor(p, mx0, mx1, low, true); floor(p, G.shaft[0], G.shaft[2], low, true); floor(p, cx + 12, G.store[2], low, false);
  p.rect(cx + 12, my0, 1, 22, ink);
}
function hearth(p, x, y, A) {
  const S = M0.stone, ink = K.ink;
  p.rect(x - 9, y - 17, 18, 17, ink); p.rect(x - 8, y - 14, 16, 14, S[1]); p.rect(x - 8, y - 14, 3, 14, S[2]); p.vl(x - 8, y - 14, 14, S[3]);
  p.rect(x - 9, y - 16, 18, 3, S[2]); p.hl(x - 9, y - 16, 18, S[3]); p.hl(x - 9, y - 13, 18, ink); p.hl(x - 4, y - 15, 8, A.trim);
  p.rect(x - 4, y - 24, 9, 7, ink); p.rect(x - 3, y - 24, 7, 7, S[1]); p.vl(x - 3, y - 24, 7, S[2]);
  p.rect(x - 5, y - 10, 10, 10, ink); p.rect(x - 4, y - 10, 8, 10, K.ember0); p.rect(x - 4, y - 4, 8, 4, K.ember1);
}
function banner(p, x, y, era) {
  const [a, b, c] = era === 3 ? [M0.blue[1], M0.blue[2], M0.brass[2]] : era === 5 ? ['#416662', '#749f99', M0.brass[3]] : [M0.cloth[1], M0.cloth[2], M0.brass[2]];
  p.pic(x - 5, y, ['ttttttttttt', 'kabbbbbbbak', 'kabbbcbbbak', 'kabbcccbbak', 'kabbbcbbbak', 'kabbbbbbbak', 'kabbbbbbbak', 'kaabbkbbaak', '.kaak.kaak.', '..kk...kk..'], { t: M0.brass[3], k: K.ink, a, b, c });
}
function shelf(p, x, y) {
  const W = M0.wood;
  p.rect(x, y - 19, 8, 19, K.ink); p.vl(x, y - 19, 19, W[1]); p.vl(x + 7, y - 19, 19, W[1]);
  for (const [dy, a, b] of [[-14, M0.blue[2], M0.linen[2]], [-8, M0.cloth[2], M0.brass[1]], [-2, M0.green[2], M0.clay[2]]]) { p.hl(x, y + dy, 8, W[3]); p.rect(x + 1, y + dy - 3, 2, 3, a); p.rect(x + 4, y + dy - 4, 3, 4, b); p.vl(x + 4, y + dy - 4, 4, mix(b, K.bone, 0.3)); }
}
function barrel(p, x, y) {
  const W = M0.wood;
  p.rect(x, y - 10, 8, 10, K.ink); p.rect(x + 1, y - 9, 6, 9, W[1]); p.rect(x + 1, y - 9, 3, 9, W[2]); p.vl(x + 2, y - 9, 9, W[3]);
  p.hl(x + 1, y - 7, 6, M0.iron[2]); p.hl(x + 1, y - 3, 6, M0.iron[2]); p.hl(x + 1, y - 9, 6, W[3]);
}
function crate(p, x, y) {
  const W = M0.wood;
  p.rect(x, y - 9, 9, 9, K.ink); p.rect(x + 1, y - 8, 7, 7, W[2]); p.hl(x + 1, y - 8, 7, W[3]); p.vl(x + 1, y - 8, 7, W[3]); p.hl(x + 2, y - 5, 5, W[1]); p.hl(x + 1, y - 2, 7, W[1]);
}
function crystals(p, x, y) {
  const E = M0.ember;
  for (const [dx, dy, n] of [[1, 0, 12], [5, 0, 16], [9, 0, 9]]) for (let j = 0; j < n; j++) { const a = j < 2 ? 0 : 1; p.hl(x + dx - a - 1, y - n + j, a * 2 + 3, K.ink); p.hl(x + dx - a, y - n + j, a * 2 + 1, E[2]); p.px(x + dx - a, y - n + j, K.flame); if (a) p.px(x + dx + 1, y - n + j, E[1]); }
}
function heap(p, x, y, R) { p.pic(x, y - 5, ['..kkkk...', '.k32k3kk.', 'k322k322k', 'k21kk221k', 'kkkkkkkkk'], { k: K.ink, 1: R[0], 2: R[1], 3: R[2] }); }

/** The lights of the rooms: [x, y, reach, strength]. */
const lights = (G) => { const { cx, gy } = G; return [[cx - 7, gy - 6, 44, 1], [cx - 40, gy - 17, 26, 0.6], [cx + 24, gy - 13, 28, 0.7], [cx - 38, gy + 22, 40, 1], [cx - 58, gy + 28, 20, 0.5], [cx + 34, gy + 20, 30, 0.85]]; };
/** Firelight on the rooms, in quiet steps: dark and violet away from a flame, warm beside it. */
function light(p, G) {
  const L = lights(G), D = rgbOf(K.ink), Y = rgbOf(K.gold), W = p.w;
  const zone = [[G.hall[0], G.hall[1], G.hall[2], G.gy + 3], [G.gate[0], G.gate[1], G.gate[2], G.gy + 3], [G.mine[0] - 6, G.mine[1], G.store[2], G.low + 3], [G.shaft[0], G.gy + 3, G.shaft[2], G.mine[1]]];
  const done = new Uint8Array(W * p.h);
  for (const [x0, y0, x1, y1] of zone) for (let y = Math.max(0, y0); y < Math.min(p.h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
    const i = y * W + x;
    if (done[i]) continue;
    done[i] = 1;
    let b = 0.42, near = 0;
    for (const [lx, ly, r, s] of L) { if ((ly < G.gy) !== (y < G.gy + 3)) continue; const dx = x - lx, dy = (y - ly) * 1.15, k = 1 - Math.sqrt(dx * dx + dy * dy) / r; if (k > 0) { b += s * k * 0.8; near = Math.max(near, s * k); } }
    b = Math.round(Math.min(1, b) * 7) / 7; near = Math.round(near * 3) / 3;
    const v = p.d[i], c = [v & 255, (v >> 8) & 255, (v >> 16) & 255];
    for (let j = 0; j < 3; j++) { c[j] = D[j] + (c[j] - D[j]) * b; c[j] = Math.round(c[j] + (Y[j] - c[j]) * near * 0.2); }
    p.d[i] = (0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
  }
}

/** The whole hill as one sheet: land by the hour, then the rooms by their own light. */
function hillSheet(G, sc, C) {
  const p = new Sheet(G.w, G.h), [vc, vk] = C.veil, seen = new Map();
  p.tint = vk ? (c) => { let v = seen.get(c); if (!v) seen.set(c, (v = c === K.ink ? c : mix(c, vc, vk))); return v; } : null;
  paintEarth(p, G, sc);
  paintTop(p, G, sc);
  // the hall's flue comes out on the hilltop
  const sx = G.cx - 7, top = G.gy - hillAt(-7);
  p.rect(sx - 4, top - 7, 9, 9, K.ink); p.rect(sx - 3, top - 6, 7, 8, M0.stone[1]); p.rect(sx - 3, top - 6, 2, 8, M0.stone[2]); p.rect(sx - 4, top - 7, 9, 2, M0.stone[3]);
  p.tint = null;
  paintRooms(p, G, sc);
  light(p, G);
  // warm light falls out of the gate on the grass
  if (sc.phase !== 'day') for (let u = -72; u < -53; u++) { const y = G.gy - hillAt(u), k = 1 - (-54 - u) / 19; for (let j = 0; j < 3; j++) p.px(G.cx + u, y + j, mix(mix(sc.look.grass[3 - Math.min(j, 2)], vc, vk), K.gold, Math.ceil(k * 3) / 6)); }
  return p;
}

// ---- what lives in the picture -----------------------------------------------------------------------------------
const FIRE = [['...f....', '..ff.f..', '..fgff..', '.fgwgf..', '.ogwwgo.', 'oogwwgoo', '.oogggo.'], ['....f...', '..f.ff..', '..ffgf..', '..fgwgf.', '.ogwwgo.', 'oogwwgoo', '.ogggoo.'], ['..f.....', '..ff....', '.ffgf.f.', '.fgwgff.', '.ogwwgo.', 'oogwwgoo', '.oogggo.'], ['........', '...ff...', '..fgff..', '.fgwgf..', '.ogwwgo.', 'oogwwgoo', '.ogggoo.']];
const FC = { f: K.orange, o: K.ember1, g: K.gold, w: K.flame };
/** One small light of an age at (x, y): the flame's own px and what holds it. */
function lamp(p, x, y, kind, f) {
  if (kind === 'bulb') { p.vl(x, y - 4, 3, K.ink); p.pic(x - 1, y - 1, ['ggg', 'gwg', '.g.'], { g: K.flame, w: K.bone }); return; }
  if (kind === 'gas') { p.pic(x - 2, y - 2, ['kkkkk', 'kgwgk', 'kgwgk', '.kkk.'], { k: M0.brass[0], g: K.gold, w: f & 1 ? K.bone : K.flame }); return; }
  p.vl(x, y + 1, 4, kind === 'torch' ? M0.wood[1] : K.bone);
  p.px(x, y - 1 - (f & 1), K.orange); p.px(x, y, K.flame); if (kind === 'torch') { p.px(x - 1, y, K.gold); p.px(x + 1, y - (f >> 1), K.orange); p.px(x, y - 1, K.gold); }
}
/** The people of the picture: [x from the middle, floor, sprite, frames of the four, flip, tool]. */
const FOLK = [
  [-68, 0, { anc: 'human', role: 'hauler', job: { carry: { def: 'wood' } }, look: { skin: 1, hair: 1, hairC: 2, beard: 0, cloth: 1 } }, [5, 5, 5, 5], false, ''],
  [-25, 0, { anc: 'murrow', role: 'crafter', look: { skin: 1, hair: 0, hairC: 0, beard: 0, cloth: 2 } }, [0, 0, 8, 8], false, ''],
  [19, 0, { anc: 'human', role: 'builder', look: { skin: 2, hair: 2, hairC: 3, beard: 0, cloth: 3 } }, [8, 0, 0, 8], false, ''],
  [30, 0, { anc: 'tarnfolk', role: 'miner', look: { skin: 1, hair: 1, hairC: 5, beard: 0, cloth: 0 } }, [0, 8, 8, 0], true, ''],
  [-46, 36, { anc: 'deepforge', role: 'miner', look: { skin: 2, hair: 1, hairC: 3, beard: 2, cloth: 4 } }, [3, 3, 4, 0], true, 'pick'],
];
const LIVE_UP = 70, LIVE_H = 114;   // the living parts reach from the house's windows to the mine's floor
/** Frame f (0..3) of the living parts, on a canvas as wide as the scene, from LIVE_UP px over the foot of the hill. */
function liveCanvas(G, sc, f) {
  const { cx, gy } = G, c = document.createElement('canvas');
  c.width = G.w; c.height = LIVE_H;
  const g = c.getContext('2d'), A = AGES[sc.era], up = LIVE_UP - gy;
  const lay = (fn) => { const p = new Sheet(G.w, LIVE_H, 0, up); fn(p); g.drawImage(p.toCanvas(), 0, 0); };
  lay((p) => {
    p.pic(cx - 11, gy - 8, FIRE[f], FC); p.hl(cx - 11, gy - 1, 8, M0.walnut[2]);
    lamp(p, cx - 40, gy - 17, A.lamp, f);
    if (sc.phase !== 'day') lamp(p, cx - 57, gy - 14, A.lamp === 'candle' ? 'torch' : A.lamp, f + 1);
    const lit = sc.phase === 'day' ? [K.umber2, K.umber3] : [K.gold, K.flame], hy = gy - hillAt(30);
    for (const wx of [28, 40]) { p.rect(cx + wx, hy - 8, 3, 4, lit[0]); p.rect(cx + wx, hy - 8, 1 + ((f >> 1) & 1), 2, lit[1]); }
    // a lantern on the mine's prop, one lamp over the stores
    for (const [x, y] of [[cx - 39, gy + 20], [cx + 33, gy + 16]]) { p.vl(x + 1, y - 2, 2, K.ink); p.pic(x - 1, y, ['kkkkk', 'kgwgk', 'kwwgk', 'kkkkk'], { k: M0.iron[1], g: K.gold, w: K.flame }); }
  });
  g.imageSmoothingEnabled = false;
  for (const [u, dy, who, fr, flip, tool] of FOLK) {
    let sp = null;
    try { sp = colonistSprite(who, fr[f], flip, 2, tool); } catch (_) { sp = null; }
    if (sp && sp.c) g.drawImage(sp.c, Math.round(cx + u - sp.ax / 2), Math.round(gy + dy + up - sp.ay / 2));
  }
  lay((p) => {   // the table stands before those who sit at it
    const x = cx + 13, y = gy, W = M0.wood;
    p.rect(x, y - 8, 24, 4, K.ink); p.rect(x + 1, y - 7, 22, 2, W[2]); p.hl(x + 1, y - 7, 22, W[3]);
    p.rect(x + 2, y - 4, 3, 4, K.ink); p.rect(x + 19, y - 4, 3, 4, K.ink); p.vl(x + 3, y - 4, 4, W[1]); p.vl(x + 20, y - 4, 4, W[1]);
    p.rect(x + 3, y - 9, 4, 2, K.bone); p.hl(x + 3, y - 9, 4, K.tan); p.rect(x + 17, y - 9, 4, 2, K.bone); p.hl(x + 17, y - 9, 4, K.tan);
    lamp(p, x + 11, y - 12, 'candle', f);
  });
  return c;
}

/** The smoke of the hall and of the house at t s: a few round puffs that rise, drift and thin out. */
function drawSmoke(g, G, sc, C, t) {
  const from = [[G.cx - 7, G.gy - hillAt(-7) - 9, 0]];
  if (sc.era === 4) from.push([G.cx + 43, G.gy - hillAt(30) - 25, 2.1]);
  const wind = sc.storm ? 2.4 : 1;
  for (const [x0, y0, off] of from) for (let k = 0; k < 4; k++) {
    const u = mod(t * 0.14 + k / 4 + off, 1), r = u < 0.2 ? 1 : u < 0.6 ? 2 : u < 0.86 ? 3 : 2;
    const x = Math.round(x0 + (u * 12 + Math.sin(u * 7 + k) * 1.5) * wind), y = Math.round(y0 - u * 24);
    g.fillStyle = C.smoke;
    g.fillRect(x - r, y - r + 1, r * 2 + 1, r * 2 - 1); g.fillRect(x - r + 1, y - r, r * 2 - 1, r * 2 + 1);
  }
}

/** A fog bank over the ground, the same at both ends (so it tiles as it drifts): flat drifts, each lower one denser. */
function paintFog(p, G, sc, C) {
  const { w, gy } = G, c = C.cloud[2];
  for (let k = 0; k < 4; k++) for (let x = 0; x < w; x++) {
    const a = (x / w) * TAU, y = Math.round(gy - 34 + k * 9 + Math.sin(a * 2 + k * 1.7) * 3 + Math.sin(a * 5 + k) * 1.5);
    p.rect(x, y, 1, gy + 8 - y, mix(C.far[0], c, 0.25 + k * 0.2));
  }
}

/** Snow, rain or ash as sheet j (0 far, 1 near), placed by hash. */
function paintPrecip(p, G, sc, C, j) {
  const kind = sc.precip, { w, h } = G, area = w * h;
  if (kind === 'rain') {
    const n = Math.round((area / 330) * (sc.heavy ? 1.6 : 1)), c = mix(C.sky[2], K.frost, j ? 0.55 : 0.3), lean = sc.heavy ? 2 : 1;
    for (let k = 0; k < n; k++) { const x = Math.floor(hash(k, 105 + j) * w), y = Math.floor(hash(k, 101 + j) * h); for (let i = 0; i < 5; i++) p.px(mod(x - Math.floor((i * lean) / 4), w), mod(y + i, h), c); }
    return;
  }
  const snow = kind.startsWith('snow'), few = kind.endsWith('-light'), n = Math.round((area / (snow ? 260 : 380)) * (few ? 0.5 : 1) * (sc.heavy ? 2 : 1));
  for (let k = 0; k < n; k++) {
    const x = Math.floor(hash(k, 115 + j) * w), y = Math.floor(hash(k, 113 + j) * h), c = snow ? (j ? K.bone : K.mist) : k % 9 === 0 ? K.gold : j ? K.stone1 : K.stone0;
    p.px(x, y, c); if (j && snow && k % 3 === 0) { p.px(mod(x + 1, w), y, c); p.px(x, mod(y + 1, h), c); p.px(mod(x + 1, w), mod(y + 1, h), c); }
  }
}
/** The motion of precipitation sheet j (0 far, 1 near) in px/s: [vx, vy]. */
function sheetVel(sc, j) {
  const f = j ? 1.25 : 0.8;
  if (sc.precip === 'rain') { const v = (sc.heavy ? 160 : 105) * f; return [-v * (sc.heavy ? 0.5 : 0.25), v]; }
  if (sc.precip && sc.precip.startsWith('snow')) return [(sc.heavy ? -14 : -1.2) * f, (sc.heavy ? 24 : 7) * f];
  return [-1 * f, 4 * f];
}

// ---- the live title --------------------------------------------------------------------------------------------
const AMP = Object.freeze({ far: 3, near: 1 }), SWAY = 48;

/** Bake the layers of a scene at w x h native px. */
function bakeLayers(w, h, sc) {
  const t0 = performance.now(), C = colours(sc), G = geo(w, h);
  const layer = (cw, ch, ox, fn) => { const p = new Sheet(cw, ch, ox); fn(p); return p.toCanvas(); };
  const L = { w, h, sc, C, G };
  L.sky = layer(w, h, 0, (p) => paintSky(p, G, sc, C));
  L.aurora = sc.aurora ? [0, 1, 2, 3].map((f) => layer(w, h, 0, (p) => paintAurora(p, G, f, C))) : null;
  L.clouds = [0, 1, 2].map((k) => layer(CLOUDS[k][0] + 4, CLOUDS[k][1] + 6, 0, (p) => paintCloud(p, 1, 1, k, C.cloud)));
  L.cloudList = cloudList(G, sc);
  L.far = layer(w + 2 * P0, h, P0, (p) => paintRidge(p, G, 0, sc, C));
  L.near = layer(w + 2 * P0, h, P0, (p) => paintRidge(p, G, 1, sc, C));
  L.fog = sc.fog ? layer(w, h, 0, (p) => paintFog(p, G, sc, C)) : null;
  L.precip = sc.precip ? [0, 1].map((j) => layer(w, h, 0, (p) => paintPrecip(p, G, sc, C, j))) : null;
  L.vel = sc.precip ? [sheetVel(sc, 0), sheetVel(sc, 1)] : null;
  L.hill = hillSheet(G, sc, C).toCanvas();
  L.live = [0, 1, 2, 3].map((f) => liveCanvas(G, sc, f));
  L.stars = [];
  if (sc.phase === 'night' && !sc.overcast) for (let k = 0; k < 24; k++) L.stars.push(...(star(G, k * 7) || []));   // these twinkle
  L.bake = +(performance.now() - t0).toFixed(2);
  return L;
}

/** Compose one frame at t seconds (t = 0: the still scene); frame overrides the living parts' frame. */
function compose(g, L, t, frame = t ? Math.floor(t / 0.3) & 3 : 0) {
  const { w, h, G, C, sc } = L, pan = t ? Math.sin((t * TAU) / SWAY) : 0;
  g.clearRect(0, 0, w, h);
  g.drawImage(L.sky, 0, 0);
  if (t && L.stars.length) { g.fillStyle = K.slate2; for (let i = 0; i < L.stars.length; i += 2) if ((Math.floor(t * 1.5) + i * 3) % 7 === 0) g.fillRect(L.stars[i], L.stars[i + 1], 1, 1); }
  if (L.aurora) g.drawImage(L.aurora[t ? Math.floor(t * 1.2) & 3 : 0], 0, 0);
  for (const c of L.cloudList) g.drawImage(L.clouds[c[0]], cloudX(c, w, t) - 1, c[1] - 1);
  g.drawImage(L.far, Math.round(pan * AMP.far) - P0, 0);
  g.drawImage(L.near, Math.round(pan * AMP.near) - P0, 0);
  if (L.fog) { const fx = mod(Math.floor(t * 0.8), w); g.drawImage(L.fog, fx, 0); g.drawImage(L.fog, fx - w, 0); }
  if (L.precip) for (let j = 0; j < 2; j++) {
    const dx = mod(Math.floor(t * L.vel[j][0]), w), dy = mod(Math.floor(t * L.vel[j][1]), h), sh = L.precip[j];
    g.drawImage(sh, dx, dy); g.drawImage(sh, dx - w, dy); g.drawImage(sh, dx, dy - h); g.drawImage(sh, dx - w, dy - h);
  }
  drawSmoke(g, G, sc, C, t || 2.5);
  g.drawImage(L.hill, 0, 0);
  g.drawImage(L.live[frame], 0, G.gy - LIVE_UP);
}

/** Paint the whole scene at t = 0 (see the header). */
export function paintTitle(p, w, h, frame = 0, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  compose(g, bakeLayers(w, h, titleScene(opts || {})), 0, frame & 3);
  p.g.drawImage(c, p.ox, p.oy);
}

// ---- the name ----------------------------------------------------------------------------------------------------
// Letters 17 art px tall from bars [x, y, w, h] and slants ['/', x at the top, x at the foot, y0, y1, w].
const LETTERS = Object.freeze({
  E: [12, [0, 0, 4, 17], [0, 0, 11, 3], [0, 7, 9, 3], [0, 14, 12, 3], [9, 0, 2, 5], [10, 12, 2, 5]],
  M: [17, [0, 0, 4, 17], [13, 0, 4, 17], ['/', 3, 7, 0, 10, 4], ['/', 10, 6, 0, 10, 4]],
  B: [12, [0, 0, 4, 17], [0, 0, 10, 3], [0, 7, 10, 3], [0, 14, 10, 3], [8, 1, 3, 6], [8, 9, 4, 7]],
  R: [13, [0, 0, 4, 17], [0, 0, 10, 3], [0, 7, 10, 3], [8, 1, 4, 7], ['/', 5, 9, 9, 17, 4]],
  C: [12, [2, 0, 9, 3], [2, 14, 9, 3], [0, 2, 4, 13], [9, 0, 2, 6], [9, 11, 2, 6]],
  O: [14, [3, 0, 8, 3], [3, 14, 8, 3], [0, 3, 4, 11], [10, 3, 4, 11], [1, 1, 4, 3], [9, 1, 4, 3], [1, 13, 4, 3], [9, 13, 4, 3]],
  W: [19, ['/', 0, 4, 0, 17, 4], ['/', 15, 11, 0, 17, 4], ['/', 8, 5, 4, 17, 3], ['/', 8, 11, 4, 17, 3]],
  N: [14, [0, 0, 4, 17], [10, 0, 4, 17], ['/', 2, 9, 0, 17, 4]],
});
const SMALL = Object.freeze({ T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'], H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'], E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'], D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'] });
/** The name as pixel letters, at `scale` canvas px per art px. */
export function drawWordmark(scale = 2) {
  const word = 'EMBERCROWN', wide = [...word].reduce((n, ch) => n + LETTERS[ch][0] + 2, -2), W = wide + 6, H = 38;
  const on = new Uint8Array(W * H), put = (x, y, w, h, v) => { for (let j = y; j < y + h; j++) on.fill(v, j * W + x, j * W + x + w); };
  let x = 3;
  for (const ch of word) {
    const [adv, ...bars] = LETTERS[ch];
    for (const b of bars) { if (b[0] === '/') for (let y = b[3]; y < b[4]; y++) put(x + Math.round(b[1] + ((b[2] - b[1]) * (y - b[3])) / (b[4] - 1 - b[3])), 3 + y, b[5], 1, 1); else put(x + b[0], 3 + b[1], b[2], b[3], 1); }
    x += adv + 2;
  }
  x = Math.round((W - 73) / 2);   // THE HOLD: 7 letters of 5 px, spaced wide
  for (const ch of 'THE HOLD') { if (ch !== ' ') SMALL[ch].forEach((row, j) => { for (let i = 0; i < 5; i++) if (row[i] === '#') on[(27 + j) * W + x + i] = 2; }); x += ch === ' ' ? 4 : 10; }
  // each letter: gold lit from above, a dark line all round and a deeper foot under it
  const p = new Sheet(W, H), at = (i, j) => (i >= 0 && j >= 0 && i < W && j < H ? on[j * W + i] : 0);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = at(i, j);
    if (v === 2) { p.px(i, j, K.bone); continue; }
    if (v) { const y = j - 3; p.px(i, j, !at(i, j - 1) || (!at(i - 1, j) && y < 9) ? K.flame : y < 8 ? K.gold : y < 13 ? mix(K.gold, K.orange, 0.55) : !at(i, j + 1) ? K.ember1 : K.orange); continue; }
    let near = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near = Math.max(near, at(i + a, j + b));
    if (near || at(i, j - 2) === 1 || at(i - 1, j - 2) === 1 || at(i + 1, j - 2) === 1) p.px(i, j, K.ink);
  }
  const rule = Math.round((W - 73) / 2) - 8;   // a short gilt line on each side of the second row
  for (const [a, w] of [[rule - 18, 18], [W - rule - 1, 18]]) { p.rect(a - 1, 29, w + 2, 4, K.ink); p.hl(a, 30, w, K.gold); p.hl(a, 31, w, M0.brass[1]); }
  const src = p.toCanvas(), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W * scale; c.height = H * scale;
  g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, W * scale, H * scale);
  return c;
}

/** The native pixel size for a box of css w x h at dpr: 1 art px = 2 pt (twice that on a tablet), a whole number of device px. */
function nativeOf(cw, ch, dpr) {
  const k = Math.max(2, Math.round(2 * dpr * Math.max(1, Math.floor(Math.min(cw / 360, ch / 330)))));
  return { k, w: Math.max(32, Math.ceil((cw * dpr) / k)), h: Math.max(24, Math.ceil((ch * dpr) / k)) };
}

/** Fill host with the live title canvas (see the header). */
export function mountTitleArt(host, opts = {}) {
  const c = document.createElement('canvas');
  c.className = 'ec-title-art';
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:absolute;left:0;top:0;image-rendering:pixelated;image-rendering:crisp-edges;';
  host.appendChild(c);
  let size = null, timer = 0, ro = null, L = null, still = false, scene = titleScene(opts || {});
  const t0 = performance.now(), times = new Float32Array(240);
  let frames = 0;
  const reduce = () => {
    const d = document.documentElement && document.documentElement.dataset;
    if (d && (d.ecMotion === 'reduce' || d.ecBattery === 'saver')) return true;
    try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  };
  const layout = () => {
    const cw = host.clientWidth, ch = host.clientHeight;
    if (!cw || !ch) return false;
    const dpr = Math.min(3, window.devicePixelRatio || 1), n = nativeOf(cw, ch, dpr);
    if (!size || size.w !== n.w || size.h !== n.h || size.k !== n.k) {
      size = n; L = null;
      c.width = n.w; c.height = n.h;
      c.style.width = `${(n.w * n.k) / dpr}px`; c.style.height = `${(n.h * n.k) / dpr}px`;
    }
    if (!L || L.sc.key !== scene.key) { L = bakeLayers(n.w, n.h, scene); c.getContext('2d').imageSmoothingEnabled = false; }
    return true;
  };
  /** Draw the frame at t s (0: the still scene); returns the compose time in ms. */
  const drawAt = (t) => {
    if (!layout()) return 0;
    const a = performance.now();
    compose(c.getContext('2d'), L, t);
    const ms = performance.now() - a;
    times[frames++ % times.length] = ms;
    return ms;
  };
  const draw = () => { still = reduce(); drawAt(still ? 0 : (performance.now() - t0) / 1000); };
  draw();
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => draw()); ro.observe(host); }
  timer = setInterval(() => {
    if (!c.isConnected) { if (size) { clearInterval(timer); if (ro) ro.disconnect(); } return; }
    if (document.hidden) return;
    if (reduce()) { if (!still) draw(); return; } // still: drawn once at t = 0, then nothing
    draw();
  }, 100);
  const setScene = (o) => { const sc = titleScene({ ...scene, ...(o || {}) }); if (sc.key !== scene.key) { scene = sc; draw(); } };
  const setSeason = (x) => setScene({ season: Number.isInteger(x) && x >= 0 && x < 4 ? x : null });
  const stats = () => {
    const n = Math.min(frames, times.length), a = Array.from(times.subarray(0, n)).sort((x, y) => x - y);
    return { frames, p95: n ? a[Math.min(n - 1, Math.floor(n * 0.95))] : 0, max: n ? a[n - 1] : 0, bake: L ? L.bake : 0, scene: scene.key, size: size ? { w: size.w, h: size.h } : null };
  };
  return { canvas: c, setSeason, setScene, drawAt, stats, destroy() { clearInterval(timer); if (ro) ro.disconnect(); c.remove(); } };
}

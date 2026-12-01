// The title illustration (owner D; docs/ART-STYLE.md; EMBERCROWN-WORLD.md 7.2 item 13, the live title, W7.5):
// a mountain with the hold carved into its flank, the Hearth glowing in its gate, lit windows up the cliff and
// pines in the foreground, under a sky that shows the last save's season, weather and time of day. Drawn in
// code as pixel art at a small native size and shown at a whole-number scale with smoothing off; the native
// canvas is sized to the box it fills, so the scene widens on landscape screens instead of stretching.
// Colours come from palette.js only; no gradients, no arcs, no alpha, no filters (G19).
//
// Layers, baked once per size and scene into native canvases (6 px wider on each side for the parallax):
//   sky (dithered bands, stars at night) | aurora (4 cycled frames: clear Deepcold or cold-snap nights) |
//   clouds (3 baked shapes, drifting east by whole px) | far ridge | near ridge | the massif and the hold |
//   the foreground (turf and pines) | fog (a dithered band, drifting) | snow, rain or ash (per frame, by hash).
// The four ridge layers pan by whole native px at 1, 2, 3 and 5 px over a slow 48 s sway (the parallax);
// the gate fire, the windows and the embers are drawn per frame on the massif. A frame is about 10 drawImage
// calls plus a few hundred 1 px rects: well under the 2 ms budget (12.9 W7.5).
// Browser only (nothing runs at import).
//   mountTitleArt(host, scene)   fill `host` (the title's .ec-title-bg) with the canvas and keep it live at 10 fps
//                         (not under Reduce motion, the OS setting or the game's, nor Battery saver: then the
//                         scene is drawn once at t = 0 and never moves). Returns { canvas, setSeason(s),
//                         setScene(scene), drawAt(t) -> ms, stats() -> { frames, p95, max, bake }, destroy() }.
//   paintTitle(p, w, h, frame, scene)   paint the whole scene at t = 0 into a Px painter of w x h native px
//                         (contact sheet, icons); frame (0, 1) flickers the gate fire.
//   titleSceneOfCard(card)   the scene of a hold card (slots.cardOf): { season, hour, weather }.
// scene: { season, hour, weather }. season 0 Thaw, 1 Highsun, 2 Ashfall, 3 Deepcold (time.js SEASON_NAMES);
// hour 0-23 (dawn 5-7, day 8-16, dusk 17-20, night 21-4); weather a weather.js kind ('clear', 'rain', 'snow',
// 'storm', 'blizzard', 'fog', 'coldsnap', 'drought', 'heatwave', 'ashfall'). Any of them null or absent: the
// first-run defaults (no season look, dusk, the season's own sky: Deepcold flakes, Ashfall ash).

import { PAL, dith } from './palette.js';
import { Px } from './pixel.js';

/** A small integer hash (render only; stable across frames so the scene never shimmers). */
const hash = (x, y = 0) => { let n = (x * 374761393 + y * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** 1-D value noise (0..1) on a lattice of s px. */
const vnoise = (x, s, k) => { const g = Math.floor(x / s), f = x / s - g, u = f * f * (3 - 2 * f), a = hash(g, k); return a + (hash(g + 1, k) - a) * u; };
const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;

/** Per-season knobs; DUSK is the scene as it was before seasons (so the first run is unchanged). */
const DUSK = Object.freeze({ cap: 0.16, shoulder: 0.05, depth: 4, turf: PAL.moss0, pineLit: PAL.moss1, pineTop: null, speck: null, sky: null });
const LOOKS = Object.freeze([
  Object.freeze({ ...DUSK, cap: 0.13, shoulder: 0.03, turf: PAL.moss1, speck: PAL.peach }),                        // Thaw: blossom in the turf
  Object.freeze({ ...DUSK, cap: 0.08, shoulder: 0, turf: PAL.moss2, pineLit: PAL.moss2 }),                         // Highsun: the snow is gone
  Object.freeze({ ...DUSK, cap: 0.12, shoulder: 0.03, turf: PAL.umber1, pineLit: PAL.umber3, speck: PAL.gold, sky: PAL.stone1 }), // Ashfall: ember-gold, ash
  Object.freeze({ ...DUSK, cap: 0.26, shoulder: 0.13, depth: 7, turf: PAL.mist, pineTop: PAL.bone, sky: PAL.bone }), // Deepcold: snow everywhere
]);
/** The look of a season index (anything else: DUSK). */
export const titleLook = (season) => (Number.isInteger(season) && season >= 0 && season < 4 ? LOOKS[season] : DUSK);

// ---- the scene: season, time of day, weather ------------------------------------------------------------------
export const TITLE_PHASES = Object.freeze(['dawn', 'day', 'dusk', 'night']);
/** The phase of an hour (anything not 0-23: dusk, the first-run scene). */
export const phaseOfHour = (h) => (!Number.isInteger(h) || h < 0 || h > 23 ? 'dusk' : h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'dusk' : 'night');
const OVERCAST = new Set(['rain', 'storm', 'snow', 'blizzard', 'fog', 'ashfall']);
const KINDS = new Set(['clear', 'rain', 'snow', 'coldsnap', 'drought', 'storm', 'blizzard', 'fog', 'heatwave', 'ashfall']);

/** The scene of a hold card ({ day, hour, sky } from slots.cardOf; null: the first-run scene). */
export function titleSceneOfCard(c) {
  if (!c) return { season: null, hour: null, weather: null };
  return { season: Math.floor((c.day || 0) / 10) % 4, hour: Number.isInteger(c.hour) ? c.hour : null, weather: typeof c.sky === 'string' ? c.sky : null };
}

/** Normalise a scene into the knobs the painters read. */
export function titleScene(o = {}) {
  const season = o && Number.isInteger(o.season) && o.season >= 0 && o.season < 4 ? o.season : null;
  const hour = o && Number.isInteger(o.hour) && o.hour >= 0 && o.hour < 24 ? o.hour : null;
  const weather = o && KINDS.has(o.weather) ? o.weather : null;
  const phase = phaseOfHour(hour), look = titleLook(season), wk = weather || '';
  let precip = null, heavy = false;
  if (wk === 'snow' || wk === 'blizzard') { precip = 'snow'; heavy = wk === 'blizzard'; }
  else if (wk === 'rain' || wk === 'storm') { precip = 'rain'; heavy = wk === 'storm'; }
  else if (wk === 'ashfall') precip = 'ash';
  else if (!weather && season === 3) precip = 'snow-light';   // the season's own sky (the old static motes)
  else if (!weather && season === 2) precip = 'ash-light';
  const overcast = OVERCAST.has(wk);
  return Object.freeze({
    season, hour, weather, phase, look, precip, heavy, overcast, fog: wk === 'fog', storm: wk === 'storm' || wk === 'blizzard', ash: wk === 'ashfall',
    aurora: phase === 'night' && !overcast && (season === 3 || wk === 'coldsnap'),
    key: `${season}|${phase}|${wk}`,
  });
}

/** Colours by phase (and overcast): sky bands top to bottom, far and near ridges [body, rim], clouds [shade, body, lit]. */
function colours(sc) {
  const P = PAL, ph = sc.phase, dark = ph === 'night' || ph === 'dusk';
  if (sc.ash) return { sky: [P.umber0, P.umber1, P.stone0, P.stone1], far: [P.stone0, P.stone1], near: [P.umber1, P.stone0], cloud: [P.umber0, P.umber1, P.stone0] };
  if (sc.overcast) {
    return dark || ph === 'dawn'
      ? { sky: [P.ink, P.night, P.slate0, P.slate1], far: [P.slate0, P.slate1], near: [P.night, P.slate0], cloud: [P.night, P.slate0, P.slate1] }
      : { sky: [P.slate1, P.slate2, P.slate2, P.slate3], far: [P.slate2, P.slate3], near: [P.slate1, P.slate2], cloud: [P.slate1, P.slate2, P.slate3] };
  }
  if (ph === 'dawn') return { sky: [P.plum0, P.plum1, P.rose, P.peach], far: [P.rose, P.peach], near: [P.plum1, P.rose], cloud: [P.plum1, P.rose, P.peach] };
  if (ph === 'day') return { sky: [P.water, P.shallow, P.shallow, P.frost], far: [P.slate3, P.mist], near: [P.slate2, P.slate3], cloud: [P.slate3, P.mist, P.bone] };
  if (ph === 'night') return { sky: [P.ink, P.ink, P.night, P.slate0], far: [P.slate0, P.slate1], near: [P.night, P.slate0], cloud: [P.night, P.slate0, P.slate1] };
  return { sky: [P.night, P.plum0, P.plum1, P.rose], far: [P.plum1, P.rose], near: [P.plum0, P.plum1], cloud: [P.plum0, P.plum1, P.rose] };
}

/** Night shading of the massif and the foreground: each cool or green tone one ramp step down (firelight stays). */
const NIGHT = Object.freeze({
  [PAL.slate3]: PAL.slate2, [PAL.slate2]: PAL.slate1, [PAL.slate1]: PAL.slate0, [PAL.slate0]: PAL.night,
  [PAL.bone]: PAL.slate3, [PAL.mist]: PAL.slate2, [PAL.moss1]: PAL.moss0, [PAL.moss2]: PAL.moss1, [PAL.moss3]: PAL.moss2,
  [PAL.stone1]: PAL.stone0, [PAL.umber3]: PAL.umber2, [PAL.peach]: PAL.umber3,
});
/** A painter that maps every colour through a table (night shading). */
class TintPx extends Px {
  constructor(g, ox, oy, map) { super(g, ox, oy); this.map = map; }
  col(c) { super.col(this.map[c] || c); }
}
const tinted = (p, sc) => (sc.phase === 'night' ? new TintPx(p.g, p.ox, p.oy, NIGHT) : p);

/** Ridge height (native y of the mountain's top edge) at column x: three peaks with a jagged edge. */
function ridge(x, w, h) {
  const cx = w / 2;
  const peaks = [[cx - 2, h * 0.2, 1.0], [cx - h * 0.95, h * 0.44, 0.8], [cx + h * 0.9, h * 0.4, 0.85], [cx - h * 1.9, h * 0.62, 0.7], [cx + h * 1.85, h * 0.6, 0.75]];
  let y = h, pk = 0;
  for (let k = 0; k < peaks.length; k++) {
    const [px, py, sl] = peaks[k];
    const v = py + Math.abs(x - px) * sl;
    if (v < y) { y = v; pk = k; }
  }
  const j = Math.floor(hash(x >> 1, 7) * 3) - 1; // a 1 px jag every 2 columns
  return { y: Math.round(y + j), left: x < peaks[pk][0], peak: pk, px: peaks[pk][0], py: peaks[pk][1] };
}

/** The fixed geometry of the hold at w x h. */
function geo(w, h) {
  const cx = Math.round(w / 2), groundY = h - Math.max(8, Math.round(h * 0.1));
  const gateW = Math.max(10, Math.round(h * 0.11)) | 1, gateH = Math.round(gateW * 1.3), gx = cx - (gateW >> 1), gy = groundY - gateH;
  const wins = [];
  const W = [[-0.9, 0.62], [0.95, 0.66], [-0.45, 0.42], [0.5, 0.46], [0.05, 0.3], [-1.4, 0.74], [1.45, 0.76]];
  for (let k = 0; k < W.length; k++) {
    const x = Math.round(cx + W[k][0] * gateW * 1.6), y = Math.round(h * W[k][1]);
    if (y < ridge(x, w, h).y + 4 || y > gy - 4) continue;
    wins.push(x, y, k);
  }
  return { w, h, cx, groundY, gateW, gateH, gx, gy, fx: cx, fb: groundY - 2, fh: Math.max(5, Math.round(gateH * 0.55)), wins };
}

// ---- painters (each paints in scene coordinates over columns x0..x1) -------------------------------------------
function paintSky(p, w, h, sc, C) {
  const H = h * 0.82, cols = C.sky;
  for (let y = 0; y < h; y++) {
    const u = Math.min(2.999, (y / H) * 3), i = Math.floor(u), f = u - i;
    p.rect(0, y, w, 1, cols[i]);
    if (f > 0.55) { const lv = Math.round(((f - 0.55) / 0.45) * 16); for (let x = 0; x < w; x++) if (dith(x, y, lv)) p.px(x, y, cols[i + 1]); }
  }
  // the top rows dither out to clear, so the sky melts into the title's own backdrop (no hard box edge)
  const fade = Math.max(4, Math.round(h * 0.12));
  for (let y = 0; y < fade; y++) { const lv = Math.round((y / fade) * 16); for (let x = 0; x < w; x++) if (!dith(x, y, lv)) p.g.clearRect(x + p.ox, y + p.oy, 1, 1); }
  if (sc.phase === 'night' && !sc.overcast) for (let k = 0; k < Math.round((w * h) / 120); k++) {
    const x = Math.floor(hash(k, 81) * w), y = Math.floor(hash(k, 83) * h * 0.55), r = hash(k, 85);
    p.px(x, y, r < 0.15 ? PAL.bone : r < 0.5 ? PAL.mist : PAL.slate2);
  }
}

/** The aurora curtain, frame f of 4: a wavy band of teal and leaf with violet hems, dithered (Deepcold nights). */
function paintAurora(p, w, h, f) {
  for (let x = 0; x < w; x++) {
    const ph = (f * TAU) / 4, top = Math.round(h * 0.07 + Math.sin(x * 0.06 + ph) * h * 0.025 + Math.sin(x * 0.17 - ph) * 2);
    const len = Math.round(h * 0.09 + Math.sin(x * 0.11 + ph * 2) * h * 0.03 + 3);
    for (let t = 0; t < len; t++) {
      const y = top + t, u = t / len, lv = Math.round(14 - u * 13);
      if (!dith(x, y, lv)) continue;
      p.px(x, y, t === 0 ? PAL.violet : u < 0.45 ? PAL.teal : PAL.leaf);
    }
  }
}

/** Cloud shape k (0-2) at (x, y): shade below, body, a lit crown to the top left. Returns its size. */
const CLOUDS = [[14, 4, [[4, 3, 4, 1.8], [8.5, 2.4, 4.2, 2.2], [11, 3.2, 3, 1.4]]], [22, 6, [[5, 4.4, 4.5, 2], [11, 3.2, 6, 3], [17, 4.2, 4.8, 2.2]]], [30, 7, [[6, 5, 5.5, 2.2], [13, 3.6, 7, 3.4], [21, 4.4, 6, 3], [26, 5.4, 3.6, 1.6]]]];
function paintCloud(p, x, y, k, cc) {
  const [, , blobs] = CLOUDS[k];
  for (const [bx, by, rx, ry] of blobs) p.ellipse(x + bx + 1, y + by + 1, rx, ry, cc[0]);
  for (const [bx, by, rx, ry] of blobs) p.ellipse(x + bx, y + by, rx, ry, cc[1]);
  for (const [bx, by, rx, ry] of blobs) if (rx > 2.5) p.ellipse(x + bx - 1, y + by - 1, rx - 1.6, Math.max(0.8, ry - 1.2), cc[2]);
}
/** The clouds of a scene: [shape, y, x0 (0..1), speed px/s]. */
function cloudList(w, h, sc) {
  const n = sc.storm ? 7 : sc.overcast ? 6 : sc.fog ? 2 : sc.phase === 'night' ? 2 : 3, out = [];
  for (let i = 0; i < n; i++) out.push([i % 3, Math.round(h * (0.03 + 0.3 * hash(i, 61))), hash(i, 65), (sc.storm ? 3 : 1) / (0.6 + 1.2 * hash(i, 63))]);
  return out;
}
const cloudX = (c, w, t) => { const cw = CLOUDS[c[0]][0] + 2; return mod(Math.floor(c[2] * (w + cw) + t * c[3]), w + cw) - cw; };

/** A far (k 0) or near (k 1) ridge line: the distant ranges behind the massif. */
const farTop = (x, h, k) => Math.round(h * (k ? 0.56 : 0.44) - h * (k ? 0.14 : 0.2) * (vnoise(x, k ? 17 : 26, 90 + k) * 0.7 + vnoise(x, 7, 93 + k) * 0.3));
function paintFar(p, x0, x1, h, k, sc, C, groundY) {
  const [body, rim] = k ? C.near : C.far, under = k ? (sc.phase === 'day' && !sc.overcast ? PAL.slate1 : PAL.night) : body;
  for (let x = x0; x < x1; x++) {
    const top = farTop(x, h, k);
    p.vl(x, top, groundY + 2 - top, body);
    p.px(x, top, rim);
    if (sc.look.cap >= 0.12 && top < h * (k ? 0.46 : 0.32) && !sc.ash) { p.px(x, top, PAL.bone); if (dith(x, top + 1, 8)) p.px(x, top + 1, PAL.mist); }
    if (k) for (let y = top + Math.round(h * 0.1); y < groundY + 2; y++) if (dith(x, y, 5)) p.px(x, y, under);
  }
}

/** The massif, its strata, the glow on the rock, the gate's stone and the path (everything that never moves). */
function paintMassif(p, x0, x1, G, look) {
  const { w, h, cx, groundY, gateW, gateH, gx, gy } = G;
  for (let x = x0; x < x1; x++) {
    const r = ridge(x, w, h);
    for (let y = Math.max(0, r.y); y < groundY + 2; y++) {
      const depth = (y - r.y) / Math.max(1, groundY - r.y); // 0 at the ridge, 1 at the base
      const fromTop = y - r.py;
      let c;
      if (r.left) c = depth < 0.12 ? PAL.slate3 : depth < 0.5 ? PAL.slate2 : PAL.slate1;
      else c = depth < 0.12 ? PAL.slate2 : depth < 0.5 ? PAL.slate1 : PAL.slate0;
      if (r.left && depth >= 0.42 && depth < 0.58 && dith(x, y, Math.round((depth - 0.42) * 100))) c = PAL.slate1;
      if (!r.left && depth >= 0.42 && depth < 0.58 && dith(x, y, Math.round((depth - 0.42) * 100))) c = PAL.slate0;
      if (depth > 0.7 && dith(x, y, Math.round((depth - 0.7) * 40))) c = PAL.night;
      if (fromTop < h * (r.peak === 0 ? look.cap : look.shoulder) && y - r.y < look.depth) c = r.left ? PAL.bone : PAL.mist;
      if (r.peak === 0 && fromTop < h * (look.cap + 0.04) && y - r.y < look.depth + 2 && dith(x, y, 6)) c = r.left ? PAL.mist : PAL.slate3;
      p.px(x, y, c);
    }
    if (r.y >= 0 && r.y < groundY) p.px(x, r.y - 1, PAL.ink);
  }
  for (let k = 0; k < Math.round(w / 9); k++) {
    const sx = Math.floor(hash(k, 3) * w), r = ridge(sx, w, h), y0 = r.y + 3 + Math.floor(hash(k, 5) * 10);
    const len = 4 + Math.floor(hash(k, 9) * 8), dir = r.left ? 1 : -1;
    for (let t = 0; t < len; t++) { const x = sx + Math.round(t * 0.5) * dir, y = y0 + t; if (y < groundY - 6 && y > ridge(x, w, h).y + 2) p.px(x, y, r.left ? PAL.slate1 : PAL.night); }
  }
  for (let y = gy - gateH; y < groundY + 2; y++) for (let x = gx - gateW * 2; x < gx + gateW * 3; x++) {
    const dx = (x - cx) / (gateW * 1.7), dy = (y - (groundY - gateH * 0.45)) / (gateH * 1.25), d = dx * dx + dy * dy;
    if (d > 1 || y < ridge(x, w, h).y + 1) continue;
    if (d < 0.4 ? dith(x, y, 10) : d < 0.7 ? dith(x, y, 6) : dith(x, y, 2)) p.px(x, y, d < 0.4 ? PAL.ember1 : d < 0.7 ? PAL.umber2 : PAL.umber1);
  }
  p.rect(gx - 2, gy - 2, gateW + 4, gateH + 2, PAL.stone0);
  p.hl(gx - 2, gy - 2, gateW + 4, PAL.stone1); p.vl(gx - 2, gy - 2, gateH + 2, PAL.stone1);
  p.rect(gx - 3, gy - 4, gateW + 6, 2, PAL.stone1); p.hl(gx - 3, gy - 4, gateW + 6, PAL.mist);
  p.rect(gx, gy, gateW, gateH, PAL.ember0);
  p.px(gx, gy, PAL.stone0); p.px(gx + gateW - 1, gy, PAL.stone0);
  for (let y = gy + 1; y < gy + gateH; y++) for (let x = gx + 1; x < gx + gateW - 1; x++) {
    const u = (y - gy) / gateH;
    if (u > 0.35 && dith(x, y, Math.round((u - 0.35) * 26))) p.px(x, y, PAL.ember1);
  }
  p.rect(cx - (gateW >> 1) + 1, G.fb + 1, gateW - 2, 1, PAL.stone1);
  for (let y = groundY; y < h; y++) { const half = 2 + Math.round((y - groundY) * 0.6); for (let x = cx - half; x <= cx + half; x++) if (dith(x, y, 9)) p.px(x, y, PAL.stone0); }
  for (let i = 0; i < G.wins.length; i += 3) p.rect(G.wins[i] - 1, G.wins[i + 1] - 1, 4, 5, PAL.ink);
}

/** What moves on the massif: the Hearth's 2-frame flame, the window lights and the embers (frame 0 or 1). */
function paintLive(p, G, frame, sc) {
  const { w, h, cx, gateW, gateH, gy, fx, fb, fh } = G;
  for (let y = 0; y < fh; y++) {
    const half = Math.max(0, Math.round((1 - y / fh) * (gateW * 0.32)) - (y > fh * 0.6 && (frame + y) & 1 ? 1 : 0));
    const sway = y > fh * 0.5 ? (frame ? 1 : 0) : 0;
    for (let x = -half; x <= half; x++) {
      const core = Math.abs(x) < half * 0.5 && y < fh * 0.7;
      p.px(fx + x + sway, fb - y, core ? (y < fh * 0.35 ? PAL.bone : PAL.flame) : Math.abs(x) === half ? PAL.orange : PAL.gold);
    }
  }
  const day = sc.phase === 'day';
  for (let i = 0; i < G.wins.length; i += 3) {
    const x = G.wins[i], y = G.wins[i + 1], k = G.wins[i + 2];
    p.rect(x, y, 2, 3, day ? PAL.umber2 : (k + frame) % 3 === 0 ? PAL.orange : PAL.gold);
    p.px(x, y, day ? PAL.umber3 : PAL.flame);
  }
  for (let k = 0; k < 5; k++) { const ex = cx + Math.round((hash(k, 21 + frame) - 0.5) * gateW * 1.4), ey = gy - 3 - Math.floor(hash(k, 31) * gateH); if (ey > ridge(ex, w, h).y) p.px(ex, ey, k & 1 ? PAL.orange : PAL.gold); }
}

/** The foreground: a dark ridge of ground with the season's turf, and pine silhouettes on both sides. */
function paintFore(p, x0, x1, G, look) {
  const { h, cx, groundY, gateW } = G;
  for (let x = x0; x < x1; x++) {
    const top = groundY + Math.round(Math.sin(x * 0.13) * 1.5 + hash(x >> 2, 11) * 1.5) - (Math.abs(x - cx) < gateW ? 0 : 1);
    for (let y = top; y < h; y++) p.px(x, y, y === top ? look.turf : look.pineTop && y === top + 1 && dith(x, y, 8) ? PAL.slate3 : PAL.night);
    if (look.speck && Math.abs(x - cx) > 3 && hash(x, 41) < 0.12) p.px(x, top + 1, look.speck);
  }
  const pine = (bx, by, s) => {
    for (let y = 0; y < s * 3; y++) {
      const tier = y % s, half = Math.round(1 + tier * 0.7 + (y / s) * 1.2);
      for (let x = -half; x <= half; x++) {
        let c = x < 0 && tier < s - 1 ? look.pineLit : PAL.moss0;
        if (look.pineTop && tier === 0 && x <= 0) c = PAL.bone;
        else if (look.pineTop && tier === 1 && x < 0 && dith(bx + x, y, 8)) c = PAL.mist;
        p.px(bx + x, by - s * 3 + y, c);
      }
    }
    p.rect(bx, by - 1, 1, 2, PAL.umber0);
  };
  for (let k = Math.floor(x0 / 14) - 1; k < Math.ceil(x1 / 14) + 1; k++) {
    const x = Math.round((k + 0.5) * 14 + (hash(k, 2) - 0.5) * 8);
    if (Math.abs(x - cx) < gateW * 2.2 || x < x0 - 6 || x > x1 + 6) continue;
    pine(x, groundY + 3 + Math.floor(hash(k, 4) * 3), 4 + Math.floor(hash(k, 6) * 3));
  }
}

/** A fog band over the valley floor, periodic in x over w (so it tiles as it drifts). */
function paintFog(p, w, h, sc, groundY) {
  const c = sc.phase === 'night' ? PAL.slate1 : sc.phase === 'day' ? PAL.mist : PAL.slate3, top = groundY - h * 0.3;
  for (let x = 0; x < w; x++) {
    const wave = Math.sin((x / w) * TAU * 3) * 2.5 + Math.sin((x / w) * TAU * 7 + 1) * 1.5;
    for (let y = Math.floor(top); y < h; y++) {
      const lv = Math.round(((y - top) / (h - top)) * 11 + wave);
      if (lv > 0 && dith(x, y, Math.min(lv, 12))) p.px(x, y, c);
    }
  }
}

/** Snow, rain or ash at time t (s), placed by hash: whole px, the same at the same t. */
function paintPrecip(p, w, h, sc, t, sel = -1) {
  const kind = sc.precip;
  if (!kind) return;
  const area = w * h;
  if (kind === 'rain') {
    const n = Math.round((area / 160) * (sc.heavy ? 1.6 : 1)), v = sc.heavy ? 110 : 70, slant = sc.heavy ? 0.5 : 0.25, c = sc.phase === 'day' ? PAL.mist : PAL.slate3;
    for (let k = 0; k < n; k++) {
      if (sel >= 0 && (k & 1) !== sel) continue;
      const fall = hash(k, 101) * h + t * v * (0.8 + 0.4 * hash(k, 103)), y = Math.floor(mod(fall, h + 4)) - 3;
      const x = Math.floor(mod(hash(k, 105) * w - fall * slant, w));
      p.px(x, y, c); p.px(x - (slant > 0.4 ? 1 : 0), y + 1, c); p.px(x - (slant > 0 ? 1 : 0), y + 2, PAL.shallow);
    }
    return;
  }
  const snow = kind.startsWith('snow'), light = kind.endsWith('-light');
  const n = Math.round((area / 90) * (light ? 0.5 : 1) * (sc.heavy ? 2 : 1));
  const v = snow ? (sc.heavy ? 16 : 5) : 2.5, drift = snow ? (sc.heavy ? -9 : -0.8) : -0.6;
  const c0 = snow ? PAL.bone : PAL.stone1, c1 = snow ? PAL.mist : PAL.umber3;
  for (let k = 0; k < n; k++) {
    if (sel >= 0 && (k & 1) !== sel) continue;
    const sp = 0.7 + 0.6 * hash(k, 111), fall = hash(k, 113) * h + t * v * sp;
    const y = Math.floor(mod(fall, h));
    const x = Math.floor(mod(hash(k, 115) * w + t * drift * sp + ((Math.floor(fall / 6) + k) & 1), w));
    p.px(x, y, (k & 3) === 0 ? c1 : c0);
    if (!snow && k % 23 === 0) p.px(x, y, PAL.gold); // a live ember now and then in the ash
  }
}

/** The motion of precipitation sheet j (0 far, 1 near) in px/s: [vx, vy]. */
function sheetVel(sc, j) {
  const f = j ? 1.15 : 0.85;
  if (sc.precip === 'rain') { const v = (sc.heavy ? 110 : 70) * f; return [-v * (sc.heavy ? 0.5 : 0.25), v]; }
  if (sc.precip && sc.precip.startsWith('snow')) return [(sc.heavy ? -9 : -0.8) * f, (sc.heavy ? 16 : 5) * f];
  return [-0.6 * f, 2.5 * f];
}

const AMP = Object.freeze({ far: 1, near: 2, massif: 3, fore: 5 }), M = 6, SWAY = 48;

/** Paint the whole scene at t = 0 (see the header). */
export function paintTitle(p, w, h, frame = 0, opts = {}) {
  const sc = titleScene(opts || {}), C = colours(sc), G = geo(w, h), tp = tinted(p, sc);
  paintSky(p, w, h, sc, C);
  if (sc.aurora) paintAurora(p, w, h, 0);
  for (const c of cloudList(w, h, sc)) paintCloud(p, cloudX(c, w, 0), c[1], c[0], C.cloud);
  paintFar(p, 0, w, h, 0, sc, C, G.groundY);
  paintFar(p, 0, w, h, 1, sc, C, G.groundY);
  paintMassif(tp, 0, w, G, sc.look);
  p.fs = null;
  paintLive(p, G, frame, sc);
  paintFore(tp, 0, w, G, sc.look);
  p.fs = null;
  if (sc.fog) paintFog(p, w, h, sc, G.groundY);
  paintPrecip(p, w, h, sc, 0);
}

// ---- the live title --------------------------------------------------------------------------------------------
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Bake the layers of a scene at w x h native px. */
function bakeLayers(w, h, sc) {
  const t0 = performance.now(), C = colours(sc), G = geo(w, h), W = w + 2 * M;
  const layer = (cw, ch, ox, fn) => { const c = canvasOf(cw, ch); fn(new Px(c.getContext('2d'), ox, 0)); return c; };
  const L = { w, h, sc, C, G };
  L.sky = layer(w, h, 0, (p) => paintSky(p, w, h, sc, C));
  L.aurora = sc.aurora ? [0, 1, 2, 3].map((f) => layer(w, h, 0, (p) => paintAurora(p, w, h, f))) : null;
  L.clouds = [0, 1, 2].map((k) => layer(CLOUDS[k][0] + 2, CLOUDS[k][1] + 4, 0, (p) => paintCloud(p, 1, 1, k, C.cloud)));
  L.cloudList = cloudList(w, h, sc);
  L.far = layer(W, h, M, (p) => paintFar(p, -M, w + M, h, 0, sc, C, G.groundY));
  L.near = layer(W, h, M, (p) => paintFar(p, -M, w + M, h, 1, sc, C, G.groundY));
  L.massif = layer(W, h, M, (p) => paintMassif(tinted(p, sc), -M, w + M, G, sc.look));
  L.fore = layer(W, h, M, (p) => paintFore(tinted(p, sc), -M, w + M, G, sc.look));
  L.fog = sc.fog ? layer(w, h, 0, (p) => paintFog(p, w, h, sc, G.groundY)) : null;
  L.live = [0, 1].map((f) => layer(W, h, M, (p) => paintLive(p, G, f, sc)));
  L.precip = sc.precip ? [0, 1].map((j) => layer(w, h, 0, (p) => paintPrecip(p, w, h, sc, 0, j))) : null;
  L.vel = sc.precip ? [sheetVel(sc, 0), sheetVel(sc, 1)] : null;
  L.stars = [];
  if (sc.phase === 'night' && !sc.overcast) for (let k = 0; k < 12; k++) L.stars.push(Math.floor(hash(k * 7, 81) * w), Math.floor(hash(k * 7, 83) * h * 0.55));
  L.bake = +(performance.now() - t0).toFixed(2);
  return L;
}

/** Compose one frame at t seconds (t = 0: the still scene). */
function compose(g, L, t, p) {
  const { w, h } = L;
  const pan = t ? Math.sin((t * TAU) / SWAY) : 0, off = (a) => Math.round(pan * a);
  const frame = t ? Math.floor(t / 0.48) & 1 : 0;
  p.fs = null; p.ox = 0;
  g.clearRect(0, 0, w, h);
  g.drawImage(L.sky, 0, 0);
  if (t) for (let i = 0; i < L.stars.length; i += 2) if ((Math.floor(t * 1.5) + i * 3) % 7 === 0) p.px(L.stars[i], L.stars[i + 1], PAL.slate1);
  if (L.aurora) g.drawImage(L.aurora[t ? Math.floor(t * 2) & 3 : 0], 0, 0);
  for (const c of L.cloudList) g.drawImage(L.clouds[c[0]], cloudX(c, w, t) - 1, c[1] - 1);
  g.drawImage(L.far, off(AMP.far) - M, 0);
  g.drawImage(L.near, off(AMP.near) - M, 0);
  g.drawImage(L.massif, off(AMP.massif) - M, 0);
  g.drawImage(L.live[frame], off(AMP.massif) - M, 0);
  g.drawImage(L.fore, off(AMP.fore) - M, 0);
  if (L.fog) { const fx = mod(Math.floor(t * 0.5), w); g.drawImage(L.fog, fx, 0); g.drawImage(L.fog, fx - w, 0); }
  if (L.precip) for (let j = 0; j < 2; j++) {
    const dx = mod(Math.floor(t * L.vel[j][0]), w), dy = mod(Math.floor(t * L.vel[j][1]), h), sh = L.precip[j];
    g.drawImage(sh, dx, dy); g.drawImage(sh, dx - w, dy); g.drawImage(sh, dx, dy - h); g.drawImage(sh, dx - w, dy - h);
  }
}

/** The native pixel size for a box of css w x h at dpr: one art pixel = k device px (k a whole number, about 3 css px). */
function nativeOf(cw, ch, dpr) {
  const k = Math.max(2, Math.round(3 * dpr));
  return { k, w: Math.max(32, Math.ceil((cw * dpr) / k)), h: Math.max(24, Math.ceil((ch * dpr) / k)) };
}

/** Fill host with the live title canvas (see the header). */
export function mountTitleArt(host, opts = {}) {
  const c = document.createElement('canvas');
  c.className = 'ec-title-art';
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:absolute;left:50%;bottom:0;image-rendering:pixelated;image-rendering:crisp-edges;';
  host.appendChild(c);
  let size = null, timer = 0, ro = null, L = null, p = null, still = false, scene = titleScene(opts || {});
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
      c.style.transform = 'translateX(-50%)';
    }
    if (!L || L.sc.key !== scene.key) { L = bakeLayers(n.w, n.h, scene); p = new Px(c.getContext('2d')); }
    return true;
  };
  /** Draw the frame at t s (0: the still scene); returns the compose time in ms. */
  const drawAt = (t) => {
    if (!layout()) return 0;
    const a = performance.now();
    compose(c.getContext('2d'), L, t, p);
    const ms = performance.now() - a;
    times[frames++ % times.length] = ms;
    return ms;
  };
  const draw = () => { still = reduce(); drawAt(still ? 0 : (performance.now() - t0) / 1000); };
  draw();
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => { size = null; draw(); }); ro.observe(host); }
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

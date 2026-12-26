// Depth, season and weather ambience, and the hold's adaptive score (owner C; EMBERCROWN-FORTRESS.md 8.6, Stage Z4;
// EMBERCROWN-WORLD.md 6.6, step W5.7). A quiet Web Audio soundscape under the colony. No samples: every bed is a
// noise or oscillator graph with its own numbers.
//
// 1. The band bed follows the VIEWED level band and the season (Z4; ambienceBand, ambienceParams):
//      surface  a soft air tone; soil a muffled hush; stone a deep hum; caverns an open teal hum; ember a growling drone
//    changing band or season crossfades beds over 2.5 s.
// 2. Weather beds (6.6), persistent noise channels made when first needed and dropped 6 s after they fall silent:
//      wind     gain and filter from the director's wind speed and gusts (ATMOS.out.wind, .gust)
//      drizzle  light rain;  storm  heavy rain (rain x wind)
//    and the local beds, weighted by what is on screen and by zoom, each with one StereoPanner panned by the screen x
//    of the nearest source (updated with the tick, 4 Hz):
//      water    river, lake and marsh tiles and standing water in view;  fire  open flames in view;
//      forge    lit flues in view (the glow layer's list: forges, kilns, the Hearth)
// 3. Sparse events: birds (the dawn chorus peaks 05:00-08:00), gusts, crickets on Highsun nights, owls, frogs near
//    fen or marsh after rain, thunder (a synth crack plus a low rumble: on the sim's lightning cue and at random in a
//    storm), cavern drips, trickles of earth, ember crackle, steam hiss, a muffled cough when foul air is high in view.
// 4. The score (audio.js, vertical layers): the base is the season theme; pulse follows work and bustle; tension a
//    threat on its way or a front forecast; night the clock; depth the view level (deeper levels drop the high voices).
//    Stingers: season turn, first snow of the year, storm warning, birth, death, a great beast. Crossfade over 2 bars.
// 5. Battery saver (setSaver): music stays off, and the ambience runs at half rate (2 Hz ticks, half the events).
// 6. v0.8 SND (docs/FEATURES-v08.md F9): the score is composed for this hold (audio.js setHold(seed, season)); the theme
//    follows the VIEWED band (scoreTheme: surface and soil the season's theme, stone, caverns, ember their own); the
//    tension layer and the war theme follow only threats the hold has sighted (dangerOf: the queue's sighted and
//    imminent entries, as the threat chip shows them, raids on the map with foes left, a great beast on the map; never
//    the unseen arrivals). The war theme plays while foes are on the map and resolves over 4 bars once they are gone.
//    A weather front no longer raises the tension layer (it keeps its storm stinger).
//
// API:
//   ambienceBand(rel, band)        -> 'surface' | 'soil' | 'stone' | 'caverns' | 'ember' (pure; band: the level row)
//   ambienceParams(kind, season)   -> the band bed's numbers (pure, tests)
//   newScene(), sceneOf(s, r, out) -> the soundscape inputs read from saved state and the renderer (pure reads)
//   bedTargets(scene, out), eventRates(scene, saver, out), musicLayers(scene, out), seasonTheme(season)   (pure)
//   scoreTheme(kind, season), dangerOf(s, out)   (pure; v0.8 SND)
//   new Ambience(engine)           .setEnabled(on), .setLevel(v), .setSaver(on), .setMusic(on),
//                                  .tick(kind, season, scene?), .stop(); .st counters (tests, the frame log)
// Render-time only: nothing here writes sim state; the event timing uses its own LCG, never the sim RNG.

import { TILE, W, H, PLANE, D, zS, TER, TER_WATER } from '../../game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_YEAR, seasonOf } from '../../game/core/time.js';
import { SEASON_KEYS, DEPTH_KEYS, BAND_KEYS } from './themes.js';
// ---- v0.9 ATM (atmospherics) ----
import { machineSound } from './machines.js';   // v0.10.1 MART (machine sounds)
import { alchSound } from './alchemy.js';   // v0.10.3 AART (mixtures)
import { airOf } from '../../game/world/air.js';

export const AMBIENCE_KINDS = Object.freeze(['surface', 'soil', 'stone', 'caverns', 'ember']);
const FADE = 2.5;

/** The ambience kind of a relative level (z - zS) and its band row (js/data/levels.js). */
export function ambienceBand(rel, band) {
  if (rel >= 0) return 'surface';
  if (band && band.id === 'ember') return 'ember';
  if (band && band.cavern) return 'caverns';
  if (band && band.soil) return 'soil';
  return 'stone';
}

const BASE = {
  surface: { nType: 'bandpass', nF: 520, nQ: 0.6, nGain: 0.32, drone: 0, dGain: 0, ev: 'bird', evPerMin: 7 },
  soil: { nType: 'lowpass', nF: 260, nQ: 0.7, nGain: 0.2, drone: 55, dGain: 0.05, ev: 'trickle', evPerMin: 3 },
  stone: { nType: 'lowpass', nF: 140, nQ: 0.8, nGain: 0.14, drone: 41, dGain: 0.09, ev: 'drip', evPerMin: 4 },
  caverns: { nType: 'bandpass', nF: 330, nQ: 1.4, nGain: 0.12, drone: 49, dGain: 0.08, ev: 'drip', evPerMin: 11 },
  ember: { nType: 'lowpass', nF: 180, nQ: 1.1, nGain: 0.18, drone: 36.7, dGain: 0.14, ev: 'crackle', evPerMin: 16 },
};
/** The scene numbers of an ambience kind in a season (0 Thaw, 1 Highsun, 2 Ashfall, 3 Deepcold). */
export function ambienceParams(kind, season = 0) {
  const p = { ...(BASE[kind] || BASE.stone) }, se = ((season | 0) % 4 + 4) % 4;
  if (kind === 'surface') {
    if (se === 2) { p.nF = 420; p.evPerMin = 2; }                               // Ashfall: lower, fewer birds
    if (se === 3) { p.nF = 760; p.nQ = 0.9; p.nGain = 0.42; p.ev = 'gust'; p.evPerMin = 3; }   // Deepcold: a cold wind
    if (se === 1) p.evPerMin = 10;                                               // Highsun: the busiest song
  } else if (kind === 'soil' || kind === 'stone') {
    if (se === 0) p.evPerMin += 2;                                               // Thaw: the melt seeps down
    if (se === 3) p.evPerMin = Math.max(1, p.evPerMin - 2);                      // Deepcold: the drips freeze
  }
  p.season = se; p.kind = kind in BASE ? kind : 'stone';
  return p;
}

// ---- the soundscape inputs (6.6) -------------------------------------------------------------------------------
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const LETTER_FRONTS = Object.freeze({ storm: 1, blizzard: 1 });
const SHOW_H = 24;   // weather.js FR.showH: a front is known 24 h before it arrives
// v1 stand-ins when the renderer's director is absent (tests, a headless shell): [rain, snow, wind, fog]
const KIND_ROW = Object.freeze({
  clear: [0, 0, 0.2, 0], rain: [0.6, 0, 0.45, 0], snow: [0, 0.6, 0.5, 0], storm: [1, 0, 0.85, 0], blizzard: [0, 1, 0.9, 0],
  fog: [0, 0, 0.05, 0.8], coldsnap: [0, 0, 0.35, 0], drought: [0, 0, 0.25, 0], heatwave: [0, 0, 0.1, 0], ashfall: [0, 0, 0.25, 0.15],
});

/** A zeroed scene record (reused by the Ambience every tick). */
export function newScene() {
  return {
    kind: 'surface', season: 0, hour: 12, year: 0, night: 0, surface: 1, depth: 0, strategic: 0,
    wind: 0, gust: 1, rain: 0, snow: 0, storm: 0, fog: 0, wet: 0, fen: 0,
    water: 0, waterPan: 0, fire: 0, firePan: 0, forge: 0, forgePan: 0, steam: 0, foul: 0,
    tension: 0, bustle: 0, front: '', frontKey: -1, kids: 0, dead: 0, beast: 0, ok: 0,
    seed: 0, war: 0, foes: 0,   // v0.8 SND: the hold's seed, a sighted foe on the map, how many
    band: '',   // v0.8 W4-SHIP: the viewed level band's id (js/data/levels.js), for the Reach's theme
    atm2: 0,    // v0.9 ATM: 1 while ATMOS2 is on (weather heard muffled under a ceiling, thunder rumbles below)
  };
}

const VIEW_SAMPLES = 320;
/**
 * Fill `out` from saved state `s` and the renderer `r` (r.ctx.atmos = the director's ATMOS.out, r.view in world units,
 * r.viewZ, r.d3, r.glow). Reads only. Without a renderer the weather comes from the saved record's kind.
 */
export function sceneOf(s, r = null, out = newScene()) {
  out.ok = s ? 1 : 0;
  if (!s) return out;
  const tick = s.tick | 0;
  out.hour = (tick % TICKS_PER_DAY) / TICKS_PER_HOUR;
  out.season = seasonOf(tick);
  out.year = Math.floor(tick / (TICKS_PER_DAY * DAYS_PER_YEAR));
  const A = r && r.ctx && r.ctx.atmos;
  const wx = s.colony && s.colony.world && s.colony.world.weather;
  if (A) {
    out.wind = clamp01(A.wind); out.gust = A.gust; out.rain = clamp01(A.rain); out.snow = clamp01(A.snowFall);
    out.fog = clamp01(A.fog); out.wet = clamp01(A.wet); out.night = clamp01(A.night);
    out.depth = A.rel < 0 ? -A.rel : 0; out.surface = A.rel >= 0 ? 1 : 0; out.strategic = A.strategic ? 1 : 0;
  } else {
    const k = wx && wx.kind && (typeof wx.until !== 'number' || tick < wx.until) ? wx.kind : 'clear', row = KIND_ROW[k] || KIND_ROW.clear;
    out.rain = row[0]; out.snow = row[1]; out.wind = wx && wx.v >= 2 && wx.wind ? (wx.wind[1] | 0) / 255 : row[2];
    out.fog = wx && wx.v >= 2 && typeof wx.fog === 'number' ? wx.fog / 255 : row[3];
    out.wet = wx && wx.v >= 2 && typeof wx.wet === 'number' ? wx.wet / 255 : out.rain > 0 ? 0.5 : 0;
    out.gust = 1;
    const h = out.hour; out.night = h < 5 || h >= 21 ? 1 : 0;
    const rel = r && typeof r.viewZ === 'number' && r.d3 ? r.viewZ - zS : 0;
    out.depth = rel < 0 ? -rel : 0; out.surface = rel >= 0 ? 1 : 0; out.strategic = 0;
  }
  out.storm = clamp01((out.rain - 0.5) * 2) * clamp01((out.wind - 0.4) / 0.4);
  // the front: forecast (24 h ahead) or in force (the storm stinger; v0.8 SND: no longer the tension layer)
  out.front = ''; out.frontKey = -1;
  const f = wx && wx.v >= 2 ? wx.front : null;
  if (f && typeof f.arrive === 'number' && tick >= f.arrive - SHOW_H * TICKS_PER_HOUR && tick < f.leave) { out.front = f.k; out.frontKey = f.arrive | 0; }
  // threats (v0.8 SND): only what the hold has sighted
  out.seed = (s.seed >>> 0) || 0;
  dangerOf(s, out);
  // births and deaths (stingers)
  const fam = s.colony && s.colony.family;
  out.kids = fam && fam.kids ? fam.kids.length : 0;
  let dead = 0;
  const col = s.col || [];
  for (let k = 0; k < col.length; k++) { const c = col[k]; if (c && c.hp && c.hp.dead) dead++; }
  out.dead = dead;
  out.fen = s.biome === 'fen' || (s.realm && s.realm.biome === 'fen') ? 1 : 0;
  localSources(s, r, out);
  return out;
}

/**
 * v0.8 SND: the danger the hold can see (reads only): out.tension 0-1 (a threat sighted 0.55, imminent 0.85, foes on
 * the map 1, fleeing 0.7), out.war (1 while a sighted foe is on the map), out.foes (how many), out.beast (a great beast
 * on the map). The queue's unseen stages ('queued', and a legacy hold's 'omen') never count: the arrivals stay secret.
 */
export function dangerOf(s, out = {}) {
  let t = 0, war = 0, foes = 0;
  const q = s && s.st && s.st.queue;
  if (q) for (let k = 0; k < q.length; k++) { const e = q[k]; if (!e) continue; if (e.stage === 'sighted') t = Math.max(t, 0.55); else if (e.stage === 'imminent') t = Math.max(t, 0.85); }
  const raids = (s && s.raids) || [];
  for (let k = 0; k < raids.length; k++) {
    const r = raids[k];
    if (!r || (r.stage !== 'active' && r.stage !== 'retreat')) continue;
    const n = r.members ? r.members.length : 0;
    if (n <= 0) continue;
    foes += n; war = 1; t = Math.max(t, r.stage === 'active' ? 1 : 0.7);
  }
  const beast = s && s.st && s.st.gb && s.st.gb.on ? 1 : 0;
  if (beast) { war = 1; t = 1; if (!foes) foes = 1; }
  out.tension = t; out.war = war; out.foes = foes; out.beast = beast;
  return out;
}

/** The on-screen local sources: water, fire and forges (gain 0-1, pan of the nearest), steam and foul air. */
function localSources(s, r, out) {
  out.water = out.fire = out.forge = out.steam = out.foul = 0; out.waterPan = out.firePan = out.forgePan = 0;
  const v = r && r.view;
  if (!v || !(v.x1 > v.x0)) return;
  const z = r.d3 ? r.viewZ | 0 : 0, base = D > 1 ? z * PLANE : 0;
  const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2, hw = Math.max(1, (v.x1 - v.x0) / 2), hh = Math.max(1, (v.y1 - v.y0) / 2);
  const zoomW = out.strategic ? 0.5 : 1;
  // weight of a source at (x, y): 1 on screen, falling off beyond it
  const near = (x, y) => { const dx = Math.max(0, Math.abs(x - cx) - hw), dy = Math.max(0, Math.abs(y - cy) - hh); return 1 / (1 + Math.hypot(dx, dy) / (6 * TILE)); };
  const panOf = (x) => Math.max(-1, Math.min(1, (x - cx) / hw)) * 0.8;
  // fire: the saved flame list [[tile, heat, fuel]]
  const fire = s.colony && s.colony.world && s.colony.world.fire;
  if (fire && fire.length) {
    let sum = 0, best = 1e18, bx = cx;
    for (let k = 0; k < fire.length; k++) {
      const i = fire[k][0] | 0;
      if (D > 1 && ((i / PLANE) | 0) !== z) continue;
      const p = i % PLANE, x = ((p % W) + 0.5) * TILE, y = (((p / W) | 0) + 0.5) * TILE, w = near(x, y);
      if (w < 0.15) continue;
      sum += w; const d = (x - cx) * (x - cx) + (y - cy) * (y - cy); if (d < best) { best = d; bx = x; }
    }
    out.fire = clamp01(sum / 6) * zoomW; out.firePan = panOf(bx);
  }
  // forges: the glow layer's lit flues on this level (world units)
  const g = r.glow;
  if (g && g.nf > 0 && g.fx) {
    let sum = 0, best = 1e18, bx = cx;
    for (let k = 0; k < g.nf; k++) {
      const x = g.fx[k], y = g.fy[k], w = near(x, y);
      if (w < 0.15) continue;
      sum += w; const d = (x - cx) * (x - cx) + (y - cy) * (y - cy); if (d < best) { best = d; bx = x; }
    }
    out.forge = clamp01(sum / 3) * zoomW; out.forgePan = panOf(bx);
  }
  if (g && g.st) out.steam = clamp01((g.st.steam | 0) / 4);
  // water and marsh: a coarse sample of the view's tiles
  const L = s.L, ter = L && L.terrain, fl = L && L.fluid;
  if (ter) {
    const tx0 = Math.max(0, Math.floor(v.x0 / TILE)), tx1 = Math.min(W - 1, Math.floor(v.x1 / TILE));
    const ty0 = Math.max(0, Math.floor(v.y0 / TILE)), ty1 = Math.min(H - 1, Math.floor(v.y1 / TILE));
    const area = Math.max(1, (tx1 - tx0 + 1) * (ty1 - ty0 + 1)), step = Math.max(1, Math.ceil(Math.sqrt(area / VIEW_SAMPLES)));
    let n = 0, wet = 0, marsh = 0, best = 1e18, bx = cx;
    for (let y = ty0; y <= ty1; y += step) for (let x = tx0; x <= tx1; x += step) {
      const i = base + y * W + x, t = ter[i];
      n++;
      const isW = TER_WATER[t] === 1 || (fl && (fl[i] & 7) >= 2 && !(fl[i] & 8));
      if (t === TER.MARSH) marsh++;
      if (!isW) continue;
      wet++;
      const wx = (x + 0.5) * TILE, wy = (y + 0.5) * TILE, d = (wx - cx) * (wx - cx) + (wy - cy) * (wy - cy);
      if (d < best) { best = d; bx = wx; }
    }
    if (n) { out.water = clamp01((wet / n) * 2.5) * zoomW; out.waterPan = panOf(bx); if (marsh / n > 0.04) out.fen = 1; }
  }
  // foul air: the worst air in view, by cell of 16 x 16 tiles (air.js airOf; AIR.levels warn 64 .. worse 160)
  const a = airOf(s);
  if (a && a.foul && a.foul.length) {
    const CW = W >> 4, CH = H >> 4;
    const c0 = Math.max(0, Math.floor(v.x0 / TILE) >> 4), c1 = Math.min(CW - 1, Math.floor(v.x1 / TILE) >> 4);
    const r0 = Math.max(0, Math.floor(v.y0 / TILE) >> 4), r1 = Math.min(CH - 1, Math.floor(v.y1 / TILE) >> 4);
    let worst = 0;
    for (let cy2 = r0; cy2 <= r1; cy2++) for (let cx2 = c0; cx2 <= c1; cx2++) { const c = (z * CH + cy2) * CW + cx2; if (c < a.foul.length && a.foul[c] > worst) worst = a.foul[c]; }
    out.foul = clamp01((worst - 64) / 96);
  }
}

// ---- the mix (pure) ----------------------------------------------------------------------------------------------
/** The persistent noise beds: [filter type, Q]. */
export const BEDS = Object.freeze(['wind', 'drizzle', 'storm', 'water', 'fire', 'forge']);
const BED_DEF = Object.freeze({
  wind: ['bandpass', 0.7], drizzle: ['highpass', 0.5], storm: ['lowpass', 0.5],
  water: ['bandpass', 0.9], fire: ['bandpass', 0.6], forge: ['lowpass', 1.2],
});
/**
 * The target of every bed: out[name] = { g (gain), f (filter Hz), pan }. Weather beds are heard on the surface only
 * (a faint wind at the top of the soil band); fog muffles the filters.
 */
export function bedTargets(sc, out = {}) {
  for (const k of BEDS) if (!out[k]) out[k] = { g: 0, f: 1000, pan: 0 };
  const sky = sc.surface ? 1 : sc.depth <= 1 ? 0.25 : 0, muff = 1 - 0.4 * sc.fog;
  const w = sc.wind, gust = 0.7 + 0.3 * (sc.gust || 1);
  out.wind.g = sky * (0.05 + 0.5 * w * gust) * (sc.surface ? 1 : 0.6); out.wind.f = (280 + 900 * w * gust) * muff * (sc.surface ? 1 : 0.5); out.wind.pan = 0;
  out.drizzle.g = sky * 0.32 * sc.rain * (1 - sc.storm); out.drizzle.f = 2600 * muff; out.drizzle.pan = 0;
  out.storm.g = sky * 0.55 * sc.storm; out.storm.f = (900 + 900 * sc.storm) * muff; out.storm.pan = 0;
  out.water.g = 0.28 * sc.water * (1 + 0.5 * sc.wet); out.water.f = 700 + 500 * sc.water; out.water.pan = sc.waterPan;
  out.fire.g = 0.34 * sc.fire; out.fire.f = 420 + 300 * sc.fire; out.fire.pan = sc.firePan;
  out.forge.g = 0.3 * sc.forge; out.forge.f = 200 + 120 * sc.forge; out.forge.pan = sc.forgePan;
  if (!sc.surface && sc.depth <= 2) {   // v0.9 ATM: the weather through the rock near the surface, muffled
    const near = sc.depth <= 1 ? 0.35 : 0.15;
    out.drizzle.g = near * 0.32 * sc.rain * (1 - sc.storm); out.drizzle.f = 600;
    out.storm.g = near * 0.55 * sc.storm; out.storm.f = 320;
    out.wind.f = Math.min(out.wind.f, 260);
  }
  return out;
}

/** The dawn chorus: 1 outside 05:00-08:00, rising to 4 at 06:30. */
const chorus = (h) => (h >= 5 && h < 8 ? 1 + 3 * (1 - Math.abs(h - 6.5) / 1.5) : 1);
/** Event rates (per minute) of the scene; Battery saver halves every one. */
export const EVENT_KINDS = Object.freeze(['bird', 'gust', 'cricket', 'owl', 'frog', 'thunder', 'drip', 'trickle', 'crackle', 'hiss', 'cough']);
export function eventRates(sc, saver = false, out = {}) {
  for (const k of EVENT_KINDS) out[k] = 0;
  const se = sc.season & 3, dry = 1 - sc.rain;
  if (sc.surface) {
    const birds = [7, 10, 2, 0][se];
    out.bird = birds * chorus(sc.hour) * (1 - sc.night) * dry * (1 - 0.7 * sc.wind) * (1 - 0.5 * sc.fog);
    out.gust = (se === 3 ? 3 : 0) + 3 * sc.wind;
    if (se === 1) out.cricket = 14 * sc.night * dry;
    if (sc.night > 0.6 && sc.rain < 0.3) out.owl = 1.2 * sc.night;
    if (sc.fen && se !== 3 && sc.wet > 0.3) out.frog = 8 * sc.wet * (0.7 + 0.8 * sc.night);
    out.thunder = sc.storm > 0.3 ? 1.5 * sc.storm : 0;
  } else {
    const p = ambienceParams(sc.kind, se);
    if (p.ev in out) out[p.ev] = p.evPerMin;
    if (sc.depth <= 2 && sc.storm > 0.3) out.thunder = 0.6 * sc.storm;   // v0.9 ATM: a rumble through the rock
  }
  out.hiss = 6 * sc.steam;
  out.cough = 2 * sc.foul;
  if (saver) for (const k of EVENT_KINDS) out[k] *= 0.5;
  return out;
}

const THEME_OF = SEASON_KEYS;
/** The season's theme (audio/themes.js SCORE). */
export const seasonTheme = (season) => THEME_OF[((season | 0) % 4 + 4) % 4];
/** v0.8 SND: the theme of a viewed band (ambienceBand) in a season: the surface and the soil follow the season. */
// v0.8 W4-SHIP (glue): band, the viewed level band's id, picks a cavern's own theme (the Reach: 'reach', the caverns'
// theme at a lower register); the Hollows and the Mere play 'caverns', the ember band 'ember'.
export const scoreTheme = (kind, season, band = '') => (kind === 'caverns' && band && BAND_KEYS[band]) || DEPTH_KEYS[kind] || seasonTheme(season);
/**
 * The score's layers from the scene: { mode, pulse, tension, night, depth, intensity, war } (0-1 each). mode: the war
 * theme while a sighted foe is on the map, else the viewed band's theme. depth: the soil band muffles the season's
 * theme (the deeper bands have their own, already low, themes).
 */
export function musicLayers(sc, out = {}) {
  out.war = sc.war ? 1 : 0;
  out.mode = out.war ? 'war' : scoreTheme(sc.kind, sc.season, sc.band);
  out.night = clamp01(sc.night);
  out.pulse = clamp01(0.25 + 0.75 * sc.bustle) * (1 - 0.6 * out.night);
  out.tension = clamp01(sc.tension);
  out.depth = sc.kind === 'soil' ? 0.6 : 0;
  out.intensity = 0.6 * out.tension;
  return out;
}

// ---- the player ------------------------------------------------------------------------------------------------------
const DROP_AFTER = 6;   // seconds a silent bed is kept before its nodes are released
export class Ambience {
  constructor(engine) {
    this.eng = engine; this.on = false; this.level = 1; this.key = ''; this.bed = null; this.old = [];
    this.out = null; this.p = null; this.lastTick = 0; this.seed = 0x2f6e2b1;
    this.saver = false; this.musicOn = true;
    this.scene = newScene(); this.tg = {}; this.rates = {}; this.lay = {}; this.ch = {}; this.next = {};
    this.prev = null; this.stateRef = null; this.snowYear = -1; this.bustle = 0;
    this.st = { ticks: 0, events: 0, beds: 0, made: 0, dropped: 0, stings: 0, thunder: 0 };
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  get ctx() { return this.eng && this.eng.ctx; }
  bus() {
    const c = this.ctx;
    if (!c || !this.eng.master) return null;
    if (this.out && this.out.context && this.out.context !== c) this.out = null;   // a rebuilt engine
    if (!this.out) { this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(this.eng.master); }
    return this.out;
  }
  setEnabled(on) {
    this.on = !!on;
    const o = this.bus();
    if (o) o.gain.setTargetAtTime(this.on ? 0.22 * this.level : 0, this.ctx.currentTime, 0.4);
    if (!this.on) { this.drop(); this.key = ''; this.prev = null; this.quiet(); }
  }
  /** v: the music volume (0..1). */
  setLevel(v) { this.level = Math.max(0, Math.min(1, +v || 0)); this.setEnabled(this.on); }
  /** Battery saver (6.6): the music stays off and the ambience runs at half rate. */
  setSaver(on) { this.saver = !!on; if (this.saver) this.quiet(); }
  /** The score on or off (the ambience goes on either way). */
  setMusic(on) { this.musicOn = on !== false; if (!this.musicOn) this.quiet(); }
  quiet() { if (this.eng && this.eng.mode !== 'silent' && this.eng.setMode) this.eng.setMode('silent'); }
  /** Call every frame (cheap: it works 4 times a second, 2 under Battery saver). scene: tests pass one. */
  tick(kind, season, scene = null, band = '') {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    // the score is pumped while it plays or while decks still fade out (they are released by the pump)
    const e = this.eng;
    if (e.update && (e.mode !== 'silent' || (e.decks && e.decks.length))) e.update();
    machineSound.tick(e, e.r && e.r.view, this.saver);   // v0.10.1 MART: machines in view (effects volume, not the ambience's)
    alchSound.tick(e, e.r && e.r.view);   // v0.10.3 AART: flasks, clouds and changes in view
    if (!this.on) return;
    const music = this.musicOn && !this.saver;
    const now = c.currentTime;
    if (now - this.lastTick < (this.saver ? 0.5 : 0.25)) return;
    const dt = this.lastTick ? Math.min(2, now - this.lastTick) : 0;
    this.lastTick = now; this.st.ticks++;
    const key = `${kind}|${season | 0}`;
    if (key !== this.key) { this.key = key; this.p = ambienceParams(kind, season); this.swap(now); }
    this.old = this.old.filter((b) => { if (now > b.end) { b.stop(); return false; } return true; });
    // the scene: from the colony's state and renderer, or the test's record
    const r = this.eng.r || null, s = r && r.state;
    let sc = scene;
    if (!sc) { sc = this.scene; if (s) sceneOf(s, r, sc); else { sc.ok = 0; sc.surface = kind === 'surface' ? 1 : 0; sc.season = season | 0; } }
    sc.kind = kind; sc.surface = kind === 'surface' ? 1 : 0;
    if (!scene) sc.band = band || '';   // v0.8 W4-SHIP
    this.bustle = this.eng.takeBustle ? Math.min(1, this.bustle * Math.exp(-dt / 20) + this.eng.takeBustle() / 12) : 0;
    if (!scene) sc.bustle = this.bustle;
    this.beds(sc, now);
    this.events(sc, now);
    if (music) this.score(sc, s);
    else this.quiet();
    this.cues(sc, now);
  }
  /** The weather and local beds toward their targets; a bed silent for DROP_AFTER s is released. */
  beds(sc, now) {
    const T = bedTargets(sc, this.tg), o = this.bus(), c = this.ctx;
    if (!o) return;
    let n = 0;
    for (const k of BEDS) {
      const t = T[k], g = t.g;
      let ch = this.ch[k];
      if (!ch && g > 0.004) { ch = this.ch[k] = makeChannel(c, o, this.eng.noise, BED_DEF[k], now); this.st.made++; }
      if (!ch) continue;
      n++;
      ch.gain.gain.setTargetAtTime(g, now, 1.2);
      ch.filter.frequency.setTargetAtTime(Math.max(40, t.f), now, 0.6);
      if (ch.pan) ch.pan.pan.setTargetAtTime(t.pan, now, 0.15);
      if (g > 0.004) ch.quietSince = -1;
      else if (ch.quietSince < 0) ch.quietSince = now;
      else if (now - ch.quietSince > DROP_AFTER) { ch.stop(); this.ch[k] = null; this.st.dropped++; n--; }
    }
    this.st.beds = n;
  }
  events(sc, now) {
    const R = eventRates(sc, this.saver, this.rates);
    for (const k of EVENT_KINDS) {
      const rate = R[k];
      if (!(rate > 0.05)) { this.next[k] = 0; continue; }
      const gap = 60 / rate;
      if (!this.next[k]) { this.next[k] = now + gap * (0.2 + this.rnd() * 0.8); continue; }
      if (now < this.next[k]) continue;
      this.event(k, now + 0.05, sc);
      this.next[k] = now + gap * (0.4 + this.rnd() * 1.2);
    }
  }
  /** The score: the season theme and its layers. */
  score(sc, s) {
    const e = this.eng, L = musicLayers(sc, this.lay);
    if (e.setLayers) e.setLayers(L);
    if (e.setIntensity) e.setIntensity(L.intensity);
    if (e.setHold && sc.ok) e.setHold(sc.seed, sc.season);
    if (e.setMode) e.setMode(L.mode);   // the engine keeps the deck while the theme and the hold's seed stay
    // stingers: state changes seen between two ticks of the same hold
    const P = this.prev;
    if (s && this.stateRef === s && P) {
      let st = null;
      if (sc.beast && !P.beast) st = 'beast';
      else if (sc.dead > P.dead) st = 'death';
      else if (sc.front && LETTER_FRONTS[sc.front] && sc.frontKey !== P.frontKey) st = 'storm';
      else if (sc.season !== P.season) st = 'season';
      else if (sc.kids > P.kids) st = 'birth';
      else if (sc.snow > 0.25 && this.snowYear !== sc.year) st = 'snow';
      if (st === 'snow' || (sc.snow > 0.25 && this.snowYear !== sc.year)) this.snowYear = sc.year;
      if (st && e.sting && e.sting(st)) this.st.stings++;
    } else if (sc.snow > 0.25) this.snowYear = sc.year;   // already snowing on load: not a first snow
    this.stateRef = s;
    if (!this.prev) this.prev = {};
    const Q = this.prev;
    Q.beast = sc.beast; Q.dead = sc.dead; Q.frontKey = sc.front && LETTER_FRONTS[sc.front] ? sc.frontKey : -1; Q.season = sc.season; Q.kids = sc.kids;
  }
  /** Cues queued by the colony's events (audio.js): lightning brings thunder, panned to the strike. */
  cues(sc, now) {
    const q = this.eng.cues;
    if (!q || !q.length) return;
    for (let k = 0; k < q.length; k++) if (q[k].k === 'lightning' && sc.surface) this.event('thunder', now + 0.05 + 0.4 * this.rnd(), sc, q[k].pan || 0);
    q.length = 0;
  }
  swap(now) {
    const o = this.bus(), c = this.ctx, p = this.p;
    if (!o) return;
    if (this.bed) { this.bed.fade(now, FADE); this.old.push(this.bed); }
    // v2: the surface bed is a soft air tone under the weather beds (the wind bed carries the wind)
    this.bed = makeBed(c, o, this.eng.noise, p, now, p.kind === 'surface' ? 0.5 : 1);
  }
  drop() {
    const c = this.ctx, now = c ? c.currentTime : 0;
    if (this.bed) { this.bed.fade(now, 0.4); this.old.push(this.bed); this.bed = null; }
    for (const k of BEDS) { const ch = this.ch[k]; if (ch) { ch.stop(); this.ch[k] = null; } }
  }
  stop() { this.setEnabled(false); for (const b of this.old) b.stop(); this.old = []; }
  /** One sparse event (each voice releases its own nodes when it ends). */
  event(kind, t, sc = null, pan = 0) {
    const c = this.ctx, o = this.bus();
    if (!o) return;
    this.st.events++;
    const r = this.rnd();
    let dst = o;
    if (kind === 'crackle' && this.ch.fire) dst = this.ch.fire.gain;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(o); dst = p; }
    let last = null;
    switch (kind) {
      case 'bird': { const n = 2 + ((r * 3) | 0), f = 2200 + r * 1400; for (let k = 0; k < n; k++) last = blip(c, dst, 'sine', f * (1 + 0.12 * k), f * (1.25 + 0.1 * k), t + k * 0.11, 0.08, 0.05); break; }
      case 'cricket': { const f = 4200 + r * 500; for (let k = 0; k < 6; k++) last = blip(c, dst, 'square', f, f, t + k * 0.045, 0.02, 0.012); break; }
      case 'owl': { const f = 330 + r * 40; last = blip(c, dst, 'sine', f * 1.05, f, t, 0.35, 0.05); last = blip(c, dst, 'sine', f, f * 0.94, t + 0.5, 0.6, 0.045); break; }
      case 'frog': { const f = 140 + r * 60; for (let k = 0; k < 3; k++) last = blip(c, dst, 'sawtooth', f, f * 1.3, t + k * 0.13, 0.09, 0.03); break; }
      case 'drip': {
        const f = 900 + r * 900;
        last = blip(c, dst, 'sine', f, f * 0.55, t, 0.09, 0.09);
        if (this.p && this.p.kind === 'caverns') { blip(c, dst, 'sine', f * 0.98, f * 0.55, t + 0.23, 0.09, 0.035); last = blip(c, dst, 'sine', f * 0.97, f * 0.55, t + 0.47, 0.09, 0.015); }
        break;
      }
      case 'thunder': {
        this.st.thunder++;
        // the crack: a bright noise snap; the rumble: low noise swelling and dying over 3 s, with a sub drone
        noise(c, dst, this.eng.noise, 'highpass', 1800, t, 0.18, 0.2, r);
        last = noise(c, dst, this.eng.noise, 'lowpass', 160, t + 0.12, 3.2, 0.32, r);
        blip(c, dst, 'sine', 52, 34, t + 0.1, 2.4, 0.12);
        break;
      }
      case 'hiss': last = noise(c, dst, this.eng.noise, 'highpass', 5200, t, 0.9 + r * 0.6, 0.05, r); break;
      case 'cough': {
        // muffled: two low, band-passed bursts
        noise(c, dst, this.eng.noise, 'bandpass', 520, t, 0.16, 0.08, r);
        last = noise(c, dst, this.eng.noise, 'bandpass', 470, t + 0.24, 0.2, 0.06, r);
        break;
      }
      case 'trickle': last = noise(c, dst, this.eng.noise, 'highpass', 1400, t, 0.6, 0.04, r); break;
      case 'crackle': last = noise(c, dst, this.eng.noise, 'highpass', 2600, t, 0.04 + r * 0.05, 0.12, r); break;
      case 'gust': last = noise(c, dst, this.eng.noise, 'bandpass', 900, t, 2.2, 0.12, r); break;
      default: break;
    }
    if (dst !== o && dst !== (this.ch.fire && this.ch.fire.gain)) {
      if (last) { const prev = last.onended; last.onended = () => { if (prev) prev(); disc(dst); }; } else disc(dst);
    }
  }
}

function disc(n) { try { n.disconnect(); } catch (_) { /* gone */ } }

/** A one-shot pitched blip into `out`; it releases its oscillator and gain when it ends. Returns the oscillator. */
function blip(c, out, type, f0, f1, t, dur, peak) {
  const o = c.createOscillator(), a = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(peak, t + 0.008); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(a); a.connect(out); o.start(t); o.stop(t + dur + 0.02);
  o.onended = () => { disc(o); disc(a); };
  return o;
}

/** A one-shot filtered noise burst into `out`; it releases its nodes when it ends. Returns the source. */
function noise(c, out, buf, type, freq, t, dur, peak, r) {
  if (!buf) return null;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 0.8;
  const a = c.createGain();
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.6, dur * 0.3)); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(a); a.connect(out);
  src.start(t, (r || 0) * 0.5); src.stop(t + dur + 0.05);
  src.onended = () => { disc(src); disc(f); disc(a); };
  return src;
}

/** A persistent noise channel: loop -> filter -> gain -> panner -> out. */
function makeChannel(c, out, buf, def, now) {
  const gain = c.createGain(); gain.gain.value = 0.0001;
  const pan = c.createStereoPanner ? c.createStereoPanner() : null;
  if (pan) { gain.connect(pan); pan.connect(out); } else gain.connect(out);
  const filter = c.createBiquadFilter(); filter.type = def[0]; filter.Q.value = def[1]; filter.frequency.value = 800;
  filter.connect(gain);
  let src = null;
  if (buf) { src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(filter); src.start(now, Math.random() * 0.9); }
  return {
    gain, filter, pan, quietSince: -1,
    stop() { if (src) { try { src.stop(); } catch (_) { /* stopped */ } disc(src); } disc(filter); disc(gain); if (pan) disc(pan); },
  };
}

function makeBed(c, out, noiseBuf, p, now, nMul = 1) {
  const g = c.createGain(); g.gain.value = 0.0001; g.connect(out);
  const nodes = [], all = [g];
  if (noiseBuf) {
    const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = p.nType; f.frequency.value = p.nF; f.Q.value = p.nQ;
    const a = c.createGain(); a.gain.value = p.nGain * nMul;
    // a slow swell on the filter (wind, the breath of a cavern)
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = p.nF * 0.35;
    lfo.connect(lg); lg.connect(f.frequency); lfo.start(now);
    src.connect(f); f.connect(a); a.connect(g); src.start(now);
    nodes.push(src, lfo); all.push(src, f, a, lfo, lg);
  }
  if (p.drone) {
    for (const [mul, gn] of [[1, 1], [1.5, 0.35]]) {
      const o = c.createOscillator(); o.type = p.kind === 'ember' ? 'sawtooth' : 'sine'; o.frequency.value = p.drone * mul;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.kind === 'ember' ? 220 : 400;
      const a = c.createGain(); a.gain.value = p.dGain * gn;
      o.connect(f); f.connect(a); a.connect(g); o.start(now); nodes.push(o); all.push(o, f, a);
    }
  }
  g.gain.setTargetAtTime(1, now, FADE / 3);
  return {
    end: Infinity,
    fade(t, dur) { this.end = t + dur + 0.2; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, dur / 3); },
    stop() { for (const n of nodes) { try { n.stop(); } catch (_) { /* stopped */ } } for (const n of all) disc(n); },
  };
}

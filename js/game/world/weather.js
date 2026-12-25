// Seasons and weather (owner B; doc 2.2, 3.6, 9.7; data js/data/worldgen.js WORLD.weather; Stage 2).
//
//   Seasons come from the calendar (core/time.js seasonOf: Thaw, Highsun, Ashfall, Deepcold, 10 days
//   each). Weather is one saved record, s.colony.world.weather = { kind, since, until, day }:
//     clear | rain | snow (rain in Deepcold) | coldsnap | drought
//   Natural weather is rolled once a day at 06:00 from a hash of the colony seed and the day (no RNG
//   stream is advanced, so adding weather never shifts another system's rolls): cold snaps (Ashfall,
//   Deepcold, 2-4 days), droughts (Highsun, 3-6 days), else rain or snow for 4-14 hours, else clear.
//   A running cold snap or drought is never replaced by the daily roll. H's disasters force weather
//   with setWeather(s, kind, hours) (cold snap, drought; 9.7).
//
//   Effects (read by the systems that own them):
//     weatherOffset(s)      degrees added to the outdoor base (temperature.js; cold snap -15)
//     growthPct(s)          growth on open sky (plants.js; rain 125, drought 40)
//     skyCap(s)             daylight level cap (light.js; overcast 2)
//     fireOutPermille(s), spreadPct(s)   fire.js (rain puts outdoor flames out; drought spreads them)
//   Changes set the temperature and light dirty flags in the same call (C13: rt.roomTemp, rt.heat and
//   rt.light are pure functions of the saved weather record and s.tick).
//
//   Frozen water: on the first tick of Deepcold every open-sky shallow-water tile freezes to ice (cavern
//   pools under the mountain stay liquid at 12 C); on the first
//   tick of Thaw every ice tile thaws (terrain.setTerrain, so walk costs and regions follow). The
//   record keeps the season index it froze for, so a save in Deepcold does not freeze twice.
//
//   Regional climate (EMBERCROWN-WORLD.md 6.2, W2.4; data WORLD.weather.climate). climateOf(s) is the realm
//   embark climate (s.realm.embark.climate: { mean, amp, rain, winter, season, ... }) or null for a realm-less
//   hold. climateTable(c) is a pure function of it: the 4 season points, the daytime base of every day of the
//   year (eased by day for a realm hold; the greenvale row, flat per season, for null: today's table exactly)
//   and the growing season { days, first, last }. seasonBase(s, tick) is what temperature.js adds the night and
//   the weather to. A realm hold also rolls its weather by climate: rain chances scale with `rain`, droughts
//   with dryness, rain falls as snow on a day whose base is at most snowMax, and open water freezes on the
//   first day at or under freezeMax and thaws on the first day above it. A realm-less hold runs today's code.

import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_YEAR, DAYS_PER_SEASON, dayOf, hourOf, seasonOf } from '../core/time.js';
import { W, H, N, D, PLANE, TER, ROOF } from '../core/grid.js';
import * as FLAGS from '../core/flags.js';
import { structDef, hasFlag } from './defs.js';
import { skyZAt } from './vertical.js';

// Levels (Stage Z1 E4; EMBERCROWN-FORTRESS.md 2.9): at D > 1 weather touches open-sky voxels only (z >= skyZ
// of the column): lightning picks a sky-exposed mature plant, and freezing takes sky-exposed shallow water.
/** Open to the sky: roof OPEN at D = 1; z >= skyZ at D > 1. */
export const skyOpen = (s, i) => (D > 1 ? ((i / PLANE) | 0) >= skyZAt(s, i) : s.L.roof[i] === ROOF.OPEN);
import { registerSystem, tickSystems } from '../core/bus.js';
import { WORLD } from '../../data/worldgen.js';
import { worldRec, ensureWorld, worldStage2, hash3, emitIf } from './worldrec.js';
import { holdCentre } from '../colony/centre.js';
import { SEA2 } from '../../data/seasons2.js';   // v0.9 SEA

const WX = WORLD.weather;

// ---- v0.9 SEA (seasons you can see and feel) ----
// SEASONS2 switch and the snowpack read (the logic is js/game/world/seasons2.js; kept here so the effects below read
// them with no import cycle). Off: packOf is 0 and growthPct / spreadPct / moveSpeedPct answer as before.
let SEA2_DEBUG = null;
/** Tests and ?seasons2=1: force on (true) or off (false); null follows the flag. */
export function setSeasons2(on) { SEA2_DEBUG = on === null || on === undefined ? null : !!on; }
export const seasons2On = () => (SEA2_DEBUG === null ? FLAGS.SEASONS2 === true : SEA2_DEBUG);
try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('seasons2') === '1') SEA2_DEBUG = true; } catch (_) { /* no URL */ }
/** The SEASONS2 record s.colony.world.sea2, or null (never created by a read). */
export const sea2Rec = (s) => (s && s.colony && s.colony.world && s.colony.world.sea2) || null;
/** The seasonal snowpack on open ground (0-255; 0 while SEASONS2 is off or before its record exists). */
export const packOf = (s) => { if (!seasons2On()) return 0; const r = sea2Rec(s); return r ? r.pack | 0 : 0; };
/** Daytime season point (C) of a climate { mean, amp } for season k (the realm curve; the world map's snow line). */
export const seasonPoint = (mean, amp, k) => clampC((mean | 0) + (amp | 0) * CL.curve[k & 3] + CL.realm.tilt[k & 3]);
/** Does rain fall as snow at this season point? */
export const snowsAt = (c) => c <= CL.snowMax;
// W5.1: the front kinds that only a v2 record brings (6.2). offset, growthPct, light, fireOut and spreadPct as WX.kinds.
// (G: these rows belong in js/data/worldgen.js WORLD.weather.kinds; until they move they live here.)
const KINDS2 = Object.freeze({
  storm: { offset: -3, growthPct: 125, light: 1, fireOut: 450, spreadPct: 20 },
  blizzard: { offset: -10, growthPct: 100, light: 1, fireOut: 300, spreadPct: 20 },
  fog: { offset: -1, growthPct: 100, light: 2, fireOut: 0, spreadPct: 80 },
  heatwave: { offset: 8, growthPct: 80, light: 3, fireOut: 0, spreadPct: 160 },
  ashfall: { offset: -1, growthPct: 80, light: 2, fireOut: 0, spreadPct: 100 },
});
const KINDS = Object.freeze({ ...WX.kinds, ...KINDS2 });
export const WEATHER_KINDS = Object.freeze(Object.keys(KINDS));
export const WEATHER_NAMES = Object.freeze({ clear: 'Clear', rain: 'Rain', snow: 'Snow', coldsnap: 'Cold snap', drought: 'Drought', storm: 'Storm', blizzard: 'Blizzard', fog: 'Fog', heatwave: 'Heat wave', ashfall: 'Ash fall' });
const ROLL_HOUR = 6;

// ---- Regional climate (6.2, W2.4) ----------------------------------------------------------------------------
const CL = WX.climate;
const clampC = (v) => (v < CL.limits[0] ? CL.limits[0] : v > CL.limits[1] ? CL.limits[1] : v);
/** The climate record of a hold (s.realm.embark.climate), or null: a realm-less hold uses the greenvale row. */
export const climateOf = (s) => (s && s.realm && s.realm.embark && s.realm.embark.climate) || null;
const grows = (v) => v >= CL.growMin;
function buildTable(c) {
  const row = c ? { mean: c.mean | 0, amp: c.amp | 0, tilt: CL.realm.tilt, ease: CL.realm.ease } : CL.rows.greenvale;
  const pts = [0, 1, 2, 3].map((k) => clampC(row.mean + row.amp * CL.curve[k] + row.tilt[k]));
  if (c && typeof c.winter === 'number' && pts[3] > c.winter) pts[3] = clampC(c.winter | 0);
  const P = DAYS_PER_SEASON, Y = DAYS_PER_YEAR, day = new Int8Array(Y);
  for (let d = 0; d < Y; d++) {
    if (!row.ease) { day[d] = pts[Math.floor(d / P) % 4]; continue; }
    // in half days: the day's middle (2d + 1) between the middles of seasons k and k + 1 (2kP + P)
    const x2 = 2 * d + 1, k = Math.floor((x2 - P) / (2 * P)), t = x2 - (2 * k * P + P);
    const a = ((k % 4) + 4) % 4, b = (a + 1) % 4;
    day[d] = Math.floor((pts[a] * (2 * P - t) + pts[b] * t + P) / (2 * P));
  }
  // the growing season knob: a window of `target` days centred on mid-Highsun
  let natural = 0;
  for (let d = 0; d < Y; d++) if (grows(day[d])) natural++;
  const sk = c ? c.season | 0 : 0;
  // (BIOME) a region with no season knob grows at least CL.seasonMin days a year: a frigid Hollowed Reach or Frostpine
  // had 2 to 4 (realm 5:6,4 and 4:28,7), where no band can farm; tundra keeps its own 15 (its `season` knob)
  const floor = c ? CL.seasonMin | 0 : 0;
  const target = sk > 0 ? Math.min(Y, sk) : sk < 0 ? natural - Math.round((natural * Math.min(100, -sk)) / 100) : natural < floor ? floor : -1;
  if (target >= 0) {
    const first = Math.floor((3 * P) / 2) - (target >> 1);
    for (let d = 0; d < Y; d++) {
      const inside = (((d - first) % Y) + Y) % Y < target;
      day[d] = inside ? Math.max(day[d], CL.growMin) : Math.min(day[d], CL.growMin - 1);
    }
  }
  let days = 0, first = -1;
  for (let d = 0; d < Y; d++) if (grows(day[d])) { days++; if (first < 0 && !grows(day[(d + Y - 1) % Y])) first = d; }
  if (days === Y) first = 0;
  const last = days ? (first + days - 1) % Y : -1;
  return Object.freeze({ points: Object.freeze(pts), day, grow: Object.freeze({ days, first, last }) });
}
const LEGACY_TABLE = buildTable(null);
const tables = new WeakMap();
/** The climate table of climate record `c` (null: the greenvale row): { points, day: Int8Array(DAYS_PER_YEAR), grow }. */
export function climateTable(c) {
  if (!c || typeof c !== 'object') return LEGACY_TABLE;
  let t = tables.get(c);
  if (!t) { t = buildTable(c); tables.set(c, t); }
  return t;
}
/** Daytime outdoor base (C) of the hold's climate at a tick, before the night and the weather. */
export const seasonBase = (s, tick = s.tick) => climateTable(climateOf(s)).day[dayOf(tick) % DAYS_PER_YEAR];
/** The growing season of the hold: { days, first, last } (days of the year; first -1 when there is none). */
export const growingSeasonOf = (s) => climateTable(climateOf(s)).grow;

/** The weather in force now ('clear' once a spell has run out, or before Stage 2). */
export function weatherKind(s, tick = s.tick) {
  if (!worldStage2()) return 'clear';
  const w = worldRec(s).weather;
  return w.kind !== 'clear' && tick < w.until ? w.kind : 'clear';
}
const kindDef = (s) => KINDS[weatherKind(s)] || KINDS.clear;
export const weatherOffset = (s, tick = s.tick) => (KINDS[weatherKind(s, tick)] || KINDS.clear).offset | 0;
/** Growth on open sky (percent); v0.9 SEA: 0 in Deepcold while SEASONS2 is on (outdoor crops rest under the snow). */
export const growthPct = (s) => (seasons2On() && seasonOf(s.tick) === 3 ? 0 : kindDef(s).growthPct);
/** The daylight cap: the kind's row on a v1 record; on a v2 record it follows `cloud` (overcast 2, storm 1) and thick fog. */
export function skyCap(s) {
  const w = weatherV2(s);
  if (!w) return kindDef(s).light;
  let cap = 3;
  for (const [lvl, c] of FR.sky) if (w.cloud >= lvl) { cap = c; break; }
  if (w.fog >= FR.fogSky[0] && cap > FR.fogSky[1]) cap = FR.fogSky[1];
  return cap;
}
export const fireOutPermille = (s) => kindDef(s).fireOut;
export const spreadPct = (s) => (seasons2On() && seasonOf(s.tick) === 1 ? Math.floor((kindDef(s).spreadPct * (100 + SEA2.fire.highsunPct)) / 100) : kindDef(s).spreadPct);
export const raining = (s) => { const k = weatherKind(s); return k === 'rain' || k === 'snow'; };
/** Hours left of the current spell (0 when clear). */
export function weatherHoursLeft(s) {
  const w = worldRec(s).weather;
  return weatherKind(s) === 'clear' ? 0 : Math.ceil((w.until - s.tick) / TICKS_PER_HOUR);
}
/** UI line: "Cold snap, 31 h left" / "Clear". */
export function weatherText(s) {
  const k = weatherKind(s);
  return k === 'clear' ? WEATHER_NAMES.clear : `${WEATHER_NAMES[k]}, ${weatherHoursLeft(s)} h left`;
}

/**
 * Force a weather spell (H's disasters, tests). Sets the temperature and light flags.
 * @returns {object} the weather record
 */
export function setWeather(s, kind, hours) {
  if (!(kind in KINDS)) throw new Error(`weather: unknown kind ${kind}`);
  const w = ensureWorld(s).weather;
  const before = weatherKind(s);
  w.kind = kind; w.since = s.tick; w.until = kind === 'clear' ? s.tick : s.tick + Math.max(1, hours | 0) * TICKS_PER_HOUR;
  if (before !== weatherKind(s)) { s.rt.dirty.temperature = true; s.rt.dirty.light = true; }
  return w;
}

/** The natural roll for a day: { kind, hours } (a pure function of the seed and the day). */
export function rollWeather(seed, day, climate = null) {
  const season = Math.floor(day / DAYS_PER_SEASON) % 4;
  const r = (salt) => hash3(seed, day, salt) % 100;
  const span = (lo, hi, salt) => lo + (hash3(seed, day, salt) % (hi - lo + 1));
  let drought = WX.droughtPct[season], rain = WX.rainPct[season], snow = season === 3;
  if (climate) {
    const wet = Math.max(0, Math.min(2 * CL.rainRef, climate.rain | 0));
    drought = Math.floor((drought * (2 * CL.rainRef - wet)) / CL.rainRef);
    rain = Math.min(CL.rainMax, Math.floor((rain * wet) / CL.rainRef));
    snow = climateTable(climate).day[day % DAYS_PER_YEAR] <= CL.snowMax;
  }
  if (r(1) < WX.coldSnapPct[season]) return { kind: 'coldsnap', hours: 24 * span(WX.coldSnapD[0], WX.coldSnapD[1], 11) };
  if (r(2) < drought) return { kind: 'drought', hours: 24 * span(WX.droughtD[0], WX.droughtD[1], 12) };
  if (r(3) < rain) return { kind: snow ? 'snow' : 'rain', hours: span(WX.rainH[0], WX.rainH[1], 13) };
  return { kind: 'clear', hours: 0 };
}

/** Tick system (slot 'weather'): the daily roll, spell ends (flags), frozen water at the season turn. */
export function weatherSystem(s) {
  if (!worldStage2()) return;
  const w = ensureWorld(s);
  // W5.1: the v1 -> v2 step is an entry point behind CLIMATE2 (G31); a v2 record is read whatever the flag says
  if (w.weather.v !== WEATHER_V && climate2On()) w.weather = weatherToV2(w.weather);
  const wx = w.weather;
  // a spell ending this tick changes the temperature and the daylight
  if (wx.kind !== 'clear' && s.tick === wx.until) { s.rt.dirty.temperature = true; s.rt.dirty.light = true; }
  const day = dayOf(s.tick);
  if (wx.v === WEATHER_V) { if (s.tick % TICKS_PER_HOUR === 0 && s.tick > wx.hourAt) hourStep(s, wx); }
  else if (hourOf(s.tick) === ROLL_HOUR && s.tick % TICKS_PER_HOUR === 0 && wx.day !== day) {
    wx.day = day;
    const cur = weatherKind(s);
    if (cur !== 'coldsnap' && cur !== 'drought') {
      const roll = rollWeather(s.seed >>> 0, day, climateOf(s));
      if (roll.kind !== 'clear' || cur !== 'clear') setWeather(s, roll.kind, roll.hours);
    }
  }
  if (s.tick % TICKS_PER_DAY === 0) freezeWater(s);
  // dry lightning in a drought: once a day at 15:00 a hashed chance to set a mature tree alight far
  // from the hold centre (9.7: wildfire)
  if (weatherKind(s) === 'drought' && s.tick % TICKS_PER_DAY === 15 * TICKS_PER_HOUR && lightningFn && hash3(s.seed >>> 0, day, 0x11) % 100 < WX.lightningPct) {
    const [hx, hy] = holdCentre(s), hb = { x: hx, y: hy };
    for (let k = 0; k < 40; k++) {
      const i = hash3(s.seed >>> 0, day, 0x20 + k) % N;
      if (s.L.plant[i] && s.L.growth[i] === 255 && skyOpen(s, i) && (Math.max(Math.abs((i % s.w) - hb.x), Math.abs((((i % PLANE) / s.w) | 0) - hb.y)) > WX.lightningFar) && lightningFn(s, i)) break;
    }
  }
}
let lightningFn = null;
/** terrain.js hands fire.ignite over (avoids an import cycle). */
export function bindLightning(fn) { lightningFn = fn; }

let setTerrainFn = null;
/** terrain.js hands its setTerrain over (avoids an import cycle). */
export function bindWeatherTerrain(fn) { setTerrainFn = fn; }

/** Season index since the colony began (year * 4 + season), the key of the frozen record. */
const seasonIndex = (tick) => Math.floor(dayOf(tick) / DAYS_PER_YEAR) * 4 + seasonOf(tick);
/** Freeze shallow water in the freeze season and thaw it at Thaw (once per season). Returns tiles changed. */
export function freezeWater(s) {
  if (!worldStage2() || !setTerrainFn) return 0;
  const w = ensureWorld(s), season = seasonOf(s.tick), key = seasonIndex(s.tick), c = climateOf(s);
  let n = 0;
  if (c) {
    // a realm hold freezes by its climate: on the first day at or under freezeMax, and thaws on the first day above
    const cold = seasonBase(s) <= CL.freezeMax;
    if (cold && w.frozen < 0) {
      w.frozen = key;
      for (let i = 0; i < N; i++) if (s.L.terrain[i] === TER.SHALLOW && skyOpen(s, i)) { setTerrainFn(s, i, TER.ICE); n++; }
    } else if (!cold && w.frozen >= 0) {
      w.frozen = -2;
      for (let i = 0; i < N; i++) if (s.L.terrain[i] === TER.ICE) { setTerrainFn(s, i, TER.SHALLOW); n++; }
    }
    if (n) emitIf(s, 'season', { season, frozen: cold, tiles: n });
    return n;
  }
  if (season === WX.freezeSeason) {
    if (w.frozen === key) return 0;
    w.frozen = key;
    for (let i = 0; i < N; i++) if (s.L.terrain[i] === TER.SHALLOW && skyOpen(s, i)) { setTerrainFn(s, i, TER.ICE); n++; }
  } else if (season === 0 && w.frozen >= 0 && w.frozen !== -2) {
    w.frozen = -2;   // thawed
    for (let i = 0; i < N; i++) if (s.L.terrain[i] === TER.ICE) { setTerrainFn(s, i, TER.SHALLOW); n++; }
  }
  if (n) emitIf(s, 'season', { season, frozen: season === WX.freezeSeason, tiles: n });
  return n;
}

export function installWeather() {
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'weather')) registerSystem('weather', 'weather', weatherSystem, -10);
}

// ---- Weather record v2: fronts, wind, cloud, fog, wet and snow (EMBERCROWN-WORLD.md 6.2, W5.1) ---------------------
//
//   s.colony.world.weather = { v: 2, kind, since, until, day, front: { k, from, arrive, peak, leave, pow } | null,
//                              wind: [dir 0-7, speed 0-255], cloud, fog, wet, snow, hourAt, surge? }
//   kind / since / until keep their v1 meaning (the spell in force), so every v1 reader (weatherKind, the offsets,
//   H's setWeather disasters) works on both records. A v2 record has no daily roll: the next front is made when the
//   previous one leaves (the first one at 06:00 of the next morning after a migration or a founding), its kind drawn
//   from the season's front weights and the region's climate words with hash3(seed, day, salt): no RNG stream moves.
//   It arrives 12-36 h after it is made and is forecast from max(made, arrive - 24 h), so it is always known at least
//   12 h ahead (G17). A cold snap or drought in force (a disaster) is never replaced: a front arriving under one is let
//   pass. Every hour the scalars step toward the targets of the kind in force (the coming front's from 3 h before it
//   arrives), with a few integer operations; wet and snow fill and dry by the rates of FR. Compass: 0 N, 1 NE ... 7 NW;
//   wind[0] is the side the wind blows from. All fronts, arrivals and steps fall on whole hours.
//   Effects (the owners read these): skyCap (cloud), windChill (temperature.js), windSpreadPct and fireWet (fire.js),
//   moveSpeedPct (pathing.js followPath, a speed factor, never a path cost), frost (plants.js), surgeOn (fluids.js),
//   fogThick (H fight.js), sheltering (E think.js), lightning in storms (a rod within 8 tiles takes the strike).
//   `surge` (a tick, absent or 0 when none) is the end of a river surge: a storm's arrival or the first hour of a
//   Thaw melt of deep snow sets it 6-24 h ahead.

export const WEATHER_V = 2;
// (G: data rows that belong in js/data/worldgen.js WORLD.weather.fronts; they live here until that request lands.)
export const FR = Object.freeze({
  gapH: [12, 36], showH: 24, buildH: 3,
  order: Object.freeze(['clear', 'rain', 'storm', 'fog', 'coldsnap', 'drought', 'heatwave', 'ashfall']),
  hours: Object.freeze({ clear: [24, 96], rain: [4, 14], storm: [3, 8], fog: [6, 14], coldsnap: [48, 96], drought: [72, 144], heatwave: [36, 72], ashfall: [6, 18] }),
  // per season [Thaw, Highsun, Ashfall, Deepcold]
  w: Object.freeze({ clear: [50, 52, 50, 46], rain: [26, 12, 22, 14], storm: [6, 10, 6, 0], fog: [8, 3, 10, 6], coldsnap: [0, 0, 6, 12], drought: [0, 8, 0, 0], heatwave: [0, 6, 0, 0], ashfall: [0, 0, 0, 0] }),
  // a climate word (region.js climate.fronts) adds weight to a kind in these seasons
  words: Object.freeze({ fog: ['fog', [8, 8, 8, 8]], snow: ['rain', [0, 0, 8, 10]], ashfall: ['ashfall', [10, 10, 10, 10]], drought: ['drought', [0, 10, 6, 0]] }),
  heatMin: 16,          // a heat wave only on a day whose base is at least this
  // targets [cloud, fog, wind speed] of the kind in force
  target: Object.freeze({ clear: [30, 0, 50], rain: [170, 30, 110], snow: [180, 40, 90], storm: [240, 10, 190], blizzard: [235, 60, 200], fog: [110, 230, 10], coldsnap: [40, 0, 120], drought: [0, 0, 70], heatwave: [10, 0, 40], ashfall: [200, 40, 60] }),
  step: Object.freeze({ cloud: 30, fog: 40, wind: 30 }),
  wet: Object.freeze({ rain: 20, storm: 40, fog: 4, dry: -6, dryCold: -2, drought: -16, heatwave: -16 }),
  snow: Object.freeze({ snow: 16, blizzard: 28 }), melt: 6,
  chill: Object.freeze({ wind: 160, deg: -3 }),
  sky: Object.freeze([[224, 1], [140, 2]]), fogSky: Object.freeze([200, 2]),
  slow: Object.freeze([[192, 75], [96, 90]]), mud: Object.freeze([160, 90]),
  fireWet: 128, fogThick: 128,
  surgeH: Object.freeze([6, 24]), surgeSnow: 96,
  strike: Object.freeze({ pct: 25, rod: 8, cell: 16 }),   // v0.9.8: a storm's hourly strike chance 50 -> 25 %
});
const TPH = TICKS_PER_HOUR;

// CLIMATE2 (A's flags.js, G31): the migration entry. setClimate2 is the debug switch (?climate=1, tests, the bench).
let CLIMATE2_DEBUG = null; // true or false overrides the flag (tests of the legacy path set false since W5.9 turned it on); null: the flag
export function setClimate2(on) { CLIMATE2_DEBUG = on === null || on === undefined ? null : !!on; }
export const climate2On = () => (CLIMATE2_DEBUG === null ? FLAGS.CLIMATE2 === true : CLIMATE2_DEBUG);

/** A weather record v1 -> v2 (the 6.2 migration: kind kept, calm, wet 0, snow 0, no front); same as core/migrate5.js weatherToV2. */
export function weatherToV2(w) {
  if (w && typeof w === 'object' && w.v === WEATHER_V) return w;
  const o = w && typeof w === 'object' ? w : {};
  const int = (v, d) => (Number.isInteger(v) ? v : d);
  return {
    v: WEATHER_V, kind: typeof o.kind === 'string' ? o.kind : 'clear', since: int(o.since, 0), until: int(o.until, 0), day: int(o.day, -1),
    front: null, wind: [0, 0], cloud: 0, fog: 0, wet: 0, snow: 0, hourAt: int(o.since, 0),
  };
}
/** The v2 weather record, or null (a v1 record, no world yet, before Stage 2). */
export function weatherV2(s) {
  if (!worldStage2()) return null;
  const w = s && s.colony && s.colony.world && s.colony.world.weather;
  return w && w.v === WEATHER_V ? w : null;
}

const span = (r, h) => r[0] + (h % (r[1] - r[0] + 1));
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const toward = (v, t, st) => (v < t ? Math.min(t, v + st) : Math.max(t, v - st));
/** Rain falls as snow on this day (realm: the day's base at most snowMax; realm-less: Deepcold, as rollWeather). */
const snowDay = (day, c) => (c ? climateTable(c).day[day % DAYS_PER_YEAR] <= CL.snowMax : Math.floor(day / DAYS_PER_SEASON) % 4 === 3);

/** The front weights on a day ({ kind: weight } in FR.order), from the season, the climate and its words. */
export function frontWeights(day, c = null) {
  const season = Math.floor(day / DAYS_PER_SEASON) % 4, out = {};
  const wet = c ? Math.max(0, Math.min(2 * CL.rainRef, c.rain | 0)) : CL.rainRef;
  for (const k of FR.order) out[k] = FR.w[k][season];
  out.rain = Math.floor((out.rain * wet) / CL.rainRef);
  out.storm = Math.floor((out.storm * wet) / CL.rainRef);
  out.drought = Math.floor((out.drought * (2 * CL.rainRef - wet)) / CL.rainRef);
  if (c && Array.isArray(c.fronts)) for (const word of c.fronts) { const r = FR.words[word]; if (r) out[r[0]] += r[1][season]; }
  if (climateTable(c).day[day % DAYS_PER_YEAR] < FR.heatMin) out.heatwave = 0;
  return out;
}

/** The front made at tick T (a whole hour): a pure function of the seed, T and the climate. */
export function makeFront(seed, T, c = null) {
  const day = dayOf(T), salt = 0x400 + hourOf(T) * 16, h = (k) => hash3(seed, day, salt + k);
  const arrive = T + span(FR.gapH, h(1)) * TPH, aday = dayOf(arrive);
  const wts = frontWeights(aday, c);
  let total = 0;
  for (const k of FR.order) total += wts[k];
  let r = total > 0 ? h(2) % total : 0, k = 'clear';
  for (const q of FR.order) { if (r < wts[q]) { k = q; break; } r -= wts[q]; }
  const hours = span(FR.hours[k], h(3));
  if (snowDay(aday, c)) { if (k === 'rain') k = 'snow'; else if (k === 'storm') k = 'blizzard'; }
  // fronts come from the west half more often (a prevailing wind), else from any side
  const hd = h(4), from = hd & 1 ? 5 + ((hd >>> 1) % 3) : (hd >>> 1) % 8;
  return { k, from, arrive, peak: arrive + (hours >> 1) * TPH, leave: arrive + hours * TPH, pow: 1 + (h(5) % 255) };
}

/** The forecast: the next or current front once tick >= arrive - 24 h ({ k, name, arrive, leave, from, pow, hours, now }), else null. */
export function forecast(s) {
  const w = weatherV2(s), f = w && w.front;
  if (!f || s.tick < f.arrive - FR.showH * TPH || s.tick >= f.leave) return null;
  return { k: f.k, name: WEATHER_NAMES[f.k], arrive: f.arrive, leave: f.leave, from: f.from, pow: f.pow, hours: Math.max(0, Math.ceil((f.arrive - s.tick) / TPH)), now: s.tick >= f.arrive };
}
const LETTER = new Set(['storm', 'blizzard']);
function announce(s, f) { if (LETTER.has(f.k)) emitIf(s, 'forecast', { k: f.k, arrive: f.arrive, leave: f.leave, from: f.from }); }

/** Wind [dir, speed] ([0, 0] on a v1 record). */
export const windOf = (s) => { const w = weatherV2(s); return w ? w.wind : [0, 0]; };
/** Degrees the wind takes off the outdoor base (wind chill above FR.chill.wind; 0 on a v1 record). */
export const windChill = (s) => { const w = weatherV2(s); return w && w.wind[1] > FR.chill.wind ? FR.chill.deg : 0; };
/** Outdoor flames go out (wet ground above FR.fireWet). */
export const fireWet = (s) => { const w = weatherV2(s); return !!w && w.wet > FR.fireWet; };
/** Thick fog (H: outdoor sight 6, ranged -25 %, the route preview hidden beyond 12; C: overlay). */
export const fogThick = (s) => { const w = weatherV2(s); return !!w && w.fog > FR.fogThick; };
/** A storm is in force (E: non-urgent outdoor jobs under priority 3 wait, "sheltering from the storm"; H: ranged -15 %). */
export const sheltering = (s) => !!weatherV2(s) && weatherKind(s) === 'storm';
/** A river surge is running (fluids.js adds water at the river inflow edge). */
export const surgeOn = (s) => { const w = weatherV2(s); return !!w && (w.surge | 0) > s.tick; };
/** The end tick of the last surge (0 none). */
export const surgeEnd = (s) => { const w = weatherV2(s); return w ? w.surge | 0 : 0; };
/** The snow depth and wetness (0-255; 0 on a v1 record). */
export const snowLevel = (s) => { const w = weatherV2(s); return w ? w.snow : 0; };
export const wetLevel = (s) => { const w = weatherV2(s); return w ? w.wet : 0; };

/**
 * Outdoor move speed (percent) on voxel i: snow above 96 -10 %, above 192 -25 %, mud (wet above 160 with no deep
 * snow) -10 %; 100 indoors and on a v1 record. A speed factor of followPath, never a path cost (F25).
 */
export function moveSpeedPct(s, i) {
  const w = weatherV2(s), pk = packOf(s);   // v0.9 SEA: the seasonal snowpack counts as snow (0 while SEASONS2 is off)
  if (!w && !pk) return 100;
  const snow = w && w.snow > pk ? w.snow : pk, wet = w ? w.wet : 0;
  if ((snow <= FR.slow[1][0] && wet <= FR.mud[0]) || i < 0 || i >= N || !skyOpen(s, i)) return 100;
  for (const [lvl, pct] of FR.slow) if (snow > lvl) return pct;
  return wet > FR.mud[0] ? FR.mud[1] : 100;
}

/** Fire spread weight (percent) toward the neighbour at (dx, dy) on open sky: downwind up to 220, upwind down to 30. */
// the compass index of a step (dx, dy) in -1..1 (index (dy + 1) * 3 + dx + 1; the centre is -1)
const COMPASS = [7, 0, 1, 6, -1, 2, 5, 4, 3];
const TURN_W = [220, 170, 100, 55, 30];   // by the turn (in 45 degree steps) between the step and downwind
export function windSpreadPct(s, dx, dy) {
  const w = weatherV2(s);
  if (!w || !w.wind[1]) return 100;
  const c = COMPASS[(Math.sign(dy) + 1) * 3 + Math.sign(dx) + 1];
  if (c < 0) return 100;
  const down = ((w.wind[0] & 7) + 4) & 7, turn = Math.min((c - down + 8) & 7, (down - c + 8) & 7);   // downwind: opposite the side it blows from
  return 100 + Math.trunc(((TURN_W[turn] - 100) * w.wind[1]) / 255);
}

function setKind(s, w, kind, until) {
  const before = weatherKind(s);
  w.kind = kind; w.since = s.tick; w.until = kind === 'clear' ? s.tick : until;
  if (before !== weatherKind(s)) { s.rt.dirty.temperature = true; s.rt.dirty.light = true; }
}

/** The hourly step of a v2 record (see the header). */
function hourStep(s, w) {
  w.hourAt = s.tick;
  const cap0 = skyCap(s), chill0 = windChill(s), seed = s.seed >>> 0, c = climateOf(s), hr = (s.tick / TPH) | 0;
  // 1. fronts: the next one when the last leaves; the first at 06:00
  let f = w.front, made = false;
  if ((f && s.tick >= f.leave) || (!f && hourOf(s.tick) === ROLL_HOUR)) { f = w.front = makeFront(seed, s.tick, c); made = true; if (f.arrive - FR.showH * TPH <= s.tick) announce(s, f); }
  if (f && !made && s.tick === f.arrive - FR.showH * TPH) announce(s, f);
  if (f && s.tick === f.arrive) {
    const cur = weatherKind(s);
    if (cur !== 'coldsnap' && cur !== 'drought') {
      setKind(s, w, f.k, f.leave);
      if (f.k === 'storm') w.surge = Math.max(w.surge | 0, s.tick + (FR.surgeH[0] + Math.floor(((FR.surgeH[1] - FR.surgeH[0]) * f.pow) / 255)) * TPH);
    }
  }
  // 2. scalars toward the kind in force (the coming front's from buildH hours before it)
  const k = weatherKind(s);
  let tk = k;
  if (k === 'clear' && f && s.tick < f.arrive && f.arrive - s.tick <= FR.buildH * TPH) tk = f.k;
  const tg = FR.target[tk] || FR.target.clear;
  let wind = tg[2] + (c ? c.wind | 0 : 0);
  if ((tk === 'storm' || tk === 'blizzard') && f) wind += f.pow >> 3;
  w.cloud = toward(w.cloud, tg[0], FR.step.cloud);
  w.fog = toward(w.fog, tg[1], FR.step.fog);
  w.wind[1] = toward(w.wind[1], clamp8(wind), FR.step.wind);
  if (f && tk === f.k && tk !== 'clear') w.wind[0] = f.from;
  // 3. snow and wet
  const base = seasonBase(s), snow0 = w.snow;
  if (FR.snow[k]) w.snow = clamp8(w.snow + FR.snow[k]);
  else if (w.snow > 0 && base > 0) {
    const m = Math.min(w.snow, FR.melt + (base >> 1));
    w.snow -= m; w.wet = clamp8(w.wet + m);
    if (seasonOf(s.tick) === 0 && snow0 >= FR.surgeSnow && (w.surge | 0) <= s.tick) w.surge = s.tick + span(FR.surgeH, hash3(seed, hr, 0x5e)) * TPH;
  }
  const dw = FR.wet[k] !== undefined ? FR.wet[k] : (k === 'snow' || k === 'blizzard' ? 0 : base <= 0 ? FR.wet.dryCold : FR.wet.dry);
  w.wet = clamp8(w.wet + dw);
  // 4. caches follow the record (C13): the daylight cap and the wind chill
  if (skyCap(s) !== cap0) s.rt.dirty.light = true;
  if (windChill(s) !== chill0) s.rt.dirty.temperature = true;
  // 5. lightning in a storm: a hashed chance each hour
  if (k === 'storm' && lightningFn && hash3(seed, hr, 0x77) % 100 < FR.strike.pct) {
    const cw = Math.max(1, Math.ceil(W / FR.strike.cell)), ch = Math.max(1, Math.ceil(H / FR.strike.cell)), hc = hash3(seed, hr, 0x78) % (cw * ch);
    const hit = strikeCell(s, hc % cw, (hc / cw) | 0);
    if (hit) emitIf(s, 'lightning', hit);
  }
}

/** The structure at voxel i, if finished. */
const bldAt = (s, i) => { const id = s.rt && s.rt.occ ? s.rt.occ[i] : -1; const b = id >= 0 ? s.bld[id] : null; return b && b.st === 'done' ? b : null; };
/**
 * Lightning in the 16 x 16 cell (cx, cy): it hits the tallest sky-exposed mature plant or structure (the highest z;
 * then a structure; then the lowest index). A finished lightning rod (structure flag 'rod') within 8 tiles takes the
 * strike instead (grounded: nothing burns). Returns { i, rod } (rod: the rod's id or -1), or null when nothing stands.
 */
export function strikeCell(s, cx, cy) {
  if (!s.L || !s.L.plant) return null;
  const S = FR.strike.cell, x0 = cx * S, y0 = cy * S, x1 = Math.min(W, x0 + S), y1 = Math.min(H, y0 + S);
  let best = -1, bz = -1, bb = false;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    for (let z = D - 1; z >= 0; z--) {
      const i = z * PLANE + y * W + x;
      const b = bldAt(s, i), p = s.L.plant[i] && s.L.growth[i] === 255;
      if (!b && !p) continue;
      if (!skyOpen(s, i)) break;
      if (z > bz || (z === bz && b && !bb)) { best = i; bz = z; bb = !!b; }
      break;
    }
  }
  if (best < 0) return null;
  const bx = best % W, by = ((best % PLANE) / W) | 0;
  let rod = -1;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !hasFlag(structDef(b.def), 'rod')) continue;
    if (Math.max(Math.abs(b.x - bx), Math.abs(b.y - by)) <= FR.strike.rod && (rod < 0 || b.id < rod)) rod = b.id;
  }
  if (rod < 0 && lightningFn) lightningFn(s, best);
  return { i: best, rod };
}

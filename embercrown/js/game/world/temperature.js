// Temperature (owner B; doc 3.6, 12.3, 13.3). Stage 1b: the simple model with constant seasons.
// Stage 2: the weather offset (weather.js: cold snap -15 C, rain -2, drought +4) and the ice house.
//
//   Outdoor base: the season's constant (Thaw 10, Highsun 22, Ashfall 8, Deepcold -6 C) plus -4 C at
//   night, plus the weather offset. W2.4 (EMBERCROWN-WORLD.md 6.2): the season constant is the hold's climate,
//   weather.seasonBase: a realm hold's season points eased by day (the base can change at midnight, also a
//   multiple of 600 ticks); a realm-less hold's greenvale row, which is the table above exactly. Under a rock roof (roof 2 or 3) the base blends toward 12 C,
//   reaching it at depth 5 (so a cold snap barely reaches a hold dug deep).
//   Ice house (3.6, 7.4): a room holding a finished ice house is held at ICE.under (-2 C) when the
//   room lies at depth >= ICE.depth (8) underground. (Stocked with ice it would hold ICE.stocked, -5 C,
//   anywhere: that needs G's ice item and an item-moved hook from E so the cache stays exact, C13.)
//   Heat sources in the room still count.
//   Cellars are rooms like any other: dug at depth 5+ they sit at a steady 12 C (good for casks).
//   Rooms: rt.roomTemp[id] = the base of the room's majority tile + the heat of the burning heat
//   sources standing in it / max(room tiles, 6), clamped to -30..45 C (a brazier gives 60 C x tiles,
//   so it warms a 10-tile room by 6 C; a Great fire 600).
//   Outdoors: rt.heat (Int8) adds heat / 20 within Chebyshev radius 3 (a Great fire: 6) of every
//   burning heat source that stands outdoors (room 0), on outdoor tiles only.
//   A heat source burns when it is finished and, if it needs fuel, has some (fuel.js).
//
//   Updates (C13, end-of-tick): the endOfTick 'temperature' pass recomputes rt.roomTemp and rt.heat
//   when rt.dirty.temperature is set: by the terrain API (roofs, walls, rock), by the rooms pass, by
//   a heat source finishing, going cold or being refuelled, and by tempBaseSystem on every tick where
//   the outdoor base changes (the hour a night starts or ends and the season turn: always a multiple
//   of 600 ticks). So both caches always equal tempRebuild(s) of the saved state.
//   Read it through terrain.tempAt(s, i).
//   W5.1 (EMBERCROWN-WORLD.md 6.2): the front kinds bring their offsets through weatherOffset (blizzard -10, heat wave
//   +8; cold snap -15 as before), and a v2 weather record adds the wind chill (weather.windChill: -3 above wind 160).
//   The chill is a function of the saved record only; weather.js sets the temperature flag on the hour it changes.
//
// Levels (Stage Z1 E4; EMBERCROWN-FORTRESS.md 2.6). At D > 1 the base of a voxel reads its cover and its
// band (js/data/levels.js): cover 0 (open sky) is outdoor; cover 1 / 2 / 3+ blends outdoor toward the band's
// temperature at 1/3 / 2/3 / full (12 C in the soil and stone bands, 11 / 10 C in Caverns I / II, 8 C in the
// Underdeep, 38 C in the ember layer, 2 C in the Hollow Reach, -10 C in the Hollow). Rooms keep their
// majority base. rt.heat spreads within Chebyshev r on the source's own level and 1 level up through open
// air (heat rises); ember pools are heat sources (FLUID.emberHeat per voxel, radius 1). The ice house holds
// at cover >= 3 and 6 levels or more below the surface. Values clamp to TEMP3 (-30..70 C) so Sweltering
// (above 35 / 45 C) and Heatstroke (above 50 C) can read them.
//   levelBand(z) is the C5 v3 read of the band row of a level.

import { W, H, N, D, PLANE, zS, ROOF, TER, TER_OPAQUE, DX4, DY4 } from '../core/grid.js';
import { bandOfRel, TEMP3, FLUID } from '../../data/levels.js';
import { coverRebuild } from './vertical.js';
import { emberVoxels } from './pass.js';
import { phaseOf } from '../core/time.js';
import { registerRebuild } from '../core/rtcontract.js';
import { registerEndOfTick, registerSystem, tickSystems } from '../core/bus.js';
import { structDef, sizeOf } from './defs.js';
import { occRebuild, walkRebuild, depthRebuild } from './pass.js';
import { roomsBuild } from './rooms.js';
import { isBurning, heat2On, isFire, fireModeEntry, fireHeld, fuelTicks, usesFuel, FUEL } from './fuel.js';
import { HEAT2 as H2 } from '../../data/heat2.js';
import { hasFlag } from './defs.js';
import { registerApplier, COMMANDS } from '../core/commands.js';
import { BUS } from '../core/bus.js';
import { weatherOffset, seasonBase, windChill } from './weather.js';
import { TEMP as BAL } from '../../data/balance.js';
import { mixChills } from '../threat/mixstate.js';   // v0.10.3 THROW

/** Tuning: read from js/data/balance.js TEMP (G's numbers), with the doc values as the fallback. */
const B = BAL || {};
export const TEMP = Object.freeze({
  SEASON: Object.freeze((B.season || [10, 22, 8, -6]).slice()), NIGHT: B.night ?? -4, UNDER: B.under ?? 12, UNDER_DEPTH: B.underDepth ?? 5,
  MIN: B.min ?? -30, MAX: B.max ?? 45, ROOM_MIN_TILES: 6, OUT_DIV: 20, OUT_R: B.heatRadius ?? 3, HEARTH_OUT_R: B.hearthHeatRadius ?? 6,
});

/** Ice house tuning (3.6). */
export const ICE = Object.freeze({ def: 'icehouse', depth: 8, under: -2, stocked: -5, item: 'ice' });

/**
 * Outdoor base temperature (C) at a tick: the hold's climate (weather.seasonBase: the realm embark climate, or the
 * greenvale row, which is TEMP.SEASON exactly), the night, and with the colony state `s` the weather offset too.
 */
export function outdoorTemp(tick, s = null) {
  return seasonBase(s, tick) + (phaseOf(tick) === 'night' ? TEMP.NIGHT : 0) + (s ? weatherOffset(s, tick) + windChill(s) : 0);
}
/** The band row of level z (C5 v3 levelBand). */
export const levelBand = (z) => bandOfRel(z - zS);
/** The cover array for the D > 1 base: the live cache when it exists, else a rebuild. */
const coverOf = (s) => (s.rt && s.rt.cover && s.rt.cover.length === N ? s.rt.cover : coverRebuild(s));
/** D > 1 base of voxel i with a given cover array (2.6 table). */
export function baseTemp3(s, i, cover, out = outdoorTemp(s.tick, s)) {
  const c = cover[i];
  if (c === 0) return out;
  const t = bandOfRel(((i / PLANE) | 0) - zS).temp;
  if (c >= 3) return t;
  return out + Math.trunc(((t - out) * c) / 3);
}
/** Base temperature of tile i (C, integer) with a given depth map (D > 1: by cover and band; `depth` is then a cover array or ignored). */
export function baseTemp(s, i, depth = s.rt.depth, out = outdoorTemp(s.tick, s)) {
  if (D > 1) return baseTemp3(s, i, depth && depth.isCover ? depth : coverOf(s), out);
  const r = s.L.roof[i];
  if (r !== ROOF.THIN && r !== ROOF.MOUNTAIN) return out;
  const d = depth[i];
  if (d >= TEMP.UNDER_DEPTH) return TEMP.UNDER;
  return out + Math.trunc(((TEMP.UNDER - out) * d) / TEMP.UNDER_DEPTH);
}
const clampT = (v) => (D > 1 ? (v < TEMP3.min ? TEMP3.min : v > TEMP3.max ? TEMP3.max : v) : v < TEMP.MIN ? TEMP.MIN : v > TEMP.MAX ? TEMP.MAX : v);
/** The clamp of the current map (TEMP at D = 1, TEMP3 at D > 1). */
export const tempLimits = () => (D > 1 ? { min: TEMP3.min, max: TEMP3.max } : { min: TEMP.MIN, max: TEMP.MAX });

/**
 * C9.4 (EMBERCROWN-CITY.md 8.2 Ember forging, 8.3): heat hazards. A burning ember furnace scorches: its heat reaches
 * SCORCH.r tiles outdoors (not TEMP.OUT_R), and built on the Ember Layer (levelBand id 'ember', where the rock runs hot)
 * its heat is SCORCH.emberPct of the row's. In a room the furnace's heat counts like any source, so a small forge room
 * on the Ember Layer passes Heatstroke (50 C). scorchAt(s, i) is the furnace's mouth: the voxels within SCORCH.core tiles
 * (Chebyshev) of the footprint of a burning ember furnace on its level, where flesh and cloth burn (a read for F and B;
 * ember-proof gear keeps it off, work/addons.js). Only defs in SCORCH.defs change, so a hold without one hashes as before.
 */
export const SCORCH = Object.freeze({ defs: Object.freeze(['emberfurnace']), r: 5, core: 1, emberPct: 150 });
function scorchSource(b, d, w, h) {
  const z = b.z | 0, onEmber = D > 1 && levelBand(z).id === 'ember';
  const heat = Math.floor(((d.heat | 0) * (onEmber ? SCORCH.emberPct : 100)) / 100);
  return { b, heat, cx: b.x + (w >> 1), cy: b.y + (h >> 1), r: SCORCH.r, z };
}
/** Is voxel i at the mouth of a burning ember furnace (C9.4 heat hazard)? */
export function scorchAt(s, i) {
  const z = (i / PLANE) | 0, p = i - z * PLANE, x = p % W, y = (p / W) | 0;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !SCORCH.defs.includes(b.def) || (b.z | 0) !== z || !isBurning(s, b)) continue;
    const d = structDef(b.def);
    if (!d) continue;
    const [w, h] = sizeOf(d, b.rot | 0);
    if (x >= b.x - SCORCH.core && x <= b.x + w - 1 + SCORCH.core && y >= b.y - SCORCH.core && y <= b.y + h - 1 + SCORCH.core) return true;
  }
  return false;
}

/** Burning heat sources: [{ b, heat, cx, cy, r }] in id order. */
export function heatSources(s) {
  const out = [];
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    const d = structDef(b.def);
    if (!d || !(d.heat > 0) || !isBurning(s, b)) continue;
    const [w, h] = sizeOf(d, b.rot | 0);
    if (SCORCH.defs.includes(b.def)) { out.push(scorchSource(b, d, w, h)); continue; }
    out.push({ b, heat: d.heat | 0, cx: b.x + (w >> 1), cy: b.y + (h >> 1), r: b.def === 'hearth' ? TEMP.HEARTH_OUT_R : TEMP.OUT_R, z: b.z | 0 });
  }
  // D > 1: every ember-pool voxel is a heat source (2.6), in voxel order
  const fl = s.L.fluid;
  if (D > 1 && fl) for (const i of emberVoxels(s)) out.push({ b: null, heat: FLUID.emberHeat, cx: i % W, cy: ((i % PLANE) / W) | 0, r: 1, z: (i / PLANE) | 0 });
  // v0.10.3 THROW: a frost mixture that burst in a room chills it for a while (threat/alchfight.js)
  for (const e of mixChills(s)) out.push({ b: null, def: 'frost', heat: e[1], cx: e[0] % W, cy: ((e[0] % PLANE) / W) | 0, r: 1, z: (e[0] / PLANE) | 0 });
  return out;
}

/** { roomTemp, heat } from the given room labels (a pure function of saved state and s.tick). */
export function tempBuild(s, room, rooms, depth = s.rt.depth, occ = s.rt.occ) {
  if (D > 1) return tempBuild3(s, room, rooms, depth && depth.isCover ? depth : coverOf(s), occ);
  const out = outdoorTemp(s.tick, s);
  const roomTemp = new Array(rooms.length).fill(null);
  const heat = new Int8Array(N);
  // majority base per room: count base values over the room's bounding box
  for (let id = 1; id < rooms.length; id++) {
    const r = rooms[id];
    if (!r) continue;
    const count = new Map();
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const i = y * W + x;
      if (room[i] !== id) continue;
      const v = baseTemp(s, i, depth, out);
      count.set(v, (count.get(v) || 0) + 1);
    }
    let best = out, bn = -1;
    for (const [v, n] of count) if (n > bn || (n === bn && v < best)) { best = v; bn = n; }
    roomTemp[id] = best;
  }
  const sum = new Array(rooms.length).fill(0);
  const h2 = heat2On() ? [] : null;   // v0.9 HEAT: [roomId, src] of the sources in rooms
  for (const src of heatSources(s)) {
    const ci = src.cy * W + src.cx;
    const id = src.cx >= 0 && src.cy >= 0 && src.cx < W && src.cy < H ? room[ci] : 0;
    if (id > 0 && rooms[id]) { sum[id] += src.heat; if (h2) h2.push([id, src]); continue; }
    const add = Math.trunc(src.heat / TEMP.OUT_DIV);
    if (!add) continue;
    for (let y = Math.max(0, src.cy - src.r); y <= Math.min(H - 1, src.cy + src.r); y++) {
      for (let x = Math.max(0, src.cx - src.r); x <= Math.min(W - 1, src.cx + src.r); x++) {
        const i = y * W + x;
        if (room[i]) continue;
        const v = heat[i] + add;
        heat[i] = v > 127 ? 127 : v;
      }
    }
  }
  const ice = iceRooms(s, room, rooms, depth);
  if (h2) { h2All(s, room, rooms, roomTemp, ice, h2, out, occ, heat); return { roomTemp, heat }; }
  for (let id = 1; id < rooms.length; id++) {
    if (roomTemp[id] === null) continue;
    const base = ice[id] !== undefined ? ice[id] : roomTemp[id];
    roomTemp[id] = clampT(base + Math.trunc(sum[id] / Math.max(rooms[id].n, TEMP.ROOM_MIN_TILES)));
  }
  return { roomTemp, heat };
}

/** Room id -> held base temperature for rooms with a finished ice house (sparse object, read by id). */
function iceRooms(s, room, rooms, depth) {
  const out = {};
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || b.def !== ICE.def) continue;
    const i = b.y * W + b.x, id = room[i];
    if (!id || !rooms[id]) continue;
    const r = rooms[id];
    let minDepth = 255;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const j = y * W + x;
      if (room[j] !== id) continue;
      const rf = s.L.roof[j];
      const d = rf === ROOF.THIN || rf === ROOF.MOUNTAIN ? depth[j] : 0;
      if (d < minDepth) minDepth = d;
    }
    const v = minDepth >= ICE.depth ? ICE.under : null;
    if (v !== null && (out[id] === undefined || v < out[id])) out[id] = v;
  }
  return out;
}

// ---- Levels (D > 1) ----------------------------------------------------------------------------------------
function tempBuild3(s, room, rooms, cover, occ = s.rt.occ) {
  const out = outdoorTemp(s.tick, s);
  const roomTemp = new Array(rooms.length).fill(null);
  const heat = new Int8Array(N), ter = s.L.terrain;
  for (let id = 1; id < rooms.length; id++) {
    const r = rooms[id];
    if (!r) continue;
    const b0 = (r.z | 0) * PLANE, count = new Map();
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const i = b0 + y * W + x;
      if (room[i] !== id) continue;
      const v = baseTemp3(s, i, cover, out);
      count.set(v, (count.get(v) || 0) + 1);
    }
    let best = out, bn = -1;
    for (const [v, n] of count) if (n > bn || (n === bn && v < best)) { best = v; bn = n; }
    roomTemp[id] = best;
  }
  const sum = new Array(rooms.length).fill(0);
  const h2 = heat2On() ? [] : null;   // v0.9 HEAT: [roomId, src] of the sources in rooms
  const addHeat = (i, add) => { const v = heat[i] + add; heat[i] = v > 127 ? 127 : v; };
  for (const src of heatSources(s)) {
    const b0 = Math.max(0, Math.min(D - 1, src.z)) * PLANE;
    const inMap = src.cx >= 0 && src.cy >= 0 && src.cx < W && src.cy < H;
    const id = inMap ? room[b0 + src.cy * W + src.cx] : 0;
    if (id > 0 && rooms[id]) { sum[id] += src.heat; if (h2) h2.push([id, src]); continue; }
    const add = Math.trunc(src.heat / TEMP.OUT_DIV);
    if (!add) continue;
    for (let y = Math.max(0, src.cy - src.r); y <= Math.min(H - 1, src.cy + src.r); y++) {
      for (let x = Math.max(0, src.cx - src.r); x <= Math.min(W - 1, src.cx + src.r); x++) {
        const i = b0 + y * W + x;
        if (room[i]) continue;
        addHeat(i, add);
        // heat rises one level through open air
        const u = i + PLANE;
        if (u < N && (ter[u] === TER.AIR || ter[u] === TER.RAMP_TOP) && !room[u]) addHeat(u, add);
      }
    }
  }
  const ice = iceRooms3(s, room, rooms, cover);
  if (h2) { h2All(s, room, rooms, roomTemp, ice, h2, out, occ, heat); return { roomTemp, heat }; }
  for (let id = 1; id < rooms.length; id++) {
    if (roomTemp[id] === null) continue;
    const base = ice[id] !== undefined ? ice[id] : roomTemp[id];
    roomTemp[id] = clampT(base + Math.trunc(sum[id] / Math.max(rooms[id].n, TEMP.ROOM_MIN_TILES)));
  }
  return { roomTemp, heat };
}
function iceRooms3(s, room, rooms, cover) {
  const out = {};
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || b.def !== ICE.def) continue;
    const z = b.z | 0, i = z * PLANE + b.y * W + b.x, id = room[i];
    if (!id || !rooms[id] || z - zS > TEMP3.iceRel) continue;
    const r = rooms[id], b0 = (r.z | 0) * PLANE;
    let minCover = 3;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const j = b0 + y * W + x; if (room[j] === id && cover[j] < minCover) minCover = cover[j]; }
    if (minCover >= 3 && (out[id] === undefined || ICE.under < out[id])) out[id] = ICE.under;
  }
  return out;
}

/** From scratch (C13 rebuild): rooms and depth rebuilt from saved state too. */
export function tempRebuild(s) {
  const occ = occRebuild(s), r = roomsBuild(s, occ, walkRebuild(s, occ));
  if (D > 1) return tempBuild3(s, r.room, r.rooms, coverRebuild(s), occ);
  return tempBuild(s, r.room, r.rooms, depthRebuild(s), occ);
}

// ---- v0.11 COLD (heaters and chillers; world/climate.js fills this in, so there is no import cycle) ----
// on(s): the hold has one. heat(s, room, rooms, T, leakPct, open, occ) then brings each room of T towards its machines' numbers and
// warms the open air behind the chillers; info(s, id, r) adds what they do to roomTempInfo's answer. All unset or off: as before.
export const CLIMATE_HOOK = { on: null, heat: null, info: null };
/** The temperatures worked out anew from the rooms as they are (the caches stay). */
export const tempFresh = (s) => tempBuild(s, s.rt.room, s.rt.rooms);
let tempPassFn = null;
/** v0.10.2 AIR: fn(s) runs at the end of a tick once the rooms are true again, before their warmth (gas.js gasReshape). */
export function onTempPass(fn) { tempPassFn = fn; }
/** The endOfTick 'temperature' pass. */
export function temperaturePass(s) {
  if (tempPassFn) tempPassFn(s);
  const t = tempBuild(s, s.rt.room, s.rt.rooms);
  s.rt.roomTemp = t.roomTemp;
  s.rt.heat = t.heat;
}

/** Sets the temperature flag on every tick where the outdoor base changes (night, season). */
export function tempBaseSystem(s) {
  if (s.tick > 0 && outdoorTemp(s.tick, s) !== outdoorTemp(s.tick - 1, s)) s.rt.dirty.temperature = true;
}

/** Room temperature by id (C), or null for outdoors. */
export const roomTempOf = (s, id) => (id > 0 && s.rt.roomTemp[id] !== undefined ? s.rt.roomTemp[id] : null);

export function installTemperature() {
  registerRebuild('roomTemp', (s) => tempRebuild(s).roomTemp);
  registerRebuild('heat', (s) => tempRebuild(s).heat);
  registerEndOfTick('temperature', (s) => temperaturePass(s));
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'temp-base')) registerSystem('weather', 'temp-base', tempBaseSystem, 0);
  installHeat2();
}

// ---- v0.9 HEAT (HEAT2: a room model you can read and manage) ----------------------------------------------------
// js/data/heat2.js has the rule in full. Each room: temp = base + heat - lost, every term an integer the UI can show
// (roomTempInfo): the base (outdoor air, the ground's blend toward the rock's warmth, or an ice house's hold), the heat of
// each kind of fire and of the vents (heat x gainPct / 100 / max(tiles, 6), per kind, truncated), and what is lost: the
// heat's leak through doors, windows, open sky and thin built walls (cut by rugs and tapestries), the draft of the
// outdoor air through the openings to the outside, and the heat a vent takes from the room. A pure function of saved
// state and the tick (C13): the rebuilds hold. A fire's mode (fuel.js) is kept by thermostatSystem below.
export { tempAt } from './terrain.js';   // the UI's read of one voxel (rooms, fires, weather)
const COOL_ROOM = 4;   // C: the most an ice house's dug room reads (not deep enough to hold ICE.under)
const h2Leak = (d) => (hasFlag(d, 'window') ? H2.leak.window : H2.leak[d.id] !== undefined ? H2.leak[d.id] : H2.doorDefault);
const h2Size = (rec) => Math.max(rec.n, TEMP.ROOM_MIN_TILES);
const h2C = (heat, rec) => Math.trunc(Math.trunc((heat * H2.gainPct) / 100) / h2Size(rec));
/** Split integer `total` over integer weights (largest remainder, ties to the first): the parts sum to total. */
function h2Alloc(total, w) {
  const sum = w.reduce((a, b) => a + b, 0), out = w.map(() => 0);
  if (!total || sum <= 0) return out;
  const sg = total < 0 ? -1 : 1, t = Math.abs(total);
  let left = t;
  for (let k = 0; k < w.length; k++) { out[k] = Math.floor((t * w[k]) / sum); left -= out[k]; }
  const order = w.map((_, k) => k).filter((k) => w[k] > 0).sort((p, q) => ((t * w[q]) % sum) - ((t * w[p]) % sum) || p - q);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k]]++;
  return out.map((v) => v * sg);
}
const isVent = (b) => !!b && b.st === 'done' && b.def === H2.vent.def;

/** Vents, across rooms: { vin[id], vout[id], vn[id] (vents feeding room id) }. srcs: [roomId, src] of room sources. */
function h2Vents(s, room, rooms, srcs) {
  const len = rooms.length, rem = new Array(len).fill(0), vin = new Array(len).fill(0), vout = new Array(len).fill(0), vn = new Array(len).fill(0);
  let any = false;
  for (const b of s.bld) if (isVent(b)) { any = true; break; }
  if (!any) return { vin, vout, vn };
  // forge heat: burning heat sources that burn no fuel (forges, furnaces, kilns, stoves)
  for (const [id, src] of srcs) if (src.b && !usesFuel(s, src.b)) rem[id] += src.heat;
  for (const b of s.bld) {
    if (!isVent(b)) continue;
    const z = b.z | 0, b0 = z * PLANE, a = room[b0 + b.y * W + b.x];
    if (!a || !rooms[a]) continue;
    for (let k = 0; k < 4; k++) {
      const x1 = b.x + DX4[k], y1 = b.y + DY4[k], x2 = b.x + 2 * DX4[k], y2 = b.y + 2 * DY4[k];
      if (x2 < 0 || y2 < 0 || x2 >= W || y2 >= H) continue;
      if (room[b0 + y1 * W + x1]) continue;                 // the wall between
      const bb = room[b0 + y2 * W + x2];
      if (!bb || bb === a || !rooms[bb] || rem[bb] <= 0) continue;
      const mv = Math.min(H2.vent.max, Math.trunc((rem[bb] * H2.vent.pct) / 100));
      if (mv <= 0) continue;
      rem[bb] -= mv; vin[a] += mv; vout[bb] += mv; vn[a]++;
      break;
    }
  }
  return { vin, vout, vn };
}

/** The bounds of room id: its openings, walls and insulation. */
function h2Bounds(s, id, rec, room, occ) {
  const b0 = (rec.z | 0) * PLANE, ter = s.L.terrain, seen = new Set(), opened = new Set(), insSeen = new Set();
  const r = { door: 0, doorN: 0, doorOut: 0, window: 0, windowN: 0, windowOut: 0, lined: 0, thin: 0, cut: 0, insN: 0 };
  for (let y = rec.y0; y <= rec.y1; y++) for (let x = rec.x0; x <= rec.x1; x++) {
    const c = b0 + y * W + x;
    if (room[c] !== id) continue;
    const bin = occ[c];
    if (bin >= 0 && !insSeen.has(bin)) {
      insSeen.add(bin);
      const bi = s.bld[bin];
      if (bi && bi.st === 'done' && H2.insul[bi.def]) { r.cut += H2.insul[bi.def]; r.insN++; }
    }
    for (let k = 0; k < 4; k++) {
      const nx = x + DX4[k], ny = y + DY4[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = b0 + ny * W + nx;
      if (room[j] === id || seen.has(j)) continue;
      seen.add(j);
      const bid = occ[j], b = bid >= 0 ? s.bld[bid] : null, d = b && b.st === 'done' ? structDef(b.def) : null;
      if (d && (hasFlag(d, 'door') || hasFlag(d, 'window'))) {
        if (opened.has(bid)) continue;
        opened.add(bid);
        const fx = nx + DX4[k], fy = ny + DY4[k];
        const far = fx >= 0 && fy >= 0 && fx < W && fy < H ? room[b0 + fy * W + fx] : 0;
        const inner = far > 0 && far !== id;
        const lk = inner ? h2Leak(d) >> 1 : h2Leak(d);
        if (hasFlag(d, 'window')) { r.window += lk; r.windowN++; if (!inner) r.windowOut += lk; } else { r.door += lk; r.doorN++; if (!inner) r.doorOut += lk; }
      } else if (TER_OPAQUE[ter[j]]) r.lined++;
      else if (d && hasFlag(d, 'wall')) { if (H2.lined.includes(d.id) || d.id === 'chiller') r.lined++; else r.thin++; }   // v0.11 COLD: a chiller is packed with cork
    }
  }
  r.cut = Math.min(H2.insulMax, r.cut);
  return r;
}

/** One room: { temp, base, baseKind, sources, losses, insulPct, leakPct }. groups: [{ def, n, heat }] in first-id order. */
function h2Room(s, id, rec, base, baseKind, groups, v, bnd, out) {
  const sources = [];
  let G = 0;
  for (const g of groups) { const c = h2C(g.heat, rec); sources.push({ kind: 'fire', def: g.def, n: g.n, heat: g.heat, c }); G += c; }
  if (v.vin[id]) { const c = h2C(v.vin[id], rec); sources.push({ kind: 'vent', def: H2.vent.def, n: v.vn[id], heat: v.vin[id], c }); G += c; }
  const ventOut = v.vout[id] ? h2C(v.vout[id], rec) : 0;
  const sky = (rec.sky | 0) * H2.leak.sky;
  const wall = bnd.thin + bnd.lined > 0 ? Math.trunc((H2.wallLeak * bnd.thin) / (bnd.thin + bnd.lined)) : 0;
  const raw = bnd.door + bnd.window + sky + wall, outRaw = bnd.doorOut + bnd.windowOut + sky + wall;
  const keep = 100 - bnd.cut;
  const leak = Math.min(H2.leakMax, Math.trunc((raw * keep) / 100));
  const net = G - ventOut;
  const heatLoss = net > 0 ? Math.trunc((net * leak) / 100) : 0;
  const draftPct = baseKind === 'ice' ? 0 : Math.min(H2.draftMax, Math.trunc((Math.trunc((outRaw * keep) / 100) * H2.draftPct) / 100));
  const draft = Math.trunc(((base - out) * draftPct) / 100);
  const a = h2Alloc(heatLoss, [bnd.door, bnd.window, sky, wall]), b = h2Alloc(draft, [bnd.doorOut, bnd.windowOut, sky, wall]);
  const losses = [];
  const KINDS = ['door', 'window', 'sky', 'wall'], NS = [bnd.doorN, bnd.windowN, rec.sky | 0, bnd.thin];
  for (let k = 0; k < 4; k++) if (a[k] || b[k]) losses.push({ kind: KINDS[k], n: NS[k], c: a[k] + b[k], heat: a[k], draft: b[k] });
  if (ventOut) losses.push({ kind: 'vent', n: 1, c: ventOut, heat: ventOut, draft: 0 });
  const temp = clampT(base + net - heatLoss - draft);
  return { temp, base, baseKind, sources, losses, insulPct: bnd.cut, insulN: bnd.insN, leakPct: leak, draftPct, gain: G };
}

/** Group the sources of each room by def, in first-id order: groups[id] = [{ def, n, heat }]. */
function h2Groups(srcs, len) {
  const groups = new Array(len);
  for (const [id, src] of srcs) {
    const def = src.b ? src.b.def : src.def || 'ember_pool';
    const list = groups[id] || (groups[id] = []);
    let g = list.find((x) => x.def === def);
    if (!g) list.push((g = { def, n: 0, heat: 0 }));
    g.n++; g.heat += src.heat;
  }
  return groups;
}
/** Ice-house rooms (any, not only deep ones): room id -> true. */
function h2IceHouses(s, room) {
  const out = new Set();
  for (const b of s.bld) if (b && b.st === 'done' && b.def === H2.coolDef) { const id = room[(b.z | 0) * PLANE + b.y * W + b.x]; if (id) out.add(id); }
  return out;
}
function h2BaseOf(id, rec, base, ice, cool, out) {
  if (ice[id] !== undefined) return [ice[id], 'ice'];
  if (cool.has(id) && rec.under) return [Math.min(base, COOL_ROOM), 'ice'];
  return [base, base === out ? 'outdoor' : 'ground'];
}
/** The HEAT2 pass over every room: roomTemp[id] (holding each room's majority base) becomes its temperature. */
function h2All(s, room, rooms, roomTemp, ice, srcs, out, occ, heat) {
  const v = h2Vents(s, room, rooms, srcs), groups = h2Groups(srcs, rooms.length), cool = h2IceHouses(s, room);
  const leak = CLIMATE_HOOK.on !== null && CLIMATE_HOOK.on(s) ? new Array(rooms.length).fill(0) : null;   // v0.11 COLD
  for (let id = 1; id < rooms.length; id++) {
    if (roomTemp[id] === null || !rooms[id]) continue;
    const [base, kind] = h2BaseOf(id, rooms[id], roomTemp[id], ice, cool, out);
    const q = h2Room(s, id, rooms[id], base, kind, groups[id] || [], v, h2Bounds(s, id, rooms[id], room, occ), out);
    roomTemp[id] = q.temp;
    if (leak) leak[id] = q.leakPct;
  }
  if (leak) CLIMATE_HOOK.heat(s, room, rooms, roomTemp, leak, heat, occ);
}

/** The comfort word of a temperature: 'freezing' (< 0), 'cold' (< cool), 'cool' (< comfort), 'comfortable', 'hot' (> hot). */
export function comfortOf(t) { return t < 0 ? 'freezing' : t < H2.cool ? 'cold' : t < H2.comfort ? 'cool' : t > H2.hot ? 'hot' : 'comfortable'; }

/**
 * UI read: why room `roomId` is as warm as it is. { id, temp, outdoor, base, baseKind ('outdoor' | 'ground' | 'ice'),
 * sources: [{ kind 'fire' | 'vent' | 'machine' (v0.11: heaters and chillers; a chiller's c is below 0 in the room it cools), def, n,
 * heat, c (C) }], losses: [{ kind 'door' | 'window' | 'sky' | 'wall' | 'vent', n, c (C, negative when the outdoor air warms the room) }], insulPct, leakPct, comfort, comfortAt } or null. With HEAT2
 * on, temp = base + sum(sources c) - sum(losses c), clamped, and equals the live room temperature.
 */
export function roomTempInfo(s, roomId) {
  const rooms = s.rt.rooms, room = s.rt.room, rec = rooms && roomId > 0 ? rooms[roomId] : null;
  if (!rec) return null;
  const out = outdoorTemp(s.tick, s), b0 = (rec.z | 0) * PLANE, depth = D > 1 ? coverOf(s) : s.rt.depth;
  const count = new Map();
  for (let y = rec.y0; y <= rec.y1; y++) for (let x = rec.x0; x <= rec.x1; x++) {
    const i = b0 + y * W + x;
    if (room[i] !== roomId) continue;
    const v = D > 1 ? baseTemp3(s, i, depth, out) : baseTemp(s, i, depth, out);
    count.set(v, (count.get(v) || 0) + 1);
  }
  let base = out, bn = -1;
  for (const [v, n] of count) if (n > bn || (n === bn && v < base)) { base = v; bn = n; }
  const srcs = [];
  for (const src of heatSources(s)) {
    if (src.cx < 0 || src.cy < 0 || src.cx >= W || src.cy >= H) continue;
    const id = room[Math.max(0, Math.min(D - 1, src.z)) * PLANE + src.cy * W + src.cx];
    if (id > 0 && rooms[id]) srcs.push([id, src]);
  }
  const ice = D > 1 ? iceRooms3(s, room, rooms, depth) : iceRooms(s, room, rooms, depth);
  const groups = h2Groups(srcs, rooms.length)[roomId] || [];
  let r;
  if (heat2On()) {
    const [b, kind] = h2BaseOf(roomId, rec, base, ice, h2IceHouses(s, room), out);
    r = h2Room(s, roomId, rec, b, kind, groups, h2Vents(s, room, rooms, srcs), h2Bounds(s, roomId, rec, room, s.rt.occ), out);
    if (CLIMATE_HOOK.on !== null && CLIMATE_HOOK.on(s)) CLIMATE_HOOK.info(s, roomId, r);   // v0.11 COLD
  } else {
    const b = ice[roomId] !== undefined ? ice[roomId] : base, size = h2Size(rec);
    r = { temp: s.rt.roomTemp[roomId] !== undefined && s.rt.roomTemp[roomId] !== null ? s.rt.roomTemp[roomId] : b, base: b, baseKind: ice[roomId] !== undefined ? 'ice' : b === out ? 'outdoor' : 'ground',
      sources: groups.map((g) => ({ kind: 'fire', def: g.def, n: g.n, heat: g.heat, c: Math.trunc(g.heat / size) })), losses: [], insulPct: 0, insulN: 0, leakPct: 0, draftPct: 0 };
  }
  return { id: roomId, outdoor: out, comfort: comfortOf(r.temp), comfortAt: H2.comfort, ...r };
}

// ---- Fire modes (thermostat) ----
/** Would fire b's room (or its spot outdoors) be below comfort without it? */
export function fireWanted(s, b) {
  const d = structDef(b.def);
  if (!d) return false;
  const [w, h] = sizeOf(d, b.rot | 0), cx = b.x + (w >> 1), cy = b.y + (h >> 1), i = (b.z | 0) * PLANE + cy * W + cx;
  const id = s.rt.room && s.rt.room[i];
  if (!id) return baseTemp(s, i) < H2.comfort;
  const info = roomTempInfo(s, id);
  if (!info) return false;
  let own = 0;
  if (isBurning(s, b)) own = Math.trunc((h2C(d.heat | 0, s.rt.rooms[id]) * (100 - info.leakPct)) / 100);
  return info.temp - own < H2.comfort;
}
/** Tick system (slot 'fire', after the burn): drops entries of gone fires; banks or lights the Only-when-cold fires. */
export function thermostatSystem(s) {
  if (!heat2On() || s.tick % FUEL.every !== 0) return;
  const r = s.colony && s.colony.heat2;
  if (!r || !r.m.length) return;
  const keep = r.m.filter((e) => { const b = s.bld[e[0]]; return !!b && b.def === e[1]; });
  if (keep.length !== r.m.length) r.m = keep;
  for (const e of r.m) {
    if (e[2] !== 'cold') continue;
    const b = s.bld[e[0]];
    if (b.st !== 'done') continue;
    const nb = fireWanted(s, b) ? 0 : 1;
    if (nb !== e[3]) { e[3] = nb; s.rt.dirty.temperature = true; s.rt.dirty.light = true; }
  }
}
function heat2ModeCmd(s, c) {
  if (!heat2On()) return { ok: false, reason: 'heat2Mode: not available yet' };
  const b = s.bld[c.bId];
  if (!b || !isFire(b)) return { ok: false, reason: 'heat2Mode: not a fire' };
  let r = s.colony.heat2;
  const k = r ? r.m.findIndex((e) => e[0] === b.id) : -1;
  if (c.mode === 'on') { if (k >= 0) r.m.splice(k, 1); } else {
    if (!r) r = s.colony.heat2 = { v: 1, m: [] };
    const e = [b.id, b.def, c.mode, 0];
    if (k >= 0) r.m[k] = e; else { r.m.push(e); r.m.sort((p, q) => p[0] - q[0]); }
    if (c.mode === 'cold' && b.st === 'done') e[3] = fireWanted(s, b) ? 0 : 1;
  }
  s.rt.dirty.temperature = true; s.rt.dirty.light = true;
  return { ok: true };
}
/** The mode of fire b for the UI ('on' | 'cold' | 'off'), and whether it burns now. */
export function fireModeInfo(s, b) {
  const e = heat2On() ? fireModeEntry(s, b) : null;
  return { fire: isFire(b), mode: e ? e[2] : 'on', burning: isBurning(s, b), held: fireHeld(s, b), fuel: usesFuel(s, b) ? fuelTicks(s, b) : null };
}

const H2_DEFS = new Set([H2.vent.def, ...Object.keys(H2.insul)]);
function h2Touch(s, b) { if (heat2On() && b && H2_DEFS.has(b.def)) s.rt.dirty.temperature = true; }
function h2Removed(s, b) {
  h2Touch(s, b);
  const r = s.colony && s.colony.heat2;
  if (!r || !b) return;
  const k = r.m.findIndex((e) => e[0] === b.id);
  if (k >= 0) r.m.splice(k, 1);
}
const h2Placed = (s, b) => { if (b && b.st === 'done') h2Touch(s, b); };
function installHeat2() {
  if (!tickSystems().some((x) => x.slot === 'fire' && x.name === 'thermostat')) registerSystem('fire', 'thermostat', thermostatSystem, 5);
  if ('heat2Mode' in COMMANDS) registerApplier('heat2Mode', heat2ModeCmd);
  if (!BUS.built.includes(h2Touch)) BUS.built.push(h2Touch);
  if (!BUS.placed.includes(h2Placed)) BUS.placed.push(h2Placed);
  if (!BUS.removed.includes(h2Removed)) BUS.removed.push(h2Removed);
}

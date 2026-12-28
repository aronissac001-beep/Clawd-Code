// Contract C5 (owner B; reviewers C, E, H; frozen at the end of Stage 0, additions any time):
// the terrain write API, invalidation, and the read API (doc 3.3, 3.4, 12.3, 13.3).
//
// WRITES. Every runtime tile write goes through this file (mapgen writes s.L directly before
// initRuntime). Each write, in the same call:
//   - updates the incremental caches it touches (rt.walkCost, rt.occ, rt.support, rt.depth);
//   - sets the end-of-tick dirty flags in rt.dirty (regions, rooms, temperature, light) and pushes
//     the tile to rt.dirty.tiles (the dirty area list the end-of-tick passes read);
//   - queues a render patch: every listener added with onRenderDirty(fn) is called fn(i). The
//     renderer (C) registers its markDirty(tx, ty) there; js/game/ never imports js/engine/render/,
//     and the sim never reads what the listener does (render-only, C13);
//   - calls the sim-side write hooks (onTileWrite) so other incremental indexes stay exact (E's
//     plant and designation indexes). Hooks must be deterministic.
//   Flags are only set when something they depend on changed (passability for regions, walls and
//   opacity for rooms and light, roofs for light and temperature).
//
// FUEL (Stage 1b): fuel.js holds the light and fire fuel rules and E's refuel API (re-exported).
//
// READS (for C, E, F, H): lightAt, tempAt, regionOf, regionDist, plus reachable, compOf,
// passable, walkAt, depthAt, supportAt, roofAt, isKnown. All take (s, i[, side]); side 0 or 'col'
// is the colonist label set, 1 or 'hos' the hostile one (12.3).
//
// INSTALL. installWorld() registers the C13 rebuilds of B's keys, the endOfTick 'regions', 'rooms'
// and 'light' passes, and the world tick systems (fog in 'movement', plant growth in 'plants', cave-ins
// in 'mechanisms'). It is idempotent and has to run again after a bus reset (tests). Nothing happens
// at import.

import { W, H, N, D, PLANE, TER, TER_MINEABLE, TER_OPAQUE, TER_FLOOR, TER_UP, TER_DOWN, ROOF, TILE, getBit, setBit, DX8, DY8 } from '../core/grid.js';
import { emit } from '../core/events.js';
import { registerRebuild, RT_KEYS } from '../core/rtcontract.js';
import { registerEndOfTick } from '../core/bus.js';
import {
  WALK_DOOR, SUPPORT_RADIUS, sideOf, passW, walkOf, isOpaque, isSupport, isDepthSource, footprint,
  occRebuild, walkRebuild, supportRebuild, depthRebuild, supportPatch,
} from './pass.js';
import { regionsPass, regionRebuild, regionHRebuild, regionGraphRebuild } from './regions.js';
import { structDef } from './defs.js';
import { checkCollapse, bindTerrain, installSupport } from './support.js';
import { markClaimsDirty } from './claims.js';
import { installLight } from './light.js';
import { installFog } from './fog.js';
import { installPlants } from './plants.js';
import { installRooms, bindRoof, ROOM } from './rooms.js';
import { roofLayers } from './roofs.js';
import { installTemperature, baseTemp, TEMP as TEMP_ } from './temperature.js';
import { installFuel, setFuelRules } from './fuel.js';
import { setWorldStage, worldStage2, ensureWorld } from './worldrec.js';
import { installWeather, bindWeatherTerrain, bindLightning } from './weather.js';
import { installFire, bindFireTerrain, ignite } from './fire.js';
import { installAir } from './air.js';
import { installMechanisms, bindMechTerrain } from './mechanisms.js';
import { installBlight, bindBlightTerrain } from './blight.js';
import { waystoneVeto } from './claims.js';
import { BUS } from '../core/bus.js';
import {
  refreshColumn, coverRebuild, skyZRebuild, canStair, canRamp, canChannel, channelResult, fallTarget, itemFalls,
  fallDamage, fallItemHp, isVerticalTer, removeResult,
} from './vertical.js';

export { WALK_DOOR, SIDE, setStructureInfo, DOOR_WALK10, SUPPORT_RADIUS, SUPPORT_CAP } from './pass.js';
export { regionOf, regionDist, reachable, compOf } from './regions.js';
export { setWorldStage, worldStage2, worldRec } from './worldrec.js';
export { linksOf, coverAt, skyZAt, upOK, downOK, canStair, canRamp, canChannel, stairKindAt, fallTarget, removeTarget, removeResult, isUpPiece } from './vertical.js';
export {
  FUEL, fuelEnabled, usesFuel, fuelTicks, fuelCap, fuelDays, isBurning, acceptsFuel, needsRefuel, fuelWanted, addFuel,
  refuelTargets, fuelStockDays, hearthFuelDays,
} from './fuel.js';

// ---- Listeners ----------------------------------------------------------------------------------
const renderSinks = [];
/** Render patch queue: fn(i) for every tile whose baked look may have changed. Returns an unsubscribe. */
export function onRenderDirty(fn) { renderSinks.push(fn); return () => { const k = renderSinks.indexOf(fn); if (k >= 0) renderSinks.splice(k, 1); }; }
const markRender = (i) => { for (let k = 0; k < renderSinks.length; k++) renderSinks[k](i); };

const minedHooks = [];
/** Sim-side hook after a tile is mined: fn(s, i, colId, ore) (F's Seam Follower). Returns an unsubscribe. */
export function onMined(fn) { minedHooks.push(fn); return () => { const k = minedHooks.indexOf(fn); if (k >= 0) minedHooks.splice(k, 1); }; }

const writeHooks = [], solidHooks = [];
/**
 * Sim-side write hook: fn(s, i, layer, before, after) after a layer write. Returns an unsubscribe. v0.9.1: with
 * { solid: true } the hook hears only 'terrain' and 'floor' writes, so the hot fog writes ('known') never call it.
 */
export function onTileWrite(fn, { solid = false } = {}) {
  const list = solid ? solidHooks : writeHooks;
  list.push(fn);
  return () => { const k = list.indexOf(fn); if (k >= 0) list.splice(k, 1); };
}
const hook = (s, i, layer, before, after) => {
  for (let k = 0; k < writeHooks.length; k++) writeHooks[k](s, i, layer, before, after);
  if (solidHooks.length && (layer === 'terrain' || layer === 'floor')) for (let k = 0; k < solidHooks.length; k++) solidHooks[k](s, i, layer, before, after);
};

// ---- Dirty helpers ---------------------------------------------------------------------------------
/** Flag bits for invalidate(): which end-of-tick passes a change feeds. */
export const INV = Object.freeze({ REGIONS: 1, ROOMS: 2, TEMPERATURE: 4, LIGHT: 8, RENDER: 16 });
/** Set end-of-tick flags for tile i and queue its render patch (INV bits). Exposed for B's own systems. */
export function invalidate(s, i, bits) {
  const d = s.rt.dirty;
  if (bits & INV.REGIONS) d.regions = true;
  if (bits & INV.ROOMS) d.rooms = true;
  if (bits & INV.TEMPERATURE) d.temperature = true;
  if (bits & INV.LIGHT) d.light = true;
  if (bits & (INV.REGIONS | INV.ROOMS | INV.TEMPERATURE | INV.LIGHT)) d.tiles.push(i);
  if (bits & INV.RENDER) markRender(i);
}

/** Re-derive walkCost of tile i; returns INV bits for what changed (regions when passability did). */
function refreshWalk(s, i) {
  const rt = s.rt, before = rt.walkCost[i], after = walkOf(s, i);
  if (before === after) return 0;
  rt.walkCost[i] = after;
  return passW(before, 0) !== passW(after, 0) || passW(before, 1) !== passW(after, 1) ? INV.REGIONS | INV.ROOMS | INV.TEMPERATURE : 0;
}
/** After a support source changed at (x, y): patch rt.support. */
const refreshSupport = (s, i) => supportPatch(s, i % W, (i / W) | 0);
/** After a depth source changed: depth is recomputed whole (rare: roofs and terrain at the open edge). */
const refreshDepth = (s) => { s.rt.depth = depthRebuild(s); };

/** A support at i is gone: rock it held comes down (support.js), and a built roof with nothing left in reach goes with it. */
function supportLost(s, i) {
  checkCollapse(s, i);
  const R = ROOM.roofReach, x = i % W, y = ((i % PLANE) / W) | 0, b = i - (i % PLANE), roof = s.L.roof, sup = s.rt.support;
  for (let yy = Math.max(0, y - R); yy <= Math.min(H - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(W - 1, x + R); xx++) {
    const j = b + yy * W + xx;
    if (roof[j] === ROOF.BUILT && sup[j] > R) setRoof(s, j, ROOF.OPEN);
  }
}

// ---- Write API ----------------------------------------------------------------------------------
/**
 * Mine a rock or rubble tile (3.4). It becomes rough floor (stone material kept, ore cleared),
 * roofed thin at depth 1-4 and overhead deeper; the 8 neighbours become known. Sets the region,
 * room, temperature and light flags, queues the render patch and emits `mined` (and `oreFound`
 * for newly known ore). The caller (E's mine toil) spawns the yield and clears the Mine
 * designation through its own index.
 * @returns {null | { mat: number, ore: number, rubble: boolean, depth: number }} null when not mineable
 */
export function mineTile(s, i, colId = null) { return mineAs(s, i, TER.ROUGH, colId); }
/** C5 v3 name of mineTile: mine voxel i to rough floor (the ceiling is whatever is above). */
export const mineVoxel = (s, i, colId = null) => mineTile(s, i, colId);
/**
 * Mine rock or rubble at i into terrain `ter` (rough floor, or a stair or ramp voxel for the Stairs and Ramp
 * designations). At D = 1 this is exactly Stage 2's mineTile (roofed by depth). At D > 1 no THIN or MOUNTAIN
 * roof is written (2.4: real rock above is the ceiling) and the 8 planar neighbours on the same level become
 * known.
 */
function mineAs(s, i, ter, colId) {
  const L = s.L, rt = s.rt, t = L.terrain[i];
  if (!TER_MINEABLE[t]) return null;
  const rubble = t === TER.RUBBLE;
  const mat = L.mat[i], ore = rubble ? 0 : L.ore[i], depth = rt.depth[i];
  L.terrain[i] = ter;
  if (ore) L.ore[i] = 0;
  if (D === 1) {
    const roof = depth >= 5 ? ROOF.MOUNTAIN : ROOF.THIN;
    const roofBefore = L.roof[i];
    if (roofBefore !== ROOF.MOUNTAIN || roof === ROOF.MOUNTAIN) L.roof[i] = roof; // an overhead roof is never thinned
  }
  setBit(L.known, i, 1);
  const base = i - (i % PLANE), x = i % W, y = ((i % PLANE) / W) | 0;
  for (let d = 0; d < 8; d++) {
    const nx = x + DX8[d], ny = y + DY8[d];
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = base + ny * W + nx;
    if (getBit(L.known, j)) continue;
    setBit(L.known, j, 1);
    if (L.terrain[j] === TER.ROCK && L.ore[j]) emit(s, 'oreFound', { i: j, ore: L.ore[j] });
    if (writeHooks.length) hook(s, j, 'known', 0, 1);
  }
  refreshWalk(s, i);
  refreshSupport(s, i);
  refreshColumn(s, i);
  markClaimsDirty(s);
  // depth is unchanged: the mined tile keeps a rock roof, so it is not a depth source
  invalidate(s, i, INV.REGIONS | INV.ROOMS | INV.TEMPERATURE | INV.LIGHT | INV.RENDER);
  if (D > 1 && i + PLANE < N) markRender(i + PLANE);          // the level above shows the opening (6.3)
  if (writeHooks.length || solidHooks.length) { hook(s, i, 'terrain', t, ter); if (ore) hook(s, i, 'ore', ore, 0); }
  emit(s, 'mined', { i, mat, ore, colId });
  for (let k = 0; k < minedHooks.length; k++) minedHooks[k](s, i, colId, ore);
  if (worldStage2()) discoverAround(s, i);
  // a support is gone: roofed tiles around it that lost their last support cave in (risky mining, 3.4)
  supportLost(s, i);
  return { mat, ore, rubble, depth };
}

/**
 * Discoveries (3.5, Stage 2): a mined tile that opens onto a cavern (moss under the mountain), an
 * underground pool or spring, or an Old Crown vault wall emits `discovery` { kind, i } the first time
 * each kind is met (s.colony.world.disc keeps the kinds found).
 */
function discoverAround(s, i) {
  const base = i - (i % PLANE), x = i % W, y = ((i % PLANE) / W) | 0;
  for (let d = 0; d < 8; d++) {
    const nx = x + DX8[d], ny = y + DY8[d];
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = base + ny * W + nx, t = s.L.terrain[j], roofed = s.L.roof[j] === ROOF.MOUNTAIN;
    let kind = null;
    if (t === TER.MOSS && roofed) kind = 'cavern';
    else if (t === TER.SHALLOW && roofed) kind = 'spring';
    else if (s.rt.occ[j] >= 0) { const b = s.bld[s.rt.occ[j]]; if (b && b.name === 'Old Crown wall') kind = 'vault'; }
    if (!kind) continue;
    const w = ensureWorld(s);
    if (!w.disc) w.disc = [];
    if (w.disc.includes(kind)) continue;
    w.disc.push(kind); w.disc.sort();
    emit(s, 'discovery', { kind, i: j });
  }
}

/** General terrain write (cave-ins to rubble, tilling, ice, mapgen fixes at runtime). */
export function setTerrain(s, i, ter, mat = s.L.mat[i]) {
  const L = s.L, before = L.terrain[i];
  if (before === ter && L.mat[i] === mat) return false;
  const wasSupport = isSupport(s, i), wasOpaque = TER_OPAQUE[before], wasSource = isDepthSource(s, i);
  L.terrain[i] = ter; L.mat[i] = mat;
  let bits = INV.RENDER | refreshWalk(s, i);
  if (D > 1 && (TER_UP[before] !== TER_UP[ter] || TER_DOWN[before] !== TER_DOWN[ter])) bits |= INV.REGIONS;
  const lost = wasSupport && !isSupport(s, i);
  if (wasSupport !== isSupport(s, i)) refreshSupport(s, i);
  if (wasSource !== isDepthSource(s, i)) refreshDepth(s);
  if (wasOpaque !== TER_OPAQUE[ter]) bits |= INV.LIGHT | INV.ROOMS | INV.TEMPERATURE;
  if (refreshColumn(s, i)) bits |= INV.LIGHT | INV.TEMPERATURE;
  markClaimsDirty(s);
  invalidate(s, i, bits);
  if (D > 1 && i + PLANE < N) markRender(i + PLANE);
  if (writeHooks.length || solidHooks.length) hook(s, i, 'terrain', before, ter);
  if (lost) supportLost(s, i);
  if (ter === TER.AIR && before !== TER.AIR) fallFrom(s, i);
  return true;
}

/** Constructed floor id (0 none). Room stats change (beauty, value); the chunk patch redraws. */
export function setFloor(s, i, floor) {
  const before = s.L.floor[i];
  if (before === floor) return false;
  s.L.floor[i] = floor;
  invalidate(s, i, INV.ROOMS | INV.RENDER);
  if (writeHooks.length || solidHooks.length) hook(s, i, 'floor', before, floor);
  return true;
}

/** Roof (ROOF.*). Changes darkness (light), room roofing and temperature, and possibly depth. */
export function setRoof(s, i, roof) {
  const before = s.L.roof[i];
  if (before === roof) return false;
  const wasSource = isDepthSource(s, i);
  s.L.roof[i] = roof;
  refreshColumn(s, i);
  if (wasSource !== isDepthSource(s, i)) refreshDepth(s);
  markClaimsDirty(s);
  invalidate(s, i, INV.LIGHT | INV.ROOMS | INV.TEMPERATURE | INV.RENDER);
  if (writeHooks.length) hook(s, i, 'roof', before, roof);
  return true;
}

/** Plant kind and growth (plants are drawn per frame; no end-of-tick pass depends on them). */
export function setPlant(s, i, plant, growth = 0) {
  const before = s.L.plant[i];
  s.L.plant[i] = plant; s.L.growth[i] = growth;
  if (before !== plant && writeHooks.length) hook(s, i, 'plant', before, plant);
}
/** Growth only (the plants system's hot path: no hooks, no flags). */
export function setGrowth(s, i, growth) { s.L.growth[i] = growth; }
/** Blight 0-255 (baked tint: render patch when the visible band changes). */
export function setBlight(s, i, v) {
  const before = s.L.blight[i];
  if (before === v) return;
  s.L.blight[i] = v;
  if ((before >> 6) !== (v >> 6)) markRender(i);
}
/** Known bit (material and ore visible): render patch. */
export function setKnown(s, i, on = true) {
  if (!!getBit(s.L.known, i) === on) return;
  setBit(s.L.known, i, on ? 1 : 0);
  markRender(i);
  if (writeHooks.length) hook(s, i, 'known', on ? 0 : 1, on ? 1 : 0);
}
/** Explored bit (surface fog): render patch. */
export function setExplored(s, i, on = true) {
  if (!!getBit(s.L.fog, i) === on) return;
  setBit(s.L.fog, i, on ? 1 : 0);
  markRender(i);
}

/**
 * A building appeared, changed state (blueprint > frame > done, door locked) or is about to go.
 * on = true writes its footprint into rt.occ, false clears it (call before s.bld[id] = null).
 * Updates walk cost and support, and sets region, room, temperature and light flags when they changed.
 */
export function setOcc(s, b, on = true) {
  const rt = s.rt, d = structDef(b.def), lost = [];
  if (d && (d.flags || []).includes('pipe')) return;        // v0.10.2 PIPE: a pipe plan holds no tile and changes nothing
  const under = !!d && (d.flags || []).includes('floor');   // v0.9.5: a floor plan under an object leaves the object its tile
  for (const i of footprint(s, b)) {
    if (i < 0 || i >= N) continue;
    const wasSupport = isSupport(s, i), wasOpaque = isOpaque(s, i);
    if (on) { if (!(under && rt.occ[i] >= 0 && rt.occ[i] !== b.id)) rt.occ[i] = b.id; } else if (rt.occ[i] === b.id) rt.occ[i] = -1;
    let bits = refreshWalk(s, i);
    if (wasSupport !== isSupport(s, i)) { refreshSupport(s, i); if (wasSupport) lost.push(i); }
    if (wasOpaque !== isOpaque(s, i)) bits |= INV.LIGHT | INV.ROOMS | INV.TEMPERATURE;
    if (bits) invalidate(s, i, bits);
  }
  // a light source (fires, sconces) or a claiming building (waystones) changed
  if (d && d.light) s.rt.dirty.light = true;
  if (d && (d.heat || b.def === 'icehouse')) s.rt.dirty.temperature = true;
  if (d && d.claim) markClaimsDirty(s);
  for (const i of lost) supportLost(s, i);
}
/** Re-derive the tiles of a building after its state changed in place (st, def, lock). */
export const refreshBuilding = (s, b) => setOcc(s, b, true);

// ---- Vertical writes (2.3; C5 v3, Stage Z1 E2) --------------------------------------------------------
/**
 * Carve a stair voxel (TER.STAIR_U, STAIR_D or STAIR_UD) at i: rock is mined into it (as mineTile, `mined`
 * emitted, the return carries the yield), an open floor is turned into it (its plant is cleared).
 * @returns {null | { mat, ore, rubble, depth } | { mat: 0, ore: 0, rubble: false, depth: 0, floor: true }}
 */
export function digStair(s, i, kind, colId = null) {
  if (kind !== TER.STAIR_U && kind !== TER.STAIR_D && kind !== TER.STAIR_UD) throw new Error(`digStair: bad kind ${kind}`);
  if (!canStair(s, i)) return null;
  if (TER_MINEABLE[s.L.terrain[i]]) return mineAs(s, i, kind, colId);
  if (s.L.plant[i]) setPlant(s, i, 0, 0);
  setTerrain(s, i, kind);
  return { mat: 0, ore: 0, rubble: false, depth: 0, floor: true };
}
/** Dig a ramp at i (canRamp): RAMP at z (mined when rock), RAMP_TOP at z + 1. Returns as digStair, or null. */
export function digRamp(s, i, colId = null) {
  if (!canRamp(s, i)) return null;
  const a = i + PLANE;
  let r;
  if (TER_MINEABLE[s.L.terrain[i]]) r = mineAs(s, i, TER.RAMP, colId);
  else { if (s.L.plant[i]) setPlant(s, i, 0, 0); setTerrain(s, i, TER.RAMP); r = { mat: 0, ore: 0, rubble: false, depth: 0, floor: true }; }
  if (s.L.plant[a]) setPlant(s, a, 0, 0);
  if (s.L.floor[a]) setFloor(s, a, 0);
  setTerrain(s, a, TER.RAMP_TOP);
  fallFrom(s, a);                   // items left on the old floor slide down onto the ramp
  return r;
}
/**
 * Channel the open floor at i (2.3): it becomes AIR, or RAMP_TOP over a RAMP when level z-1 is rock (the rock
 * is mined into the ramp: `mined` is emitted for it and its yield is returned as `below`). Its plant and
 * constructed floor go. Movers and items in the voxel fall to the first floor below.
 * @returns {null | { here: number, below: null | { mat, ore, rubble, depth } }}
 */
export function channel(s, i, colId = null) {
  if (!canChannel(s, i)) return null;
  const r = channelResult(s, i);
  let below = null;
  if (r.below !== null) below = mineAs(s, i - PLANE, r.below, colId);
  if (s.L.plant[i]) setPlant(s, i, 0, 0);
  if (s.L.floor[i]) setFloor(s, i, 0);
  const was = s.L.terrain[i];
  setTerrain(s, i, r.here);
  if (r.here === TER.RAMP_TOP && was !== TER.RAMP_TOP) fallFrom(s, i);   // AIR falls inside setTerrain
  return { here: r.here, below };
}
/**
 * Remove the up stair, up/down stair or ramp at u (v0.5.0.1; vertical.js removeResult): u becomes rough floor
 * of its material, and the pieces above and below that would lead nowhere change with it (a down stair or ramp
 * top over u opens to AIR, plant and constructed floor gone; items and anyone still there fall onto the new
 * floor). u is written first so a fall lands on it. Every write is setTerrain: walk cost, regions, support,
 * cover and skyZ, light, the fluid wake (onTileWrite) and the render patch all follow.
 * @returns {null | { mat, ore: 0, rubble: false, depth, plan }} null when u is not an up piece
 */
export function removeStair(s, u) {
  const plan = removeResult(s, u);
  if (!plan) return null;
  const mat = s.L.mat[u], depth = s.rt.depth ? s.rt.depth[u] : 0;
  for (const [v, ter] of plan) {
    if (ter === TER.AIR) { if (s.L.plant[v]) setPlant(s, v, 0, 0); if (s.L.floor[v]) setFloor(s, v, 0); }
    setTerrain(s, v, ter);
  }
  return { mat, ore: 0, rubble: false, depth, plan };
}
/**
 * Dig the rock over the room tile i away, up to the open sky (roofs.js roofLayers, the lowest first): each layer becomes
 * open air. The plants on the hilltop go with it; things lying there fall into the room.
 * @returns {Array<[number, { mat, ore, rubble, depth }]>} the rock voxels and what each gave ([] when there is nothing to dig)
 */
export function openRoof(s, i, colId = null) {
  const out = [];
  for (const j of roofLayers(s, i) || []) {
    if (s.L.plant[j]) setPlant(s, j, 0, 0);
    if (TER_MINEABLE[s.L.terrain[j]]) { const r = mineAs(s, j, TER.AIR, colId); if (r) out.push([j, r]); } else setTerrain(s, j, TER.AIR);
  }
  if (s.L.roof[i] === ROOF.BUILT) setRoof(s, i, ROOF.OPEN);
  return out;
}
/** A built floor over open air (Construction; span rules are F20/E4). The voxel becomes rough floor with `floor`. */
export function buildFloor(s, i, floor = 0, mat = s.L.mat[i]) {
  if (s.L.terrain[i] !== TER.AIR) return false;
  setTerrain(s, i, TER.ROUGH, mat);
  if (floor) setFloor(s, i, floor);
  return true;
}

// ---- Falling (2.3) ----------------------------------------------------------------------------------
const fallHooks = [];
/**
 * Fall hook: fn(s, f) after something fell, f = { kind: 'col'|'anim'|'foes'|'item', ent, from, to, levels, dmg, hp }.
 * Movers are already moved (z, path dropped); F applies `dmg` (blunt, one wound). Items are NOT moved here:
 * E's item API moves the stack to `to` and takes `hp` percent points (E5). Returns an unsubscribe.
 */
export function onFall(fn) { fallHooks.push(fn); return () => { const k = fallHooks.indexOf(fn); if (k >= 0) fallHooks.splice(k, 1); }; }
const moverVoxel = (e) => (e.z | 0) * PLANE + Math.min(H - 1, Math.max(0, Math.floor(e.y / TILE))) * W + Math.min(W - 1, Math.max(0, Math.floor(e.x / TILE)));
/** Everything in voxel i that has nothing to stand on falls (movers: AIR; items: AIR or RAMP_TOP). Deterministic order: col, anim, foes, items by id. */
export function fallFrom(s, i) {
  const t = s.L.terrain[i];
  if (!itemFalls(t)) return 0;
  const to = t === TER.AIR ? fallTarget(s, i) : fallTarget(s, i - PLANE);
  const levels = ((i - to) / PLANE) | 0;
  if (levels <= 0) return 0;
  let n = 0;
  for (const kind of ['col', 'anim', 'foes']) {
    const list = s[kind];
    if (!list) continue;
    for (const e of list) {
      if (!e || moverVoxel(e) !== i) continue;
      e.z = (to / PLANE) | 0;
      e.path = null;
      n++;
      const f = { kind, ent: e, from: i, to, levels, dmg: fallDamage(levels), hp: 0 };
      for (let k = 0; k < fallHooks.length; k++) fallHooks[k](s, f);
    }
  }
  if (s.items && fallHooks.length) {
    for (const it of s.items) {
      if (!it || (it.z | 0) * PLANE + it.y * W + it.x !== i) continue;
      n++;
      const f = { kind: 'item', ent: it, from: i, to, levels, dmg: 0, hp: fallItemHp(levels) };
      for (let k = 0; k < fallHooks.length; k++) fallHooks[k](s, f);
    }
  }
  return n;
}

// ---- Read API -------------------------------------------------------------------------------------
/** Light level 0-3 (the single light source for sim and render, 3.3). */
export const lightAt = (s, i) => s.rt.light[i];
/** Walk cost code of tile i (pass.js encoding: 0 blocked, WALK_DOOR door, else cost x10). */
export const walkAt = (s, i) => s.rt.walkCost[i];
/** Can `side` stand on / walk through tile i? */
export const passable = (s, i, side = 0) => passW(s.rt.walkCost[i], sideOf(side));
export const depthAt = (s, i) => s.rt.depth[i];
export const supportAt = (s, i) => s.rt.support[i];
export const roofAt = (s, i) => s.L.roof[i];
export const isKnown = (s, i) => getBit(s.L.known, i) === 1;
/** C5 v3: a colonist can stand in voxel i (has a floor and a non-zero walk cost). */
export const walkable = (s, i) => TER_FLOOR[s.L.terrain[i]] === 1 && passW(s.rt.walkCost[i], 0);
export { isVerticalTer };
/** True when a roofed tile has a support within SUPPORT_RADIUS (3.4); unroofed tiles are always fine. */
export const supported = (s, i) => s.L.roof[i] === ROOF.OPEN || s.rt.support[i] <= SUPPORT_RADIUS;

// Temperature (3.6): the model lives in world/temperature.js (Stage 1b: rooms and heat sources,
// constant seasons), which fills rt.roomTemp and rt.heat at the end of the tick.
export { TEMP, outdoorTemp } from './temperature.js';
/** Base temperature of tile i (C, integer): outdoor, or blended toward 12 C under rock. */
export const baseTempAt = (s, i) => baseTemp(s, i);
/**
 * Temperature at tile i (C, integer): the room's temperature when it has one, else base + rt.heat. `out` (optional):
 * outdoorTemp(s.tick, s) worked out once by a caller that reads many tiles in one tick (the same value).
 */
export function tempAt(s, i, out) {
  const rt = s.rt, room = rt.room[i];
  if (room && rt.roomTemp[room] !== undefined && rt.roomTemp[room] !== null) return rt.roomTemp[room];
  const v = (out === undefined ? baseTemp(s, i) : baseTemp(s, i, s.rt.depth, out)) + rt.heat[i];
  return v < TEMP_.MIN ? TEMP_.MIN : v > TEMP_.MAX ? TEMP_.MAX : v;
}

// ---- Install ----------------------------------------------------------------------------------------
/**
 * Register B's C13 rebuilds, the endOfTick passes and the world tick systems. Idempotent; call after
 * resetBus(). opts.fuel turns the Stage 1b fuel rules on or off (fuel.js); omitted, they stay as set.
 * opts.stage ('2' and later) turns the Stage 2 world rules on (weather, fire, blight, rumbling
 * cave-ins, mechanisms, frozen water, Stage 2 map features); omitted, they stay as set (F's
 * installPeople also sets them from the people stage until A's installSim passes the stage here).
 * The Stage 2 systems are always registered and do nothing while the rules are off.
 */
export function installWorld(opts = {}) {
  if (opts.fuel !== undefined) setFuelRules(opts.fuel);
  if (opts.stage !== undefined) setWorldStage(opts.stage);
  bindWeatherTerrain(setTerrain);
  bindFireTerrain(setPlant, setFloor);
  bindMechTerrain(refreshBuilding);
  bindBlightTerrain(setBlight);
  bindLightning(ignite);
  installWeather();
  installFire();
  installAir();
  installMechanisms();
  installBlight();
  if (!BUS.canPlace.includes(waystoneVeto)) BUS.canPlace.push(waystoneVeto);
  bindTerrain(setTerrain);
  bindRoof(setRoof);
  installLight();
  installRooms();
  installFog();
  installPlants();
  installSupport();
  installTemperature();
  installFuel();
  registerRebuild('occ', occRebuild);
  registerRebuild('walkCost', walkRebuild);
  registerRebuild('support', supportRebuild);
  registerRebuild('depth', depthRebuild);
  registerRebuild('region', regionRebuild);
  registerRebuild('regionH', regionHRebuild);
  registerRebuild('regionGraph', regionGraphRebuild);
  // cover and skyZ (2.4, INC): registered once A's rtcontract lists them (request E2 -> A)
  if (RT_KEYS.cover) registerRebuild('cover', coverRebuild);
  if (RT_KEYS.skyZ) registerRebuild('skyZ', skyZRebuild);
  registerEndOfTick('regions', (s, d) => { regionsPass(s, d); });
}

/** Debug summary for window.__ec.stats() and tests. */
export function worldStats(s) {
  const g = s.rt.regionGraph;
  let open = 0, doors = 0;
  for (let i = 0; i < N; i++) { const w = s.rt.walkCost[i]; if (w) open++; if (w === WALK_DOOR) doors++; }
  return { open, doors, regions: g && g.col ? g.col.regions : 0, regionsH: g && g.hos ? g.hos.regions : 0, links: g && g.col ? g.col.links.length : 0 };
}

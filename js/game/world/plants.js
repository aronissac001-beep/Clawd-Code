// Plants: growth, felling and yields (owner B; doc 3.2 step 7, 6.5, 12.3; data js/data/plants.js).
//
//   The `plant` layer holds a plant code (defs.plantDef), `growth` 0-255 (255 = mature).
//   plantsSystem (tick slot 'plants') visits ONE 16 x 16 cluster per tick, round-robin by s.tick, so the
//   whole map is visited every CW * CH ticks (64 at 128). A visit adds the growth of the ticks elapsed
//   since the last visit: expected gain = 255 * elapsed / (days * TICKS_PER_DAY). Growth is a u8, so
//   the fraction is resolved by a hash of (tile, tick): the same saved state always grows the same
//   way and nothing extra is stored (C13: no runtime state at all). Growth stops below the plant's
//   minTemp (tempAt, 3.6).
//   Wild trees reseed: on a visit, a mature tree may drop a seedling on a free fertile tile next to it
//   (rarely; GROW.seedPermille), so a forest slowly grows back after felling.
//
//   Read / write API for E's Chop giver and toil (and the Harvest giver in 1b):
//     treeAt(s, i)          true for a tree (any growth)
//     plantYield(s, i)      { item, n } that felling or harvesting gives now (doc: growth / 255 of the
//                           full yield, rounded down, at least 1 once half grown), or null
//     chopWork(s, i)        work in game minutes at speed 1.0 (WORK.chop, scaled by maturity)
//     fellPlant(s, i)       removes the plant through terrain.setPlant and returns plantYield; the
//                           caller spawns the items through the item API (C6)
//   Stage 1b, for E's Grow giver (sow, harvest) and the Harvest designation:
//     isRipe(s, i)          a mature (growth 255) bush, crop or wild plant
//     harvestWork(s, i)     work in game minutes at speed 1.0 (GROW.harvestWork)
//     harvestPlant(s, i)    returns { item, n }: a crop is pulled up (the tile is free to sow again);
//                           a bush or perennial keeps its plant and starts regrowing (growth
//                           GROW.regrowFrom); null when nothing is ripe
//     canSow(s, i, code)    null when plant `code` can be sown on tile i now, else a reason string:
//                           fertile soil or tilled ground, no plant, building, item or floor, open
//                           sky unless the plant is `underground`, and warm enough (tempAt >= minTemp)
//     sowPlant(s, i, code)  sows it (growth 0); returns true when sown
//     sowWork(s, i)         work in game minutes (GROW.sowWork)
//   Berry bushes ('berry') grow wild on meadows (mapgen) and regrow after picking; hearthroot is the
//   Stage 1b crop of grow zones.
//   Stage 2 (worldrec.worldStage2): weather scales growth on open sky (weather.growthPct: rain 125%,
//   drought 40%); blighted tiles (L.blight >= 64) neither grow nor can be sown; an annual crop dies of
//   frost when its tile is WORLD.weather.frostKillBelow degrees under its minTemp (a Deepcold field
//   is lost unless it is harvested or roofed and warmed); `dark` plants (glowcaps) grow only on unlit
//   tiles (rt.light 0). W5.1: with a v2 weather record, a crop whose tile falls under its minTemp in Thaw or Highsun
//   (a late frost: a cold snap or blizzard front) is set back FROST.perDay growth per day of frost.
//   All writes go through terrain.js (setPlant / setGrowth).
//   Regional climate (W2.4; EMBERCROWN-WORLD.md 6.2): growth keeps reading tempAt, which now follows the hold's
//   climate, so the growing season is the days whose daytime base reaches WORLD.weather.climate.growMin:
//     growingSeason(s)        { days, first, last } of the year (greenvale and realm-less holds: 30, Thaw to Ashfall;
//                             tundra: 15); first is -1 when there is none
//     inGrowingSeason(s, t)   true on a day of the growing season (for the UI and the bot)
//
// Levels (Stage Z1 E4; EMBERCROWN-FORTRESS.md 2.9). At D > 1 plants grow on any level with soil or cave loam;
// "open sky" means cover 0 (vertical.coverAt). The round-robin walks the sorted list of clusters (16 x 16 x
// 1) that hold a plant: plantClusters(s), a pure function of the plant layer, cached per runtime object and
// kept exact by the plant write hook (as claims.js keeps its map), so 64 clusters are visited, not 1,280.
// A visit adds the growth of the list's length in ticks.
//
// Underground life (Stage Z2.7; EMBERCROWN-FORTRESS.md 2.9, 2.10, 3.7). At D > 1:
//   caveLoam(s, i)        true for cave loam: an underground (cover >= 1) voxel of cave moss, tilled ground, or a mined
//                         soil floor (rough floor of loam or clay). `underground` plants (glowcap, greyshank, mere-reed,
//                         shore lichen, dimroot) need no light, and are sown on cave loam as well as fertile ground.
//   `dark` plants (glowcaps) grow only in the dark or the gloam: light <= GROW.darkMax (1, the glow of glowcaps,
//                         glowbeetles and shore lichen), never beside a torch.
//   Cavern spreading      a mature wild underground plant (CAVE.spread) may drop a seedling on a free neighbour of its
//                         habitat (cave moss; the Mere's shores; the foot of a cliff), at most CAVE.clusterMax plants per
//                         cluster, so the caverns stay alive after the hold harvests them. Pure: a hash of (tile, tick).
//   seedCavernFlora(s)    the cavern flora the first mapgen3 did not place (greyshank in the Hollows; mere-reed, shore
//                         lichen and dimroot in the Mere), a pure function of the seed and the world, written once by
//                         js/game/animals/caverns.js (its herd record keeps the flag). Returns the count planted.
//   plantYield            also carries the plant's material (greyshank: shankwood) as `mat`.
//
// Biome flora (W6.1; EMBERCROWN-WORLD.md 5 P2 row 10; data js/data/plants.js BIOME_FLORA):
//   holdBiome(s)          the region biome id of a hold founded in the world (s.realm.embark.biome, an id or a realm
//                         biome index), or null: realm-less holds and migrated holds (embark.pinned, G27: their map is
//                         the old one) have none, and nothing here touches them (the legacy-hash rule).
//   seedBiomeFlora(s)     once per region hold (js/game/animals/spawn.js keeps the flag on its first animal tick): the
//                         surface trees mapgen3 planted are drawn again from the biome's tree weights, the biome's wild
//                         plants take free ground of their habitat, and the caverns get REGION_CAVE_FLORA (bellcap on
//                         cave moss, emberbloom beside lava and ember). Pure: hashes of (voxel, seed), never s.rng.
//                         Returns the count of plants placed or redrawn.
//
// Irrigation (C4.2; EMBERCROWN-CITY.md 8.2 `irrigation`): a finished irrigation ditch whose voxel holds water (depth >= 1)
// is wet. A sown plant (a farm tile) within IRRIGATE.reach tiles (Chebyshev, same level) of a wet ditch yields
// IRRIGATE.pct % (the fraction by a hash of the tile, so the mean is exact and the figure never flickers), and keeps
// full growth in a drought or heatwave. Keyed by structure id: holds without ditches are unchanged (legacy-hash rule).
//     wetDitch(s, i)        voxel i holds a finished ditch with water in it
//     irrigated(s, i)       a wet ditch lies within IRRIGATE.reach of voxel i on its level

import { W, H, N, D, PLANE, CW, CH, CLUSTER, CLUSTERS, TER, TER_FERTILE, ROOF, zS } from '../core/grid.js';
import { seedOf } from '../core/rand.js';
import { coverAt } from './vertical.js';
import { onTileWrite } from './terrain.js';
import { TICKS_PER_DAY, seasonOf } from '../core/time.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { plantDef, isTreeCode, plantCode, stoneId } from './defs.js';
import { FL } from './pass.js';
import { setPlant, setGrowth, tempAt } from './terrain.js';
import { worldStage2 } from './worldrec.js';
import { growthPct, growingSeasonOf, seasonBase, weatherV2, weatherKind } from './weather.js';
import { WORLD, GEN3 } from '../../data/worldgen.js';
import { installSeeps } from './seeps.js';
import { BIOME_FLORA, REGION_CAVE_FLORA, FLORA_CLEAR } from '../../data/plants.js';
import { REALM_BIOMES } from '../../data/realm/biomes.js';
import { holdCentre } from '../colony/centre.js';
import { modernOn } from '../core/flags.js';   // v0.11 COLD

/** W5.1 (EMBERCROWN-WORLD.md 6.2): growth a crop loses per day of frost (tile under its minTemp) in Thaw or Highsun. */
export const FROST = Object.freeze({ perDay: 64 });
/** Tuning (moves to balance.js WORLD with G). */
export const GROW = Object.freeze({ seedPermille: 2, chopWork: 30, minChopWork: 10, halfGrown: 128, harvestWork: 12, sowWork: 8, regrowFrom: 0, darkMax: 1 });
/**
 * Cavern life (Z2.7). spread: plant id -> habitat of its seedlings; mat: a yield's material (until the plant schema
 * has `mat`); flora: the one-time seeding, permille per habitat voxel by cavern.
 */
export const CAVE = Object.freeze({
  spreadPermille: 2, clusterMax: 16,
  spread: Object.freeze({ glowcap: 'moss', greyshank: 'moss', merereed: 'shore', lichen: 'cliff' }),
  mat: Object.freeze({ greyshank: 'shankwood', bellcap: 'shankwood' }),
  flora: Object.freeze({
    hollows: Object.freeze([['greyshank', 'moss', 25]]),
    mere: Object.freeze([['merereed', 'shore', 300], ['lichen', 'cliff', 60], ['dimroot', 'floor', 25]]),
  }),
});

function hashT(i, t) {
  let h = (Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(t | 0, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

export const treeAt = (s, i) => isTreeCode(s.L.plant[i]);

// ---- Irrigation (C4.2) ---------------------------------------------------------------------------------
export const IRRIGATE = Object.freeze({ reach: 3, pct: 120, dry: Object.freeze(['drought', 'heatwave']) });
/** Voxel i holds a finished irrigation ditch with water in it. */
export function wetDitch(s, i) {
  const fl = s.L.fluid, id = s.rt.occ[i];
  if (!fl || id < 0 || !(fl[i] & FL.DEPTH) || (fl[i] & FL.EMBER)) return false;
  const b = s.bld[id];
  return !!b && b.def === 'ditch' && b.st === 'done';
}
/** A wet ditch lies within IRRIGATE.reach tiles of voxel i (Chebyshev, same level). */
export function irrigated(s, i) {
  if (!s.L.fluid) return false;
  const r = IRRIGATE.reach, z0 = i - (i % PLANE), p = i % PLANE, x = p % W, y = (p / W) | 0;
  const xa = x > r ? x - r : 0, xb = x + r < W ? x + r : W - 1, ya = y > r ? y - r : 0, yb = y + r < H ? y + r : H - 1;
  for (let yy = ya; yy <= yb; yy++) for (let xx = xa; xx <= xb; xx++) if (wetDitch(s, z0 + yy * W + xx)) return true;
  return false;
}

/** Items a plant gives now: { item, n } (first yield entry of its def), or null. */
export function plantYield(s, i) {
  const d = plantDef(s.L.plant[i]);
  if (!d || !d.yield) return null;
  const keys = Object.keys(d.yield);
  if (!keys.length) return null;
  const item = keys[0], full = d.yield[item] | 0, g = s.L.growth[i];
  let n = Math.floor((full * g) / 255);
  if (g >= GROW.halfGrown && n < 1) n = 1;
  if (n <= 0) return null;
  if (d.sow && !farm2On() && irrigated(s, i)) {   // C4.2 (v0.8 FARM: with FARM2 on, grow.js farmHarvest's irrigation instead)
    // C4.2: an irrigated farm tile yields a fifth more (fraction by a hash of the tile)
    const num = n * IRRIGATE.pct, whole = Math.floor(num / 100);
    n = whole + ((hashT(i, 0x6a09e667) % 100) < num - whole * 100 ? 1 : 0);
  }
  const mat = d.mat || CAVE.mat[d.id];
  return mat ? { item, n, mat } : { item, n };
}

/** Felling work in game minutes at speed 1.0: a sapling takes less. */
export function chopWork(s, i) {
  const g = s.L.growth[i];
  return Math.max(GROW.minChopWork, Math.round((GROW.chopWork * g) / 255));
}

/** Fell or uproot the plant on tile i. Returns what it yields ({ item, n } or null). */
export function fellPlant(s, i) {
  const y = plantYield(s, i);
  if (s.L.plant[i]) setPlant(s, i, 0, 0);
  return y;
}

// ---- Harvest and sowing (Stage 1b) ------------------------------------------------------------------
const PICKED = new Set(['bush', 'crop', 'wild']);
export function isRipe(s, i) {
  const d = plantDef(s.L.plant[i]);
  return !!d && PICKED.has(d.kind) && s.L.growth[i] === 255;
}
export const harvestWork = () => GROW.harvestWork;
export const sowWork = () => GROW.sowWork;
/** Pick a ripe plant on tile i. Returns { item, n } or null. */
export function harvestPlant(s, i) {
  if (!isRipe(s, i)) return null;
  const code = s.L.plant[i], d = plantDef(code), y = plantYield(s, i);
  if (d.kind === 'bush' || d.perennial) setPlant(s, i, code, GROW.regrowFrom);
  else setPlant(s, i, 0, 0);
  return y;
}
/** null when plant `code` can be sown on tile i now, else the reason. */
export function canSow(s, i, code) {
  const d = plantDef(code), L = s.L;
  if (!d || !d.sow) return 'not a sown plant';
  if (L.plant[i]) return 'something grows here';
  const t = L.terrain[i], lit = lampLit(s, i) > 0, box = lit && planterAt(s, i);   // v0.11 COLD
  if (!box && !TER_FERTILE[t] && t !== TER.TILLED && !((d.underground || lit) && caveLoam(s, i))) return 'the ground is not fertile';
  if (L.floor[i] && !box) return 'a floor covers the soil';
  if (s.rt.occ[i] >= 0 && !box && !lampAbove(s, i)) return 'a building stands here';
  if (s.rt.itemAt[i] >= 0) return 'an item lies here';
  if (!d.underground && !lit && (D > 1 ? coverAt(s, i) !== 0 : L.roof[i] !== ROOF.OPEN)) return 'it needs open sky';
  if (d.minTemp !== undefined && tempAt(s, i) < d.minTemp) return 'too cold to sow';
  if (worldStage2() && L.blight[i] > 0) return 'the soil is blighted';
  if (d.dark && s.rt.light && s.rt.light[i] > GROW.darkMax) return 'it grows only in the dark';
  return farmSowRule(s, i, d, lit);   // v0.8 FARM: seasons, biomes, irrigation, the ember layer (FARM2; new crops wait for it)
}
export function sowPlant(s, i, code) {
  if (canSow(s, i, code) !== null) return false;
  setPlant(s, i, code, 0);
  return true;
}

/** Growth gained over `elapsed` ticks for a plant taking `days` to mature (integer, hash-rounded). */
function gain(i, tick, elapsed, days) {
  const num = 255 * elapsed, den = Math.max(1, days) * TICKS_PER_DAY;
  const whole = Math.floor(num / den), rem = num - whole * den;
  return whole + ((hashT(i, tick) % den) < rem ? 1 : 0);
}

// ---- The cluster list (D > 1) ----------------------------------------------------------------------------
const clCache = new WeakMap();   // s.rt -> { count: Uint16Array(CLUSTERS), list: number[] | null }
const clusterOfI = (i) => { const p = i % PLANE; return ((i / PLANE) | 0) * CW * CH + (((p / W) | 0) >> 4) * CW + ((p % W) >> 4); };
function clusterCounts(s) {
  let e = clCache.get(s.rt);
  if (!e || e.count.length !== CLUSTERS) {
    const count = new Uint16Array(CLUSTERS), P = s.L.plant;
    for (let i = 0; i < N; i++) if (P[i]) count[clusterOfI(i)]++;
    e = { count, list: null };
    clCache.set(s.rt, e);
  }
  return e;
}
/** Sorted cluster ids (z-major) that hold at least one plant (D > 1 round-robin list). */
export function plantClusters(s) {
  const e = clusterCounts(s);
  if (!e.list) { e.list = []; for (let c = 0; c < e.count.length; c++) if (e.count[c]) e.list.push(c); }
  return e.list;
}
function plantWritten(s, i, before, after) {
  const e = clCache.get(s.rt);
  if (!e) return;
  const c = clusterOfI(i);
  if (before && !after) { if (--e.count[c] === 0) e.list = null; } else if (!before && after) { if (e.count[c]++ === 0) e.list = null; }
}

/** One cluster of growth (the 'plants' tick slot). */
export function plantsSystem(s) {
  let n = CW * CH, c = 0, base = 0;
  if (D > 1) {
    const list = plantClusters(s);
    n = list.length;
    if (!n) return;
    const id = list[s.tick % n], per = CW * CH;
    base = ((id / per) | 0) * PLANE; c = id % per;
  } else {
    if (!n) return;
    c = s.tick % n;
  }
  const x0 = (c % CW) * CLUSTER, y0 = ((c / CW) | 0) * CLUSTER;
  const x1 = Math.min(W, x0 + CLUSTER), y1 = Math.min(H, y0 + CLUSTER);
  const L = s.L, st2 = worldStage2(), wPct = st2 ? growthPct(s) : 100, frost = WORLD.weather.frostKillBelow;
  const dry = wPct < 100 && IRRIGATE.dry.includes(weatherKind(s));   // C4.2: irrigated fields keep full growth
  // W5.1: a frost after Thaw sets back tender crops (v2 weather only): FROST.perDay growth a day of frost, per visit
  // a visit comes every n ticks, so it takes FROST.perDay * n / TICKS_PER_DAY on average (the remainder by a hash)
  const late = st2 && seasonOf(s.tick) <= 1 && !!weatherV2(s), backN = late ? FROST.perDay * n : 0;
  const openSky = (i) => (D > 1 ? coverAt(s, i) === 0 : L.roof[i] === ROOF.OPEN);
  const lamps = LAMP_HOOK.near !== null ? LAMP_HOOK.near(s, x0, y0, x1 - 1, y1 - 1, (base / PLANE) | 0) : null;   // v0.11 COLD
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = base + y * W + x, code = L.plant[i];
      if (!code) continue;
      const d = plantDef(code);
      if (!d) continue;
      const g = L.growth[i];
      if (g < 255) {
        if (d.minTemp !== undefined) {
          const t = tempAt(s, i);
          if (t < d.minTemp) {
            if (st2 && d.kind === 'crop' && t < d.minTemp - frost) setPlant(s, i, 0, 0);   // killed by frost
            else if (backN && d.kind === 'crop' && g > 0) {                                     // set back (W5.1)
              const back = Math.floor((backN + (hashT(i, s.tick ^ 0x2f1e7a5b) % TICKS_PER_DAY)) / TICKS_PER_DAY);
              if (back) setGrowth(s, i, g > back ? g - back : 0);
            }
            continue;
          }
        }
        if (st2 && L.blight[i] >= 64) continue;
        if (d.dark && s.rt.light[i] > GROW.darkMax) continue;
        let add = gain(i, s.tick, n, d.days);
        // v0.11 COLD: under a grow lamp a crop grows at the lamp's light, whatever the sky does; with no sky and no light it waits
        const lit = lamps !== null && d.sow && !d.underground ? LAMP_HOOK.light(s, lamps, i) : -1, sky = lamps === null || openSky(i);
        if (lamps !== null && !sky && d.sow && !d.underground && (lit >= 0 || caveLoam(s, i))) add = Math.floor((add * Math.max(0, lit) + (hashT(i, s.tick ^ 0x3c6ef372) % 100)) / 100);
        else if (lit < 100 && wPct !== 100 && openSky(i) && !(dry && d.sow && (irrigated(s, i) || (farm2On() && farmIrrigated(s, i))))) add = Math.floor((add * wPct + (hashT(i, s.tick ^ 0x3c6ef372) % 100)) / 100);
        const ng = g + add;
        setGrowth(s, i, ng > 255 ? 255 : ng);
      } else if (D > 1 && CAVE.spread[d.id] && coverAt(s, i) > 0) {
        if ((hashT(i, s.tick ^ 0x1b873593) % 1000) < CAVE.spreadPermille) caveSpread(s, i, code, d, base, x, y);
      } else if (d.kind === 'tree' && (hashT(i, s.tick ^ 0x5bd1e995) % 1000) < GROW.seedPermille) {
        // reseed one of the 8 neighbours, picked by the same hash
        const k = hashT(i, s.tick ^ 0x27d4eb2d) & 7;
        const DX = [0, 1, 0, -1, 1, 1, -1, -1], DY = [-1, 0, 1, 0, -1, 1, 1, -1];
        const nx = x + DX[k], ny = y + DY[k];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = base + ny * W + nx;
        if (L.plant[j] || !TER_FERTILE[L.terrain[j]] || L.floor[j] || L.roof[j] || s.rt.occ[j] >= 0 || s.rt.itemAt[j] >= 0) continue;
        if (!plantSeedable(s, j)) continue;
        setPlant(s, j, code, 0);
      }
    }
  }
}
// ---- Underground life (Z2.7) ------------------------------------------------------------------------------
let soilMats = null;
const soilMat = (m) => { if (!soilMats) soilMats = [stoneId('loam'), stoneId('clay')].filter((k) => k > 0); return soilMats.includes(m); };
/** Cave loam (2.2, 2.9): an underground voxel of cave moss, tilled ground or a mined soil floor (loam, clay). */
export function caveLoam(s, i) {
  if (D === 1 || coverAt(s, i) === 0) return false;
  const t = s.L.terrain[i];
  return t === TER.MOSS || t === TER.TILLED || ((t === TER.ROUGH || t === TER.DIRT) && soilMat(s.L.mat[i]));
}
const waterAt = (s, j) => { const f = s.L.fluid; return !!f && (f[j] & FL.DEPTH) !== 0 && (f[j] & FL.EMBER) === 0; };
/** Is voxel j (plane x, y of level base) free natural ground of a habitat ('moss' | 'shore' | 'cliff' | 'floor')? */
function habitatOk(s, j, hab, x, y) {
  const L = s.L, t = L.terrain[j];
  if (L.plant[j] || L.floor[j] || L.zone[j] || L.desig[j] || s.rt.occ[j] >= 0 || s.rt.itemAt[j] >= 0 || waterAt(s, j)) return false;
  if (t !== TER.MOSS && t !== TER.ROUGH) return false;
  if (hab === 'moss') return t === TER.MOSS;
  if (hab === 'floor') return true;
  const want = hab === 'shore' ? (k) => waterAt(s, k) : (k) => L.terrain[k] === TER.ROCK;
  if (x > 0 && want(j - 1)) return true;
  if (x < W - 1 && want(j + 1)) return true;
  if (y > 0 && want(j - W)) return true;
  return y < H - 1 && want(j + W);
}
function caveSpread(s, i, code, d, base, x, y) {
  const e = clCache.get(s.rt);
  if (e && e.count[clusterOfI(i)] >= CAVE.clusterMax) return;
  const k = hashT(i, s.tick ^ 0x27d4eb2d) & 7;
  const DX = [0, 1, 0, -1, 1, 1, -1, -1], DY = [-1, 0, 1, 0, -1, 1, 1, -1];
  const nx = x + DX[k], ny = y + DY[k];
  if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
  const j = base + ny * W + nx;
  if (!habitatOk(s, j, CAVE.spread[d.id], nx, ny) || coverAt(s, j) === 0) return;
  if (d.dark && s.rt.light && s.rt.light[j] > GROW.darkMax) return;
  if (d.minTemp !== undefined && tempAt(s, j) < d.minTemp) return;
  setPlant(s, j, code, 0);
}
const caveZ = (rel) => (rel === undefined ? -1 : zS + rel);
/** The levels of Caverns I and II: { hollows: [floor, ledge], mere: [floor, ledge] } (empty at D = 1). */
export function cavernLevels() {
  if (D === 1) return {};
  const out = {};
  for (const id of ['hollows', 'mere']) {
    const C = GEN3.caverns[id], zs = [caveZ(C.floor), caveZ(C.ledge)].filter((z) => z >= 0 && z < D);
    if (zs.length) out[id] = zs;
  }
  return out;
}
/** The cavern flora mapgen3 did not place (once per colony; caverns.js holds the flag). Returns the count planted. */
export function seedCavernFlora(s) {
  if (D === 1) return 0;
  const lv = cavernLevels(), sd = seedOf(s.seed) ^ 0x6a09e667;
  let n = 0;
  for (const [cid, rows] of Object.entries(CAVE.flora)) {
    for (const z of lv[cid] || []) {
      const base = z * PLANE;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = base + y * W + x;
        if (coverAt(s, i) === 0) continue;
        let r = hashT(i, sd) % 1000;
        for (const [id, hab, pm] of rows) {
          if (r >= pm) { r -= pm; continue; }
          const code = plantCode(id);
          if (code && habitatOk(s, i, hab, x, y)) { setPlant(s, i, code, 128 + (hashT(i, sd ^ 0x3c6ef372) & 127)); n++; }
          break;
        }
      }
    }
  }
  return n;
}

/** A seedling never lands next to a building or in a zone (stockpiles, farms) or on a designation. */
function plantSeedable(s, j) {
  return !s.L.zone[j] && !s.L.desig[j];
}

let plantHooked = false;
export function installPlants() {
  if (!plantHooked) { plantHooked = true; onTileWrite((s, i, layer, before, after) => { if (D > 1 && layer === 'plant') plantWritten(s, i, before, after); }); }
  installSeeps();   // Z2.7: seep lining (seeps.js), installed with the plants until terrain.js installs it itself
  if (tickSystems().some((x) => x.slot === 'plants' && x.name === 'growth')) return;
  registerSystem('plants', 'growth', plantsSystem, 0);
}

/** The hold's growing season: { days, first, last } (days of the year). */
export const growingSeason = (s) => growingSeasonOf(s);
/** True on a day of the hold's growing season (daytime base >= WORLD.weather.climate.growMin). */
export const inGrowingSeason = (s, tick = s.tick) => seasonBase(s, tick) >= WORLD.weather.climate.growMin;

// ---- Biome flora (W6.1) -------------------------------------------------------------------------------------
/** The hold's region biome id, or null (realm-less, or a migrated hold pinned to a region: G27). */
export function holdBiome(s) {
  const e = s && s.realm && s.realm.embark;
  if (!e || e.pinned) return null;
  const b = e.biome;
  if (typeof b === 'number') { const row = REALM_BIOMES[b]; return row ? row.id : null; }
  return typeof b === 'string' && BIOME_FLORA[b] ? b : null;
}
const isWaterT = (t) => t === TER.SHALLOW || t === TER.DEEP;
const GROUND = new Set([TER.GRASS, TER.MEADOW, TER.DIRT, TER.SAND, TER.RICH, TER.MARSH, TER.MOSS, TER.ROUGH]);
/** Does voxel j (plane x, y) touch (4 sides, same level) a voxel for which pred(k) holds? */
function touches(x, y, j, pred) {
  return (x > 0 && pred(j - 1)) || (x < W - 1 && pred(j + 1)) || (y > 0 && pred(j - W)) || (y < H - 1 && pred(j + W));
}
/** Is free voxel j ground of a flora habitat (js/data/plants.js BIOME_FLORA)? `open` is its open sky. */
function floraHabitat(s, j, hab, x, y, open) {
  const L = s.L, t = L.terrain[j];
  if (!GROUND.has(t) || waterAt(s, j)) return false;
  if (hab === 'heat') return touches(x, y, j, (k) => L.terrain[k] === TER.LAVA || (!!L.fluid && (L.fluid[k] & FL.EMBER) !== 0 && (L.fluid[k] & FL.DEPTH) !== 0));
  if (hab === 'moss') return !open && t === TER.MOSS;
  if (!open) return false;
  switch (hab) {
    case 'grass': return t === TER.GRASS || t === TER.MEADOW;
    case 'dry': return t === TER.DIRT || t === TER.SAND || t === TER.GRASS;
    case 'sand': return t === TER.SAND;
    case 'marsh': return t === TER.MARSH;
    case 'wet': return t === TER.MARSH || (t !== TER.MOSS && t !== TER.ROUGH && touches(x, y, j, (k) => isWaterT(L.terrain[k]) || waterAt(s, k)));
    default: return false;
  }
}
/** A [id, weight] list's pick for hash h (null for an empty list). */
function pickWeighted(rows, h) {
  let tot = 0;
  for (const [, w] of rows) tot += w;
  if (!tot) return null;
  let r = h % tot;
  for (const [id, w] of rows) { r -= w; if (r < 0) return id; }
  return rows[0][0];
}
/** The biome flora of a region hold, once (see the header). Returns the count of plants placed or redrawn. */
export function seedBiomeFlora(s) {
  const b = holdBiome(s), F = b ? BIOME_FLORA[b] : null;
  if (!F) return 0;
  const L = s.L, sd = seedOf(s.seed) ^ 0x1f83d9ab, oak = plantCode('oak'), pine = plantCode('pine');
  const trees = F.trees && F.trees.length ? F.trees.map(([id, w]) => [plantCode(id), w]).filter(([c]) => c > 0) : null;
  const wild = [...F.wild, ...REGION_CAVE_FLORA].map(([id, hab, pm]) => [plantCode(id), hab, pm]).filter(([c]) => c > 0);
  const hc = s.colony && (s.colony.centre || s.colony.hearth) ? holdCentre(s) : null;
  const hx = hc ? hc[0] : -999, hy = hc ? hc[1] : -999;
  let n = 0;
  for (let z = 0; z < D; z++) {
    const base = z * PLANE;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = base + y * W + x, code = L.plant[i];
      const open = D > 1 ? coverAt(s, i) === 0 : L.roof[i] === ROOF.OPEN;
      if (code) {
        if (trees && open && (code === oak || code === pine)) {
          const k = pickWeighted(trees, hashT(i, sd));
          if (k && k !== code) { setPlant(s, i, k, L.growth[i]); n++; }
        }
        continue;
      }
      if (!wild.length || Math.abs(x - hx) <= FLORA_CLEAR && Math.abs(y - hy) <= FLORA_CLEAR) continue;
      if (L.floor[i] || L.zone[i] || L.desig[i] || s.rt.occ[i] >= 0 || s.rt.itemAt[i] >= 0) continue;
      let r = hashT(i, sd ^ 0x5be0cd19) % 1000;
      for (const [c, hab, pm] of wild) {
        if (r >= pm) { r -= pm; continue; }
        if (floraHabitat(s, i, hab, x, y, open)) { const h = hashT(i, sd ^ 0x510e527f); setPlant(s, i, c, h & 1 ? 255 : 128 + ((h >>> 1) & 127)); n++; }
        break;
      }
    }
  }
  return n;
}

// ---- v0.8 FARM (animals and farming; FARM2, docs/FEATURES-v08.md F5) ------------------------------------------
// Every rule below runs only while FARM2 is on (flags.js; tests and ?farm2=1 use setFarm2), so a hold with it off sows,
// grows and yields as before and never makes the record. The record is plain JSON on s.colony.farm, made lazily:
//   { v: 1, z: { <growZoneId>: { fert 0-100, irr (irrigated tiles), it [sorted irrigated voxels], d (day checked) } },
//     a: { <animId>: { r role, c colId | null, z zoneId | null, b last foe barked at } }, p: { <penId>: { breed 0/1, cap } } }
//   seasons / biomes   canSow refuses a crop out of its sow window on open sky ('out of season') or outside its biomes
//                      (the row's own fields, or js/data/farm2.js CROP_SEASONS for the older crops); FARM's new crops
//                      (FARM2_CROPS) are not sown at all while the flag is off; irrig rows want an irrigated tile, ember
//                      rows the ember layer.
//   fertility          zone.fert starts at fertStart (fertField when most of the zone is a tilled field), a harvest
//                      takes fertHarvest, fertiliser adds fertAdd (work/givers/grow.js); yield x (50 + fert) / 110.
//   irrigation         once a day per zone (at hour zoneId % 24) the zone's tiles within irrigR (Chebyshev, same level)
//                      of water (fluid depth >= 1 and not ember, or water terrain; a wet ditch counts) are cached in
//                      zone.it: +irrigPct % yield and no drought loss. It replaces C4.2's ditch bonus while FARM2 is on.
import { FARM2 as FARM2_FLAG } from '../core/flags.js';
import { TICKS_PER_HOUR, SEASON_NAMES, SEASONS } from '../core/time.js';
import { FARM2, FARM2_CROPS, CROP_SEASONS } from '../../data/farm2.js';
import { bandOfRel } from '../../data/levels.js';

let FARM_FORCE = null;
/** Tests and the debug URL: true / false force FARM2 on or off; null follows flags.js. */
export function setFarm2(on) { FARM_FORCE = on === null || on === undefined ? null : !!on; }
export const farm2On = () => (FARM_FORCE === null ? FARM2_FLAG === true : FARM_FORCE);
const FARM_NEW = new Set(FARM2_CROPS);
/** FARM's own crops (sown only with FARM2 on). */
export const isFarm2Crop = (id) => FARM_NEW.has(id);

export const farmRec = (s) => (s.colony && s.colony.farm) || null;
export function ensureFarm(s) { if (!s.colony.farm) s.colony.farm = { v: 1, z: {}, a: {}, p: {} }; return s.colony.farm; }

/** A crop's sow window and biomes (the row's fields, else CROP_SEASONS), { seasons: [..] | null, biomes: [..] }. */
export function cropWindow(d) {
  if (!d) return { seasons: null, biomes: [] };
  const o = CROP_SEASONS[d.id] || {};
  return { seasons: d.seasons || o.seasons || null, biomes: d.biomes || o.biomes || [] };
}
/** Is season `k` (0-3) in the crop's sow window (any season when it has none)? */
export const inWindow = (d, k) => { const w = cropWindow(d).seasons; return !w || w.includes(k); };
/** The next season (0-3) at or after `k` in which the crop may be sown, or -1 (never on open sky). */
export function nextWindow(d, k) {
  const w = cropWindow(d).seasons;
  if (!w) return k;
  for (let j = 0; j < SEASONS.length; j++) { const q = (k + j) % SEASONS.length; if (w.includes(q)) return q; }
  return -1;
}
export const seasonName = (k) => SEASON_NAMES[k] || '';

/** Water for irrigation at voxel j: fluid water (depth >= 1, not ember) or water terrain. */
const irrWater = (s, j) => waterAt(s, j) || isWaterT(s.L.terrain[j]) || (FIELD_HOOK.wet !== null && FIELD_HOOK.wet(s, j));
/** v0.10.2 PIPE: wet(s, j): a grille with piped water stands on voxel j (world/pipes.js); null while no pipes are in the game. */
export const FIELD_HOOK = { wet: null };
// ---- v0.11 COLD: grow lamps (world/climate.js fills this in, so there is no import cycle) ----
// near(s, x0, y0, x1, y1, z): the lamps that may reach the box, or null when the hold has none. light(s, lamps, i) and at(s, i): the
// light of voxel i, -1 when no lamp reaches it, else 0-100 percent. crop(id): a crop's row. All unset: as before.
export const LAMP_HOOK = { near: null, light: null, at: null, crop: (id) => plantDef(plantCode(id)) };
/** The light a lamp gives voxel i now, or 0. */
const lampLit = (s, i) => (LAMP_HOOK.at !== null ? Math.max(0, LAMP_HOOK.at(s, i)) : 0);
/** A planter box under a lit lamp holds soil of its own, wherever it stands. */
const planterAt = (s, i) => { const b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null; return !!b && b.st === 'done' && b.def === 'planter'; };
const lampAbove = (s, i) => { const b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null; return !!b && b.def === 'growlamp'; };
/** May a grow zone take tile i because the hold has grow lamps: a mined floor of earth, a planter box, the tile under a lamp (core/apply.js)? */
export const lampField = (s, i) => modernOn() && (planterAt(s, i) || ((s.rt.occ[i] < 0 || lampAbove(s, i)) && (caveLoam(s, i) || !!TER_FERTILE[s.L.terrain[i]]))) && s.bld.some((b) => b && b.def === 'growlamp');
/** Water lies within irrigR tiles of voxel i (Chebyshev, same level): computed now (the daily pass caches it). */
export function wetNear(s, i) {
  const r = FARM2.irrigR, z0 = i - (i % PLANE), p = i % PLANE, x = p % W, y = (p / W) | 0;
  const xa = x > r ? x - r : 0, xb = x + r < W ? x + r : W - 1, ya = y > r ? y - r : 0, yb = y + r < H ? y + r : H - 1;
  for (let yy = ya; yy <= yb; yy++) for (let xx = xa; xx <= xb; xx++) if (irrWater(s, z0 + yy * W + xx)) return true;
  return false;
}
/** The voxels of grow zone `zid`, ascending (from the grow index: O(grow tiles)). */
export function growTilesOf(s, zid) {
  const out = [], P = s.rt.idx && s.rt.idx.plants, Z = s.L.zone;
  if (Array.isArray(P)) { for (const list of P) if (list) for (const i of list) if (Z[i] === zid) out.push(i); }
  else for (let i = 0; i < Z.length; i++) if (Z[i] === zid) out.push(i);
  return out.sort((p, q) => p - q);
}
const zoneById = (s, zid) => { for (const z of s.zones) if (z.id === zid) return z; return null; };
/** The farm record of grow zone `zid`, made (and checked once) on first use; null for no such grow zone. */
export function zoneFarm(s, zid) {
  const z = zoneById(s, zid);
  if (!z || z.type !== 'grow') return null;
  const F = ensureFarm(s), k = String(zid);
  if (!F.z[k]) {
    const tiles = growTilesOf(s, zid);
    let tilled = 0;
    for (const i of tiles) if (s.L.terrain[i] === TER.TILLED) tilled++;
    F.z[k] = { fert: tiles.length && tilled * 2 > tiles.length ? FARM2.fertField : FARM2.fertStart, irr: 0, it: [], d: -1 };
    checkZone(s, zid, F.z[k], tiles);
  }
  return F.z[k];
}
/** The daily irrigation check of one zone (caches it, irr and the day). */
function checkZone(s, zid, rec, tiles = growTilesOf(s, zid)) {
  const it = [];
  for (const i of tiles) if (wetNear(s, i)) it.push(i);
  rec.it = it; rec.irr = it.length; rec.d = Math.floor(s.tick / TICKS_PER_DAY);
  rec.n = tiles.length;   // v0.8 W2-SHIP: the zone's size, for the per-harvest fertility step (farmHarvest)
}
const inSorted = (a, v) => { let lo = 0, hi = a.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m] === v) return true; if (a[m] < v) lo = m + 1; else hi = m - 1; } return false; };
/** Is voxel i an irrigated tile of a grow zone (the cached daily check; false before the zone has a record)? */
export function farmIrrigated(s, i) {
  const F = farmRec(s), zid = s.L.zone[i];
  if (!F || !zid) return false;
  const r = F.z[String(zid)];
  return !!r && inSorted(r.it, i);
}
/** Yield of a harvest on grow zone tile i under FARM2: n x (50 + fert) / 110, +irrigPct % when irrigated; the zone loses fertHarvest per zone's worth of tiles reaped. */
export function farmHarvest(s, i, n) {
  const zid = s.L.zone[i], r = zid ? zoneFarm(s, zid) : null;
  if (!r || n <= 0) return n;
  const irr = inSorted(r.it, i);
  const num = n * (50 + r.fert) * (irr ? 100 + FARM2.irrigPct : 100), den = 110 * 100;
  const whole = Math.floor(num / den), rem = num - whole * den;
  const out = whole + ((hashT(i, s.tick ^ 0x7f4a7c15) % den) < rem ? 1 : 0);
  // v0.8 W2-SHIP: a harvest of the zone takes fertHarvest, i.e. once as many tiles as the zone holds have been reaped
  // (r.h counts them; r.n is the size the daily check saw), not one step per tile (a big field went to 0 in six tiles)
  if (r.n === undefined) r.n = growTilesOf(s, zid).length;
  r.h = (r.h | 0) + 1;
  if (r.h >= Math.max(1, r.n | 0)) { r.h = 0; r.fert = Math.max(0, r.fert - FARM2.fertHarvest); }
  return Math.max(1, out);
}
/** Add `units` of fertiliser to grow zone zid (fertAdd each, at most fertMax). Returns the units used. */
export function fertilise(s, zid, units) {
  const r = zoneFarm(s, zid);
  if (!r || units <= 0) return 0;
  const want = Math.ceil((FARM2.fertMax - r.fert) / FARM2.fertAdd), used = Math.max(0, Math.min(units, want));
  r.fert = Math.min(FARM2.fertMax, r.fert + used * FARM2.fertAdd);
  return used;
}
/** Units of fertiliser a grow zone wants now (0 while it is above fertMax - fertAdd). */
export function fertWanted(s, zid) {
  const F = farmRec(s), r = F && F.z[String(zid)];
  const fert = r ? r.fert : FARM2.fertStart;
  return fert > FARM2.fertMax - FARM2.fertAdd ? 0 : Math.ceil((FARM2.fertMax - fert) / FARM2.fertAdd);
}
/** FARM2 reasons canSow adds (null: no objection). */
function farmSowRule(s, i, d, lit = false) {
  if (!farm2On()) return FARM_NEW.has(d.id) ? 'not a sown plant' : null;
  const open = !lit && (D > 1 ? coverAt(s, i) === 0 : s.L.roof[i] === ROOF.OPEN);   // v0.11 COLD: a lit lamp is its own summer
  const w = cropWindow(d);
  if (open && w.seasons && !w.seasons.includes(seasonOf(s.tick))) return 'out of season';
  if (open && w.biomes.length) { const b = holdBiome(s); if (b && !w.biomes.includes(b)) return 'it does not grow in this land'; }
  if (d.irrig) { const F = farmRec(s), r = F && s.L.zone[i] ? F.z[String(s.L.zone[i])] : null; if (!(r ? inSorted(r.it, i) : wetNear(s, i))) return 'it needs irrigated ground'; }
  if (d.ember && (D === 1 || bandOfRel(((i / PLANE) | 0) - zS).id !== 'ember')) return 'it grows only on the ember layer';
  return null;
}
/** Tick system (slot 'plants', after growth): each grow zone is checked once a day, at hour zoneId % 24; records of gone zones are dropped. */
export function farmZoneSystem(s) {
  if (!farm2On() || s.tick % TICKS_PER_HOUR !== 0) return;
  const hr = Math.floor((s.tick % TICKS_PER_DAY) / TICKS_PER_HOUR);
  const F = farmRec(s);
  if (F && hr === 0) for (const k of Object.keys(F.z)) { const z = zoneById(s, +k); if (!z || z.type !== 'grow') delete F.z[k]; }
  for (const z of s.zones) {
    if (z.type !== 'grow' || z.id % 24 !== hr) continue;
    const F2 = farmRec(s), had = F2 && F2.z[String(z.id)];
    if (!had) { zoneFarm(s, z.id); continue; }
    checkZone(s, z.id, had);
  }
}
/** Register the daily zone pass (idempotent; js/game/animals/index.js installAnimals calls it). */
export function installFarmZones() { if (!tickSystems().some((x) => x.slot === 'plants' && x.name === 'farm2-zones')) registerSystem('plants', 'farm2-zones', farmZoneSystem, 50); }

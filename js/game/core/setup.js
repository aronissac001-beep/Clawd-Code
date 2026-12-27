// Sim setup and the new-colony flow (owner A; doc 12.3, 13.1, 14.6).
//
//   installSim(opts)   wires every workstream's systems into the bus in one fixed order: content,
//                      A's command appliers, then B (world, pathing), E (work), F (people),
//                      H (threat, defence), K (colony, animals). Each install is idempotent; owners'
//                      appliers registered later replace A's defaults. The tick order itself is
//                      fixed by bus.TICK_ORDER, so the install order only decides who wins a hook.
//   foundColony(opts)  a new colony: map, the hold centre, the starting band and their stock, ready to tick.
//                      With { realm, rx, ry } (EMBERCROWN-WORLD.md G2, 3.6, 9.1; step W2.8) the hold is founded in
//                      region (rx, ry) of a world: its seed is the region's hold seed, mapgen3 reads opts.region and
//                      the state carries s.realm (realmField). Without a realm the hold is the legacy one, unchanged.
//                      With { prep } as well (EMBERCROWN-WORLD.md 3.5; step W4.6, "Ready the band") the band and the
//                      stock come from the preparation record instead of the preset: the liege civ, per card a
//                      reroll count, an ancestry and a name, and the supply counts (normPrep). Found now passes none.
//                      With { size: 'small' } (step W7.6) the fortress is the Small hold, 96 x 96 x 16 (HOLD_SIZES);
//                      'large' and 'huge' (C2.7; EMBERCROWN-CITY.md 3.1) are 160 x 160 x 20 and 192 x 192 x 20.
//   foundColonyChunked(opts)  the same founding cut into steps (C2.7): job.step() runs one; the same colony, hash
//                      for hash. js/ui/regioncard.js foundColonyAsync runs it over animation frames (the Large and Huge
//                      holds' progress card; timers are not sim code).
//   prepParty(...)     the band a preparation record gives, on a scratch state (the band sheet's cards; the same
//                      colonists foundColony makes from it). Card n, reroll k rolls on its own streams, seeded
//                      hash32(holdSeed, 'party', n, k), never on s.rng.
//   supplyRows(...)    the Supplies rows (price, step, group) and the budget; defaultSupplies the preset's list.
//
// Both are deterministic: the colony depends only on (seed, opts), never on wall-clock time.

import { createColony, initRuntime } from './state.js';
import { resetBus } from './bus.js';
import { resetAppliers } from './commands.js';
import { TER, TER_BUILDABLE, TER_PASSABLE, TER_WATER, W, H, N, PLANE, zS, idx, inB, getBit } from './grid.js';
import { nextU32, hash32, initStreams } from './rand.js';
import { START_TICK, TICKS_PER_DAY } from './time.js';
import { DIFFICULTIES, REALM_FIELD_V, newIdCounters, newColonyRecord } from './schema.js';
import { installContent, def, all, structDef, sizeOf } from './content.js';
import { installCommands, addBuilding } from './apply.js';
import { installWorld, setExplored } from '../world/terrain.js';
import { holdCentre, setHoldCentre } from '../colony/centre.js';
import { plantCode } from '../world/defs.js';
import { buildStubMap } from '../world/stubmap.js';
import { generateWorld3, generateWorld3Chunked } from '../world/mapgen3.js';
import { HOLD_SIZE_ROWS } from '../../data/worldgen.js';
import * as GRID from './grid.js';
import * as STATE from './state.js';
import { allocRt } from './rtcontract.js';
import { regionOpts, holdSeed } from '../realm/region.js';
import { inside, idx as ridx, isEmbarkable } from '../realm/query.js';
import { reachOf } from '../realm/finder.js';
import { relStatic } from '../colony/factions.js';
import { START_PEOPLE, CIVKINDS } from '../../data/realm/civkinds.js';
import { recordParts } from '../realm/record.js';
import { installMovement } from '../systems/pathing.js';
import { installWork } from '../work/index.js';
import { setMover } from '../work/jobs.js';
import { spawn as spawnItem, putAt, forEachItem, inStockpile, stackTile, take } from '../work/items.js';
import { installPeople } from '../people/index.js';
import { ensureMedHooks, med2On } from '../people/disease.js';
import { startingBand, spawnColonist, generateColonist, coverBandRoles } from '../people/colonists.js';
import { spawnAnimal } from '../animals/spawn.js';
import { BREED } from '../animals/breeding.js';
import { installThreat } from '../threat/index.js';
import { installDefence } from '../defence/index.js';
import { installColony } from '../colony/index.js';
import { installCity } from '../city/index.js';
import { installFall } from '../colony/fall.js';
import { installAnimals } from '../animals/index.js';
import { COMMANDS, registerApplier, applyCommand } from './commands.js';
import { fromPlain } from './schema.js';
import { leaveMap as packColonist } from '../people/draft.js';
import { pairKey } from '../people/social.js';
import { makeCityRecord, addDistrict, setRoad, districtOf, ledgerLine, hourOf as cityHour } from '../city/record.js';
import { tagDistrict } from '../city/switch.js';
import { captureDistrict, probeLive } from '../city/rates.js';
import { syncToRecord, syncFromRecord } from '../city/reconcile.js';
import { districtsAllowed } from '../city/scale.js';
import { ensureCity } from '../city/citytype.js';
import { ensureTreasury } from '../colony/trade.js';
import { ensureReach } from '../people/mood.js';
import { districtRefusal, cityRegions, DISTRICT_REFUSALS } from '../realm/districts.js';

const STAGES = ['1a', '1b', '2', '3'];
let installed = null;

/**
 * Register every system for a stage. Idempotent for the same options.
 * @param {{ stage?: string, reset?: boolean, checks?: boolean }} [opts]
 *   reset: empty the bus and the applier table first (tests); checks: E's debug tick checks
 *   (reservations equal rebuildFromJobs, item caches consistent) that throw on the first leak.
 * @returns {{ stage: string, removeChecks: () => void }}
 */
export function installSim({ stage = '1a', reset = false, checks = false } = {}) {
  if (!STAGES.includes(stage)) throw new Error(`installSim: unknown stage ${stage}`);
  if (reset) { resetBus(); resetAppliers(); installed = null; }
  if (installed && installed.stage === stage && installed.checks === checks) return installed;
  const at = (st) => STAGES.indexOf(stage) >= STAGES.indexOf(st);
  installContent();
  installCommands();
  installWorld({ fuel: at('1b') });   // Stage 1b: lights burn fuel (world/fuel.js)
  // Movement along paths is B's (A* through the saved queue, then walking); E's straight-line
  // stub mover is off.
  const removeChecks = installWork({ think: true, stubMove: false, checks });
  installMovement(setMover);
  installPeople({ needs: at('1b'), mood: at('1b'), breaks: at('1b'), health: at('1b'), social: at('2'), ember: at('2'), family: at('2') });
  installThreat({ storyteller: at('1b'), raids: at('1b'), commands: true });
  if (at('1b')) installDefence({});
  // Stage Z2: the hold verbs every hold has (1.2) and the depth systems (8.4) run from Stage 2
  installColony({ tiers: at('1b'), ledger: at('1b'), research: at('2'), verbs: at('2'), deeds: at('2'), z2: at('2') });
  // City C3.2: the circles system runs only once s.colony.polity exists (hash-neutral until C3.8)
  if (at('2')) installCity();
  installAnimals({ ai: at('2'), giver: at('2') });
  // Stage 2.9 (EMBERCROWN-FORTRESS.md 1.3): the hourly fall check, from 1b (when colonists can be downed and die)
  if (at('1b')) installFall();
  // the work, walking and hauling rules of the wounded, the folk and the armoured hold from the first tick (they used to come in
  // during it: a hold opened on a fresh page walked one tick without them, and went its own way from there)
  if (at('1b') && med2On()) ensureMedHooks();
  installed = { stage, checks, removeChecks };
  return installed;
}

// ---- World generation -------------------------------------------------------------------------
/**
 * The world generator: fn(s) on a fresh createColony state. Either
 *   - writes s.L only (before initRuntime) and returns { hearth: [x, y] } (the founding site's corner) or null
 *     (foundColony then builds the runtime, finds a clear site and reveals the ground around it), or
 *   - builds the whole world itself and returns { done: true, spawn?: [tileIndex] }: the hold centre
 *     (s.colony.centre) set, initRuntime run and the opening reveal done (B's generateWorld).
 * The default is B's mapgen (3.2, slice steps); 'stub' selects the provisional stub map.
 */
// D = 1 worlds (one plane, the Stage 2 generator) are tools-only since Z2 (EMBERCROWN-FORTRESS.md 7.6): the
// generator lives in tools/lib/mapgen1.js and is not shipped (not imported by the game, not in sw.js). Under Node
// (tests, bots, the D = 1 gate rows) it is loaded here; a browser harness registers it with registerWorld1(fn).
// The specifier is built at run time so no browser ever fetches it and the service-worker check does not trace it.
const IN_NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
let gen1 = IN_NODE ? (await import(['..', '..', '..', 'tools', 'lib', 'mapgen1.js'].join('/'))).generateWorld : null;
/** Registers the D = 1 generator (tools/lib/mapgen1.js generateWorld) in a browser harness. */
export function registerWorld1(fn) { gen1 = fn; }
export const WORLDS = Object.freeze({
  mapgen: (s) => {
    if (!gen1) throw new Error('foundColony: D = 1 worlds are tools-only (register tools/lib/mapgen1.js with registerWorld1)');
    const info = gen1(s); return { done: true, spawn: info.spawn || null, info };
  },
  stub: (s) => provisionalWorld(s),
  // Stage Z1: the fortress (128 x 128 x 20, mapgen3); foundColony picks it for d > 1
  fortress: (s) => { const info = generateWorld3(s); return { done: true, spawn: info.spawn || null, info }; },
});
let worldGen = WORLDS.mapgen;
export function setWorldGenerator(fn) { worldGen = (typeof fn === 'string' ? WORLDS[fn] : fn) || WORLDS.mapgen; }

/**
 * Provisional Stage 1a world until B's mapgen (3.2) lands: B's 'bench' stub map (an east massif
 * roofed by depth, tunnels, a river with fords, a lake) without its test rooms, plus seeded trees.
 */
export function provisionalWorld(s) {
  buildStubMap(s, 'bench', s.seed);
  s.bld = [];
  const oak = plantCode('oak'), pine = plantCode('pine');
  const L = s.L;
  for (let i = 0; i < N; i++) {
    const t = L.terrain[i];
    if (t !== TER.GRASS && t !== TER.MEADOW) continue;
    const r = nextU32(s, 'gen') % 1000;
    if (r < 60 && (oak || pine)) { L.plant[i] = r < 20 && pine ? pine : oak || pine; L.growth[i] = 255; }
  }
  return null;
}

/** A start site: the top-left of a free w x h area (with a 2-tile margin) nearest to (x, y), ring by ring. */
export function findSite(s, x, y, w, h, margin = 2) {
  const ok = (x0, y0) => {
    for (let yy = y0 - margin; yy < y0 + h + margin; yy++) {
      for (let xx = x0 - margin; xx < x0 + w + margin; xx++) {
        if (!inB(xx, yy)) return false;
        const i = idx(xx, yy), t = s.L.terrain[i];
        if (!TER_BUILDABLE[t] || TER_WATER[t] || s.rt.occ[i] >= 0) return false;
      }
    }
    return true;
  };
  const R = Math.max(W, H);
  for (let r = 0; r < R; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (ok(x + dx, y + dy)) return [x + dx, y + dy];
    }
  }
  return null;
}
/** Where the provisional map wants its centre: on open ground about 12 tiles west of the rock face, mid-map. */
function defaultCentreSpot(s) {
  const y = H >> 1;
  let face = W - 1;
  for (let x = 0; x < W; x++) if (s.L.terrain[idx(x, y)] === TER.ROCK) { face = x; break; }
  return [Math.max(2, face - 12), y];
}

/** Free tiles around (cx, cy) for spawning, nearest first (ring order). */
function freeTilesAround(s, cx, cy, n, z = 0) {
  const out = [];
  for (let r = 1; r < 12 && out.length < n; r++) {
    for (let dy = -r; dy <= r && out.length < n; dy++) for (let dx = -r; dx <= r && out.length < n; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (!inB(x, y)) continue;
      const i = idx(x, y, z);
      if (TER_PASSABLE[s.L.terrain[i]] && !TER_WATER[s.L.terrain[i]] && s.rt.occ[i] < 0) out.push([x, y]);
    }
  }
  return out;
}

/**
 * Found a colony (title > New colony). Deterministic in (seed, opts).
 * @param {{ seed: number|string, name?: string, start?: string, w?: number, id?: string, reveal?: number,
 *           difficulty?: string, storyteller?: string }} opts
 *   difficulty: one of schema DIFFICULTIES (default steadfast; 'hard' is threat x1.4 with the normal save
 *   slots and backups: there is no Ironhold, EMBERCROWN-FORTRESS.md F9). storyteller: a storytellers.js id
 *   (default: the data's default).
 * @returns the state, runtime built, with the hold centre, the band and the start stock
 */
export const FORTRESS_D = 20, FORTRESS_ZS = 14;   // EMBERCROWN-FORTRESS.md 2.1
/**
 * The hold sizes a fortress may be founded at (EMBERCROWN-WORLD.md 11 item 19; step W7.6): w x w x d, surface zS.
 * 'standard' is the default (128 x 128 x 20). 'small' is the Small hold, 96 x 96 x 16: the same 14 levels below the
 * surface (every band, cavern, the ember layer and the Hollow), one level above it (the massif rises one level).
 * The size is not saved as a word: the save header's w, h, d and zS carry it (sizeOfHold reads it back).
 */
export const HOLD_SIZES = Object.freeze(Object.fromEntries(['standard', 'small', 'large', 'huge'].map((id) => {
  const r = HOLD_SIZE_ROWS.find((x) => x.id === id);
  return [id, Object.freeze({ w: r.w, d: r.d, zS: r.zS })];
})));
/** The hold sizes in the order the region card offers them, with their rows (js/data/worldgen.js HOLD_SIZE_ROWS). */
export const HOLD_SIZE_LIST = HOLD_SIZE_ROWS;
/** The hold size id of a state or save header ({ w, h, d, zS }): 'small', 'standard', or null for any other shape. */
export function sizeOfHold(x) {
  if (!x) return null;
  for (const k of Object.keys(HOLD_SIZES)) { const hs = HOLD_SIZES[k]; if (x.w === hs.w && (x.h || x.w) === hs.w && (x.d | 0) === hs.d && (x.zS | 0) === hs.zS) return k; }
  return null;
}

/** The region a hold may be founded in: inside the world and embarkable. Throws a player-readable error otherwise. */
export function checkRegion(realm, rx, ry) {
  if (!realm || !realm.fields || !Number.isInteger(realm.n)) throw new Error('foundColony: the world is not loaded');
  if (!Number.isInteger(rx) || !Number.isInteger(ry) || !inside(realm, rx, ry)) throw new Error('foundColony: that region is outside the world');
  if (!isEmbarkable(realm, ridx(realm, rx, ry))) throw new Error('foundColony: no hold can be founded in that region');
}
/**
 * The s.realm field of a hold founded in region (rx, ry) of `realm` (9.1; schema.js REALM_KEYS). `embark` is the
 * opts.region the hold was generated from; crc the world record's 3 section CRCs, the reference the load path
 * checks the stored record against (9.2). The world has no history before W3: no liege (civ null), year 0.
 */
export function realmField(realm, rx, ry, { embark = null, prep = null } = {}) {
  const years = realm.years | 0;
  return {
    v: REALM_FIELD_V, wid: realm.wid >>> 0, seed: realm.seed >>> 0, gv: realm.gv | 0, params: JSON.parse(JSON.stringify(realm.params || {})),
    crc: recordParts(realm).crc.map((c) => c >>> 0), rx, ry, civ: null, embarkYear: years, year: years,
    embark: embark || regionOpts(realm, rx, ry), prep: prep ? JSON.parse(JSON.stringify(prep)) : null,
    bind: {}, stand: [], sites: [], wars: [], dead: [], ev: [],
  };
}

// ---- Preparation: "Ready the band" (EMBERCROWN-WORLD.md 3.5; step W4.6) ----------------------------------------
// The record kept in s.realm.prep (about 120 bytes): { v, start, liege, rr, anc, nm, sup }
//   start   the preset id; liege the parent civ id (null: none, or an unsettled world)
//   rr[n]   card n's reroll count k; anc[n] its chosen ancestry or null (the default roll); nm[n] its name or null
//   sup     supply counts { key: n }: an item key ('wood', 'ingot:steel') or '@' + an animal kind ('@sheep')
// Every part is checked again at founding (normPrep): unknown keys go, counts are whole and >= 0, and a list over the
// budget is cut from its dearest row first, so the spent crowns never pass the budget. Leftover crowns become coins.
export const PREP_V = 1;
/** Crowns to spend on supplies (3.5): 1,000, Hard 800; a preset with a yearly tithe (Crown Charter) has twice that. */
export const SUPPLY_BUDGET = Object.freeze({ base: 1000, hard: 800 });
export const SUPPLY_GROUPS = Object.freeze(['food', 'materials', 'tools', 'animals', 'seeds']);
/** The Supplies rows (3.5): [key, group, step]. A preset's own keys are added to these (in their group by item cat). */
export const SUPPLY_ROWS = Object.freeze([
  ['meal', 'food', 4], ['hearthroot', 'food', 20], ['fish', 'food', 10], ['smokedmeat', 'food', 10], ['cheese', 'food', 5], ['ration', 'food', 4],
  ['wood', 'materials', 25], ['stone:granite', 'materials', 20], ['ingot:iron', 'materials', 5], ['ingot:steel', 'materials', 5], ['ingot:copper', 'materials', 5],
  ['cloth', 'materials', 10], ['leather', 'materials', 5], ['coal', 'materials', 20],
  ['pick', 'tools', 1], ['fellingaxe', 'tools', 1], ['hammer', 'tools', 1], ['sickle', 'tools', 1], ['bandage', 'tools', 5], ['bedroll', 'tools', 1],
  ['@hen', 'animals', 1], ['@goat', 'animals', 1], ['@sheep', 'animals', 1], ['@ox', 'animals', 1],
  ['grain', 'seeds', 20], ['flax', 'seeds', 20], ['herbs', 'seeds', 10],
]);
const GROUP_OF_CAT = { rawfood: 'food', meals: 'food', preserved: 'food', drink: 'food', fibre: 'seeds', herbs: 'seeds', tools: 'tools', weapons: 'tools', medicine: 'tools', furniture: 'tools', apparel: 'tools' };
const matPctOf = (m) => { const d = m ? def('material', m) : null; return d ? d.value : 100; };
/** Tenths of a crown for one head of a farm animal: the worth of what butchering it gives (items.js value). */
export function animalValue(kind) {
  const a = def('animal', kind);
  if (!a || a.kind !== 'farm') return 0;
  let v = 0;
  for (const [k, n] of Object.entries(a.butcher || {})) { const d = def('item', k); if (d) v += d.value * n; }
  return v;
}
/** Tenths of a crown for n of supply key `key` (items.js value x the material's value percent; animals by animalValue). */
export function supplyCost(key, n) {
  if (!(n > 0)) return 0;
  if (key[0] === '@') return animalValue(key.slice(1)) * n;
  const [k, m] = key.split(':'), d = def('item', k);
  return d ? Math.floor((d.value * n * (m ? matPctOf(m) : 100)) / 100) : 0;
}
const supplyKnown = (key) => (key[0] === '@' ? animalValue(key.slice(1)) > 0 : !!def('item', key.split(':')[0]) && key.split(':')[0] !== 'coins');
/** Tenths of a crown for a whole supply list. */
export const suppliesCost = (sup) => Object.keys(sup || {}).reduce((a, k) => a + supplyCost(k, sup[k] | 0), 0);
/** The budget in crowns for a preset and a difficulty. */
export function supplyBudget(startId, difficulty = null) {
  const st = def('start', startId);
  return (difficulty === 'hard' ? SUPPLY_BUDGET.hard : SUPPLY_BUDGET.base) * (st && st.tithePct ? 2 : 1);
}
/**
 * Cut a list to `budget` crowns: one step off the dearest row (ties by the lower key) until it fits. A row that alone
 * costs more than the budget is first cut, in whole steps, to the most that fits. Returns a new object (sorted keys).
 */
function fitBudget(sup, budget, stepOf) {
  const out = {}, cost = {}, cap = budget * 10;
  for (const k of Object.keys(sup).sort()) {
    let n = sup[k] | 0;
    if (n <= 0) continue;
    if (supplyCost(k, n) > cap) { const st = stepOf(k), one = Math.max(1, supplyCost(k, st)); n = Math.max(0, n - st * Math.ceil((supplyCost(k, n) - cap) / one)); while (n > 0 && supplyCost(k, n) > cap) n = Math.max(0, n - st); }
    if (n > 0) { out[k] = n; cost[k] = supplyCost(k, n); }
  }
  let total = Object.values(cost).reduce((a, b) => a + b, 0);
  while (total > cap) {
    let worst = null;
    for (const k of Object.keys(out)) if (worst === null || cost[k] > cost[worst]) worst = k;
    if (worst === null) break;
    const n = Math.max(0, out[worst] - stepOf(worst)), c = supplyCost(worst, n);
    total += c - cost[worst];
    if (n) { out[worst] = n; cost[worst] = c; } else { delete out[worst]; delete cost[worst]; }
  }
  return out;
}
/** The preset's own list as supply keys (its items and its animals), before the budget. */
function presetSupplies(st) {
  const out = {};
  if (!st) return out;
  for (const k of Object.keys(st.items || {})) if (supplyKnown(k)) out[k] = st.items[k] | 0;
  for (const k of Object.keys(st.animals || {})) if (supplyKnown('@' + k)) out['@' + k] = st.animals[k] | 0;
  return out;
}
/**
 * The Supplies sheet's model for a preset: { budget (crowns), rows: [{ key, group, step, unit (tenths per one), name }] }.
 * The rows are SUPPLY_ROWS plus the preset's own keys, in group order.
 */
export function supplyRows(startId, difficulty = null) {
  const st = def('start', startId), rows = [], seen = new Set();
  const add = (key, group, step) => {
    if (seen.has(key) || !supplyKnown(key)) return;
    seen.add(key);
    const [k, m] = key.split(':'), d = key[0] === '@' ? def('animal', key.slice(1)) : def('item', k), md = m ? def('material', m) : null;
    rows.push({ key, group, step, unit: supplyCost(key, 1) || 1, name: d ? (md ? `${md.name} ${String(d.name).toLowerCase()}` : d.name) : key });
  };
  for (const [key, group, step] of SUPPLY_ROWS) add(key, group, step);
  for (const key of Object.keys(presetSupplies(st))) {
    const d = key[0] === '@' ? null : def('item', key.split(':')[0]);
    add(key, key[0] === '@' ? 'animals' : GROUP_OF_CAT[d && d.cat] || 'materials', 5);
  }
  rows.sort((a, b) => SUPPLY_GROUPS.indexOf(a.group) - SUPPLY_GROUPS.indexOf(b.group));
  return { budget: supplyBudget(startId, difficulty), rows };
}
const stepFn = (startId) => { const m = new Map(supplyRows(startId).rows.map((r) => [r.key, r.step])); return (k) => m.get(k) || 1; };
/** The preset's default list (3.5: pre-filled, and what Reset restores), cut to the budget. */
export function defaultSupplies(startId, difficulty = null) {
  return fitBudget(presetSupplies(def('start', startId)), supplyBudget(startId, difficulty), stepFn(startId));
}

const living = (c) => !!c && (c.fell === null || c.fell === undefined);
const startPeople = () => all('ancestry').filter((a) => (a.playable || 'start') === 'start').map((a) => a.id);
// PEOPLES3: the founding peoples a realm-less band defaults to (an open card's seeded default): the PEOPLES3 rows can be
// chosen on the band sheet but are never a default, so a realm-less band rolls as before they existed.
const defaultPeople = () => startPeople().filter((id) => { const a = def('ancestry', id); return !(a && a.gate === 'PEOPLES3'); });
/**
 * The parent civs a hold at (rx, ry) may choose (3.5 item 1): the living civs within 12 travel days, nearest first.
 * [{ id, civ, days }]; [] for an unsettled world.
 */
export function liegeChoices(realm, rx, ry) {
  if (!realm || !realm.tables || !Array.isArray(realm.tables.civs) || !realm.tables.civs.length) return [];
  return reachOf(realm, rx, ry).civs.filter((r) => living(r.civ));
}
/** The default liege: the nearest human kingdom in reach, else the nearest kingdom, else the nearest civ (null: none). */
export function defaultLiege(realm, rx, ry) {
  const L = liegeChoices(realm, rx, ry), kind = (c) => (typeof c.kind === 'number' ? (CIVKINDS[c.kind] || {}).id : c.kind);
  const pickBy = (ok) => { const r = L.find((x) => ok(x.civ)); return r ? r.id : null; };
  const a = pickBy((c) => kind(c) === 'realm' && c.people === 'human');
  if (a !== null) return a;
  const b = pickBy((c) => kind(c) === 'realm');
  return b !== null ? b : L.length ? L[0].id : null;
}
/**
 * The peoples a band may roll (3.5 item 1): the liege's people, then the peoples of friendly civs (static rel > 0 to
 * the liege) within 12 days; only peoples that can found (playable 'start') and are in play (all('ancestry')).
 * An unsettled world or no liege: every founding people. { liegePeople, friends, list }.
 */
export function bandPeoples(realm, rx, ry, liege) {
  const ok = new Set(startPeople());
  const L = liegeChoices(realm, rx, ry), lc = L.find((r) => r.id === liege);
  if (!lc) {
    const list = [...ok];
    return { liegePeople: null, friends: defaultPeople(), list };
  }
  const liegePeople = ok.has(lc.civ.people) ? lc.civ.people : null, friends = [];
  for (const r of L) {
    if (r.id === liege || !ok.has(r.civ.people) || r.civ.people === liegePeople || friends.includes(r.civ.people)) continue;
    if (relStatic(realm, r.id, liege) > 0) friends.push(r.civ.people);
  }
  const list = [...ok].filter((p) => p === liegePeople || friends.includes(p));
  return { liegePeople, friends, list };
}
/** The peoples card n may be set to: the band's peoples plus the slot's own people. */
export function cardPeoples(slot, P) {
  const ok = new Set(startPeople()), out = P.list.slice();
  if (slot && slot.anc && !slot.any && ok.has(slot.anc) && !out.includes(slot.anc)) out.push(slot.anc);
  return out;
}
/** Card n's default people: a liege slot the liege's; a fixed slot its own; an open slot the liege's at 70 %, else a friend's. */
export function cardDefaultPeople(slot, seed, P) {
  if (slot.liege && P.liegePeople) return P.liegePeople;
  if (!slot.any) return slot.anc || 'human';
  const pool = P.friends.length ? P.friends : P.list;
  if (P.liegePeople && (seed % 100 < 70 || !pool.length)) return P.liegePeople;
  return pool.length ? pool[(seed >>> 8) % pool.length] : P.liegePeople || 'human';
}
/** The seed of card n's k-th roll (3.5 item 3): hash32(holdSeed, 'party', n, k). */
export const cardSeed = (hs, n, k) => hash32(hs >>> 0, 'party', n, k);
/**
 * Clean a preparation record for preset st at (rx, ry) of realm (the founding check): a fresh record whose every
 * part is valid; null when there is none to clean.
 */
export function normPrep(prep, { realm = null, rx = 0, ry = 0, start = null, difficulty = null } = {}) {
  if (!prep || typeof prep !== 'object') return null;
  const st = def('start', start || prep.start) || all('start').find((x) => x.default);
  if (!st) return null;
  const choices = realm ? liegeChoices(realm, rx, ry) : [];
  const liege = Number.isInteger(prep.liege) && choices.some((r) => r.id === prep.liege) ? prep.liege : realm ? defaultLiege(realm, rx, ry) : null;
  const P = realm ? bandPeoples(realm, rx, ry, liege) : { liegePeople: null, friends: defaultPeople(), list: startPeople() };
  const n = st.band.length, rr = [], anc = [], nm = [];
  for (let k = 0; k < n; k++) {
    const r = Array.isArray(prep.rr) ? prep.rr[k] : 0;
    rr.push(Number.isInteger(r) && r > 0 ? Math.min(r, 9999) : 0);
    const a = Array.isArray(prep.anc) ? prep.anc[k] : null;
    anc.push(typeof a === 'string' && cardPeoples(st.band[k], P).includes(a) ? a : null);
    const w = Array.isArray(prep.nm) ? prep.nm[k] : null;
    const name = typeof w === 'string' ? w.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24) : '';
    nm.push(name || null);
  }
  const raw = {};
  const known = new Set(supplyRows(st.id, difficulty).rows.map((r) => r.key));
  const src = prep.sup && typeof prep.sup === 'object' && !Array.isArray(prep.sup) ? prep.sup : defaultSupplies(st.id, difficulty);
  for (const k of Object.keys(src)) { const v = src[k]; if (known.has(k) && Number.isInteger(v) && v > 0) raw[k] = Math.min(v, 99999); }
  const sup = fitBudget(raw, supplyBudget(st.id, difficulty), stepFn(st.id));
  return { v: PREP_V, start: st.id, liege, rr, anc, nm, sup };
}
/** A fresh preparation record: the preset's defaults (no rerolls, default peoples, the preset's supplies). */
export function newPrep(realm, rx, ry, start, difficulty = null) {
  return normPrep({ start, liege: realm ? defaultLiege(realm, rx, ry) : null, rr: [], anc: [], nm: [], sup: null }, { realm, rx, ry, start, difficulty });
}

/**
 * Roll card n of a band on its own streams (3.5 item 3): s.rng is set aside for the roll and put back after, so the
 * hold's streams never move. Ids come from s.next as usual.
 */
function rollCard(s, hs, slot, n, k, anc, P) {
  const seed = cardSeed(hs, n, k);
  const a = anc || cardDefaultPeople(slot, seed, P);
  const keep = s.rng;
  s.rng = initStreams(seed);
  let col;
  try { col = generateColonist(s, { anc: a, req: slot.req, found: true }); } finally { s.rng = keep; }
  return col;
}
/** The band of a clean preparation record, generated into s (not spawned). */
function bandOf(s, hs, st, prep, P) {
  const band = st.band.map((slot, n) => rollCard(s, hs, slot, n, prep.rr[n] | 0, prep.anc[n], P));
  band.forEach((c, n) => { if (prep.nm[n]) c.name = prep.nm[n]; });
  coverBandRoles(s, band);
  return band;
}
/** A throwaway state with only what colonist generation reads (the band sheet's cards). */
function scratchState() {
  return { rng: initStreams(0), next: newIdCounters(), col: [], bld: [], colony: newColonyRecord() };
}
/**
 * The band a preparation record gives at (rx, ry) of realm (the band sheet's cards): the same colonists, names and
 * rolls as foundColony makes from it. Returns { prep (clean), band, peoples: per card the peoples it may be set to,
 * P (bandPeoples), slots }.
 */
export function prepParty(realm, rx, ry, prep, { difficulty = null } = {}) {
  const p = normPrep(prep, { realm, rx, ry, difficulty });
  const st = def('start', p.start), hs = realm ? holdSeed(realm, rx, ry) >>> 0 : 0;
  const P = realm ? bandPeoples(realm, rx, ry, p.liege) : { liegePeople: null, friends: defaultPeople(), list: startPeople() };
  const s = scratchState();
  const band = bandOf(s, hs, st, p, P);
  return { prep: p, band, peoples: st.band.map((slot) => cardPeoples(slot, P)), P, slots: st.band };
}
/**
 * Why preset `startId` cannot be founded from this world (3.5 item 2; W4.6 oracle): its people has no living civ in the
 * world ('none', a world made before W4), or none within 12 days of (rx, ry) ('far'); a preset that needs a civ of a
 * kind (Crown Charter: a kingdom) has none in reach ('kind'); null when it can.
 */
export function startPeopleBlock(realm, rx, ry, startId) {
  const need = START_PEOPLE[startId];
  if (!need || !realm || !realm.tables || !Array.isArray(realm.tables.civs) || !realm.tables.civs.length) return null;
  if (need.kind && !need.people) {   // a civ of a kind in reach (Crown Charter: a kingdom grants the charter)
    const kind = (c) => (typeof c.kind === 'number' ? (CIVKINDS[c.kind] || {}).id : c.kind);
    return liegeChoices(realm, rx, ry).some((r) => kind(r.civ) === need.kind) ? null : { why: 'kind', kind: need.kind };
  }
  if (!need.people) return null;
  if (!realm.tables.civs.some((c) => living(c) && c.people === need.people)) return { why: 'none', people: need.people };
  if (!liegeChoices(realm, rx, ry).some((r) => r.civ.people === need.people)) return { why: 'far', people: need.people };
  return null;
}

export function foundColony(opts = {}) {
  const g = foundSteps(opts, false);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}
/**
 * foundColony cut into steps (C2.7; EMBERCROWN-CITY.md 3.1): the world generation of a fortress runs one step per
 * job.step() (mapgen3 generateWorld3Chunked), everything else as foundColony does. The same colony, hash for hash.
 * Between steps the caller may draw, preview another size or found nothing else; each step puts the hold's map shape
 * back before it runs (and the shape it found back after, until the last step, which leaves the hold's, as foundColony).
 *   const job = foundColonyChunked(opts); job.step() -> { done, step, progress (0..1), s (when done) }
 */
export function foundColonyChunked(opts = {}) {
  const g = foundSteps(opts, true);
  let shape = null, done = false, s = null, progress = 0;
  return {
    step() {
      if (done) return { done, step: 'done', progress: 1, s };
      const was = [GRID.W, GRID.H, GRID.D, GRID.zS];
      if (shape && shape.some((v, k) => v !== was[k])) GRID.setMapSize(...shape);
      let r, ok = false;
      try { r = g.next(); ok = true; } finally {
        if (!ok || !r.done) {
          if (r && r.value && r.value.s) { const t = r.value.s; shape = [t.w, t.h || t.w, t.d || 1, t.zS || 0]; }
          if (shape) GRID.setMapSize(...was);
        }
      }
      if (r.done) { done = true; s = r.value; return { done, step: 'done', progress: 1, s }; }
      progress = Math.max(progress, r.value.progress || 0);
      return { done, step: r.value.step, progress, s: null };
    },
  };
}
/**
 * createColony(seed, o) for a fortress whose world mapgen3 is about to write whole, without createColony's runtime
 * rebuild of the blank map (about 300 ms at 192, thrown away: generateWorld3 rebuilds every key; the saved keys it keeps
 * are allocRt's either way). The colony is made at the smallest shape and its map-sized fields are then allocated at
 * the hold's; tools/tests/hold-sizes.test.mjs holds the founded colony and its runtime equal to foundColony's.
 * A request to A (C2.7): createColony(seed, { ..., runtime: false }) would replace this; used when state.js says so.
 */
function bareColony(seed, o) {
  if (STATE.CREATE_RUNTIME_OPT === true) return createColony(seed, { ...o, runtime: false });
  const s = createColony(seed, { ...o, w: GRID.MAP_MIN, h: GRID.MAP_MIN, d: 2, zS: 1 });
  GRID.setMapSize(o.w, o.h || o.w, o.d, o.zS);
  s.w = o.w; s.h = o.h || o.w; s.d = o.d; s.zS = o.zS;
  s.L = GRID.allocLayers();
  s.L.terrain.fill(TER.GRASS);
  s.rt = allocRt();
  return s;
}

function* foundSteps({ seed, name = 'The Hold', start = null, w = 128, id, reveal = 24, world = null, difficulty = null, storyteller = null, d = 1, realm = null, rx = 0, ry = 0, prep = null, size = null, party = null } = {}, chunked = false) {
  // a hold in a world (W2.8): always a fortress; its seed is the region's hold seed (G2), whatever `seed` says
  let region = null;
  if (realm) {
    checkRegion(realm, rx, ry);
    region = regionOpts(realm, rx, ry);
    seed = holdSeed(realm, rx, ry) >>> 0;
    if (d < 2) d = FORTRESS_D;
  }
  // the hold size (W7.6): size 'small' founds a 96 x 96 x 16 fortress (any d asked is a fortress at that size);
  // null or 'standard' leaves w and d as given, so every older caller founds exactly what it did
  if (size !== null && size !== undefined && size !== 'standard') {
    const hs = HOLD_SIZES[size];
    if (!hs) throw new Error(`foundColony: unknown hold size ${size}`);
    w = hs.w; d = hs.d;
  }
  // d > 1: a fortress (Stage Z1): the world is mapgen3's and the band and stock stand on the surface level
  const deep = d > 1;
  const s = chunked && deep ? bareColony(seed, { w, name, id, d, zS: FORTRESS_ZS }) : createColony(seed, deep ? { w, name, id, d, zS: FORTRESS_ZS } : { w, name, id });
  // the preparation record (3.5), cleaned against this world, region, preset and difficulty; none for Found now
  const pr = realm && prep ? normPrep(prep, { realm, rx, ry, start, difficulty }) : null;
  if (pr) start = pr.start;
  if (realm) s.realm = realmField(realm, rx, ry, { embark: region, prep: pr });
  if (pr && Number.isInteger(pr.liege)) s.realm.civ = pr.liege;   // the liege (bindRoles gives it the Hearthwatch role)
  s.tick = START_TICK;   // day 1, 06:00 (10.9)
  if (difficulty !== null && difficulty !== undefined) {
    if (!DIFFICULTIES.includes(difficulty)) throw new Error(`foundColony: unknown difficulty ${difficulty}`);
    s.colony.difficulty = difficulty;
  }
  if (storyteller) {
    if (!def('storyteller', storyteller)) throw new Error(`foundColony: unknown storyteller ${storyteller}`);
    s.colony.storyteller = storyteller;
  }
  const st = (start && def('start', start)) || all('start').find((x) => x.default) || null;
  if (st) s.colony.starts = st.id;
  const gen = region ? (st0) => { const info = generateWorld3(st0, { region }); return { done: true, spawn: info.spawn || null, info }; }
    : deep ? WORLDS.fortress : (world ? (typeof world === 'string' ? WORLDS[world] : world) : worldGen) || worldGen;
  let site;
  if (chunked) yield { step: 'prepare', progress: 0.02, s };
  if (chunked && (region || deep)) {   // the fortress world in steps (C2.7): the same generateWorld3, a step a call
    const job = generateWorld3Chunked(s, region ? { region } : {});
    let r = job.step();
    while (!r.done) { yield { step: r.step, progress: r.progress * 0.95, s }; r = job.step(); }
    site = { done: true, spawn: r.info.spawn || null, info: r.info };
  } else site = gen(s) || {};
  if (chunked) yield { step: 'band', progress: 0.95, s };
  // v0.6.2: no Hearth. The founding site's middle is the hold centre (colony/centre.js); a generator that builds the
  // whole world sets it, else (the stub map) the first clear 3 x 3 site by the provisional spot does
  const [hw, hh] = [3, 3];
  if (!site.done) {
    initRuntime(s);
    const want = site.hearth || defaultCentreSpot(s);
    const at = site.hearthPlaced ? want : findSite(s, want[0], want[1], hw, hh) || want;
    setHoldCentre(s, at[0] + (hw >> 1), at[1] + (hh >> 1), 0);
  } else if (!s.colony.centre) { const [x, y, z] = holdCentre(s); setHoldCentre(s, x, y, z); }
  const [cx, cy] = holdCentre(s);
  // explored ground around the centre when the generator left no fog data (B's fog reveals the rest)
  let anyFog = false;
  for (let k = 0; k < s.L.fog.length && !anyFog; k++) if (s.L.fog[k]) anyFog = true;
  if (!anyFog) {
    for (let y = cy - reveal; y <= cy + reveal; y++) for (let x = cx - reveal; x <= cx + reveal; x++) {
      if (inB(x, y) && (x - cx) * (x - cx) + (y - cy) * (y - cy) <= reveal * reveal) setExplored(s, idx(x, y), true);
    }
  }
  // the band: the generator's start spots first, then free tiles below the centre
  // C7.5: a district's founding party (foundDistrict) comes instead of the preset's band, stock and herd
  const band = party ? party.cols : !st ? [] : pr ? bandOf(s, seed >>> 0, st, pr, bandPeoples(realm, rx, ry, pr.liege)) : startingBand(s, st.id);
  const lz = deep ? zS : 0;
  const spots = (site.spawn || []).map((i) => [i % W, ((i % PLANE) / W) | 0]).concat(freeTilesAround(s, cx, cy + (hh >> 1) + 1, band.length + (pr ? 80 : 40), lz));
  band.forEach((c, k) => { const p = spots[k] || [cx, cy]; spawnColonist(s, c, p[0], p[1]); if (deep) c.z = lz; });
  // the start stock, west of the centre (unknown kinds are skipped until G's items exist)
  // with a preparation record: its supply counts, and the crowns left over as coins (3.5 item 4)
  const items = party ? null : pr ? {} : (st && st.items) || null, herd = party ? null : pr ? {} : (st && st.animals) || null;
  if (pr) {
    for (const key of Object.keys(pr.sup)) { if (key[0] === '@') herd[key.slice(1)] = pr.sup[key]; else items[key] = pr.sup[key]; }
    const left = Math.floor((supplyBudget(pr.start, s.colony.difficulty) * 10 - suppliesCost(pr.sup)) / 10);
    if (left > 0 && def('item', 'coins')) items.coins = left;
  }
  let k = band.length + 2;
  if (party) for (const b of party.goods || []) { const p = spots[k++] || [cx - 3, cy]; putAt(s, b, idx(p[0], p[1], lz)); }
  if (items) {
    for (const key of Object.keys(items).sort()) {
      const [kind, mat] = key.split(':');
      if (!def('item', kind) || !(items[key] > 0)) continue;
      const p = spots[k++] || [cx - 3, cy];
      spawnItem(s, kind, mat || null, 1, items[key], p[0], p[1], deep ? { z: lz } : {});
    }
  }
  // the preset's animals (3.8: Wendrel Drovers; no older preset has any), tame, by the band. They come grown (one day
  // past breeding.js BREED.adultD), as a drover's herd does: they give milk and wool, breed, and can be culled from day 1
  if (herd) {
    const grownAge = (BREED.adultD + 1) * TICKS_PER_DAY;
    for (const kind of Object.keys(herd).sort()) {
      if (!def('animal', kind)) continue;
      for (let j = 0; j < (herd[kind] | 0); j++) { const p = spots[k++] || [cx + 2, cy]; spawnAnimal(s, kind, p[0], p[1], { tame: true, age: grownAge, ...(deep ? { z: lz } : {}) }); }
    }
  }
  return s;
}

/** Is tile i explored? (helper for UI previews and tests) */
export const exploredAt = (s, i) => getBit(s.L.fog, i) === 1;

// ---- Founding a district (EMBERCROWN-CITY.md 4.10, 4.1, 4.2, 4.6; step C7.5, owner A) ----------------------------
// World > the city > Found a district: 4-12 colonists and goods leave the live district `src` and found a new hold on a
// 4-adjacent region, generated by mapgen3 with that region's opts exactly as a new hold, with its people already there.
//   foundDistrict(src, opts) -> { s2, rec, dist, ids, goods, created }
//     opts: { realm, rx, ry, ids: [colonist id], goods: { 'kind' | 'kind:mat': n }, size, role: 'district'|'stronghold',
//             name, rec (the city record; null: a single hold, the record is made here), cityId, id (the new slot id),
//             road ('track'), max (districts allowed; default the city's scale, 6.4), log (the command log) }
//   districtPartyRefusal(src, opts) -> null | reason (the sheet's check, the same one foundDistrict throws)
// The live district stays live: src loses the party (the foundDistrict command, logged, so a replay of the log takes
// the same people and goods), s2 is the new district's whole state (saved by the caller with the record), and the
// record gains the district (abstract, captured from s2) and a track to the source district. Colonist ids are kept
// (they are city-wide, 4.6); their relations with each other travel with them. One clock: s2.tick = src.tick.
// Determinism: mapgen3 draws from the region's hold seed only; the party is taken in id order (people) and oldest
// first (goods); no draw touches src's streams.
export const PARTY_MIN = 4, PARTY_MAX = 12;
export const FOUND_DISTRICT = 'foundDistrict';
const aliveCol = (c) => !!c && !(c.hp && (c.hp.dead || c.hp.downed)) && !c.gone;
const goodsList = (g) => Object.keys(g || {}).sort().map((k) => [k, Math.floor(g[k])]).filter((x) => x[1] > 0);

/** Why this party cannot found a district at (rx, ry); null when it can. */
export function districtPartyRefusal(src, { realm = null, rx, ry, ids = [], rec = null, role = 'district', max = null } = {}) {
  if (!src || !src.realm) return 'Only a hold in a world can found a district.';
  if (!realm) return 'The world is not loaded.';
  const regions = cityRegions(rec, src.realm);
  const why = districtRefusal(realm, src.realm, regions, rx, ry, { role, max: max === null ? districtsAllowed(src) : max });
  if (why) return why.text;
  if (rec && Array.isArray(rec.apart) && rec.apart.some((a) => a.rx === rx && a.ry === ry)) return DISTRICT_REFUSALS.site;   // C7.7: a district gone apart
  const uniq = [...new Set(ids)];
  if (uniq.length < PARTY_MIN || uniq.length > PARTY_MAX) return `A founding party is ${PARTY_MIN} to ${PARTY_MAX} people.`;
  for (const id of uniq) if (!aliveCol(src.col.find((c) => c.id === id))) return 'Someone in the party cannot travel.';
  if (src.col.filter(aliveCol).length - uniq.length < 1) return 'Someone must stay behind.';
  return null;
}

/** The source side (the command's applier): the party leaves src. Returns { ok, cols, rel, bundles, taken }. */
function packParty(s, cmd) {
  const ids = [...new Set(cmd.ids)].sort((a, b) => a - b);
  const cols = [], rel = [];
  for (const id of ids) {
    const c = s.col.find((x) => x.id === id);
    if (!aliveCol(c)) continue;
    const r = packColonist(s, c);
    cols.push(r.plain);
    for (const [o, v] of r.rel) if (ids.includes(o)) rel.push([id, o, v]);
  }
  const bundles = [], taken = {};
  for (const [key, want] of cmd.goods || []) {
    const [k, m] = key.split(':');
    const stacks = [];
    forEachItem(s, (it) => { if (it.k === k && (!m || it.m === m) && !it.f && inStockpile(s, stackTile(it))) stacks.push(it); });
    stacks.sort((a, b) => (b.age | 0) - (a.age | 0) || a.id - b.id);
    let left = want;
    for (const it of stacks) {
      if (left <= 0) break;
      const b = take(s, it.id, left);
      if (!b) continue;
      left -= b.n; bundles.push(b); taken[k] = (taken[k] || 0) + b.n;
    }
  }
  return { ok: true, cols, rel, bundles, taken };
}
if (FOUND_DISTRICT in COMMANDS) registerApplier(FOUND_DISTRICT, packParty);

export function foundDistrict(src, opts = {}) {
  const { realm, rx, ry, ids = [], goods = {}, size = null, role = 'district', name = '', road = 'track', log = null } = opts;
  const why = districtPartyRefusal(src, opts);
  if (why) throw new Error(why);
  // the record: a single hold becomes district 1 of a new city (H13: made when the second district is founded)
  let rec = opts.rec || null;
  const created = !rec;
  if (!rec) {
    const cityId = (opts.cityId === undefined || opts.cityId === null ? (hash32(src.seed >>> 0, 'city') >>> 0) || 1 : opts.cityId) >>> 0;
    rec = makeCityRecord({ cityId, wid: src.realm.wid >>> 0, name: src.name, tick: src.tick, nextCol: src.next.col, capital: 1 });
    const d1 = addDistrict(rec, { id: 1, rx: src.realm.rx | 0, ry: src.realm.ry | 0, slot: src.id, mapW: src.w, role: 'district', name: src.name });
    tagDistrict(src, rec, 1);
    captureDistrict(d1, probeLive(src), src.tick);
    d1.lastLive = src.tick | 0;
    syncToRecord(rec, src);
  }
  const from = rec.live;
  const dist = rec.districts.reduce((m, d) => Math.max(m, d.id), 0) + 1;
  // the source side: the command (logged), so a replay of the log takes the same party
  const cmd = { t: FOUND_DISTRICT, rx: rx | 0, ry: ry | 0, to: dist, ids: [...new Set(ids)].sort((a, b) => a - b), goods: goodsList(goods) };
  let party;
  if (FOUND_DISTRICT in COMMANDS) { party = applyCommand(src, cmd, log); if (!party.ok) throw new Error(party.reason || 'refused'); }
  else { if (log) log.push([src.tick, JSON.parse(JSON.stringify(cmd))]); party = packParty(src, cmd); }
  const shape = [src.w, src.h || src.w, src.d || 1, src.zS || 0];
  // the new hold: mapgen3 with the region's opts, as a new hold, the party in place of a preset band
  const cols = party.cols.map((p) => { const c = fromPlain('col', p); c.job = null; c.path = null; c.drafted = false; c.squad = null; c.bed = null; return c; });
  let s2;
  try {
    s2 = foundColony({ realm, rx, ry, d: src.d > 1 ? src.d : FORTRESS_D, size, name: name || `${src.name} ${dist}`, id: opts.id || `${src.id}-${dist}`,
      difficulty: src.colony.difficulty || null, party: { cols, goods: party.bundles } });
  } finally { GRID.setMapSize(...shape); }   // the live district keeps the map shape on screen
  for (const [a, b, v] of party.rel) s2.rel[pairKey(a, b)] = v;
  // one clock and the hold's rules: the new district is the same city on the same day (4.2)
  s2.tick = src.tick | 0;
  s2.realm = { ...JSON.parse(JSON.stringify(src.realm)), rx: rx | 0, ry: ry | 0, embark: s2.realm.embark, prep: null, embarkYear: src.realm.year | 0 };
  for (const k of ['rules']) if (src[k] !== undefined) s2[k] = src[k];
  s2.st.v = src.st.v;
  s2.colony.iron = src.colony.iron;
  s2.colony.starts = src.colony.starts;
  s2.colony.techs = new Uint8Array(src.colony.techs);   // the city's knowledge
  if (src.colony.treasury) ensureTreasury(s2);
  if (src.colony.reach) ensureReach(s2);
  if (src.colony.city) ensureCity(s2);
  s2.next.col = Math.max(s2.next.col | 0, rec.next.col | 0, src.next.col | 0);
  // the record: the district (abstract until the player goes there), a track to the source, a ledger line
  const d = addDistrict(rec, { id: dist, rx: rx | 0, ry: ry | 0, slot: s2.id, mapW: s2.w, role, name: s2.name });
  tagDistrict(s2, rec, dist);
  syncFromRecord(rec, s2);
  captureDistrict(d, probeLive(s2), s2.tick, rec);
  d.lastLive = s2.tick | 0;
  setRoad(rec, from, dist, road);
  ledgerLine(rec, cityHour(src.tick), dist, 'founded', null, cols.length);
  syncToRecord(rec, src);
  return { s2, rec, dist, ids: cols.map((c) => c.id), goods: party.taken, created };
}

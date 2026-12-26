// Contract C12 (owner H; reviewer K; provisional until the end of Stage 1b): the incident, cast and
// raid-plan schema (doc 9.1, 9.10). Data rows live in js/data/incidents.js (C11 fields, owner H);
// the code half of an incident (requires, plan, start, tick, end) registers here by id, so data
// stays plain and validate-data can check every row.
//
// Shapes (all plain JSON; saved in s.st.queue and s.raids):
//
//   IncidentDef (data)  { id, cat, minTier, seasons, weight, cooldownD, pts: { min, mult }, warnH: [lo, hi],
//                         arrive: 'day'|'dusk'|'night'|'any', tags: [...], after?: [aftermath ids],
//                         cast?: { role: selector }, letter }
//   IncidentLogic (code) { requires?(s) -> bool, plan?(s, entry) -> RaidPlan, start?(s, entry) -> raidId | null,
//                         tick?(s, raid), end?(s, raid, result) }
//   QueueEntry  { id, inc, warnTick, arriveTick, stage, plan: RaidPlan | null, cast: Cast, raid: raidId | null,
//                 side?: edge side rolled at scheduling (towers facing it warn earlier, 9.4), nem?: nemId leading it,
//                 bonusH?: the earlier-warning hours added (towers, beacon) }
//               stage: QUEUE_STAGES; id comes from s.next.raid (a raid that arrives keeps the same id)
//   RaidPlan    { pts, edge: { side: 'n'|'e'|'s'|'w'|'deep', i: tile }, goal: GOALS, members: [raiderId], nem: nemId | null,
//                 lead?: member index of the leader (an elite: warden affix, or the nemesis), aff?: [affix] of the leader }
//   Cast        { [role]: colId | [colId, colId] | null }   (selectors in cast.js; ties by colonist id)
//   Raid entity (schema C2) { id, inc, pts, edge, goal, morale, members: [foeId], stage: RAID_STAGES }
//
// Stage 2: every incident goes through the queue. A hostile one (pts) makes a Raid at its Omen like a
// major; one without pts (a disaster, visitor or boon) runs its logic.start at arrival; a warned one
// (warnH > 0) shows its Omen as a letter and the chip first. The live record s.st.live[raidId] =
// { deaths, downed, slayer?, fell?: [tile], by?: ... } holds per-raid counters that must survive a save.
//
// Raid stages: 'warned' (omen shown; no flow field yet) -> 'sighted' (route preview; raidLive from
// here, so flow fields are saved, C13) -> 'imminent' -> 'active' (hostiles on the map) ->
// 'retreat' (morale broken or dawn) -> 'ended'.

import { BUS } from '../core/bus.js';
import { all, def } from './defs.js';
import { nextU32 } from '../core/rand.js';
import { TICKS_PER_HOUR, DAYS_PER_YEAR, SEASON_NAMES, dayOf, seasonOf } from '../core/time.js';
import { W, H, D, N, PLANE, zS } from '../core/grid.js';
import { sendLetter, textOf } from './letters.js';
import { addThought } from '../people/mood.js';
import { traitFlag } from '../people/defs.js';
import { setWeather, weatherV2, weatherKind, climateOf, seasonBase, surgeOn, FR } from '../world/weather.js';
import { airOf, cellOf } from '../world/air.js';
import { gasRec, addGas } from '../world/gas.js';   // v0.10.2 AIR
import { AIR3 } from '../../data/flow3.js';
import { tremor } from '../world/support.js';
import { setPlant } from '../world/terrain.js';
import { spawnAnimal } from '../animals/spawn.js';
import { consume } from '../work/items.js';
import { legendOf } from '../colony/legends.js';
import { factionOfCiv, addGoodwill, liegeCiv } from '../colony/factions.js';
import { edgeTile, deepestTile } from './raidplan.js';
import { openedCaverns, cavernName, realmSites, realmWars } from './causes.js';
import { realmRecord, civLabel } from './nemesis.js';
import { REALM_BIOMES, BIOME_INDEX } from '../../data/realm/biomes.js';
import { BIOME_FAUNA } from '../../data/animals.js';
import { EVENT_INDEX } from '../../data/realm/events.js';

export const CATS = Object.freeze(['major', 'minor', 'disaster', 'visitor', 'boon', 'discovery']);
export const QUEUE_STAGES = Object.freeze(['queued', 'omen', 'sighted', 'imminent']);
export const RAID_STAGES = Object.freeze(['warned', 'sighted', 'imminent', 'active', 'retreat', 'ended']);
export const GOALS = Object.freeze(['core', 'loot', 'people', 'dig']);
export const EDGES = Object.freeze(['n', 'e', 's', 'w']);
/** Warning stage lead times in hours before arrival (9.4). */
export const SIGHTED_H = 4, IMMINENT_H = 1;
export const SEASON_LETTERS = 'TBAD';
/** C1.5 (EMBERCROWN-CITY.md 1.5): the rule that brings each incident (data field `src`, required). ARRIVAL_SRCS are the
 *  arrivals planner's sources (H, arrivals.js); SIM_SRCS fire from the hold's own simulation (events2.js SIM_RULES, st.v >= 2);
 *  'taint' is the hold's own tainted land (the whisper; no Hollow host comes from it any more, owner decision);
 *  'retired': no source brings it any more (owner decision: the night hordes, husks and Rift are gone; rows kept for old saves). */
export const ARRIVAL_SRCS = Object.freeze(['ladder', 'deep', 'wild', 'waves', 'razing', 'figure', 'road', 'liege', 'world']);
export const SIM_SRCS = Object.freeze(['fire', 'mood', 'taint', 'wet', 'air', 'mining', 'climate', 'stores', 'hearth', 'dig', 'sky']);
export const INCIDENT_SRCS = Object.freeze([...ARRIVAL_SRCS, ...SIM_SRCS, 'retired']);

/** Incident defs: data rows, then defs added by systems through BUS.incidents (C4), by id. */
export function incidentDef(id) {
  const d = def('incident', id);
  if (d) return d;
  for (const x of BUS.incidents) if (x.id === id) return x;
  return null;
}
export function incidentList() {
  const out = all('incident').slice();
  for (const x of BUS.incidents) if (!out.some((d) => d.id === x.id)) out.push(x);
  return out;
}

const LOGIC = new Map();
/** Register the code half of an incident. Later registration of an id replaces it. */
export function registerIncidentLogic(id, logic) { LOGIC.set(id, logic); }
export const logicOf = (id) => LOGIC.get(id) || W6_LOGIC[id] || null;
export function resetIncidentLogic() { LOGIC.clear(); }

/** Can this incident happen in this season index (0 Thaw .. 3 Deepcold)? */
export const inSeason = (d, season) => !d.seasons || d.seasons.includes(SEASON_LETTERS[season]);

/** Errors (strings) for one incident def (data or BUS); [] when valid. */
export function checkIncident(d) {
  const e = [];
  if (!d || typeof d.id !== 'string') return ['id'];
  if (!CATS.includes(d.cat)) e.push(`${d.id}.cat`);
  if (!INCIDENT_SRCS.includes(d.src)) e.push(`${d.id}.src`);
  if (d.warnH && (!Array.isArray(d.warnH) || d.warnH[0] > d.warnH[1])) e.push(`${d.id}.warnH`);
  if (d.pts && !(Number.isInteger(d.pts.min) && Number.isInteger(d.pts.mult))) e.push(`${d.id}.pts`);
  return e;
}
/** Errors for a queue entry. */
export function checkEntry(q) {
  const e = [];
  if (!Number.isInteger(q.id)) e.push('id');
  if (!incidentDef(q.inc)) e.push(`inc ${q.inc}`);
  if (!(q.warnTick <= q.arriveTick)) e.push('warnTick > arriveTick');
  if (!QUEUE_STAGES.includes(q.stage)) e.push(`stage ${q.stage}`);
  return e;
}

/** A hostile incident brings foes (it has a share of the threat budget, `pts`). */
export const isHostile = (d) => !!d && !!d.pts;
/** Edge words for letters and the chip ('deep': the breach comes up the tunnels). */
export const EDGE_WORDS = Object.freeze({ n: 'north', e: 'east', s: 'south', w: 'west', deep: 'deep' });

/** A fresh queue entry (storyteller.js schedules it). */
export const newEntry = (id, inc, warnTick, arriveTick, init = {}) => ({ id, inc, warnTick, arriveTick, stage: 'queued', plan: null, cast: {}, raid: null, ...init });

// ---- W6.5: the world's incidents (EMBERCROWN-WORLD.md 5 P3 row 20; F26) -------------------------------------------
// Fifteen incidents that come out of the hold's world: its biome and climate (s.realm.embark), the weather v2 record
// (fronts, 6.2), the air record (6.3), the opened caverns and dug levels, and the world's civs, sites, wars and news.
// W6_CAUSES[id](s) is the live cause: null, or [key, vars] for the letter's cause line (text inc_why_<id>[_<key>]).
// It is pure (no RNG draw: the storyteller asks it whenever it weighs the incident) and false in a realm-less hold, so
// such a hold's eligible lists, and so its draws and hashes, are exactly as before (the legacy-hash rule, 12.1).
// start() asks the cause again at arrival: a cause that lapsed since the morning draw ends the incident unseen.
// Each letter is the incident's text followed by its cause line. The logic is found through logicOf (above), so no
// install step is needed; a later registerIncidentLogic of the same id wins.

export const W6_INCIDENTS = Object.freeze(['ash_fall', 'valley_fog', 'cavern_mist', 'foul_air_pocket', 'mere_surge', 'aurora', 'heat_wave', 'hailstorm',
  'migration_herd', 'comet_omen', 'tremor_swarm', 'locust_year', 'minstrel_troupe', 'crown_tax', 'envoy_dispute']);
/** Tuning of the W6.5 incidents (H; G may move it to balance.js THREAT). */
export const W6_TUNING = Object.freeze({
  fogBiomes: ['fen', 'moor', 'shore', 'elderwood'], ashBiomes: ['ashlands'], faultBiomes: ['redscar', 'highcrag', 'ashlands'], dryBiomes: ['saltflat', 'redscar', 'ashlands'],
  herdKinds: ['tundra_elk', 'steppe_pony', 'deer', 'rock_goat', 'longhorn'], herdWild: 60, herdN: [8, 14],
  auroraMean: 2, dryRain: 110, faultMassif: 40, deepLevels: 3, tremorLevels: 2, cropsLocust: 12,
  ashH: [8, 18], fogH: [8, 14], heatH: [36, 72], surgeH: [12, 24], hailPct: 30, hailMax: 40, locustPct: 25, locustMax: 60,
  foul: 180, gas: 90, gasNoseCut: 50, reach: 10, newsDays: DAYS_PER_YEAR, tithePct: 10, unpaid: -5, quarrel: -3,
});
const K6 = W6_TUNING;
const SIDE = Object.freeze({ n: 'north', e: 'east', s: 'south', w: 'west' });
const FROM8 = Object.freeze(['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']);
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const inWorld = (s) => !!(s && s.realm && s.realm.embark && s.col);
const emb = (s) => s.realm.embark;
const landOf = (s) => { const b = REALM_BIOMES[BIOME_INDEX[emb(s).biome]]; return b ? b.name : 'these lands'; };
const living = (s) => s.col.filter((c) => !c.hp.dead);
const rollIn = (s, lo, hi) => lo + (nextU32(s, 'story') % (hi - lo + 1));
const b36 = (n) => (n >>> 0).toString(36);
const fronts = (s) => { const c = climateOf(s); return (c && Array.isArray(c.fronts) && c.fronts) || []; };
/** The plant row of a crop at voxel i, else null. */
const cropAt = (s, i) => { const p = s.L.plant[i]; if (!p) return null; const d = all('plant')[p - 1]; return d && d.kind === 'crop' ? d : null; };
function crops(s, max = Infinity) { const out = []; for (let i = 0; i < N && out.length < max; i++) if (cropAt(s, i)) out.push(i); return out; }
/** The deepest dug place: [voxel, levels below the surface] or null. A fortress (D > 1): the lowest level a colonist has
 *  stood on (the 'l<z>' legend rows), at least `min` levels down, and its first walkable voxel; one plane: deepestTile. */
export function deepVox(s, min) {
  if (D === 1) { const i = deepestTile(s); return i >= 0 ? [i, 0] : null; }
  for (let z = 0; z <= zS - min; z++) {
    if (!legendOf(s, 'l' + b36(z))) continue;
    const wc = s.rt.walkCost;
    for (let i = z * PLANE; i < (z + 1) * PLANE; i++) if (wc[i] !== 0) return [i, zS - z];
  }
  return null;
}
/** The nearest living site of the world within reach of the hold, or null. */
function nearSite(s, R) {
  let best = null;
  for (const x of realmSites(s, R)) {
    if (x.civ === null) continue;
    const d = Math.max(Math.abs(x.x - s.realm.rx), Math.abs(x.y - s.realm.ry));
    if (d <= K6.reach && (!best || d < best.d || (d === best.d && x.id < best.x.id))) best = { d, x };
  }
  return best ? best.x : null;
}
const civName = (R, id) => (R && R.tables.civs[id] ? civLabel(R.tables.civs[id]) : 'a far realm');
const NEWS = Object.freeze({ 'war.declared': 'war', 'civ.fell': 'fell', 'civ.crowned': 'crowned', 'beast.woke': 'beast', 'world.plague': 'plague' });
/** The latest big news of the world within K6.newsDays (s.realm.ev rows [day, type, a, b, ...]): words, or null. */
function worldNews(s, R) {
  const ev = Array.isArray(s.realm.ev) ? s.realm.ev : [], today = dayOf(s.tick);
  for (let k = ev.length - 1; k >= 0; k--) {
    const r = ev[k];
    if (!Array.isArray(r) || today - (r[0] | 0) > K6.newsDays || r[0] > today) continue;
    for (const key of Object.keys(NEWS)) {
      if (EVENT_INDEX[key] !== r[1]) continue;
      const a = civName(R, r[2]), b = civName(R, r[3]);
      return NEWS[key] === 'war' ? `${a} went to war with ${b}` : NEWS[key] === 'fell' ? `the fall of ${a}` : NEWS[key] === 'crowned' ? `a new ruler crowned in ${a}`
        : NEWS[key] === 'beast' ? 'a great beast has woken' : 'a sickness that walks the roads';
    }
  }
  return null;
}
/** The two civs of the first open war of the world, both still standing, or null. */
function liveWar(s, R) {
  for (const w of realmWars(s, R)) { const a = R.tables.civs[w.a], b = R.tables.civs[w.b]; if (a && b && a.fell === null && b.fell === null) return w; }
  return null;
}

/** The live cause of each W6.5 incident: (s) -> [key, vars] | null. Pure. */
export const W6_CAUSES = Object.freeze({
  ash_fall(s) {
    if (weatherKind(s) === 'ashfall') return null;
    if (K6.ashBiomes.includes(emb(s).biome)) return ['land', {}];
    return fronts(s).includes('ashfall') ? ['wind', { side: SIDE[emb(s).side] || 'west' }] : null;
  },
  valley_fog(s) {
    if (weatherKind(s) === 'fog') return null;
    return K6.fogBiomes.includes(emb(s).biome) || fronts(s).includes('fog') ? ['', { land: landOf(s) }] : null;
  },
  cavern_mist(s) { const c = D > 1 ? openedCaverns(s) : []; return c.length ? ['', { cavern: cavernName(c[0]) }] : null; },
  foul_air_pocket(s) { return airOf(s) && deepVox(s, K6.deepLevels) ? ['', {}] : null; },
  mere_surge(s) {
    const r = emb(s).river, side = r && typeof r.in === 'string' && r.in.length === 1 && 'nesw'.includes(r.in) ? r.in : null;
    return side && weatherV2(s) && !surgeOn(s) ? ['', { side: SIDE[side] }] : null;
  },
  aurora(s) { const c = climateOf(s), w = weatherV2(s); return c && (c.mean | 0) <= K6.auroraMean && weatherKind(s) === 'clear' && (!w || w.cloud < FR.sky[1][0]) ? ['', { land: landOf(s) }] : null; },
  heat_wave(s) { return weatherKind(s) !== 'heatwave' && seasonBase(s) >= FR.heatMin ? ['', { land: landOf(s) }] : null; },
  hailstorm(s) {
    const w = weatherV2(s), f = w && w.front;
    if (!f || f.k !== 'storm' || s.tick < f.arrive - FR.showH * TICKS_PER_HOUR || s.tick >= f.leave) return null;
    return crops(s, 1).length ? ['', { side: FROM8[(((f.from | 0) % 8) + 8) % 8] }] : null;
  },
  migration_herd(s) {
    if ((emb(s).wild | 0) < K6.herdWild) return null;
    const own = (BIOME_FAUNA[emb(s).biome] || {}).own || [], k = K6.herdKinds.find((x) => own.includes(x) && def('animal', x));
    return k ? ['', { kind: def('animal', k).name.toLowerCase(), animal: k, land: landOf(s), season: SEASON_NAMES[seasonOf(s.tick)] }] : null;
  },
  comet_omen(s) { const R = realmRecord(s), n = R ? worldNews(s, R) : null; return n ? ['', { news: n }] : null; },
  tremor_swarm(s) {
    const e = emb(s);
    if (!K6.faultBiomes.includes(e.biome) && (e.massifPct | 0) < K6.faultMassif) return null;
    return deepVox(s, K6.tremorLevels) ? ['', { land: landOf(s) }] : null;
  },
  locust_year(s) {
    const c = climateOf(s), dry = K6.dryBiomes.includes(emb(s).biome) || (!!c && (c.rain | 0) < K6.dryRain);
    return dry && crops(s, K6.cropsLocust).length >= K6.cropsLocust ? ['', { land: landOf(s) }] : null;
  },
  minstrel_troupe(s) { const R = realmRecord(s), x = R ? nearSite(s, R) : null; const row = x ? R.tables.sites[x.id] : null; return x ? ['', { place: (row && row.name) || civName(R, x.civ) }] : null; },
  crown_tax(s) { const R = realmRecord(s), L = R ? liegeCiv(s) : null; return Number.isInteger(L) && R.tables.civs[L] ? ['', { liege: civName(R, L), civ: L }] : null; },
  envoy_dispute(s) { const R = realmRecord(s), w = R ? liveWar(s, R) : null; return w ? ['', { a: civName(R, w.a), b: civName(R, w.b), ca: w.a, cb: w.b }] : null; },
});
/** The live cause of W6.5 incident `id` in this hold: { key, vars, line } or null (a realm-less hold: always null). */
export function w6Cause(s, id) {
  const f = W6_CAUSES[id];
  const c = f && inWorld(s) ? f(s) : null;
  if (!c) return null;
  const vars = c[1], line = cap(textOf(`inc_why_${id}${c[0] ? '_' + c[0] : ''}`, vars));
  return { key: c[0], vars, line };
}
function w6Letter(s, id, cause, text, kind) {
  sendLetter(s, kind, { inc: id, text: `${cap(text)} ${cause.line}`, data: { cause: [id, cause.key] } });
}
function thoughtAll(s, id, pick = null) { for (const c of living(s)) addThought(s, c, pick ? pick(c) : id); }

// the effects (cause c is live; RNG: the 'story' stream)
const W6_START = Object.freeze({
  ash_fall(s, c) { setWeather(s, 'ashfall', rollIn(s, K6.ashH[0], K6.ashH[1])); thoughtAll(s, 'ash_on_the_wind'); return textOf('inc_ash_fall'); },
  valley_fog(s, c) {
    setWeather(s, 'fog', rollIn(s, K6.fogH[0], K6.fogH[1]));
    thoughtAll(s, null, (col) => (traitFlag(col, 'mood.fogBorn') ? 'fog_comfort' : 'fog_bound'));
    return textOf('inc_valley_fog');
  },
  cavern_mist(s, c) { thoughtAll(s, 'cavern_mist'); return textOf('inc_cavern_mist', c.vars); },
  foul_air_pocket(s, c) {
    const a = airOf(s), v = deepVox(s, K6.deepLevels);
    const nose = living(s).find((col) => traitFlag(col, 'warn.gas')) || null;
    const cut = nose ? K6.gasNoseCut : 0, cell = cellOf(v[0]);
    if (gasRec(s)) {   // v0.10.2 AIR: real gas let into that stretch of tunnel
      addGas(s, v[0], 'foul', K6.foul * AIR3.pocket.per);
      addGas(s, v[0], 'firedamp', Math.floor((K6.gas * 150 * (100 - cut)) / 100));
    } else {
      a.foul[cell] = Math.min(255, a.foul[cell] + K6.foul);
      a.gas[cell] = Math.min(255, a.gas[cell] + Math.floor((K6.gas * (100 - cut)) / 100));
    }
    if (nose) addThought(s, nose, 'gas_smelled');
    const depth = v[1] > 0 ? `${v[1]} levels down` : 'deep in the tunnels';
    return textOf('inc_foul_air_pocket', { depth }) + (nose ? ' ' + textOf('inc_foul_air_nose', { name: nose.name }) : '');
  },
  mere_surge(s, c) { const w = weatherV2(s); w.surge = Math.max(w.surge | 0, s.tick + rollIn(s, K6.surgeH[0], K6.surgeH[1]) * TICKS_PER_HOUR); return textOf('inc_mere_surge'); },
  aurora(s, c) { thoughtAll(s, 'aurora_awe'); return textOf('inc_aurora'); },
  heat_wave(s, c) { setWeather(s, 'heatwave', rollIn(s, K6.heatH[0], K6.heatH[1])); return textOf('inc_heat_wave'); },
  hailstorm(s, c) {
    const list = crops(s), n = Math.min(K6.hailMax, Math.ceil((list.length * K6.hailPct) / 100)), off = list.length ? nextU32(s, 'story') % list.length : 0;
    for (let k = 0; k < n; k++) { const i = list[(off + k * 7) % list.length]; setPlant(s, i, s.L.plant[i], s.L.growth[i] >> 1); }
    thoughtAll(s, 'hail_on_the_fields');
    return textOf('inc_hailstorm');
  },
  migration_herd(s, c) {
    const side = ['n', 'e', 's', 'w'][nextU32(s, 'story') % 4], i = edgeTile(s, side);
    if (i === null || i < 0) return null;
    const n = rollIn(s, K6.herdN[0], K6.herdN[1]), x0 = i % W, y0 = ((i % PLANE) / W) | 0;
    for (let k = 0; k < n; k++) spawnAnimal(s, c.vars.animal, Math.min(W - 1, Math.max(0, x0 + (k % 4) - 1)), Math.min(H - 1, Math.max(0, y0 + ((k / 4) | 0) - 1)), D > 1 ? { z: (i / PLANE) | 0 } : {});
    thoughtAll(s, 'herd_passed');
    return textOf('inc_migration_herd', { kind: c.vars.kind, edge: SIDE[side] });
  },
  comet_omen(s, c) {
    const day = dayOf(s.tick);
    thoughtAll(s, null, (col) => (traitFlag(col, 'mood.devout') || ((col.id + day) % 3) === 0 ? 'comet_sign' : 'comet_dread'));
    return textOf('inc_comet_omen');
  },
  tremor_swarm(s, c) {
    const v = deepVox(s, K6.tremorLevels), z = (v[0] / PLANE) | 0, wc = s.rt.walkCost;
    tremor(s, v[0], 8);
    for (let k = 0; k < 2; k++) {
      const start = z * PLANE + (nextU32(s, 'story') % PLANE);
      for (let j = 0; j < PLANE; j++) { const i = z * PLANE + ((start - z * PLANE + j) % PLANE); if (wc[i] !== 0) { tremor(s, i, 6); break; } }
    }
    thoughtAll(s, 'tremors');
    return textOf('inc_tremor_swarm');
  },
  locust_year(s, c) {
    const list = crops(s), n = Math.min(K6.locustMax, Math.ceil((list.length * K6.locustPct) / 100)), off = nextU32(s, 'story') % list.length;
    for (let k = 0; k < n; k++) setPlant(s, list[(off + k * 3) % list.length], 0, 0);
    thoughtAll(s, 'locusts');
    return textOf('inc_locust_year');
  },
  minstrel_troupe(s, c) { thoughtAll(s, 'minstrels'); return textOf('inc_minstrel_troupe'); },
  crown_tax(s, c) {
    const coins = s.items.filter((it) => it && it.k === 'coins');
    let total = 0;
    for (const it of coins) total += it.n | 0;
    const want = total > 0 ? Math.max(1, Math.floor((total * K6.tithePct) / 100)) : 0;
    let took = 0;
    for (const it of coins) { if (took >= want) break; took += consume(s, it.id, Math.min(it.n | 0, want - took)); }
    if (!took) { addGoodwill(s, factionOfCiv(s, c.vars.civ), K6.unpaid); return textOf('inc_crown_tax_empty', c.vars); }
    thoughtAll(s, 'tithe_paid');
    return textOf('inc_crown_tax', { liege: c.vars.liege, coins: took });
  },
  envoy_dispute(s, c) {
    addGoodwill(s, factionOfCiv(s, c.vars.ca), K6.quarrel);
    addGoodwill(s, factionOfCiv(s, c.vars.cb), K6.quarrel);
    thoughtAll(s, 'envoys_quarrel');
    return textOf('inc_envoy_dispute', c.vars);
  },
});
const W6_KIND = Object.freeze({ boon: 'minor', visitor: 'minor', minor: 'minor', disaster: 'incident' });
/** The C12 logic of each W6.5 incident (found by logicOf). */
const W6_LOGIC = Object.freeze(Object.fromEntries(W6_INCIDENTS.map((id) => [id, Object.freeze({
  requires: (s) => !!w6Cause(s, id),
  start(s) {
    const c = w6Cause(s, id);
    if (!c) return null;
    const text = W6_START[id](s, c);
    if (text) w6Letter(s, id, c, text, W6_KIND[(incidentDef(id) || {}).cat] || 'incident');
    return null;
  },
})])));

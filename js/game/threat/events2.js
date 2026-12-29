// Stage 2 incidents without raiders (doc 9.1, 9.7, 9.8, 9.10): minor events, disasters, visitors and
// boons. Owner H. Each is the start() of its incident (C12 IncidentLogic), run at its arrival by the
// storyteller; a warned one already showed its Omen letter. Disasters that run for days keep a saved
// record in s.st.dis = [{ k, until, tiles?, next? }] (story record), advanced every game hour.
//   brawl           the rival pair (cast) trade blows: a light bruise each and "Insulted"
//   hollow_whisper  the unhappiest colonist (cast) dreams of the Hollow: a letter and "Uneasy"
//   fire            a flammable building (else a tree) in the hold catches (B's ignite)
//   blight_surge    the Grey Edge creeps in four days' worth at once (B's blightSurge; Ashfall)
//   crop_blight     one sown crop rots; every hour the rot takes one more crop next to a rotten one,
//                   for 3 days (at most 30 crops): harvest early
//   grey_cough      a colonist falls ill with the Grey Cough (F's infect; contagion is F's)
//   deep_tremor     the ground shakes under the deepest tunnel: weak tiles rumble and fall (B's tremor)
//   cold_snap       -15 C for 3-6 days (B's setWeather 'coldsnap'); drought: 4-8 days ('drought')
//   flood           open land within 2 tiles of river water becomes shallow water for 2 days (at most
//                   160 tiles; not under buildings); a quarter of the stacks there wash away; then the
//                   land comes back (only tiles still shallow)
//   vermin          a fifth of the food outside granaries, barrel racks and ice houses is spoiled
//   ember_gutter    retired (v0.6.2: there is no Hearth; the row stays for old saves and does nothing)
//   wanderer        a letter with the newcomer's card: Accept or Refuse (24 h, default Refuse)
//   migrants        2-4 newcomers (Hamlet): Accept all or Refuse; also the day after each tier-up (X 2.7)
//   refugees        2-5 wounded newcomers: accepting them brings a reaver warband in 1-2 days
//   herd_passing    6-12 deer come in at an edge (K's wild animals)
//   lost_cache      a crate of goods by an edge road; starfall: a lumenite-bright crater with gems
//   (Z3.1, D > 1)   cavern_pack: an opened cavern's pack up its deep passages (raids2 beast logic, raidplan entry);
//                   lamplost_thieves: thieves up the Mere passage (raids2 thief logic); lamplost_trade: the Lamplost
//                   leave 2 of their goods (glowcap spirit, fish, gems) at the hold centre. All three need their cavern opened.

import { headCount } from '../people/family.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR, dayOf, hourOf, yearOf, seasonOf } from '../core/time.js';
import { W, H, N, idx, TER, ROOF, PLANE, D, zS } from '../core/grid.js';
import { nextU32, hash32 } from '../core/rand.js';
import { colById } from '../core/state.js';
import { toPlain, fromPlain } from '../core/schema.js';
import { addThought } from '../people/mood.js';
import { damage, infect } from '../people/health.js';
import { generateColonist, spawnColonist, namedOnly } from '../people/colonists.js';
import { reachOf } from '../realm/finder.js';
import { ignite, canBurn, burning, burnName } from '../world/fire.js';
import { riverIn } from '../world/fluids.js';
import { isBurning } from '../world/fuel.js';
import { structDef, hasFlag } from '../world/defs.js';
import { airOf, foulAt, AIR } from '../world/air.js';
import { weatherKind, raining, fireWet, wetLevel, surgeOn, snowLevel, FR } from '../world/weather.js';
import { colTile } from '../work/reserve.js';
import { opinion, relation } from '../people/social.js';
import { legendOf } from '../colony/legends.js';
import { FIX } from '../core/schema.js';
import { blightSurge } from '../world/blight.js';
import { setWeather } from '../world/weather.js';
import { tremor } from '../world/support.js';
import { setTerrain, setPlant } from '../world/terrain.js';
import { spawn as spawnItem, consume, destroy, stackAt, storeBldAt } from '../work/items.js';
import { spawnHerd } from '../animals/spawn.js';
import { registerIncidentLogic, incidentDef, logicOf, deepVox, w6Cause, SIM_SRCS, SEASON_LETTERS } from './incidents.js';
import { sendLetter, textOf, onChoice } from './letters.js';
import { edgeTile, deepestTile } from './raidplan.js';
import { cavernOpened, openedCaverns, passagesOf } from './causes.js';
import { def, all, bal } from './defs.js';
import { aidNear, modVal } from '../people/effects.js';   // v0.11.2
import { cityMod, lawIs } from '../city/citymod.js';
import { onStoryHour, scheduleIncident } from './storyteller.js';
import { holdCentre } from '../colony/centre.js';
import { newcomersLine, settlerJoins } from '../colony/knowsources.js';   // v0.9.9 SRC

const roll = (s, lo, hi) => lo + (nextU32(s, 'story') % (hi - lo + 1));
const able = (c) => !c.hp.dead && !c.hp.down;
const hearthAt = (s) => holdCentre(s);   // v0.6.2: the hold centre (was the Hearth's middle)
const near = (s) => { const [x, y] = hearthAt(s); return [x, y + 3]; };
const disRec = (s) => s.st.dis || (s.st.dis = []);
/** A plain incident letter from the incident's text with vars. */
const note = (s, inc, vars = {}, kind = 'incident') => sendLetter(s, kind, { inc, text: textOf((incidentDef(inc) || {}).letter || '', vars) });
const L = (logic) => Object.freeze(logic);

// ---- Minor events ---------------------------------------------------------------------------------
const BRAWL = L({
  start(s, e) {
    const pair = e.cast && e.cast.pair;
    if (!pair) return null;
    const [a, b] = pair.map((id) => colById(s, id));
    if (!a || !b || !able(a) || !able(b)) return null;
    for (const c of [a, b]) { damage(s, c, 2 + (nextU32(s, 'combat') % 2), 'blunt', 3, null); addThought(s, c, 'insulted'); }
    note(s, 'brawl', { a: a.name, b: b.name }, 'minor');
    return null;
  },
});
const WHISPER = L({
  start(s, e) {
    const c = e.cast && e.cast.dreamer !== null && e.cast.dreamer !== undefined ? colById(s, e.cast.dreamer) : null;
    if (!c || !able(c)) return null;
    addThought(s, c, 'uneasy');
    note(s, 'hollow_whisper', { name: c.name }, 'minor');
    return null;
  },
});

// ---- Disasters ------------------------------------------------------------------------------------
// (2.9b) the fire starts where the hold is awake: never at a bed, nor within FIRE_SLEEP_R tiles of a
// colonist asleep. It had no warning and the sleepers never woke: on seed 3 a fire lit under a bunk at
// night burned 7 of 18 colonists in their beds (and 4 on seed 1), a loss no player could have answered.
const FIRE_SLEEP_R = 4;
const BEDS = new Set(['bed', 'cot', 'bunk', 'doublebed', 'bedroll']);
const asleepNear = (s, x, y) => s.col.some((c) => !c.hp.dead && c.job && (c.job.type === 'sleep' || c.job.type === 'bedrest')
  && Math.abs(((c.x / 32) | 0) - x) <= FIRE_SLEEP_R && Math.abs(((c.y / 32) | 0) - y) <= FIRE_SLEEP_R);
const FIRE = L({
  start(s) {
    const cands = [];
    for (const b of s.bld) if (b && b.st === 'done' && b.def !== 'hearth' && !BEDS.has(b.def) && !asleepNear(s, b.x, b.y)) { const i = b.y * W + b.x; if (canBurn(s, i)) cands.push(i); }
    if (!cands.length) { const [hx, hy] = hearthAt(s); for (let r = 4; r < 24 && !cands.length; r += 4) for (let y = hy - r; y <= hy + r; y++) for (let x = hx - r; x <= hx + r; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const i = y * W + x; if (canBurn(s, i)) cands.push(i); } }
    if (!cands.length) return null;
    const i = cands[nextU32(s, 'story') % cands.length], what = burnName(s, i);
    ignite(s, i);
    note(s, 'fire', { where: what ? `the ${what}` : 'in the hold' });
    return null;
  },
});
const SURGE = L({ start(s) { for (let k = 0; k < 4; k++) blightSurge(s); note(s, 'blight_surge', { edge: 'grey' }); return null; } });
const cropAt = (s, i) => { const p = s.L.plant[i]; if (!p) return false; const d = all('plant')[p - 1]; return !!d && d.kind === 'crop'; };
const CROP_BLIGHT = L({
  start(s) {
    const crops = [];
    for (let i = 0; i < N; i++) if (cropAt(s, i)) crops.push(i);
    if (!crops.length) return null;
    const i = crops[nextU32(s, 'story') % crops.length];
    setPlant(s, i, 0, 0);
    disRec(s).push({ k: 'crop_blight', until: s.tick + 3 * TICKS_PER_DAY, tiles: [i] });
    note(s, 'crop_blight');
    return null;
  },
});
function cropBlightHour(s, d) {
  if (d.tiles.length >= 30) return;
  for (const i of d.tiles) {
    for (const j of [i - 1, i + 1, i - W, i + W]) {
      if (j < 0 || j >= N || d.tiles.includes(j) || !cropAt(s, j)) continue;
      if (aidNear(s, 'scarecrow', j) && nextU32(s, 'story') % 100 < -modVal(structDef('scarecrow'), 'yield.loss')) continue;   // v0.11.2: a watched field
      setPlant(s, j, 0, 0); d.tiles.push(j); return;
    }
  }
}
const COUGH = L({
  start(s) {
    const list = s.col.filter(able);
    if (!list.length) return null;
    const c = list[nextU32(s, 'story') % list.length];
    if (infect(s, c, 'grey_cough')) note(s, 'grey_cough', { name: c.name });
    return null;
  },
});
const TREMOR = L({
  start(s) {
    const i = deepestTile(s);
    if (i < 0) return null;
    tremor(s, i, 8);
    return null;
  },
});
const COLD = L({ start(s) { setWeather(s, 'coldsnap', 24 * roll(s, 3, 6)); return null; } });
const DROUGHT = L({ start(s) { setWeather(s, 'drought', 24 * roll(s, 4, 8)); note(s, 'drought'); return null; } });
const isWater = (t) => t === TER.SHALLOW || t === TER.DEEP;
const FLOOD = L({
  requires: (s) => { for (let i = 0; i < N; i += 5) if (s.L.terrain[i] === TER.DEEP && s.L.roof[i] === ROOF.OPEN) return true; return false; },
  start(s) {
    const tiles = [];
    for (let i = 0; i < N && tiles.length < 160; i++) {
      const t = s.L.terrain[i];
      if (isWater(t) || t === TER.ROCK || t === TER.ICE || s.L.roof[i] !== ROOF.OPEN || s.rt.occ[i] >= 0) continue;
      const x = i % W, y = (i / W) | 0;
      let wet = false;
      for (let dy = -2; dy <= 2 && !wet; dy++) for (let dx = -2; dx <= 2 && !wet; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && s.L.terrain[yy * W + xx] === TER.DEEP) wet = true;
      }
      if (!wet) continue;
      const it = stackAt(s, i);
      if (it && nextU32(s, 'story') % 4 === 0) destroy(s, it.id);
      tiles.push([i, t]);
      setTerrain(s, i, TER.SHALLOW);
    }
    if (tiles.length) disRec(s).push({ k: 'flood', until: s.tick + 2 * TICKS_PER_DAY, tiles });
    return null;
  },
});
function floodEnd(s, d) { for (const [i, t] of d.tiles) if (s.L.terrain[i] === TER.SHALLOW && s.rt.occ[i] < 0) setTerrain(s, i, t); }
const SAFE_STORES = new Set(['granary', 'barrelrack', 'icehouse']);
const VERMIN = L({
  start(s) {
    let lost = 0;
    for (const it of s.items.slice()) {
      if (!it) continue;
      const d = def('item', it.k);
      if (!d || (d.cat !== 'rawfood' && d.cat !== 'meals')) continue;
      const sb = storeBldAt(s, idx(it.x, it.y, it.z | 0));
      if (sb && SAFE_STORES.has(sb.def)) continue;
      const n = Math.ceil(it.n / 5);
      lost += consume(s, it.id, n);
    }
    if (lost) note(s, 'vermin');
    return null;
  },
});
const GUTTER = L({ start() { return null; } });   // retired (v0.6.2: no Hearth to gutter)

// ---- Visitors and boons ---------------------------------------------------------------------------
const cardOf = (c) => ({ id: c.id, name: c.name, anc: c.anc, age: c.age, traits: c.traits.slice(), bs: c.bs });
/**
 * v0.7.1 (BALANCE): the by-name peoples (PEOPLES3: Quillet, Ostrel, Rillkin, Lithen, Corvane) a newcomer may be of:
 * { near, far, pct } where near are those with a living civ within reach of the hold (realm/finder.js reachOf) and
 * far those with a living civ anywhere in the world, each sorted; none without a linked world record. Before, wanderers,
 * migrants and refugees were always of the ten older peoples, so the new peoples never joined a hold: in the Quick
 * start valleys of the balance runs no new people's civ was within 12 days. A newcomer is of a near people at
 * KIN_JOIN_PCT.near %, else (none near) of a far one at KIN_JOIN_PCT.far % (word travels the roads).
 */
export const KIN_JOIN_PCT = Object.freeze({ near: 25, far: 10 });
export function nearNamedPeoples(s) {
  const R = s.rt && s.rt.realm, at = s.realm, none = { near: [], far: [], pct: 0 };
  if (!R || !R.tables || !Array.isArray(R.tables.civs) || !at || !Number.isInteger(at.rx)) return none;
  const ok = (c) => !!c && (c.fell === null || c.fell === undefined) && namedOnly(c.people) && !!def('ancestry', c.people);
  const near = new Set(), far = new Set();
  for (const r of reachOf(R, at.rx, at.ry).civs) if (ok(r.civ)) near.add(r.civ.people);
  for (const c of R.tables.civs) if (ok(c)) far.add(c.people);
  return near.size ? { near: [...near].sort(), far: [...far].sort(), pct: KIN_JOIN_PCT.near } : { near: [], far: [...far].sort(), pct: far.size ? KIN_JOIN_PCT.far : 0 };
}
/** Who calls newcomers: K's by-name peoples, or in a Charter Town (v0.11.2: kin call kin) half of them the peoples already here. */
export function callOf(s, K, k) {
  const h = hash32(s.seed >>> 0, 'kinjoin', s.tick, k) >>> 0, kin = K.near.length ? K.near : K.far;
  if (cityMod(s, 'kinMigrants') > 0 && (h >>> 20) % 2 === 0) { const c = s.col[(h >>> 4) % s.col.length]; if (c && !c.hp.dead && def('ancestry', c.anc)) return { anc: c.anc }; }
  if (lawIs(s, 'gates', 'kin_first') && (h >>> 20) % 2 === 0) { const a = s.colony.polity.found; if (def('ancestry', a)) return { anc: a }; }   // Kin first: half of them are the founders' own
  // a by-name people at K.pct % (a hash of the seed and tick: no stream draw); a hold with none keeps every draw
  return K.pct && h % 100 < K.pct ? { anc: kin[(h >>> 8) % kin.length] } : {};
}
/** Refugees in a Havenhold (v0.11.2) come with their trades: each is at least level 8 at their best skill. */
export function tradesOf(s, c) {
  if (cityMod(s, 'refugeeSkills') <= 0) return c;
  let b = 0;
  for (let k = 1; k < c.sk.length; k++) if (c.sk[k][0] > c.sk[b][0]) b = k;
  if (c.sk[b][0] < 8) c.sk[b][0] = 8;
  return c;
}
function newcomers(s, n, hurt = false) {
  const out = [], K = nearNamedPeoples(s);
  for (let k = 0; k < n; k++) { const c = generateColonist(s, { ...callOf(s, K, k), not: out.map((o) => o.name) }); out.push(hurt ? tradesOf(s, c) : c); }
  return out.map((c) => ({ card: cardOf(c), plain: toPlain('col', c), hurt }));
}
function ask(s, inc, k, people, vars, extra = {}) {
  const know = newcomersLine(s, people);   // v0.9.9 SRC: what each brings 
  sendLetter(s, 'choice', { inc, text: textOf(incidentDef(inc).letter, vars) + know, choices: ['Accept', 'Refuse'], deflt: 1, data: { k, people, ...extra } });
}
const WANDERER = L({ start(s) { const p = newcomers(s, 1); ask(s, 'wanderer', 'join', p, { name: p[0].card.name }); return null; } });
const MIGRANTS = L({ start(s) { const p = newcomers(s, roll(s, 2, 4)); ask(s, 'migrants', 'join', p, { n: p.length }); return null; } });
const REFUGEES = L({ start(s) { const p = newcomers(s, roll(s, 2, 5), true); ask(s, 'refugees', 'join', p, { n: p.length }, { pursued: true }); return null; } });
onChoice('join', (s, l, choice) => {
  if (choice !== 0) return;
  const [x, y] = near(s);
  for (const p of l.data.people) {
    const c = fromPlain('col', p.plain);
    spawnColonist(s, c, x, y);
    addThought(s, c, 'new_arrival');
    settlerJoins(s, c, p.know);   // v0.9.9 SRC
    if (p.hurt) damage(s, c, 1, 'cut', 8, null);
  }
  if (l.data.pursued && incidentDef('reaver_raid')) {
    let at = s.tick + roll(s, 24, 48) * TICKS_PER_HOUR;
    // the pursuers keep the storyteller's 2-day gap to every other major (9.1; X 2.7: they came
    // 0.9 days after a horde)
    const gap = 2 * TICKS_PER_DAY, majors = s.st.queue.filter((e) => (incidentDef(e.inc) || {}).cat === 'major').map((e) => e.arriveTick);
    if (s.st.lastMajorArrive !== undefined) majors.push(s.st.lastMajorArrive);
    for (const r of s.raids) if ((incidentDef(r.inc) || {}).cat === 'major' && r.stage !== 'ended' && r.arriveTick !== undefined) majors.push(r.arriveTick);
    for (let k = 0; k < 20 && majors.some((t) => Math.abs(t - at) < gap); k++) at += TICKS_PER_DAY / 2;
    scheduleIncident(s, 'reaver_raid', at - 12 * TICKS_PER_HOUR, at, { side: 'n' });
    if (s.st.lastMajorArrive === undefined || at > s.st.lastMajorArrive) s.st.lastMajorArrive = at;
  }
});
const HERD = L({
  start(s) {
    if (!def('animal', 'deer')) return null;
    const i = edgeTile(s, ['n', 'e', 's', 'w'][nextU32(s, 'story') % 4]);
    if (i === null) return null;
    const n = roll(s, 6, 12);
    spawnHerd(s, 'deer', n, i);
    note(s, 'herd_passing', {}, 'minor');
    return null;
  },
});
const CACHE_GOODS = Object.freeze([['coins', null, 20, 60], ['bandage', null, 3, 6], ['ration', null, 8, 16], ['ingot', 'iron', 4, 10], ['cloth', 'linen', 10, 20]]);
// (Z3.1 fix) at D > 1 the goods land on the hold centre's level, not level 0
const hearthZ = (s) => holdCentre(s)[2];
function dropNear(s, k, m, n) { if (!def('item', k)) return; const [x, y] = near(s); spawnItem(s, k, m, 0, n, x + (nextU32(s, 'story') % 5) - 2, y + 2, D > 1 ? { z: hearthZ(s) } : {}); }
const CACHE = L({
  start(s) {
    for (let k = 0; k < 2; k++) { const g = CACHE_GOODS[nextU32(s, 'story') % CACHE_GOODS.length]; dropNear(s, g[0], g[1], roll(s, g[2], g[3])); }
    note(s, 'lost_cache', { edge: 'south' }, 'minor');
    return null;
  },
});
const STARFALL = L({ start(s) { dropNear(s, 'gem', null, roll(s, 3, 6)); note(s, 'starfall'); return null; } });

/** Hourly (8.4, 9.8 "migrant group on tier-up"): the day after the hold reaches a new tier (Hamlet and
 * up), a migrant group asks to join. st.cooldowns['tier:migrants'] remembers the last tier served. */
function tierMigrants(s) {
  if (simLive(s)) return;   // C1.5: under the arrivals rules migrants come only as waves (arrivals.js)
  const tier = s.colony.tier | 0, cd = s.st.cooldowns, key = 'tier:migrants';
  if (tier < 1 || (cd[key] | 0) >= tier || !incidentDef('migrants')) return;
  cd[key] = tier;
  const living = headCount(s);   // Z2 (3.13): children count as half a head
  if (living >= (bal('caps').colonistsSoft || 30)) return;
  const at = (Math.floor(s.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + 10 * TICKS_PER_HOUR;
  scheduleIncident(s, 'migrants', at, at);
}

/** Hourly: disasters that run for days. */
function disHour(s) {
  tierMigrants(s);
  const rec = s.st.dis;
  if (!rec || !rec.length) return;
  for (const d of rec.slice()) {
    if (s.tick >= d.until) { if (d.k === 'flood') floodEnd(s, d); rec.splice(rec.indexOf(d), 1); continue; }
    if (d.k === 'crop_blight') cropBlightHour(s, d);
  }
}

// ---- the deep (Z3.1) ------------------------------------------------------------------------------------------
/** A deep incident's logic: the requirement (D > 1, its cavern opened, a passage to come up) and the raid logic of
 *  `base` (looked up when it runs, so the install order does not matter). */
function deepLogic(base, requires) {
  const b = () => logicOf(base) || {};
  return L({
    requires,
    start: (s, e) => (b().start ? b().start(s, e) : null),
    tick: (s, r) => { if (b().tick) b().tick(s, r); },
    end: (s, r, res) => { if (b().end) b().end(s, r, res); },
  });
}
// (no RNG draw: eligibility is asked every hour)
const hasPassage = (s, cav) => passagesOf(s, cav).some((v) => s.rt.walkCost[v] !== 0);
const PACK = deepLogic('manhunters', (s) => D > 1 && openedCaverns(s).some((cav) => hasPassage(s, cav)));
const LAMP_THIEVES = deepLogic('thieves', (s) => D > 1 && cavernOpened(s, 'mere') && hasPassage(s, 'mere'));
const LAMP_GOODS = Object.freeze([['glowspirit', 'glowcap spirit', 4, 8], ['fish', 'blindfish', 10, 20], ['gem', 'pale gems', 1, 3]]);
const LAMP_TRADE = L({
  requires: (s) => D > 1 && cavernOpened(s, 'mere'),
  start(s) {
    const got = [];
    for (let k = 0; k < 2; k++) {
      const g = LAMP_GOODS[nextU32(s, 'story') % LAMP_GOODS.length];
      if (!def('item', g[0])) continue;
      dropNear(s, g[0], null, roll(s, g[2], g[3]));
      if (!got.includes(g[1])) got.push(g[1]);
    }
    note(s, 'lamplost_trade', { goods: got.join(' and ') || 'nothing' }, 'minor');
    return null;
  },
});

export function installEvents2() {
  const L2 = { brawl: BRAWL, hollow_whisper: WHISPER, fire: FIRE, blight_surge: SURGE, crop_blight: CROP_BLIGHT, grey_cough: COUGH, deep_tremor: TREMOR,
    cold_snap: COLD, drought: DROUGHT, flood: FLOOD, vermin: VERMIN, ember_gutter: GUTTER, wanderer: WANDERER, migrants: MIGRANTS, refugees: REFUGEES,
    herd_passing: HERD, lost_cache: CACHE, starfall: STARFALL, cavern_pack: PACK, lamplost_thieves: LAMP_THIEVES, lamplost_trade: LAMP_TRADE };
  for (const id of Object.keys(L2)) registerIncidentLogic(id, L2[id]);
  onStoryHour(disHour);
  onStoryHour(simHour);
}


// ---- C1.5: disasters and boons from the sim (EMBERCROWN-CITY.md 1.5, H4) --------------------------------------------
// Under the arrivals rules (s.st.v >= 2) no dice pick a disaster: each incident whose data `src` is a sim source (SIM_SRCS)
// fires only when its condition in the hold's own simulation holds, checked once a day at SIM.hour, in SIM_ORDER, at most
// once per its row's cooldownD (st.cooldowns['inc:<id>'], as the storyteller kept it). when(s) is pure (no RNG draw) and
// returns the target (a voxel, a colonist id, a pair) or null; fire(s, target) is the effect and its letter, with no omen
// and no warning lead (owner decision: nothing foretells a threat). Below st.v 2 nothing here runs (the legacy-hash rule).
// The saved record s.st.sim = { foul: { colId: hours in foul air }, deep: the deepest level dug when last looked } is made
// on the first st.v 2 hour. Sources of the other incidents (ladder, deep, wild, waves, ...) are the arrivals planner's.
export const SIM = Object.freeze({
  hour: 7,            // the daily check (a game hour)
  flameHeat: 60,      // a structure this hot (data `heat`), lit, is an open flame
  held: Object.freeze(['hearth', 'brazier', 'hearthniche', 'hearthfire', 'stove']),   // but a fire in a bowl, a ring or a grate is not: these are made to warm the rooms people live in
  firePct: 35,        // v0.9.8: a day that could start a fire from an open flame does so only this often (a hash of seed and day)
  rivalOp: -20,       // a brawl: a colonist in a mood break and someone they think this little of
  whisperMood: 20,    // the Hollow's whisper: tainted land and someone this unhappy (mood 0..100)
  surgeTaint: 100,    // the Grey Edge surges in the wet only where the region's taint is this high
  wet: 128,           // weather v2 wetness counted as wet weather (FR.fireWet); a v1 hold: rain or snow
  foulH: 24,          // the grey cough: a colonist breathed foul air (AIR.levels.bad) this many hours in a row
  tremorZ: 2,         // a deep tremor: dug to within this many levels of the ember layer (z 0)
  verminN: 60,        // vermin: this much food lies outside granaries, barrel racks and ice houses
  cacheLevels: 3,     // a lost cache: a new deepest level, at least this many levels down, turns one up
  starYears: 4,       // starfall: one year in this many is a star year (hash32 of the seed and the year)
  quietDays: 2,       // v0.9.9: no disaster from the sim on a new hold's first days (rats, locusts and a river surge all came on day 1 at 07:00)
});
export const simLive = (s) => !!s && !!s.st && (s.st.v | 0) >= 2;
function simRec(s) {
  if (!s.st.sim) s.st.sim = { foul: {}, deep: deepestZ(s) };
  return s.st.sim;
}
const wetNow = (s) => wetLevel(s) >= SIM.wet || raining(s) || weatherKind(s) === 'storm';
const taintOf = (s) => (s.realm && s.realm.embark ? s.realm.embark.taint | 0 : 1);   // a realm-less hold has its Grey Edge
const byId = (s) => s.col.filter(able).sort((a, b) => a.id - b.id);
/** The deepest level a colonist has stood on (z; zS when none below the surface; one plane: 0). */
function deepestZ(s) {
  if (D === 1) return 0;
  for (let z = 0; z < zS; z++) if (legendOf(s, 'l' + z.toString(36))) return z;
  return zS;
}
/** The first tile next to a lit open flame where fuel lies (a flammable stack, floor or building; not a growing plant). */
function flameSpot(s) {
  if (fireWet(s) || raining(s)) return null;
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    const d = structDef(b.def);
    if (!d || (d.heat | 0) < SIM.flameHeat || SIM.held.includes(b.def) || hasFlag(d, 'noflame') || !isBurning(s, b)) continue;
    const [w, h] = d.size || [1, 1], base = D > 1 ? (b.z | 0) * PLANE : 0;
    for (let y = b.y - 1; y <= b.y + h; y++) for (let x = b.x - 1; x <= b.x + w; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || (x >= b.x && x < b.x + w && y >= b.y && y < b.y + h)) continue;
      const i = base + y * W + x;
      if (!s.L.plant[i] && canBurn(s, i) && !burning(s, i)) return i;
    }
  }
  return null;
}
/** 'the wood beside the campfire. ...': what flameSpot's tile holds and the open flame next to it. */
function flameWhere(s, i) {
  const what = burnName(s, i), x = i % W, y = ((i % PLANE) / W) | 0, z = (i / PLANE) | 0;
  const src = s.bld.find((b) => {
    const d = b && b.st === 'done' ? structDef(b.def) : null;
    if (!d || (d.heat | 0) < SIM.flameHeat || (D > 1 && (b.z | 0) !== z) || hasFlag(d, 'noflame') || !isBurning(s, b)) return false;
    const [w, h] = d.size || [1, 1];
    return x >= b.x - 1 && x <= b.x + w && y >= b.y - 1 && y <= b.y + h;
  });
  if (!what) return 'in the hold';
  const n = src ? structDef(src.def).name : '';
  return src ? `the ${what} beside the ${n.charAt(0).toLowerCase() + n.slice(1)}. Keep what burns a tile away from open flames` : `the ${what}`;
}
/** A crop with crops on all four sides (a dense field), first in voxel order, or null. */
function denseCrop(s) {
  for (let i = 0; i < N; i++) {
    if (!cropAt(s, i)) continue;
    const x = i % W, y = ((i % PLANE) / W) | 0;
    if (x > 0 && x < W - 1 && y > 0 && y < H - 1 && cropAt(s, i - 1) && cropAt(s, i + 1) && cropAt(s, i - W) && cropAt(s, i + W)) return i;
  }
  return null;
}
/** Did the mere_surge letter go out within the last 2 days (its cooldown row keeps the day)? */
const toldSurge = (s) => { const u = s.st.cooldowns['inc:mere_surge']; return u !== undefined && dayOf(s.tick) - (u - (incidentDef('mere_surge').cooldownD | 0)) <= 2; };
function openFood(s) {
  let n = 0;
  for (const it of s.items) {
    if (!it) continue;
    const d = def('item', it.k);
    if (!d || (d.cat !== 'rawfood' && d.cat !== 'meals')) continue;
    const sb = storeBldAt(s, idx(it.x, it.y, it.z | 0));
    if (!sb || !SAFE_STORES.has(sb.def)) n += it.n | 0;
  }
  return n;
}
/** The W6.5 incidents with a sim source (their causes are already pure functions of the hold); the rest are arrivals'. */
const SIM_W6 = Object.freeze(['ash_fall', 'valley_fog', 'foul_air_pocket', 'mere_surge', 'aurora', 'heat_wave', 'hailstorm', 'comet_omen', 'tremor_swarm', 'locust_year']);
/** Did anyone cut rock today or yesterday (the ledger's days, read only)? A pick opens a pocket of foul air. */
const dugLately = (s) => { const l = s.colony.ledger; return !!l && ((l.day && l.day.mined) | 0) + ((l.prev && l.prev.mined) | 0) > 0; };
const w6Rule = (id) => ({ when: (s) => (w6Cause(s, id) ? 1 : null), fire: (s) => { logicOf(id).start(s, {}); } });
/** The sim rules, in check order. */
export const SIM_RULES = Object.freeze({
  fire: { when: flameSpot, fire(s, i) { const where = flameWhere(s, i); ignite(s, i); note(s, 'fire', { where }); } },
  brawl: {
    when(s) {
      const l = byId(s);
      for (const c of l) {
        if (!c.breakState || s.tick >= c.breakState.until) continue;
        let best = null, bv = SIM.rivalOp + 1;
        for (const o of l) { if (o === c || !relation(s, c.id, o.id)) continue; const op = opinion(s, c.id, o.id); if (op < bv) { bv = op; best = o; } }
        if (best) return [c.id, best.id];
      }
      return null;
    },
    fire(s, pair) { BRAWL.start(s, { cast: { pair } }); },
  },
  hollow_whisper: {
    when(s) {
      if (taintOf(s) <= 0) return null;
      let best = null;
      for (const c of byId(s)) if (c.mood < SIM.whisperMood * FIX && (!best || c.mood < best.mood)) best = c;
      return best ? best.id : null;
    },
    fire(s, id) { WHISPER.start(s, { cast: { dreamer: id } }); },
  },
  blight_surge: { when: (s) => (taintOf(s) >= SIM.surgeTaint && wetNow(s) ? 1 : null), fire(s) { SURGE.start(s); } },
  crop_blight: {
    when: (s) => (wetNow(s) ? denseCrop(s) : null),
    fire(s, i) { setPlant(s, i, 0, 0); disRec(s).push({ k: 'crop_blight', until: s.tick + 3 * TICKS_PER_DAY, tiles: [i] }); note(s, 'crop_blight'); },
  },
  grey_cough: {
    when(s) { const f = simRec(s).foul; for (const c of byId(s)) if ((f[c.id] | 0) >= SIM.foulH) return c.id; return null; },
    fire(s, id) { const c = colById(s, id); simRec(s).foul[id] = 0; if (c && infect(s, c, 'grey_cough')) note(s, 'grey_cough', { name: c.name }); },
  },
  deep_tremor: {
    when: (s) => { const v = D > 1 ? deepVox(s, zS - SIM.tremorZ) : null; return v ? v[0] : null; },
    fire(s, i) { tremor(s, i, 8); note(s, 'deep_tremor', { hours: 2 }); },
  },
  cold_snap: { when: (s) => (weatherKind(s) === 'coldsnap' ? 1 : null), fire(s) { note(s, 'cold_snap'); } },
  drought: { when: (s) => (weatherKind(s) === 'drought' ? 1 : null), fire(s) { note(s, 'drought'); } },
  flood: {
    // at D > 1 the water itself rises (fluids.js surgeStep), and only where a river comes in; a surge mere_surge told of is told once
    when: (s) => ((D > 1 ? surgeOn(s) && riverIn(s) && !toldSurge(s) : surgeOn(s) || (seasonOf(s.tick) === 0 && snowLevel(s) >= FR.surgeSnow)) && FLOOD.requires(s) ? 1 : null),
    fire(s) { if (D === 1) FLOOD.start(s); sendLetter(s, 'incident', { inc: 'flood', text: textOf('inc_flood_now') }); },
  },
  vermin: { when: (s) => (openFood(s) >= SIM.verminN ? 1 : null), fire(s) { VERMIN.start(s); } },
  lost_cache: {
    when(s) { if (D === 1) return null; const z = deepestZ(s), r = simRec(s); return z < r.deep && zS - z >= SIM.cacheLevels ? z : null; },
    fire(s, z) { simRec(s).deep = z; CACHE.start(s); },
  },
  starfall: {
    when(s) {
      const h = hash32('starfall', s.seed >>> 0, yearOf(s.tick));
      return h % SIM.starYears === 0 && dayOf(s.tick) % DAYS_PER_YEAR === (h >>> 8) % DAYS_PER_YEAR ? 1 : null;
    },
    fire(s) { STARFALL.start(s); },
  },
  ...Object.fromEntries(SIM_W6.map((id) => [id, w6Rule(id)])),
  // v0.12.3: the letter blames the rain, so there must be some, in the seasons of the row (every hold by a river flooded on
  // day 3 and again every 15 days, dry weather or not)
  mere_surge: { ...w6Rule('mere_surge'), when: (s) => (wetNow(s) && incidentDef('mere_surge').seasons.includes(SEASON_LETTERS[seasonOf(s.tick)]) && w6Cause(s, 'mere_surge') ? 1 : null) },
  foul_air_pocket: { ...w6Rule('foul_air_pocket'), when: (s) => (dugLately(s) && w6Cause(s, 'foul_air_pocket') ? 1 : null) },
});
export const SIM_ORDER = Object.freeze(Object.keys(SIM_RULES));
/** v0.9.8: may an open flame start a fire on this day? (SIM.firePct % of days, a hash of the seed and the day) */
export const sparkDay = (s, day) => hash32(typeof s.seed === 'number' ? s.seed >>> 0 : String(s.seed), day, 0x5f1e) % 100 < SIM.firePct;
/** The daily check (st.v >= 2): fires every sim incident whose condition holds and whose cooldown is over, but one disaster
 *  a day at most (rats, a flood and locusts all came at 07:00 on day 3 of every hold): the next waits for the next day.
 *  Returns their ids. */
export function simDay(s) {
  const day = dayOf(s.tick), cd = s.st.cooldowns, out = [];
  let struck = false;
  simRec(s);
  for (const id of SIM_ORDER) {
    const d = incidentDef(id);
    if (!d || !SIM_SRCS.includes(d.src)) continue;
    const until = cd[`inc:${id}`];
    if (until !== undefined && day < until) continue;
    const bad = d.cat === 'disaster';
    if (bad && (struck || day < SIM.quietDays)) continue;   // v0.9.9: a quiet start
    // v0.9.8 (fewer fires): a stray spark from an open flame catches on SIM.firePct % of the days it could, not every one
    if (id === 'fire' && !sparkDay(s, day)) continue;
    const t = SIM_RULES[id].when(s);
    if (t === null || t === undefined) continue;
    cd[`inc:${id}`] = day + (d.cooldownD | 0);
    SIM_RULES[id].fire(s, t);
    if (bad) struck = true;
    out.push(id);
  }
  return out;
}
/** Hourly (a story hook): the foul-air count of each colonist, then the daily check at SIM.hour. Nothing below st.v 2. */
export function simHour(s) {
  if (!simLive(s)) return;
  const r = simRec(s);
  if (airOf(s)) {
    const f = {};
    for (const c of s.col) if (!c.hp.dead && foulAt(s, colTile(c)) > AIR.levels.bad) f[c.id] = (r.foul[c.id] | 0) + 1;
    r.foul = f;
  } else if (Object.keys(r.foul).length) r.foul = {};
  if (hourOf(s.tick) === SIM.hour) simDay(s);
}

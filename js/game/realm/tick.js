// The season tick: the world lives on after embark (EMBERCROWN-WORLD.md 2.8, G5, G6; owner L, step W3.8).
//
// At the first tick of each season (s.tick a multiple of DAYS_PER_SEASON days, never tick 0) realmTickSystem
// advances s.realm.year (embarkYear + the hold's game years) and, in a hold whose record is loaded (realmRec:
// s.rt.realm, wid-checked), runs one step of the world:
//   - war and peace for every pair of living civs in contact that has a civ within TICK.near regions of the hold;
//     the other pairs take one coarse (yearly) step at the first season of each year;
//   - at most one battle per war per season; a lost site is taken or razed (s.realm.sites delta rows
//     [site, owner (-1 razed), size, year], one row per site, updated in place); a civ left with no living site
//     falls and its wars end (s.realm.wars delta rows [a, b, began, ended], ended null while it runs);
//   - deaths of figures by age (s.realm.dead: a bitset of u32 words, bit id & 31 of word id >> 5);
//   - news: a change within TICK.news travel days of the hold becomes a rumour row in s.realm.ev, which a caravan
//     or a visitor delivers (colony/news.js);
//   - the hold's own deeds (named artifacts, raids repelled, great beasts slain: the Dawn Ledger's lifetime counters)
//     become world rows in s.realm.ev and move the standing of civs within reach by their ethics; the hold's renown
//     (s.colony.renown.known) raises its standing with them a little each season.
//
// s.realm.ev rows: [day, type, a, b, site, arg, flags]: `type` >= 0 is an EVENT_TYPES row (data/realm/events.js,
// the same slots as the record's events); type < 0 is one of HOLD_EV. `day` is the hold's game day of the season
// tick (the world year is embarkYear + yearOf(day)). flags: EV_FLAG. The rows are capped at TICK.evCap, and the
// four delta arrays at REALM_DELTA_CAP bytes: the oldest rows fold into one 'years pass' summary row.
//
// Determinism (G5): every draw is hash32(worldSeed, year, season, k, ...) (core/rand.js), never s.rng; civs, pairs,
// sites and figures run in id order; integer arithmetic only (tools/check-mapgen.mjs lints this file). The tick is
// a pure function of the record, s.realm, the ledger counters and the renown record, so a hold saved at any tick
// continues identically after a reload. It never creates a threat (G6, 2.9): it writes only s.realm and goodwill;
// the causes (threat/causes.js) read the wars and the storyteller still paces every raid.
// A realm-less hold returns at once, so its state and hash never move (the legacy-hash rule of 12.1).
import { hash32 } from '../core/rand.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON, SEASONS, dayOf, yearOf } from '../core/time.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { REALM_DELTA_CAP } from '../core/schema.js';
import { HISTORY_GEN, HISTORY_PEOPLES, CIVKINDS } from '../../data/realm/civkinds.js';
import { ETHIC_AXES } from '../../data/realm/ethics.js';
import { EVENT_INDEX as E, NONE, DEATH } from '../../data/realm/events.js';
import { realmRec, sitesNow, relStatic, factionOfCiv, addGoodwill, goodwill } from '../colony/factions.js';
import { travelField } from '../colony/caravans.js';
import { bandOf } from './biomes.js';
import { activityPct } from '../../data/realm/params.js';
import { warSeason, installWar } from '../colony/war.js';
import { pactsOn } from '../colony/pacts.js';
import { vassalsSeason } from '../colony/vassals.js';

export const SEASON_TICKS = DAYS_PER_SEASON * TICKS_PER_DAY;
const G = HISTORY_GEN;

/** The tick's numbers (G may move them to js/data/realm/). Chances are permille per step. */
export const TICK = Object.freeze({
  near: 16,          // Chebyshev regions: a pair with a civ this close to the hold steps every season
  news: 12,          // travel days: a change this close to the hold is a rumour
  amity: 20,         // rel terms the static rel lacks (years of contact): added before the war test
  battle: 350,       // a war's battle chance a season (a coarse yearly step: `battleYear`)
  battleYear: 800,
  end: 75,           // a war's end chance a season once it is `G.war.lenMin` years old (yearly step: `endYear`)
  endYear: 300,
  evCap: 400,        // s.realm.ev rows before the oldest fold into the summary row
  byteHead: 512,     // bytes kept free under REALM_DELTA_CAP
  warKeep: 10,       // an ended delta war is kept this many years before it may be pruned for room
  renown: { perKnown: 1, max: 3, ceiling: 50 },
  deedMax: 3,        // deed rows of one kind a season
  deedPer: 2, deedCap: 4,   // goodwill per ethic point a deed moves, capped per deed
  /**
   * Realm tick rules v2 (EMBERCROWN-CITY.md 2.2, H8; s.realm.tv 2). battle / battleYear: a war's battle chance a
   * season (near) / a coarse yearly step; warDiv / warDivYear: the yearly war chance is divided by these (near: a
   * season; coarse: the yearly step); outcome: a lost battle's taken / razed / tribute weights (tribute ends the war:
   * the loser pays; the vassal pact row is C6.8's); one war takes or razes at most one site (then it ends); a civ
   * holding sharePct % of the living sites takes no more (that battle ends in tribute); rebel: permille a season that
   * a site taken since embark, whose people differ from its taker's, frees itself back to its record civ (10 % a
   * year). World activity (params.js ACTIVITY) scales the war start and battle chances.
   */
  v2: Object.freeze({ battle: 200, battleYear: 460, warDiv: 8, warDivYear: 2, outcome: Object.freeze({ taken: 15, razed: 20, tribute: 65 }), sharePct: 20, rebel: 25 }),
  /**
   * NPC vassalage (EMBERCROWN-CITY.md 2.2, 7.1; step C6.4): with s.realm.vas (rows [vassal, liege, year], created only
   * where pacts are live, colony/pacts.js pactsOn) a tv 2 lost battle's tribute outcome makes the loser the winner's
   * vassal; a vassal and its liege never go to war; a vassal frees itself at `free` permille a season (about 6 % a
   * year) and its row ends when either civ falls. At most `cap` rows. Without s.realm.vas nothing here runs.
   */
  vas: Object.freeze({ free: 15, cap: 64 }),
});
/** The realm tick rules of a hold: 2 when s.realm.tv >= 2 (2.2), else 1 (absent on every hold before C1). */
export const realmTv = (sr) => (sr && (sr.tv | 0) >= 2 ? 2 : 1);
/**
 * Sub-record migration realm.tv 1 -> 2 (CITY 10.2; idempotent): only the future ticks change (the world keeps the
 * sites its history made). Returns true when it changed s. Called from the migration list once ARRIVALS is on (C1.6 / C1.9)
 * and by setup for a new hold then; never while the flag is off (the legacy-hash rule).
 */
export function upgradeRealmTv(s) {
  if (!s || !s.realm || realmTv(s.realm) === 2) return false;
  s.realm.tv = 2;
  return true;
}

/** Negative ev row types (the tick's own; >= 0 is EVENT_TYPES). Append-only: saved in s.realm.ev. */
export const HOLD_EV = Object.freeze({ summary: -1, base: -2, artifact: -3, siege: -4, beast: -5 });
/** ev row flags. */
export const EV_FLAG = Object.freeze({ rumour: 1, delivered: 2, hold: 4 });
/** The hold's deeds: the ledger key counted, the ev type, the ethic axes [axis, sign] that like the deed. */
export const HOLD_DEEDS = Object.freeze([
  { key: 'artifacts', type: HOLD_EV.artifact, axes: [['deep', 1], ['coin', 1]] },
  { key: 'raidsRepelled', type: HOLD_EV.siege, axes: [['law', 1]] },
  { key: 'beastsSlain', type: HOLD_EV.beast, axes: [['beasts', -1]] },   // the ledger key lands with H (W3.8 request)
]);
const AGGR = Object.fromEntries(CIVKINDS.map((k) => [k.id, k.aggr | 0]));
const life = (p) => (HISTORY_PEOPLES[p] || HISTORY_PEOPLES.human).lifespan;
const cheb = (a, b) => { const dx = a.x > b.x ? a.x - b.x : b.x - a.x, dy = a.y > b.y ? a.y - b.y : b.y - a.y; return dx > dy ? dx : dy; };

/** The world year of a hold tick (embarkYear + the hold's game years). */
export const yearAt = (sRealm, tick) => (sRealm.embarkYear | 0) + yearOf(tick);
/** The world year of an ev row. */
export const rowYear = (sRealm, row) => (sRealm.embarkYear | 0) + yearOf(row[0] * TICKS_PER_DAY);
/** Is figure id dead since embark (s.realm.dead)? */
export const deadSince = (sRealm, id) => ((((sRealm && sRealm.dead) || [])[id >> 5] | 0) >>> (id & 31)) & 1;
/** The ledger lifetime count of `key` without creating the ledger record (0 when absent). */
const counted = (s, key) => { const l = s.colony && s.colony.ledger; return (l && l.total && l.total[key]) | 0; };
/** Bytes of the four delta arrays (schema.js checkRealmField's measure). */
export const deltaBytes = (r) => JSON.stringify([r.sites, r.wars, r.dead, r.ev]).length;

// ---- the world now ------------------------------------------------------------------------------------------
/** Open wars and the last peace per pair: { open: Map 'a:b' -> war, last: Map 'a:b' -> year }. */
function warsNow(s, R) {
  const all = new Map();
  const put = (a, b, began, ended, row) => {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return;
    const lo = a < b ? a : b, hi = a < b ? b : a;
    all.set(`${lo}:${hi}:${began | 0}`, { a: lo, b: hi, began: began | 0, ended: ended === undefined ? null : ended, row });
  };
  for (const w of R.tables.wars || []) put(w.a, w.b, w.began, w.ended, null);
  (s.realm.wars || []).forEach((d, k) => { if (Array.isArray(d)) put(d[0], d[1], d[2], d[3], k); });
  const open = new Map(), last = new Map();
  for (const w of all.values()) {
    const key = `${w.a}:${w.b}`;
    if (w.ended === null) open.set(key, w);
    else if (!last.has(key) || last.get(key) < w.ended) last.set(key, w.ended);
  }
  return { open, last };
}

/** A tick context: the draws, the sites now, the civs alive, the hold's reach. */
function context(s, R, T = s.tick, sr = s.realm) {
  const n = R.n, sc = n / 64, Y = sr.year | 0, q = Math.floor(dayOf(T) / DAYS_PER_SEASON) % SEASONS.length;
  const sites = sitesNow(s, R), civs = R.tables.civs, C = civs.length;
  const tf = travelField(R, sr.rx, sr.ry, TICK.news), hold = { x: sr.rx, y: sr.ry };
  const liveN = new Int32Array(C), near = new Uint8Array(C), reach = new Uint8Array(C);
  for (const x of sites) {
    if (x.civ === null || !civs[x.civ]) continue;
    liveN[x.civ]++;
    if (cheb(x, hold) <= TICK.near) near[x.civ] = 1;
    if (tf[x.y * n + x.x] <= TICK.news) reach[x.civ] = 1;
  }
  const alive = (c) => civs[c] && civs[c].fell === null && liveN[c] > 0;
  const V2 = realmTv(sr) === 2 ? TICK.v2 : null;
  return { v2: V2, vas: V2 && Array.isArray(sr.vas) ? sr.vas : null, act: V2 ? activityPct(sr.params) : 100, s, R, sr, n, sc, Y, q, day: dayOf(T), seed: sr.seed >>> 0, sites, civs, C, tf, liveN, near, reach, alive, ...warsNow(s, R), out: { rumours: 0, deeds: 0 } };
}
const roll = (X, ...k) => hash32(X.seed, X.Y, X.q, ...k) >>> 0;
const pm = (X, ...k) => roll(X, ...k) % 1000;
const siteNear = (X, t) => X.tf[t.y * X.n + t.x] <= TICK.news;
const rad = (X, size) => { const r = Math.round(G.claim[size > 5 ? 5 : size < 0 ? 0 : size] * X.sc); return r > 1 ? r : 1; };

function push(X, type, a = NONE, b = NONE, site = NONE, arg = 0, flags = EV_FLAG.rumour) {
  X.sr.ev.push([X.day, type, a, b, site, arg, flags]);
  if (flags & EV_FLAG.rumour) X.out.rumours++;
}
/** Write site t's delta row (one per site, kept sorted by site id). */
function setSite(X, t, owner, size) {
  t.civ = owner; t.size = size;
  const rows = X.sr.sites, row = [t.id, owner === null ? -1 : owner, size, X.Y];
  const k = rows.findIndex((d) => Array.isArray(d) && d[0] === t.id);
  if (k >= 0) rows[k] = row;
  else { rows.push(row); rows.sort((p, r) => p[0] - r[0]); }
}
function declare(X, a, b) {
  X.sr.wars.push([a, b, X.Y, null]);
  X.open.set(`${a}:${b}`, { a, b, began: X.Y, ended: null, row: X.sr.wars.length - 1 });
  if (X.reach[a] || X.reach[b]) push(X, E['war.declared'], a, b, NONE, -1);
}
function endWar(X, w, rumour = true) {
  if (w.row !== null) X.sr.wars[w.row][3] = X.Y;
  else { X.sr.wars.push([w.a, w.b, w.began, X.Y]); w.row = X.sr.wars.length - 1; }
  w.ended = X.Y;
  X.open.delete(`${w.a}:${w.b}`); X.last.set(`${w.a}:${w.b}`, X.Y);
  if (rumour && (X.reach[w.a] || X.reach[w.b])) push(X, E['war.treaty'], w.a, w.b, NONE, -1);
}
/** The living site of `c` nearest a living site of `o`: [site of c, site of o] (ties by ids), or null. */
function front(X, c, o) {
  let best = null, bd = 0;
  const T = [];
  for (const t of X.sites) if (t.civ === o) T.push(t);
  for (const p of X.sites) {
    if (p.civ !== c) continue;
    for (const t of T) {
      const d = cheb(p, t);
      if (best === null || d < bd) { best = [p, t]; bd = d; }
    }
  }
  return best;
}
function strength(X, c, t) {
  const r = Math.max(2, Math.round(G.war.front * X.sc));
  let v = 0;
  for (const p of X.sites) if (p.civ === c && cheb(p, t) <= r) v += p.size + 1;
  return v;
}
function guard(X, t) {
  const c = X.civs[t.civ], R = X.R;
  return G.war.ground[bandOf(R.fields.elev[t.y * X.n + t.x], R.bands)] + (c.cap === t.id ? G.war.capital : 0) + (HISTORY_PEOPLES[c.people] ? HISTORY_PEOPLES[c.people].guard | 0 : 0);
}
/** One battle of war w (2.3 step 3's rules, integer rolls): the loser's front site may be taken or razed. */
function battle(X, w) {
  const att = roll(X, 'att', w.a, w.b) & 1 ? w.a : w.b, def = att === w.a ? w.b : w.a, fr = front(X, def, att);
  if (!fr) return;
  const [target, src] = fr;
  const sa = strength(X, att, target) + (roll(X, 'sa', w.a, w.b) % (G.war.rnd + 1));
  const sd = strength(X, def, target) + 1 + guard(X, target) + (roll(X, 'sd', w.a, w.b) % (G.war.rnd + 1));
  const win = sa > sd ? att : def, lose = win === att ? def : att, lost = win === att ? target : src;
  const close = siteNear(X, target) || siteNear(X, src);
  if (close) push(X, E['war.battle'], win, lose, target.id, -1);
  const V = X.v2, O = V ? V.outcome : G.war.outcome;
  let r = roll(X, 'out', w.a, w.b) % (O.taken + O.razed + O.tribute);
  if (V && r < O.taken) {   // tv 2: a civ at its share of the living sites takes no more
    let all = 0;
    for (let c = 0; c < X.C; c++) all += X.liveN[c];
    if ((X.liveN[win] + 1) * 100 > V.sharePct * all) r = O.taken + O.razed;
  }
  if (r >= O.taken + O.razed) {
    if (close) push(X, E['civ.tribute'], lose, win, lost.id, -1);
    if (V) endWar(X, w);   // tv 2: tribute ends the war
    if (X.vas) setVassal(X, lose, win);   // C6.4: tribute = a vassal pact (2.2)
    return;
  }
  X.liveN[lose]--;
  if (r < O.taken) { setSite(X, lost, win, lost.size > 0 ? lost.size - 1 : 0); X.liveN[win]++; if (siteNear(X, lost)) push(X, E['site.taken'], win, lose, lost.id, -1); }
  else { setSite(X, lost, null, lost.size); if (siteNear(X, lost)) push(X, E['site.razed'], win, lose, lost.id, -1); }
  if (X.liveN[lose] <= 0) {
    if (X.reach[lose] || siteNear(X, lost)) push(X, E['civ.fell'], lose, win, lost.id, 0);
    for (const o of [...X.open.values()]) if (o.a === lose || o.b === lose) endWar(X, o, false);
  }
  if (V && w.ended === null) endWar(X, w);   // tv 2: one site per war
}
/**
 * tv 2 rebellion (2.2): a site taken since embark (its owner now differs from the record's), whose people differ
 * from its taker's and whose record civ has not fallen in history, frees itself back to that civ at TICK.v2.rebel
 * permille a season. Sites in id order; one hash draw each.
 */
function rebelStep(X) {
  const V = X.v2;
  if (!V) return;
  const rec = X.R.tables.sites;
  for (const t of X.sites) {
    const r0 = rec[t.id];
    if (!r0 || t.civ === null || r0.razed !== null || r0.civ === null || r0.civ === t.civ) continue;
    const was = X.civs[r0.civ], now = X.civs[t.civ];
    if (!was || !now || was.fell !== null || was.people === now.people) continue;
    if (pm(X, 'rebel', t.id) >= V.rebel) continue;
    const from = t.civ;
    X.liveN[from]--; X.liveN[r0.civ]++;
    setSite(X, t, r0.civ, t.size);
    if (siteNear(X, t)) push(X, E['site.taken'], r0.civ, from, t.id, -1);
    if (X.liveN[from] <= 0) for (const o of [...X.open.values()]) if (o.a === from || o.b === from) endWar(X, o, false);
  }
}

/** The row of vassal `v` in X.vas, or -1. */
const vasAt = (X, v) => X.vas.findIndex((r) => r[0] === v);
/** Are a and b liege and vassal (either way)? */
export const vassalPair = (vas, a, b) => !!vas && vas.some((r) => (r[0] === a && r[1] === b) || (r[0] === b && r[1] === a));
/** `v` becomes the vassal of `l` (C6.4): a civ serves one liege; a liege never serves its own vassal. */
function setVassal(X, v, l) {
  if (vasAt(X, v) >= 0 || X.vas.some((r) => r[0] === l && r[1] === v) || X.vas.length >= TICK.vas.cap) return;
  X.vas.push([v, l, X.Y]);
  X.vas.sort((p, q) => p[0] - q[0]);
}
/** NPC vassals (C6.4): rows whose civ fell end; a vassal frees itself at TICK.vas.free permille a season. */
function vassalStep(X) {
  if (!X.vas) return;
  for (let k = 0; k < X.vas.length; k++) {
    const [v, l] = X.vas[k];
    if (!X.alive(v) || !X.alive(l) || pm(X, 'vas', v, l) < TICK.vas.free) { X.vas.splice(k, 1); k--; }
  }
}

// ---- the steps ------------------------------------------------------------------------------------------------
/**
 * Contact gaps between living civs (2.3 step 2: claim edges within G.contact regions, scaled), on demand: the
 * living sites at the start of the step (with their claim radii) by civ, and gap(a, b) the least Chebyshev distance
 * minus both radii over the site pairs of a and b (1 << 20 without one). The same numbers as a table of every pair,
 * but only the pairs that pass the cheaper tests are measured (PERF2).
 */
function gaps(X) {
  const by = new Map();
  for (const p of X.sites) {
    if (p.civ === null || !X.alive(p.civ)) continue;
    let L = by.get(p.civ);
    if (!L) by.set(p.civ, (L = []));
    L.push(p.x, p.y, rad(X, p.size));
  }
  return (a, b) => {
    const A = by.get(a), B = by.get(b);
    let g = 1 << 20;
    if (!A || !B) return g;
    for (let i = 0; i < A.length; i += 3) {
      const px = A[i], py = A[i + 1], rp = A[i + 2];
      for (let j = 0; j < B.length; j += 3) {
        const dx = px > B[j] ? px - B[j] : B[j] - px, dy = py > B[j + 1] ? py - B[j + 1] : B[j + 1] - py;
        const d = (dx > dy ? dx : dy) - rp - B[j + 2];
        if (d < g) g = d;
      }
    }
    return g;
  };
}
/** The war and peace step over the civs a in [lo, hi) (the whole step: 0..C; the gaps are measured once, at the start). */
function warsStep(X, lo = 0, hi = X.C) {
  const { C, civs } = X, gap = X.gap || (X.gap = gaps(X)), cr = Math.round(G.contact * X.sc);
  for (let a = lo; a < hi && a < C; a++) {
    if (!X.alive(a)) continue;
    for (let b = a + 1; b < C; b++) {
      if (!X.alive(a)) break;
      if (!X.alive(b)) continue;
      const full = X.near[a] || X.near[b];
      if (!full && X.q !== 0) continue;
      const key = `${a}:${b}`, w = X.open.get(key);
      if (w) {
        if (X.Y - w.began >= G.war.lenMin && pm(X, 'end', a, b) < (full ? TICK.end : TICK.endYear)) { endWar(X, w); continue; }
        const bc = X.v2 ? Math.floor(((full ? X.v2.battle : X.v2.battleYear) * X.act) / 100) : full ? TICK.battle : TICK.battleYear;
        if (pm(X, 'battle', a, b) < bc) battle(X, w);
        continue;
      }
      // pure tests, the cheapest first (the gap is measured last; the order does not change the outcome)
      if (X.open.size >= G.caps.wars) continue;
      if (X.vas && vassalPair(X.vas, a, b)) continue;   // C6.4: a vassal and its liege keep the peace
      if (X.last.has(key) && X.Y - X.last.get(key) < G.war.cooldown) continue;
      const rel = relStatic(X.R, a, b) + TICK.amity;
      if (rel >= 0) continue;
      if (gap(a, b) > cr) continue;
      const ka = (AGGR[civs[a].kind] | 0) + (AGGR[civs[b].kind] | 0);
      // history's yearly chance (-rel / perRel) * (1 + ka / 2), in permille; a quarter of it a season
      const yearly = Math.floor((-rel * 1000 * (2 + ka)) / (2 * G.war.perRel));
      const wc = X.v2 ? Math.floor((Math.floor(yearly / (full ? X.v2.warDiv : X.v2.warDivYear)) * X.act) / 100) : full ? Math.floor(yearly / 4) : yearly;
      if (pm(X, 'war', a, b) < wc) declare(X, a, b);
    }
  }
}
function deathsStep(X) {
  const F = X.R.tables.figures || [], d = X.sr.dead;
  for (const f of F) {
    if (!f || f.died !== null || f.born > X.Y || deadSince(X.sr, f.id)) continue;
    const [, old, max] = life(f.people), age = X.Y - f.born;
    if (age < old) continue;
    // history's death age is uniform on [old, max]: the hazard at `age` is 1 / (max - age + 1) a year
    if (age < max && pm(X, 'die', f.id) >= Math.floor(1000 / ((max - age + 1) * SEASONS.length))) continue;
    while (d.length <= f.id >> 5) d.push(0);
    d[f.id >> 5] = (d[f.id >> 5] | (1 << (f.id & 31))) >>> 0;
    const home = Number.isInteger(f.home) && X.sites[f.home] ? X.sites[f.home] : null;
    const notable = f.role === 'ruler' || f.role === 'hero' || (f.ren | 0) > 0;
    if (notable && ((home && siteNear(X, home)) || (Number.isInteger(f.civ) && X.reach[f.civ] && f.role === 'ruler')))
      push(X, E['fig.died'], f.id, Number.isInteger(f.civ) ? f.civ : NONE, home ? home.id : NONE, DEATH.age);
  }
}
/** The civs the hold can reach (living, a site within TICK.news travel days), by id. */
const reachable = (X) => { const out = []; for (let c = 0; c < X.C; c++) if (X.reach[c] && X.alive(c)) out.push(c); return out; };
function deedsStep(X) {
  const s = X.s, ev = X.sr.ev;
  let base = ev.find((r) => Array.isArray(r) && r[1] === HOLD_EV.base);
  if (!base) {
    // a hold in its first season counts its deeds from 0; one that gained a world later (9.4) from now on
    const first = X.day <= DAYS_PER_SEASON;
    base = [0, HOLD_EV.base, ...HOLD_DEEDS.map((h) => (first ? 0 : counted(s, h.key))), 0];
    while (base.length < 7) base.push(0);
    ev.unshift(base);
  }
  const civs = reachable(X);
  HOLD_DEEDS.forEach((h, k) => {
    const now = counted(s, h.key), was = base[2 + k] | 0, n = now - was;
    base[2 + k] = now;
    if (n <= 0) return;
    const rows = n > TICK.deedMax ? TICK.deedMax : n;
    for (let i = 0; i < rows; i++) push(X, h.type, NONE, NONE, NONE, n, EV_FLAG.hold);
    X.out.deeds += rows;
    for (const c of civs) {
      const eth = X.civs[c].eth || [];
      let v = 0;
      for (const [axis, sign] of h.axes) v += sign * (eth[ETHIC_AXES.indexOf(axis)] | 0) * TICK.deedPer;
      if (v > TICK.deedCap) v = TICK.deedCap; else if (v < -TICK.deedCap) v = -TICK.deedCap;
      if (v) addGoodwill(s, factionOfCiv(s, c), v * rows);
    }
  });
}
function renownStep(X) {
  const s = X.s, known = s.colony && s.colony.renown && Array.isArray(s.colony.renown.known) ? s.colony.renown.known.length : 0;
  const K = TICK.renown, gain = known * K.perKnown > K.max ? K.max : known * K.perKnown;
  if (!gain) return;
  for (const c of reachable(X)) {
    const f = factionOfCiv(s, c), g = goodwill(s, f);
    if (g < K.ceiling) addGoodwill(s, f, g + gain > K.ceiling ? K.ceiling - g : gain);
  }
}
/** Keep s.realm.ev at TICK.evCap rows and the deltas under REALM_DELTA_CAP: fold the oldest rows into the summary. */
export function capDeltas(sr) {
  const ev = sr.ev, meta = (r) => r[1] === HOLD_EV.base || r[1] === HOLD_EV.summary;
  const over = () => ev.filter((r) => !meta(r)).length > TICK.evCap || deltaBytes(sr) > REALM_DELTA_CAP - TICK.byteHead;
  if (!over()) return 0;
  let sum = ev.find((r) => r[1] === HOLD_EV.summary);
  if (!sum) { sum = [0, HOLD_EV.summary, 0, NONE, NONE, 0, 0]; ev.splice(ev[0] && ev[0][1] === HOLD_EV.base ? 1 : 0, 0, sum); }
  let folded = 0;
  while (over()) {
    const k = ev.findIndex((r) => !meta(r));
    if (k < 0) {
      // nothing left to fold: prune the oldest delta wars that ended long ago
      const w = sr.wars.findIndex((d) => d[3] !== null && sr.year - d[3] >= TICK.warKeep);
      if (w < 0) break;
      sr.wars.splice(w, 1);
      continue;
    }
    const r = ev[k];
    if (!sum[2]) sum[0] = r[0];
    sum[2]++; sum[5] = r[0];
    ev.splice(k, 1);
    folded++;
  }
  return folded;
}

/** One season step of the world for hold s with record R (exported for the tests and the bench). */
export function seasonStep(s, R) {
  const X = context(s, R);
  warsStep(X);
  rebelStep(X);
  vassalStep(X);
  deathsStep(X);
  deedsStep(X);
  renownStep(X);
  capDeltas(X.sr);
  return X.out;
}

// ---- The step spread over ticks (PERF2) --------------------------------------------------------------------
// The wars and the deaths of a season read only the record, s.realm's sites, wars, dead and year, and the season's
// draws, and only the season step writes those; so they are worked out over the PREP_TICKS ticks before the season
// starts, on copies (plans: a WeakMap by hold, never saved), and written into s.realm at the season's first tick,
// where the deeds, the renown and the caps run as before. That tick checks that s.realm's sites, wars, dead and year
// are what the plan started from (sigOf); a hold loaded mid-way, or anything else, has no plan and runs the whole
// step there. The same writes land at the same tick either way, so this is only scheduling: no save, hash or
// result moves, and no tick carries the whole step (2.8: "split over the first ticks of the season ... the result is
// the same"; the ticks before the season serve here, so the systems that read s.realm later in the season's first
// tick still see the whole step).
export const PREP_TICKS = 8;
const plans = new WeakMap();
const sigOf = (sr) => JSON.stringify([sr.sites, sr.wars, sr.dead, sr.year | 0, sr.wid, sr.rx, sr.ry, sr.seed, sr.embarkYear, realmTv(sr), activityPct(sr.params), Array.isArray(sr.vas) ? sr.vas : null]);
const copyRows = (a) => (Array.isArray(a) ? a.map((r) => (Array.isArray(r) ? r.slice() : r)) : []);
const replaceAll = (to, from) => { to.length = 0; for (const x of from) to.push(x); };
/** Prep stage k (0 .. PREP_TICKS - 1) of the step that runs at tick T0. */
function prepStage(s, R, T0, k) {
  let P = plans.get(s);
  if (k === 0) {
    const sr = s.realm, y = yearAt(sr, T0);
    const sh = { tv: sr.tv, params: sr.params, wid: sr.wid, seed: sr.seed, rx: sr.rx, ry: sr.ry, embarkYear: sr.embarkYear, year: y > (sr.year | 0) ? y : sr.year | 0, sites: copyRows(sr.sites), wars: copyRows(sr.wars), dead: Array.isArray(sr.dead) ? sr.dead.slice() : [], ev: [] };
    if (Array.isArray(sr.vas)) sh.vas = copyRows(sr.vas);
    P = { T0, R, sig: sigOf(sr), X: context(s, R, T0, sh), next: 1 };
    plans.set(s, P);
    return;
  }
  if (!P || P.T0 !== T0 || P.R !== R || P.next !== k) { plans.delete(s); return; }
  P.next = k + 1;
  const X = P.X, W = PREP_TICKS - 3;   // stages 1 .. W: the wars (the civs in W even runs); W + 1: the deaths
  if (k <= W) warsStep(X, Math.floor(((k - 1) * X.C) / W), Math.floor((k * X.C) / W));
  else if (k === W + 1) { rebelStep(X); vassalStep(X); deathsStep(X); P.ready = true; }
}

/**
 * The tick system (slot 'colony'): at each season's first tick, the year, then the world step when the record is
 * loaded (its wars and deaths worked out over the PREP_TICKS ticks before, see above). Returns the step's counts, or
 * null when nothing ran (every other tick). A realm-less hold returns at once.
 */
export function realmTickSystem(s) {
  if (!s.realm || s.tick <= 0) return null;
  const left = SEASON_TICKS - (s.tick % SEASON_TICKS);
  if (left <= PREP_TICKS && left !== SEASON_TICKS) {
    if (left === PREP_TICKS) ensureVas(s);
    const R = realmRec(s);
    if (R) prepStage(s, R, s.tick + left, PREP_TICKS - left);
    return null;
  }
  if (s.tick % SEASON_TICKS !== 0) return null;
  ensureVas(s);
  const sr = s.realm, P = plans.get(s);
  plans.delete(s);
  const ok = !!P && P.ready === true && P.T0 === s.tick && P.sig === sigOf(sr);
  for (const k of ['sites', 'wars', 'dead', 'ev']) if (!Array.isArray(sr[k])) sr[k] = [];
  const y = yearAt(sr, s.tick);
  if (y > (sr.year | 0)) sr.year = y;
  const R = realmRec(s);
  if (!R) return null;
  if (!ok || P.R !== R) { const out = seasonStep(s, R); warSeason(s, R); vassalsSeason(s, R); return out; }
  const X = P.X, sh = X.sr;
  replaceAll(sr.sites, sh.sites); replaceAll(sr.wars, sh.wars); replaceAll(sr.dead, sh.dead);
  if (Array.isArray(sr.vas) && Array.isArray(sh.vas)) replaceAll(sr.vas, sh.vas);
  for (const r of sh.ev) sr.ev.push(r);
  X.s = s; X.sr = sr;
  deedsStep(X);
  renownStep(X);
  capDeltas(sr);
  warSeason(s, R);   // C6.3 (7.2): a civ may declare war on the hold; a no-op unless pacts are live (colony/war.js)
  vassalsSeason(s, R);   // C6.4 (7.4): an ended independence war is settled; a no-op unless pacts are live
  return X.out;
}

/**
 * C6.4: s.realm.vas (NPC vassal rows) is created on a tv 2 hold once pacts are live there (the pact record, or PACTS
 * open); the tick then reads the save, never the flag. A hold without it keeps the tv 2 tick of C1 draw for draw.
 */
function ensureVas(s) {
  if (!Array.isArray(s.realm.vas) && realmTv(s.realm) === 2 && s.colony && s.colony.trade && pactsOn(s)) s.realm.vas = [];
}

/** Register the season tick (idempotent). colony/index.js calls it (W3.8 request to K) with the Z2 systems. */
export function installRealmTick() {
  installWar();   // C6.3: war hooks (idempotent)
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'realmtick')) registerSystem('colony', 'realmtick', realmTickSystem, 104);
}

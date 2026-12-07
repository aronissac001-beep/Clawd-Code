// Arrivals in a city, strongholds (EMBERCROWN-CITY.md 4.7, 4.8; step C7.6). Owner M; the planner side is H's
// js/game/threat/arrivals.js (targets, intercepts), which calls the hooks installed here.
//
// The planner (arrivals.js launchHost) aims a hostile host at the city as a whole: it picks a TARGET district (wealth,
// the capital's fame, the side it comes from) and, when its path crosses a stronghold district first, STOPS there:
// the host must fight the stronghold before it goes on. When that stop is the live district the host is queued live
// as today; else it goes to the stop's `inbound` list here:
//
//   Inbound = { id, key, inc, host, civ, pts, foes, due (hour), seen (tick), src, path, side, rules, why, cause, fig?,
//               then (the target district when the stop is a stronghold, else 0), via (the stronghold passed), choice }
//     choice: null (let them hold: resolved abstractly when due) | 'go' (the player means to go there and fight live)
//
// Each abstract hour (abstract.js step 4, inboundStep) an abstract district resolves every entry that is due:
//   defence = garrison x (1 + walls / 100) x (1 + towers x 0.1)          garrison = soldiers x 20 + adults x 2
//   eff = defence x 100 / host points + roll (hash32, -20..+20)           repelled >= 120 > costly >= 70 > overrun
// For a fixed roll the band never gets worse as defence rises (monotone). The band writes ledger lines: the host's
// losses (to the civ's levy, as a pending note the live district applies: s.st.civ is synced through the live state),
// stock lost, buildings damaged (d.damage, for reconcile), deaths (d.pop and d.slain, soldiers first) and cut roads.
// A host that is repelled or bloodied (costly) turns back; one that overruns a stronghold goes on to its target,
// weakened, and arrives a road's days later.
// Each live hour (arrivals.js arrivalsHour -> liveHour): the pending levy notes are applied to the live s.st.civ once
// (watermark s.st.inAck / rec.pendAck), and inbound entries of the live district (a switch made it live: "Go there")
// become live queue entries (each once: the queue entry carries cin = the inbound id).
// queueToInbound(rec, s) does the reverse when the player leaves a district with hosts still on the road (switch.js).
//
// Determinism: draws are hash32(cityId, districtId, hour, tag, id) only, never s.rng. The planner's own draws happen
// before any of this, so they are the same whichever district is live.

import { hash32 } from '../core/rand.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { structDef } from '../world/defs.js';
import { TOWER_DEFS } from '../defence/towers.js';
import { districtOf, ledgerLine, balance, hourOf } from './record.js';
import { setInboundStep } from './abstract.js';
import { liveCity } from './switch.js';
import { cityTagOf } from './outbox.js';
import { cutRoad, roadWorkDay, CUT_DAYS } from './roads.js';
import { setCityArrivals } from '../threat/arrivals.js';
import { noteLoss, noteSiegeFailed } from '../threat/ladder.js';

export const GARRISON = Object.freeze({ soldier: 20, adult: 2 });
export const BANDS = Object.freeze(['overrun', 'costly', 'repelled']);
export const BAND_AT = Object.freeze({ repelled: 120, costly: 70 });
export const ROLL = 20;
/** Per band: host foes lost %, district stock lost %, buildings damaged, deaths [min, max]. */
export const OUTCOME = Object.freeze({
  repelled: Object.freeze({ lost: 70, stock: 0, damage: 0, dead: [0, 0], cut: 0 }),
  costly: Object.freeze({ lost: 40, stock: 10, damage: 1, dead: [0, 1], cut: 20 }),
  overrun: Object.freeze({ lost: 15, stock: 30, damage: 3, dead: [1, 3], cut: 50 }),
});
export const PTS_PER_FOE = 30;
const WALL_CAP = 300;

// ---- defence -----------------------------------------------------------------------------------------------------
/** The live hold's walls and towers, kept on the district entry when it goes abstract (switch.js, after captureDistrict). */
export function captureDefence(d, s) {
  let walls = 0, towers = 0;
  for (const b of s.bld || []) {
    if (!b || b.st !== 'done') continue;
    if (TOWER_DEFS.includes(b.def)) { towers++; continue; }
    const sd = structDef(b.def);
    if (sd && Array.isArray(sd.flags) && sd.flags.includes('wall')) walls++;
  }
  d.walls = Math.min(WALL_CAP, walls);
  d.towers = towers;
  return d;
}
const soldiersOf = (d) => (d.jobs && Number.isInteger(d.jobs.soldiers) ? d.jobs.soldiers : d.defence | 0);
/** Garrison strength of a district entry. */
export const garrisonOf = (d) => Math.max(0, soldiersOf(d)) * GARRISON.soldier + Math.max(0, d.adults | 0) * GARRISON.adult;
/** 4.7: defence = garrison x (1 + walls / 100) x (1 + towers x 0.1), whole numbers. */
export function defenceOf(d) {
  return Math.floor((garrisonOf(d) * (100 + Math.max(0, d.walls | 0)) * (10 + Math.max(0, d.towers | 0))) / 1000);
}
/** The outcome band for a defence against host points and a roll in [-ROLL, ROLL]. Monotone in defence. */
export function bandFor(defence, pts, roll = 0) {
  const eff = Math.floor((Math.max(0, defence) * 100) / Math.max(1, pts | 0)) + (roll | 0);
  return eff >= BAND_AT.repelled ? 'repelled' : eff >= BAND_AT.costly ? 'costly' : 'overrun';
}
const rollOf = (rec, d, hour, tag, id) => hash32(rec.cityId >>> 0, d.id, hour, tag, id) >>> 0;

// ---- the inbound lists -------------------------------------------------------------------------------------------
function nextIn(rec) { rec.inSeq = (rec.inSeq | 0) + 1; return rec.inSeq; }

/** Put a host on a district's inbound list (sorted by due hour, then id). Returns the entry. */
export function pushInbound(rec, distId, e) {
  const d = districtOf(rec, distId);
  if (!d) return null;
  const x = { id: nextIn(rec), key: e.key || '', inc: e.inc, host: e.host, civ: String(e.civ), pts: Math.max(1, e.pts | 0),
    foes: Math.max(1, e.foes | 0 || Math.ceil((e.pts | 0) / PTS_PER_FOE)), due: e.due | 0, seen: e.seen | 0,
    src: e.src || null, path: e.path || null, side: e.side || null, rules: e.rules || [], why: e.why || null, cause: e.cause || null,
    then: e.then | 0, via: e.via | 0, choice: null };
  if (e.fig !== undefined && e.fig !== null) x.fig = e.fig;
  d.inbound.push(x);
  d.inbound.sort((p, q) => p.due - q.due || p.id - q.id);
  return x;
}
/** The player's answer to an inbound letter: 'go' (Go there) or null (Let them hold). */
export function setInboundChoice(rec, distId, id, choice) {
  const d = districtOf(rec, distId), e = d && d.inbound.find((x) => x.id === id);
  if (!e) return false;
  e.choice = choice === 'go' ? 'go' : null;
  return true;
}
/** Seen hosts bound for abstract districts (the letters, On the roads, the World map). */
export function inboundView(rec, tick) {
  const out = [];
  for (const d of rec.districts) {
    if (d.id === rec.live) continue;
    for (const e of d.inbound) {
      if (e.seen > tick) continue;
      out.push({ id: e.id, dist: d.id, name: d.name, stronghold: d.role === 'stronghold', inc: e.inc, host: e.host, src: e.src,
        days: Math.max(0, Math.ceil((e.due * TICKS_PER_HOUR - tick) / (TICKS_PER_HOUR * 24))), why: e.why, side: e.side,
        pos: Array.isArray(e.path) && e.path.length ? e.path[e.path.length - 1] : null, then: e.then, choice: e.choice });
    }
  }
  return out;
}

// ---- abstract resolution (abstract.js step 4) ---------------------------------------------------------------------
function pend(rec, civ, lost, failed) {
  if (!Array.isArray(rec.pend)) rec.pend = [];
  rec.pend.push([nextIn(rec), civ, lost | 0, failed ? 1 : 0]);
}

/** Resolve one host against district d at `hour`. Returns { band, lost, dead, taken, cut, went }. */
export function resolveHost(rec, d, e, hour) {
  const def = defenceOf(d);
  const roll = (rollOf(rec, d, hour, 'band', e.id) % (2 * ROLL + 1)) - ROLL;
  const band = bandFor(def, e.pts, roll), O = OUTCOME[band];
  const lost = Math.min(e.foes, Math.max(band === 'repelled' ? 1 : 0, Math.floor((e.foes * O.lost) / 100)));
  const siege = e.host === 'siege' || e.host === 'great_siege';
  const goesOn = band === 'overrun' && d.role === 'stronghold' && e.then > 0 && !!districtOf(rec, e.then);
  pend(rec, e.civ, lost, siege && band !== 'overrun');
  ledgerLine(rec, hour, d.id, band, e.host, lost);
  // stock lost, kinds sorted
  let taken = 0;
  if (O.stock) for (const k of Object.keys(d.stock).sort()) {
    const n = Math.floor((d.stock[k] * O.stock) / 100);
    if (n <= 0) continue;
    const left = d.stock[k] - n;
    if (left > 0) d.stock[k] = left; else delete d.stock[k];
    balance(rec, k, -n);
    taken += n;
  }
  if (taken) ledgerLine(rec, hour, d.id, 'looted', null, taken);
  if (O.damage) { d.damage = (d.damage | 0) + O.damage; ledgerLine(rec, hour, d.id, 'damaged', null, O.damage); }
  // deaths, fighters first; never below zero
  const span = O.dead[1] - O.dead[0];
  let dead = Math.min(d.pop | 0, O.dead[0] + (span > 0 ? rollOf(rec, d, hour, 'dead', e.id) % (span + 1) : 0));
  if (dead > 0) {
    d.pop -= dead;
    d.adults = Math.max(0, Math.min(d.pop, (d.adults | 0) - dead));
    if (d.jobs && Number.isInteger(d.jobs.soldiers)) d.jobs.soldiers = Math.max(0, d.jobs.soldiers - dead);
    else d.defence = Math.max(0, (d.defence | 0) - dead);
    d.named = Math.min(d.named | 0, d.pop); d.namedA = Math.min(d.namedA | 0, d.adults);
    d.slain = (d.slain | 0) + dead;
    ledgerLine(rec, hour, d.id, 'slain', e.host, dead);
  }
  // roads touching the district (ids ascending): a tunnel holds
  let cut = 0;
  if (O.cut) for (const r of rec.roads.slice().sort((p, q) => p.a - q.a || p.b - q.b)) {
    if (r.a !== d.id && r.b !== d.id) continue;
    if ((rollOf(rec, d, hour, `cut${r.a}-${r.b}`, e.id) % 100) < O.cut && cutRoad(rec, r.a, r.b, CUT_DAYS, hour)) cut++;
  }
  if (goesOn) {
    const T = districtOf(rec, e.then), lostPts = lost * PTS_PER_FOE;
    const road = rec.roads.find((r) => (r.a === d.id && r.b === T.id) || (r.b === d.id && r.a === T.id));
    pushInbound(rec, T.id, { ...e, pts: Math.max(1, e.pts - lostPts), foes: Math.max(1, e.foes - lost), due: hour + (road ? road.days : 1) * 24,
      seen: hour * TICKS_PER_HOUR, then: 0, via: d.id });
    ledgerLine(rec, hour, d.id, 'passed', e.host, T.id);
  } else ledgerLine(rec, hour, d.id, 'turned', e.host, 0);
  return { band, lost, dead, taken, cut, went: goesOn ? e.then : 0 };
}

/** abstract.js step 4 for district d (abstract) at `hour`: due hosts, then (first abstract district, midnight) roads. */
export function inboundStep(rec, d, hour) {
  if (d.inbound.length) {
    const due = d.inbound.filter((e) => e.due <= hour);
    if (due.length) {
      d.inbound = d.inbound.filter((e) => e.due > hour);
      for (const e of due) resolveHost(rec, d, e, hour);
    }
  }
  if (hour % 24 === 0 && rec.districts.find((x) => x.id !== rec.live) === d) roadWorkDay(rec, hour);
}

// ---- the live side (arrivals.js hooks) -----------------------------------------------------------------------------
/** The live city's record when `s` is its live district, else null (a single hold: always null). */
export function cityFor(s) {
  const rec = liveCity(), tag = cityTagOf(s);
  return rec && tag && (tag.city >>> 0) === (rec.cityId >>> 0) && tag.dist === rec.live ? rec : null;
}

/** Each live hour: pending levy notes into s.st.civ (once), then the live district's inbound into the live queue. */
export function liveHour(s, schedule, rec = cityFor(s)) {
  if (!rec || !s.st) return 0;
  let ack = Math.max(s.st.inAck | 0, rec.pendAck | 0), n = 0;
  if (Array.isArray(rec.pend) && rec.pend.length) {
    for (const [id, civ, lost, failed] of rec.pend) {
      if (id <= ack) continue;
      if (lost > 0) noteLoss(s, civ, lost);
      if (failed) noteSiegeFailed(s, civ);
      ack = id; n++;
    }
    rec.pend = [];
  }
  if (ack > (s.st.inAck | 0)) s.st.inAck = ack;
  if (ack > (rec.pendAck | 0)) rec.pendAck = ack;
  const d = districtOf(rec, rec.live);
  if (d && d.inbound.length && typeof schedule === 'function') {
    const have = new Set((s.st.queue || []).filter((q) => q.cin).map((q) => q.cin));
    for (const e of d.inbound) {
      if (have.has(e.id)) continue;
      const arrive = Math.max(s.tick + TICKS_PER_HOUR, e.due * TICKS_PER_HOUR);
      const init = { src: e.src, path: e.path, depart: Math.min(s.tick, arrive), host: e.host, rules: e.rules, pts: e.pts, side: e.side,
        seen: Math.min(arrive, Math.max(s.tick, e.seen)), cause: e.cause, why: e.why, cin: e.id, dist: d.id };
      if (e.fig !== undefined) init.fig = e.fig;
      if (e.via) init.via = e.via;
      schedule(s, e.inc, init.seen, arrive, init);
      n++;
    }
    d.inbound = [];
  }
  return n;
}

/** Leaving the live district (switch.js beginSwitch, before commitCity): civ hosts still on the road to it move to its
 *  inbound list, so they are resolved abstractly (or live again when it is). Returns the number moved. */
export function queueToInbound(rec, s) {
  const tag = cityTagOf(s);
  if (!rec || !tag || tag.dist !== rec.live || !s.st || !Array.isArray(s.st.queue)) return 0;
  let w = 0, n = 0;
  const Q = s.st.queue;
  for (const e of Q) {
    if (e.host && e.src && e.arriveTick > s.tick) {   // not arrived yet: no foe is on the map
      if (Array.isArray(s.raids)) s.raids = s.raids.filter((r) => r.id !== e.id);
      pushInbound(rec, tag.dist, { key: '', inc: e.inc, host: e.host, civ: e.src[0], pts: e.pts, due: hourOf(e.arriveTick), seen: e.warnTick | 0,
        src: e.src, path: e.path, side: e.side, rules: e.rules, why: e.why, cause: e.cause, fig: e.fig, then: 0, via: e.via | 0 });
      n++;
      continue;
    }
    Q[w++] = e;
  }
  Q.length = w;
  return n;
}

// ---- the planner's view of the city (arrivals.js) -----------------------------------------------------------------
/** What the planner needs: the record (its districts, capital, live), or null. */
function cityView(s) { return cityFor(s); }
function inboundFromPlanner(s, rec, distId, e) { return pushInbound(rec, distId, e); }
function roadsFromCity(s) { const rec = cityFor(s); return rec ? inboundView(rec, s.tick) : []; }

let installed = false;
/** Install the abstract step and the planner hooks (idempotent; city/index.js installCity calls it). */
export function installInbound() {
  setInboundStep(inboundStep);
  setCityArrivals({ city: cityView, inbound: inboundFromPlanner, hour: liveHour, roads: roadsFromCity });
  installed = true;
  return installed;
}

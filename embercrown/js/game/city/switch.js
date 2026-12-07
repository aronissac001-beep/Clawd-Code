// Switching districts, "Go there" (EMBERCROWN-CITY.md 4.2, 4.4, 9.9; step C7.3). Owner M.
//
// The city on screen: one record (record.js) and one live district state `s`. This module keeps the two in step:
//   commitCity(rec, s)       before every slot write of the live district (dawn, switch, manual save, quit): runs the
//                            record's abstract hours up to s.tick, copies the shared fields into it (4.2 sync rule),
//                            applies the outbox and prunes it. The caller then writes the slot and the record in ONE
//                            IndexedDB transaction (slots.writeSlot(id, bytes, card, { city: rec })).
//   resumeLive(rec, s[, dist]) the load path: s is the live district's newest blob. A record older than it (a pagehide
//                            quick-save landed after the last commit) is caught up by replaying abstract hours, then
//                            the outbox is applied once (the watermark skips what the record has). A record newer than
//                            the blob (the blob is a dawn copy) reconciles the blob up to it instead.
//   beginSwitch(rec, s, to, log)   step 1 of 4.4: the goDistrict command is logged, the live district is committed,
//                            its rates captured (rates.captureDistrict) and it is marked abstract; rec.live = to.
//                            Returns the travel card (travelCard) for the UI to show while the target loads.
//   finishSwitch(rec, s2)    step 3: s2 (the target, loaded) is tagged with the city and reconciled (reconcile.js).
//   liveDawn(rec, s)         once a game day at dawn while live: the day's stock delta into the district history
//                            (rates.noteDay), which the rates are captured from when it next goes abstract.
//   cityHashOf(rec, s)       the city hash: the record and the live state (the determinism checks).
//
// The goDistrict command ({ t: 'goDistrict', to }) goes into the command log like any command, so a replay of the
// same commands (the switch included) gives the same city hash in Node and Chromium. The planner's stream
// (s.rng.story), the reports and the ladder travel in the record, so the planner draws the same numbers whichever
// district is live.

import { hash32 } from '../core/rand.js';
import { stateHash } from '../core/state.js';
import { dayOf } from '../core/time.js';
import { COMMANDS, registerApplier, applyCommand } from '../core/commands.js';
import { rebuildStock } from '../work/items.js';
import { districtOf, roadBetween, hourOf, cityHash, ledgerLine } from './record.js';
import { abstractTo } from './abstract.js';
import { captureDistrict, probeLive, noteDay } from './rates.js';
import { ensureOut, cityTagOf, applyOutbox, pruneOutbox } from './outbox.js';
import { reconcile, syncToRecord } from './reconcile.js';
import { queueToInbound, captureDefence } from './inbound.js';

export const GO_DISTRICT = 'goDistrict';

// ---- the city on screen ---------------------------------------------------------------------------
let current = null;
/** The live city's record (null on a single hold). */
export const liveCity = () => current;
export function setLiveCity(rec) { current = rec || null; return current; }

const distOf = (s) => { const t = cityTagOf(s); return t ? t.dist : (Number.isInteger(s && s.districtId) ? s.districtId : 0); };
/** Tag a district's state with its city: s.cityId / s.districtId (the card) and the outbox (the blob). */
export function tagDistrict(s, rec, dist) {
  ensureOut(s, rec.cityId >>> 0, dist);
  s.cityId = rec.cityId >>> 0;
  s.districtId = dist | 0;
  return s;
}

/** Bring the record up to the live district and take its outbox (before a slot + record write). Returns rec. */
export function commitCity(rec, s) {
  if (!rec || !s) return rec;
  const dist = distOf(s);
  if (dist !== rec.live) throw new Error('city: the state on screen is not the live district');
  if ((s.tick | 0) >= (rec.tick | 0)) abstractTo(rec, s.tick);
  syncToRecord(rec, s);
  applyOutbox(rec, s);
  pruneOutbox(s, rec);
  return rec;
}

/** The load path of a district blob (see the header). Returns { hours, caught, reconciled }. */
export function resumeLive(rec, s, dist = distOf(s) || rec.live) {
  if (!districtOf(rec, dist)) throw new Error('city: this district is not in its city record');
  tagDistrict(s, rec, dist);
  rec.live = dist;
  if ((rec.tick | 0) > (s.tick | 0)) {
    const sum = reconcile(rec, s);
    commitCity(rec, s);
    return { hours: sum.hours, caught: 0, reconciled: sum };
  }
  const h0 = rec.hr;
  commitCity(rec, s);
  return { hours: rec.hr - h0, caught: rec.hr - h0, reconciled: null };
}

/** The travel card (9.9): the target's name, days by road and what happened there since it was last live. */
export function travelCard(rec, from, to) {
  const d = districtOf(rec, to), r = roadBetween(rec, from, to);
  const since = d && d.lastLive >= 0 ? hourOf(d.lastLive) : -1;
  const lines = rec.ledger.filter((l) => l[1] === to && l[0] > since).map((l) => ({ hour: l[0], what: l[2], kind: l[3], n: l[4] }));
  return {
    to, name: d ? d.name : '', role: d ? d.role : 'district', days: r ? r.days : 1, road: r ? r.kind : null,
    pop: d ? d.pop | 0 : 0, hours: since >= 0 ? Math.max(0, rec.hr - since) : 0, lines,
    alerts: d ? d.inbound.length : 0,
  };
}

let travelFns = [];
/** The travel card hook (districtui.js shows it): fn(card) when a switch begins. Returns an unsubscribe. */
export function onTravel(fn) { travelFns.push(fn); return () => { travelFns = travelFns.filter((f) => f !== fn); }; }

/** Validate a switch; null when it may go, else the reason. */
export function switchRefusal(rec, s, to) {
  if (!rec || !s) return 'This hold is not part of a city.';
  if (!districtOf(rec, to)) return 'There is no such district.';
  if (to === rec.live) return 'You are already there.';
  if (distOf(s) !== rec.live) return 'The city record does not match this district.';
  return null;
}

/** Step 1 of 4.4. Logs { t: 'goDistrict', to } and returns { from, to, card }. Throws the refusal. */
export function beginSwitch(rec, s, to, log = null) {
  const why = switchRefusal(rec, s, to);
  if (why) throw new Error(why);
  const cmd = { t: GO_DISTRICT, to: to | 0 };
  if (GO_DISTRICT in COMMANDS) { const r = applyCommand(s, cmd, log); if (!r.ok) throw new Error(r.reason || 'refused'); }
  else if (log) log.push([s.tick, cmd]);
  const from = rec.live;
  queueToInbound(rec, s);
  commitCity(rec, s);
  captureDistrict(districtOf(rec, from), probeLive(s), s.tick, rec);
  captureDefence(districtOf(rec, from), s);
  ledgerLine(rec, hourOf(s.tick), from, 'left', null, to);
  rec.live = to | 0;
  const card = travelCard(rec, from, to);
  for (const fn of travelFns) { try { fn(card); } catch (_) { /* the UI's problem */ } }
  return { from, to: to | 0, card };
}

/** Step 3 of 4.4: reconcile the loaded target (s2). Returns the reconcile summary. */
export function finishSwitch(rec, s2) {
  tagDistrict(s2, rec, rec.live);
  const sum = reconcile(rec, s2);
  commitCity(rec, s2);
  return sum;
}

/** Once a game day while live (main.js's dawn hook): the day's stock delta into the district's history. */
export function liveDawn(rec, s) {
  if (!rec || !s) return null;
  const d = districtOf(rec, distOf(s));
  return d && d.id === rec.live ? noteDay(d, rebuildStock(s), dayOf(s.tick)) : null;
}

/** The city hash: the record and the live state, one u32 (hex). The same commands give the same hash anywhere. */
export const cityHashOf = (rec, s) => (hash32(cityHash(rec), stateHash(s)) >>> 0).toString(16).padStart(8, '0');

// the command itself changes no sim state: the switch is done around it (save, load, reconcile)
if (GO_DISTRICT in COMMANDS) registerApplier(GO_DISTRICT, () => ({ ok: true }));

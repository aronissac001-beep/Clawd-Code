// District rates (EMBERCROWN-CITY.md 4.3 "Rates", 4.2; step C7.2). Owner M.
//
// While a district is live, noteDay(d, stock, day) runs once a game day (at dawn; C7.3 wires it) and keeps the last 10
// days' net stock deltas in d.hist. When the district goes abstract, captureDistrict(d, probeLive(s)) copies its counts
// and captureRates(d) turns the history into whole-unit daily rates: per kind, the 3-day average delta clamped to
// [0.5, 1.5] x the 10-day average, rounded; a positive rate is production (d.prod), a negative one consumption (d.cons).
// The abstract tick (abstract.js) then runs on those rates only.
//
// Determinism: no draws. Kinds are always walked in sorted order. probeLive reads the live state and changes nothing.

import { DATA as ITEMS } from '../../data/items.js';
import { FIX } from '../core/schema.js';
import { lifeStage } from '../people/family.js';
import { rebuildStock } from '../work/items.js';
import { computeWealth } from '../colony/wealth.js';
import { bedsAccepted } from '../threat/arrivals.js';
import { balance } from './record.js';

export const HIST_DAYS = 10;
export const SHORT_DAYS = 3;
export const CLAMP_LO = 0.5, CLAMP_HI = 1.5;

/** Item kinds people eat or drink (the growth step's food). */
export const FOOD_KINDS = Object.freeze(ITEMS.item.filter((x) => x.food).map((x) => x.id).sort());
const FOOD = new Set(FOOD_KINDS);
export const isFood = (k) => FOOD.has(k);

const keysOf = (...objs) => [...new Set(objs.flatMap((o) => (o ? Object.keys(o) : [])))].sort();
const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;

/** Record one live day: the net change of each kind since the last call (the first call only takes the snapshot). */
export function noteDay(d, stock, day) {
  const now = {};
  for (const k of Object.keys(stock || {}).sort()) if (stock[k] > 0) now[k] = Math.floor(stock[k]);
  if (d.snap) {
    const dk = {};
    for (const k of keysOf(d.snap, now)) { const v = (now[k] || 0) - (d.snap[k] || 0); if (v) dk[k] = v; }
    d.hist.push([day | 0, dk]);
    if (d.hist.length > HIST_DAYS) d.hist.splice(0, d.hist.length - HIST_DAYS);
  }
  d.snap = now;
  return d;
}

/** The clamped daily rate of one kind from a history (whole units, signed). Pure. */
export function rateOf(hist, k) {
  const n10 = hist.length;
  if (!n10) return 0;
  const n3 = Math.min(SHORT_DAYS, n10);
  let s10 = 0, s3 = 0;
  for (let i = 0; i < n10; i++) { const v = hist[i][1][k] || 0; s10 += v; if (i >= n10 - n3) s3 += v; }
  const a3 = s3 / n3, a10 = s10 / n10;
  const lo = Math.min(CLAMP_LO * a10, CLAMP_HI * a10), hi = Math.max(CLAMP_LO * a10, CLAMP_HI * a10);
  return Math.round(Math.min(hi, Math.max(lo, a3)));
}

/** Set d.prod and d.cons from d.hist, and the base counts the abstract tick scales them by. Resets the remainders. */
export function captureRates(d) {
  const prod = {}, cons = {};
  for (const k of keysOf(...d.hist.map((h) => h[1]))) {
    const r = rateOf(d.hist, k);
    if (r > 0) prod[k] = r; else if (r < 0) cons[k] = -r;
  }
  d.prod = prod; d.cons = cons;
  d.rb = { a: Math.max(1, d.adults | 0), p: Math.max(1, d.pop | 0) };
  d.fp = {}; d.fc = {};
  return d;
}

/** What the live hold has now, as the district entry keeps it. Reads only. */
export function probeLive(s) {
  let pop = 0, adults = 0, soldiers = 0, mood = 0;
  for (const c of s.col || []) {
    if (!alive(c)) continue;
    pop++;
    if (lifeStage(c) === 'adult') adults++;
    if (c.squad) soldiers++;
    mood += (c.mood | 0);
  }
  let free = 0;
  try { free = bedsAccepted(s); } catch (_) { free = 0; }
  let wealth = 0;
  try { wealth = computeWealth(s).total | 0; } catch (_) { wealth = 0; }
  return {
    pop, adults, named: pop, namedA: adults, housing: pop + free,
    jobs: { soldiers, workers: Math.max(0, adults - soldiers) },
    stock: rebuildStock(s), wealth, defence: soldiers,
    morale: pop ? Math.round(mood / pop / FIX) : 50,
  };
}

/**
 * Copy a probe into the district entry, then capture its rates (the district is about to go abstract). With `rec`, the
 * difference between the old and the new stock goes to rec.bal (what the live days made and used), so the drift check
 * cityGoods = start + bal holds across live spells too.
 */
export function captureDistrict(d, probe, tick = null, rec = null) {
  for (const k of ['pop', 'adults', 'named', 'namedA', 'housing', 'wealth', 'defence', 'morale']) d[k] = Math.max(0, probe[k] | 0);
  d.jobs = { ...(probe.jobs || {}) };
  const st = {};
  for (const k of Object.keys(probe.stock || {}).sort()) if (probe.stock[k] > 0) st[k] = Math.floor(probe.stock[k]);
  if (rec) for (const k of [...new Set([...Object.keys(d.stock), ...Object.keys(st)])].sort()) balance(rec, k, (st[k] || 0) - (d.stock[k] || 0));
  d.stock = st;
  d.hunger = 0;
  if (tick !== null) d.lastLive = tick | 0;
  return captureRates(d);
}

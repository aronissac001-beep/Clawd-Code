// The live district's outbox (EMBERCROWN-CITY.md 4.2 "Crash safety", 4.5, 4.6; step C7.3). Owner M.
//
// The pagehide quick-save is synchronous and goes to localStorage: it can never reach the IndexedDB `city` store.
// So whatever leaves the live district for the city (a cart of goods hauled into the depot, a colonist on the road
// to another district) first waits here, in the district's own state, saved with it:
//
//   s.colony.cityOut = { v: 1, city, dist, seq, list: [Entry] }     (schema.js newCityOut; absent on a single hold)
//     city / dist: the city id (u32) and this district's id; they also tell the load path which city a blob is in
//     seq: the last entry id (per district, ascending, never reused)
//   Entry = { id, t: 'g', to, k, n, tick }           goods: n of kind k for district `to`
//         | { id, t: 'p', to, c, b, tick }           a person: colonist id c, b the transit blob (4.6)
//
// applyOutbox(rec, s) moves every entry the record has not taken yet into the record (carts, people in transit) and
// raises the record's watermark rec.outs[dist] to the last id applied; pruneOutbox(s, rec) then drops what the record
// holds. The record and the district's slot are written in ONE IndexedDB transaction (slots.writeSlot), so after any
// commit either both or neither carry an entry; a reload after a kill re-applies only ids above the watermark: an
// entry is never lost and never applied twice.
//
// Determinism: no draws. A cart's due hour comes from the entry's own tick, so it does not depend on when the
// record took it.

import { newCityOut } from '../core/schema.js';
import { districtOf, roadBetween, hourOf, balance, ledgerLine } from './record.js';

export const OUT_MAX = 256;   // entries waiting at most (a full outbox refuses new ones: the depot keeps them)

/** The district's outbox, created on first use (a single hold never has one, so its saves and hashes keep). */
export function ensureOut(s, city, dist) {
  const c = s.colony;
  if (!c.cityOut || typeof c.cityOut !== 'object') c.cityOut = newCityOut(city, dist);
  else { c.cityOut.city = city >>> 0; c.cityOut.dist = dist | 0; }
  return c.cityOut;
}
/** { city, dist } of a state in a city, else null (from the outbox, which every district's blob carries). */
export function cityTagOf(s) {
  const o = s && s.colony && s.colony.cityOut;
  return o && Number.isInteger(o.city) && o.dist > 0 ? { city: o.city >>> 0, dist: o.dist | 0 } : null;
}
export const outList = (s) => (s && s.colony && s.colony.cityOut ? s.colony.cityOut.list : []);

function push(s, e) {
  const o = s.colony.cityOut;
  if (!o) throw new Error('city: this hold is not a district');
  if (o.list.length >= OUT_MAX) return null;
  e.id = ++o.seq;
  e.tick = s.tick | 0;
  o.list.push(e);
  return e;
}
/** Goods leave the live district for district `to` (the caller has taken them off the map). Returns the entry. */
export function pushGoods(s, to, k, n) {
  if (!(n > 0) || !Number.isInteger(n) || typeof k !== 'string') throw new Error('city: bad outbox goods');
  return push(s, { id: 0, t: 'g', to: to | 0, k, n, tick: 0 });
}
/** A colonist leaves for district `to` (the caller has removed them; `blob` is their transit record). */
export function pushPerson(s, to, colId, blob) {
  return push(s, { id: 0, t: 'p', to: to | 0, c: colId | 0, b: blob, tick: 0 });
}

/** The record's watermark for a district: the last outbox id it applied. */
export const appliedOf = (rec, dist) => ((rec.outs && rec.outs[dist]) | 0);

/** Apply every entry above the watermark to the record. Returns the number applied. */
export function applyOutbox(rec, s) {
  const tag = cityTagOf(s);
  if (!tag || !rec || (tag.city >>> 0) !== (rec.cityId >>> 0)) return 0;
  if (!rec.outs || typeof rec.outs !== 'object') rec.outs = {};
  const from = tag.dist, mark = appliedOf(rec, from);
  let n = 0, last = mark;
  for (const e of outList(s)) {
    if (e.id <= mark) continue;
    const hour = hourOf(e.tick);
    if (e.t === 'g') {
      const r = roadBetween(rec, from, e.to), days = r ? r.days : 1;
      rec.carts.push({ id: ++rec.seq, from, to: e.to, k: e.k, n: e.n, due: hour + days * 24 });
      balance(rec, e.k, e.n);   // it left the live stock (captured as used); on the road it is the city's again
      ledgerLine(rec, hour, from, 'sent', e.k, e.n);
    } else if (e.t === 'p') {
      if (!rec.people.some((p) => p[0] === e.c)) rec.people.push([e.c, districtOf(rec, e.to) ? e.to : from, e.b]);
      ledgerLine(rec, hour, from, 'moved', null, 1);
    }
    last = e.id; n++;
  }
  if (last > mark) rec.outs[from] = last;
  return n;
}

/** Drop the entries the record already holds (call only with the record that is committed with this state). */
export function pruneOutbox(s, rec) {
  const tag = cityTagOf(s);
  if (!tag || !rec) return 0;
  const mark = appliedOf(rec, tag.dist), o = s.colony.cityOut, before = o.list.length;
  o.list = o.list.filter((e) => e.id > mark);
  return before - o.list.length;
}

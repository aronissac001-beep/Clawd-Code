// The abstract tick (EMBERCROWN-CITY.md 4.3, 4.5, 4.6; step C7.2). Owner M.
//
// Once per game hour, when the live district's clock crosses the hour, abstractTo(rec, s.tick) runs every hour the
// record has not run yet. Each hour, at midnight the roads' daily counts reset and a cut road heals a day; then each
// abstract district (every district but rec.live) in id order:
//   1. production and consumption at its captured rates (rates.js), scaled by adults (production) and people
//      (consumption) against the counts at capture; consumption is clamped by stock (stock is never negative) and a
//      food shortfall is counted in d.hunger;
//   2. at dawn (06:00), the growth or decline step: morale moves toward what food and housing allow; a fed, housed,
//      content district may gain one migrant, a hungry or wretched one may lose one generated person (never below its
//      named people, 4.6);
//   3. carts due at it are unloaded into its stock, then its standing flows load carts, each capped by what the road
//      still carries today and by stock; a cut road carries nothing;
//   4. its inbound arrivals: the hook setInboundStep (C7.6 inbound.js); none until then.
// Carts due at the live district are unloaded into its record stock (the depot's side, C7.4) after the loop.
//
// Purity: abstractHour(rec, hour) reads and writes only the record. Every draw is hash32(cityId, districtId, hour, tag),
// never s.rng, so an hour's result depends on the record and the hour alone (the same in Node and Chromium, whichever
// district is live, however the hours are batched). All amounts are whole numbers; rates accrue in exact 1/24 parts.

import { hash32 } from '../core/rand.js';
import { hourOf, districtOf, ledgerLine, balance } from './record.js';
import { isFood } from './rates.js';

export const DAWN_HOUR = 6;
export const POP_HARD = 200;
export const GROW_PCT = 12, SHRINK_PCT = 25, MORALE_STEP = 5;

let inboundStep = null;
/** C7.6: (rec, d, hour) -> void, step 4 of each abstract district. null: none. */
export function setInboundStep(fn) { inboundStep = typeof fn === 'function' ? fn : null; }

const roll = (rec, d, hour, tag) => hash32(rec.cityId, d.id, hour, tag) % 100;
const sortedKeys = (o) => Object.keys(o).sort();

/** Step 1: one hour of production and consumption. */
function makeAndUse(rec, d, hour) {
  const a = d.adults | 0, p = d.pop | 0, ba = d.rb.a || 1, bp = d.rb.p || 1;
  const effA = Math.min(a, ba + (ba >> 1)), effP = Math.min(p, bp + (bp >> 1));
  for (const k of sortedKeys(d.prod)) {
    const den = 24 * ba, acc = (d.fp[k] || 0) + d.prod[k] * effA, n = Math.floor(acc / den);
    d.fp[k] = acc - n * den;
    if (n > 0) { d.stock[k] = (d.stock[k] || 0) + n; balance(rec, k, n); }
  }
  for (const k of sortedKeys(d.cons)) {
    const den = 24 * bp, acc = (d.fc[k] || 0) + d.cons[k] * effP, want = Math.floor(acc / den);
    d.fc[k] = acc - want * den;
    if (want <= 0) continue;
    const have = d.stock[k] || 0, n = Math.min(want, have);
    if (n > 0) { if (have - n) d.stock[k] = have - n; else delete d.stock[k]; balance(rec, k, -n); }
    if (want > n && isFood(k)) d.hunger += want - n;
  }
}

/** Step 2: the daily growth or decline step (at dawn). */
function growth(rec, d, hour) {
  const fed = d.hunger === 0, housed = d.pop < d.housing;
  const target = Math.max(0, Math.min(100, 50 + (fed ? 10 : -25) + (d.pop <= d.housing ? 5 : -10)));
  d.morale = d.morale < target ? Math.min(target, d.morale + MORALE_STEP) : Math.max(target, d.morale - MORALE_STEP);
  if (fed && housed && d.morale >= 50 && d.pop < POP_HARD && roll(rec, d, hour, 'grow') < GROW_PCT) {
    d.pop++; d.adults++;
    ledgerLine(rec, hour, d.id, 'grew', null, 1);
  } else if ((!fed || d.morale < 20) && d.pop > d.named && roll(rec, d, hour, 'shrink') < SHRINK_PCT) {
    d.pop--;
    if (d.adults > d.namedA) d.adults--;
    if (d.adults > d.pop) d.adults = d.pop;
    ledgerLine(rec, hour, d.id, fed ? 'left' : 'starved', null, 1);
  }
  if (!fed) ledgerLine(rec, hour, d.id, 'short', 'food', d.hunger);
  d.hunger = 0;
}

function unload(rec, id, hour) {
  let w = 0;
  for (const c of rec.carts) {
    if (c.to === id && c.due <= hour) { const d = districtOf(rec, id); if (d) { d.stock[c.k] = (d.stock[c.k] || 0) + c.n; continue; } }
    rec.carts[w++] = c;
  }
  rec.carts.length = w;
}

/** Step 3: carts in, then the district's standing flows out. */
function flows(rec, d, hour) {
  unload(rec, d.id, hour);
  for (const f of rec.flows) {
    if (f.from !== d.id || f.to === d.id || !districtOf(rec, f.to)) continue;
    const r = rec.roads.find((x) => (x.a === f.from && x.b === f.to) || (x.a === f.to && x.b === f.from));
    if (!r || r.cut > 0) continue;
    const acc = (f.f || 0) + f.perDay, want = Math.floor(acc / 24);
    f.f = acc - want * 24;
    const n = Math.min(want, Math.max(0, r.cap - r.used), d.stock[f.kind] || 0);
    if (n <= 0) continue;
    const left = d.stock[f.kind] - n;
    if (left) d.stock[f.kind] = left; else delete d.stock[f.kind];
    r.used += n;
    rec.carts.push({ id: ++rec.seq, from: d.id, to: f.to, k: f.kind, n, due: hour + r.days * 24 });
  }
}

/** Run one abstract hour on the record (in place). */
export function abstractHour(rec, hour) {
  if (hour % 24 === 0) for (const r of rec.roads) { r.used = 0; if (r.cut > 0) r.cut--; }
  for (const d of rec.districts) {
    if (d.id === rec.live) continue;
    makeAndUse(rec, d, hour);
    if (hour % 24 === DAWN_HOUR) growth(rec, d, hour);
    flows(rec, d, hour);
    if (inboundStep) inboundStep(rec, d, hour);
  }
  unload(rec, rec.live, hour);
  rec.hr = hour;
  return rec;
}

/** Run every hour after rec.hr up to the hour of `tick`, then set the city clock. Returns the hours run. */
export function abstractTo(rec, tick) {
  const to = hourOf(tick);
  let n = 0;
  for (let h = rec.hr + 1; h <= to; h++) { abstractHour(rec, h); n++; }
  rec.tick = tick | 0;
  return n;
}

// The city record (EMBERCROWN-CITY.md 4.1, 4.2, H12, H13; step C7.2). Owner M.
//
// A city is 1-6 districts (4-adjacent world regions); each district is a full hold with its own slot. The record ties
// them together: one shared clock, city-wide colonist ids, the districts' abstract ledgers, roads, standing flows, carts
// on the road and a 32-line city ledger. It lives in the IndexedDB store `city` (A, C7.1) and is embedded in backups.
// A single hold has no record (H13); it is made when the second district is founded (C7.5).
//
//   { v: 1, cityId, wid, name, type, second, capital, live, tick, hr,
//     next: { col },                         city-wide colonist ids (4.6)
//     districts: [District],                 id order (ids are 1..n, never reused)
//     roads: [{ a, b, kind, cap, days, cut, used }],   used: goods moved today (reset at midnight)
//     flows: [{ from, to, kind, perDay, f }],          f: the flow's 1/24 remainder
//     carts: [{ id, from, to, k, n, due }],            due: the abstract hour it arrives
//     seq,                                    the last cart id
//     people: [[id, districtId, blob]], threat: { know, civ }, polity, rngStory,   the sync fields (4.2; C7.3 fills)
//     bal: { kind: n },                       net goods made less used less lost, city-wide (the drift check)
//     ledger: [[hour, districtId, what, kind, n]] }    the newest LEDGER_MAX lines
//
//   District = { id, rx, ry, slot, mapW, role, name, pop, adults, named, namedA, housing, jobs, stock, prod, cons,
//                rb: { a, p }, fp, fc, wealth, defence, morale, hunger, reeve, lastLive, inbound, circles, hist, snap }
//     prod / cons: whole units per day by kind (rates.js); rb: adults and people when they were captured; fp / fc: the
//     1/(24 x rb) remainders of production and consumption; named / namedA: named people and named adults (the growth
//     step never takes the count below them, 4.6); hist: the last 10 days' net stock deltas (rates.js); snap: the stock
//     at the last dawn while live.
//
// Determinism: nothing here draws. Every list is kept in a fixed order (districts by id, roads and flows as added),
// and cityHash is a sorted-key hash, so the same commands give the same hash in Node and Chromium.

import { hashString } from '../core/rand.js';
import { TICKS_PER_HOUR } from '../core/time.js';

export const CITY_V = 1;
export const MAX_DISTRICTS = 6;
export const LEDGER_MAX = 32;
export const DISTRICT_ROLES = Object.freeze(['district', 'stronghold']);
/** Road kinds (4.9): goods a day each road carries, and days per region of distance. */
export const ROAD_KINDS = Object.freeze({
  track: { cap: 20, days: 2 }, road: { cap: 60, days: 1 }, paved: { cap: 150, days: 1 },
  tunnel: { cap: 60, days: 1 }, cartway: { cap: 400, days: 1 },
});

export const hourOf = (tick) => Math.floor((tick | 0) / TICKS_PER_HOUR);
const nat = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
const bag = (o) => {
  const out = {};
  if (o && typeof o === 'object') for (const k of Object.keys(o).sort()) { const n = nat(o[k]); if (n) out[k] = n; }
  return out;
};

/** A new district entry (counts start empty; rates.captureDistrict fills them from the live hold). */
export function makeDistrict({ id, rx = 0, ry = 0, slot = null, mapW = 128, role = 'district', name = '' } = {}) {
  if (!(id > 0)) throw new Error('city: a district needs an id > 0');
  return {
    id: id | 0, rx: rx | 0, ry: ry | 0, slot, mapW: mapW | 0, role: DISTRICT_ROLES.includes(role) ? role : 'district', name: String(name),
    pop: 0, adults: 0, named: 0, namedA: 0, housing: 0, jobs: {}, stock: {}, prod: {}, cons: {},
    rb: { a: 0, p: 0 }, fp: {}, fc: {}, wealth: 0, defence: 0, morale: 50, hunger: 0,
    reeve: null, lastLive: -1, inbound: [], circles: {}, hist: [], snap: null,
  };
}

/** A new city record. `capital` is the first district's id; that district is live. */
export function makeCityRecord({ cityId, wid = null, name = '', tick = 0, nextCol = 1, capital = 1, type = null } = {}) {
  if (cityId === undefined || cityId === null || cityId === '') throw new Error('city: a record needs a cityId');
  return {
    v: CITY_V, cityId, wid, name: String(name), type, second: null, capital: capital | 0, live: capital | 0,
    tick: tick | 0, hr: hourOf(tick),
    next: { col: Math.max(1, nextCol | 0) },
    districts: [], roads: [], flows: [], carts: [], seq: 0,
    people: [], threat: { know: null, civ: null }, polity: null, rngStory: null,
    bal: {}, ledger: [], outs: {},
  };
}

export const districtOf = (rec, id) => (rec && rec.districts.find((d) => d.id === id)) || null;
export const liveDistrict = (rec) => districtOf(rec, rec.live);
export const abstractDistricts = (rec) => rec.districts.filter((d) => d.id !== rec.live);

/** Add a district (ids ascending; at most MAX_DISTRICTS). Returns it. */
export function addDistrict(rec, opts) {
  if (rec.districts.length >= MAX_DISTRICTS) throw new Error('city: at most 6 districts');
  const id = opts.id || (rec.districts.reduce((m, d) => Math.max(m, d.id), 0) + 1);
  if (districtOf(rec, id)) throw new Error(`city: district ${id} exists`);
  const d = makeDistrict({ ...opts, id });
  rec.districts.push(d);
  rec.districts.sort((x, y) => x.id - y.id);
  return d;
}

const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const roadBetween = (rec, a, b) => rec.roads.find((r) => pairKey(r.a, r.b) === pairKey(a, b)) || null;

/** Add or rebuild the road between two districts. */
export function setRoad(rec, a, b, kind = 'track', days = null) {
  const row = ROAD_KINDS[kind] || ROAD_KINDS.track;
  const r = roadBetween(rec, a, b);
  const out = { a: Math.min(a, b), b: Math.max(a, b), kind: ROAD_KINDS[kind] ? kind : 'track', cap: row.cap, days: Math.max(1, days === null ? row.days : days | 0), cut: r ? r.cut : 0, used: r ? r.used : 0 };
  if (r) Object.assign(r, out); else rec.roads.push(out);
  return roadBetween(rec, a, b);
}

/** Set a standing flow (perDay 0 removes it). Flows keep the order they were first set in. */
export function setFlow(rec, from, to, kind, perDay) {
  const i = rec.flows.findIndex((f) => f.from === from && f.to === to && f.kind === kind);
  const n = nat(perDay);
  if (!n) { if (i >= 0) rec.flows.splice(i, 1); return null; }
  if (i >= 0) { rec.flows[i].perDay = n; return rec.flows[i]; }
  const f = { from, to, kind, perDay: n, f: 0 };
  rec.flows.push(f);
  return f;
}

/** One city ledger line: [hour, districtId, what, kind, n]; the newest LEDGER_MAX are kept. */
export function ledgerLine(rec, hour, districtId, what, kind = null, n = 0) {
  rec.ledger.push([hour, districtId, what, kind, n]);
  if (rec.ledger.length > LEDGER_MAX) rec.ledger.splice(0, rec.ledger.length - LEDGER_MAX);
}

/** Add `n` (signed) to the city's net made-less-used balance of `kind` (the drift check). */
export function balance(rec, kind, n) {
  if (!n) return;
  const v = (rec.bal[kind] || 0) + n;
  if (v) rec.bal[kind] = v; else delete rec.bal[kind];
}

/** All goods the city holds: district stocks plus carts on the road, by kind. */
export function cityGoods(rec) {
  const out = {};
  for (const d of rec.districts) for (const k of Object.keys(d.stock)) out[k] = (out[k] || 0) + d.stock[k];
  for (const c of rec.carts) out[c.k] = (out[c.k] || 0) + c.n;
  return out;
}

/** Fill defaults on a loaded record (older or hand-made). Returns the record, or null for anything that is not one. */
export function normalizeCity(rec) {
  if (!rec || typeof rec !== 'object' || !rec.v || !Array.isArray(rec.districts)) return null;
  const base = makeCityRecord({ cityId: rec.cityId === undefined ? 'city' : rec.cityId, tick: rec.tick | 0 });
  for (const k of Object.keys(base)) if (rec[k] === undefined) rec[k] = base[k];
  if (!rec.next || typeof rec.next !== 'object') rec.next = { col: 1 };
  if (rec.hr === undefined || rec.hr === null) rec.hr = hourOf(rec.tick);
  rec.districts = rec.districts.map((d) => {
    const m = makeDistrict({ id: d.id, rx: d.rx, ry: d.ry, slot: d.slot, mapW: d.mapW, role: d.role, name: d.name });
    for (const k of Object.keys(m)) if (d[k] !== undefined) m[k] = d[k];
    m.stock = bag(m.stock); m.prod = bag(m.prod); m.cons = bag(m.cons);
    return m;
  }).sort((x, y) => x.id - y.id);
  if (!districtOf(rec, rec.live)) rec.live = rec.districts.length ? rec.districts[0].id : 0;
  if (rec.ledger.length > LEDGER_MAX) rec.ledger.splice(0, rec.ledger.length - LEDGER_MAX);
  return rec;
}

export const cloneCity = (rec) => JSON.parse(JSON.stringify(rec));

function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
}
/** A u32 hash of the whole record (sorted keys): the same record gives the same hash in any engine. */
export const cityHash = (rec) => hashString(stable(rec));

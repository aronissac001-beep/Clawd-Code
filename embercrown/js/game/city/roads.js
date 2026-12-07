// World-map roads between districts (EMBERCROWN-CITY.md 4.9, 4.8 tunnels; step C7.6). Owner M.
//
// A road between two district regions is a CITY PROJECT: goods paid up front from one district's ledger stock, then
// labour drawn each midnight from the two districts' abstract adults, until the work is done and the road
// (record.js setRoad) opens or is upgraded. The kind sets capacity and speed (record.js ROAD_KINDS).
//
// A raid can CUT a road (rec.roads[i].cut = days): abstract.js and flows.js move nothing along a cut road, so standing
// flows stop. The cut heals a day each midnight (abstract.js: the road crews' own slow mending) unless it is cleared
// sooner, by a squad (clearRoad) or by paying for a repair (repairRoad). A tunnel runs in the deep levels: hosts cannot
// cut it.
//
// Saved state (lazy, in the record): rec.works = [{ a, b, kind, left }] (left: labour still owed, in adult-days).
// Determinism: no draws; projects in the order they were started; goods kinds sorted.
// The numbers here are data; G may move ROAD_WORK to js/data/city/ (request).

import { districtOf, roadBetween, setRoad, ledgerLine, balance, ROAD_KINDS } from './record.js';

export const CUT_DAYS = 5;
/** Per road kind: goods paid when the project starts, and labour in adult-days. */
export const ROAD_WORK = Object.freeze({
  track: Object.freeze({ cost: Object.freeze({ wood: 10 }), work: 20 }),
  road: Object.freeze({ cost: Object.freeze({ stone: 40 }), work: 60 }),
  paved: Object.freeze({ cost: Object.freeze({ block: 60 }), work: 120 }),
  tunnel: Object.freeze({ cost: Object.freeze({}), work: 240 }),
  cartway: Object.freeze({ cost: Object.freeze({ block: 80, wood: 40 }), work: 200 }),
});
/** A repair costs this share (percent) of the road kind's goods. */
export const REPAIR_PCT = 25;
/** Adults per adult-day of road labour each district gives (a quarter of its adults). */
export const LABOUR_DIV = 4;

const ROLES_DEEP = new Set(['stronghold']);
const adjacent = (p, q) => Math.abs(p.rx - q.rx) + Math.abs(p.ry - q.ry) === 1;

export const worksOf = (rec) => (Array.isArray(rec.works) ? rec.works : (rec.works = []));

/** Why a road of `kind` between districts a and b cannot be started, else null. */
export function roadRefusal(rec, a, b, kind, from = a, techs = null) {
  const A = districtOf(rec, a), B = districtOf(rec, b), row = ROAD_WORK[kind];
  if (!A || !B || a === b) return 'There is no such district.';
  if (!row || !ROAD_KINDS[kind]) return 'There is no such road.';
  if (!adjacent(A, B)) return 'Roads join neighbouring districts only.';
  if (kind === 'cartway' && !(techs && techs.includes('cartways'))) return 'A cartway needs Cartways (Gearwork).';
  if (kind === 'tunnel' && !(ROLES_DEEP.has(A.role) || A.deep) && !(ROLES_DEEP.has(B.role) || B.deep)) return 'A tunnel needs a stronghold or a deep district at one end.';
  const r = roadBetween(rec, a, b);
  if (r && r.kind === kind) return 'That road is already built.';
  if (worksOf(rec).some((w) => (w.a === Math.min(a, b) && w.b === Math.max(a, b)))) return 'Work on that road has already begun.';
  const F = districtOf(rec, from);
  if (!F) return 'There is no such district.';
  for (const k of Object.keys(row.cost).sort()) if ((F.stock[k] || 0) < row.cost[k]) return `Not enough ${k}.`;
  return null;
}

/** Start a road project: pay its goods from district `from` (a or b). Returns { ok, reason }. */
export function startRoad(rec, a, b, kind, from = a, techs = null) {
  const why = roadRefusal(rec, a, b, kind, from, techs);
  if (why) return { ok: false, reason: why };
  const F = districtOf(rec, from), row = ROAD_WORK[kind];
  for (const k of Object.keys(row.cost).sort()) {
    const n = row.cost[k], left = F.stock[k] - n;
    if (left > 0) F.stock[k] = left; else delete F.stock[k];
    balance(rec, k, -n);
  }
  worksOf(rec).push({ a: Math.min(a, b), b: Math.max(a, b), kind, left: row.work });
  ledgerLine(rec, rec.hr, from, 'roadwork', kind, row.work);
  return { ok: true };
}

/** One day of road labour (abstract.js midnight via inbound.js). Returns roads finished. */
export function roadWorkDay(rec, hour) {
  if (!Array.isArray(rec.works) || !rec.works.length) return 0;
  const W = rec.works;
  let done = 0, w = 0;
  for (const p of W) {
    const A = districtOf(rec, p.a), B = districtOf(rec, p.b);
    if (!A || !B) continue;   // a district gone: the project lapses
    p.left -= Math.max(1, Math.floor(((A.adults | 0) + (B.adults | 0)) / LABOUR_DIV));
    if (p.left <= 0) { setRoad(rec, p.a, p.b, p.kind); const r = roadBetween(rec, p.a, p.b); r.cut = 0; ledgerLine(rec, hour, p.a, 'road', p.kind, p.b); done++; continue; }
    W[w++] = p;
  }
  W.length = w;
  return done;
}

/** A raid cuts the road between a and b for `days` (a tunnel cannot be cut). Returns true when it was cut. */
export function cutRoad(rec, a, b, days = CUT_DAYS, hour = rec.hr) {
  const r = roadBetween(rec, a, b);
  if (!r || r.kind === 'tunnel' || !(days > 0)) return false;
  r.cut = Math.max(r.cut | 0, days | 0);
  ledgerLine(rec, hour, a, 'cut', r.kind, b);
  return true;
}

/** A squad clears the cut road at once. Returns true when it was cut. */
export function clearRoad(rec, a, b, hour = rec.hr) {
  const r = roadBetween(rec, a, b);
  if (!r || !(r.cut > 0)) return false;
  r.cut = 0;
  ledgerLine(rec, hour, a, 'cleared', r.kind, b);
  return true;
}

/** Goods a repair of the road costs. */
export function repairCost(kind) {
  const row = ROAD_WORK[kind] || ROAD_WORK.track, out = {};
  for (const k of Object.keys(row.cost).sort()) out[k] = Math.max(1, Math.ceil((row.cost[k] * REPAIR_PCT) / 100));
  return out;
}

/** Repair a cut road at once, paying from district `from`. Returns { ok, reason }. */
export function repairRoad(rec, a, b, from = a) {
  const r = roadBetween(rec, a, b), F = districtOf(rec, from);
  if (!r || !(r.cut > 0)) return { ok: false, reason: 'That road is open.' };
  if (!F || (from !== a && from !== b)) return { ok: false, reason: 'There is no such district.' };
  const cost = repairCost(r.kind);
  for (const k of Object.keys(cost)) if ((F.stock[k] || 0) < cost[k]) return { ok: false, reason: `Not enough ${k}.` };
  for (const k of Object.keys(cost)) { const left = F.stock[k] - cost[k]; if (left > 0) F.stock[k] = left; else delete F.stock[k]; balance(rec, k, -cost[k]); }
  r.cut = 0;
  ledgerLine(rec, rec.hr, from, 'repaired', r.kind, from === a ? b : a);
  return { ok: true };
}

/** The Districts sheet: roads with their state, and projects with the labour left. */
export function roadsSheet(rec) {
  return {
    roads: rec.roads.map((r) => ({ a: r.a, b: r.b, kind: r.kind, cap: r.cap, days: r.days, cut: r.cut | 0, open: !(r.cut > 0) })),
    works: worksOf(rec).map((p) => ({ a: p.a, b: p.b, kind: p.kind, left: p.left })),
  };
}

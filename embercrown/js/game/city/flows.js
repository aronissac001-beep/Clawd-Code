// Depots and flows, the record side (EMBERCROWN-CITY.md 4.5, 4.2 "Crash safety", 4.9; step C7.4). Owner M.
// The map side is js/game/work/depot.js (E).
//
// While a district is live, its entry's `stock` in the record is its depot ledger: goods that left its map by the
// depot, and goods that carts brought to it (abstract.js unloads carts due at the live district there).
//   syncDepot(rec, s)  the bridge, run whenever the record is written with the live hold (each hour the live clock
//                      crosses, every save, every switch; C7.3 calls it):
//                        1. every depot log line of s with an id above rec.depot.ack is applied to the live entry's
//                           stock (n > 0 in, n < 0 out), in id order, and the ack moves to it: exactly once, however
//                           often it runs, and a record older than the hold (a pagehide quick-save) catches up;
//                        2. goods in the live entry's stock that the depot does not itself send (depot.js
//                           depotSendsKind) and that no standing
//                           flow takes from the live district are moved to the depot's `inn` (to be set down as
//                           stacks), at most what the room around the depot holds, each as a log line [id, k, -n]
//                           acked at once.
//                      Each move books the city balance (record.js balance), so cityGoods - bal never drifts.
//   trimDepot(s, rec)  drops log lines the record has acked; call it only after the transaction that wrote the record
//                      has committed (a line dropped before that could be lost by a kill).
//   liveFlowHour(rec, hour)  the live district's standing flows, as abstract.js runs them for abstract districts: from
//                      its depot stock, capped by what the road still carries today and by stock; a cut road carries
//                      nothing. advanceCity(rec, tick) runs abstractHour and then liveFlowHour for each hour.
//   orderGoods(rec, from, to, kind, n)  a one-off cart, capped the same way.
//   flowView(rec)      the Districts sheet: per flow its daily share of the road and its shortfall, per road its load.
//
// Determinism: no draws; flows in the order they were set, kinds sorted, log lines in id order.

import { hourOf, districtOf, liveDistrict, ledgerLine, balance } from './record.js';
import { abstractHour } from './abstract.js';
import { stackLimit } from '../work/items.js';
import { depotSendsKind } from '../work/depot.js';

const roadOf = (rec, a, b) => rec.roads.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)) || null;
const sub = (d, k, n) => { const v = (d.stock[k] || 0) - n; if (v > 0) d.stock[k] = v; else delete d.stock[k]; };
const add = (d, k, n) => { if (n > 0) d.stock[k] = (d.stock[k] || 0) + n; };

/** The record's depot ack, made on first use (record.js normalizeCity keeps unknown fields). */
export function depotAck(rec) {
  if (!rec.depot || typeof rec.depot !== 'object') rec.depot = { ack: 0 };
  return rec.depot;
}

/** Kinds the live district sends away: the depot's send list and every standing flow out of it. */
function outgoing(rec, s, kinds) {
  const out = new Set();
  for (const f of rec.flows) if (f.from === rec.live) out.add(f.kind);
  for (const k of kinds) if (depotSendsKind(s, k)) out.add(k);
  return out;
}

/** Apply the hold's depot log to the record, then hand arrivals to the depot. Returns { applied, pulled }. */
export function syncDepot(rec, s) {
  const d = liveDistrict(rec);
  const dep = s.colony && s.colony.depot;
  const ack = depotAck(rec);
  if (!d || !dep) return { applied: 0, pulled: 0 };
  if (dep.seq < ack.ack) dep.seq = ack.ack;          // a hold older than its record (never by design): no id reuse
  const hour = rec.hr;
  let applied = 0, pulled = 0;
  for (const [id, k, n] of dep.log) {
    if (id <= ack.ack) continue;
    if (n > 0) { add(d, k, n); balance(rec, k, n); ledgerLine(rec, hour, d.id, 'depot', k, n); }
    else if (n < 0) { const m = Math.min(-n, d.stock[k] || 0); sub(d, k, m); balance(rec, k, -m); }
    ack.ack = id;
    applied++;
  }
  // arrivals: what fits around the depot, kinds in sorted order
  if (dep.b >= 0) {
    const skip = outgoing(rec, s, Object.keys(d.stock));
    let room = dep.room | 0;
    for (const k of Object.keys(d.stock).sort()) {
      if (room <= 0) break;
      if (skip.has(k)) continue;
      const lim = stackLimit(k), n = Math.min(d.stock[k], room * lim);
      if (n <= 0) continue;
      room -= Math.ceil(n / lim);
      const id = ++dep.seq;
      dep.log.push([id, k, -n]);
      dep.inn.push([k, n]);
      sub(d, k, n); balance(rec, k, -n);
      ack.ack = id;
      pulled += n;
    }
    dep.room = room;
  }
  return { applied, pulled };
}

/** Drop the depot log lines the record has acked (after its write committed). Returns lines dropped. */
export function trimDepot(s, rec) {
  const dep = s.colony && s.colony.depot;
  if (!dep || !rec.depot) return 0;
  const a = rec.depot.ack, n0 = dep.log.length;
  dep.log = dep.log.filter((e) => e[0] > a);
  return n0 - dep.log.length;
}

/** Load one cart of up to `want` from district d to `to`; capped by the road today and by stock. Returns units sent. */
function load(rec, d, to, k, want, hour) {
  const r = roadOf(rec, d.id, to);
  if (!r || r.cut > 0 || !districtOf(rec, to)) return 0;
  const n = Math.min(want, Math.max(0, r.cap - r.used), d.stock[k] || 0);
  if (n <= 0) return 0;
  sub(d, k, n);
  r.used += n;
  rec.carts.push({ id: ++rec.seq, from: d.id, to, k, n, due: hour + r.days * 24 });
  return n;
}

/** One hour of the live district's standing flows (from its depot stock). */
export function liveFlowHour(rec, hour) {
  const d = liveDistrict(rec);
  if (!d) return 0;
  let sent = 0;
  for (const f of rec.flows) {
    if (f.from !== d.id || f.to === d.id) continue;
    const r = roadOf(rec, f.from, f.to);
    if (!r || r.cut > 0 || !districtOf(rec, f.to)) continue;
    const acc = (f.f || 0) + f.perDay, want = Math.floor(acc / 24);
    f.f = acc - want * 24;
    if (want > 0) sent += load(rec, d, f.to, f.kind, want, hour);
  }
  return sent;
}

/** abstractTo with the live district's flows: each hour after rec.hr up to the hour of `tick`. Returns hours run. */
export function advanceCity(rec, tick) {
  const to = hourOf(tick);
  let n = 0;
  for (let h = rec.hr + 1; h <= to; h++) { abstractHour(rec, h); liveFlowHour(rec, h); n++; }
  rec.tick = tick | 0;
  return n;
}

/** A one-off order: up to n of `kind` from district `from` to `to`, as one cart. Returns units sent (0: none). */
export function orderGoods(rec, from, to, kind, n) {
  const d = districtOf(rec, from);
  if (!d || from === to || !(n > 0)) return 0;
  const got = load(rec, d, to, kind, Math.floor(n), rec.hr);
  if (got) ledgerLine(rec, rec.hr, from, 'order', kind, got);
  return got;
}

/** Districts sheet rows: flows with their daily road share and shortfall, roads with their load. */
export function flowView(rec) {
  const roads = rec.roads.map((r) => ({ a: r.a, b: r.b, kind: r.kind, cap: r.cap, cut: r.cut, want: 0, used: r.used }));
  const flows = [];
  for (const f of rec.flows) {
    const r = roadOf(rec, f.from, f.to);
    const rv = r ? roads[rec.roads.indexOf(r)] : null;
    const free = !rv || rv.cut > 0 ? 0 : Math.max(0, rv.cap - rv.want);
    const carried = Math.min(f.perDay, free);
    if (rv) rv.want += f.perDay;
    const from = districtOf(rec, f.from);
    const stock = from ? from.stock[f.kind] || 0 : 0;
    const why = !r ? 'no road' : r.cut > 0 ? 'road cut' : carried < f.perDay ? 'road full' : stock < f.perDay ? 'low stock' : null;
    flows.push({ from: f.from, to: f.to, kind: f.kind, perDay: f.perDay, carried, short: f.perDay - carried, why });
  }
  return { flows, roads };
}

// The power drive (owner B; EMBERCROWN-CITY.md 8.4, H27, Stage C8.2).
//
//   Parts are finished buildings with a row in the POWER table (js/data/structures/utility.js, C8.1):
//     sources    make > 0: water wheel 10 and Mill Race 10 (x the river's flow), windmill 6 (open sky, x the wind),
//                treadwheel 4 (while someone walks it: a colonist's current toil is { t: 'tread', b: its id }; E's
//                giver, C8.3 or later; an ox counts the same way when it walks one)
//     carriers   carry: 'line' (axle: links only along its axis, rot 0/2 north-south, 1/3 east-west),
//                       'box'  (gearbox: links on all four sides and to the part directly above or below it)
//     consumers  use > 0: trip hammer 8, powered bellows 4, millstone drive 6, saw 6, pump 5, ...
//   Links: two parts link when their footprints touch side by side on one level (or, for a gearbox, the voxel straight
//   above or below it is covered by the other part) and both ends accept that side. A machine (a source or consumer) has no
//   axis: it accepts every side and the vertical. Machines link only through carriers: two machines side by side with no
//   shaft between them are not joined (an old water wheel beside an old pump stays on its old rule, so old saves hold).
//   A network is a linked group of at least two parts with at least one carrier (union-find, ids in bld order).
//     make  sum of its sources' output this hour; use  sum of its consumers' need
//     share min(100, floor(make x 100 / use)) (0 with no make): overload slows every consumer of the network pro rata.
//   Cost: rebuilt only when a structure is built or removed (BUS.built, BUS.removed), when s.bld changes length, on load
//   (the cache is runtime, per state object) or by markPowerDirty; source outputs are re-read once a game hour. At most
//   POWER_MAX parts take part (in bld order). Runtime only: nothing is saved, everything is a pure function of saved state.
//   Old saves: no carriers exist before the Works era (gated on POWER), so no network exists, every bench keeps the
//   25 % "within 6 tiles of a water wheel" rule (legacyWheelPct) and every pump keeps its old wheel rule (pumps.js).

import { TICKS_PER_HOUR } from '../core/time.js';
import { BUS } from '../core/bus.js';
import { structDef, sizeOf } from './defs.js';
import { POWER } from '../../data/structures/utility.js';
import { weatherV2, weatherKind, skyOpen } from './weather.js';
import { idx } from '../core/grid.js';

export { POWER };
export const POWER_MAX = 1000;
export const LEGACY = Object.freeze({ wheelR: 6, pct: 25 });   // the waterwheel row's 'work.bench' near mod (old saves)

const row = (b) => (b && b.st === 'done' ? POWER[b.def] || null : null);
export const isPowerPart = (b) => !!row(b);
export const isCarrier = (b) => { const r = row(b); return !!(r && r.carry); };
const key = (x, y, z) => ((z & 63) * 4096 + (y & 4095)) * 4096 + (x & 4095);

/** Footprint [x0, y0, x1, y1] (inclusive) of a building. */
export function footprint(b) {
  const [w, h] = sizeOf(structDef(b.def), b.rot | 0);
  return [b.x, b.y, b.x + w - 1, b.y + h - 1];
}
/** Does part b accept a link on side d (0 N, 1 E, 2 S, 3 W, 4 up, 5 down)? */
export function accepts(b, d) {
  const r = row(b);
  if (!r) return false;
  if (r.carry === 'line') return d < 4 && (d & 1) === ((b.rot | 0) & 1);
  return true;   // a gearbox and every machine accept all sides
}
/** Do parts a and b link (symmetric)? Exported for tests (the brute-force flood uses its own geometry). */
export function linked(a, b) {
  if (a === b || !row(a) || !row(b)) return false;
  if (!isCarrier(a) && !isCarrier(b)) return false;   // machines link only through a carrier
  const za = a.z | 0, zb = b.z | 0, [ax0, ay0, ax1, ay1] = footprint(a), [bx0, by0, bx1, by1] = footprint(b);
  if (za === zb) {
    const oy = ay0 <= by1 && by0 <= ay1, ox = ax0 <= bx1 && bx0 <= ax1;
    if (oy && ax1 + 1 === bx0) return accepts(a, 1) && accepts(b, 3);
    if (oy && bx1 + 1 === ax0) return accepts(a, 3) && accepts(b, 1);
    if (ox && ay1 + 1 === by0) return accepts(a, 2) && accepts(b, 0);
    if (ox && by1 + 1 === ay0) return accepts(a, 0) && accepts(b, 2);
    return false;
  }
  if (Math.abs(za - zb) !== 1) return false;
  // vertical: a gearbox and the part covering the voxel straight above or below it
  const box = row(a).carry === 'box' ? a : row(b).carry === 'box' ? b : null;
  if (!box) return false;
  const o = box === a ? b : a, [ox0, oy0, ox1, oy1] = footprint(o);
  if (box.x < ox0 || box.x > ox1 || box.y < oy0 || box.y > oy1) return false;
  const up = (o.z | 0) > (box.z | 0);
  return accepts(box, up ? 4 : 5) && accepts(o, up ? 5 : 4);
}

// ---- source output (re-read once a game hour) ------------------------------------------------------------------------
/** Flow percent of the river: half in a drought, none while the water is frozen (cold snap, blizzard). */
export function flowPct(s) {
  const k = weatherKind(s);
  return k === 'drought' ? 50 : k === 'coldsnap' || k === 'blizzard' ? 0 : 100;
}
/** Wind percent: 50 in a calm to 150 in a gale (v2 weather), else 100. */
export function windPct(s) {
  const w = weatherV2(s);
  return w && w.wind ? 50 + Math.floor(((w.wind[1] | 0) * 100) / 255) : 100;
}
/** Someone walks the treadwheel now: a living colonist (or animal) whose current toil is { t: 'tread', b: b.id }. */
export function treadWalked(s, b) {
  const on = (a) => { const j = a && a.job; if (!j || !j.toils || !(j.i < j.toils.length)) return false; const t = j.toils[j.i]; return !!t && t.t === 'tread' && t.b === b.id; };
  for (const c of s.col || []) if (!(c.hp && c.hp.dead) && on(c)) return true;
  for (const a of s.anim || []) if (a && on(a)) return true;
  return false;
}
/** A source's output now (0 for a consumer or carrier). */
export function sourceMake(s, b) {
  const r = row(b);
  if (!r || !(r.make > 0)) return 0;
  if (b.def === 'waterwheel' || b.def === 'millrace') return Math.floor((r.make * flowPct(s)) / 100);
  if (b.def === 'windmill') {
    let open = true;
    try { open = !s.L || !s.L.terrain ? true : skyOpen(s, idx(b.x, b.y, b.z | 0)); } catch { open = true; }
    return open ? Math.floor((r.make * windPct(s)) / 100) : 0;
  }
  if (b.def === 'treadwheel') return treadWalked(s, b) ? r.make : 0;
  return r.make;
}

// ---- networks --------------------------------------------------------------------------------------------------------
const CACHE = new WeakMap();   // s -> { dirty, len, hour, parts, of: Map(bId -> net), nets }
/** Mark the topology stale (BUS hooks call it; tests and scenes that edit s.bld directly may too). */
export function markPowerDirty(s) { const c = CACHE.get(s); if (c) c.dirty = true; }

/** Union-find over the power parts: [{ id, parts: [bId], carriers, sources: [bId], consumers: [bId] }] in first-id order. */
export function buildTopology(s) {
  const parts = [];
  for (const b of s.bld) if (b && row(b)) { parts.push(b); if (parts.length >= POWER_MAX) break; }
  const n = parts.length, par = new Int32Array(n);
  for (let k = 0; k < n; k++) par[k] = k;
  const find = (k) => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
  const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } };
  // voxel -> part index, for neighbour lookups (a part covers its footprint on its level)
  const at = new Map();
  for (let k = 0; k < n; k++) {
    const [x0, y0, x1, y1] = footprint(parts[k]), z = parts[k].z | 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) at.set(key(x, y, z), k);
  }
  const DXS = [0, 1, 0, -1], DYS = [-1, 0, 1, 0];
  for (let k = 0; k < n; k++) {
    const b = parts[k], [x0, y0, x1, y1] = footprint(b), z = b.z | 0, seen = new Set();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      for (let d = 0; d < 4; d++) {
        const j = at.get(key(x + DXS[d], y + DYS[d], z));
        if (j !== undefined && j !== k && !seen.has(j)) { seen.add(j); if (linked(b, parts[j])) unite(k, j); }
      }
      for (const dz of [1, -1]) {
        if (z + dz < 0) continue;
        const j = at.get(key(x, y, z + dz));
        if (j !== undefined && !seen.has(j)) { seen.add(j); if (linked(b, parts[j])) unite(k, j); }
      }
    }
  }
  const groups = new Map();
  for (let k = 0; k < n; k++) { const r = find(k); let g = groups.get(r); if (!g) groups.set(r, (g = [])); g.push(k); }
  const nets = [];
  for (const [, g] of [...groups].sort((a, b) => a[0] - b[0])) {
    if (g.length < 2) continue;
    const carriers = g.filter((k) => isCarrier(parts[k])).length;
    if (!carriers) continue;
    const ids = g.map((k) => parts[k].id);
    nets.push({
      id: nets.length, parts: ids, carriers,
      sources: g.filter((k) => (POWER[parts[k].def].make | 0) > 0).map((k) => parts[k].id),
      consumers: g.filter((k) => (POWER[parts[k].def].use | 0) > 0).map((k) => parts[k].id),
    });
  }
  return nets;
}

const byId = (s, id) => { const b = s.bld[id]; return b && b.id === id ? b : s.bld.find((o) => o && o.id === id) || null; };
function loads(s, nets) {
  for (const n of nets) {
    let make = 0, use = 0;
    for (const id of n.sources) make += sourceMake(s, byId(s, id));
    for (const id of n.consumers) { const b = byId(s, id); use += b ? POWER[b.def].use | 0 : 0; }
    n.make = make; n.use = use;
    n.share = use > 0 ? Math.min(100, Math.floor((make * 100) / use)) : make > 0 ? 100 : 0;
    n.load = make > 0 ? Math.min(999, Math.floor((use * 100) / make)) : use > 0 ? 999 : 0;   // % of what it makes in use (the overlay)
  }
}

/** The networks now: { nets, of: Map(bId -> net) }. Cached; rebuilt only on change, loads once a game hour. */
export function powerNets(s) {
  const hour = Math.floor((s.tick | 0) / TICKS_PER_HOUR), len = s.bld.length;
  let c = CACHE.get(s);
  if (!c || c.dirty || c.len !== len) {
    const nets = buildTopology(s), of = new Map();
    for (const n of nets) for (const id of n.parts) of.set(id, n);
    c = { dirty: false, len, hour: -1, nets, of };
    CACHE.set(s, c);
  }
  if (c.hour !== hour) { loads(s, c.nets); c.hour = hour; }
  return c;
}
/** The network a part is in, or null. */
export const netOf = (s, b) => (b && row(b) ? powerNets(s).of.get(b.id) || null : null);
/** A consumer's share of its need (0-100), or -1 when it is not in a network. */
export function powerShare(s, b) { const n = netOf(s, b); return n ? n.share : -1; }

/** Does consumer c serve bench b (its own row, or a bench of a served id whose footprint touches c's on its level)? */
export function serves(c, b) {
  const r = row(c);
  if (!r || !r.serves || !b || !r.serves.includes(b.def)) return false;
  if (c === b) return true;
  if ((c.z | 0) !== (b.z | 0)) return false;
  const [cx0, cy0, cx1, cy1] = footprint(c), [bx0, by0, bx1, by1] = footprint(b);
  return cx0 <= bx1 + 1 && bx0 <= cx1 + 1 && cy0 <= by1 + 1 && by0 <= cy1 + 1;
}
/** The old rule (8.4 old saves): LEGACY.pct when a finished water wheel stands within LEGACY.wheelR tiles on the level. */
export function legacyWheelPct(s, b) {
  for (const o of s.bld) {
    if (!o || o.def !== 'waterwheel' || o.st !== 'done' || (o.z | 0) !== (b.z | 0)) continue;
    if (Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) <= LEGACY.wheelR) return LEGACY.pct;
  }
  return 0;
}
/**
 * A bench's power bonus (C8.3 reads it): { net, pct }. In a network (served by a networked consumer, or a networked
 * consumer itself): net true, pct = sum over its serving consumers of floor(row pct x share / 100). Outside every
 * network: net false, pct = the old 25 % rule (legacyWheelPct).
 */
export function benchPower(s, b) {
  if (!b) return { net: false, pct: 0 };
  const c = powerNets(s);
  let net = false, pct = 0;
  for (const n of c.nets) for (const id of n.consumers) {
    const k = byId(s, id);
    if (k && serves(k, b)) { net = true; pct += Math.floor(((POWER[k.def].pct | 0) * n.share) / 100); }
  }
  return net ? { net, pct } : { net: false, pct: legacyWheelPct(s, b) };
}

const onChange = (s) => markPowerDirty(s);
/** Install the BUS hooks (pumps.js installPumps calls it). */
export function installPower() {
  if (!BUS.built.includes(onChange)) BUS.built.push(onChange);
  if (!BUS.removed.includes(onChange)) BUS.removed.push(onChange);
}

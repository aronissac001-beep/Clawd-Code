// Nobody is walled in (v0.10.3 SAFE). A builder never finishes a piece that would cut someone off from the rest of the hold.
//
//   A piece that blocks its tiles once built (a wall, a post, a tank; not a door, a floor, furniture or a wall light) may split
//   the ground around it. splitBy() floods outward from every side of the piece at once, with its tiles taken as closed, and
//   stops as soon as one side is left over: a piece in the open costs a look at the eight tiles round it, a piece that closes a
//   room costs that room twice. The rest of the hold is the side with more of the hold on it (people, food, beds, benches; the
//   larger side on a tie). Anyone living on another side is shut in by the piece, and shutBy() names them.
//   Who counts: colonists, children, prisoners and guests; visitors, unless the map edge is on their side (they leave that way);
//   tame animals, unless they stand in their own pen, the piece is a fence or their side reaches the map edge.
//   The builder does not count: they build from the side they must stay on (standOn), so nobody walls themselves in.
//
//   construct.js asks before a builder sets out and again before the last blow (the work done is kept); think.js sends an idle
//   person on the wrong side out past the piece (stepOutJob); the blueprint's card says 'Would shut Wren in' (ui/peek.js).
//
// Deterministic: sides, people and tiles in fixed orders, integers only. Nothing is saved; the memo lives for one think tick.

import { W, H, PLANE, tx, ty, tz, idx, DX4, DY4 } from '../core/grid.js';
import { structDef, def, hasFlag } from '../core/content.js';
import { compOf, regionDist, passable } from '../world/terrain.js';
import { footprint, structPass, DECK_DEFS } from '../world/pass.js';
import { linksOf } from '../world/vertical.js';
import { colTile } from './reserve.js';
import { categoryOf, forEachItem } from './items.js';

/** The most tiles one look may visit (two sides this large are both the open country). */
const CAP = 24000;
const WEIGHT = Object.freeze({ person: 10, food: 3, bed: 4, bench: 2 });
const FOOD = new Set(['meals', 'rawfood', 'preserved']);
const tileOfW = (e) => (e.z | 0) * PLANE + Math.min(H - 1, Math.max(0, Math.floor(e.y / 32))) * W + Math.min(W - 1, Math.max(0, Math.floor(e.x / 32)));

/** Will piece b close its tiles to walkers once it is built? */
export function blocksWhenDone(s, b) {
  if (!b || b.st === 'done') return false;
  const d = structDef(b.def);
  if (!d || hasFlag(d, 'floor') || hasFlag(d, 'pipe') || hasFlag(d, 'door') || DECK_DEFS.has(d.id)) return false;   // a bridge deck is walked over
  return structPass(s, { ...b, st: 'done' }).walk === 0;
}
function planar(i, fn) {
  const x = tx(i), y = ty(i);
  for (let k = 0; k < 4; k++) { const nx = x + DX4[k], ny = y + DY4[k]; if (nx >= 0 && ny >= 0 && nx < W && ny < H) fn(i + DX4[k] + DY4[k] * W); }
}
/** The open tiles that touch the footprint, in a fixed order. */
function rim(s, fp) {
  const out = [], inF = new Set(fp);
  for (const f of fp) planar(f, (j) => { if (!inF.has(j) && passable(s, j, 0) && !out.includes(j)) out.push(j); });
  return out;
}
/** Quick look: do the tiles right round the footprint already join every open side? */
function ringJoins(s, fp, sides) {
  const inF = new Set(fp), z = tz(fp[0]);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const f of fp) { const x = tx(f), y = ty(f); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
  const seen = new Set([sides[0]]), q = [sides[0]];
  while (q.length) planar(q.pop(), (j) => {
    const x = tx(j), y = ty(j);
    if (x < x0 || x > x1 || y < y0 || y > y1 || tz(j) !== z || seen.has(j) || inF.has(j) || !passable(s, j, 0)) return;
    seen.add(j); q.push(j);
  });
  return sides.every((i) => seen.has(i));
}
/**
 * The ground piece b would split, or null when it splits nothing: { pockets: [Set of tiles], comp }. A pocket is a side that is
 * closed off all round; the one side left over (the largest) is not listed.
 */
export function splitBy(s, b) {
  const fp = footprint(s, b), sides = rim(s, fp);
  if (sides.length < 2 || ringJoins(s, fp, sides)) return null;
  const inF = new Set(fp), root = sides.map((_, k) => k), find = (k) => { while (root[k] !== k) k = root[k]; return k; };
  const own = new Map(), q = sides.map((i, k) => { own.set(i, k); return [i]; }), at = sides.map(() => 0);
  let seen = sides.length;
  const live = () => { const m = new Set(); for (let k = 0; k < q.length; k++) if (at[k] < q[k].length) m.add(find(k)); return m; };
  const groups = () => { const m = new Set(); for (let k = 0; k < q.length; k++) m.add(find(k)); return m; };
  for (;;) {
    let turn = false;   // a side ran out or two sides met: only then can the answer change
    for (let k = 0; k < q.length; k++) {
      if (at[k] >= q[k].length) continue;
      const i = q[k][at[k]++];
      const step = (j) => {
        if (inF.has(j) || !passable(s, j, 0)) return;
        const o = own.get(j);
        if (o === undefined) { own.set(j, k); q[k].push(j); seen++; return; }
        const a = find(o), c = find(k);
        if (a !== c) { root[Math.max(a, c)] = Math.min(a, c); turn = true; }
      };
      planar(i, step);
      for (const j of linksOf(s, i)) step(j);
      if (at[k] >= q[k].length) turn = true;
    }
    if (seen > CAP) return null;
    if (!turn) continue;
    if (groups().size < 2) return null;
    if (live().size < 2) break;
  }
  const open = live(), sets = new Map();
  for (const [i, k] of own) { const g = find(k); if (open.has(g)) continue; if (!sets.has(g)) sets.set(g, new Set()); sets.get(g).add(i); }
  let pockets = [...sets.keys()].sort((p, r) => p - r).map((g) => sets.get(g));
  if (!open.size) {   // every side closed (a small map): the largest is the one left over
    let big = 0; for (let k = 1; k < pockets.length; k++) if (pockets[k].size > pockets[big].size) big = k;
    pockets = pockets.filter((_, k) => k !== big);
  }
  return { pockets, comp: compOf(s, sides[0], 0), fp: inF };
}
/** How much of the hold lies on each side: [pocket scores..., the rest]. */
function weigh(s, sp) {
  const n = sp.pockets.length, w = new Array(n + 1).fill(0);
  const sideOf = (i) => { for (let k = 0; k < n; k++) if (sp.pockets[k].has(i)) return k; return compOf(s, i, 0) === sp.comp && !sp.fp.has(i) ? n : -1; };
  const add = (i, v) => { const k = sideOf(i); if (k >= 0) w[k] += v; };
  for (const c of s.col) if (c && !c.hp.dead) add(colTile(c), WEIGHT.person);
  let food = 0;
  forEachItem(s, (it) => { if (!it.f && food < 40 && FOOD.has(categoryOf(it.k)) && def('item', it.k)) { food++; add(idx(it.x, it.y, it.z | 0), WEIGHT.food); } });
  for (const o of s.bld) {
    if (!o || o.st !== 'done') continue;
    const d = structDef(o.def);
    if (hasFlag(d, 'bed')) add(idx(o.x, o.y, o.z | 0), WEIGHT.bed);
    else if (d && (d.workbench || d.store)) add(idx(o.x, o.y, o.z | 0), WEIGHT.bench);
  }
  return { w, sideOf };
}
const edgeIn = (set) => { for (const i of set) { const x = tx(i), y = ty(i); if (x === 0 || y === 0 || x === W - 1 || y === H - 1) return true; } return false; };

/**
 * What finishing piece b would do: null when it cuts nothing in two, else { who, onMain }: who are the people and animals it
 * would shut in ([{ kind: 'col' | 'visitor' | 'anim', id, name }], the builder `by` left out), onMain(tile) says whether a tile
 * is on the side the rest of the hold is on.
 */
export function shutBy(s, b, by = null) {
  if (!blocksWhenDone(s, b)) return null;
  const sp = splitBy(s, b);
  if (!sp) return null;
  const { w, sideOf } = weigh(s, sp), n = sp.pockets.length;
  let main = n;
  for (let k = 0; k < n; k++) if (w[k] > w[main]) main = k;
  const edge = sp.pockets.map((p) => edgeIn(p)); edge.push(true);
  const who = [];
  const wrong = (i) => { const k = sideOf(i); return k === main ? -1 : k < 0 ? (sp.fp.has(i) ? n + 1 : -1) : k; };
  for (const c of s.col) if (c && !c.hp.dead && c !== by && wrong(colTile(c)) >= 0) who.push({ kind: 'col', id: c.id, name: c.name });
  for (const v of (s.colony && s.colony.visitors) || []) if (v && v.at !== undefined) { const k = wrong(v.at); if (k >= 0 && !edge[k]) who.push({ kind: 'visitor', id: v.id, name: v.name }); }
  if (!hasFlag(structDef(b.def), 'fence')) {
    for (const a of s.anim) {
      if (!a || !a.tame || (a.hp && a.hp.dead)) continue;
      const i = tileOfW(a);
      if (a.pen !== null && a.pen !== undefined && s.L.zone && s.L.zone[i] === a.pen) continue;
      const k = wrong(i);
      if (k >= 0 && !edge[k]) who.push({ kind: 'anim', id: a.id, name: a.name || (def('animal', a.kind) || { name: a.kind }).name });
    }
  }
  return { who, onMain: (i) => sideOf(i) === main };
}

// One answer a think tick for one piece and builder (the Build giver asks for each candidate, the idle step for each person).
let memo = null;
/** thinkTick opens and closes the memo: nothing asked between ticks (the UI, a command) can leave an answer behind for the sim. */
export function shutMemo(on) { memo = on ? new Map() : null; }
/** shutBy, kept for the rest of this think tick (choosing work only; the last blow asks afresh). */
export function shutByNow(s, b, by = null) {
  if (!memo) return shutBy(s, b, by);
  const key = b.id * 65536 + (by ? by.id : 0);
  let v = memo.get(key);
  if (v === undefined) { v = shutBy(s, b, by); memo.set(key, v); }
  return v;
}

/** The nearest tile beside `tiles` that col can reach and ok(tile) allows: { i, d } (i -1: none). */
export function standOn(s, col, tiles, ok) {
  const from = colTile(col), comp = compOf(s, from, 0), inF = new Set(tiles);
  let best = -1, bd = Infinity;
  if (comp) for (const f of tiles) planar(f, (j) => {
    if (inF.has(j) || !passable(s, j, 0) || compOf(s, j, 0) !== comp || !ok(j)) return;
    const d = regionDist(s, from, j, 0);
    if (d < bd || (d === bd && j < best)) { bd = d; best = j; }
  });
  return { i: best, d: bd };
}

/**
 * For someone with nothing to do: when a piece waits because they stand on the wrong side of it, the tile beside it on the side
 * of the hold (-1: no such piece). frames: the ids of the blueprints in hand, in id order.
 */
export function stepOutTile(s, col, frames, ready) {
  for (const b of frames) {
    if (!b || !ready(b) || !blocksWhenDone(s, b)) continue;
    const r = shutByNow(s, b);
    if (!r || !r.who.some((w) => w.kind === 'col' && w.id === col.id)) continue;
    const st = standOn(s, col, footprint(s, b), r.onMain);
    if (st.i >= 0) return st.i;
  }
  return -1;
}

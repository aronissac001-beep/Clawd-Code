// People who are cut off get themselves out (v0.10.3 SAFE).
//
// A flood, a cave-in, a barred door or a wall can leave someone on ground with no way back to the hold. Before, they stood there
// until they starved: every job, bed and meal lies in the hold's own part of the map, so none could be reached.
//
//   Who (escapeWatch, every WORK.rethinkTicks): anyone living whose tile is not joined to the home ground, the part of the map
//   with most of the hold on it (food, beds, benches, people), and anyone standing in water too deep to stand in. Saved on
//   s.colony.cut { v: 1, p: [[colId, since tick, ordered 0/1, next try tick]] } by colonist id, made when the first person is cut
//   off and dropped when the last is home. Prisoners serving time are left where they are.
//   When (stageOf): in deep water at once; else, with nothing to eat on their side, the first way out after 1 hour, a harder one
//   after 3 and any way at all after 8; with food at hand 12, 24 and 48. During an attack everyone sits tight a day longer.
//     1 wade or swim (a swim no longer than their breath) and walk; in water that rose over them, to the nearest ground at all
//     2 and unbar the hold's own doors, take down its walls and furniture, and dig rubble and soft stone
//     3 and dig hard rock, cut a stair up or down, and swim a little past their breath
//   How: plan() is a shortest path in ticks over walkable ground, water and what stage allows, to the nearest home tile. The job
//   'getout' (one toil) walks it tile by tile, since the path system knows only open ground: it swims, unbars, takes down (the
//   materials are kept, as for any piece taken down) and digs. A dig never brings a roof down, and one beside deep water is a
//   last resort. A plan that no longer fits ends and is made again.
//   The player can hurry it ('rescue' { colId }, the button on the card of whoever is shut in): the person may do all of stage 3
//   now, barred doors on the way open at once, and walls and rock on the way are marked so the hold digs from its side too.
//
// Deterministic: people in s.col order, tiles by cost then index, integers only.

import { W, H, D, PLANE, N, TER, TILE, DESIG, tx, ty, tz, idx, DX4, DY4 } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { colById } from '../core/state.js';
import { structDef, hasFlag } from '../core/content.js';
import { registerApplier } from '../core/commands.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { compOf, passable, digStair } from '../world/terrain.js';
import { structPass, doorMode, fluidAt, FL } from '../world/pass.js';
import { linksOf, canStair } from '../world/vertical.js';
import { mineAllowed } from '../world/support.js';
import { layerOfStone, layerOfDepth } from '../world/defs.js';
import { setGate, isGate } from '../world/mechanisms.js';
import { canSwim, deepWater, DROWN } from '../systems/pathing.js';
import { removeBuilding } from '../core/apply.js';
import { alertLevel } from '../people/draft.js';
import { servingOf } from '../colony/justice.js';
import { sendLetter } from '../threat/letters.js';
import { RUN, NEXT, END, makeJob, registerToil, registerJobType, effectOf, keyTile, workHooks } from './jobs.js';
import { colTile, endJob } from './reserve.js';
import { categoryOf, forEachItem, spawn } from './items.js';
import { setDesig } from './windex.js';
import { buildWork, refundOf } from './construct.js';
import { mineTicks } from './givers/mine.js';

export const ESCAPE = Object.freeze({
  hungry: Object.freeze([1, 3, 8]), fed: Object.freeze([12, 24, 48]), siegeH: 24, retryH: 2, retryHardH: 6, alertH: 1,
  walk: 7, wade: 16, swim: 9, climb: 40, stairs: 400, takeDown: 200, unbar: 60, nearWater: 4000, breath: 520, breathHard: 900, breathLast: 3000, nodes: 30000, nodesHard: 40000,
});
const FOOD = new Set(['meals', 'rawfood', 'preserved']);
const WEIGHT = Object.freeze({ person: 3, food: 3, bed: 4, bench: 2, foodCap: 40 });
const living = (c) => !!c && !!c.hp && !c.hp.dead;

// ---- who is cut off -----------------------------------------------------------------------------------------------
export const cutRec = (s) => (s && s.colony && s.colony.cut) || null;
const entryOf = (s, id) => { const r = cutRec(s); return r ? r.p.find((e) => e[0] === id) || null : null; };
/** The part of the map the hold is on, as a component id (0: none), and the parts with food in them. */
export function homeGround(s) {
  const w = new Map(), food = new Set();
  const add = (i, v) => { const k = compOf(s, i, 0); if (k) w.set(k, (w.get(k) || 0) + v); return k; };
  for (const c of s.col) if (living(c)) add(colTile(c), WEIGHT.person);
  const fed = new Map();
  forEachItem(s, (it) => {
    if (it.f || !FOOD.has(categoryOf(it.k))) return;
    const k = compOf(s, idx(it.x, it.y, it.z | 0), 0);
    if (!k) return;
    food.add(k);
    const n = fed.get(k) || 0;
    if (n < WEIGHT.foodCap) { fed.set(k, n + 1); w.set(k, (w.get(k) || 0) + WEIGHT.food); }
  });
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    const d = structDef(b.def);
    if (hasFlag(d, 'bed')) add(idx(b.x, b.y, b.z | 0), WEIGHT.bed);
    else if (d && (d.workbench || d.store)) add(idx(b.x, b.y, b.z | 0), WEIGHT.bench);
  }
  let home = 0, best = 0;
  for (const [k, v] of w) if (v > best) { best = v; home = k; }   // insertion order: people, food, buildings
  return { home, food };
}
const confined = (s, c) => { const sv = servingOf(s, c.id); return !!sv && sv.kind === 'confine'; };
/** The tick step (think.js, every WORK.rethinkTicks): keep s.colony.cut. */
export function escapeWatch(s) {
  let one = -1, same = true;
  for (const c of s.col) {
    if (!living(c)) continue;
    const k = compOf(s, colTile(c), 0);
    if (!k && c.path) continue;   // a swimmer on the way
    if (one < 0) one = k; else if (k !== one) { same = false; break; }
  }
  if (one < 0) return;
  // everyone on one ground: only once an hour, is it the hold's?
  if (same && one > 0 && s.tick % TICKS_PER_HOUR !== 0) { if (cutRec(s) && !cutRec(s).all) delete s.colony.cut; return; }
  const { home } = homeGround(s), old = cutRec(s), p = [];
  if (home) for (const c of s.col) {
    if (!living(c)) continue;
    const k = compOf(s, colTile(c), 0);
    if (k === home || (!k && c.path) || confined(s, c)) continue;
    const e = old ? old.p.find((x) => x[0] === c.id) : null;
    p.push(e || [c.id, s.tick, 0, 0]);
  }
  if (!p.length) { if (old) delete s.colony.cut; return; }
  p.sort((a, b) => a[0] - b[0]);
  s.colony.cut = { v: 1, p, ...(same ? { all: 1 } : {}) };   // all: the whole band stands off the hold's ground
}

const attacked = (s) => alertLevel(s) === 'shelter' || s.raids.some((r) => r.stage === 'active');
/** What this person may try now: 0 wait, 1 to 3 (see the header). */
export function stageOf(s, c, e, food = null) {
  if (e[2]) return 3;
  const wet = !passable(s, colTile(c), 0);
  let h = Math.floor((s.tick - e[1]) / TICKS_PER_HOUR);
  if (attacked(s)) h -= ESCAPE.siegeH;
  const T = (food || homeGround(s).food).has(compOf(s, colTile(c), 0)) ? ESCAPE.fed : ESCAPE.hungry;
  return h >= T[2] ? 3 : h >= T[1] ? 2 : h >= T[0] || wet ? 1 : 0;
}
const fit = (c) => living(c) && !c.hp.down && !c.breakState && !c.drafted;

// ---- the way out --------------------------------------------------------------------------------------------------
const ember = (v) => (v & FL.EMBER) !== 0 && (v & FL.DEPTH) !== 0;
/** The building that closes tile i, or null. */
const closerAt = (s, i) => { const o = s.rt.occ[i], b = o >= 0 ? s.bld[o] : null; return b && b.st === 'done' && structPass(s, b).walk === 0 ? b : null; };
const barred = (s, b) => isGate(b) && doorMode(s, b) === 2 && (hasFlag(structDef(b.def), 'door') || hasFlag(structDef(b.def), 'liftbridge'));
/** Does deep water stand against tile i (to dig there would let it in)? */
function wetSide(s, i) {
  const x = tx(i), y = ty(i);
  for (let k = 0; k < 4; k++) { const nx = x + DX4[k], ny = y + DY4[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; if ((fluidAt(s, i + DX4[k] + DY4[k] * W) & FL.DEPTH) >= 3) return true; }
  return i + PLANE < N && (fluidAt(s, i + PLANE) & FL.DEPTH) >= 1;
}
const soft = (s, i) => { if (s.L.terrain[i] === TER.RUBBLE) return true; const l = layerOfStone(s.L.mat[i]) || layerOfDepth(s.rt.depth ? s.rt.depth[i] : 0); return !!l && l.work <= 12; };
const isRock = (s, i) => { const t = s.L.terrain[i]; return t === TER.ROCK || t === TER.RUBBLE; };
/** What the step onto tile j takes at `stage`: [kind, ticks], or null when it cannot be done. Kinds: walk, swim, unbar, down, dig.
 *  (planning: plan() asks whether a roof would fall once for each rock tile it settles, the one dear question.) */
export function stepKind(s, j, stage, fish, planning = false) {
  if (passable(s, j, 0)) return ['walk', ESCAPE.walk];
  const v = fluidAt(s, j);
  if (ember(v)) return null;
  const b = closerAt(s, j);
  if (b) {
    if (stage < 2) return null;
    if (barred(s, b)) return ['unbar', ESCAPE.unbar];
    const wet = wetSide(s, j) || hasFlag(structDef(b.def), 'floodgate');
    if (wet && stage < 3) return null;
    return ['down', ESCAPE.takeDown + Math.floor(buildWork(b) / 200) + (wet ? ESCAPE.nearWater : 0)];
  }
  if (deepWater(s, j)) return ['swim', fish ? ESCAPE.swim : ESCAPE.wade];
  if (isRock(s, j)) {
    if (stage < 2 || (stage < 3 && !soft(s, j)) || (!planning && !mineAllowed(s, j))) return null;
    const wet = wetSide(s, j);
    if (wet && stage < 3) return null;
    return ['dig', mineTicks(s, j) + ESCAPE.walk + (wet ? ESCAPE.nearWater : 0)];
  }
  return null;
}
/** May a stair be cut between i and the tile above or below it (j)? */
const canCut = (s, i, j) => j >= 0 && j < N && s.rt.occ[i] < 0 && s.rt.occ[j] < 0 && canStair(s, i) && canStair(s, j) && !(fluidAt(s, i) & FL.DEPTH) && !(fluidAt(s, j) & FL.DEPTH);
// scratch of plan(), made the first time anyone is cut off: the turn that wrote a tile, its cost, the tile before it, the ticks under water
let sT = null, sC = null, sP = null, sR = null, turn = 0;
/** The way from col to the home ground at `stage`: the tiles in order, or null. (any: to the nearest ground to stand on, whatever their breath.) */
export function plan(s, col, stage, home, any = false) {
  const from = colTile(col), fish = canSwim(col), breath = any ? ESCAPE.breathLast : stage >= 3 ? ESCAPE.breathHard : ESCAPE.breath;
  if (!sT) { sT = new Int32Array(N); sC = new Int32Array(N); sP = new Int32Array(N); sR = new Int32Array(N); }
  const seen = turn += 2, shut = seen + 1;   // seen: has a cost; shut: settled
  sT[from] = seen; sC[from] = 0; sP[from] = -1; sR[from] = col.hp.drown | 0;
  // a binary heap on cost, then tile
  const hk = [0], hv = [from];
  const less = (a, b) => hk[a] < hk[b] || (hk[a] === hk[b] && hv[a] < hv[b]);
  const swap = (a, b) => { const k = hk[a], v = hv[a]; hk[a] = hk[b]; hv[a] = hv[b]; hk[b] = k; hv[b] = v; };
  const push = (k, v) => { let n = hk.push(k) - 1; hv.push(v); while (n > 0) { const p = (n - 1) >> 1; if (!less(n, p)) break; swap(n, p); n = p; } };
  const pop = () => { const v = hv[0], k = hk[0], lk = hk.pop(), lv = hv.pop(); if (hk.length) { hk[0] = lk; hv[0] = lv; let n = 0; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < hk.length && less(l, m)) m = l; if (r < hk.length && less(r, m)) m = r; if (m === n) break; swap(n, m); n = m; } } return [k, v]; };
  for (let n = 0, cap = stage >= 3 ? ESCAPE.nodesHard : ESCAPE.nodes; hk.length && n < cap;) {
    const [k, i] = pop();
    if (sT[i] === shut) continue;
    sT[i] = shut; n++;
    if (i !== from && isRock(s, i) && !mineAllowed(s, i)) continue;
    if (i !== from && passable(s, i, 0) && (any ? compOf(s, i, 0) > 0 : compOf(s, i, 0) === home)) { const out = []; for (let j = i; j !== from; j = sP[j]) out.push(j); return out.reverse(); }
    const go = (j, st) => {
      if (!st || sT[j] === shut) return;
      const r = st[0] === 'swim' && !fish ? sR[i] + st[1] : 0;
      if (r > breath) return;
      const c = k + st[1];
      if (sT[j] === seen && sC[j] <= c) return;
      sT[j] = seen; sC[j] = c; sP[j] = i; sR[j] = r; push(c, j);
    };
    const x = tx(i), y = ty(i);
    for (let d = 0; d < 4; d++) { const nx = x + DX4[d], ny = y + DY4[d]; if (nx >= 0 && ny >= 0 && nx < W && ny < H) { const j = i + DX4[d] + DY4[d] * W; if (sT[j] !== shut) go(j, stepKind(s, j, stage, fish, true)); } }
    if (D > 1) {
      for (const j of linksOf(s, i)) { const st = stepKind(s, j, stage, fish, true); if (st) go(j, [st[0], st[1] + ESCAPE.climb]); }
      if (stage >= 3) for (const j of [i + PLANE, i - PLANE]) if (canCut(s, i, j)) go(j, ['stair', ESCAPE.stairs + 2 * mineTicks(s, i)]);
    }
  }
  return null;
}

/**
 * plan() at `stage`; when hard rock on every side uses up the search at stage 3, the way through soft ground alone. In water too
 * deep to stand in there is no waiting: the shore they swam for may be under water by now, so they make for the nearest ground to
 * stand on, however far (short of breath hurts, treading water kills).
 */
export const wayOut = (s, col, stage, home) => plan(s, col, stage, home) || (stage >= 3 ? plan(s, col, 2, home) : null)
  || (passable(s, colTile(col), 0) ? null : plan(s, col, stage, home, true));
/** Do they wait for their next try? In deep water never longer than a moment. */
const waits = (s, c, e) => s.tick < e[3] && (e[3] - s.tick <= 60 || passable(s, colTile(c), 0));

// ---- the job ----------------------------------------------------------------------------------------------------
/** Is it time for c to stop what they do and get out? (think.js, staggered.) Someone asleep or at a meal finishes, unless in the water. */
export function escapeCalls(s, c) {
  const e = entryOf(s, c.id);
  if (!e || !c.job || c.job.type === 'getout' || !fit(c) || waits(s, c, e)) return false;
  if (c.job.need && !e[2] && passable(s, colTile(c), 0) && s.tick - e[1] < 6 * TICKS_PER_HOUR) return false;
  return stageOf(s, c, e) > 0;
}
/** The job that takes col home, or null (think.js, before the urgent needs). */
export function escapeJob(s, col) {
  const e = entryOf(s, col.id);
  if (!e || !fit(col) || waits(s, col, e)) return null;
  const g = homeGround(s), top = stageOf(s, col, e, g.food);
  if (!top || !g.home || compOf(s, colTile(col), 0) === g.home) return null;
  const path = wayOut(s, col, top, g.home);
  if (!path) { e[3] = s.tick + (passable(s, colTile(col), 0) ? (top >= 3 ? ESCAPE.retryHardH : ESCAPE.retryH) * TICKS_PER_HOUR : 60); return null; }
  return makeJob('getout', -1, [{ t: 'getout', p: path, st: top }], { need: true, k: 0 });
}
/** Move col toward the middle of tile j by u world units; true once there. */
function creep(col, j, u) {
  const gx = tx(j) * TILE + (TILE >> 1), gy = ty(j) * TILE + (TILE >> 1), x = col.x | 0, y = col.y | 0;
  const dx = gx - x, dy = gy - y;
  col.x = x + Math.sign(dx) * Math.min(Math.abs(dx), u); col.y = y + Math.sign(dy) * Math.min(Math.abs(dy), u);
  return col.x === gx && col.y === gy;
}
const adjacent = (i, j) => Math.abs(i - j) === PLANE || (tz(i) === tz(j) && Math.abs(tx(i) - tx(j)) + Math.abs(ty(i) - ty(j)) === 1);
function toil(s, col, job, tl) {
  const j = tl.p[job.k];
  if (j === undefined) return NEXT;
  const i = colTile(col);
  col.path = null;
  if (i === j) {
    if (!creep(col, j, 5)) return RUN;
    job.k++; job.work = 0;
    return job.k >= tl.p.length ? NEXT : RUN;
  }
  if (!adjacent(i, j)) return 'lost';
  const h = workHooks(), fish = canSwim(col), st = stepKind(s, j, tl.st, fish), vert = tz(i) !== tz(j);
  const toilAt = (n, sk) => { const sp = h.speed(s, col, { t: 'work', sk }) | 0; job.work += Math.max(20, sp); if (h.xp) h.xp(s, col, sk, 1); return job.work >= n; };
  if (vert && !linksOf(s, i).includes(j)) {
    if (tl.st < 3 || !canCut(s, i, j)) return 'blocked';
    if (!toilAt(2 * mineTicks(s, i) * 100, 'mining')) return RUN;
    const up = j > i, a = digStair(s, i, up ? TER.STAIR_U : TER.STAIR_D, col.id), b = a && digStair(s, j, up ? TER.STAIR_D : TER.STAIR_U, col.id);
    job.work = 0;
    return b ? RUN : 'blocked';
  }
  if (!st) return 'blocked';
  if (st[0] === 'walk' || st[0] === 'swim') {
    if (vert) { if (++job.work < ESCAPE.climb) return RUN; col.z = tz(j); col.x = tx(j) * TILE + (TILE >> 1); col.y = ty(j) * TILE + (TILE >> 1); return RUN; }
    const deep = !passable(s, i, 0) || st[0] === 'swim';
    creep(col, j, !deep ? 5 : fish ? 4 : 2);
    return RUN;
  }
  if (st[0] === 'unbar') { const b = closerAt(s, j); if (++job.work < ESCAPE.unbar) return RUN; job.work = 0; setGate(s, b, 0); return passable(s, j, 0) || closerAt(s, j) !== b ? RUN : 'blocked'; }
  if (st[0] === 'down') {
    const b = closerAt(s, j);
    if (!toilAt(Math.max(100, buildWork(b) >> 1), 'construction')) return RUN;
    job.work = 0;
    job.did = (structDef(b.def) || { name: b.def }).name.toLowerCase();
    takeDown(s, b, i);
    return RUN;
  }
  if (!toilAt(mineTicks(s, j) * 100, 'mining')) return RUN;
  job.work = 0;
  const fx = effectOf('mine');
  if (fx) fx(s, col, { target: keyTile(j) });
  return passable(s, j, 0) || deepWater(s, j) ? RUN : 'blocked';
}
/** Take piece b down where it stands; what it was made of falls at tile i. */
function takeDown(s, b, i) {
  const back = refundOf(b);
  removeBuilding(s, b);
  for (const [k, m, q, n] of back) spawn(s, k, m, q, n, tx(i), ty(i), { z: tz(i) });
}
registerToil('getout', toil);
registerJobType('getout', { onEnd(s, col, job, reason) {
  const e = entryOf(s, col.id);
  if (reason !== END.DONE) { if (e) e[3] = Math.max(e[3], s.tick + 120); return; }   // the way changed: think again in a moment, not at once
  if (job.did) sendLetter(s, 'minor', { inc: 'gotout', title: `${col.name} got out`, text: `${col.name} was shut in and took down the ${job.did} in the way to get back to the hold.`, data: { colId: col.id } });
} });

// ---- the player's help ------------------------------------------------------------------------------------------
/**
 * Everyone shut in now, for the alert and the cards: [{ id, name, hours, wet, ordered }] by id. Only those who have been cut off
 * for ESCAPE.alertH hours, or stand in deep water. Pure.
 */
export function shutInPeople(s) {
  const r = cutRec(s);
  if (!r) return [];
  const out = [];
  for (const e of r.p) {
    const c = colById(s, e[0]);
    if (!living(c)) continue;
    const wet = deepWater(s, colTile(c)), hours = Math.floor((s.tick - e[1]) / TICKS_PER_HOUR);
    if (hours >= ESCAPE.alertH || (wet && s.tick - e[1] >= 120)) out.push({ id: c.id, name: c.name, hours, wet, ordered: e[2] === 1, out: !!c.job && c.job.type === 'getout' });
  }
  return out;
}
/** The 'rescue' command: { colId }. */
export function rescueCmd(s, c) {
  const col = colById(s, c.colId);
  let e = entryOf(s, c.colId);
  if (!living(col)) return { ok: false, reason: 'no such colonist' };
  if (!e) { escapeWatch(s); e = entryOf(s, c.colId); }
  if (!e) return { ok: false, reason: 'they can walk out on their own' };
  const { home } = homeGround(s), way = home ? wayOut(s, col, 3, home) : null;
  e[2] = 1; e[3] = 0;
  if (!way) return { ok: false, reason: 'no way to reach them yet: the water or the rock is too deep' };
  let marks = 0, wet = 0;
  for (const j of way) {
    const st = stepKind(s, j, 3, false);
    if (!st) continue;
    if (st[0] === 'swim') wet++;
    else if (st[0] === 'unbar') { setGate(s, closerAt(s, j), 0); marks++; }
    else if (st[0] === 'down') { const b = closerAt(s, j); if (!b.dcon) { b.dcon = true; for (const fn of BUS.placed) fn(s, b); } marks++; }
    else if (st[0] === 'dig') { setDesig(s, j, s.L.desig[j] | DESIG.MINE); marks++; }
  }
  if (fit(col) && col.job && col.job.type !== 'getout') endJob(s, col, END.RETHINK);
  return { ok: true, n: marks, wet };
}
export function installEscape() { registerApplier('rescue', rescueCmd); }

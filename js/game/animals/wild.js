// Animal AI (doc 6.5, 9.3): wandering, grazing, fleeing, pens and following. Owner K.
// Every decision is a function of the state and the 'main' stream, at a per-animal cadence
// (tick % THINK_EVERY == id % THINK_EVERY), like colonists' needs. Movers use B's requestPath (kind
// 'a') and movement (paths walk on the colonists' side: animals pass doors and fence gates, so pens
// are kept by goals and the path check below, not by fences alone).
//   held     a tamer, hunter or handler is at work on it: it stands still until `until`
//   flee     hurt by someone it cannot fight: runs FLEE_TILES away until `until`
//   manhunt  manhunter.js drives it
//   graze    stands and eats until `until`, then picks a new goal
//   wander   walking to its goal
//   leave    a wild one over wildMax (spawn.js): walks to the nearest map edge and is gone
// One that stands where nothing can walk (deep water, the air over a drop, a wall built round it) steps to the nearest
// open ground: it would stand there for good.
// Goals: a penned animal picks a tile of its pen (and walks back in when it finds itself outside);
// a tame animal without a pen stays within TAME_R of the hold centre; a wild one roams WANDER_R around
// itself. penGuard (slot 'path', right after A*) drops a fresh path that would take a penned animal
// out of its pen before movement takes a step on it.

import { W, H, D, idx, ctrW, tz, PLANE } from '../core/grid.js';
import { nextU32 } from '../core/rand.js';
import { bldById } from '../core/state.js';
import { compOf } from '../world/terrain.js';
import { requestPath, cancelPath, pathPending, GOAL } from '../systems/pathing.js';
import { animVoxel, groundAt, openAround, openGround as open, removeAnimal } from './spawn.js';
import { penOf, penTiles, penPathOk } from './pens.js';
import { isCaveDweller, cavernOfZ, caveGoalOk } from './caverns.js';
import { cavernLevels } from '../world/plants.js';
import { holdCentre } from '../colony/centre.js';
// ---- v0.8 ZON (allowed areas): a tame animal with an area (its own or its pen's) wanders inside it, not its pen ----
import { animArea, areaCount, areaNth, inArea } from '../world/areas.js';

export const THINK_EVERY = 20;
export const AI = Object.freeze({ wanderR: 10, tameR: 7, grazeMin: 150, grazeMax: 600, fleeTiles: 10 });

const roll = (s, n) => nextU32(s, 'main') % Math.max(1, n);
/** A random open tile within r of (x, y) in the same walk component as `from`, or -1 (a few tries). */
function nearTile(s, x, y, r, from) {
  const comp = compOf(s, from, 0);
  for (let k = 0; k < 6; k++) {
    const nx = x + roll(s, 2 * r + 1) - r, ny = y + roll(s, 2 * r + 1) - r;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const i = idx(nx, ny, tz(from));
    if (open(s, i) && compOf(s, i, 0) === comp) return i;
  }
  return -1;
}
/**
 * Z2.7: a cavern creature's wander goal, on its own cavern's two levels (the other level one time in three), natural
 * unbuilt ground only (caverns.caveGoalOk), in the walk component of `from`; or -1.
 */
function caveTile(s, a, x, y, r, from) {
  const zs = cavernLevels()[cavernOfZ(a.z | 0)] || [a.z | 0], comp = compOf(s, from, 0);
  for (let k = 0; k < 6; k++) {
    const z = zs.length > 1 && roll(s, 3) === 0 ? zs.find((v) => v !== (a.z | 0)) : a.z | 0;
    const nx = x + roll(s, 2 * r + 1) - r, ny = y + roll(s, 2 * r + 1) - r;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const i = idx(nx, ny, z);
    if (caveGoalOk(s, a.kind, i) && compOf(s, i, 0) === comp) return i;
  }
  return -1;
}
const centreTile = (s) => { const [x, y, z] = holdCentre(s); return idx(x, y, z); };
const yOf = (i) => ((i % PLANE) / W) | 0;

/** Where an animal wants to go next, or -1 (stay). */
function goalFor(s, a) {
  const at = animVoxel(a), ax = at % W, ay = yOf(at);
  const ar = animArea(s, a);   // v0.8 ZON
  if (ar) {
    const n = areaCount(s, ar);
    if (!n) return -1;
    for (let k = 0; k < 4; k++) { const i = areaNth(s, ar, roll(s, n)); if (open(s, i)) return i; }
    return -1;
  }
  const pen = a.tame ? penOf(s, a) : null;
  if (pen) {
    const t = penTiles(s, pen.id);
    if (!t.length) return -1;
    for (let k = 0; k < 4; k++) { const i = t[roll(s, t.length)]; if (open(s, i)) return i; }
    return -1;
  }
  if (a.tame) {
    const h = centreTile(s);
    if (h >= 0) return nearTile(s, h % W, yOf(h), AI.tameR, at);
  }
  if (isCaveDweller(a)) return caveTile(s, a, ax, ay, AI.wanderR, at);
  return nearTile(s, ax, ay, AI.wanderR, at);
}
/** Run from tile `from` (an attacker): a tile about FLEE_TILES away on the far side. */
export function fleeFrom(s, a, from) {
  const at = animVoxel(a), ax = at % W, ay = yOf(at), fx = from % W, fy = yOf(from);
  const dx = Math.sign(ax - fx) || 1, dy = Math.sign(ay - fy) || 1;
  const tx = Math.max(0, Math.min(W - 1, ax + dx * AI.fleeTiles)), ty = Math.max(0, Math.min(H - 1, ay + dy * AI.fleeTiles));
  const g = nearTile(s, tx, ty, 3, at);
  a.st = { ...a.st, mode: 'flee', until: s.tick + 300, target: null };
  if (g >= 0) requestPath(s, 'a', a.id, g, GOAL.TILE);
}

const atEdge = (i) => i % W === 0 || i % W === W - 1 || yOf(i) === 0 || yOf(i) === H - 1;
/** The nearest open ground on the map edge that the animal can walk to, or -1. */
function edgeGoal(s, at) {
  const comp = compOf(s, at, 0), ax = at % W, ay = yOf(at);
  let best = -1, bd = Infinity;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x += y === 0 || y === H - 1 ? 1 : W - 1) {
    const d = Math.max(Math.abs(x - ax), Math.abs(y - ay));
    if (d >= bd) continue;
    const i = groundAt(s, x, y);
    if (open(s, i) && compOf(s, i, 0) === comp) { bd = d; best = i; }
  }
  return best;
}
/** One animal's think. */
export function animalThink(s, a) {
  const st = a.st || (a.st = { mode: 'wander', until: 0, target: null });
  if (st.mode === 'manhunt') return;
  if (st.mode === 'held') {
    if (s.tick < st.until) { if (a.path) a.path = null; cancelPath(s, 'a', a.id); return; }
    st.mode = 'graze'; st.until = s.tick + AI.grazeMin;
  }
  if (a.path && a.path.i === -1) { a.path = null; st.mode = 'graze'; st.until = s.tick + 60; return; }
  if (a.path || pathPending(s, 'a', a.id)) return;
  const at = animVoxel(a);
  if (s.rt.walkCost[at] === 0) {
    const [j] = openAround(s, at, 1);
    if (j !== undefined) { a.x = ctrW(j % W); a.y = ctrW(yOf(j)); if (D > 1) a.z = tz(j); st.mode = 'graze'; st.until = s.tick + AI.grazeMin; }
    return;
  }
  if (st.mode === 'leave') {
    if (atEdge(at)) { removeAnimal(s, a); return; }
    const g = edgeGoal(s, at);
    if (g >= 0) requestPath(s, 'a', a.id, g, GOAL.TILE);
    else st.mode = 'graze';
    return;
  }
  if (st.mode === 'flee' && s.tick < st.until) return;
  const ar = animArea(s, a);   // v0.8 ZON: an area replaces the pen
  const pen = a.tame && !ar ? penOf(s, a) : null;
  const outside = ar ? !inArea(s, ar, at) : pen && s.L.zone[at] !== pen.id;
  if (!outside && st.mode !== 'wander' && s.tick < st.until) return;
  if (st.mode === 'wander' && !outside) { st.mode = 'graze'; st.until = s.tick + AI.grazeMin + roll(s, AI.grazeMax - AI.grazeMin); return; }
  const g = goalFor(s, a);
  if (g < 0) { st.mode = 'graze'; st.until = s.tick + AI.grazeMin; return; }
  st.mode = 'wander';
  requestPath(s, 'a', a.id, g, GOAL.TILE);
}
/** Tick system (slot 'animals'): animals think at their cadence (a copy of the list: deaths remove). */
export function wildSystem(s) {
  const r = s.tick % THINK_EVERY;
  for (const a of s.anim.slice()) {
    if (a.id % THINK_EVERY !== r) continue;
    a.age += THINK_EVERY;
    animalThink(s, a);
  }
}
/** Slot 'path', after A*: a penned animal inside its pen never starts a path that leaves it. */
export function penGuard(s) {
  for (const a of s.anim) {
    if (!a.tame || a.pen === null || !a.path || a.path.i !== 0) continue;
    if (animArea(s, a)) continue;   // v0.8 ZON: an area replaces the pen
    if (s.L.zone[animVoxel(a)] !== a.pen) continue;   // walking back in: any path
    if (!penPathOk(s, a, a.path)) { a.path = null; if (a.st) { a.st.mode = 'graze'; a.st.until = s.tick + 40; } }
  }
}

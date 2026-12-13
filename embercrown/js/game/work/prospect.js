// v0.8 ENG: Prospect (the Orders card; owner ENG). Runs only while ENGRAVE2 is on (work/engrave.js engrave2On); with it
// off the `prospect` command refuses and the giver has no target, so every hold plays and hashes as before.
//
// The order: `prospect { rect, add }` sets the Prospect mark (DESIG.PROSPECT) on the rock of the rectangle on its level,
// known or not. The giver (Mine; order 1): a miner stands on an open 4-neighbour of a marked rock face, surveys for
// ENG2.prospectMin (Mining XP), and then reads the rock within ENG2.prospectR (+1 at Mining ENG2.prospectBonusSkill) on
// its level (and ENG2.prospectDz levels up and down on a map with levels): every rock voxel there becomes known (its
// stone, ore and gems show: fog.js revealKnown, with the usual oreFound events), every pocket of water or ember there is
// explored and known, and the Prospect marks inside the circle are cleared (read already). Nothing outside the circle is
// touched. No stream draw.
//
// v0.9.1: the letter is batched. Each survey adds its NEW finds (ore and gem voxels not known before, rich pockets among
// them: with GEMS2 the same hash the miner's first blow would roll, richveins.js; water and ember) to one saved batch,
//   s.colony.pros = { t: first tick, n: surveys, k: tiles read, o: [[ore, n]], g: [[gem, n]], r: [rich], w, e, who: [colId] }
// (lazy; absent between batches), and one letter sums the batch up when the order is done (no Prospect mark left) or an
// in-game hour after the batch began (prospectTick). A batch with nothing new sends no letter at all.
// Only a rock face with an open side can be marked (prospectFits); a mark that loses its open side later (a wall built
// beside it) is dropped by the hourly sweep with one short note, and so is an Engrave mark on such a wall.
//
// The mark index (runtime only, never saved): one sorted list per cluster, built on first use from L.desig and kept by the
// BUS.designated hook, keyed by s.rt (a reload builds it again).

import { W, H, D, PLANE, CLUSTERS, TER, DESIG, clusterOf, idx, getBit } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { hash32 } from '../core/rand.js';
import { TICKS_PER_MIN, TICKS_PER_HOUR } from '../core/time.js';
import { def } from '../core/content.js';
import { revealKnown } from '../world/fog.js';
import { setKnown, setExplored } from '../world/terrain.js';
import { depositName } from '../world/defs.js';
import { veinYield, gems2On } from '../world/richveins.js';
import { FL } from '../world/pass.js';
import { sendLetter } from '../threat/letters.js';
import { T, makeJob, registerEffect, keyTile, keyId } from './jobs.js';
import { collect, standSpot, openTarget, setDesig, clearDesig, sortedInsert, sortedRemove } from './windex.js';
import { skillLevel } from './quality.js';
import { didDeed } from '../people/coldeeds.js';
import { engrave2On } from './engrave.js';
import { ENG2 } from '../../data/engrave.js';
import { GEMS } from '../../data/gems.js';

// ---- the mark index ------------------------------------------------------------------------------------------
const IDX = new WeakMap();
function indexOf(s) {
  let e = IDX.get(s.rt);
  if (e) return e;
  const lists = [];
  for (let c = 0; c < CLUSTERS; c++) lists.push([]);
  let n = 0;
  const L = s.L.desig;
  for (let i = 0; i < L.length; i++) if (L[i] & DESIG.PROSPECT) { lists[clusterOf(i)].push(i); n++; }
  e = { lists, n };
  IDX.set(s.rt, e);
  return e;
}
function onDesignated(s, i, before, after) {
  if (((before ^ after) & DESIG.PROSPECT) === 0) return;
  const e = s.rt && IDX.get(s.rt);
  if (!e) return;
  const list = e.lists[clusterOf(i)];
  if (after & DESIG.PROSPECT) { if (sortedInsert(list, i)) e.n++; } else if (sortedRemove(list, i)) e.n--;
}
/** Prospect marks posted (0 for none; builds the index on first use). */
export const prospectPosted = (s) => (engrave2On() ? indexOf(s).n : 0);

// ---- the command ------------------------------------------------------------------------------------------------
function prospectCmd(s, c) {
  if (!engrave2On()) return { ok: false, reason: 'prospecting comes in a later update' };
  const r = c.rect, z = Number.isInteger(r.z) ? r.z : 0;
  const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
  indexOf(s);
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y, z), v = s.L.desig[i];
    if (c.add) { if (!(v & DESIG.PROSPECT) && prospectFits(s, i) && setDesig(s, i, v | DESIG.PROSPECT)) n++; }   // v0.9.1: open faces only
    else if (v & DESIG.PROSPECT) { setDesig(s, i, v & ~DESIG.PROSPECT); n++; }
  }
  if (!n) return { ok: false, reason: c.add ? 'nothing to prospect there: mark a rock face beside a tunnel, room or cave' : 'nothing to remove' };
  return { ok: true, n };
}

// ---- the giver ----------------------------------------------------------------------------------------------------
function onFace(s, i) {
  const w = s.rt.walkCost;
  if (!w) return false;
  const x = i % W, y = ((i % PLANE) / W) | 0;
  return (y > 0 && w[i - W] !== 0) || (y < H - 1 && w[i + W] !== 0) || (x > 0 && w[i - 1] !== 0) || (x < W - 1 && w[i + 1] !== 0);
}
/** v0.9.1: can voxel i be marked to prospect? Rock with an open, walkable side on its level (deep rock cannot be reached). */
export const prospectFits = (s, i) => s.L.terrain[i] === TER.ROCK && onFace(s, i);
function target(s, col, i) {
  const v = s.L.desig[i];
  if (!(v & DESIG.PROSPECT) || (v & DESIG.FORBID) || s.L.terrain[i] !== TER.ROCK || !onFace(s, i)) return null;
  if (!openTarget(s, col, keyTile(i))) return null;
  const st = standSpot(s, col, [i]);
  return st.i < 0 ? null : { key: keyTile(i), i, stand: st.i, d: st.d };
}
export const PROSPECT_GIVER = Object.freeze({
  id: 'prospect', work: 'mine', order: 1,
  board: (s) => prospectPosted(s) > 0,
  candidates(s, col, k) { if (!engrave2On()) return []; const e = indexOf(s); return e.n ? collect(s, col, e.lists, (i) => target(s, col, i), k) : []; },
  valid(s, col, t) { return engrave2On() && !!target(s, col, t.i); },
  make(s, col, t) {
    const key = keyTile(t.i);
    return { job: makeJob('prospect', key, [T.goto(t.stand), T.work(ENG2.prospectMin * TICKS_PER_MIN, { sk: 'mining', fx: 'prospect', key })]), claims: [[key, 0]] };
  },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { if (!engrave2On() || !tg || tg.x === undefined) return null; return target(s, col, idx(tg.x, tg.y, tg.z | 0)); },
});

// ---- the survey -----------------------------------------------------------------------------------------------------
/** The survey radius for colonist col (null: the base). */
export const prospectRadius = (col) => ENG2.prospectR + (col && skillLevel(col, 'mining') >= ENG2.prospectBonusSkill ? 1 : 0);
const seedKey = (s) => (typeof s.seed === 'number' ? s.seed >>> 0 : String(s.seed));
const matName = (ore) => { const n = depositName(ore), m = n ? def('material', n) : null; return m ? m.name : n ? String(n).replace(/_/g, ' ') : 'ore'; };

/**
 * Survey from rock voxel i with radius r (the effect, also for tests): reveal, clear the marks read, write the letter.
 * Returns { known, ores: [[name, n]], gems: [[name, n]], rich: [name], water, ember, cleared }.
 */
export function prospectAt(s, col, i, r = prospectRadius(col)) {
  const dz = D > 1 ? ENG2.prospectDz : 0;
  const ox = i % W, oy = ((i % PLANE) / W) | 0, oz = (i / PLANE) | 0, r2 = r * r;
  const L = s.L, fl = L.fluid;
  const ores = new Map(), gems = new Map(), rich = new Set();
  let water = 0, ember = 0, cleared = 0;
  // v0.9.1: ore and gem voxels already known before this survey are not news (overlapping surveys counted them twice)
  const was = new Set();
  for (let z = Math.max(0, oz - dz); z <= Math.min(D - 1, oz + dz); z++) {
    const base = z * PLANE;
    for (let y = Math.max(0, oy - r); y <= Math.min(H - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(W - 1, ox + r); x++) {
      const j = base + y * W + x;
      if (L.ore[j] && L.terrain[j] === TER.ROCK && getBit(L.known, j)) was.add(j);
    }
  }
  const known = revealKnown(s, i, r, dz);
  for (let z = Math.max(0, oz - dz); z <= Math.min(D - 1, oz + dz); z++) {
    const base = z * PLANE;
    for (let y = Math.max(0, oy - r); y <= Math.min(H - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(W - 1, ox + r); x++) {
      if ((x - ox) * (x - ox) + (y - oy) * (y - oy) > r2) continue;
      const j = base + y * W + x, t = L.terrain[j];
      if (L.desig[j] & DESIG.PROSPECT) { clearDesig(s, j, DESIG.PROSPECT); cleared++; }
      if (t === TER.ROCK) {
        const ore = L.ore[j];
        if (!ore || was.has(j)) continue;
        const y0 = veinYield(ore), name = matName(ore), kind = y0 ? y0.kind : 'other';
        const m = kind === 'gem' ? gems : ores;
        m.set(name, (m.get(name) || 0) + 1);
        if (gems2On() && (kind === 'ore' || kind === 'gem') && hash32(seedKey(s), j, GEMS.salt) % 1000 < GEMS.richPermille[kind]) rich.add(name);
        continue;
      }
      const f = fl ? fl[j] : 0, isEmb = t === TER.LAVA || ((f & FL.EMBER) !== 0 && (f & FL.DEPTH) !== 0);
      const isWater = !isEmb && (t === TER.SHALLOW || t === TER.DEEP || (f & FL.DEPTH) !== 0);
      if (!isEmb && !isWater) continue;
      if (getBit(L.fog, j) && getBit(L.known, j)) continue;   // seen already: not a find
      if (isEmb) ember++; else water++;
      setExplored(s, j, true);
      setKnown(s, j, true);
    }
  }
  const sortN = (m) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const out = { known, ores: sortN(ores), gems: sortN(gems), rich: [...rich].sort(), water, ember, cleared };
  if (col) didDeed(s, col, 'stone_worked');
  addToBatch(s, col, i, out);
  if (prospectPosted(s) === 0) flushProspect(s);   // the order is done: one letter for all of it
  return out;
}

// ---- v0.9.1: the batched letter --------------------------------------------------------------------------------------
const addPairs = (list, pairs) => { for (const [n, c] of pairs) { const e = list.find((x) => x[0] === n); if (e) e[1] += c; else list.push([n, c]); } };
function addToBatch(s, col, i, o) {
  const b = s.colony.pros || (s.colony.pros = { t: s.tick, n: 0, k: 0, o: [], g: [], r: [], w: 0, e: 0, who: [], i });
  b.n++; b.k += o.known | 0; b.w += o.water; b.e += o.ember; b.i = i;
  addPairs(b.o, o.ores); addPairs(b.g, o.gems);
  for (const n of o.rich) if (!b.r.includes(n)) b.r.push(n);
  if (col && !b.who.includes(col.id)) b.who.push(col.id);
}
/** The batch now ({ known, ores, gems, rich, water, ember, n, who } as prospectTitle / prospectText read it), or null. */
export function prospectBatch(s) {
  const b = s && s.colony && s.colony.pros;
  if (!b) return null;
  const sortN = (m) => m.map((x) => [x[0], x[1]]).sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1));
  return { known: b.k, ores: sortN(b.o), gems: sortN(b.g), rich: b.r.slice().sort(), water: b.w, ember: b.e, n: b.n, who: b.who.slice(), t: b.t, i: b.i };
}
/** Send the batch's one letter (none when nothing new was found) and end the batch. */
export function flushProspect(s) {
  const o = prospectBatch(s);
  if (!o) return null;
  delete s.colony.pros;
  if (!o.ores.length && !o.gems.length && !o.water && !o.ember) return null;
  return sendLetter(s, 'minor', { title: prospectTitle(o), text: prospectText(s, o.who.length ? s.col.find((c) => c && c.id === o.who[0]) || null : null, o), data: { k: 'prospect', i: o.i, n: o.ores.length + o.gems.length } });
}
/** The hourly tick (slot 'colony'): an hour-old batch sends its letter; marks that lost their open side are dropped. */
export function prospectTick(s) {
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  const b = s.colony && s.colony.pros;
  if (b && s.tick - b.t >= TICKS_PER_HOUR) flushProspect(s);
  if (engrave2On()) sweepMarks(s);
}
/** Drop Prospect marks and Engrave wall marks with no open side (nobody can ever stand at them): one short note. */
export function sweepMarks(s) {
  if (!s.rt || !s.rt.walkCost) return 0;
  const e = IDX.get(s.rt), eng = s.rt.idx && s.rt.idx.desig && s.rt.idx.desig.engrave;
  const drop = [];
  if (e && e.n) for (const list of e.lists) for (const i of list) if (!prospectFits(s, i)) drop.push([i, DESIG.PROSPECT]);
  if (eng) for (const list of eng) for (const i of list) if (s.L.terrain[i] === TER.ROCK && !onFace(s, i)) drop.push([i, DESIG.ENGRAVE]);
  if (!drop.length) return 0;
  for (const [i, bit] of drop) clearDesig(s, i, bit);
  const n = drop.length;
  sendLetter(s, 'minor', { title: 'Marks dropped', text: `${n} ${n === 1 ? 'mark lies' : 'marks lie'} deep in the rock with no open side to work from.`, data: { k: 'marksDropped', n } });
  return n;
}
const list = (pairs) => pairs.map(([n, c]) => `${n} (${c})`).join(', ');
/** The letter's title. */
export function prospectTitle(o) {   // v0.9.0 W7-SHIP: no colon (a toast reads "title: text")
  if (o.rich.length) return `A rich vein of ${o.rich[0]} found`;
  if (o.gems.length) return `${o.gems[0][0]} found`;
  if (o.ores.length) return `${o.ores[0][0]} found`;
  if (o.ember) return 'Ember behind the rock';
  if (o.water) return 'Water behind the rock';
  return 'Only plain stone';
}
/** The letter's words (plain, short). */
export function prospectText(s, col, o) {
  const who = col ? col.name : 'A miner', others = o.who && o.who.length > 1 ? o.who.length - 1 : 0;
  const by = others ? `${who} and ${others === 1 ? 'one other' : `${others} others`}` : who;
  const parts = [o.n > 1 ? `${by} surveyed the rock around ${o.n} marks, and the hold now knows ${o.known} more tiles of it.`
    : `${by} surveyed the rock around the mark, and the hold now knows ${o.known} more tiles of it.`];
  if (o.ores.length) parts.push(`Ore: ${list(o.ores)}.`);
  if (o.gems.length) parts.push(`Gems: ${list(o.gems)}.`);
  if (o.rich.length) parts.push(`Signs of a rich pocket of ${o.rich.join(' and ')}: the first blow there may open it.`);
  if (o.water) parts.push(`Water lies close behind the rock (${o.water} tiles). Dig with care.`);
  if (o.ember) parts.push(`Ember glows behind the rock (${o.ember} tiles). Dig with great care.`);
  if (!o.ores.length && !o.gems.length && !o.water && !o.ember) parts.push('Nothing but plain stone here.');
  else parts.push('The finds are marked on the map.');
  return parts.join(' ');
}
registerEffect('prospect', (s, col, job) => {
  const i = keyId(job.target);
  if (s.L.terrain[i] !== TER.ROCK) { clearDesig(s, i, DESIG.PROSPECT); return 'targetGone'; }
  prospectAt(s, col, i);
  return undefined;
});

/** Install (work/index.js installWork): the command, the giver and the index hook. */
export function installProspect({ giver = true } = {}) {
  registerApplier('prospect', prospectCmd);
  if (giver && !BUS.workGivers.includes(PROSPECT_GIVER)) BUS.workGivers.push(PROSPECT_GIVER);
  if (!BUS.designated.includes(onDesignated)) BUS.designated.push(onDesignated);
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'prospect2')) registerSystem('colony', 'prospect2', prospectTick);   // v0.9.1
}

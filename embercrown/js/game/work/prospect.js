// v0.8 ENG: Prospect (the Orders card; owner ENG). Runs only while ENGRAVE2 is on (work/engrave.js engrave2On); with it
// off the `prospect` command refuses and the giver has no target, so every hold plays and hashes as before.
//
// The order: `prospect { rect, add }` sets the Prospect mark (DESIG.PROSPECT) on the rock of the rectangle on its level,
// known or not. The giver (Mine; order 1): a miner stands on an open 4-neighbour of a marked rock face, surveys for
// ENG2.prospectMin (Mining XP), and then reads the rock within ENG2.prospectR (+1 at Mining ENG2.prospectBonusSkill) on
// its level (and ENG2.prospectDz levels up and down on a map with levels): every rock voxel there becomes known (its
// stone, ore and gems show: fog.js revealKnown, with the usual oreFound events), every pocket of water or ember there is
// explored and known, and the Prospect marks inside the circle are cleared (read already). Nothing outside the circle is
// touched. A short letter sums up the finds: ores and gems by kind, rich pockets (with GEMS2: the same hash the miner's
// first blow would roll, richveins.js; nothing is written), water and ember. No stream draw; no saved record.
//
// The mark index (runtime only, never saved): one sorted list per cluster, built on first use from L.desig and kept by the
// BUS.designated hook, keyed by s.rt (a reload builds it again).

import { W, H, D, PLANE, CLUSTERS, TER, DESIG, clusterOf, idx, getBit } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { hash32 } from '../core/rand.js';
import { TICKS_PER_MIN } from '../core/time.js';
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
    if (c.add) { if (!(v & DESIG.PROSPECT) && s.L.terrain[i] === TER.ROCK && setDesig(s, i, v | DESIG.PROSPECT)) n++; }
    else if (v & DESIG.PROSPECT) { setDesig(s, i, v & ~DESIG.PROSPECT); n++; }
  }
  if (!n) return { ok: false, reason: c.add ? 'nothing to prospect there: rock only' : 'nothing to remove' };
  return { ok: true, n };
}

// ---- the giver ----------------------------------------------------------------------------------------------------
function onFace(s, i) {
  const w = s.rt.walkCost;
  if (!w) return false;
  const x = i % W, y = ((i % PLANE) / W) | 0;
  return (y > 0 && w[i - W] !== 0) || (y < H - 1 && w[i + W] !== 0) || (x > 0 && w[i - 1] !== 0) || (x < W - 1 && w[i + 1] !== 0);
}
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
  const known = revealKnown(s, i, r, dz);
  for (let z = Math.max(0, oz - dz); z <= Math.min(D - 1, oz + dz); z++) {
    const base = z * PLANE;
    for (let y = Math.max(0, oy - r); y <= Math.min(H - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(W - 1, ox + r); x++) {
      if ((x - ox) * (x - ox) + (y - oy) * (y - oy) > r2) continue;
      const j = base + y * W + x, t = L.terrain[j];
      if (L.desig[j] & DESIG.PROSPECT) { clearDesig(s, j, DESIG.PROSPECT); cleared++; }
      if (t === TER.ROCK) {
        const ore = L.ore[j];
        if (!ore) continue;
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
  sendLetter(s, 'minor', { title: prospectTitle(out), text: prospectText(s, col, out), data: { k: 'prospect', i, n: out.ores.length + out.gems.length } });
  return out;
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
  const who = col ? col.name : 'A miner', parts = [`${who} surveyed the rock around the mark, and the hold now knows ${o.known} more tiles of it.`];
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
}

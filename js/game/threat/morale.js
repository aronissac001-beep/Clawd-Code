// v0.9 CMB: morale for both sides (owner CMB; behind COMBAT2, js/game/core/flags.js; tests and ?combat2=1 force it with
// setCombat2, re-exported here from js/game/threat/wear.js).
//
// Morale is worked out, never stored: moraleOf(s, e) = COMBAT2.morale.base plus
//   colonists  + drafted (a soldier is steadier), + brave / steady, - craven (traits); - pain (untended wound damage);
//              - fallen allies of the fights now open (battlelog.js); +/- outnumbering (standing foes against drafted
//              colonists within `radius` tiles, the colonist counted); + leader (its squad's leader or the Marshal
//              within the radius, not itself); + fortress (a finished wall or defence within the radius);
//   foes       + elite (an elite or a nemesis), - beast; - hurt (hp lost, up to hurtFoeCap); - fallen (its raid's lost);
//              +/- outnumbering (standing colonists against its active fellows); + leader alive and near, - leaderDown
//              when the raid's leader fell; - fortress;
// clamped 0-100. Every `every` ticks (staggered by id) during a fight (a foe of an active raid on the map) moraleStep:
//   - a foe of an active raid with a colonist within the radius whose morale is under breakAt routs: foe.st.flee (it
//     walks off the map over the nearest edge, raiders.js), noted for the battle report. A still foe (the Rift), a
//     downed one or one already fleeing is left alone;
//   - a drafted colonist under breakAt with a foe near breaks: its order becomes a Retreat to the safe point (a player
//     order, mk 'c2r', so the military system leaves it) and it thinks 'Ran from the fight'; at rallyAt or more it
//     rallies (a Hold where it stands, which the military system takes over again);
//   - an undrafted colonist under breakAt with a foe near flees to the safe point (a need job 'cmb2Flee': walk there and
//     keep there fleeHours) once; the fire emergency and the work do not call it back meanwhile.
// The safe point (safePoint): the middle voxel of the Safe area when AREAS2 is on and it is painted, else orders.js
// shelterTile (a Shelter zone, else the hold centre).
// Determinism: no stream draw; scans in s.foes and s.col order.

import { W, PLANE, idx, inB, tileOfW } from '../core/grid.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { structDef } from '../core/content.js';
import { T, END, makeJob } from '../work/jobs.js';
import { beginJob, endJob } from '../work/reserve.js';
import { pain } from '../people/health.js';
import { addThought } from '../people/mood.js';
import { areas2On, areaCount, areaNth, SAFE_ID } from '../world/areas.js';
import { shelterTile, holdHere, milOrder, formationTile } from './orders.js';
import { foeStats } from './stats.js';
import { def } from './defs.js';
import { battlesRec, noteFled, noteRout } from './battlelog.js';
import { COMBAT2 } from '../../data/combat2.js';
import { reachableFrom } from '../work/windex.js';   // v0.9.4 W9-SHIP: flee away from the foe
export { combat2On, setCombat2 } from './wear.js';
import { combat2On } from './wear.js';
import { dreadMix, heldMix } from './mixstate.js';   // v0.10.3 THROW
import { dreadOf } from '../people/talents.js';   // v0.11.2: Warcry

const M = COMBAT2.morale;
const TW = 32;
const clamp = (v) => Math.max(0, Math.min(100, v | 0));
const capd = (v, cap) => Math.max(-cap, Math.min(cap, v));
const near = (a, b, r) => (a.z | 0) === (b.z | 0) && Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r;
const isCol = (e) => !!e && Array.isArray(e.sk);
const raidOf = (s, id) => { for (const r of s.raids) if (r.id === id) return r; return null; };
const foeUp = (s, f) => { if (!f || (f.st && f.st.down)) return false; const r = raidOf(s, f.raid); return !!r && r.stage === 'active'; };
const colUp = (c) => !c.hp.dead && !c.hp.down && !heldMix(c);   // v0.10.3: one asleep, frozen or changed counts for nobody

/** The safe point { x, y, z } (tiles). */
export function safePoint(s) {
  if (areas2On()) {
    const n = areaCount(s, SAFE_ID);
    if (n > 0) { const i = areaNth(s, SAFE_ID, n >> 1); if (i >= 0) { const z = (i / PLANE) | 0, p = i - z * PLANE; return { x: p % W, y: (p / W) | 0, z }; } }
  }
  const t = shelterTile(s);
  return t ? { x: t.x, y: t.y, z: t.z | 0 } : null;
}

const FORT = new Map();
function fortCat(k) {
  if (FORT.has(k)) return FORT.get(k);
  const d = structDef(k);
  const v = !!d && (d.cat === 'walls' || d.cat === 'defence');
  FORT.set(k, v);
  return v;
}
/** A finished wall or defence within r tiles of e (on its level)? */
function fortressNear(s, e, r) {
  const cx = tileOfW(e.x), cy = tileOfW(e.y), z = e.z | 0, occ = s.rt && s.rt.occ;
  if (!occ) return false;
  for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) {
    const x = cx + dx, y = cy + dy;
    if (!inB(x, y, z)) continue;
    const bi = occ[idx(x, y, z)];
    const b = bi >= 0 ? s.bld[bi] : null;
    if (b && (b.st === undefined || b.st === 'done') && fortCat(b.def)) return true;
  }
  return false;
}
function fallenCols(s) {
  const b = battlesRec(s);
  let n = 0;
  if (b) for (const r of b.open) n += r.dead.length;
  return n;
}
function leaderNear(s, col, R) {
  const m = s.colony.offices && s.colony.offices.marshal;
  for (const c of s.col) {
    if (c === col || !colUp(c) || !near(c, col, R)) continue;
    if (c.id === m) return true;
    if (col.squad && c.squad === col.squad) {
      // the squad's leader: its lowest-id standing member
      let lead = null;
      for (const x of s.col) if (x.squad === col.squad && colUp(x) && (lead === null || x.id < lead.id)) lead = x;
      if (lead === c) return true;
    }
  }
  return false;
}

/** A colonist's morale now (0-100). */
export function colMorale(s, col) {
  const R = M.radius * TW;
  let v = M.base;
  if (col.drafted) v += M.drafted;
  const tr = col.traits || [];
  if (tr.includes('brave')) v += M.brave;
  if (tr.includes('steady')) v += M.steady;
  if (tr.includes('craven')) v += M.craven;
  v -= Math.min(M.painCap, pain(col) * M.painPer);
  v -= Math.min(M.fallenCap, fallenCols(s) * M.fallenPer);
  let foes = 0, mates = 1;
  for (const f of s.foes) if (foeUp(s, f) && !(f.st && f.st.flee) && near(f, col, R)) foes++;
  for (const c of s.col) if (c !== col && c.drafted && colUp(c) && near(c, col, R)) mates++;
  v -= capd((foes - mates) * M.outnumberPer, M.outnumberCap);
  if (leaderNear(s, col, R)) v += M.leader;
  if (fortressNear(s, col, M.radius)) v += M.fortress;
  v -= dreadMix(col);   // v0.10.3: a fear mixture
  return clamp(v);
}
/** A foe's morale now (0-100). */
export function foeMorale(s, f) {
  const R = M.radius * TW;
  let v = M.base;
  const st = foeStats(f.kind), d = def('raider', f.kind);
  if (st.elite || (f.nem !== null && f.nem !== undefined)) v += M.elite;
  if (d && d.kind === 'beast') v += M.beast;
  if (f.hp && f.hp.max > 0) v -= Math.floor((M.hurtFoeCap * Math.max(0, f.hp.max - f.hp.hp)) / f.hp.max);
  const live = s.st.live && s.st.live[String(f.raid)];
  if (live) v -= Math.min(M.fallenCap, (live.lost | 0) * M.fallenPer);
  v -= dreadOf(s, f);   // v0.11.2: a Warcry close by
  let cols = 0, mates = 1, lead = false;
  for (const c of s.col) if (colUp(c) && near(c, f, R)) cols++;
  for (const g of s.foes) {
    if (g === f || g.raid !== f.raid || !foeUp(s, g) || (g.st && g.st.flee)) continue;
    if (near(g, f, R)) { mates++; if (g.st && g.st.lead) lead = true; }
  }
  v -= capd((cols - mates) * M.outnumberPer, M.outnumberCap);
  if (lead || (f.st && f.st.lead)) v += M.leader;
  else if (live && live.leadDown) v -= M.leaderDown;
  if (fortressNear(s, f, M.radius)) v -= M.fortress;
  v -= dreadMix(f);   // v0.10.3
  return clamp(v);
}
/** Morale of a colonist or a foe. */
export const moraleOf = (s, e) => (isCol(e) ? colMorale(s, e) : foeMorale(s, e));

const due = (s, id) => (s.tick + 3 * id) % M.every === 0;
/** v0.9.4: a foe that never routs (a Hollow thing: kind 'hollow'). */
const fearless = (f) => { const d = def('raider', f.kind); return !!d && d.kind === 'hollow'; };
function foeIsNear(s, col) {
  const R = M.radius * TW;
  for (const f of s.foes) if (foeUp(s, f) && !(f.st && f.st.flee) && near(f, col, R)) return true;
  return false;
}
function colIsNear(s, f) {
  const R = M.radius * TW;
  for (const c of s.col) if (colUp(c) && near(c, f, R)) return true;
  return false;
}
const atSafe = (col, p) => !!p && (col.z | 0) === p.z && Math.abs(tileOfW(col.x) - p.x) <= 2 && Math.abs(tileOfW(col.y) - p.y) <= 2;
const broken = (col) => !!(col.job && col.job.type === 'order' && col.job.mk === 'c2r');

// ---- v0.9.4 W9-SHIP: where a broken colonist runs ------------------------------------------------------------------
// The safe point falls back to the hold centre when no Safe area or Shelter zone is painted, and raiders make for the
// hold centre: a colonist who broke there ran into the raid (the legacy bot's holds lost a third of their people). With
// nothing painted, a colonist whose nerve breaks runs FLEE_TILES away from the nearest foe instead, to a tile it can reach.
const FLEE_TILES = 14;
/** The painted safe point (a Safe area, else a Shelter zone), or null when none is painted. */
function paintedSafe(s) {
  if (areas2On() && areaCount(s, SAFE_ID) > 0) return safePoint(s);
  if (s.zones.some((z) => z && (z.type === 'refuge' || z.type === 'shelter'))) return safePoint(s);
  return null;
}
/** Where col runs: the painted safe point, else a reachable tile away from the nearest foe (null: nowhere better). */
function runTo(s, col, painted) {
  if (painted) return painted;
  let f = null, bd = Infinity;
  for (const g of s.foes) {
    if (!foeUp(s, g) || (g.z | 0) !== (col.z | 0)) continue;
    const d = Math.abs(g.x - col.x) + Math.abs(g.y - col.y);
    if (d < bd) { bd = d; f = g; }
  }
  if (!f) return null;
  const dx = col.x - f.x, dy = col.y - f.y, len = Math.max(1, Math.abs(dx) + Math.abs(dy));
  const cx = tileOfW(col.x) + Math.round((FLEE_TILES * dx) / len), cy = tileOfW(col.y) + Math.round((FLEE_TILES * dy) / len), z = col.z | 0;
  for (let r = 0; r <= 4; r++) {
    for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
      if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
      const x = cx + ox, y = cy + oy;
      if (!inB(x, y, z)) continue;
      if (reachableFrom(s, col, idx(x, y, z))) return { x, y, z };
    }
  }
  return null;
}
/** A drafted colonist breaks: a Retreat to the safe point that the military system leaves alone. */
function soldierBreaks(s, col, p) {
  if (!p) return;
  if (!milOrder(s, col, 'retreat', formationTile(s, p.x, p.y, 0, p.z), { mk: 'c2r' })) return;
  col.job.by = 'p';
  addThought(s, col, 'cmb2_terror');
  noteRout(s, col);
}
/** An undrafted colonist runs for safety. */
function civilianFlees(s, col, p) {
  if (!p || atSafe(col, p) || !inB(p.x, p.y, p.z)) return;
  const j = col.job;
  if (j && j.type === 'cmb2Flee') return;
  if (j) endJob(s, col, END.INTERRUPT);
  col.path = null;
  beginJob(s, col, makeJob('cmb2Flee', -1, [T.goto(idx(p.x, p.y, p.z)), T.wait(M.fleeHours * TICKS_PER_HOUR)], { need: true }));
  addThought(s, col, 'cmb2_terror');
  noteRout(s, col);
}

/** The morale tick (fight.js calls it from the 'engage' slot while COMBAT2 is on). */
export function moraleStep(s) {
  if (!combat2On()) return;
  let fight = false;
  for (const f of s.foes) if (foeUp(s, f)) { fight = true; break; }
  if (!fight) {   // the fight is over: those who broke rally where they stand
    if (s.tick % M.every === 0) for (const col of s.col) if (col.drafted && colUp(col) && broken(col)) holdHere(s, col);
    return;
  }
  let p;
  const safe = () => (p === undefined ? (p = paintedSafe(s)) : p);   // v0.9.4: null when nothing is painted (runTo)
  // foes rout
  for (const f of s.foes) {
    if (!due(s, f.id) || !foeUp(s, f) || (f.st && (f.st.flee || f.st.bay)) || foeStats(f.kind).still) continue;   // v0.9.4: at bay
    if (heldMix(f) || (!colIsNear(s, f) && !dreadMix(f))) continue;   // v0.10.3: dread works from afar
    if (fearless(f)) continue;   // v0.9.4: the Hollow's husks and shades know no fear (they fight on, as before COMBAT2)
    if (foeMorale(s, f) < M.breakAt) {
      if (!f.st) f.st = { prey: null, bt: null };
      f.st.flee = true; f.st.rt = 1; f.target = null; f.st.bt = null;   // v0.9.4: rt marks a rout (raiders.js routedStuck)
      noteFled(s, f);
    }
  }
  // colonists break, rally or flee
  for (const col of s.col) {
    if (!due(s, col.id) || !colUp(col) || col.breakState) continue;
    if (col.drafted) {
      if (broken(col)) { if (colMorale(s, col) >= M.rallyAt) { holdHere(s, col); } continue; }
      if (!foeIsNear(s, col)) continue;
      if (colMorale(s, col) < M.breakAt) soldierBreaks(s, col, runTo(s, col, safe()));
      continue;
    }
    if (!foeIsNear(s, col)) continue;
    if (colMorale(s, col) < M.breakAt) civilianFlees(s, col, runTo(s, col, safe()));
  }
}

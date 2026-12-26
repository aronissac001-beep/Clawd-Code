// v0.8 MIL: war animals (docs/FEATURES-v08.md F6; owner MIL). Every rule runs only while MIL2 is on (defence/plans.js
// mil2On), so a hold with it off never makes the record and plays and hashes as before.
//
// Command warAnimal { animal, squad? } (applier here): a tame dog, wolf or pack wolf (MIL2.warKinds) starts its training at
// the kennel, and/or is given to squad `squad` (0: none). Training needs a finished kennel and a colonist with Animals
// >= MIL2.handlerMin who is not drafted (the best one, lowest id on ties): each dawn it adds a day and the handler some
// Animals XP; after MIL2.warTrainDays days the animal is a war animal (a Chronicle line). A war animal of a squad is drafted
// with it (its leader drafted): it leaves its pen, follows the leader within MIL2.warFollowR tiles, and when a live foe is
// within MIL2.warFightR tiles on its level it runs at it and bites every MIL2.warBiteEvery ticks (4 + 3 x size damage).
// Undrafted, the daily pen check takes it home.
// Saved on s.colony.mil.wa: { <animId>: { w: 0 | 1 (war), d: days trained, q: squad (0 none), n: name, k: kind } }.

import { W, PLANE, idx, tileOfW } from '../core/grid.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { registerApplier } from '../core/commands.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { def } from '../colony/defs.js';
import { addChron } from '../colony/chronicle.js';
import { requestPath, pathPending, GOAL } from '../systems/pathing.js';
import { colTile } from '../work/reserve.js';
import { awardXp, level } from '../people/skills.js';
import { damageFoe, raidById } from '../threat/raiders.js';
import { MIL2 } from '../../data/military2.js';
import { mil2On } from '../defence/plans.js';
import { ensureMil, squadLeader, maxSquads } from '../people/draft.js';
import { animVoxel, animalById } from './spawn.js';
import { heldMix } from '../threat/mixstate.js';   // v0.10.3 THROW

export const WAR_EVERY = 10;
const keys = (o) => Object.keys(o).map(Number).sort((p, q) => p - q);
const xyz = (v) => { const p = v % PLANE; return [p % W, (p / W) | 0, (v / PLANE) | 0]; };
const cheb = (a, b) => { const [ax, ay, az] = xyz(a), [bx, by, bz] = xyz(b); return az !== bz ? Infinity : Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
const done = (b) => !!b && (b.st === undefined || b.st === 'done');

/** The war record of animal id ({ w, d, q, n, k }) or null. */
export function warRec(s, id) { const m = s.colony && s.colony.mil; return (m && m.wa && m.wa[String(id)]) || null; }
/** Is animal a a trained war animal? */
export const isWar = (s, a) => mil2On() && !!a && !!warRec(s, a.id) && warRec(s, a.id).w === 1;
/** The war animals of squad q, by id. */
export function warAnimalsOf(s, q) {
  const m = s.colony && s.colony.mil, out = [];
  if (!mil2On() || !m || !m.wa) return out;
  for (const k of keys(m.wa)) { const r = m.wa[k]; if (r.q === q) { const a = animalById(s, k); if (a) out.push(a); } }
  return out;
}
/** Tame animals that could train (MIL2.warKinds), by id. */
export const warCandidates = (s) => s.anim.filter((a) => a && a.tame && MIL2.warKinds.includes(a.kind)).sort((p, q) => p.id - q.id);
export const kennelOf = (s) => { for (const b of s.bld) if (b && b.def === 'kennel' && done(b)) return b; return null; };
/** The handler who trains now: Animals >= handlerMin, alive, not drafted; the best (lowest id on ties), or null. */
export function handlerOf(s) {
  let best = null, bl = -1;
  for (const c of s.col) {
    if (!c || c.hp.dead || c.hp.down || c.drafted) continue;
    const l = level(c, 'animals');
    if (l >= MIL2.handlerMin && l > bl) { bl = l; best = c; }
  }
  return best;
}

/** The warAnimal applier. */
export function warAnimalCmd(s, c) {
  if (!mil2On()) return { ok: false, reason: 'War animals come in a later version' };
  const a = animalById(s, c.animal);
  if (!a || !a.tame) return { ok: false, reason: 'Only a tame animal can be trained' };
  const name = (def('animal', a.kind) || { name: a.kind }).name;
  if (!MIL2.warKinds.includes(a.kind)) return { ok: false, reason: `A ${name.toLowerCase()} cannot be a war animal` };
  if (c.squad !== undefined && c.squad !== null && c.squad > maxSquads(s)) return { ok: false, reason: 'No such squad' };
  const m = ensureMil(s);
  if (!m.wa) m.wa = {};
  let r = m.wa[String(a.id)];
  if (!r) {
    if (!kennelOf(s)) return { ok: false, reason: 'Build a kennel first' };
    r = m.wa[String(a.id)] = { w: 0, d: 0, q: 0, n: a.name || name, k: a.kind };
  }
  if (c.squad !== undefined && c.squad !== null) r.q = c.squad | 0;
  return { ok: true };
}

/** Dawn: training days, and records of animals that are gone. */
function daily(s, m) {
  const h = handlerOf(s), kennel = kennelOf(s);
  for (const k of keys(m.wa)) {
    const r = m.wa[k], a = animalById(s, k);
    if (!a || !a.tame) { delete m.wa[String(k)]; continue; }
    if (r.w || !h || !kennel) continue;
    r.d++;
    awardXp(s, h, 'animals', MIL2.handlerXp);
    if (r.d >= MIL2.warTrainDays) {
      r.w = 1;
      addChron(s, 'animal', 'chron_war_trained', { name: r.n, kind: (def('animal', a.kind) || { name: a.kind }).name.toLowerCase(), animId: a.id });
    }
  }
}
const liveFoe = (s, f) => {
  if (!f || (f.st && f.st.down) || !(f.hp && f.hp.hp > 0)) return false;
  if (f.raid === null || f.raid === undefined) return true;
  const r = raidById(s, f.raid);
  return !!r && (r.stage === 'active' || r.stage === 'retreat');
};
const foeVoxel = (f) => idx(Math.max(0, tileOfW(f.x)), Math.max(0, tileOfW(f.y)), f.z | 0);
/** Run at, or bite, the nearest live foe within warFightR tiles; true when it did. */
function fight(s, a) {
  const at = animVoxel(a);
  let best = null, bd = Infinity;
  for (const f of s.foes) {
    if (!liveFoe(s, f)) continue;
    const d = cheb(at, foeVoxel(f));
    if (d <= MIL2.warFightR && (d < bd || (d === bd && f.id < best.id))) { bd = d; best = f; }
  }
  if (!best) return false;
  const st = a.st || (a.st = { mode: 'wander', until: 0, target: null });
  if (bd <= 1) {
    a.path = null;
    if (s.tick - (st.bite | 0) >= MIL2.warBiteEvery) {
      st.bite = s.tick;
      const d = def('animal', a.kind) || {};
      damageFoe(s, best, 4 + 3 * ((d.size | 0) || 1), 'bite', { kind: 'anim', id: a.id });
    }
  } else if (!pathPending(s, 'a', a.id) && (!a.path || (s.tick + a.id) % 40 < WAR_EVERY)) requestPath(s, 'a', a.id, foeVoxel(best), GOAL.ADJ8);
  st.mode = 'graze'; st.until = s.tick + 60;   // keep the wild AI from leading it off
  return true;
}
/** Tick system (slot 'animals', after the AI). */
export function warSystem(s) {
  if (!mil2On()) return;
  const m = s.colony && s.colony.mil;
  if (!m || !m.wa) return;
  if (s.tick % TICKS_PER_DAY === 0) daily(s, m);
  const ph = s.tick % WAR_EVERY;
  for (const k of keys(m.wa)) {
    if (k % WAR_EVERY !== ph) continue;
    const r = m.wa[k];
    if (!r.w || !r.q) continue;
    const a = animalById(s, k);
    if (!a || (a.st && a.st.mode === 'manhunt') || heldMix(a)) continue;   // v0.10.3 THROW
    const lead = squadLeader(s, r.q);
    if (!lead || !lead.drafted) continue;
    a.pen = null;
    if (fight(s, a)) continue;
    const goal = colTile(lead);
    if (a.path || pathPending(s, 'a', a.id)) continue;
    if (cheb(animVoxel(a), goal) <= MIL2.warFollowR) continue;
    requestPath(s, 'a', a.id, goal, GOAL.ADJ8);
    a.st = { ...(a.st || {}), mode: 'graze', until: s.tick + 60, target: null };
  }
}

/** The warAnimal applier and the war system (idempotent; animals/index.js calls it). */
export function installWar() {
  registerApplier('warAnimal', warAnimalCmd);
  if (!tickSystems().some((x) => x.slot === 'animals' && x.name === 'mil2-war')) registerSystem('animals', 'mil2-war', warSystem, 27);
}

// v0.8 FARM: the roles of tame animals (docs/FEATURES-v08.md F5; owner FARM). Every rule runs only while FARM2 is on
// (world/plants.js farm2On), so a hold with it off never makes the record and plays and hashes as before.
//
// Command animalRole { animal, role: none | pet | pack | plough | guard, col?, zone? } (applier here):
//   pet     a tame dog or cat adopted by colonist `col` (a.owner = col). The owner gets 'pet_near' (+petMood) each hour
//           they are within petNearR tiles of it; when it dies, 'pet_died' (-12 for petDiedD days) and a Chronicle line.
//           A pet cat keeps vermin down: food in a room where a tame cat stands rots catRotCutPct % slower.
//   pack    a tame mule (or steppe pony) walks with hauler `col`: they carry mulePct % (col.gear.pack = the mule's id;
//           js/game/work/construct.js capUnits reads it through setCarryHook while FARM2 is on).
//   plough  a tame ox (or longhorn) works grow zone `zone` (the nearest grow zone when none is named): that zone sows
//           at oxSowPct % speed (work/givers/grow.js).
//   guard   a tame dog keeps the hold.
// A dog (pet or guard) that sees a foe within barkR tiles on its level barks: a Chronicle line, and if the foe's raid
// was not yet sighted, it is now (raiders.js setStage, the same step the watch takes). Nothing is known before a dog
// sees it. Animals with a role leave their pen (pens.js pensSystem leaves them be); 'none' sends one back to a pen.
// The record lives on s.colony.farm.a (world/plants.js ensureFarm): { <animId>: { r, c, z, b } }.

import { W, PLANE, idx, D } from '../core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { registerApplier } from '../core/commands.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { def } from '../colony/defs.js';
import { addChron } from '../colony/chronicle.js';
import { addThought } from '../people/mood.js';
import { requestPath, pathPending, GOAL } from '../systems/pathing.js';
import { colTile } from '../work/reserve.js';
import { setCarryHook } from '../work/construct.js';
import { rotPct, shelfTicks, ROT, underRoof } from '../work/rot.js';
import { worldStage2 } from '../world/worldrec.js';
import { farm2On, farmRec, ensureFarm, growTilesOf } from '../world/plants.js';
import { setStage } from '../threat/raiders.js';
import { FARM2, ROLE_IDS, ROLE_KINDS } from '../../data/farm2.js';
import { animVoxel, animalById } from './spawn.js';
import { penFor } from './pens.js';

export const ROLE_EVERY = 20;
const STAGE_ORDER = ['warned', 'sighted', 'imminent', 'active', 'retreat', 'ended'];
const keys = (o) => Object.keys(o).map(Number).sort((p, q) => p - q);
const colById = (s, id) => { for (const c of s.col) if (c && c.id === id) return c; return null; };
const alive = (c) => !!c && !c.hp.dead;
const xyz = (v) => { const p = v % PLANE; return [p % W, (p / W) | 0, (v / PLANE) | 0]; };
const cheb = (a, b) => { const [ax, ay, az] = xyz(a), [bx, by, bz] = xyz(b); return az !== bz ? Infinity : Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };

/** The role record of animal `id` ({ r, c, z, b }) or null. */
export function roleRec(s, id) { const F = farmRec(s); return (F && F.a && F.a[String(id)]) || null; }
/** The animal's role id ('none' when it has none or FARM2 is off). */
export const roleOf = (s, a) => { if (!farm2On()) return 'none'; const r = roleRec(s, a.id); return r ? r.r : 'none'; };
/** Can an animal of this kind take the role? */
export const roleFits = (kind, role) => role === 'none' || (ROLE_KINDS[role] || []).includes(kind);
/** The roles open to an animal of this kind, in ROLE_IDS order. */
export const rolesFor = (kind) => ROLE_IDS.filter((r) => roleFits(kind, r));
/** The plough ox working grow zone zid, or null (FARM2 on). */
export function ploughOf(s, zid) {
  if (!zid || !farm2On()) return null;
  const F = farmRec(s);
  if (!F || !F.a) return null;
  for (const k of keys(F.a)) { const r = F.a[k]; if (r.r === 'plough' && r.z === zid) { const a = animalById(s, k); if (a) return a; } }
  return null;
}
/** The pets of colonist colId (animals), id order. */
export function petsOf(s, colId) {
  const F = farmRec(s), out = [];
  if (!F || !F.a || !farm2On()) return out;
  for (const k of keys(F.a)) { const r = F.a[k]; if (r.r === 'pet' && r.c === colId) { const a = animalById(s, k); if (a) out.push(a); } }
  return out;
}

function clearPack(s, r, id) { const c = r && r.c !== null ? colById(s, r.c) : null; if (c && c.gear && c.gear.pack === id) delete c.gear.pack; }

/** Apply a role (the animalRole applier and tests). Returns { ok, reason? }. */
export function setRole(s, a, role, colId = null, zoneId = null) {
  if (!farm2On()) return { ok: false, reason: 'Animal roles come in a later version' };
  if (!a || !a.tame) return { ok: false, reason: 'Only a tame animal takes a role' };
  if (!ROLE_IDS.includes(role)) return { ok: false, reason: 'No such role' };
  const kindName = (def('animal', a.kind) || { name: a.kind }).name;
  if (!roleFits(a.kind, role)) return { ok: false, reason: `A ${kindName.toLowerCase()} cannot do that` };
  const F = ensureFarm(s), key = String(a.id), old = F.a[key] || null;
  if (role === 'none') {
    if (old) { clearPack(s, old, a.id); delete F.a[key]; }
    const p = penFor(s, a);
    if (p) a.pen = p.id;
    return { ok: true };
  }
  let c = null, z = null;
  if (role === 'pet' || role === 'pack') {
    c = colById(s, colId);
    if (!alive(c)) return { ok: false, reason: role === 'pet' ? 'Pick who adopts it' : 'Pick the hauler it walks with' };
  }
  if (role === 'plough') {
    const grows = s.zones.filter((q) => q.type === 'grow');
    if (zoneId !== null && zoneId !== undefined) z = grows.find((q) => q.id === zoneId) || null;
    else {
      let bd = Infinity;
      const at = animVoxel(a);
      for (const q of grows) { const t = growTilesOf(s, q.id); if (!t.length) continue; const d = cheb(at, t[t.length >> 1]); if (d < bd) { bd = d; z = q; } }
    }
    if (!z) return { ok: false, reason: 'Make a grow zone for it to plough' };
  }
  if (old) clearPack(s, old, a.id);
  if (role === 'pack') {   // one pack animal per hauler
    for (const k of keys(F.a)) { const r = F.a[k]; if (k !== a.id && r.r === 'pack' && r.c === c.id) delete F.a[String(k)]; }
    if (!c.gear) c.gear = { slots: {}, outfit: null };
    c.gear.pack = a.id;
  }
  F.a[key] = { r: role, c: c ? c.id : null, z: z ? z.id : null, b: old && old.b !== undefined ? old.b : null, n: a.name || kindName, kind: a.kind };
  if (role === 'pet') a.owner = c.id;
  a.pen = null;
  return { ok: true };
}

/** Carry percent for a hauler (construct.js capUnits): mulePct while a pack animal walks with them. */
const carryHook = (col) => (col && col.gear && col.gear.pack && farm2On() ? FARM2.mulePct : 100);

// ---- the role system --------------------------------------------------------------------------------------------
function follow(s, a, goal) {
  if (a.path || pathPending(s, 'a', a.id)) return;
  if (a.st && (a.st.mode === 'held' || a.st.mode === 'manhunt' || a.st.mode === 'flee')) return;
  if (cheb(animVoxel(a), goal) <= 2) return;
  requestPath(s, 'a', a.id, goal, GOAL.TILE);
  if (a.st) a.st.mode = 'wander';
}
const foeName = (f) => { for (const k of ['raider', 'beast', 'animal']) { const d = def(k, f.kind); if (d && d.name) return d.name.toLowerCase(); } return String(f.kind || 'a foe').replace(/_/g, ' '); };
function bark(s, a, r) {
  const at = animVoxel(a);
  let best = null, bd = Infinity;
  for (const f of s.foes) {
    if (!f || (f.hp && f.hp.hp <= 0)) continue;
    const fv = idx(Math.max(0, Math.floor(f.x / 32)), Math.max(0, Math.floor(f.y / 32)), D > 1 ? f.z | 0 : 0);
    const d = cheb(at, fv);
    if (d <= FARM2.barkR && (d < bd || (d === bd && f.id < best.id))) { bd = d; best = f; }
  }
  if (!best || r.b === best.id) return;
  r.b = best.id;
  addChron(s, 'animal', 'chron_dog_bark', { dog: a.name || 'A dog', foe: 'a ' + foeName(best), animId: a.id });
  const raid = best.raid !== null && best.raid !== undefined ? (s.raids || []).find((x) => x && x.id === best.raid) : null;
  if (raid && STAGE_ORDER.indexOf(raid.stage) >= 0 && STAGE_ORDER.indexOf(raid.stage) < 1) setStage(s, raid, 'sighted');
}
function hourly(s, F) {
  for (const k of keys(F.a)) {
    const r = F.a[k], a = animalById(s, k), c = r.c !== null ? colById(s, r.c) : null;
    if (!a) {   // the animal died (or was butchered)
      if (r.r === 'pet' && alive(c)) {
        addThought(s, c, 'pet_died');
        const d = def('animal', r.kind || '') || null;
        addChron(s, 'animal', 'chron_pet_died', { name: c.name, pet: r.n || 'a pet', kind: d ? d.name.toLowerCase() : 'companion', colId: c.id });
      }
      clearPack(s, r, k);
      delete F.a[String(k)];
      continue;
    }
    if (r.r === 'pet' && alive(c) && cheb(animVoxel(a), colTile(c)) <= FARM2.petNearR) addThought(s, c, 'pet_near');
    if (r.r === 'pack' && !alive(c)) { clearPack(s, r, k); delete F.a[String(k)]; }
  }
}
/** Cats keep vermin down: food stacks in a room where a tame cat stands lose catRotCutPct % of this rot step's ageing. */
function catsRot(s) {
  if (!worldStage2() || !s.rt.room) return;
  const rooms = new Set();
  for (const a of s.anim) if (a.tame && a.kind === 'cat') { const r = s.rt.room[animVoxel(a)]; if (r) rooms.add(r); }
  if (!rooms.size) return;
  for (const it of s.items) {
    if (!it || !it.age) continue;
    const life = shelfTicks(it.k);
    if (!life) continue;
    const i = idx(it.x, it.y, it.z | 0);
    if (!rooms.has(s.rt.room[i])) continue;
    let p = rotPct(s, i);
    const rr = (def('item', it.k) || {}).roofRotPct;
    if (rr !== undefined && underRoof(s, i)) p = Math.floor((p * rr) / 100);
    const back = Math.floor((Math.floor((ROT.every * p) / 100) * FARM2.catRotCutPct) / 100);
    if (back > 0) it.age = Math.max(0, it.age - back);
  }
}
/** Tick system (slot 'animals', after the AI): follow, plough, bark; hourly thoughts and deaths; cats against rot. */
export function rolesSystem(s) {
  if (!farm2On()) return;
  if (s.tick % ROT.every === 0) catsRot(s);
  const F = farmRec(s);
  if (!F || !F.a) return;
  if (s.tick % TICKS_PER_HOUR === 0) hourly(s, F);
  const ph = s.tick % ROLE_EVERY;
  for (const k of keys(F.a)) {
    if ((k + ROLE_EVERY / 2) % ROLE_EVERY !== ph) continue;
    const r = F.a[k], a = animalById(s, k);
    if (!a) continue;
    if ((r.r === 'pet' || r.r === 'pack') && r.c !== null) { const c = colById(s, r.c); if (alive(c) && !c.hp.down) follow(s, a, colTile(c)); }
    else if (r.r === 'plough' && r.z !== null) {
      const t = growTilesOf(s, r.z);
      if (t.length && s.L.zone[animVoxel(a)] !== r.z) follow(s, a, t[(k * 7) % t.length]);
    }
    if (a.kind === 'dog' && (r.r === 'pet' || r.r === 'guard')) bark(s, a, r);
  }
}

/** The animalRole and penCfg appliers, the role system and the carry hook (idempotent; animals/index.js calls it). */
export function installRoles() {
  registerApplier('animalRole', (s, c) => {
    const a = animalById(s, c.animal);
    return setRole(s, a, c.role, c.col === undefined ? null : c.col, c.zone === undefined ? null : c.zone);
  });
  registerApplier('penCfg', (s, c) => {
    if (!farm2On()) return { ok: false, reason: 'Breeding settings come in a later version' };
    const z = s.zones.find((q) => q.id === c.zoneId && q.type === 'pen');
    if (!z) return { ok: false, reason: 'No such pen' };
    const F = ensureFarm(s), k = String(z.id), p = F.p[k] || (F.p[k] = { breed: 1, cap: 0 });
    if (c.breed !== undefined) p.breed = c.breed ? 1 : 0;
    if (c.cap !== undefined) p.cap = c.cap | 0;
    return { ok: true };
  });
  setCarryHook(carryHook);
  if (!tickSystems().some((x) => x.slot === 'animals' && x.name === 'farm2-roles')) registerSystem('animals', 'farm2-roles', rolesSystem, 25);
}
void TICKS_PER_DAY;

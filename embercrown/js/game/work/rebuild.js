// v0.9.8: Rebuild what was destroyed (owner request). A hold setting (the `rebuildSet` command; Settings > Play > Rebuild
// destroyed buildings): while it is on, a finished building or piece of furniture DESTROYED by fire, a raid, a beast, a
// blast, a collapse or a machine breaking (apply.js removeBuilding(s, b, true); never one the player deconstructed or
// cancelled, which pass destroyed = false) is queued, and once its spot is safe (no foe within REBUILD.foeR tiles, no
// flame on or beside it, no water 2 deep on it) a blueprint of the same def, material and rotation is placed back on
// the same tiles through the `place` command, so builders restore it. A spot that cannot take it any more (blocked,
// mined out, rebuilt by hand) drops the row; a row still unsafe after REBUILD.keepD days is dropped too. One short
// letter a day lists what is going back up.
//
// Saved state (lazy): s.colony.rebuild = { on: 0 | 1, q: [[def, x, y, z, rot, mat, day]], n: [names waiting for the
// letter], lt: day of the last letter }. A hold with no record (every hold before v0.9.8, and the bots) plays and
// hashes as before: the setting is off until the player turns it on. js/main.js turns it on for a NEW hold.
// Deterministic: hooks and an hourly sweep in queue order; no stream draw.

import { W, H, PLANE, TILE } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier, applyCommand } from '../core/commands.js';
import { TICKS_PER_HOUR, dayOf } from '../core/time.js';
import { structDef, sizeOf } from '../core/content.js';
import { burning } from '../world/fire.js';
import { FL } from '../world/pass.js';
import { sendLetter } from '../threat/letters.js';

export const REBUILD = Object.freeze({ foeR: 12, keepD: 3, max: 64 });

/** The record, or null (never created by a read). */
export const rebuildRec = (s) => (s.colony && s.colony.rebuild) || null;
/** Is the setting on in this hold? */
export const rebuildOn = (s) => { const r = rebuildRec(s); return !!(r && r.on); };
/** Turn the setting on or off (the command; also js/main.js for a new hold). */
export function setRebuild(s, on) {
  const r = s.colony.rebuild || (s.colony.rebuild = { on: 0, q: [], n: [], lt: -1 });
  r.on = on ? 1 : 0;
  if (!on) { r.q = []; r.n = []; }
  return r;
}
function rebuildCmd(s, c) { setRebuild(s, !!c.on); return { ok: true, n: 1 }; }

/** BUS.removed: queue a destroyed, finished building while the setting is on. */
function onRemoved(s, b, destroyed) {
  if (!destroyed || !b || b.st !== 'done' || !rebuildOn(s)) return;
  const d = structDef(b.def);
  if (!d || d.kind === 'zone' || d.kind === 'designation') return;
  const r = rebuildRec(s);
  if (r.q.length >= REBUILD.max) return;
  r.q.push([b.def, b.x, b.y, b.z | 0, b.rot | 0, b.mat || null, dayOf(s.tick)]);
}

/** Is the spot of row q safe to build on now? */
function safeNow(s, q) {
  const [defId, x, y, z, rot] = q;
  const d = structDef(defId), [w, h] = sizeOf(d, rot), fl = s.L.fluid;
  for (const f of s.foes || []) {
    if (!f || (f.hp && f.hp.dead) || (f.z | 0) !== z) continue;
    const fx = Math.floor(f.x / TILE), fy = Math.floor(f.y / TILE);
    if (Math.abs(fx - x) <= REBUILD.foeR && Math.abs(fy - y) <= REBUILD.foeR) return false;
  }
  for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) {
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const i = z * PLANE + yy * W + xx;
    if (burning(s, i)) return false;
    const inside = xx >= x && xx < x + w && yy >= y && yy < y + h;
    if (inside && fl && (fl[i] & FL.DEPTH) >= 2) return false;
  }
  return true;
}

/** The hourly sweep: place what is safe, drop what cannot go back or waited too long, batch the letter. */
export function rebuildTick(s) {
  const r = rebuildRec(s);
  if (!r || !r.on || s.tick % TICKS_PER_HOUR !== 0) return 0;
  const day = dayOf(s.tick);
  let placed = 0;
  if (r.q.length) {
    const keep = [];
    for (const q of r.q) {
      if (!safeNow(s, q)) { if (day - q[6] < REBUILD.keepD) keep.push(q); continue; }
      const [defId, x, y, z, rot, mat] = q;
      const cmd = { t: 'place', def: defId, x, y, z, rot };
      if (mat) cmd.mat = mat;
      let res = null;
      try { res = applyCommand(s, cmd); } catch (_) { res = null; }
      if (res && res.ok) { placed++; const d = structDef(defId); r.n.push(d && d.name ? d.name : defId); }
      // refused (blocked, invalid, already rebuilt by hand): the row goes
    }
    r.q = keep;
  }
  // one letter a day lists what went back up
  if (r.n.length && day !== r.lt) {
    const counts = new Map();
    for (const nm of r.n) counts.set(nm, (counts.get(nm) || 0) + 1);
    const list = [...counts].map(([nm, n]) => (n > 1 ? `${nm} x${n}` : nm)).join(', ');
    sendLetter(s, 'minor', { title: 'Rebuilding', text: `Builders will put back what was destroyed: ${list}. Blueprints are placed where each stood. Settings, Play turns this off.`, data: { k: 'rebuild', n: r.n.length } });
    r.n = [];
    r.lt = day;
  }
  return placed;
}

/** Install (work/index.js installWork): the command, the hook and the hourly sweep. */
export function installRebuild() {
  if (!BUS.removed.includes(onRemoved)) BUS.removed.unshift(onRemoved);   // first: later hooks may clear the record's state
  registerApplier('rebuildSet', rebuildCmd);
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'rebuild')) registerSystem('colony', 'rebuild', rebuildTick, 149);
}

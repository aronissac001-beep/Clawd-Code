// ============================================================================
// ZONEFALL 3 — what the island remembers between sessions, besides your base:
// looted crates, mined nodes and felled trees, cleared garrisons, open vaults,
// where you left every vehicle, and events that were still going on.
//   Persist.save()            -> plain data for the save file
//   Persist.restore(data)     (after the world, the base and G.t are back)
//   Persist.seeded(seed, fn)  run fn with a seeded Math.random, so an island's
//                             crates land in the same spots every time it's built
// Times are absolute G.t (the run's clock carries on where it stopped).
// ============================================================================
import { G } from './state.js';
import { Live } from './world/live.js';
import { Inv } from './inventory.js';
import { Cargo } from './cargo.js';
import { Events } from './events.js';
import { rng } from './util.js';

const r1 = v => Math.round(v * 10) / 10;
const keyOf = o => o.type + '|' + r1(o.x) + '|' + r1(o.y ?? 0) + '|' + r1(o.z);
const arr = v => (Array.isArray(v) ? v : []);

export const Persist = {
  seeded(seed, fn) {
    const real = Math.random; Math.random = rng(((seed | 0) ^ 0x3c6ef372) >>> 0);
    try { return fn(); } finally { Math.random = real; }
  },
  /** the crates, nodes and spawns the island was built with (what events bring later isn't part of it) */
  mark() { for (const c of G.containers) { c.base = true; c.lockable = !!c.locked; } },
  // ---------------------------------------------------------------- save
  save() {
    const now = G.t, crates = [], nodes = [], trees = [], guards = [], doors = [], mons = [];
    for (const c of G.containers) {
      if (!c.base) continue;
      if (c.gone) { if (c.respawnAt > now) crates.push([keyOf(c), 0, r1(c.respawnAt)]); }
      else if (c.locked && c.hackEnd) crates.push([keyOf(c), 2, r1(c.hackEnd)]);
      else if (c.inv || (c.lockable && !c.locked)) crates.push([keyOf(c), 1, r1(c.openedAt || 0), c.inv ? c.inv.toJSON() : null, c.locked ? 1 : 0]);
    }
    for (const n of G.nodes) if (n.gone && n.respawnAt > now) nodes.push([keyOf(n), r1(n.respawnAt)]);
    for (const [id, at] of Live.vegHidden) if (at > now) trees.push([id, Math.round(at)]);
    G.spawns.forEach((s, i) => { const at = s.actor && s.actor.dead ? now : s.deadAt; if (now - at < (s.opts.respawn || 900)) guards.push([i, s.kind, r1(at)]); });
    for (const d of G.doors) if (d.card && !d.puzzle && d.nid && (!d.locked || d.outS)) doors.push([d.nid, r1(d.unlockT || 0), d.outS || 0, d.open ? 1 : 0, d.locked ? 1 : 0]); // (a locked one you came through still opens from inside)
    G.monuments.forEach((m, i) => { if (m.power > now || m.lever > now) mons.push([i, r1(m.power || 0), r1(m.lever || 0)]); });
    return {
      crates, nodes, trees, guards, doors, mons, arts: G.anomalies.map(a => [a.art || 0, Math.round(a.artAt || 0)]),
      cars: G.vehicles ? G.vehicles.save() : null, cargo: Cargo.save(), train: G.train ? G.train.save() : null, ev: Events.save(),
    };
  },
  // ---------------------------------------------------------------- restore
  restore(S) {
    if (!S || typeof S !== 'object') return;
    const step = (what, fn) => { try { fn(); } catch (e) { console.warn('restore ' + what, e); } }; // one bad part never costs you the rest
    step('crates', () => {
      const by = new Map(); for (const c of G.containers) if (c.base) by.set(keyOf(c), c);
      for (const [k, st, t, inv, lk] of arr(S.crates)) {
        const c = by.get(k); if (!c) continue;
        if (st === 0) { c.gone = true; c.mesh.visible = false; c.col.off = true; c.respawnAt = t; c.inv = null; }
        else if (st === 2) { c.locked = true; c.hackEnd = t; }
        else { if (Array.isArray(inv)) c.inv = Inv.from(inv, 12); c.openedAt = t; c.opened = !!t; if (c.locked && !lk) { c.locked = false; c.hackEnd = 0; } }
      }
    });
    step('nodes', () => {
      const by = new Map(); for (const n of G.nodes) by.set(keyOf(n), n);
      for (const [k, at] of arr(S.nodes)) { const n = by.get(k); if (n) { n.gone = true; n.hp = 0; n.mesh.visible = false; n.col.off = true; n.respawnAt = at; } }
    });
    step('trees', () => { for (const [id, at] of arr(S.trees)) { const v = Live.vegById.get(id); if (v) { Live.vegHidden.set(id, at); Live.veg.set(id, 0); if (v.col) v.col.off = true; } } });
    step('guards', () => { for (const [i, kind, at] of arr(S.guards)) { const s = G.spawns[i]; if (s && s.kind === kind) s.deadAt = at; } });
    step('doors', () => {
      const by = new Map(); for (const d of G.doors) if (d.nid) by.set(d.nid, d);
      for (const [nid, t, outS, open, lk] of arr(S.doors)) { const d = by.get(nid); if (d && d.card && !d.puzzle) { d.locked = !!lk; d.unlockT = t; d.outS = outS; if (open) { d.open = true; d.a = 0.99; } } }
    });
    step('monuments', () => { for (const [i, p, l] of arr(S.mons)) { const m = G.monuments[i]; if (m) { m.power = p; m.lever = l; } } });
    step('artifacts', () => arr(S.arts).forEach((e, i) => { const a = G.anomalies[i]; if (a && Array.isArray(e)) { a.art = e[0] || null; a.artAt = e[1] || 0; } }));
    step('vehicles', () => { if (G.vehicles && S.cars) G.vehicles.restore(S.cars); });
    step('cargo ship', () => Cargo.restore(S.cargo));
    step('train', () => { if (G.train) G.train.restore(S.train); });
    step('events', () => Events.restore(S.ev));
  },
};

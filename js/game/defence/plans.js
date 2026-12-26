// v0.8 MIL: defence plans, the plan alert, siege crews, squad kit and barracks (docs/FEATURES-v08.md F6; owner MIL).
// Every rule here runs only while MIL2 is on (js/game/core/flags.js; tests and ?mil2=1 force it with setMil2), so a hold
// with it off never makes a field below and plays and hashes as before.
//
// Saved on s.colony.mil (people/draft.js; plain JSON, each field made on first use):
//   plans  [[id, name, rows]] (at most MIL2.plans) where a row is [q, k, r]: q a squad id (1..6) or 0 for the civilians,
//          k a station kind (STATION_KINDS: muster, tower, engine, gate, wall for a squad; refuge for the civilians) and r
//          the building id (tower, engine, gate), the area zone id (wall, refuge) or 0 (the muster point, the hold refuge)
//   pseq   the last plan id given;  auto  the plan raised by itself when a foe is first sighted (or null)
//   plan   the raised plan (or null);  ps  [[q, k, r, [voxels]]] its squads' stations, resolved ONCE when it rises
//   pr     the civilians' refuge voxel (-1: the hold refuge);  ar  [raid ids] already met by an automatic alert
//   wa     war animals (animals/war.js)
// Per squad, entry e of mil.sq gains e[6] = { mode: 'melee' | 'ranged', ammo: null | 'bolt' | 'stone', sleep: 0 | 1 }
// (the kit, set through the `squad` command's uniform object), and a soldier's col.gear gains ammo = [kind, n].
// Commands (appliers below): defPlan { op: add | edit | remove, id?, name?, row?: [q, k, r], auto? } and
// defAlert { plan: id | null }. (The `alert` command keeps its Peace | Muster | Shelter levels.)
// Siege: with any plan made, a ballista or an engine fires only with a crew the raised plan put on it (job.stb, below).

import { MIL2 as FLAG } from '../core/flags.js';
import { MIL2, STATION_KINDS, KIT_MODES, AMMO_KINDS, SIEGE_TAGS } from '../../data/military2.js';
import { SIEGE } from '../../data/structures/defence.js';
import { registerApplier } from '../core/commands.js';
import { W, H, PLANE, idx, inB, tileOfW } from '../core/grid.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { def } from '../core/content.js';
import { structDef, hasFlag } from '../world/defs.js';
import { footprint } from '../world/pass.js';
import { roomInfo } from '../world/rooms.js';
import { addChron } from '../colony/chronicle.js';
import { candidates as itemCands } from '../work/items.js';
import { isTower } from './towers.js';
import { setCrewHook as ballistaCrew } from './ballista.js';
import { setCrewHook as engineCrew } from './engines.js';
import { formationTile, shelterTile } from '../threat/orders.js';
import { ensureMil, squadList, squadMembers, squadMil, musterPoint, setAlert, maxSquads } from '../people/draft.js';

let forced = null;
/** Is MIL2 on (the flag, or a test or ?mil2=1 forcing it)? */
export const mil2On = () => (forced === null ? FLAG : forced);
/** Force MIL2 on or off for tests and the debug URL; null goes back to the flag. */
export function setMil2(v) { forced = v === null || v === undefined ? null : !!v; }

const milOf = (s) => (s && s.colony && s.colony.mil) || null;
const xyz = (i) => { const z = (i / PLANE) | 0, p = i - z * PLANE; return { x: p % W, y: (p / W) | 0, z }; };
const done = (b) => !!b && (b.st === undefined || b.st === 'done');
const open = (s, i) => i >= 0 && s.rt.walkCost[i] !== 0;

// ---- plans --------------------------------------------------------------------------------------------------
/** The plans: [{ id, name, rows: [[q, k, r]] }] by id. */
export function planList(s) { const m = milOf(s); return m && m.plans ? m.plans.map(([id, name, rows]) => ({ id, name, rows })) : []; }
export const planById = (s, id) => planList(s).find((p) => p.id === id) || null;
export const raisedPlan = (s) => { const m = milOf(s); return m && m.plan ? planById(s, m.plan) : null; };
export const autoPlan = (s) => { const m = milOf(s); return m && m.auto ? m.auto : null; };

/** Is building b an engine a crew works (a ballista, or a SIEGE row with crew)? */
export const isEngineBld = (b) => done(b) && (b.def === 'ballista' || b.def === 'emberthrower' || !!(SIEGE[b.def] && SIEGE[b.def].crew));
/** Is b a gate: a finished door with open ground (room 0) on one side? */
function isGate(s, b) {
  if (!done(b)) return false;
  const d = structDef(b.def);
  if (!d || !hasFlag(d, 'door')) return false;
  const z = b.z | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = b.x + dx, y = b.y + dy; if (inB(x, y, z) && s.rt.room[idx(x, y, z)] === 0 && open(s, idx(x, y, z))) return true; }
  return false;
}
const areaZone = (s, id) => s.zones.find((z) => z && z.id === id && z.type === 'area') || null;
const zoneName = (z) => (z && z.name) || `Area ${z ? z.id : '?'}`;
const bldName = (b) => `${(structDef(b.def) || { name: b.def }).name} ${b.id}`;

/** Does row [q, k, r] name something that stands? null when yes, else the reason. */
function rowCheck(s, q, k, r) {
  if (!Number.isInteger(q) || q < 0 || q > maxSquads(s)) return 'no such squad';
  if (!STATION_KINDS.includes(k)) return 'no such station';
  if (q === 0) { if (k !== 'refuge') return 'civilians go to a refuge'; return r === 0 || areaZone(s, r) ? null : 'no such area'; }
  if (k === 'refuge') return 'a squad holds a station, not a refuge';
  if (k === 'muster') return null;
  if (k === 'wall') return areaZone(s, r) ? null : 'no such area';
  const b = s.bld[r] && s.bld[r].id === r ? s.bld[r] : s.bld.find((x) => x && x.id === r);
  if (k === 'tower') return isTower(b) ? null : 'no such tower';
  if (k === 'engine') return isEngineBld(b) ? null : 'no such engine';
  if (k === 'gate') return b && isGate(s, b) ? null : 'no such gate';
  return 'no such station';
}
const bldOf = (s, id) => { const b = s.bld[id]; if (b && b.id === id) return b; return s.bld.find((x) => x && x.id === id) || null; };

/** The stations a squad (q > 0) or the civilians (q 0) may take: [{ k, r, label }] (muster or the hold refuge first). */
export function stationOptions(s, q) {
  const out = [];
  if (q === 0) {
    out.push({ k: 'refuge', r: 0, label: 'Hold refuge' });
    for (const z of s.zones) if (z && z.type === 'area') out.push({ k: 'refuge', r: z.id, label: zoneName(z) });
    return out;
  }
  out.push({ k: 'muster', r: 0, label: 'Muster point' });
  for (const b of s.bld) if (isTower(b)) out.push({ k: 'tower', r: b.id, label: bldName(b) });
  for (const b of s.bld) if (isEngineBld(b)) out.push({ k: 'engine', r: b.id, label: bldName(b) });
  let g = 0;
  for (const b of s.bld) if (g < MIL2.gateMax && b && isGate(s, b)) { out.push({ k: 'gate', r: b.id, label: `Gate ${b.id}` }); g++; }
  for (const z of s.zones) if (z && z.type === 'area') out.push({ k: 'wall', r: z.id, label: `Wall: ${zoneName(z)}` });
  return out;
}
/** A row's station as text ("Watchtower 12", "Wall: east", "Muster point"). */
export function stationLabel(s, k, r) {
  if (k === 'muster') return 'Muster point';
  if (k === 'refuge') { const z = r ? areaZone(s, r) : null; return r ? (z ? zoneName(z) : 'gone') : 'Hold refuge'; }
  if (k === 'wall') { const z = areaZone(s, r); return z ? `Wall: ${zoneName(z)}` : 'gone'; }
  const b = bldOf(s, r);
  return !b ? 'gone' : k === 'gate' ? `Gate ${b.id}` : bldName(b);
}
const sortRows = (rows) => rows.sort((a, b) => (a[0] === 0) - (b[0] === 0) || a[0] - b[0]);
function defaultRows(s) {
  const rows = squadList(s).map((sq) => [sq.id, 'muster', 0]);
  rows.push([0, 'refuge', 0]);
  return sortRows(rows);
}

/** The defPlan applier. */
export function defPlanCmd(s, c) {
  if (!mil2On()) return { ok: false, reason: 'Defence plans come in a later version' };
  if (c.op === 'add') {
    const m = milOf(s);
    if (m && m.plans && m.plans.length >= MIL2.plans) return { ok: false, reason: `At most ${MIL2.plans} plans` };
    const mm = ensureMil(s);
    if (!mm.plans) mm.plans = [];
    const id = (mm.pseq | 0) + 1;
    mm.pseq = id;
    const name = c.name ? String(c.name).slice(0, MIL2.planName) : `Plan ${id}`;
    mm.plans.push([id, name, defaultRows(s)]);
    return { ok: true, planId: id };
  }
  const m = milOf(s);
  const e = m && m.plans ? m.plans.find((p) => p[0] === c.id) : null;
  if (!e) return { ok: false, reason: 'No such plan' };
  if (c.op === 'remove') {
    if (m.plan === e[0]) lowerAlert(s);
    if (m.auto === e[0]) m.auto = null;
    m.plans.splice(m.plans.indexOf(e), 1);
    return { ok: true };
  }
  if (c.op !== 'edit') return { ok: false, reason: 'No such change' };
  if (c.row) {
    const [q, k, r] = c.row;
    const why = rowCheck(s, q, k, r | 0);
    if (why) return { ok: false, reason: why };
    const rows = e[2].filter((x) => x[0] !== q);
    if (rows.length >= MIL2.planRows) return { ok: false, reason: 'That plan is full' };
    rows.push([q, k, r | 0]);
    e[2] = sortRows(rows);
  }
  if (c.name !== undefined && c.name !== null) e[1] = String(c.name).slice(0, MIL2.planName) || e[1];
  if (c.auto !== undefined && c.auto !== null) {
    if (c.auto) { m.auto = e[0]; if (!m.ar) m.ar = []; for (const r of s.raids || []) if (r && seenStage(r) && !m.ar.includes(r.id)) m.ar.push(r.id); }
    else if (m.auto === e[0]) m.auto = null;
  }
  return { ok: true };
}

// ---- stations: resolved once when the alert rises -----------------------------------------------------------
/** Open voxels on footprint b's level within Chebyshev 1 of it, ascending. */
function besideTiles(s, b) {
  const fp = footprint(s, b), z = b.z | 0, set = new Set(), own = new Set(fp);
  for (const i of fp) {
    const p = xyz(i);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = p.x + dx, y = p.y + dy;
      if (!inB(x, y, z)) continue;
      const j = idx(x, y, z);
      if (!own.has(j) && open(s, j)) set.add(j);
    }
  }
  return [...set].sort((a, c) => a - c);
}
function zoneTiles(s, id) { const L = s.L.zone, out = []; for (let i = 0; i < L.length; i++) if (L[i] === id && open(s, i)) out.push(i); return out; }
/** n voxels spread over `tiles`; formation tiles around the first when there are too few. */
function spread(s, tiles, n) {
  if (!tiles.length) return [];
  const out = [];
  if (tiles.length >= n) { for (let k = 0; k < n; k++) out.push(tiles[Math.floor((k * tiles.length) / n)]); return out; }
  out.push(...tiles);
  const p = xyz(tiles[0]);
  for (let k = tiles.length; k < n; k++) { const t = formationTile(s, p.x, p.y, k, p.z); out.push(idx(t.x, t.y, t.z | 0)); }
  return out;
}
/** The voxels of row [q, k, r] for n members. */
function rowVoxels(s, k, r, n) {
  n = Math.max(1, Math.min(MIL2.stationMax, n));
  if (k === 'muster') { const m = musterPoint(s); if (!m) return []; const out = []; for (let j = 0; j < n; j++) { const t = formationTile(s, m.x, m.y, j, m.z | 0); out.push(idx(t.x, t.y, t.z | 0)); } return out; }
  if (k === 'wall') return spread(s, zoneTiles(s, r), n);
  const b = bldOf(s, r);
  if (!b || !done(b)) return [];
  if (k === 'gate') {   // beside the door, the inside first
    const t = besideTiles(s, b), inside = t.filter((i) => s.rt.room[i] !== 0), out = t.filter((i) => s.rt.room[i] === 0);
    return spread(s, inside.concat(out), n);
  }
  return spread(s, besideTiles(s, b), n);
}

/** Raise plan `id`: squads to their stations (resolved now), civilians to their refuge. null or the reason. */
export function raisePlan(s, id, why = null) {
  if (!mil2On()) return 'Defence plans come in a later version';
  const p = planById(s, id);
  if (!p) return 'No such plan';
  const m = ensureMil(s);
  const civ = p.rows.find((x) => x[0] === 0);
  setAlert(s, civ ? 'shelter' : 'muster');
  m.by = 'plan';
  m.plan = id;
  m.pseq = m.pseq | 0;
  m.seq = (m.seq | 0) + 1;
  m.ps = [];
  for (const [q, k, r] of p.rows) {
    if (q === 0) continue;
    const n = squadMembers(s, q).length;
    if (!n) continue;
    m.ps.push([q, k, r, rowVoxels(s, k, r, n), m.seq]);
  }
  if (civ && civ[2]) { const t = zoneTiles(s, civ[2]); m.pr = t.length ? t[0] : -1; } else m.pr = -1;
  addChron(s, 'military', 'chron_plan_raised', { plan: p.name, ...(why ? { why } : {}) });
  return null;
}
/** Stand the plan down: Peace. */
export function lowerAlert(s) {
  const m = milOf(s);
  if (!m) return;
  setAlert(s, 'peace');
  m.plan = null; m.ps = null; m.pr = -1;
}
/** The defAlert applier: { plan: id } raises it, { plan: null } stands down. */
export function defAlertCmd(s, c) {
  if (!mil2On()) return { ok: false, reason: 'Defence plans come in a later version' };
  if (c.plan === null || c.plan === undefined) { lowerAlert(s); return { ok: true }; }
  const r = raisePlan(s, c.plan);
  return r ? { ok: false, reason: r } : { ok: true };
}

/** What the raised plan wants of member k of squad q: { t: {x, y, z}, key, stb } or null (draft.js wantFor). */
export function planWant(s, q, k) {
  if (!mil2On()) return null;
  const m = milOf(s);
  if (!m || !m.plan || !m.ps) return null;
  const e = m.ps.find((x) => x[0] === q);
  if (!e || !e[3].length) return null;
  const v = e[3][k % e[3].length], p = xyz(v);
  const t = k < e[3].length ? p : formationTile(s, p.x, p.y, Math.floor(k / e[3].length), p.z);
  return { t: { x: t.x, y: t.y, z: t.z | 0 }, key: `pl${e[4]}`, stb: e[1] === 'tower' || e[1] === 'engine' ? e[2] : -1, seq: e[4] };
}
/** The civilians' refuge tile under the raised plan (draft.js Shelter), or null for the hold refuge. */
export function planRefuge(s) {
  if (!mil2On()) return null;
  const m = milOf(s);
  if (!m || !m.plan || !(m.pr >= 0)) return null;
  return xyz(m.pr);
}

// ---- automatic alert: never before a foe is sighted -----------------------------------------------------------
const seenStage = (r) => r.stage === 'sighted' || r.stage === 'imminent' || r.stage === 'active';
/** Raise the auto plan when a raid is first sighted (called by the military tick; reads raid stages, not the queue); a
 *  plan raised so (by 'auto') stands down once no raid is sighted, coming or on the map. */
export function autoAlert(s, m) {
  if (!mil2On() || !m.auto) return;
  for (const r of s.raids || []) {
    if (!r || !seenStage(r)) continue;
    if (m.ar && m.ar.includes(r.id)) continue;
    if (!m.ar) m.ar = [];
    m.ar.push(r.id);
    if (m.ar.length > 32) m.ar.splice(0, m.ar.length - 32);
    if (!m.plan && !raisePlan(s, m.auto, 'sighted')) m.by = 'auto';
  }
  // a plan the sighting raised stands down by itself once no raid is seen or on the map
  if (m.plan && m.by === 'auto' && !(s.raids || []).some((r) => r && (seenStage(r) || r.stage === 'retreat'))) lowerAlert(s);
}

// ---- siege crews -------------------------------------------------------------------------------------------
/** Does colonist c crew engine b? With MIL2 on and any plan made, only a member the raised plan stationed on it. */
export function crewOk(s, b, c) {
  if (!mil2On()) return true;
  const m = milOf(s);
  if (!m || !m.plans || !m.plans.length) return true;
  const j = c.job;
  return !!(j && j.type === 'order' && j.by === 'mil' && j.stb === b.id);
}

/** Siege threats seen (sighted raids and those on the map): [{ kind, name, n, side, raid, suggest: { k, r, label } | null }]. */
export function siegeThreats(s) {
  const out = [];
  const q = (s.st && s.st.queue) || [];
  for (const e of q) {
    if (!e || !(e.stage === 'sighted' || e.stage === 'imminent' || e.stage === 'active')) continue;
    const kinds = (e.plan && e.plan.members) || [];
    const n = new Map();
    for (const k of kinds) { const d = def('raider', k); if (d && (d.tags || []).some((t) => SIEGE_TAGS.includes(t))) n.set(k, (n.get(k) || 0) + 1); }
    const side = e.plan && e.plan.edge ? e.plan.edge.side : e.side || null;
    for (const [k, c] of [...n.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) out.push({ kind: k, name: def('raider', k).name, n: c, side, raid: e.id, suggest: suggestFor(s, side) });
  }
  return out;
}
const SIDE_HALF = { n: (x, y) => y < H / 2, s: (x, y) => y >= H / 2, w: (x) => x < W / 2, e: (x) => x >= W / 2 };
/** The station to meet a threat from `side`: an engine facing it, else a tower, else a gate (lowest id). */
function suggestFor(s, side) {
  const faces = (b) => { const f = SIDE_HALF[side]; return !f || f(b.x, b.y); };
  for (const test of [isEngineBld, isTower, (b) => isGate(s, b)]) for (const b of s.bld) if (b && test(b) && faces(b)) {
    const k = test === isEngineBld ? 'engine' : test === isTower ? 'tower' : 'gate';
    return { k, r: b.id, label: stationLabel(s, k, b.id) };
  }
  return null;
}

// ---- kit: mode and ammunition --------------------------------------------------------------------------------
const KIT0 = Object.freeze({ mode: 'melee', ammo: null, sleep: 0 });
/** The kit of squad n. */
export function kitOf(s, n) { const e = squadMil(s, n); return e && e[6] ? { ...KIT0, ...e[6] } : { ...KIT0 }; }
/** Apply the kit part of a `squad` command's uniform object ({ mode?, ammo?, sleep? }). null or the reason. */
export function setKit(s, e, u) {
  const why = setMixKit(e, u);   // v0.10.3 THROW
  if (why) return why;
  if (!mil2On() || !u) return null;
  const has = (k) => Object.prototype.hasOwnProperty.call(u, k);
  if (!has('mode') && !has('ammo') && !has('sleep')) return null;
  const kit = { ...KIT0, ...(e[6] || {}) };
  if (has('mode')) { if (!KIT_MODES.includes(u.mode)) return 'mode is melee or ranged'; kit.mode = u.mode; }
  if (has('ammo')) { if (u.ammo !== null && !AMMO_KINDS[u.ammo]) return 'ammo is bolt, stone or none'; kit.ammo = u.ammo; }
  if (has('sleep')) kit.sleep = u.sleep ? 1 : 0;
  e[6] = kit;
  return null;
}
/** Ammunition col carries: { k, n }. */
export const ammoOf = (col) => { const a = col.gear && col.gear.ammo; return a ? { k: a[0], n: a[1] | 0 } : { k: null, n: 0 }; };
/** v0.8 W3-SHIP: a ranged shot spends one round of the ammunition col carries (MIL2 only); none left clears gear.ammo. */
export function spendAmmo(col) {
  const a = mil2On() && col.gear ? col.gear.ammo : null;
  if (!a) return;
  if ((a[1] | 0) > 1) a[1] = (a[1] | 0) - 1; else delete col.gear.ammo;
}
/** The stack col should fetch to top its ammunition up to MIL2.ammoKeep, and how many: { it, n } or null. */
export function ammoNeed(s, col) {
  if (!mil2On() || !col.squad) return null;
  const kit = kitOf(s, col.squad);
  if (!kit.ammo) return null;
  const k = AMMO_KINDS[kit.ammo], have = ammoOf(col);
  const n = MIL2.ammoKeep - (have.k === k ? have.n : 0);
  if (n <= 0) return null;
  const from = idx(Math.max(0, Math.min(W - 1, tileOfW(col.x))), Math.max(0, Math.min(H - 1, tileOfW(col.y))), col.z | 0);
  const it = itemCands(s, { k, holder: col.id, minN: 1 }, from, null, 4)[0];
  return it ? { it, n } : null;
}
/** Where a ranged soldier steps back to when a foe is within MIL2.rangedKeep tiles on its level, or null. */
export function keepBack(s, col) {
  if (!mil2On() || !col.squad || kitOf(s, col.squad).mode !== 'ranged' || !s.foes.length) return null;
  const R = MIL2.rangedKeep, cx = tileOfW(col.x), cy = tileOfW(col.y), z = col.z | 0;
  let best = null, bd = Infinity;
  for (const f of s.foes) {
    if (!f || (f.st && f.st.down) || (f.hp && f.hp.hp <= 0) || (f.z | 0) !== z) continue;
    const d = Math.max(Math.abs(tileOfW(f.x) - cx), Math.abs(tileOfW(f.y) - cy));
    if (d < R && (d < bd || (d === bd && f.id < best.id))) { bd = d; best = f; }
  }
  if (!best) return null;
  const fx = tileOfW(best.x), fy = tileOfW(best.y), dx = Math.sign(cx - fx) || 1, dy = Math.sign(cy - fy);
  for (let step = R + 1; step >= 2; step--) {
    const x = Math.max(0, Math.min(W - 1, fx + dx * step)), y = Math.max(0, Math.min(H - 1, fy + dy * step));
    if (open(s, idx(x, y, z))) return { x, y, z };
  }
  return null;
}

// ---- barracks: training and sleep ------------------------------------------------------------------------------
const TRAIN_DEFS = ['trainingyard', 'weaponrack', 'archery_target'];
const FINE = 3;   // roomTier index of Fine (js/data/rooms.js)
/** The barracks drill site: a training yard, an armoury rack or an archery target in a barracks room. { b, pct } or null. */
export function barracksSite(s, ranged = false) {
  if (!mil2On()) return null;
  let best = null;
  for (const b of s.bld) {
    if (!b || !done(b) || !TRAIN_DEFS.includes(b.def)) continue;
    if (ranged !== (b.def === 'archery_target')) continue;
    const fp = footprint(s, b), rid = fp.length ? s.rt.room[fp[0]] : 0;
    const info = rid ? roomInfo(s, rid) : null;
    if (!info || info.role !== 'barracks') continue;
    const pct = info.tierIdx >= FINE ? MIL2.fineBarracksPct : 100;
    if (!best || pct > best.pct) best = { b, pct };
  }
  return best;
}
/** An archery target anywhere (the ranged drill outside a barracks), or null. */
export function archeryTarget(s) { if (!mil2On()) return null; for (const b of s.bld) if (b && done(b) && b.def === 'archery_target') return b; return null; }

/** Daily: members of a squad whose kit says sleep take free beds in a barracks room. */
export function barracksBeds(s) {
  if (!mil2On() || s.tick % TICKS_PER_DAY !== 0) return;
  const m = milOf(s);
  if (!m || !m.sq) return;
  let rooms = null;
  for (const e of m.sq) {
    if (!e[6] || !e[6].sleep) continue;
    if (!rooms) {
      rooms = new Map();
      for (const b of s.bld) {
        if (!b || !done(b)) continue;
        const d = structDef(b.def);
        if (!d || !hasFlag(d, 'bed')) continue;
        const rid = s.rt.room[idx(b.x, b.y, b.z | 0)];
        if (!rid) continue;
        if (!rooms.has(rid)) { const info = roomInfo(s, rid); rooms.set(rid, info && info.role === 'barracks' ? [] : null); }
        const L = rooms.get(rid);
        if (L) L.push(b);
      }
    }
    const beds = [...rooms.values()].filter(Boolean).flat().sort((a, b) => a.id - b.id);
    const inBarracks = new Set(beds.map((b) => b.id));
    for (const id of squadMembers(s, e[0])) {
      const c = s.col.find((x) => x.id === id);
      if (!c || c.hp.dead || (c.bed !== null && c.bed !== undefined && inBarracks.has(c.bed))) continue;
      const free = beds.find((b) => b.owner === null || b.owner === undefined);
      if (!free) break;
      const old = c.bed !== null && c.bed !== undefined ? bldOf(s, c.bed) : null;
      if (old && old.owner === c.id) old.owner = null;
      free.owner = c.id; c.bed = free.id;
    }
  }
}

let on = false;
/** The defPlan and defAlert appliers and the crew hooks (idempotent; defence/index.js calls it). */
export function installPlans() {
  registerApplier('defPlan', defPlanCmd);
  registerApplier('defAlert', defAlertCmd);
  ballistaCrew(crewOk);
  engineCrew(crewOk);
  on = true;
}
export const plansInstalled = () => on;

// ---- v0.10.3 THROW (flasks and coated arrows in the kit) ----
// ALCH2: the kit gains { flask: key | null, coat: key | null }, a mixture each (js/game/threat/mixuse.js kitMix, needMix). The
// keys are written only when a player sets them, so a squad that never had one keeps its record as it was.
import { alch2On } from '../core/flags.js';
import { infoOf, askMix } from '../threat/alchfight.js';
/** Apply { flask?, coat? } of a `squad` command's uniform to entry e. null or the reason. */
function setMixKit(e, u) {
  if (!u || !alch2On()) return null;
  const rows = [['flask', 'flask'], ['coat', 'coated']].filter(([k]) => Object.prototype.hasOwnProperty.call(u, k));
  if (!rows.length) return null;
  for (const [k, d] of rows) if (u[k] !== null) { if (!infoOf(u[k])) return 'no such mixture'; const why = askMix('whyNot', null, d, u[k]); if (why) return why; }
  const kit = { ...KIT0, ...(e[6] || {}) };
  for (const [k] of rows) if (u[k] === null) delete kit[k]; else kit[k] = u[k];
  e[6] = kit;
  return null;
}

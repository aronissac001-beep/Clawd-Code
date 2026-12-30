// Electricity and air pipes. Both are networks traced over what lies under the floor, so
// cutting a cable, losing a machine or draining a battery has exactly the effect it should.
import { beamDraw, yardPower } from './yard.ts';
import { aside } from './rng.ts';
import { fittingTick, pipeAt } from './pipes.ts';
import { SINK, sinkGets, sinks } from './implants.ts';
import { RIG_DRAW, rigGets, rigs } from './xeno.ts';
import { unplugged } from './wires.ts';
import { AMBER, GREEN, HV, LV, MV, PLAIN, SUPPLY, WASTE } from './map.ts';
import { turbineRun } from './turbine.ts';
import { CELL, CELL_MOLES, G, GASES, N2, O2, R, T20, mix, pour, pressureOf, total } from './gas.ts';
import type { Mix } from './gas.ts';
import { TICK_RATE } from './move.ts';
import { strainTick } from './strain.ts';
import { digs, mine, sparkTick } from './tanks.ts';
import { buttonTick } from './switches.ts';
import { tegRun } from './teg.ts';
import { catchOf, genRun, isGen, sunTick } from './engines.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';

/** Tiles joined by one kind of cable or pipe. `id` 0 means none here. */
export class Net {
  id: Int32Array; n = 0;
  constructor(size: number) { this.id = new Int32Array(size); }
  trace(under: Uint8Array, bit: number, w: number) {
    const id = this.id; id.fill(0); this.n = 0; const q: number[] = [];
    for (let s = 0; s < under.length; s++) {
      if (!(under[s] & bit) || id[s]) continue;
      id[s] = ++this.n; q.length = 0; q.push(s);
      while (q.length) { const k = q.pop()!; for (const o of [1, -1, w, -w]) { const m = k + o; if (under[m] & bit && !id[m]) { id[m] = this.n; q.push(m); } } }
    }
  }
}
export interface Flow { want: number; have: number; sources: Ent[] }
export interface Grid {
  hv: Net; mv: Net; lv: Net; supply: Net; waste: Net; plain: Net; amber: Net; green: Net;
  smes: Ent[]; subs: Ent[]; apcs: Ent[]; engines: Ent[]; solars: Ent[]; others: Ent[]; loads: Map<number, Ent[]>; vents: Ent[]; miners: Ent[]; outlets: Ent[]; chargers: Ent[];
  /** Which low-voltage network feeds each machine. */
  feed: Map<number, number>;
  pipes: Map<number, Mix>;
  /** Where two machines stand mouth to mouth, with no pipe between them. */ joints: Map<number, Mix>;
  ver: number;
}
const grids = aside<World, Grid>('power.grids');
/** Which network a kind of pipe belongs to on a tile, as `pipes` knows it. */
export const KINDS = 5; const ducts = (g: Grid) => [g.supply, g.waste, g.plain, g.amber, g.green], BITS = [SUPPLY, WASTE, PLAIN, AMBER, GREEN];
export const keyOf = (g: Grid, bit: number, k: number) => { const i = BITS.indexOf(bit); return ducts(g)[i].id[k] * KINDS + i; };
const at = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y));

export function gridOf(w: World): Grid { let g = grids.get(w); if (!g) { const n = w.w * w.h; grids.set(w, (g = { hv: new Net(n), mv: new Net(n), lv: new Net(n), supply: new Net(n), waste: new Net(n), plain: new Net(n), amber: new Net(n), green: new Net(n), smes: [], subs: [], apcs: [], engines: [], solars: [], others: [], loads: new Map(), vents: [], miners: [], outlets: [], chargers: [], feed: new Map(), pipes: new Map(), joints: new Map(), ver: 0 })); } if (w.rewire) rewire(w, g); return g; }

function rewire(w: World, g: Grid) {
  w.rewire = false; g.ver++;
  // Gas already in the pipes is shared out by length when a run is cut or joined.
  const old = [...g.pipes.entries()], was = ducts(g).map((n) => n.id.slice());
  g.hv.trace(w.under, HV, w.w); g.mv.trace(w.under, MV, w.w); g.lv.trace(w.under, LV, w.w); ducts(g).forEach((n, i) => n.trace(w.under, BITS[i], w.w));
  g.pipes = new Map();
  const oldMix = new Map(old), per = new Map<number, number>(); was.forEach((ids, i) => ids.forEach((id) => { if (id) per.set(id * KINDS + i, (per.get(id * KINDS + i) ?? 0) + 1); }));
  const part = (k: number, i: number): Mix | null => { const o = was[i][k] ? was[i][k] * KINDS + i : 0, from = oldMix.get(o); if (!from) return null; const share = 1 / per.get(o)!; return { m: from.m.map((v) => v * share), t: from.t, v: 200 }; };
  ducts(g).forEach((net, i) => net.id.forEach((id, k) => {
    // A length that is gone gives up what was in it to the room.
    if (!id) { if (was[i][k]) { const lost = part(k, i), on = w.capped.has(k) || !w.gas.open[k] ? [1, -1, w.w, -w.w].find((o) => net.id[k + o]) : 0; if (lost && on) { const key = net.id[k + on] * KINDS + i; let m = g.pipes.get(key); if (!m) g.pipes.set(key, (m = mix(0))); pour(lost, m, Infinity); } else if (lost && total(lost.m) > 0.01) w.gas.spill(k, lost); } return; } const key = id * KINDS + i; let m = g.pipes.get(key); if (!m) g.pipes.set(key, (m = mix(0)));
    m.v += 200; const had = part(k, i); if (had) pour(had, m, Infinity);
  }));
  w.capped.clear(); for (const l of [g.smes, g.subs, g.apcs, g.engines, g.solars, g.others, g.vents, g.miners, g.outlets, g.chargers]) l.length = 0;
  g.loads.clear(); g.feed.clear();
  for (const id of w.machines) {
    const e = w.get(id)!; if (e.broken && !/light/i.test(e.p)) { e.powered = false; continue; }
    if (/^SMES/.test(e.p)) g.smes.push(e); else if (/^Substation/.test(e.p)) g.subs.push(e); else if (/^APC/.test(e.p)) g.apcs.push(e); else if (/^AmeController/.test(e.p)) g.engines.push(e);
    if (/^SolarPanel/.test(e.p)) g.solars.push(e); else if (isGen(e.p) || /^(RadiationCollector|TeslaCoil|TegCenter|GasTurbine)/.test(e.p)) g.others.push(e);
    if (/^GasVent/.test(e.p)) g.vents.push(e); if (/^GasMiner/.test(e.p)) g.miners.push(e); if (/^GasOutlet/.test(e.p) && !w.fittings.has(id)) g.outlets.push(e); if (/Recharger/.test(e.p)) g.chargers.push(e);
    if (!e.def.power || /^(SMES|Substation|APC|AmeC)/.test(e.p)) continue;
    if ([w.map.dock?.area, w.map.supply?.area, w.map.raid?.area, ...(w.podsOut ? w.map.pods ?? [] : []).map((p) => p.area)].includes(w.map.area[at(w, e)]) && w.map.area[at(w, e)]) { setPower(w, e, true); continue; } // the shuttle runs on its own cells
    // SS14 cable extensions reach three tiles from a low-voltage cable to a machine.
    const x = Math.floor(e.x), y = Math.floor(e.y); let best = 99, net = 0; const home = w.map.area[at(w, e)];
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (w.inside(x + a, y + b)) { const k = w.at(x + a, y + b), i = g.lv.id[k]; if (!i) continue; const d = Math.hypot(a, b) + (home && w.map.area[k] && w.map.area[k] !== home ? 4 : 0); if (d < best) { best = d; net = i; } }
    if (net) { g.feed.set(id, net); let l = g.loads.get(net); if (!l) g.loads.set(net, (l = [])); l.push(e); } else setPower(w, e, false);
  }
}

/** What a machine draws while it is running. */
export function drawOf(w: World, e: Ent): number {
  const base = /light/i.test(e.p) ? (e.broken || e.on === false && e.powered !== false ? 0 : /Small/.test(e.p) ? 15 : 25) : e.def.power!.load;
  if (/Recharger/.test(e.p)) return e.items?.length ? 60 : 1;
  if (/^(Emitter|GasThermoMachine)/.test(e.p)) return e.on === false ? 5 : e.def.power!.load;
  if (/SpaceHeater|PortableScrubber|CryoPod|Artifact/.test(e.p)) return 5; // standing by
  if (e.p === 'ParticleAcceleratorControlBox') return beamDraw(e); if (e.p === 'SingularityBeacon') return e.on ? base : 5;
  void w; return base;
}
function setPower(w: World, e: Ent, on: boolean) { if ((e.dead ?? 0) > w.tick || (e.loom && unplugged(w, e))) on = false; if (e.powered === on) return; e.powered = on; if (e.def.telecom || e.stock) w.touch(e); }

export const CONTROLLER_CORES = 3; // the shielding drawn on the plans holds three cores
export function enginePower(e: Ent) { const i = e.on ? e.level ?? 0 : 0; return (e.charge ?? 0) > 0 ? (20000 * i * i) / CONTROLLER_CORES : 0; } // AmeNodeGroup.CalculatePower

/** Once a second: work out demand from the sockets up, then send what there is back down. */
export function powerTick(w: World) {
  const g = gridOf(w), needMv = new Map<number, number>(), needHv = new Map<number, number>(), add = (m: Map<number, number>, k: number, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  // Rooms: each APC carries its share of what is plugged in to its network.
  const byLv = new Map<number, Ent[]>();
  for (const a of g.apcs) { a.level = 0; const n = g.lv.id[at(w, a)]; if (n && a.on !== false && (a.charge ?? 0) > 1) byLv.set(n, [...(byLv.get(n) ?? []), a]); }
  for (const [net, list] of g.loads) {
    const apcs = byLv.get(net) ?? []; let load = 0; for (const e of list) load += drawOf(w, e);
    let room = 0; for (const a of apcs) room += Math.min(a.def.cell!.out, a.charge!);
    const ok = apcs.length > 0 && room >= load;
    for (const e of list) setPower(w, e, ok);
    if (ok) for (const a of apcs) { a.level = load / apcs.length; a.charge! -= a.level; }
  }
  const wants = (e: Ent) => (e.broken || e.on === false && !/^APC/.test(e.p) ? 0 : Math.max(0, Math.min(e.def.battery!.max - (e.charge ?? 0), e.def.cell!.in + (e.level ?? 0))));
  for (const a of g.apcs) add(needMv, g.mv.id[at(w, a)], wants(a));
  const give = (need: Map<number, number>, net: number, sources: Ent[]) => { const n = need.get(net) ?? 0; let have = 0; for (const s of sources) have += Math.min(s.def.cell!.out, s.charge ?? 0); const f = n > 0 ? Math.min(1, have / n) : 0; for (const s of sources) { const out = have ? (Math.min(s.def.cell!.out, s.charge!) / have) * n * f : 0; s.charge! -= out; s.level = out; } return f; };
  const group = (list: Ent[], net: (e: Ent) => number) => { const m = new Map<number, Ent[]>(); for (const e of list) { const n = net(e); if (n && e.on !== false) m.set(n, [...(m.get(n) ?? []), e]); } return m; };
  for (const s of [...g.subs, ...g.smes]) s.level = 0;
  const share = (need: Map<number, number>, sources: Map<number, Ent[]>) => new Map([...sources].map(([n, l]) => [n, give(need, n, l)]));
  const mvFrac = share(needMv, group(g.subs, (e) => g.mv.id[at(w, e)]));
  for (const a of g.apcs) { const f = mvFrac.get(g.mv.id[at(w, a)]) ?? 0; a.mode = f > 0.98 ? 2 : f > 0 ? 1 : 0; a.charge = Math.min(a.def.battery!.max, (a.charge ?? 0) + wants(a) * f); }
  for (const s of g.subs) add(needHv, g.hv.id[at(w, s)], wants(s)); const leech = rigs(w); for (const e of leech) { const n = g.hv.id[at(w, e)]; if (n) add(needHv, n, RIG_DRAW); } const swallow = sinks(w); for (const e of swallow) { const n = g.hv.id[at(w, e)]; if (n) add(needHv, n, SINK.draw); }
  // Everything that makes power puts it on the cable it stands on: what is asked for there first, then into store.
  const made = new Map<number, number>(); sunTick(w, g.solars); for (const e of g.solars) add(made, g.hv.id[at(w, e)], e.work ?? 0);
  for (const e of g.others) { const n = g.hv.id[at(w, e)], p = e.p === 'TegCenter' ? tegRun(w, g, e) : e.p === 'GasTurbine' ? turbineRun(e) : isGen(e.p) ? genRun(w, e) : catchOf(w, e) + yardPower(w, e); e.work = p; add(made, n, p); const lit = p > 0 ? 1 : 0; if (/^Rad/.test(e.p) && e.level !== lit) { e.level = lit; w.touch(e); } }
  for (const e of g.engines) { add(made, g.hv.id[at(w, e)], enginePower(e)); if (e.on && (e.charge ?? 0) > 0) { e.charge = Math.max(0, e.charge! - (e.level ?? 0) / 10); if (!e.charge) w.sound('power_off', e.x, e.y, 1, 14); } }
  const direct = new Map<number, number>(); for (const [n, need] of needHv) { const d = Math.min(need, made.get(n) ?? 0); if (d > 0) { made.set(n, made.get(n)! - d); needHv.set(n, need - d); direct.set(n, d / need); } }
  const hvFrac = share(needHv, group(g.smes, (e) => g.hv.id[at(w, e) - w.w]));
  for (const s of g.subs) { const n = g.hv.id[at(w, s)], d = direct.get(n) ?? 0; s.charge = Math.min(s.def.battery!.max, (s.charge ?? 0) + wants(s) * (d + (1 - d) * (hvFrac.get(n) ?? 0))); }
  for (const e of leech) { const n = g.hv.id[at(w, e)], d = direct.get(n) ?? 0; rigGets(w, e, n ? d + (1 - d) * (hvFrac.get(n) ?? 0) : 0); }
  for (const e of swallow) { const n = g.hv.id[at(w, e)], d = direct.get(n) ?? 0; sinkGets(w, e, n ? SINK.draw * (d + (1 - d) * (hvFrac.get(n) ?? 0)) : 0); }
  // The engine room side.
  const needIn = new Map<number, number>(); for (const s of g.smes) if (s.valve !== false) add(needIn, g.hv.id[at(w, s) + w.w], Math.min(s.def.battery!.max - (s.charge ?? 0), s.mode ?? 50000));
  for (const s of g.smes) { const n = g.hv.id[at(w, s) + w.w], need = needIn.get(n) ?? 0, f = need > 0 ? Math.min(1, (made.get(n) ?? 0) / need) : 0, got = s.valve === false ? 0 : Math.min(s.def.battery!.max - (s.charge ?? 0), s.mode ?? 50000) * f; s.charge = (s.charge ?? 0) + got; s.work = got; }
  for (const c of g.chargers) { const it = w.get(c.items?.[0] ?? 0); if (it && c.powered && it.def.battery) { const was = it.charge ?? 0; it.charge = Math.min(it.def.battery.max, was + 20); c.on = it.charge < it.def.battery.max; } else c.on = false; }
}

/** How strong the cable on a tile is: what cutting it bare-handed would mean. */
export function liveWire(w: World, k: number, bit: number): boolean {
  const g = gridOf(w), net = bit === HV ? g.hv : bit === MV ? g.mv : g.lv, id = net.id[k]; if (!id) return false;
  if (bit === LV) return g.apcs.some((a) => g.lv.id[at(w, a)] === id && a.on !== false && (a.charge ?? 0) > 1);
  if (bit === MV) return g.subs.some((a) => g.mv.id[at(w, a)] === id && (a.charge ?? 0) > 1);
  return g.smes.some((a) => g.hv.id[at(w, a) - w.w] === id && (a.charge ?? 0) > 1) || g.engines.some((a) => g.hv.id[at(w, a)] === id && enginePower(a) > 0);
}

// ---- vents, scrubbers and alarms ----------------------------------------------------
export const FILTER = 0, REFILL = 1, SIPHON = 2, OFF = 3;
export const alarmMode = (w: World, area: number) => modes.get(w)?.get(area) ?? FILTER;
const modes = aside<World, Map<number, number>>('power.modes');
export function setAlarm(w: World, area: number, mode: number) { let m = modes.get(w); if (!m) modes.set(w, (m = new Map())); m.set(area, mode); }
const CLEAN = GASES.map((_, i) => i !== O2 && i !== N2);
const VENT_TARGET = 101.325, LOCKOUT = 80;

/** How a vent or scrubber looks when it is not simply running: off, welded, locked out, or drawing everything. */
export const ductSeen = (v: Ent) => (v.level ? JSON.stringify({ is: `Structures/Piping/Atmospherics/${/Pump/.test(v.p) ? `vent.rsi#vent_${['', 'off', 'welded', 'lockout'][v.level]}` : `scrubber.rsi#scrub_${['', 'off', 'welded', 'off', 'purge'][v.level]}`}` }) : '');

/** Twice a second, just after the air itself has moved. */
export function pipeTick(w: World, dt: number) {
  const g = gridOf(w), gas = w.gas;
  for (const m of g.miners) {
    if (digs(w, m)) { if (!m.broken) mine(w, m, dt); continue; } const p = g.pipes.get(keyOf(g, SUPPLY, at(w, m))); if (!p) continue;
    const kind = /Oxygen/.test(m.p) ? O2 : N2, part = kind === O2 ? 0.21 : 0.79, room = (4500 * p.v) / (R * T20) - total(p.m);
    const n = Math.min(400 * dt * part * 2, room * part); if (n > 0) { const add = mix(1); add.m[kind] = n; add.t = T20; pour(add, p, n); }
  }
  for (const o of g.outlets) { const p = g.pipes.get(keyOf(g, WASTE, at(w, o))); if (p) { const n = total(p.m) * Math.min(1, (400 * dt) / Math.max(400, p.v)) * 4; pour(p, mix(1), n); } }
  for (const v of g.vents) {
    const k = at(w, v), area = w.map.area[k], mode = alarmMode(w, area), pump = /Pump/.test(v.p);
    v.on = v.valve = false; if (!v.powered || v.welded || mode === OFF || !gas.open[k]) continue;
    const p = pipeAt(w, g, k, pump ? SUPPLY : WASTE); if (!p?.v) continue;
    const here = gas.pressure(k), pure = w.map.areas[area - 1]?.id === 'crystal'; if (pure && pump && mode !== REFILL) continue; // the chamber keeps its own nitrogen
    if (pump) {
      if (mode === SIPHON) continue;
      // SS14 vents stop pushing into what looks like a hole in the hull until someone tells them to.
      const locked = here < LOCKOUT && mode !== REFILL; v.valve = locked; if (locked) continue;
      const gap = Math.min(VENT_TARGET - here, 101.325 * 2 * dt); v.on = true;
      if (gap > 0.5) { const n = Math.min((gap * CELL) / (R * p.t), Math.max(0, total(p.m) * 0.2)); if (n > 0) { const a = gas.at(k); pour(p, a, n); gas.put(k, a); } }
    } else {
      if (mode === REFILL || pressureOf(p) > 4500) continue;
      const f = Math.min(1, (200 * dt) / CELL) * (mode === SIPHON ? 3 : 1), a = gas.at(k), out = mix(CELL); out.t = a.t; let n = 0;
      v.on = true;
      for (let i = 0; i < G; i++) if (mode === SIPHON || CLEAN[i] || (pure && i === O2)) { const d = a.m[i] * f; if (d < 1e-4) continue; a.m[i] -= d; out.m[i] = d; n += d; }
      if (n > 0.001) { pour(out, p, n); gas.put(k, a); }
    }
  }
  for (const v of g.vents) { const pump = /Pump/.test(v.p), s = v.welded ? 2 : pump && v.powered && v.valve ? 3 : !v.on ? 1 : !pump && alarmMode(w, w.map.area[at(w, v)]) === SIPHON ? 4 : 0; if (s !== (v.level ?? 0)) { v.level = s; w.touch(v); } }
  fittingTick(w, g, dt); sparkTick(w); buttonTick(w); strainTick(w, dt);
}

/** A room's air as its alarm reads it: where the alarm hangs, not magic. */
export function readAir(w: World, k: number) {
  const g = w.gas, n = g.total(k), kpa = g.pressure(k);
  return { kpa: Math.round(kpa * 10) / 10, c: Math.round(g.temp[k] - 273.15), mix: n > 0.05 ? GASES.map((name, i) => [name, Math.round((g.moles[k * G + i] / n) * 1000) / 10] as [string, number]).filter(([, v]) => v >= 0.1) : [], bad: w.map.areas[w.map.area[k] - 1]?.id === 'crystal' ? false : kpa < 90 || kpa > 120 || g.temp[k] > 330 || g.temp[k] < 260 || (n > 0 && g.moles[k * G + O2] / n < 0.16) || GASES.some((_, i) => CLEAN[i] && i !== 5 && n > 0 && g.moles[k * G + i] / n > 0.01) };
}

/** Firelocks drop when their two sides disagree, and rise when it is calm again. */
export function firelocks(w: World, dropped: Set<number>) {
  for (const id of w.doors) {
    const d = w.get(id)!; if (!d.def.door!.firelock) continue;
    const k = at(w, d), bad = w.trouble(d); dropped.delete(k);
    if (bad && d.door!.state === DOOR.open && w.tick >= (d.busyUntil ?? 0)) { d.door!.state = DOOR.closing; d.door!.until = w.ticks(0.2); w.refreshSolid(d); w.sound('firelock', d.x, d.y, 0.8, 12); }
    d.alert = bad ? 1 : 0;
    if (!bad && d.door!.state === DOOR.closed && !d.welded && !d.mode && w.tick % (TICK_RATE * 3) < 10) { d.door!.state = DOOR.opening; d.door!.until = w.ticks(0.4); w.refreshSolid(d); w.sound('firelock', d.x, d.y, 0.5, 10); }
  }
}
export const STANDARD = CELL_MOLES;

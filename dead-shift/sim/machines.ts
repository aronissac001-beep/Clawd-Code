// Machines people can work: breakers, batteries, alarms, canisters, the engine.
import { handyPanel } from './handy.ts';
import { knifePanel, knifeRun } from './surgery.ts';
import { chutePanel, chuteRun } from './chute.ts';
import { clonePanel, cloneRun } from './clone.ts';
import { dnaPanel, dnaRun } from './genes.ts';
import { analyserPanel, analyserRun } from './virus.ts';
import { suitPanel, suitRun } from './exosuit.ts';
import { yardPanel, yardRun, yardTap } from './yard.ts';
import { fittingPanel, fittingRun, pipeTap } from './pipes.ts';
import { rpdPanel, rpdRun } from './rpd.ts';
import { pairPanel, pairRun } from './strain.ts';
import { allyPanel, allyRun } from './allies.ts';
import { oddPanel, oddRun } from './contraband.ts';
import { maskPanel, maskRun } from './implants.ts';
import { payOff } from './pirates.ts';
import { corePanel, coreRun, useCore } from './xeno.ts';
import { bombPanel, bombRun, helmPanel, helmRun, useBomb, warPanel, warRun } from './ops.ts';
import { CHASSIS, holds, isBorg, cameras, lawPanel, lensAt, upload, works } from './silicon.ts';
import { lockPanel, lockRun } from './frame.ts';
import { wirePanel, wireRun } from './wires.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { FILTER, OFF, alarmMode, enginePower, gridOf, readAir, setAlarm } from './power.ts';
import { DOOR } from './world.ts';
import type { Status } from './round.ts';
import { clean } from './actions.ts';
import { closeDoor } from './systems.ts';
import { GASES, pour, pressureOf, total } from './gas.ts';
import { isPart } from './content.ts';
import { TICK_RATE } from './move.ts';
import { officePanel, officeRun } from './office.ts';
import { enginePanel, engineRun, feedGen } from './engines.ts';
import { plantPanel } from './plants.ts';
import { APPLIANCE, dispense, foodPanel, runAppliance, takeOut, useOnThing } from './food.ts';
import { cargoPanel, cargoRun } from './cargo.ts';
import { feed, lathePanel, latheRun } from './lathe.ts';
import { anomalyPanel, anomalyRun, touchAnomaly, vessel } from './anomaly.ts';
import { artifactPanel, artifactRun, useArtifact } from './artifact.ts';
import { magnetPanel, magnetRun } from './salvage.ts';
import { benchRun } from './chem.ts';
import { GAMES, tablePanel, tableRun } from './table.ts';
import { consolePanel, consoleRun, consoleTap } from './consoles.ts';
import { gadgetPanel, gadgetRun } from './gadgets.ts';

const at = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y));
const STATUSES: Status[] = ['none', 'suspected', 'wanted', 'detained', 'paroled', 'discharged'];
export const PANELS = /^(APC|SMES|Substation|AirAlarm|AmeController|PortableGenerator)|(?<!Pill)Canister$|^Computer(ShuttleSyndie|Id$|MassMedia|Comms|EmergencyShuttle|CriminalRecords|StationRecords|CrewMonitoring|CargoOrders|SurveillanceCamera|SolarControl|Crystal|RoboticsControl|CargoBounty|ShuttleCargo|ResearchAndDevelopment|AnalysisConsole)|^MachineAPE|^SalvageMagnet|^ResearchAndDevelopmentServer/;

/** The floor in front of something fixed to a wall. */
export function frontOf(w: World, e: Ent): number {
  const k = at(w, e); if (!w.wallAt(Math.floor(e.x), Math.floor(e.y))) return k;
  const o = [w.w, -w.w, 1, -1][e.dir & 3]; return k + o;
}
const areaOf = (w: World, e: Ent) => w.map.area[frontOf(w, e)] || w.map.area[at(w, e)];

/** Tapping a machine. Null when it is not one of these. */
export function use(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (isPart(t.p)) return null;
  const b = a.body!, no = (s: string) => { w.tell(a.id, s, 'warn'); return false; };
  { const did = pipeTap(w, a, t, held) ?? yardTap(w, a, t, held) ?? consoleTap(w, a, t, held); if (did != null) return did; }
  if (t.anom) return touchAnomaly(w, a, t, held); if (t.art) return useArtifact(w, a, t, held); { const did = vessel(w, a, t, held); if (did != null) return did; }
  { const did = useBomb(w, a, t, held) ?? useCore(w, a, t, held); if (did != null) return did; }
  { const did = upload(w, a, t, held); if (did != null) return did; }
  if (held) { const did = feed(w, a, t, held); if (did != null) return did; }
  if (held) { const did = feedGen(w, a, t, held); if (did != null) return did; }
  if (PANELS.test(t.p) || t.def.lathe) {
    if (t.def.canister && held?.def.tank && held.air) { // topping a tank up
      const room = (1013.25 * held.air.v) / (8.314 * held.air.t) - total(held.air.m); if (room <= 0) return no('The tank is full.');
      pour(t.air!, held.air, Math.min(room, Math.max(0, (pressureOf(t.air!) - pressureOf(held.air)) * held.air.v) / (8.314 * t.air!.t))); if (held.air.t > 373) { held.touchedBy = a.id; w.strained.add(held.id); } w.sound('hiss', t.x, t.y, 0.6); w.tell(a.id, `Tank at ${Math.round(pressureOf(held.air))} kPa.`); return true;
    }
    if (/^Ame/.test(t.p) && held && /^AmeJar/.test(held.p)) { if ((t.charge ?? 0) > 100) return no('There is still fuel in it.'); t.charge = 1000; w.remove(held); b.invVer++; b.lookVer++; w.sound('mag_in', t.x, t.y, 0.7); return true; }
    if ((/^(AirAlarm|Computer|Salvage)/.test(t.p) || t.def.lathe) && t.powered === false) return no('It has no power.');
    b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true;
  }
  { const did = useOnThing(w, a, t, held); if (did != null) return did; }
  if (/^FireAlarm/.test(t.p)) {
    if (t.powered === false) return no('It has no power.');
    const on = !t.mode; t.mode = on ? 1 : 0; w.sound(on ? 'alarm' : 'click', t.x, t.y, 1, 18);
    const front = frontOf(w, t), area = w.map.area[front];
    for (const id of w.doors) { const d = w.get(id)!; if (!d.def.door!.firelock || w.map.area[at(w, d)] !== area) continue; d.mode = on ? 1 : 0; if (on && d.door!.state === DOOR.open) { d.door!.state = DOOR.closing; d.door!.until = w.ticks(0.3); w.refreshSolid(d); } }
    w.log(a.id, `${on ? 'pulled' : 'reset'} a fire alarm`); w.tell(a.id, on ? 'Firelocks closing.' : 'Alarm reset.'); return true;
  }
  if (/^ExtinguisherCabinet/.test(t.p)) {
    const full = t.mode !== 1;
    if (held && /^FireExt/.test(held.p) && !full) { w.remove(held); t.mode = 0; b.invVer++; b.lookVer++; w.sound('locker_close', t.x, t.y, 0.4); return true; }
    if (!full) return no('It is empty.');
    const h = !b.hands[b.active] ? b.active : !b.hands[1 - b.active] ? 1 - b.active : -1; if (h < 0) return no('Your hands are full.');
    t.mode = 1; w.put(w.create('FireExtinguisher', a.x, a.y), a, HANDS[h]); w.sound('locker_open', t.x, t.y, 0.4); w.log(a.id, 'took a fire extinguisher'); return true;
  }
  if (/WaterTank|WaterCooler|^Sink/.test(t.p) && held && /^FireExt/.test(held.p)) { held.level = 10; w.sound('spray', a.x, a.y, 0.4); w.tell(a.id, 'Refilled.'); return true; }
  if (/Recharger/.test(t.p)) {
    const it = w.get(t.items?.[0] ?? 0);
    if (it) { const h = !b.hands[b.active] ? b.active : !b.hands[1 - b.active] ? 1 - b.active : -1; if (h < 0) return no('Your hands are full.'); w.put(it, a, HANDS[h]); w.sound('mag_out', t.x, t.y, 0.5); return true; }
    if (held?.def.battery) { held.on = false; w.put(held, t, 'store'); w.sound('mag_in', t.x, t.y, 0.5); return true; }
    return held ? null : no('Put something with a battery in it.');
  }
  return null;
}

/** A button on a machine's sheet. */
export function device(w: World, a: Ent, t: Ent, what: string, v: number, s = ''): boolean {
  const locked = () => { if (w.opens(a, t, t.def.reader?.length ? t.def.reader : [['Engineering'], ['Atmospherics']])) return false; w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Access denied.', 'warn'); return true; };
  const done = (text: string) => { w.touch(t); w.sound('click', t.x, t.y, 0.5, 6); w.log(a.id, `${text} (${t.def.name})`); return true; };
  { const did = wireRun(w, a, t, what) ?? lockRun(w, a, t, what) ?? knifeRun(w, a, t, what, s) ?? cloneRun(w, a, t, what, v, s) ?? chuteRun(w, a, t, what, v) ?? dnaRun(w, a, t, what, s) ?? analyserRun(w, a, t, what, v) ?? (GAMES[t.p] ? tableRun(w, a, t, what, v, s) : null) ?? allyRun(w, a, t, what, s) ?? oddRun(w, a, t, what, v, s) ?? maskRun(w, a, t, what, s) ?? fittingRun(w, a, t, what, v) ?? rpdRun(w, a, t, what, v, s) ?? pairRun(w, a, t, what, v) ?? gadgetRun(w, a, t, what, v, s); if (did != null) return did; }
  if (t.broken) return false;
  if (what === 'halt' && /^ComputerRobotics/.test(t.p)) { if (!w.opens(a, t, [['ResearchDirector']])) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Access denied.', 'warn'); return false; } const e = w.get(v); if (!e || !isBorg(e) || e.body!.life.state) return false; w.fall(e, 60); w.tell(e.id, 'You have been switched off from robotics for a minute.', 'warn'); w.sound('power_off', e.x, e.y, 0.8, 10); return done(`switched off ${e.body!.name}`); }
  if (what === 'cam' && /^(ComputerSurveillance|CameraBug)/.test(t.p)) { const c = v ? w.get(v) : undefined; a.body!.cam = c && works(w, c) ? c.id : 0; w.touch(t); return true; }
  { const did = consoleRun(w, a, t, what, v, s); if (did != null) return did; }
  const r = w.round;
  if (r && /^Computer(Id$|MassMedia|Comms|EmergencyShuttle)/.test(t.p)) {
    if (t.powered === false) return false; if (!w.opens(a, t)) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Access denied.', 'warn'); return false; } const by = w.nameOf(a);
    if (what === 'call') { const no = r.callProblem(); if (no) { w.tell(a.id, no, 'warn'); return false; } r.call(s ? `Reason given: ${clean(s, 120)}` : '', by); return done('called the shuttle'); }
    if (what === 'sign') { return r.sign(by) && done('signed for the shuttle to leave early'); } if (what === 'unsign') return r.unsign(by);
    if (what === 'recall') { if (!r.recall(by)) { w.tell(a.id, 'Too late to send it back.', 'warn'); return false; } return done('recalled the shuttle'); }
    if (what === 'speak' && /Comms/.test(t.p)) { const text = clean(s, 200); if (!text) return false; if ((t.busyUntil ?? 0) > w.tick) { w.tell(a.id, 'One announcement at a time.', 'warn'); return false; } t.busyUntil = w.ticks(90); w.announce(`Announcement from ${by}`, text, 'info', 'crew'); return done('made an announcement'); } if (what === 'ransom' && /Comms/.test(t.p)) return payOff(w, a, t); return officeRun(w, a, t, what, s) ?? false;
  }
  if (r && /^ComputerCriminalRecords/.test(t.p)) {
    if (t.powered === false) return false; if (!w.opens(a, t)) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Access denied.', 'warn'); return false; }
    const [name, why = ''] = s.split('\n'); if (!STATUSES.includes(what as Status) || r.lost.has(name) || !w.crew().some((e) => e.body!.name === name)) return false; r.charge(name, what as Status, clean(why, 100), w.nameOf(a)); return done(`set ${name} to ${what}`);
  }
  if (t.door && /Brig|Cell/.test(t.p)) {
    if (!w.opens(a, t)) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Access denied.', 'warn'); return false; }
    if (what === 'start' && v > 0) { const min = Math.min(15, v); t.bolt = undefined; w.happenings.push({ k: 'cell', door: t.id, open: false }); t.timer = { until: w.seconds + min * 60, who: s.slice(0, 40) }; if (t.door.state !== DOOR.closed) closeDoor(w, t); t.bolt = 'shut'; return done(`set a cell timer for ${min} minutes`); }
    if (what === 'stop' && t.timer) { t.timer = { ...t.timer, until: 0 }; return done('let a prisoner out'); } return false;
  }
  if (t.def.oven || APPLIANCE.test(t.p)) return runAppliance(w, a, t, what);
  if (/^SmartFridge/.test(t.p)) return takeOut(w, a, t, what);
  if (/^(Booze|Soda|Chem)D/.test(t.p)) return dispense(w, a, t, what, v);
  { const did = bombRun(w, a, t, what, v, s) ?? helmRun(w, a, t, what) ?? coreRun(w, a, t, what, s) ?? warRun(w, a, t, what, clean(s, 160)) ?? latheRun(w, a, t, what, v) ?? magnetRun(w, a, t, what, v) ?? anomalyRun(w, a, t, what) ?? engineRun(w, a, t, what, v) ?? suitRun(w, a, t, what, v) ?? yardRun(w, a, t, what, v) ?? officeRun(w, a, t, what, s) ?? artifactRun(w, a, t, what); if (did != null) return did; }
  { const did = cargoRun(w, a, t, what, v, s); if (did != null) return did; }
  { const did = benchRun(w, a, t, what, v); if (did != null) return did; }
  if (/^APC/.test(t.p) && what === 'breaker') { if (locked()) return false; t.on = t.on === false; w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.8, 12); return done(t.on ? 'switched on' : 'switched off'); }
  if (/^SMES/.test(t.p)) { if (what === 'out') { t.on = t.on === false; return done('output'); } if (what === 'in') { t.valve = t.valve === false; return done('input'); } if (what === 'rate' && Number.isFinite(v)) { t.mode = Math.max(5000, Math.min(150000, Math.round(v))); return done(`charge rate ${t.mode}`); } }
  if (/^AirAlarm/.test(t.p) && what === 'mode' && v >= FILTER && v <= OFF) { if (t.powered === false || locked()) return false; const area = areaOf(w, t); setAlarm(w, area, v | 0); for (const id of w.machines) { const o = w.get(id)!; if (/^AirAlarm/.test(o.p) && areaOf(w, o) === area) w.touch(o); } return done(`air alarm mode ${v}`); }
  if (/^AmeController/.test(t.p)) { if (locked()) return false; if (what === 'on') { t.on = !t.on; w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.8, 12); return done(t.on ? 'engine on' : 'engine off'); } if (what === 'level' && Number.isFinite(v)) { t.level = Math.max(0, Math.min(6, Math.round(v))); return done(`injecting ${t.level}`); } }
  if (t.def.canister) { if (what === 'valve') { t.valve = !t.valve; w.sound('hiss', t.x, t.y, 0.8); return done(t.valve ? 'valve opened' : 'valve shut'); } if (what === 'rate' && Number.isFinite(v)) { t.level = Math.max(10, Math.min(t.def.canister!.max, Math.round(v))); return done(`release ${t.level} kPa`); } }
  return false;
}

const borgPanel = (w: World, e: Ent): object | null => (/^ComputerRobotics/.test(e.p) ? { kind: 'borgs', l: [...w.bodies].map((i) => w.get(i)!).filter((q) => isBorg(q) && !q.body!.guest).map((q) => [q.id, q.body!.name, CHASSIS[q.body!.chassis!].name, Math.round(((q.body!.power ?? 0) / holds(q)) * 100), q.body!.life.state, w.areaAt(q.x, q.y)?.name ?? '?', q.body!.laws ? 1 : 0]) } : null);
/** The camera desk: every camera that still answers. */
const camPanel = (w: World, e: Ent, a?: Ent): object | null => (/^(ComputerSurveillance|CameraBug)/.test(e.p) ? { kind: 'cams', on: e.powered !== false, now: a?.body?.cam ?? 0, l: cameras(w).filter((c) => works(w, c)).map((c) => { const q = lensAt(w, c.id)!; return [c.id, w.areaAt(q.x, q.y)?.name ?? '?']; }) } : null);
/** What a machine's sheet shows. Only sent to someone standing at it. */
export function panelOf(w: World, e: Ent, a?: Ent): object | null {
  if (isPart(e.p)) return null;
  if (a?.body?.wiring === e.id) { const p = wirePanel(w, e); if (p) return p; } { const p = handyPanel(e) ?? lockPanel(e) ?? knifePanel(w, e, a) ?? clonePanel(w, e, a) ?? chutePanel(w, e, a) ?? dnaPanel(w, e, a) ?? analyserPanel(w, e) ?? tablePanel(w, e, a) ?? allyPanel(w, e) ?? oddPanel(w, e, a) ?? maskPanel(w, e, a) ?? fittingPanel(w, e) ?? rpdPanel(e) ?? pairPanel(w, e) ?? gadgetPanel(w, e) ?? consolePanel(w, e, a); if (p) return p; }
  { const c = lawPanel(w, e) ?? camPanel(w, e, a) ?? borgPanel(w, e) ?? cargoPanel(w, e, a) ?? lathePanel(w, e) ?? magnetPanel(w, e, a) ?? bombPanel(w, e) ?? helmPanel(w, e) ?? corePanel(w, e, a) ?? warPanel(w, e) ?? anomalyPanel(w, e, a) ?? artifactPanel(w, e, a); if (c) return c; }
  if (e.p === 'HydroponicsTray') return plantPanel(e);
  const pct = () => Math.round(((e.charge ?? 0) / e.def.battery!.max) * 100);
  { const p = enginePanel(w, e) ?? suitPanel(w, e, a) ?? yardPanel(w, e) ?? (a ? officePanel(w, e, a) : null); if (p) return p; }
  const cell = !!e.def.battery; /* the board for one of these has no battery in it */
  if (cell && /^APC/.test(e.p)) return { kind: 'apc', on: e.on !== false, pct: pct(), load: Math.round(e.level ?? 0), main: e.mode ?? 0, area: w.map.areas[areaOf(w, e) - 1]?.name ?? '' };
  if (cell && /^SMES/.test(e.p)) return { kind: 'smes', in: e.valve !== false, out: e.on !== false, pct: pct(), rate: e.mode ?? 50000, got: Math.round(e.work ?? 0), load: Math.round(e.level ?? 0) };
  if (cell && /^Substation/.test(e.p)) return { kind: 'sub', pct: pct(), load: Math.round(e.level ?? 0) };
  if (/^AirAlarm/.test(e.p)) { const area = areaOf(w, e), g = gridOf(w), here = g.vents.filter((v) => w.map.area[at(w, v)] === area); return { kind: 'alarm', area: w.map.areas[area - 1]?.name ?? '', ...readAir(w, frontOf(w, e)), mode: alarmMode(w, area), locked: here.some((v) => v.valve), vents: here.filter((v) => /Pump/.test(v.p)).length, up: here.filter((v) => v.on).length }; }
  if (/^AmeController/.test(e.p)) return { kind: 'ame', on: !!e.on, level: e.level ?? 0, fuel: Math.round((e.charge ?? 0) / 10), power: Math.round(enginePower(e)) };
  if (e.def.canister) { const n = total(e.air!.m); return { kind: 'can', kpa: Math.round(pressureOf(e.air!)), open: !!e.valve, rate: e.level ?? 101, max: Math.round(e.def.canister!.max), mix: GASES.map((g, i) => [g.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(), Math.round((e.air!.m[i] / (n || 1)) * 100)]).filter(([, v]) => (v as number) > 0) }; }
  const food = foodPanel(w, e); if (food) return food;
  if (e.def.scanner === 'gas') return { kind: 'gas', ...readAir(w, at(w, w.owner(e))) };
  return null;
}

/** Open canisters, naked flames and anything else that slowly changes the air. Once a second. */
export function alight(w: World) {
  for (const e of w.canisters) {
    const t = w.get(e); if (!t) { w.canisters.delete(e); continue; } if (!t.valve || t.holder) continue;
    const k = at(w, t); if (!w.gas.open[k]) continue; const gap = Math.min(t.level ?? 101, pressureOf(t.air!)) - w.gas.pressure(k); if (gap <= 0.5) continue;
    w.gas.add(k, t.air!, Math.min((gap * 2500) / (8.314 * t.air!.t), total(t.air!.m)));
  }
  for (const id of w.bodies) for (const h of w.get(id)!.body!.hands) { const it = w.get(h); if (it?.on && (/Welder|Lighter/.test(it.p) || it.def.lit?.damage.Heat)) { const e = w.get(id)!; w.gas.ignite(at(w, e), 700); } }
  // Fire alarms ring by themselves.
  if (w.tick % (TICK_RATE * 2) < TICK_RATE) for (const id of w.alarms) { const t = w.get(id); if (!t) continue; const air = readAir(w, frontOf(w, t)); const bad = t.powered !== false && air.bad; if (bad !== !!t.alert) { t.alert = bad ? 1 : 0; if (bad) w.sound('alarm', t.x, t.y, 0.9, 16); } }
}

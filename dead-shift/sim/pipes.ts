// Pumps, filters, mixers, valves and the rest of what sits between two pipes. A pipe is something that runs
// under a tile (sim/power.ts traces it); one of these stands where there is no pipe and joins those on either
// side of it, so gas only ever crosses by way of the machine. What crosses, and how fast, is SS14's.
import P from '../content/ours/pipes.json' with { type: 'json' };
import { has, take } from './build.ts';
import { PROTOS } from './content.ts';
import { drop } from './combat.ts';
import { CELL, G, GASES, R, heatCap, mix, pour, pressureOf, total } from './gas.ts';
import type { Mix } from './gas.ts';
import { begin } from './life.ts';
import { ALLPIPE, ENDING, FITTING, PIPING, PLAIN, SIDED, mouthsOf } from './map.ts';
import { gridOf, keyOf } from './power.ts';
import { condense, radiate, recycle, spin, tapped, turbinePanel, turbineSeen } from './turbine.ts';
import type { Grid } from './power.ts';
import type { Desk } from './consoles.ts';
import type { Ent, World } from './world.ts';

/** What it is set to. */
export interface Tune { /** Pressure to reach, or to start at. */ kpa: number; rate: number; /** What a filter takes out: a number in GASES, or -1. */ gas: number; /** The share of a mix that comes from behind, in per cent. */ one: number; /** Moles moved last time, for whoever is reading it. */ n: number }
export const newTune = (p: string): Tune => ({ kpa: /Regulator/.test(p) ? P.max : 101, rate: /Filter/.test(p) ? P.filter : P.rate, gas: -1, one: 50, n: 0 });
const FLIPPED = /Flipped$/, POWERED = /Pump$/;
export const LAID = P.lay as [string, string, number][];
const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };
const at = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y));

/** The body of gas in whichever pipe runs under a tile. */
export function pipeAt(w: World, g: Grid, k: number, prefer = 0, only = 0): Mix | undefined { for (const bit of only ? [only] : prefer ? [prefer, ...PIPING] : PIPING) if (w.under[k] & bit) { const m = g.pipes.get(keyOf(g, bit, k)); if (m?.v) return m; } return undefined; }
/** The tiles behind, ahead and beside. SS14 draws the flipped kinds running the other way. */
export function ends(w: World, e: Ent): [number, number, number] {
  const flip = FLIPPED.test(e.p), [dx, dy] = DIRS[e.dir & 3], f = flip ? -1 : 1, k = at(w, e), step = (x: number, y: number) => k + x + y * w.w;
  return [step(-dx * f, -dy * f), step(dx * f, dy * f), step(-dy, dx)]; // facing down, the side is on the left
}
/** Another machine on the tile `k`, with one of its mouths against one of this one's. Two set to different colours do not join. */
function facing(w: World, e: Ent, k: number): Ent | undefined {
  const me = at(w, e), way = k - me, back = way === 1 ? 8 : way === -1 ? 4 : way > 0 ? 1 : 2;
  for (const i of w.on(k % w.w, Math.floor(k / w.w))) if (w.fittings.has(i)) { const q = w.get(i)!; if (FITTING.test(q.p) && !(q.lay && e.lay && q.lay !== e.lay) && mouthsOf(q.p, q.dir) & back) return q; } return undefined;
}
/** The number of the joint between this one and the tile `k`, or -1. */
export const jointAt = (w: World, e: Ent, k: number) => { const me = at(w, e); return facing(w, e, k) ? Math.min(me, k) * 2 + (Math.abs(k - me) === 1 ? 0 : 1) : -1; };
/** What is at one of its mouths: the next machine along, or whichever pipe runs there. */
export function mouthAt(w: World, g: Grid, e: Ent, k: number): Mix | undefined { const j = jointAt(w, e, k); if (j < 0) return pipeAt(w, g, k, 0, e.lay ?? 0); let m = g.joints.get(j); if (!m) g.joints.set(j, (m = mix(P.joint))); return m; }
/** Machines moved, turned or gone: what was between them gets out. */
function unjoin(w: World, g: Grid) {
  if (!g.joints.size) return; const on = new Set<number>(); for (const id of w.fittings) { const e = w.get(id); if (e && FITTING.test(e.p)) ends(w, e).slice(0, SIDED.test(e.p) ? 3 : 2).forEach((k) => on.add(jointAt(w, e, k))); }
  for (const [j, m] of g.joints) if (!on.has(j)) { g.joints.delete(j); const k = j >> 1, to = [k, k + (j & 1 ? w.w : 1)].find((q) => w.gas.open[q]); if (total(m.m) > 0.01) w.gas.spill(to ?? k, m); }
}
/** Moles that would bring `b` up to a pressure, given what `a` is like. */
const upTo = (a: Mix, b: Mix, kpa: number) => { const want = kpa * b.v / R - total(b.m) * b.t; return want <= 0 || a.t <= 0 ? 0 : want / a.t; };
/** Moles that make two pressures one. */
export const even = (a: Mix, b: Mix) => { const d = pressureOf(a) - pressureOf(b); return d <= 0 ? 0 : d / ((R * a.t) / a.v + (R * a.t) / b.v); };

function move(w: World, g: Grid, e: Ent, dt: number) {
  const t = e.tune!, [ka, kb, kc] = ends(w, e), a = mouthAt(w, g, e, ka), b = mouthAt(w, g, e, kb); t.n = 0; if (!a || !b || a === b || e.broken) return; const pa = pressureOf(a), pb = pressureOf(b), na = total(a.m);
  if (e.p === 'HeatExchanger') return radiate(w, e, a, b, dt); if (e.p === 'GasTurbine') return spin(w, e, a, b, dt); if (e.p === 'GasRecycler') return recycle(e, a, b, dt);
  if (e.p === 'GasPassiveGate') { t.n = pour(a, b, even(a, b)); return; }
  if (!e.on || (POWERED.test(e.p) && e.powered === false)) return;
  switch (e.p) {
    case 'GasPressurePump': if (pb < t.kpa) t.n = pour(a, b, Math.min(na, upTo(a, b, t.kpa))); return;
    case 'GasVolumePump': if (pa > P.low && pb < P.top) t.n = pour(a, b, Math.min(na * Math.min(1, (t.rate * P.speed * dt) / a.v), upTo(a, b, P.top))); return;
    case 'GasValve': t.n = pa > pb ? pour(a, b, even(a, b)) : pour(b, a, even(b, a)); return;
    case 'GasPressureRegulator': if (pa > t.kpa && pa > pb) t.n = pour(a, b, Math.min((na * (pa - t.kpa)) / pa, even(a, b), na * Math.min(1, (P.rate * P.speed * dt) / a.v))); return;
  }
  const c = mouthAt(w, g, e, kc); if (!c || c === b) return;
  if (e.p === 'PressureControlledValve') { const over = pressureOf(c) - t.kpa; if (over > 0) t.n = pour(a, b, Math.min(even(a, b), na * Math.min(1, (Math.min(P.rate, over * 10) * P.speed * dt) / a.v))); return; }
  if (/^GasFilter/.test(e.p)) {
    if (pb >= P.max && pressureOf(c) >= P.max) return; const n = Math.min(na * Math.min(1, (t.rate * P.speed * dt) / a.v), upTo(a, b, P.max)); if (n <= 0) return; const out = mix(CELL); out.t = a.t; t.n = pour(a, out, n);
    if (t.gas >= 0 && out.m[t.gas] > 0) { const one = mix(CELL); one.t = out.t; one.m[t.gas] = out.m[t.gas]; out.m[t.gas] = 0; pour(one, pressureOf(c) < P.max ? c : a, Infinity); } pour(out, b, Infinity); return;
  }
  // A mixer keeps its shares: with one pipe empty nothing flows from the other.
  if (pb >= t.kpa) return; const one = t.one / 100, two = 1 - one, nc = total(c.m), all = ((t.kpa - pb) * b.v) / R; if (one <= 0) { t.n = pour(c, b, Math.min(nc, all / c.t)); return; } if (two <= 0) { t.n = pour(a, b, Math.min(na, all / a.t)); return; }
  if (na <= 0 || nc <= 0) return; let x = (one * all) / a.t, y = (two * all) / c.t; const f = Math.min(1, na / x, nc / y); x *= f; y *= f; t.n = pour(a, b, x) + pour(c, b, y);
}
/** Twice a second, after the vents. */
export function fittingTick(w: World, g: Grid, dt: number) {
  unjoin(w, g);
  for (const id of w.fittings) {
    const e = w.get(id); if (!e) { w.fittings.delete(id); continue; } const was = running(e); if (FITTING.test(e.p)) move(w, g, e, dt); else ending(w, g, e, dt);
    if (running(e) !== was) w.touch(e); if (e.tune!.n > 0.5 && (w.tick + e.id * 7) % 160 < 10) w.sound('hiss', e.x, e.y, 0.18, 4);
  }
}
function ending(w: World, g: Grid, e: Ent, dt: number) {
  const k = at(w, e), p = pipeAt(w, g, k, 0, e.lay), t = e.tune!; t.n = 0; if (!p || e.broken) return;
  if (e.p === 'GasCondenser') return condense(w, e, p, dt);
  if (e.p === 'GasPipeSensor') { const f = pressureOf(p) > 1 ? 1 : 0; if (e.level !== f) { e.level = f; w.touch(e); } return; }
  if (e.p === 'GasPort') { for (const i of w.on(Math.floor(e.x), Math.floor(e.y))) { const c = w.get(i)!; if (c.air && c.port === e.id) { t.n = pressureOf(c.air) > pressureOf(p) ? pour(c.air, p, even(c.air, p)) : pour(p, c.air, even(p, c.air)); break; } } return; }
  if (/^GasThermoMachine/.test(e.p)) { if (!e.on || e.powered === false) return; if (/Freezer/.test(e.p) && !e.lay && !(w.under[k] & PLAIN)) return; const cap = heatCap(p.m), hot = /Heater/.test(e.p), gap = (e.mode ?? 293.15) - p.t; if (cap < 0.01 || (hot ? gap <= 0.5 : gap >= 0)) return; p.t += Math.sign(gap) * Math.min(Math.abs(gap), (P.heat * P.cp * dt * P.speed) / cap); t.n = 1; return; }
  if (w.gas.space[k]) { if (e.on !== false || e.p === 'GasPassiveVent') { t.n = total(p.m); pour(p, mix(1), Infinity); } return; } if (!w.gas.open[k]) return; const air = w.gas.at(k);
  if (e.p === 'GasPassiveVent') { const d = pressureOf(p) - pressureOf(air); if (Math.abs(d) < 0.5) return; t.n = d > 0 ? pour(p, air, even(p, air)) : pour(air, p, even(air, p)); }
  else if (e.p === 'GasOutletInjector') { if (!e.on || pressureOf(air) > P.top) return; t.n = pour(p, air, total(p.m) * Math.min(1, (P.rate * P.speed * dt) / p.v)); }
  if (t.n) w.gas.put(k, air);
}
const running = (e: Ent) => (e.p === 'GasTurbine' ? (e.rotor?.rpm ?? 0) > 60 : e.p === 'GasPassiveGate' ? e.tune!.n > 0 : !!e.on && (e.powered !== false || !POWERED.test(e.p)));

// ---- by hand --------------------------------------------------------------------------------------
const engineer = (w: World, a: Ent, t: Ent) => { if (w.opens(a, t, [['Engineering'], ['Atmospherics']])) return true; w.sound('deny', t.x, t.y, 0.5); return tell(w, a, 'It asks for an engineering card.', true); };
/** Tapping one. Null when it is none of these. */
export function pipeTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (/^GasVent/.test(t.p)) {
    if (!held || !has(held, 'Welding')) return held ? null : tell(w, a, ductNote(t));
    if (!held.on) return tell(w, a, 'Light the welder first: use it in your hand.', true);
    return begin(w, a, t.welded ? 'Cutting the weld' : 'Welding it shut', 1, () => { if (!w.get(t.id)) return; t.welded = !t.welded; w.touch(t); w.sound('welder', t.x, t.y, 0.6); w.log(a.id, `${t.welded ? 'welded' : 'unwelded'} the ${t.def.name}`); }, t.id, 'welder');
  }
  if (t.air && t.def.canister && held && has(held, 'Anchoring')) {
    const port = [...w.on(Math.floor(t.x), Math.floor(t.y))].map((i) => w.get(i)!).find((q) => q.p === 'GasPort'); if (!port && !t.port) return tell(w, a, 'A canister is fixed to a connector port. There is none under it.', true);
    return begin(w, a, t.port ? 'Unfastening the canister' : 'Fastening the canister', 1, () => { if (t.port) t.port = 0; else { if (!port || w.get(port.id) !== port) return; t.port = port.id; t.valve = false; w.moveTo(t, port.x, port.y); for (const i of w.bodies) { const b = w.get(i)!.body!; if (b.pulling === t.id) { b.pulling = 0; t.pulledBy = 0; } } } w.touch(t); w.sound('ratchet', t.x, t.y, 0.6, 8); w.log(a.id, `${t.port ? 'joined' : 'took'} a ${t.def.name} ${t.port ? 'to' : 'off'} the pipes`); }, t.id, 'ratchet');
  }
  if (!w.fittings.has(t.id) || /Freezer$/.test(t.p)) return null;
  if (held && held.def.tool?.includes('Welding') && t.touchedBy) {
    if (!held.on) return tell(w, a, 'Light the welder first: use it in your hand.', true);
    return begin(w, a, `Taking the ${t.def.name} apart`, 1, () => { if (!w.get(t.id) || t.holder) return; const { x, y } = t; w.remove(t); w.rewire = true; drop(w, 'SheetSteel1', 2, x, y); w.sound('deconstruct', x, y, 0.7, 10); w.log(a.id, `took a ${t.def.name} apart`); }, t.id, 'welder');
  }
  if (held) return null; if (open(t)) return tell(w, a, note(t)); a.body!.ui = t.id; w.sound('click', t.x, t.y, 0.4, 5); return true;
}
const ductNote = (t: Ent) => (t.welded ? 'It is welded shut.' : /Pump/.test(t.p) ? ['It is letting air in.', 'It is off.', '', 'It has locked itself: the air is too thin. Set the air alarm to fill the room.'] : ['It is drawing bad gas out.', 'It is off.', '', '', 'It is drawing everything out.'])[t.level ?? 0] as string;
const open = (t: Ent) => /^(Gas(Port|PassiveVent|Recycler)|HeatExchanger)$/.test(t.p);
const note = (t: Ent) => (P.note as Record<string, string>)[t.p] ?? '';
const kpa = (m?: Mix) => (m ? `${Math.round(pressureOf(m)).toLocaleString('en')} kPa, ${Math.round(m.t - 273.15)} °C` : 'No pipe there');
export const fittingLook = (w: World, t: Ent): string => { if (!w.fittings.has(t.id)) return t.port ? 'It is fastened to the pipes.' : ''; return note(t); };
/** What sits on a pipe looks like, running or not. */
export function fittingSeen(t: Ent): string { const l = (P.look as Record<string, string>)[t.p], o: Record<string, unknown> = {}; if (l && running(t)) o.ov = `Structures/Piping/Atmospherics/${l}`; if (t.p === 'GasTurbine') turbineSeen(t, o); if (t.p === 'GasPipeSensor') o.ov = `Structures/Piping/Atmospherics/gas_pipe_sensor.rsi#${t.level ? 'lights' : 'blank'}`; if (FITTING.test(t.p)) { o.mouths = mouthsOf(t.p, t.dir); if (t.lay) o.lay = t.lay; } return Object.keys(o).length ? JSON.stringify(o) : ''; }

export function fittingPanel(w: World, t: Ent): Desk | null {
  if (!w.fittings.has(t.id) || /Freezer$/.test(t.p)) return null; if (t.p === 'GasTurbine') return turbinePanel(w, t); const g = gridOf(w), u = t.tune!, d = (o: Omit<Desk, 'kind'>): Desk => ({ kind: 'desk', title: t.def.name, note: note(t), ...o }), name = (i: number) => PROTOS[`${GASES[i]}Canister`]?.name.replace(/ canister$/, '') ?? GASES[i].replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(), cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const step = (label: string, show: string, what: string, v: number, by: number): [string, string, string, number, number] => [label, show, what, v - by, v + by];
  if (ENDING.test(t.p)) {
    const p = pipeAt(w, g, at(w, t), 0, t.lay); if (/^GasThermo/.test(t.p)) return d({ rows: [['State', t.powered === false ? 'No power' : t.on ? 'Running' : 'Off', t.on ? 0 : 1], ['Pipe', kpa(p), p ? 0 : 1]], btns: [['on', 0, '', t.on ? 'Switch off' : 'Switch on', t.on ? 1 : 0]], steps: [step('Set to', `${Math.round((t.mode ?? 293.15) - 273.15)} °C`, 'temp', t.mode ?? 293.15, 25)] });
    return d({ rows: [['Pipe', kpa(p), p ? 0 : 1], ...(t.p === 'GasCondenser' ? tapped(t) : [])], btns: /^Gas(Port|PassiveVent|PipeSensor|Recycler)$/.test(t.p) ? [] : [['on', 0, '', t.on ? 'Switch off' : 'Switch on', t.on ? 1 : 0]] });
  }
  const [ka, kb, kc] = ends(w, t), at0 = (k: number) => mouthAt(w, g, t, k), three = SIDED.test(t.p), me = at(w, t), end = (what: string, k: number): [string, string, number] => [`${what}, ${k === me + 1 ? 'right' : k === me - 1 ? 'left' : k > me ? 'below' : 'above'}`, kpa(at0(k)), at0(k) ? 0 : 1], mixes = /^GasMixer/.test(t.p), rows: Desk['rows'] = [end(mixes ? 'First in' : t.p === 'GasValve' ? 'One end' : 'In', ka), ...(mixes ? [end('Second in', kc)] : []), end(t.p === 'GasValve' ? 'Other end' : 'Out', kb)]; if (three && !mixes) rows.push(end(/^GasFilter/.test(t.p) ? 'Filtered out' : 'Watches', kc)); if (POWERED.test(t.p) && t.powered === false) rows.push(['State', 'No power', 1]); else if (t.on || /^(GasPassiveGate|HeatExchanger|GasRecycler)$/.test(t.p)) rows.push(['Moving', u.n > 0.01 ? `${(u.n * 2).toFixed(1)} mol a second` : 'Nothing']);
  const btns: NonNullable<Desk['btns']> = /^(GasPassiveGate|HeatExchanger|GasRecycler)$/.test(t.p) ? [] : [['on', 0, '', t.p === 'GasValve' ? (t.on ? 'Shut' : 'Open') : t.on ? 'Switch off' : 'Switch on', t.on ? 1 : 0]]; btns.push(['turn', 0, '', 'Turn it']); if (/^Gas(Filter|Mixer)/.test(t.p)) btns.push(['flip', 0, '', 'Swap the side pipe over']);
  if (/^GasFilter/.test(t.p)) for (let i = -1; i < G; i++) btns.push(['gas', i, '', i < 0 ? 'Nothing' : cap(name(i)), u.gas === i ? 1 : 0]);
  const steps: NonNullable<Desk['steps']> = []; if (/PressurePump|Mixer|Regulator|Controlled/.test(t.p)) steps.push(step(/Regulator|Controlled/.test(t.p) ? 'Opens over' : 'Push to', `${u.kpa} kPa`, 'kpa', u.kpa, u.kpa >= 500 ? 500 : 50)); if (/^GasVolumePump/.test(t.p)) steps.push(step('Speed', `${u.rate} L a second`, 'rate', u.rate, 25)); if (/^GasMixer/.test(t.p)) steps.push(step('From the first', `${u.one} %`, 'one', u.one, u.one <= 20 || u.one >= 80 ? 1 : 5));
  return d({ rows, btns, steps });
}
export function fittingRun(w: World, a: Ent, t: Ent, what: string, v: number): boolean | null {
  if (!w.fittings.has(t.id) || /Freezer$/.test(t.p)) return null; const u = t.tune!, ok = (s = '') => { w.touch(t); w.sound('click', t.x, t.y, 0.4, 5); if (s) w.log(a.id, `${s} a ${t.def.name}`); return true; };
  if (t.p !== 'GasValve' && !engineer(w, a, t)) return false; const n = (lo: number, hi: number) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
  switch (what) {
    case 'on': t.on = !t.on; return ok(t.on ? 'opened' : 'shut'); case 'turn': if (!FITTING.test(t.p)) return false; t.dir = [3, 2, 0, 1][t.dir & 3]; return ok('turned');
    case 'flip': { const p = FLIPPED.test(t.p) ? t.p.replace(FLIPPED, '') : `${t.p}Flipped`; if (!/^Gas(Filter|Mixer)/.test(t.p) || !PROTOS[p]) return false; const n = w.create(p, t.x, t.y, t.dir ^ 1); Object.assign(n, { tune: t.tune, on: t.on, still: t.still, touchedBy: t.touchedBy, powered: t.powered, lay: t.lay }); w.remove(t); w.refreshSolid(n); w.rewire = true; if (a.body!.ui === t.id) a.body!.ui = n.id; w.sound('click', n.x, n.y, 0.4, 5); w.log(a.id, `turned over a ${n.def.name}`); return true; }
    case 'gas': if (!/^GasFilter/.test(t.p) || !Number.isInteger(v) || v < -1 || v >= G) return false; u.gas = v; return ok('set'); case 'kpa': { const q = n(0, P.max); if (q == null) return false; u.kpa = q; return ok('set'); }
    case 'rate': { const q = n(0, P.rate); if (q == null) return false; u.rate = q; return ok('set'); } case 'one': { const q = n(0, 100); if (q == null) return false; u.one = q; return ok('set'); }
    case 'temp': { if (!/^GasThermo/.test(t.p) || !Number.isFinite(v)) return false; const hot = /Heater/.test(t.p); t.mode = Math.max(hot ? 293.15 : P.coldest, Math.min(hot ? P.hottest : 293.15, v)); return ok('set'); }
  }
  return false;
}

// ---- building ---------------------------------------------------------------------------------------
const price = (p: string) => (P.cost as Record<string, number>)[p] ?? 2;
export const pipeRecipes = () => [...LAID.map(([id, name]) => ({ id, name, icon: 'GasPipeFourway', cost: [['Steel', 1]] as [string, number][], time: 1, tile: true })), ...P.make.filter((p) => PROTOS[p]).map((p) => ({ id: `fit-${p}`, name: PROTOS[p].name, icon: p, cost: [['Steel', price(p)]] as [string, number][], time: 1, tile: true }))];
/** Whether a length of pipe (its bit) or a machine (its name) can go on a tile. `through` is for a dispenser, which works through the floor. */
export function room4(w: World, k: number, p: string, bit: number, through = false, lay = 0): string {
  const f = w.floorId(k), inline = FITTING.test(p), wall = w.wallId(k); if (!f && !(through && bit && wall)) return 'It needs a floor.'; if (wall && !(through && bit && wall !== 'Void')) return 'There is a wall in the way.'; if (!through && (bit || inline) && !/^(Plating|Lattice)/.test(f!)) return 'Pry up the floor tile first.';
  const there = [...w.on(k % w.w, Math.floor(k / w.w))].map((i) => w.get(i)!), cross = (q: Ent) => bit && q.lay && q.lay !== bit; if (there.some((q) => w.fittings.has(q.id) && (p || (FITTING.test(q.p) && !cross(q)))) || (p && there.some((q) => /^Gas(Vent|Miner|Outlet)/.test(q.p)))) return 'There is something on the pipes here already.';
  if (bit && w.under[k] & bit) return 'There is already one of those here.'; if (p && !inline && !(w.under[k] & (lay || ALLPIPE))) return lay ? 'It goes on top of a pipe of that colour.' : 'It goes on top of a pipe.'; if (p === 'GasTurbine' && w.blocked(k % w.w, Math.floor(k / w.w))) return 'Something is in the way.'; return '';
}
/** Which pipe a machine takes the place of. One that only crosses the tile, and that none of its mouths would meet, is left alone. */
function replaces(w: World, k: number, p: string, dir: number, lay: number): number {
  const here = w.under[k] & ALLPIPE; if (lay || !here) return here & lay; const m = mouthsOf(p, dir); let cut = 0;
  for (const [bit, o] of [[1, -w.w], [2, w.w], [4, 1], [8, -1]]) if (m & bit) cut |= here & (PIPING.find((b) => w.under[k + o] & b) ?? 0); return cut || (PIPING.find((b) => here & b) ?? 0);
}
/** Puts it there. The caller has asked `room4` first. */
export function fitOut(w: World, a: Ent, k: number, p: string, bit: number, dir: number, lay = 0) {
  const x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5; if (bit) w.setTile(k, { under: w.under[k] | bit });
  else { if (FITTING.test(p)) { const cut = replaces(w, k, p, dir, lay), rest = w.under[k] & ALLPIPE & ~cut; if (cut) { w.capped.add(k); w.setTile(k, { under: w.under[k] & ~cut }); } if (rest && !lay) lay = PIPING.includes(cut) ? cut : 0; } const e = w.create(p, x, y, dir & 3); e.still = true; if (lay) e.lay = lay; e.on = /Vent|Port|Valve$/.test(p) && p !== 'PressureControlledValve'; e.touchedBy = a.id; if (!/^GasVent/.test(p)) { w.fittings.add(e.id); e.tune ??= newTune(p); } w.refreshSolid(e); w.rewire = true; }
  w.sound('ratchet', x, y, 0.6, 8); w.log(a.id, `${bit ? 'laid pipe' : `built a ${PROTOS[p].name}`} at ${k % w.w},${Math.floor(k / w.w)}`);
}
/** Null when the recipe is none of these. */
export function plumb(w: World, a: Ent, id: string, k: number): boolean | null {
  const l = LAID.find((q) => q[0] === id), p = id.startsWith('fit-') && P.make.includes(id.slice(4)) ? id.slice(4) : ''; if (!l && !p) return null; const need = l ? 1 : price(p), bit = l?.[2] ?? 0;
  const steel = () => a.body!.hands.map((h) => w.get(h)).find((i) => i?.def.stack?.type === 'Steel' && (i.count ?? 1) >= need);
  const bad = room4(w, k, p, bit); if (bad) return tell(w, a, bad, true); if (!steel()) return tell(w, a, `That takes ${need} steel.`, true);
  return begin(w, a, l ? 'Laying pipe' : `Building ${PROTOS[p].name}`, 1, () => { const why = room4(w, k, p, bit), s = steel(); if (why) return void tell(w, a, why, true); if (s && take(w, a, s, need)) fitOut(w, a, k, p, bit, a.dir); }, 0, 'build', true);
}
/** A lit welder on an open pipe: the piece comes out, and whatever was in it. */
export function unplumb(w: World, a: Ent, it: Ent, k: number): boolean | null {
  if (!it.def.tool?.includes('Welding') || !/^(Plating|Lattice)/.test(w.floorId(k) ?? '')) return null; const l = [...LAID].reverse().find((q) => w.under[k] & q[2]); if (!l) return null; if (!it.on) return tell(w, a, 'Light the welder first: use it in your hand.', true);
  return begin(w, a, 'Cutting out pipe', 1, () => { if (!(w.under[k] & l[2])) return; w.setTile(k, { under: w.under[k] & ~l[2] }); drop(w, 'SheetSteel1', 1, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); w.sound('welder', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 0.6); w.log(a.id, `cut out ${l[1].toLowerCase()} at ${k % w.w},${Math.floor(k / w.w)}`); }, 0, 'welder');
}

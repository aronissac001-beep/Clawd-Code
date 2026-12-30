// The gas chambers behind atmospherics, and the console that runs them. Nothing here moves gas: the pumps, filters,
// mixers and vents of sim/pipes.ts do that, over pipe anybody can cut. This works out which machine serves which
// chamber by following the pipes, so a chamber somebody has piped differently is run as it is now, not as it was drawn.
import P from '../content/ours/pipes.json' with { type: 'json' };
import { GASES, R, T20, mix, pressureOf, total } from './gas.ts';
import type { Mix } from './gas.ts';
import { FITTING, PIPING, SUPPLY, WASTE } from './map.ts';
import { ends, jointAt } from './pipes.ts';
import { gridOf, keyOf } from './power.ts';
import type { Grid } from './power.ts';
import { closeDoor, openDoor } from './systems.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';

export interface Tank { id: string; name: string; gas: string; ks: number[]; /** What lets gas out of it, into the line or the waste. */ outs: Ent[]; /** Filters that fill it. */ sieves: Ent[]; /** Pumps that bring it gas from the line. */ feeds: Ent[]; coolers: Ent[]; doors: Ent[]; sparks: Ent[] }
interface Plant { ver: number; tanks: Tank[]; mixer?: Ent; valve?: Ent; line: number; supply: number; waste: number }
const plants = new WeakMap<Grid, Plant>(), at = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y));
const netAt = (w: World, g: Grid, k: number, lay = 0) => { for (const bit of lay ? [lay] : PIPING) if (w.under[k] & bit) return keyOf(g, bit, k); return -1; };
/** The same for one mouth of a machine, which may be up against another machine. */
const mouthNet = (w: World, g: Grid, e: Ent, k: number) => { const j = jointAt(w, e, k); return j < 0 ? netAt(w, g, k, e.lay) : -10 - j; };
/** Rooms that are only somewhere to keep gas. */
export const TANK = /^tank/;

export function plantOf(w: World): Plant {
  const g = gridOf(w), hit = plants.get(g); if (hit && hit.ver === g.ver) return hit;
  const p: Plant = { ver: g.ver, tanks: [], line: -1, supply: -1, waste: -1 }, byArea = new Map<number, Tank & { out: Set<number>; into: Set<number> }>(); plants.set(g, p);
  w.map.areas.forEach((a, i) => { if (a.tank) byArea.set(i + 1, { id: a.id, name: a.name.replace(/ (Reaction )?Chamber$/, ''), gas: a.tank, ks: [], outs: [], sieves: [], feeds: [], coolers: [], doors: [], sparks: [], out: new Set(), into: new Set() }); }); if (!byArea.size) return p;
  w.map.area.forEach((a, k) => { const t = byArea.get(a); if (t && !w.wall[k]) t.ks.push(k); });
  const fit = [...w.fittings].map((i) => w.get(i)!).filter((e) => e && !e.broken), pipes = fit.filter((e) => FITTING.test(e.p)), all = [...byArea.values()].filter((t) => t.ks.length);
  for (const e of fit) { const t = byArea.get(w.map.area[at(w, e)]); if (t) { if (e.p === 'GasPassiveVent') t.out.add(netAt(w, g, at(w, e))); if (e.p === 'GasOutletInjector') t.into.add(netAt(w, g, at(w, e))); } }
  for (const g2 of g.vents) if (/Pump/.test(g2.p) && w.under[at(w, g2)] & SUPPLY) { p.supply = keyOf(g, SUPPLY, at(w, g2)); break; }
  for (const g2 of g.vents) if (/Scrubber/.test(g2.p) && w.under[at(w, g2)] & WASTE) { p.waste = keyOf(g, WASTE, at(w, g2)); break; }
  for (const e of pipes) {
    const [a, b, c] = ends(w, e).map((k) => mouthNet(w, g, e, k));
    if (/^GasMixer/.test(e.p)) { if (b === p.supply && b >= 0) p.mixer ??= e; continue; }
    if (/^GasFilter/.test(e.p)) { for (const t of all) if (t.into.has(c)) t.sieves.push(e); continue; }
    if (!/Pump$/.test(e.p)) continue; const from = all.filter((t) => t.out.has(a) && !t.out.has(b)); for (const t of from) t.outs.push(e);
    if (!from.length) for (const t of all) { if (t.into.has(b)) { t.feeds.push(e); p.line = a; } }
  }
  for (const e of pipes) if (e.p === 'GasValve') { const [a, b] = ends(w, e).map((k) => mouthNet(w, g, e, k)); if (p.line >= 0 && [a, b].includes(p.line) && [a, b].includes(p.supply)) p.valve = e; }
  for (const e of fit) if (/^GasThermo/.test(e.p)) { const n = netAt(w, g, at(w, e)); for (const t of all) if (t.into.has(n) || t.ks.includes(at(w, e))) t.coolers.push(e); }
  for (const id of w.doors) { const d = w.get(id)!; if (d.p !== 'BlastDoor') continue; const k = at(w, d); for (const o of [1, -1, w.w, -w.w]) byArea.get(w.map.area[k + o])?.doors.push(d); }
  for (const t of all) for (const k of t.ks) for (const i of w.on(k % w.w, Math.floor(k / w.w))) { const e = w.get(i)!; if (e.p === 'ChamberIgniter') t.sparks.push(e); }
  p.tanks = all; return p;
}

/** Before the shift somebody set all this up: each filter to its chamber's gas, the mixer to air, and the rest shut. */
export function commission(w: World) {
  if (!w.map.areas.some((a) => a.tank)) return; const p = plantOf(w), g = gridOf(w);
  for (const t of p.tanks) { const gas = GASES.indexOf(t.gas as typeof GASES[number]); for (const e of t.sieves) { e.tune!.gas = gas; e.on = gas >= 0; } for (const e of t.coolers) { e.mode = P.coldest; e.on = true; } for (const e of t.sparks) e.still = true; }
  if (p.mixer) { Object.assign(p.mixer.tune!, { one: share(21, behind(w, g, p, 'Oxygen')), kpa: P.main }); p.mixer.on = true; }
}

const round = (n: number, by = 1) => Math.round(n * by) / by;
const parts = (m: ArrayLike<number>, n = total(m)): [string, number][] => (n < 0.05 ? [] : GASES.map((g, i) => [g, round((m[i] / n) * 100, 10)] as [string, number]).filter(([, v]) => v >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 5));
/** The whole chamber as one body of gas. */
export function inside(w: World, t: Tank): Mix { const all = mix(w.gas.at(t.ks[0]).v * t.ks.length); let heat = 0, n = 0; for (const k of t.ks) { if (!w.gas.open[k]) continue; const a = w.gas.at(k), q = total(a.m); a.m.forEach((v, i) => { all.m[i] += v; }); heat += q * a.t; n += q; } all.t = n > 0.01 ? heat / n : T20; return all; }
const pipe = (g: Grid, net: number): Mix | undefined => (net >= 0 ? g.pipes.get(net) : undefined);

export function tanksPanel(w: World, e: Ent): object {
  const p = plantOf(w), g = gridOf(w), sup = pipe(g, p.supply), line = pipe(g, p.line), waste = pipe(g, p.waste);
  return {
    kind: 'tanks', power: e.powered !== false, max: P.rate,
    main: { kpa: round(sup ? pressureOf(sup) : 0), mix: sup ? parts(sup.m) : [], ...(p.mixer && { on: !!p.mixer.on, one: share(p.mixer.tune!.one, behind(w, g, p, 'Oxygen')), set: p.mixer.tune!.kpa }) },
    line: { kpa: round(line ? pressureOf(line) : 0), mix: line ? parts(line.m) : [], ...(p.valve && { open: !!p.valve.on }) }, waste: round(waste ? pressureOf(waste) : 0),
    l: p.tanks.map((t) => { const m = inside(w, t), out = t.outs[0], feed = t.feeds[0], cool = t.coolers[0], door = t.doors[0]; return { id: t.id, n: t.name, gas: t.gas, kpa: round(pressureOf(m)), c: total(m.m) > 0.05 ? round(m.t - 273.15) : null, mix: parts(m.m), mol: round(total(m.m)), lit: t.ks.some((k) => w.gas.fire[k] > 0),
      ...(out && { out: !!out.on, rate: out.tune!.rate, dead: out.powered === false }), ...(t.sieves[0] && { sieve: !!t.sieves[0].on }), ...(feed && { feed: !!feed.on, pull: feed.tune!.rate }), ...(cool && { cool: !!cool.on, want: round((cool.mode ?? T20) - 273.15) }), ...(door && { door: door.door!.state !== DOOR.closed }), ...(t.sparks.length && { spark: !!t.sparks[0].on }) }; }),
  };
}
/** Whether the mixer has a gas behind it and not at its side. */
const behind = (w: World, g: Grid, p: Plant, gas: string) => { const back = mouthNet(w, g, p.mixer!, ends(w, p.mixer!)[0]); return !!p.tanks.find((t) => t.gas === gas)?.ks.some((k) => w.under[k] && netAt(w, g, k) === back); };
const share = (n: number, oxygenBehind: boolean) => (oxygenBehind ? n : 100 - n);

export function tanksRun(w: World, a: Ent, c: Ent, what: string, v: number, s: string): boolean {
  const no = (text: string) => { w.sound('deny', c.x, c.y, 0.5); w.tell(a.id, text, 'warn'); return false; }; if (c.powered === false) return no('It has no power.'); if (!w.opens(a, c, [['Engineering'], ['Atmospherics']])) return no('Access denied.');
  const p = plantOf(w), g = gridOf(w), t = p.tanks.find((q) => q.id === s), rate = Number.isFinite(v) ? Math.max(1, Math.min(P.rate, Math.round(v))) : null;
  const ok = (text: string, ...es: Ent[]) => { for (const e of es) w.touch(e); w.touch(c); w.sound('click', c.x, c.y, 0.5, 6); if (text) w.log(a.id, text); return true; }, flip = (l: Ent[], text: string) => { if (!l.length) return false; const on = !l[0].on; for (const e of l) e.on = on; return ok(`${on ? 'switched on' : 'switched off'} ${text}`, ...l); };
  if (what === 'mixer') return p.mixer ? flip([p.mixer], 'the station air mixer') : false;
  if (what === 'oxygen') { if (!p.mixer || !Number.isFinite(v)) return false; const n = Math.max(0, Math.min(100, Math.round(v))); p.mixer.tune!.one = share(n, behind(w, g, p, 'Oxygen')); return ok(`set the station air to ${n}% oxygen`, p.mixer); }
  if (what === 'main') { if (!p.mixer || !Number.isFinite(v)) return false; p.mixer.tune!.kpa = Math.max(0, Math.min(P.max, Math.round(v))); return ok('', p.mixer); }
  if (what === 'valve') return p.valve ? flip([p.valve], 'the valve from the gas line into the station air') : false;
  if (!t) return false; const name = `the ${t.name.toLowerCase()} chamber`;
  switch (what) {
    case 'out': return flip(t.outs, `the way out of ${name}`);
    case 'feed': return flip(t.feeds, `the gas line into ${name}`);
    case 'sieve': return flip(t.sieves, `the filter for ${name}`);
    case 'rate': if (rate == null) return false; for (const e of t.outs) e.tune!.rate = rate; return ok('', ...t.outs);
    case 'pull': if (rate == null) return false; for (const e of t.feeds) e.tune!.rate = rate; return ok('', ...t.feeds);
    case 'cool': return flip(t.coolers, `the freezer for ${name}`);
    case 'want': if (!Number.isFinite(v)) return false; for (const e of t.coolers) e.mode = Math.max(P.coldest, Math.min(T20, v + 273.15)); return ok('', ...t.coolers);
    case 'door': { const shut = t.doors[0]?.door!.state === DOOR.closed; if (!t.doors.length) return false; for (const d of t.doors) { if (d.welded) return no('It has been welded shut.'); if (shut) { d.bolt = 'open'; openDoor(w, d); } else { d.bolt = undefined; closeDoor(w, d); } w.touch(d); } return ok(`${shut ? 'opened' : 'shut'} the space door of ${name}`); }
    case 'spark': if (!t.sparks.length) return false; return flip(t.sparks, `the igniter in ${name}`);
  }
  return false;
}

/** Twice a second: an igniter that is on sparks, and goes on sparking. */
export function sparkTick(w: World) { for (const t of plantOf(w).tanks) for (const e of t.sparks) if (e.on) { w.gas.ignite(at(w, e), P.spark, 50); if ((w.tick + e.id) % 60 < 10) w.sound('sparks', e.x, e.y, 0.6, 9); } }

/** A miner breathes out into the room it stands in until that is as full as it can manage. */
export function mine(w: World, e: Ent, dt: number) {
  const kind = GASES.findIndex((g) => e.p.startsWith(`GasMiner${g}`)), k = at(w, e), gas = w.gas; if (kind < 0 || !gas.open[k] || gas.space[k]) return;
  const top = /Large$/.test(e.p) ? 4500 : /Station$/.test(e.p) ? 1000 : kind < 2 ? 300 : 6500, a = gas.at(k), gap = top - pressureOf(a); if (gap < 1) return;
  const n = Math.min(P.mine * dt, (gap * a.v) / (R * T20)), add = mix(1); add.m[kind] = n; gas.add(k, add, n);
}
/** Whether a miner's gas goes to the room and not straight into a pipe. */
export const digs = (w: World, e: Ent) => !!w.map.areas[w.map.area[at(w, e)] - 1]?.tank || !(w.under[at(w, e)] & SUPPLY);

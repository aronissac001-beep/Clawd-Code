// The engines that are not antimatter: solar panels that must follow the sun, portable generators that burn sheets, and
// the unstable crystal. The crystal knows nothing but the air round it and what the emitters put in. Heat, a crowd of
// gas or too much energy crack it, and which of them did it decides how it goes.
import { PLAIN } from './map.ts';
import numbers from '../content/ours/engines.json' with { type: 'json' };
import { explode, pulse } from './blast.ts';
import { CELL, G, GASES, N2, O2, PLASMA, T20, heatCap, mix, total } from './gas.ts';
import { hurtBody } from './life.ts';
import { TICK_RATE } from './move.ts';
import { zap } from './anomaly.ts';
import type { Ent, World } from './world.ts';

const C = numbers.crystal, S = numbers.solar, TAU = Math.PI * 2;
const row = (k: 'power' | 'heat' | 'resist') => GASES.map((g) => C.gas[g][k]), POWER = row('power'), WARM = row('heat'), RESIST = row('resist');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), at = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y));

/** What goes on inside the crystal. `why` keeps score of what has been cracking it. */
export interface Core { e: number; dmg: number; t: number; n: number; why: { heat: number; energy: number; gas: number }; told: number; at: number; end: number; up: boolean; air: number[] }
export const newCore = (): Core => ({ e: 0, dmg: 0, t: T20, n: 0, why: { heat: 0, energy: 0, gas: 0 }, told: 0, at: 0, end: 0, up: false, air: [] });

export const coreOf = (w: World): Ent | undefined => { for (const id of w.cores) { const e = w.get(id); if (e) return e; w.cores.delete(id); } return undefined; };
export const ROOM = 'crystal';
const fittings = (w: World, re: RegExp) => { const out: Ent[] = []; for (const id of w.machines) { const e = w.get(id)!; if (re.test(e.p)) out.push(e); } return out; };
/** The emitters that belong to the crystal: the ones in its own chamber's reach. */
const near = (w: World, c?: Ent) => (c ? fittings(w, /^Emitter/).filter((m) => Math.hypot(m.x - c.x, m.y - c.y) < 12 && w.map.area[at(w, m)] === w.map.area[at(w, c)]) : []);
const sees = (w: World, a: Ent, x: number, y: number) => { const d = Math.hypot(x - a.x, y - a.y), n = Math.ceil(d * 2); for (let i = 1; i < n; i++) { const k = w.at(Math.floor(a.x + ((x - a.x) * i) / n), Math.floor(a.y + ((y - a.y) * i) / n)); if (w.wall[k]) return false; } return true; };

/** Twice a second, with the air. */
export function coreTick(w: World) {
  for (const id of w.cores) {
    const e = w.get(id); if (!e) { w.cores.delete(id); continue; } const c = e.core!, k = at(w, e), gas = w.gas, a = gas.at(k), n = total(a.m), part = a.m.map((v) => v * C.share);
    // What it is steeped in.
    let power = 0, warm = 0, resist = 0; if (n > 0.01) for (let i = 0; i < G; i++) { const f = a.m[i] / n; power += f * POWER[i]; warm += f * WARM[i]; resist += f * RESIST[i]; } power = clamp(power, 0, 1); warm = Math.max(0.5, warm);
    c.t = n > 0.01 ? a.t : 2.7; c.n = n; c.air = n > 0.01 ? [...a.m].map((v) => v / n) : [];
    let lit = 0; for (const m of near(w, e)) { const d = Math.abs(e.x - m.x) > Math.abs(e.y - m.y) ? (e.x > m.x ? 2 : 3) : e.y > m.y ? 0 : 1; if (m.dir !== d) { m.dir = d; w.touch(m); } } for (const m of near(w, e)) if (m.on && m.powered !== false && sees(w, m, e.x, e.y)) { lit++; if (w.tick % (TICK_RATE * 2) < TICK_RATE / 2) w.happenings.push({ k: 'shot', x: m.x, y: m.y, a: Math.atan2(e.y - m.y, e.x - m.x), d: Math.hypot(e.x - m.x, e.y - m.y) - 0.4, kind: 3 }); }
    c.e += lit * C.beam + power * C.feed * (c.t / T20) * Math.min(1.5, n / 80); c.e = Math.max(0, c.e - (c.e / 500) ** 3 / 2 - c.e * 0.001);
    // What it gives off: heat, plasma and oxygen, into the share of air it has hold of.
    if (n > 0.5) { const cap = heatCap(part); part[PLASMA] += (c.e * warm) / C.plasma; part[O2] += (c.e * clamp(c.t / T20, 0.2, 3)) / C.oxygen; const t = (a.t * cap + c.e * warm * C.joules) / Math.max(1, heatCap(part)); const rest = a.m.map((v) => v * (1 - C.share)), c1 = heatCap(rest), c2 = heatCap(part); for (let i = 0; i < G; i++) a.m[i] = rest[i] + part[i]; a.t = (a.t * c1 + t * c2) / (c1 + c2); gas.put(k, a); }
    // The brief's sums, with the safe heat raised by gases that resist it. In a vacuum its energy has nowhere to go.
    const safe = 313.15 * (1 + resist), was = c.dmg, heat = clamp((c.t - safe) / 24000, 0, 0.15), energy = clamp((c.e - 5000) / 40000, 0, 0.1), mass = clamp((n - 1800) / 3200, 0, 0.1), bare = n < 1 ? clamp(c.e / 15000, 0, 0.15) : 0, mend = n < 1 ? 0 : clamp((c.t - safe) / 6000, -0.1, 0);
    c.why.heat += heat; c.why.energy += energy + bare; c.why.gas += mass; c.dmg = Math.max(0, c.dmg + heat + energy + mass + bare + mend); if (c.dmg < 1) c.why = { heat: 0, energy: 0, gas: 0 };
    say(w, e, c, was); shine(w, e, c); burnFlesh(w, e, c);
    if (c.end && w.seconds >= c.end) { if (c.dmg >= 100) { shatter(w, e); continue; } c.end = 0; }
  }
}
const whole = (c: Core) => Math.max(0, Math.round(100 - c.dmg)), blame = (c: Core) => (Object.entries(c.why).sort((a, b) => b[1] - a[1])[0][0]) as keyof Core['why'];
const CAUSE = { heat: 'It is too hot.', energy: 'It holds too much energy.', gas: 'There is too much gas on it.' };
function say(w: World, e: Ent, c: Core, was: number) {
  const level = c.dmg >= 100 ? 4 : c.dmg >= 75 ? 3 : c.dmg >= 60 ? 2 : c.dmg >= 5 ? 1 : 0, worse = c.dmg > was;
  if (level === 4 && !c.end) { c.end = w.seconds + 15; w.sound('alarm', e.x, e.y, 1, 60); w.announce('Crystal monitor', 'The crystal is coming apart. Fifteen seconds. Get away from Engineering.', 'bad', 'crystalgo', ROOM); w.log(0, 'the crystal began to come apart'); c.told = 4; c.at = w.seconds; return; }
  if (level === 0) { if (c.told && c.dmg < 2) { w.radio('Engineering', 'The crystal is whole again.', 'Crystal monitor'); c.told = 0; } return; }
  if (!worse && level <= c.told) { if (c.dmg < was && w.seconds > c.at + 90) { c.at = w.seconds; w.radio('Engineering', `The crystal is mending: ${whole(c)}% whole.`, 'Crystal monitor'); } return; }
  if (level <= c.told && w.seconds < c.at + [0, 60, 35, 25, 9][level]) return; c.told = level; c.at = w.seconds;
  const text = `The crystal is cracking: ${whole(c)}% whole. ${CAUSE[blame(c)]}`; if (level >= 3) w.announce('Crystal monitor', text, 'bad', 'crystal', ROOM); else { w.radio('Engineering', text, 'Crystal monitor'); w.sound('alarm', e.x, e.y, 0.7, 16); }
}
const look = (c: Core) => (c.e < 150 ? 0 : c.dmg >= 60 ? 3 : c.e > 3500 ? 2 : 1);
function shine(w: World, e: Ent, c: Core) { const s = look(c); if (e.level !== s) { e.level = s; w.touch(e); } if (c.dmg > 25 && w.rng.chance(c.dmg / 900)) { const near = [...w.near(e.x, e.y, 6)].filter((q) => q.body && !q.body.inside && sees(w, e, q.x, q.y)); if (near.length) { const q = w.rng.pick(near); w.sound('sparks', q.x, q.y, 0.9, 12); zap(w, q, 12, 2); } } }
/** Its light is not good for anyone without lead or a wall in between. */
function burnFlesh(w: World, e: Ent, c: Core) { if (c.e < 100) return; for (const q of w.near(e.x, e.y, 8)) { if (!q.body || q.body.inside || q.body.eye) continue; const d2 = (q.x - e.x) ** 2 + (q.y - e.y) ** 2, r = c.e / C.rads / (1 + d2 / 6); if (r > 0.02 && sees(w, e, q.x, q.y)) hurtBody(w, q, { Radiation: r / 2 }); } }

/** Whatever touches it is gone, and it is stronger for it. */
export function touchCore(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  const c = t.core!; w.sound('sear', t.x, t.y, 1, 14);
  if (held) { w.tell(a.id, `The ${held.def.name} touches the crystal and is not there any more.`, 'warn'); if (held.items) for (const i of [...held.items]) { const q = w.get(i); if (q) w.remove(q); } w.remove(held); a.body!.invVer++; a.body!.lookVer++; c.e += 40; return true; }
  return eatBody(w, t, a);
}
export function eatBody(w: World, t: Ent, a: Ent): boolean { w.tell(a.id, 'You touch the crystal. It is very bright, and then it is not anything.', 'warn'); w.log(a.id, 'touched the crystal'); w.round?.moment(`${a.body!.name} touched the crystal.`, true); t.core!.e += 250; hurtBody(w, a, { Heat: 300, Radiation: 100 }); return true; }

/** Heat bursts it, a weight of gas folds it in on itself, and a surplus of energy earths itself through everything. */
export function shatter(w: World, e: Ent) {
  const c = e.core!, how = blame(c), { x, y } = e; w.cores.delete(e.id); w.remove(e); w.log(0, `the crystal broke: ${how}`); w.round?.moment(how === 'gas' ? 'The crystal folded in on itself and took the engine room with it.' : how === 'energy' ? 'The crystal broke in a storm of lightning.' : 'The crystal exploded.', true);
  for (const id of [...w.bodies, ...w.beasts]) { const q = w.get(id)!, d = Math.hypot(q.x - x, q.y - y); if (!q.body!.inside && d < 26) hurtBody(w, q, { Radiation: 45 / (1 + d / 5) }); }
  if (how === 'gas') {
    const near = [...w.near(x, y, 13)].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)); w.sound('explosion', x, y, 1, 60); w.happenings.push({ k: 'boom', x, y, r: 7 });
    for (const q of near) { const d = Math.hypot(q.x - x, q.y - y), a = Math.atan2(y - q.y, x - q.x); if (q.body) { if (d < 5) hurtBody(w, q, { Blunt: 260 }); else { q.body.driftX += Math.cos(a) * 1.2; q.body.driftY += Math.sin(a) * 1.2; w.fall(q, 3); } } else if (q.def.item) { q.fly = { vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, left: Math.min(d, 9) } as Ent['fly']; w.moving.add(q.id); } }
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const tx = Math.floor(x) + i, ty = Math.floor(y) + j, d = Math.hypot(i, j); if (d > 4.6 + w.rng.range(-0.6, 0.8) || !w.inside(tx, ty)) continue; for (const id of [...w.on(tx, ty)]) { const q = w.get(id); if (q && !q.body && !q.def.item) w.remove(q); } const k = w.at(tx, ty); if (w.wall[k]) w.setTile(k, { wall: null }); w.setTile(k, { floor: d > 3.6 ? 'Lattice' : null }); }
    return;
  }
  if (how === 'energy') {
    pulse(w, x, y, 18, 200000, 45, 0); const hit = w.rng.shuffle([...w.near(x, y, 20)].filter((q) => q.body && !q.body.inside)); for (const q of hit.slice(0, 12)) { w.sound('sparks', q.x, q.y, 1, 14); w.happenings.push({ k: 'shot', x, y, a: Math.atan2(q.y - y, q.x - x), d: Math.hypot(q.x - x, q.y - y), kind: 3 }); zap(w, q, 45, 6); }
    explode(w, x, y, { type: 'Default', total: 500, slope: 4, max: 25, vacuum: true, layers: 2 }); return;
  }
  const k = w.at(Math.floor(x), Math.floor(y)); w.gas.add(k, mix(CELL, { Plasma: 300, Oxygen: 200 }, 1500), Infinity); explode(w, x, y, { type: 'Radioactive', total: 2600, slope: 3.2, max: 45, vacuum: true, layers: 3 }); w.gas.ignite(k, 1500, 500, false);
}

/** A freezer drags the air on and round its own tile towards what it is set to. SS14: it acts as 5,000 J/K at that temperature. */
export function freezeTick(w: World) {
  for (const f of w.freezers) {
    const e = w.get(f); if (!e) { w.freezers.delete(f); continue; } const run = e.on !== false && e.powered !== false; if (!!e.broken || !run || w.under[w.at(Math.floor(e.x), Math.floor(e.y))] & PLAIN) continue; const x = Math.floor(e.x), y = Math.floor(e.y); let left = 120000;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = w.at(x + dx, y + dy); if (!w.gas.open[k] || w.gas.space[k]) continue; const a = w.gas.at(k), cap = heatCap(a.m); if (cap < 5 || a.t <= e.mode!) continue; const to = (a.t * cap + e.mode! * 1000) / (cap + 1000), j = Math.min(left, (a.t - to) * cap); if (j <= 0) continue; a.t -= j / cap; left -= j; w.gas.put(k, a); }
  }
}

// ---- the sun ---------------------------------------------------------------------------------
export interface Sun { a: number; v: number; set: number; turn: number; out: number }
/** SS14: it starts anywhere and goes round at a tenth of a degree a second, give or take. */
export const newSun = (w: World): Sun => ({ a: w.rng.next() * TAU, v: ((0.1 + (w.rng.next() - 0.5) * 0.05) * Math.PI) / 180, set: 0, turn: 0, out: 0 });
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
/** Once a second. A panel gives its full power square on to the sun, and nothing with a wall in the way. */
export function sunTick(w: World, panels: Ent[]) {
  const s = w.sun; s.a = wrap(s.a + s.v); s.set = wrap(s.set + s.turn); s.out = 0; const face = Math.max(0, Math.cos(s.set - s.a)), dx = Math.cos(s.a), dy = Math.sin(s.a), step = Math.round((s.set / TAU) * 36);
  panels.forEach((e, i) => {
    if (face > 0 && (e.level == null || (w.tick / TICK_RATE + i) % 5 < 1)) { let clear = 1; for (let d = 1; d <= S.look; d++) { const x = Math.floor(e.x + dx * d), y = Math.floor(e.y + dy * d); if (!w.inside(x, y)) break; if (w.wallKind[w.at(x, y)] === 1) { clear = 0; break; } } e.level = clear; }
    e.work = e.broken ? 0 : S.watts * face * (e.level ?? 0); s.out += e.work; if (e.mode !== step) { e.mode = step; w.touch(e); }
  });
}
const deg = (a: number) => Math.round((wrap(a) * 180) / Math.PI);

// ---- portable generators -----------------------------------------------------------------------
/** SS14's figures: watts, sheets a second at that, and how much is wasted by running it harder or softer. */
const GENS: Record<string, { fuel: string; lo: number; hi: number; best: number; burn: number; eff: number }> = { PortableGeneratorPacman: { fuel: 'Plasma', lo: 5000, hi: 30000, best: 30000, burn: 0.0333333, eff: 0.75 }, PortableGeneratorSuperPacman: { fuel: 'Uranium', lo: 10000, hi: 50000, best: 50000, burn: 0.016666666, eff: 0.1 } };
export const isGen = (p: string) => p in GENS;
/** What it is putting out this second. Also burns the fuel for it. */
export function genRun(w: World, e: Ent): number {
  const g = GENS[e.p]; if (!e.on || (e.charge ?? 0) <= 0) { if (e.on) { e.on = false; w.touch(e); w.sound('power_off', e.x, e.y, 0.8, 10); } return 0; }
  const used = g.burn * (e.mode! / g.best) ** g.eff; e.charge = Math.max(0, e.charge! - used); if (g.fuel === 'Plasma') { const k = at(w, e); if (w.gas.open[k]) w.gas.add(k, mix(CELL, { CarbonDioxide: used * 2 }), Infinity); } return e.mode!;
}
export function feedGen(w: World, a: Ent, t: Ent, held: Ent): boolean | null {
  const g = GENS[t.p]; if (!g || !held.def.mats || !held.def.stack) return null; if (!held.def.mats[g.fuel]) { w.tell(a.id, `It burns ${g.fuel.toLowerCase()} sheets.`); return false; }
  const n = Math.min(held.count ?? 1, Math.floor(30 - (t.charge ?? 0))); if (n <= 0) { w.tell(a.id, 'It is full.'); return false; } t.charge = (t.charge ?? 0) + n; held.count = (held.count ?? 1) - n; if (held.count <= 0) w.remove(held); else w.touch(held); a.body!.invVer++; w.sound('mag_in', t.x, t.y, 0.6, 7); w.tell(a.id, `You load ${n} sheets.`); return true;
}

/** Freezers that cool the room they are in. One standing on a pipe is somebody else's. */
const chillers = (w: World) => [...w.freezers].map((i) => w.get(i)!).filter((f) => f && !(w.under[at(w, f)] & PLAIN) && !w.map.areas[w.map.area[at(w, f)] - 1]?.tank);

// ---- controls ----------------------------------------------------------------------------------
export function enginePanel(w: World, e: Ent): object | null {
  if (isGen(e.p)) { const g = GENS[e.p]; return { kind: 'gen', on: !!e.on, fuel: Math.floor(e.charge ?? 0), max: 30, want: e.mode, lo: g.lo, hi: g.hi, what: g.fuel.toLowerCase(), wired: !!(w.under[at(w, e)] & 1), left: Math.round((e.charge ?? 0) / (g.burn * (e.mode! / g.best) ** g.eff)) }; }
  if (e.p === 'ComputerSolarControl') { const s = w.sun; return { kind: 'solar', power: e.powered !== false, sun: deg(s.a), set: deg(s.set), turn: Math.round((s.turn * 18000) / Math.PI) / 100, drift: Math.round((s.v * 18000) / Math.PI) / 100, out: Math.round(s.out), n0: fittings(w, /^SolarPanel/).length * S.watts }; }
  if (e.p !== 'ComputerCrystal') return null; const q = coreOf(w), c = q?.core, em = near(w, q), fr = chillers(w);
  return { kind: 'crystal', power: e.powered !== false, gone: !c, ...(c && { whole: whole(c), e: Math.round(c.e), c: Math.round(c.t - 273.15), mol: Math.round(c.n), air: c.air.map((f, i) => [GASES[i], Math.round(f * 1000) / 10]).filter((r) => (r[1] as number) >= 0.5), why: c.dmg > 1 ? CAUSE[blame(c)] : '', left: c.end ? Math.max(0, Math.round(c.end - w.seconds)) : 0, out: Math.round(collected(w)) }), beams: em.filter((m) => m.on).length, most: em.length, cool: fr.some((f) => f.on !== false), live: fr.filter((f) => f.on !== false && f.powered !== false).length, coolers: fr.length, want: Math.round((fr[0]?.mode ?? 120) - 273.15) };
}
export function engineRun(w: World, a: Ent, t: Ent, what: string, v: number): boolean | null {
  const no = (s: string) => { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, s, 'warn'); return false; }, ok = (s: string) => { w.log(a.id, `set the ${t.def.name}: ${s}`); w.touch(t); w.sound('click', t.x, t.y, 0.5, 5); return true; };
  if (isGen(t.p)) { const g = GENS[t.p]; if (what === 'on') { if (!t.on && (t.charge ?? 0) <= 0) return no(`It has no fuel. Put ${g.fuel.toLowerCase()} sheets in.`); if (!t.on && !w.rng.chance(0.8)) { w.tell(a.id, 'It coughs and dies. Pull it again.'); w.sound('ratchet', t.x, t.y, 0.7, 8); return true; } t.on = !t.on; w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.8, 12); return ok(t.on ? 'on' : 'off'); } if (what === 'want' && Number.isFinite(v)) { t.mode = clamp(Math.round(v / 5000) * 5000, g.lo, g.hi); return ok(`${t.mode} W`); } return false; }
  if (!/^Computer(Solar|Crystal)/.test(t.p)) return null; if (t.powered === false) return no('It has no power.'); if (!w.opens(a, t, [['Engineering']])) return no('Access denied.');
  if (t.p === 'ComputerSolarControl') { const s = w.sun, r = (d: number) => (d * Math.PI) / 180; if (what === 'set' && Number.isFinite(v)) { s.set = wrap(r(v)); return ok(`${deg(s.set)} degrees`); } if (what === 'turn' && Number.isFinite(v)) { s.turn = r(clamp(v, -1, 1)); return ok(`turning ${v} a second`); } if (what === 'sun') { s.set = s.a; return ok('at the sun'); } if (what === 'follow') { s.turn = s.v; return ok('to follow the sun'); } return false; }
  if (what === 'beams' && Number.isFinite(v)) { const l = near(w, coreOf(w)), n = clamp(Math.round(v), 0, l.length); l.forEach((m, i) => { m.on = i < n; w.touch(m); }); w.sound(n ? 'power_on' : 'power_off', t.x, t.y, 0.7, 10); return ok(`${n} emitters`); }
  if (what === 'cool') { const l = chillers(w), on = !l.some((f) => f.on !== false); for (const f of l) { f.on = on; w.touch(f); } return ok(on ? 'freezers on' : 'freezers off'); }
  if (what === 'want' && Number.isFinite(v)) { const k = clamp(v + 273.15, 73.15, 293.15); for (const f of chillers(w)) f.mode = k; return ok(`freezers at ${Math.round(k - 273.15)} °C`); } return false;
}
/** Collectors round it drink the light. */
export function collected(w: World): number { const q = coreOf(w); if (!q) return 0; let n = 0; for (const m of fittings(w, /^RadiationCollector/)) n += catchOf(w, m, q); return n; }
export function catchOf(w: World, m: Ent, q = coreOf(w)): number { if (!q || m.broken || m.on === false) return 0; const d = Math.hypot(m.x - q.x, m.y - q.y); if (d > 6 || !sees(w, m, q.x, q.y)) return 0; return q.core!.e * C.watts; }
/** The chamber starts full of nitrogen and nothing else, and its scrubbers keep it so. */
export const flood = (w: World, k: number) => w.gas.fill(k, { Nitrogen: total(w.gas.at(k).m) }); void N2;

// What too much pressure breaks. Plain windows give way when the air on one side leans on them hard enough, and gas
// tanks burst. Reinforced glass holds. Limits and damage are SS14's (deltapressure.yml, GasMaxPressureSystem). Joining two tanks with a valve is an
// old trick this follows by its physics alone: the two gases meet, and whatever they do to each other, they do.
import data from '../content/ours/pipes.json' with { type: 'json' };
import { explode } from './blast.ts';
import { hurtTile } from './combat.ts';
import type { Desk } from './consoles.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { ATM, mix, pour, pressureOf, react, total } from './gas.ts';
import type { Mix } from './gas.ts';

const S = data.strain, GLASS = S.glass as unknown as Record<string, [number, number, number]>;
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };

/** Twice a second. */
export function strainTick(w: World, dt: number) {
  const g = w.gas, W = w.w; let said = 0;
  for (let k = W; k < w.wall.length - W; k++) {
    if (w.wallKind[k] !== 2) continue; const lim = GLASS[w.wallId(k)!]; if (!lim) continue; const u = g.open[k - W] ? g.pressure(k - W) : 0, d = g.open[k + W] ? g.pressure(k + W) : 0, r = g.open[k + 1] ? g.pressure(k + 1) : 0, l = g.open[k - 1] ? g.pressure(k - 1) : 0;
    const over = Math.max(Math.max(u, d, l, r) - lim[0], Math.max(Math.abs(u - d), Math.abs(l - r)) - lim[1]); if (over <= 0) continue;
    const x = (k % W) + 0.5, y = Math.floor(k / W) + 0.5; if (!said++ && w.tick % 60 < 10) for (const i of w.bodies) { const q = w.get(i)!; if (Math.hypot(q.x - x, q.y - y) < 8) w.tell(i, 'The glass is creaking.', 'warn'); }
    hurtTile(w, k, { Structural: S.damage * (lim[2] ? Math.min(over, S.cap) * lim[2] : 1) }); if (!w.wall[k] || w.wallKind[k] !== 2) w.log(0, `a window burst from pressure at ${k % W},${Math.floor(k / W)}`);
  }
  for (const id of w.strained) { const e = w.get(id); if (!e?.air) { w.strained.delete(id); continue; } press(w, e, dt); }
}
/** One tank, or two joined, that may not hold. */
function press(w: World, e: Ent, dt: number) {
  const a = e.air!, was = a.t, t = Float64Array.of(was), o = w.where(e); react(a.m, 0, t, 0); a.t = t[0]; const kpa = pressureOf(a), top = S.over * ATM, left = (e.level ??= S.hold);
  if (kpa > top * (left + 1)) { const n = Math.sqrt(kpa * a.v), by = w.get(e.touchedBy ?? 0), k = w.at(Math.floor(o.x), Math.floor(o.y)); w.strained.delete(e.id); w.log(e.touchedBy ?? 0, `burst a ${e.def.name} at ${Math.floor(o.x)},${Math.floor(o.y)}`); if (w.gas.open[k]) w.gas.add(k, a, Infinity); for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) w.remove(q); } w.remove(e); explode(w, o.x, o.y, { type: 'Minibomb', total: n, slope: 1, max: 20, vacuum: true }, by); return; }
  if (kpa > top) { e.level = Math.max(0, left - dt); if (w.tick % 20 < 10) w.sound('metal_hit', o.x, o.y, 0.5, 8); return; } e.level = Math.min(S.hold, left + dt);
  if (kpa > S.safe * ATM && !e.def.pair) { const k = w.at(Math.floor(o.x), Math.floor(o.y)), out = mix(1); out.t = a.t; pour(a, out, total(a.m) * 0.1); if (w.gas.open[k]) w.gas.add(k, out, Infinity); if (w.tick % 20 < 10) w.sound('hiss', o.x, o.y, 0.6, 8); }
  if (e.def.pair) { if ((e.busyUntil ?? 0) < w.tick) part(w, e); } else if (kpa < S.safe * ATM && e.level >= S.hold && a.t === was) w.strained.delete(e.id);
}
/** It came to nothing: the gas settles back into the two tanks. */
function part(w: World, e: Ent) { const l = (e.items ?? []).map((i) => w.get(i)!).filter((q) => q?.air), v = l.reduce((n, q) => n + q.air!.v, 0), n = total(e.air!.m); for (const q of l) pour(e.air!, q.air!, (n * q.air!.v) / v); e.air = undefined; e.on = false; w.strained.delete(e.id); w.touch(e); }

// ---- two tanks and a valve ----------------------------------------------------------------------
const tanksOf = (w: World, e: Ent) => (e.items ?? []).map((i) => w.get(i)!).filter((q) => q?.air);
/** Opens it: from here on it is one tank. */
export function openPair(w: World, e: Ent, by?: Ent): boolean {
  if (e.on) return false; const l = tanksOf(w, e); if (l.length < 2) { if (by) w.tell(by.id, 'It wants a gas tank on each end.', 'warn'); return false; }
  const all: Mix = mix(l.reduce((n, q) => n + q.air!.v, 0)); all.t = l[0].air!.t; for (const q of l) pour(q.air!, all, Infinity); e.air = all; e.on = true; e.level = S.hold; e.busyUntil = w.ticks(S.settle); if (by) e.touchedBy = by.id; w.strained.add(e.id); const o = w.where(e); w.sound('hiss', o.x, o.y, 0.8, 9); w.touch(e); if (by) w.log(by.id, `opened a ${e.def.name}`); return true;
}
/** A tank tapped with the valve, or the valve with a tank. Null when it is neither. */
export function joinTank(w: World, a: Ent, x: Ent, y: Ent): boolean | null {
  const v = x.def.pair ? x : y.def.pair ? y : null, t = v === x ? y : x; if (!v || !t.def.tank) return null; if (v.on) return tell(w, a, 'The valve is open.', true); if (tanksOf(w, v).length >= 2) return tell(w, a, 'There is a tank on each end already.', true); if (w.owner(t).body && w.owner(t) !== a) return null;
  v.items ??= []; w.put(t, v, 'store'); a.body!.invVer++; a.body!.lookVer++; w.touch(v); w.sound('ratchet', a.x, a.y, 0.6, 7); w.log(a.id, `fixed a ${t.def.name} to a ${v.def.name}`); return true;
}
export function pairPanel(w: World, e: Ent): Desk | null {
  if (!e.def.pair) return null; const l = tanksOf(w, e), kpa = (m: Mix) => `${Math.round(pressureOf(m)).toLocaleString('en')} kPa, ${Math.round(m.t - 273.15)} °C`;
  return { kind: 'desk', title: e.def.name, note: e.on ? 'The valve is open.' : l.length < 2 ? 'Tap a gas tank with it to fix one to each end.' : 'Open, the two tanks are one. A signaller tied to it opens it from a distance.', rows: e.on ? [['Both', kpa(e.air!), pressureOf(e.air!) > S.over * ATM ? 1 : 0]] : l.map((q, i) => [`${i ? 'Right' : 'Left'}: ${q.def.name}`, kpa(q.air!), 0]), btns: e.on ? [] : [...(l.length > 1 ? [['open', 0, '', 'Open now'], ['open', 5, '', 'In 5 s'], ['open', 15, '', 'In 15 s']] as [string, number, string, string][] : []), ...l.map((q, i) => ['off', i, '', `Take off the ${i ? 'right' : 'left'} one`] as [string, number, string, string])] };
}
export function pairRun(w: World, a: Ent, e: Ent, what: string, v: number): boolean | null {
  if (!e.def.pair) return null; if (e.holder !== a.id) return false; if (what === 'open') { if (tanksOf(w, e).length < 2 || e.on) return false; if (v > 0 && v <= 60) { e.touchedBy = a.id; e.fuse = { at: w.ticks(v), by: a.id, next: w.tick, beep: 20 }; w.fuses.add(e.id); w.touch(e); w.log(a.id, `set a ${e.def.name} for ${Math.round(v)} s`); return true; } return openPair(w, e, a); }
  if (what === 'off') { const q = tanksOf(w, e)[v | 0]; if (!q || e.on || e.fuse) return false; const h = a.body!.hands.indexOf(0); if (h >= 0) w.put(q, a, HANDS[h]); else w.toFloor(q, a.x, a.y); a.body!.invVer++; w.touch(e); w.sound('ratchet', a.x, a.y, 0.5, 6); return true; } return false;
}

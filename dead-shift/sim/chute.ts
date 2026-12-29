// The pneumatic tubes. A disposal unit takes rubbish, or a person who climbs in or is stuffed in, and blows it along a
// tube to the outlet by the recycler. Mailing units send parcels to one another. A tube is as good as the floor it runs
// under: where that has gone, whatever is in it comes out.
import data from '../content/ours/chutes.json' with { type: 'json' };
import { delivered } from './board.ts';
import type { Desk } from './consoles.ts';
import { IS_DEAD, begin, hurtBody } from './life.ts';
import { letGo } from './systems.ts';
import type { Ent, Eid, World } from './world.ts';

const UNIT = /^(DisposalUnit|MailingUnit)$/, CAR = 'TubeCar', OUT = 'DisposalOutlet';
/** When a unit goes off by itself, when it has its breath back, and where its mail is for. */
export interface Chute { at?: number; ready?: number; to?: Eid }
/** The way a load is going, as squares, and how far along it is. */
export interface Ride { path: number[]; i: number; to: Eid; by?: Eid }
export const isUnit = (e: Ent | undefined) => !!e && UNIT.test(e.p);
export const isCar = (e: Ent | undefined) => e?.p === CAR;
const mail = (e: Ent) => e.p === 'MailingUnit', set = (e: Ent): Chute => (e.chute ??= {});
export const ridersOf = (w: World, l: Ent) => [...w.bodies, ...w.beasts].map((i) => w.get(i)!).filter((e) => e.body!.inside === l.id);
const outlets = (w: World, p: string) => [...w.ents.values()].filter((e) => e.p === p), room = (w: World, e: Ent) => w.areaAt(e.x, e.y)?.name ?? 'Outside';
const goal = (w: World, e: Ent) => { if (mail(e)) { const l = outlets(w, 'MailingUnit').filter((q) => q !== e); return l.find((q) => q.id === e.chute?.to) ?? l[0]; } return outlets(w, OUT).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0]; };

/** The tube, laid under the station as it was built, floors before walls. Nothing when the two were never joined. */
export function tubeTo(w: World, a: Ent, b: Ent): number[] {
  const W = w.w, from = w.at(Math.floor(a.x), Math.floor(a.y)), to = w.at(Math.floor(b.x), Math.floor(b.y)), cost = new Map([[from, 0]]), prev = new Map<number, number>(), open: number[][] = [[from]];
  for (let d = 0; d < open.length; d++) for (const k of open[d] ?? []) { if (cost.get(k) !== d) continue; if (k === to) { const l = [k]; while (l[0] !== from) l.unshift(prev.get(l[0])!); return l; }
    for (const n of [k - W, k + W, k + 1, k - 1]) { if (n < 0 || n >= w.map.floor.length || Math.abs((n % W) - (k % W)) > 1 || (!w.map.floor[n] && !w.map.wall[n])) continue; const c = d + (w.map.wall[n] ? 3 : 1); if (c < (cost.get(n) ?? 1e9)) { cost.set(n, c); prev.set(n, k); (open[c] ??= []).push(n); } } }
  return [];
}
const say = (w: World, a: Ent, s: string) => { w.tell(a.id, s, 'warn'); return false; };
const full = (w: World, e: Ent) => (e.items?.length ?? 0) + ridersOf(w, e).length * 5 >= data.most;
const arm = (w: World, e: Ent) => { const c = set(e); c.at ??= w.ticks(data.wait); w.bins.add(e.id); w.touch(e); };
export function stuff(w: World, t: Ent, e: Ent) { const b = e.body!; if (b.pulling) letGo(w, e); if (e.pulledBy) { const p = w.get(e.pulledBy); if (p) letGo(w, p); } b.seat = 0; bag(t); b.inside = t.id; b.resistAt = 0; b.trail = []; w.moveTo(e, t.x, t.y); w.sound('locker_close', t.x, t.y, 0.6); }
export function chuteTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (!isUnit(t)) return null; const b = a.body!; if (b.inside === t.id) { b.ui = t.id; return true; } const q = b.pulling ? w.get(b.pulling) : undefined;
  if (q && (q.body || q.def.item)) { if (full(w, t)) return say(w, a, 'It is full.'); if (!q.body) { letGo(w, a); w.put(q, bag(t), 'store'); arm(w, t); return true; } if (mail(t)) return say(w, a, 'It is too narrow for anybody.'); if (q.body.chassis || q.body.beast === 'dragon') return say(w, a, 'That will not fit.');
    return begin(w, a, `Pushing ${w.nameOf(q)} in`, data.stuff, () => { if (q.body!.inside || full(w, t) || Math.hypot(q.x - t.x, q.y - t.y) > data.reach) return; stuff(w, t, q); set(t).at = undefined; arm(w, t); w.log(a.id, `pushed ${q.body!.name} into a disposal unit`); w.tell(q.id, 'It is dark, it smells, and there is a hum building up below you.', 'warn'); }, q.id); }
  if (!held) { b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; } if (held.fixed) return say(w, a, 'It will not come off.'); if (full(w, t)) return say(w, a, 'It is full.');
  const go = held.p === 'TrashBag' && held.items?.length ? held.items.map((i) => w.get(i)!) : [held]; for (const e of go) w.put(e, bag(t), 'store'); b.invVer++; b.lookVer++; arm(w, t); w.sound('rustle', t.x, t.y, 0.5, 6); w.log(a.id, `put ${go.length} thing${go.length > 1 ? 's' : ''} in the ${t.def.name}`); return true;
}
const bag = (t: Ent) => { t.items ??= []; return t; };
export function chutePanel(w: World, e: Ent, a?: Ent): Desk | null {
  if (!isUnit(e)) return null; const c = e.chute, me = !!a && a.body!.inside === e.id, who = ridersOf(w, e), n = e.items?.length ?? 0, to = goal(w, e), load = [...who.map((q) => w.nameOf(q)), ...(n ? [`${n} thing${n > 1 ? 's' : ''}`] : [])].join(', '), rest = Math.ceil(((c?.ready ?? 0) - w.tick) / 20);
  const others = mail(e) ? outlets(w, 'MailingUnit').filter((q) => q !== e) : []; return { kind: 'desk', note: mail(e) ? 'Put in what you want to send, choose where, and flush.' : 'Put rubbish in with something in your hand. Drag somebody here and tap it to push them in.',
    rows: [['Inside', load || 'Nothing', 0], ['Goes to', to ? room(w, to) : 'Nowhere', to ? 0 : 1], ['Pressure', e.powered === false ? 'No power' : rest > 0 ? `Building, ${rest} s` : 'Ready', e.powered === false ? 1 : 0]],
    btns: [['flush', 0, '', 'Flush', 1], ...(me ? [['out', 0, '', 'Climb out', 0]] : mail(e) ? [] : [['in', 0, '', 'Climb in', 0]]) as [string, number, string, string, number][], ...(load && !me ? [['empty', 0, '', 'Empty it out', 0] as [string, number, string, string, number]] : []), ...others.map((q) => ['to', q.id, '', room(w, q), q === to ? 1 : 0] as [string, number, string, string, number])] };
}
export function chuteRun(w: World, a: Ent, e: Ent, what: string, v: number): boolean | null {
  if (!isUnit(e)) return null; const b = a.body!; if (what === 'to') { const q = w.get(v); if (!q || q.p !== 'MailingUnit' || q === e) return false; set(e).to = q.id; w.touch(e); return true; }
  if (what === 'out') return climbOut(w, a); if (what === 'empty') { empty(w, e); return true; }
  if (what === 'in') { if (mail(e) || b.inside || b.cuffs || b.chassis) return false; if (full(w, e)) return say(w, a, 'It is full.'); return begin(w, a, 'Climbing in', data.climb, () => { if (b.inside) return; stuff(w, e, a); b.ui = e.id; w.log(a.id, 'climbed into a disposal unit'); }, e.id); }
  return what === 'flush' ? flush(w, e, a) : false;
}
function empty(w: World, e: Ent) { for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) w.toFloor(q, ...w.clear(e.x + w.rng.range(-0.3, 0.3), e.y + 0.8, e.x, e.y)); } for (const q of ridersOf(w, e)) free(w, q, e); set(e).at = undefined; w.sound('locker_open', e.x, e.y, 0.6); w.touch(e); }
function free(w: World, a: Ent, e: Ent) { a.body!.inside = 0; a.body!.resistAt = 0; if (a.body!.ui === e.id) a.body!.ui = 0; w.moveTo(a, ...w.clear(e.x, e.y + 0.9, e.x, e.y)); a.body!.lookVer++; }
/** Pushing against the lid. In a tube there is nothing to push against. Null when they are in neither. */
export function climbOut(w: World, a: Ent): boolean | null { const l = w.get(a.body!.inside); if (isCar(l)) return false; if (!isUnit(l)) return null; free(w, a, l!); w.sound('locker_open', l!.x, l!.y, 0.6); if (!l!.items?.length && !ridersOf(w, l!).length) set(l!).at = undefined; return true; }
export function flush(w: World, e: Ent, by?: Ent): boolean {
  const c = set(e), to = goal(w, e); if (e.powered === false) return by ? say(w, by, 'It has no power.') : false; if ((c.ready ?? 0) > w.tick) return by ? say(w, by, 'It is still building up pressure.') : false;
  c.ready = w.ticks(data.again); c.at = undefined; w.sound('flush', e.x, e.y, 0.8, 10); w.touch(e); const who = ridersOf(w, e), items = e.items ?? []; if (!who.length && !items.length) return true; const path = to ? tubeTo(w, e, to) : []; if (path.length < 2) { if (!mail(e)) for (const i of [...items]) { const q = w.get(i); if (q?.def.tags?.includes('Trash')) w.remove(q); } if (!e.items?.length && !who.length) return true; /* a small station burns its rubbish on the spot */ empty(w, e); return by ? say(w, by, 'It coughs everything back out. There is no tube.') : false; }
  const car = w.create(CAR, e.x, e.y); bag(car); for (const i of [...items]) { const q = w.get(i); if (q) w.put(q, car, 'store'); } for (const q of who) { q.body!.inside = car.id; if (q.body!.ui === e.id) q.body!.ui = 0; w.tell(q.id, 'The floor drops away and the tube takes you.'); } car.ride = { path, i: 0, to: to!.id, by: by?.id }; w.tubes.add(car.id); if (by) w.log(by.id, `flushed the ${e.def.name}${who.length ? ` with ${who.map((q) => q.body!.name).join(' and ')} in it` : ''}`); return true;
}
function spill(w: World, car: Ent, x: number, y: number, dx: number, dy: number, bin: boolean) {
  const by = w.get(car.ride?.by ?? 0);
  for (const i of [...(car.items ?? [])]) { const q = w.get(i); if (!q) continue; if (bin && q.def.tags?.includes('Trash')) { w.remove(q); continue; } w.toFloor(q, x, y); if (by?.body) delivered(w, by, q); const s = w.rng.range(2, 6); q.fly = { vx: dx * s + w.rng.range(-1, 1), vy: dy * s + w.rng.range(-1, 1), left: 8 }; w.moving.add(q.id); }
  for (const q of ridersOf(w, car)) { q.body!.inside = 0; w.moveTo(q, x, y); q.body!.lookVer++; if (q.body!.life.state !== IS_DEAD) { hurtBody(w, q, { Blunt: data.land }, { armour: false }); w.fall(q, data.stun); w.tell(q.id, `The tube spits you out in ${w.areaAt(x, y)?.name ?? 'the open'}.`); } }
  w.tubes.delete(car.id); w.remove(car); w.sound('locker_open', x, y, 0.8, 9); w.sound('smash', x, y, 0.4, 7);
}
export function chuteTick(w: World) {
  for (const id of w.bins) { const e = w.get(id), at = e?.chute?.at; if (!e || at == null) { w.bins.delete(id); continue; } if (w.tick >= at) { if (e.items?.length || ridersOf(w, e).length) { if (!flush(w, e)) e.chute!.at = w.ticks(data.wait); } else e.chute!.at = undefined; } }
  for (const id of w.tubes) {
    const e = w.get(id), r = e?.ride; if (!e || !r) { w.tubes.delete(id); continue; } const was = Math.floor(r.i); r.i = Math.min(r.path.length - 1, r.i + data.speed / 20); const at = Math.floor(r.i), k = r.path[at], x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5, f = r.i - at, n = r.path[Math.min(at + 1, r.path.length - 1)]; w.moveTo(e, x + ((n % w.w) + 0.5 - x) * f, y + (Math.floor(n / w.w) + 0.5 - y) * f);
    for (const q of ridersOf(w, e)) w.moveTo(q, e.x, e.y); if (at !== was && at % 6 === 0) w.sound('locker_bang', x, y, data.clang, 8);
    if (!w.floor[k] && !w.wall[k]) { const p = r.path[Math.max(0, at - 1)]; spill(w, e, x, y, Math.sign((k % w.w) - (p % w.w)), Math.sign(Math.floor(k / w.w) - Math.floor(p / w.w)), false); continue; }
    if (r.i >= r.path.length - 1) { const to = w.get(r.to), up = !!w.wallAt(Math.floor(x), Math.floor(y) + 1), [ox, oy] = to ? w.clear(to.x, to.y + (up ? -0.9 : 0.9), to.x, to.y) : [x, y]; if (to?.p === 'MailingUnit') w.sound('ding', ox, oy, 0.8, 10); spill(w, e, ox, oy, 0, up ? -1 : 1, to?.p === OUT); }
  }
}

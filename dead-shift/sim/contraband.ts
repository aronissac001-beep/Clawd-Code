// The odd things the shop and the cargo desk sell, and what each does: grenades that scatter, spray,
// blind, foam or pull; a potato nobody can put down; signs that go off; a cane with a blade in it; boxes
// and projections to hide in; clothes that look like other clothes; turrets, fultons and jetpacks.
import { trapTick } from './handy.ts';
import D from '../content/ours/contraband.json' with { type: 'json' };
import { explode, goOff, prime, pulse } from './blast.ts';
import { cloud } from './chem.ts';
import { JOBS, PROTOS, UNUSED, UPLINK } from './content.ts';
import type { Listing } from './content.ts';
import { T20, mix, total } from './gas.ts';
import { clearLine } from './actions.ts';
import { spawnBeast } from './beasts.ts';
import { volume } from './food.ts';
import { begin, heal, hurtBody, IS_DEAD, setAlight } from './life.ts';
import { slide } from './move.ts';
import type { MoveInput } from './move.ts';
import { blind } from './revolt.ts';
import { CHASSIS, isBorg, restock } from './silicon.ts';
import { knockDown, letGo, openLocker, scatter, tryDoor } from './systems.ts';
import { under } from './underhand.ts';
import { HANDS, SLOTS } from './world.ts';
import type { Eid, Ent, Shot, World } from './world.ts';

const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };
const dirty = (a: Ent) => { a.body!.invVer++; a.body!.lookVer++; };
const comp = (e: Ent, c: string) => !!e.def.comps?.includes(c);
const UNSOLD = new RegExp(D.unsold);
/** Whether the shop may offer this at all: nothing that does nothing is ever sold. */
export const sold = (i: Listing) => !!PROTOS[i.item] && !UNSOLD.test(i.item) && !UNUSED.test(i.item);

// ---- going off ---------------------------------------------------------------------------------
/** Whether using it in the hand sets it off. */
export const primes = (e: Ent) => !!e.def.fuse && !e.def.mine && !e.def.fuse.stick && e.p !== 'MobGrenadePenguin' && (!e.def.panel || !!e.def.item);
/** What a grenade does besides the blast it may have. */
export function burst(w: World, e: Ent, x: number, y: number, by: Eid) {
  const d = e.def, who = w.get(by);
  if (d.scatters) { const { id, n, after } = d.scatters; for (let i = 0; i < n; i++) { const q = w.create(id, x, y), a = w.rng.range(0, 6.283), sp = w.rng.range(2, 7); q.fly = { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, left: 6 + w.rng.int(8) }; w.moving.add(q.id); if (q.def.fuse || q.def.bomb) prime(w, q, who ?? q, after + (n > 1 ? i * 0.06 : 0)); } w.sound('explosion_small', x, y, 0.6, 14); }
  if (d.shrapnel) spray(w, x, y, d.shrapnel.id, d.shrapnel.n, by);
  if (comp(e, 'FlashOnTrigger')) bang(w, x, y, D.bang.range);
  if (e.p === 'AirGrenade') { const f = w.create('AirLeak', x, y); f.still = true; f.level = D.air.steps; w.fields.add(f.id); w.sound('hiss', x, y, 1, 14); }
  if (e.p === 'CleanerGrenade') cloud(w, x, y, 'Foam', { SpaceCleaner: D.foam.cleaner }, D.foam.wet * 2.5, D.foam.sec);
  if (e.p === 'MetalFoamGrenade') metal(w, x, y);
  if (e.p === 'SingularityGrenade') { const f = w.create('GravityWell', Math.floor(x) + 0.5, Math.floor(y) + 0.5); f.still = true; f.level = w.ticks(D.well.sec); f.touchedBy = by; w.fields.add(f.id); w.sound('hum', x, y, 1, 18); }
}
/** Pellets in every direction. Whoever threw it is no safer than anybody else. */
export function spray(w: World, x: number, y: number, id: string, n: number, by: Eid) {
  const b = PROTOS[id]?.bullet ?? { damage: D.less as Record<string, number>, stamina: 12 }, turn = w.rng.range(0, 6.283); w.sound('shotgun', x, y, 1, 18);
  for (let i = 0; i < n; i++) { const a = turn + (i / n) * 6.283; w.happenings.push({ k: 'shot', x, y, a, d: 0, kind: b.stamina ? 2 : 1 }); w.shots.push({ x: x + Math.cos(a) * 0.1, y: y + Math.sin(a) * 0.1, vx: Math.cos(a) * 18, vy: Math.sin(a) * 18, left: 14, by: 0, own: by, lag: 0, at: 0, damage: b.damage, stamina: b.stamina ?? 0, ...(b.fire && { fire: b.fire }) }); }
}
/** White light and a noise. */
export function bang(w: World, x: number, y: number, range: number) {
  w.happenings.push({ k: 'glare', x, y }); w.sound('flash', x, y, 1, 20); w.sound('explosion_small', x, y, 0.7, 20);
  for (const id of w.bodies) { const t = w.get(id)!; if (t.body!.inside || Math.hypot(t.x - x, t.y - y) > range || !clearLine(w, x, y, t.x, t.y)) continue; if (blind(w, t, D.bang.sec, 0)) t.body!.slowUntil = w.ticks(D.bang.sec); }
}
/** Foam that sets hard: floors where there were none, and something airtight to lean on. */
function metal(w: World, x: number, y: number) {
  const first = w.at(Math.floor(x), Math.floor(y)), seen = new Set([first]), open = [first]; let n = 0; w.sound('spray', x, y, 1, 14);
  while (open.length && n < D.foam.tiles) { const k = open.shift()!, tx = k % w.w, ty = Math.floor(k / w.w); n++; if (!w.floor[k]) w.setTile(k, { floor: 'Plating' }); if (![...w.on(tx, ty)].some((i) => { const q = w.get(i)!; return q.body || q.door || q.p === 'MetalFoam'; }) && !w.blocked(tx, ty)) { const f = w.create('MetalFoam', tx + 0.5, ty + 0.5); f.still = true; w.refreshSolid(f); }
    for (const d of [1, -1, w.w, -w.w]) { const q = k + d, qx = q % w.w, qy = Math.floor(q / w.w); if (!seen.has(q) && w.inside(qx, qy) && qx > 1 && qy > 1 && qx < w.w - 2 && qy < w.h - 2 && !w.wallAt(qx, qy)) { seen.add(q); open.push(q); } } }
}
/** Every tick: what is pulling, leaking, waiting to be stepped on or looking for somebody to shoot. */
export function fieldTick(w: World) {
  for (const id of w.fields) {
    const e = w.get(id); if (!e) { w.fields.delete(id); continue; }
    if (e.p === 'GravityWell') {
      if (w.tick >= e.level!) { w.fields.delete(id); w.remove(e); continue; } if (w.tick % 40 === 0) w.sound('hum', e.x, e.y, 0.8, 14);
      for (const t of [...w.near(e.x, e.y, D.well.range)]) { const dx = e.x - t.x, dy = e.y - t.y, d = Math.hypot(dx, dy); if (t === e || d > D.well.range || d < 0.25 || t.holder || t.still || t.fixed || (!t.body && !t.def.item) || t.body?.inside || t.body?.eye || t.body?.seat) continue; const f = Math.min(d, D.well.pull * (1.3 - d / D.well.range)), m = { x: t.x, y: t.y }; slide(m, (dx / d) * f, (dy / d) * f, w.blocked); w.moveTo(t, m.x, m.y); }
    } else if (e.p === 'AirLeak') {
      if (w.tick % 10) continue; const k = w.at(Math.floor(e.x), Math.floor(e.y)); if (w.gas.open[k]) { const n = 1 / D.air.steps; w.gas.add(k, mix(1000, { Oxygen: D.air.Oxygen * n, Nitrogen: D.air.Nitrogen * n }, T20), Infinity); } if (--e.level! <= 0) { w.fields.delete(id); w.remove(e); }
    } else if (e.def.mine) {
      if (!e.on || e.holder) { if (e.holder) { e.on = false; w.fields.delete(id); } continue; } if (w.tick < (e.busyUntil ?? 0)) continue;
      for (const set of [w.bodies, w.beasts]) for (const i of set) { const t = w.get(i)!; if (!e.fly && !t.body!.inside && !t.body!.eye && w.fields.has(id) && Math.abs(t.x - e.x) < 0.35 && Math.abs(t.y + 0.2 - e.y) < 0.4) { w.fields.delete(id); w.sound('beep', e.x, e.y, 1, 10); goOff(w, e, e.touchedBy ?? 0); } }
    } else if (/^WeaponTurret/.test(e.p)) turret(w, e);
    else if (e.p === 'HotPotato') { const o = w.owner(e); if (o.body && w.tick % 10 === 0) hurtBody(w, o, { Heat: D.potato.heat / 2 }, { armour: false, quiet: true }); }
    else if (e.p === 'Mousetrap') trapTick(w, e);
    else w.fields.delete(id);
  }
}
/** SS14's disposable turret: fifty pistol rounds, two a second, at anybody not carrying the right key. */
function turret(w: World, e: Ent) {
  if (w.tick % D.turret.every || (e.rounds ?? 0) <= 0 || e.dead && e.dead > w.tick) return; let best: Ent | undefined, bd = D.turret.range;
  for (const set of [w.bodies, w.beasts]) for (const i of set) { const t = w.get(i)!, d = Math.hypot(t.x - e.x, t.y - e.y); if (d >= bd || t.body!.inside || t.body!.cloak || t.body!.eye || t.body!.life.state || t.id === e.touchedBy || friendly(w, t) || !clearLine(w, e.x, e.y, t.x, t.y)) continue; bd = d; best = t; }
  if (!best) return; e.rounds!--; const a = Math.atan2(best.y - e.y, best.x - e.x) + w.rng.range(-0.05, 0.05), b = PROTOS[PROTOS[e.def.ammo!.proto!]?.round ?? '']?.bullet; if (!b) return;
  w.sound('gunshot', e.x, e.y, 0.9, 18); w.happenings.push({ k: 'shot', x: e.x, y: e.y, a, d: 0, kind: 1 }); w.shots.push({ x: e.x + Math.cos(a) * Math.min(0.5, bd / 2), y: e.y + Math.sin(a) * Math.min(0.5, bd / 2), vx: Math.cos(a) * 25, vy: Math.sin(a) * 25, left: 20, by: e.id, own: e.touchedBy ?? 0, lag: 0, at: 0, damage: b.damage, stamina: b.stamina ?? 0 });
}
const friendly = (w: World, t: Ent) => { const r = w.round; return r?.teams.get(t.id)?.k === 'raider' || (r?.roles.has(t.id) && !r.roles.get(t.id)!.k) || w.idsOf(t).some((c) => c.access?.includes('SyndicateAgent')) || (!!t.body!.wits?.boss && !!r?.roles.has(t.body!.wits.boss)); };
/** A shot has met something. */
export function lands(w: World, s: Shot, t?: Ent) {
  const by = s.own ?? s.by; if (t?.body && s.fire && !t.body.chassis) setAlight(w, t, s.fire); const x = s.x - s.vx * 0.004, y = s.y - s.vy * 0.004;
  if (s.boom) explode(w, x, y, s.boom, w.get(by)); const r = s.shell ? (D.round as unknown as Record<string, { flash?: number; emp?: number[]; spray?: [string, number] }>)[s.shell] : undefined; if (!r) return;
  if (r.flash) bang(w, x, y, r.flash); if (r.emp) pulse(w, x, y, r.emp[0], r.emp[1], r.emp[2], by); if (r.spray) spray(w, x, y, r.spray[0], r.spray[1], by);
}
/** A dart with something in it. */
export function pricked(w: World, e: Ent, t: Ent) { const l = t.body!.life; if (e.p !== 'HypoDart' || !e.soln || t.body!.chassis) return; for (const k in e.soln) { l.chem[k] = (l.chem[k] ?? 0) + e.soln[k]; delete e.soln[k]; } }
/** The potato will not be put down, only passed on. */
export const clings = (e: Ent | undefined) => !!e?.def.sticks && !!e.fuse;
export function passOn(w: World, a: Ent, t: Ent, it: Ent): boolean {
  const b = t.body!, h = b.hands.indexOf(0); if (b.chassis || b.beast) return tell(w, a, 'It has no hands.', true); if (h < 0) { const drop = w.get(b.hands[b.active]); if (drop && !clings(drop) && !drop.fixed) w.toFloor(drop, ...scatter(w, t.x, t.y)); } const free = b.hands.indexOf(0); if (free < 0) return tell(w, a, 'Their hands are full.', true);
  w.put(it, t, HANDS[free]); dirty(a); dirty(t); w.sound('sear', t.x, t.y, 0.6, 7); w.tell(t.id, `${w.nameOf(a)} hands you a potato. It is ticking, and it will not come off!`, 'warn'); w.log(a.id, `passed the potato to ${b.name}`); return true;
}

// ---- in the hand -------------------------------------------------------------------------------
/** Used in the hand. Null when it is nothing of ours. */
export function oddUse(w: World, a: Ent, t: Ent): boolean | null {
  const b = a.body!, other = b.hands[0] === t.id ? 1 : 0;
  if (primes(t)) { if (t.fuse) return clings(t) ? tell(w, a, 'Give it to somebody. Quickly.', true) : false; if (prime(w, t, a)) { tell(w, a, `${t.def.fuse!.sec} seconds. ${t.def.sticks ? 'Hand it to somebody!' : 'Throw it!'}`, true); if (t.def.sticks) w.fields.add(t.id); } return true; }
  if (t.def.mine) { return begin(w, a, 'Setting it up', 1.5, () => { if (t.holder !== a.id) return; w.toFloor(t, a.x + [0, 0, 0.8, -0.8][a.dir & 3], a.y + [0.8, -0.8, 0, 0][a.dir & 3]); t.on = true; t.busyUntil = w.ticks(t.def.fuse!.sec); t.touchedBy = a.id; w.fields.add(t.id); w.log(a.id, `set a ${t.def.name} that goes off`); tell(w, a, `Armed in ${t.def.fuse!.sec} seconds. Do not step on it.`, true); }); }
  if (t.def.sheath) { if (t.level) return tell(w, a, 'The blade is out. Tap the cane with it to put it back.'); if (b.hands[other]) return tell(w, a, 'You need the other hand free.', true); t.level = 1; w.put(w.create(t.def.sheath, a.x, a.y), a, HANDS[other]); b.active = other as 0 | 1; dirty(a); w.sound('blade_on', a.x, a.y, 0.5, 6); return true; }
  if (t.p === 'CameraBug') { b.ui = t.id; w.sound('click', a.x, a.y, 0.3, 3); return true; }
  if (t.p === 'ChameleonProjector') return b.inside ? emerge(w, a) : tell(w, a, 'Tap a thing to look like it.');
  if (/^ReinforcementRadio/.test(t.p) || /^Holo(parasite|Clown)Injector$/.test(t.p)) return null;
  if (t.def.hatch) { if (t.p === 'DehydratedSpaceCarp' && !t.touchedBy) { t.touchedBy = a.id; w.sound('bite', a.x, a.y, 0.4, 5); return tell(w, a, 'It looks at you. You have an understanding. Now it needs water.'); } return null; }
  if (dressable(t)) { b.ui = t.id; w.sound('rustle', a.x, a.y, 0.3, 4); return true; }
  if (t.def.restock) return tell(w, a, 'Tap an empty vending machine of the right make with it.');
  if (/^Fulton1?$/.test(t.p)) return tell(w, a, 'Tap a crate, an item or somebody out cold with it. They go to your fulton beacon.');
  if (t.p === 'FultonBeacon') { w.toFloor(t, a.x, a.y); t.still = true; w.sound('machine_start', a.x, a.y, 0.4, 6); return tell(w, a, 'The beacon is down. Fultons will bring things here.'); }
  return null;
}
/** Used on something. Null when it is nothing of ours. */
export function oddOn(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  const b = a.body!; if (it === t) return null;
  if (clings(it)) return t.body && t !== a ? passOn(w, a, t, it) : tell(w, a, 'It will not come off your hand.', true);
  if (it.p === 'CaneBlade' && t.def.sheath && t.level) { t.level = 0; w.remove(it); dirty(a); w.sound('blade_off', a.x, a.y, 0.5, 6); return true; }
  if (it.p === 'ChameleonProjector') return project(w, a, it, t);
  if (it.def.restock) { const m = t.def.vending; if (!m || !t.stock) return null; if (!it.def.restock.includes(m.pack ?? '')) return tell(w, a, 'That box is for another make of machine.', true); return begin(w, a, `Restocking the ${t.def.name}`, 6, () => { if (it.holder !== a.id) return; for (const k in m.stock) t.stock![k] = Math.max(t.stock![k] ?? 0, m.stock[k]); w.remove(it); dirty(a); w.touch(t); w.sound('machine_done', t.x, t.y, 0.7, 9); w.log(a.id, `restocked a ${t.def.name}`); w.round?.count('restocks', a.id); }, t.id, 'vend'); }
  if (it.p === 'WeaponPistolCHIMPUpgradeKit' && /^WeaponPistolCHIMP/.test(t.p)) { if (t.level) return tell(w, a, 'It has one already.', true); t.level = 1; t.label = 'upgraded'; w.remove(it); dirty(a); w.sound('mag_in', a.x, a.y, 0.6, 6); return tell(w, a, 'Its particles hurt now, and anomalies feel them more.'); }
  if (/^Fulton1?$/.test(it.p)) return lift(w, a, it, t);
  const cube = t.def.hatch ? t : it.def.hatch ? it : null, wet = cube === t ? it : t;
  if (cube && (/^Sink|WaterTank|WaterCooler/.test(wet.p) || (wet.soln && !wet.def.hatch && (wet.soln.Water ?? 0) >= 1 && !wet.body))) { if (wet.soln?.Water && !/^Sink|Tank|Cooler/.test(wet.p)) wet.soln.Water = Math.max(0, wet.soln.Water - 5); return hatch(w, cube, a); }
  if (it.p === 'HypoDart' && t.soln && !t.body && !it.def.hatch) { const room = 10 - volume(it.soln), all = volume(t.soln); if (room < 0.5 || all < 0.5) return tell(w, a, room < 0.5 ? 'The dart is full.' : 'It is empty.', true); const f = Math.min(1, room / all); it.soln ??= {}; for (const k in t.soln) { it.soln[k] = (it.soln[k] ?? 0) + t.soln[k] * f; t.soln[k] *= 1 - f; } w.touch(t); dirty(a); w.sound('drink', a.x, a.y, 0.3, 4); return tell(w, a, 'The dart draws it up. Throw it at somebody.'); }
  void b; return null;
}
/** Something dry gets wet. */
export function hatch(w: World, t: Ent, by?: Ent): boolean {
  const o = w.where(t), l = t.def.hatch!, own = t.touchedBy; if (o !== t && w.owner(t).body) { const a = w.owner(t); dirty(a); } const { x, y } = o, id = t.p; w.remove(t); w.sound('slosh', x, y, 0.8, 9);
  const of = id === 'SyndicateSponge' ? [w.rng.pick(l)] : l;
  for (const k of of) { const e = spawnBeast(w, k, ...scatter(w, x, y, 0.5), own ? { boss: own } : {}); if (own) e.body!.wits!.pal = true; w.happenings.push({ k: 'emote', who: e.id, name: e.body!.name, text: D.say.hatch, x, y }); } if (by) w.log(by.id, `added water to a ${PROTOS[id].name}`); return true;
}
function lift(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  const home = [...w.ents.values()].filter((q) => q.p === 'FultonBeacon' && !q.holder); if (!home.length) return tell(w, a, 'It needs a fulton beacon on a floor somewhere.', true); if (t.fixed || t.nuke || t.still || t.body?.eye || (t.body ? !t.body.life.state && !t.body.beast : !t.def.item && !(t.locker && /Crate/.test(t.p)) && !/Canister/.test(t.p)) || t.holder) return tell(w, a, t.body ? 'Not while they are up and about.' : 'It is too firmly part of the place.', true);
  return begin(w, a, 'Hooking it up', D.fulton.sec, () => { if (it.holder !== a.id || t.holder) return; if ((it.count ?? 1) > 1) it.count!--; else w.remove(it); dirty(a); w.flights.set(t.id, w.ticks(D.fulton.wait)); w.sound('hiss', t.x, t.y, 0.8, 10); w.log(a.id, `sent a ${t.body?.name ?? t.def.name} off by fulton`); }, t.id);
}

// ---- hiding ------------------------------------------------------------------------------------
/** Whether this is something a person walks about inside of. */
export const shellOf = (e: Ent | undefined) => (e?.p === 'StealthBox' ? 'box' : e?.p === 'Decoy' ? 'decoy' : '');
/** A box nobody has looked into, that has not moved for a moment, is not there. */
export const vanished = (w: World, e: Ent) => e.p === 'StealthBox' && !e.locker!.open && (e.busyUntil ?? 0) > 0 && w.tick - e.busyUntil! > D.box.still * 20 || under(w, e);
/** Walks along inside it. */
export function drive(w: World, a: Ent, l: Ent, i: MoveInput, step: (i: MoveInput, f: number) => [number, number]) {
  const [vx, vy] = step(i, l.p === 'StealthBox' ? 0.8 : 1), m = { x: l.x, y: l.y }; if (!vx && !vy) return; if (slide(m, vx, vy, w.blocked)) { const d = w.doorAt(Math.floor(l.x + Math.sign(i.dx)), Math.floor(l.y)) ?? w.doorAt(Math.floor(l.x), Math.floor(l.y + Math.sign(i.dy))); if (d) tryDoor(w, d, a); }
  w.moveTo(l, m.x, m.y); w.moveTo(a, m.x, m.y); l.busyUntil = w.tick; w.touch(l);
}
/** Takes on the look of a thing. */
function project(w: World, a: Ent, it: Ent, t: Ent): boolean {
  const b = a.body!; if (b.inside) return emerge(w, a); if (t.body || t.door || t.p === 'Decoy' || !(t.def.item || t.locker || t.def.seat || t.def.hp)) return tell(w, a, 'It cannot make sense of that.', true); if (w.wallId(w.at(Math.floor(t.x), Math.floor(t.y))) && !t.def.item) return tell(w, a, 'Not something on a wall.', true); if ((it.charge ??= D.cloak.sec) < 5) return tell(w, a, 'It is flat. Give it a minute.', true);
  const l = w.create('Decoy', a.x, a.y); l.as = t.as ?? t.p; l.link = it.id; l.busyUntil = w.tick; if (b.pulling) letGo(w, a); b.seat = 0; b.inside = l.id; w.fields.delete(l.id); w.hiding.add(l.id); w.sound('blink', a.x, a.y, 0.4, 6); w.log(a.id, `took on the look of a ${t.def.name}`); return tell(w, a, 'You look like that now. Break out to stop.');
}
/** Out of whatever it is. */
export function emerge(w: World, a: Ent): boolean {
  const l = w.get(a.body!.inside); if (!l || !shellOf(l)) return false; if (l.p === 'StealthBox') { openLocker(w, l); l.busyUntil = 0; w.touch(l); return true; } a.body!.inside = 0; a.body!.nextUse = w.ticks(0.5); w.hiding.delete(l.id); w.remove(l); w.sound('blink', a.x, a.y, 0.5, 8); a.body!.lookVer++; return true;
}
export const within = (w: World, l: Ent) => [...w.bodies].map((i) => w.get(i)!).find((q) => q.body!.inside === l.id);
/** Somebody has touched it, hit it or picked it up. */
export function unmask(w: World, l: Ent): boolean { if (l.p !== 'Decoy') return false; const q = within(w, l); if (q) { emerge(w, q); w.tell(q.id, 'You have been found out!', 'warn'); knockDown(w, q, 1, true); } else w.remove(l); return true; }

// ---- looking like other clothes ------------------------------------------------------------------
/** What an onlooker takes it for. */
export const seem = (e: Ent) => e.as ?? e.p;
const SLOTTED = /^Clothing.*Chameleon(NoSlips)?$|^ChameleonAgentPDA$|^ClothingBackpackChameleonFillAgent$/;
export const dressable = (e: Ent | undefined) => !!e && SLOTTED.test(e.p);
const outfit = (job: string, slot: string): string | undefined => { const j = JOBS.find((q) => q.id === job); if (!j) return; return j.base.equipment[slot] ?? j.gear.flatMap((g) => g.options).map((o) => o.equipment[slot]).find(Boolean); };
const slotOf = (e: Ent) => (e.def.pda ? 'id' : e.def.clothing!.slots[0]);
const choices = (slot: string) => { const seen = new Set<string>(), out: [string, string, string][] = []; for (const j of JOBS) { const p = outfit(j.id, slot); if (p && PROTOS[p] && !seen.has(p)) { seen.add(p); out.push([j.id, PROTOS[p].name, p]); } } return out; };
export function wearAs(w: World, a: Ent, t: Ent, job: string): boolean { const p = job ? outfit(job, slotOf(t)) : ''; if (p == null || (p && !PROTOS[p])) return false; t.as = p || undefined; dirty(a); w.touch(t); return true; }
/** The whole of what they have on, at once. */
export function dressAs(w: World, a: Ent, job: string): number { let n = 0; for (const s of SLOTS) { const t = w.get(a.body!.slots[s]); if (dressable(t) && wearAs(w, a, t!, job)) n++; } return n; }

export function oddPanel(w: World, e: Ent, a?: Ent): object | null {
  if (dressable(e)) return { kind: 'desk', title: 'Change its look', note: `It looks like ${e.as ? `a ${PROTOS[e.as].name}` : 'itself'}.`, btns: [['dress', 0, '', 'Itself', e.as ? 0 : 1], ...choices(slotOf(e)).map(([job, name, p]) => ['dress', 0, job, name, e.as === p ? 1 : 0])] };
  if (e.def.panel && e.def.fuse?.options && !e.def.item) { const f = e.fuse, sec = e.mode || e.def.fuse.options[0]; return { kind: 'desk', title: e.def.name, note: f ? `It is counting. ${Math.max(0, Math.ceil((f.at - w.tick) / 20))} seconds.` : 'Set the clock, then start it. Taking it apart needs a screwdriver, and the right wire.', btns: f ? [] : [...e.def.fuse.options.map((s) => ['clock', s, '', `${Math.floor(s / 60)} min`, sec === s ? 1 : 0]), ['start', 0, '', 'Start the clock', 2]] }; }
  void a; return null;
}
export function oddRun(w: World, a: Ent, t: Ent, what: string, v: number, s: string): boolean | null {
  if (what === 'dress' && dressable(t)) { if (!wearAs(w, a, t, s)) return false; w.sound('rustle', a.x, a.y, 0.3, 4); return true; }
  if (t.def.panel && t.def.fuse?.options && !t.def.item) { if (t.fuse || t.dud) return false; if (what === 'clock' && t.def.fuse.options.includes(v)) { t.mode = v; w.touch(t); w.sound('click', t.x, t.y, 0.4, 5); return true; } if (what === 'start') { prime(w, t, a, t.mode || t.def.fuse.options[0]); t.still = true; w.log(a.id, `started a ${t.def.name}`); return true; } }
  return null;
}

// ---- cargo ---------------------------------------------------------------------------------------
/** Opened for the first time: whoever was in there walks out. */
export function letOut(w: World, l: Ent) { const h = l.def.herd; if (!h || l.level) return; l.level = 1; for (const [k, n] of h) for (let i = 0; i < n; i++) spawnBeast(w, w.rng.pick(k.split('|')), ...scatter(w, l.x, l.y, 0.6)); w.sound('chitter', l.x, l.y, 0.4, 8); }
/** Telecrystals' worth of whatever was lying about at the warehouse. */
export function packSurplus(w: World, crate: Ent) {
  let left = crate.def.surplus!; const all = UPLINK.items.filter((i) => sold(i) && PROTOS[i.item].item && i.cost > 0 && (i.ops ?? 0) <= 0 && !/Implanter|Surplus/.test(i.item)); for (let n = 0; n < 60 && left > 0; n++) { const l = all.filter((i) => i.cost <= left); if (!l.length) break; const i = w.rng.pick(l); left -= i.cost; w.put(w.create(i.item, crate.x, crate.y), crate, 'store'); }
}
/** Bought: things too big for a hand stand on the floor. True if it was one of those. */
export function delivered(w: World, me: Ent, it: Ent): boolean { if (it.def.item) return false; w.toFloor(it, Math.floor(me.x) + 0.5, Math.floor(me.y) + 0.5); if (it.def.surplus) packSurplus(w, it); it.touchedBy = me.id; w.refreshSolid(it); w.touch(it); return true; }
/** A toolbox that was not one. */
export function unfolds(w: World, e: Ent, by?: Ent) { if (!/^WeaponTurret/.test(e.p)) return; e.rounds = e.def.ammo!.cap; e.touchedBy = by?.id ?? 0; e.still = true; w.fields.add(e.id); w.refreshSolid(e); w.sound('machine_start', e.x, e.y, 0.8, 10); }
/** Once a second: jets, projections, fultons on their way. */
export function oddTick(w: World) {
  for (const id of w.hiding) { const l = w.get(id), it = w.get(l?.link ?? 0), q = l && within(w, l); if (!l) { w.hiding.delete(id); continue; } if (!q || !it || w.owner(it) !== q || q.body!.life.state || (it.charge = (it.charge ?? D.cloak.sec) - 1) <= 0) { if (q) { emerge(w, q); w.tell(q.id, 'The projection fails.', 'warn'); } else { w.hiding.delete(id); w.remove(l); } } }
  for (const [id, at] of w.flights) { const t = w.get(id); if (!t || t.holder) { w.flights.delete(id); continue; } if (w.tick < at) continue; w.flights.delete(id); const home = [...w.ents.values()].filter((q) => q.p === 'FultonBeacon' && !q.holder).sort((p, q) => Math.hypot(p.x - t.x, p.y - t.y) - Math.hypot(q.x - t.x, q.y - t.y))[0]; if (!home) continue; w.sound('blink', t.x, t.y, 0.8, 12); if (t.pulledBy) { const p = w.get(t.pulledBy); if (p?.body) letGo(w, p); } w.moveTo(t, ...scatter(w, home.x, home.y, 0.6)); w.touch(t); w.sound('thud', home.x, home.y, 0.8, 10); }
  for (const id of w.bodies) { const e = w.get(id)!, b = e.body!; for (const h of b.hands) { const it = w.get(h); if (it?.p === 'ChameleonProjector' && !b.inside && it.charge != null) it.charge = Math.min(D.cloak.sec, it.charge + D.cloak.refill); } const was = b.jet; b.jet = 0; if (b.inside || b.life.state || (w.floorAt(Math.floor(e.x), Math.floor(e.y)) && !was)) continue; const j = ['back', 'suitstorage', 'shoes', 'belt'].map((s) => w.get(b.slots[s])).find((q) => q?.def.jet && q.air && total(q.air.m) > 0.01); if (!j) continue; if (!w.adrift(e.x, e.y)) { b.jet = w.floorAt(Math.floor(e.x), Math.floor(e.y)) ? 0 : j.id; continue; } b.jet = j.id; const f = Math.max(0, 1 - (j.def.jet! * 20) / total(j.air!.m)); for (let i = 0; i < j.air!.m.length; i++) j.air!.m[i] *= f; if (total(j.air!.m) <= 0.02) w.tell(e.id, 'The jetpack coughs and stops.', 'warn'); }
}

// ---- cyborg modules ------------------------------------------------------------------------------
const FITS: Record<string, string> = { BorgModuleJanitor: 'janitor', BorgModuleService: 'service', BorgModuleCargo: 'cargo', BorgModuleEngineering: 'engineer', BorgModuleMedical: 'medical' };
/** Slides into a cyborg, and its tools are among the others from then on. */
export function moduleIn(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  const l = it.def.module; if (!l) return null; if (!t.body || !isBorg(t)) return t.body ? tell(w, a, 'That goes in a cyborg.', true) : null; const b = t.body, want = it.def.tags ?? []; if (b.fresh || b.life.state === IS_DEAD) return tell(w, a, b.fresh ? 'It has not chosen a kind of work yet.' : 'It is off.', true);
  if (!want.includes('BorgModuleGeneric') && !want.some((q) => FITS[q] === b.chassis)) return tell(w, a, `It does not fit ${/^[aeiou]/i.test(CHASSIS[b.chassis!].name) ? 'an' : 'a'} ${CHASSIS[b.chassis!].name.toLowerCase()} cyborg.`, true); if ((b.extra?.length ?? 0) >= D.modules || b.extra?.includes(it.p)) return tell(w, a, 'There is no room for another.', true);
  return begin(w, a, `Fitting the ${it.def.name}`, 3, () => { if (it.holder !== a.id) return; w.remove(it); dirty(a); (b.extra ??= []).push(it.p); restock(w, t); w.sound('machine_done', t.x, t.y, 0.6, 8); w.tell(t.id, `Fitted with: ${it.def.name}.`); w.log(a.id, `fitted ${b.name} with a ${it.def.name}`); }, t.id, 'click');
}
/** The tools those come with. */
export const fitted = (e: Ent) => (e.body!.extra ?? []).flatMap((m) => PROTOS[m]?.module ?? []).filter((p) => PROTOS[p] && !UNUSED.test(p));

// ---- the crusher ---------------------------------------------------------------------------------
/** A marked target takes far more from the next blow, and gives some of it back to whoever struck. */
export function crush(w: World, a: Ent, t: Ent, it: Ent | undefined): Record<string, number> | null { const m = t.body?.dent; if (!it || !/^WeaponCrusher/.test(it.p) || !m || m < w.tick) return null; t.body!.dent = 0; heal(w, a, { Blunt: -D.crusher.leech, Slash: -D.crusher.leech, Heat: -D.crusher.leech / 2 }); w.sound('smash', t.x, t.y, 1, 12); return D.crusher.hurt; }
export const dentFor = (w: World) => w.ticks(D.crusher.sec);

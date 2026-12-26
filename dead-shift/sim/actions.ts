// What a person can do. Players and bots both come through here, and every rule
// (reach, line of sight, hands, access) is checked here and nowhere else.
import { C, CHANNELS, JOB, isTable } from './content.ts';
import { DOOR, HANDS, SLOTS, fitsPocket } from './world.ts';
import type { Ent, World } from './world.ts';
import { dirOf } from './map.ts';
import { closeDoor, closeLocker, isDown, letGo, openLocker, scatter, stand, tryDoor } from './systems.ts';

export type Place = { k: 'hand'; i: 0 | 1 } | { k: 'slot'; s: string } | { k: 'store'; id: number } | { k: 'floor'; x: number; y: number };
export type Intent =
  | { t: 'tap'; id: number } | { t: 'tile'; x: number; y: number } | { t: 'verb'; id: number; v: string }
  | { t: 'swap' } | { t: 'hand'; i: 0 | 1 } | { t: 'use' } | { t: 'drop' } | { t: 'throw'; x: number; y: number }
  | { t: 'move'; id: number; to: Place } | { t: 'say'; ch: string; text: string } | { t: 'close' }
  | { t: 'vend'; id: number; item: string } | { t: 'point'; x: number; y: number } | { t: 'write'; id: number; text: string };
export interface Verb { v: string; name: string }

export const REACH = C.interactRange;
export const MAX_SAY = 240;

const the = (e: Ent, w: World) => (e.body ? w.nameOf(e) : `the ${labelOf(e)}`);
export const labelOf = (e: Ent) => (e.idName ? `${e.idName}'s ID card` : e.def.name) + (e.count && e.count > 1 ? ` (${e.count})` : '');

/** Distance from a person to the nearest part of a thing. Furniture fills its tile; items are points. */
function gap(from: Ent, e: Ent): number {
  if (e.def.item || e.body || e.pulledBy) return Math.hypot(e.x - from.x, e.y - from.y);
  const tx = Math.floor(e.x), ty = Math.floor(e.y);
  return Math.hypot(from.x - Math.min(Math.max(from.x, tx), tx + 1), from.y - Math.min(Math.max(from.y, ty), ty + 1));
}
/** Straight line with no wall, window or shut door in the way. The end tile itself does not count. */
export function clearLine(w: World, x0: number, y0: number, x1: number, y1: number): boolean {
  const ex = Math.floor(x1), ey = Math.floor(y1), sx = Math.floor(x0), sy = Math.floor(y0), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8);
  for (let i = 1; i < n; i++) {
    const tx = Math.floor(x0 + ((x1 - x0) * i) / n), ty = Math.floor(y0 + ((y1 - y0) * i) / n);
    if ((tx === ex && ty === ey) || (tx === sx && ty === sy)) continue;
    if (w.wallAt(tx, ty)) return false;
    const d = w.doorAt(tx, ty);
    if (d && (d.door!.state === DOOR.closed || d.door!.state === DOOR.closing)) return false;
  }
  return true;
}
export function canReach(w: World, a: Ent, t: Ent): boolean {
  const o = w.owner(t);
  if (o === a) return true;
  if (o !== t && !o.def.storage && !(o.locker && a.body!.inside === o.id)) return false; // inside someone else, or a shut locker
  if (a.body!.inside) return o.id === a.body!.inside;
  return gap(a, o) <= REACH && clearLine(w, a.x, a.y, o.x, o.y);
}
export const activeItem = (w: World, a: Ent) => w.get(a.body!.hands[a.body!.active]);
const freeHand = (a: Ent) => (!a.body!.hands[a.body!.active] ? a.body!.active : !a.body!.hands[1 - a.body!.active] ? ((1 - a.body!.active) as 0 | 1) : null);

/** Runs one intent. Returns true if it did something. */
export function act(w: World, a: Ent, it: Intent): boolean {
  const b = a.body!;
  if (it.t === 'say') return say(w, a, it.ch, it.text);
  if (it.t === 'close') { b.ui = 0; return true; }
  if (isDown(w, a)) return false;
  switch (it.t) {
    case 'swap': b.active = b.active ? 0 : 1; b.invVer++; b.lookVer++; return true;
    case 'hand': if (it.i !== 0 && it.i !== 1) return false; b.active = it.i; b.invVer++; b.lookVer++; return true;
    case 'use': { const h = activeItem(w, a); return h ? useInHand(w, a, h) : false; }
    case 'drop': { const h = activeItem(w, a); return h ? dropItem(w, a, h, a.x, a.y) : b.pulling ? (letGo(w, a), true) : false; }
    case 'throw': return throwItem(w, a, it.x, it.y);
    case 'tile': return tapTile(w, a, it.x, it.y);
    case 'point': return point(w, a, it.x, it.y);
    case 'tap': { const t = w.get(it.id); return t ? tap(w, a, t) : false; }
    case 'verb': { const t = w.get(it.id); return !!t && verbsFor(w, a, t).some((v) => v.v === it.v) && doVerb(w, a, t, it.v); }
    case 'move': { const t = w.get(it.id); return t ? moveItem(w, a, t, it.to) : false; }
    case 'vend': { const t = w.get(it.id); return t ? vend(w, a, t, it.item) : false; }
    case 'write': return write(w, a, it.id, it.text);
    default: return false;
  }
}

const face = (a: Ent, t: { x: number; y: number }) => { if (!a.body!.seat && !a.body!.inside) a.dir = dirOf(t.x - a.x, t.y - a.y, a.dir); };

// ---- tapping something -------------------------------------------------------
export function tap(w: World, a: Ent, t: Ent): boolean {
  const b = a.body!, held = activeItem(w, a);
  if (t.id === held?.id) return useInHand(w, a, t);
  if (!canReach(w, a, t)) { if (!t.holder) w.tell(a.id, 'Too far away.'); return false; }
  if (!t.holder) face(a, t);
  if (t.door) { if (t.door.state === DOOR.open) return closeDoor(w, t); tryDoor(w, t, a); return true; }
  if (t.locker) return tapLocker(w, a, t, held);
  if (t.stock) { b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  if (t.body) return held ? offer(w, a, t, held) : t.id === a.id ? false : pat(w, a, t);
  if (held) return useOn(w, a, held, t);
  if (t.def.item) return pickUp(w, a, t);
  if (t.def.seat) return sit(w, a, t);
  if (b.pulling === t.id) { letGo(w, a); return true; }
  w.tell(a.id, describe(w, a, t));
  return true;
}

function useOn(w: World, a: Ent, held: Ent, t: Ent): boolean {
  // Stacks of the same material join up.
  if (held.def.stack && t.def.stack?.type === held.def.stack.type) { t.count = (t.count ?? 1) + (held.count ?? 1); w.remove(held); a.body!.lookVer++; w.touch(t); w.sound('rustle', a.x, a.y, 0.3, 5); return true; }
  if (t.def.pda && held.def.idCard) {
    const old = t.items!.map((i) => w.get(i)!).find((c) => c.def.idCard);
    w.put(held, t, 'pda'); if (old) w.put(old, a, HANDS[a.body!.active]);
    w.sound('id_insert', a.x, a.y, 0.5, 5); return true;
  }
  if (t.def.reader && t.locker) return tapLocker(w, a, t, held);
  if (t.def.storage) return putIn(w, a, held, t);
  if (t.text != null && /Pen/.test(held.p)) { a.body!.ui = t.id; return true; }
  if (isTable(t.def)) return dropItem(w, a, held, t.x + w.rng.range(-0.25, 0.25), t.y + w.rng.range(-0.25, 0.1));
  // Tapping loose items with a bag scoops them up.
  if (t.def.item && held.def.storage) return putIn(w, a, t, held);
  if (t.def.item) { const f = freeHand(a); if (f != null) return pickUp(w, a, t); w.tell(a.id, 'Your hands are full.'); return false; }
  w.tell(a.id, `Nothing happens when you use the ${held.def.name} on the ${t.def.name}.`);
  return false;
}

function putIn(w: World, a: Ent, item: Ent, bag: Ent): boolean {
  const no = w.storeProblem(item, bag);
  if (no) { w.tell(a.id, no, 'warn'); return false; }
  w.store(item, bag);
  w.sound('rustle', a.x, a.y, 0.4, 6);
  return true;
}

function pickUp(w: World, a: Ent, t: Ent, hand = freeHand(a)): boolean {
  if (hand == null) { w.tell(a.id, 'Your hands are full.'); return false; }
  if (t.fly) return false;
  const from = w.owner(t);
  if (from.body && from !== a) return false;
  w.put(t, a, HANDS[hand]);
  if (from.id === t.id) w.log(a.id, `picked up the ${labelOf(t)}`);
  w.sound('pickup', a.x, a.y, 0.35, 6);
  return true;
}

export function dropItem(w: World, a: Ent, t: Ent, x: number, y: number): boolean {
  if (w.owner(t) !== a) return false;
  if (a.body!.inside) { const l = w.get(a.body!.inside)!; w.put(t, l, 'store'); return true; }
  const slot = t.holder === a.id ? t.slot : '';
  const d = Math.hypot(x - a.x, y - a.y);
  if (d > REACH + 0.5 || !w.floorAt(Math.floor(x), Math.floor(y)) || w.wallAt(Math.floor(x), Math.floor(y)) || !clearLine(w, a.x, a.y, x, y)) { x = a.x; y = a.y; }
  if (x === a.x && y === a.y) [x, y] = scatter(w, a.x, a.y + 0.15, 0.15);
  w.toFloor(t, x, y);
  if (slot) w.loseDependents(a, slot);
  w.log(a.id, `put down the ${labelOf(t)}`);
  w.sound('drop', x, y, 0.45, 7);
  return true;
}

function tapTile(w: World, a: Ent, x: number, y: number): boolean {
  const held = activeItem(w, a);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!held) { if (a.body!.pulling) { letGo(w, a); return true; } return false; }
  if (Math.hypot(x - a.x, y - a.y) > REACH + 0.3) return false;
  return dropItem(w, a, held, x, y);
}

const THROW_SPEED = 10; // SS14 ThrowForce
function throwItem(w: World, a: Ent, x: number, y: number): boolean {
  const t = activeItem(w, a);
  if (!t || a.body!.inside || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  const dx = x - a.x, dy = y - a.y, d = Math.min(Math.hypot(dx, dy), 9);
  if (d < 0.3) return dropItem(w, a, t, a.x, a.y);
  face(a, { x, y });
  w.toFloor(t, a.x, a.y);
  const len = Math.hypot(dx, dy);
  t.fly = { vx: (dx / len) * THROW_SPEED, vy: (dy / len) * THROW_SPEED, left: Math.max(1, Math.round((d / THROW_SPEED) * 20)) };
  w.moving.add(t.id);
  w.sound('throw', a.x, a.y, 0.6);
  w.log(a.id, `threw the ${labelOf(t)}`);
  return true;
}

function tapLocker(w: World, a: Ent, l: Ent, held?: Ent): boolean {
  if (a.body!.inside === l.id && l.locker!.locked) return false;
  if (l.locker!.open) {
    if (held && Math.floor(a.x) !== Math.floor(l.x)) return dropItem(w, a, held, l.x + w.rng.range(-0.2, 0.2), l.y + w.rng.range(-0.1, 0.2));
    closeLocker(w, l); return true;
  }
  if (l.locker!.locked) {
    if (!w.allowed(a, l.def.reader)) { w.sound('deny', l.x, l.y, 0.5); w.tell(a.id, `The ${l.def.name} is locked. Your ID does not open it.`, 'warn'); return false; }
    l.locker!.locked = false; w.sound('lock_off', l.x, l.y, 0.5);
  }
  openLocker(w, l);
  w.log(a.id, `opened the ${l.def.name}`);
  return true;
}

function sit(w: World, a: Ent, t: Ent): boolean {
  if (a.body!.seat === t.id) { stand(w, a); return true; }
  for (const id of w.bodies) if (w.get(id)!.body!.seat === t.id) { w.tell(a.id, 'Someone is already there.'); return false; }
  if (a.body!.pulling) letGo(w, a);
  a.body!.seat = t.id; a.body!.standAt = 0; a.dir = t.dir;
  w.moveTo(a, t.x, t.y);
  w.sound('buckle', a.x, a.y, 0.4, 6);
  return true;
}

function pat(w: World, a: Ent, t: Ent): boolean {
  if (isDown(w, t)) { t.body!.downUntil = Math.min(t.body!.downUntil, w.ticks(0.3)); return emote(w, a, `helps ${w.nameOf(t)} up.`); }
  return emote(w, a, `pats ${w.nameOf(t)} on the back.`);
}

// ---- handing things over -------------------------------------------------------
const OFFER_SECONDS = 12;
export const offers = new WeakMap<World, Map<number, { from: number; item: number; until: number }>>();
const offerBook = (w: World) => { let m = offers.get(w); if (!m) offers.set(w, (m = new Map())); return m; };
export function offerTo(w: World, id: number) {
  const o = offerBook(w).get(id);
  if (!o) return undefined;
  const from = w.get(o.from), item = w.get(o.item), to = w.get(id);
  if (o.until < w.tick || !from || !item || !to || item.holder !== from.id || !canReach(w, to, from)) { offerBook(w).delete(id); return undefined; }
  return { from, item };
}
function offer(w: World, a: Ent, t: Ent, held: Ent): boolean {
  if (t.id === a.id) return equip(w, a, held);
  offerBook(w).set(t.id, { from: a.id, item: held.id, until: w.ticks(OFFER_SECONDS) });
  return emote(w, a, `holds out the ${held.def.name} to ${w.nameOf(t)}.`);
}
export function takeOffer(w: World, a: Ent, yes: boolean): boolean {
  const o = offerTo(w, a.id);
  offerBook(w).delete(a.id);
  if (!o) { if (yes) w.tell(a.id, 'The offer is gone.'); return false; }
  if (!yes) return emote(w, a, `shakes their head at ${w.nameOf(o.from)}.`);
  const hand = freeHand(a);
  if (hand == null) { w.tell(a.id, 'Your hands are full.'); return false; }
  w.put(o.item, a, HANDS[hand]);
  w.sound('pickup', a.x, a.y, 0.4, 6);
  w.log(a.id, `took the ${labelOf(o.item)} from ${o.from.body!.name}`);
  return emote(w, a, `takes the ${o.item.def.name} from ${w.nameOf(o.from)}.`);
}

// ---- clothes and bags ----------------------------------------------------------
export function slotProblem(w: World, a: Ent, t: Ent, slot: string): string | null {
  if (!(SLOTS as readonly string[]).includes(slot)) return 'There is no such place.';
  if (a.body!.slots[slot]) return 'Something is already there.';
  if (/pocket|id/.test(slot) && !a.body!.slots.jumpsuit) return 'You need a jumpsuit for that.';
  if (slot.startsWith('pocket')) return fitsPocket(t.def) ? null : 'It does not fit in a pocket.';
  if (slot === 'suitstorage') return w.get(a.body!.slots.outer)?.def.suitStore && t.def.clothing?.slots.includes('suitstorage') ? null : 'Nothing to clip it to.';
  return t.def.clothing?.slots.includes(slot) ? null : `You cannot wear the ${t.def.name} there.`;
}
export function equip(w: World, a: Ent, t: Ent): boolean {
  for (const s of t.def.clothing?.slots ?? []) for (const slot of s === 'pocket' ? ['pocket1', 'pocket2'] : [s]) if (!slotProblem(w, a, t, slot)) { w.put(t, a, slot); w.sound('equip', a.x, a.y, 0.4, 6); return true; }
  w.tell(a.id, t.def.clothing ? 'Something is already there.' : `You cannot wear the ${t.def.name}.`);
  return false;
}

function moveItem(w: World, a: Ent, t: Ent, to: Place): boolean {
  if (!t.def.item || !canReach(w, a, t) || !to) return false;
  const owner = w.owner(t);
  if (owner.body && owner !== a) return false;
  if (t.holder && owner !== a && a.body!.ui !== t.holder) return false; // must have that bag open
  const fromSlot = t.holder === a.id ? t.slot : '';
  let done = false;
  if (to.k === 'hand') {
    if (to.i !== 0 && to.i !== 1) return false;
    const there = w.get(a.body!.hands[to.i]);
    if (there === t) return true;
    if (there?.def.storage && there !== t) done = putIn(w, a, t, there);
    else if (there) { if (HANDS.includes(fromSlot as any)) { w.detach(there); w.put(t, a, HANDS[to.i]); w.put(there, a, fromSlot); done = true; } else w.tell(a.id, 'That hand is full.'); }
    else done = pickUp(w, a, t, to.i);
  } else if (to.k === 'slot') {
    const there = w.get(a.body!.slots[to.s]);
    if (there?.def.storage && there !== t) done = putIn(w, a, t, there);
    else if (there?.def.pda && t.def.idCard) done = useOn(w, a, t, there);
    else {
      const no = slotProblem(w, a, t, to.s);
      if (no) w.tell(a.id, no, 'warn'); else { w.put(t, a, to.s); w.sound('equip', a.x, a.y, 0.4, 6); done = true; }
    }
  } else if (to.k === 'store') {
    const bag = w.get(to.id);
    if (!bag || !canReach(w, a, bag)) return false;
    done = putIn(w, a, t, bag);
  } else if (to.k === 'floor') done = owner === a ? dropItem(w, a, t, Number(to.x), Number(to.y)) : pickUp(w, a, t);
  if (done && fromSlot && !HANDS.includes(fromSlot as any) && t.slot !== fromSlot) w.loseDependents(a, fromSlot);
  return done;
}

function useInHand(w: World, a: Ent, t: Ent): boolean {
  if (w.tick < a.body!.nextUse) return false;
  a.body!.nextUse = w.ticks(0.4);
  if (t.def.light?.toggle) { t.on = !t.on; w.sound('click', a.x, a.y, 0.4, 5); a.body!.lookVer++; a.body!.invVer++; return true; }
  if (t.def.storage || t.text != null || t.def.pda) { a.body!.ui = t.id; w.sound(t.def.storage ? 'rustle' : 'page', a.x, a.y, 0.3, 5); return true; }
  if (t.def.useSound) { w.sound(/Horn/.test(t.def.useSound) ? 'horn' : /pen/i.test(t.def.useSound) ? 'pen' : 'squeak', a.x, a.y, 0.8, 10); return true; }
  if (t.def.clothing?.quickEquip) return equip(w, a, t);
  w.tell(a.id, describe(w, a, t));
  return true;
}

// ---- everything else -----------------------------------------------------------
function vend(w: World, a: Ent, t: Ent, item: string): boolean {
  if (!t.stock || a.body!.ui !== t.id || !canReach(w, a, t) || (t.busyUntil ?? 0) > w.tick) return false;
  if (!Object.hasOwn(t.stock, item)) return false;
  if (!t.stock[item]) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Sold out.', 'warn'); return false; }
  t.stock[item]--; t.busyUntil = w.ticks(t.def.vending!.eject);
  const e = w.create(item, a.x, a.y);
  const hand = freeHand(a);
  if (hand != null) w.put(e, a, HANDS[hand]); else w.toFloor(e, ...scatter(w, a.x, a.y));
  w.touch(t);
  w.sound('vend', t.x, t.y, 0.7);
  return true;
}

function write(w: World, a: Ent, id: number, text: string): boolean {
  const t = w.get(id);
  if (!t || t.text == null || typeof text !== 'string' || !canReach(w, a, t)) return false;
  if (!a.body!.hands.some((h) => /Pen/.test(w.get(h)?.p ?? ''))) { w.tell(a.id, 'You need a pen in your hand.', 'warn'); return false; }
  t.text = clean(text, 1200, true); w.touch(t);
  w.log(a.id, `wrote on the ${t.def.name}: ${t.text.slice(0, 80)}`);
  return true;
}

function point(w: World, a: Ent, x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - a.x, y - a.y) > 12 || w.tick < a.body!.nextUse) return false;
  a.body!.nextUse = w.ticks(1);
  face(a, { x, y });
  let best: Ent | null = null, bd = 0.7;
  for (const e of w.near(x, y, 0.7)) { const d = Math.hypot(e.x - x, e.y - y); if (e !== a && d < bd && !(e.body?.inside)) { bd = d; best = e; } }
  w.happenings.push({ k: 'point', who: a.id, x, y });
  return emote(w, a, `points at ${best ? the(best, w) : 'the floor'}.`);
}

/** Every action available on a thing right now, for the radial menu. */
export function verbsFor(w: World, a: Ent, t: Ent): Verb[] {
  const out: Verb[] = [{ v: 'examine', name: 'Examine' }];
  const near = canReach(w, a, t), b = a.body!, held = activeItem(w, a);
  if (!t.holder) out.push({ v: 'point', name: 'Point at' });
  if (!near) return out;
  if (t.def.item) {
    if (w.owner(t) !== a || (t.holder === a.id && !HANDS.includes(t.slot as any)) || t.holder !== a.id) out.push({ v: 'take', name: t.holder === a.id ? 'Take off' : 'Pick up' });
    if (t.def.clothing && t.holder === a.id && HANDS.includes(t.slot as any)) out.push({ v: 'wear', name: 'Wear' });
    if (t.def.light?.toggle) out.push({ v: 'toggle', name: t.on ? 'Turn off' : 'Turn on' });
    if (t.text != null) out.push({ v: 'read', name: 'Read' });
    if (t.def.pda && t.items?.length) out.push({ v: 'ejectId', name: 'Eject ID' });
    if ((t.count ?? 1) > 1) out.push({ v: 'split', name: 'Split stack' });
  }
  if (t.def.storage) out.push({ v: 'openBag', name: 'Open' });
  if (held && t.def.storage && held !== t) out.push({ v: 'stash', name: 'Put in' });
  if (t.door) out.push({ v: 'door', name: t.door.state === DOOR.open ? 'Close' : 'Open' });
  if (t.locker) {
    out.push({ v: 'locker', name: t.locker.open ? 'Close' : 'Open' });
    if (t.def.lock && !t.locker.open) out.push({ v: 'lock', name: t.locker.locked ? 'Unlock' : 'Lock' });
    if (t.locker.open && Math.hypot(a.x - t.x, a.y - t.y) < REACH && !/Crate/.test(t.p)) out.push({ v: 'hide', name: 'Hide inside' });
  }
  if (t.stock) out.push({ v: 'shop', name: 'Browse' });
  if (t.def.seat) out.push({ v: 'sit', name: b.seat === t.id ? 'Get up' : t.def.seat.lying ? 'Lie down' : 'Sit' });
  if (isTable(t.def) && held) out.push({ v: 'place', name: 'Put down here' });
  if (t.body && t !== a) { if (held) out.push({ v: 'offer', name: `Offer ${held.def.name}` }); out.push({ v: 'pat', name: isDown(w, t) ? 'Help up' : 'Pat' }); }
  if (canPull(t) && t !== a) out.push({ v: 'pull', name: b.pulling === t.id ? 'Let go' : 'Pull' });
  return out;
}
export const canPull = (t: Ent) => !t.holder && (!!t.body || !!t.def.item || !!t.locker || (!!t.def.seat && /Chair|Stool/.test(t.p)) || /Canister|Tank|Crate|Scrubber|SpaceHeater|Generator.*Pacman|PottedPlant/.test(t.p));

function doVerb(w: World, a: Ent, t: Ent, v: string): boolean {
  const b = a.body!, held = activeItem(w, a);
  if (!t.holder && v !== 'examine') face(a, t);
  switch (v) {
    case 'examine': return true; // answered by the room, which knows who asked
    case 'point': return point(w, a, t.x, t.y);
    case 'take': return moveItem(w, a, t, { k: 'hand', i: freeHand(a) ?? b.active });
    case 'wear': return equip(w, a, t);
    case 'toggle': t.on = !t.on; b.lookVer++; b.invVer++; w.sound('click', a.x, a.y, 0.4, 5); return true;
    case 'read': case 'openBag': case 'shop': b.ui = t.id; return true;
    case 'stash': return !!held && putIn(w, a, held, t);
    case 'ejectId': { const c = w.get(t.items![0]); const h = freeHand(a); if (!c || h == null) { w.tell(a.id, 'Your hands are full.'); return false; } w.put(c, a, HANDS[h]); w.sound('id_swipe', a.x, a.y, 0.5, 5); return true; }
    case 'split': { const h = freeHand(a); if (h == null) { w.tell(a.id, 'Your hands are full.'); return false; } const n = Math.floor(t.count! / 2); t.count! -= n; const e = w.create(t.p, a.x, a.y); e.count = n; w.put(e, a, HANDS[h]); w.touch(t); b.invVer++; return true; }
    case 'door': return tap(w, a, t);
    case 'locker': return tapLocker(w, a, t);
    case 'lock':
      if (!w.allowed(a, t.def.reader)) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Your ID does not work on it.', 'warn'); return false; }
      t.locker!.locked = !t.locker!.locked; w.sound(t.locker!.locked ? 'lock_on' : 'lock_off', t.x, t.y, 0.5); return true;
    case 'hide': w.moveTo(a, t.x, t.y); closeLocker(w, t); return true;
    case 'sit': return sit(w, a, t);
    case 'place': return !!held && dropItem(w, a, held, t.x + w.rng.range(-0.2, 0.2), t.y + w.rng.range(-0.2, 0.1));
    case 'offer': return !!held && offer(w, a, t, held);
    case 'pat': return pat(w, a, t);
    case 'pull': return pull(w, a, t);
    default: return false;
  }
}

function pull(w: World, a: Ent, t: Ent): boolean {
  const b = a.body!;
  if (b.pulling === t.id) { letGo(w, a); return true; }
  if (b.hands[0] && b.hands[1]) { w.tell(a.id, 'You need a free hand to pull things.'); return false; }
  if (b.pulling) letGo(w, a);
  if (t.pulledBy) { const o = w.get(t.pulledBy); if (o) letGo(w, o); }
  if (t.body?.seat) { w.tell(a.id, 'They are sitting down.'); return false; }
  b.pulling = t.id; t.pulledBy = a.id; if (!t.body && !t.def.item) t.still = false;
  w.refreshSolid(t);
  w.sound('grab', a.x, a.y, 0.4, 6);
  w.log(a.id, `started pulling ${t.body ? t.body.name : `the ${t.def.name}`}`);
  return true;
}

// ---- looking -------------------------------------------------------------------
export function describe(w: World, a: Ent, t: Ent): string {
  if (t.body) {
    const lines = [`This is ${w.nameOf(t)}${t === a ? ', you' : ''}.`];
    const id = w.wornId(t);
    if (id?.idJob) lines.push(`Their ID says ${id.idName}, ${JOB[id.idJob]?.name ?? id.idJob}.`); else lines.push('They are not wearing an ID.');
    const see = ['outer', 'jumpsuit', 'head', 'mask', 'eyes', 'gloves', 'shoes', 'back', 'belt', 'neck'].map((s) => w.get(t.body!.slots[s])?.def.name).filter(Boolean);
    if (see.length) lines.push(`Wearing: ${see.join(', ')}.`);
    const hold = t.body.hands.map((h) => w.get(h)?.def.name).filter(Boolean);
    if (hold.length) lines.push(`Holding: ${hold.join(' and ')}.`);
    if (isDown(w, t)) lines.push('They are on the floor.');
    if (t.body.seat) lines.push('They are sitting down.');
    return lines.join('\n');
  }
  const lines = [`${labelOf(t)[0].toUpperCase()}${labelOf(t).slice(1)}.`, t.def.desc];
  if (t.broken) lines.push('It is broken.');
  if (t.def.item) lines.push(`Size: ${t.def.item.size.toLowerCase()}.`);
  if (t.idJob) lines.push(`Job: ${JOB[t.idJob]?.name ?? t.idJob}.`);
  if (t.locker) lines.push(t.locker.open ? 'It is open.' : t.locker.locked ? 'It is locked.' : 'It is closed.');
  if (t.def.reader?.length) lines.push(`Opens for: ${t.def.reader.map((s) => s.map(spaced).join(' and ')).join(', or ')}.`);
  if (t.def.headset) lines.push(`Channels: ${t.def.headset.join(', ')}.`);
  if (t.def.tool?.length) lines.push(`Good for: ${t.def.tool.map((q) => q.toLowerCase()).join(', ')}.`);
  if (t.text) lines.push('Something is written on it.');
  return lines.filter(Boolean).join('\n');
}
const spaced = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

// ---- talking -------------------------------------------------------------------
/** Control characters and runs of spaces go; everything else is escaped where it is shown. */
export function clean(s: unknown, max = MAX_SAY, lines = false): string {
  let t = String(s ?? '').normalize('NFC').replace(lines ? /[^\P{C}\n]/gu : /\p{C}/gu, lines ? '' : ' ');
  if (!lines) t = t.replace(/\s+/g, ' ');
  return [...t.trim()].slice(0, max).join('');
}
export function channelsFor(w: World, a: Ent): string[] { return w.get(a.body!.slots.ears)?.def.headset ?? []; }
/** A department's channel only works while a telecoms server is running it. */
export const channelUp = (w: World, ch: string) => [...w.servers].some((id) => w.get(id)!.def.telecom!.includes(ch));

function say(w: World, a: Ent, ch: string, raw: string): boolean {
  const text = clean(raw);
  if (!text) return false;
  if (ch === 'emote') return emote(w, a, text);
  if (ch !== 'local' && ch !== 'whisper') {
    if (!Object.hasOwn(CHANNELS, ch) || !channelsFor(w, a).includes(ch)) { w.tell(a.id, 'Your headset does not have that channel.', 'warn'); return false; }
    if (!channelUp(w, ch)) { w.tell(a.id, 'Only static. Telecoms must be down.', 'warn'); return false; }
  }
  const radio = ch !== 'local' && ch !== 'whisper';
  const card = radio ? w.wornId(a) : undefined;
  w.happenings.push({ k: 'say', who: a.id, name: radio ? (card ? `${card.idName}` : 'Unknown') : w.nameOf(a), text, ch, x: a.x, y: a.y });
  w.log(a.id, `[${ch}] ${text}`);
  return true;
}
export function emote(w: World, a: Ent, text: string): boolean {
  w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: clean(text, 160), x: a.x, y: a.y });
  return true;
}

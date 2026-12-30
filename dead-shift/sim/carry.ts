// Things for moving people who cannot move themselves, and buttons for things that are somewhere else:
// stretchers, body bags and signallers.
import { spark } from './handy.ts';
import { openPair } from './strain.ts';
import data from '../content/ours/gadgets.json' with { type: 'json' };
import { prime } from './blast.ts';
import { begin } from './life.ts';
import { closeDoor, letGo, openDoor } from './systems.ts';
import { DOOR, HANDS } from './world.ts';
import type { Ent, World } from './world.ts';

const S = data.signal, FOLDED = /RollerBed(SpawnFolded)?$/;
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };
export const isBed = (t: Ent | undefined) => t?.p === 'RollerBedOpen';
export const isBag = (t: Ent) => t.p === 'BodyBag';
const rider = (w: World, t: Ent) => [...w.bodies].map((i) => w.get(i)!).find((e) => e.body!.seat === t.id);

/** Used in the hand. Null when it is none of these. */
export function carryUse(w: World, a: Ent, t: Ent): boolean | null {
  const bed = FOLDED.test(t.p); if (bed || t.p === 'BodyBagFolded') {
    const x = Math.floor(a.x), y = Math.floor(a.y); if (!w.floorAt(x, y) || [...w.on(x, y)].some((i) => { const e = w.get(i)!; return isBed(e) || isBag(e); })) return tell(w, a, 'Not here.', true);
    w.remove(t); a.body!.invVer++; a.body!.lookVer++; const e = w.create(bed ? 'RollerBedOpen' : 'BodyBag', a.x, a.y); if (e.locker) e.locker.open = true; w.touch(e); w.refreshSolid(e); w.sound(bed ? 'buckle' : 'rustle', a.x, a.y, 0.5, 6); return tell(w, a, bed ? 'Drag somebody over and tap it to lay them down. Then pull it.' : 'Lay somebody in it and tap it to close it.');
  }
  if (/^RemoteSignaller/.test(t.p)) return send(w, a, t); return null;
}
/** With an empty hand: whoever is being dragged goes on, whoever is on it comes off. */
export function bedTap(w: World, a: Ent, t: Ent): boolean | null {
  const b = a.body!; if (!isBed(t) && !(t.def.seat?.lying && (w.get(b.pulling)?.body || rider(w, t)?.body?.life.state))) return null; const on = rider(w, t), q = w.get(b.pulling); if (on === a) return null;
  if (on) { if (!on.body!.life.state && on.body!.downUntil <= w.tick && !on.body!.cuffs) return tell(w, a, 'They can get off by themselves.', true); return begin(w, a, `Lifting ${w.nameOf(on)} off`, 1, () => { if (on.body!.seat === t.id) { on.body!.seat = 0; w.sound('buckle', t.x, t.y, 0.5, 6); } }, t.id); }
  if (!q?.body || q.body.beast || q.body.eye) return null; return begin(w, a, `Laying ${w.nameOf(q)} down`, 1, () => { if (rider(w, t) || b.pulling !== q.id) return; letGo(w, a); q.body!.seat = t.id; q.body!.trail = []; w.moveTo(q, t.x, t.y); w.sound('buckle', t.x, t.y, 0.5, 6); }, t.id);
}
/** What is on wheels brings along whoever is on it. */
export function wheel(w: World, t: Ent) { if (!t.def.seat) return; const e = rider(w, t); if (e) w.moveTo(e, t.x, t.y); }
export const foldable = (w: World, t: Ent) => (isBed(t) && !rider(w, t)) || (isBag(t) && !t.items?.length && !inBag(w, t));
const inBag = (w: World, t: Ent) => [...w.bodies, ...w.beasts].some((i) => w.get(i)!.body!.inside === t.id);
export function fold(w: World, a: Ent, t: Ent): boolean {
  if (!foldable(w, t)) return tell(w, a, 'There is somebody in the way of that.', true); const h = [a.body!.active, 1 - a.body!.active].find((i) => !a.body!.hands[i]); if (h == null) return tell(w, a, 'Your hands are full.', true); if (t.pulledBy) { const p = w.get(t.pulledBy); if (p) letGo(w, p); }
  const p = isBed(t) ? 'RollerBed' : 'BodyBagFolded'; w.remove(t); w.put(w.create(p, a.x, a.y), a, HANDS[h]); a.body!.invVer++; a.body!.lookVer++; w.sound('rustle', a.x, a.y, 0.5, 6); return true;
}

// ---- signallers ----------------------------------------------------------------------------------
/** Tapping something with one in your hand ties the two together. A door has to have its panel open. */
export function tie(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  if (!/^RemoteSignaller/.test(it.p) || t === it || t.body) return null; const bomb = !!t.def.fuse && !t.def.fuse.stick, pair = !!t.def.pair, lamp = /light/i.test(t.p) && !t.def.item, fire = /^(Chamber)?Igniter$/.test(t.p); if (!t.door && !bomb && !lamp && !pair && !fire) return null; if (t.door && !t.loom?.open) return tell(w, a, 'Its panel has to be open. A screwdriver does that.', true);
  const l = (it.tied ??= []); if (l.includes(t.id)) { it.tied = l.filter((i) => i !== t.id); w.sound('click', a.x, a.y, 0.4, 4); return tell(w, a, 'Untied.'); } if (l.length >= S.most) return tell(w, a, 'It can only hold on to so many.', true); l.push(t.id); w.sound('page', a.x, a.y, 0.3, 4); w.log(a.id, `tied a signaller to the ${t.def.name}`); return tell(w, a, `Tied to the ${t.def.name}. Use the signaller in your hand to set it off.`);
}
function send(w: World, a: Ent, it: Ent): boolean {
  if ((it.busyUntil ?? 0) > w.tick) return false; it.busyUntil = w.ticks(0.5); const far = /Advanced/.test(it.p) ? S.far : S.near; w.sound('click', a.x, a.y, 0.4, 4); const l = (it.tied ?? []).map((i) => w.get(i)).filter((t): t is Ent => !!t); it.tied = l.map((t) => t.id); if (!l.length) return tell(w, a, 'It is not tied to anything. Tap a door with its panel open, a light or a grenade with it.', true); let n = 0;
  for (const t of l) { const o = w.where(t); if (Math.hypot(o.x - a.x, o.y - a.y) > far) continue; n++; if (t.door) { if (t.powered === false || t.bolt || t.welded) continue; if (t.door.state === DOOR.open) closeDoor(w, t); else if (t.door.state === DOOR.closed) openDoor(w, t); } else if (t.def.pair) openPair(w, t, a); else if (t.p === 'Igniter') spark(w, t, a.id); else if (t.def.fuse) prime(w, t, a, S.fuse); else { t.on = /light/i.test(t.p) ? t.on === false : !t.on; w.touch(t); } }
  w.log(a.id, 'pressed a signaller'); return n ? true : tell(w, a, 'Nothing answers. Too far away.', true);
}

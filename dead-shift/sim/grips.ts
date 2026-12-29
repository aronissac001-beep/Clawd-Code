// Hands on people: a shove that may send what they hold flying, and a pull tightened into a hold and then a choke.
import G from '../content/ours/grips.json' with { type: 'json' };
import type { Ent, World } from './world.ts';
import { clearLine } from './actions.ts';
import { MELEE, inReach } from './combat.ts';
import { begin, hurtBody, tire } from './life.ts';
import { isDown, letGo } from './systems.ts';
import { clings } from './contraband.ts';
import { dirOf } from './map.ts';
import type { Hurt } from './content.ts';

const metal = (t: Ent) => !!t.body!.chassis || !!t.body!.beast;
/** How much harder what they hold makes it. A welder, sword or shield only counts while it is switched on. */
const malus = (it?: Ent) => (it?.def.shoveOn && it.on ? it.def.shoveOn : it?.def.shove ?? 0);

/** An open hand at somebody: SS14's disarm. One time in four what they hold flies out of it, or, with nothing held, a quarter of their wind goes. */
export function shoveAt(w: World, a: Ent, id: number, ang: number): boolean {
  const b = a.body!; if (b.inside || b.beast || b.chassis || !Number.isFinite(ang)) return false; if (b.hands[0] && b.hands[1]) { w.tell(a.id, 'Shoving takes a free hand.'); return false; } if (w.tick < b.nextUse) return false;
  let t = w.get(id); if (!t?.body || t === a || t.holder || t.body.inside || Math.hypot(t.x - a.x, t.y - a.y) > MELEE + 0.3) t = inReach(w, a, ang); b.nextUse = w.ticks(1);
  if (t) ang = Math.atan2(t.y - a.y, t.x - a.x); if (!b.seat) a.dir = dirOf(Math.cos(ang), Math.sin(ang), a.dir); w.happenings.push({ k: 'swing', id: a.id, a: ang, wide: false, p: '' });
  if (!t || !clearLine(w, a.x, a.y, t.x, t.y)) { w.sound('swing', a.x, a.y, 0.5); return false; } if (isDown(w, t)) { w.tell(a.id, 'They are down already.'); return false; } const v = t.body!; if (metal(t)) { w.tell(a.id, v.chassis ? 'Like shoving a wall.' : 'It does not care for that.'); return false; }
  v.foe = a.id; v.foeAt = w.tick; const held = w.get(v.hands[v.active]), fail = Math.max(0, Math.min(1, G.shove.fail + malus(held)));
  if (v.pulling && w.get(v.pulling)?.body && w.get(v.pulling) !== a && v.grip) { if (w.rng.chance(G.hold.free)) { letGo(w, t); w.tell(a.id, 'You break their hold.'); } }
  if (w.rng.chance(fail)) { w.sound('swing', a.x, a.y, 0.6); w.tell(t.id, `${w.nameOf(a)} shoves you.`, 'warn'); w.log(a.id, `shoved ${v.name}`); return true; }
  if (v.pulling) letGo(w, t); w.sound('punch', t.x, t.y, 0.7);
  if (held && !clings(held) && !held.fixed) { const r = w.rng.range(G.shove.fling[0], G.shove.fling[1]), q = w.rng.range(0, Math.PI * 2); w.toFloor(held, ...w.clear(t.x + Math.cos(q) * r, t.y + Math.sin(q) * r, t.x, t.y)); v.invVer++; v.lookVer++; v.aim = null; w.sound('drop', t.x, t.y, 0.6); w.tell(t.id, `${w.nameOf(a)} knocks the ${held.def.name} out of your hand!`, 'warn'); w.tell(a.id, `You knock the ${held.def.name} out of their hand.`); w.log(a.id, `disarmed ${v.name}`); return true; }
  const was = isDown(w, t); tire(w, t, (1 - fail) * G.shove.tire); w.tell(t.id, `${w.nameOf(a)} shoves you hard!`, 'warn'); w.log(a.id, `shoved ${v.name} hard`); if (!was && isDown(w, t)) w.tell(a.id, 'They go down.'); return true;
}

/** What the hand that pulls somebody could do next, if anything. */
export function nextGrip(w: World, a: Ent, t: Ent): string { const b = a.body!; if (b.pulling !== t.id || !t.body || metal(t) || t.body.life.state === 2) return ''; return !b.grip ? 'Hold tight' : b.grip === 1 ? 'Choke' : ''; }
export function tighten(w: World, a: Ent, t: Ent): boolean {
  const b = a.body!, to = ((b.grip ?? 0) + 1) as 1 | 2; if (!nextGrip(w, a, t)) return false; if (b.mild && to === 2) { w.tell(a.id, 'You could not do that to anybody.'); return false; } w.tell(t.id, to === 1 ? `${w.nameOf(a)} is getting hold of you.` : `${w.nameOf(a)} is going for your throat!`, 'warn');
  return begin(w, a, to === 1 ? 'Getting hold of them' : 'Going for their throat', to === 1 ? G.hold.sec : G.choke.sec, () => {
    if (b.pulling !== t.id || t.pulledBy !== a.id || !w.get(t.id)) return; b.grip = to; t.body!.freeAt = w.ticks(G.hold.every); w.sound('grab', t.x, t.y, 0.6, 6); w.tell(t.id, to === 1 ? `${w.nameOf(a)} has you. Move or struggle to get free.` : 'You cannot breathe!', 'warn'); w.log(a.id, to === 1 ? `took hold of ${t.body!.name}` : `is choking ${t.body!.name}`); w.touch(t);
  }, t.id);
}
/** Whoever has hold of them, if it is more than a tug on the sleeve. */
export function heldBy(w: World, t: Ent): Ent | undefined { const a = t.pulledBy ? w.get(t.pulledBy) : undefined; return a?.body?.grip && a.body.pulling === t.id ? a : undefined; }
/** One try at getting loose. */
export function wriggle(w: World, t: Ent): boolean {
  const a = heldBy(w, t), v = t.body!; if (!a || isDown(w, t) || w.tick < (v.freeAt ?? 0)) return false; v.freeAt = w.ticks(G.hold.every); w.sound('grab', t.x, t.y, 0.4, 5);
  if (!w.rng.chance((a.body!.grip === 2 ? G.choke.free : G.hold.free) * (v.cuffs ? 0.4 : 1))) { w.tell(t.id, 'You struggle.'); return false; } letGo(w, a); w.tell(t.id, 'You pull free!'); w.tell(a.id, `${w.nameOf(t)} pulls free.`); w.log(t.id, 'pulled free'); return true;
}
/** Once a second for everybody being choked. */
export function squeeze(w: World) {
  if (w.tick % 20) return; for (const id of w.bodies) { const a = w.get(id)!; if (a.body!.grip !== 2) continue; const t = w.get(a.body!.pulling); if (!t?.body || t.body.life.state === 2) { a.body!.grip = 0; continue; } if (Math.hypot(t.x - a.x, t.y - a.y) > 1.7) { a.body!.grip = 1; continue; } t.body.life.mute = Math.max(t.body.life.mute, w.ticks(1.5)); hurtBody(w, t, G.choke.hurt as Hurt, { by: a, armour: false }); }
}

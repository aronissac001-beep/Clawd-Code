// The flash, and what can be done with it. In the right hands it wins people over; anybody can
// blind somebody with it. Numbers from SS14's FlashComponent and RevolutionaryRuleComponent.
import { release } from './rites.ts';
import data from '../content/ours/threats.json' with { type: 'json' };
import { JOB } from './content.ts';
import { TICK_RATE } from './move.ts';
import { IS_DEAD } from './life.ts';
import type { Ent, World } from './world.ts';
import { clearLine } from './actions.ts';
import type { Round } from './round.ts';

const V = data.revolt;
/** Dark glasses, welding masks and the like. */
const guarded = (w: World, t: Ent) => Object.values(t.body!.slots).some((i) => w.get(i)?.def.flashproof);
export const shielded = (e: Ent) => !!e.body!.implants?.MindShieldImplant;
export const flashLeft = (it: Ent) => it.level ?? it.def.flash!.charges;
function fire(w: World, a: Ent, it: Ent, at?: Ent): boolean {
  if ((it.busyUntil ?? 0) > w.tick) return false; if (flashLeft(it) <= 0) { w.tell(a.id, 'The bulb is burnt out.', 'warn'); w.sound('click', a.x, a.y, 0.4, 4); return false; }
  it.level = flashLeft(it) - 1; it.busyUntil = w.ticks(it.def.flash!.wait); w.sound('flash', a.x, a.y, 0.9, 12); w.happenings.push({ k: 'glare', x: a.x, y: a.y, ...(at && { who: at.id, by: a.id }) }); if (!it.level) { w.tell(a.id, 'The bulb burns out with a pop.', 'warn'); it.label = 'burnt out'; } a.body!.invVer++; return true;
}
export function blind(w: World, t: Ent, sec: number, stun: number): boolean {
  const b = t.body!; if (b.chassis || b.life.state === IS_DEAD || guarded(w, t)) return false; b.life.dazed = Math.max(b.life.dazed, w.ticks(sec)); if (!b.life.alerts.includes('dazed')) b.life.alerts = [...b.life.alerts, 'dazed']; /* at once, not on the next breath */ if (stun) w.fall(t, stun); w.tell(t.id, 'A white light burns everything away.', 'warn'); return true;
}
/** Held up to one face. */
export function flashAt(w: World, a: Ent, t: Ent, it: Ent): boolean {
  if (!fire(w, a, it, t)) return false; const f = it.def.flash!, hit = blind(w, t, f.sec, f.stun); w.log(a.id, `flashed ${t.body!.name}${hit ? '' : ', who was protected'}`); if (!hit) { w.tell(a.id, 'It does nothing to them.'); return true; } win(w, a, t); return true;
}
/** Set off in the hand: everybody around, and nobody's mind is changed. */
export function flashAll(w: World, a: Ent, it: Ent): boolean {
  if (!fire(w, a, it)) return false; const f = it.def.flash!; for (const id of w.bodies) { const t = w.get(id)!; if (t !== a && Math.hypot(t.x - a.x, t.y - a.y) < f.range && clearLine(w, a.x, a.y, t.x, t.y)) if (blind(w, t, f.wide, 0)) t.body!.slowUntil = w.ticks(f.wide); } w.log(a.id, 'set off a flash'); return true;
}
function win(w: World, a: Ent, t: Ent) {
  const r = w.round, b = t.body!; if (!r || r.teams.get(a.id)?.k !== 'headrev' || b.life.state === IS_DEAD || b.chassis || b.life.zombie || shielded(t) || /rev/.test(r.teams.get(t.id)?.k ?? '')) return;
  r.join(t, 'rev'); r.teams.get(a.id)!.n++; w.tell(a.id, `${w.nameOf(t)} is with you.`); w.log(a.id, `won over ${b.name}`); r.moment(`${a.body!.name} won over ${b.name}.`);
}
/** A leader of the revolution, with something to lead with. */
export function enlist(r: Round, e: Ent) {
  const w = r.w, bag = w.get(e.body!.slots.back); for (const p of ['Flash', 'ClothingEyesGlassesSunglasses']) { const it = w.create(p, e.x, e.y); if (!(bag && w.store(it, bag))) w.toFloor(it, e.x, e.y); } e.body!.invVer++; r.join(e, 'headrev', true); r.uprising = true;
}
/** A mindshield goes in. It clears a follower's head, and does nothing at all for a leader. */
export function shieldGoesIn(w: World, t: Ent): string {
  const r = w.round, k = r?.teams.get(t.id)?.k; if (k === 'headrev') return 'Something in them pushes it straight back out.'; if (k === 'cult' && r!.teams.get(t.id)!.first) return 'Something in them pushes it straight back out.'; (t.body!.implants ??= {}).MindShieldImplant = 1; if (k === 'cult') { release(w, t); return 'They blink, and look around as if they had just woken up.'; } if (k === 'rev') { free(r!, t); return 'They blink, and look around as if they had just woken up.'; } return '';
}
function free(r: Round, e: Ent) { r.leave(e.id); r.w.fall(e, V.stun); r.w.tell(e.id, data.say.freed, 'warn'); r.w.happenings.push({ k: 'emote', who: e.id, name: r.w.nameOf(e), text: 'remembers who they work for.', x: e.x, y: e.y }); r.w.log(e.id, 'gave up the revolution'); }

const heads = (r: Round) => [...r.w.bodies].map((i) => r.w.get(i)!).filter((e) => JOB[e.body!.job]?.head && !e.body!.chassis);
/** Dead, in cuffs, off the station, or on the other side. */
export function toppled(r: Round, e: Ent) { const b = e.body!; return b.life.state === IS_DEAD || !!b.cuffs || !!b.life.zombie || /rev/.test(r.teams.get(e.id)?.k ?? '') || (r.ship !== 'docked' && r.ship !== 'flight' && r.ship !== 'done' && !r.w.areaAt(e.x, e.y)); }
export const leaders = (r: Round) => [...r.teams.values()].filter((t) => t.k === 'headrev').filter((t) => { const e = r.w.get(t.id); return e && e.body!.life.state !== IS_DEAD && !e.body!.life.zombie; });
export function uprising(r: Round) {
  if (!r.uprising || r.w.tick % (V.check * TICK_RATE) !== 7) return;
  if (!r.revLost && !leaders(r).length) { r.revLost = true; for (const t of [...r.teams.values()]) if (t.k === 'rev') { const e = r.w.get(t.id); if (e && e.body!.life.state !== IS_DEAD) free(r, e); } r.moment('The last leader of the revolution fell, and with them the revolution.', true); }
  const h = heads(r); if (!r.revWon && !r.revLost && h.length && h.every((e) => toppled(r, e))) { r.revWon = true; r.moment('Every head of staff had fallen.', true); r.call('', '', { trip: V.trip, say: data.say.coup, note: 'Head Office lost touch with command, and sent a shuttle.' }); }
}
export function outcome(r: Round): { head: string; text: string } {
  const h = heads(r), lost = h.filter((e) => toppled(r, e)).length, revs = r.past.filter((t) => t.k === 'rev').length; return { head: data.end.revolution[(r.revWon ? 1 : 0) | (r.revLost ? 2 : 0)], text: `${revs === 1 ? 'One person was' : `${revs || 'No'} people were`} won over. ${lost} of ${h.length} heads of staff had fallen by the end.` };
}

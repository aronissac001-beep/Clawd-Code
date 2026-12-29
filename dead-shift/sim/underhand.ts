// The quieter goods in the hidden shop: a beacon that empties the station's accounts, a satchel that lies
// flat under a floor tile, an uplink under the skin, a novelty lighter, and somebody small to talk to.
import D from '../content/ours/underhand.json' with { type: 'json' };
import { clearLine } from './actions.ts';
import { PROTOS } from './content.ts';
import { begin, IS_DEAD } from './life.ts';
import type { Eid, Ent, World } from './world.ts';

const H = D.hijack, P = D.pal, SATCHEL = /^ClothingBackpackSatchelSmuggler/;
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };

// ---- reaching the shop ----------------------------------------------------------------------------
/** An uplink is a PDA somebody has been at, or a thing under the skin that no search will find. */
export function line(w: World, a: Ent): boolean {
  const b = a.body!; if (b.implants?.UplinkImplant || b.chassis) return true;
  const look = (ids: Iterable<Eid>, n: number): boolean => { for (const i of ids) { const e = w.get(i); if (e && (e.def.pda || (n < 4 && e.items?.length && look(e.items, n + 1)))) return true; } return false; };
  return look([...b.hands, ...Object.values(b.slots)], 0);
}

// ---- under the floor ------------------------------------------------------------------------------
/** A tile went down on top of it. */
export function tuck(w: World, k: number) { for (const i of w.on(k % w.w, Math.floor(k / w.w))) { const e = w.get(i)!; if (SATCHEL.test(e.p) && !e.holder) { e.level = k + 1; w.touch(e); } } }
/** The tile over it came up. */
export function bare(w: World, k: number) { for (const i of w.on(k % w.w, Math.floor(k / w.w))) { const e = w.get(i)!; if (SATCHEL.test(e.p) && e.level) { e.level = 0; w.touch(e); } } }
/** Whether it is lying flat with a floor over it. */
export const under = (w: World, e: Ent) => !!e.level && SATCHEL.test(e.p) && !e.holder && e.level === w.at(Math.floor(e.x), Math.floor(e.y)) + 1 && !/^(Plating|Lattice|)$/.test(w.floorId(e.level - 1) || '');

// ---- the beacon -----------------------------------------------------------------------------------
const armed = (e: Ent) => e.p === 'HijackBeacon' && e.mode === 1;
export function hijackVerbs(w: World, e: Ent): { v: string; name: string }[] {
  if (e.p !== 'HijackBeacon' || e.holder) return []; if (armed(e)) return [{ v: 'unhijack', name: 'Switch it off' }]; return e.mode === 3 || (e.busyUntil ?? 0) > w.tick ? [] : [{ v: 'hijack', name: 'Switch it on' }];
}
export function hijack(w: World, a: Ent, e: Ent, on: boolean): boolean {
  if (e.p !== 'HijackBeacon' || e.holder || on === armed(e)) return false; const x = Math.floor(e.x), y = Math.floor(e.y);
  if (!on) return begin(w, a, 'Switching it off', H.off, () => { if (armed(e)) stop(w, e, a); }, e.id, 'click');
  if (e.mode === 3) return tell(w, a, 'It is spent.', true); if ((e.busyUntil ?? 0) > w.tick) return tell(w, a, 'It needs a moment.', true); if (w.cargo.robbed) return tell(w, a, 'There is nothing left in there to take.', true);
  if (w.areaAt(x, y)?.id !== H.area) return tell(w, a, 'No signal. It has to stand in the cargo bay, by the trade desk.', true); if (w.blocked(x, y)) return tell(w, a, 'It needs a clear tile.', true);
  e.mode = 1; e.on = true; e.still = true; e.touchedBy = a.id; e.busyUntil = w.ticks(H.sec); w.hijacks.add(e.id); w.moveTo(e, x + 0.5, y + 0.5); w.touch(e); w.sound('machine_start', e.x, e.y, 0.8, 12);
  w.announce(H.from, H.on.replace('{sec}', String(H.sec)), 'bad', 'hijack', H.area); w.log(a.id, 'switched on a hijack beacon'); w.round?.moment('Somebody broke into the trade desk.'); return true;
}
function stop(w: World, e: Ent, a?: Ent) { e.mode = 2; e.on = false; e.still = false; e.busyUntil = w.ticks(H.again); w.hijacks.delete(e.id); w.touch(e); w.announce(H.from, H.stop, 'info', 'hijacked', H.area); if (a) w.log(a.id, 'switched off a hijack beacon'); }

// ---- the little assistant ---------------------------------------------------------------------------
export interface Pal { name: string; quiet: number; law: string; lawAt: number; hurtAt: number; deadAt: number }
const carrier = (w: World, e: Ent) => { const o = w.owner(e); return o?.body && o !== e ? o : undefined; };
/** Only loud enough for whoever has it on them, and anybody leaning in. */
function pipe(w: World, e: Ent, list: string[], who = '') { const at = w.where(e); w.happenings.push({ k: 'say', who: e.id, name: e.pal!.name, text: w.rng.pick(list).replace('{who}', who).replace('{me}', e.pal!.name), ch: 'whisper', x: at.x, y: at.y }); e.pal!.quiet = w.ticks(w.rng.range(P.quiet[0], P.quiet[1])); }
/** Whether somebody hears the Undersigned through a thing in their pocket. */
export function tapped(w: World, a: Ent): boolean { for (const i of w.pals) { const e = w.get(i); if (e?.on && carrier(w, e) === a) return true; } return false; }
function chatter(w: World, e: Ent) {
  const p = e.pal!, a = carrier(w, e); if (!a || a.body!.life.state) return; const l = a.body!.life, hurt = Object.values(l.dmg).reduce((s, n) => s + n, 0);
  if (hurt > 45 && w.tick > p.hurtAt) { p.hurtAt = w.ticks(60); return pipe(w, e, P.hurt); }
  let people = 0; for (const i of w.bodies) { const q = w.get(i)!, b = q.body!; if (q === a || b.inside || b.eye || b.cloak || Math.hypot(q.x - a.x, q.y - a.y) > P.sees || !clearLine(w, a.x, a.y, q.x, q.y)) continue; if (b.life.state === IS_DEAD) { if (w.tick > p.deadAt) { p.deadAt = w.ticks(120); return pipe(w, e, P.corpse); } continue; } people++;
    // It goes by the uniform, like anybody else.
    const name = w.nameOf(q); if (/Jump(suit|skirt)(Sec|Warden|Detective|HoS)/.test(w.get(b.slots.jumpsuit)?.p ?? '') && (p.law !== name || w.tick > p.lawAt)) { p.law = name; p.lawAt = w.ticks(90); return pipe(w, e, P.law, name); } }
  if (w.tick > p.quiet) pipe(w, e, !people && w.rng.chance(0.4) ? P.alone : P.idle);
}

// ---- in the hand, and every second --------------------------------------------------------------------
export function underUse(w: World, a: Ent, t: Ent): boolean | null {
  if (t.p === 'UplinkLighterBox') { const { x, y } = a, l = D.lighters.filter((p) => PROTOS[p]); w.remove(t); a.body!.invVer++; for (const p of [w.rng.pick(l), 'MysteryFigureBoxTrash']) { const e = w.create(p, x, y), i = a.body!.hands.findIndex((h) => !h); if (i >= 0) w.put(e, a, i ? 'hand1' : 'hand0'); else w.toFloor(e, x, y); } w.sound('rustle', x, y, 0.4, 5); return true; }
  if (t.p === 'HijackBeacon') return tell(w, a, t.mode === 3 ? 'It is spent.' : 'Put it on the floor of the cargo bay, then switch it on.');
  if (SATCHEL.test(t.p)) return null;
  if (t.p === 'SyndicatePersonalAI') {
    t.pal ??= { name: w.rng.pick(P.names), quiet: 0, law: '', lawAt: 0, hurtAt: 0, deadAt: 0 }; t.on = !t.on; w.sound('beep', a.x, a.y, 0.3, 3); pipe(w, t, t.on ? P.wake : P.bye); if (t.on) w.pals.add(t.id); else w.pals.delete(t.id); a.body!.invVer++; w.touch(t); return true;
  }
  return null;
}
export function underTick(w: World) {
  for (const i of w.hijacks) {
    const e = w.get(i); if (!e || !armed(e)) { w.hijacks.delete(i); continue; } if (w.areaAt(Math.floor(e.x), Math.floor(e.y))?.id !== H.area || !w.floorAt(Math.floor(e.x), Math.floor(e.y))) { stop(w, e); continue; }
    if (w.tick % 100 < 20) w.sound('beep', e.x, e.y, 0.6, 10); if (w.tick < e.busyUntil!) continue;
    let n = 0; for (const k of Object.keys(w.cargo.bank)) { const q = Math.min(H.fine, Math.max(0, w.cargo.bank[k])); w.cargo.bank[k] -= q; n += q; } w.cargo.robbed = true; e.mode = 3; e.on = false; e.still = false; w.hijacks.delete(i); w.touch(e);
    w.announce(H.from, H.done.replace('{n}', String(Math.round(n))), 'bad', 'hijacked', H.area); w.log(e.touchedBy ?? 0, `emptied the station's accounts of ${Math.round(n)}`); w.round?.moment(`${Math.round(n)} spesos left the station's accounts in one go.`);
  }
  for (const i of w.pals) { const e = w.get(i); if (!e?.on) w.pals.delete(i); else chatter(w, e); }
}
export function underLook(w: World, e: Ent): string {
  if (e.p === 'HijackBeacon') return armed(e) ? `It is running. ${Math.max(0, Math.ceil((e.busyUntil! - w.tick) / 20))} seconds left.` : e.mode === 3 ? 'It is spent.' : (e.busyUntil ?? 0) > w.tick ? 'It is cooling down.' : 'It is ready to switch on.';
  if (e.p === 'SyndicatePersonalAI') return e.on ? `Its name is ${e.pal!.name}. It is awake, and listening to the Undersigned.` : 'The screen is dark.'; if (SATCHEL.test(e.p)) return 'It would lie flat under a floor tile: put it on bare plating and lay a tile on top.'; return '';
}


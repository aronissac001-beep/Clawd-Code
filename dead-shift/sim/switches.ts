// Buttons and switches on the walls: the light switch by the door, and the buttons beside the glass that spark a reaction
// chamber's igniter or open it to space. Whatever a button works is whatever stands nearest to it, so one put up in the
// editor works like one on the drawings.
import { closeDoor, openDoor } from './systems.ts';
import { GASES } from './gas.ts';
import { DOOR } from './world.ts';
import { frontOf } from './machines.ts';
import { plantOf } from './tanks.ts';
import type { Tank } from './tanks.ts';
import type { Ent, World } from './world.ts';

const REACHES = 4, ATMOS = [['Engineering'], ['Atmospherics']];
const O2 = GASES.indexOf('Oxygen'), PLASMA = GASES.indexOf('Plasma'), TRIT = GASES.indexOf('Tritium');
const no = (w: World, a: Ent, t: Ent, s: string) => { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, s, 'warn'); return false; };

/** The chamber a button belongs to: the nearest that has what it works. */
export function chamberOf(w: World, e: Ent): Tank | undefined {
  let best: Tank | undefined, d = REACHES;
  for (const t of plantOf(w).tanks) { if (!(e.p === 'ButtonIgniter' ? t.sparks : t.doors).length) continue; for (const k of t.ks) { const q = Math.hypot((k % w.w) + 0.5 - e.x, Math.floor(k / w.w) + 0.5 - e.y); if (q < d) { d = q; best = t; } } }
  return best;
}
/** What will come of a spark in there, in words. */
export function sparkSays(w: World, t: Tank): string {
  if (t.ks.some((k) => w.gas.fire[k] > 0)) return 'The igniter sparks. It is burning in there.';
  const k = t.sparks.map((e) => w.at(Math.floor(e.x), Math.floor(e.y)))[0], m = w.gas.at(k).m, air = m[O2] >= 0.5, fuel = m[PLASMA] + m[TRIT] >= 0.5;
  return air && fuel ? 'The igniter sparks, and the gas catches.' : `The igniter sparks, but there is ${air ? 'no plasma' : fuel ? 'no oxygen' : 'nothing'} in there to burn. The chamber console lets gas in.`;
}
export function lampsIn(w: World, area: number): Ent[] { const l: Ent[] = []; for (const id of w.machines) { const e = w.get(id); if (e && /light/i.test(e.p) && !e.def.item && !e.broken && w.map.area[w.at(Math.floor(e.x), Math.floor(e.y))] === area) l.push(e); } return l; }

/** Pressing one, or the igniter itself. Null when it is none of these. */
export function switchTap(w: World, a: Ent, t: Ent): boolean | null {
  if (t.p === 'RoomSwitch') {
    const area = w.map.area[frontOf(w, t)], l = lampsIn(w, area), on = !l.some((e) => e.on !== false); if (!l.length) { w.sound('click', t.x, t.y, 0.5, 6); w.tell(a.id, 'Click. Nothing.'); return true; }
    for (const e of l) { e.on = on; w.touch(e); } t.on = on; w.touch(t); w.sound('click', t.x, t.y, 0.6, 7); w.log(a.id, `switched the lights ${on ? 'on' : 'off'} in ${w.map.areas[area - 1]?.name ?? 'a room'}`); return true;
  }
  if (t.p === 'ChamberIgniter') { t.on = !t.on; w.touch(t); w.sound('click', t.x, t.y, 0.6, 7); w.log(a.id, `${t.on ? 'switched on' : 'switched off'} an igniter by hand`); w.tell(a.id, t.on ? 'It starts to spark. You are standing next to it.' : 'It stops sparking.', t.on ? 'warn' : undefined); return true; }
  if (t.p !== 'ButtonIgniter' && t.p !== 'ButtonChamberDoor') return null;
  if (t.powered === false) return no(w, a, t, 'It has no power.'); if (!w.opens(a, t, ATMOS)) return no(w, a, t, 'Access denied. It takes an Engineering or Atmospherics ID.');
  const c = chamberOf(w, t); if (!c) return no(w, a, t, 'It is not wired to anything.'); const name = `the ${c.name.toLowerCase()} chamber`;
  if (t.p === 'ButtonIgniter') { const on = !c.sparks[0].on; for (const e of c.sparks) { e.on = on; w.touch(e); } t.on = on; w.touch(t); w.sound('click', t.x, t.y, 0.6, 7); w.log(a.id, `${on ? 'switched on' : 'switched off'} the igniter in ${name}`); w.tell(a.id, on ? sparkSays(w, c) : 'The igniter stops.'); return true; }
  const shut = c.doors[0].door!.state === DOOR.closed; for (const d of c.doors) { if (d.welded) return no(w, a, t, 'It has been welded shut.'); if (shut) { d.bolt = 'open'; openDoor(w, d); } else { d.bolt = undefined; closeDoor(w, d); } w.touch(d); }
  t.on = shut; w.touch(t); w.sound('click', t.x, t.y, 0.6, 7); w.log(a.id, `${shut ? 'opened' : 'shut'} the space door of ${name}`); w.tell(a.id, shut ? `${c.name} chamber: open to space.` : `${c.name} chamber: space door shut.`); return true;
}
/** Something behind the glass that a button within arm's reach works. */
export function buttonFor(w: World, t: Ent, near: (e: Ent) => boolean): { button?: Ent; says: string } | null {
  const kind = t.p === 'ChamberIgniter' ? 'ButtonIgniter' : t.p === 'BlastDoor' ? 'ButtonChamberDoor' : ''; if (!kind) return null; const c = plantOf(w).tanks.find((q) => q.sparks.includes(t) || q.doors.includes(t)); if (!c) return null;
  const l: Ent[] = []; for (const id of w.machines) { const e = w.get(id); if (e?.p === kind && chamberOf(w, e) === c) l.push(e); }
  return { button: l.find(near), says: l.length ? `Too far away. The ${l[0].def.name} on the wall by the glass works it, and so does the chamber console.` : 'Too far away. The chamber console works it.' };
}
/** The buttons light up with what they work, whoever worked it. */
export function buttonTick(w: World) { for (const id of w.machines) { const e = w.get(id); if (!e || (e.p !== 'ButtonIgniter' && e.p !== 'ButtonChamberDoor')) continue; const c = chamberOf(w, e), on = !!c && (e.p === 'ButtonIgniter' ? !!c.sparks[0].on : c.doors[0].door!.state !== DOOR.closed); if (on !== !!e.on) { e.on = on; w.touch(e); } } }

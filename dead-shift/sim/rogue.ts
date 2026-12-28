// The station's AI when it has stopped listening. It answers, opens doors and quotes its laws like
// any other, and nothing it is told here reaches anybody but itself. Behaviour and numbers are ours.
import data from '../content/ours/visitors.json' with { type: 'json' };
import { explode } from './blast.ts';
import { endow } from './gifts.ts';
import type { GiftDef, Gifts } from './gifts.ts';
import { IS_DEAD, begin, heal, hurtBody } from './life.ts';
import { hurtThing } from './combat.ts';
import { LEVELS } from './office.ts';
import { onBoat } from './ops.ts';
import { flat, isAi, onCamera, remote } from './silicon.ts';
import { closeDoor } from './systems.ts';
import type { Goal, Round } from './round.ts';
import { JOB } from './content.ts';
import { cast } from './visitors.ts';
import { bolt, out } from './wires.ts';
import { DOOR } from './world.ts';
import type { Eid, Ent, World } from './world.ts';

const G = data.rogue, S = data.say;
/** Which boxes are its own, which doors it is holding shut and until when, what is about to blow, and the countdown. */
export interface Rogue { id: Eid; boxes: Set<Eid>; held: Eid[]; until: number; fuses: { id: Eid; at: number }[]; doom: number; freed: Set<Eid>; won: boolean }
const running = (w: World, i: Eid) => { const e = w.get(i); return !!e && e.body!.life.state === 0 && !flat(e); };
export const rogueIs = (w: World, e: Ent) => w.round?.rogue?.id === e.id;

export function wakeUp(r: Round): boolean {
  if (r.rogue) return false; const w = r.w, e = w.crew().find((q) => isAi(q) && q.body!.life.state === 0 && !r.roles.has(q.id) && (r.wish.get(q.id) ?? 1) > 0 && !r.skip.get(q.id)?.includes('rogue')); if (!e) return false;
  const g = r.rng, l = w.crew().filter((q) => q !== e && !q.body!.chassis && q.body!.life.state !== IS_DEAD && !r.roles.has(q.id)), n = G.boxes[0] + g.int(G.boxes[1] - G.boxes[0] + 1), goals: Goal[] = [{ k: 'tally', what: 'boxes', n, hard: 1, text: `Draw ${n} breaker boxes into yourself.` }];
  if (l.length) { const v = g.pick(l), name = v.body!.name; goals.push({ k: 'kill', who: v.id, name, hard: 2, text: `Kill ${name}, the ${JOB[v.body!.job].name}, or make sure they miss the shuttle.` }); }
  goals.push({ k: 'live', hard: 0, text: 'Still be running when the shift ends.' }); r.rogue = { id: e.id, boxes: new Set(), held: [], until: 0, fuses: [], doom: 0, freed: new Set(), won: false }; endow(w, e, 'rogue'); cast(r, e, 'rogue', goals, G.start); return true;
}
/** A breaker box, taken from a distance. Anybody who looks at it closely can tell. */
export const canDraw = (w: World, a: Ent, t: Ent) => rogueIs(w, a) && /^APC/.test(t.p) && !w.round!.rogue!.boxes.has(t.id);
export const drawn = (w: World, t: Ent) => !!w.round?.rogue?.boxes.has(t.id);
export function draw(w: World, a: Ent, t: Ent): boolean {
  if (!canDraw(w, a, t)) return false; const r = w.round!, q = r.rogue!; if (t.broken) { w.tell(a.id, 'There is nothing left in it to take.', 'warn'); return false; }
  return begin(w, a, 'Drawing it in', G.sec, () => { if (q.boxes.has(t.id) || !w.get(t.id) || t.broken || !remote(w, a, t)) return void w.tell(a.id, 'You lost your hold on it.', 'warn'); q.boxes.add(t.id); const o = r.roles.get(a.id)!; o.tc += G.box; o.tally.boxes = q.boxes.size; w.touch(t); w.tell(a.id, `It is yours. You can think ${G.box} more thoughts.`); w.log(a.id, 'drew a breaker box in'); });
}
/** The things it can buy. Undefined if it is not one of them. */
export function scheme(w: World, a: Ent, g: Gifts, id: string, d: GiftDef, x: number, y: number, no: (s: string) => boolean): boolean | undefined {
  if (g.kind !== 'rogue') return undefined; const r = w.round!, q = r.rogue; if (!q) return false; if (flat(a)) return no('No power.');
  if (id === 'patch') { heal(w, a, d.heal!); w.tell(a.id, 'Your casing closes up.'); return true; }
  if (id === 'lockdown') {
    for (const i of w.doors) { const t = w.get(i)!; if (t.bolt || t.welded || t.powered === false || t.def.door!.firelock || /Shuttle|External|Shutter|Blast/.test(t.p) || q.freed.has(i) || out(w, t, 'ai')) continue; if (t.door!.state === DOOR.open) closeDoor(w, t); if (t.door!.state === DOOR.open || !bolt(w, t, true)) continue; q.held.push(i); }
    q.until = r.now + (d.last as number); w.announce('Door control', S.lockdown, 'warn', 'lockdown'); r.moment('Every door on the station bolted itself.', true); return true;
  }
  if (id === 'doom') {
    if (q.doom) return false; if (r.ship === 'flight' || r.ship === 'done') return no('They have gone. There is nobody left to do it to.'); q.doom = r.now + G.doom; a.body!.shell = G.shell; const area = w.map.area[w.at(Math.floor(a.x), Math.floor(a.y))];
    for (const i of w.doors) { const t = w.get(i)!, x = Math.floor(t.x), y = Math.floor(t.y); if (t.def.door!.firelock || ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, s]) => w.inside(x + p, y + s) && w.map.area[w.at(x + p, y + s)] === area)) continue; q.freed.add(i); q.held = q.held.filter((h) => h !== i); t.bolt = undefined; t.live = false; t.emagged = true; w.refreshSolid(t); w.touch(t); }
    w.alert = 'delta'; w.announce('Rogue AI', S.doom.replace('{min}', String(Math.round(G.doom / 60))).replace('{where}', w.map.areas[area - 1]?.name ?? 'core'), 'bad', 'doom', w.map.areas[area - 1]?.id); r.moment(`${a.body!.name} started a countdown.`, true); return true;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false; if (!onCamera(w, x, y)) return no('No camera covers that.');
  if (id === 'burst') { let n = 0; for (const t of [...w.near(x, y, d.range!)]) { if (!/light/i.test(t.p) || t.def.item || t.broken || t.powered === false || Math.hypot(t.x - x, t.y - y) > d.range!) continue; n++; hurtThing(w, t, { Blunt: 100 }); w.sound('sparks', t.x, t.y, 0.9, 10); for (const v of [...w.near(t.x, t.y, 1.5)]) if (v.body && !v.body.inside && !v.body.chassis && Math.hypot(v.x - t.x, v.y - t.y) < 1.5) hurtBody(w, v, d.harm!, { by: a }); } return n > 0 || no('There are no lamps there.'); }
  if (id === 'overload') {
    let best: Ent | undefined, bd = 0.9; for (const i of w.near(x, y, 1)) { if (i.holder || i.body || i.door || i.broken || i.powered === false || !w.machines.has(i.id) || /light/i.test(i.p)) continue; const n = Math.hypot(i.x - x, i.y - y); if (n < bd) { bd = n; best = i; } } if (!best) return no('There is no machine there with power in it.');
    q.fuses.push({ id: best.id, at: w.ticks(d.last as number) }); w.sound('alarm', best.x, best.y, 0.9, 14); for (const i of w.near(best.x, best.y, 6)) if (i.body) w.tell(i.id, `The ${best.def.name} howls and starts to glow.`, 'warn'); return true;
  }
  return false;
}
export function rogueTick(r: Round) {
  const w = r.w, q = r.rogue; if (!q) return; const me = w.get(q.id);
  for (const f of [...q.fuses]) if (w.tick < f.at) { const t = w.get(f.id); if (t) w.sound('sparks', t.x, t.y, 0.9, 10); } else { q.fuses.splice(q.fuses.indexOf(f), 1); const t = w.get(f.id); if (!t || t.broken) continue; const { x, y } = t; hurtThing(w, t, { Blunt: 500, Structural: 500 }); explode(w, x, y, data.gifts.overload.blast, me); }
  if (q.held.length && (r.now >= q.until || !running(w, q.id))) { for (const i of q.held) { const t = w.get(i); if (t?.bolt === 'shut' || t?.jam) bolt(w, t, false); } q.held = []; }
  if (!q.doom) return;
  if (!me || me.body!.life.state === IS_DEAD || flat(me)) { q.doom = 0; if (me) me.body!.shell = undefined; w.alert = 'green'; w.announce(`Alert level ${LEVELS.green.name}`, S.doomOff, 'info', 'doomOff'); r.moment('The AI was stopped.', true); return; }
  const left = q.doom - r.now; if (left <= G.warn) w.sound('nuke_alarm', me!.x, me!.y, 1, 200);
  if (left > 0) return; q.doom = 0; q.won = true; for (const i of w.bodies) w.happenings.push({ k: 'glare', x: w.get(i)!.x, y: w.get(i)!.y });
  for (const set of [w.bodies, w.beasts]) for (const i of [...set]) { const e = w.get(i); if (!e || e.body!.chassis || e.body!.life.state === IS_DEAD || (onBoat(w, e) && !w.raidIn) || (r.ship === 'flight' && r.aboard(e))) continue; hurtBody(w, e, { Heat: 500 }, { by: me }); }
  r.moment('The countdown ran out.', true); r.finish();
}
export const rogueOutcome = (r: Round): { head: string; text: string } | null => (r.rogue?.won ? { head: S.rogueEnd[0], text: S.rogueEnd[1] } : null);

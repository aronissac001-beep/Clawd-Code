// Things worked in the hand that belong to nobody's department: tools with more than one end, handbooks, scanners that
// beep, medipens, mousetraps, igniters and toys. Ranges, heat and damage are SS14's; what the ball says is ours.
import data from '../content/ours/gadgets.json' with { type: 'json' };
import { PROTOS } from './content.ts';
import { ROCKS, oreIn } from './salvage.ts';
import { hurtBody } from './life.ts';
import { kindOf } from './beasts.ts';
import type { Ent, World } from './world.ts';

const TOOLS = data.tools as Record<string, string[]>, BOOKS = data.books as Record<string, string>, BEEP = data.beep as Record<string, number>;
const DOES: Record<string, string> = { Screwing: 'a screwdriver', Prying: 'a crowbar', Anchoring: 'a wrench', Cutting: 'wirecutters', Pulsing: 'a multitool' };
const FIGURES = Object.keys(PROTOS).filter((p) => /^ToyFigurine/.test(p));
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };
/** What a tool is good for as it is set now. Most only have one end. */
export const toolsOf = (it: Ent | undefined): string[] => { const l = it && TOOLS[it.p]; return l ? [l[(it!.mode ?? 0) % l.length]] : it?.def.tool ?? []; };
export const everyUse = (it: Ent): string[] => TOOLS[it.p] ?? it.def.tool ?? [];

const away = (dx: number, dy: number) => { const s = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east']; return s[(Math.round((Math.atan2(dy, dx) / Math.PI) * 4) + 8) % 8]; };
/** One spark, where it lies or where whoever has it stands. */
export function spark(w: World, t: Ent, by: number) {
  if ((t.busyUntil ?? 0) > w.tick) return false; t.busyUntil = w.ticks(data.igniter.wait); const o = w.where(t), k = w.at(Math.floor(o.x), Math.floor(o.y)); w.sound('sparks', o.x, o.y, 0.6, 8); if (w.gas.ignite(k, data.igniter.heat, 50, false)) w.log(by, `lit a fire with an igniter at ${Math.floor(o.x)},${Math.floor(o.y)}`); return true;
}
/** Used in the hand. Null when it is nothing of ours. */
export function handyUse(w: World, a: Ent, t: Ent): boolean | null {
  const b = a.body!, dirty = () => { b.invVer++; b.lookVer++; }, spare = () => b.hands.indexOf(0);
  if (TOOLS[t.p]) { const l = TOOLS[t.p]; t.mode = ((t.mode ?? 0) + 1) % l.length; w.sound('click', a.x, a.y, 0.5, 5); dirty(); return tell(w, a, `It is ${DOES[l[t.mode]]} now.`); }
  if (BOOKS[t.p] || /^(HandHeldMassScanner|HandheldStationMap)/.test(t.p)) { b.ui = t.id; w.sound(BOOKS[t.p] ? 'page' : 'click', a.x, a.y, 0.3, 4); return true; }
  if (t.p === 'Igniter') return spark(w, t, a.id) && tell(w, a, 'It sparks.');
  if (/^Mousetrap/.test(t.p)) { t.on = !t.on; w.sound(t.on ? 'cuff_end' : 'click', a.x, a.y, 0.5, 6); dirty(); if (t.on) w.fields.add(t.id); return tell(w, a, t.on ? 'You set it. Put it down gently, and remember where.' : 'You let the spring down.'); }
  const reach = BEEP[t.p.replace(/Empty$/, '')];
  if (reach) {
    if ((t.busyUntil ?? 0) > w.tick) return false; t.busyUntil = w.ticks(1); let d = reach; const near = (e: Ent | undefined) => { if (e) d = Math.min(d, Math.hypot(e.x - a.x, e.y - a.y)); };
    if (/^Anomaly/.test(t.p)) for (const i of w.anomalies) near(w.get(i)); else for (const i of w.beasts) { const e = w.get(i); if (e?.body!.beast === 'revenant') near(e); }
    w.sound('beep', a.x, a.y, d < reach ? 0.7 : 0.2, 6); return tell(w, a, d >= reach ? 'It is quiet.' : d < 3 ? 'It screams. You are standing in it.' : d < reach / 3 ? 'It beeps quickly. Close.' : d < (reach * 2) / 3 ? 'It beeps. Somewhere near.' : 'It beeps slowly. A long way off.');
  }
  if (/MineralScanner/.test(t.p)) {
    if ((t.busyUntil ?? 0) > w.tick) return false; t.busyUntil = w.ticks(1); w.sound('scanner', a.x, a.y, 0.4, 5); const R = /^Advanced/.test(t.p) ? 10 : 5, x = Math.floor(a.x), y = Math.floor(a.y), best = new Map<string, [number, number, number]>();
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const d = Math.hypot(dx, dy), id = d <= R && w.inside(x + dx, y + dy) ? w.wallId(w.at(x + dx, y + dy)) : undefined; if (!id || !Object.values(ROCKS).includes(id)) continue; const o = oreIn(w, id); if (!o) continue; const n = (PROTOS[o[0]]?.name ?? 'ore').replace(/ ore$/, ''), was = best.get(n); if (!was || d < was[0]) best.set(n, [d, dx, dy]); }
    return tell(w, a, best.size ? `${[...best].sort((p, q) => p[1][0] - q[1][0]).slice(0, 4).map(([n, [d, dx, dy]]) => `${n}, ${Math.max(1, Math.round(d))} m ${away(dx, dy)}`).join('; ')}.` : 'No ore within reach of it.');
  }
  if (/^Magic\dBall$/.test(t.p)) { if ((t.busyUntil ?? 0) > w.tick) return tell(w, a, 'It is still thinking about the last one.', true); t.busyUntil = w.ticks(5); w.sound('rustle', a.x, a.y, 0.4, 5); return tell(w, a, `The ball says: ${w.rng.pick(data.ball)}`); }
  if (/^TreasureCoin/.test(t.p)) { if ((t.busyUntil ?? 0) > w.tick) return false; t.busyUntil = w.ticks(1); const up = w.rng.chance(0.5) ? 'heads' : 'tails'; w.sound('click', a.x, a.y, 0.5, 6); for (const q of w.crew()) if (Math.hypot(q.x - a.x, q.y - a.y) < 6) w.tell(q.id, `${q === a ? 'You flip the coin' : `${w.nameOf(a)} flips a coin`}: ${up}.`); return true; }
  if (t.p === 'MysteryFigureBox') { const { x, y } = a; w.remove(t); for (const p of [w.rng.pick(FIGURES), 'MysteryFigureBoxTrash']) if (PROTOS[p]) { const e = w.create(p, x, y), h = spare(); if (h >= 0) w.put(e, a, h ? 'hand1' : 'hand0'); else w.toFloor(e, x, y); } dirty(); w.sound('rustle', x, y, 0.5, 6); return true; }
  if (t.def.ammo?.proto && !t.def.gun) { // a round out of a box or a magazine, into the other hand
    if (!t.rounds) return tell(w, a, 'It is empty.', true); const h = spare(); if (h < 0) return tell(w, a, 'You need a free hand to take one out.', true); t.rounds--; w.put(w.create(t.def.ammo.proto, a.x, a.y), a, h ? 'hand1' : 'hand0'); dirty(); w.sound('click', a.x, a.y, 0.4, 4); return true;
  }
  return null;
}
/** Every tick, for a trap that is set and lying about. Small things do not get up again. */
export function trapTick(w: World, e: Ent) {
  if (!e.on || e.holder) { if (!e.on) w.fields.delete(e.id); return; } if (e.fly) return;
  for (const set of [w.bodies, w.beasts]) for (const i of set) {
    const t = w.get(i)!, b = t.body!; if (b.inside || b.eye || b.chassis || b.phase || b.life.state === 2 || Math.abs(t.x - e.x) > 0.3 || Math.abs(t.y + 0.2 - e.y) > 0.35) continue;
    e.on = false; w.touch(e); w.fields.delete(e.id); w.sound('cuff_end', e.x, e.y, 0.9, 8); hurtBody(w, t, { Blunt: data.trap.hurt * (kindOf(t)?.small ? data.trap.small : data.trap.person) }, { armour: false }); w.tell(t.id, 'SNAP. That was a mousetrap.', 'warn'); return;
  }
}
/** What a handbook or a scanner in the hand shows. */
export const handyPanel = (e: Ent): object | null => (BOOKS[e.p] ? { kind: 'book', page: BOOKS[e.p] } : null);

import { expect, test } from 'vitest';
import { act as perform } from '../sim/actions.ts';
import { begin } from '../sim/director.ts';
import { hurtBody } from '../sim/life.ts';
import type { Room } from '../sim/room.ts';
import { lawsOf, onCamera, remote } from '../sim/silicon.ts';
import { DOOR } from '../sim/world.ts';
import { Phone, clearing, room, run } from './helpers.ts';

const act = (r: Room, id: number, i: any) => perform(r.w, r.w.get(id)!, i), who = (r: Room, k: string) => [...r.round.roles.values()].filter((o) => o.k === k).map((o) => r.w.get(o.id)!);
const deep = (p: Phone) => p.raw.join('') + JSON.stringify([...p.ents.values()]), still = (r: Room) => { run(r, 2); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
function start(threat: string, crew = 24) { const r = room({ seed: 5, crew, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Ashby', 'Chef'); run(r, 5); r.round.certain = true; expect(begin(r.round, threat)).toBe(true); run(r, 3); return { r, a, b, w: r.w }; }

test('a sworn pair share their orders, and only they are told', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Ashby', 'Chef'), c = new Phone(r, 'c').join('Cy Dole', 'Passenger'); run(r, 5); r.round.certain = true; r.round.wish.clear(); r.round.wish.set(a.id, 2); r.round.wish.set(b.id, 2); r.round.wish.set(c.id, 0);
  for (const s of r.crewMinds) r.round.wish.set(s.id, 0); expect(begin(r.round, 'sworn')).toBe(true); run(r, 5); expect(a.last('role').with).toEqual(['Ben Ashby']); expect(b.last('role').with).toEqual(['Ada Quill']); expect(deep(c)).not.toMatch(/sworn/i);
  const o = r.round.roles.get(a.id)!, g = { k: 'steal' as const, item: 'HandheldCrewMonitor', hard: 1, text: 'x' }; expect(r.round.done(o, g)).toBe(false); const it = r.w.create('HandheldCrewMonitor', b.me.x, b.me.y); b.me.body!.hands[0] && r.w.toFloor(r.w.get(b.me.body!.hands[0])!, b.me.x, b.me.y); r.w.put(it, b.me, 'hand0'); expect(r.round.done(o, g)).toBe(true);
});
test('a rogue AI draws a box, and nothing it is sent reaches anybody else', () => {
  const { r, a, w } = start('rogue'), ai = who(r, 'rogue')[0], o = r.round.roles.get(ai.id)!; still(r); const laws = lawsOf(w, ai).length, box = [...w.ents.values()].find((e) => /^APC/.test(e.p) && remote(w, ai, e))!; expect(box).toBeTruthy(); const n = o.tc;
  expect(act(r, ai.id, { t: 'verb', id: box.id, v: 'ai:draw' })).toBe(true); run(r, 20 * 27); expect(o.tc).toBe(n + 10); expect(o.tally.boxes).toBe(1); expect(act(r, ai.id, { t: 'verb', id: box.id, v: 'ai:draw' })).toBe(false);
  expect(act(r, a.id, { t: 'verb', id: box.id, v: 'ai:draw' })).toBeFalsy(); expect(lawsOf(w, ai)).toHaveLength(laws); expect(deep(a)).not.toMatch(/rogue|ai:draw|Drawing it in/i);
});
test('what it buys works: lights, a machine, and every door at once', () => {
  const { r, a, w } = start('rogue'), ai = who(r, 'rogue')[0], o = r.round.roles.get(ai.id)!; still(r); o.tc = 300; for (const id of ['rogueBurst', 'rogueOverload', 'rogueLockdown']) expect(act(r, ai.id, { t: 'buy', id })).toBe(true);
  const lamp = [...w.ents.values()].find((e) => /light/i.test(e.p) && !e.def.item && !e.broken && e.powered !== false && onCamera(w, e.x, e.y))!; expect(act(r, ai.id, { t: 'power', s: 'burst', x: lamp.x, y: lamp.y })).toBe(true); expect(lamp.broken || !w.get(lamp.id)).toBe(true);
  const m = [...w.machines].map((i) => w.get(i)!).find((e) => /^Vending/.test(e.p) && e.powered !== false && onCamera(w, e.x, e.y))!; w.moveTo(a.me, m.x, m.y + 1); expect(act(r, ai.id, { t: 'power', s: 'overload', x: m.x, y: m.y })).toBe(true); run(r, 100); expect(!w.get(m.id) || m.broken).toBeTruthy(); expect(a.me.body!.life.dmg.Blunt ?? 0).toBeGreaterThan(0);
  const down = () => [...w.doors].filter((i) => w.get(i)?.bolt === 'shut').length, was = down(); expect(act(r, ai.id, { t: 'power', s: 'lockdown' })).toBe(true); run(r, 5); expect(down()).toBeGreaterThan(was + 20); run(r, 20 * 63); expect(down()).toBeLessThanOrEqual(was + 1);
});
test('the countdown opens the way to the core, and breaking the core ends it', () => {
  const { r, w } = start('rogue'), ai = who(r, 'rogue')[0]; still(r); r.round.roles.get(ai.id)!.tc = 100; expect(act(r, ai.id, { t: 'buy', id: 'rogueDoom' })).toBe(true); expect(act(r, ai.id, { t: 'power', s: 'doom' })).toBe(true); expect(w.alert).toBe('delta'); const q = r.round.rogue!; expect(q.freed.size).toBeGreaterThan(0);
  for (const i of q.freed) expect(w.opens([...w.bodies].map((b) => w.get(b)!).find((e) => e.body!.job === 'Passenger') ?? w.get([...w.bodies][0])!, w.get(i)!)).toBe(true); hurtBody(w, ai, { Blunt: 5000 }); run(r, 25); expect(q.doom).toBe(0); expect(w.alert).toBe('green'); expect(r.round.over).toBeFalsy();
});
test('left alone, the countdown ends the shift and everybody in it', () => {
  const { r, a, w } = start('rogue'), ai = who(r, 'rogue')[0]; still(r); r.round.roles.get(ai.id)!.tc = 100; act(r, ai.id, { t: 'buy', id: 'rogueDoom' }); act(r, ai.id, { t: 'power', s: 'doom' }); r.round.rogue!.doom = r.round.now + 3; run(r, 100); expect(r.round.over).toBeTruthy(); expect(r.round.over!.head).toMatch(/machine/); expect(a.me.body!.life.state).toBe(2); expect(ai.body!.life.state).toBe(0);
});
test('pirates take the money and go, if somebody at a console pays', () => {
  const { r, a, w } = start('pirates'); still(r); const q = r.round.loot!, t = [...w.ents.values()].find((e) => /^ComputerComms/.test(e.p))!, had = Object.values(w.cargo.bank).reduce((x, y) => x + y, 0); w.moveTo(a.me, t.x, t.y + 1); t.emagged = true; act(r, a.id, { t: 'tap', id: t.id }); run(r, 5);
  expect(a.last('ui')?.ransom?.ask ?? a.last('panel')?.ransom?.ask).toBe(q.ask); expect(act(r, a.id, { t: 'set', id: t.id, do: 'ransom' })).toBe(true); expect(Object.values(w.cargo.bank).reduce((x, y) => x + y, 0)).toBe(had - q.ask); expect(r.round.loot).toBeNull(); run(r, 20 * 5); expect(who(r, 'pirate')).toHaveLength(0);
});
test('if nobody pays they come, and what is carried aboard is counted', () => {
  const { r, a, w } = start('pirates'); still(r); r.round.loot!.until = 0; run(r, 25); const l = who(r, 'pirate'), q = r.round.loot!; expect(l.length).toBeGreaterThanOrEqual(2); still(r); run(r, 45); expect(q.got).toBe(0); expect(l[0].body!.name).toMatch(/^Captain /); expect(l.every((e) => e.body!.guest)).toBe(true);
  const it = w.create('IngotGold', l[0].x, l[0].y); w.toFloor(it, l[0].x, l[0].y); run(r, 45); expect(q.got).toBeGreaterThan(0); const t = [...w.ents.values()].find((e) => /^ComputerCargo/.test(e.p))!; w.moveTo(l[0], t.x, t.y + 1); const had = Object.values(w.cargo.bank).reduce((x, y) => x + y, 0), got = q.got;
  expect(act(r, a.id, { t: 'verb', id: t.id, v: 'drain' })).toBeFalsy(); expect(act(r, l[0].id, { t: 'verb', id: t.id, v: 'drain' })).toBe(true); run(r, 20 * 28); expect(Object.values(w.cargo.bank).reduce((x, y) => x + y, 0)).toBeLessThan(had * 0.3); expect(q.got).toBeGreaterThan(got + 1000);
  void DOOR; void clearing;
});

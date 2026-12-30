// Where a blow lands, what comes off, and what can be put back.
import { expect, test } from 'vitest';
import { act as perform, describe as look } from '../sim/actions.ts';
import { doll, lacks, landing, regrow, sever } from '../sim/limbs.ts';
import { heal, hurtBody, revive, wounds } from '../sim/life.ts';
import { speedFactor } from '../sim/systems.ts';
import type { Ent } from '../sim/world.ts';
import { Phone, clearing, room, run } from './helpers.ts';

function two(job = 'MedicalDoctor') {
  const r = room({ seed: 6, crew: 0 }), a = new Phone(r, 'abcdefghijkl').join('Ada Quill', job); run(r, 5); const w = r.w, me = a.me; me.body!.seat = 0; const [x, y] = clearing(r); w.moveTo(me, x, y); const t = w.spawnBody('Bo Marsh', 'Passenger', { ...me.body!.look }, x + 0.9, y);
  const act = (i: any, sec = 9) => { me.body!.nextUse = 0; const did = perform(w, me, i); run(r, sec * 20); return did; }, give = (id: string): Ent => { const h = me.body!.active, old = w.get(me.body!.hands[h]); if (old) w.remove(old); const e = w.create(id, me.x, me.y); w.put(e, me, `hand${h}`); if (/^Welder/.test(id)) e.on = true; return e; };
  return { r, w, a, me, t, act, give, of: (p: string) => [...w.ents.values()].filter((e) => e.p === p && !e.holder) };
}

test('a blow lands mostly where it was aimed, and always on somebody who cannot move', () => {
  const { w, t } = two(), at = (n: number) => { let k = 0; for (let i = 0; i < n; i++) if (landing(w, t, 'legL') === 'legL') k++; return k / n; }; expect(at(600)).toBeGreaterThan(0.75); expect(at(600)).toBeLessThan(0.95); t.body!.life.asleep = 1e9; expect(at(50)).toBe(1);
});
test('aiming changes what comes with a blow and never how much it hurts', () => {
  const { w, t } = two(), l = t.body!.life, took = (part: any) => { l.dmg = {}; l.parts = undefined; hurtBody(w, t, { Blunt: 12 }, { armour: false, part }); return wounds(t); }; for (const k of ['head', 'chest', 'armL', 'legR']) expect(took(k)).toBe(12);
  let let_go = 0; for (let i = 0; i < 80; i++) { l.dmg = {}; if (!t.body!.hands[0]) w.put(w.create('Crowbar', t.x, t.y), t, 'hand0'); hurtBody(w, t, { Blunt: 12 }, { armour: false, part: 'armR' }); if (!t.body!.hands[0]) let_go++; } expect(let_go).toBeGreaterThan(2); expect(let_go).toBeLessThan(30);
});
test('a blade takes off a limb already badly cut, never a fresh one; blunt things never do', () => {
  const { w, t } = two(), l = t.body!.life; for (let i = 0; i < 100; i++) { l.dmg = {}; l.parts = undefined; hurtBody(w, t, { Slash: 15 }, { armour: false, part: 'armL' }); } expect(l.lost).toBeUndefined();
  for (let i = 0; i < 100; i++) { l.dmg = { Blunt: 60 }; l.parts = { armL: 60 }; hurtBody(w, t, { Blunt: 15 }, { armour: false, part: 'armL' }); } expect(l.lost).toBeUndefined();
  for (let i = 0; i < 60 && !l.lost; i++) { l.dmg = { Slash: 60 }; l.parts = { armL: 60 }; hurtBody(w, t, { Slash: 15 }, { armour: false, part: 'armL' }); } expect(l.lost).toEqual(['armL']);
});
test('nobody loses their head while they can still stand', () => {
  const { w, t } = two(), l = t.body!.life; for (let i = 0; i < 100; i++) { l.dmg = { Slash: 75 }; l.parts = { head: 75 }; hurtBody(w, t, { Slash: 15 }, { armour: false, part: 'head' }); expect(l.state).toBe(0); } expect(l.lost).toBeUndefined();
});
test('one arm: what it held falls, its hand holds nothing, and the other hand carries on', () => {
  const { w, me, act, of, r } = two(); w.put(w.create('Crowbar', me.x, me.y), me, 'hand0'); me.body!.active = 0; sever(w, me, 'armR'); expect(of('Crowbar').length).toBeGreaterThan(0); expect(me.body!.active).toBe(1); me.body!.downUntil = 0; run(r, 60); me.body!.downUntil = 0;
  expect(act({ t: 'swap' }, 1)).toBe(false); expect(act({ t: 'hand', i: 0 }, 1)).toBe(false); const c = of('Crowbar').sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0]; expect(act({ t: 'tap', id: c.id }, 1)).toBe(true); expect(me.body!.hands[1]).toBe(c.id);
  sever(w, me, 'armL'); run(r, 60); me.body!.downUntil = 0; expect(act({ t: 'tap', id: c.id }, 1)).toBe(false); expect(act({ t: 'drop' }, 1)).toBe(false); expect(w.get(me.body!.hands[0])!.p).toBe('Stump'); regrow(w, me); expect(me.body!.hands).toEqual([0, 0]);
});
test('a lost leg slows, and two all but stop', () => {
  const { w, me } = two(), f = speedFactor(w, me); sever(w, me, 'legL', undefined, true); const one = speedFactor(w, me); sever(w, me, 'legR', undefined, true); expect(one).toBeLessThan(f * 0.65); expect(speedFactor(w, me)).toBeLessThan(one * 0.6);
});
test('an arm goes back on with somebody lying down, and so does a metal one', () => {
  const { w, t, act, give, me } = two(), l = t.body!.life; sever(w, t, 'armL', undefined, true); expect(look(w, me, t)).toContain('left arm is missing'); const it = give('LeftArmHuman'); expect(act({ t: 'tap', id: t.id })).toBe(false); expect(w.get(it.id)).toBeTruthy(); l.asleep = 1e9; t.body!.downUntil = 1e9;
  give('RightArmHuman'); expect(act({ t: 'tap', id: t.id })).toBe(false); give('LeftArmHuman'); for (let i = 0; i < 30 && l.lost; i++) { l.dmg = {}; act({ t: 'tap', id: t.id }); } expect(l.lost).toBeUndefined(); expect(t.body!.hands[1]).toBe(0);
  sever(w, t, 'armL', undefined, true); give('LeftArmBorg'); for (let i = 0; i < 30 && l.lost; i++) { l.dmg = {}; act({ t: 'tap', id: t.id }); } expect(l.iron).toEqual(['armL']); expect(look(w, me, t)).toContain('left arm is made of metal'); sever(w, t, 'armL'); expect(l.iron).toEqual([]);
});
test('no head, no name and no paddles; their own head and no other puts that right', () => {
  const { w, t, give, act, of } = two(), l = t.body!.life; const id = w.get(t.body!.slots.id); if (id) w.remove(id); sever(w, t, 'head'); expect(l.state).toBe(2); expect(w.nameOf(t)).toBe('Unknown'); l.dmg = {}; expect(revive(w, t)).toBe(false);
  const own = of('HeadHuman')[0]; expect(own.label).toBe('Bo Marsh'); give('HeadHuman'); expect(act({ t: 'tap', id: t.id })).toBe(false); const h = give('HeadHuman'); h.mind = t.id; for (let i = 0; i < 30 && l.lost; i++) act({ t: 'tap', id: t.id }); expect(l.lost).toBeUndefined(); l.dmg = {}; expect(revive(w, t)).toBe(true);
});
test('the figure on the screen forgets a wound once it is treated', () => {
  const { w, t } = two(); hurtBody(w, t, { Blunt: 40 }, { armour: false, part: 'legL' }); expect(doll(t)![5]).toBeGreaterThan(1); heal(w, t, { Blunt: -40 }); expect(doll(t)!.every((n) => !n)).toBe(true); expect(lacks(t, 'legL')).toBe(false);
});
test('a phone is told about its own parts, and may only aim at parts there are', () => {
  const { r, a, act, me } = two(); expect(act({ t: 'zone', z: '__proto__' }, 0)).toBe(false); expect(act({ t: 'zone', z: 'legR' }, 0)).toBe(true); hurtBody(r.w, me, { Blunt: 30 }, { armour: false, part: 'armR' }); run(r, 10); const m: any = a.last('me'); expect(m.zone).toBe('legR'); expect(m.parts[2]).toBeGreaterThan(0);
});

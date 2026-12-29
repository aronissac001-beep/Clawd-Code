import { expect, test } from 'vitest';
import { Phone, room, run } from './helpers.ts';
import { Room } from '../sim/room.ts';

const shift = (seed: number, min: number, o: object = {}) => { const r = room({ seed, crew: 14, solo: true, ...o } as any), a = new Phone(r, 'ada'); a.join('Ada Quill', 'Janitor'); run(r, 1200 * min); return { r, a }; };
const digest = (r: Room) => [...r.w.ents.values()].map((e) => `${e.id}${e.p}${e.x.toFixed(4)},${e.y.toFixed(4)},${e.holder}${e.body ? JSON.stringify([e.body.life.dmg, e.body.hands]) : ''}`).join('|');

test('a shift put away comes back with everybody and everything where it was', () => {
  const { r } = shift(7, 4), text = r.put('b1'), q = Room.take(text, 'b1')!; expect(digest(q)).toBe(digest(r)); expect(q.w.tick).toBe(r.w.tick); expect([...q.w.gas.moles]).toEqual([...r.w.gas.moles]); expect(q.w.under).toEqual(r.w.under);
  expect(q.round.roles.size).toBe(r.round.roles.size); expect(q.crewMinds.map((m) => m.name)).toEqual(r.crewMinds.map((m) => m.name)); expect(q.crewMinds.map((m) => m.mind.mem.facts.size)).toEqual(r.crewMinds.map((m) => m.mind.mem.facts.size));
  const e = [...q.w.ents.values()].find((t) => t.p === 'Human')!, m = q.crewMinds[0].mind; expect(e.def).toBe([...r.w.ents.values()].find((t) => t.p === 'Human')!.def); expect(typeof m.nature.weight('duty')).toBe('number'); expect(q.crewMinds[0].mind.body).toBe(q.crewMinds[0]);
  expect(Room.take(Room.take(text, 'b1')!.put('b1'), 'b1')!.put('b1')).toBe(Room.take(text, 'b1')!.put('b1')); // and again, word for word
});
test('putting it away changes nothing about the one that goes on', () => { const a = shift(5, 2).r, b = shift(5, 2).r; a.put('b'); run(a, 1200); run(b, 1200); expect(digest(a)).toBe(digest(b)); });
test('two copies of one save play out alike, and the crew go on working', () => {
  for (const [seed, min, o] of [[11, 5, {}], [3, 9, { mode: 'short' }], [21, 7, { threat: 'cult' }], [4, 6, { threat: 'xeno' }]] as [number, number, object][]) {
    const { r } = shift(seed, min, o), text = r.put('b'), p = Room.take(text, 'b')!, q = Room.take(text, 'b')!, was = new Map([...p.w.bodies].map((i) => [i, [p.w.get(i)!.x, p.w.get(i)!.y]])); for (let i = 0; i < 1200; i++) { p.tick(); q.tick(); } expect(digest(p)).toBe(digest(q));
    expect([...was].filter(([i, [x, y]]) => { const e = p.w.get(i); return e && Math.hypot(e.x - x, e.y - y) > 1; }).length, `seed ${seed}`).toBeGreaterThan(4);
  }
}, 180_000);
test('the player is let back into their own body, with what they carried and nothing told that they should not know', () => {
  const { r, a } = shift(9, 3), me = a.me, hands = me.body!.hands.slice(), q = Room.take(r.put('b'), 'b')!, b = new Phone(q, 'ada'); run(q, 40); expect(b.last('welcome')).toMatchObject({ id: me.id, name: 'Ada Quill', job: 'Janitor' }); const now = q.w.get(me.id)!; expect(now.body!.hands).toEqual(hands); expect(q.crewMinds.some((m) => m.id === me.id)).toBe(false);
  const said = JSON.stringify(b.got); for (const [id] of q.round.roles) if (id !== me.id) expect(said).not.toContain(`"id":${id},"k"`); expect(b.last('role')?.goals ?? []).toEqual([]);
});
test('a save from another build is refused, and so is rubbish', () => { const { r } = shift(2, 0.2), t = r.put('one'); expect(Room.take(t, 'two')).toBeNull(); expect(Room.take('{"tag":', 'one')).toBeNull(); expect(Room.take('null', 'one')).toBeNull(); });

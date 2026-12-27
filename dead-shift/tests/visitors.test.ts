import { expect, test } from 'vitest';
import { act as perform } from '../sim/actions.ts';
import { begin } from '../sim/director.ts';
import { startEvent } from '../sim/events.ts';
import { GIFTS, teach } from '../sim/gifts.ts';
import { hurtBody } from '../sim/life.ts';
import { spawnBeast } from '../sim/beasts.ts';
import { onCamera } from '../sim/silicon.ts';
import { bolt } from '../sim/wires.ts';
import type { Room } from '../sim/room.ts';
import { Phone, clearing, meet, room, run } from './helpers.ts';

const DEAD = 2, act = (r: Room, id: number, i: any) => perform(r.w, r.w.get(id)!, i), power = (r: Room, id: number, s: string, t?: { x: number; y: number }) => act(r, id, { t: 'power', s, x: t?.x, y: t?.y });
const still = (r: Room) => { run(r, 2); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
const who = (r: Room, k: string) => [...r.round.roles.values()].filter((o) => o.k === k).map((o) => r.w.get(o.id)!);
/** Two people on their own phones, one of whom has been made into something. */
function pair(threat: string, crew = 24) {
  const r = room({ seed: 5, crew, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Ashby', 'Chef'); run(r, 5); r.round.certain = true; r.round.wish.clear(); r.round.wish.set(a.id, 2); r.round.skip.set(b.id, ['ling', 'thief', 'wizard', 'ninja', 'clone', 'skeleton']); r.round.story.force = threat; expect(begin(r.round, threat)).toBe(true); r.round.story.force = 'calm'; run(r, 6); still(r); return { r, a, b, w: r.w };
}
const deep = (p: Phone) => p.raw.join('') + JSON.stringify([...p.ents.values()]);

test('the thief hears of it alone, and what lies beside the beacon counts', () => {
  const { r, a, b, w } = pair('thief'), t = who(r, 'thief')[0]; expect(t).toBeTruthy(); const p = [a, b].find((q) => q.id === t.id) ?? a, other = p === a ? b : a;
  if (p.id === t.id) expect(p.last('role').k).toBe('thief'); expect(deep(other)).not.toMatch(/thief|Thief|beacon/i); const o = r.round.roles.get(t.id)!; o.goals = [{ k: 'take', item: '^RubberStamp', n: 2, hard: 1, text: 'x' }];
  const [x, y] = clearing(r); w.moveTo(t, x, y); const bag = [...w.ents.values()].find((e) => e.p === 'ThiefBeacon')!; expect(w.owner(bag)).toBe(t); w.toFloor(bag, x, y); o.beacon = bag.id; expect(r.round.done(o, o.goals[0])).toBe(false); for (let i = 0; i < 2; i++) w.toFloor(w.create('RubberStampApproved', x, y), x + 0.5, y); expect(r.round.done(o, o.goals[0])).toBe(true);
});
test('a changeling eats somebody, takes their face, and nothing sent says so', () => {
  const { r, a, b, w } = pair('ling'), g = a.me.body!.gifts!; expect(g?.kind).toBe('ling'); meet(r, a, b); run(r, 4); expect(power(r, a.id, 'devour', b.me)).toBe(false);
  hurtBody(w, b.me, { Blunt: 500 }); run(r, 2); expect(b.me.body!.life.state).toBe(DEAD); b.me.body!.slots.outer && w.remove(w.get(b.me.body!.slots.outer)!); w.moveTo(b.me, a.me.x + 1, a.me.y); expect(power(r, a.id, 'devour', b.me)).toBe(true); run(r, 20 * 13); expect(g.forms.map((f) => f.name)).toContain('Ben Ashby'); expect(b.me.body!.eaten).toBe(true); expect(r.round.roles.get(a.id)!.tally.eat).toBe(1);
  const c = new Phone(r, 'c').join('Cy Dole', 'Passenger'); run(r, 5); w.moveTo(w.get(c.id)!, a.me.x - 1, a.me.y); act(r, a.id, { t: 'power', s: 'become:Ben Ashby' }); run(r, 20 * 5); expect(a.me.body!.guise?.name).toBe('Ben Ashby'); c.raw.length = 0; run(r, 30); const seen = c.ents.get(a.id)!; expect(JSON.stringify(seen)).not.toMatch(/Ada Quill/); expect(deep(c)).not.toMatch(/"gf"|changeling|devour|guise/i);
});
test('a changeling that dies can lie there and get up again', () => {
  const { r, a, w } = pair('ling'); hurtBody(w, a.me, { Blunt: 500 }); run(r, 3); expect(a.me.body!.life.state).toBe(DEAD); expect(power(r, a.id, 'stasis')).toBe(true); run(r, 20 * 95); expect(a.me.body!.life.state).toBe(0);
});
test('the arm blade cannot be put down, given away or lost, and goes when they say so', () => {
  const { r, a, b, w } = pair('ling'); teach(a.me, 'armblade'); meet(r, a, b); expect(power(r, a.id, 'armblade')).toBe(true); const it = w.get(a.me.body!.hands[a.me.body!.active])!; expect(it.p).toBe('Armblade'); act(r, a.id, { t: 'drop' }); expect(w.get(it.id)!.holder).toBe(a.id); w.put(it, w.get(a.me.body!.slots.back)!, 'store'); expect(it.holder).toBe(a.id); w.toFloor(it, a.me.x, a.me.y); expect(it.holder).toBe(a.id);
  run(r, 50); expect(power(r, a.id, 'armblade')).toBe(true); expect(w.get(it.id)).toBeUndefined();
});
test('a second copy of somebody turns up, and nobody is told which is which', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'); run(r, 5); expect(begin(r.round, 'clone')).toBe(true); run(r, 10); const c = who(r, 'clone')[0], first = [...r.w.bodies].map((i) => r.w.get(i)!).find((e) => e !== c && e.body!.name === c.body!.name)!; expect(first).toBeTruthy(); expect(c.body!.look).toEqual(first.body!.look); expect(r.w.wornId(c)?.idName).toBe(r.w.wornId(first)?.idName);
  still(r); w2(r, a, c); expect(deep(a)).not.toMatch(/clone|"guest"/i); hurtBody(r.w, first, { Blunt: 500 }); run(r, 2); const o = r.round.roles.get(c.id)!; expect(r.round.done(o, o.goals[0])).toBe(true);
});
const w2 = (r: Room, a: Phone, e: { x: number; y: number }) => { r.w.moveTo(a.me, e.x, e.y); run(r, 30); };
test('a wizard comes dressed for it, and every spell does what it says', () => {
  const { r, a, b, w } = pair('wizard'), e = who(r, 'wizard')[0], me = e.id; expect(w.get(e.body!.slots.outer)!.p).toMatch(/Wizard/); expect(w.get(e.body!.slots.head)!.p).toMatch(/Wizard/); if (a.id === me) expect(a.last('role').k).toBe('wizard'); for (const id of ['fireball', 'smite', 'slip', 'repulse', 'wall', 'smoke', 'blink', 'jaunt', 'swap', 'knock']) teach(e, id);
  const [x, y] = clearing(r); w.moveTo(e, x, y); w.moveTo(b.me, x + 1, y); run(r, 2); expect(power(r, me, 'slip', b.me)).toBe(true); run(r, 2); expect(b.me.body!.downUntil).toBeGreaterThan(w.tick); run(r, 40); w.moveTo(e, x, y); w.moveTo(b.me, x + 1, y); expect(power(r, me, 'swap', b.me)).toBe(true); expect([Math.floor(e.x), Math.floor(b.me.x)]).toEqual([Math.floor(x) + 1, Math.floor(x)]);
  expect(power(r, me, 'jaunt')).toBe(true); expect(e.body!.phase).toBeGreaterThan(w.tick); run(r, 4); expect(b.ents.has(me)).toBe(false); run(r, 20 * 14); expect(e.body!.phase || 0).toBeLessThanOrEqual(w.tick); expect(w.blocked(Math.floor(e.x), Math.floor(e.y))).toBe(false);
  w.moveTo(e, x, y); w.moveTo(b.me, x + 1, y); expect(power(r, me, 'smite', b.me)).toBe(true); run(r, 2); expect(b.me.body!.life.state).toBe(DEAD); const n = w.ents.size; expect(power(r, me, 'wall')).toBe(true); expect(w.ents.size).toBeGreaterThan(n); expect([...w.ents.values()].some((q) => /WallForce/.test(q.p) && w.blocked(Math.floor(q.x), Math.floor(q.y)))).toBe(true); run(r, 20 * 25); expect([...w.ents.values()].some((q) => /WallForce/.test(q.p))).toBe(false);
});
test('a ball of fire goes where it is sent and bursts', () => { const { r, b, w } = pair('wizard'), e = who(r, 'wizard')[0]; teach(e, 'fireball'); const [x, y] = clearing(r); w.moveTo(e, x, y); w.moveTo(b.me, x + 2, y); run(r, 2); expect(power(r, e.id, 'fireball', b.me)).toBe(true); run(r, 30); expect(b.me.body!.life.dmg.Heat ?? 0).toBeGreaterThan(5); });
test('a cloaked ninja is not sent to anybody who could not make them out', () => {
  const { r, b, w } = pair('ninja'), e = who(r, 'ninja')[0], [x, y] = clearing(r); w.moveTo(e, x, y); w.moveTo(b.me, x + 2.9, y); w.moveTo(b.me, x + 1, y); run(r, 5); expect(b.ents.has(e.id)).toBe(true); expect(power(r, e.id, 'cloak')).toBe(true); const far = [...w.map.area].findIndex((v, k) => v === w.map.area[w.at(Math.floor(x), Math.floor(y))] && Math.abs((k % w.w) - x) + Math.abs(Math.floor(k / w.w) - y) > 5 && Math.hypot((k % w.w) - x, Math.floor(k / w.w) - y) < 8 && !w.blocked(k % w.w, Math.floor(k / w.w))); if (far >= 0) { w.moveTo(b.me, (far % w.w) + 0.5, Math.floor(far / w.w) + 0.5); run(r, 10); expect(b.ents.has(e.id)).toBe(false); }
  hurtBody(w, e, { Blunt: 5 }, { by: b.me }); run(r, 2); expect(e.body!.cloak).toBe(false);
});
test('the gloves force a door, and the count goes up', () => { const { r, w } = pair('ninja'), e = who(r, 'ninja')[0], d = [...w.doors].map((i) => w.get(i)!).find((q) => /^AirlockSecurity/.test(q.p) && q.powered && !q.bolt)!; const s = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [d.x + a, d.y + b]).find(([a, b]) => !w.blocked(Math.floor(a), Math.floor(b)))!; w.moveTo(e, s[0], s[1]); run(r, 2); expect(power(r, e.id, 'gloves', d)).toBe(true); run(r, 60); expect(r.round.roles.get(e.id)!.tally.doors).toBe(1); });
test('the revenant is nowhere in what the living are sent, until it does something', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'); run(r, 5); still(r); const w = r.w, [x, y] = clearing(r); w.moveTo(a.me, x, y); const g = spawnBeast(w, 'revenant', x + 1, y); run(r, 30); expect(w.get(g.id)).toBeTruthy(); expect(a.ents.has(g.id)).toBe(false); expect(deep(a)).not.toMatch(/revenant/i); const was = g.body!.wits!.sac; expect(was).toBeGreaterThan(0); hurtBody(w, a.me, { Blunt: 120 }); g.body!.ghost!.seen = w.tick + 400; run(r, 4); expect(a.me.body!.life.state).not.toBe(0);
});
test('a locker that forgot where it was gives up what is put in it somewhere else', () => { const r = room({ seed: 5, crew: 24, threat: 'calm' }); run(r, 2); expect(startEvent(r.w, r.round, 'locker')).toBe(true); const l = [...r.w.ents.values()].find((e) => e.locker?.warp)!, [x, y] = [l.x, l.y]; l.locker!.open = true; r.w.toFloor(r.w.create('RubberStampApproved', x, y), x, y); const a = r.w.crew()[0]; r.w.moveTo(a, x + 0.9, y); act(r, a.id, { t: 'verb', id: l.id, v: 'locker' }); expect(l.locker!.warp).toBe(false); expect((l.items ?? []).length).toBe(0); expect([...r.w.ents.values()].filter((e) => e.locker?.warp).length).toBe(1); });
test('paperwork changes what jobs are open, and the virus opens the doors of a department', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm' }); run(r, 2); const was = JSON.stringify(r.w.map.slots); expect(startEvent(r.w, r.round, 'bureau')).toBe(true); expect(JSON.stringify(r.round.slots)).not.toBe(was); expect(JSON.stringify(r.w.map.slots)).toBe(was); const n = [...r.w.doors].filter((i) => r.w.get(i)!.bolt === 'open').length; expect(startEvent(r.w, r.round, 'greytide')).toBe(true); expect([...r.w.doors].filter((i) => r.w.get(i)!.bolt === 'open').length).toBeGreaterThan(n + 2);
  const stuck = [...r.w.doors].map((i) => r.w.get(i)!).find((d) => d.jam)!; expect(bolt(r.w, stuck, true)).toBe(false); expect(bolt(r.w, stuck, false)).toBe(true); run(r, 20 * 12); expect(stuck.bolt).toBeUndefined(); expect(stuck.door!.state).toBe(0);
});
test('the machine in the ceiling goes round letting go of jammed doors', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm', solo: true }), w = r.w; new Phone(r, 'a').join('Ada Quill', 'Botanist'); run(r, 60); r.round.events.next = r.round.events.rocks = 1e9; startEvent(w, r.round, 'greytide'); const jammed = () => [...w.doors].map((i) => w.get(i)!).filter((d) => d.jam), n = jammed().length; expect(n).toBeGreaterThan(2); run(r, 20 * 120); expect(jammed().length).toBeLessThan(n); expect(jammed().filter((d) => onCamera(w, d.x, d.y + 0.01))).toEqual([]);
}, 60000);
test('every trick on offer exists, and every forced round starts', () => { expect(Object.keys(GIFTS).length).toBeGreaterThan(20); for (const t of ['thief', 'ling', 'wizard', 'clone', 'skeleton', 'ninja', 'spaceLing', 'revenant']) { const r = room({ seed: 11, crew: 24, threat: t }); new Phone(r, 'a').join('Ada Quill', 'Janitor'); run(r, 20 * 90); expect(t === 'revenant' ? r.w.beasts.size : [...r.round.roles.values()].filter((o) => o.k).length, t).toBeGreaterThan(0); } });
test('a morgue drawer slides out and takes a body in; the crematorium ends a changeling for good', () => {
  const { r, a, b, w } = pair('ling'), find = (p: string) => [...w.ents.values()].find((e) => e.p === p)!; hurtBody(w, a.me, { Blunt: 500 }); hurtBody(w, b.me, { Blunt: 500 }); run(r, 3);
  const c = new Phone(r, 'c').join('Cy Dole', 'Passenger'), me = w.get(c.id)!; run(r, 3); const use = (l: any, v: string) => { w.moveTo(me, l.x + 1, l.y + 1); return act(r, c.id, { t: 'verb', id: l.id, v }); };
  const m = find('Morgue'); expect(use(m, 'locker')).toBe(true); expect(w.blocked(Math.floor(m.x), Math.floor(m.y))).toBe(true); w.moveTo(b.me, m.x, m.y + 1); use(m, 'locker'); expect(b.me.body!.inside).toBe(m.id); use(m, 'locker'); expect(b.me.body!.inside).toBe(0); expect(b.me.y).toBeCloseTo(m.y + 1);
  const l = find('Crematorium'); expect(use(l, 'cremate')).toBe(false); use(l, 'locker'); w.moveTo(a.me, l.x, l.y + 1); power(r, a.id, 'stasis'); use(l, 'locker'); expect(a.me.body!.inside).toBe(l.id); expect(use(l, 'cremate')).toBe(true); run(r, 20); expect(use(l, 'locker')).toBe(false); run(r, 20 * 5);
  expect(a.me.body!.ash).toBe(true); expect(l.locker!.open).toBe(true); expect([...w.near(l.x, l.y + 1, 1)].some((e) => e.p === 'Ash')).toBe(true); run(r, 20 * 95); expect(a.me.body!.life.state).toBe(DEAD); expect(a.me.body!.hands.some((h) => h)).toBe(false);
});

import { expect, test } from 'vitest';
import { Rng } from '../sim/rng.ts';
import { Phone, clearing, meet, room, run } from './helpers.ts';
import { PROTOS } from '../sim/content.ts';
import { KINDS, enlighten, outside, pests, power, spawnBeast, vacant } from '../sim/beasts.ts';
import { begin } from '../sim/director.ts';
import { hurtBody as hurt } from '../sim/life.ts';
import { startEvent } from '../sim/events.ts';

const three = (o = {}, jobs = ['Passenger', 'Botanist', 'Captain']) => { const r = room({ crew: 3, threat: 'calm', ...o }); r.round.events.next = r.round.events.rocks = 1e9; r.round.story.next = 1e9; const [a, b, c] = ['Ann A', 'Bob B', 'Cat C'].map((n, i) => new Phone(r, n).join(n, jobs[i])); run(r, 5); return { r, w: r.w, a, b, c }; };
const kinds = (w: ReturnType<typeof three>['w']) => [...w.beasts].map((i) => w.get(i)!.body!.beast!);

test('creatures have the strength their source gives them', () => {
  expect([KINDS.dragon.crit, KINDS.dragon.dead, KINDS.dragon.run]).toEqual([450, 500, 5]); expect(KINDS.dragon.bite).toEqual({ Piercing: 15, Slash: 15 }); expect(KINDS.carp.dead).toBe(40); expect(KINDS.ratKing.dead).toBe(200); expect(KINDS.hunter.dead).toBe(60); expect(KINDS.mouse.crit).toBeLessThan(KINDS.mouse.dead + 1);
});
test('animals are not crew: nobody counts them, and pets come with the station', () => {
  const { w } = three(); expect(kinds(w)).toEqual(expect.arrayContaining(['corgi', 'cat', 'fox', 'parrot'])); const n = w.bodies.size; spawnBeast(w, 'mouse', 50, 25); expect(w.bodies.size).toBe(n);
});
test('a horde bursts out of one vent after a warning that names the place', () => {
  const { r, w, a } = three(); expect(startEvent(w, r.round, 'spiders')).toBe(true); const before = w.beasts.size; run(r, 20 * 3); expect(w.beasts.size).toBe(before); run(r, 20 * 20); expect(w.beasts.size - before).toBeGreaterThanOrEqual(4); expect(w.beasts.size - before).toBeLessThanOrEqual(8); expect(a.raw.join('\n')).toMatch(/vents near/);
});
test('ordinary vermin come from many vents and stay out of the way', () => { const { r, w } = three(); let n = 0; for (let i = 0; i < 20 && !n; i++) n = pests(w, 'mice', new Rng(5)); expect(n).toBeGreaterThan(0); expect(kinds(w).some((k) => /mouse/.test(k))).toBe(true); });
test('something wild bites whoever it can see, and dies of being hit', () => {
  const { r, w, a } = three(); const e = spawnBeast(w, 'carp', a.me.x + 2, a.me.y); run(r, 20 * 8); const d = a.me.body!.life.dmg; expect((d.Slash ?? 0) + (d.Blunt ?? 0)).toBeGreaterThan(5); hurt(w, e, { Blunt: 60 }); run(r, 25); expect(e.body!.life.state).toBe(2);
});
test('the rat king eats to raise rats, and they serve him', () => {
  const { r, w, a } = three(); w.moveTo(a.me, 20, 8); const k = spawnBeast(w, 'ratKing', 50.5, 25.5); k.body!.life.food = 200; expect(power(w, k, 'army')).not.toBe(false); run(r, 60); const l = [...w.beasts].map((i) => w.get(i)!).filter((e) => e.body!.wits!.boss === k.id); expect(l.length).toBeGreaterThan(0); expect(k.body!.life.food).toBeLessThan(200);
});
test('killing a dragon lets out whoever it swallowed and closes its rifts', () => {
  const { r, w, b } = three(); const d = spawnBeast(w, 'dragon', 50.5, 25.5); d.body!.played = true; run(r, 2); power(w, d, 'rift'); run(r, 30); expect(w.rifts.size).toBe(1); w.moveTo(b.me, 51, 25.5); b.me.body!.life.dmg.Blunt = 120; run(r, 45); power(w, d, 'devour'); run(r, 20 * 5); expect(b.me.body!.inside).toBe(d.id);
  hurt(w, d, { Blunt: 900 }); run(r, 45); expect(d.body!.life.state).toBe(2); expect(b.me.body!.inside).toBe(0); expect(w.rifts.size).toBe(0);
});
test('the dead can come back as a creature, know only that, and are not told who anybody is', () => {
  const { r, w, a, b } = three(); expect(begin(r.round, 'dragon')).toBe(true); a.me.body!.life.dmg.Blunt = 400; run(r, 45); expect(a.me.body!.life.state).toBe(2); run(r, 45);
  expect(b.raw.join('\n')).not.toMatch(/"free"/); const free = a.last('ship').free as [string][]; expect(free.map((q) => q[0])).toContain('dragon'); const old = a.me.id;
  a.tell({ t: 'take', k: 'dragon' }); run(r, 25); expect(a.me.id).not.toBe(old); expect(a.me.body!.beast).toBe('dragon'); expect(a.last('role').side.k).toBe('beast'); expect(a.last('me').bt.k).toBe('dragon'); expect(b.raw.join('\n')).not.toMatch(/"played"|"patience"/);
  const x = a.me.x; expect(vacant(w).some((e) => e.id === a.me.id)).toBe(false); a.act({ t: 'power', s: 'rift' } as any); run(r, 10); expect(a.me.x).toBeCloseTo(x, 0);
});
test('waking up gives a few animals a voice', () => { const { r, w } = three(); const n = enlighten(w, new Rng(5)); expect(n).toBeGreaterThan(0); expect(vacant(w).length).toBeGreaterThan(0); });
test('the same seed gives the same creatures in the same places', () => { const go = () => { const { r, w } = three({ seed: 77 }); begin(r.round, 'ratKing'); startEvent(w, r.round, 'slimes'); run(r, 20 * 40); return JSON.stringify([...w.beasts].map((i) => { const e = w.get(i)!; return [e.body!.beast, e.x, e.y, e.body!.life.dmg]; })); }; expect(go()).toBe(go()); }, 40_000);

test('what arrives from outside can reach the station, and a dragon shut out eats its way in', () => {
  const { r, w } = three(), end = [...Array(w.h).keys()].find((y) => y > 2 && w.wallId(w.at(0, y)) && !PROTOS[w.wallId(w.at(0, y))!]) ?? w.h;
  for (let i = 0; i < 60; i++) expect(outside(w, new Rng(i))[1]).toBeLessThan(end);
  const area = w.map.areas.findIndex((a) => a.id === 'hallS') + 1; let k = 0; // a bit of wall with a corridor beside it
  for (let q = w.w + 1; q < end * w.w && !k; q++) if (w.map.area[q] === area && !w.blocked(q % w.w, Math.floor(q / w.w)) && /^Wall/.test(w.wallId(q - w.w) ?? '')) k = q;
  const d = spawnBeast(w, 'dragon', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); d.body!.played = true; d.dir = 1; expect(power(w, d, 'devour')).toBe(true); run(r, 150); expect(w.wallId(k - w.w)).toBeTruthy(); run(r, 70); expect(w.wallId(k - w.w)).toBeFalsy();
});

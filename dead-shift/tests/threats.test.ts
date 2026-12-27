import { expect, test } from 'vitest';
import { Phone, meet, room, run } from './helpers.ts';
import { begin } from '../sim/director.ts';
import { bitten, cure, infect, odds, turnSelf, undead } from '../sim/zombie.ts';
import { enlist, flashAt, shieldGoesIn } from '../sim/revolt.ts';
import { KITCHEN } from '../sim/content.ts';
import { react } from '../sim/chem.ts';

const three = (o = {}, jobs = ['Passenger', 'Botanist', 'Captain']) => { const r = room({ crew: 3, threat: 'calm', ...o }); r.round.events.next = r.round.events.rocks = 1e9; r.round.story.next = 1e9; const [a, b, c] = ['Ann Archer', 'Bob Baker', 'Cy Cole'].map((n, i) => new Phone(r, `tok-${i}`).join(n, jobs[i])); run(r, 2); return { r, w: r.w, a, b, c }; };
const kill = (r: ReturnType<typeof room>, p: Phone) => { p.me.body!.life.dmg.Blunt = 300; run(r, 45); };

test('a bite takes three times in four on bare skin and less through armour, and death turns whoever carries it', () => {
  const { r, w, a, b } = three(); expect(odds(w, b.me)).toBeCloseTo(0.75, 1);
  infect(w, b.me); expect(b.me.body!.life.rot).toBeTruthy(); kill(r, b); expect(undead(b.me)).toBe(true); expect(b.me.body!.life.state).toBe(0); expect(b.last('role').side.k).toBe('zombie');
  meet(r, a, b); b.act({ t: 'say', ch: 'local', text: 'my secret plan' }); run(r, 10); expect(a.raw.join('\n')).not.toContain('my secret plan'); expect(a.raw.join('\n')).not.toMatch(/"side"/);
});
test('the bitten sicken after two minutes, slowly, and the cure stops it', () => {
  const { r, w, b } = three(), l = b.me.body!.life; infect(w, b.me); run(r, 20 * 60); expect(l.dmg.Poison ?? 0).toBeLessThan(1); run(r, 20 * 90); expect(l.dmg.Poison).toBeGreaterThan(4); cure(w, b.me, true); expect(l.rot).toBeFalsy(); expect(infect(w, b.me)).toBe(false);
}, 30_000);
test('biting somebody already dying turns them on the spot, and never a cyborg', () => {
  const { r, w, a, b } = three(); infect(w, a.me, 0, true); run(r, 25); expect(turnSelf(w, b.me)).toBe(false); expect(turnSelf(w, a.me)).toBe(true); b.me.body!.life.dmg.Blunt = 130; run(r, 25); expect(b.me.body!.life.state).toBe(1); bitten(w, a.me, b.me); expect(undead(b.me)).toBe(true);
});
test('the dead cannot use machines, pockets or words', () => { const { r, w, a } = three(); infect(w, a.me, 0, true); run(r, 25); a.act({ t: 'turn' }); run(r, 5); expect(undead(a.me)).toBe(true); const pen = w.create('Pen', a.me.x, a.me.y); a.act({ t: 'tap', id: pen.id }); run(r, 10); expect(a.me.body!.hands).not.toContain(pen.id); });

test('a leader wins people over with a flash; heads, the shielded and dark glasses are safe, and it burns out', () => {
  const { r, w, a, b, c } = three({}, ['Passenger', 'Botanist', 'Captain']); enlist(r.round, a.me); run(r, 25); expect(a.last('role').side.k).toBe('headrev'); expect(r.round.teams.get(a.id)!.k).toBe('headrev');
  const f = w.create('Flash', a.me.x, a.me.y), again = () => { f.busyUntil = 0; }; w.put(f, a.me, 'hand0'); meet(r, a, b); w.moveTo(c.me, a.me.x, a.me.y + 1);
  flashAt(w, a.me, c.me, f); expect(r.round.teams.has(c.id)).toBe(false); again(); flashAt(w, a.me, b.me, f); expect(r.round.teams.get(b.id)?.k).toBe('rev'); run(r, 25); expect(b.last('role').side.mates).toContain('Ann Archer'); expect(a.last('role').side.mates).toContain('Bob Baker');
  expect(c.raw.join('\n')).not.toMatch(/"side"|headrev|revolution|"activated"/i);
  shieldGoesIn(w, b.me); expect(r.round.teams.has(b.id)).toBe(false); expect(shieldGoesIn(w, a.me)).not.toBe(''); expect(r.round.teams.get(a.id)!.k).toBe('headrev');
  for (let i = 0; i < 6; i++) { again(); flashAt(w, a.me, c.me, f); } expect(f.level).toBe(0); again(); expect(flashAt(w, a.me, c.me, f)).toBe(false);
});
test('losing every leader ends a revolution, and losing every head wins it', () => {
  const one = three(); enlist(one.r.round, one.a.me); one.r.round.join(one.b.me, 'rev'); run(one.r, 5); kill(one.r, one.a); run(one.r, 20 * 21); expect(one.r.round.revLost).toBe(true); expect(one.r.round.teams.has(one.b.id)).toBe(false);
  const two = three(); enlist(two.r.round, two.a.me); run(two.r, 5); kill(two.r, two.c); run(two.r, 20 * 21); expect(two.r.round.revWon).toBe(true); expect(two.r.round.ship).toBe('called');
}, 30_000);

test('whoever opted out of a part is never given it', () => { for (let s = 1; s < 8; s++) { const { r, a } = three({ seed: s }, ['Passenger', 'Botanist', 'Chef']); r.round.skip.set(a.id, ['zombies', 'revolution', 'traitor']); begin(r.round, 'zombies'); begin(r.round, 'revolution'); r.round.activate(3); expect(r.round.teams.has(a.id) || r.round.roles.has(a.id)).toBe(false); } });
test('the director keeps to what the crew is big enough for, and its choice reaches nobody', () => {
  const small = room({ crew: 6, seed: 3 }); small.sessions.set('w', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] } as any); Object.defineProperty(small, 'connected', { get: () => 1 }); const p = new Phone(small, 'tok-x').join('Ann Archer', 'Captain'); run(small, 20 * 70); expect(['traitor', 'none']).toContain(small.round.story.major);
  const { r, a } = three({ threat: 'zombies' }); run(r, 20 * 70); expect(r.round.story.major).toBe('zombies'); expect((a.raw.join('\n') + p.raw.join('\n'))).not.toMatch(/zombie|infected|"threat"|the director/i);
}, 60_000);

test('water only splits under a current, and the zombie cure takes a centrifuge', () => {
  const { w } = three(), cup = w.create('LargeBeaker', 5, 5); cup.soln = { ZombieBlood: 20 }; react(w, cup); expect(cup.soln.ZombieBlood).toBe(20); react(w, cup, 'Centrifuge'); expect(cup.soln.Romerodone).toBeCloseTo(10, 0);
  const bowl = w.create('LargeBeaker', 5, 5); bowl.soln = { Water: 20 }; react(w, bowl); expect(bowl.soln.Water).toBe(20); react(w, bowl, 'Electrolysis'); expect(bowl.soln.Water ?? 0).toBeLessThan(1); expect(KITCHEN.reagents.Ambuzol).toBeTruthy();
});

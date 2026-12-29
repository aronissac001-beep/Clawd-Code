import { expect, test } from 'vitest';
import data from '../content/ours/rites.json' with { type: 'json' };
import { act as perform, channelsFor, verbsFor } from '../sim/actions.ts';
import { begin } from '../sim/director.ts';
import { BLOOD, IS_DEAD, hurtBody } from '../sim/life.ts';
import { shielded } from '../sim/revolt.ts';
import type { Room } from '../sim/room.ts';
import type { Ent } from '../sim/world.ts';
import { Phone, clearing, room, run } from './helpers.ts';

const act = (r: Room, id: number, i: any) => perform(r.w, r.w.get(id)!, i), still = (r: Room) => { run(r, 2); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
const deep = (p: Phone) => p.raw.join('') + JSON.stringify([...p.ents.values()]), on = (r: Room, re: RegExp) => [...r.w.ents.values()].filter((e) => re.test(e.p));
/** Ada is chosen and Ben never is. Everybody else stands where they are. */
function start(threat: string) {
  const r = room({ seed: 5, crew: 24, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Ashby', 'Chef'); run(r, 5); r.round.certain = true; r.round.wish.clear(); for (const s of r.crewMinds) r.round.wish.set(s.id, 1); r.round.wish.set(a.id, 2); r.round.wish.set(b.id, 0);
  expect(begin(r.round, threat)).toBe(true); run(r, 5); still(r); const [x, y] = clearing(r); r.w.moveTo(a.me, x, y); r.w.moveTo(b.me, x + 1, y); run(r, 3); return { r, a, b, w: r.w, x, y };
}
const rune = (r: Room, a: Phone, s: string, sec: number) => { expect(act(r, a.id, { t: 'power', s })).toBe(true); run(r, 20 * sec + 5); };
const into = (r: Room, a: Phone, t: Ent, re: RegExp, sec: number) => { const c = on(r, re)[0]; r.w.moveTo(t, c.x, c.y); const did = act(r, a.id, { t: 'verb', id: c.id, v: 'invoke' }); run(r, 20 * sec + 5); return did; };

test('the cult lays hands on somebody, and a circle does the rest', () => {
  const { r, a, b, w } = start('cult'); expect(a.last('role').side.k).toBe('cult'); expect(deep(b)).not.toMatch(/cult|Murmur|stupor|offerrune/i); expect(channelsFor(w, a.me)).toContain('Murmur'); expect(channelsFor(w, b.me)).not.toContain('Murmur');
  expect(act(r, b.id, { t: 'power', s: 'stupor', x: a.me.x, y: a.me.y })).toBeFalsy(); expect(act(r, a.id, { t: 'power', s: 'stupor', x: b.me.x, y: b.me.y })).toBe(true); expect(b.me.body!.cuffs).toBeTruthy(); expect(b.me.body!.life.mute).toBeGreaterThan(w.tick);
  const blood = a.me.body!.life.blood; rune(r, a, 'offerrune', data.cult.draw); expect(on(r, /^RuneOffer$/)).toHaveLength(1); expect(a.me.body!.life.blood).toBeLessThan(blood); const c = on(r, /^RuneOffer$/)[0];
  expect(verbsFor(w, b.me, c).map((v) => v.v)).not.toContain('invoke'); expect(into(r, a, b.me, /^RuneOffer$/, data.cult.offer)).toBe(true); expect(r.round.teams.get(b.id)?.k).toBe('cult'); expect(b.me.body!.cuffs).toBeUndefined(); expect(b.last('role').side.k).toBe('cult'); expect(b.me.body!.gifts?.has).toContain('stupor');
});
test('a mindshield keeps it out, and lets go of those it has', () => {
  const { r, a, b, w } = start('cult'); (b.me.body!.implants ??= {}).MindShieldImplant = 1; expect(act(r, a.id, { t: 'power', s: 'stupor', x: b.me.x, y: b.me.y })).toBe(true); expect(b.me.body!.cuffs).toBeFalsy();
  rune(r, a, 'offerrune', data.cult.draw); w.fall(b.me, 60); expect(into(r, a, b.me, /^RuneOffer$/, 7)).toBe(false); expect(r.round.teams.has(b.id)).toBe(false);
  b.me.body!.implants = {}; w.fall(b.me, 60); expect(into(r, a, b.me, /^RuneOffer$/, 7)).toBe(true); expect(r.round.teams.get(b.id)?.k).toBe('cult'); const it = w.create('MindShieldImplanter', a.me.x, a.me.y); if (a.me.body!.hands[0]) w.toFloor(w.get(a.me.body!.hands[0])!, a.me.x, a.me.y); w.put(it, a.me, 'hand0'); a.me.body!.active = 0; w.moveTo(b.me, a.me.x + 1, a.me.y);
  expect(act(r, a.id, { t: 'tap', id: b.id })).toBe(true); run(r, 20 * 10); expect(r.round.teams.has(b.id)).toBe(false); expect(b.me.body!.gifts).toBeUndefined(); expect(channelsFor(w, b.me)).not.toContain('Murmur');
});
test('three of the dead, enough of them, and the station has a minute and a half', () => {
  const { r, a, b, w, x, y } = start('cult'), q = r.round.cult!; expect(act(r, a.id, { t: 'power', s: 'greatrune' })).toBeFalsy(); rune(r, a, 'offerrune', data.cult.draw); const crew = w.crew().filter((e) => !r.round.teams.has(e.id) && e !== b.me && !e.body!.chassis && !shielded(e));
  for (const t of crew.slice(0, data.cult.need)) { hurtBody(w, t, { Slash: 400 }); expect(t.body!.life.state).toBe(IS_DEAD); expect(into(r, a, t, /^RuneOffer$/, data.cult.offer)).toBe(true); expect(into(r, a, t, /^RuneOffer$/, 1)).toBe(false); w.moveTo(t, x, y + 3); } expect(q.given.size).toBe(3);
  for (const t of crew.slice(5, 12)) { w.fall(t, 60); expect(into(r, a, t, /^RuneOffer$/, data.cult.offer)).toBe(true); expect(r.round.teams.get(t.id)?.k).toBe('cult'); } w.remove(on(r, /^RuneOffer$/)[0]); a.me.body!.life.blood = BLOOD; w.moveTo(b.me, x + 2, y); run(r, 5);
  rune(r, a, 'greatrune', data.cult.draw * 2); expect(q.rite).toBeTruthy(); expect(a.me.body!.mark).toBe('cultist'); expect(b.ents.get(a.id)!.x.mk ?? JSON.stringify(b.ents.get(a.id))).toMatch(/cultist/); expect(deep(b)).toMatch(/Station sensors/);
  const left = q.rite!.left; for (const t of crew.slice(5, 9)) { t.body!.downUntil = 0; w.moveTo(t, a.me.x + 0.5, a.me.y); } run(r, 100); expect(q.rite!.left).toBeLessThan(left - 3);
  const g = on(r, /^RuneGreat$/)[0]; w.moveTo(b.me, g.x + 1, g.y); expect(act(r, b.id, { t: 'verb', id: g.id, v: 'scrub' })).toBe(true); run(r, 20 * data.cult.wipe * 3 + 30); expect(q.rite).toBeNull(); expect(on(r, /^RuneGreat$/)).toHaveLength(0); expect(act(r, a.id, { t: 'power', s: 'greatrune' })).toBeFalsy();
  q.again = 0; a.me.body!.gifts!.ready.greatrune = 0; a.me.body!.life.blood = BLOOD; w.moveTo(b.me, x + 2, y); rune(r, a, 'greatrune', data.cult.draw * 2); q.rite!.left = 2; run(r, 20 * 60); expect(b.me.body!.life.state).toBe(IS_DEAD); expect(a.me.body!.life.state).not.toBe(IS_DEAD); expect(r.round.over?.head).toBe('The Tenant woke');
});
test('only the reader feels the thin places, and what they learn is spent', () => {
  const { r, a, b, w } = start('reader'), o = r.round.roles.get(a.id)!, q = r.round.readers.get(a.id)!; run(r, 10); expect(a.last('role').k).toBe('reader'); expect(a.last('me').pin).toBeTruthy(); expect(b.last('me').pin).toBeFalsy(); expect(deep(b)).not.toMatch(/reader|heretic|ashring|"pin":\{/i);
  const n = q.holes.length; expect(act(r, a.id, { t: 'power', s: 'reach' })).toBeFalsy(); const h = q.holes[0]; w.moveTo(a.me, h[0], h[1]); w.moveTo(b.me, h[0], h[1] + 1); expect(act(r, a.id, { t: 'power', s: 'reach' })).toBe(true); expect(on(r, /^Pierced$/)).toHaveLength(0); run(r, 20 * data.reader.look + 5); expect(q.holes).toHaveLength(n - 1); expect(o.tc).toBe(1); expect(on(r, /^Pierced$/)).toHaveLength(1);
  expect(act(r, a.id, { t: 'buy', id: 'knit' })).toBe(true); expect(o.tc).toBe(0); expect(a.me.body!.gifts!.has).toContain('knit');
});
test('whoever is offered in the ring comes back, and the last page needs three', () => {
  const { r, a, b, w } = start('reader'), o = r.round.roles.get(a.id)!, q = r.round.readers.get(a.id)!, marks = q.marks.map((i) => w.get(i)!); rune(r, a, 'ashring', data.reader.draw); w.fall(b.me, 60); expect(into(r, a, b.me, /^RuneAsh$/, 1)).toBe(false); expect(marks).not.toContain(b.me); o.tc = 6; expect(act(r, a.id, { t: 'buy', id: 'lastPage' })).toBe(true); expect(act(r, a.id, { t: 'power', s: 'lastpage' })).toBeFalsy();
  for (const t of marks.slice(0, 3)) { hurtBody(w, t, { Slash: 400 }); expect(t.body!.life.state).toBe(IS_DEAD); expect(into(r, a, t, /^RuneAsh$/, data.reader.offer)).toBe(true); expect(t.body!.life.state).not.toBe(IS_DEAD); expect(Math.hypot(t.x - a.me.x, t.y - a.me.y)).toBeGreaterThan(2); }
  expect(o.tc).toBe(6); expect(r.round.done(o, o.goals[0])).toBe(true); run(r, 20 * 31); rune(r, a, 'lastpage', data.reader.rise); expect(q.risen).toBe(true); expect(a.me.body!.mark).toBe('heretic'); w.moveTo(b.me, a.me.x + 1, a.me.y); run(r, 60); expect(b.me.body!.life.dmg.Heat ?? 0).toBeGreaterThan(0);
  const was = a.me.body!.life.dmg.Blunt ?? 0; hurtBody(w, a.me, { Blunt: 100 }, { armour: false }); expect((a.me.body!.life.dmg.Blunt ?? 0) - was).toBeCloseTo(35, 0);
});
test('the first page of one path shuts the other two', () => {
  const { r, a } = start('reader'), o = r.round.roles.get(a.id)!; o.tc = 9; const left = (id: string) => r.round.shop(o).find((q) => q.id === id)!.left; expect(left('ashStep')).toBe(1); expect(act(r, a.id, { t: 'buy', id: 'raise' })).toBe(true); expect(left('ashStep')).toBe(0); expect(left('coldStep')).toBe(0); expect(left('feast')).toBe(1); expect(left('knit')).toBe(1); expect(act(r, a.id, { t: 'buy', id: 'coldStep' })).toBeFalsy(); expect(r.round.readers.get(a.id)!.path).toBe('flesh');
});
test('one of the dead gets up for the reader, with whoever it was still in there, and one thing answers the ring', () => {
  const { r, a, b, w } = start('reader'), o = r.round.roles.get(a.id)!, q = r.round.readers.get(a.id)!, body = b.me; o.tc = 9; for (const id of ['raise', 'fleshCall']) act(r, a.id, { t: 'buy', id }); const touch = () => act(r, a.id, { t: 'power', s: 'husk', x: body.x, y: body.y }); expect(touch()).toBeFalsy();
  hurtBody(w, body, { Slash: 400 }); run(r, 3); expect(touch()).toBe(true); run(r, 20 * data.reader.raise + 5); expect(b.me.body!.beast).toBe('husk'); expect(b.me.body!.wits!.boss).toBe(a.id); hurtBody(w, b.me, { Slash: 200 }); run(r, 5); expect(b.me).toBe(body); expect(body.body!.life.state).toBe(IS_DEAD);
  expect(act(r, a.id, { t: 'power', s: 'call' })).toBeFalsy(); rune(r, a, 'ashring', data.reader.draw); expect(act(r, a.id, { t: 'power', s: 'call' })).toBe(true); run(r, 20 * data.reader.call + 5); expect(w.get(q.pet!)!.body!.beast).toBe('stitched');
});
test('a cold step crosses the room, and snuffing takes the light and the voice', () => {
  const { r, a, b, w, x, y } = start('reader'), o = r.round.roles.get(a.id)!; o.tc = 9; for (const id of ['coldStep', 'snuff']) act(r, a.id, { t: 'buy', id }); w.moveTo(b.me, x + 2.5, y); const to = [2, 1, 3].map((d) => [x + d, y]).find(([p, q]) => !w.blocked(Math.floor(p), Math.floor(q)))!; expect(act(r, a.id, { t: 'power', s: 'coldstep', x: to[0], y: to[1] })).toBe(true); expect(a.me.x).toBeCloseTo(to[0]); expect(b.me.body!.life.dmg.Cold).toBeGreaterThan(0);
  expect(act(r, a.id, { t: 'power', s: 'snuff' })).toBe(true); expect(b.me.body!.life.mute).toBeGreaterThan(w.tick);
});

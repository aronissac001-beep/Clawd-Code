import { room } from './helpers.ts';
// Bots with the newer tools in their hands: genes, shields, extinguishers, and doors that are not theirs.
import { expect, test } from 'vitest';
import { shift } from './soak.ts';
import { spawnBeast } from '../sim/beasts.ts';
import { choose } from '../sim/silicon.ts';
import { setAlight } from '../sim/life.ts';
import type { World } from '../sim/world.ts';

const floorOf = (w: World, area: string): [number, number] => { for (let k = 0; k < w.map.area.length; k++) { const x = k % w.w, y = Math.floor(k / w.w); if (w.map.areas[w.map.area[k] - 1]?.id === area && [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => w.floor[w.at(x + i, y + j)] && !w.wallAt(x + i, y + j) && !w.blocked(x + i, y + j)))) return [x + 0.5, y + 0.5]; } throw new Error(area); };
const idle = (m: any, ...l: string[]) => { for (const k of ['monitor', 'meds', 'want', 'drink', 'eat', 'post', 'pills', 'restock', 'rest', 'social', ...l]) m.rest(k, 2000); };

test('a curious doctor grows a monkey, reads what is in it, and tries the injector', () => {
  let who: any, world: any; const seen = new Set<string>();
  shift(2, 3, { each: (r: any) => { world = r.w; if (!who) { who = r.crewMinds.find((q: any) => q.job === 'MedicalDoctor'); Object.assign(who.mind.nature.trait, { curiosity: 90, competence: 70, bravery: 70 }); const d = [...r.w.ents.values()].find((q: any) => q.p === 'ComputerDna') as any; r.w.moveTo(r.w.get(who.id), d.x, d.y + 1.5); idle(who.mind); } seen.add(who.mind.goal?.id ?? ''); } });
  expect(seen.has('genes')).toBe(true); expect([...world.spells.values()].filter((q: any) => q.known).length).toBeGreaterThan(0); expect(seen.has('gene:take')).toBe(true); expect(world.get(who.id).body.life.genes?.length).toBe(1);
}, 60_000);

test('behind a shield, one guard is worth a pack of carp', () => {
  const stand = (shield: boolean) => { let who: any, up = 0, hurt = 0, dead = 0; const l: any[] = []; shift(1.1, 1, { each: (r: any, t) => {
    const w = r.w as World; if (t === 20) { who = r.crewMinds.find((q: any) => /SecurityOfficer|Warden/.test(q.job)); const e = w.get(who.id)!, at = floorOf(w, 'arrivals'); w.moveTo(e, ...at); for (const q of r.crewMinds) if (q !== who) w.moveTo(w.get(q.id)!, w.w - 8, w.h / 2); for (const h of [0, 1]) { const i = w.get(e.body!.hands[h]); if (i) w.toFloor(i, e.x, e.y); } w.put(w.create('WeaponPistolMk58', ...at), e, 'hand0'); if (shield) w.put(w.create('RiotShield', ...at), e, 'hand1'); for (let i = 0; i < 4; i++) l.push(spawnBeast(w, 'carp', at[0] + 2 + i * 0.3, at[1] - 1 + i * 0.6)); }
    if (who) { const b = w.get(who.id)!.body!; if (b.braced) up++; hurt = Object.values(b.life.dmg).reduce((p, q) => p + q, 0); dead = l.filter((q) => (w.get(q.id)?.body?.life.state ?? 2) === 2).length; }
  } }); return { up, hurt, dead }; };
  const a = stand(true), b = stand(false); expect(a.up).toBeGreaterThan(20); expect(b.up).toBe(0); expect(a.dead).toBe(4); expect(a.hurt).toBeLessThan(b.hurt);
}, 60_000);

test('somebody on fire gets put out by whoever has an extinguisher to hand', () => {
  let a: any, b: any, did = false; shift(0.4, 2, { each: (r: any, t) => { const w = r.w as World; if (t === 20) { [a, b] = r.crewMinds.filter((q: any) => /Passenger|Botanist|Chef|Bartender|Engineer|Scientist/.test(q.job)); const at = floorOf(w, 'arrivals'), e = w.get(a.id)!, f = w.get(b.id)!; w.moveTo(e, ...at); w.moveTo(f, at[0] + 1, at[1]); const i = w.get(f.body!.hands[0]); if (i) w.toFloor(i, f.x, f.y); w.put(w.create('FireExtinguisher', ...at), f, 'hand0'); a.mind.tick = () => {}; a.tick = () => {}; f.body!.life.fire = 0; setAlight(w, e, 4); } if (b?.mind.goal?.id === 'douse') did = true; } });
  expect(did).toBe(true);
}, 60_000);

test('shut in the AI core: they ask for the door, and do not wait there for ever', () => {
  let who: any, asked = false, out = false; shift(4, 5, { each: (r: any, t) => { const w = r.w as World; if (t === 20) { who = r.crewMinds.find((q: any) => /Chef|Bartender|Botanist|Janitor/.test(q.job)); w.moveTo(w.get(who.id)!, ...floorOf(w, 'ai')); } if (!who) return; if (who.mind.goal?.id === 'locked') asked = true; const e = w.get(who.id)!; if (asked && w.areaAt(e.x, e.y)?.id !== 'ai') out = true; } });
  expect(asked).toBe(true); expect(out).toBe(true);
}, 90_000);

test('a heart that has stopped is grown again and put in by the crew', () => {
  let who: any, doc: any, grew = false, w!: World; shift(6, 4, { each: (r: any, t) => { w = r.w; if (t === 20) { doc = r.crewMinds.find((q: any) => q.job === 'MedicalDoctor'); who = r.crewMinds.find((q: any) => /Chef|Bartender|Botanist|Janitor/.test(q.job)); const at = floorOf(w, 'medbay'), e = w.get(who.id)!; w.moveTo(e, ...at); w.moveTo(w.get(doc.id)!, at[0] + 1, at[1]); e.body!.life.organ = { heart: 100 }; } if (t > 20 && !grew) grew = [...w.ents.values()].some((e) => e.p === 'OrganHeart' && !e.label); } });
  const l = w.get(who.id)!.body!.life; expect(grew).toBe(true); expect(l.organ?.heart ?? 0).toBeLessThan(100); expect(l.state).toBe(0);
}, 90_000);
test('a medical cyborg left alone in Medical grows lungs and fits them', () => {
  let who: any, borg: any, w!: World; shift(6, 4, { each: (r: any, t) => { w = r.w; if (t === 20) { const b = w.get(r.crewMinds.find((q: any) => w.get(q.id)?.body!.chassis && !w.get(q.id)!.body!.eye)?.id ?? 0); expect(b, 'a cyborg on this shift').toBeTruthy(); borg = b; b!.body!.fresh = true; choose(w, b!, 'medical'); r.crewMinds.find((q: any) => q.id === b!.id).mind.body.kind = 'medical'; who = r.crewMinds.find((q: any) => /Chef|Bartender|Botanist|Janitor/.test(q.job)); const at = floorOf(w, 'medbay'), e = w.get(who.id)!; w.moveTo(e, ...at); w.moveTo(b!, at[0] + 1, at[1]); e.body!.life.organ = { lungs: 100 }; for (const q of r.crewMinds) if (/Medical|Chemist|Paramedic/.test(q.job) && q.id !== b!.id) q.mind.body.act = () => false; /* the rest of Medical does nothing */ } } });
  const l = w.get(who.id)!.body!.life; expect(borg.body.chassis).toBe('medical'); expect(l.organ?.lungs ?? 0).toBeLessThan(100); expect(l.state).toBe(0);
}, 120_000);
test('nobody forgets that the shuttle has docked, however scatterbrained', () => {
  const r = room({ seed: 4, solo: true, threat: 'calm' } as any) as any; r.sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] }); Object.defineProperty(r, 'connected', { get: () => 1 }); for (let i = 0; i < 100; i++) r.tick(); const m = (r.crewMinds.find((q: any) => q.job !== 'StationAi') as any).mind; m.mem.note('shuttle', { what: 'shuttle', src: 'heard', by: 'the speakers', sure: 100 }).s = 'docked'; const has = m.nature.has.bind(m.nature); m.nature.has = (k: string) => k === 'forgets' || has(k); let other = 0; for (let i = 0; i < 40; i++) m.mem.note('event', { what: `x${i}`, src: 'heard' });
  for (let i = 0; i < 20 * 60 * 3; i++) r.tick(); for (let i = 0; i < 40; i++) if (!m.mem.has('event', '', `x${i}`, 0)) other++; expect(m.mem.has('shuttle', '', '', 0)?.s).toBe('docked'); expect(other).toBeGreaterThan(0);
}, 60_000);

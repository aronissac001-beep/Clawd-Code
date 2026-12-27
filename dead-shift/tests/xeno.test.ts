import { expect, test } from 'vitest';
import { act as perform } from '../sim/actions.ts';
import { begin } from '../sim/director.ts';
import { hurtBody, wounds } from '../sim/life.ts';
import { CHASSIS } from '../sim/silicon.ts';
import { coreLost, derelict, hive, isXeno, rigs } from '../sim/xeno.ts';
import { HV } from '../sim/map.ts';
import type { Room } from '../sim/room.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { Phone, room, run } from './helpers.ts';

const act = (r: Room, e: any, i: any) => perform(r.w, e, i), set = (id: number, what: string, s = '') => ({ t: 'set', id, do: what, v: 0, s }) as any;
const still = (r: Room) => { run(r, 2); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
const theirs = (r: Room) => [...r.w.bodies].map((i) => r.w.get(i)!).filter(isXeno), of = (r: Room, p: string) => [...r.w.ents.values()].find((e) => e.p === p)!;
function swarm(o: object = {}) { const r = room({ seed: 5, crew: 24, threat: 'calm', ...o }); r.round.wish.clear(); expect(hive(r.round)).toBe(true); return r; }
/** Somebody standing beside the core. */
const beside = (r: Room, e: any) => { const c = of(r, 'MothershipCore'), w = r.w; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.floorAt(Math.floor(c.x) + x, Math.floor(c.y) + y) && !w.blocked(Math.floor(c.x) + x, Math.floor(c.y) + y)) { w.moveTo(e, c.x + x, c.y + y); return c; } throw new Error('no room by the core'); };

test('four of them arrive with a core, and nothing the crew is sent says so', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'HeadOfPersonnel'); r.round.wish.clear(); hive(r.round); run(r, 60); const l = theirs(r);
  expect(l.map((e) => e.body!.chassis).sort()).toEqual(['xenoborg_engi', 'xenoborg_heavy', 'xenoborg_scout', 'xenoborg_stealth']); expect([...r.w.ents.values()].filter((e) => e.p === 'NuclearBomb' && !e.nuke!.fixed)).toEqual([]); for (const e of l) expect(r.w.crew()).not.toContain(e);
  expect(a.raw.join('') + JSON.stringify([...a.ents.values()])).not.toMatch(/xeno|hive|mothership/i);
});
test('a player can be made into one, and the crew channel is closed to them', () => {
  const r = room({ seed: 5, crew: 24, solo: true, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'); run(r, 5); r.round.certain = true; r.round.wish.set(a.id, 2); hive(r.round); run(r, 10);
  expect(isXeno(a.me)).toBe(true); expect(a.last('role').side).toMatchObject({ k: 'xeno' }); expect(a.last('role').side.mates.length).toBe(3); still(r); const b = new Phone(r, 'b').join('Ben Ashby', 'Chef'); run(r, 5); b.raw.length = 0; a.tell({ t: 'say', text: 'bring them to me', ch: 'Common' }); run(r, 5); expect(b.raw.join('')).not.toContain('bring them to me');
});
test('a dead body and a crystal become one more, and whoever it was plays on', () => {
  const r = swarm({ solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'); run(r, 5); still(r); const w = r.w, h = r.round.hive!, x = theirs(r)[1], was = a.me, c = beside(r, x); w.moveTo(was, x.x, x.y); const feed = () => act(r, x, { t: 'verb', id: c.id, v: 'convert' });
  x.body!.pulling = was.id; was.pulledBy = x.id; feed(); run(r, 220); expect(was.body!.ash).toBeFalsy(); // still alive: the core will not have them
  hurtBody(w, was, { Blunt: 500 }); expect(was.body!.life.state).toBe(2); x.body!.pulling = was.id; was.pulledBy = x.id; const n = h.crystals; act(r, x, set(c.id, 'kind', 'xenoborg_scout')); x.body!.ui = c.id; expect(act(r, x, set(c.id, 'kind', 'xenoborg_scout'))).toBe(true); expect(feed()).toBeTruthy(); run(r, 230);
  expect(h.crystals).toBe(n - 1); expect(theirs(r).length).toBe(5); expect(a.id).not.toBe(was.id); expect(a.me.body!.chassis).toBe('xenoborg_scout'); expect(a.last('role').side.k).toBe('xeno');
});
test('the core answers only to its own', () => { const r = swarm({ solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'); run(r, 5); still(r); const c = beside(r, a.me); a.act({ t: 'tap', id: c.id }); run(r, 5); a.me.body!.ui = c.id; expect(act(r, a.me, set(c.id, 'rig'))).toBeFalsy(); run(r, 10); expect(JSON.stringify(a.last('ui') ?? {})).not.toMatch(/xenoborg_heavy|"rigs"/); });
test('an extractor turns the station\'s power into crystals', () => {
  const r = swarm(); still(r); const w = r.w, h = r.round.hive!, x = theirs(r)[0], c = beside(r, x); x.body!.ui = c.id; expect(act(r, x, set(c.id, 'rig'))).toBe(true); run(r, 60); expect(h.rigs.size).toBe(1); const e = w.get([...h.rigs][0])!; expect(rigs(w)).toEqual([]); // aboard their own ship it does nothing
  let k = -1; for (let i = 0; i < w.w * w.h; i++) if (w.under[i] & HV && w.map.areas[w.map.area[i] - 1]?.id === 'engBay' && !w.blocked(i % w.w, Math.floor(i / w.w))) { k = i; break; } expect(k).toBeGreaterThan(0); w.moveTo(e, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); run(r, 20 * 25); expect(e.on).toBe(true); expect([...w.ents.values()].some((q) => q.p === 'MaterialXenoborgCrystal')).toBe(true);
});
test('without the core every one of them stops', () => { const r = swarm(); still(r); const c = of(r, 'MothershipCore'); coreLost(r.w, c); run(r, 40); expect(theirs(r).every((e) => e.body!.life.state === 2)).toBe(true); expect(r.round.finish().head).toMatch(/scrap/); });
test('they open their own ship and nothing aboard the station, and take the punishment SS14 says', () => {
  const r = swarm(); still(r); const w = r.w, l = theirs(r), lock = [...w.doors].map((i) => w.get(i)!).filter((d) => d.def.reader?.length); expect(lock.length).toBeGreaterThan(20); const open = lock.filter((d) => w.allowed(l[0], d.def.reader)); expect(open.length).toBeGreaterThan(0); expect(new Set(open.map((d) => d.p))).toEqual(new Set(['AirlockExternalShuttleSyndicateLocked']));
  const heavy = l.find((e) => e.body!.chassis === 'xenoborg_heavy')!; hurtBody(w, heavy, { Heat: 200 }); expect(wounds(heavy)).toBeGreaterThan(50); expect(heavy.body!.life.state).toBe(0); expect(CHASSIS.xenoborg_heavy.dead).toBe(750);
});
test('when they outnumber the crew by enough, a shuttle comes and cannot be sent back', () => { const r = swarm({ crew: 12 }); still(r); const w = r.w; w.crew().slice(0, w.crew().length - 1).forEach((e) => hurtBody(w, e, { Blunt: 600 })); run(r, 20 * 20); expect(r.round.hive!.forced).toBe(true); expect(r.round.ship).toBe('called'); expect(r.round.canRecall).toBe(false); });
test('a derelict keeps odd laws, and one built for war says whose it was to nobody', () => {
  const r = room({ seed: 9, crew: 24, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'Captain'); run(r, 5); still(r); r.round.wish.clear(); const at: [number, number] = [r.w.w - 2.5, 2.5], before = new Set(r.w.bodies);
  for (let i = 0; i < 12; i++) expect(derelict(r.round, at, at)).toBe(true); run(r, 10); const l = [...r.w.bodies].filter((i) => !before.has(i)).map((i) => r.w.get(i)!); expect(l.length).toBe(12); const plain = l.filter((e) => e.body!.worn && r.round.teams.get(e.id)?.k !== 'stray'); expect(plain.length).toBeGreaterThan(5); for (const e of plain) expect(e.body!.laws!.length).toBeGreaterThan(3);
  for (const e of l) expect(a.raw.join('')).not.toContain(e.body!.name);
});
test('the director wants a big enough crew for them', () => { const r = room({ seed: 3, crew: 24, threat: 'calm' }); r.round.story.force = 'xenoborgs'; expect(begin(r.round, 'xenoborgs')).toBe(true); r.round.story.force = 'calm'; expect(begin(r.round, 'nukeops')).toBe(false); });
test('every sound the code asks for exists', () => {
  const have = new Set(Object.keys(JSON.parse(readFileSync(new URL('../content/sounds.json', import.meta.url), 'utf8')))), src = readdirSync(new URL('../sim', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(new URL(`../sim/${f}`, import.meta.url), 'utf8')).join('\n'), miss = new Set<string>();
  for (const m of src.matchAll(/\bw\.sound\('(\w+)'/g)) if (!have.has(m[1])) miss.add(m[1]); expect([...miss]).toEqual([]);
});

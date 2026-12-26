// Stations drawn by players: the file is read with suspicion, and what comes out is a station that works.
import { expect, test } from 'vitest';
import { JOB, PROTOS } from '../sim/content.ts';
import { KIND, KINDS, LIMIT, blank, blueprint, crewFor, finish, isDoor, placeable, readDraft, writeDraft } from '../sim/station.ts';
import type { Draft } from '../sim/station.ts';
import { MAP, Phone, file, room } from './helpers.ts';
import { shift } from './soak.ts';

const box = (d: Draft, kind: string, x0: number, y0: number, x1: number, y1: number) => { const r = d.rooms.push({ kind, name: KIND[kind].name, floor: KIND[kind].floor }); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) d.area[y * d.w + x] = r; return r; };
const small = () => { const d = blank('Tiny'); box(d, 'arrivals', 20, 20, 26, 26); box(d, 'medbay', 28, 20, 36, 26); d.doors.push(['AirlockGlass', 27, 23]); return d; };

test('our own station survives being turned into a file and back', () => {
  const { map } = finish(readDraft(file('overdue'))), tiles = (m: typeof map) => m.area.filter((a) => a).length, count = (m: typeof map) => { const n: Record<string, number> = {}; for (const e of m.entities) n[e.p] = (n[e.p] ?? 0) + 1; return n; };
  expect(map.areas.map((a) => a.id)).toEqual(MAP.areas.map((a) => a.id)); expect(tiles(map)).toBe(tiles(MAP)); expect(map.slots).toEqual(MAP.slots);
  const a = count(map), b = count(MAP); for (const p of Object.keys(b)) if (!/Poster|light/i.test(p)) expect([p, a[p]]).toEqual([p, b[p]]);
});
test('a file reads back exactly as it was written', () => { const t = file('starter'); expect(writeDraft(readDraft(t)) === t).toBe(true); });
test('the small station has nothing wrong with it but single exits', () => { expect(finish(readDraft(file('starter'))).problems.filter((p) => !/only one exit/.test(p.text))).toEqual([]); });

test('files that are not stations are refused in plain words', () => {
  const good = JSON.parse(writeDraft(small())), bad = (o: object) => () => readDraft(JSON.stringify({ ...good, ...o }));
  for (const t of ['', 'null', '[]', '{}', '{"v":2}', 'hello']) expect(() => readDraft(t)).toThrow(/not a station/);
  expect(() => readDraft('x'.repeat(LIMIT.file + 1))).toThrow(/too big/); expect(bad({ w: 1e9 })).toThrow(/damaged/); expect(bad({ w: 30.5 })).toThrow(/damaged/); expect(bad({ area: [0, 1e9] })).toThrow(/damaged/); expect(bad({ area: [99, 7488] })).toThrow(/damaged/); expect(bad({ area: [1, 7488] })).toThrow(/too big/);
  expect(bad({ rooms: [['__proto__', 'x', 'y', '']] })).toThrow(/kind of room/); expect(bad({ things: new Array(LIMIT.things * 4 + 4).fill(0) })).toThrow(/too big/); expect(bad({ doors: [0, -1, 5] })).toThrow(/damaged/); expect(bad({ things: [0, 1] })).not.toThrow();
});
test('unknown things, forged fittings and rude names are left out', () => {
  const d = small(); d.name = 'A\u0000B\u202e  C'; d.rooms[0].name = 'x'.repeat(200); d.things = [['constructor', 22, 22], ['APCBasic', 22, 22], ['WallSolid', 23, 22], ['AirlockGlass', 24, 22], ['Chair', 5, 5], ['Chair', 21, 21]] as Draft['things']; for (let i = 0; i < 30; i++) d.things.push(['Wrench', 25, 25]);
  d.doors.push(['Chair', 27, 24], ['AirlockGlass', 22, 22]); d.rooms[1].floor = 'toString'; d.rooms[1].light = 'url(evil)';
  const r = readDraft(writeDraft(d)); expect(/\p{C}/u.test(r.name)).toBe(false); expect(r.rooms[0].name.length).toBe(36); expect(r.rooms[1].floor).toBe(KIND.medbay.floor); expect(r.rooms[1].light).toBeUndefined();
  expect(r.things.filter((t) => t[0] !== 'Wrench')).toEqual([['Chair', 21, 21]]); expect(r.things.length).toBe(1 + LIMIT.perTile); expect(r.doors).toEqual([['AirlockGlass', 27, 23]]);
});
test('every kind of room is known, with a real door and real furniture', () => { for (const k of KINDS) { expect([k.id, isDoor(k.door)]).toEqual([k.id, true]); for (const j of k.jobs ?? []) expect(JOB[j]).toBeTruthy(); for (const [p] of k.cells ?? []) expect([p, !!PROTOS[p]]).toEqual([p, true]); } expect(placeable('__proto__')).toBeNull(); });
test('a second room of a kind gets a name of its own, and halls take the next one along', () => { const d = blank(); for (let i = 0; i < 6; i++) box(d, i < 3 ? 'hallN' : 'medbay', 6 + i * 8, 6, 10 + i * 8, 10); expect(blueprint(d).rooms.map((r) => r.id)).toEqual(['hallN', 'hallS', 'hallW', 'medbay', 'medbay~2', 'medbay~3']); });
test('only jobs with a place to work are open, and the crew fits the station', () => { const { map } = finish(small()); expect(Object.keys(map.slots).sort()).toEqual(['MedicalDoctor', 'MedicalIntern', 'Paramedic', 'Passenger']); expect(crewFor(map)).toBeLessThanOrEqual(6); });
test('what is wrong is said, and where', () => {
  const d = small(); d.doors = []; const p = finish(d).problems, cut = p.find((q) => /Medbay: no door/.test(q.text))!; expect(d.rooms[d.area[cut.k!] - 1].kind).toBe('medbay'); expect(p.some((q) => /no engine/.test(q.text))).toBe(true); expect(finish(blank()).problems.some((q) => q.bad)).toBe(true);
});
test('everybody who joins is sent the station once, before anything else', () => {
  const plan = writeDraft(small()), r = room({ plan }, finish(readDraft(plan)).map), a = new Phone(r, 'a'.repeat(24)); expect(a.got[0].t).toBe('station'); expect(a.got[0].plan).toBe(plan); expect(a.got[1].station).toBe('Tiny');
  const got: any[] = []; r.connect('b'.repeat(24), { send: (d: any) => typeof d === 'string' && got.push(JSON.parse(d)), close: () => {}, buffered: () => 0 }, a.got[0].id); expect(got[0].t).toBe('lobby');
});
test('a crew can live on a station with most rooms missing', () => { const r = shift(6, 3, { station: 'starter' }); expect(r.crashes).toEqual([]); expect(r.deaths).toEqual([]); expect(r.lit).toBe(100); }, 60_000);

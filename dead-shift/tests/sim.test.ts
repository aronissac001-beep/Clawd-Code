import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { C, JOBS, PROTOS } from '../sim/content.ts';
import { World, DOOR, cells } from '../sim/world.ts';
import { HALF, slide, wish } from '../sim/move.ts';
import { act, canReach, equip, takeOffer, verbsFor } from '../sim/actions.ts';
import { step, walk } from '../sim/systems.ts';
import { View, garble } from '../sim/perception.ts';
import { decodeInputs, decodeSnapshot, encodeInputs, encodeSnapshot, Writer } from '../sim/wire.ts';
import { checkMap } from '../sim/check.ts';
import { mask } from '../sim/filter.ts';
import { MAP, Phone, clearing, meet, room, run } from './helpers.ts';

const LOOK = { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as const;
const world = (seed = 1) => new World(MAP, seed);
const person = (w: World, job = 'Passenger', x?: number, y?: number) => { const s = MAP.lateSpawns[0]; return w.spawnBody(`Test ${job}`, job, { ...LOOK }, x ?? s[0] + 0.5, y ?? s[1] + 0.5); };
const steps = (w: World, n: number) => { for (let i = 0; i < n; i++) step(w); };
const tell = (w: World) => w.happenings.filter((h) => h.k === 'tell').map((h: any) => h.text).join(' | ');

describe('imported numbers', () => {
  test('movement and door constants match SS14', () => {
    expect([C.walkSpeed, C.runSpeed, C.interactRange, C.autoClose]).toEqual([2.5, 4.5, 1.5, 5]);
  });
  test('weapons match the fixed points', () => {
    expect(PROTOS.Crowbar.melee!.damage).toMatchObject({ Blunt: 8 });
    expect(PROTOS.KitchenKnife.melee!.damage).toMatchObject({ Slash: 10 });
  });
  test('every job spawns dressed, with an ID that carries its access', () => {
    const w = world();
    for (const j of JOBS.filter((j) => MAP.slots[j.id] != null && !/^(StationAi|Borg)$/.test(j.id))) { // machines wear nothing
      const e = person(w, j.id), id = w.wornId(e);
      expect(id, j.id).toBeTruthy();
      expect(id!.idName).toBe(`Test ${j.id}`);
      expect(e.body!.slots.jumpsuit, j.id).toBeTruthy();
      for (const a of j.access) expect(id!.access, j.id).toContain(a);
      w.remove(e);
    }
  });
});

test('the station passes its checker', () => { expect(checkMap(MAP).errors).toEqual([]); });

describe('walking', () => {
  test('speed is 2.5 and 4.5 tiles a second in every direction', () => {
    for (const run of [false, true]) for (const a of [0, 0.7, 2, 4]) {
      const m = { x: 50, y: 50 }, i = { dx: Math.round(127 * Math.cos(a)), dy: Math.round(127 * Math.sin(a)), run };
      for (let k = 0; k < 20; k++) slide(m, ...wish(i, 1), () => false);
      expect(Math.hypot(m.x - 50, m.y - 50)).toBeCloseTo(run ? 4.5 : 2.5, 3);
    }
  });
  test('nobody ends up inside a wall, whatever they push', () => {
    const solid = (x: number, y: number) => (x * 7 + y * 13) % 5 === 0;
    const m = { x: 2.5, y: 1.5 }; let k = 1;
    for (let n = 0; n < 20000; n++) {
      k = (k * 48271) % 2147483647;
      slide(m, ...wish({ dx: (k % 255) - 127, dy: ((k >> 8) % 255) - 127, run: true }, 1), solid);
      for (const ax of [-HALF, HALF]) for (const ay of [-HALF, HALF]) expect(solid(Math.floor(m.x + ax), Math.floor(m.y + ay))).toBe(false);
    }
  });
});

describe('doors', () => {
  const find = (w: World, need: string) => [...w.doors].map((d) => w.get(d)!).find((d) => d.def.reader?.some((s) => s.includes(need)))!;
  const beside = (w: World, d: any): [number, number] => ([[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => [d.x + x, d.y + y]) as [number, number][]).find(([x, y]) => !w.blocked(Math.floor(x), Math.floor(y)))!;
  test('opens for the right ID when walked into, then shuts after five seconds', () => {
    const w = world(), d = find(w, 'Engineering'), e = person(w, 'StationEngineer', ...beside(w, d));
    const push = { dx: Math.sign(d.x - e.x) * 127, dy: Math.sign(d.y - e.y) * 127, run: false };
    for (let i = 0; i < 6; i++) { walk(w, e, push); step(w); }
    expect(d.door!.state).toBe(DOOR.opening);
    steps(w, 10); expect(d.door!.state).toBe(DOOR.open);
    steps(w, 20 * 5 + 24); expect(d.door!.state).toBe(DOOR.closed);
  });
  test('refuses the wrong ID, and accepts a borrowed one', () => {
    const w = world(), d = find(w, 'Engineering'), e = person(w, 'Passenger', ...beside(w, d));
    act(w, e, { t: 'tap', id: d.id });
    expect(d.door!.state).toBe(DOOR.closed); expect(tell(w)).toMatch(/denied/);
    const other = person(w, 'StationEngineer', e.x, e.y), card = w.wornId(other)!;
    w.put(card, e, 'hand0'); steps(w, 40);
    act(w, e, { t: 'tap', id: d.id });
    expect(d.door!.state).toBe(DOOR.opening);
  });
  test('will not shut on someone', () => {
    const w = world(), d = find(w, 'Engineering'), e = person(w, 'StationEngineer', ...beside(w, d));
    act(w, e, { t: 'tap', id: d.id }); steps(w, 14);
    w.moveTo(e, d.x, d.y); steps(w, 400);
    expect(d.door!.state).toBe(DOOR.open);
  });
});

describe('hands, bags and clothes', () => {
  test('pick up, swap, drop', () => {
    const w = world(), e = person(w), c = w.create('Crowbar', e.x + 0.5, e.y);
    act(w, e, { t: 'tap', id: c.id }); expect(e.body!.hands[0]).toBe(c.id);
    act(w, e, { t: 'swap' }); expect(e.body!.active).toBe(1);
    act(w, e, { t: 'swap' }); act(w, e, { t: 'drop' });
    expect(e.body!.hands[0]).toBe(0); expect(c.holder).toBe(0); expect([...w.on(Math.floor(c.x), Math.floor(c.y))]).toContain(c.id);
  });
  test('reach stops at 1.5 tiles and at walls', () => {
    const w = world(), [x, y] = [MAP.lateSpawns[0][0] + 0.5, MAP.lateSpawns[0][1] + 0.5], e = person(w, 'Passenger', x, y);
    const near = w.create('Pen', x + 1.45, y), far = w.create('Pen', x + 1.6, y);
    expect(canReach(w, e, near)).toBe(true); expect(canReach(w, e, far)).toBe(false);
    const k = MAP.wall.findIndex((v, i) => v && MAP.floor[i + 1] && !MAP.wall[i + 1] && MAP.floor[i - 1] && !MAP.wall[i - 1] && !w.blocked((i % w.w) + 1, Math.floor(i / w.w)) && !w.blocked((i % w.w) - 1, Math.floor(i / w.w)));
    const wx = k % w.w, wy = Math.floor(k / w.w);
    w.moveTo(e, wx - 0.35, wy + 0.5);
    expect(canReach(w, e, w.create('Pen', wx + 1.05, wy + 0.5))).toBe(false);
  });
  test('a bag keeps shapes apart and refuses what does not fit', () => {
    const w = world(), e = person(w), bag = w.get(e.body!.slots.back)!;
    let n = 0; for (; n < 80; n++) { const c = w.create('Crowbar', e.x, e.y); if (!w.store(c, bag)) break; }
    expect(n).toBeGreaterThan(2); expect(n).toBeLessThan(20);
    const used = new Set<string>();
    for (const id of bag.items!) { const i = w.get(id)!; for (const [x, y] of cells(i.def.item!.shape ?? [[0, 0, 0, 0]], i.rot)) if (i.def.item!.shape) { const k = `${x + i.gx},${y + i.gy}`; expect(used.has(k)).toBe(false); used.add(k); } }
    expect(w.storeProblem(w.create('ClothingBackpack', e.x, e.y), bag)).toMatch(/too big/);
    expect(w.storeProblem(bag, bag)).toBeTruthy();
  });
  test('taking off a jumpsuit drops the ID and pockets', () => {
    const w = world(), e = person(w), suit = w.get(e.body!.slots.jumpsuit)!, id = w.get(e.body!.slots.id)!;
    act(w, e, { t: 'move', id: suit.id, to: { k: 'hand', i: 0 } });
    expect(id.holder).toBe(0); expect(e.body!.slots.id).toBeUndefined();
    act(w, e, { t: 'tap', id: suit.id }); equip(w, e, suit); expect(e.body!.slots.jumpsuit).toBe(suit.id);
  });
  test('nobody can take from another person\'s clothes or a bag they have not opened', () => {
    const w = world(), a = person(w), b = person(w, 'Captain', a.x + 1, a.y), id = w.get(b.body!.slots.id)!;
    expect(act(w, a, { t: 'move', id: id.id, to: { k: 'hand', i: 0 } })).toBe(false);
    expect(act(w, a, { t: 'tap', id: id.id })).toBe(false);
    const box = w.create('ClothingBackpack', a.x + 0.5, a.y), pen = w.create('Pen', 0, 0); w.store(pen, box);
    expect(act(w, a, { t: 'move', id: pen.id, to: { k: 'hand', i: 0 } })).toBe(false);
    act(w, a, { t: 'verb', id: box.id, v: 'openBag' });
    expect(act(w, a, { t: 'move', id: pen.id, to: { k: 'hand', i: 0 } })).toBe(true);
  });
  test('an offered item changes hands only if accepted in reach', () => {
    const w = world(), a = person(w), b = person(w, 'Captain', a.x + 1, a.y), pen = w.create('Pen', a.x, a.y);
    w.put(pen, a, 'hand0');
    act(w, a, { t: 'tap', id: b.id }); expect(pen.holder).toBe(a.id);
    w.moveTo(b, a.x + 3, a.y); expect(takeOffer(w, b, true)).toBe(false); expect(pen.holder).toBe(a.id);
    w.moveTo(b, a.x + 1, a.y); act(w, a, { t: 'tap', id: b.id });
    expect(takeOffer(w, b, true)).toBe(true); expect(pen.holder).toBe(b.id); expect(a.body!.hands[0]).toBe(0);
  });
  test('vending gives one of what it holds', () => {
    const w = world(), v = [...w.ents.values()].find((e) => e.stock && !e.def.reader?.length)!, item = Object.keys(v.stock!).find((k) => v.stock![k] > 0)!;
    const spot = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => [v.x + x, v.y + y]).find(([x, y]) => !w.blocked(Math.floor(x), Math.floor(y)))!;
    const e = person(w, 'Passenger', ...(spot as [number, number])), had = v.stock![item];
    expect(act(w, e, { t: 'vend', id: v.id, item })).toBe(false);
    act(w, e, { t: 'tap', id: v.id }); act(w, e, { t: 'vend', id: v.id, item });
    expect(v.stock![item]).toBe(had - 1); expect(w.get(e.body!.hands[0])!.p).toBe(item);
    expect(act(w, e, { t: 'vend', id: v.id, item: '__proto__' })).toBe(false);
  });
});

test('lockers hold people and things, and let them out again', () => {
  const w = world(), e = person(w), l = w.create([...w.ents.values()].find((o) => o.locker && !o.def.reader && !o.locker.locked && !/Crate/.test(o.p))!.p, e.x + 1, e.y), pen = w.create('Pen', e.x + 1, e.y);
  act(w, e, { t: 'tap', id: l.id }); expect(l.locker!.open).toBe(true);
  expect(verbsFor(w, e, l).map((v) => v.v)).toContain('hide');
  act(w, e, { t: 'verb', id: l.id, v: 'hide' });
  expect(e.body!.inside).toBe(l.id); expect(pen.holder).toBe(l.id);
  const v = new View(); v.update(w, e); expect(v.tiles.length).toBe(1);
  walk(w, e, { dx: 127, dy: 0, run: false }); expect(e.body!.inside).toBe(0); expect(pen.holder).toBe(0);
});

test('running over a banana peel puts you down; walking does not', () => {
  for (const run of [true, false]) {
    const w = world(), [x, y] = clearing(room()), e = person(w, 'Passenger', x, y);
    w.create('TrashBananaPeel', x + 0.5, y + 0.25);
    for (let i = 0; i < 8; i++) { walk(w, e, { dx: 127, dy: 0, run }); step(w); }
    expect(e.body!.downUntil > w.tick).toBe(run);
  }
});

test('pulling needs a hand and slows you by 5%', () => {
  const w = world(), [x, y] = clearing(room()), e = person(w, 'Passenger', x, y), c = w.create('CrateGenericSteel', x - 1, y);
  act(w, e, { t: 'verb', id: c.id, v: 'pull' }); expect(e.body!.pulling).toBe(c.id);
  const x0 = e.x; for (let i = 0; i < 10; i++) { walk(w, e, { dx: 127, dy: 0, run: false }); step(w); }
  expect(e.x - x0).toBeCloseTo(2.5 * 0.95 * 0.5, 2); expect(c.x).toBeGreaterThan(x - 0.9);
});

test('wire formats survive a round trip', () => {
  const s = { tick: 99, ack: 65535, x: 12.5, y: 7.25, factor: 0.95, dir: 3, updates: [{ id: 300, proto: 12, x: 5000, y: 60, state: 9, extra: '{"n":"Zoë"}' }, { id: 5, x: 1, y: 2 }], removed: [7, 70000] };
  expect(decodeSnapshot(encodeSnapshot(new Writer(), s))).toMatchObject({ ...s, factor: 0.95 });
  const list = [{ dx: -127, dy: 5, run: true }, { dx: 0, dy: 0, run: false }];
  expect(decodeInputs(encodeInputs(65535, list))).toEqual({ first: 65535, list });
  expect(decodeInputs(new Uint8Array([2, 0, 0, 9, 1]))).toBeNull();
});

test('half-heard speech loses letters but keeps its shape', () => { const g = garble('the captain has a gun', 0.5); expect(g).toHaveLength(21); expect(g).toMatch(/~/); expect(g).not.toBe('the captain has a gun'); });
test('the filter leaves ordinary words and mild swearing alone', () => { for (const s of ['grass class', 'oh shit the assistant', 'Scunthorpe']) expect(mask(s)).toBe(s); });

test('same seed and same inputs give the same shift', () => {
  const once = () => {
    const h = createHash('sha256'), r = room({ seed: 5 }), a = new Phone(r, 'a').join('Ann'), b = new Phone(r, 'b').join('Bob', 'Chef');
    run(r, 1500, (i) => { a.push(i % 200 < 100 ? 127 : -127, i % 60, i % 90 > 40); if (i % 37 === 0) b.act({ t: 'say', ch: 'local', text: `line ${i}` }); if (i === 700) b.drop(); if (i === 1200) b.open(); });
    for (const e of r.w.ents.values()) h.update(`${e.id}${e.p}${e.x}${e.y}${e.holder}${e.slot}`);
    return h.digest('hex');
  };
  expect(once()).toBe(once());
});
void meet;

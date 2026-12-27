import { describe, expect, test } from 'vitest';
import { MAP, Phone, meet, room, run } from './helpers.ts';
import { fuzz } from './fuzz.ts';
import { World } from '../sim/world.ts';
import { DOOR } from '../sim/world.ts';

const two = (o = {}) => { const r = room({ crew: 2, ...o }); const a = new Phone(r, 'tok-a').join('Ann Archer'), b = new Phone(r, 'tok-b').join('Bob Baker', 'Captain'); run(r, 2); return { r, a, b }; };

test('milestone check: two people share a room, trade an item, and survive a dropped connection', () => {
  const { r, a, b } = two();
  meet(r, a, b); run(r, 2);
  expect(a.ents.get(b.id)?.extra.n).toBe('Bob Baker');
  const pen = r.w.create('Pen', a.me.x, a.me.y); r.w.put(pen, a.me, 'hand0');
  a.act({ t: 'tap', id: b.id }); run(r, 6);
  expect(b.last('offer')).toMatchObject({ from: 'Ann Archer', item: { p: 'Pen' } });
  b.tell({ t: 'offer', yes: true }); run(r, 2);
  expect(b.last('inv').hands[0]).toMatchObject({ id: pen.id });
  expect(a.last('inv').hands[0]).toBeNull();
  const body = b.id;
  b.drop(); run(r, 9 * 20);
  expect(b.s.stand).toBeNull();
  run(r, 2 * 20); expect(b.s.stand).toBeTruthy();
  a.act({ t: 'say', ch: 'local', text: 'you there Bob?' }); run(r, 200);
  b.open(); run(r, 3);
  expect(b.id).toBe(body); expect(b.s.stand).toBeNull();
  expect(b.last('inv').hands[0]).toMatchObject({ id: pen.id });
  expect(b.last('welcome').back).toMatchObject({ stood: true });
  expect(b.last('welcome').back.missed.join()).toContain('you there Bob?');
  const x = b.me.x; for (let i = 0; i < 10; i++) { b.push(-127, 0); r.tick(); }
  expect(b.me.x).toBeLessThan(x);
});

test('crew stays at its size as people come and go', () => {
  const r = room({ crew: 24 }); expect(r.w.bodies.size).toBe(24);
  const p = Array.from({ length: 5 }, (_, i) => new Phone(r, `t${i}`).join(`Person ${i}`, 'Captain')); run(r, 2);
  expect(r.w.bodies.size).toBe(24);
  expect(p.filter((x) => x.last('welcome')).length).toBe(1); // one captain only; the rest are sent back to choose
  p[1].join('Person 1', 'Janitor'); expect(p[1].last('welcome').job).toBe('Janitor'); expect(r.w.bodies.size).toBe(24);
});

describe('nothing leaks', () => {
  test('a person out of sight never appears in the traffic', () => {
    const { r, a, b } = two(), secret = b.id;
    const [x, y] = MAP.spawns.Captain[0]; r.w.moveTo(b.me, x + 0.5, y + 0.5);
    run(r, 1); a.raw = []; a.got = a.got.filter((m) => m.t === 'welcome');
    let seen = 0;
    run(r, 400, (i) => { b.push(i % 40 < 20 ? 127 : -127, 0); if (a.ents.has(secret)) seen++; if (i === 50) b.act({ t: 'say', ch: 'whisper', text: 'the code is 4821' }); });
    expect(seen).toBe(0); expect(a.raw.join()).not.toContain('4821');
    expect(a.raw.filter((m) => /"t":"(chat|fx)"/.test(m)).join()).not.toContain('Bob Baker');
  });
  test('radio reaches only headsets with that channel', () => {
    const { r, a, b } = two();
    b.act({ t: 'say', ch: 'Command', text: 'nuke codes are safe' }); b.act({ t: 'say', ch: 'Common', text: 'hello station' }); run(r, 2);
    expect(a.raw.join()).not.toContain('nuke codes'); expect(a.raw.join()).toContain('hello station');
    a.act({ t: 'say', ch: 'Command', text: 'let me in' }); run(r, 1); expect(a.last('toast').text).toMatch(/does not have/);
  });
  test('radio stops when telecoms is gone', () => {
    const { r, a, b } = two();
    for (const id of [...r.w.servers]) r.w.remove(r.w.get(id)!);
    b.act({ t: 'say', ch: 'Common', text: 'hello station' }); run(r, 1);
    expect(a.raw.join()).not.toContain('hello station'); expect(b.last('toast').text).toMatch(/static/);
  });
  test('bags, tokens, seed and who is a stand-in are never sent', () => {
    const r = room({ seed: 987654321, crew: 24 }), a = new Phone(r, 'tok-secret-a').join('Ann'), b = new Phone(r, 'tok-secret-b').join('Bob'); run(r, 600, () => a.push(90, 90));
    const t = a.raw.join('\n');
    for (const bad of ['tok-secret', '987654321', '"bot"', 'stand"', 'access']) expect(t).not.toContain(bad);
    const inBag = r.w.get(b.me.body!.slots.back)!.items![0]; expect([...a.ents.keys()]).not.toContain(inBag);
    a.got = []; a.tell({ t: 'examine', id: inBag }); a.tell({ t: 'verbs', id: inBag }); run(r, 1);
    expect(a.last('examine')).toBeUndefined(); expect(a.last('verbs').list).toEqual([]);
    expect(Object.keys(a.s && new Phone(r, 'tok-secret-a').last('welcome')).length).toBeGreaterThan(3);
  });
  test('shut doors hide what is behind them', () => {
    const w = new World(MAP, 1);
    const d = [...w.doors].map((i) => w.get(i)!).find((e) => e.def.occluder !== false && !w.blocked(Math.floor(e.x), Math.floor(e.y) - 1) && !w.blocked(Math.floor(e.x), Math.floor(e.y) + 1))!;
    const r = room({ crew: 0 }), a = new Phone(r, 'a').join('Ann'), b = new Phone(r, 'b').join('Bob');
    r.w.moveTo(a.me, d.x, d.y - 1); r.w.moveTo(b.me, d.x, d.y + 1); run(r, 2);
    expect(a.ents.has(b.id)).toBe(false);
    const door = r.w.doorAt(Math.floor(d.x), Math.floor(d.y))!; door.door = { state: DOOR.open, until: 1e9, denyUntil: 0 }; r.w.refreshSolid(door); run(r, 1);
    expect(a.ents.has(b.id)).toBe(true);
  });
});

describe('bad input', () => {
  test('junk messages change nothing and break nothing', () => {
    const { r, a } = two();
    for (const m of ['', '{', 'null', '[]', '{"t":"act"}', '{"t":"act","i":{"t":"tap"}}', '{"t":"act","i":{"t":"move","id":1}}', '{"t":"act","i":{"t":"throw","x":null}}', '{"t":"act","i":{"t":"hand","i":7}}', '{"t":"verbs","x":"a"}', 'x'.repeat(9000)]) r.receive(a.s, m);
    a.act({ t: 'move', id: a.me.body!.slots.back, to: { k: 'slot', s: '__proto__' } }); a.act({ t: 'move', id: a.me.body!.slots.back, to: { k: 'store', id: a.me.body!.slots.back } });
    r.receive(a.s, new Uint8Array([2, 1])); r.receive(a.s, new Uint8Array(0)); run(r, 5);
    expect(a.me.body!.slots.back).toBeTruthy();
  });
  test('sending inputs faster than real time does not make you faster', () => {
    const { r, a, b } = two(); meet(r, a, b); r.w.moveTo(b.me, a.me.x, a.me.y + 1);
    const x = a.me.x; let dist = 0, px = x, py = a.me.y;
    run(r, 100, (i) => { for (let k = 0; k < 6; k++) a.push(i % 10 < 5 ? 127 : -127, 0, true); dist += Math.hypot(a.me.x - px, a.me.y - py); px = a.me.x; py = a.me.y; });
    expect(dist).toBeLessThan(4.5 * 5 * 1.12);
  });
  test('chat floods are cut off and names are cleaned', () => {
    const { r, a, b } = two(); meet(r, a, b); run(r, 1);
    for (let i = 0; i < 40; i++) a.act({ t: 'say', ch: 'local', text: `spam ${i}` }); run(r, 2);
    expect(b.all('chat').filter((c) => /spam/.test(c.x)).length).toBeLessThan(8);
    const c = new Phone(r, 'c').join('<img src=x onerror=1>\u202e', 'Chef'); run(r, 1); expect(c.last('welcome').name).not.toMatch(/[<>=\u202e]/);
  });
});

test('a slow line is skipped over, then catches up in one go', () => {
  const { r, a, b } = two(); meet(r, a, b); run(r, 2);
  a.slow = 1e6; const t = a.snap.tick; run(r, 40, () => b.push(127, 0)); expect(a.snap.tick).toBe(t);
  a.slow = 0; run(r, 1); expect(a.ents.get(b.id).x).toBeCloseTo(b.me.x, 1);
});

test('voting someone off needs more than half, and works on anyone', () => {
  const r = room({ crew: 4 }), p = [0, 1, 2].map((i) => new Phone(r, `v${i}`).join(`Voter ${i}`, ['Chef', 'Janitor', 'Captain'][i])); run(r, 12);
  p[0].tell({ t: 'votekick', name: 'Voter 2' }); run(r, 1); expect(p[1].last('vote').name).toBe('Voter 2'); expect(p[2].closed).toBe('');
  p[1].tell({ t: 'vote', yes: true }); run(r, 1); expect(p[2].closed).toMatch(/voted/); expect(r.w.bodies.size).toBe(4);
  p[2].open(); expect(p[2].closed).toMatch(/removed/);
});

test('traffic stays far below 15 KB a second', () => {
  const r = room({ crew: 24 }), p = [0, 1, 2, 3].map((i) => new Phone(r, `n${i}`).join(`Net ${i}`)); meet(r, p[0], p[1]); run(r, 1); const b0 = p[0].bytes;
  run(r, 1200, (i) => p.forEach((q, k) => q.push(127 * Math.cos(i / 40 + k), 127 * Math.sin(i / 40 + k), true)));
  expect((p[0].bytes - b0) / 60 / 1024).toBeLessThan(5);
});

test('random actions with random things in hand never break the shift', () => { expect([...fuzz(11, 2500), ...fuzz(12, 2500)]).toEqual([]); }, 60_000);

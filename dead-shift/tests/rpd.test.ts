import { expect, test } from 'vitest';
import { Phone, clearing, room, run } from './helpers.ts';
import { act as perform } from '../sim/actions.ts';
import { G, GASES, mix, pour, pressureOf, total } from '../sim/gas.ts';
import { AMBER, GREEN, HV, PLAIN } from '../sim/map.ts';
import { ends, jointAt, pipeAt } from '../sim/pipes.ts';
import { gridOf, pipeTick } from '../sim/power.ts';
import { rpdOf, rpdTick } from '../sim/rpd.ts';
import { openPair } from '../sim/strain.ts';
import type { Ent } from '../sim/world.ts';

const O = GASES.indexOf('Oxygen'), PL = GASES.indexOf('Plasma');
function shop() {
  const r = room({ seed: 5, crew: 4, threat: 'calm', solo: true } as any), a = new Phone(r, 'a').join('Ada Quill', 'AtmosphericTechnician'); run(r, 5); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); }
  const w = r.w, [cx, cy] = clearing(r), x = Math.floor(cx), y = Math.floor(cy), k = w.at(x, y); w.moveTo(a.me, cx, cy); a.me.body!.seat = 0; for (const h of [0, 1]) { const t = w.get(a.me.body!.hands[h]); if (t) w.remove(t); }
  for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) if (w.floorId(k + i + j * w.w)) w.setTile(k + i + j * w.w, { floor: 'FloorSteel', under: 0 }); gridOf(w); run(r, 5);
  const act = (i: any) => { a.me.body!.nextUse = 0; const did = perform(w, a.me, i); run(r, 25); return did; }, give = (id: string): Ent => { const b = a.me.body!, old = w.get(b.hands[b.active]); if (old) w.remove(old); const t = w.create(id, a.me.x, a.me.y); w.put(t, a.me, `hand${b.active}`); return t; };
  const at = (q: number, bit = 0) => pipeAt(w, gridOf(w), q, 0, bit)!, on = (q: number, p: string) => [...w.on(q % w.w, Math.floor(q / w.w))].map((i) => w.get(i)!).find((e) => e.p === p), pump = (sec: number) => { for (let i = 0; i < sec * 2; i++) { for (const f of w.fittings) { const e = w.get(f); if (e) e.powered = true; } pipeTick(w, 0.5); } };
  return { r, w, a, x, y, k, act, give, at, on, pump };
}
test('the dispenser lays pipe through the floor, builds a pump on it, and takes both out, all without steel', () => {
  const { w, x, y, k, act, give, on, a, at, pump } = shop(), d = give('RPD'); act({ t: 'use' }); expect(a.me.body!.ui).toBe(d.id);
  for (const i of [-1, 1]) { expect(act({ t: 'tile', x: x + i + 0.5, y: y + 0.5 })).toBe(true); expect(w.under[k + i] & PLAIN).toBeTruthy(); expect(w.floorId(k + i)).toBe('FloorSteel'); } expect(act({ t: 'tile', x: x + 1.5, y: y + 0.5 })).toBe(false);
  expect(act({ t: 'set', id: d.id, do: 'make', s: 'GasPressurePump' })).toBe(true); act({ t: 'set', id: d.id, do: 'dir', v: 2 }); act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); const p = on(k, 'GasPressurePump')!; expect(p).toBeTruthy(); expect(p.dir).toBe(2);
  pour(mix(500, { Oxygen: 60 }), at(k - 1), Infinity); p.on = true; pump(4); expect(pressureOf(at(k + 1))).toBeGreaterThan(90); act({ t: 'tap', id: p.id }); expect(a.me.body!.ui).toBe(p.id); // tapped again it opens
  act({ t: 'set', id: d.id, do: 'out' }); a.me.body!.ui = d.id; act({ t: 'set', id: d.id, do: 'out' }); act({ t: 'tap', id: p.id }); expect(w.get(p.id)).toBeFalsy(); act({ t: 'tile', x: x + 1.5, y: y + 0.5 }); expect(w.under[k + 1]).toBe(0);
  expect(act({ t: 'set', id: d.id, do: 'make', s: 'Singularity' })).toBe(false); expect(act({ t: 'set', id: d.id, do: 'pipe', v: HV })).toBe(false);
});
test('it lays pipe behind whoever walks with it, and only while it is held', () => {
  const { w, k, give, a, y, x, act } = shop(), d = give('RPD'); a.me.body!.ui = d.id; expect(act({ t: 'set', id: d.id, do: 'pipe', v: AMBER })).toBe(true); act({ t: 'set', id: d.id, do: 'walk' }); for (const i of [0, 1, 2]) { w.moveTo(a.me, x + i + 0.5, y + 0.5); rpdTick(w); } for (const i of [0, 1, 2]) expect(w.under[k + i]).toBe(AMBER);
  a.me.body!.active = 1 - a.me.body!.active as 0 | 1; w.moveTo(a.me, x - 0.5, y + 0.5); rpdTick(w); expect(w.under[k - 1]).toBe(0);
});
test('colours cross without mixing, and a pump set to one leaves the other running under it', () => {
  const { w, k, at, give, a, act, x, y, on, pump } = shop(); for (const i of [-1, 1]) w.setTile(k + i, { under: PLAIN }); for (const j of [-1, 0, 1]) w.setTile(k + j * w.w, { under: w.under[k + j * w.w] | GREEN }); gridOf(w); pour(mix(500, { Oxygen: 80 }), at(k - 1), Infinity); pour(mix(500, { Plasma: 30 }), at(k - w.w), Infinity);
  const d = give('RPD'); a.me.body!.ui = d.id; act({ t: 'set', id: d.id, do: 'make', s: 'GasValve' }); act({ t: 'set', id: d.id, do: 'lay', v: PLAIN }); act({ t: 'set', id: d.id, do: 'dir', v: 2 }); act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); expect(on(k, 'GasValve')!.lay).toBe(PLAIN); expect(w.under[k]).toBe(GREEN); pump(3);
  expect(at(k + 1).m[O]).toBeGreaterThan(30); expect(at(k + 1).m[PL]).toBe(0); expect(at(k + w.w).m[PL]).toBeCloseTo(30, 3); expect(at(k + w.w).m[O]).toBe(0);
});
test('a window holds the air of the station, and bursts under what glass cannot bear', () => {
  const { w, k, pump } = shop(); w.setTile(k, { wall: 'Window' }); const q = k + 1, load = (n: number) => { for (let g = 0; g < G; g++) w.gas.moles[q * G + g] = 0; w.gas.moles[q * G + O] = n; w.gas.temp[q] = 293; }; load(100); pump(5); expect(w.wallId(k)).toBe('Window'); expect(w.tileHurt.get(k)).toBeFalsy(); // about a kilopascal for each mole over a tile
  for (let i = 0; i < 120 && w.wallId(k) === 'Window'; i++) { load(9000); pump(0.5); } expect(w.wallId(k)).not.toBe('Window'); w.setTile(k, { wall: 'ReinforcedWindow' }); load(9000); pump(0.5); expect(w.wallId(k)).toBe('ReinforcedWindow');
});
test('two tanks and a valve: nothing much with air, a crater with what burns', () => {
  const { w, k, act, give, a, pump } = shop(); const pair = (one: Record<string, number>, two: Record<string, number>, t: number) => { const v = give('TankValve'); for (const [m, T] of [[one, t], [two, 293]] as [Record<string, number>, number][]) { const g = w.create('AirTank', a.me.x, a.me.y); g.air = mix(5, m, T); act({ t: 'tap', id: g.id }); expect(g.holder).toBe(v.id); } return v; };
  const dull = pair({ Oxygen: 0.5 }, { Oxygen: 0.5 }, 293); act({ t: 'use' }); expect(a.me.body!.ui).toBe(dull.id); expect(act({ t: 'set', id: dull.id, do: 'open' })).toBe(true); expect(dull.air).toBeTruthy(); pump(20); expect(w.get(dull.id)).toBeTruthy(); w.remove(dull);
  const hot = pair({ Plasma: 0.9 }, { Oxygen: 2 }, 1500); openPair(w, hot, a.me); const hp = a.me.body!.life.dmg; for (let i = 0; i < 60 && w.get(hot.id); i++) pump(0.5); expect(w.get(hot.id)).toBeFalsy(); expect(Object.values(hp).reduce((n, v) => n + v, 0)).toBeGreaterThan(30); void k;
});
test('hot gas through the turbine makes power and comes out cooler; pushed too far it flies apart', () => {
  const { w, k, at, pump } = shop(); for (const i of [-3, -2, -1, 1, 2, 3]) w.setTile(k + i, { under: PLAIN }); w.setTile(k, { under: HV }); const e = w.create('GasTurbine', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 2); e.on = true; e.touchedBy = 0; const g = gridOf(w); expect(g.others).toContain(e);
  pour(mix(500, { CarbonDioxide: 200 }, 1500), at(k - 1), Infinity); const j = total(at(k - 1).m); pump(2); expect(e.rotor!.rpm).toBeGreaterThan(300); expect(total(at(k + 1).m)).toBeGreaterThan(5); expect(at(k + 1).t).toBeLessThan(1450); expect(total(at(k - 1).m) + total(at(k + 1).m)).toBeCloseTo(j, 3);
  for (let i = 0; i < 200 && w.get(e.id); i++) { at(k - 1).m.fill(0); at(k + 1).m.fill(0); pour(mix(500, { CarbonDioxide: 900 }, 4000), at(k - 1), Infinity); pump(0.5); } expect(w.get(e.id)).toBeFalsy();
});
test('a radiator gives the heat in the pipe to the room, and to nothing at all in space', () => {
  const { w, k, at, pump } = shop(); for (const i of [-1, 1]) w.setTile(k + i, { under: PLAIN }); w.create('HeatExchanger', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 2); gridOf(w); pour(mix(500, { Nitrogen: 300 }, 900), at(k - 1), Infinity); const room0 = w.gas.temp[k]; pump(10); expect(at(k + 1).t).toBeLessThan(800); expect(w.gas.temp[k]).toBeGreaterThan(room0 + 20); expect(total(at(k + 1).m)).toBeGreaterThan(20);
});
test('a dispenser on its settings says what it can do and nothing more', () => { const { give } = shop(), d = give('RPD'); expect(rpdOf(d)).toMatchObject({ what: PLAIN, walk: false }); });
test('a recycler wants heat and pressure, and a condenser fills a beaker', () => {
  const { w, k, at, pump, give, act } = shop(); for (const i of [-1, 1, 2]) w.setTile(k + i, { under: PLAIN }); w.create('GasRecycler', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 2); pour(mix(500, { CarbonDioxide: 40 }), at(k - 1), Infinity); pump(2); expect(at(k + 1).m[O]).toBe(0); const CO = GASES.indexOf('CarbonDioxide'); expect(at(k + 1).m[CO]).toBeGreaterThan(1);
  pour(mix(500, { CarbonDioxide: 400 }, 1500), at(k - 1), Infinity); pump(1); expect(at(k + 1).m[O]).toBeGreaterThan(5); const c = w.create('GasCondenser', (k % w.w) + 2.5, Math.floor(k / w.w) + 0.5, 0); c.on = true; pump(60); expect(c.soln!.Oxygen).toBeGreaterThan(1); const cup = give('Beaker'); w.moveTo(w.owner(cup), (k % w.w) + 2.5, Math.floor(k / w.w) + 1.5); act({ t: 'tap', id: c.id }); expect(cup.soln!.Oxygen).toBeGreaterThan(0.5);
});
test('a technician who has seen a dispenser mends a cut pipe with it, and spends no steel', () => {
  const r = room({ seed: 11, crew: 8, threat: 'calm', solo: true } as any); new Phone(r, 'a').join('Ada Quill', 'Passenger'); run(r, 60); const w = r.w, m = (r.crewMinds as any[]).find((q) => /Engineer|Atmos/.test(w.get(q.id)!.body!.job)), e = w.get(m.id)!, laid: string[] = [];
  const free = [...w.under].map((u, k) => ({ u, k })).filter(({ u, k }) => u & 24 && w.floorId(k) && !w.wallId(k) && !w.blocked(k % w.w, Math.floor(k / w.w))).sort((a, b) => Math.hypot((a.k % w.w) - e.x, Math.floor(a.k / w.w) - e.y) - Math.hypot((b.k % w.w) - e.x, Math.floor(b.k / w.w) - e.y)), k = free[0].k, was = w.under[k]; const d = w.create('RPD', e.x, e.y); w.setTile(k, { floor: 'Plating', under: was & ~24 }); const old = w.log.bind(w); (w as any).log = (i: number, s: string) => { if (/laid pipe/.test(s)) laid.push(w.get(w.get(i)!.body!.hands[w.get(i)!.body!.active])?.p ?? ''); return old(i, s); };
  for (let i = 0; i < 200 && w.under[k] !== was; i++) run(r, 20); expect(w.under[k]).toBe(was); expect(laid).toContain('RPD'); void d;
}, 60_000);
test('two machines side by side join with no pipe between them, and what is there gets out when one goes', () => {
  const { r, w, k, x, y, at, give, act, a, on, pump } = shop(), d = give('RPD'), set = (o: string, v = 0, s = '') => { a.me.body!.ui = d.id; return act({ t: 'set', id: d.id, do: o, v, s }); };
  for (const i of [-1, 2]) w.setTile(k + i, { under: PLAIN }); set('make', 0, 'GasPressurePump'); set('dir', 2); act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); act({ t: 'tile', x: x + 1.5, y: y + 0.5 }); const p = on(k, 'GasPressurePump')!, q = on(k + 1, 'GasPressurePump')!; expect(p && q).toBeTruthy(); p.on = q.on = true;
  pour(mix(500, { Oxygen: 80 }), at(k - 1), Infinity); pump(6); expect(pressureOf(at(k + 2))).toBeGreaterThan(90); const g = gridOf(w); expect(g.joints.size).toBe(1); q.on = false; pump(3); const held = total([...g.joints.values()][0].m); expect(held).toBeGreaterThan(5);
  const air = () => w.gas.at(k).m[O] /* the tile it opens on */, was = air(); w.remove(q); w.rewire = true; pump(0.5); expect(g.joints.size).toBe(0); expect(air() - was).toBeGreaterThan(held * 0.9); void r;
});
test('machines set to different colours, or not mouth to mouth, stay apart', () => {
  const { w, k, x, y } = shop(), put = (p: string, i: number, dir: number, lay = 0) => { const e = w.create(p, x + i + 0.5, y + 0.5, dir); e.still = true; if (lay) e.lay = lay; return e; }; const a1 = put('GasPressurePump', 0, 2, AMBER), b1 = put('GasPressurePump', 1, 2, GREEN); expect(jointAt(w, a1, k + 1)).toBe(-1); b1.lay = 0; expect(jointAt(w, a1, k + 1)).toBeGreaterThan(0); expect(jointAt(w, a1, k + 1)).toBe(jointAt(w, b1, k)); b1.dir = 0; expect(jointAt(w, a1, k + 1)).toBe(-1);
});
test('a pump put on a crossing takes the place of the pipe it joins, leaves the other, and spills nothing', () => {
  const { w, k, x, y, at, give, act, a, on } = shop(), d = give('RPD'); for (const i of [-1, 0, 1]) { w.setTile(k + i, { under: w.under[k + i] | PLAIN }); w.setTile(k + i * w.w, { under: w.under[k + i * w.w] | 8 }); } pour(mix(500, { Plasma: 30 }), at(k, PLAIN), Infinity); gridOf(w); const inPipes = () => (gridOf(w), at(k - 1, PLAIN).m[PL] + (at(k + 1, PLAIN) === at(k - 1, PLAIN) ? 0 : at(k + 1, PLAIN).m[PL])), was = inPipes(); expect(was).toBeGreaterThan(5);
  a.me.body!.ui = d.id; act({ t: 'set', id: d.id, do: 'make', s: 'GasPressurePump' }); act({ t: 'set', id: d.id, do: 'dir', v: 2 }); act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); const p = on(k, 'GasPressurePump')!; expect(w.under[k]).toBe(8); expect(p.lay).toBe(PLAIN); expect(inPipes()).toBeCloseTo(was, 1);
});
test('across a pipe a pump turns to run along it, and a filter goes in with its side pipe where it was asked for', () => {
  const { w, k, x, y, give, act, a, on } = shop(), d = give('RPD'), set = (o: string, v = 0, s = '') => { a.me.body!.ui = d.id; return act({ t: 'set', id: d.id, do: o, v, s }); }; for (const i of [-1, 0, 1]) w.setTile(k + i, { under: GREEN });
  set('make', 0, 'GasPressurePump'); set('dir', 0); act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); expect(on(k, 'GasPressurePump')!.dir).toBe(2); w.remove(on(k, 'GasPressurePump')!);
  set('lay', GREEN); set('make', 0, 'GasFilter'); set('dir', 2); set('lay', GREEN); const [i0, o0] = [k - 1, k + 1]; act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); const f = on(k, 'GasFilter')!; expect(ends(w, f)).toEqual([i0, o0, k + w.w]);
  a.me.body!.ui = f.id; act({ t: 'set', id: f.id, do: 'flip' }); const g = on(k, 'GasFilterFlipped')!; expect(ends(w, g)).toEqual([i0, o0, k - w.w]); expect(g.lay).toBe(GREEN); w.remove(g);
  set('flip'); act({ t: 'tile', x: x + 0.5, y: y + 0.5 }); expect(ends(w, on(k, 'GasFilterFlipped')!)).toEqual([i0, o0, k - w.w]);
});
test('pipe laid at a walk has no gaps where the walk was slantwise', () => {
  const { w, k, give, a, x, y, act } = shop(), d = give('RPD'); a.me.body!.ui = d.id; act({ t: 'set', id: d.id, do: 'pipe', v: GREEN }); act({ t: 'set', id: d.id, do: 'walk' }); for (const i of [0, 1]) { w.moveTo(a.me, x + i + 0.5, y + i + 0.5); rpdTick(w); } expect(w.under[k] & GREEN && w.under[k + 1 + w.w] & GREEN).toBeTruthy(); expect((w.under[k + 1] | w.under[k + w.w]) & GREEN).toBeTruthy(); const g = gridOf(w); expect(g.green.id[k]).toBe(g.green.id[k + 1 + w.w]);
});
test('gas in a pipe that runs through a wall is not lost when the pipe is taken out', () => {
  const { w, k, at } = shop(); const wall = k + 1; w.setTile(wall, { wall: 'WallSolid' } as any); for (const i of [0, 1, 2]) w.setTile(k + i, { under: GREEN }); gridOf(w); expect(w.gas.open[wall]).toBeFalsy(); pour(mix(500, { Plasma: 60 }), at(k, GREEN), Infinity);
  w.setTile(wall, { under: 0 }); gridOf(w); expect(at(k, GREEN).m[PL] + at(k + 2, GREEN).m[PL]).toBeCloseTo(60, 1); w.setTile(k, { under: 0 }); w.setTile(k + 2, { under: 0 }); gridOf(w); let n = 0; for (let j = -2; j <= 2; j++) for (let i = -3; i <= 4; i++) if (w.gas.open[k + i + j * w.w]) n += w.gas.at(k + i + j * w.w).m[PL]; expect(n).toBeCloseTo(60, 1);
});
test('reinforced glass holds any pressure and lets nothing past, and plain glass beside it still bursts', () => {
  const { r, w, k, pump } = shop(), W = w.w, ring = [k - W - 1, k - W, k - W + 1, k - 1, k + 1, k + W - 1, k + W, k + W + 1]; for (const q of ring) w.setTile(q, { wall: 'ReinforcedWindow' });
  const load = (kpa: number) => { for (let g = 0; g < G; g++) w.gas.moles[k * G + g] = 0; w.gas.temp[k] = 293; w.gas.moles[k * G + PL] = kpa * (2500 / (8.314 * 293)); }, out = () => { let n = 0; for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) if (i || j) n += w.gas.at(k + i + j * W).m[PL]; return n; };
  load(200000); const held = w.gas.at(k).m[PL]; pump(60); run(r, 600); expect(ring.every((q) => w.wallId(q) === 'ReinforcedWindow' && !w.tileHurt.get(q))).toBe(true); expect(w.gas.at(k).m[PL]).toBeCloseTo(held, 0); expect(out()).toBe(0);
  w.setTile(k + 1, { wall: 'Window' }); pump(10); expect(w.wallId(k + 1)).not.toBe('Window'); expect(w.wallId(k - 1)).toBe('ReinforcedWindow');
});
test('pipes and what joins them hold any pressure, hot or cold', () => {
  const { r, w, k, at, pump } = shop(), run2 = [k - 2, k - 1, k + 1, k + 2]; for (const q of run2) w.setTile(q, { under: GREEN }); const v = w.create('GasValve', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 2); v.still = true; v.lay = GREEN; v.tune = { n: 0 } as any; w.fittings.add(v.id); v.on = true; w.rewire = true; gridOf(w);
  const n = 400000; pour(mix(500, { Plasma: n }, 3000), at(k - 1, GREEN), Infinity); pump(20); expect(pressureOf(at(k + 1, GREEN))).toBeGreaterThan(1e6); run(r, 600); const loose = () => { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) s += w.gas.at(k + i + j * w.w).m[PL]; return s; };
  for (const q of run2) expect(w.under[q] & GREEN).toBeTruthy(); expect(w.get(v.id)).toBeTruthy(); expect(at(k - 1, GREEN).m[PL] + at(k + 1, GREEN).m[PL]).toBeCloseTo(n, 0); expect(loose()).toBe(0);
});

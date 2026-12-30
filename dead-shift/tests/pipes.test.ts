import { expect, test } from 'vitest';
import { Phone, clearing, room, run } from './helpers.ts';
import type { Room } from '../sim/room.ts';
import type { Ent } from '../sim/world.ts';
import { act as perform } from '../sim/actions.ts';
import { G, GASES, mix, pour, pressureOf, total } from '../sim/gas.ts';
import { OFF, gridOf, pipeTick, setAlarm } from '../sim/power.ts';
import { glimpse } from '../sim/consoles.ts';
import { pipeAt } from '../sim/pipes.ts';
import { PLAIN } from '../sim/map.ts';

const O = GASES.indexOf('Oxygen'), N = GASES.indexOf('Nitrogen'), PL = GASES.indexOf('Plasma');
function shop() {
  const r = room({ seed: 5, crew: 4, threat: 'calm', solo: true } as any), a = new Phone(r, 'a').join('Ada Quill', 'AtmosphericTechnician'); run(r, 5); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); }
  const w = r.w, [cx, cy] = clearing(r), x = Math.floor(cx), y = Math.floor(cy); w.moveTo(a.me, cx, cy + 0.0); a.me.body!.seat = 0; for (const h of [0, 1]) { const t = w.get(a.me.body!.hands[h]); if (t) w.remove(t); } run(r, 5);
  // An open row, bare of tiles, with the pipe the station came with taken out of it.
  const k = w.at(x, y); for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) if (w.floorId(k + i + j * w.w)) w.setTile(k + i + j * w.w, { floor: 'Plating', under: 0 }); gridOf(w);
  const act = (i: any) => { a.me.body!.nextUse = 0; const did = perform(w, a.me, i); run(r, 25); return did; }, give = (id: string, n = 1): Ent => { const b = a.me.body!, old = w.get(b.hands[b.active]); if (old) w.remove(old); const t = w.create(id, a.me.x, a.me.y); if (t.def.stack) t.count = n; w.put(t, a.me, `hand${b.active}`); return t; };
  return { r, w, a, x, y, k, act, give };
}
type Shop = ReturnType<typeof shop>;
const lay = (s: Shop, ks: number[]) => { for (const k of ks) s.w.setTile(k, { under: s.w.under[k] | PLAIN }); gridOf(s.w); }, at = (s: Shop, k: number) => pipeAt(s.w, gridOf(s.w), k)!;
const fill = (s: Shop, k: number, moles: Record<string, number>, t = 293.15) => pour(mix(1000, moles, t), at(s, k), Infinity);
const put = (s: Shop, p: string, k: number, dir: number) => { const e = s.w.create(p, (k % s.w.w) + 0.5, Math.floor(k / s.w.w) + 0.5, dir); e.on = true; e.powered = true; return e; };
const pump = (s: Shop, sec: number) => { for (let i = 0; i < sec * 2; i++) { for (const f of s.w.fittings) { const e = s.w.get(f); if (e) e.powered = true; }; pipeTick(s.w, 0.5); } };

test('pipe is laid, joined to a pump, and cut out again with steel, a spanner of nothing and a welder', () => {
  const s = shop(), { w, k, act, give, x, y } = s; const steel = give('SheetSteel', 20), had = steel.count!;
  for (const i of [-1, 1]) { expect(act({ t: 'build', id: 'pipe-gas', x: x + i, y })).toBe(true); expect(w.under[k + i] & PLAIN).toBeTruthy(); } expect(steel.count).toBe(had - 2); expect(act({ t: 'build', id: 'pipe-gas', x: x + 1, y })).toBe(false);
  s.a.me.dir = 2; act({ t: 'build', id: 'fit-GasPressurePump', x, y }); const p = [...w.ents.values()].find((e) => e.p === 'GasPressurePump')!; expect(p).toBeTruthy(); expect(p.dir).toBe(2); expect(steel.count).toBe(had - 4); fill(s, k - 1, { Oxygen: 50 });
  act({ t: 'tap', id: p.id }); expect(s.a.me.body!.ui).not.toBe(p.id); // hands full of steel
  w.toFloor(steel, x - 0.5, y + 1); act({ t: 'tap', id: p.id }); expect(s.a.last('panel') ?? s.a.me.body!.ui).toBeTruthy(); expect(act({ t: 'set', id: p.id, do: 'on' })).toBe(true); expect(p.on).toBe(true); pump(s, 3); expect(pressureOf(at(s, k + 1))).toBeGreaterThan(95);
  const torch = give('WelderIndustrial'); torch.on = true; act({ t: 'tap', id: p.id }); run(s.r, 10); expect(w.get(p.id)).toBeFalsy(); const air = total(w.gas.moles.slice((k + 1) * G, (k + 2) * G)); act({ t: 'tile', x: x + 1, y }); expect(w.under[k + 1] & PLAIN).toBe(0); gridOf(w); expect(w.gas.total(k + 1)).toBeGreaterThan(0); void air;
});
test('a pump stops at its pressure, a gate never runs backwards, a valve levels both ways', () => {
  const s = shop(), { k } = s; lay(s, [k - 1, k + 1]); fill(s, k - 1, { Oxygen: 100 }); const p = put(s, 'GasPressurePump', k, 2); p.tune!.kpa = 300; pump(s, 5); expect(pressureOf(at(s, k + 1))).toBeCloseTo(300, 0); p.on = false; const was = pressureOf(at(s, k + 1)); pump(s, 3); expect(pressureOf(at(s, k + 1))).toBeCloseTo(was, 3); s.w.remove(p);
  const g = put(s, 'GasPassiveGate', k, 3), a0 = total(at(s, k - 1).m); pump(s, 3); expect(total(at(s, k - 1).m)).toBeCloseTo(a0, 6); g.dir = 2; pump(s, 3); expect(pressureOf(at(s, k - 1))).toBeCloseTo(pressureOf(at(s, k + 1)), 1); s.w.remove(g);
  fill(s, k + 1, { Oxygen: 80 }); const v = put(s, 'GasValve', k, 2); v.on = false; pump(s, 2); expect(pressureOf(at(s, k + 1))).toBeGreaterThan(pressureOf(at(s, k - 1)) + 100); v.on = true; pump(s, 2); expect(pressureOf(at(s, k + 1))).toBeCloseTo(pressureOf(at(s, k - 1)), 1);
});
test('a filter pulls one gas out by the side, and turning it over sends that out of the other', () => {
  const s = shop(), { k, w } = s; lay(s, [k - 1, k + 1, k + w.w, k - w.w]); for (const flip of [false, true]) {
    const f = put(s, flip ? 'GasFilterFlipped' : 'GasFilter', k, flip ? 3 : 2); f.tune!.gas = PL; for (const q of [k - 1, k + 1, k + w.w, k - w.w]) at(s, q).m.fill(0); fill(s, k - 1, { Oxygen: 40, Plasma: 20 }); pump(s, 6);
    const side = flip ? k - w.w : k + w.w, other = flip ? k + w.w : k - w.w; expect(at(s, k + 1).m[PL]).toBeLessThan(0.01); expect(at(s, k + 1).m[O]).toBeGreaterThan(38); expect(at(s, side).m[PL], String(flip)).toBeGreaterThan(19); expect(at(s, side).m[O]).toBeLessThan(0.01); expect(total(at(s, other).m)).toBeLessThan(0.01); w.remove(f);
  }
});
test('a mixer keeps the shares it is given, whatever the heat', () => {
  const s = shop(), { k, w } = s; lay(s, [k - 1, k + 1, k + w.w]); fill(s, k - 1, { Oxygen: 200 }, 400); fill(s, k + w.w, { Nitrogen: 400 }); const f = put(s, 'GasMixer', k, 2); f.tune!.one = 21; f.tune!.kpa = 1000; pump(s, 8); const b = at(s, k + 1), po = (b.m[O] * 400) / (b.m[O] * 400 + b.m[N] * 293.15); expect(po).toBeCloseTo(0.21, 2); expect(pressureOf(b)).toBeGreaterThan(900); expect(pressureOf(b)).toBeLessThan(1150);
  at(s, k - 1).m.fill(0); const n = total(b.m); b.m[N] = 0; pump(s, 3); expect(total(b.m)).toBeLessThan(n);
});
test('a canister wrenched to a port shares with the pipe, and cannot be dragged off', () => {
  const s = shop(), { k, w, x, y, act, give } = s; lay(s, [k + 1, k + 2]); const port = put(s, 'GasPort', k + 1, 0), can = w.create('OxygenCanister', x + 1.5, y + 0.5), n0 = total(can.air!.m); give('Wrench'); act({ t: 'tap', id: can.id }); expect(can.port).toBe(port.id); expect(act({ t: 'verb', id: can.id, v: 'pull' })).toBe(false); pump(s, 3);
  expect(total(at(s, k + 2).m)).toBeGreaterThan(10); expect(total(at(s, k + 2).m) + total(can.air!.m)).toBeCloseTo(n0, 3); act({ t: 'tap', id: can.id }); expect(can.port).toBeFalsy(); const left = total(can.air!.m); pump(s, 3); expect(total(can.air!.m)).toBe(left);
});
test('an injector and an open vent put gas in the room, and a heater warms the pipe', () => {
  const s = shop(), { k, w } = s; lay(s, [k - 1]); fill(s, k - 1, { Plasma: 60 }); const e = put(s, 'GasOutletInjector', k - 1, 0); w.fittings.add(e.id); e.tune = { kpa: 101, rate: 200, gas: -1, one: 50, n: 0 }; pump(s, 1); expect(w.gas.moles[(k - 1) * G + PL]).toBeGreaterThan(5); w.remove(e);
  lay(s, [k + 1]); fill(s, k + 1, { Nitrogen: 100 }); const h = put(s, 'GasThermoMachineHeater', k + 1, 0); h.mode = 500; pump(s, 20); expect(at(s, k + 1).t).toBeGreaterThan(450); w.remove(h); const v = put(s, 'GasPassiveVent', k + 1, 0); pump(s, 3); expect(Math.abs(pressureOf(at(s, k + 1)) - w.gas.pressure(k + 1))).toBeLessThan(20); w.remove(v);
});
test('only somebody with an engineering card sets a pump', () => {
  const s = shop(), { k, w } = s; lay(s, [k - 1, k + 1]); const p = put(s, 'GasPressurePump', k, 2); for (const i of Object.values(s.a.me.body!.slots)) { const e = w.get(i); if (e && (e.def.pda || e.def.idCard)) w.remove(e); } s.a.me.body!.ui = p.id; expect(perform(w, s.a.me, { t: 'set', id: p.id, do: 'kpa', v: 4000 } as any)).toBe(false); expect(p.tune!.kpa).toBe(101);
});
test('an atmospheric technician who sees a cut pipe lays it again, and leaves a pump somebody put there alone', () => {
  const r = room({ seed: 11, crew: 8, threat: 'calm', solo: true } as any); new Phone(r, 'a').join('Ada Quill', 'Passenger'); run(r, 60); const w = r.w, m = (r.crewMinds as any[]).find((q) => w.get(q.id)!.body!.job === 'AtmosphericTechnician') ?? (r.crewMinds as any[]).find((q) => /Engineer/.test(w.get(q.id)!.body!.job)); expect(m).toBeTruthy(); const e = w.get(m.id)!;
  const near = [...w.under].map((u, k) => ({ u, k })).filter(({ u, k }) => u & 24 && w.floorId(k) && !w.wallId(k) && !w.blocked(k % w.w, Math.floor(k / w.w)) && !w.adrift((k % w.w) + 0.5, Math.floor(k / w.w) + 0.5)).sort((a, b) => Math.hypot((a.k % w.w) - e.x, Math.floor(a.k / w.w) - e.y) - Math.hypot((b.k % w.w) - e.x, Math.floor(b.k / w.w) - e.y)), [a] = near, was = w.under[a.k];
  w.setTile(a.k, { floor: 'Plating', under: was & ~24 }); for (let i = 0; i < 300 && w.under[a.k] !== was; i++) run(r, 20); expect(w.under[a.k]).toBe(was);
  w.setTile(a.k, { under: was & ~24 }); const p = put({ w } as Shop, 'GasPressurePump', a.k, 0); run(r, 20 * 60); expect(w.under[a.k] & 24).toBe(0); expect(w.get(p.id)).toBeTruthy();
}, 120_000);
test('a vent can be welded shut and cut open again, and shows what it is doing', () => {
  const r = room({ seed: 5, crew: 2, threat: 'calm', solo: true } as any), a = new Phone(r, 'a').join('Ada Quill', 'AtmosphericTechnician'), w = r.w, v = [...w.machines].map((i) => w.get(i)!).find((e) => /^GasVentPump/.test(e.p) && w.map.areas[w.map.area[Math.floor(e.y) * w.w + Math.floor(e.x)] - 1]?.id === 'atmos')!; for (const m of r.crewMinds) (m as any).tick = () => {};
  const tap = () => { w.moveTo(a.me, v.x, v.y + 0.6); a.me.body!.nextUse = 0; perform(w, a.me, { t: 'tap', id: v.id } as any); run(r, 60); }; a.me.body!.seat = 0; run(r, 40); expect(glimpse(w, v)).toBe('');
  for (const i of a.me.body!.hands) { const h = w.get(i); if (h) w.remove(h); } const t = w.create('Welder', a.me.x, a.me.y); w.put(t, a.me, `hand${a.me.body!.active}`); tap(); expect(v.welded).toBeFalsy(); t.on = true; tap(); expect(v.welded).toBe(true); expect(v.on).toBe(false); expect(glimpse(w, v)).toContain('vent_welded');
  tap(); expect(v.welded).toBe(false); run(r, 40); expect(glimpse(w, v)).toBe(''); setAlarm(w, w.map.area[Math.floor(v.y) * w.w + Math.floor(v.x)], OFF); run(r, 40); expect(glimpse(w, v)).toContain('vent_off');
});

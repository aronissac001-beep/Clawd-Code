import { expect, test } from 'vitest';
import { Phone, room, run } from './helpers.ts';
import { act } from '../sim/actions.ts';
import { AMMONIA, CO2, FREZON, G, GASES, N2, N2O, O2, PLASMA, TRITIUM, mix, pour, pressureOf, total } from '../sim/gas.ts';
import { gridOf, keyOf, pipeTick } from '../sim/power.ts';
import { SUPPLY, WASTE } from '../sim/map.ts';
import { inside, plantOf, tanksPanel } from '../sim/tanks.ts';
import { DOOR } from '../sim/world.ts';
import { tryDoor } from '../sim/systems.ts';

function plant() {
  const r = room({ seed: 5, crew: 4, threat: 'calm', solo: true } as any), a = new Phone(r, 'a').join('Ada Quill', 'AtmosphericTechnician'); run(r, 5); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); }
  const w = r.w, desk = [...w.ents.values()].find((e) => e.p === 'ComputerChambers')!; w.moveTo(a.me, desk.x, desk.y + 1); a.me.body!.seat = 0; a.me.body!.ui = desk.id;
  const press = (what: string, s = '', v = 0) => { a.me.body!.nextUse = 0; w.moveTo(a.me, desk.x, desk.y + 1); a.me.body!.ui = desk.id; const did = act(w, a.me, { t: 'set', id: desk.id, do: what, v, s } as any); run(r, 1); return did; };
  const tank = (id: string) => plantOf(w).tanks.find((t) => t.id === id)!, air = (id: string) => inside(w, tank(id)), foul = () => { const g = gridOf(w), v = g.vents.find((q) => /Scrubber/.test(q.p) && w.under[w.at(Math.floor(q.x), Math.floor(q.y))] & WASTE)!; return g.pipes.get(keyOf(g, WASTE, w.at(Math.floor(v.x), Math.floor(v.y))))!; }, supply = () => { const g = gridOf(w), v = g.vents.find((q) => /Pump/.test(q.p) && w.under[w.at(Math.floor(q.x), Math.floor(q.y))] & SUPPLY)!; return g.pipes.get(keyOf(g, SUPPLY, w.at(Math.floor(v.x), Math.floor(v.y))))!; };
  return { r, w, a, desk, press, tank, air, foul, supply };
}
const secs = (n: number) => n * 20;

test('every chamber has its machines, found by following the pipes', () => {
  const { w, tank } = plant(), p = plantOf(w); expect(p.tanks.length).toBe(9); expect(p.mixer).toBeTruthy(); expect(p.valve).toBeTruthy(); expect(p.line).toBeGreaterThan(0);
  for (const t of p.tanks) { expect(t.outs.length, t.id).toBe(1); expect(t.sieves.length, t.id).toBe(/CO2|N2O|Trit|Plasma/.test(t.id) ? 1 : 0); expect(t.feeds.length, t.id).toBe(/Burn|Cold/.test(t.id) ? 1 : 0); }
  expect(tank('tankBurn').doors.length).toBe(1); expect(tank('tankBurn').sparks.length).toBe(1); expect(tank("tankCold").coolers.length).toBe(2);
});
test('the station breathes what the two big chambers hold, mixed one part to four', () => {
  const { r, w, supply, air } = plant(); run(r, secs(60)); const s = supply(); expect(s.m[O2] / total(s.m)).toBeCloseTo(0.21, 2); expect(s.m[N2] / total(s.m)).toBeCloseTo(0.79, 2); expect(pressureOf(s)).toBeGreaterThan(300);
  expect(pressureOf(air('tankN2'))).toBeGreaterThan(1500); expect(pressureOf(air('tankO2'))).toBeGreaterThan(1500);
  const bar = w.map.areas.findIndex((q) => q.id === 'bar') + 1, k = w.map.area.findIndex((q, i) => q === bar && w.gas.open[i]); expect(w.gas.pressure(k)).toBeGreaterThan(95);
});
test('waste is sorted into the chamber each gas belongs in, and the rest is kept apart', () => {
  const { r, air, foul } = plant(); run(r, secs(20)); const was = { c: total(air('tankCO2').m), n: total(air('tankN2O').m), p: total(air('tankPlasma').m) };
  pour(mix(1000, { CarbonDioxide: 90, Plasma: 80, NitrousOxide: 70, Tritium: 60, Ammonia: 50 }), foul(), Infinity); run(r, secs(90)); const got = (id: string, g: number) => air(id).m[g];
  expect(got('tankCO2', CO2) - was.c).toBeGreaterThan(60); expect(got('tankPlasma', PLASMA) - was.p).toBeGreaterThan(60); expect(got('tankN2O', N2O) - was.n).toBeGreaterThan(50); expect(got('tankTrit', TRITIUM)).toBeGreaterThan(45); expect(got('tankMix', AMMONIA)).toBeGreaterThan(35);
  expect(got('tankCO2', PLASMA)).toBeLessThan(0.01); expect(got('tankTrit', CO2)).toBeLessThan(0.01); expect(got('tankMix', PLASMA)).toBeLessThan(0.01);
});
test('plasma and plenty of oxygen burn in the burn chamber, and what is left goes back through the filters as tritium', () => {
  const { r, w, press, air, tank } = plant(); for (const [t, n] of [['tankO2', 100], ['tankPlasma', 5]] as const) { expect(press('rate', t, n)).toBe(true); expect(press('out', t)).toBe(true); } expect(press('feed', 'tankBurn')).toBe(true); run(r, secs(5)); press('out', 'tankO2'); press('out', 'tankPlasma'); press('feed', 'tankBurn');
  const fuel = air('tankBurn'); expect(fuel.m[PLASMA]).toBeGreaterThan(5); expect(fuel.m[O2] / fuel.m[PLASMA]).toBeGreaterThan(12); expect(press('spark', 'tankBurn')).toBe(true); run(r, secs(68)); const done = air('tankBurn'); expect(done.t).toBeGreaterThan(600); expect(done.m[TRITIUM], JSON.stringify([...done.m])).toBeGreaterThan(1);
  const k = w.at(Math.floor(tank('tankBurn').sparks[0].x), 65 + 2); expect(w.gas.temp[k]).toBeLessThan(330); // the glass holds
  press('spark', 'tankBurn'); press('out', 'tankBurn'); run(r, secs(90)); expect(air('tankTrit').m[TRITIUM]).toBeGreaterThan(0.5); expect(total(air('tankBurn').m)).toBeLessThan(total(done.m));
});
test('tritium, oxygen and nitrogen left in the cold chamber turn to frezon', () => {
  const { r, press, w, tank, air } = plant(); const t = tank('tankTrit'); for (const k of t.ks) w.gas.add(k, mix(1000, { Tritium: 60 }), Infinity);
  for (const [id, n] of [['tankO2', 5], ['tankN2', 5], ['tankTrit', 200]] as const) { press('rate', id, n); press('out', id); } press('pull', 'tankCold', 5); press('feed', 'tankCold'); run(r, secs(6)); press('feed', 'tankCold'); run(r, secs(60)); const c = air('tankCold'); expect(c.t, JSON.stringify([...c.m])).toBeLessThan(90); expect(c.m[FREZON], `${c.t} ${JSON.stringify([...c.m])}`).toBeGreaterThan(0.5);
});
test('the space door empties a chamber and nobody opens it by hand', () => {
  const { r, w, a, press, tank, air } = plant(); const d = tank('tankBurn').doors[0]; press('out', 'tankN2'); press('feed', 'tankBurn'); run(r, secs(8)); press('feed', 'tankBurn'); expect(total(air('tankBurn').m)).toBeGreaterThan(50); tryDoor(w, d, a.me); expect(d.door!.state).toBe(DOOR.closed);
  press('door', 'tankBurn'); run(r, secs(60)); expect(d.door!.state).toBe(DOOR.open); expect(total(air('tankBurn').m)).toBeLessThan(30); press('door', 'tankBurn'); run(r, secs(3)); expect(d.door!.state).toBe(DOOR.closed);
});
test('opening the valve puts whatever is in the gas line into everybody\'s air', () => {
  const { r, press, supply } = plant(); press('mixer'); press('out', 'tankN2O'); press('valve'); run(r, secs(30)); expect(supply().m[N2O]).toBeGreaterThan(20);
});
test('the console is for engineers, and tells only what its gauges read', () => {
  const { w, a, desk, press } = plant(); const p = tanksPanel(w, desk) as any; expect(p.l.length).toBe(9); expect(p.main.one).toBe(21); expect(JSON.stringify(p).length).toBeLessThan(4000);
  expect(press('oxygen', '', 30)).toBe(true); expect((tanksPanel(w, desk) as any).main.one).toBe(30); expect(press('oxygen', '', 21)).toBe(true); expect(press('rate', 'nowhere', 5)).toBe(false); expect(press('rate', 'tankO2', NaN)).toBe(false);
  for (const i of [...Object.values(a.me.body!.slots), ...a.me.body!.hands]) { const e = w.get(i); if (e && (e.def.pda || e.def.idCard)) w.remove(e); } expect(press('valve')).toBe(false);
});
test('with the gas miners stopped, the big chambers run down', () => {
  const { r, w, air } = plant(); for (const m of gridOf(w).miners) m.broken = true; const n = total(air('tankO2').m); for (let i = 0; i < 40; i++) pipeTick(w, 0.5); expect(total(air('tankO2').m)).toBeLessThan(n); void G; void GASES; void r;
});
test('a technician who looks at the console puts back what somebody has left wrong', () => {
  const r = room({ seed: 8, crew: 24, threat: 'calm', solo: true } as any), w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); run(r, 5); const p = plantOf(w); p.valve!.on = true; p.mixer!.on = false; p.tanks.find((t) => t.gas === 'Plasma')!.sieves[0].on = false;
  for (let i = 0; i < 180 && (p.valve!.on || !p.mixer!.on); i++) run(r, 20); run(r, 200); expect(p.valve!.on).toBe(false); expect(p.mixer!.on).toBe(true); expect(p.tanks.find((t) => t.gas === 'Plasma')!.sieves[0].on).toBe(true);
}, 60000);

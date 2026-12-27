// Things the crew once could not put right, each of which ended whole shifts.
import { expect, it } from 'vitest';
import { spawnAnomaly } from '../sim/anomaly.ts';
import { hurtBody } from '../sim/life.ts';
import { readings } from '../sim/sensors.ts';
import { sheetOf } from '../sim/sheet.ts';
import { DOOR } from '../sim/world.ts';
import { clearing, Phone, room, run } from './helpers.ts';

/** A solo shift with somebody connected, or the station would sleep. */
const shift = (seed: number) => { const r = room({ seed, solo: true }); new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 100); return r; };

it('medbay lets a patient out without a card, though not in', () => {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', 'Passenger'), d = [...w.ents.values()].find((e) => e.p === 'AirlockMedicalGlassLocked' && w.areaAt(e.x + 1, e.y)?.id === 'medbay' && w.areaAt(e.x - 1, e.y)?.id === 'medLobby')!;
  w.moveTo(p.me, d.x - 1, d.y); p.act({ t: 'tap', id: d.id }); run(r, 12); expect(d.door!.state).toBe(DOOR.closed);
  run(r, 30); w.moveTo(p.me, d.x + 1, d.y); p.act({ t: 'tap', id: d.id }); run(r, 12); expect(d.door!.state).not.toBe(DOOR.closed);
});
it('engineers close a hull wall that was blown back to its heavy girder', () => {
  const r = shift(12), w = r.w, x = 11, y = 26, k = w.at(x, y); expect(w.wallId(k)).toBe('WallReinforced'); w.setTile(k, { wall: 'ReinforcedGirder' });
  for (let i = 0; i < 16 && w.wallAt(x, y) !== 1; i++) run(r, 600); expect(w.wallAt(x, y)).toBe(1);
}, 60_000);
it('scientists find an anomaly out in the station and put an end to it', () => {
  const r = shift(12), w = r.w, a = spawnAnomaly(w, 45.5, 25.5, 'AnomalyElectricity'); a.anom!.stab = 0.55; const at = w.areaAt(a.x, a.y)!;
  w.announce('Research desk', `An anomaly in ${at.name}.`, 'warn', 'anomaly', at.id); for (let i = 0; i < 24 && w.get(a.id); i++) run(r, 600);
  expect(w.get(a.id)).toBeUndefined(); expect(r.w.round!.moments.some((m) => /went off/.test(m.text))).toBe(false);
}, 90_000);
it('a doorstep firelock holds the air in, lets an engineer by, and gives way to bare hands in the end', () => {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 5);
  const d = [...w.doors].map((i) => w.get(i)!).find((e) => { w.trouble(e); return e.def.door!.firelock && e.sill && w.areaAt(e.x, e.y)?.id === 'bar'; })!, k = w.at(Math.floor(d.x), Math.floor(d.y)); expect(d).toBeTruthy(); const hole = [1, -1, w.w, -w.w].map((o) => k + o).find((n) => w.map.area[n] === w.map.area[k] && w.gas.open[n])!;
  const empty = () => { const wall = [...w.map.area.keys()].find((n) => w.map.area[n] === w.map.area[k] && n !== k && n !== hole)!; void wall; w.gas.fill(hole, {}); w.gas.wake(hole); };
  for (let i = 0; i < 12; i++) { empty(); run(r, 1); } expect(w.trouble(d)).toBe(true); w.moveTo(p.me, (hole % w.w) + 0.5, Math.floor(hole / w.w) + 0.5); const keep = (n: number) => run(r, n, () => empty()); keep(20); expect(d.door!.state).toBe(DOOR.closed);
  p.act({ t: 'tap', id: d.id }); keep(60); expect(d.door!.state).toBe(DOOR.closed); keep(20 * 14); expect(d.door!.state).not.toBe(DOOR.closed);
});
it('walking into a crate shoves it along, until there is something behind it', () => {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 5); const [x, y] = clearing(r), X = Math.floor(x), Y = Math.floor(y); let n = 0; while (!w.blocked(X + n + 1, Y) && !w.doorAt(X + n + 1, Y)) n++; expect(n).toBeGreaterThan(2);
  const c = w.create('CrateGenericSteel', X + 1.5, Y + 0.5); w.refreshSolid(c); w.moveTo(p.me, X + 0.5, Y + 0.5); run(r, 12, () => p.push(127, 0)); expect(Math.floor(c.x)).toBe(X + 2 > X + n ? X + 1 : X + 2);
  run(r, 20 * 12, () => p.push(127, 0)); expect(Math.floor(c.x)).toBe(X + n); expect(w.wallAt(X + n, Y)).toBeFalsy();
});
it('an open locker takes what is in your hand from any side of it', () => {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 5); const [x, y] = clearing(r), box = w.create('ClosetMaintenanceFilledRandom', x, y); w.refreshSolid(box); w.moveTo(p.me, x, y + 1); run(r, 2); p.act({ t: 'verb', id: box.id, v: 'locker' }); run(r, 5);
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0]]) { w.moveTo(p.me, x + dx, y + dy); const it = w.create('Crowbar', p.me.x, p.me.y); w.toFloor(it, p.me.x, p.me.y); p.act({ t: 'tap', id: it.id }); run(r, 8); expect(it.holder).toBe(p.me.id); p.act({ t: 'tap', id: box.id }); run(r, 12); expect(it.holder).toBeFalsy(); expect(Math.hypot(it.x - box.x, it.y - box.y)).toBeLessThan(0.7); expect(box.locker!.open).toBe(true); }
});
it('a crew monitor says only what each uniform is set to send', () => {
  const r = room({ seed: 4, crew: 0 }), w = r.w, a = new Phone(r, 'a').join('Ann Teller', 'MedicalDoctor'), b = new Phone(r, 'b').join('Bo Reed', 'Passenger'); run(r, 10);
  const me = a.me, bo = b.me, suit = w.get(bo.body!.slots.jumpsuit)!, line = () => readings(w).find((q) => q.n === 'Bo Reed');
  suit.sensor = 0; expect(line()).toBeUndefined();
  hurtBody(w, bo, { Blunt: 70 }, { armour: false }); suit.sensor = 1; expect(line()).toEqual({ n: 'Bo Reed', j: 'Passenger', s: 'alive', a: '' });
  suit.sensor = 2; expect(line()).toEqual({ n: 'Bo Reed', j: 'Passenger', s: 'bad', a: '' });
  b.act({ t: 'verb', id: suit.id, v: 'sensor' }); run(r, 3); expect(suit.sensor).toBe(3); expect(line()!.x).toBe(Math.floor(bo.x));
  const it = w.create('HandheldCrewMonitor', me.x, me.y); w.put(it, me, 'hand0'); me.body!.active = 0; a.act({ t: 'use' }); run(r, 5); expect(sheetOf(w, me, it)?.kind).toBe('crew');
});

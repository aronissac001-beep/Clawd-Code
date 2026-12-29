import { expect, test } from 'vitest';
import { act as perform, verbsFor } from '../sim/actions.ts';
import { GASES, mix, pour } from '../sim/gas.ts';
import { IS_DEAD, hurtBody } from '../sim/life.ts';
import { PLAIN } from '../sim/map.ts';
import { pipeAt } from '../sim/pipes.ts';
import { gridOf, pipeTick } from '../sim/power.ts';
import { sensorOf } from '../sim/sensors.ts';
import { speedFactor } from '../sim/systems.ts';
import { tegRun } from '../sim/teg.ts';
import { Phone, clearing, room, run } from './helpers.ts';

function pair() {
  const r = room({ seed: 5, crew: 4, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Paramedic'), v = new Phone(r, 'v').join('Vic Dunn', 'Passenger'), w = r.w; run(r, 5); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); }
  const [x, y] = clearing(r); w.moveTo(a.me, x, y); w.moveTo(v.me, x + 0.8, y); a.me.body!.seat = v.me.body!.seat = 0; for (const h of [0, 1]) { const t = w.get(a.me.body!.hands[h]); if (t) w.remove(t); }
  const act = (i: any, ticks = 30) => { a.me.body!.nextUse = 0; const did = perform(w, a.me, i); run(r, ticks); return did; }, give = (p: string) => { const b = a.me.body!, old = w.get(b.hands[b.active]); if (old) w.remove(old); const t = w.create(p, a.me.x, a.me.y); w.put(t, a.me, `hand${b.active}`); return t; }, find = (p: string) => [...w.ents.values()].filter((e) => e.p === p).sort((s, t) => Math.hypot(s.x - a.me.x, s.y - a.me.y) - Math.hypot(t.x - a.me.x, t.y - a.me.y))[0];
  return { r, w, a, v, x, y, act, give, find };
}
test('a stretcher is unfolded, takes a patient, rolls with them and folds up again', () => {
  const { r, w, a, v, act, give, find } = pair(); hurtBody(w, v.me, { Blunt: 120 }); run(r, 3); const f = give('RollerBedSpawnFolded'); expect(act({ t: 'tap', id: f.id })).toBe(true); const bed = find('RollerBedOpen'); expect(Math.hypot(bed.x - a.me.x, bed.y - a.me.y)).toBeLessThan(0.5);
  act({ t: 'verb', id: v.id, v: 'pull' }); expect(act({ t: 'tap', id: bed.id })).toBe(true); expect(v.me.body!.seat).toBe(bed.id); expect(verbsFor(w, a.me, bed).some((q) => q.v === 'foldup')).toBe(false); expect(act({ t: 'verb', id: bed.id, v: 'pull' })).toBe(true); expect(speedFactor(w, a.me)).toBeGreaterThan(0.9);
  const at = v.me.x + v.me.y; for (let i = 0; i < 12; i++) { w.moveTo(a.me, a.me.x - 0.2, a.me.y); run(r, 1); } run(r, 10); expect(v.me.x + v.me.y).not.toBe(at); expect(v.me.x).toBe(bed.x); act({ t: 'verb', id: bed.id, v: 'pull' }); w.moveTo(a.me, bed.x + 0.3, bed.y); act({ t: 'tap', id: bed.id }); expect(v.me.body!.seat).toBe(0); expect(act({ t: 'verb', id: bed.id, v: 'foldup' })).toBe(true); expect(w.get(a.me.body!.hands[a.me.body!.active])!.p).toBe('RollerBed');
});
test('a body bag shuts over the dead and is no use folded with somebody in it', () => {
  const { r, w, a, v, act, give, find } = pair(); hurtBody(w, v.me, { Slash: 300 }); run(r, 3); expect(v.me.body!.life.state).toBe(IS_DEAD); const f = give('BodyBagFolded'); act({ t: 'tap', id: f.id }); const bag = find('BodyBag'); w.moveTo(v.me, bag.x, bag.y); act({ t: 'tap', id: bag.id }); expect(v.me.body!.inside).toBe(bag.id); expect(act({ t: 'verb', id: bag.id, v: 'foldup' })).toBe(false); act({ t: 'tap', id: bag.id }); expect(v.me.body!.inside).toBe(0); w.moveTo(v.me, v.me.x + 1, v.me.y); expect(act({ t: 'verb', id: bag.id, v: 'foldup' })).toBe(true); void a;
});
test('a signaller opens a door whose panel is open, and only from near enough', () => {
  const { w, a, act, give } = pair(), d = [...w.doors].map((i) => w.get(i)!).find((e) => !e.def.door!.firelock && e.powered !== false && !e.bolt && e.door!.state === 0)!, s = give('RemoteSignaller'), at = [a.me.x, a.me.y]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!w.blocked(Math.floor(d.x + dx), Math.floor(d.y + dy))) w.moveTo(a.me, d.x + dx, d.y + dy);
  act({ t: 'tap', id: d.id }, 1); expect(s.tied ?? []).toHaveLength(0); d.loom = { open: true, cut: [], till: {} }; act({ t: 'tap', id: d.id }, 1); expect(s.tied).toEqual([d.id]); expect(act({ t: 'tap', id: s.id }, 25)).toBe(true); expect(d.door!.state).not.toBe(0); w.moveTo(a.me, d.x + 40, d.y); expect(perform(w, a.me, { t: 'tap', id: s.id } as any)).toBeFalsy(); void at;
});
test('a signaller sets off a grenade somewhere else', () => { const { r, w, a, act, give } = pair(), g = w.create('ExGrenade', a.me.x + 1, a.me.y), s = give('RemoteSignaller'); act({ t: 'tap', id: g.id }, 1); expect(s.tied).toEqual([g.id]); w.moveTo(g, a.me.x + 9, a.me.y); act({ t: 'tap', id: s.id }, 1); expect(g.fuse).toBeTruthy(); run(r, 20); expect(w.get(g.id)).toBeUndefined(); });
test('somebody else can set your sensors, and you are told', () => { const { w, a, v, act } = pair(); const suit = w.get(v.me.body!.slots.jumpsuit)!; suit.sensor = 0; act({ t: 'verb', id: v.id, v: 'search' }); expect(act({ t: 'set', id: v.id, do: 'sensor3' }, 60)).toBe(true); expect(sensorOf(w, suit)).toBe(3); expect(JSON.stringify(v.raw)).toMatch(/did something to your uniform/); void a; });
test('a hot loop and a cold one make power, and nothing comes of two the same', () => {
  const { w, x, y } = pair(), k = w.at(Math.floor(x), Math.floor(y)); for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) if (w.floorId(k + i + j * w.w)) w.setTile(k + i + j * w.w, { floor: 'Plating', under: 0 }); gridOf(w);
  const ks = [k - 1 - w.w, k - 1 + w.w, k + 1 - w.w, k + 1 + w.w]; for (const q of ks) w.setTile(q, { under: PLAIN }); gridOf(w); const put = (p: string, q: number) => { const e = w.create(p, (q % w.w) + 0.5, Math.floor(q / w.w) + 0.5, 0); e.powered = true; return e; }, core = put('TegCenter', k); put('TegCirculator', k - 1); put('TegCirculator', k + 1); const g = gridOf(w), at = (q: number) => pipeAt(w, g, q)!;
  pour(mix(1000, { Nitrogen: 200 }, 300), at(ks[0]), Infinity); pour(mix(1000, { Nitrogen: 200 }, 300), at(ks[2]), Infinity); expect(tegRun(w, g, core)).toBeLessThan(1); for (const q of ks) at(q).m.fill(0); pour(mix(1000, { Nitrogen: 200 }, 1200), at(ks[0]), Infinity); pour(mix(1000, { Nitrogen: 200 }, 100), at(ks[2]), Infinity); expect(tegRun(w, g, core)).toBeGreaterThan(5000); expect(at(ks[1]).t).toBeLessThan(900); expect(at(ks[3]).t).toBeGreaterThan(300); expect(core.on).toBe(true); void pipeTick; void GASES;
});
test('three heads agreeing sends the shuttle early, one does not', () => {
  const { r, w } = pair(), q = w.round!; q.call('', 'the test'); q.due = q.now; run(r, 25); expect(q.ship).toBe('docked'); const t = [...w.ents.values()].find((e) => e.p === 'ComputerEmergencyShuttle')!; const heads = w.crew().slice(0, 3); for (const [i, h] of heads.entries()) { const id = w.create('CaptainIDCard', h.x, h.y); const old = w.get(h.body!.hands[0]); if (old) w.remove(old); w.put(id, h, 'hand0'); w.moveTo(h, t.x, t.y + 1); h.body!.life.state = 0; h.body!.seat = 0; h.body!.ui = t.id; t.powered = true; h.body!.name = `Head ${i}`; h.body!.nextUse = 0; expect(perform(w, h, { t: 'set', id: t.id, do: 'sign' } as any)).toBe(true); expect(perform(w, h, { t: 'set', id: t.id, do: 'sign' } as any)).toBe(false); if (i < 2) expect(q.due - q.now).toBeGreaterThan(60); }
  expect(q.due - q.now).toBeLessThanOrEqual(10); run(r, 240); expect(q.ship).toBe('flight');
});
test('an engineer closes a door panel somebody left open, and joins the wire', () => {
  const r = room({ seed: 12, crew: 16, threat: 'calm', solo: true }), w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); run(r, 200); const m = r.crewMinds.find((q) => /StationEngineer|TechnicalAssistant|ChiefEng/.test(q.job))!; expect(m).toBeTruthy(); const e = w.get(m.id)!, d = [...w.doors].map((i) => w.get(i)!).filter((q) => /^Airlock/.test(q.p) && q.def.wires && w.areaAt(q.x, q.y + 1)?.id !== 'evacShuttle').sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0]; d.loom = { open: true, cut: [0], till: {} }; w.hacked.add(d.id); w.touch(d); w.moveTo(e, d.x + (w.blocked(Math.floor(d.x + 2), Math.floor(d.y)) ? 0 : 2), d.y + (w.blocked(Math.floor(d.x + 2), Math.floor(d.y)) ? 2 : 0)); for (let i = 0; i < 90 && d.loom.open; i++) { run(r, 100); if (process.env.DBG && i % 4 === 0) console.log(m.job, w.areaAt(e.x, e.y)?.id, Math.hypot(e.x - d.x, e.y - d.y).toFixed(1), m.mind.goal?.name, m.mind.mem.things.get(d.id)?.s); } expect(d.loom.open).toBe(false); expect(d.loom.cut).toEqual([]);
}, 60000);

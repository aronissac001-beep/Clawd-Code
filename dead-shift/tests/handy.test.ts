// Buttons, light switches, escape pods, and the things worked in the hand.
import { describe, expect, it, test } from 'vitest';
import { act } from '../sim/actions.ts';
import { toolsOf } from '../sim/handy.ts';
import { mix } from '../sim/gas.ts';
import { DOOR } from '../sim/world.ts';
import { sheetOf } from '../sim/sheet.ts';
import { speedFactor } from '../sim/systems.ts';
import { Phone, clearing, room, run } from './helpers.ts';

function hand(job = 'StationEngineer', seed = 7) {
  const r = room({ seed, crew: 0 }), p = new Phone(r, 'abcdefghijkl').join('Ash Vale', job), w = r.w, me = p.me; run(r, 5); me.body!.seat = 0;
  const give = (id: string) => { for (const h of [0, 1] as const) { const q = w.get(me.body!.hands[h]); if (q) w.remove(q); } me.body!.active = 0; const e = w.create(id, me.x, me.y); w.put(e, me, 'hand0'); return e; };
  const near = (x: number, y: number) => w.moveTo(me, x, y), only = (id: string) => [...w.ents.values()].find((e: any) => e.p === id)!, said = () => p.all('chat').concat(p.all('sys')).map((m) => JSON.stringify(m)).join('\n');
  return { r, p, w, me, give, near, only, said, use: () => { run(r, 10); return act(w, me, { t: 'use' } as any); }, tap: (e: any) => act(w, me, { t: 'tap', id: e.id } as any) };
}

describe('the burn chamber', () => {
  it('has its igniter switched from outside the glass, by the right card only', () => {
    const { w, me, near, only, tap, r } = hand('AtmosphericTechnician'), b = only('ButtonIgniter'), i = only('ChamberIgniter'); near(b.x, b.y - 1); const was = !!i.on;
    expect(tap(b)).toBe(true); expect(!!i.on).toBe(!was); run(r, 3); expect(!!b.on).toBe(!was);
    const q = hand('Passenger'), c = q.only('ButtonIgniter'), j = q.only('ChamberIgniter'), on = !!j.on; q.near(c.x, c.y - 1); q.tap(c); expect(!!j.on).toBe(on); void me; void w;
  });
  it('lights what is let in', () => {
    const { w, near, only, tap, r } = hand('AtmosphericTechnician'), b = only('ButtonIgniter'), i = only('ChamberIgniter'), k = w.at(Math.floor(i.x), Math.floor(i.y)); w.gas.add(k, mix(1, { Oxygen: 600, Plasma: 600 }), 1200); near(b.x, b.y - 1); if (!i.on) tap(b);
    let hot = 0; run(r, 200, () => { hot = Math.max(hot, w.gas.temp[k]); }); expect(hot).toBeGreaterThan(600);
  });
});
test('a switch by the door turns off every light in that room and no other', () => {
  const { w, r, near, tap } = hand(), s = [...w.ents.values()].find((e: any) => e.p === 'RoomSwitch' && w.map.areas[w.map.area[w.at(Math.floor(e.x), Math.floor(e.y + 1))] - 1]?.id === 'bar' || (e as any).p === 'RoomSwitch')!, [dx, dy] = [[0, 1], [0, -1], [1, 0], [-1, 0]][s.dir & 3], x = Math.floor(s.x) + dx, y = Math.floor(s.y) + dy, a = w.map.area[w.at(x, y)];
  near(x + 0.5, y + 0.5); const lit = () => [...w.ents.values()].filter((e: any) => /light/i.test(e.p) && !e.def.item && e.def.light && e.on !== false), here = (e: any) => { const [ex, ey] = [[0, 1], [0, -1], [1, 0], [-1, 0]][e.dir & 3]; return [w.map.area[w.at(Math.floor(e.x), Math.floor(e.y))], w.map.area[w.at(Math.floor(e.x) + ex, Math.floor(e.y) + ey)]].includes(a); };
  const all = lit().length, mine = lit().filter(here).length; expect(mine).toBeGreaterThan(0); expect(tap(s)).toBe(true); run(r, 2); expect(lit().filter(here).length).toBe(0); expect(lit().length).toBeGreaterThanOrEqual(all - mine - 1);
});
describe('escape pods', () => {
  it('leave with the shuttle, and whoever is in one got away', () => {
    const { w, me, r, near } = hand('Passenger'), pod = w.map.pods![0], inside = pod.cells.find((k) => w.map.area[k] === pod.area && !w.blocked(k % w.w, Math.floor(k / w.w)))!; expect(w.map.pods!.length).toBe(2);
    const gate = w.doorAt(pod.gate % w.w, Math.floor(pod.gate / w.w))!, [ox, oy] = [[0, 1], [0, -1], [1, 0], [-1, 0]][pod.d]; near(gate.x - ox, gate.y - oy); expect(act(w, me, { t: 'tap', id: gate.id } as any)).toBe(true); run(r, 20); expect(gate.door!.state).toBe(DOOR.open); // no card needed
    near((inside % w.w) + 0.5, Math.floor(inside / w.w) + 0.5); const { x } = me; const o: any = r.round; o.ship = 'called'; o.due = o.now + 1; for (let i = 0; i < 20 * 260 && o.ship !== 'flight'; i++) r.tick(); expect(o.ship).toBe('flight');
    run(r, 2); expect(me.x).not.toBe(x); expect(w.areaAt(me.x, me.y)?.name).toBe('Escape Pod'); expect(o.escaped.has(me.id)).toBe(true); expect(w.floor[inside]).toBe(0); expect(gate.door!.state).toBe(DOOR.closed); expect(gate.bolt).toBe('shut');
    run(r, 20 * 60); expect(me.body!.life.state).toBe(0); expect(w.gas.pressure(w.at(Math.floor(me.x), Math.floor(me.y)))).toBeGreaterThan(80);
  });
});
describe('in the hand', () => {
  it('a medipen used on the spot goes into whoever holds it', () => { const { give, use, me, r } = hand(); const e = give('EmergencyMedipen'); expect(use()).toBe(true); run(r, 14); expect(Object.keys(me.body!.life.chem).length).toBeGreaterThan(0); expect(Object.values(e.soln ?? {}).reduce((a: number, b: any) => a + b, 0)).toBe(0); });
  it('a tool with several ends is one at a time', () => { const { give, use } = hand(), t = give('PowerDrill'); expect(toolsOf(t)).toEqual(['Screwing']); use(); expect(toolsOf(t)).toEqual(['Anchoring']); use(); expect(toolsOf(t)).toEqual(['Screwing']); });
  it('a handbook opens at its page', () => { const { give, use, w, me } = hand(); const b = give('BookEngineersHandbook'); expect(use()).toBe(true); expect(me.body!.ui).toBe(b.id); expect(JSON.stringify(sheetOf(w, me, b))).toContain('"page":"power"'); });
  it('a mousetrap that is set catches a foot, once', () => {
    const { give, use, w, me, r } = hand(), t = give('Mousetrap'), hurt = () => Object.values(me.body!.life.dmg).reduce((a: number, b: any) => a + b, 0); use(); expect(t.on).toBe(true); w.toFloor(t, me.x, me.y + 0.2); const was = hurt(); run(r, 5); expect(t.on).toBe(false); expect(hurt()).toBeGreaterThan(was + 1); const now = hurt(); run(r, 20); expect(hurt()).toBeLessThanOrEqual(now + 0.01);
  });
  it('a thrown knife stays in whoever it hits until it is pulled out, and a bola slows them', () => {
    const { w, me, r, near, give } = hand(), v = new Phone(r, 'zyxwvutsrqpo').join('Bo Fenn', 'Passenger').me; run(r, 3); v.body!.seat = 0; const [x, y] = clearing(r); near(x, y); w.moveTo(v, x + 1.9, y); give('ThrowingKnife'); run(r, 10); act(w, me, { t: 'throw', x: x + 1.9, y } as any); run(r, 20);
    const k = w.get(v.body!.slots._snag)!; expect(k?.p).toBe('ThrowingKnife'); expect(act(w, v, { t: 'resist' } as any)).toBe(true); run(r, 45); expect(v.body!.slots._snag).toBeUndefined(); expect(k.holder).toBe(v.id); w.remove(k);
    const was = speedFactor(w, v); give('Bola'); w.moveTo(v, x + 1.9, y); run(r, 10); act(w, me, { t: 'throw', x: x + 1.9, y } as any); run(r, 20); expect(w.get(v.body!.slots._snag)?.p).toBe('Bola'); expect(speedFactor(w, v)).toBeCloseTo(was * 0.65, 2); act(w, v, { t: 'resist' } as any); run(r, 45); expect(speedFactor(w, v)).toBeCloseTo(was, 2);
  });
  it('an inflatable wall holds people and air, and lets itself down again', () => {
    const { w, me, r, near, give, use } = hand(), [x, y] = clearing(r); near(x, y); const s = give('InflatableWallStack'), k = w.at(Math.floor(x + 1), Math.floor(y)); run(r, 10); void use; expect(act(w, me, { t: 'tile', x: x + 1, y } as any)).toBe(true); run(r, 25); const e = [...w.on(Math.floor(x + 1), Math.floor(y))].map((i) => w.get(i)!).find((q) => q.p === 'InflatableWall')!; expect(e).toBeTruthy(); expect(s.count).toBe(9); expect(w.blocked(Math.floor(x + 1), Math.floor(y))).toBeTruthy(); expect(w.gas.open[k]).toBe(0);
    expect(act(w, me, { t: 'verb', id: e.id, v: 'deflate' } as any)).toBe(true); run(r, 65); expect(w.get(e.id)).toBeUndefined(); expect(w.gas.open[k]).toBe(1);
  });
  it('a mortar makes powder of what is dropped in it', () => { const { w, me, r, give } = hand(), m = give('MortarAndPestle'), f = w.create('FoodTomato', me.x, me.y); w.toFloor(m, me.x + 0.3, me.y); w.put(f, me, 'hand0'); run(r, 10); expect(act(w, me, { t: 'tap', id: m.id } as any)).toBe(true); run(r, 85); expect(w.get(f.id)).toBeUndefined(); expect(Object.values(m.soln!).reduce((a: number, b: any) => a + b, 0)).toBeGreaterThan(0); });
  it('an igniter lights gas where it is', () => { const { give, use, w, me } = hand(), k = w.at(Math.floor(me.x), Math.floor(me.y)); give('Igniter'); w.gas.add(k, mix(1, { Plasma: 40 }), 40); use(); expect(w.gas.fire[k] || w.gas.temp[k] > 330).toBeTruthy(); });
});
test('somebody who has just slipped takes the wet floor at a walk', () => {
  const r = room({ seed: 9, threat: 'calm', solo: true }) as any, w = r.w; run(r, 100); const m = r.crewMinds.find((q: any) => q.job === 'Chef'), e = w.get(m.id); w.create('TrashBananaPeel', e.x + 1, e.y); run(r, 20); m.mind.look(); const wet = () => m.mind.wet(e.x, e.y);
  expect(wet()).toBe(false); m.mind.wary = m.mind.now + 90; m.mind.look(); expect(wet()).toBe(true); m.mind.wary = m.mind.now - 1; expect(wet()).toBe(false);
});
test('somebody shut in where their card does not open is let out by somebody whose card does', () => {
  const r = room({ seed: 9, threat: 'calm', solo: true }) as any, w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); run(r, 300); r.round.events.next = 1e9; for (const q of r.crewMinds) if (q.job === 'StationAi') { q.tick = () => {}; } /* nobody at the cameras */
  const m = r.crewMinds.find((q: any) => q.job === 'Chef'), e = w.get(m.id), n = w.map.areas.findIndex((a: any) => a.id === 'chem') + 1, k = [...w.map.area.keys()].find((i: number) => w.map.area[i] === n && !w.blocked(i % w.w, Math.floor(i / w.w)))!; w.moveTo(e, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); m.mind.halt();
  let asked = 0, went = 0, out = 0; run(r, 20 * 150, (i: number) => { if (m.mind.goal?.id === 'locked') asked ||= i; if (r.crewMinds.some((q: any) => q.mind.goal?.id === `letgo:${m.name}`)) went ||= i; if (asked && w.areaAt(Math.floor(e.x), Math.floor(e.y))?.id !== 'chem') out ||= i; }); expect(asked).toBeGreaterThan(0); expect(went).toBeGreaterThan(asked); expect(out).toBeGreaterThan(went);
}, 60_000);

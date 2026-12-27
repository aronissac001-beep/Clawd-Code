// The crystal, the solar panels and the backup generator.
import { describe, expect, it } from 'vitest';
import { collected, coreOf, shatter } from '../sim/engines.ts';
import { T20 } from '../sim/gas.ts';
import type { Ent, World } from '../sim/world.ts';
import { Phone, room, run } from './helpers.ts';

const all = (w: World, re: RegExp) => [...w.ents.values()].filter((e) => re.test(e.p));
function start(job = 'StationEngineer') {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', job), me = p.me, hold = (e: Ent) => { me.body!.active = 1; if (me.body!.hands[1]) w.remove(w.get(me.body!.hands[1])!); w.put(e, me, 'hand1'); };
  for (const e of all(w, /^AmeController/)) { e.charge = 5000; e.on = true; e.level = 3; } const go = (e: Ent, dx = 0, dy = 1) => w.moveTo(me, e.x + dx, e.y + dy); return { r, w, p, me, go, hold };
}
const lit = (w: World, n: number) => all(w, /^Emitter$/).forEach((e, i) => { e.on = i < n; });

describe('the crystal', () => {
  it('gives power under one beam while the freezers run, and does not crack', () => {
    const { r, w } = start(); lit(w, 1); run(r, 20 * 150); const c = coreOf(w)!.core!;
    expect(c.dmg).toBe(0); expect(c.t).toBeLessThan(T20); expect(collected(w)).toBeGreaterThan(50000);
  });
  it('cracks when it is hot, warns the engineers first and everybody at 75, and counts down', () => {
    const { r, w, p } = start(); const q = coreOf(w)!, c = q.core!; lit(w, 2); for (const i of w.freezers) w.get(i)!.on = false;
    const heat = () => { for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const k = w.at(Math.floor(q.x) + x, Math.floor(q.y) + y); if (w.gas.open[k]) w.gas.temp[k] = 3500; } };
    const heard = () => p.got.filter((m) => m.t === 'chat' && m.n === 'Crystal monitor').map((m) => `${m.ch}: ${m.x}`);
    c.dmg = 4.9; heat(); run(r, 40); expect(heard()[0]).toMatch(/^Engineering: .*too hot/); c.dmg = 74.9; heat(); run(r, 40); expect(heard().at(-1)).toMatch(/^announce: /); c.dmg = 99.95; heat(); run(r, 40); expect(c.end).toBeGreaterThan(0); expect(coreOf(w)).toBeTruthy();
    heat(); run(r, 20 * 15); expect(coreOf(w)).toBeUndefined();
  });
  it('is saved if it is cooled inside the countdown', () => {
    const { r, w } = start(); const q = coreOf(w)!, c = q.core!; run(r, 20 * 60); c.dmg = 100.5; c.why.heat = 100; run(r, 12); expect(c.end).toBeGreaterThan(0); run(r, 20 * 17); expect(coreOf(w)).toBeTruthy(); expect(c.dmg).toBeLessThan(100); expect(c.end).toBe(0);
  });
  it('breaks differently for heat, gas and energy', () => {
    const left = (how: 'heat' | 'gas' | 'energy') => { const { r, w } = start(), q = coreOf(w)!, { x, y } = q; q.core!.why = { heat: 0, energy: 0, gas: 0, [how]: 9 }; const smes = () => all(w, /^SMES/).reduce((n, e) => n + (e.charge ?? 0), 0), was = smes(); shatter(w, q); run(r, 60); let holes = 0; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) if (w.inside(Math.floor(x) + i, Math.floor(y) + j) && !w.floor[w.at(Math.floor(x) + i, Math.floor(y) + j)]) holes++; return { holes, lost: was - smes() }; };
    const heat = left('heat'), gas = left('gas'), energy = left('energy'); expect(heat.holes).toBeGreaterThan(energy.holes); expect(gas.holes).toBeGreaterThan(energy.holes); expect(energy.lost).toBeGreaterThan(heat.lost);
  });
  it('unmakes what touches it', () => {
    const { r, w, p, me, go, hold } = start(), q = coreOf(w)!; go(q); hold(w.create('Wrench', me.x, me.y)); run(r, 5); const e = q.core!.e; p.act({ t: 'tap', id: q.id }); run(r, 10); expect(all(w, /^Wrench$/).filter((i) => i.holder === me.id)).toHaveLength(0); expect(q.core!.e).toBeGreaterThan(e);
    run(r, 15); p.act({ t: 'tap', id: q.id }); run(r, 10); expect(me.body!.life.state).toBe(2);
  });
  it('burns people in the chamber, but not somebody in a radiation suit, and not through the window', () => {
    const dose = (suit: boolean, out = false) => { const { r, w, me, go } = start(), q = coreOf(w)!; lit(w, 2); run(r, 20 * 60); go(q, out ? -7 : -2, out ? 0 : 1); if (suit) w.put(w.create('ClothingOuterSuitRad', me.x, me.y), me, 'outer'); run(r, 20 * 8); return me.body!.life.dmg.Radiation ?? 0; };
    const bare = dose(false); expect(bare).toBeGreaterThan(3); expect(dose(true)).toBeLessThan(bare / 4); expect(dose(false, true)).toBe(0);
  });
  it('can be run from its console by an engineer and nobody else', () => {
    for (const [job, n] of [['StationEngineer', 1], ['Passenger', 0]] as const) { const { r, w, p, go } = start(job), c = all(w, /^ComputerCrystal/)[0]; go(c, -1, 0); p.act({ t: 'tap', id: c.id }); run(r, 8); p.act({ t: 'set', id: c.id, do: 'beams', v: 1 }); run(r, 8); expect(all(w, /^Emitter$/).filter((e) => e.on)).toHaveLength(n); }
  });
});

describe('solar panels', () => {
  it('make 750 W each square on to the sun, nothing edge on, and follow it', () => {
    const { r, w } = start(); const one = () => Math.max(...all(w, /^SolarPanel/).map((e) => e.work ?? 0)); w.sun.a = 0; w.sun.set = 0; run(r, 20 * 6); expect(one()).toBeGreaterThan(740); w.sun.set = w.sun.a + Math.PI / 2; run(r, 40); expect(one()).toBeLessThan(5);
    w.sun.set = w.sun.a; w.sun.turn = w.sun.v; run(r, 20 * 60); expect(Math.abs(w.sun.set - w.sun.a)).toBeLessThan(0.01);
  });
  it('stand outside, on framework, with the hull whole behind them', () => {
    const { w } = start(); const p = all(w, /^SolarPanel/); expect(p.length).toBeGreaterThan(20); for (const e of p) { expect(w.gas.space[w.at(Math.floor(e.x), Math.floor(e.y))]).toBe(1); expect(w.under[w.at(Math.floor(e.x), Math.floor(e.y))] & 1).toBe(1); }
  });
});

describe('the backup generator', () => {
  it('burns plasma sheets and carries the station when the engine is dead', () => {
    const { r, w, p, me, go, hold } = start(); for (const e of all(w, /^AmeController/)) e.on = false; for (const e of all(w, /^SMES/)) e.charge = 0; const g = all(w, /^PortableGenerator/)[0], sub = all(w, /^Substation/); go(g, -1, 0); const s = w.create('SheetPlasma', me.x, me.y); s.count = 10; hold(s); run(r, 5);
    p.act({ t: 'tap', id: g.id }); run(r, 10); expect(g.charge).toBe(10); for (let i = 0; i < 12 && !g.on; i++) { p.act({ t: 'tap', id: g.id }); run(r, 6); p.act({ t: 'set', id: g.id, do: 'on' }); run(r, 6); } expect(g.on).toBe(true); for (const e of sub) e.charge = 0; run(r, 20 * 30);
    expect(g.charge).toBeLessThan(9.2); expect(g.charge).toBeGreaterThan(8.2); expect(sub.some((e) => (e.charge ?? 0) > 0)).toBe(true);
  });
});

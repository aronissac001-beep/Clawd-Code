// The engine yard: containment, the accelerator, the singularity and the ball lightning.
import { describe, expect, it } from 'vitest';
import { yardOf, penned, holes, levelOf, radsAt } from '../sim/yard.ts';
import { gridOf } from '../sim/power.ts';
import type { Ent, World } from '../sim/world.ts';
import { Room } from '../sim/room.ts';
import { Phone, room, run } from './helpers.ts';

const all = (w: World, re: RegExp) => [...w.ents.values()].filter((e) => re.test(e.p));
function start(what?: 'Singularity' | 'Tesla', seed = 5) {
  const r = room({ seed, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', 'StationEngineer'), me = p.me, go = (e: Ent, dx = 0, dy = 1) => { me.body!.life.dmg = {}; w.moveTo(me, e.x + dx, e.y + dy); };
  for (const e of all(w, /^AmeController/)) { e.charge = 5000; e.on = true; e.level = 3; } const suit = w.create('ClothingOuterSuitRad', me.x, me.y); w.put(suit, me, 'outer');
  const pens = all(w, /^ContainmentFieldGenerator$/), ems = all(w, /^Emitter$/).filter((e) => w.areaAt(e.x, e.y)?.id === 'yard'), box = all(w, /^ParticleAcceleratorControlBox$/)[0], cx = (pens[0].x + pens[3].x) / 2, cy = (pens[0].y + pens[3].y) / 2, g = what ? w.create(`${what}Generator`, cx, cy) : undefined;
  const tap = (e: Ent) => { p.act({ t: 'tap', id: e.id }); run(r, 8); };
  return { r, w, p, me, go, tap, pens, ems, box, g, cx, cy, fields: () => all(w, /^ContainmentField$/) };
}
const light = (s: ReturnType<typeof start>) => { for (const e of [...s.pens, ...s.ems]) e.on = true; run(s.r, 20 * 8); };
const fire = (s: ReturnType<typeof start>, n = 0) => { s.box.level = n; s.box.on = true; };
const live = (what: 'Singularity' | 'Tesla', seed = 5) => { const s = start(what, seed); light(s); fire(s, 2); for (let i = 0; i < 40 && !holes(s.w).length; i++) run(s.r, 40); s.box.on = false; return { ...s, h: holes(s.w)[0] }; };

describe('containment', () => {
  it('holds a field on four sides once the generators are charged, by hand', () => {
    const s = start(); expect(s.pens).toHaveLength(4); expect(s.ems).toHaveLength(4); for (const e of [...s.pens, ...s.ems]) { s.go(e, e.x < s.cx ? -1 : 1, 0); run(s.r, 4); s.tap(e); expect(e.on, `${e.p} at ${e.x},${e.y}`).toBe(true); }
    s.go(s.box, -1, 1); run(s.r, 20 * 8); expect(s.ems.every((e) => e.powered)).toBe(true); expect(s.fields()).toHaveLength(28); const x = Math.floor(s.cx), y = Math.floor(s.cy); expect(s.w.blocked(x + 4, y)).toBe(true); expect(s.w.blocked(x, y)).toBe(false);
  });
  it('lets go a while after the emitters stop, one side at a time', () => {
    const s = start(); light(s); run(s.r, 20 * 10); for (const e of s.ems) e.on = false; run(s.r, 20 * 60); expect(s.fields()).toHaveLength(28); run(s.r, 20 * 200); expect(s.fields()).toHaveLength(0);
  });
});
describe('the accelerator', () => {
  it('will not run with a part missing, and wants an engineer', () => {
    const s = start(); expect(yardOf(s.w, s.box).ok).toBe(true); const chamber = all(s.w, /FuelChamber$/)[0]; s.w.remove(chamber); s.go(s.box, 0, 1); run(s.r, 5); s.tap(s.box); s.p.act({ t: 'set', id: s.box.id, do: 'on', v: 0 }); run(s.r, 8); expect(s.box.on).toBe(false);
  });
  it('does not start a generator with a field missing, and says why', () => {
    const s = start('Singularity'); fire(s, 2); run(s.r, 20 * 60); expect(holes(s.w)).toHaveLength(0); expect(s.p.got.some((m) => m.t === 'chat' && /will not start/.test(m.x))).toBe(true);
  });
});
describe('the singularity', () => {
  it('stays in its fields, gives power through the collectors and burns whoever stands about', () => {
    const s = live('Singularity'), { w, h } = s; expect(h).toBeTruthy(); expect(levelOf(h)).toBe(1); h.hole!.e = 450; run(s.r, 20 * 5); expect(levelOf(h)).toBe(2); let out = 0, watts = 0; for (let i = 0; i < 60; i++) { run(s.r, 20); h.hole!.e = 400; if (!penned(w, h)) out++; watts = Math.max(watts, gridOf(w).others.filter((e) => /^Rad/.test(e.p)).reduce((n, e) => n + (e.work ?? 0), 0)); }
    expect(out).toBe(0); expect(watts).toBeGreaterThan(50000); expect(radsAt(w, h.x + 4, h.y)).toBeGreaterThan(2); const ctl = all(w, /^ComputerCrystal/)[0]; expect(radsAt(w, ctl.x, ctl.y)).toBe(0); expect(all(w, /^(ContainmentFieldGenerator|Emitter)$/).length).toBeGreaterThanOrEqual(8);
  });
  it('starves without the accelerator, and grows with it', () => { const s = live('Singularity'), h = s.h, e = h.hole!.e; run(s.r, 20 * 60); expect(h.hole!.e).toBeLessThan(e); const low = h.hole!.e; fire(s, 2); run(s.r, 20 * 60); expect(h.hole!.e).toBeGreaterThan(low); });
  it('gets out when the fields fail, and eats what it meets', () => {
    const s = live('Singularity'), { w, h } = s; h.hole!.e = 900; for (const e of s.ems) e.on = false; for (const e of s.pens) { e.charge = 6; e.mode = 1; } let deck = 0; for (const v of w.floor) if (v) deck++; run(s.r, 20 * 5); expect(s.fields()).toHaveLength(0);
    for (let i = 0; i < 240 && holes(w).length; i++) { h.hole!.e = Math.max(h.hole!.e, 600); run(s.r, 20); } let now = 0; for (const v of w.floor) if (v) now++; expect(now).toBeLessThan(deck - 20); expect(s.p.got.some((m) => m.t === 'chat' && m.ch === 'announce' && /singularity is loose/.test(m.x))).toBe(true);
  });
  it('takes a person whole, and they are missing', () => { const s = live('Singularity'); s.go(s.h, 0, 0); run(s.r, 10); expect(s.me.body!.life.state).toBe(2); expect(s.me.body!.ash).toBe(true); });
});
describe('the ball lightning', () => {
  // Bolts go where they like and the young ones die off, so one ball gives anything from 1.0 to 1.85 times as much when fed (18 stations measured, 1.46 on average). Three together tell.
  it('stays in and feeds the coils, the more so when it is fed', () => { let alone = 0, fed = 0; for (const seed of [5, 1, 2]) { const s = live('Tesla', seed), { w, h } = s; expect(h.p).toBe('TeslaEnergyBall'); const mean = () => { let got = 0; for (let i = 0; i < 240; i++) { run(s.r, 20); expect(penned(w, h)).toBe(true); got += gridOf(w).others.filter((e) => e.p === 'TeslaCoil').reduce((n, e) => n + (e.work ?? 0), 0); } return got / 240; }; const a = mean(); expect(a).toBeGreaterThan(3000); alone += a; fire(s, 3); run(s.r, 20 * 120); fed += mean(); } expect(fed).toBeGreaterThan(alone * 1.3); }, 60_000);
  it('has young when it is fed', () => { const s = live('Tesla'); fire(s, 2); run(s.r, 20 * 60); expect(all(s.w, /^TeslaMini/).length).toBeGreaterThan(0); });
});
describe('parts from a crate', () => {
  it('come loose, are dragged into place and bolted down with a wrench', () => {
    const s = start(); run(s.r, 2); const { w, me } = s, spot = s.pens[0]; for (const e of s.pens) e.on = true; w.remove(spot); const g = w.create('ContainmentFieldGenerator', spot.x - 2, spot.y); g.on = true; expect(g.still).toBeFalsy(); s.go(g, -1, 0); s.p.act({ t: 'verb', id: g.id, v: 'pull' }); run(s.r, 4); expect(me.body!.pulling).toBe(g.id); s.p.act({ t: 'verb', id: g.id, v: 'pull' });
    w.moveTo(g, spot.x, spot.y); s.go(g, -1, 0); light(s); expect(s.fields().length).toBe(14); const wr = w.create('Wrench', me.x, me.y); me.body!.active = 1; if (me.body!.hands[1]) w.remove(w.get(me.body!.hands[1])!); w.put(wr, me, 'hand1'); g.on = false; s.go(g, -1, 0); s.p.act({ t: 'tap', id: g.id }); run(s.r, 60); expect(g.still).toBe(true); g.on = true; run(s.r, 20 * 12); expect(s.fields()).toHaveLength(28);
    run(s.r, 5); s.p.act({ t: 'verb', id: g.id, v: 'pull' }); run(s.r, 4); expect(me.body!.pulling).toBe(0);
  });
});
it('a running engine is saved and goes on the same', () => {
  const s = live('Singularity'); run(s.r, 100); const text = s.r.put('b'), a = Room.take(text, 'b')!, b = Room.take(text, 'b')!; expect(holes(a.w)).toHaveLength(1); for (let i = 0; i < 600; i++) { a.tick(); b.tick(); }
  const h = holes(a.w)[0], g = holes(b.w)[0]; expect([h.x, h.y, h.hole!.e]).toEqual([g.x, g.y, g.hole!.e]); expect(penned(a.w, h)).toBe(true); expect([...a.w.ents.values()].filter((e) => e.p === 'ContainmentField')).toHaveLength(28);
});
it('an engineer drags a generator out, lights the ring and has it running, unhurt', () => {
  const r = room({ seed: 5, crew: 14 }); Object.defineProperty(r, 'connected', { get: () => 1 }); const w = r.w; run(r, 20 * 120); const [x, y] = w.clear(61.5, 50.5); w.create('SingularityGenerator', x, y); let h = 0; for (let i = 0; i < 70 && !h; i++) { run(r, 200); h = holes(w).length; } expect(h).toBe(1); expect(w.happenings).toBeTruthy(); for (const m of r.crewMinds) if (/Engineer/.test(m.mind.body.job)) expect(w.get(m.id)!.body!.life.state).not.toBe(2);
}, 180_000);

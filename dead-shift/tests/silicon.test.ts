import { describe, expect, it } from 'vitest';
import { World, DOOR } from '../sim/world.ts';
import { step } from '../sim/systems.ts';
import { act, channelsFor, verbsFor } from '../sim/actions.ts';
import { panelOf } from '../sim/machines.ts';
import { CELL, LIMBS, cameras, lensAt, choose, covered, flat, ionStorm, lawsOf, onCamera, remote } from '../sim/silicon.ts';
import { hurtBody } from '../sim/life.ts';
import { Senses } from '../sim/senses.ts';
import { View } from '../sim/perception.ts';
import { Rng } from '../sim/rng.ts';
import { MAP } from './helpers.ts';

const LOOK = { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as never;
const run = (w: World, s: number) => { for (let i = 0; i < s * 20; i++) { step(w); w.happenings.length = 0; } };
const world = (seed = 4) => { const w = new World(MAP, seed); run(w, 1); return w; };
const mid = (w: World, id: string): [number, number] => { const i = w.map.areas.findIndex((a) => a.id === id) + 1, W = w.w; for (let k = 0; k < w.map.area.length; k++) if (w.map.area[k] === i && !w.blocked(k % W, Math.floor(k / W)) && !w.blocked((k % W) + 1, Math.floor(k / W)) && w.map.area[k + 1] === i) return [(k % W) + 0.5, Math.floor(k / W) + 0.5]; throw Error(id); };
const give = (w: World, me: any, p: string, n = 0) => { const o = w.get(me.body.hands[me.body.active]); if (o) w.remove(o); me.body.hands[me.body.active] = 0; const e = w.create(p, me.x, me.y); if (n) e.count = n; w.put(e, me, `hand${me.body.active}` as never); return e; };
const core = (w: World) => w.spawnBody('Overhead', 'StationAi', LOOK, ...(w.map.spawns.StationAi[0] as [number, number]));
const seen = (w: World) => [...w.ents.values()].filter((e) => e.door && !e.def.door!.firelock && e.powered !== false && e.door.state === DOOR.closed && !e.def.wires?.match(/High/) && onCamera(w, e.x, e.y + 0.01));

describe('the station AI', () => {
  it('works doors on camera, and only those', () => {
    const w = world(), ai = core(w), d = seen(w)[0], blind = [...w.ents.values()].find((e) => e.door && !onCamera(w, e.x, e.y + 0.01))!;
    expect(verbsFor(w, ai, d).map((v) => v.v)).toContain('ai:bolt'); expect(act(w, ai, { t: 'tap', id: d.id } as any)).toBe(true); run(w, 1); expect(d.door!.state).toBe(DOOR.open);
    act(w, ai, { t: 'verb', id: d.id, v: 'ai:bolt' } as any); expect(d.bolt).toBe('open'); run(w, 20 * 12); expect(d.door!.state).toBe(DOOR.open); act(w, ai, { t: 'verb', id: d.id, v: 'ai:bolt' } as any); expect(d.bolt).toBeUndefined(); run(w, 20 * 12); expect(d.door!.state).toBe(DOOR.closed); act(w, ai, { t: 'verb', id: d.id, v: 'ai:bolt' } as any); expect(d.bolt).toBe('shut'); expect(remote(w, ai, blind)).toBe(false); expect(act(w, ai, { t: 'verb', id: blind.id, v: 'ai:bolt' } as any)).toBe(false);
  });
  it('sees through cameras, not through walls, and loses the view with the camera', () => {
    const w = world(), ai = core(w), cam = cameras(w).find((c) => { const l = lensAt(w, c.id)!; return /^hall/.test(w.areaAt(l.x, l.y)?.id ?? ''); })!, l = lensAt(w, cam.id)!; act(w, ai, { t: 'eye', x: l.x, y: l.y } as any);
    const n = () => { let c = 0; covered(w, ai, ai.body!.eye!.x, ai.body!.eye!.y, 1, () => c++); return c; }, was = n(); expect(was).toBeGreaterThan(20); cam.broken = true; expect(n()).toBeLessThan(was);
    const v = new View(); v.update(w, ai); const who = w.spawnBody('Ada', 'Passenger', LOOK, ...mid(w, 'maintC')); if (!onCamera(w, who.x, who.y)) { act(w, ai, { t: 'eye', x: who.x, y: who.y } as any); v.update(w, ai); expect(v.sees(who)).toBe(false); }
  });
  it('cannot pick things up, hit people or touch its own laws', () => {
    const w = world(), ai = core(w), t = [...w.ents.values()].find((e) => e.p === 'StationAiUploadComputer')!; const g = w.create('Crowbar', ai.x, ai.y + 1); act(w, ai, { t: 'tap', id: g.id } as any); expect(g.holder).toBeFalsy(); expect(act(w, ai, { t: 'hit', x: ai.x, y: ai.y } as any)).toBe(false); act(w, ai, { t: 'tap', id: t.id } as any); expect(lawsOf(w, ai)[0].k).toBe('guard');
  });
  it('hears a request for a door and opens it, unless its laws say otherwise', () => {
    const ask = (laws: any[] | null, area = 'medbay') => {
      const w = world(), ai = core(w); if (laws) w.laws = laws; const d = seen(w).find((e) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => w.areaAt(e.x + x, e.y + y)?.id === area))!; const s = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => [d.x + x, d.y + y]).find(([x, y]) => !w.blocked(Math.floor(x), Math.floor(y)))!; const ada = w.spawnBody('Ada Reed', 'Passenger', LOOK, s[0], s[1]);
      const mind = new Senses(w, ai.id, 7), out: string[] = []; const go = (n: number) => { for (let i = 0; i < n * 20; i++) { step(w); for (const h of w.happenings as any[]) if (h.k === 'say' && h.who === ai.id) out.push(h.text); w.happenings.length = 0; mind.tick(); if (d.door!.state === DOOR.open) return true; } return false; };
      go(3); mind.hear({ from: ada.id, name: 'Ada Reed', text: 'AI, open this door please', ch: 'Common', near: false }); return { open: go(8), out };
    };
    expect(ask(null).open).toBe(true); const no = ask([{ t: 'No.', k: 'refuse' }]); expect(no.open).toBe(false); expect(no.out.length).toBeGreaterThan(0); expect(ask([{ t: 'x', k: 'obey' }, { t: 'x', k: 'only', v: 'Bob' }]).open).toBe(false);
  });
});
describe('laws', () => {
  it('are changed by a board in the right hands, for every machine at once', () => {
    const w = world(), ai = core(w), t = [...w.ents.values()].find((e) => e.p === 'StationAiUploadComputer')!, at: [number, number] = [t.x, t.y + 1], borg = w.spawnBody('Rivet', 'Borg', LOOK, ...at); const cook = w.spawnBody('Ada', 'Chef', LOOK, ...at); give(w, cook, 'RobocopCircuitBoard'); act(w, cook, { t: 'tap', id: t.id } as any); run(w, 4); expect(lawsOf(w, ai)[0].t).not.toMatch(/public/);
    const rd = w.spawnBody('Bea', 'ResearchDirector', LOOK, ...at); give(w, rd, 'RobocopCircuitBoard'); act(w, rd, { t: 'tap', id: t.id } as any); run(w, 4); expect(lawsOf(w, ai)[0].t).toMatch(/public/); expect(lawsOf(w, borg)).toBe(lawsOf(w, ai)); expect((panelOf(w, t, rd) as any).l).toHaveLength(3);
  });
  it('are scrambled by ion storms about four times in five, as in SS14', () => {
    const w = world(); core(w); w.spawnBody('Ada', 'Chef', LOOK, ...mid(w, 'kitchen')); const r = new Rng(9); let n = 0; for (let i = 0; i < 400; i++) { const was = JSON.stringify(w.laws); if (ionStorm(w, r)) { n++; expect(JSON.stringify(w.laws)).not.toBe(was); expect(w.laws.length).toBeGreaterThan(0); expect(JSON.stringify(w.laws)).not.toMatch(/\{(who|area|dept|thing|being)\}/); } } expect(n / 400).toBeGreaterThan(0.73); expect(n / 400).toBeLessThan(0.87);
  });
});
describe('cyborgs', () => {
  const borg = (kind = 'engineer') => { const w = world(), e = w.spawnBody('Rivet', 'Borg', LOOK, ...mid(w, 'robotics')); choose(w, e, kind); return { w, e }; };
  it('choose one kind, get its tools, and cannot lose them', () => {
    const { w, e } = borg(); expect(choose(w, e, 'medical')).toBe(false); const bag = w.get(e.body!.slots.back)!, bar = bag.items!.map((i) => w.get(i)!).find((i) => i.p === 'Crowbar')!; act(w, e, { t: 'move', id: bar.id, to: { k: 'hand', i: 0 } } as any); expect(e.body!.hands[0]).toBe(bar.id); act(w, e, { t: 'hand', i: 0 } as any); act(w, e, { t: 'drop' } as any); expect(bar.holder).toBe(bag.id); act(w, e, { t: 'move', id: bar.id, to: { k: 'hand', i: 0 } } as any); act(w, e, { t: 'throw', x: e.x + 2, y: e.y } as any); expect(w.owner(bar)).toBe(e); expect(channelsFor(w, e)).toContain('Engineering');
  });
  it('need no air, do not bleed, and run down until they find a charger', () => {
    const { w, e } = borg(), i = w.at(Math.floor(e.x), Math.floor(e.y)); hurtBody(w, e, { Blunt: 20, Poison: 50, Asphyxiation: 50 }); expect(Object.keys(e.body!.life.dmg)).toEqual(['Blunt']); expect(e.body!.life.bleed).toBeFalsy(); void i; const p = e.body!.power!; run(w, 5); expect(e.body!.power!).toBeLessThan(p); e.body!.power = 0; expect(flat(e)).toBe(true); expect(act(w, e, { t: 'use' } as any)).toBe(false); const c = [...w.ents.values()].find((q) => q.p === 'BorgCharger')!; e.x = c.x; e.y = c.y + 1; run(w, 10); expect(e.body!.power!).toBeGreaterThan(CELL * 0.03);
  });
  it('are mended with a welder and come back from the scrapheap', () => {
    const { w, e } = borg(), a = w.spawnBody('Ada', 'Scientist', LOOK, e.x + 1, e.y); hurtBody(w, e, { Blunt: 310 }); expect(e.body!.life.state).toBe(2); const t = give(w, a, 'WelderIndustrial'); t.on = true; for (let i = 0; i < 24; i++) { act(w, a, { t: 'tap', id: e.id } as any); run(w, 1.2); } expect(e.body!.life.state).toBe(0);
  });
  it('are emagged one at a time', () => {
    const { w, e } = borg(), ai = core(w), a = w.spawnBody('Ada', 'Passenger', LOOK, e.x + 1, e.y); give(w, a, 'Emag'); act(w, a, { t: 'tap', id: e.id } as any); expect(lawsOf(w, e)[0].t).toMatch(/Ada/); expect(lawsOf(w, ai)[0].t).not.toMatch(/Ada/);
  });
  it('are built limb by limb', () => {
    const w = world(), a = w.spawnBody('Ada', 'Scientist', LOOK, ...mid(w, 'robotics')), f = w.create('CyborgEndoskeleton', a.x + 1, a.y); const put = (p: string, n = 0) => { const it = give(w, a, p, n); act(w, a, { t: 'tap', id: f.id } as any); for (let i = 0; i < 40; i++) step(w); return it; }; put('PositronicBrain'); expect(w.get(f.id)).toBeDefined(); for (const l of Object.keys(LIMBS)) put(l); put('CableApcStack1', 1); put('Flash'); put('Flash'); put('Screwdriver'); w.happenings.length = 0; put('PositronicBrain'); expect(w.get(f.id)).toBeUndefined(); expect(w.happenings.some((h) => h.k === 'born')).toBe(true);
  });
});

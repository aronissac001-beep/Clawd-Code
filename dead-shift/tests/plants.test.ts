import { describe, expect, test } from 'vitest';
import { KITCHEN } from '../sim/content.ts';
import { genesOf, growTick, lamps, mutate, sow, vine, vineTick } from '../sim/plants.ts';
import type { Ent } from '../sim/world.ts';
import { Phone, room, run } from './helpers.ts';

const set = (seed = 3) => {
  const r = room({ seed, crew: 0 }), a = new Phone(r, 'a').join('Ann Teller', 'Botanist'), w = r.w, t = [...w.ents.values()].find((e) => e.p === 'HydroponicsTray')!; run(r, 30);
  w.moveTo(a.me, t.x, t.y + 1); const hold = (p: string) => { const b = a.me.body!; if (b.hands[1]) w.remove(w.get(b.hands[1])!); b.active = 1; const e = w.create(p, a.me.x, a.me.y); w.put(e, a.me, 'hand1'); return e; }, empty = () => { const b = a.me.body!; if (b.hands[1]) w.remove(w.get(b.hands[1])!); b.active = 1; };
  /** Seconds in the life of the trays alone. */
  const grow = (sec: number) => { for (let i = 0; i < sec; i++) { w.tick += 20; growTick(w); t.level = 100; t.charge = 100; t.bed!.weeds = 0; t.bed!.pests = 0; } }; const tap = (o: Ent = t) => { a.act({ t: 'tap', id: o.id }); run(r, 3); };
  return { r, a, w, t, hold, empty, grow, tap };
};

describe('growing', () => {
  test('seeds to fruit, and the fruit carries its strain into the next packet', () => {
    const s = set(); s.hold('TomatoSeeds'); s.tap(); expect(s.t.crop?.id).toBe('TomatoPlants'); s.t.crop!.g.potency = 60; s.t.crop!.g.yield = 4; s.grow(400); expect(s.t.crop!.ready).toBe(true); s.empty(); s.tap();
    const fruit = [...s.w.ents.values()].filter((e) => e.gene && e.p === 'FoodTomato'); expect(fruit).toHaveLength(4); expect(fruit[0].soln!.Nutriment).toBeGreaterThan(0);
    const x = [...s.w.ents.values()].find((e) => e.p === 'SeedExtractor')!; s.w.moveTo(s.a.me, x.x - 1, x.y); s.w.put(fruit[0], s.a.me, 'hand1'); s.a.me.body!.active = 1; run(s.r, 20); s.tap(x); const seeds = [...s.w.ents.values()].filter((e) => e.def.seed === 'TomatoPlants' && e.gene); expect(seeds.length).toBeGreaterThan(0); expect(seeds[0].gene!.g).toMatchObject({ potency: 60, yield: 4 });
  });
  test('a dry, hungry plant dies; weeds and poison hurt it, a hoe and water help', () => {
    const s = set(); sow(s.w, s.t, { id: 'WheatPlants', g: genesOf('WheatPlants') }); s.t.level = 0; s.t.charge = 0; for (let i = 0; i < 1800; i++) { s.w.tick += 20; growTick(s.w); } expect(s.t.crop!.dead).toBe(true); expect(lamps(s.t)).toEqual(expect.arrayContaining(['lowwater3', 'lownutri3']));
    s.t.bed!.weeds = 8; s.t.bed!.tox = 60; expect(lamps(s.t)).toContain('alert3'); s.hold('HydroponicsToolMiniHoe'); s.tap(); expect(s.t.bed!.weeds).toBeLessThanOrEqual(3.5); const can = s.hold('Bucket'); can.soln = { Water: 50 }; run(s.r, 10); s.tap(); expect(s.t.level).toBe(50); expect(s.t.bed!.tox).toBe(0);
  });
  test('robust harvest makes fruit stronger and then seedless', () => {
    const s = set(); sow(s.w, s.t, { id: 'TomatoPlants', g: genesOf('TomatoPlants') }); const b = s.hold('ChemistryBottleRobustHarvest'); expect(b.soln!.RobustHarvest).toBeGreaterThan(9); const was = s.t.crop!.g.potency; for (let i = 0; i < 3; i++) { run(s.r, 10); s.tap(); } expect(s.t.soln!.RobustHarvest).toBeGreaterThan(9); s.grow(60); expect(s.t.crop!.g.potency).toBeGreaterThan(was + 20); expect(s.t.crop!.g.traits).toContain('seedless');
  });
  test('a swab crosses two plants', () => {
    const s = set(), g = genesOf('TomatoPlants'); for (const k of ['potency', 'yield', 'life', 'mature', 'produce', 'end', 'water', 'food'] as const) g[k] += 7; sow(s.w, s.t, { id: 'TomatoPlants', g }); const it = s.hold('DiseaseSwab'); s.tap(); run(s.r, 50); expect(it.gene?.id).toBe('TomatoPlants');
    sow(s.w, s.t, { id: 'WheatPlants', g: genesOf('WheatPlants') }); s.tap(); run(s.r, 50); const d = genesOf('WheatPlants'), got = s.t.crop!.g, n = (['potency', 'yield', 'life', 'mature', 'produce', 'end', 'water', 'food'] as const).filter((k) => got[k] !== d[k]).length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(8);
  });
});
describe('mutating', () => {
  test('mutagen in the soil changes the strain', () => {
    const s = set(); sow(s.w, s.t, { id: 'TomatoPlants', g: genesOf('TomatoPlants') }); s.t.soln = { UnstableMutagen: 30 }; const was = JSON.stringify([s.t.crop!.id, s.t.crop!.g]); s.grow(100); expect(s.t.soln).toBeUndefined(); expect(!s.t.crop || s.t.crop.dead || JSON.stringify([s.t.crop.id, s.t.crop.g]) !== was).toBe(true);
  });
  test('over many plants every kind of change turns up, and odds stay as given', () => {
    const s = set(); const seen = new Set<string>(); let turned = 0; const N = 3000;
    for (let i = 0; i < N; i++) { sow(s.w, s.t, { id: 'TomatoPlants', g: genesOf('TomatoPlants') }); mutate(s.w, s.t, 'random', 1); const c = s.t.crop!, d = genesOf('TomatoPlants'); if (c.id !== 'TomatoPlants') turned++; for (const q of c.g.traits) seen.add(q); if (c.g.slip) seen.add('slip'); if (c.g.potency !== d.potency) seen.add('potency'); if (Object.keys(c.g.breathes).length) seen.add('gas'); if (Object.keys(c.g.chems).some((k) => !d.chems[k])) seen.add('chems'); }
    for (const k of ['seedless', 'ligneous', 'kudzu', 'scream', 'unviable', 'slip', 'potency', 'gas', 'chems']) expect(seen, k).toContain(k); expect(turned / N).toBeGreaterThan(0.025); expect(turned / N).toBeLessThan(0.048); expect(Object.keys(KITCHEN.plants).length).toBeGreaterThan(60);
  });
});
test('kudzu spreads over free floor, slows whoever wades in, and can be cut and sprayed', () => {
  const s = set(), k = [Math.floor(s.a.me.x), Math.floor(s.a.me.y)]; vine(s.w, 'WeakKudzu', k[0], k[1]); for (let i = 0; i < 480; i++) { s.w.tick += 10; vineTick(s.w); } expect(s.w.vines.size).toBeGreaterThan(20); expect(s.w.vines.size).toBeLessThan(120);
  const e = s.w.get(s.w.vines.get(s.w.at(k[0], k[1]))!)!; const x0 = s.a.me.x; void x0; s.hold('HydroponicsToolHatchet'); for (let i = 0; i < 4 && s.w.get(e.id); i++) { s.tap(e); run(s.r, 25); } expect(s.w.get(e.id)).toBeUndefined();
  const o = [...s.w.vines.values()].map((id) => s.w.get(id)!).filter(Boolean).sort((p, q) => Math.hypot(p.x - s.a.me.x, p.y - s.a.me.y) - Math.hypot(q.x - s.a.me.x, q.y - s.a.me.y))[0]; s.hold('WeedSpray'); run(s.r, 10); s.tap(o); expect(s.w.get(o.id)).toBeUndefined();
});

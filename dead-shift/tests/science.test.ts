import { describe, expect, it } from 'vitest';
import { World } from '../sim/world.ts';
import { step } from '../sim/systems.ts';
import { blocked, canMake, RECIPES, TECHS } from '../sim/recipes.ts';
import { hurtTile } from '../sim/combat.ts';
import { moored } from '../sim/ship.ts';
import { act } from '../sim/actions.ts';
import { MAP } from './helpers.ts';
import { spawnAnomaly, struck } from '../sim/anomaly.ts';
import { poke, spawnArtifact } from '../sim/artifact.ts';
import { panelOf } from '../sim/machines.ts';

const run = (w: World, s: number) => { for (let i = 0; i < s * 20; i++) { step(w); w.happenings.length = 0; } };
/** Somebody standing in front of a machine, hands empty. */
const at = (p: string, job = 'Scientist') => {
  const w = new World(moored(MAP), 5), t = [...w.ents.values()].find((e) => e.p === p)!, spot = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => [t.x + x, t.y + y]).find(([x, y]) => !w.blocked(Math.floor(x), Math.floor(y)) && w.floorAt(Math.floor(x), Math.floor(y)))!;
  const me = w.spawnBody('Ada', job, { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as never, spot[0], spot[1]); for (const h of me.body!.hands) if (h) w.remove(w.get(h)!); me.body!.hands = [0, 0]; return { w, t, me };
};
const tap = (w: World, me: any, t: any) => act(w, me, { t: 'tap', id: t.id } as any), set = (w: World, me: any, t: any, what: string, v = 1) => act(w, me, { t: 'set', id: t.id, do: what, v } as any);
describe('fabricators', () => {
  it('turns sheets into things, and refuses without enough', () => {
    const { w, t, me } = at('Autolathe'), s = w.create('SheetSteel', me.x, me.y); s.count = 10; w.put(s, me, 'hand0'); expect(tap(w, me, t)).toBe(true); expect(t.shop!.mats.Steel).toBe(1000); expect(me.body!.hands[0]).toBeFalsy(); tap(w, me, t);
    const cost = RECIPES.CrowbarGreen?.m.Steel ?? 0; expect(cost).toBeGreaterThan(0); expect(set(w, me, t, 'make:CrowbarGreen')).toBe(true); expect(t.shop!.mats.Steel).toBe(1000 - cost); const n = [...w.ents.values()].filter((e) => e.p === 'CrowbarGreen').length; run(w, 10); expect([...w.ents.values()].filter((e) => e.p === 'CrowbarGreen').length).toBe(n + 1);
    t.shop!.mats.Steel = 0; expect(set(w, me, t, 'make:CrowbarGreen')).toBe(false);
  });
  it('learns technologies in order, for points, and then can make more', () => {
    const { w, t, me } = at('ComputerResearchAndDevelopment'); tap(w, me, t); const first = [...TECHS.values()].find((q) => q.tier === 1 && !q.needs.length && canMake('Protolathe', [q.id]).length > canMake('Protolathe', []).length)!, late = [...TECHS.values()].find((q) => q.tier === 2)!;
    expect(set(w, me, t, `learn:${first.id}`)).toBe(false); w.sci.pts = 1e6; expect(set(w, me, t, `learn:${late.id}`)).toBe(false); expect(blocked(w.sci, late)).toMatch(/Needs/); expect(set(w, me, t, `learn:${first.id}`)).toBe(true); expect(w.sci.pts).toBe(1e6 - first.cost); expect(w.sci.done).toContain(first.id);
  });
});
describe('salvage', () => {
  it('holds a rock outside the airlock, gives up its ore, and lets go', () => {
    const { w, t, me } = at('SalvageMagnet', 'SalvageSpecialist'), y = w.map.yard!; expect(y.cells.length).toBeGreaterThan(100); tap(w, me, t); const i = w.pull.offers.findIndex((o) => o.kind === 'rock'); expect(set(w, me, t, 'take', i)).toBe(true);
    const ore = y.cells.filter((k) => /^AsteroidRock./.test(w.wallId(k) ?? '')); expect(ore.length).toBeGreaterThan(15); expect(w.floor[y.out]).toBeTruthy(); const before = w.ents.size; hurtTile(w, ore[0], { Piercing: 500 }); expect(w.wall[ore[0]]).toBe(0); expect(w.ents.size).toBeGreaterThan(before);
    w.pull.until = w.seconds + 1; run(w, 3); expect(y.cells.some((k) => w.floor[k] || w.wall[k])).toBe(false); expect(w.pull.on).toBe(false);
  });
  it('gives the same rock for the same seed', () => { const layout = () => { const { w, t, me } = at('SalvageMagnet', 'SalvageSpecialist'); tap(w, me, t); set(w, me, t, 'take', 0); return w.map.yard!.cells.map((k) => w.wallId(k)); }; expect(layout()).toEqual(layout()); });
});
describe('anomalies', () => {
  it('is scanned, tuned to a vessel, and pays points until it is weakened away', () => {
    const { w, t, me } = at('MachineAnomalyVessel'), a = spawnAnomaly(w, me.x, me.y, 'AnomalyIce'); a.anom!.stab = 0.45; const tool = w.create('AnomalyScanner', me.x, me.y); w.put(tool, me, 'hand0'); tap(w, me, a); run(w, 6); expect((panelOf(w, a, me) as any).parts).toHaveLength(4);
    expect(tap(w, me, t)).toBe(true); const n = w.sci.pts; run(w, 5); expect(w.sci.pts).toBeGreaterThan(n + 10); const weak = a.anom!.parts[2]; for (let i = 0; i < 40 && w.get(a.id); i++) struck(w, a, weak); expect(w.get(a.id)).toBeUndefined(); run(w, 2); expect(w.sci.rate).toBe(0); expect([...w.ents.values()].some((e) => e.p === 'AnomalyCoreIceInert')).toBe(true);
  });
  it('tells nobody what it is without a scanner', () => { const { w, me } = at('MachineAPE'), a = spawnAnomaly(w, me.x, me.y); expect(JSON.stringify(panelOf(w, a, me))).not.toMatch(/Delta|Zeta|sev/); });
  it('goes off at full strength', () => { const { w, me } = at('MachineAPE'), a = spawnAnomaly(w, me.x, me.y, 'AnomalyGravity'), k = w.at(Math.floor(a.x), Math.floor(a.y)); a.anom!.sev = 0.99; for (let i = 0; i < 4; i++) struck(w, a, a.anom!.parts[0]); expect(a.anom!.boom).toBeGreaterThan(0); run(w, 17); expect(w.get(a.id)).toBeUndefined(); expect(w.floor[k]).toBe(0); });
});
describe('artifacts', () => {
  it('opens a node when given exactly what it wants, and pays when it is used up', () => {
    const { w, t, me } = at('ComputerAnalysisConsole'), pad = [...w.ents.values()].find((e) => e.p === 'MachineArtifactAnalyzer')!, a = spawnArtifact(w, pad.x, pad.y), root = a.art!.nodes.findIndex((n) => !n.up.length); a.art!.nodes.forEach((n, i) => { n.t = i === root ? 'examine' : 'laser'; n.e = 'lamp'; });
    poke(w, a, 'examine'); run(w, 18); expect(a.art!.nodes[root].open).toBe(true); expect(a.art!.nodes.filter((n) => n.open)).toHaveLength(1);
    tap(w, me, t); expect(set(w, me, t, 'extract')).toBe(true); expect(w.sci.pts).toBeGreaterThan(0); expect(set(w, me, t, 'extract')).toBe(false); expect(JSON.stringify(panelOf(w, t, me))).not.toMatch(/laser.*does":"Gives/);
  });
});

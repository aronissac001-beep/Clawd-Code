import { describe, expect, it } from 'vitest';
import { World } from '../sim/world.ts';
import { step } from '../sim/systems.ts';
import { act } from '../sim/actions.ts';
import { loomOf } from '../sim/wires.ts';
import { panelOf } from '../sim/machines.ts';
import { MAP } from './helpers.ts';

const run = (w: World, s: number) => { for (let i = 0; i < s * 20; i++) { step(w); w.happenings.length = 0; } };
const LOOK = { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as never;
/** An engineer beside the first door or machine of a sort, gloves off unless asked for. */
const at = (re: RegExp, gloves = false, seed = 5) => {
  const w = new World(MAP, seed); run(w, 1); const spot = (t: any) => [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => [t.x + x, t.y + y]).find(([x, y]) => !w.blocked(Math.floor(x), Math.floor(y)) && w.floorAt(Math.floor(x), Math.floor(y)));
  const t = [...w.ents.values()].find((e) => re.test(e.p) && e.still && e.powered !== false && spot(e))!, s = spot(t)!, me = w.spawnBody('Ada', 'StationEngineer', LOOK, s[0], s[1]); for (const h of me.body!.hands) if (h) w.remove(w.get(h)!); me.body!.hands = [0, 0]; const g = w.get(me.body!.slots.gloves); if (g) w.remove(g); me.body!.slots.gloves = 0; if (gloves) w.put(w.create('ClothingHandsGlovesColorYellow', me.x, me.y), me, 'gloves');
  const hold = (p: string, n = 0) => { const o = w.get(me.body!.hands[me.body!.active]); if (o) w.remove(o); me.body!.hands[me.body!.active] = 0; const e = w.create(p, me.x, me.y); if (n) e.count = n; w.put(e, me, `hand${me.body!.active}` as never); return e; };
  return { w, t, me, hold, tap: (id: number, s = 0) => { const ok = act(w, me, { t: 'tap', id } as any); run(w, s); return ok; }, set: (id: number, what: string) => act(w, me, { t: 'set', id, do: what, v: 1 } as any) };
};
describe('wires', () => {
  it('are laid afresh every round, the same on every door of a kind, and never say what they do', () => {
    const a = new World(MAP, 1), b = new World(MAP, 2), a2 = new World(MAP, 1); expect(loomOf(a, 'Airlock')).toEqual(loomOf(a2, 'Airlock')); expect(loomOf(a, 'Airlock')).not.toEqual(loomOf(b, 'Airlock'));
    const { w, t, me, hold, tap } = at(/^AirlockMaint/); hold('Screwdriver'); tap(t.id, 2); expect(t.loom!.open).toBe(true); hold('Multitool'); tap(t.id); const p = JSON.stringify(panelOf(w, t, me)); expect(p).toMatch(/wires/); expect(p).not.toMatch(/"(power|bolt|safety|timing)/);
  });
  it('drops and lifts the bolts by pulse, and holds them down once cut', () => {
    const { w, t, hold, tap, set } = at(/^AirlockMaint/, true); hold('Screwdriver'); tap(t.id, 2); hold('Multitool'); tap(t.id); const l = loomOf(w, t.def.wires!), i = l.findIndex((q) => q.a === 'bolt'); expect(set(t.id, `pulse:${i}`)).toBe(true); expect(t.bolt).toBe('shut'); set(t.id, `pulse:${i}`); expect(t.bolt).toBeUndefined();
    hold('Wirecutter'); tap(t.id); set(t.id, `cut:${i}`); expect(t.bolt).toBe('shut'); hold('Multitool'); tap(t.id); set(t.id, `pulse:${i}`); expect(t.bolt).toBe('shut');
  });
  it('bites bare hands on a live power wire, and cuts the power with gloves on', () => {
    const bare = at(/^AirlockMaint/); bare.hold('Screwdriver'); bare.tap(bare.t.id, 2); bare.hold('Wirecutter'); bare.tap(bare.t.id); const i = loomOf(bare.w, bare.t.def.wires!).findIndex((q) => q.a.startsWith('power')); bare.set(bare.t.id, `cut:${i}`); expect(bare.me.body!.life.dmg.Shock).toBeGreaterThan(0); expect(bare.t.loom!.cut).toHaveLength(0);
    const { w, t, hold, tap, set } = at(/^AirlockMaint/, true); hold('Screwdriver'); tap(t.id, 2); hold('Wirecutter'); tap(t.id); loomOf(w, t.def.wires!).forEach((q, j) => { if (q.a.startsWith('power')) set(t.id, `cut:${j}`); }); run(w, 2); expect(t.powered).toBe(false);
  });
  it('makes a vending machine show what it hides', () => {
    const { w, t, hold, tap, set } = at(/^VendingMachineBooze/, true); const n = Object.keys(t.stock!).length; hold('Screwdriver'); tap(t.id, 2); hold('Wirecutter'); tap(t.id); set(t.id, `cut:${loomOf(w, t.def.wires!).findIndex((q) => q.a === 'contraband')}`); expect(Object.keys(t.stock!).length).toBeGreaterThan(n);
  });
});
describe('frames', () => {
  const find = (w: World, p: string) => [...w.ents.values()].filter((e) => e.p === p).at(-1)!;
  it('turns steel, cable, a board and parts into a working machine, and back', () => {
    const { w, me, hold, tap } = at(/^SMES/, true); hold('SheetSteel1', 10); const [x, y] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [Math.floor(me.x) + a, Math.floor(me.y) + b]).find(([a, b]) => !w.blocked(a, b) && w.floorAt(a, b))!; expect(act(w, me, { t: 'build', id: 'frame-machine', x: x + 0.5, y: y + 0.5 } as any)).toBe(true); run(w, 3);
    hold('CableApcStack1', 1); tap(find(w, 'UnfinishedMachineFrame').id, 1); const f = find(w, 'MachineFrame'); hold('AutolatheMachineCircuitboard'); tap(f.id); hold('MicroManipulatorStockPart', 4); tap(f.id); hold('Screwdriver'); tap(f.id, 1); expect(w.get(f.id)).toBeDefined(); hold('SheetGlass1', 5); tap(f.id); hold('Screwdriver'); tap(f.id, 1); const m = find(w, 'Autolathe'); expect(Math.floor(m.x)).toBe(x); run(w, 1); expect(m.powered).toBe(true);
    tap(m.id, 2); hold('CrowbarRed'); tap(m.id, 3); expect(w.get(m.id)).toBeUndefined(); const g = find(w, 'MachineFrame'); tap(g.id, 3); expect(find(w, 'AutolatheMachineCircuitboard').holder).toBeFalsy();
  });
  it('hangs a door that opens for whoever its electronics say', () => {
    const { w, me, hold, tap, set } = at(/^SMES/, true); hold('SheetSteel1', 10); const [x, y] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [Math.floor(me.x) + a, Math.floor(me.y) + b]).find(([a, b]) => !w.blocked(a, b) && w.floorAt(a, b))!; act(w, me, { t: 'build', id: 'frame-door', x: x + 0.5, y: y + 0.5 } as any); run(w, 3); const f = find(w, 'AirlockAssembly'); hold('CableApcStack1', 5); tap(f.id, 3); const e = hold('DoorElectronics'); act(w, me, { t: 'use' } as any); expect(set(e.id, 'lock:Security')).toBe(true); tap(f.id, 4); hold('Screwdriver'); tap(f.id, 3);
    const d = find(w, 'Airlock'); run(w, 1); expect(d.reader).toEqual([['Security']]); expect(w.opens(me, d)).toBe(false);
  });
});

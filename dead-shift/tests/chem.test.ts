import { describe, expect, it } from 'vitest';
import { World } from '../sim/world.ts';
import { step } from '../sim/systems.ts';
import { KITCHEN } from '../sim/content.ts';
import { doseOf, intoPod, isCup, react } from '../sim/chem.ts';
import { dispense, volume } from '../sim/food.ts';
import { act } from '../sim/actions.ts';
import { hurtBody, wounds } from '../sim/life.ts';
import { MAP } from './helpers.ts';

const quiet = (w: World, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); step(w); w.happenings.length = 0; } };
/** One healthy person in the middle of the medbay lobby. */
const stage = () => { const w = new World(MAP, 7); let x = 0, y = 0; const area = MAP.areas.findIndex((a) => a.id === 'chem') + 1; for (let k = 0; k < w.w * w.h; k++) if (w.map.area[k] === area && ![0, 1, w.w].some((d) => w.blocked((k + d) % w.w, Math.floor((k + d) / w.w)))) { x = (k % w.w) + 0.5; y = Math.floor(k / w.w) + 0.5; break; } const me = w.spawnBody('Test', 'Chemist', { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as never, x, y); for (const h of me.body!.hands) if (h) w.remove(w.get(h)!); return { w, me }; };

const mix = (s: Record<string, number>, temp?: number) => { const { w, me } = stage(); const e = w.create('LargeBeaker', me.x, me.y); e.soln = { ...s }; e.temp = temp; react(w, e); return { w, e }; };
describe('mixing', () => {
  it('makes the seven medicines in the brief, in the amounts it gives', () => {
    expect(mix({ Oxygen: 10, Carbon: 10, Sugar: 10 }).e.soln).toEqual({ Inaprovaline: 30 });
    expect(mix({ Inaprovaline: 10, Carbon: 10 }).e.soln).toEqual({ Bicaridine: 20 });
    expect(mix({ Silicon: 10, Carbon: 10 }).e.soln).toEqual({ Kelotane: 20 });
    expect(mix({ Kelotane: 10, Oxygen: 10, Phosphorus: 10 }).e.soln).toEqual({ Dermaline: 30 });
    expect(mix({ Silicon: 10, Nitrogen: 10, Potassium: 10 }).e.soln).toEqual({ Dylovene: 30 });
    expect(mix({ Oxygen: 20, Plasma: 1 }).e.soln).toEqual({ Dexalin: 30, Plasma: 1 }); // plasma is a catalyst
    expect(mix({ Inaprovaline: 10, Dylovene: 10 }).e.soln).toEqual({ Tricordrazine: 20 });
  });
  it('waits for heat, and a hotplate gives it', () => {
    const hot = KITCHEN.reactions.find((r) => r.id === 'Diphenhydramine')!, from = Object.fromEntries(Object.entries(hot.from).map(([k, n]) => [k, n * 5])), made = Object.keys(hot.to)[0];
    expect(mix(from).e.soln![made] ?? 0).toBe(0); expect(mix(from, hot.min! + 1).e.soln![made]).toBeGreaterThan(0);
    const { w, me } = stage(), plate = w.create('ChemistryHotplate', me.x + 1, me.y), cup = w.create('LargeBeaker', me.x, me.y); cup.soln = { Water: 20 }; w.put(cup, plate, 'store'); plate.powered = true; quiet(w, 100, () => { plate.powered = true; }); void me; expect(cup.temp).toBeGreaterThan(300);
  });
  it('has real results when it is the wrong mix', () => {
    const { w, me } = stage(); const booms = () => w.happenings.filter((h) => h.k === 'boom').length; w.happenings.length = 0;
    const e = w.create('LargeBeaker', me.x, me.y); e.soln = { Water: 30, Potassium: 30 }; react(w, e); expect(booms()).toBe(1);
    const s = w.create('LargeBeaker', me.x, me.y); s.soln = { Phosphorus: 10, Potassium: 10, Sugar: 10, Bicaridine: 12 }; react(w, s); expect(volume(s.soln)).toBe(0); expect(w.clouds.size).toBeGreaterThan(1);
  });
});
describe('drugs', () => {
  const dose = (k: string, n: number, hurt: Record<string, number>, sec: number) => { const { w, me } = stage(); hurtBody(w, me, hurt, { armour: false }); me.body!.life.chem = { [k]: n }; quiet(w, sec * 20); return { w, me, l: me.body!.life }; };
  it('heal what they should and harm past the limit', () => {
    expect(wounds(dose('Bicaridine', 10, { Blunt: 40 }, 25).me)).toBeLessThan(22); expect(dose('Bicaridine', 10, { Blunt: 40 }, 25).l.dmg.Poison ?? 0).toBe(0);
    expect(dose('Bicaridine', 30, { Blunt: 40 }, 10).l.dmg.Poison).toBeGreaterThan(5); expect(dose('Dermaline', 8, { Heat: 40 }, 20).l.dmg.Heat).toBeLessThan(25); expect(dose('Dylovene', 10, { Poison: 30 }, 20).l.dmg.Poison ?? 0).toBeLessThan(15);
  });
  it('go in by needle, and a syringe takes its time', () => {
    const { w, me } = stage(), it = w.create('Syringe', me.x, me.y), cup = w.create('Beaker', me.x + 0.6, me.y); cup.soln = { Kelotane: 40 }; w.put(it, me, 'hand0'); me.body!.active = 0;
    act(w, me, { t: 'tap', id: cup.id } as never); expect(volume(it.soln)).toBe(15); expect(doseOf(it)).toBe(15); expect(isCup(it)).toBe(false);
    act(w, me, { t: 'tap', id: me.id } as never); expect(volume(me.body!.life.chem)).toBe(0); quiet(w, 90); expect(me.body!.life.chem.Kelotane).toBeGreaterThan(12);
  });
  it('cryoxadone works in the cold of a pod', () => {
    const { w, me } = stage(), pod = w.create('CryoPod', me.x + 1, me.y), cup = w.create('Beaker', me.x, me.y); cup.soln = { Cryoxadone: 40 }; w.put(cup, pod, 'store'); hurtBody(w, me, { Blunt: 40, Heat: 40 }, { armour: false });
    expect(intoPod(w, me, pod)).toBe(true); quiet(w, 45 * 20, () => { pod.powered = true; }); expect(me.body!.seat).toBe(pod.id); expect(me.body!.life.temp).toBeLessThan(273); expect(wounds(me)).toBeLessThan(50);
  });
});
describe('the bench', () => {
  it('turns a buffer into labelled pills', () => {
    const { w, me } = stage(), m = w.create('ChemMaster', me.x + 1, me.y), cup = w.create('Beaker', me.x, me.y); cup.soln = { Bicaridine: 30 }; w.put(cup, m, 'store'); m.powered = true; me.body!.ui = m.id;
    act(w, me, { t: 'set', id: m.id, do: 'take:Bicaridine' } as never); expect(m.soln!.Bicaridine).toBe(30); act(w, me, { t: 'set', id: m.id, do: 'pills', v: 10 } as never);
    const pills = [...w.ents.values()].filter((e) => e.p === 'Pill'); expect(pills.map((p) => p.label)).toEqual(['bicaridine 10u', 'bicaridine 10u', 'bicaridine 10u']);
  });
  it('only pours what the dispenser holds', () => { const { w, me } = stage(), d = w.create('ChemDispenser', me.x + 1, me.y), cup = w.create('LargeBeaker', me.x, me.y); d.powered = true; w.put(cup, me, 'hand0'); me.body!.active = 0; expect(dispense(w, me, d, 'Silicon', 30)).toBe(true); expect(dispense(w, me, d, 'Omnizine', 30)).toBe(false); expect(cup.soln).toEqual({ Silicon: 30 }); });
});

// The dead rot, the weightless drift, fire takes what will burn, the bridge can open maintenance, and the crew cope with all of it.
import { describe, expect, it } from 'vitest';
import { rotten } from '../sim/rot.ts';
import { AMMONIA } from '../sim/gas.ts';
import { die, hurtBody, revive } from '../sim/life.ts';
import { G, O2, PLASMA } from '../sim/gas.ts';
import type { Ent, World } from '../sim/world.ts';
import { clearing, Phone, room, run } from './helpers.ts';

const find = (w: World, re: RegExp) => [...w.ents.values()].find((e) => re.test(e.p) && !e.holder)!;
function open(job = 'Passenger') { const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', job), q = new Phone(r, 'b').join('Bo Carver', 'Passenger'); run(r, 5); const [x, y] = clearing(r); w.moveTo(p.me, x, y); w.moveTo(q.me, x + 1, y); return { r, w, p, q, a: p.me as Ent, b: q.me as Ent, x, y }; }
const shift = (seed: number) => { const r = room({ seed, solo: true }); new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 100); return r; };

describe('the dead', () => {
  it('last ten minutes, and then no shock will bring them back', () => {
    const { r, w, b } = open(); hurtBody(w, b, { Blunt: 10 }); die(w, b); expect(b.body!.life.state).toBe(2); b.body!.life.decay = 590; run(r, 60); expect(rotten(b.body!.life)).toBe(false); run(r, 20 * 12); expect(rotten(b.body!.life)).toBe(true); expect(revive(w, b)).toBe(false);
    const k = w.at(Math.floor(b.x), Math.floor(b.y)), was = b.body!.life.dmg.Cellular ?? 0; run(r, 200); expect(b.body!.life.dmg.Cellular!).toBeGreaterThan(was); expect(w.gas.moles[k * G + AMMONIA]).toBeGreaterThan(0);
  });
  it('are seen and read to have rotted, and the paddles say so', () => {
    const { r, w, p, a, b } = open('MedicalDoctor'); die(w, b); run(r, 45); p.tell({ t: 'examine', id: b.id }); run(r, 4); expect(JSON.stringify(p.got)).toContain('still look fresh'); b.body!.life.decay = 599; run(r, 45); expect(p.ents.get(b.id).extra.rt).toBe(1); p.tell({ t: 'examine', id: b.id }); run(r, 4); expect(JSON.stringify(p.got)).toContain('started to rot');
    const d = w.create('Defibrillator', 0, 0); a.body!.active = 0; const old = w.get(a.body!.hands[0]); if (old) w.remove(old); w.put(d, a, 'hand0'); p.act({ t: 'tap', id: b.id }); run(r, 10); expect(a.body!.doing).toBeNull(); expect(b.body!.life.state).toBe(2);
  });
  it('keep in a drawer, whose light says who is in it', () => {
    const { r, w, p, a, b } = open(), m = find(w, /^Morgue$/); w.moveTo(a, m.x + 1, m.y + 1); w.moveTo(b, m.x, m.y + 1); die(w, b); b.body!.life.decay = 100; const light = () => /morgue_(\w+)_light/.exec(p.ents.get(m.id)?.extra?.ov ?? '')?.[1] ?? '';
    p.act({ t: 'tap', id: m.id }); run(r, 8); expect(m.locker!.open).toBe(true); p.act({ t: 'tap', id: m.id }); run(r, 8); expect(b.body!.inside).toBe(m.id); expect(light()).toBe('soul'); run(r, 600); expect(b.body!.life.decay).toBeLessThan(103);
    p.act({ t: 'tap', id: m.id }); run(r, 8); expect(light()).toBe(''); b.body!.life.decay = 650; p.act({ t: 'tap', id: m.id }); run(r, 30); expect(light()).toBe('nosoul');
  });
  it('are laid on the tray by whoever is dragging them, and shut away with a second tap', () => {
    const { r, w, p, a, b } = open(), m = find(w, /^Morgue$/); w.moveTo(a, m.x + 1, m.y + 1); w.moveTo(b, m.x + 1.6, m.y + 1); die(w, b); p.act({ t: 'tap', id: m.id }); run(r, 8); p.act({ t: 'verb', id: b.id, v: 'pull' }); run(r, 8); expect(a.body!.pulling).toBe(b.id); p.act({ t: 'tap', id: m.id }); run(r, 8);
    expect(m.locker!.open).toBe(true); expect(a.body!.pulling).toBe(0); expect(Math.floor(b.y)).toBe(Math.floor(m.y) + 1); expect(Math.floor(b.x)).toBe(Math.floor(m.x)); p.act({ t: 'tap', id: m.id }); run(r, 8); expect(b.body!.inside).toBe(m.id);
  });
  it('do not climb out of a drawer by themselves, though the living may', () => {
    const { r, w, q, b } = open(), m = find(w, /^Morgue$/); b.body!.inside = m.id; w.moveTo(b, m.x, m.y); die(w, b); run(r, 20, () => q.push(127, 0)); expect(b.body!.inside).toBe(m.id); expect(m.locker!.open).toBe(false);
    b.body!.life.dmg = {}; expect(revive(w, b)).toBe(true); b.body!.life.state = 0; run(r, 10, () => q.push(127, 0)); expect(m.locker!.open).toBe(true);
  });
  it('do not rot in the cold, and start afresh if they are woken', () => {
    const { r, w, b } = open(); die(w, b); b.body!.life.temp = 200; run(r, 100); expect(b.body!.life.decay ?? 0).toBeLessThan(2); b.body!.life.temp = 300; b.body!.life.decay = 300; b.body!.life.dmg = {}; expect(revive(w, b)).toBe(true); run(r, 30); expect(b.body!.life.decay).toBeUndefined();
  });
});
describe('with the gravity off', () => {
  /** A big empty floor, with nothing on it to hold. */
  const hall = () => { const o = open(), { w } = o; let at: [number, number] | null = null; for (let y = 6; y < w.h - 6 && !at; y++) for (let x = 6; x < w.w - 10; x++) { let ok = true; for (let j = -2; j <= 2 && ok; j++) for (let i = -2; i <= 4 && ok; i++) ok = !!w.floorAt(x + i, y + j) && !w.blocked(x + i, y + j); if (ok) { at = [x + 0.5, y + 0.5]; break; } } expect(at).toBeTruthy(); w.moveTo(o.b, o.x, o.y); return { ...o, at: at! }; };
  it('one push carries you until you reach something, and there you can turn', () => {
    const { r, w, p, a, at } = hall(); for (const g of w.gravity) w.get(g)!.on = false; run(r, 45); expect(w.floaty).toBe(true); w.moveTo(a, ...at); a.body!.driftX = a.body!.driftY = 0; run(r, 3); const still = a.x; run(r, 20); expect(a.x).toBe(still);
    run(r, 3, () => p.push(127, 0)); const x1 = a.x; expect(x1).toBeGreaterThan(at[0]); run(r, 10, () => p.push(0, 0)); expect(a.x).toBeGreaterThan(x1 + 0.4); // nothing pressed, still going
    run(r, 200, () => p.push(0, 0)); const stop = a.x, y0 = a.y; run(r, 20); expect(a.x).toBeCloseTo(stop, 3); run(r, 20, () => p.push(-127, 0)); expect(a.x).toBeLessThan(stop); void y0;
  });
  it('magnetic boots and working gravity leave you on your feet', () => {
    const { r, w, p, a, at } = hall(); w.moveTo(a, ...at); run(r, 3, () => p.push(127, 0)); run(r, 4, () => p.push(0, 0)); const x = a.x; run(r, 20, () => p.push(0, 0)); expect(a.x).toBeCloseTo(x, 3);
    for (const g of w.gravity) w.get(g)!.on = false; run(r, 45); const s = w.get(a.body!.slots.shoes); if (s) w.remove(s); w.put(w.create('ClothingShoesBootsMag', 0, 0), a, 'shoes'); w.moveTo(a, ...at); run(r, 3, () => p.push(127, 0)); run(r, 4, () => p.push(0, 0)); const x2 = a.x; run(r, 20, () => p.push(0, 0)); expect(a.x).toBeCloseTo(x2, 3);
  });
  it('the crew still get where they are going', () => {
    const r = shift(12), w = r.w; for (const g of w.gravity) { w.get(g)!.on = false; w.get(g)!.broken = true; } run(r, 60); expect(w.floaty).toBe(true); const crew = w.crew().filter((e) => e.body!.life.state === 0 && e.body!.name !== 'Ann Teller'), been = new Map(crew.map((e) => [e.id, new Set<string>()]));
    for (let i = 0; i < 60; i++) { run(r, 40); for (const e of crew) been.get(e.id)!.add(w.areaAt(e.x, e.y)?.id ?? ''); } expect([...been.values()].filter((s) => s.size >= 2).length).toBeGreaterThan(crew.length * 0.6);
  }, 90_000);
});
describe('fire', () => {
  it('takes paper, cloth and wooden furniture, and leaves steel and what nobody can replace', () => {
    const { r, w, x, y } = open(), k = w.at(Math.floor(x), Math.floor(y)), put = (p: string) => w.create(p, x, y); const paper = put('Paper'), chair = put('ChairWood'), steel = put('SheetSteel'), card = put('CaptainIDCard');
    for (let i = 0; i < 30; i++) { w.gas.moles[k * G + O2] = 30; w.gas.moles[k * G + PLASMA] = 6; w.gas.temp[k] = 900; w.gas.ignite(k, 900, 400, false); run(r, 20); }
    expect(w.get(paper.id)).toBeUndefined(); expect(w.get(chair.id)).toBeUndefined(); expect(w.get(steel.id)).toBeTruthy(); expect(w.get(card.id)).toBeTruthy();
  });
});
describe('emergency access', () => {
  it('opens the department doors into maintenance to everybody, but not the security one, until it is taken back', () => {
    const { r, w, p, a, b } = open('Captain'), pc = find(w, /^ComputerComms/), door = find(w, /^AirlockMaintMedLocked$/), vault = find(w, /^AirlockMaintSecLocked$/); const c = b.body!.slots.id; if (c) w.remove(w.get(c)!); expect(w.opens(b, door)).toBe(false); w.moveTo(a, pc.x, pc.y + 1);
    p.act({ t: 'tap', id: pc.id }); run(r, 8); p.act({ t: 'set', id: pc.id, do: 'maint' }); run(r, 8); expect(w.maintOpen).toBe(true); expect(w.opens(b, door)).toBe(true); expect(w.opens(b, vault)).toBe(false); expect(p.last('ui')?.mo).toBe(1);
    run(r, 320); p.act({ t: 'set', id: pc.id, do: 'maint' }); run(r, 8); expect(w.maintOpen).toBe(false); expect(w.opens(b, door)).toBe(false);
  });
  it('is heard by the crew, who then plan their way through maintenance', () => {
    const r = shift(12), w = r.w, minds = [...(r as any).minds()].map((b: any) => b.mind) as any[], one = minds.map((m) => [m, [...m.plan.maints].find((k) => !m.way.opens(k))]).find(([, k]) => k != null)!; expect(one).toBeTruthy(); const [someone, k] = one;
    w.maintOpen = true; w.announce('Emergency access', 'x', 'warn', 'maint:open'); run(r, 40); expect(someone.way.opens(k)).toBe(true); w.maintOpen = false; w.announce('Emergency access', 'x', 'info', 'maint:shut'); run(r, 40); expect(someone.way.opens(k)).toBe(false);
  });
});
describe('the crew', () => {
  it('cut open a vent somebody has welded shut', () => {
    const r = shift(12), w = r.w, v = [...w.ents.values()].find((e) => e.p === 'GasVentPump' && w.areaAt(e.x, e.y)?.id === 'engBay')!; expect(v).toBeTruthy(); v.welded = true; w.touch(v); for (let i = 0; i < 30 && v.welded; i++) run(r, 400); expect(v.welded).toBe(false);
  }, 90_000);
  it('take somebody who is past saving down to the morgue', () => {
    const r = shift(12), w = r.w, who = w.crew().find((e) => e.body!.job === 'Passenger' && e.body!.name !== 'Ann Teller') ?? w.crew().find((e) => /Botanist|Janitor|Chef/.test(e.body!.job))!, spot = [...w.map.area.keys()].map((k) => [k % w.w, Math.floor(k / w.w)]).find(([x, y]) => w.areaAt(x, y)?.id === 'medbay' && !w.blocked(x, y) && !w.blocked(x + 1, y) && !w.blocked(x, y + 1))!;
    w.moveTo(who, spot[0] + 0.5, spot[1] + 0.5); die(w, who); who.body!.life.decay = 700; const boxed = () => w.get(who.body!.inside)?.p === 'Morgue'; for (let i = 0; i < 40 && !boxed(); i++) run(r, 400); expect(boxed()).toBe(true);
  }, 120_000);
});

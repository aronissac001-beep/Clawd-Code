import { expect, it } from 'vitest';
import { cellOf, clampOf, isSuit, nextStep, SUITS, suitOf, wants } from '../sim/exosuit.ts';
import { PROTOS } from '../sim/content.ts';
import { hurtThing } from '../sim/combat.ts';
import { hurtBody, tire, wounds } from '../sim/life.ts';
import { spawnBeast } from '../sim/beasts.ts';
import { Room } from '../sim/room.ts';
import { walk } from '../sim/systems.ts';
import { Phone, room, run } from './helpers.ts';

const HERE: [number, number] = [84.5, 40.5];
function stand(job = 'Passenger') { const r = room({ seed: 4 }), a = new Phone(r, 'a'); a.join('Ann Teller', job); const w = r.w, e = a.me, at = w.clear(...HERE); w.moveTo(e, ...at); for (const h of [...e.body!.hands]) { const t = w.get(h); if (t) w.remove(t); } run(r, 5); return { r, w, a, e }; }
function suit(s: ReturnType<typeof stand>, p = 'MechRipley', kit = true) { const m = s.w.create(p, s.e.x + 0.6, s.e.y); m.items = []; s.w.put(s.w.create('PowerCellHigh', 0, 0), m, ''); if (kit) s.w.put(s.w.create('MechEquipmentGrabber', 0, 0), m, ''); return m; }
const board = (s: ReturnType<typeof stand>, m = suit(s)) => { s.a.act({ t: 'tap', id: m.id }); run(s.r, 70); expect(suitOf(s.w, s.e)).toBe(m); return m; };
const give = (s: ReturnType<typeof stand>, p: string) => { const h = s.w.get(s.e.body!.hands[0]); if (h) s.w.remove(h); const t = s.w.create(p, s.e.x, s.e.y); s.w.put(t, s.e, 'hand0'); s.e.body!.active = 0; s.e.body!.nextUse = 0; return t; };

for (const [id, d] of Object.entries(SUITS)) it(`${id} goes together from its parts and works`, () => {
  const s = stand(), f = s.w.create(d.frame, s.e.x + 0.6, s.e.y); let n = 0;
  while (s.w.get(f.id) && n++ < 40) {
    const q = wants(f), by = (t: string) => Object.values(PROTOS).find((p) => p.tags?.includes(t) && p.item)!.id;
    const it = give(s, q.part ? (PROTOS[q.part] ? q.part : by(q.part)) : q.tool ? ({ Anchoring: 'Wrench', Screwing: 'Screwdriver', Cutting: 'Wirecutter', Welding: 'Welder', Honking: 'BikeHorn' } as Record<string, string>)[q.tool] : q.mat ? ({ Cable: 'CableApcStack', Steel: 'SheetSteel', MetalRod: 'PartRodMetal' } as Record<string, string>)[q.mat] : q.cell ? 'PowerCellHigh' : by(q.tag!)); if (q.tool === 'Welding') it.on = true;
    const was = nextStep(f); s.a.act({ t: 'tap', id: f.id }); run(s.r, 30); if (s.w.get(f.id)) expect(nextStep(f), was).not.toBe(was);
  }
  const m = [...s.w.ents.values()].find((e) => e.p === id)!; expect(m).toBeTruthy(); expect(cellOf(s.w, m)).toBeTruthy();
});
it('the wrong part is refused and nothing is used up', () => { const s = stand(), f = s.w.create('RipleyHarness', s.e.x + 0.6, s.e.y), t = give(s, 'HonkerLArm'); s.a.act({ t: 'tap', id: f.id }); run(s.r, 5); expect(s.w.get(t.id)).toBeTruthy(); expect(f.parts ?? {}).toEqual({}); });
it('climbing in wants two empty hands and three seconds, and it walks at its own pace off the battery', () => {
  const s = stand(), m = suit(s); give(s, 'Wrench'); s.a.act({ t: 'tap', id: m.id }); run(s.r, 70); expect(suitOf(s.w, s.e)).toBeUndefined(); s.w.remove(s.w.get(s.e.body!.hands[0])!); board(s, m); { let [bx, by, best] = [0, 0, 0]; for (let y = 1; y < s.w.h; y++) for (let x = 1, n = 0; x < s.w.w; x++) { n = !s.w.blocked(x, y) && s.w.floorAt(x, y) && !s.w.doorAt(x, y) ? n + 1 : 0; if (n > best) [bx, by, best] = [x, y, n]; } s.w.moveTo(s.e, bx + 0.5, by + 0.5); }
  const c = cellOf(s.w, m)!, was = c.charge!, x = s.e.x; for (let i = 0; i < 40; i++) walk(s.w, s.e, { dx: -127, dy: 0, run: true }); const d = x - s.e.x; expect(d).toBeGreaterThan(5); expect(d).toBeLessThan(7.6); expect(was - c.charge!).toBeGreaterThan(3); expect(was - c.charge!).toBeLessThan(4.3);
  c.charge = 0; const y = s.e.x; for (let i = 0; i < 20; i++) walk(s.w, s.e, { dx: 127, dy: 0, run: true }); expect(s.e.x).toBeCloseTo(y, 1);
});
it('the suit takes the blow, the pilot three quarters of it, and nobody trips or tires them', () => {
  const s = stand(), m = board(s); hurtBody(s.w, s.e, { Blunt: 40 }, { stamina: 200 }); expect(m.hurt).toBeGreaterThan(10); expect(wounds(s.e)).toBeCloseTo(30, 0); tire(s.w, s.e, 200); s.w.fall(s.e, 5); expect(s.e.body!.downUntil).toBeLessThanOrEqual(s.w.tick);
  hurtBody(s.w, s.e, { Poison: 5 }, { armour: false, quiet: true }); expect(wounds(s.e)).toBeCloseTo(35, 0);
});
it('wrecked, it puts everybody and everything out, and a welder brings it back', () => {
  const s = stand(), m = board(s), clamp = clampOf(s.w, m)!, box = s.w.create('Wrench', s.e.x, s.e.y); s.w.put(box, (clamp.items = [], clamp), ''); hurtThing(s.w, m, { Blunt: 400 }); expect(m.broken).toBe(true); expect(suitOf(s.w, s.e)).toBeUndefined(); expect(box.holder).toBe(0); expect(clamp.holder).toBe(0); expect(m.items).toEqual([]); expect(s.w.get(m.id)).toBe(m);
  s.w.moveTo(s.e, m.x - 0.5, m.y); const t = give(s, 'Welder'); t.on = true; s.a.act({ t: 'tap', id: m.id }); run(s.r, 215); expect(m.broken).toBeFalsy(); expect(m.hurt).toBe(0);
});
it('the clamp lifts a crate for a price and puts it down in front', () => {
  const s = stand(), m = board(s), c = cellOf(s.w, m)!, was = c.charge!, box = s.w.create('CrateGenericSteel', s.e.x - 1, s.e.y); s.a.act({ t: 'tap', id: box.id }); run(s.r, 60); expect(box.holder).toBe(clampOf(s.w, m)!.id); expect(was - c.charge!).toBeCloseTo(30, 0);
  s.a.act({ t: 'drop' }); expect(box.holder).toBe(0); expect(Math.hypot(box.x - s.e.x, box.y - s.e.y)).toBeLessThan(1.6);
});
it('nothing fiddly can be done from inside, and other people cannot get at the pilot but can pull them out', () => {
  const s = stand(), m = board(s), k = new Phone(s.r, 'k'); k.join('Kit Moss', 'Passenger'); s.w.moveTo(k.me, s.e.x - 0.7, s.e.y); for (const h of k.me.body!.hands) { const t = s.w.get(h); if (t) s.w.remove(t); } run(s.r, 3); expect(s.a.act({ t: 'write', id: 1, text: 'x' } as never)).toBeFalsy();
  k.act({ t: 'verb', id: s.e.id, v: 'search' }); expect(k.me.body!.ui).toBe(0); k.act({ t: 'verb', id: s.e.id, v: 'suitPry' }); run(s.r, 70); expect(suitOf(s.w, s.e)).toBeUndefined(); expect(m.holder).toBe(0);
  board(s, m); s.a.act({ t: 'resist' }); expect(suitOf(s.w, s.e)).toBeUndefined();
});
it('somebody who drops falls out of it', () => { const s = stand(), m = board(s); hurtBody(s.w, s.e, { Poison: 120 }, { armour: false, quiet: true }); run(s.r, 10); expect(suitOf(s.w, s.e)).toBeUndefined(); expect(m.holder).toBe(0); });
it('it is a hamster that drives a HAMTR, in air of its own', () => {
  const s = stand(), m = suit(s, 'MechHamtr', false); s.a.act({ t: 'tap', id: m.id }); run(s.r, 70); expect(suitOf(s.w, s.e)).toBeUndefined(); const h = spawnBeast(s.w, 'hamster', s.e.x, s.e.y)!; s.a.act({ t: 'verb', id: h.id, v: 'pull' }); s.a.act({ t: 'tap', id: m.id }); run(s.r, 70); expect(suitOf(s.w, h)).toBe(m); hurtBody(s.w, h, { Blunt: 10 }, {}); expect(wounds(h)).toBeCloseTo(2, 0);
});
it('others see the suit and not what is in the pockets, and it survives a save', () => {
  const s = stand(); board(s); run(s.r, 5); const q = Room.take(s.r.put('b'), 'b')!, e = q.w.get(s.e.id)!; expect(isSuit(suitOf(q.w, e))).toBe(true); expect(cellOf(q.w, suitOf(q.w, e)!)).toBeTruthy(); expect((s.r as never as { extra(e: unknown): string }).extra(s.e)).toContain('ripley.rsi');
});

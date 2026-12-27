import { expect, test } from 'vitest';
import { hurtBody, IS_DEAD } from '../sim/life.ts';
import { UPLINK, PROTOS } from '../sim/content.ts';
import { HV } from '../sim/map.ts';
import type { World } from '../sim/world.ts';
import { Phone, clearing, room, run } from './helpers.ts';

function start() { const r = room({ seed: 6, crew: 0, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Oduya', 'Chemist'); run(r, 5); const [x, y] = clearing(r); r.w.moveTo(a.me, x, y); r.w.moveTo(b.me, x + 3, y); run(r, 5); return { r, a, b, w: r.w, x, y }; }
const give = (w: World, p: Phone, id: string) => { const h = p.me.body!.hands[0]; if (h) w.toFloor(w.get(h)!, p.me.x, p.me.y); const t = w.create(id, p.me.x, p.me.y); w.put(t, p.me, 'hand0'); p.me.body!.active = 0; return t; };
const implant = (s: ReturnType<typeof start>, id: string) => { give(s.w, s.a, id); s.a.act({ t: 'use' }); run(s.r, 20 * 6); };

test('everything the shop sells exists', () => { for (const i of UPLINK.items) expect(PROTOS[i.item], i.item).toBeTruthy(); });
test('an implant that moves you works twice, and nobody else is told', () => {
  const s = start(), { r, a, b } = s; implant(s, 'ScramImplanter'); expect(a.last('me').gf.l[0][0]).toBe('scram'); expect(JSON.stringify(b.last('me'))).not.toMatch(/scram/); expect(JSON.stringify(b.ents.get(a.id))).not.toMatch(/scram|implant/i);
  for (let i = 0; i < 2; i++) { const x = a.me.x, y = a.me.y; a.act({ t: 'power', s: 'scram' }); run(r, 2); expect(Math.hypot(a.me.x - x, a.me.y - y)).toBeGreaterThan(10); run(r, 20 * 6); } expect(a.me.body!.gifts).toBeUndefined();
});
test('a new face lasts, and the pulse drains what is near', () => {
  const s = start(), { r, a, b, w } = s; implant(s, 'DnaScramblerImplanter'); const was = w.nameOf(a.me); a.act({ t: 'power', s: 'scramble' }); run(r, 3); expect(a.me.body!.guise!.name).not.toBe(was);
  implant(s, 'EmpImplanter'); const gun = w.create('WeaponLaserGun', a.me.x + 1, a.me.y); expect(gun.charge).toBeGreaterThan(0); a.act({ t: 'power', s: 'pulse' }); run(r, 2); expect(gun.charge).toBe(0); expect(b.me.body!.life.state).toBe(0);
});
test('a bomb in the body goes off with its owner, once', () => {
  const s = start(), { r, a, b, w } = s; implant(s, 'MicroBombImplanter'); w.moveTo(b.me, a.me.x + 1, a.me.y); a.act({ t: 'power', s: 'fuse' }); run(r, 25); expect(a.me.body!.life.state).toBe(0); hurtBody(w, a.me, { Slash: 500 }); run(r, 30); expect(a.me.body!.life.state).toBe(IS_DEAD); expect(a.me.body!.ash).toBe(true); expect(Object.values(b.me.body!.life.dmg).reduce((n, v) => n + (v ?? 0), 0)).toBeGreaterThan(20); expect(w.wired.size).toBe(0);
});
test('a thrown knife bites, and a thrown sandwich does not', () => {
  const { r, a, b, w } = start(); w.moveTo(b.me, a.me.x + 2.5, a.me.y); give(w, a, 'FoodBreadPlain' in PROTOS ? 'FoodBreadPlain' : 'Crowbar'); a.act({ t: 'throw', x: b.me.x, y: b.me.y } as never); run(r, 20); expect(b.me.body!.life.dmg.Piercing ?? 0).toBe(0); give(w, a, 'ThrowingKnife'); a.act({ t: 'throw', x: b.me.x, y: b.me.y } as never); run(r, 20); expect(b.me.body!.life.dmg.Piercing ?? 0).toBeGreaterThan(5);
});
test('gloves that conduct are worse than none, and look like the good ones', () => { const bad = PROTOS.ClothingHandsGlovesConducting, good = PROTOS.ClothingHandsGlovesColorYellow; expect(bad.insulated).toBeFalsy(); expect(bad.conducts).toBeGreaterThan(1); expect(bad.name).toBe(good.name); expect(good.insulated).toBe(true); });
test('a power sink on the cable starves the station, and stops when it is dragged away', () => {
  const { r, w } = start(); let k = -1; for (let i = 0; i < w.under.length && k < 0; i++) { const x = i % w.w, y = Math.floor(i / w.w); if ((w.under[i] & HV) && w.floorAt(x, y) && !w.blocked(x, y) && !w.doorAt(x, y) && w.live(i, HV)) k = i; } expect(k).toBeGreaterThan(0);
  const t = w.create('PowerSink', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); run(r, 20 * 30); expect(t.on).toBe(true); expect(t.charge).toBeGreaterThan(1000); const had = t.charge!; t.pulledBy = 1; run(r, 60); expect(t.charge).toBe(had); t.pulledBy = undefined; t.charge = 249_999_999; run(r, 60); expect(w.get(t.id)).toBeUndefined();
});

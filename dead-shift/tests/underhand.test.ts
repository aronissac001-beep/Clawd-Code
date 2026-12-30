import { expect, test } from 'vitest';
import { clearing, Phone, room, run } from './helpers.ts';
import type { Room } from '../sim/room.ts';
import type { Ent } from '../sim/world.ts';
import { act as perform, channelsFor } from '../sim/actions.ts';
import { PROTOS } from '../sim/content.ts';
import { vanished } from '../sim/contraband.ts';
import U from '../content/ours/underhand.json' with { type: 'json' };

const act = (r: Room, id: number, i: any) => { const e = r.w.get(id)!; e.body!.nextUse = 0; return perform(r.w, e, i); };
const still = (r: Room) => { for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
const role = (r: Room, e: Ent, goals: any[]) => { const o = r.round.turn(e); o.goals = goals; r.w.happenings.push({ k: 'role', to: e.id }); return o; };
function two() { const r = room({ seed: 5, crew: 6, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Ashby', 'SecurityOfficer'); run(r, 3); still(r); const w = r.w; for (const e of [a.me, b.me]) { e.body!.seat = 0; for (const h of [0, 1]) { const t = w.get(e.body!.hands[h]); if (t) w.remove(t); } } run(r, 12); return { r, w, a, b }; }
const give = (r: Room, p: Phone, id: string): Ent => { const w = r.w, b = p.me.body!, old = w.get(b.hands[b.active]); if (old) w.remove(old); const t = w.create(id, p.me.x, p.me.y); w.put(t, p.me, `hand${b.active}`); b.nextUse = 0; return t; };
/** A clear tile in the cargo bay with another clear one beside it. */
const bay = (r: Room): [number, number] => { const w = r.w, id = w.map.areas.findIndex((a) => a.id === U.hijack.area) + 1, ok = (x: number, y: number) => w.map.area[w.at(x, y)] === id && !w.blocked(x, y) && ![...w.on(x, y)].length; for (let k = 0; k < w.map.area.length; k++) { const x = k % w.w, y = Math.floor(k / w.w); if (w.map.area[k] === id && ok(x, y) && ok(x + 1, y)) return [x, y]; } throw new Error('no room'); };
const goal = () => [{ k: 'hijack', hard: 3, text: 'x' }];

test('the beacon is only sold to whoever has the order for it', () => {
  const { r, a, b } = two(); role(r, a.me, goal()); role(r, b.me, [{ k: 'escape', hard: 1, text: 'x' }]);
  expect(r.round.buy(a.me, 'UplinkHijackBeacon')).toBe(''); expect(r.round.buy(b.me, 'UplinkHijackBeacon')).not.toBe('');
});
test('a beacon in the cargo bay empties every account, and everybody hears it start', () => {
  const { r, w, a, b } = two(), o = role(r, a.me, goal()), [x, y] = bay(r); let t = give(r, a, 'HijackBeacon'); act(r, a.id, { t: 'drop' });
  expect(act(r, a.id, { t: 'verb', id: t.id, v: 'hijack' })).toBe(false); // not here
  w.moveTo(a.me, x + 1.5, y + 0.5); w.toFloor(t, x + 0.5, y + 0.5); for (const k of Object.keys(w.cargo.bank)) w.cargo.bank[k] = 8000; w.cargo.bank.Cargo = 1200;
  expect(act(r, a.id, { t: 'verb', id: t.id, v: 'hijack' })).toBe(true); run(r, 4); expect(b.all('chat').some((c) => c.n === U.hijack.from)).toBe(true); expect(act(r, b.id, { t: 'verb', id: t.id, v: 'pick' })).toBe(false);
  const was = { ...w.cargo.bank }; run(r, U.hijack.sec * 20 - 60); expect(w.cargo.robbed).toBeFalsy(); run(r, 120); expect(w.cargo.robbed).toBe(true); for (const k of Object.keys(was)) expect(w.cargo.bank[k], k).toBeLessThan(was[k]); expect(w.cargo.bank.Cargo).toBeLessThan(1200);
  expect(r.round.done(o, o.goals[0])).toBe(true); t = w.create('HijackBeacon', x + 0.5, y + 0.5); expect(act(r, a.id, { t: 'verb', id: t.id, v: 'hijack' })).toBe(false);
});
test('five seconds beside it switch it off, and it has to cool before it runs again', () => {
  const { r, w, a, b } = two(), [x, y] = bay(r), t = w.create('HijackBeacon', x + 0.5, y + 0.5); w.moveTo(a.me, x + 1.5, y + 0.5); w.moveTo(b.me, x + 1.5, y + 0.5); act(r, a.id, { t: 'verb', id: t.id, v: 'hijack' }); expect(t.on).toBe(true);
  act(r, b.id, { t: 'verb', id: t.id, v: 'unhijack' }); run(r, 60); expect(t.on).toBe(true); run(r, 60); expect(t.on).toBe(false); expect(act(r, a.id, { t: 'verb', id: t.id, v: 'hijack' })).toBe(false); run(r, U.hijack.again * 20); expect(act(r, a.id, { t: 'verb', id: t.id, v: 'hijack' })).toBe(true); expect(w.cargo.robbed).toBeFalsy();
});
test('the shop answers a PDA or an implant, and nothing else', () => {
  const { r, w, a } = two(); role(r, a.me, goal()); r.round.buy(a.me, 'UplinkUplinkImplanter'); const imp = give(r, a, 'UplinkImplanter'); act(r, a.id, { t: 'use' }); run(r, 160); expect(a.me.body!.implants?.UplinkImplant).toBeTruthy(); void imp;
  const strip = () => { for (const e of [...w.ents.values()]) if (e.def.pda && w.owner(e) === a.me) w.remove(e); }; strip(); expect(r.round.buy(a.me, 'UplinkHijackBeacon')).toBe(''); a.me.body!.implants = {}; expect(r.round.buy(a.me, 'UplinkSoapSyndie')).toMatch(/PDA/);
});
test('the satchel is out of sight under a tile, with what is in it, until the tile comes up', () => {
  const { r, w, a, b } = two(), [x, y] = bay(r), k = w.at(x, y); w.setTile(k, { floor: 'Plating' }); const s = w.create('ClothingBackpackSatchelSmugglerUnanchored', x + 0.5, y + 0.5), in_ = w.create('Crowbar', x, y); w.put(in_, s, 'store'); w.moveTo(a.me, x + 1.5, y + 0.5); w.moveTo(b.me, x + 1.5, y + 0.5); run(r, 6); expect(b.ents.has(s.id)).toBe(true);
  give(r, a, 'FloorTileItemSteel'); expect(act(r, a.id, { t: 'tile', x, y })).toBe(true); run(r, 8); expect(vanished(w, s)).toBe(true); expect(b.ents.has(s.id)).toBe(false); expect(act(r, b.id, { t: 'tap', id: s.id })).toBe(false);
  give(r, a, 'Crowbar'); act(r, a.id, { t: 'tile', x, y }); run(r, 30); expect(w.floorId(k)).toBe('Plating'); expect(b.ents.has(s.id)).toBe(true); expect(s.items).toContain(in_.id);
  // Put down on a whole floor it is only a bag on the floor.
  w.toFloor(s, x + 1.5, y + 0.5); expect(vanished(w, s)).toBe(false);
});
test('the box holds one of six lighters', () => {
  const { r, w, a } = two(), got = new Set<string>(); for (const p of U.lighters) expect(PROTOS[p], p).toBeTruthy();
  for (let i = 0; i < 40; i++) { give(r, a, 'UplinkLighterBox'); expect(act(r, a.id, { t: 'use' })).toBe(true); for (const h of [0, 1]) { const e = w.get(a.me.body!.hands[h])!; if (U.lighters.includes(e.p)) got.add(e.p); w.remove(e); } } expect(got.size).toBe(6);
});
test('the little assistant whispers to whoever carries it, lets them hear the Undersigned, and names no roles', () => {
  const { r, w, a, b } = two(), t = give(r, a, 'SyndicatePersonalAI'); expect(channelsFor(w, a.me)).not.toContain('Syndicate'); { const [x, y] = clearing(r); w.moveTo(a.me, x, y); w.moveTo(b.me, x + 1, y); } act(r, a.id, { t: 'use' }); expect(channelsFor(w, a.me)).toContain('Syndicate'); expect(channelsFor(w, b.me)).not.toContain('Syndicate');
  run(r, 80); const said = a.all('chat').filter((c) => c.n === t.pal!.name).map((c) => c.x); expect(said.length).toBeGreaterThan(1); expect(said.some((s: string) => s.includes('Ben Ashby'))).toBe(true); act(r, a.id, { t: 'use' }); expect(channelsFor(w, a.me)).not.toContain('Syndicate');
});
test('the bakery kit bakes swords, and no other oven does', () => {
  const { r, w, a } = two(); const bake = (oven: string, l: [string, any?][]) => { const [x, y] = bay(r), o = w.create(oven, x + 0.5, y + 0.5); o.powered = true; w.moveTo(a.me, x + 1.5, y + 0.5); for (const [p, soln] of l) { const e = w.create(p, x, y); if (soln) e.soln = soln; w.put(e, o, 'store'); } act(r, a.id, { t: 'tap', id: o.id }); act(r, a.id, { t: 'set', id: o.id, do: 'start' }); for (let i = 0; i < 700 && (o.on || i < 5); i++) { o.powered = true; r.tick(); } const n = (p: string) => [...w.ents.values()].filter((e) => e.p === p).length; const got = [n('WeaponBaguette'), n('WeaponCroissant')]; for (const e of [...w.ents.values()]) if (/^Weapon(Bag|Croi)/.test(e.p)) w.remove(e); w.remove(o); return got; };
  const sword: [string, any?][] = [['FoodDough'], ['PartRodMetal1'], ['FoodShakerSalt', { TableSalt: 1, Blackpepper: 1 }]], star: [string, any?][] = [['FoodCroissantRaw'], ['FoodButterSlice'], ['ShardGlass']];
  expect(bake('SyndicateMicrowave', sword)).toEqual([1, 0]); expect(bake('SyndicateMicrowave', star)).toEqual([0, 1]); expect(bake('KitchenMicrowave', sword)).toEqual([0, 0]); expect(bake('KitchenMicrowave', star)).toEqual([0, 0]);
});
// With seed 9 the same bot is searched and cuffed before it gets there.
test('a bot with the order plants the beacon by itself, and the crew come to stop it', () => {
  const r = room({ seed: 13, threat: 'calm', solo: true }); new Phone(r, 'z').join('Zed Zane'); run(r, 40); const w = r.w, bot = [...w.bodies].map((i) => w.get(i)!).find((e) => e.body!.job === 'Passenger' && e.body!.name !== 'Zed Zane') ?? [...w.bodies].map((i) => w.get(i)!).find((e) => e.body!.job === 'Janitor')!; role(r, bot, [...goal(), { k: 'escape', hard: 1, text: 'x' }]);
  run(r, 60); { const m = (r.crewMinds.find((c: any) => c.id === bot.id) as any)?.mind; expect(m).toBeTruthy(); m.plotAt -= 1100; } // as if most of the shift had gone by
  let on = 0, off = false; for (let i = 0; i < 20 * 60 * 14 && !w.cargo.robbed && !off; i++) { r.tick(); if (w.hijacks.size) on ||= i; else if (on) off = true; } expect(on).toBeGreaterThan(0); expect(w.cargo.robbed || off).toBe(true);
}, 120_000);

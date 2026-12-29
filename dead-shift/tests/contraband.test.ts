import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { KINDS } from '../client/beasts.ts';
import { act as perform, clearLine } from '../sim/actions.ts';
import { hostOf } from '../sim/allies.ts';
import { spawnBeast } from '../sim/beasts.ts';
import { goOff } from '../sim/blast.ts';
import { PROTOS, UPLINK } from '../sim/content.ts';
import { sold, vanished } from '../sim/contraband.ts';
import { hurtBody } from '../sim/life.ts';
import type { Room } from '../sim/room.ts';
import type { Ent } from '../sim/world.ts';
import { loomOf } from '../sim/wires.ts';
import { Phone, clearing, meet, room, run } from './helpers.ts';

const DEAD = 2, act = (r: Room, id: number, i: any) => perform(r.w, r.w.get(id)!, i);
const still = (r: Room) => { for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
/** Two people face to face, the first of them one of the Undersigned. */
function two() { const r = room({ seed: 5, crew: 6, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Ashby', 'Chef'); run(r, 3); still(r); const w = r.w; for (const e of [a.me, b.me]) for (const h of [0, 1]) { const t = w.get(e.body!.hands[h]); if (t) w.remove(t); } r.round.roles.set(a.id, { id: a.id, name: 'Ada Quill', job: 'Botanist', tc: 200, goals: [{ k: 'live', hard: 0, text: 'x' }], words: [], bought: [], stock: {}, tally: {}, at: 0 } as any); meet(r, a, b); run(r, 12); return { r, a, b, w }; }
const give = (r: Room, p: Phone, id: string): Ent => { const w = r.w, b = p.me.body!, old = w.get(b.hands[b.active]); if (old) w.remove(old); const t = w.create(id, p.me.x, p.me.y); w.put(t, p.me, `hand${b.active}`); b.nextUse = 0; return t; };
const use = (r: Room, p: Phone) => { p.me.body!.nextUse = 0; return act(r, p.id, { t: 'use' }); };
const has = (r: Room, p: string) => [...r.w.ents.values()].filter((e) => e.p === p);

test('everything the shop offers can be bought, and what is used up in the hand does something', () => {
  const { r, a, w } = two(); for (const i of UPLINK.items.filter(sold)) {
    expect(PROTOS[i.item], i.item).toBeTruthy(); const o = r.round.roles.get(a.id)!; o.tc = 200; if ((i.ops ?? 0) > 0 || i.jobs || i.depts) continue; const said = r.round.buy(a.me, i.id); expect(said, i.id).toBe(''); const t = [...w.ents.values()].filter((e) => e.p === i.item).at(-1)!; expect(t, i.item).toBeTruthy(); w.remove(t);
  }
  expect(UPLINK.items.filter((i) => !sold(i)).map((i) => i.item).sort()).toEqual(['ClothingBackpackSatchelSmugglerUnanchored', 'CombatBakeryKit', 'SingularityBeacon', 'SingularityBeacon', 'UplinkImplanter', 'UplinkLighterBox']);
});
test('grenades scatter, blind, foam, breathe out and pull', () => {
  const { r, a, b, w } = two(), [x, y] = [a.me.x, a.me.y], pop = (id: string, dx = 0) => goOff(w, w.create(id, x + dx, y), 0);
  pop('GrenadeFlashBang', 1); expect(a.me.body!.slowUntil! > w.tick || b.me.body!.slowUntil! > w.tick).toBe(true);
  pop('GrenadeShrapnel'); expect(w.shots.length).toBeGreaterThan(20); run(r, 8); expect(Object.values(a.me.body!.life.dmg).reduce((n, v) => n + v, 0)).toBeGreaterThan(0);
  pop('ClusterBananaPeel'); expect(has(r, 'TrashBananaPeelExplosive').length).toBeGreaterThan(4);
  pop('CleanerGrenade'); expect(has(r, 'Foam').length).toBeGreaterThan(4); pop('MetalFoamGrenade', 1); expect(has(r, 'MetalFoam').length).toBeGreaterThan(4);
  const k = w.at(Math.floor(x), Math.floor(y)), was = w.gas.pressure(k); pop('AirGrenade'); run(r, 60); expect(w.gas.pressure(k)).not.toBe(was); expect(has(r, 'AirLeak').length).toBe(0);
});
test('a gravity grenade drags people in, and lets go again', () => {
  const { r, a, b, w } = two(); w.moveTo(b.me, a.me.x + 3, a.me.y); goOff(w, w.create('SingularityGrenade', a.me.x, a.me.y), 0); const d = Math.abs(b.me.x - a.me.x); run(r, 20); expect(Math.abs(b.me.x - a.me.x)).toBeLessThan(d); run(r, 220); expect(has(r, 'GravityWell').length).toBe(0);
});
test('the potato cannot be put down, only passed on', () => {
  const { r, a, b } = two(), t = give(r, a, 'HotPotato'); expect(use(r, a)).toBe(true); act(r, a.id, { t: 'drop' }); act(r, a.id, { t: 'throw', x: a.me.x + 3, y: a.me.y }); expect(t.holder).toBe(a.id); a.me.body!.nextUse = 0; expect(act(r, a.id, { t: 'tap', id: b.id })).toBe(true); expect(t.holder).toBe(b.id);
});
test('a wet floor sign waits, and then does not', () => {
  const { r, a, b, w } = two(), t = give(r, a, 'WetFloorSignMineExplosive'); use(r, a); run(r, 40); expect(t.on).toBe(true); expect(t.holder).toBe(0); w.moveTo(b.me, t.x, t.y - 0.2); run(r, 20); expect(w.get(t.id)).toBeTruthy(); w.moveTo(b.me, t.x, t.y - 0.2); run(r, 100); expect(w.get(t.id)).toBeUndefined(); expect(Object.keys(b.me.body!.life.dmg).length).toBeGreaterThan(0);
});
test('the cane has a blade in it', () => {
  const { r, a, w } = two(), t = give(r, a, 'CaneSheathFilled'); use(r, a); const blade = w.get(a.me.body!.hands[a.me.body!.active])!; expect(blade.p).toBe('CaneBlade'); a.me.body!.nextUse = 0; act(r, a.id, { t: 'tap', id: t.id }); expect(w.get(blade.id)).toBeUndefined();
});
test('in a box: gone when still, there when moving, and nothing sent gives it away', () => {
  const { r, a, b, w } = two(), l = w.create('StealthBox', a.me.x, a.me.y); l.locker!.open = true; act(r, a.id, { t: 'tap', id: l.id }); expect(a.me.body!.inside).toBe(l.id); run(r, 5); 
  l.busyUntil = w.tick; expect(vanished(w, l)).toBe(false); run(r, 45); expect(vanished(w, l)).toBe(true); run(r, 4); expect(b.ents.has(l.id)).toBe(false); expect(b.ents.has(a.id)).toBe(false); act(r, a.id, { t: 'resist' }); expect(a.me.body!.inside).toBe(0);
});
test('a projection looks like what it copied until somebody touches it', () => {
  const { r, a, b, w } = two(), c = w.create('Crowbar', a.me.x + 0.5, a.me.y); give(r, a, 'ChameleonProjector'); expect(act(r, a.id, { t: 'tap', id: c.id })).toBe(true); const l = w.get(a.me.body!.inside)!; expect(l.p).toBe('Decoy'); b.raw.length = 0; run(r, 10); expect(b.ents.has(a.id)).toBe(false); expect(b.raw.join('')).not.toMatch(/Decoy|Ada/); b.me.body!.nextUse = 0; w.moveTo(b.me, a.me.x + 1, a.me.y); act(r, b.id, { t: 'tap', id: l.id }); expect(a.me.body!.inside).toBe(0);
});
test('chameleon clothes look like a job, and the word chameleon never leaves the wearer', () => {
  const { r, a, b, w } = two(), t = w.create('ClothingUniformJumpsuitChameleon', a.me.x, a.me.y), old = w.get(a.me.body!.slots.jumpsuit); if (old) w.remove(old); w.put(t, a.me, 'jumpsuit'); a.me.body!.ui = t.id; expect(act(r, a.id, { t: 'set', id: t.id, do: 'dress', v: 0, s: 'Captain' })).toBe(true); b.raw.length = 0; run(r, 5); expect(t.as).toMatch(/Captain/); expect(b.raw.join('')).not.toMatch(/Chameleon/i);
});
test('implants: a pocket nobody finds, another name, a radio, a glow and a last word', () => {
  const { r, a, b, w } = two(); for (const k of ['Storage', 'VoiceMask', 'Radio', 'Light', 'DeathRattle', 'MacroBomb']) { give(r, a, `${k}Implanter`); use(r, a); run(r, 110); }
  expect(act(r, a.id, { t: 'power', s: 'pouch' })).toBe(true); const pouch = w.get(a.me.body!.ui)!; expect(pouch.p).toBe('ImplantPouch'); const it = give(r, a, 'Crowbar'); void it; b.raw.length = 0; b.me.body!.ui = a.id; run(r, 5); expect(b.raw.join('')).not.toMatch(/Implant|_pouch/); expect(JSON.stringify(a.last('inv') ?? {})).not.toMatch(/_pouch/);
  expect(act(r, a.id, { t: 'power', s: 'mask' })).toBe(true); expect(act(r, a.id, { t: 'set', id: a.me.body!.ui, do: 'pose', v: 0, s: 'Nobody Much' })).toBe(true); expect(w.nameOf(a.me)).toBe('Nobody Much'); expect(act(r, a.id, { t: 'power', s: 'glow' })).toBe(true);
  hurtBody(w, a.me, { Blunt: 900 }); run(r, 30); expect(a.me.body!.life.state).toBe(DEAD); expect(w.fuses.size).toBeGreaterThan(0); run(r, 160); expect(w.floorAt(Math.floor(a.me.x), Math.floor(a.me.y))).toBeLessThan(99);
});
test('a guardian fights for its owner, shares its pain and goes home', () => {
  const { r, a, b, w } = two(); give(r, a, 'HoloparasiteInjector'); use(r, a); run(r, 110); const g = hostOf(w, a.me)!; expect(g.body!.inside).toBe(a.id); b.raw.length = 0; run(r, 5); expect(b.ents.has(g.id)).toBe(false);
  expect(act(r, a.id, { t: 'power', s: 'guardian' })).toBe(true); expect(g.body!.inside).toBe(0); hurtBody(w, g, { Blunt: 20 }, { by: b.me }); expect(a.me.body!.life.dmg.Blunt).toBeCloseTo(13); run(r, 80); expect(b.me.body!.life.dmg.Blunt ?? 0).toBeGreaterThan(0); w.moveTo(a.me, a.me.x - 12, a.me.y); run(r, 2); expect(g.body!.inside).toBe(a.id); hurtBody(w, a.me, { Blunt: 900 }); run(r, 5); expect(w.get(g.id)).toBeUndefined();
});
test('somebody answers the radio, and shares the orders of whoever called', () => {
  const { r, a } = two(), t = give(r, a, 'ReinforcementRadioSyndicate'); use(r, a); expect(a.me.body!.ui).toBe(t.id); expect(act(r, a.id, { t: 'set', id: t.id, do: 'ask', v: 0, s: 'medic' })).toBe(true); const o = [...r.round.roles.values()].find((q) => q.k === 'helper')!; expect(o.with).toEqual([a.id]); expect(r.w.get(t.id)).toBeUndefined(); run(r, 60); expect(r.w.get(o.id)!.body!.life.state).toBe(0);
  give(r, a, 'ReinforcementRadioSyndicateSyndiCat'); use(r, a); const cat = [...r.w.beasts].map((i) => r.w.get(i)!).find((e) => e.body!.wits!.boss === a.id)!; expect(cat.body!.implants!.MicroBombImplant).toBe(1);
});
test('strangers get nothing out of the radio', () => { const { r, b } = two(); const t = give(r, b, 'ReinforcementRadioSyndicate'); expect(use(r, b)).toBe(false); expect(r.w.get(t.id)).toBeTruthy(); });
test('dry carp remembers a friend', () => {
  const { r, a, w } = two(), t = give(r, a, 'DehydratedSpaceCarp'); use(r, a); w.toFloor(t, a.me.x, a.me.y); const cup = give(r, a, 'Beaker'); cup.soln = { Water: 30 }; expect(act(r, a.id, { t: 'tap', id: t.id })).toBe(true); const c = [...w.beasts].map((i) => w.get(i)!).find((e) => e.body!.beast === 'carp')!; expect(c.body!.wits!.boss).toBe(a.id); const was = { ...a.me.body!.life.dmg }; run(r, 60); expect(a.me.body!.life.dmg.Slash ?? 0).toBe(was.Slash ?? 0);
});
test('a bomb with a clock: one wire stops it', () => {
  const { r, a, w } = two(), t = w.create('SyndicateBomb', Math.floor(a.me.x) + 0.5, Math.floor(a.me.y) + 1.5); a.me.body!.ui = t.id; expect(act(r, a.id, { t: 'set', id: t.id, do: 'start', v: 0 })).toBe(true); expect(t.fuse).toBeTruthy(); t.loom = { open: true, cut: [], till: {} }; const i = loomOf(w, 'Defusable').findIndex((q) => q.a === 'activate'); give(r, a, 'Wirecutter'); a.me.body!.ui = t.id; expect(act(r, a.id, { t: 'set', id: t.id, do: `cut:${i}`, v: 0 })).toBe(true); expect(t.fuse).toBeUndefined(); expect(t.dud).toBe(true);
});
test('a toolbox that is a turret spares whoever threw it', () => {
  const { r, a, b, w } = two(), t = give(r, a, 'ToolboxElectricalTurretFilled'); w.toFloor(t, a.me.x + 0.5, a.me.y); act(r, a.id, { t: 'combat', on: true }); a.me.body!.nextUse = 0; act(r, a.id, { t: 'hit', id: t.id, x: t.x, y: t.y }); expect(has(r, 'WeaponTurretSyndicateDisposable').length).toBe(1); run(r, 40); expect(b.me.body!.life.dmg.Piercing ?? 0).toBeGreaterThan(0); expect(a.me.body!.life.dmg.Piercing ?? 0).toBe(0);
});
test('livestock walks out once; cubes swell; machines are refilled; fultons fly', () => {
  const { r, a, w } = two(), l = w.create('CrateNPCChicken', a.me.x + 0.5, a.me.y); act(r, a.id, { t: 'tap', id: l.id }); if (!l.locker!.open) { l.locker!.locked = false; act(r, a.id, { t: 'tap', id: l.id }); } const n = [...w.beasts].filter((i) => w.get(i)!.body!.beast === 'chicken').length; expect(n).toBe(4); act(r, a.id, { t: 'tap', id: l.id }); act(r, a.id, { t: 'tap', id: l.id }); expect([...w.beasts].filter((i) => w.get(i)!.body!.beast === 'chicken').length).toBe(4);
  const box = Object.values(PROTOS).find((p) => p.restock)!, m = [...w.ents.values()].find((e) => e.def.vending?.pack && e.stock)!, right = Object.values(PROTOS).find((p) => p.restock?.includes(m.def.vending!.pack!))!; expect(box).toBeTruthy(); for (const k in m.stock) m.stock[k] = 0; const [hx, hy] = [a.me.x, a.me.y]; w.moveTo(a.me, m.x, m.y + 0.9); give(r, a, right.id); act(r, a.id, { t: 'tap', id: m.id }); run(r, 130); expect(Object.values(m.stock!).some((v) => v > 0)).toBe(true); w.moveTo(a.me, hx, hy);
  const home = w.create('FultonBeacon', hx + 4, hy); home.still = true; const crate = w.create('CrateGenericSteel', hx + 1, hy); give(r, a, 'Fulton'); act(r, a.id, { t: 'tap', id: crate.id }); run(r, 200); expect(Math.hypot(crate.x - home.x, crate.y - home.y)).toBeLessThan(1.5);
});
test('a crusher marks, then bites; a kinetic bolt opens rock', () => {
  const { r, a, b, w } = two(); const [x, y] = [a.me.x, a.me.y], [dx, dy] = [[3, 0], [-3, 0], [0, 3], [0, -3]].find(([p, q]) => clearLine(w, x, y, x + p, y + q) && !w.blocked(Math.floor(x + p), Math.floor(y + q)))!; w.moveTo(b.me, x + dx, y + dy); give(r, a, 'WeaponCrusher'); act(r, a.id, { t: 'combat', on: true }); run(r, 20); a.me.body!.nextUse = 0; act(r, a.id, { t: 'hit', id: b.id, x: b.me.x, y: b.me.y }); run(r, 10); expect(b.me.body!.dent! > w.tick).toBe(true); w.moveTo(b.me, a.me.x + 1, a.me.y); a.me.body!.nextUse = 0; act(r, a.id, { t: 'hit', id: b.id, x: b.me.x, y: b.me.y }); expect(b.me.body!.life.dmg.Blunt).toBeGreaterThan(20);
  const k = w.at(Math.floor(a.me.x) + 3, Math.floor(a.me.y)); w.setTile(k, { wall: 'AsteroidRock' }); w.moveTo(b.me, a.me.x, a.me.y - 3); give(r, a, 'WeaponProtoKineticAccelerator'); for (let i = 0; i < 6 && w.wallId(k); i++) { a.me.body!.nextUse = 0; act(r, a.id, { t: 'hit', id: 0, x: a.me.x + 3, y: Math.floor(a.me.y) + 0.5 }); run(r, 60); } expect(w.wallId(k)).toBeFalsy();
});
test('a cyborg takes a module that fits, and no other', () => {
  const { r, a, w } = two(), e = w.spawnBody('Unit 9', 'Borg', a.me.body!.look, a.me.x + 1, a.me.y); e.body!.fresh = false; e.body!.chassis = 'engineer'; const t = give(r, a, 'BorgModuleAdvancedTopical'); act(r, a.id, { t: 'tap', id: e.id }); run(r, 80); expect(w.get(t.id)).toBeTruthy(); give(r, a, 'BorgModuleAdvancedTool'); act(r, a.id, { t: 'tap', id: e.id }); run(r, 80); expect(e.body!.extra).toEqual(['BorgModuleAdvancedTool']); expect(w.get(e.body!.slots.back)!.items!.some((i) => w.get(i)!.p === 'PowerDrill')).toBe(true);
});
test('a jetpack carries somebody through open space until it is empty', () => {
  const { r, a, w } = two(), b = a.me.body!, old = w.get(b.slots.back); if (old) w.remove(old); w.put(w.create('JetpackBlackFilled', 0, 0), a.me, 'back'); const e = w.map; void e; let k = -1; for (let i = 0; i < w.w * w.h && k < 0; i++) { const x = i % w.w, y = Math.floor(i / w.w); if (x > 3 && y > 3 && w.adrift(x + 0.5, y + 0.5) && !w.wallAt(x, y)) k = i; } w.moveTo(a.me, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); run(r, 25); expect(b.jet).toBeTruthy(); const air = w.get(b.slots.back)!.air!; air.m.fill(0); run(r, 25); expect(b.jet).toBe(0);
});
test('a grenade penguin finds somebody', () => { const { r, a, b, w } = two(), s = clearing(r); void s; const p = spawnBeast(w, 'penguinGrenade', b.me.x + 2, b.me.y, { boss: a.id }); p.body!.wits!.pal = true; p.body!.wits!.order = 'loose'; w.moveTo(a.me, a.me.x - 3, a.me.y); run(r, 100); expect(w.get(p.id)).toBeUndefined(); expect(Object.keys(b.me.body!.life.dmg).length).toBeGreaterThan(0); });
test('every creature and every bought thing has a picture', () => {
  const atlas = JSON.parse(readFileSync(new URL('../content/atlas/atlas.json', import.meta.url), 'utf8')).states, look = (k: string) => k in atlas;
  for (const [k, v] of Object.entries(KINDS)) for (const [key] of [...v.pics, ...v.deadPics, ...(v.moving ? [[v.moving, 0] as [string, number]] : [])]) expect(look(key), `${k} ${key}`).toBe(true);
});
test('a rat servant does not join in just because its king bit somebody', () => {
  const { r, a, b, w } = two(), king = spawnBeast(w, 'ratKing', a.me.x, a.me.y), rat = spawnBeast(w, 'rat', a.me.x, a.me.y, { boss: king.id }); rat.body!.wits!.order = 'follow'; king.body!.wits!.calm = 1e9; king.body!.hitAt = -999; king.body!.foe = b.id; for (let i = 0; i < 40; i++) { king.body!.foeAt = w.tick; r.tick(); } expect(rat.body!.wits!.prey).toBeFalsy();
});

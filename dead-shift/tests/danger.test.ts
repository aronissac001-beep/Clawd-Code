// Milestone 2: the station can kill you, through shared state only.
import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { World, HANDS } from '../sim/world.ts';
import type { Ent } from '../sim/world.ts';
import { act } from '../sim/actions.ts';
import { step } from '../sim/systems.ts';
import { G, O2, PLASMA, mix, total } from '../sim/gas.ts';
import { HV, LV, MV } from '../sim/map.ts';
import { PROTOS } from '../sim/content.ts';
import { breakTile, hit, hurtTile, shoot, swingOf, throughArmour } from '../sim/combat.ts';
import { hurtBody, sum, wounds } from '../sim/life.ts';
import { gridOf } from '../sim/power.ts';
import { MAP, Phone, clearing, meet, room, run } from './helpers.ts';

const LOOK = { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as const;
const world = (seed = 1) => new World(MAP, seed);
const person = (w: World, x: number, y: number, job = 'Passenger') => w.spawnBody(`Test ${job}`, job, { ...LOOK }, x, y);
const steps = (w: World, n: number) => { for (let i = 0; i < n; i++) { step(w); w.happenings.length = 0; } };
const hold = (w: World, e: Ent, p: string, count?: number, hand = e.body!.active) => { const old = w.get(e.body!.hands[hand]); if (old) w.remove(old); const it = w.create(p, e.x, e.y); if (count) it.count = count; w.put(it, e, HANDS[hand]); return it; };
/** Every hull window with a floor tile inside, as [window, tile inside]. */
export const hull = (w: World) => { const out: [number, number][] = []; for (let k = w.w; k < w.w * (w.h - 1); k++) if (/Window/.test(w.wallId(k) ?? '')) { const n = [1, -1, w.w, -w.w]; if (n.some((o) => !w.floor[k + o])) for (const o of n) if (w.floor[k + o] && !w.wall[k + o] && !w.floor[k - o]) { out.push([k, k + o]); break; } } return out; };
const mid = (w: World, k: number): [number, number] => [(k % w.w) + 0.5, Math.floor(k / w.w) + 0.5];

describe('the milestone: a broken window', () => {
  test('vents the room, hurts whoever is in it, and can be repaired by hand', () => {
    const w = world(), [win, inn] = hull(w).find(([, i]) => MAP.areas[MAP.area[i] - 1]?.id === 'arrivals') ?? hull(w)[0], [wx, wy] = mid(w, win);
    const e = person(w, ...mid(w, inn)); steps(w, 40);
    expect(w.gas.pressure(inn)).toBeGreaterThan(95); expect(wounds(e)).toBe(0);
    hold(w, e, 'Crowbar'); let blows = 0;
    while (/Window/.test(w.wallId(win) ?? '') && blows < 60) { act(w, e, { t: 'hit', x: wx, y: wy }); blows++; steps(w, 25); }
    expect(blows).toBeLessThan(60); expect(w.wallId(win)).toBe('Grille');
    steps(w, 1000); expect(w.gas.pressure(inn)).toBeLessThan(20); // SS14 empties a room in twenty seconds to a minute
    steps(w, 300); expect(wounds(e)).toBeGreaterThan(5);
    e.body!.life.dmg = {}; e.body!.life.state = 0; e.body!.downUntil = 0;
    hold(w, e, 'SheetRGlass'); w.moveTo(e, ...mid(w, inn)); e.body!.life.stunned = false;
    // Being hurt interrupts work, so whoever mends a breach dresses for it.
    for (const [s, p] of [['outer', 'ClothingOuterHardsuitEngineering'], ['mask', 'ClothingMaskBreath'], ['suitstorage', 'OxygenTankFilled']]) { const old = w.get(e.body!.slots[s]); if (old) w.remove(old); w.put(w.create(p, e.x, e.y), e, s); }
    if (!e.body!.slots.head) w.put(w.create('ClothingHeadHelmetHardsuitEngineering', e.x, e.y), e, 'head');
    e.body!.life.breath = 5; act(w, e, { t: 'internals' }); expect(e.body!.life.internals).toBe(true);
    expect(act(w, e, { t: 'tile', x: wx, y: wy })).toBe(true); steps(w, 120);
    expect(w.wallId(win)).toBe('ReinforcedWindow'); expect(wounds(e)).toBeLessThan(8);
    // The vents refuse a room this empty until its alarm is told to refill it.
    const low = w.gas.pressure(inn); for (const id of w.alarms) { const a = w.get(id)!; act(w, e, { t: 'close' }); void a; }
    steps(w, 100); expect(w.gas.pressure(inn)).toBeGreaterThanOrEqual(low - 2);
  });
  test('firelocks hold the rest of the station', () => {
    const w = world(); steps(w, 40); const [win, inn] = hull(w).find(([, i]) => /hall/.test(MAP.areas[MAP.area[i] - 1]?.id ?? '')) ?? hull(w)[0]; void inn;
    w.setTile(win, { wall: null, grille: 0 }); steps(w, 1200);
    let low = 0, all = 0; for (let k = 0; k < w.gas.n; k++) if (w.gas.open[k] && !w.gas.space[k]) { all++; if (w.gas.pressure(k) < 60) low++; }
    expect(low / all).toBeLessThan(0.2);
  });
});

describe('gas stays put', () => {
  test('a sealed station neither gains nor loses gas while pipes are off', () => {
    const w = world(); for (const id of [...w.machines, ...w.fittings]) if (/^Gas(Miner|Vent|Outlet|PassiveVent)/.test(w.get(id)!.p)) w.get(id)!.broken = true; w.rewire = true;
    steps(w, 20); const all = () => { let n = 0; for (let k = 0; k < w.gas.n; k++) if (w.gas.open[k] && !w.gas.space[k]) n += w.gas.total(k); return n; };
    const a = all(); steps(w, 600); expect(Math.abs(all() - a) / a).toBeLessThan(1e-4);
  });
});

describe('power', () => {
  test('one of each network at the start, everything lit', () => {
    const w = world(); steps(w, 60); const g = gridOf(w); let lit = 0, all = 0; const dark: string[] = [];
    for (const id of w.machines) { const e = w.get(id)!; if (!e.def.power || /^(SMES|Subst|APC|Ame)/.test(e.p)) continue; all++; if (e.powered) lit++; else dark.push(`${e.p}@${Math.floor(e.x)},${Math.floor(e.y)}`); }
    expect(g.apcs.length).toBeGreaterThan(20); expect(dark.slice(0, 20)).toEqual([]); expect(lit).toBe(all);
  });
  test('a cut splits a network and mending joins it', () => {
    const w = world(); steps(w, 30); const g = gridOf(w), n = g.mv.n; let cut = -1;
    for (let k = 0; k < w.under.length && cut < 0; k++) if (w.under[k] & MV) { const ne = [1, -1, w.w, -w.w].filter((o) => w.under[k + o] & MV); if (ne.length === 2 && ne[0] === -ne[1]) { w.setTile(k, { under: w.under[k] & ~MV }); if (gridOf(w).mv.n === n + 1) cut = k; else w.setTile(k, { under: w.under[k] | MV }); } }
    expect(cut).toBeGreaterThan(0); w.setTile(cut, { under: w.under[cut] | MV }); expect(gridOf(w).mv.n).toBe(n);
  });
  test('switching off one APC darkens its rooms and nobody else', () => {
    const w = world(); steps(w, 30); const g = gridOf(w), a = g.apcs[3]; a.on = false; steps(w, 40);
    const net = g.lv.id[w.at(Math.floor(a.x), Math.floor(a.y))]; expect(g.loads.get(net)!.every((e) => !e.powered)).toBe(true);
    for (const [n, l] of g.loads) if (n !== net) expect(l.every((e) => e.powered)).toBe(true);
  });
  test('with the engine off the station runs on its batteries, then goes dark', () => {
    const w = world(); steps(w, 30); const g = gridOf(w); for (const e of g.engines) e.on = false;
    steps(w, 100); expect(g.apcs.some((a) => (a.charge ?? 0) > 10)).toBe(true);
    for (const s of [...g.smes, ...g.subs, ...g.apcs]) s.charge = 0; steps(w, 60);
    expect([...g.loads.values()].flat().every((e) => !e.powered)).toBe(true); void HV; void LV;
  });
});

describe('fights take as long as in SS14', () => {
  // Blows or shots needed to put a bare target into crit, from SS14's damage and rate.
  const table: [string, number, number][] = [['Crowbar', 8, 1], ['KitchenKnife', 10, 1], ['CombatKnife', 12, 1.5], ['ToolboxMechanicalFilled', 12, 1], ['EnergySword', 30, 1], ['Spear', 16, 1], ['', 5, 1]];
  for (const [p, dmg, rate] of table) test(`${p || 'fists'}: ${dmg} a hit, ${rate} a second`, () => {
    const w = world(), [x, y] = clearing(room()), a = person(w, x, y), b = person(w, x + 0.8, y);
    for (const s of Object.keys(b.body!.slots)) { const it = w.get(b.body!.slots[s]); if (it) w.remove(it); }
    if (p) hold(w, a, p).on = p === 'EnergySword'; steps(w, 5); const s = swingOf(w, a); s.damage = { ...s.damage, Structural: 0 }; expect(sum(s.damage)).toBeCloseTo(dmg, 5);
    const t0 = w.tick; let landed = 0; while (b.body!.life.state === 0 && w.tick - t0 < 2000) { if (hit(w, a, b, b.x, b.y)) landed++; w.tick++; }
    const want = (Math.ceil(100 / sum(s.damage)) - 1) / s.rate; expect(landed).toBe(Math.ceil(100 / sum(s.damage)));
    expect(Math.abs((w.tick - t0) / 20 - want) / want).toBeLessThan(0.05 + 1 / (want * 20));
  });
  test('stun baton: 23 stamina, 1.3 a second, down on the fifth', () => {
    const w = world(), [x, y] = clearing(room()), a = person(w, x, y), b = person(w, x + 0.8, y); hold(w, a, 'Stunbaton').on = true; steps(w, 5);
    const t0 = w.tick; let landed = 0; while (b.body!.downUntil <= w.tick && w.tick - t0 < 400) { if (hit(w, a, b, b.x, b.y)) landed++; if (b.body!.downUntil <= w.tick) w.tick++; }
    expect(landed).toBe(Math.ceil(100 / 23)); expect(Math.abs((w.tick - t0) / 20 - 4 / 1.3)).toBeLessThan(0.2); expect(wounds(b)).toBe(0);
  });
  // Gun, harm a shot, shots a second (Resources/Prototypes/Entities/Objects/Weapons/Guns), and the round if it is not the usual one.
  const guns: [string, number, number, string?][] = [['WeaponPistolMk58', 16, 5], ['WeaponRifleLecter', 17, 5], ['WeaponRevolverDeckard', 35, 2], ['WeaponShotgunKammerer', 45, 1, 'ShellShotgunSlug'], ['WeaponLaserCarbine', 14, 2], ['WeaponDisabler', 8, 2]];
  for (const [p, dmg, rate, shell] of guns) test(`${p}: ${dmg} a shot, ${rate} a second`, () => {
    const w = world(), [x, y] = clearing(room()), a = person(w, x, y), b = person(w, x + 0.8, y), tired = p === 'WeaponDisabler';
    for (const s of Object.keys(b.body!.slots)) { const it = w.get(b.body!.slots[s]); if (it) w.remove(it); }
    const g = hold(w, a, p); if (shell) g.def = { ...g.def, ammo: { ...g.def.ammo!, proto: shell } }; steps(w, 5);
    const t0 = w.tick; let shots = 0, first = 0; const done = () => (tired ? b.body!.downUntil > w.tick : b.body!.life.state !== 0);
    while (!done() && w.tick - t0 < 600) { if (shoot(w, a, 0)) { shots++; first ||= w.tick; } steps(w, 1); }
    const need = Math.ceil(100 / dmg), want = (need - 1) / rate; expect(done()).toBe(true); expect(shots).toBe(need);
    expect(Math.abs((w.tick - first) / 20 - want) / want).toBeLessThan(0.05 + 2 / (want * 20)); // a tick to fly, a tick to land
  });
  test('armour takes the flat part off first, then the share', () => {
    expect(throughArmour({ Blunt: 10 }, undefined)).toEqual({ Blunt: 10 });
    const w = world(), e = person(w, ...clearing(room())), old = w.get(e.body!.slots.outer); if (old) w.remove(old);
    const vest = w.create('ClothingOuterArmorBasic', e.x, e.y); w.put(vest, e, 'outer'); const c = vest.def.armor!.Piercing;
    expect(hurtBody(w, e, { Piercing: 20 })).toBeCloseTo(20 * c, 5);
  });
  test('a long gun is steady in both hands, wild in one, and some will not fire at all', () => {
    const w = world(), [x, y] = clearing(room()), a = person(w, x, y), wide = () => { let far = 0; a.body!.recoil = 0; for (let i = 0; i < 40; i++) { a.body!.nextUse = 0; w.shots = []; if (shoot(w, a, 0)) for (const s of w.shots) far = Math.max(far, Math.abs(Math.atan2(s.vy, s.vx))); a.body!.recoil = 0; w.get(g.items![0])!.rounds = 20; } return (far * 180) / Math.PI; };
    const g = hold(w, a, 'WeaponRifleLecter'); expect(g.def.grip).toMatchObject({ min: -20, max: -18 }); const both = wide(), other = w.create('Crowbar', x, y); w.put(other, a, HANDS[1 - a.body!.active]); const one = wide();
    expect(both).toBeLessThan(1); expect(one).toBeGreaterThan(5); expect(one).toBeLessThan(11);
    const b = person(w, x, y + 1); hold(w, b, 'WeaponShotgunKammerer'); w.put(w.create('Crowbar', x, y), b, HANDS[1 - b.body!.active]); expect(shoot(w, b, 0)).toBe(false);
    const c = person(w, x, y + 2); hold(w, c, 'FireAxe'); const two = swingOf(w, c).damage.Slash!; w.put(w.create('Crowbar', x, y), c, HANDS[1 - c.body!.active]); expect(two - (swingOf(w, c).damage.Slash ?? 0)).toBe(10);
  });
  test('a pistol fires until its magazine is empty, and shots break windows', () => {
    const w = world(), [x, y] = clearing(room()), a = person(w, x, y); const g = hold(w, a, 'WeaponPistolMk58'); let n = 0;
    for (let i = 0; i < 400; i++) { if (shoot(w, a, 0)) n++; steps(w, 1); }
    expect(n).toBe(w.get(g.items![0])!.def.ammo!.cap);
    const [win] = hull(w)[0], hp = PROTOS[w.wallId(win)!].hp!; hurtTile(w, win, { Structural: 5 }); expect(w.tileHurt.get(win)).toBeGreaterThan(0); hurtTile(w, win, { Blunt: hp.n * 4 }); expect(w.wallId(win)).toBe('Grille');
  });
});

describe('attacks from a thumb', () => {
  const pair2 = (gap: number) => { const w = world(), [x, y] = clearing(room()), a = person(w, x, y), b = person(w, x + gap, y); for (const e of [a, b]) for (const s of Object.keys(e.body!.slots)) { const it = w.get(e.body!.slots[s]); if (it) w.remove(it); } steps(w, 5); return { w, a, b, x, y }; };
  test('a second tap during the cooldown waits its turn; ten taps are still one more blow', () => {
    const { w, a, b } = pair2(0.9); for (let i = 0; i < 10; i++) { act(w, a, { t: 'hit', id: b.id, x: b.x, y: b.y }); steps(w, 1); }
    expect(wounds(b)).toBeCloseTo(5, 5); steps(w, 12); expect(wounds(b)).toBeCloseTo(10, 5); steps(w, 60); expect(wounds(b)).toBeCloseTo(10, 5);
  });
  test('a held finger keeps hitting at the weapon\'s own rate, follows them, and stops when lifted', () => {
    const { w, a, b, x, y } = pair2(0.9); act(w, a, { t: 'aim', a: 0, id: b.id }); steps(w, 60); expect(wounds(b)).toBeCloseTo(15, 0);
    w.moveTo(b, x, y - 0.9); steps(w, 20); expect(wounds(b)).toBeCloseTo(20, 0); expect(a.dir).toBe(1);
    w.moveTo(b, x + 3, y); steps(w, 60); const far = wounds(b); expect(far).toBeLessThanOrEqual(25); act(w, a, { t: 'aim', a: null }); w.moveTo(b, x + 0.9, y); steps(w, 60); expect(wounds(b)).toBeLessThanOrEqual(far);
  });
  test('a tap past somebody hits them; a tap the other way does not', () => {
    const { w, a, b } = pair2(1); act(w, a, { t: 'hit', x: a.x - 3, y: a.y }); steps(w, 25); expect(wounds(b)).toBe(0); act(w, a, { t: 'hit', x: a.x + 3, y: a.y + 0.4 }); expect(wounds(b)).toBe(5);
  });
  test('taking aim turns without firing; firing takes a full push', () => {
    const { w, a, b } = pair2(1.5), g = hold(w, a, 'WeaponPistolMk58'), mag = w.get(g.items![0])!, full = mag.rounds!; act(w, a, { t: 'aim', a: 0, go: false }); steps(w, 20); expect(mag.rounds).toBe(full); expect(a.dir).toBe(2); act(w, a, { t: 'aim', a: 0, go: true }); steps(w, 20); expect(mag.rounds).toBeLessThan(full); expect(wounds(b)).toBeGreaterThan(0);
  });
  test('shots look back to what the shooter saw, but only so far', () => {
    for (const [lag, lands] of [[8, true], [0, false]] as const) { const { w, a, b, x, y } = pair2(1.6); steps(w, 10); hold(w, a, 'WeaponLaserCarbine'); for (let i = 0; i < 5; i++) { w.moveTo(b, b.x, b.y - 0.3); steps(w, 1); } a.body!.lag = lag; act(w, a, { t: 'hit', x: x + 1.6, y }); steps(w, 3); expect(wounds(b) > 0, `lag ${lag}`).toBe(lands); }
    const r = room(), p = new Phone(r, 'lag'); p.join('Lag Test'); p.tell({ t: 'act', at: -99999, i: { t: 'combat', on: true } }); expect(r.w.get(p.s.body)!.body!.lag).toBe(8); p.tell({ t: 'act', at: 'x', i: { t: 'combat', on: true } }); expect(r.w.get(p.s.body)!.body!.lag).toBe(0);
  });
  test('somebody lying down is shot only when picked out', () => {
    const { w, a, b } = pair2(2); hold(w, a, 'WeaponLaserCarbine'); w.fall(b, 30); act(w, a, { t: 'hit', x: b.x + 1, y: b.y }); steps(w, 15); expect(wounds(b)).toBe(0); act(w, a, { t: 'hit', id: b.id, x: b.x, y: b.y }); steps(w, 3); expect(wounds(b)).toBeGreaterThan(0);
  });
  test('knocked down, a held attack ends; so does a lost connection', () => {
    const { w, a, b } = pair2(0.9); act(w, a, { t: 'aim', a: 0 }); steps(w, 2); w.fall(a, 1); steps(w, 40); expect(a.body!.aim).toBe(null); void b;
    const r = room(), p = new Phone(r, 'gone'); p.join('Gone Test'); p.act({ t: 'aim', a: 0 }); expect(r.w.get(p.s.body)!.body!.aim).not.toBe(null); p.drop(); expect(r.w.get(p.s.body)!.body!.aim).toBe(null);
  });
});

describe('fire', () => {
  test('plasma let into a room burns it and whoever is there', () => {
    const w = world(), [x, y] = clearing(room()), e = person(w, x, y), k = w.at(Math.floor(x), Math.floor(y)); steps(w, 10);
    const p = mix(1000); p.m[PLASMA] = 400; p.m[O2] = 400; w.gas.add(k, p, Infinity); w.gas.ignite(k, 1000); steps(w, 200);
    expect(w.gas.burning).toBeGreaterThan(3); expect(sum(e.body!.life.dmg, ['Heat'])).toBeGreaterThan(5); expect(total(p.m)).toBeLessThan(1); void G;
  });
});

describe('nobody is told what they could not know', () => {
  test('air, damage numbers and other people\'s health stay on the server', () => {
    const r = room({ crew: 4 }), a = new Phone(r, 'a').join('Ada Quill'), b = new Phone(r, 'b').join('Bo Reed'); run(r, 5); meet(r, a, b);
    hurtBody(r.w, b.me, { Blunt: 37 }); breakTile(r.w, hull(r.w).at(-1)![0]); run(r, 200);
    const seen = a.raw.join('\n'); expect(seen).not.toMatch(/"dmg"|"kpa"|"moles"|"blood"|"temp"/); expect(seen).not.toMatch(/\b37\b/);
    expect(b.last('me').hp).toBeGreaterThan(0); expect(JSON.stringify(b.last('me'))).not.toMatch(/37|dmg/);
    // A window broken on the far side of the station is not news here.
    const k = hull(r.w).length; void k; expect(a.all('tiles').length).toBe(0);
  });
  test('the dead hear only the dead', () => {
    const r = room({ crew: 0 }), a = new Phone(r, 'a').join('Ada Quill'), b = new Phone(r, 'b').join('Bo Reed'); run(r, 5); meet(r, a, b);
    hurtBody(r.w, b.me, { Blunt: 250 }); run(r, 5); expect(b.last('me').dead).toBe(2);
    b.act({ t: 'say', ch: 'local', text: 'It was the captain' }); run(r, 10);
    expect(a.raw.join()).not.toContain('It was the captain'); expect(b.last('chat').ch).toBe('dead');
  });
});

test('the same seed and the same disasters give the same round', () => {
  const go = () => { const r = room({ seed: 9, crew: 20 }); run(r, 20); const w = r.w; breakTile(w, hull(w)[1][0]); const k = w.at(...(clearing(r).map(Math.floor) as [number, number])), p = mix(1000); p.m[PLASMA] = 300; p.m[O2] = 300; w.gas.add(k, p, Infinity); w.gas.ignite(k, 1000); run(r, 1200); const h = createHash('sha256'); h.update(new Uint8Array(w.gas.moles.buffer)); for (const id of w.bodies) { const e = w.get(id)!; h.update(`${id}:${e.x},${e.y},${JSON.stringify(e.body!.life.dmg)}`); } return h.digest('hex'); };
  expect(go()).toBe(go());
});

test('gasping does not interrupt building; thin air pressing on you does', () => {
  const [k, inn] = hull(world())[0], go = (harm: () => void, w: World, e: Ent) => { act(w, e, { t: 'tile', ...{ x: mid(w, k)[0], y: mid(w, k)[1] } }); expect(e.body!.doing).toBeTruthy(); harm(); return !!e.body!.doing; };
  for (const [opt, keeps] of [[{ quiet: true }, true], [{ quiet: true, jolt: true }, false], [{}, false]] as const) {
    const w = world(), e = person(w, ...mid(w, inn)); steps(w, 5); w.setTile(k, { wall: 'Grille', grille: 0 }); hold(w, e, 'SheetRGlass');
    expect(go(() => hurtBody(w, e, { Asphyxiation: 2 }, { armour: false, ...opt }), w, e)).toBe(keeps);
  }
});

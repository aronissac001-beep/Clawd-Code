// Making things by hand, taking furniture apart, welding lockers shut, and standing behind a shield.
import { expect, test } from 'vitest';
import { act as perform } from '../sim/actions.ts';
import { craftable, makings, secondsFor } from '../sim/crafts.ts';
import { CRAFTS, MATERIALS, PROTOS } from '../sim/content.ts';
import { hurtBody, wounds } from '../sim/life.ts';
import { speedFactor } from '../sim/systems.ts';
import type { Ent } from '../sim/world.ts';
import { Phone, clearing, room, run } from './helpers.ts';

const TAGGED = (t: string, not = '') => t === 'Pipe' ? 'PipeLength' : Object.values(PROTOS).find((p) => p.item && p.id !== not && p.tags?.includes(t) && !/Filled|Hidden/.test(p.id))!.id;
function open() {
  const r = room({ seed: 6, crew: 0 }), a = new Phone(r, 'abcdefghijkl').join('Ada Quill', 'Passenger'); run(r, 5); const w = r.w, me = a.me, b = me.body!; b.seat = 0; const [x, y] = clearing(r); w.moveTo(me, x, y); run(r, 2);
  const act = (i: any, sec = 9) => { b.nextUse = 0; const did = perform(w, me, i); run(r, Math.ceil(sec * 20)); return did; }, clear = () => { for (const h of b.hands) { const e = w.get(h); if (e) w.remove(e); } for (const e of [...w.near(me.x, me.y, 4)]) if (!e.body && !e.holder) w.remove(e); }, put = (id: string, n = 1) => { const e = w.create(id, me.x + 0.3, me.y); if (e.def.stack) e.count = n; return e; };
  const hold = (id: string, n = 1): Ent => { const h = b.active, old = w.get(b.hands[h]); if (old) w.remove(old); const e = w.create(id, me.x, me.y); if (e.def.stack) e.count = n; w.put(e, me, `hand${h}`); return e; }, of = (p: string) => [...w.ents.values()].filter((e) => e.p === p);
  const stock = (id: string) => { const c = CRAFTS.find((q) => q.id === id)!, need = new Map<string, number>(); for (const s of c.steps) if (s.mat) need.set(s.mat, (need.get(s.mat) ?? 0) + s.n!); for (const [m, n] of need) for (let k = n; k > 0; k -= MATERIALS[m].max) put(MATERIALS[m].spawn!, Math.min(k, MATERIALS[m].max)); for (const s of c.steps) if (s.tag) put(TAGGED(s.tag, c.made)); for (const s of c.steps) if (s.tool) { const t = put({ Slicing: 'KitchenKnife', Screwing: 'Screwdriver', Anchoring: 'Wrench', Welding: 'Welder' }[s.tool]!); t.on = s.tool === 'Welding'; } return c; };
  return { r, w, me, b, act, clear, put, hold, of, stock };
}

test('every recipe can be made from exactly what it says, and uses all of it', () => {
  const o = open(), { w, me, act, clear, of, stock } = o; const bad: string[] = [];
  for (const c of CRAFTS) { clear(); stock(c.id); const before = new Set(w.ents.keys()); if (!craftable(w, me).includes(c.id)) { bad.push(`${c.id}: not offered`); continue; } const wall = /light.*Empty|NoticeBoard/i.test(c.made); let x = me.x + 1, y = me.y; if (wall) { w.setTile(w.at(Math.floor(x), Math.floor(y)), { wall: 'WallSolid' }); } if (!act({ t: 'build', id: c.id, x, y }, secondsFor(c) + 1)) { bad.push(`${c.id}: refused`); }
    const got = of(c.made).filter((e) => !before.has(e.id)); if (got.length !== 1) bad.push(`${c.id}: made ${got.length}`); else if (c.count && got[0].count !== c.count) bad.push(`${c.id}: count`); const left = makings(w, me).filter((e) => e !== got[0] && !e.def.tool?.length && !e.fixed && !e.holder); if (left.length) bad.push(`${c.id}: left ${left.map((e) => e.p)}`); for (const e of got) w.remove(e); if (wall) w.setTile(w.at(Math.floor(x), Math.floor(y)), { wall: null }); }
  expect(bad).toEqual([]);
}, 120000);
test('what is missing is said, nothing is taken, and nothing out of reach counts', () => {
  const { w, me, act, clear, put, of } = open(); clear(); const s = put('SheetSteel1', 3); expect(act({ t: 'build', id: 'ClosetSteel', x: me.x + 1, y: me.y })).toBe(false); expect(s.count).toBe(3); expect(of('ClosetSteelBase').length).toBe(0); const far = w.create('SheetSteel1', me.x + 3, me.y); far.count = 30; expect(craftable(w, me)).not.toContain('ClosetSteel'); expect(craftable(w, me)).toContain('Chair');
});
test('a chair stands where it was put, holds somebody, and comes apart into what it was made of', () => {
  const { w, me, b, act, clear, put, hold, of } = open(); clear(); put('SheetSteel1', 1); const n = of('Chair').length, x = Math.floor(me.x) + 1.5, y = Math.floor(me.y) + 0.5; expect(act({ t: 'build', id: 'Chair', x, y }, 2)).toBe(true); expect(of('Chair').length).toBe(n + 1); const c = of('Chair').find((e) => e.x === x && e.y === y)!; act({ t: 'tap', id: c.id }, 1); expect(b.seat).toBe(c.id);
  hold('Screwdriver'); act({ t: 'verb', id: c.id, v: 'work' }, 3); expect(w.get(c.id)).toBeUndefined(); expect(b.seat).toBe(0); expect(of('SheetSteel1').some((e) => Math.hypot(e.x - x, e.y - y) < 1)).toBe(true);
});
test('a closet can be built, filled, welded shut and cut open; it never comes apart while it is shut fast', () => {
  const { w, me, act, clear, put, hold, of } = open(); clear(); put('SheetSteel1', 4); const x = Math.floor(me.x) + 1.5, y = Math.floor(me.y) + 0.5, had = new Set(of('ClosetSteelBase').map((e) => e.id)); act({ t: 'build', id: 'ClosetSteel', x, y }); const c = of('ClosetSteelBase').find((e) => !had.has(e.id))!; expect(c.locker).toBeTruthy(); const q = w.create('Crowbar', x, y); w.put(q, c, 'store');
  const t = hold('Welder'); t.on = true; act({ t: 'tap', id: c.id }, 2); expect(c.welded).toBe(true); w.remove(t); expect(act({ t: 'tap', id: c.id }, 1)).toBe(false); expect(c.locker!.open).toBe(false); hold('Screwdriver'); act({ t: 'tap', id: c.id }, 7); expect(w.get(c.id)).toBeTruthy();
  hold('Welder').on = true; act({ t: 'tap', id: c.id }, 2); expect(c.welded).toBe(false); hold('Screwdriver'); act({ t: 'tap', id: c.id }, 7); expect(w.get(c.id)).toBeUndefined(); expect(w.get(q.id)?.holder).toBe(0);
});
test('somebody welded into a closet takes two minutes to get out', () => {
  const { r, w, me, b, act, clear, hold } = open(); clear(); const c = w.create('ClosetSteelBase', me.x, me.y); b.inside = c.id; c.welded = true; void hold; act({ t: 'resist' }, 60); expect(b.inside).toBe(c.id); run(r, 65 * 20); expect(b.inside).toBe(0); expect(c.welded).toBe(false);
}, 60000);
test('a home-made shotgun fires a home-made shell', () => {
  const { w, me, b, act, clear, hold, r } = open(); clear(); const g = hold('WeaponShotgunImprovised'); b.active = 1; const s = hold('ShellShotgunImprovised'); act({ t: 'tap', id: g.id }, 1); expect(w.get(s.id)?.holder ?? 0).not.toBe(me.id); b.active = 0; const t = w.spawnBody('Bo Marsh', 'Passenger', { ...b.look }, me.x + 2, me.y); b.combat = true; act({ t: 'hit', id: t.id, x: t.x, y: t.y }, 2); run(r, 20); expect(wounds(t)).toBeGreaterThan(5);
});
test('new floors go down in their own kind and come up the same', () => {
  const { w, me, act, clear, hold, of } = open(); clear(); const x = Math.floor(me.x) + 1.5, y = Math.floor(me.y) + 0.5, k = w.at(Math.floor(x), Math.floor(y)); w.setTile(k, { floor: 'Plating' }); hold('FloorTileItemWood', 4); act({ t: 'tile', x, y }, 1); expect(w.floorId(k)).toBe('FloorWood'); hold('Crowbar'); const n = of('FloorTileItemWood').length; act({ t: 'tile', x, y }, 2); expect(w.floorId(k)).toBe('Plating'); expect(of('FloorTileItemWood').length).toBe(n + 1);
});
test('a shield takes half of a blow, a raised one all it can, and both wear out', () => {
  const { w, me, b, act, clear, hold } = open(); clear(); const l = b.life, took = (d: any) => { l.dmg = {}; hurtBody(w, me, d, { armour: true, part: 'chest' }); return wounds(me); }; const bare = took({ Blunt: 20 }); const s = hold('RiotShield'); expect(speedFactor(w, me)).toBeLessThan(1); expect(took({ Blunt: 20 })).toBeCloseTo(bare / 2, 1); expect(s.hurt).toBe(10);
  act({ t: 'brace' }, 0.1); expect(speedFactor(w, me)).toBe(0); expect(took({ Blunt: 20 })).toBeCloseTo((bare * 8) / 20, 1); expect(took({ Poison: 8 })).toBe(8); act({ t: 'brace' }, 0.1); expect(speedFactor(w, me)).toBeGreaterThan(0); for (let i = 0; i < 20 && w.get(s.id); i++) took({ Slash: 30 }); expect(w.get(s.id)).toBeUndefined(); l.dmg = {};
  const e = hold('EnergyShield'); e.on = false; expect(took({ Heat: 20 })).toBeCloseTo(took({ Heat: 20 }), 3); expect(e.hurt ?? 0).toBe(0); e.on = true; took({ Heat: 20 }); expect(e.hurt).toBe(10);
});
test('a gun fires what was put in it, last in first out, then what it came with; boxes fill guns and magazines', () => {
  const { w, me, b, act, clear, hold, r } = open(); clear(); const g = hold('WeaponShotgunKammerer'); g.rounds = 2; b.active = 1; hold('ShellShotgunBeanbag'); act({ t: 'tap', id: g.id }, 1); expect(g.rounds).toBe(3); expect(g.shells).toEqual(['ShellShotgunBeanbag']); expect(b.hands[1]).toBe(0);
  const box = hold('BoxShotgunSlug'); act({ t: 'tap', id: g.id }, 1.2); expect(g.rounds).toBe(5); run(r, 60); expect(g.rounds).toBe(7); expect(box.rounds).toBe(12); expect(act({ t: 'tap', id: g.id }, 1)).toBe(false); w.remove(box); b.active = 0; b.combat = true;
  const t = w.spawnBody('Bo Marsh', 'Passenger', { ...b.look }, me.x + 2, me.y), l = t.body!.life; for (let i = 0; i < 4; i++) act({ t: 'hit', id: t.id, x: t.x, y: t.y }, 1); expect(g.shells).toEqual(['ShellShotgunBeanbag']); void l; w.remove(t); const u = w.spawnBody('Cy Vane', 'Passenger', { ...b.look }, me.x + 2, me.y); act({ t: 'hit', id: u.id, x: u.x, y: u.y }, 0.4); expect(g.shells).toBeUndefined(); expect(u.body!.life.stam).toBeGreaterThan(20); expect(wounds(u)).toBeLessThan(15);
  clear(); w.remove(g); b.active = 0; const m = hold('MagazinePistolEmpty'); b.active = 1; hold('MagazineBoxPistol'); act({ t: 'tap', id: m.id }, 6); expect(m.rounds).toBe(10);
});

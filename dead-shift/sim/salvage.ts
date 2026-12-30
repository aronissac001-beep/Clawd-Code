// The salvage magnet: it takes hold of a passing rock or wreck, holds it against the hull for a few
// minutes, and lets go. Timing and ore weights are SS14's; docking it to the airlock is ours.
import { lodgers } from './beasts.ts';
import { PROTOS } from './content.ts';
import { DIRS } from './map.ts';
import type { StationMap } from './map.ts';
import { ORES, VEINS } from './recipes.ts';
import { Rng } from './rng.ts';
import { planOf } from './mind/plan.ts';
import type { Ent, World } from './world.ts';
import { TICK_RATE } from './move.ts';

const HOLD = 360, WAIT = 180, OFFERS = 5, W = 17, D = 9;
/** Rock by the ore in it. */
export const ROCKS: Record<string, string> = { OreIron: 'AsteroidRockTin', OreQuartz: 'AsteroidRockQuartz', OreCoal: 'AsteroidRockCoal', OreSalt: 'AsteroidRockSalt', OreGold: 'AsteroidRockGold', OreSilver: 'AsteroidRockSilver', OrePlasma: 'AsteroidRockPlasma', OreUranium: 'AsteroidRockUranium' };
const YIELD: Record<string, string> = { OreIron: 'OreSteel', OreQuartz: 'OreSpaceQuartz' };
export const ROCK = 'AsteroidRock', SAND = 'FloorAsteroidSand';
export interface Offer { seed: number; kind: 'rock' | 'wreck'; ore: string }
export interface Pull { offers: Offer[]; until: number; next: number; on: boolean; warned: boolean }
/** Somewhere to hold a rock: the clear space outside the airlock nearest the magnet. */
export interface Berthing { cells: number[]; gate: number; out: number; area: number; d: number }

/** Finds the space, adding rows below the station when it is too near the edge of the map. */
export function yard(m: StationMap, taken: Set<number>): { map: StationMap; yard: Berthing } | null {
  const mag = m.entities.find((e) => e.p === 'SalvageMagnet'); if (!mag) return null; const gates = m.entities.filter((e) => /^AirlockExternal/.test(e.p) && Math.hypot(e.x - mag.x, e.y - mag.y) < 14 && !taken.has(e.y * m.w + e.x)).sort((a, b) => Math.hypot(a.x - mag.x, a.y - mag.y) - Math.hypot(b.x - mag.x, b.y - mag.y));
  for (const e of gates) for (let d = 0; d < 4; d++) {
    const [ox, oy] = DIRS[d], out = (e.y + oy) * m.w + e.x + ox, inn = (e.y - oy) * m.w + e.x - ox; if (!m.area[inn] || m.floor[out] || m.wall[out]) continue; let map = m;
    const deep = e.y + oy + D - 1; if (oy > 0 && deep > m.h - 2) { const add = deep - m.h + 3, n = add * m.w, pad = (l: number[]) => [...l, ...new Array(n).fill(0)]; map = { ...m, h: m.h + add, floor: pad(m.floor), wall: pad(m.wall), area: pad(m.area), under: pad(m.under) }; }
    const free = (x: number, y: number) => { const k = y * map.w + x; return x > 0 && y > 0 && x < map.w - 1 && y < map.h - 1 && !map.floor[k] && !map.wall[k] && !taken.has(k); }, cells: number[] = [];
    // Outward from the gate, as wide as there is room for.
    for (let side = -Math.floor(W / 2); side <= Math.floor(W / 2); side++) for (let far = 0; far < D; far++) { const x = e.x + ox * (far + 1) + (oy ? side : 0), y = e.y + oy * (far + 1) + (ox ? side : 0); if (free(x, y)) cells.push(y * map.w + x); }
    if (cells.length > 70) { const areas = [...map.areas, { id: 'rock', name: 'Asteroid', dept: '', maint: true }]; return { map: { ...map, areas }, yard: { cells, gate: e.y * map.w + e.x, out: (e.y + oy) * map.w + e.x + ox, area: areas.length, d } }; }
  }
  return null;
}

export const newPull = (w: World): Pull => ({ offers: deal(w), until: 0, next: 0, on: false, warned: false });
function deal(w: World): Offer[] { const l = Object.entries(VEINS).filter(([k]) => k in ROCKS); return Array.from({ length: OFFERS }, () => ({ seed: 1 + w.rng.int(1e9), kind: w.rng.chance(0.25) ? 'wreck' as const : 'rock' as const, ore: w.rng.weighted(l, (q) => q[1])[0] })); }
const nameOf = (o: Offer) => (o.kind === 'wreck' ? 'Wreckage' : `Asteroid with ${(PROTOS[ORES[YIELD[o.ore] ?? o.ore]?.p]?.name ?? 'ore').replace(/ ore$/, '')}`);

function lay(w: World, o: Offer) {
  const y = w.map.yard!, r = new Rng(o.seed), W = w.w, [ox, oy] = DIRS[y.d], gx = y.out % W, gy = Math.floor(y.out / W), cells = new Set<number>(), near = (k: number) => { const x = (k % W) - gx, z = Math.floor(k / W) - gy; return { side: ox ? z : x, far: ox ? x * ox : z * oy }; };
  const bumps = Array.from({ length: 6 }, () => [r.range(-7, 7), r.range(1, 7), r.range(1.6, 3.4)]); for (const k of y.cells) { const { side, far } = near(k); if ((Math.abs(side) <= 1 && far < 2) || Math.hypot(side / 7.5, (far - 4) / 4.4) < 0.8 || bumps.some(([a, b, c]) => Math.hypot(side - a, far - b) < c)) cells.add(k); }
  // Only what is joined to the gate counts.
  const all = new Set<number>([y.out]), q = [y.out]; while (q.length) { const k = q.pop()!; for (const s of [1, -1, W, -W]) if (cells.has(k + s) && !all.has(k + s)) { all.add(k + s); q.push(k + s); } } const list = [...all].sort((a, b) => a - b); const open = (k: number) => { const { side, far } = near(k); return Math.abs(side) <= 1 && far < 2; };
  const wall = new Map<number, string>(); if (o.kind === 'rock') {
    for (const k of list) if (!open(k)) wall.set(k, ROCK); const vein = (ore: string, groups: number) => { for (let i = 0; i < groups; i++) { let k = r.pick(list), n = 5 + r.int(3); for (let j = 0; j < 40 && n > 0; j++) { if (wall.get(k) === ROCK) { wall.set(k, ROCKS[ore]); n--; } const s = k + r.pick([1, -1, W, -W]); if (all.has(s)) k = s; } } };
    vein(o.ore, 3); vein('OreIron', 1); vein('OreQuartz', 1); vein('OreCoal', 1); for (let i = 0; i < 3; i++) { const c = r.pick(list), rad = r.range(0.8, 1.8); for (const k of list) if (Math.hypot((k % W) - (c % W), Math.floor(k / W) - Math.floor(c / W)) < rad) wall.delete(k); }
  } else for (const k of list) { const { side, far } = near(k), edge = [1, -1, W, -W].some((s) => !all.has(k + s)); if (!open(k) && ((edge && r.chance(0.75)) || ((far === 4 || side === -2 || side === 3) && r.chance(0.6)))) wall.set(k, r.chance(0.3) ? 'Girder' : 'WallSolid'); }
  for (const k of list) { w.map.area[k] = y.area; w.setTile(k, { floor: o.kind === 'rock' ? SAND : r.chance(0.25) ? 'PlatingDamaged' : 'Plating', wall: wall.get(k) ?? null }); w.map.floor[k] = w.floor[k]; w.map.wall[k] = w.wall[k]; }
  const spare = list.filter((k) => !wall.has(k) && !open(k)), loot = o.kind === 'wreck' ? ['CrateGenericSteel', 'ClosetMaintenanceFilledRandom', 'ClosetEmergencyFilledRandom', 'CrateSalvageAssortedGoodies', 'CrateSalvageEquipment', 'LockerSalvageSpecialist'] : r.chance(0.5) ? ['CrateSalvageAssortedGoodies'] : [];
  for (const p of loot) if (PROTOS[p] && spare.length) { const k = spare.splice(r.int(spare.length), 1)[0]; w.create(p, (k % W) + 0.5, Math.floor(k / W) + 0.5); }
  if (o.kind === 'wreck') lodgers(w, spare, r);
  planOf(w.map).redraw(w.evacIn, w.supplyIn, w.raidIn, true, w.podsOut);
}
function clear(w: World) {
  const y = w.map.yard!; for (const k of y.cells) if (w.floor[k] || w.wall[k]) { for (const id of [...w.on(k % w.w, Math.floor(k / w.w))]) { const e = w.get(id); if (e && (!e.body || (e.body.beast && !e.body.played))) { for (const i of e.items ?? []) { const q = w.get(i); if (q) w.remove(q); } w.remove(e); } } w.setTile(k, { wall: null, floor: null }); w.map.area[k] = w.map.floor[k] = w.map.wall[k] = 0; }
  planOf(w.map).redraw(w.evacIn, w.supplyIn, w.raidIn, true, w.podsOut);
}
export function magnetPanel(w: World, e: Ent, a?: Ent): object | null { if (e.p !== 'SalvageMagnet') return null; const p = w.pull; return { kind: 'magnet', power: e.powered !== false, room: !!w.map.yard, can: a ? w.opens(a, e, [['Salvage'], ['Cargo']]) : false, on: p.on, left: Math.max(0, Math.round((p.on ? p.until : p.next) - w.seconds)), l: p.on ? [] : p.offers.map(nameOf) }; }
export function magnetRun(w: World, a: Ent, t: Ent, what: string, v: number): boolean | null {
  if (t.p !== 'SalvageMagnet') return null; const p = w.pull, no = (s: string) => { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, s, 'warn'); return false; }; if (t.powered === false) return no('It has no power.'); if (!w.opens(a, t, [['Salvage'], ['Cargo']])) return no('Access denied.');
  if (what === 'let' && p.on) { p.until = Math.min(p.until, w.seconds + 20); return true; } if (what !== 'take' || p.on || !w.map.yard) return false; if (w.seconds < p.next) return no('The magnet is still cooling.'); const o = p.offers[Math.round(v)]; if (!o) return false;
  lay(w, o); p.on = true; p.warned = false; p.until = w.seconds + HOLD; w.sound('ftl_end', w.map.yard.out % w.w, Math.floor(w.map.yard.out / w.w), 0.9, 20); w.log(a.id, `pulled in ${nameOf(o).toLowerCase()}`); w.radio('Supply', `Salvage magnet: ${nameOf(o).toLowerCase()} alongside. It will hold for ${HOLD / 60} minutes.`); return true;
}
export function magnetTick(w: World) {
  if (w.tick % TICK_RATE !== 13) return; const p = w.pull; if (!p.on) return; const y = w.map.yard!; if (!p.warned && w.seconds > p.until - 45) { p.warned = true; w.radio('Supply', 'Salvage magnet: losing hold. Get back inside.'); w.sound('alarm', y.out % w.w, Math.floor(y.out / w.w), 0.8, 18); }
  if (w.seconds >= p.until) { clear(w); p.on = false; p.next = w.seconds + WAIT; p.offers = deal(w); w.sound('ftl_start', y.out % w.w, Math.floor(y.out / w.w), 0.9, 20); }
}
/** What a broken rock lets go of. */
export const oreIn = (w: World, wall: string): [string, number] | null => { const k = Object.keys(ROCKS).find((o) => ROCKS[o] === wall); if (!k) return null; const o = ORES[YIELD[k] ?? k]; return o ? [o.p, o.min + w.rng.int(o.max - o.min + 1)] : null; };

// Things that go off: fuses, explosions with SS14's falloff, and electromagnetic pulses.
import visitors from '../content/ours/visitors.json' with { type: 'json' };
import { cloud } from './chem.ts';
import { BLASTS } from './content.ts';
import { breakTile, hurtThing, hurtTile } from './combat.ts';
import { burst } from './contraband.ts';
import { hurtBody } from './life.ts';
import { openPair } from './strain.ts';
import type { Eid, Ent, World } from './world.ts';

/** A jammer switched on within reach swallows whatever goes through the air. */
export const jammed = (w: World, a: { x: number; y: number }) => { for (const id of w.jammers) { const e = w.get(id); if (!e) { w.jammers.delete(id); continue; } if (!e.on) continue; const o = w.where(e); if (Math.hypot(o.x - a.x, o.y - a.y) < visitors.jammer.range) return true; } return false; };
export interface Fuse { at: number; by: Eid; next: number; beep: number }

/** Sets a fuse running. Timers come with the item. */
export function prime(w: World, t: Ent, by: Ent, sec = t.def.fuse?.sec ?? 3): boolean {
  if (t.fuse) return false; const f = t.def.fuse, beep = Math.max(1, Math.round((f?.beep || 1) * 20)); t.fuse = { at: w.ticks(sec), by: by.id, next: w.tick, beep }; t.on = true; w.fuses.add(t.id);
  if (t.def.primeSound) w.sound('countdown', w.where(t).x, w.where(t).y, 0.8, 10); w.log(by.id, `set off the ${t.def.name}`); w.touch(t); if (by.body) { by.body.lookVer++; by.body.invVer++; } return true;
}
export function fuseTick(w: World) {
  for (const id of [...w.fuses]) {
    const e = w.get(id); if (!e?.fuse) { w.fuses.delete(id); continue; } const f = e.fuse, o = w.where(e);
    if (w.tick >= f.at) { w.fuses.delete(id); if (e.def.pair) { e.fuse = undefined; openPair(w, e, w.get(f.by)); } else goOff(w, e, f.by); continue; }
    if (w.tick >= f.next && !e.def.primeSound) { w.sound('beep', o.x, o.y, 0.6, 9); f.next = w.tick + Math.max(4, Math.min(f.beep, Math.round((f.at - w.tick) / 6))); }
  }
}
/** An item does what it was made to do, wherever it is by now. */
export function goOff(w: World, e: Ent, by: Eid) {
  const o = w.where(e), x = o.x, y = o.y, d = e.def, who = w.get(by); w.remove(e);
  if (e.p === 'SmokeGrenade') cloud(w, x, y, 'Smoke', {}, 125, 30);
  if (e.p === 'SpiderCharge' && who?.body) { const r = w.round?.roles.get(by), g = r?.goals.find((q) => q.k === 'tally' && q.what === 'charge'); if (r && g?.k === 'tally' && w.areaAt(x, y)?.id === g.at) r.tally.charge = 1; }
  if (d.emp) pulse(w, x, y, d.emp.range, d.emp.drain, d.emp.sec, by);
  if (d.bomb && d.bomb.total > 0) explode(w, x, y, d.bomb, who); burst(w, e, x, y, by);
}

/** SS14: intensity spreads from the middle, losing `slope` a tile, held below `max`, until `total` is spent. Walls soak it up. */
export function explode(w: World, x: number, y: number, b: { type: string; total: number; slope: number; max: number; vacuum: boolean; /** Most layers of deck it can peel off, and how hard it hits them. */ layers?: number; tiles?: number }, by?: Ent) {
  const start = w.at(Math.floor(x), Math.floor(y)), type = BLASTS[b.type] ?? BLASTS.Default, per = Object.values(type.damage).reduce((n, v) => n + v, 0), cost = new Map<number, number>([[start, 0]]), order: number[] = [], open: [number, number][] = [[0, start]];
  // Nearest first, with walls counting as extra distance.
  while (open.length && order.length < 900) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i; const [c, k] = open[bi]; open[bi] = open[open.length - 1]; open.pop(); if (c > (cost.get(k) ?? Infinity)) continue; order.push(k);
    const kx = k % w.w, ky = Math.floor(k / w.w), id = w.wallId(k), door = w.doorAt(kx, ky), shut = door && door.door!.state !== 2, soak = id === 'Void' ? Infinity : id || shut ? (hpOf(w, k, door) / per) / b.slope : 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = kx + dx, ny = ky + dy; if (!w.inside(nx, ny)) continue; const n = w.at(nx, ny), c2 = c + Math.hypot(dx, dy) + soak; if (c2 < (cost.get(n) ?? Infinity) && c2 < 26) { cost.set(n, c2); open.push([c2, n]); } }
  }
  // How far it reaches is whatever spends the total.
  const spent = (r: number) => { let n = 0; for (const k of order) { const v = (r - cost.get(k)!) * b.slope; if (v <= 0) break; n += Math.min(b.max, v); } return n; };
  let lo = 0, hi = 26 + b.max / b.slope; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (spent(m) < b.total) lo = m; else hi = m; } const reach = lo, hits: [number, number][] = [];
  for (const k of order) { const v = Math.min(b.max, (reach - cost.get(k)!) * b.slope); if (v <= 0.05) break; hits.push([k, v]); }
  const size = Math.max(1, Math.sqrt(hits.length / Math.PI)); w.sound(b.total < 100 ? 'explosion_small' : 'explosion', x, y, 1, 22); w.happenings.push({ k: 'boom', x, y, r: size }); w.sound('explosion_far', x, y, 0.5, 60);
  w.log(by?.id ?? 0, `caused an explosion at ${Math.floor(x)},${Math.floor(y)}`); if (by?.body) w.round?.count('blasts', by.id);
  for (const [k, v] of hits) {
    const kx = k % w.w, ky = Math.floor(k / w.w), hurt: Record<string, number> = {}; for (const q in type.damage) hurt[q] = type.damage[q] * v;
    for (const id of [...w.on(kx, ky)]) {
      const e = w.get(id); if (!e) continue;
      if (e.body) { if (!e.body.inside) { hurtBody(w, e, hurt, { by, blast: true }); const a = Math.atan2(e.y - y, e.x - x), f = Math.min(6, v * 0.8); if (v > 2) { e.body.driftX += Math.cos(a) * f * 0.1; e.body.driftY += Math.sin(a) * f * 0.1; w.fall(e, Math.min(4, 1 + v / 5)); } } }
      else if (e.def.item) { if (v > 4 && !e.fuse && w.rng.chance(Math.min(0.8, v / 40)) && !PRECIOUS.test(e.p)) { if (e.items?.length) for (const c of [...e.items]) w.toFloor(w.get(c)!, e.x, e.y); w.remove(e); } else if (v > 1) { const a = Math.atan2(e.y - y, e.x - x) + w.rng.range(-0.4, 0.4), sp = 4 + Math.min(8, v); e.fly = { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, left: 3 + w.rng.int(8) }; w.moving.add(e.id); } }
      else { const inside = e.locker && !e.locker.open ? [...w.bodies].filter((q) => w.get(q)!.body!.inside === e.id) : []; for (const q of inside) hurtBody(w, w.get(q)!, Object.fromEntries(Object.entries(hurt).map(([a, n]) => [a, n / 2])), { by }); hurtThing(w, e, hurt, by); }
    }
    if (w.wall[k]) { if (w.wallId(k) !== 'Void') hurtTile(w, k, hurt, by); }
    else if (w.floor[k]) { // the deck itself: SS14 rolls to peel off a layer, then rolls again with what force is left
      let left = v * (b.tiles ?? 1); for (let i = 0; i < (b.layers ?? 3) && w.floor[k]; i++) { if (!w.rng.chance(chance(type, left))) break; const f = w.floorId(k), next = f === 'Lattice' ? null : f === 'Plating' ? (b.vacuum ? 'Lattice' : 'Plating') : 'Plating'; if (next === f || (next === null && !b.vacuum)) break; w.setTile(k, { floor: next }); left -= type.reroll; }
    }
  }
  if (b.type === 'Minibomb' || b.type === 'DemolitionCharge') w.gas.ignite(start, 700, 50, false);
}
export const PRECIOUS = /NukeDisk$|IDCard|PDA|Hypospray|HandTeleporter|Magnum|AntiqueLaser/;
const hpOf = (w: World, k: number, door?: Ent) => { const id = w.wallId(k); return id ? wallHp(id) : door?.def.hp?.n ?? 100; };
const wallHp = (id: string) => HP[id] ?? 150; const HP: Record<string, number> = { WallSolid: 200, WallReinforced: 460, WallShuttle: 460, Window: 25, ReinforcedWindow: 75, ShuttleWindow: 100, Grille: 40, Girder: 100, GrilleBroken: 10 };
/** Straight lines between the points of the table. */
const chance = (t: { chance: number[]; at: number[] }, v: number) => { if (v < t.at[0]) return 0; for (let i = 1; i < t.at.length; i++) if (v < t.at[i]) return t.chance[i - 1] + ((t.chance[i] - t.chance[i - 1]) * (v - t.at[i - 1])) / (t.at[i] - t.at[i - 1]); return t.chance[t.chance.length - 1]; };
void breakTile;

/** Drains cells and stops machines for a while. */
export function pulse(w: World, x: number, y: number, range: number, drain: number, sec: number, by: Eid) {
  w.sound('sparks', x, y, 1, 18); w.happenings.push({ k: 'boom', x, y, r: -range }); w.log(by, `set off an EMP at ${Math.floor(x)},${Math.floor(y)}`);
  const zap = (e: Ent, n: number) => { if (e.charge != null && (e.def.battery || e.def.gun?.cost)) e.charge = Math.max(0, e.charge - drain); if (e.on && (e.def.light?.toggle || e.def.stun)) e.on = false; if (n < 6) for (const id of e.items ?? []) { const c = w.get(id); if (c) zap(c, n + 1); } };
  for (const e of [...w.near(x, y, range)]) {
    if (Math.hypot(e.x - x, e.y - y) > range) continue;
    if (e.body) { for (const id of [...e.body.hands, ...Object.values(e.body.slots)]) { const c = w.get(id); if (c) { zap(c, 0); if (c.def.headset) c.dead = w.ticks(sec); } } if (e.body.chassis) { e.body.power = Math.max(0, (e.body.power ?? 0) - drain); w.fall(e, Math.min(sec, 10)); w.tell(e.id, 'A pulse scrambles you.', 'warn'); } e.body.invVer++; e.body.lookVer++; continue; }
    zap(e, 0); if (w.machines.has(e.id)) { e.dead = w.ticks(sec); e.powered = false; w.touch(e); }
  }
}

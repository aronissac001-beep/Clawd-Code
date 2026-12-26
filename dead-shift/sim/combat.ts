// Fighting: swings, shots and what they hit. SS14 rules; bots and players use the same calls.
import { MODS, PROTOS } from './content.ts';
import type { Hurt } from './content.ts';
import { DT } from './move.ts';
import { DOOR, HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { dirOf, HV, LV, MV } from './map.ts';
import { hurtBody, setAlight, sum, tire } from './life.ts';
import { clearLine } from './actions.ts';
import { scatter } from './systems.ts';

const FIST = { damage: { Blunt: 5 } as Hurt, rate: 1 };
export const MELEE = 1.5; // MeleeWeaponComponent.Range
/** SS14 DamageModifierSet: take the flat amount off first, then multiply. */
export function throughArmour(d: Hurt, set?: string): Hurt {
  const m = set ? MODS[set] : undefined, out: Hurt = {};
  for (const k in d) { const v = Math.max(0, d[k] - (m?.flat[k] ?? 0)) * (m?.coef[k] ?? 1); if (v > 0) out[k] = v; }
  return out;
}
const at = (e: Ent, w: World) => w.at(Math.floor(e.x), Math.floor(e.y));

export function swingOf(w: World, a: Ent): { damage: Hurt; rate: number; range: number; angle: number; stun: number; item?: Ent; sound: string } {
  const it = w.get(a.body!.hands[a.body!.active]), m = it?.def.melee, live = it?.on && it.def.lit;
  if (!it) return { ...FIST, range: MELEE, angle: 60, stun: 0, sound: 'punch' };
  const damage = live ? it.def.lit!.damage : m?.damage ?? { Blunt: 1 };
  return { damage: sum(damage) || live ? damage : { Blunt: 1 }, rate: m?.rate ?? 1, range: m?.range ?? MELEE, angle: m?.angle ?? 60, stun: live && it.def.stun ? it.def.stun : 0, item: it, sound: /slice/.test(m?.sound ?? '') || damage.Slash ? 'slash' : damage.Heat ? 'sear' : sum(damage) > 9 ? 'smash' : 'hit' };
}
const ready = (w: World, a: Ent, rate: number) => { const b = a.body!; if (w.tick < b.nextUse) return false; b.nextUse = w.tick + Math.max(1, Math.round(20 / rate)); return true; };

/** Where someone was up to a fifth of a second ago: fair to thumbs on a slow line. */
function closest(a: Ent, t: Ent): number { let d = Math.hypot(t.x - a.x, t.y - a.y); for (const [x, y] of t.body?.trail ?? []) d = Math.min(d, Math.hypot(x - a.x, y - a.y)); return d; }

function strike(w: World, a: Ent, t: Ent, s: ReturnType<typeof swingOf>, f = 1) {
  const d: Hurt = {}; for (const k in s.damage) d[k] = s.damage[k] * f;
  if (t.body) {
    const got = hurtBody(w, t, d, { by: a, stamina: s.stun + (d.Blunt ?? 0) * (s.item?.def.melee?.stamina ?? 0.5) });
    if (s.stun && s.item) spend(w, a, s.item, 50);
    if (s.item?.on && d.Heat && t.body.life.burning === false && /Lighter|Welder/.test(s.item.p) && w.gas.fire[at(t, w)]) setAlight(w, t, 1);
    w.sound(s.stun ? 'stun' : s.sound, t.x, t.y, 0.8); w.log(a.id, `hit ${t.body.name} with ${s.item ? `the ${s.item.def.name}` : 'their fists'} (${Math.round(got)})`);
  } else hurtThing(w, t, d, a);
}
export function spend(w: World, a: Ent, it: Ent, n: number) { it.charge = Math.max(0, (it.charge ?? 0) - n); if (it.charge < n && it.on) { it.on = false; w.sound('sparks', a.x, a.y, 0.5); a.body!.lookVer++; } a.body!.invVer++; }

/** A light attack on one thing or tile. */
export function hit(w: World, a: Ent, t: Ent | undefined, x: number, y: number): boolean {
  const s = swingOf(w, a), b = a.body!;
  if (b.inside || (t && t.holder)) return false;
  if (t) { x = t.x; y = t.y; }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !ready(w, a, s.rate)) return false;
  const ang = Math.atan2(y - a.y, x - a.x); if (!b.seat) a.dir = dirOf(x - a.x, y - a.y, a.dir);
  w.happenings.push({ k: 'swing', id: a.id, a: ang, wide: false, p: s.item?.p ?? '' });
  const big = t && !t.body && !t.def.item, near = t ? closest(a, t) - (big ? 0.5 : 0) : Math.hypot(x - a.x, y - a.y) - 0.5;
  if (near > s.range || (t && !clearLine(w, a.x, a.y, t.x, t.y))) { w.sound('swing', a.x, a.y, 0.5); return false; }
  if (t) { if (t !== a) strike(w, a, t, s); return true; }
  const k = w.at(Math.floor(x), Math.floor(y));
  if (w.wall[k]) { hurtTile(w, k, s.damage, a, s.item); return true; }
  w.sound('swing', a.x, a.y, 0.5); return false;
}
/** A wide swing: everything in the arc, a little slower and more tiring. */
export function swing(w: World, a: Ent, ang: number): boolean {
  const s = swingOf(w, a), b = a.body!; if (b.inside || !Number.isFinite(ang) || !ready(w, a, s.rate * 0.8)) return false;
  if (!b.seat) a.dir = dirOf(Math.cos(ang), Math.sin(ang), a.dir);
  w.happenings.push({ k: 'swing', id: a.id, a: ang, wide: true, p: s.item?.p ?? '' }); w.sound('swing', a.x, a.y, 0.6);
  tire(w, a, 5);
  let n = 0;
  for (const t of [...w.near(a.x, a.y, s.range + 0.3)]) {
    if (t === a || t.holder || (!t.body && (t.def.item || !t.def.hp || t.still && /light|Sign|Poster|Vent|Camera|Alarm|APC/i.test(t.p))) || t.body?.inside) continue;
    const d = Math.hypot(t.x - a.x, t.y - a.y); if (d > s.range + 0.2) continue;
    let off = Math.abs(Math.atan2(t.y - a.y, t.x - a.x) - ang) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
    if (off > ((Math.max(60, s.angle) / 2) * Math.PI) / 180 + 0.25 || !clearLine(w, a.x, a.y, t.x, t.y)) continue;
    strike(w, a, t, s); if (++n >= 5) break;
  }
  if (!n) { const k = w.at(Math.floor(a.x + Math.cos(ang) * 1), Math.floor(a.y + Math.sin(ang) * 1)); if (w.wall[k]) { hurtTile(w, k, s.damage, a, s.item); n = 1; } }
  return n > 0;
}

// ---- breaking things ------------------------------------------------------------
export function hurtTile(w: World, k: number, d: Hurt, by?: Ent, tool?: Ent): number {
  const id = w.wallId(k); if (!id) return 0;
  const def = PROTOS[id], hp = def.hp, x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5, glass = /Window/.test(id);
  if (/Grille/.test(id) && by?.body && !tool && shock(w, by, k)) return 0;
  const n = sum(throughArmour(d, hp?.mod)); w.sound(glass ? 'glass_hit' : /Grille/.test(id) ? 'grille_hit' : 'metal_hit', x, y, 0.8, 11);
  if (!hp || n <= 0) { if (by?.body) w.tell(by.id, 'It does not leave a mark.'); return 0; }
  const h = (w.tileHurt.get(k) ?? 0) + n; w.tileHurt.set(k, h); w.mark(k);
  if (h >= hp.n) breakTile(w, k, by);
  return n;
}
export function breakTile(w: World, k: number, by?: Ent) {
  const id = w.wallId(k)!, def = PROTOS[id], x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5;
  for (const s of def.hp?.drops ?? []) drop(w, s.id, s.min + w.rng.int(s.max - s.min + 1), x, y);
  if (/Window/.test(id)) { w.setTile(k, { wall: w.grille[k] === 1 ? 'Grille' : w.grille[k] === 2 ? 'GrilleBroken' : null, grille: 0 }); w.sound('glass_break', x, y, 1, 16); }
  else if (def.hp?.becomes === 'girder') { w.setTile(k, { wall: 'Girder' }); w.sound('metal_break', x, y, 1, 14); }
  else if (def.hp?.becomes === 'reinforcedGirder') { w.setTile(k, { wall: 'ReinforcedGirder' }); w.sound('metal_break', x, y, 1, 14); }
  else if (def.hp?.becomes === 'grilleBroken') w.setTile(k, { wall: 'GrilleBroken' });
  else { w.setTile(k, { wall: null }); w.sound('metal_break', x, y, 0.8, 12); }
  w.log(by?.id ?? 0, `broke a ${def.name} at ${k % w.w},${Math.floor(k / w.w)}`);
}
export function drop(w: World, id: string, n: number, x: number, y: number) {
  if (!PROTOS[id] || n <= 0) return;
  if (PROTOS[id].stack) { const e = w.create(id, ...scatter(w, x, y, 0.3)); e.count = n * (PROTOS[id].stack!.count === 1 || /1$/.test(id) ? 1 : n); return; }
  for (let i = 0; i < n; i++) w.create(id, ...scatter(w, x, y, 0.4));
}
export function hurtThing(w: World, e: Ent, d: Hurt, by?: Ent): number {
  const hp = e.def.hp; if (!hp || e.def.item) return 0;
  const n = sum(throughArmour(d, hp.mod)); w.sound(e.def.occluder === false || /Glass|Vending|Computer|light/i.test(e.p) ? 'glass_hit' : 'metal_hit', e.x, e.y, 0.8, 11);
  if (n <= 0) { if (by?.body) w.tell(by.id, 'It does not leave a mark.'); return 0; }
  e.hurt = (e.hurt ?? 0) + n;
  if (e.hurt >= hp.n) wreck(w, e, by);
  return n;
}
function wreck(w: World, e: Ent, by?: Ent) {
  w.log(by?.id ?? 0, `destroyed the ${e.def.name}`); w.sound(/Glass|light|Computer/i.test(e.p) ? 'glass_break' : 'metal_break', e.x, e.y, 1, 14);
  const { x, y } = e;
  if (/light/i.test(e.p) && !e.broken) { e.broken = true; e.on = false; e.hurt = 0; return; }
  if (e.air) { const k = at(e, w); w.gas.add(k, e.air, Infinity); }
  for (const id of w.bodies) if (w.get(id)!.body!.inside === e.id) w.get(id)!.body!.inside = 0;
  for (const id of [...(e.items ?? [])]) { const c = w.get(id); if (c) w.toFloor(c, ...scatter(w, x, y)); }
  if (e.pulledBy) { const p = w.get(e.pulledBy); if (p) p.body!.pulling = 0; }
  const k = at(e, w), door = !!e.door; w.remove(e); if (door) w.gas.setOpen(k, !w.wallAt(k % w.w, Math.floor(k / w.w)));
  for (const s of e.def.hp?.drops ?? []) drop(w, s.id, s.min + w.rng.int(s.max - s.min + 1), x, y);
}

/** Touching something live without insulated gloves. SS14 ElectrocutionSystem. */
export function shock(w: World, a: Ent, k: number, bit = 0): boolean {
  const live = [HV, MV, LV].filter((b) => (bit ? b === bit : true) && (w.under[k] & b) && w.live(k, b)); if (!live.length) return false;
  if (w.get(a.body!.slots.gloves)?.def.insulated) return false;
  const f = live.includes(HV) ? 3 : live.includes(MV) ? 2 : 1;
  w.sound('sparks', a.x, a.y, 1, 12); w.tell(a.id, 'You feel a powerful shock!', 'warn'); w.log(a.id, 'was electrocuted');
  hurtBody(w, a, { Shock: 7.5 * f }, {}); w.fall(a, 1.5 * f); return true;
}

// ---- guns -------------------------------------------------------------------------
export function roundsIn(w: World, g: Ent): number { if (g.def.gun?.cost) return Math.floor((g.charge ?? 0) / g.def.gun.cost); if (g.def.gun?.mags) return w.get(g.items?.[0] ?? 0)?.rounds ?? 0; return g.rounds ?? 0; }
export function shoot(w: World, a: Ent, ang: number): boolean {
  const b = a.body!, g = w.get(b.hands[b.active]), gun = g?.def.gun; if (!g || !gun || b.inside || !Number.isFinite(ang) || w.tick < b.nextUse) return false;
  if (!b.seat) a.dir = dirOf(Math.cos(ang), Math.sin(ang), a.dir);
  if (roundsIn(w, g) <= 0) { b.nextUse = w.ticks(0.5); w.sound('empty', a.x, a.y, 0.6); w.tell(a.id, gun.cost ? 'The battery is flat.' : 'It is empty.'); return false; }
  const rate = gun.mode === 'Burst' ? gun.rate : gun.rate; b.nextUse = w.tick + Math.max(1, Math.round(20 / rate));
  let proto = gun.shot;
  if (gun.cost) g.charge! -= gun.cost;
  else { const box = gun.mags ? w.get(g.items![0])! : g; box.rounds!--; proto = PROTOS[box.def.ammo!.proto!]?.round; }
  b.invVer++;
  // Recoil opens the cone; holding fire closes it again.
  const cone = Math.max(gun.min, Math.min(gun.max, b.recoil)); b.recoil = Math.min(gun.max, Math.max(gun.min, b.recoil) + gun.up);
  const spread = proto ? PROTOS[proto]?.spread : undefined, bullet = PROTOS[spread?.proto ?? proto ?? '']?.bullet; if (!bullet) return false;
  // A nudge towards whoever is nearly in line, the same for everyone.
  let best = 0.12, aim = ang; for (const t of w.near(a.x, a.y, 9)) if (t.body && t !== a && !t.body.inside && t.body.life.state === 0) { let d = Math.atan2(t.y - a.y, t.x - a.x) - ang; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < best && clearLine(w, a.x, a.y, t.x, t.y)) { best = Math.abs(d); aim = ang + d * 0.7; } }
  const n = spread?.n ?? 1, wide = ((spread?.angle ?? 0) * Math.PI) / 180;
  w.sound(gun.cost ? 'laser' : /Shotgun/.test(g.p) ? 'shotgun' : 'gunshot', a.x, a.y, 1, 18); w.log(a.id, `fired the ${g.def.name}`);
  for (let i = 0; i < n; i++) {
    const d = aim + ((w.rng.next() - 0.5) * cone * Math.PI) / 180 + (n > 1 ? (i / (n - 1) - 0.5) * wide : 0), sp = bullet.beam ? 0 : gun.speed;
    const s = { x: a.x + Math.cos(d) * 0.4, y: a.y + Math.sin(d) * 0.4, vx: Math.cos(d) * (sp || 400), vy: Math.sin(d) * (sp || 400), left: sp ? 40 : 1, by: a.id, damage: bullet.damage, stamina: bullet.stamina ?? 0 };
    if (sp) { w.happenings.push({ k: 'shot', x: s.x, y: s.y, a: d, d: 0, kind: bullet.stamina ? 2 : 1 }); w.shots.push(s); }
    else { const x0 = s.x, y0 = s.y; fly(w, s, 14 / 400); w.happenings.push({ k: 'shot', x: x0, y: y0, a: d, d: Math.hypot(s.x - x0, s.y - y0), kind: 3 }); }
  }
  return true;
}
/** Moves a shot in small steps so nothing is skipped. True once it has hit something. */
function fly(w: World, s: World['shots'][number], dt: number): boolean {
  const len = Math.hypot(s.vx, s.vy) * dt, n = Math.ceil(len / 0.15);
  for (let i = 0; i < n; i++) {
    s.x += (s.vx * dt) / n; s.y += (s.vy * dt) / n; const tx = Math.floor(s.x), ty = Math.floor(s.y);
    if (!w.inside(tx, ty)) return true;
    const kind = w.wallAt(tx, ty), k = w.at(tx, ty);
    if (kind === 1 || kind === 2 || (kind === 3 && w.rng.chance(0.08))) { hurtTile(w, k, s.damage, w.get(s.by)); return true; }
    const d = w.doorAt(tx, ty); if (d && (d.door!.state === DOOR.closed || d.door!.state === DOOR.closing)) { hurtThing(w, d, s.damage, w.get(s.by)); return true; }
    for (const t of w.near(s.x, s.y, 0.5)) if (t.body && t.id !== s.by && !t.body.inside && t.body.downUntil <= w.tick && t.body.life.state === 0 && Math.abs(t.x - s.x) < 0.32 && Math.abs(t.y - 0.1 - s.y) < 0.42) {
      hurtBody(w, t, s.damage, { by: w.get(s.by), stamina: s.stamina }); w.sound(s.stamina ? 'sear' : 'bullet_hit', t.x, t.y, 0.8); w.log(s.by, `shot ${t.body.name}`); return true;
    } else if (!t.body && !t.holder && !t.def.item && t.locker && !t.locker.open && Math.floor(t.x) === tx && Math.floor(t.y) === ty) { hurtThing(w, t, s.damage, w.get(s.by)); return true; }
  }
  return false;
}
export function shotTick(w: World) {
  if (w.shots.length) w.shots = w.shots.filter((s) => !fly(w, s, DT) && --s.left > 0);
  for (const id of w.bodies) {
    const e = w.get(id)!, b = e.body!; if (b.recoil > 0) b.recoil = Math.max(0, b.recoil - (w.get(b.hands[b.active])?.def.gun?.down ?? 20) * DT);
    b.trail.push([e.x, e.y]); if (b.trail.length > 4) b.trail.shift();
    if (b.aim != null) { if (b.life.state || b.downUntil > w.tick || !w.get(b.hands[b.active])?.def.gun) b.aim = null; else { const g = w.get(b.hands[b.active])!.def.gun!; shoot(w, e, b.aim); if (g.mode === 'SemiAuto' && g.rate > 4) b.nextUse = Math.max(b.nextUse, w.tick + 5); } }
  }
}
/** Swaps a magazine, loads shells, or says why not. */
export function load(w: World, a: Ent, gun: Ent, held: Ent): boolean {
  const g = gun.def.gun!; const tags = held.def.tags ?? [];
  if (g.mags && held.def.ammo && g.mags.some((t) => tags.includes(t))) { const old = w.get(gun.items![0]); if (old) w.toFloor(old, ...scatter(w, a.x, a.y)); w.put(held, gun, 'mag'); if (old) w.put(old, a, HANDS[a.body!.active]); w.sound('mag_in', a.x, a.y, 0.7); a.body!.invVer++; return true; }
  if (gun.def.ammo && held.def.round && gun.def.ammo.tags.some((t) => tags.includes(t))) { if (gun.rounds! >= gun.def.ammo.cap) { w.tell(a.id, 'It is full.'); return false; } gun.rounds!++; w.remove(held); w.sound('mag_in', a.x, a.y, 0.5); a.body!.invVer++; return true; }
  w.tell(a.id, 'That does not fit.'); return false;
}

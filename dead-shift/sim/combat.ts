// Fighting: swings, shots and what they hit. SS14 rules; bots and players use the same calls.
import { dent, isSuit, SUITS, suitOf } from './exosuit.ts';
import { soften } from './growth.ts';
import { douseWith, sloshes, squirt } from './chem.ts';
import { coreLost } from './xeno.ts';
import { hammered, uncover } from './gifts.ts';
import { WANDS, hexBody, hexThing, hexTile, zap } from './spells.ts';
import { kindOf, stung } from './beasts.ts';
import { Z, bitten, undead } from './zombie.ts';
import { flashAt } from './revolt.ts';
import { struck, touchAnomaly } from './anomaly.ts';
import { bruise, poke } from './artifact.ts';
import { oreIn } from './salvage.ts';
import medicine from '../content/ours/medicine.json' with { type: 'json' };
import { MODS, PROTOS } from './content.ts';
import type { Hurt } from './content.ts';
import { DT } from './move.ts';
import { DOOR, HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { dirOf, HV, LV, MV } from './map.ts';
import { bloodMark } from './crime.ts';
import { hurtBody, setAlight, sum, tire, begin } from './life.ts';
import { landing, meleeOdds, shotOdds } from './limbs.ts';
import { clearLine } from './actions.ts';
import { crush, dentFor, lands, unfolds, unmask } from './contraband.ts';
import { scatter } from './systems.ts';

const HULK = medicine.genes.hulk;
const FIST = { damage: { Blunt: 5 } as Hurt, rate: 1 };
export const MELEE = 1.5; // MeleeWeaponComponent.Range
/** SS14 DamageModifierSet: take the flat amount off first, then multiply. */
export function throughArmour(d: Hurt, set?: string): Hurt {
  const m = set ? MODS[set] : undefined, out: Hurt = {};
  for (const k in d) { const v = Math.max(0, d[k] - (m?.flat[k] ?? 0)) * (m?.coef[k] ?? 1); if (v > 0) out[k] = v; }
  return out;
}
const at = (e: Ent, w: World) => w.at(Math.floor(e.x), Math.floor(e.y));

/** Anything made for two hands is held in both whenever the other one is free. */
export function gripOf(w: World, a: Ent) { const b = a.body!; return !b.hands[1 - b.active] && !b.pulling ? w.get(b.hands[b.active])?.def.grip : undefined; }
export function swingOf(w: World, a: Ent): { damage: Hurt; rate: number; range: number; angle: number; stun: number; item?: Ent; sound: string } {
  { const m = suitOf(w, a); if (m) return { damage: SUITS[m.p].melee, rate: SUITS[m.p].rate, range: MELEE, angle: 60, stun: 0, sound: 'smash' }; }
  const k = kindOf(a); if (k) return { damage: k.bite, rate: k.rate, range: k.big ? 2 : MELEE, angle: 60, stun: 0, sound: k.bite.Slash ? 'slash' : k.bite.Piercing ? 'bite' : 'punch' };
  if (undead(a)) return { damage: Z.bite, rate: 1, range: Z.range, angle: 60, stun: 0, sound: 'bite' };
  const it = w.get(a.body!.hands[a.body!.active]), m = it?.def.melee, live = it?.on && it.def.lit;
  if (!it && a.body!.life.genes?.includes('hulk')) return { damage: { Blunt: HULK.fist }, rate: FIST.rate, range: MELEE, angle: 60, stun: 0, sound: 'smash' };
  if (!it) { const g = w.get(a.body!.slots.gloves)?.def; return { ...FIST, ...(a.body!.life.genes?.includes('strong') && { damage: Object.fromEntries(Object.entries(FIST.damage).map(([k, v]) => [k, v * 1.5])) }), ...(g?.melee && { damage: g.melee.damage, rate: g.melee.rate ?? FIST.rate }), range: MELEE, angle: 60, stun: g?.melee ? g.stun ?? 0 : 0, sound: 'punch' }; }
  const more = gripOf(w, a)?.hurt; let damage = live ? it.def.lit!.damage : m?.damage ?? { Blunt: 1 }; if (more) { damage = { ...damage }; for (const [k, n] of Object.entries(more)) damage[k as keyof Hurt] = (damage[k as keyof Hurt] ?? 0) + n!; }
  return { damage: sum(damage) || live ? damage : { Blunt: 1 }, rate: m?.rate ?? 1, range: m?.range ?? MELEE, angle: m?.angle ?? 60, stun: live && it.def.stun ? it.def.stun : 0, item: it, sound: /slice/.test(m?.sound ?? '') || damage.Slash ? 'slash' : damage.Heat ? 'sear' : sum(damage) > 9 ? 'smash' : 'hit' };
}
const ready = (w: World, a: Ent, rate: number) => { const b = a.body!; if (w.tick < b.nextUse) return false; b.nextUse = w.tick + Math.max(1, Math.round(20 / rate)); return true; };

/** The furthest back a blow or shot may look, in ticks: 0.4 s. */
export const MAX_LAG = 8;
/** Where someone stood when the attacker's screen showed them. */
export function seenAt(t: Ent, lag: number): [number, number] { const l = t.body?.trail; return lag > 0 && l?.length ? l[Math.max(0, l.length - lag)] : [t.x, t.y]; }
/** The nearest someone was in the last fifth of a second, or since the attacker's screen: fair to thumbs on a slow line. */
function closest(a: Ent, t: Ent): number { let d = Math.hypot(t.x - a.x, t.y - a.y); for (const [x, y] of t.body?.trail.slice(-Math.max(4, a.body?.lag ?? 0)) ?? []) d = Math.min(d, Math.hypot(x - a.x, y - a.y)); return d; }

function strike(w: World, a: Ent, t: Ent, s: ReturnType<typeof swingOf>, f = 1) {
  const d: Hurt = {}; for (const k in s.damage) d[k] = s.damage[k] * f;
  if (t.body && s.item?.def.flash) { flashAt(w, a, t, s.item); return; }
  if (t.body && sloshes(s.item)) { douseWith(w, a, t, s.item); return; }
  if (t.body && undead(a) && undead(t)) return; const ka = kindOf(a), kt = kindOf(t); if (ka && kt && ka.side === kt.side && ka.side !== 'pet') return;
  if (!t.body && !s.item && a.body!.life.genes?.includes('hulk')) { d.Blunt = HULK.wall; hurtBody(w, a, { Blunt: HULK.bruise }, { armour: false, quiet: true }); }
  if (t.body) {
    { const more = crush(w, a, t, s.item); if (more) for (const k in more) d[k as keyof Hurt] = (d[k as keyof Hurt] ?? 0) + more[k]; }
    const got = hurtBody(w, t, d, { by: a, stamina: s.stun + (d.Blunt ?? 0) * (s.item?.def.melee?.stamina ?? 0.5), part: landing(w, t, a.body!.zone ?? 'chest', meleeOdds) });
    if (got > 0) bloodMark(w, a, s.item, t); if (undead(a) && !kt) bitten(w, a, t); if (ka && got > 0) stung(w, a, t);
    if (s.stun && s.item) spend(w, a, s.item, 50); if (s.item && /^(Mjollnir|SingularityHammer)$/.test(s.item.p)) hammered(w, a, t, s.item);
    if (s.item?.on && d.Heat && !t.body.life.burning && (t.body.life.fire > 0 || (/Lighter|Welder/.test(s.item.p) && w.gas.fire[at(t, w)]))) setAlight(w, t, 1);
    w.sound(s.stun ? 'stun' : s.sound, t.x, t.y, 0.8); w.log(a.id, `hit ${t.body.name} with ${s.item ? `the ${s.item.def.name}` : undead(a) ? 'their teeth' : ka ? 'its teeth' : 'their fists'} (${Math.round(got)})`);
  } else hurtThing(w, t, d, a);
}
export function spend(w: World, a: Ent, it: Ent, n: number) { it.charge = Math.max(0, (it.charge ?? 0) - n); if (it.charge < n && it.on) { it.on = false; w.sound('sparks', a.x, a.y, 0.5); a.body!.lookVer++; } a.body!.invVer++; }

/** Who a blow in this direction would land on: the best placed person within reach, or nobody. */
export function inReach(w: World, a: Ent, ang: number): Ent | undefined {
  const s = swingOf(w, a); let best: Ent | undefined, score = 1;
  for (const t of w.near(a.x, a.y, s.range + 1)) {
    if (!t.body || t === a || t.holder || t.body.inside || (undead(a) ? undead(t) || !!t.body.chassis && t.body.life.state === 2 : t.body.life.state === 2)) continue;
    const d = closest(a, t); if (d > s.range || !clearLine(w, a.x, a.y, t.x, t.y)) continue;
    const [x, y] = seenAt(t, a.body!.lag), off = Math.abs(turn(Math.atan2(y - a.y, x - a.x) - ang)); if (off > 0.75 && d > 0.45) continue;
    const v = off / 1.5 + d / s.range / 3 + (t.body.downUntil > w.tick ? 0.25 : 0); if (v < score) { score = v; best = t; }
  }
  return best;
}
const turn = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
/** What a tap or a held finger means in a fight: shoot, strike or swing. One that comes too soon waits its turn instead of being lost. */
export function attack(w: World, a: Ent, o: { id: number; x: number; y: number; wide: boolean }): boolean {
  const b = a.body!; if (b.cloak) uncover(w, a); let t = o.id ? w.get(o.id) : undefined; if (t === a || t?.holder) t = undefined;
  const [x, y] = t ? seenAt(t, b.lag) : [o.x, o.y]; if (!Number.isFinite(x) || !Number.isFinite(y) || b.inside) return false;
  const ang = Math.atan2(y - a.y, x - a.x), gun = w.get(b.hands[b.active])?.def.gun;
  if (w.tick < b.nextUse) { b.queued = { a: ang, id: t?.id ?? 0, x, y, wide: o.wide, until: b.nextUse + 2 }; return true; }
  b.queued = null;
  { const did = puff(w, a, ang); if (did != null) return did; }
  if (gun && !(/^WeaponCrusher/.test(w.get(b.hands[b.active])!.p) && (o.wide || (t ? closest(a, t) : inReach(w, a, ang) ? 0 : 9) <= MELEE + 0.1))) return shoot(w, a, ang, t?.id);
  if (o.wide) return swing(w, a, ang);
  // Nobody under the finger, or they are too far: hit whoever is in the way in that direction.
  const reach = swingOf(w, a).range;
  if (!t || (t.body && closest(a, t) > reach)) { const near = !t && Math.hypot(x - a.x, y - a.y) - 0.5 <= reach && w.wallAt(Math.floor(x), Math.floor(y)) ? undefined : inReach(w, a, ang); t = near ?? t; }
  return hit(w, a, t, x, y);
}
/** A spray bottle in the hand sprays instead of hitting. Null when it is something else. */
function puff(w: World, a: Ent, ang: number): boolean | null { const b = a.body!, it = w.get(b.hands[b.active]); if (!it?.def.squirt || !it.soln || /Extinguisher/.test(it.p)) return null; if (!ready(w, a, 2)) return false; if (!b.seat) a.dir = dirOf(Math.cos(ang), Math.sin(ang), a.dir); return squirt(w, a, it, ang); }
/** A finger held down: face that way, and strike whenever ready and something is in reach. */
function hold(w: World, a: Ent) {
  const b = a.body!, m = b.aim!; let t = m.id ? w.get(m.id) : undefined; if (t === a || t?.holder || (t?.body && t.body.life.state === 2 && !undead(a))) t = undefined;
  const [x, y] = t ? seenAt(t, b.lag) : [m.x ?? a.x + Math.cos(m.a), m.y ?? a.y + Math.sin(m.a)], ang = m.x == null && !t ? m.a : Math.atan2(y - a.y, x - a.x);
  if (!b.seat) a.dir = dirOf(Math.cos(ang), Math.sin(ang), a.dir);
  if (!m.go || w.tick < b.nextUse) return;
  if (puff(w, a, ang) != null) return; const g = w.get(b.hands[b.active])?.def.gun;
  if (g && !(/^WeaponCrusher/.test(w.get(b.hands[b.active])!.p) && inReach(w, a, ang))) { shoot(w, a, ang, t?.id); if (g.mode === 'SemiAuto' && g.rate > 4) b.nextUse = Math.max(b.nextUse, w.tick + 5); return; }
  const reach = swingOf(w, a).range, foe = t?.body && closest(a, t) <= reach ? t : t && !t.body ? undefined : inReach(w, a, ang);
  if (foe) hit(w, a, foe, foe.x, foe.y);
  else if (t && !t.body && Math.hypot(t.x - a.x, t.y - a.y) - 0.5 <= reach) hit(w, a, t, x, y);
  else if (m.x != null && w.wallAt(Math.floor(x), Math.floor(y)) && Math.hypot(x - a.x, y - a.y) - 0.5 <= reach) hit(w, a, undefined, x, y);
}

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
  if (w.wall[k]) { if (!s.item && b.life.genes?.includes('hulk')) return bash(w, a, k); hurtTile(w, k, s.damage, a, s.item); return true; }
  w.sound('swing', a.x, a.y, 0.5); return false;
}
/** Somebody huge puts a fist through the wall, or starts to. It hurts them a little and wakes the whole corridor. */
function bash(w: World, a: Ent, k: number): boolean { hurtTile(w, k, { Blunt: HULK.wall }, undefined); hurtBody(w, a, { Blunt: HULK.bruise }, { armour: false, quiet: true }); w.sound('smash', a.x, a.y, 1, 16); w.tell(a.id, w.wall[k] ? 'It gives a little.' : 'Through.'); if (!w.wall[k]) w.log(a.id, 'put a fist through a wall'); return true; }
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
  const id = w.wallId(k); if (!id) return 0; if (!PROTOS[id]) return 0; // the edge of the map
  const def = PROTOS[id], hp = def.hp, x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5, glass = /Window/.test(id);
  if (/Grille/.test(id) && by?.body && !tool && shock(w, by, k)) return 0;
  let n = sum(throughArmour(d, hp?.mod)); if (n < 1 && sum(d) > 0 && /^AsteroidRock/.test(id)) n = 1; /* loose rock can be scrabbled at, slowly, by somebody it has grown round */ w.sound(glass ? 'glass_hit' : /Grille/.test(id) ? 'grille_hit' : 'metal_hit', x, y, 0.8, 11);
  if (!hp || n <= 0) { if (by?.body) w.tell(by.id, 'It does not leave a mark.'); return 0; }
  const h = (w.tileHurt.get(k) ?? 0) + n; w.tileHurt.set(k, h); w.mark(k);
  if (h >= hp.n) breakTile(w, k, by);
  return n;
}
export function breakTile(w: World, k: number, by?: Ent) {
  const id = w.wallId(k)!, def = PROTOS[id], x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5;
  if (/Window/.test(id)) { w.setTile(k, { wall: w.grille[k] === 1 ? 'Grille' : w.grille[k] === 2 ? 'GrilleBroken' : null, grille: 0 }); w.sound('glass_break', x, y, 1, 16); }
  else if (def.hp?.becomes === 'girder') { w.setTile(k, { wall: 'Girder' }); w.sound('metal_break', x, y, 1, 14); }
  else if (def.hp?.becomes === 'reinforcedGirder') { w.setTile(k, { wall: 'ReinforcedGirder' }); w.sound('metal_break', x, y, 1, 14); }
  else if (def.hp?.becomes === 'grilleBroken') w.setTile(k, { wall: 'GrilleBroken' });
  else if (/^AsteroidRock/.test(id)) { w.setTile(k, { wall: null }); w.sound('bullet_hit', x, y, 1, 12); const ore = oreIn(w, id); if (ore) { drop(w, ore[0], ore[1], x, y); if (by) w.round?.count('mined', by.id, ore[1]); } return; }
  else { w.setTile(k, { wall: null }); w.sound('metal_break', x, y, 0.8, 12); }
  for (const s of def.hp?.drops ?? []) drop(w, s.id, s.min + w.rng.int(s.max - s.min + 1), ...w.clear(x, y, by?.x, by?.y)); // once it is down, so that nothing is left inside what still stands
  if (by?.body) w.round?.count('broken', by.id); w.log(by?.id ?? 0, `broke a ${def.name} at ${k % w.w},${Math.floor(k / w.w)}`);
}
export function drop(w: World, id: string, n: number, x: number, y: number) {
  if (!PROTOS[id] || n <= 0) return; [x, y] = w.clear(x, y);
  if (PROTOS[id].stack) { const e = w.create(id, ...scatter(w, x, y, 0.3)); e.count = n * (PROTOS[id].stack!.count === 1 || /1$/.test(id) ? 1 : n); return; }
  for (let i = 0; i < n; i++) w.create(id, ...scatter(w, x, y, 0.4));
}
export function hurtThing(w: World, e: Ent, d: Hurt, by?: Ent): number {
  if (e.p === 'Decoy') { unmask(w, e); return 0; } if (e.art) { bruise(w, e, d, by); return 0; } if (e.anom) { if (by?.body && Math.hypot(by.x - e.x, by.y - e.y) < 2) touchAnomaly(w, by, e); return 0; }
  if (isSuit(e)) return dent(w, e, d, by); const hp = e.def.hp; if (!hp || (e.def.item && e.p !== 'ToolboxElectricalTurretFilled') || e.rift?.done) return 0;
  const n = sum(throughArmour(soften(w, e, d), hp.mod)); w.sound(e.def.occluder === false || /Glass|Vending|Computer|light/i.test(e.p) ? 'glass_hit' : 'metal_hit', e.x, e.y, 0.8, 11);
  if (n <= 0) { if (by?.body) w.tell(by.id, 'It does not leave a mark.'); return 0; }
  e.hurt = (e.hurt ?? 0) + n;
  if (e.hurt >= hp.n) wreck(w, e, by);
  return n;
}
function wreck(w: World, e: Ent, by?: Ent) {
  w.log(by?.id ?? 0, `destroyed the ${e.def.name}`); if (by?.body) w.round?.count('broken', by.id); w.sound(/Glass|light|Computer/i.test(e.p) ? 'glass_break' : 'metal_break', e.x, e.y, 1, 14);
  const { x, y } = e;
  if (/light/i.test(e.p) && !e.broken) { e.broken = true; e.on = false; e.hurt = 0; return; }
  if (e.air) { const k = at(e, w); w.gas.add(k, e.air, Infinity); }
  for (const id of w.bodies) if (w.get(id)!.body!.inside === e.id) w.get(id)!.body!.inside = 0;
  for (const id of [...(e.items ?? [])]) { const c = w.get(id); if (c) w.toFloor(c, ...scatter(w, x, y)); }
  if (e.pulledBy) { const p = w.get(e.pulledBy); if (p) p.body!.pulling = p.body!.grip = 0; }
  const k = at(e, w), door = !!e.door; w.remove(e); coreLost(w, e, by); if (door) w.gas.setOpen(k, !w.wallAt(k % w.w, Math.floor(k / w.w)));
  for (const s of e.def.hp?.drops ?? []) if (/^WeaponTurret/.test(s.id)) unfolds(w, w.create(s.id, Math.floor(x) + 0.5, Math.floor(y) + 0.5), by); else drop(w, s.id, s.min + w.rng.int(s.max - s.min + 1), x, y);
}

/** Touching something live without insulated gloves. SS14 ElectrocutionSystem. */
/** A bare hand on something live. True if it bit. */
export function jolt(w: World, a: Ent, f: number, at: { x: number; y: number }): boolean {
  const gl = w.get(a.body!.slots.gloves)?.def; if (gl?.insulated) return false; f *= gl?.conducts ?? 1; w.sound('sparks', at.x, at.y, 1, 12); w.tell(a.id, 'You feel a powerful shock!', 'warn'); w.log(a.id, 'was electrocuted'); hurtBody(w, a, { Shock: 7.5 * f }, {}); w.fall(a, 1.5 * f); return true;
}
export function shock(w: World, a: Ent, k: number, bit = 0): boolean {
  const live = [HV, MV, LV].filter((b) => (bit ? b === bit : true) && (w.under[k] & b) && w.live(k, b)); if (!live.length) return false;
  const gl = w.get(a.body!.slots.gloves)?.def; if (gl?.insulated) return false;
  const f = (live.includes(HV) ? 3 : live.includes(MV) ? 2 : 1) * (gl?.conducts ?? 1);
  w.sound('sparks', a.x, a.y, 1, 12); w.tell(a.id, 'You feel a powerful shock!', 'warn'); w.log(a.id, 'was electrocuted');
  hurtBody(w, a, { Shock: 7.5 * f }, {}); w.fall(a, 1.5 * f); return true;
}

// ---- guns -------------------------------------------------------------------------
export function roundsIn(w: World, g: Ent): number { if (g.def.gun?.cost) return Math.floor((g.charge ?? 0) / g.def.gun.cost); if (g.def.gun?.mags) return w.get(g.items?.[0] ?? 0)?.rounds ?? 0; return g.rounds ?? 0; }
const live = (p: string | undefined) => !!p && (!!PROTOS[p]?.round || !!PROTOS[p]?.bullet), usual = (e: Ent) => e.def.ammo?.proto ?? e.def.ammo?.tags.find(live);
/** The next round out of a gun, a magazine or a box, and one fewer in it. */
export function chamber(e: Ent): string | undefined { if ((e.rounds ?? 0) <= 0) return undefined; e.rounds!--; const s = e.shells; if (s?.length) { const p = s.pop()!; if (!s.length) delete e.shells; return p; } return usual(e); }
/** Puts rounds into something that takes them: one from the hand, or as many as will go from a box, half a second each. Null when neither has to do with the other. */
export function feed(w: World, a: Ent, t: Ent, from: Ent): boolean | null {
  const cap = t.def.ammo?.cap ?? 0, fits = (p: string | undefined) => live(p) && t.def.ammo!.tags.some((k) => PROTOS[p!].tags?.includes(k) || k === p), box = !!from.def.ammo && !from.def.gun; if (!cap || t === from || t.def.gun?.mags) return null; const next = box ? from.shells?.at(-1) ?? usual(from) : from.p; if (!fits(next)) return null;
  if ((t.rounds ?? 0) >= cap) { w.tell(a.id, 'It is full.'); return false; } const push = (p: string) => { (t.shells ??= []).push(p); t.rounds = (t.rounds ?? 0) + 1; w.sound('mag_in', a.x, a.y, 0.5); a.body!.invVer++; };
  if (!box) { push(from.p); w.remove(from); return true; } if (!from.rounds) { w.tell(a.id, 'That is empty.'); return false; }
  const one = (): boolean => begin(w, a, 'Loading', 0.5, () => { if (!w.get(t.id) || !w.get(from.id) || !fits(from.shells?.at(-1) ?? usual(from)) || (t.rounds ?? 0) >= cap) return; const p = chamber(from); if (!p) return; push(p); if ((t.rounds ?? 0) < cap && from.rounds) one(); }, 0, undefined, true); return one();
}
/** `target` is whoever was picked out; only a picked target is hit while lying down, as in SS14. */
export function shoot(w: World, a: Ent, ang: number, target = 0): boolean {
  const b = a.body!, g = w.get(b.hands[b.active]), gun = g?.def.gun; if (!g || !gun || b.inside || !Number.isFinite(ang) || w.tick < b.nextUse) return false;
  if (!b.seat) a.dir = dirOf(Math.cos(ang), Math.sin(ang), a.dir);
  if (b.life.genes?.includes('hulk')) { b.nextUse = w.ticks(0.5); w.tell(a.id, 'Your finger does not fit the trigger.'); return false; }
  const grip = gripOf(w, a); if (g.def.grip?.must && !grip) { b.nextUse = w.ticks(0.5); w.tell(a.id, b.pulling ? 'It takes both hands. Let go of what you are pulling.' : 'It takes both hands. Empty the other one.'); return false; }
  if (roundsIn(w, g) <= 0) { b.nextUse = w.ticks(0.5); w.sound('empty', a.x, a.y, 0.6); w.tell(a.id, gun.cost ? 'The battery is flat.' : 'It is empty.'); return false; }
  const rate = gun.mode === 'Burst' ? gun.rate : gun.rate; b.nextUse = w.tick + Math.max(1, Math.round(20 / rate));
  if (WANDS[g.p]) { g.rounds!--; b.invVer++; zap(w, a, g, ang, target); return true; }
  let proto = gun.shot;
  if (gun.cost) g.charge! -= gun.cost;
  else { const box = gun.mags ? w.get(g.items![0])! : g; const c = chamber(box); proto = c && (PROTOS[c]?.round ?? c); }
  b.invVer++;
  // Recoil opens the cone; holding fire closes it again.
  const least = Math.max(0, gun.min + (grip?.min ?? 0)), most = Math.max(least, gun.max + (grip?.max ?? 0)), cone = Math.max(least, Math.min(most, b.recoil)); b.recoil = Math.min(most, Math.max(least, b.recoil) + Math.max(0, gun.up + (grip?.up ?? 0)));
  const spread = proto ? PROTOS[proto]?.spread : undefined, bullet = PROTOS[spread?.proto ?? proto ?? '']?.bullet; if (!bullet) return false;
  // A nudge towards whoever is nearly in line, the same for everyone.
  let best = 0.12, aim = ang; for (const t of w.near(a.x, a.y, 9)) if (t.body && t !== a && !t.body.inside && t.body.life.state === 0) { const [tx, ty] = seenAt(t, b.lag), d = turn(Math.atan2(ty - a.y, tx - a.x) - ang); if (Math.abs(d) < best && clearLine(w, a.x, a.y, t.x, t.y)) { best = Math.abs(d); aim = ang + d * 0.7; } }
  const n = spread?.n ?? 1, wide = ((spread?.angle ?? 0) * Math.PI) / 180;
  w.sound(gun.cost ? 'laser' : /Shotgun/.test(g.p) ? 'shotgun' : 'gunshot', a.x, a.y, 1, 18); w.log(a.id, `fired the ${g.def.name}`);
  for (let i = 0; i < n; i++) {
    const d = aim + ((w.rng.next() - 0.5) * cone * Math.PI) / 180 + (n > 1 ? (i / (n - 1) - 0.5) * wide : 0), sp = bullet.beam ? 0 : gun.speed;
    const s = { x: a.x + Math.cos(d) * 0.4, y: a.y + Math.sin(d) * 0.4, vx: Math.cos(d) * (sp || 400), vy: Math.sin(d) * (sp || 400), left: sp ? bullet.life ?? 40 : 1, by: a.id, lag: b.lag, at: target, ...(b.zone && { zone: b.zone }), damage: bullet.damage, stamina: bullet.stamina ?? 0, ...(/^AnomalousParticle/.test(proto ?? '') ? { part: g.particle || 'Delta', ...(g.level && { damage: { Heat: 20 }, hot: true }) } : {}), ...(bullet.fire && { fire: bullet.fire }), ...(bullet.boom && { boom: bullet.boom }), ...(/^BulletGrenade/.test(proto ?? '') && { shell: proto! }), ...(bullet.digs && { digs: true }), ...(bullet.dent && { dent: true }) };
    if (sp) { w.happenings.push({ k: 'shot', x: s.x, y: s.y, a: d, d: 0, kind: bullet.stamina ? 2 : 1 }); w.shots.push(s); }
    else { const x0 = s.x, y0 = s.y; fly(w, s, 14 / 400); w.happenings.push({ k: 'shot', x: x0, y: y0, a: d, d: Math.hypot(s.x - x0, s.y - y0), kind: 3 }); }
  }
  return true;
}
const over = (t: Ent, s: World['shots'][number]) => { const [x, y] = seenAt(t, s.lag); return Math.abs(x - s.x) < 0.32 && Math.abs(y - 0.1 - s.y) < 0.42; };
/** Moves a shot in small steps so nothing is skipped. True once it has hit something. */
function fly(w: World, s: World['shots'][number], dt: number): boolean { const done = path(w, s, dt); if (done && (s.boom || s.shell)) lands(w, s); return done; }
function path(w: World, s: World['shots'][number], dt: number): boolean {
  const len = Math.hypot(s.vx, s.vy) * dt, n = Math.ceil(len / 0.15);
  for (let i = 0; i < n; i++) {
    s.x += (s.vx * dt) / n; s.y += (s.vy * dt) / n; const tx = Math.floor(s.x), ty = Math.floor(s.y);
    if (!w.inside(tx, ty)) return true;
    if (w.fleeting.size) for (const q of w.on(tx, ty)) if (w.get(q)!.p === 'WallForce') return true;
    const kind = w.wallAt(tx, ty), k = w.at(tx, ty);
    if (s.hex) { if (hexThing(w, s)) return true; const d = w.doorAt(tx, ty); if (kind || (d && d.door!.state !== DOOR.open)) { hexTile(w, s, k, kind ? undefined : d); return true; } }
    if (kind === 1 || kind === 2 || (kind === 3 && w.rng.chance(0.08))) { if (s.digs && /^AsteroidRock/.test(w.wallId(k) ?? '')) hurtTile(w, k, { Structural: 9999 }, w.get(s.by)); else hurtTile(w, k, s.damage, w.get(s.own ?? s.by)); return true; }
    for (const id of w.anomalies) { const q = w.get(id); if (q && s.part && Math.hypot(q.x - s.x, q.y - s.y) < 0.5) { struck(w, q, s.part, w.get(s.by)); return true; } }
    for (const id of w.artifacts) { const q = w.get(id); if (q && Math.hypot(q.x - s.x, q.y - s.y) < 0.45) { if (s.part) poke(w, q, 'particle'); else { if (s.stamina) poke(w, q, 'stamina'); bruise(w, q, s.damage, w.get(s.by), Math.hypot(s.vx, s.vy) > 300); } return true; } }
    const d = w.doorAt(tx, ty); if (d && (d.door!.state === DOOR.closed || d.door!.state === DOOR.closing)) { hurtThing(w, d, s.damage, w.get(s.by)); return true; }
    for (const t of w.near(s.x, s.y, 0.5 + s.lag * 0.25)) if (t.body && t.id !== s.by && over(t, s) && !t.body.inside && !((t.body.phase ?? 0) > w.tick) && t.body.beast !== 'revenant' && t.body.beast !== 'blob' && (t.id === s.at || (t.body.downUntil <= w.tick && t.body.life.state === 0))) { if (s.hex) { hexBody(w, s, t); return true; }
      hurtBody(w, t, s.damage, { by: w.get(s.own ?? s.by), stamina: s.stamina, part: landing(w, t, s.zone ?? 'chest', shotOdds) }); if (s.dent) t.body.dent = dentFor(w); if (s.fire) lands(w, { ...s, boom: undefined, shell: undefined }, t); w.sound(s.stamina ? 'sear' : 'bullet_hit', t.x, t.y, 0.8); w.log(s.by, `shot ${t.body.name}`); return true;
    } else if (!t.body && !t.holder && !t.def.item && ((t.locker && !t.locker.open) || t.p === 'Decoy' || (/^WeaponTurret/.test(t.p) && t.id !== s.by) || (t.id === s.at && !!t.def.hp)) && Math.floor(t.x) === tx && Math.floor(t.y) === ty) { hurtThing(w, t, s.damage, w.get(s.by)); return true; }
  }
  return false;
}
export function shotTick(w: World) {
  if (w.shots.length) w.shots = w.shots.filter((s) => !fly(w, s, DT) && --s.left > 0);
  for (const set of [w.bodies, w.beasts]) for (const id of set) {
    const e = w.get(id)!, b = e.body!; if (b.recoil > 0) b.recoil = Math.max(0, b.recoil - (w.get(b.hands[b.active])?.def.gun?.down ?? 20) * DT);
    b.trail.push([e.x, e.y]); if (b.trail.length > MAX_LAG) b.trail.shift();
    if (!b.aim && !b.queued) continue;
    if (b.life.state || b.downUntil > w.tick) { b.aim = b.queued = null; continue; }
    const q = b.queued; if (q && w.tick >= b.nextUse) { b.queued = null; if (w.tick <= q.until) attack(w, e, q); }
    if (b.aim) hold(w, e);
  }
}
/** Swaps a magazine, loads shells, or says why not. */
export function load(w: World, a: Ent, gun: Ent, held: Ent): boolean {
  const g = gun.def.gun!; const tags = held.def.tags ?? [];
  if (g.mags && held.def.ammo && g.mags.some((t) => tags.includes(t))) { const old = w.get(gun.items![0]); if (old) w.toFloor(old, ...scatter(w, a.x, a.y)); w.put(held, gun, 'mag'); if (old) w.put(old, a, HANDS[a.body!.active]); w.sound('mag_in', a.x, a.y, 0.7); a.body!.invVer++; return true; }
  { const did = feed(w, a, gun, held); if (did != null) return did; }
  w.tell(a.id, 'That does not fit.'); return false;
}

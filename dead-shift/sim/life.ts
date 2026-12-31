// What keeps a person alive, and what stops them. Every number is SS14's; the constants
// below name the prototype or component they come from. Bots and players share all of it.
import { ache, fracture, lame, unhandy } from './surgery.ts';
import type { Cut } from './surgery.ts';
import { ORGANS, draws, failed, glare, inhale, jolt, labour, weak } from './organs.ts';
import type { Organ } from './organs.ts';
import { fester, illness } from './virus.ts';
import type { Ill } from './virus.ts';
import { express } from './genes.ts';
import { onSuit, sealed, suitOf } from './exosuit.ts';
import { heldBy } from './grips.ts';
import visitors from '../content/ours/visitors.json' with { type: 'json' };
import { uncover } from './gifts.ts';
import { tucked } from './morph.ts';
import { wisp } from './revenant.ts';
import { called, felled, kindOf, noise, riled } from './beasts.ts';
import { METAL, hovers, limits } from './silicon.ts';
import { KITCHEN, MODS } from './content.ts';
import { Z, shamble, sicken } from './zombie.ts';
import type { Hurt } from './content.ts';
import { digest, hungrySpeed, spill } from './food.ts';
import { metabolise } from './chem.ts';
import { SHARE } from './allies.ts';
import { shellOf, unmask } from './contraband.ts';
import { clearLine } from './actions.ts';
import { mourned } from './artifact.ts';
import { rotten, spoil } from './rot.ts';
import { AMMONIA, CO2, G, N2O, O2, PLASMA, R, TRITIUM, CELL, heatCap, pour, mix, pressureOf, total } from './gas.ts';
import type { Mix } from './gas.ts';
import { DT, TICK_RATE } from './move.ts';
import { landed, landing, legs } from './limbs.ts';
import { behind } from './shields.ts';
import type { Part } from './limbs.ts';
import type { Ent, World } from './world.ts';

export const BRUTE = ['Blunt', 'Slash', 'Piercing'], BURN = ['Heat', 'Cold', 'Shock', 'Caustic'];
export const CRIT = 100, DEAD = 200; // MobThresholds
export const BLOOD = 600; // units
export const ALIVE = 0, IN_CRIT = 1, IS_DEAD = 2;
export interface Life {
  dmg: Hurt; state: 0 | 1 | 2; stam: number; stamAt: number; stunned: boolean;
  /** Seconds spent going off since they died: sim/rot.ts. */ decay?: number;
  blood: number; bleed: number; breath: number; choking: boolean; temp: number; fire: number; burning: boolean;
  internals: boolean; hurtAt: number; diedAt: number; alerts: string[]; /** Who last hurt them. */ byId?: number; asleep: number; gasp: number; by: string; foe: string;
  /** Hunger and thirst, what is still in the stomach, and how drunk. */
  food: number; water: number; gut: Record<string, number>; drunk: number;
  /** Drugs in the blood, and what they are doing: how fast they walk, drowsy, seeing colours, dazzled, struck dumb, past feeling pain. */
  chem: Record<string, number>; quick: number; drowsy: number; trip: number; dazed: number; mute: number; numb: number;
  /** Broken bones (2 once bound) and a torn vessel, an operation under way, no brain left to restart. */ sore?: Record<string, number>; /** What each part has taken, which are gone, and which are metal. */ parts?: Partial<Record<Part, number>>; lost?: Part[]; iron?: Part[]; cut?: Cut; hollow?: boolean; /** How worn each organ is: 100 has stopped, 101 is not there. */ organ?: Partial<Record<Organ, number>>; /** An illness, the strains they are safe from, genes awake and genes asleep. */ ill?: Ill; proof?: number[]; genes?: string[]; seeds?: string[];
  /** Up again after dying; carrying what does that, and from which tick it bites; safe from it. */ zombie?: boolean; rot?: { at: number; first: boolean; told?: boolean }; immune?: boolean;
}
export const newLife = (): Life => ({ dmg: {}, state: 0, stam: 0, stamAt: 0, stunned: false, blood: BLOOD, bleed: 0, breath: 5, choking: false, temp: 310.15, fire: 0, burning: false, internals: false, hurtAt: -999, diedAt: 0, alerts: [], asleep: 0, gasp: 0, by: '', foe: '', food: KITCHEN.hunger.start[1], water: KITCHEN.thirst.start[1], gut: {}, drunk: 0, chem: {}, quick: 1, drowsy: 0, trip: 0, dazed: 0, mute: 0, numb: 0 });
export const sum = (h: Hurt, types?: string[]) => { let n = 0; for (const k in h) if (!types || types.includes(k)) n += h[k]; return n; };
export const wounds = (e: Ent) => sum(e.body!.life.dmg);

const WORN = ['outer', 'head', 'jumpsuit', 'gloves', 'shoes', 'mask', 'eyes', 'neck'];
export const armourOf = (w: World, e: Ent): Hurt[] => WORN.map((s) => w.get(e.body!.slots[s])?.def.armor).filter((a) => !!a) as Hurt[];
/** Armour multiplies damage by type, one worn piece after another. */
export function armoured(w: World, e: Ent, d: Hurt): Hurt {
  const out: Hurt = { ...d };
  for (const s of WORN) { const a = w.get(e.body!.slots[s])?.def.armor; if (a) for (const k in out) if (a[k] != null) out[k] *= a[k]; }
  return out;
}
/** How a kind of damage opens or closes wounds. DamageModifierSet BloodlossHuman. */
const BLEEDS: Hurt = { Blunt: 0.08, Slash: 0.25, Piercing: 0.2, Heat: -0.5 };

export interface HurtOpt { by?: Ent; armour?: boolean; quiet?: boolean; jolt?: boolean; stamina?: number; /** The part it was aimed at and landed on; blasts land anywhere. */ part?: Part; blast?: boolean }
/** The only way anybody gets hurt. Returns the damage that got through. */
export function hurtBody(w: World, e: Ent, d: Hurt, o: HurtOpt = {}): number {
  const b = e.body!, l = b.life; if (b.wits?.host) { const h = w.get(b.wits.host); return h?.body && !b.inside ? hurtBody(w, h, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v * SHARE])), { armour: false, by: o.by, quiet: o.quiet }) : 0; } if (b.inside > 0 && shellOf(w.get(b.inside)) === 'decoy' && !o.quiet) unmask(w, w.get(b.inside)!); if (b.beast === 'revenant') return wisp(w, e, d); if (b.beast === 'blob' || b.wits?.rod || tucked(w, e)) return 0; if (b.phase && b.phase > w.tick) return 0;
  { const m = !o.quiet && o.armour !== false && !b.inside ? suitOf(w, e) : undefined; if (m) { d = onSuit(w, m, d, o.by); o = { ...o, stamina: 0 }; } }
  if (o.by?.body?.mild && o.by !== e && !l.zombie) { w.tell(o.by.id, visitors.say.harm, 'warn'); return 0; } if (b.cloak && !o.quiet) uncover(w, e);
  if (b.bones) d = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v * ((visitors.skeleton.mod as Hurt)[k] ?? 1)]));
  const metal = !!b.chassis; if (metal) d = Object.fromEntries(Object.entries(d).filter(([k]) => METAL.has(k)));
  if (b.shell) d = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v * b.shell!]));
  if (l.zombie) d = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v * (MODS.Zombie?.coef[k] ?? 1)]));
  const k = kindOf(e); if (k?.mod) d = Object.fromEntries(Object.entries(d).map(([q, v]) => [q, v * (MODS[k.mod!]?.coef[q] ?? 1)]));
  if (k?.coef) d = Object.fromEntries(Object.entries(d).map(([q, v]) => [q, v > 0 ? v * (k.coef![q] ?? 1) : v]));
  if (l.genes?.includes('fire') && d.Heat! > 0) d = { ...d, Heat: d.Heat! / 2 };
  if (o.armour !== false && !o.quiet && !b.inside && !b.beast && !b.chassis) d = behind(w, e, d);
  const got = o.armour === false ? d : armoured(w, e, d); let n = 0, bleed = 0;
  for (const k in got) { const v = got[k]; if (!v || k === 'Structural') continue; // flesh is not a wall
    l.dmg[k] = Math.max(0, (l.dmg[k] ?? 0) + v); if (v > 0) { n += v; bleed += metal || l.zombie || b.bones ? 0 : v * (BLEEDS[k] ?? 0); } }
  if (n > 0) {
    l.hurtAt = w.tick;
    if (o.by?.body && o.by !== e && !o.quiet) { l.byId = o.by.id; o.by.body.foe = e.id; o.by.body.foeAt = w.tick; b.foe = o.by.id; b.foeAt = w.tick; if (kindOf(e)) riled(w, e, o.by); else w.round?.count('hurt', o.by.id, n); }
    if (o.by) { l.by = o.by.body ? w.nameOf(o.by) : o.by.def.name; b.hitAt = w.tick; l.foe = o.by.body && Math.hypot(o.by.x - e.x, o.by.y - e.y) < 12 && clearLine(w, e.x, e.y, o.by.x, o.by.y) ? w.nameOf(o.by) : ''; }
    if (l.state !== IS_DEAD && !o.quiet) l.bleed = Math.min(10, Math.max(0, l.bleed + bleed));
    // SS14: a big enough blow can open a wound at once.
    if (!o.quiet && bleed > 0 && w.rng.chance(Math.min(1, n / 25) * 0.2)) l.bleed = Math.min(10, l.bleed + 1);
    if (b.doing?.brittle && n >= 1 && (!o.quiet || o.jolt)) // SS14: suffocating, burning and bleeding do not make you fumble; blows and pressure do
      stopDoing(w, e, 'Interrupted.');
    if (!o.quiet) { const k = o.part ?? landing(w, e, 'chest', 0); fracture(w, e, got, k); jolt(w, e, got); landed(w, e, k, got, o.by, o.blast); }
    if (!o.quiet) w.happenings.push({ k: 'hit', id: e.id, kind: Object.entries(got).filter(([k]) => k !== 'Structural').sort((x, y) => y[1] - x[1])[0]?.[0] ?? '' });
  }
  if (o.stamina && !metal) tire(w, e, o.stamina);
  judge(w, e);
  return n;
}
export function heal(w: World, e: Ent, d: Hurt) { const l = e.body!.life; for (const k in d) if (d[k] < 0 && l.dmg[k]) l.dmg[k] = Math.max(0, l.dmg[k] + d[k]); judge(w, e); }

export function tire(w: World, e: Ent, n: number) {
  const l = e.body!.life; if (l.state || e.body!.slots._mech || kindOf(e)?.steady || l.genes?.includes('hulk')) return;
  l.stam = Math.min(100, l.stam + n); l.stamAt = w.tick;
  if (l.stam >= 100 && !l.stunned) { l.stunned = true; w.fall(e, 6); w.tell(e.id, 'Your legs give out.', 'warn'); }
}

function judge(w: World, e: Ent) {
  const l = e.body!.life, n = wounds(e);
  if (l.state === IS_DEAD) return;
  const k = kindOf(e); if (n >= (k ? k.dead : e.body!.chassis ? limits(e)[1] : DEAD)) return die(w, e);
  const now = n >= (k ? k.crit : e.body!.chassis ? limits(e)[0] : CRIT) ? IN_CRIT : ALIVE;
  if (now === l.state) return;
  l.state = now;
  if (now) { w.fall(e, 0.1); w.sound('thud', e.x, e.y, 0.7); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'collapses.', x: e.x, y: e.y }); w.log(e.id, 'fell into a critical state'); }
  else w.tell(e.id, 'You come round.');
  e.body!.lookVer++;
}
export function die(w: World, e: Ent) {
  const l = e.body!.life; if (l.state === IS_DEAD) return;
  w.fall(e, 0.1);
  l.state = IS_DEAD; l.diedAt = w.tick; const by = l.byId && w.tick - l.hurtAt < 2400 ? w.get(l.byId) : undefined, beast = kindOf(e); if (beast) { l.alerts = []; e.body!.lookVer++; w.happenings.push({ k: 'emote', who: e.id, name: e.body!.name, text: beast.small ? 'goes still.' : 'drops and stops moving.', x: e.x, y: e.y }); noise(w, e, 0.9); w.log(e.id, `died${l.by ? `; last hurt by ${l.by}` : ''}`); return felled(w, e); } if (by) w.round?.count('kills', by.id); w.round?.moment(`${e.body!.name} died${by ? `, last hurt by ${called(by)}` : ''}.`, true); l.alerts = []; l.internals = false; l.stam = 0; l.stunned = false; e.body!.lookVer++;
  w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: e.body!.chassis ? 'sparks, slumps and goes dark.' : 'seizes up and falls limp, eyes dead and lifeless.', x: e.x, y: e.y });
  mourned(w, e.x, e.y); w.sound(e.body!.chassis ? 'sparks' : 'deathgasp', e.x, e.y, 0.8);
  w.log(e.id, `died (${Object.entries(l.dmg).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}${l.by ? `; last hurt by ${l.by}` : ''})`);
}
export function revive(w: World, e: Ent): boolean {
  const l = e.body!.life; if (l.state !== IS_DEAD || l.hollow || l.lost?.includes('head') || rotten(l) || e.body!.ash || e.body!.beast || wounds(e) >= (e.body!.chassis ? limits(e)[0] : DEAD)) return false;
  l.state = wounds(e) >= CRIT ? IN_CRIT : ALIVE; l.breath = 5; l.burning = false; l.fire = 0; l.bleed = Math.min(l.bleed, 2); e.body!.lookVer++; w.log(e.id, 'was brought back'); return true;
}

/** Slower when badly hurt or worn out, or in a heavy suit. */
export function limp(w: World, e: Ent): number {
  const b = e.body!, l = b.life, n = wounds(e);
  if (l.zombie) return Z.speed * legs(e) * (n >= 80 ? 0.5 : n >= 60 ? 0.7 : 1);
  let f = l.numb > w.tick ? 1 : n >= 80 ? 0.5 : n >= 60 ? 0.7 : 1; f *= l.quick * lame(e) * legs(e) * (l.genes?.includes('quick') ? 1.1 : 1);
  f *= l.stam >= 80 ? 0.5 : l.stam >= 60 ? 0.7 : 1;
  f *= l.temp < 260 ? 0.7 : l.temp < 280 ? 0.8 : l.temp < 293 ? 0.9 : 1;
  f *= hungrySpeed(l);
  for (const s of ['outer', 'shoes', 'head']) f *= w.get(b.slots[s])?.def.speed ?? 1; for (const h of b.hands) f *= w.get(h)?.def.drag ?? 1;
  return f;
}

// ---- breathing apparatus ------------------------------------------------------
export function tankOf(w: World, e: Ent): Ent | undefined {
  const b = e.body!; for (const id of [b.slots.suitstorage, b.slots.belt, b.slots.back, b.slots.pocket1, b.slots.pocket2, ...b.hands]) { const t = w.get(id); if (t?.def.tank && t.air && total(t.air.m) > 1e-4) return t; } return undefined;
}
export const masked = (w: World, e: Ent) => ['mask', 'head'].some((s) => w.get(e.body!.slots[s])?.def.breath);
export function toggleInternals(w: World, e: Ent): boolean {
  const l = e.body!.life;
  if (l.internals) { l.internals = false; w.sound('hiss', e.x, e.y, 0.3, 5); return true; }
  if (!masked(w, e)) { w.tell(e.id, 'You need a breath mask on. There is one in every survival box.', 'warn'); return false; }
  if (!tankOf(w, e)) { w.tell(e.id, 'You need a gas tank on your belt, back, pocket or in your hand.', 'warn'); return false; }
  l.internals = true; w.sound('hiss', e.x, e.y, 0.4, 5); return true;
}

/** The air around someone. Lockers and suits do not change it, only what it does. */
export const tileOf = (w: World, e: Ent) => w.at(Math.min(w.w - 1, Math.max(0, Math.floor(e.x))), Math.min(w.h - 1, Math.max(0, Math.floor(e.y))));
const partial = (x: Mix, g: number) => (x.m[g] * R * x.t) / x.v;

function breathe(w: World, e: Ent) {
  const l = e.body!.life, k = tileOf(w, e);
  l.breath = Math.max(-2, l.breath - (l.genes?.includes('lungs') ? 0.7 : 2));
  if (l.state === ALIVE) {
    const air = w.gas.at(k); let tank: Ent | undefined;
    if (l.internals) { tank = masked(w, e) ? tankOf(w, e) : undefined; if (!tank) { l.internals = false; w.tell(e.id, 'Your air supply has run out!', 'warn'); } }
    const lungs = mix(0.5);
    if (tank) { const out = tank.def.tank!.out, n = Math.min(total(tank.air!.m), (out * 0.5) / (R * tank.air!.t)); pour(tank.air!, lungs, n); lungs.t = tank.air!.t; if (pressureOf(tank.air!) < 30 && w.tick % 160 < 40) w.tell(e.id, 'Your tank is nearly empty.', 'warn'); }
    else {
      pour(air, lungs, (total(air.m) * 0.5) / CELL); lungs.t = air.t;
      if (total(lungs.m) > 0) { const used = lungs.m[O2] * 0.4; w.gas.moles[k * G + O2] = Math.max(0, w.gas.moles[k * G + O2] - used); w.gas.moles[k * G + CO2] += used; }
    }
    // Lungs work on how much of a gas there is per breath: 16 kPa of oxygen is enough.
    l.breath = Math.min(5, l.breath + 4 * Math.min(1, partial(lungs, O2) / 16) * draws(l));
    const toxin = partial(lungs, PLASMA) + partial(lungs, TRITIUM), nh3 = partial(lungs, AMMONIA), co2 = partial(lungs, CO2), n2o = partial(lungs, N2O);
    if (toxin > 0.4) hurtBody(w, e, { Poison: Math.min(6, 1 + toxin * 0.25) }, { armour: false, quiet: true });
    if (nh3 > 1) hurtBody(w, e, { Poison: Math.min(3, nh3 * 0.2) }, { armour: false, quiet: true });
    if (co2 > 7) hurtBody(w, e, { Asphyxiation: Math.min(4, co2 * 0.15) }, { armour: false, quiet: true });
    if (n2o > 4) { l.asleep = w.ticks(4); w.fall(e, 4); } else if (n2o > 1 && w.rng.chance(0.3)) w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'giggles.', x: e.x, y: e.y });
    flag(l, 'toxin', toxin > 0.4 || nh3 > 1); inhale(w, e, toxin, tank ? 0 : lungs.t);
  }
  const was = l.choking; l.choking = l.breath < 0;
  if (l.choking) {
    hurtBody(w, e, { Asphyxiation: 1 }, { armour: false, quiet: true });
    if (l.state === ALIVE && w.tick >= l.gasp) { l.gasp = w.ticks(8); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'gasps!', x: e.x, y: e.y }); if (!was) w.tell(e.id, 'You cannot breathe!', 'warn'); }
  } else if (heldBy(w, e)?.body!.grip !== 2) heal(w, e, { Asphyxiation: -1 });
}

// ---- pressure and heat ----------------------------------------------------------
function pressure(w: World, e: Ent, p: number) {
  const b = e.body!, l = b.life; let low = 1000, high = 0, lowAdd = 1e9, highAdd = 1e9;
  for (const s of ['head', 'outer']) { const q = w.get(b.slots[s])?.def.pressure ?? { low: 1, high: 1, lowAdd: 0, highAdd: 0 }; low = Math.min(low, q.low); high = Math.max(high, q.high); lowAdd = Math.min(lowAdd, q.lowAdd); highAdd = Math.min(highAdd, q.highAdd); }
  const felt = p < 101.325 ? Math.min(101.325, (Math.max(p, 1) + lowAdd) * low) : Math.max(101.325, (p + highAdd) * high);
  let level = 0;
  if (felt <= 20) { hurtBody(w, e, { Blunt: 2, Heat: 0.4 }, { armour: false, quiet: true, jolt: true }); level = -2; }
  else if (felt <= 50) level = -1;
  else if (felt >= 550) { const s = Math.min((felt / 550 - 1) * 4, 4); hurtBody(w, e, { Blunt: 0.5 * s, Heat: 0.1 * s }, { armour: false, quiet: true, jolt: true }); level = 2; }
  else if (felt >= 385) level = 1;
  flag(l, 'lowpressure', level === -1); flag(l, 'lowpressure2', level === -2); flag(l, 'highpressure', level === 1); flag(l, 'highpressure2', level === 2);
}
export const shield = (w: World, e: Ent) => WORN.reduce((f, s) => f * (w.get(e.body!.slots[s])?.def.insulation ?? 1), 1);
const BODY_HEAT = 3000 * 70;
function warmth(w: World, e: Ent, k: number) {
  const l = e.body!.life, c = heatCap(w.gas.moles, k * G);
  if (c > 1) { const dT = w.gas.temp[k] - l.temp; l.temp += (dT * 0.1 * ((c * BODY_HEAT) / (c + BODY_HEAT)) * shield(w, e)) / BODY_HEAT; }
  if (l.burning) l.temp += (37500 * l.fire * shield(w, e)) / BODY_HEAT;
  if (l.state !== IS_DEAD) { const off = 310.15 - l.temp, most = (500 + (Math.abs(off) > 2 ? 2800 : 0)) / BODY_HEAT; l.temp += Math.max(-most, Math.min(most, off)); }
  l.temp = Math.max(2.7, Math.min(l.temp, 2000)); if (l.state === IS_DEAD) return; // the dead only warm or cool
  const cap = (d: number) => (16 / (1 + Math.exp(-0.005 * d))) - 8;
  if (l.temp >= 316.15) hurtBody(w, e, { Heat: Math.min(8, cap(l.temp - 316.15)) * 1.5 }, { armour: false, quiet: true });
  if (l.temp <= 273.15 && !l.genes?.includes('cold')) hurtBody(w, e, { Cold: Math.min(8, Math.sqrt(((273.15 - l.temp) * 64) / 273.15)) * 0.1 }, { armour: false, quiet: true });
  flag(l, 'hot', l.temp >= 313.5); flag(l, 'cold', l.temp <= 288);
}

export function setAlight(w: World, e: Ent, stacks: number) {
  const l = e.body!.life; l.fire = Math.min(10, l.fire + stacks);
  if (!l.burning && l.fire > 0) { l.fire = Math.max(2, l.fire); l.burning = true; e.body!.lookVer++; w.sound('ignite', e.x, e.y, 0.7); w.tell(e.id, 'You are on fire! Drop and roll.', 'warn'); w.log(e.id, 'caught fire'); }
}
export function putOut(w: World, e: Ent) { const l = e.body!.life; if (!l.burning) return; l.burning = false; l.fire = 0; e.body!.lookVer++; w.sound('hiss', e.x, e.y, 0.5); }
/** Stop, drop and roll: fire dies 15 times as fast for two seconds. */
export function roll(w: World, e: Ent): boolean {
  const l = e.body!.life; if (!l.burning || l.state) return false;
  w.fall(e, 2, true); l.asleep = 0; e.body!.resistAt = w.ticks(2); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'rolls on the floor, trying to put themselves out!', x: e.x, y: e.y }); return true;
}
function flames(w: World, e: Ent, k: number) {
  const l = e.body!.life, g = w.gas;
  if (g.fire[k] && g.temp[k] > 373.15) { const s = Math.log2((g.temp[k] - 373.15) / 100 + 1) ; if (s > l.fire || !l.burning) setAlight(w, e, Math.max(0.5, Math.min(3, s))); }
  if (!l.burning) return;
  const roll = e.body!.resistAt > w.tick && e.body!.downUntil > w.tick;
  l.fire -= 0.1 * (roll ? 15 : 1);
  if (l.fire <= 0 || g.moles[k * G + O2] < 1) return putOut(w, e);
  const proof = ['outer', 'head'].reduce((f, s) => f * (1 - (w.get(e.body!.slots[s])?.def.fireproof ?? 0)), 1);
  hurtBody(w, e, { Heat: 1.5 * l.fire * proof }, { quiet: true });
  g.ignite(k, 700);
}
function flag(l: Life, a: string, on: boolean) { const i = l.alerts.indexOf(a); if (on && i < 0) l.alerts.push(a); else if (!on && i >= 0) l.alerts.splice(i, 1); }

/** Everything a body does by itself. Bodies take turns so no tick does all of them. */
export function live(w: World, e: Ent) {
  const b = e.body!, l = b.life, t = w.tick + e.id * 7;
  if (b.chassis) return; // no lungs, no blood, no stomach: silicon.ts looks after the battery
  const beast = kindOf(e), snug = sealed(w, e); if (snug) { l.breath = 5; l.choking = false; } if (beast && l.state !== IS_DEAD) {
    if (t % TICK_RATE === 0) {
      const k = tileOf(w, e); if (!beast.vacuum && !snug) { pressure(w, e, w.gas.pressure(k)); warmth(w, e, k); } if (beast.side !== 'fish') flames(w, e, k); if (wounds(e) >= beast.dead) return;
      metabolise(w, e, l, (a, on) => flag(l, a, on)); flag(l, 'fire', l.burning); flag(l, 'nogravity', !beast.flies && w.adrift(e.x, e.y)); l.bleed = Math.max(0, l.bleed - 0.5); if (l.bleed > 0 && t % (3 * TICK_RATE) === 0) spill(w, e.x, e.y, { Blood: Math.min(2, l.bleed) });
    }
    if (!beast.vacuum && !snug && t % (2 * TICK_RATE) === 0) breathe(w, e); if (l.stam > 0 && w.tick - l.stamAt > 3 * TICK_RATE) { l.stam = Math.max(0, l.stam - 3 * DT * (l.stunned ? 5 : 1)); if (!l.stam) l.stunned = false; } return;
  }
  if (l.stam > 0 && w.tick - l.stamAt > 3 * TICK_RATE) { l.stam = Math.max(0, l.stam - 3 * DT * (l.stunned ? 5 : 1)); if (!l.stam) l.stunned = false; }
  if (l.rot && t % TICK_RATE === 0) { sicken(w, e); if (l.zombie) return; }
  if (l.zombie && l.state !== IS_DEAD) { if (t % TICK_RATE === 0) { flames(w, e, tileOf(w, e)); shamble(w, e); flag(l, 'fire', l.burning); } return; }
  if (l.state === IS_DEAD) { if (t % TICK_RATE === 0) { const k = tileOf(w, e); if (l.burning) flames(w, e, k); if (!b.inside) warmth(w, e, k); spoil(w, e); } return; } if (l.decay) l.decay = undefined;
  if (t % TICK_RATE === 0) {
    const k = tileOf(w, e), p = w.gas.pressure(k);
    pressure(w, e, p); warmth(w, e, k); flames(w, e, k);
    if (l.state === ALIVE && w.tick - l.hurtAt > 5 * TICK_RATE && wounds(e) > 0) heal(w, e, { Blunt: -0.05, Slash: -0.05, Piercing: -0.05, Heat: -0.07, Cold: -0.07, Shock: -0.07 });
    digest(w, e, l, (a, on) => flag(l, a, on)); if (l.ill) fester(w, e, l); if (l.genes) express(w, e, l); flag(l, 'broken', !!l.sore && Object.keys(l.sore).some((k) => k !== 'vein')); flag(l, 'inner', !!l.sore?.vein); flag(l, 'organ', !!l.organ && ['heart', 'lungs', 'liver'].some((k) => weak(l, k as Organ))); flag(l, 'failing', !!l.organ && ORGANS.some((k) => failed(l, k))); flag(l, 'blur', weak(l, 'eyes')); flag(l, 'blind', failed(l, 'eyes')); flag(l, 'ill', !!illness(w, e));
    flag(l, 'fire', l.burning); flag(l, 'breath', l.choking); flag(l, 'bleed', l.bleed > 0.5); flag(l, 'blood', l.blood < BLOOD * 0.9); flag(l, 'nogravity', !hovers(e) && (w.floaty || w.adrift(e.x, e.y))); flag(l, 'internals', l.internals);
  }
  if (b.bones) { l.bleed = 0; l.food = Math.max(l.food, 60); l.water = Math.max(l.water, 60); return; } if (t % (2 * TICK_RATE) === 0) breathe(w, e);
  if (t % (3 * TICK_RATE) === 0) {
    ache(w, e); labour(w, e); if (l.bleed > 0) { l.blood = Math.max(0, l.blood - l.bleed); spill(w, e.x, e.y, { Blood: l.bleed }); l.bleed = Math.max(0, l.bleed - 0.33); w.happenings.push({ k: 'hit', id: e.id, kind: 'Drip' }); }
    else l.blood = Math.min(BLOOD, l.blood + 1);
    const f = l.blood / BLOOD;
    if (f < 0.9) hurtBody(w, e, { Bloodloss: 0.5 / (0.1 + f) }, { armour: false, quiet: true }); else heal(w, e, { Bloodloss: -f });
  }
}

// ---- things that take a moment -----------------------------------------------------
export function begin(w: World, e: Ent, label: string, sec: number, done: () => void, target = 0, sound?: string, brittle = false) {
  const b = e.body!;
  if (sec <= 0) { done(); return true; }
  if (b.doing) return false; { const t = w.get(b.hands[b.active]); if (t?.on && t.def.tool?.includes('Welding')) glare(w, e, sec); } sec *= unhandy(e);
  b.doing = { label, from: w.tick, until: w.ticks(sec), x: e.x, y: e.y, item: b.hands[b.active], target, sound, done, brittle };
  if (sound) w.sound(sound, e.x, e.y, 0.5, 8);
  return true;
}
export function stopDoing(w: World, e: Ent, why?: string) { if (!e.body!.doing) return; e.body!.doing = null; if (why) w.tell(e.id, why); }
export function carryOn(w: World, e: Ent) {
  const b = e.body!, d = b.doing; if (!d) return;
  const t = d.target ? w.get(d.target) : undefined;
  if (l_down(w, e) || Math.hypot(e.x - d.x, e.y - d.y) > 0.3 || b.hands[b.active] !== d.item || (d.target && (!t || Math.hypot(w.owner(t).x - e.x, w.owner(t).y - e.y) > (b.life.genes?.includes('far') && !t.body ? 8 : 2.2)))) return stopDoing(w, e, 'Interrupted.');
  if (d.sound && (w.tick - d.from) % 40 === 39 && d.until - w.tick > 15) w.sound(d.sound, e.x, e.y, 0.45, 8);
  if (w.tick >= d.until) { b.doing = null; d.done(); }
}
const l_down = (w: World, e: Ent) => e.body!.life.state > 0 || e.body!.downUntil > w.tick;

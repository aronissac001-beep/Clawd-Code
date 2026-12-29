// Health: body parts, wounds, blood, downed and death (doc 4.6, 4.8). Owner F. Provisional API.
//
// col.hp (C2 json) = { parts: [6 part HP, PART_IDS order], blood (x FIX), wounds: [Wound], taint
// (0..100 x FIX), illness: null | { id, sev }, down?: bool, dead?: bool }.
// Wound = { part, kind, dmg, bleed (blood x FIX lost per hour), tended (0-100), infected (0-100), age (ticks) }.
// Damage goes through damage(); death through kill(), which ends the job (E's endJob, reason
// 'death'), runs BUS.kill and emits `died`. The corpse item, Chronicle line and grave come from
// the subscribers (E items, K chronicle) through BUS.kill, so this file imports neither.
// Stage 1b ("simple health", no Medicine yet): bleeding, downed, death; wounds clot by themselves
// after HEALTH.clotH hours; an hour in bed tends them (quality bedTendPct); in bed every part heals
// 1 HP per healH hours (the matching wound shrinks with it); blood returns while nothing bleeds;
// starving (food 0, with needs on) bleeds blood away (death cause 'starvation'). Downed colonists
// are carried to a bed by the Care giver's Rescue job (work/givers/care.js) and rest there
// (needjobs.js bedrest). hp.bedT counts ticks in bed (json, saved).
// Stage 2 (people stage '2'; tuning js/data/needs.js PEOPLE.health):
//   Tending   tend(s, doctor, patient, med) (E's Care giver; also an hour of bed rest at 30%): quality =
//             Medicine speed% x medicine (none 50, bandage 75, poultice 100, salve 130) x infirmary
//             (+15 in an infirmary room) / 100, capped at 100; stops bleeding; w.lt = the tick.
//   Infection a cut, stab, bite or burn wound reaching infectH (12) hours rolls once: untended it
//             always infects; tended at quality q it infects when a hash of (colonist, wound, tick) %
//             100 < tendedSafePct - q. Infection grows infectPerDay a day unless the wound was tended
//             (or lain in bed) within tendDayH hours, when it falls tendedCurePerDay; at 100 it kills.
//   Grey Taint Hollow blows taint (taintChancePct, hashed): hp.taint rises taintPerDay a day (100 in
//             3 days) while they are up; in bed it falls taintBedPerDay, and within taintRestR of a
//             lit Great fire taintRestPerDay (a tainted colonist goes to bed rest: hurt()).
//             At 100 the colonist dies of it, leaving a corpse (death.js turn; no Husk since v0.5.3) unless Hollow-Touched
//             (once: the taint lets go).
//   Illness   hp.illness = { id, sev, imm } (x FIX): incidents call infect(s, col, id); severity and
//             immunity grow a day (bed rest slows severity); immunity 100 cures, severity 100 kills;
//             Grey Cough spreads to those who sleep in the same room (at midnight).
//   Cold      Warmth at 0: a frost wound every frostEveryH hours (hypothermia).
//   Healing   x2 in an infirmary; 'hp.heal' (Delicate +20%) shortens the heal step.
//   Unbroken  (Melee 20 perk) the first lethal blow of each raid leaves them at 1 HP.
//   Ember Hands (Medicine 20 perk) once a game day the healer stops every bleed of a colonist whose blood
//             is below emberHandsBlood, within emberHandsR tiles (s.colony.people.emberHands [[id, day]]).
//   Scars     a wound of scarDmg+ that heals away leaves a scar scarPct of the time (hashed): hp.scars =
//             [part], each -scarWorkPct work speed (skills.workSpeed), a `scarred` event for the log.
//   Ageing    (on by default; setAgeing) +1 year every PEOPLE.age.daysPerYear days at midnight; from 65
//             a birthday may bring frailty (hp.frail, -10% work each), from 80 death of old age.
//             W4.2: both ages move with the people's lifespan [adult, old, max] (Human [18, 60, 90]: 65 and 80).
//   Stone mending (W4.2, 4.2) a people with heal 'mason' (Kilnfolk) is tended with Masonry, not Medicine, and
//             with stone blocks (as good as a poultice), not herbs or salves (healOf; E's Care giver fetches
//             healOf(patient).items, on request). They are never ill (infect refuses).
// v0.8 MED (MEDICINE2 on; js/game/people/disease.js has the spread, quarantine and hooks):
//   Fractures a blunt hit of fractureDmg+ on an arm or leg breaks it fracturePct of the time (hash3(id, tick, part)): a
//             second wound { kind 'fracture', dmg 1, set 0 } that healStep leaves alone. Set (setFracture, a doctor of
//             Medicine setMin with a splint, on a bed) it heals setDays after w.sa (the age it was set at); unset it heals
//             at crookedDays and leaves the part in hp.crooked (crookedPct work for an arm, moves for a leg). A broken
//             leg moves at legMovePct and does not haul; a broken arm works at armWorkPct. A fall of fallLevels+ levels
//             (fallDamage) breaks a leg the same way. An unset fracture younger than restH keeps them in bed (hurt).
//   Bleeding  a blunt hit of ibDmg+ on head or torso may bleed inside (w.ib: ibPerH blood an hour whatever the
//             tending, no blood comes back meanwhile; it clots by itself at ibClotH or with surgery).
//   Surgery   surgeryNeed(p) names the wound: a stab or bite of surgeryCut+ on head or torso, internal bleeding, an
//             infection of surgeryInf+. operate(): success when hash3(patient, tick, wound) % 100 < min(surgeryCap,
//             surgeryBase + surgeryPerLvl x Medicine + room bonus): tended 100, infection 0, w.op 1; else
//             surgeryFailDmg more on that part.
//   Hospital  (disease.js hospitalInfo) tend + hospitalTend, healing at hospitalHealPct instead of the infirmary's.
//   Illness   a doctor's tend makes it known (disease.js diagnose); immunity at 100 on an `immune` row is kept in
//             hp.immune; infect(s, col, id, true) only checks.

import { PART_IDS, PART_HP, FIX } from '../core/schema.js';
import { W as W_, H as H_, PLANE as PLANE_ } from '../core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { BUS, each } from '../core/bus.js';
import { emit } from '../core/events.js';
import { END } from '../work/jobs.js';
import { endJob } from '../work/reserve.js';
import { traitPct, traitFlag, bal, def, PEOPLE, stage2 } from './defs.js';
import { tendTool } from './effects.js';   // v0.11.2
import { addThought } from './mood.js';
import { ensurePeople, getKey, putKey, hash3, emitIf } from './peoplerec.js';
import { roomInfoAt } from '../world/rooms.js';
import { ancOf } from './needs.js';
import { isBurning } from '../world/fuel.js';
import { runningBath } from '../world/pipes.js';   // v0.10.2 PIPE
import { bldById, colById } from '../core/state.js';
import { level, speedPct } from './skills.js';
import { hasGrant } from './perkrules.js';
import { TALENT } from '../../data/talents.js';
import { SOAP } from '../../data/addons.js';
import { didDeed } from './coldeeds.js';
// ---- v0.8 MED (medicine; MEDICINE2, docs/FEATURES-v08.md F2) ----
import { med2On, ensureMedHooks, installMedicine, incubate, touchSpread, diseaseHour, contagion2, diagnose, hospitalInfo, illDef } from './disease.js';
import { easeOf, guardMix, wakeMix } from '../threat/mixstate.js';   // v0.10.3 THROW

export const PART = Object.freeze(Object.fromEntries(PART_IDS.map((p, i) => [p, i])));
export const WOUND_KINDS = Object.freeze(['cut', 'stab', 'blunt', 'burn', 'bite', 'frost', 'taint']);
/**
 * Provisional health tuning (4.6). Moves to balance.js section HEALTH (owner G) with the 1b data;
 * read through HEALTH so callers do not change.
 */
export const HEALTH = {
  bleedPerDmg: { cut: 30, stab: 40, blunt: 5, burn: 0, bite: 30, frost: 0, taint: 10 }, // blood x FIX per hour per dmg point
  downBlood: 40 * FIX, downPain: 80, every: 20,
  clotH: 8, bedTendH: 1, bedTendPct: 30, healH: 4, bloodPerDay: 60 * FIX, starveBloodPerDay: 50 * FIX,
};
export function setHealthBalance(patch) { Object.assign(HEALTH, patch || {}); }
/** Read balance.js HEALTH (G) into HEALTH (blood figures x FIX). installPeople calls it. */
export function loadHealthBalance() {
  installMedicine();   // v0.8 MED: the roomCfg applier (refuses while MEDICINE2 is off)
  const b = bal('health');
  if (!b || !Object.keys(b).length) return;
  const p = {};
  for (const k of ['every', 'downPain', 'clotH', 'bedTendH', 'bedTendPct', 'healH']) if (Number.isInteger(b[k])) p[k] = b[k];
  if (b.bleedPerDmg) p.bleedPerDmg = { ...b.bleedPerDmg };
  for (const k of ['downBlood', 'bloodPerDay', 'starveBloodPerDay']) if (Number.isInteger(b[k])) p[k] = b[k] * FIX;
  setHealthBalance(p);
}
let simpleHealth = false;
/** Stage 1b health rules on (clotting, bed rest, healing, starvation). */
export function setSimpleHealth(on) { simpleHealth = !!on; }
/** Is the colonist lying in a bed (a bedrest job, or asleep in a bed)? */
export function inBed(col) {
  const j = col.job;
  if (!j || (j.type !== 'bedrest' && j.type !== 'sleep' && j.type !== 'catatonic') || !(j.bed >= 0 || j.ground)) return false;   // (Z3b ground rest)
  const t = j.toils[j.i];
  // (a catatonic colonist lying in their bed, its last toil, counts as in bed: X 2.7)
  return !!t && (t.t === 'bedrest' || t.t === 'sleep' || (j.type === 'catatonic' && j.i === j.toils.length - 1));
}
/** Needs care: downed, a wound still bleeding or untended, or (Stage 2) an infection or a serious illness. */
export const hurt = (col) => !!col.hp.down || col.hp.wounds.some((w) => w.tended === 0 || (w.infected | 0) > 0)
  || (!!col.hp.illness && (col.hp.illness.sev | 0) >= 40 * FIX) || (col.hp.taint | 0) > 0
  || col.hp.wounds.some((w) => w.kind === 'fracture' && !w.set && w.age < PEOPLE.health.restH * TICKS_PER_HOUR);   // (v0.8 MED: only with fractures)

const lethalPart = (pi) => pi === PART.head || pi === PART.torso;
export const isDown = (col) => !!col.hp.down;
export const isDead = (col) => !!col.hp.dead;
export const able = (col) => !col.hp.down && !col.hp.dead && !col.breakState;
/** Pain = untended damage points (4.6). */
export function pain(col) { let p = 0; for (const w of col.hp.wounds) if (w.tended === 0) p += w.dmg; return col.hp.mx ? Math.max(0, p - easeOf(col)) : p; }   // v0.10.3 THROW: a healing mixture holds pain back
/** Blood lost per hour (x FIX) from untended wounds. */
export function bleedRate(col) { let b = 0; for (const w of col.hp.wounds) if (w.tended === 0) b += w.bleed; return b; }

/**
 * Damage a colonist's part (combat, traps, cave-ins, fire). The 'dmg.taken' trait modifier applies
 * (Tough, Delicate). Emits `wounded`, then `downed` or `died` as it happens.
 * @returns {{ dmg: number, down: boolean, dead: boolean }}
 */
/** Is the attacker one of the Hollow (raider kind 'hollow')? */
const hollowFoe = (k) => { if (!k || !k.kind || Array.isArray(k.sk)) return false; const d = def('raider', k.kind); return !!d && d.kind === 'hollow'; };
/** The id of the live raid the attacker belongs to (Unbroken counts per raid), or -1. */
const raidOf = (k) => (k && Number.isInteger(k.raid) ? k.raid : -1);

export function damage(s, col, part, kind, dmg, killer = null) {
  if (col.hp.dead) return { dmg: 0, down: false, dead: true };
  const pi = typeof part === 'number' ? part : PART[part];
  let pct = traitPct(col, 'dmg.taken');
  if (stage2() && hollowFoe(killer)) pct = Math.floor((pct * traitPct(col, 'dmg.hollow')) / 100);
  if (col.hp.mx) { pct = Math.floor((pct * guardMix(col)) / 100); wakeMix(col); }   // v0.10.3 THROW: skin like stone; a blow wakes
  const d = Math.max(1, Math.floor((dmg * pct) / 100));
  const hp = col.hp;
  // Unbroken (Melee 20): the first lethal blow of a raid leaves the part at 1
  let take = d;
  if (stage2() && lethalPart(pi) && hp.parts[pi] - d <= 0 && hasGrant(col, 'unbroken')) {
    const rec = ensurePeople(s), r = raidOf(killer), used = getKey(rec.unbroken, col.id);
    if (!used || used[1] !== r) { putKey(rec.unbroken, [col.id, r]); take = Math.max(0, hp.parts[pi] - 1); }
  }
  // F-sim (H-sys 4): frost on a part already destroyed adds no wound (they piled up without end and bloated the save)
  if (kind === 'frost' && hp.parts[pi] === 0 && !lethalPart(pi)) return { dmg: 0, down: false, dead: false };
  const had = hp.parts[pi];
  hp.parts[pi] = Math.max(0, hp.parts[pi] - take);
  const wound = { part: pi, kind, dmg: Math.max(1, take), bleed: (HEALTH.bleedPerDmg[kind] || 0) * Math.max(1, take), tended: 0, infected: 0, age: 0 };
  if (stage2() && take >= PEOPLE.health.scarDmg) wound.big = 1;
  hp.wounds.push(wound);
  if (kind === 'blunt' && med2On()) breakRoll(s, col, pi, take);
  emit(s, 'wounded', { id: col.id, part: PART_IDS[pi], kind, dmg: d });
  // the Grey Taint rides on Hollow blows (hashed, no stream: combat rolls stay where they were)
  if (stage2() && hollowFoe(killer) && !(hp.taint > 0) && hash3(col.id, s.tick, pi + 17) % 100 < PEOPLE.health.taintChancePct) hp.taint = 1;
  if (hp.parts[pi] === 0 && lethalPart(pi)) { kill(s, col, kind, killer); return { dmg: d, down: false, dead: true }; }
  if (had > 0 && hp.parts[pi] === 0 && kind !== 'frost') addThought(s, col, 'lost_limb');   // v0.12.3 (a frozen one thaws)
  const down = checkDowned(s, col);
  return { dmg: d, down, dead: false };
}

/** Set col.hp.down from blood and pain; emits `downed` on the change. */
export function checkDowned(s, col) {
  const hp = col.hp;
  const now = hp.blood < HEALTH.downBlood || pain(col) > HEALTH.downPain;
  if (now && !hp.down) {
    hp.down = true;
    // a downed colonist already resting in a bed stays there
    if (col.job && col.job.type !== 'bedrest') endJob(s, col, END.DOWNED);
    col.drafted = false;
    addThought(s, col, 'was_downed');
    emit(s, 'downed', { id: col.id });
  } else if (!now && hp.down) hp.down = false;
  return hp.down;
}

/** Death (4.8): end the job, run BUS.kill, emit `died`. The colonist stays in s.col marked dead
 *  until the corpse subscriber (E / K) replaces it; sim systems skip dead colonists. */
export function kill(s, col, cause = 'unknown', killer = null) {
  if (col.hp.dead) return;
  col.hp.dead = true; col.hp.down = false; col.drafted = false;
  col.hp.cause = cause;   // (the Chronicle's death line reads it through BUS.kill; X 2.7: it said "died of .")
  if (col.job) endJob(s, col, END.DEATH);
  each(BUS.kill, s, col, killer);
  emit(s, 'died', { id: col.id, cause, killer: killer && killer.id !== undefined ? killer.id : killer });
}

/** Tick system (slot 'health'): every HEALTH.every ticks per colonist (staggered by id). */
export function healthSystem(s) {
  const every = HEALTH.every, slot = s.tick % every, t1 = s.tick, t0 = Math.max(0, t1 - every);
  const per = (rate) => Math.floor((rate * t1) / TICKS_PER_HOUR) - Math.floor((rate * t0) / TICKS_PER_HOUR);
  const perDay = (rate) => Math.floor((rate * t1) / TICKS_PER_DAY) - Math.floor((rate * t0) / TICKS_PER_DAY);
  const med2 = med2On();
  if (med2) ensureMedHooks();
  for (const col of s.col) {
    if (col.id % every !== slot || col.hp.dead) continue;
    const hp = col.hp;
    let broke = false, ib = 0;
    for (const w of hp.wounds) {
      w.age += every;
      if (simpleHealth && w.bleed && w.age >= HEALTH.clotH * TICKS_PER_HOUR) w.bleed = 0;
      if (w.kind === 'fracture') broke = true;
      if (w.ib) { if (w.age >= PEOPLE.health.ibClotH * TICKS_PER_HOUR) w.ib = 0; else ib++; }
    }
    if (broke) mendFractures(s, col);
    if (hp.wounds.length > 1 && hp.parts.includes(0)) pruneLostPart(col);
    if (med2) {
      if (hp.inc) incubate(s, col);
      if (hp.illness) touchSpread(s, col);
      if (ib) {
        hp.blood = Math.max(0, hp.blood - per(ib * PEOPLE.health.ibPerH * FIX));
        if (hp.blood === 0) { kill(s, col, 'bleeding', null); continue; }
      }
    }
    let rate = bleedRate(col);
    if (rate && stage2() && hp.blood < PEOPLE.health.emberHandsBlood * FIX && emberHands(s, col)) rate = 0;
    if (rate) {
      hp.blood = Math.max(0, hp.blood - per(rate));
      if (hp.blood === 0) { kill(s, col, 'bleeding', null); continue; }
    }
    if (simpleHealth) {
      // starving: food at 0 bleeds blood away
      if (col.need[0] === 0) {
        hp.blood = Math.max(0, hp.blood - perDay(HEALTH.starveBloodPerDay));
        if (hp.blood === 0) { kill(s, col, 'starvation', null); continue; }
      } else if (!rate && !ib && hp.blood < 100 * FIX) hp.blood = Math.min(100 * FIX, hp.blood + perDay(HEALTH.bloodPerDay));
      if (inBed(col)) {
        const bt0 = hp.bedT | 0;
        hp.bedT = bt0 + every;
        // an hour of bed rest tends every untended wound
        if (hp.bedT >= HEALTH.bedTendH * TICKS_PER_HOUR) for (const w of hp.wounds) if (w.tended === 0) { w.tended = HEALTH.bedTendPct; w.bleed = 0; }
        let step = HEALTH.healH * TICKS_PER_HOUR;
        if (stage2()) {
          step = Math.floor((step * 100) / Math.max(50, traitPct(col, 'hp.heal')));
          const info = roomInfoAt(s, colTileOf(col));
          if (info && info.role === 'infirmary') step = Math.floor((step * 100) / (med2 && hospitalInfo(s, info.id) ? PEOPLE.health.hospitalHealPct : PEOPLE.health.healInfirmaryPct));
          for (const w of hp.wounds) if (w.tended > 0 || w.infected > 0) w.lt = s.tick;
        }
        if (Math.floor(hp.bedT / step) > Math.floor(bt0 / step)) { const sc = healStep(col); if (sc >= 0) emitIf(s, 'scarred', { id: col.id, part: PART_IDS[sc] }); }
      } else if (hp.bedT) hp.bedT = 0;
    }
    if (stage2()) { if (stage2Health(s, col, every, t0, t1)) continue; }
    checkDowned(s, col);
  }
  if (med2 && stage2() && s.tick % TICKS_PER_HOUR === 0) diseaseHour(s);
  if (stage2() && s.tick % TICKS_PER_DAY === 0) { if (med2) contagion2(s); else contagion(s); if (ageing && (s.tick / TICKS_PER_DAY) % PEOPLE.age.daysPerYear === 0) birthdays(s); }
}

// ---- Stage 2: Ember Hands, ageing --------------------------------------------------------------------------
/** Ember Hands: an able healer with the perk within range, not used today, stops the bleeding. */
function emberHands(s, col) {
  const R = PEOPLE.health.emberHandsR * 32, day = Math.floor(s.tick / TICKS_PER_DAY);
  const rec = ensurePeople(s);
  for (const c of s.col) {
    if (c === col || c.hp.dead || c.hp.down || c.breakState || !hasGrant(c, 'ember_hands')) continue;
    if (Math.abs(c.x - col.x) > R || Math.abs(c.y - col.y) > R) continue;
    const used = getKey(rec.emberHands, c.id);
    if (used && used[1] === day) continue;
    putKey(rec.emberHands, [c.id, day]);
    for (const w of col.hp.wounds) w.bleed = 0;
    emitIf(s, 'tended', { id: col.id, by: c.id, perk: 'ember_hands' });
    return true;
  }
  return false;
}
let ageing = true;
/** Turn ageing on or off (A's setting; default on). */
export function setAgeing(on) { ageing = !!on; }
/** A year passes (every daysPerYear days at midnight): ages, frailty from 65, death of old age from 80. */
function birthdays(s) {
  const A = PEOPLE.age;
  for (const col of s.col) {
    if (col.hp.dead) continue;
    col.age = (col.age | 0) + 1;
    const h = hash3(col.id, s.tick, 0xa9e) % 100, dOld = ancOf(col, 'lifespan')[1] - 60, oldFrom = A.oldFrom + dOld;
    if (col.age >= oldFrom && h < A.oldDeathPctPerYear * (col.age - oldFrom + 1)) { kill(s, col, 'old_age', null); continue; }
    if (col.age >= A.frailFrom + dOld && hash3(col.id, s.tick, 0xf4a) % 100 < A.frailPct) col.hp.frail = (col.hp.frail | 0) + 1;
  }
}
export { bodyPct } from './skills.js';

// ---- Stage 2: tending, infection, taint, illness, cold -----------------------------------------------------
const H2 = () => PEOPLE.health;
const INFECTS = new Set(['cut', 'stab', 'bite', 'burn']);
const MED_PCT = Object.freeze({ none: 50, bandage: 75, poultice: 100, salve: 130 });
/** Medicine percent of an item kind (its def's med field, else the table, else none). */
export function medPct(k) { if (!k) return MED_PCT.none; const d = def('item', k); return d && d.med ? d.med : MED_PCT[k] || MED_PCT.none; }
/** How the patient is mended (4.2): the skill a doctor uses and the item filters of the medicine. */
const HEAL_MASON = Object.freeze({ skill: 'masonry', items: Object.freeze([Object.freeze({ k: 'block' })]), pct: Object.freeze({ block: 100 }) });
const HEAL_MEDICINE = Object.freeze({ skill: 'medicine', items: Object.freeze([Object.freeze({ cat: 'medicine' }), Object.freeze({ cat: 'herbs' })]), pct: null });
export const healOf = (patient) => (ancOf(patient, 'heal') === 'mason' ? HEAL_MASON : HEAL_MEDICINE);
/** Medicine percent of item kind k for this patient (stone blocks for the stone-mended, nothing else helps them). */
export function medPctFor(patient, k) { const h = healOf(patient); return h.pct ? (k && h.pct[k]) || MED_PCT.none : medPct(k); }
/** v0.12.3: does soap (js/data/addons.js SOAP) lie in room `id`, for anyone to wash with? */
function soapIn(s, id) {
  for (const k of s.rt.idx.items[SOAP.k] || []) { const it = s.items[k]; if (it && !it.f && s.rt.room[(it.z | 0) * PLANE_ + it.y * W_ + it.x] === id) return true; }
  return false;
}
/** Tend quality 1-100 a doctor gives with medicine kind `med` (null: none) to a patient (where they lie). */
export function tendQuality(s, doctor, patient, med = null) {
  const h = healOf(patient);
  let q = Math.floor((speedPct(doctor ? level(doctor, h.skill) : 0) * medPctFor(patient, med)) / 100);
  if (doctor && h === HEAL_MEDICINE) q += tendTool(doctor);   // v0.11.2: a surgeon's kit lent to them
  const info = roomInfoAt(s, colTileOf(patient));
  if (info && info.role === 'infirmary') q += 15 + 2 * info.tierIdx;
  else if (doctor && hasGrant(doctor, 'fieldSurgeon')) q += TALENT.fieldTend;   // v0.11.2: as well where they lie as in an infirmary
  if (info && info.role === 'infirmary' && med2On() && hospitalInfo(s, info.id)) q += PEOPLE.health.hospitalTend;
  if (info && info.role === 'infirmary' && soapIn(s, info.id)) q += SOAP.tend;   // v0.12.3: washed hands
  return Math.max(1, Math.min(100, q));
}
// (v0.12.3: on their own level; it read the lowest one, so in a hold with levels an infirmary healed and tended no better than a field)
const colTileOf = (c) => (c.z | 0) * PLANE_ + Math.min(H_ - 1, Math.max(0, Math.floor(c.y / 32))) * W_ + Math.min(W_ - 1, Math.max(0, Math.floor(c.x / 32)));
/**
 * Tend a patient's wounds (E's Care giver, and bed rest). Untended wounds take the quality; infected
 * ones are re-tended (their lt refreshed). Fever Watch doctors stop an infection before it shows.
 * @returns {number} wounds tended
 */
export function tend(s, doctor, patient, med = null, quality = null) {
  const q = quality === null ? tendQuality(s, doctor, patient, med) : quality;
  let n = 0, fresh = 0, stopped = false;
  for (const w of patient.hp.wounds) {
    if (w.tended === 0) { if (w.bleed > 0) stopped = true; w.tended = q; w.bleed = 0; n++; fresh++; }
    if (w.tended > 0 || w.infected > 0) { w.lt = s.tick; n += w.infected > 0 ? 1 : 0; }
    if (w.infected > 0 && doctor && doctor !== patient) w.doc = doctor.id;   // who gets the cure (Fever Watch's deed)
    if (doctor && hasGrant(doctor, 'fever_watch') && !w.rolled) w.rolled = 1;
  }
  const hp = patient.hp;
  if (doctor && doctor !== patient && lingering(hp)) {
    hp.care = s.tick;   // looked after: the next round is RETEND_H hours away
    // good care holds the taint back (an illness runs slower for a day: tendPct, stage2Health)
    if (hp.taint > 0) hp.taint = Math.max(0, hp.taint - Math.floor((q * FIX) / CARE_TAINT) - (hasGrant(doctor, 'taintbreaker') ? TALENT.taintPer * FIX : 0));
  }
  if (n && doctor && doctor !== patient) addThought(s, patient, 'tended');
  if (doctor && doctor !== patient && patient.hp.illness && med2On()) diagnose(s, patient);
  // deeds (EMBERCROWN-FORTRESS.md 3.1): Field Surgeon counts wounds first tended; Ember Hands, a downed
  // colonist's bleeding stopped
  if (doctor && doctor !== patient) {
    if (fresh) didDeed(s, doctor, 'wounds_tended', fresh);
    if (stopped && patient.hp.down) didDeed(s, doctor, 'bleeds_stopped');
    if ((patient.hp.taint | 0) > 0) didDeed(s, doctor, 'taint_tended');
  }
  return n;
}
/**
 * Does the patient need a doctor: an untended wound (at once), or something that lingers (an infected wound, the Grey
 * Taint, a bad illness) not looked after for RETEND_H hours. Without `now` the rounds are not counted (is this a patient
 * at all?). Before v0.11.2 a lingering patient was tended again and again without a pause: one infected cut used 39
 * salves and a doctor's whole time in half a day.
 */
export const RETEND_H = 8;
/** A round of care at quality q takes q / CARE_TAINT points off the taint. */
const CARE_TAINT = 20;
const lingering = (hp) => hp.taint > 0 || hp.wounds.some((w) => (w.infected | 0) > 0) || (!!hp.illness && (hp.illness.sev | 0) >= 20 * FIX);
export function needsTending(col, now = null) {
  const hp = col.hp;
  if (hp.dead) return false;
  if (hp.wounds.some((w) => w.tended === 0)) return true;
  return lingering(hp) && (now === null || hp.care === undefined || now - hp.care >= RETEND_H * TICKS_PER_HOUR);
}

/** Start an illness (incidents: Grey Cough, Rot Fever; E's food poisoning). false when already ill or immune. */
export function infect(s, col, id, check = false) {
  const d = (PEOPLE.illness || []).find((x) => x.id === id);
  if (!d || col.hp.dead || col.hp.illness || ancOf(col, 'heal') === 'mason') return false;
  if (id === 'food_poisoning' && traitFlag(col, 'need.rawOk')) return false;
  if (col.hp.immune && col.hp.immune.includes(id)) return false;   // (v0.8 MED: only with MEDICINE2)
  if (check) return true;
  col.hp.illness = { id, sev: 1, imm: 0 };
  return true;
}
const perDayOf = (rate, t0, t1) => Math.floor((rate * t1) / TICKS_PER_DAY) - Math.floor((rate * t0) / TICKS_PER_DAY);
const FIRE_DEFS = Object.freeze(['hearth', 'campfire', 'brazier', 'hearthfire']);
/** Near a lit fire within r tiles on their level (big: a Great fire only, the 'hearth' row)? v0.6.2: any fire the hold built. */
function nearFire(s, col, big, r) {
  const i = colTileOf(col) % PLANE_, x = i % W_, y = (i / W_) | 0, z = col.z | 0;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z || !(big ? b.def === 'hearth' : FIRE_DEFS.includes(b.def))) continue;
    const c = b.def === 'hearth' ? 1 : 0;
    if (Math.max(Math.abs(x - b.x - c), Math.abs(y - b.y - c)) <= r && isBurning(s, b)) return true;
  }
  return false;
}
/** STARVE (people/forage.js), aid holds only: the taint does not spread in one who lies still (downed, or in an extreme break). */
const still = (s, col) => !!(s.colony.aid && s.colony.aid.v >= 1) && (col.hp.down || (col.breakState && col.breakState.sev === 'extreme'));
/** STARVE, aid holds only: ground rest by a lit fire eases the taint as a bed does, and awake by it the taint spreads at half speed. */
const fireside = (s, col) => !!(s.colony.aid && s.colony.aid.v >= 1) && nearFire(s, col, false, H2().taintRestR);
/** One Stage 2 health step for a colonist (true when they died in it). */
function stage2Health(s, col, every, t0, t1) {
  const hp = col.hp, h = H2(), bed = inBed(col);
  // infection
  for (const w of hp.wounds) {
    if (!INFECTS.has(w.kind)) continue;
    if (!w.rolled && w.age >= h.infectH * TICKS_PER_HOUR) {
      w.rolled = 1;
      if (w.tended === 0 || hash3(col.id, w.age + w.part * 7919, s.tick) % 100 < h.tendedSafePct - w.tended) w.infected = Math.max(1, w.infected | 0);
    }
    if ((w.infected | 0) <= 0) continue;
    if (bed) w.lt = s.tick;
    const cared = w.lt !== undefined && s.tick - w.lt <= h.tendDayH * TICKS_PER_HOUR;
    const step = perDayOf((cared ? h.tendedCurePerDay : h.infectPerDay) * FIX, t0, t1);
    w.infx = (w.infx | 0) + (cared ? -step : step);
    w.infected = Math.max(0, Math.min(100, Math.ceil(w.infx / FIX)));
    if (cared && w.infx <= 0) {
      w.infected = 0; w.infx = 0;
      const doc = Number.isInteger(w.doc) ? colById(s, w.doc) : null;
      if (doc) didDeed(s, doc, 'infections_cured');
      delete w.doc;
    }
    if (w.infected >= 100) { kill(s, col, 'infection', null); return true; }
  }
  // Grey Taint
  if (hp.taint > 0) {
    const hearth = bed && nearFire(s, col, true, h.taintRestR);   // in bed by a lit Great fire (was a Banked Hearth)
    const before = hp.taint;
    const delta = hearth ? -perDayOf(h.taintRestPerDay * FIX, t0, t1) : bed ? -perDayOf(Math.floor((h.taintBedPerDay * FIX) / (col.job.ground && !fireside(s, col) ? 2 : 1)), t0, t1) : still(s, col) ? 0 : perDayOf(Math.floor((h.taintPerDay * FIX) / (fireside(s, col) ? 2 : 1)), t0, t1);
    hp.taint = Math.max(0, Math.min(100 * FIX, hp.taint + delta));
    for (const a of h.taintAlerts) if (before < a * FIX && hp.taint >= a * FIX) emit(s, 'wounded', { id: col.id, part: 'torso', kind: 'taint', dmg: 0 });
    if (hp.taint >= 100 * FIX) {
      if (traitFlag(col, 'hp.taintSurvive') && !hp.touched) { hp.touched = 1; hp.taint = 0; }
      else { turnFn(s, col); return true; }
    }
  }
  // illness
  if (hp.illness) {
    const d = (PEOPLE.illness || []).find((x) => x.id === hp.illness.id);
    if (!d) hp.illness = null;
    else {
      const cared = hp.care !== undefined && s.tick - hp.care <= h.tendDayH * TICKS_PER_HOUR ? d.tendPct || 100 : 100;   // v0.11.2: a doctor's care slows it (the row was never read)
      const sevRate = Math.floor((d.sevPerDay * FIX * (bed ? d.restPct : 100) * cared) / 10000);
      hp.illness.sev = Math.min((d.maxSev || 100) * FIX, hp.illness.sev + perDayOf(sevRate, t0, t1));
      hp.illness.imm = hp.illness.imm + perDayOf(d.immPerDay * FIX, t0, t1);
      if (hp.illness.imm >= 100 * FIX) { if (d.immune && med2On()) (hp.immune || (hp.immune = [])).push(d.id); hp.illness = null; }
      else if (hp.illness.sev >= 100 * FIX) { kill(s, col, d.id, null); return true; }
    }
  }
  // cold: frostbite at Warmth 0
  if (col.need[3] === 0) {
    const step = PEOPLE.warmth.frostEveryH * TICKS_PER_HOUR;
    if (Math.floor(t1 / step) > Math.floor(t0 / step)) {
      // F-sim (H-sys 4): frost bites a limb with feeling left (the hashed pick, else the next one in order), and leaves
      // it its last point (v0.12.0: warmth and rest bring it back); with every limb numb it bites nothing
      const LIMBS = [PART.lleg, PART.rleg, PART.larm, PART.rarm], h0 = hash3(col.id, t1, 3) % 4;
      let part = -1;
      for (let k = 0; k < 4 && part < 0; k++) if (hp.parts[LIMBS[(h0 + k) % 4]] > 1) part = LIMBS[(h0 + k) % 4];
      if (part >= 0) { damage(s, col, part, 'frost', PEOPLE.warmth.frostDmg); if (hp.parts[part] === 0) hp.parts[part] = 1; }
    }
  }
  return false;
}
/**
 * C4.3 sanitation (EMBERCROWN-CITY.md 8.2): a built bathhouse (the Crown structure `bathhouse`, gated by the tech
 * `sanitation`; not the W6.3 bath pool) cuts the contagion chance to BATH_CONTAGION_PCT of itself. The id is new,
 * so no older hold has one and its hashes stay identical.
 */
export const BATH_CONTAGION_PCT = 50;
export const hasBathhouse = (s) => s.bld.some((b) => b && b.def === 'bathhouse' && b.st === 'done') || runningBath(s);   // v0.10.2 PIPE: a bath with running water does as well
/** Grey Cough spreads at midnight to colonists who sleep in the same room as a sufferer (half as often with a bathhouse). */
export function contagion(s) {
  const rooms = new Map();
  for (const c of s.col) {
    if (c.hp.dead || c.bed === null) continue;
    const b = bldById(s, c.bed);
    if (!b) continue;
    const r = s.rt.room[(b.z | 0) * PLANE_ + b.y * W_ + b.x];
    if (!r) continue;
    if (!rooms.has(r)) rooms.set(r, []);
    rooms.get(r).push(c);
  }
  let bath = null;
  for (const [r, list] of [...rooms.entries()].sort((a, b) => a[0] - b[0])) {
    const sick = list.filter((c) => c.hp.illness && (PEOPLE.illness.find((x) => x.id === c.hp.illness.id) || {}).contagionPct);
    if (!sick.length) continue;
    const d = PEOPLE.illness.find((x) => x.id === sick[0].hp.illness.id);
    if (bath === null) bath = hasBathhouse(s);
    const pct = bath ? Math.floor((d.contagionPct * BATH_CONTAGION_PCT) / 100) : d.contagionPct;
    for (const c of list) if (!c.hp.illness && hash3(c.id, s.tick, r) % 100 < pct) infect(s, c, d.id);
  }
}
let turnFn = (s, col) => kill(s, col, 'taint', null);
/** death.js hands over the turning (kill, a corpse, "One of us turned"; no Husk since v0.5.3) to avoid an import cycle. */
export function bindTurn(fn) { turnFn = fn; }
/** Cave-ins (B's onCaveIn): every colonist caught takes 20-45 blunt, one wound. */
export function caveInDamage(s, tiles, hit) {
  const [lo, hi] = PEOPLE.health.caveDmg;
  for (const h of hit || []) {
    if (h.kind !== 'col') continue;
    const c = s.col.find((x) => x.id === h.id);
    if (!c || c.hp.dead) continue;
    const r = hash3(c.id, s.tick, tiles[0] | 0);
    damage(s, c, [PART.head, PART.torso, PART.larm, PART.rarm, PART.lleg, PART.rleg][r % 6], 'blunt', lo + ((r >>> 4) % (hi - lo + 1)));
  }
}
/** Fire (B's onBurn): colonists standing in flames take a burn. */
export function burnDamage(s, tile, ids) {
  for (const id of ids) {
    const c = s.col.find((x) => x.id === id);
    if (!c || c.hp.dead) continue;
    damage(s, c, PART.torso, 'burn', Math.max(1, Math.floor((PEOPLE.health.burnDmg * traitPct(c, 'dmg.fire')) / 100)));
  }
}

/**
 * An older hold may hold limbs that frostbite took to nothing: they are numb, not gone, and heal with rest like any other
 * (v0.12.0; the cold itself now leaves a limb its last point). A limb cut or crushed away has another wound on it.
 */
export function frozenLimb(col, pi) {
  const hp = col.hp;
  if (hp.parts[pi] !== 0 || lethalPart(pi)) return false;
  let frost = false;
  for (const w of hp.wounds) if (w.part === pi) { if (w.kind !== 'frost') return false; frost = true; }
  return frost;
}
/**
 * One healing step: every damaged part +1 HP, its oldest wound 1 point smaller (healed wounds go).
 * A big wound (Stage 2) that heals away leaves a scar scarPct of the time (hashed on the colonist,
 * part and wound age). Returns the part index of a new scar, or -1.
 */
export function healStep(col) {
  const hp = col.hp;
  for (let pi = 0; pi < hp.parts.length; pi++) {
    if (hp.parts[pi] >= PART_HP[pi]) continue;
    if (hp.parts[pi] === 0) {   // a part cut or crushed away does not grow back; a numb one does, with one wound left on it
      if (!frozenLimb(col, pi)) continue;
      const first = hp.wounds.find((x) => x.part === pi); hp.wounds = hp.wounds.filter((x) => x.part !== pi || x === first);
    }
    hp.parts[pi]++;
    const w = hp.wounds.find((x) => x.part === pi && x.kind !== 'fracture');
    if (w) w.dmg--;
    if (hp.parts[pi] === PART_HP[pi]) for (const x of hp.wounds) if (x.part === pi && x.kind !== 'fracture') x.dmg = 0;   // whole again: no wound outlasts it
  }
  let scar = -1;
  for (const w of hp.wounds) {
    if (w.dmg > 0 || !w.big) continue;
    if (hash3(col.id, w.age, w.part + 0x5ca) % 100 < PEOPLE.health.scarPct) { (hp.scars || (hp.scars = [])).push(w.part); scar = w.part; }
  }
  // F-sim (H-sys 4): a destroyed part keeps at most one frost wound (older saves carry dozens there)
  const lost = new Set();
  hp.wounds = hp.wounds.filter((w) => w.kind === 'fracture' || (w.dmg > 0 && (w.kind !== 'frost' || hp.parts[w.part] !== 0 || (!lost.has(w.part) && lost.add(w.part)))));
  return scar;
}

/** Full health (tests, debug, new arrivals). */
/**
 * v0.9.2: a destroyed limb keeps one wound (its oldest) plus any that still matter: untended, infected (or not yet
 * rolled for infection), bleeding inside or a fracture. Blows to a lost arm or leg added wounds that healStep never
 * shrinks (destroyed parts do not heal), so a veteran carried dozens for ever: a long Health tab, a bigger save and a
 * mirror patch that grew with them. Head and torso are never pruned (at 0 the colonist is dead).
 */
export function pruneLostPart(col) {
  const hp = col.hp, seen = new Set();
  let drop = false;
  for (const w of hp.wounds) {
    if (hp.parts[w.part] !== 0 || lethalPart(w.part)) continue;
    if (!seen.has(w.part)) { seen.add(w.part); continue; }
    if (settledWound(w)) { drop = true; break; }
  }
  if (!drop) return;
  seen.clear();
  hp.wounds = hp.wounds.filter((w) => {
    if (hp.parts[w.part] !== 0 || lethalPart(w.part)) return true;
    if (!seen.has(w.part)) { seen.add(w.part); return true; }
    return !settledWound(w);
  });
}
const settledWound = (w) => w.kind !== 'fracture' && w.tended > 0 && !(w.infected > 0) && !w.ib && (w.rolled || !INFECTS.has(w.kind));
export function healAll(col) { col.hp = { parts: PART_HP.slice(), blood: 100 * FIX, wounds: [], taint: 0, illness: null }; }

// ---- v0.8 MED (medicine; MEDICINE2) ---------------------------------------------------------------------------
const LIMB = (pi) => pi === PART.larm || pi === PART.rarm || pi === PART.lleg || pi === PART.rleg;
/** A blunt hit: a limb may break (fracture), head or torso may bleed inside. */
function breakRoll(s, col, pi, take) {
  const h = PEOPLE.health, hp = col.hp;
  if (LIMB(pi)) {
    if (take < h.fractureDmg || hp.parts[pi] === 0 || hp.wounds.some((w) => w.kind === 'fracture' && w.part === pi)) return;
    if (hash3(col.id, s.tick, pi) % 100 >= h.fracturePct) return;
    hp.wounds.push({ part: pi, kind: 'fracture', dmg: 1, bleed: 0, tended: 0, infected: 0, age: 0, set: 0 });
    emit(s, 'wounded', { id: col.id, part: PART_IDS[pi], kind: 'fracture', dmg: 0 });
  } else if (take >= h.ibDmg && !hp.wounds.some((w) => w.ib) && hash3(col.id, s.tick, pi + 0x1b) % 100 < h.fracturePct) {
    hp.wounds[hp.wounds.length - 1].ib = 1;
  }
}
/** A fall of `levels` levels (glue for whatever drops a colonist): blunt damage to a leg, which breaks at fallLevels+. */
export function fallDamage(s, col, levels) {
  if (levels <= 0 || col.hp.dead) return { dmg: 0, down: false, dead: false };
  const pi = hash3(col.id, s.tick, 0xfa11) % 2 ? PART.lleg : PART.rleg;
  const dmg = Math.max(1, levels * 6);
  const r = damage(s, col, pi, 'blunt', dmg);
  if (!r.dead && med2On() && levels >= PEOPLE.health.fallLevels && !col.hp.wounds.some((w) => w.kind === 'fracture' && w.part === pi)
    && hash3(col.id, s.tick, pi) % 100 < PEOPLE.health.fracturePct) {
    col.hp.wounds.push({ part: pi, kind: 'fracture', dmg: 1, bleed: 0, tended: 0, infected: 0, age: 0, set: 0 });
  }
  return r;
}
/** Fractures heal by time: setDays after being set, else crookedDays (and the part stays crooked). */
function mendFractures(s, col) {
  const h = PEOPLE.health, hp = col.hp;
  let done = false;
  for (const w of hp.wounds) {
    if (w.kind !== 'fracture') continue;
    const set = !!w.set;
    if (set ? w.age - (w.sa | 0) >= h.setDays * TICKS_PER_DAY : w.age >= h.crookedDays * TICKS_PER_DAY) {
      w.healed = 1; done = true;
      if (!set) { (hp.crooked || (hp.crooked = [])).push(w.part); w.crooked = 1; emitIf(s, 'scarred', { id: col.id, part: PART_IDS[w.part] }); }
    }
  }
  if (done) hp.wounds = hp.wounds.filter((w) => !(w.kind === 'fracture' && w.healed));
}
/** Set the first unset fracture (a doctor with a splint, on a bed). Returns true when one was set. */
export function setFracture(s, doctor, patient) {
  const w = patient.hp.wounds.find((x) => x.kind === 'fracture' && !x.set);
  if (!w) return false;
  w.set = 1; w.sa = w.age;
  w.tended = Math.max(w.tended | 0, tendQuality(s, doctor, patient, 'splint'));
  if (doctor && doctor !== patient) { addThought(s, patient, 'tended'); didDeed(s, doctor, 'wounds_tended', 1); }
  return true;
}
/** The patient's broken limb waiting for a splint? */
export const needsSetting = (p) => !p.hp.dead && p.hp.wounds.some((w) => w.kind === 'fracture' && !w.set);
/** The index of the wound that needs surgery (most urgent first: inside bleeding, infection, deep wound), or -1. */
export function surgeryNeed(p) {
  if (!p || !p.hp || p.hp.dead) return -1;
  const h = PEOPLE.health, ws = p.hp.wounds;
  for (let k = 0; k < ws.length; k++) if (ws[k].ib) return k;
  for (let k = 0; k < ws.length; k++) if ((ws[k].infected | 0) >= h.surgeryInf) return k;
  for (let k = 0; k < ws.length; k++) { const w = ws[k]; if (!w.op && (w.kind === 'stab' || w.kind === 'bite') && w.dmg >= h.surgeryCut && lethalPart(w.part)) return k; }
  return -1;
}
/** The surgery success chance (percent) for a doctor on a patient where they lie. */
export function surgeryChance(s, doctor, patient) {
  const h = PEOPLE.health, info = roomInfoAt(s, colTileOf(patient));
  let bonus = 0;
  if (info && info.role === 'infirmary') bonus += 2 * info.tierIdx + (hospitalInfo(s, info.id) ? h.hospitalTend : 0);
  return Math.min(h.surgeryCap, h.surgeryBase + h.surgeryPerLvl * (doctor ? level(doctor, healOf(patient).skill) : 0) + bonus);
}
/** One operation (the suture kit is used by the caller). Returns { ok, wound } or null when nothing needed it. */
export function operate(s, doctor, patient) {
  const k = surgeryNeed(patient);
  if (k < 0) return null;
  const w = patient.hp.wounds[k];
  const ok = hash3(patient.id, s.tick, k) % 100 < surgeryChance(s, doctor, patient);
  if (ok) {
    w.tended = 100; w.infected = 0; w.infx = 0; w.bleed = 0; w.ib = 0; w.op = 1; w.lt = s.tick;
    if (doctor && doctor !== patient) { addThought(s, patient, 'tended'); didDeed(s, doctor, 'wounds_tended', 1); }
  } else {
    const d = PEOPLE.health.surgeryFailDmg, hp = patient.hp;
    hp.parts[w.part] = Math.max(0, hp.parts[w.part] - d);
    w.dmg += d;   // (no w.op: a deep wound may be tried again, with another kit)
    if (hp.parts[w.part] === 0 && lethalPart(w.part)) kill(s, patient, 'surgery', null);
  }
  return { ok, wound: k };
}
export { illDef };

// ---- v0.9 CMB (better combat): wounds in plain words by body part, and the marks a sprite shows ----
// woundsByPart(col): [{ part: PART_IDS id, name, lines: ['a deep cut, bleeding', ...] }] for the parts that carry a wound,
// head to legs, each wound sized by its damage (COMBAT2 words, js/data/combat2.js CMB2_WORDS). woundMarks(e): the marks
// a sprite shows { bleed, limp, bandage } for a colonist (bleed: an untended wound that bleeds or internal bleeding;
// bandage: a tended wound; limp: a leg under half its hp or a broken leg) or a foe (bleed under 60% hp, limp under 30%).
// Read-only; the UI and the renderer call them only while COMBAT2 is on.
import { CMB2_WORDS } from '../../data/combat2.js';
const sizeWord = (d) => CMB2_WORDS.size[d >= 16 ? 3 : d >= 9 ? 2 : d >= 4 ? 1 : 0];
/** One wound in plain words. */
export function woundWords(w) {
  const W2 = CMB2_WORDS, st = W2.state, kind = W2.kind[w.kind] || w.kind;
  if (w.kind === 'fracture') return `a ${kind}, ${w.set ? st.set : st.unset}`;
  const head = `${sizeWord(w.dmg | 0)} ${kind}`;
  const state = (w.infected | 0) > 0 ? st.infected : w.ib ? st.inside : w.tended > 0 ? st.bandaged : w.bleed > 0 ? st.bleeding : st.healing;
  return `${head}, ${state}`;
}
export function woundsByPart(col) {
  const out = [];
  const ws = (col && col.hp && col.hp.wounds) || [];
  PART_IDS.forEach((p, k) => {
    const lines = [];
    for (const w of ws) if ((w.part | 0) === k) lines.push(woundWords(w));
    if (lines.length) out.push({ part: p, name: CMB2_WORDS.part[p], lines });
  });
  return out;
}
export function woundMarks(e) {
  if (!e || !e.hp) return null;
  if (Array.isArray(e.hp.parts)) {
    if (e.hp.dead) return null;
    let bleed = false, bandage = false, limp = false;
    for (const w of e.hp.wounds || []) {
      if ((w.tended === 0 && w.bleed > 0) || w.ib) bleed = true;
      if (w.tended > 0 && w.kind !== 'fracture') bandage = true;
      if (w.kind === 'fracture' && (w.part === 4 || w.part === 5)) limp = true;
    }
    for (const k of [4, 5]) if ((e.hp.parts[k] | 0) * 2 < PART_HP[k]) limp = true;
    return bleed || bandage || limp ? { bleed, limp, bandage } : null;
  }
  const max = e.hp.max | 0, hp = e.hp.hp | 0;
  if (max <= 0 || hp >= max) return null;
  const bleed = hp * 100 < max * 60, limp = hp * 100 < max * 30;
  return bleed || limp ? { bleed, limp, bandage: false } : null;
}

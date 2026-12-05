// Drink and inebriation at the tavern (docs/TAVERN.md 2.3, 2.9; step T.2). Owner F. Data: js/data/tavern.js INE, TAV.
//
// Inebriation is 0-255 (absent = 0). It is kept in the tavern record, s.colony.tav.ine = { [colId]: n } (created by
// the first drink poured at a location; a hold with no tavern never has it, so its hash is unchanged). A colonist
// field `colonist.ine` (docs/TAVERN.md 5) would need A's schema; the accessors below are the only readers, so the
// store can move there later without touching callers.
//   - a drink poured at a location adds food.joy x INE.perJoy (ale 24, glowcap spirit 32); a people with
//     drinkLean 'abstain' takes tea or water: the joy and none of the inebriation;
//   - it falls INE.decayPerH an hour (decayIne: called once an hour by K's tavern system; the C2.4 amortised needs
//     pass takes it over by request);
//   - bands (bandOf), at exactly 25 / 55 / 80: Merry (joy gain x1.2, chat x1.5), Drunk (work -25 %, walk -10 %,
//     performance -15, can brawl), Sodden (sleeps it off for 4 h where they stand, then "Hungover").
// Determinism: no RNG. Jobs are plain saved data.

import { FIX } from '../core/schema.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { RUN, NEXT, makeJob, registerToil, thinkHooks, setThinkHooks, requestThink, END } from '../work/jobs.js';
import { endJob } from '../work/reserve.js';
import { def } from './defs.js';
import { satisfy, NEED } from './needs.js';
import { addThought } from './mood.js';
import { INE, TAV } from '../../data/tavern.js';

const BAND = Object.freeze(Object.fromEntries(INE.bands.map((b) => [b.id, b])));
const tavRec = (s) => (s && s.colony && s.colony.tav) || null;

/** The colonist's inebriation, 0-255. */
export function ineOf(s, col) {
  const t = tavRec(s);
  return t && t.ine && col ? t.ine[col.id] | 0 : 0;
}
/** Set it (0 removes the entry; the map is created only when a value is written). */
export function setIne(s, col, v) {
  const t = tavRec(s);
  if (!t || !col) return 0;
  const n = Math.max(0, Math.min(INE.max, v | 0));
  if (n === 0) { if (t.ine) delete t.ine[col.id]; return 0; }
  if (!t.ine) t.ine = {};
  t.ine[col.id] = n;
  return n;
}
/** The band of an inebriation value: null, 'merry', 'drunk' or 'sodden' (each from its `at`, inclusive). */
export function bandOf(ine) {
  let id = null;
  for (const b of INE.bands) if ((ine | 0) >= b.at) id = b.id;
  return id;
}
export const colBand = (s, col) => bandOf(ineOf(s, col));
export const isDrunk = (s, col) => ineOf(s, col) >= BAND.drunk.at;
export const isSodden = (s, col) => ineOf(s, col) >= BAND.sodden.at;
/** Percent modifiers of the bands (100 = none). */
export const joyGainPct = (s, col) => (ineOf(s, col) >= BAND.merry.at ? BAND.merry.joyPct : 100);
export const chatPct = (s, col) => (ineOf(s, col) >= BAND.merry.at ? BAND.merry.chatPct : 100);
export const workPct = (s, col) => (ineOf(s, col) >= BAND.drunk.at ? BAND.drunk.workPct : 100);
export const walkPct = (s, col) => (ineOf(s, col) >= BAND.drunk.at ? BAND.drunk.walkPct : 100);
export const performMod = (s, col) => (ineOf(s, col) >= BAND.drunk.at ? BAND.drunk.perform : 0);
export const canBrawl = (s, col) => !!BAND.drunk.brawl && isDrunk(s, col);

/** Does the colonist's people abstain (tea or water at the tavern)? */
export function abstains(col) {
  const a = col ? def('ancestry', col.anc) : null;
  return !!a && a.drinkLean === 'abstain';
}

/** One hour of decay for every colonist in the map (sorted ids; entries at 0 vanish). */
export function decayIne(s, hours = 1) {
  const t = tavRec(s);
  if (!t || !t.ine) return;
  for (const k of Object.keys(t.ine)) {
    const v = (t.ine[k] | 0) - INE.decayPerH * hours;
    if (v > 0) t.ine[k] = v; else delete t.ine[k];
  }
}

/**
 * A drink poured for `col` at a location. itemKey: the drink's item id (null: tea or water for an abstainer, or no
 * stock); o.joyPct: the location's joy factor (no keeper: TAV.noKeeper.joyPct); o.fineVessel: served in a Fine+
 * goblet. Returns { joy (points), ine (the new value), band, sodden (just crossed into Sodden) }.
 */
export function drinkAt(s, col, itemKey, o = {}) {
  const d = itemKey ? def('item', itemKey) : null, f = d && d.food;
  const base = f ? f.joy | 0 : (def('item', 'ale') && def('item', 'ale').food ? def('item', 'ale').food.joy | 0 : 6);
  const was = ineOf(s, col);
  let joy = base * INE.perJoy;
  joy = Math.floor((joy * joyGainPct(s, col)) / 100);
  joy = Math.floor((joy * (o.joyPct === undefined ? 100 : o.joyPct)) / 100);
  satisfy(col, 'joy', joy * FIX);
  if (f && f.nutr) satisfy(col, 'food', (f.nutr | 0) * FIX);
  let now = was;
  if (f && !abstains(col)) now = setIne(s, col, was + (f.joy | 0) * INE.perJoy);
  addThought(s, col, 'drank');
  if (o.fineVessel) addThought(s, col, 'tav_fine_goblet');
  if (was < BAND.merry.at && now >= BAND.merry.at) addThought(s, col, 'tav_merry');
  const sodden = was < BAND.sodden.at && now >= BAND.sodden.at;
  if (sodden && col.job && !col.job.brk && !col.drafted) { endJob(s, col, END.INTERRUPT); requestThink(s, col.id); }
  return { joy, ine: now, band: bandOf(now), sodden };
}

// ---- Sodden: sleep it off -------------------------------------------------------------------------------------
/** The forced-hook job of a Sodden colonist: lie down where they are for INE sodden sleepH hours. */
export function soddenJob(s, col) {
  if (col.drafted || col.breakState || col.hp.down || !isSodden(s, col)) return null;
  if (col.job && col.job.type === 'tavsleep') return null;
  return makeJob('tavsleep', -1, [{ t: 'tavsleep', n: BAND.sodden.sleepH * TICKS_PER_HOUR }], { need: true });
}
registerToil('tavsleep', (s, col, job, toil) => {
  const w = job.work++;
  if (w % (TICKS_PER_HOUR / 60) === 0) satisfy(col, 'rest', Math.floor((10 * FIX) / 60));
  if (w + 1 < toil.n) return RUN;
  if (!isSodden(s, col) && BAND.sodden.after) addThought(s, col, BAND.sodden.after);
  return NEXT;
});

/** Install the Sodden think hook (idempotent): it goes first among the forced jobs' fallbacks. */
export function installDrink() {
  const h = thinkHooks();
  const prev = h.forced;
  if (prev && prev.drink) return;
  const f = (s, col) => (prev ? prev(s, col) : null) || (tavRec(s) && tavRec(s).ine ? soddenJob(s, col) : null);
  f.drink = true;
  setThinkHooks({ forced: f });
}

export { INE, TAV, NEED };

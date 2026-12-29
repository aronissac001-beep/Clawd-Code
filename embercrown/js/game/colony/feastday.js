// Feast days (v0.12.3): the hold sits down together. A Master cook's stove (add-on feast_hall, js/data/addons.js) lets a feast
// be called from any dining hall: command `feast` { roomId }. It is held there at FEAST_HOUR the next day, once a season.
//
// What it takes. One cooked meal for everybody who eats (the coal-eating Kilnfolk only come for the company), the best ones
// first. If the stores fall short on the day, or the hall is gone, the feast is called off and may be called again; while a
// raid is on it waits a day.
// What it gives. Everybody has eaten, everybody has the thought `feast`, and those who sat side by side like each other more.
//
// Saved: s.colony.feast = { at: a tile of the hall, day: the day it is held (-1 none), last: the day of the last one (-1) }, made
// when the first feast is called, so a hold that never calls one is as before. No random draw.
import { registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { TICKS_PER_HOUR, DAYS_PER_SEASON, hourOf, dayOf } from '../core/time.js';
import { W, PLANE } from '../core/grid.js';
import { FIX, SKILL_IDS } from '../core/schema.js';
import { raidLive } from '../core/state.js';
import { def } from './defs.js';
import { forEachItem, freeCount, consume } from '../work/items.js';
import { benchHasRule } from '../work/addons.js';
import { roomById, roomInfo } from '../world/rooms.js';
import { addThought } from '../people/mood.js';
import { addOpinion } from '../people/social.js';
import { mineralEater, satisfy } from '../people/needs.js';
import { sendLetter, fillText } from '../threat/letters.js';
import { addChron } from './chronicle.js';

export const FEAST_HOUR = 18;
const COOK = SKILL_IDS.indexOf('cooking');
const LIKE = 3;   // opinion two people who sat side by side gain of each other
export const FEAST_WORDS = Object.freeze({
  heldTitle: 'The feast', held: 'The whole hold sat down together: {n} at the table. {cook} cooked for them.',
  offTitle: 'No feast tonight', offFood: 'There are {have} cooked meals for {need} mouths. Call the feast again when the kitchen has caught up.',
  offHall: 'The dining hall it was called in is gone.',
});

const recOf = (s) => (s.colony && s.colony.feast) || null;
const seasonOfDay = (d) => Math.floor(d / DAYS_PER_SEASON);
const living = (s) => s.col.filter((c) => c && !c.hp.dead && !c.gone);
/** How many cooked meals the feast eats: one for everybody who eats food. */
export const mouths = (s) => living(s).filter((c) => !mineralEater(c)).length;
/** The cooked meals in the stores nobody has claimed: [[id, joy, nutrition, free]], the best first. */
function mealsOf(s) {
  const out = [];
  forEachItem(s, (it) => { const d = def('item', it.k); if (!it.f && d && d.cat === 'meals' && d.food) { const n = freeCount(s, it.id); if (n > 0) out.push([it.id, d.food.joy | 0, d.food.nutr | 0, n]); } });
  return out.sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0] - b[0]);
}
export const mealsFree = (s) => mealsOf(s).reduce((n, m) => n + m[3], 0);
/** Is there a stove a Master cook runs? */
const kitchen = (s) => s.bld.some((b) => b && b.st === 'done' && benchHasRule(s, b, 'feastDay'));

/**
 * Why no feast can be called in room `roomId` now, or null when one can: 'room' (no dining hall), 'cook' (no Master cook with a
 * stove), 'called' (one is set), 'season' (this season's is held), 'food' (not a cooked meal for everybody).
 */
export function feastWhy(s, roomId) {
  const info = roomById(s, roomId) ? roomInfo(s, roomId) : null, r = recOf(s), day = dayOf(s.tick);
  if (!info || info.role !== 'dining') return 'room';
  if (r && r.day >= 0) return 'called';
  if (r && r.last >= 0 && seasonOfDay(r.last) >= seasonOfDay(day + 1)) return 'season';
  if (!kitchen(s)) return 'cook';
  return mealsFree(s) < mouths(s) ? 'food' : null;
}
/** Command: call a feast in dining hall `roomId` for tomorrow evening. */
export function callFeast(s, c) {
  const why = feastWhy(s, c.roomId);
  if (why) return { ok: false, reason: why };
  const rec = roomById(s, c.roomId);
  let at = -1;
  for (let y = rec.y0; y <= rec.y1 && at < 0; y++) for (let x = rec.x0; x <= rec.x1; x++) { const i = (rec.z | 0) * PLANE + y * W + x; if (s.rt.room[i] === c.roomId) { at = i; break; } }
  const old = recOf(s);
  s.colony.feast = { at, day: dayOf(s.tick) + 1, last: old ? old.last : -1 };
  return { ok: true };
}

/** Hourly: hold the feast that is due. */
export function feastSystem(s) {
  const r = recOf(s);
  if (!r || r.day < 0 || s.tick % TICKS_PER_HOUR !== 0) return null;
  const day = dayOf(s.tick);
  if (day < r.day || (day === r.day && hourOf(s.tick) < FEAST_HOUR)) return null;
  if (raidLive(s)) { r.day = day + 1; return null; }
  const id = s.rt.room[r.at] | 0, info = id ? roomInfo(s, id) : null;
  if (!info || info.role !== 'dining') { r.day = -1; return sendLetter(s, 'minor', { title: FEAST_WORDS.offTitle, text: FEAST_WORDS.offHall, data: { k: 'feast' } }); }
  const who = living(s), need = mouths(s), meals = mealsOf(s), have = meals.reduce((n, m) => n + m[3], 0);
  if (!who.length || have < need) { r.day = -1; return sendLetter(s, 'minor', { title: FEAST_WORDS.offTitle, text: fillText(FEAST_WORDS.offFood, { have, need }), data: { k: 'feast' } }); }
  let k = 0;
  for (const c of who) {
    if (!mineralEater(c)) {
      while (meals[k][3] <= 0) k++;
      meals[k][3]--; consume(s, meals[k][0], 1); satisfy(c, 'food', meals[k][2] * FIX);
    }
    addThought(s, c, 'feast');
  }
  if (who.length > 1) for (let i = 0; i < who.length; i++) { const a = who[i], b = who[(i + 1) % who.length]; if (a !== b) { addOpinion(s, a.id, b.id, LIKE); addOpinion(s, b.id, a.id, LIKE); } }
  r.day = -1; r.last = day;
  addChron(s, 'people', 'chron_feast', { n: who.length });
  return sendLetter(s, 'minor', { title: FEAST_WORDS.heldTitle, text: fillText(FEAST_WORDS.held, { n: who.length, cook: cookName(s) }), data: { k: 'feast', tile: r.at } });
}
function cookName(s) { let best = null; for (const c of living(s)) if (!best || cookLvl(c) > cookLvl(best)) best = c; return best ? best.name : 'The kitchen'; }
const cookLvl = (c) => (c.sk[COOK] ? c.sk[COOK][0] | 0 : 0);

/** Register the feast (idempotent). */
export function installFeast() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'feast')) registerSystem('colony', 'feast', feastSystem, 150);
  if ('feast' in COMMANDS) registerApplier('feast', callFeast);
}

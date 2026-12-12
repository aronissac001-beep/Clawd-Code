// v0.8 FSH: the early-food advisor (owner FSH). Runs only while FISH2 is on (js/game/work/fishing.js fish2On); with it off
// nothing is read or written, so every hold plays and hashes as before.
//
// Once per hold, on the hour after the first day, when the stores hold FISH2.advDays days of food or fewer for the living
// (js/data/advice.js foodDays, the same count as the HUD chip) the hold gets one plain letter (js/data/fish.js ADVICE):
// how long the food lasts and what to do (plant a field, fish, hunt, forage, buy from caravans). It is a choice letter
// (data.k 'fsh2Advice') so it opens on its own and waits FISH2.advHours; js/ui/fishui.js adviceNote adds a button for each
// tool to the letter. A founded hold's provisions last about 40 days, so the letter comes about 10 days before they run
// out; a hold that founds with less (or loses its stores) hears it as soon as it falls under the line.
//
// Saved state (lazy): s.colony.fadv = { d: day sent, f: whole days of food then }. Its presence means "sent".

import { TICKS_PER_HOUR, TICKS_PER_DAY, dayOf } from '../core/time.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { sendLetter, fillText, onChoice } from '../threat/letters.js';
import { foodDays } from '../../data/advice.js';
import { fish2On } from '../work/fishing.js';
import { FISH2, ADVICE } from '../../data/fish.js';

const alive = (s) => (s.col || []).filter((c) => c && !(c.hp && c.hp.dead)).length;
/** The advisor record, or null (never created by a read). */
export const adviceRec = (s) => (s && s.colony && s.colony.fadv) || null;

/** Should the letter go now? (pure read) */
export function adviceDue(s) {
  if (!fish2On() || adviceRec(s) || s.tick < TICKS_PER_DAY) return false;
  if (alive(s) === 0) return false;
  let d = 99;
  try { d = foodDays(s); } catch (_) { d = 99; }
  return d <= FISH2.advDays;
}
/** Send the letter (the hourly check, also for tests). Returns the letter or null. */
export function sendAdvice(s) {
  if (!adviceDue(s)) return null;
  const days = Math.max(0, Math.floor(foodDays(s))), n = alive(s);
  s.colony.fadv = { d: dayOf(s.tick), f: days };
  return sendLetter(s, 'choice', { title: ADVICE.title, text: fillText(ADVICE.text, { left: days < 1 ? 'less than a day' : days === 1 ? 'one more day' : `${days} more days`, who: n === 1 ? 'one' : `all ${n} of us` }), data: { k: 'fsh2Advice', days }, choices: ADVICE.choices.slice(), deflt: 0, hours: FISH2.advHours });
}
/** The hourly system (slot 'colony'): quiet while FISH2 is off or once the letter has gone. */
export function adviceTick(s) {
  if (s.tick % TICKS_PER_HOUR !== 0 || !fish2On() || adviceRec(s)) return;
  sendAdvice(s);
}
onChoice('fsh2Advice', () => {});

/** Install (work/index.js installWork, the FSH section): the hourly check. */
export function installAdvisor() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'fsh2advice')) registerSystem('colony', 'fsh2advice', adviceTick);
}

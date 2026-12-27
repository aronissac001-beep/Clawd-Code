// The hold's age, for the look of the screen only (owner K; the look of the ages). One pure function of what the hold
// knows: nothing is saved, nothing in the simulation reads it, and it draws no random number.
//   1 Timber    the start
//   2 Forge     Smithing is known
//   3 Crown     4 technologies of the eras Hold and Crown are known
//   4 Steam     Steam engines are known, or 4 technologies of the era Works
//   5 Electric  Electricity is known
// The highest that applies counts, so a hold that skips an age is never sent back.
import { all } from './defs.js';
import { hasTech } from './research.js';

/** The ids of the ages, 1 to 5 (index 0 is Timber). */
export const ERA_IDS = Object.freeze(['timber', 'forge', 'crown', 'steam', 'electric']);
/** How many technologies of an age's own eras stand for the age itself. */
export const ERA_NEED = 4;

/** The age of a hold, 1..5. */
export function eraOf(s) {
  if (hasTech(s, 'electricity')) return 5;
  let late = 0, high = 0;
  for (const t of all('tech')) {
    if (t.era !== 'works' && t.era !== 'hold' && t.era !== 'crown') continue;
    if (!hasTech(s, t.id)) continue;
    if (t.era === 'works') late++; else high++;
  }
  if (late >= ERA_NEED || hasTech(s, 'steam')) return 4;
  if (high >= ERA_NEED) return 3;
  return hasTech(s, 'smithing') ? 2 : 1;
}

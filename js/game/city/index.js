// The city (workstream M, EMBERCROWN-CITY.md H32): one entry point for js/game/city/*. Importing has no side effects;
// installCity() registers the tick systems (slot 'colony'). Each system runs only in a hold that carries its record
// (s.colony.polity for the circles), so installing changes no legacy hash (12.1).
//   C3.2 circles (5.1, 5.2, 5.4). Petitions, laws, the Moot and unrest (C3.3-C3.6) add their systems here.
import { registerSystem, tickSystems } from '../core/bus.js';
import { circlesSystem, rivalOpinion as rivalOp } from './circles.js';
import { setRivalOpinion } from '../people/social.js';

export * as circles from './circles.js';
export { polityRec, polityOn, ensurePolity, circlesOf, activeCircles, circleById, tiesOf, membersOf, circleName,
  addStanding, grantStanding, rivalsOf, rivalOpinion } from './circles.js';

const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
const reg = (slot, name, fn, order = 0) => { if (!has(slot, name)) registerSystem(slot, name, fn, order); };

/** Register M's city systems (idempotent). Order 142: after offices (135), visitors, justice and the tavern, before renown (145). */
export function installCity() {
  reg('colony', 'circles', circlesSystem, 142);
  setRivalOpinion(rivalOp);   // 5.4: rival circles sour a chat (social.js; only with s.colony.polity)
}

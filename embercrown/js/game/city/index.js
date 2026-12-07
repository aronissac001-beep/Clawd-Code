// The city (workstream M, EMBERCROWN-CITY.md H32): one entry point for js/game/city/*. Importing has no side effects;
// installCity() registers the tick systems (slot 'colony'). Each system runs only in a hold that carries its record
// (s.colony.polity for the circles), so installing changes no legacy hash (12.1).
//   C3.2 circles (5.1, 5.2, 5.4); C3.4 laws (141); C3.3 petitions and C3.6 unrest (143). The Moot (C3.5) adds its own here.
import { registerSystem, tickSystems } from '../core/bus.js';
import { circlesSystem, rivalOpinion as rivalOp } from './circles.js';
import { setRivalOpinion } from '../people/social.js';
import { registerApplier, COMMANDS } from '../core/commands.js';
import { lawsSystem, installLaws, bookOf, optionOf, lawOf, voteNeed, cooldownLeft, pendingOf, proposeLaw, lawLocked } from './laws.js';
import { petitionsSystem, installPetitions, setLawHooks, lawOption } from './petitions.js';
import { installUnrest } from './unrest.js';
import { installMoot } from './moot.js';
import { installCityType } from './citytype.js';
import { installInbound } from './inbound.js';
import { setDistrictAdults } from './scale.js';
import { liveCity } from './switch.js';
import { abstractDistricts } from './record.js';

export * as circles from './circles.js';
export * as laws from './laws.js';
export * as petitions from './petitions.js';
export * as unrest from './unrest.js';
export * as moot from './moot.js';
export * as citytype from './citytype.js';
export * as scale from './scale.js';
export { cityMod, cityMul, worldEffect, typeOf, becomingOf } from './citytype.js';
export { polityRec, polityOn, ensurePolity, circlesOf, activeCircles, circleById, tiesOf, membersOf, circleName,
  addStanding, grantStanding, rivalsOf, rivalOpinion } from './circles.js';

const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
const reg = (slot, name, fn, order = 0) => { if (!has(slot, name)) registerSystem(slot, name, fn, order); };

/** Register M's city systems (idempotent). Order 142: after offices (135), visitors, justice and the tavern, before renown (145). */
export function installCity() {
  reg('colony', 'circles', circlesSystem, 142);
  setRivalOpinion(rivalOp);   // 5.4: rival circles sour a chat (social.js; only with s.colony.polity)
  reg('colony', 'laws', lawsSystem, 141);          // C3.4: law changes take force at dawn
  installLaws();
  reg('colony', 'petitions', petitionsSystem, 143); // C3.3
  installPetitions();
  // The book's laws once it exists (the first dawn of a hold with circles); before that, petitions' own reading.
  const noBookLawful = (s) => { const o = optionOf('rule', lawOption(s, 'rule')); return !(o && o.gov && o.gov.moot === 'vote'); };
  setLawHooks({ option: (s, l) => (bookOf(s) ? lawOf(s, l) : null),
    canChange: (s, l) => (bookOf(s) ? !voteNeed(s, l) && !cooldownLeft(s, l) && !pendingOf(s, l) && !lawLocked(s, l) : noBookLawful(s)),
    enact: (s, l, o) => proposeLaw(s, l, o, 'petition').ok });
  installUnrest();                                  // C3.6: system 'unrest' at 143 and the work-speed hook
  if ('law' in COMMANDS) registerApplier('law', (s, c) => proposeLaw(s, c.law, c.opt));
  installMoot();   // C3.5: system 'moot' at 144 (hour 2, after circles and petitions), the Moot's vote, the Speaker
  installCityType();   // C5.2: system 'citytype' at 146, after renown
  installInbound();    // C7.6: hosts bound for other districts, strongholds, the live district's inbound queue
  // C7.5: the other districts' adults count toward the city's size
  setDistrictAdults(() => { const r = liveCity(); return r ? abstractDistricts(r).reduce((a, d) => a + (d.adults | 0), 0) : 0; });
}

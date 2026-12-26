// Hold verbs (EMBERCROWN-FORTRESS.md 1.2, 3.10). Owner K. The five former charter mechanics, which
// every hold now has: nothing is chosen, and renown (js/data/renown.js, colony/renown.js) only steers who
// visits. Step Z2.4 adds the winch every hold has (winch.js: the vertical hauling shortcut, 2.3), inert until one is
// built. (Learning by doing was a verb here until v0.10.0; it is js/game/colony/knowledge.js now.)

import { VERB as commissions } from './commissions.js';
import { VERB as herds } from './herds.js';
import { VERB as lightnet } from './lightnet.js';
import { VERB as outbound } from './outbound.js';
import { VERB as garrisons } from './garrisons.js';
import { VERB as winch } from './winch.js';

export const VERBS = Object.freeze({ commissions, herds, lightnet, outbound, garrisons, winch });
/** The five former charter mechanics. */
export const VERB_IDS = Object.freeze(['commissions', 'herds', 'lightnet', 'outbound', 'garrisons']);
/** Every verb the system ticks: the five, then the winch. */
export const TICK_IDS = Object.freeze([...VERB_IDS, 'winch']);

/** Tick system (slot 'colony'): each verb's tick, in TICK_IDS order. */
export function verbsSystem(s) { for (const id of TICK_IDS) VERBS[id].tick(s); }

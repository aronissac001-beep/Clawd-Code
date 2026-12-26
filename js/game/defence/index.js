// Defence (owner H): towers, traps, ballista, spire and the lit-tile bonus (v0.6.2: no Hearth night shot).
// Importing has no side effects; installDefence() registers the tick systems (slot 'defence') and
// the BUS.dmgMult light handler. Stage 1b turns on the brazier bonus; Stage 2
// (stage2()) the traps with their rearm giver, the ballista, tower range and cover, early warnings.

import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { litBonus } from './braziers.js';
import { towersSystem } from './towers.js';
import { trapsSystem, installTraps } from './traps.js';
import { ballistaSystem } from './ballista.js';
import { spireSystem } from './spire.js';
import { enginesSystem } from './engines.js';
// ---- v0.8 MIL (military depth) ----
import { installPlans } from './plans.js';
// ---- v0.11 ARC (the arc tower) ----
import { arcSystem } from './arctower.js';

export * as braziers from './braziers.js';
export * as towers from './towers.js';
export * as traps from './traps.js';
export * as ballista from './ballista.js';
export * as spire from './spire.js';
export * as engines from './engines.js';
// ---- v0.8 MIL (military depth) ----
export * as plans from './plans.js';
// ---- v0.11 ARC ----
export * as arctower from './arctower.js';

const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
const reg = (slot, name, fn, order = 0) => { if (!has(slot, name)) registerSystem(slot, name, fn, order); };

/** Register H's defence systems (idempotent). */
export function installDefence({ light = true } = {}) {
  reg('defence', 'towers', towersSystem, 10);
  reg('defence', 'traps', trapsSystem, 20);
  reg('defence', 'ballista', ballistaSystem, 30);
  reg('defence', 'spire', spireSystem, 40);
  reg('defence', 'engines', enginesSystem, 35);   // C9.4: the stonethrower and the bolt battery (no-op without one)
  if (light && !BUS.dmgMult.includes(litBonus)) BUS.dmgMult.push(litBonus);
  installTraps();
  // ---- v0.8 MIL (military depth): defPlan and defAlert, the engine crew filter (inert while MIL2 is off)
  installPlans();
  // ---- v0.11 ARC: the arc tower (nothing without a foe on the map and a wire in the hold)
  reg('defence', 'arctower', arcSystem, 36);
}

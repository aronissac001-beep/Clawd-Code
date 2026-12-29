// Prosperity tiers (doc 8.4). Owner K. Provisional API; Camp only in Stage 1b, to Village in Stage 2.
//
// s.colony.tier is the tier index (js/data/tiers.js file order). The next tier is reached when its
// wealth, colonist count, finished structures (bld) and known techs (techs) all hold for one full game day (no tier asks for a slain
// beast: EMBERCROWN-FORTRESS.md 1.4); tiers never drop. Checked every game hour. The start of the
// current streak is s.colony.tierSince (tick, -1 none): an addition to the colony record requested
// from A (C2-full); colonyFromPlain keeps unknown keys, so it is saved meanwhile.

import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { emit } from '../core/events.js';
import { all, def } from './defs.js';
import { computeWealth } from './wealth.js';
import { hasTech } from './research.js';
import { addThoughtAll } from '../people/mood.js';

export const tierList = () => all('tier');
export const tierDef = (s) => tierList()[s.colony.tier] || null;
export const tierIndex = (id) => tierList().findIndex((t) => t.id === id);
/** True when the colony's tier is at least the tier id (unknown ids count as reached). */
export function atLeast(s, id) { const i = tierIndex(id); return i < 0 || s.colony.tier >= i; }

const livingColonists = (s) => s.col.reduce((n, c) => n + (c.hp.dead ? 0 : 1), 0);
/** Is a structure of def id finished somewhere in the hold? */
export const hasBuilt = (s, id) => s.bld.some((b) => !!b && b.def === id && b.st === 'done');
/** Does the colony meet a tier's conditions right now? */
export function meets(s, t, wealth = computeWealth(s).total) {
  if (!t) return false;
  if (livingColonists(s) < t.colonists) return false;
  for (const id of t.bld || []) if (!hasBuilt(s, id)) return false;
  for (const id of t.techs || []) if (!hasTech(s, id)) return false;
  return wealth >= t.wealth;
}

/** Tick system (slot 'colony'). */
export function tiersSystem(s) {
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  const c = s.colony, next = tierList()[c.tier + 1];
  if (c.tierSince === undefined) c.tierSince = -1;
  if (!next || !meets(s, next)) { c.tierSince = -1; return; }
  if (c.tierSince < 0) { c.tierSince = s.tick; return; }
  if (s.tick - c.tierSince < TICKS_PER_DAY) return;
  c.tier++;
  c.tierSince = -1;
  addThoughtAll(s, 'hold_grew');   // v0.12.3
  emit(s, 'tierUp', { tier: next.id });
}

/**
 * The tier for the Colony panel (8.4): the current tier and what the next one asks, with what the
 * colony has now. Camp (index 0) is where every colony starts. `next` is null at the last tier.
 * next.bld: [{ id, name, done }] the structures the rank asks for; next.techs: [{ id, name, done }] its techs.
 */
export function tierView(s) {
  const t = tierDef(s), next = tierList()[s.colony.tier + 1] || null;
  const v = { id: t ? t.id : null, name: t ? t.name : '', text: t ? t.text || '' : '', next: null };
  if (next) {
    const w = computeWealth(s).total;
    v.next = { id: next.id, name: next.name, wealth: [w, next.wealth], colonists: [livingColonists(s), next.colonists], bld: (next.bld || []).map((id) => ({ id, name: (def('structure', id) || {}).name || id, done: hasBuilt(s, id) })),
      techs: (next.techs || []).map((id) => ({ id, name: (def('tech', id) || {}).name || id, done: hasTech(s, id) })),
      since: s.colony.tierSince === undefined ? -1 : s.colony.tierSince };
  }
  return v;
}

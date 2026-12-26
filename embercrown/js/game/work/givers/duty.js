// Someone for the pump and the treadwheel (v0.10.2). Both stand in the Haul work after the hauling itself, and in a small busy
// hold the hauling never ends, so a pump could wait for days. Here a machine that calls comes before a hauler's next haul:
//   at once      a pump whose pipe runs low (pumps.js PUMP_HOOK.call), and the treadwheel that turns such a pump;
//   after waitH  any other hand pump or treadwheel that has work, counted from the last time someone worked it (b.wk, a tick).
// One person a machine (the claim). crewWhy says why nobody is at a machine that calls (its card, world/sensors.js mechWhy).
// Deterministic: buildings in s.bld order, no draws; quiet in a hold with no pump and no treadwheel.
import { WORK_IDS } from '../../core/schema.js';
import { bldById } from '../../core/state.js';
import { TICKS_PER_HOUR } from '../../core/time.js';
import { keyBld, isReserved } from '../jobs.js';
import { footprint } from '../construct.js';
import { standSpot } from '../windex.js';
import { able } from '../../people/health.js';
import { PUMP_HOOK, isPump, pumpWanted, pumpDriven } from '../../world/pumps.js';
import { netOf } from '../../world/power.js';
import { treadWanted, bindCrew } from '../../world/sensors.js';
import { PUMP_GIVER } from './pump.js';
import { TREAD_GIVER } from './tread.js';

export const DUTY = Object.freeze({ waitH: 2 });
const HAUL_W = WORK_IDS.indexOf('haul');
const isTread = (b) => !!b && b.def === 'treadwheel';
const onPipe = (s, b) => !!PUMP_HOOK.state && !!PUMP_HOOK.state(s, b);
/** Does machine b want hands now (whoever is at it)? */
const calls = (s, b) => (isPump(b) ? pumpWanted(s, b) && !pumpDriven(s, b) : isTread(b) && treadWanted(s, b));
/** ... and before the next haul? */
function pressing(s, b) {
  if (!calls(s, b)) return false;
  if (s.tick - (b.wk | 0) >= DUTY.waitH * TICKS_PER_HOUR) return true;
  if (isPump(b)) return onPipe(s, b);
  const n = netOf(s, b);
  return !!n && n.consumers.some((id) => { const c = bldById(s, id); return isPump(c) && onPipe(s, c) && pumpWanted(s, c); });
}
const giverOf = (b) => (isPump(b) ? PUMP_GIVER : TREAD_GIVER);
const taken = (s, b) => isReserved(s, keyBld(b.id), -1);

/** Asked for anyone with Haul on, before their work (think.js). */
export const DUTY_GIVER = Object.freeze({
  id: 'duty', work: 'haul', order: 0,
  board: (s) => s.bld.some((b) => (isPump(b) || isTread(b)) && !taken(s, b) && pressing(s, b)),
  candidates(s, col, k) {
    const out = [];
    for (const b of s.bld) {
      if (!(isPump(b) || isTread(b)) || taken(s, b) || !pressing(s, b)) continue;
      const t = giverOf(b).fromTarget(s, col, { kind: 'bld', id: b.id });
      if (t) out.push(t);
    }
    out.sort((p, q) => p.d - q.d || p.key - q.key);
    return out.slice(0, k);
  },
  valid(s, col, t) { return giverOf(bldById(s, t.id)).valid(s, col, t); },
  make(s, col, t) { return giverOf(bldById(s, t.id)).make(s, col, t); },
  keyOf: (t) => t.key,
});

/** Why nobody works machine b though it calls: { x, fix } (mech2.why.<x>), or null when it does not call or someone comes. */
export function crewWhy(s, b) {
  if (!calls(s, b) || taken(s, b)) return null;
  const hands = s.col.filter((c) => c && !c.hp.dead && c.prio && c.prio[HAUL_W] > 0);
  if (!hands.length) return { x: 'noHauler', fix: 'work' };
  const fit = hands.filter((c) => able(c) && !c.drafted);
  if (!fit.length) return { x: 'haulersOut' };
  const near = fit.filter((c) => standSpot(s, c, footprint(s, b)).i >= 0);
  if (!near.length) return { x: 'noWay' };
  return { x: near.every((c) => c.job && c.job.type === 'sleep') ? 'haulersSleep' : 'haulersBusy' };
}
bindCrew(crewWhy);

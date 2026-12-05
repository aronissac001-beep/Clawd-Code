// The tick (doc 12.3). Owner A. Systems register through bus.js; this file only fixes the order.
//   tick(s): s.tick += 1, every registered system in TICK_ORDER, then endOfTick(s). A no-op once the
//   colony has fallen (s.colony.fallen, colony/fall.js), so a Ruin's state hash never changes.
//   endOfTick(s): regions, rooms, temperature, light, zone fields, flow fields - each only when
//   its dirty flag is set - then the dirty flags are cleared (C13: after any tick every derived
//   cache equals a rebuild from saved state).
// Commands (commands.js) are applied between ticks; speed is not sim state (one tick is one tick).
//   BusyThrottle (EMBERCROWN-CITY.md 3.2, C2.8): the "3x (busy)" rule for big holds. Frame-only: it reads real sim
//   time per frame and picks the loop's time scale (3x -> 2x while busy); it never touches the state, so a hold run at
//   3x, 2x or any mix of the two reaches the same hash at the same tick.

import { tickSystems, END_OF_TICK, endOfTickPass } from './bus.js';
import { newDirty } from './rtcontract.js';
import { CAPS2 } from '../../data/balance.js';

/** Debug / gate checks run after every tick: fn(s) -> null | string (a failure message). */
const afterTick = [];
export function addTickCheck(fn) { afterTick.push(fn); return () => { const i = afterTick.indexOf(fn); if (i >= 0) afterTick.splice(i, 1); }; }
export const tickCheckCount = () => afterTick.length;

export function tick(s) {
  if (s.colony.fallen === true) return;   // a fallen hold is a Ruin: nothing moves again (EMBERCROWN-FORTRESS.md 1.3; colony/fall.js)
  s.tick += 1;
  if (s.rulesAt !== undefined && s.tick >= s.rulesAt) { s.rules = 2; delete s.rulesAt; }   // City C2 (10.2): the dawn after the rules migration
  const sys = tickSystems();
  for (let i = 0; i < sys.length; i++) sys[i].fn(s);
  endOfTick(s);
  if (afterTick.length) {
    for (const fn of afterTick) { const msg = fn(s); if (msg) throw new Error(`tick ${s.tick}: ${msg}`); }
  }
}

export function endOfTick(s) {
  const d = s.rt.dirty;
  for (const pass of END_OF_TICK) {
    if (!d[pass]) continue;
    const fn = endOfTickPass(pass);
    if (fn) fn(s, d);
  }
  if (d.regions || d.rooms || d.temperature || d.light || d.zoneFields || d.flowFields || d.tiles.length) s.rt.dirty = newDirty();
}

/** Run n ticks. */
export function step(s, n = 1) { for (let i = 0; i < n; i++) tick(s); return s; }

/** Living colonists (the busy throttle's population gate). */
export function livingCount(s) { let n = 0; for (const c of s.col) if (c && !(c.hp && c.hp.dead)) n++; return n; }

/**
 * The busy throttle (3.2; CAPS2 busy* rows). Feed it each drawn frame's real sim time; read `mult(want)` for the
 * loop's time scale. At the 3x step (busyFromMult) with at least busyPop living people, a smoothed sim time per 60 Hz
 * frame over busyMs turns busy (runs at busyMult, 2x) until it falls under busyOffMs. Below busyPop, at any other
 * step, or paused it is never busy. Not sim state: never saved, never read by a system.
 */
export class BusyThrottle {
  constructor(cfg = CAPS2) { this.cfg = cfg; this.ms = 0; this.busy = false; }
  /** One drawn frame: `simMs` real ms spent in ticks since the last call, over `dtSec` seconds; `pop` living people;
   *  `want` the chosen multiplier. Returns whether the hold is busy now. */
  observe(simMs, dtSec, pop, want) {
    const c = this.cfg;
    if (want !== c.busyFromMult || (pop | 0) < c.busyPop) { this.busy = false; this.ms = 0; return false; }
    if (!(dtSec > 0) || !(simMs >= 0)) return this.busy;
    // while busy the loop runs fewer ticks: scale the sample back to the full rate so the test is the 3x load
    const per = (simMs / (dtSec * 60)) * (this.busy ? c.busyFromMult / c.busyMult : 1);
    this.ms += ((per - this.ms) * c.busyAlphaPct) / 100;
    if (!this.busy && this.ms > c.busyMs) this.busy = true;
    else if (this.busy && this.ms < c.busyOffMs) this.busy = false;
    return this.busy;
  }
  /** The time scale the loop should run at for the chosen multiplier. */
  mult(want) { return this.busy && want === this.cfg.busyFromMult ? this.cfg.busyMult : want; }
  reset() { this.ms = 0; this.busy = false; }
}

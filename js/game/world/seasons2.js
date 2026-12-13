// v0.9 SEA: seasons you can see and feel (behind SEASONS2, js/game/core/flags.js; data js/data/seasons2.js SEA2).
//
//   Saved: s.colony.world.sea2 = { v: 1, pack: 0-255, fy: year of the last Thaw flood (-1), hy: last heat day (-1) },
//   created on the first hour SEASONS2 runs (absent while the flag is off, so a legacy hold saves and hashes as before).
//   The hourly step (seasons2Hour, called from weather.js weatherSystem on whole hours):
//     Deepcold   the snowpack builds on open ground (SEA2.pack.deepcold an hour, more while it snows)
//     Thaw       the pack melts (pack.thaw an hour) into the weather record's wet (mud, weather.moveSpeedPct); the first
//                melt hour of a pack >= flood.minPack raises the river once a year (a v2 surge of a hashed 18-36 h at a
//                region with a river; fluids.js surgeStep and its caps and drain bound it) and sends a letter
//     Highsun    at heat.hour on a hot day (a heat wave, a drought, or a base >= heat.minC) colonists out under the sky
//                take 'sea2_heat'; Highsun and Ashfall melt any pack fast
//   Effects read elsewhere: weather.js moveSpeedPct (the pack counts as snow), growthPct (0 on open sky in Deepcold:
//   outdoor crops rest), spreadPct (Highsun +SEA2.fire.highsunPct); festivals.js the Leaf-Fall Fair (fairDue);
//   js/engine/render/terrain.js the cover stage (coverOf) and Ashfall leaf litter. Frozen shallow water is the existing
//   weather.js freezeWater (Deepcold to Thaw), fished through the ice by FISH2.
//   Every draw is a hash of the seed and the hour (no RNG stream moves); every scan is in id order.

import { TICKS_PER_HOUR, hourOf, seasonOf, yearOf, dayOf, DAYS_PER_SEASON } from '../core/time.js';
import { tileAtW, inBi } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { SEA2, SEA2_LETTERS, FAIR } from '../../data/seasons2.js';
import { hash3, worldStage2 } from './worldrec.js';
import { setSeasons2, seasons2On, sea2Rec, packOf, weatherKind, weatherV2, seasonBase, skyOpen } from './weather.js';
import { addThought } from '../people/mood.js';
import { sendLetter } from '../threat/letters.js';

// the switch and the pack read live in weather.js (its effects read them with no import cycle); re-exported here
export { setSeasons2, seasons2On, sea2Rec, packOf };
/** The drawn cover: -1 legacy look (SEASONS2 off), 0 bare, 1 a patchy dusting, 2 full snow. */
export function coverOf(s) {
  if (!seasons2On()) return -1;
  const p = packOf(s);
  return p >= SEA2.pack.deep ? 2 : p >= SEA2.pack.light ? 1 : 0;
}
function ensure(s) {
  const w = s.colony.world;
  let r = w.sea2;
  if (!r || typeof r !== 'object') r = w.sea2 = { v: 1, pack: 0, fy: -1, hy: -1 };
  if (!Number.isInteger(r.pack)) r.pack = 0;
  return r;
}
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const riverOf = (s) => { const e = s.realm && s.realm.embark, r = e && e.river; return r && typeof r.in === 'string' && r.in.length === 1 ? r : null; };

/** The hourly step (the 'seasons2' system on whole hours while SEASONS2 is on). Returns the record. */
export function seasons2Hour(s) {
  const r = ensure(s), season = seasonOf(s.tick), P = SEA2.pack, k = weatherKind(s), w2 = weatherV2(s);
  const p0 = r.pack;
  if (season === 3) r.pack = clamp8(r.pack + P.deepcold + (k === 'snow' || k === 'blizzard' ? P.snowing : 0));
  else if (r.pack > 0) {
    const m = Math.min(r.pack, season === 0 ? P.thaw : P.warm);
    r.pack -= m;
    if (w2) w2.wet = clamp8(w2.wet + m);
    // the Thaw flood: the first melt hour of a deep pack, once a year
    const yr = yearOf(s.tick);
    if (season === 0 && p0 >= SEA2.flood.minPack && r.fy !== yr) {
      r.fy = yr;
      const F = SEA2.flood.hours, hrs = F[0] + (hash3(s.seed >>> 0, (s.tick / TICKS_PER_HOUR) | 0, 0x5ea2) % (F[1] - F[0] + 1));
      if (w2 && riverOf(s)) {
        w2.surge = Math.max(w2.surge | 0, s.tick + hrs * TICKS_PER_HOUR);
        sendLetter(s, 'incident', { title: SEA2_LETTERS.flood.title, text: SEA2_LETTERS.flood.text.replace('{hours}', String(hrs)), data: { k: 'sea2Flood', hours: hrs } });
      }
    }
  }
  // Highsun heat: once a day at heat.hour
  if (season === 1 && hourOf(s.tick) === SEA2.heat.hour && r.hy !== dayOf(s.tick) && (k === 'heatwave' || k === 'drought' || seasonBase(s) >= SEA2.heat.minC)) {
    r.hy = dayOf(s.tick);
    for (const c of s.col) {
      if (!c || (c.hp && c.hp.dead) || c.gone) continue;
      const i = tileAtW(c.x, c.y, c.z | 0);
      if (inBi(i) && skyOpen(s, i)) addThought(s, c, 'sea2_heat');
    }
  }
  return r;
}

/** The Leaf-Fall Fair row when it falls today (Ashfall day SEA2.fair.day) and SEASONS2 is on, else null. */
export function fairToday(s) {
  if (!seasons2On()) return null;
  const d = dayOf(s.tick);
  return seasonOf(s.tick) === 2 && (d % DAYS_PER_SEASON) + 1 === SEA2.fair.day ? FAIR : null;
}
/** Are the stores good enough for the fair? (food score 0-100 from festivals.js scores). */
export const storesGood = (foodScore) => (foodScore | 0) >= SEA2.fair.minFood;

/** Tick system (slot 'weather', after the weather): the hourly step while SEASONS2 is on at Stage 2. */
export function seasons2System(s) {
  if (s.tick % TICKS_PER_HOUR !== 0 || !seasons2On() || !worldStage2() || !s.colony || !s.colony.world) return;
  seasons2Hour(s);
}
/** Register the system (idempotent; colony/index.js installColony, the SEA section). */
export function installSeasons2() {
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'seasons2')) registerSystem('weather', 'seasons2', seasons2System, -9);
}

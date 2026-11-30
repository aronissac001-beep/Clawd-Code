// The world amendment runner (owner B; EMBERCROWN-FORTRESS.md 5.6, EMBERCROWN-WORLD.md 9.3 step 4, Stage W5.2).
//
//   An amendment brings world content that an older mapgen did not place to an existing hold: amend/<n>.js, a pure
//   function of (seed, pristine, live state) that writes only into chunks never seen and never touched, writes the same
//   voxels into the pristine layers and the live ones (so the XOR save stays small), and is recorded by appending n to
//   the pristine meta's `amendments` list. applyAmendments runs them in n order, once each, at load: after the pristine
//   world is attached and the migrations ran, before initRuntime (A's load path: colonysave.js restore3). A native world
//   made after an amendment shipped lists it already (mapgen3 places the content itself).
//
//   applyAmendments(s, p = pristineOf(s)) -> { applied: [n], changed: bool }
//     changed: the pristine meta changed (the caller re-stores the pristine record; its id and CRCs are unchanged
//     while an amendment writes rows only, as amendment 1 does).
//   A D = 1 world, or a state with no pristine world, is left alone.

import { D } from '../../core/grid.js';
import { pristineOf } from '../../save/pristine.js';
import { amend1 } from './1.js';

/** The amendments in order: { n, run(s, p) -> anything written (truthy) }. */
export const AMENDMENTS = Object.freeze([
  Object.freeze({ n: 1, what: 'gas pockets (6.3)', run: amend1 }),
]);
export const LATEST_AMENDMENT = AMENDMENTS[AMENDMENTS.length - 1].n;
/** Every amendment number, for mapgen3's native worlds (they carry the content already). */
export const allAmendments = () => AMENDMENTS.map((a) => a.n);

export function applyAmendments(s, p = pristineOf(s)) {
  const out = { applied: [], changed: false };
  if (!s || (s.d || 1) < 2 || D < 2 || !p || !p.layers) return out;
  const meta = p.meta || (p.meta = {});
  const done = Array.isArray(meta.amendments) ? meta.amendments : (meta.amendments = []);
  for (const a of AMENDMENTS) {
    if (done.includes(a.n)) continue;
    a.run(s, p);
    done.push(a.n);
    done.sort((x, y) => x - y);
    out.applied.push(a.n);
    out.changed = true;
  }
  return out;
}

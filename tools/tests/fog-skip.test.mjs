// C2.3 fog skip (EMBERCROWN-CITY.md 3.3 #4, 12.3; owner B). The skip in world/fog.js must be exact:
//   1. the bot v4 fortress (128 x 128 x 20, seed 1) played 30 days with the skip and without it: the explored and
//      known masks are equal tile for tile at every dawn, and the final state hashes are equal;
//   2. the settled scene (that hold at day 30, one more game day): each sight round is run skipped, then unskipped
//      on the same state (the unskipped round must find nothing new), and the skipped rounds take < 10 % of the time
//      of the unskipped ones (today's fog);
//   3. unit: 400 rounds of mining next to colonists, steps and end-of-tick passes on a fresh fortress, skipped and not.
// FOG_SKIP_DAYS=n shortens part 1 for a quick run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { runBot4 } from '../lib/bot4.mjs';
import { FOG_SKIP, fogSystem } from '../../js/game/world/fog.js';
import { tickSystems } from '../../js/game/core/bus.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { foundFortress } from '../lib/bot3.mjs';
import { endOfTick } from '../../js/game/core/sim.js';
import { W, H, D, PLANE, TER, idx } from '../../js/game/core/grid.js';
import { mineTile } from '../../js/game/world/terrain.js';
import { isOpaque } from '../../js/game/world/pass.js';
import { hash32 } from '../../js/game/core/rand.js';

const DAYS = +(process.env.FOG_SKIP_DAYS || 30);
const masks = async (on) => {
  FOG_SKIP.on = on;
  const days = [];
  const r = await runBot4({ seed: 1, days: DAYS, onDay: (s, d) => days.push([d, Buffer.from(s.L.fog), Buffer.from(s.L.known)]) });
  return { r, days, hash: stateHash(r.s) };
};

test('unit: mining near standing and teleported colonists, skipped and unskipped states stay equal', () => {
  const run = (on) => {
    const s = foundFortress(7);
    FOG_SKIP.on = on;
    const st0 = { ...FOG_SKIP.stats };
    const live = s.col.filter((c) => c && !c.hp.dead);
    for (let k = 0; k < 400; k++) {
      s.tick = (Math.floor(s.tick / 10) + 1) * 10;
      const c = live[k % live.length], h = hash32(7, k);
      if (h % 3 === 0) {   // mine a rock voxel near the colonist (opens sight onto new rock)
        const x = Math.floor(c.x / 32) + (h >>> 4) % 13 - 6, y = Math.floor(c.y / 32) + (h >>> 9) % 13 - 6, z = c.z | 0;
        if (x > 0 && y > 0 && x < W - 1 && y < H - 1) { const j = idx(x, y, z); if (s.L.terrain[j] === TER.ROCK) mineTile(s, j); }
      } else if (h % 3 === 1 && k > 50) {   // step to an open voxel within 2 (a walk, or stay)
        const x = Math.floor(c.x / 32) + (h >>> 4) % 5 - 2, y = Math.floor(c.y / 32) + (h >>> 9) % 5 - 2, z = c.z | 0;
        if (x > 0 && y > 0 && x < W - 1 && y < H - 1 && !isOpaque(s, idx(x, y, z))) { c.x = x * 32 + 16; c.y = y * 32 + 16; }
      }
      if (h % 7 === 0) endOfTick(s);
      fogSystem(s);
    }
    const st = FOG_SKIP.stats;
    return { fog: Buffer.from(s.L.fog), known: Buffer.from(s.L.known), skips: st.same - st0.same + st.sealed - st0.sealed, sights: st.sights - st0.sights };
  };
  const a = run(false), b = run(true);
  FOG_SKIP.on = true;
  assert.ok(D > 1 && PLANE > 0);
  assert.ok(a.fog.equals(b.fog), 'explored mask');
  assert.ok(a.known.equals(b.known), 'known mask');
  assert.ok(b.skips > 0 && b.sights > 0, `skips ${b.skips}, sights ${b.sights}`);
});

let skipped = null;
test(`explored and known masks equal the unskipped run tile for tile over ${DAYS} days (bot v4, seed 1)`, { timeout: 3600e3 }, async () => {
  const ref = await masks(false);
  const st0 = { ...FOG_SKIP.stats };
  skipped = await masks(true);
  const st = FOG_SKIP.stats, run = st.sights - st0.sights, same = st.same - st0.same, sealed = st.sealed - st0.sealed;
  assert.equal(skipped.days.length, ref.days.length);
  for (let k = 0; k < ref.days.length; k++) {
    const [d, f, kn] = ref.days[k], [, f2, kn2] = skipped.days[k];
    assert.ok(f.equals(f2), `day ${d}: explored mask differs`);
    assert.ok(kn.equals(kn2), `day ${d}: known mask differs`);
  }
  assert.equal(skipped.hash, ref.hash, 'final state hash');
  assert.ok(same + sealed > run, `the skip fires (sights ${run}, same ${same}, sealed ${sealed})`);
  console.log(`# ${DAYS} days: ${ref.days.length} dawns equal; hash ${ref.hash}; sights run ${run}, skipped same ${same}, sealed ${sealed} (${(100 * (same + sealed) / (run + same + sealed)).toFixed(1)} % skipped)`);
});

test('settled scene: skipped fog < 10 % of the unskipped fog, and the unskipped round after it finds nothing', { timeout: 1800e3 }, async () => {
  if (!skipped) skipped = await masks(true);
  const s = skipped.r.s;
  const sys = tickSystems().find((x) => x.slot === 'movement' && x.name === 'fog');
  assert.ok(sys, 'fog system registered');
  const keep = sys.fn;
  let tSkip = 0, tFull = 0, rounds = 0, missed = 0;
  sys.fn = (st) => {
    if (st.tick % 10 !== 0) { FOG_SKIP.on = true; fogSystem(st); return; }
    FOG_SKIP.on = true;
    let a = performance.now(); fogSystem(st); tSkip += performance.now() - a;
    const f = Buffer.from(st.L.fog), kn = Buffer.from(st.L.known);
    FOG_SKIP.on = false;
    a = performance.now(); fogSystem(st); tFull += performance.now() - a;
    FOG_SKIP.on = true;
    if (!f.equals(Buffer.from(st.L.fog)) || !kn.equals(Buffer.from(st.L.known))) missed++;
    rounds++;
  };
  try { for (let t = 0; t < TICKS_PER_DAY; t++) tick(s); } finally { sys.fn = keep; FOG_SKIP.on = true; }
  const ratio = tSkip / tFull;
  console.log(`# settled (day ${DAYS}, ${s.col.filter((c) => c && !c.hp.dead).length} people): ${rounds} rounds, skipped ${tSkip.toFixed(1)} ms vs unskipped ${tFull.toFixed(1)} ms = ${(100 * ratio).toFixed(1)} %`);
  assert.equal(missed, 0, 'rounds where the unskipped sight found something the skip missed');
  assert.ok(ratio < 0.10, `skipped fog ${(100 * ratio).toFixed(1)} % of today`);
});

// PERF track (v0.8): the hot-path rewrites give exactly the answers of the code they replace.
// node --test tools/tests/perf-equiv.test.mjs
//   - givers/lore.js tabletTech (cost-first, one eraOpen per era per call) equals the reference pick over every tech
//     (`canResearch(s, id) === null` and cheapest, data order on a tie) across tiers, hold sizes, known techs,
//     discoveries and a current research
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { all } from '../../js/game/colony/defs.js';
import * as RS from '../../js/game/colony/research.js';
import { tabletTech } from '../../js/game/work/givers/lore.js';
import * as P from '../../js/game/people/colonists.js';

const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function refTabletTech(s) {
  const r = s.colony.research;
  if (r && r.cur && !RS.hasTech(s, r.cur)) return r.cur;
  let best = null;
  for (const t of all('tech')) if (RS.canResearch(s, t.id) === null && (best === null || (t.cost | 0) < (best.cost | 0))) best = t;
  return best ? best.id : null;
}

test('lore tabletTech: the same tech as the reference pick in 400 research states', () => {
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed: 'PERF-EQUIV', name: 'Equiv Hold' });
  const r = rng(9), techs = all('tech');
  assert.ok(techs.length > 10);
  const live = s.col.filter((c) => !c.hp.dead);
  let seen = new Set();
  for (let k = 0; k < 400; k++) {
    s.colony.tier = (r() * 6) | 0;
    while (s.col.filter((c) => !c.hp.dead).length < [3, 45, 95, 185][k % 4]) { const c = P.generateColonist(s); P.spawnColonist(s, c, live[0].x >> 5, live[0].y >> 5); }
    for (const t of techs) if (r() < 0.05) RS.grantTech(s, t.id);
    if (k % 50 === 0) s.colony.techs.fill(0);
    const res = s.colony.research;
    res.cur = r() < 0.3 ? techs[(r() * techs.length) | 0].id : null;
    if (r() < 0.2) res.disc = techs.filter(() => r() < 0.1).map((t) => t.id);
    const want = refTabletTech(s);
    assert.equal(tabletTech(s), want, `state ${k}`);
    seen.add(want);
  }
  assert.ok(seen.size >= 3, `the states reach several answers (${[...seen].join(', ')})`);
});

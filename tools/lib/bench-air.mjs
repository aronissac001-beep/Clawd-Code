// The air bench scene (EMBERCROWN-WORLD.md 6.8, 10; step W5.2; `node tools/bench.mjs --scene=air`): the air step of
// js/game/world/air.js on a 128 x 128 x 20 region hold (world seed 11, its first embarkable region) with 40 lit forges
// (none under a chimney) on the surface level and 3 open gas pockets, after 2 game days of air. Timed in batches of
// 50 steps (a step is 1,280 cells and every cell pair, every 20 ticks); the gate is the median batch per step < 0.02 ms
// desktop (10) and the batch p95 < 0.05 ms (the A15 budget, a spike guard). Also reported: the per-tick rolling vent scan and the pair cache build.
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { zS, W } from '../../js/game/core/grid.js';
import { TER } from '../../js/game/core/grid.js';
import * as A from '../../js/game/world/air.js';
import { pristineOf } from '../../js/game/save/pristine.js';

export function runAirBench({ batches = 200, per = 50 } = {}) {
  installSim({ stage: '2', reset: true }); A.installAir(); A.setAir(true);
  const realm = buildRealm({ seed: 11 }, { history: false });
  let rx = 0, ry = 0;
  for (let i = 0; i < realm.n * realm.n; i++) if (isEmbarkable(realm, i)) { rx = i % realm.n; ry = (i / realm.n) | 0; break; }
  const s = foundColony({ seed: 'BENCH-AIR', name: 'Bench Hold', realm, rx, ry, start: null, d: 20 });
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), cx = hb.x, cy = hb.y;
  let forges = 0;
  for (let k = 0; forges < 40 && k < 400; k++) {
    const x = Math.max(2, Math.min(W - 4, cx - 30 + (k % 20) * 3)), y = Math.max(2, Math.min(W - 4, cy - 30 + ((k / 20) | 0) * 3));
    s.bld.push(newBuilding(s.bld.length, 'forge', x, y, 0, null, { st: 'done', z: zS }));
    forges++;
  }
  for (let k = 0; k < 2 * 14400; k++) tick(s);
  const a = A.airOf(s), p = pristineOf(s);
  const rows = p.meta.dormant.filter((r) => r[0] === 'gas').slice(0, 3);
  for (const r of rows) s.L.terrain[r[1]] = TER.ROUGH;   // mined into: the next step opens them
  A.stepAir(s, a);
  const pockets = a.pk.length;
  const t = [];
  for (let b = 0; b < batches; b++) { const t0 = performance.now(); for (let k = 0; k < per; k++) A.stepAir(s, a); t.push((performance.now() - t0) / per); }
  t.sort((x, y) => x - y);
  const vt = [];
  for (let b = 0; b < batches; b++) { const t0 = performance.now(); for (let k = 0; k < 20; k++) A.scanVents(s, a.acc, k); vt.push((performance.now() - t0) / 20); }
  vt.sort((x, y) => x - y);
  A.airCacheClear();
  const c0 = performance.now(); A.pairsOf(s.rt.regionGraph.col); const cache = performance.now() - c0;
  return {
    forges, pockets, cells: A.airCells(), pairs: A.pairsOf(s.rt.regionGraph.col).P, links: s.rt.regionGraph.col.links.length,
    stepMeanMs: +(t.reduce((x, y) => x + y, 0) / t.length).toFixed(4), stepP50Ms: +t[t.length >> 1].toFixed(4), stepP95Ms: +t[Math.floor(t.length * 0.95)].toFixed(4),
    ventScanPerTickMs: +vt[Math.floor(vt.length * 0.95)].toFixed(4), pairCacheMs: +cache.toFixed(3),
    sums: { smoke: A.airSum(a, 'smoke'), foul: A.airSum(a, 'foul'), gas: A.airSum(a, 'gas') },
  };
}

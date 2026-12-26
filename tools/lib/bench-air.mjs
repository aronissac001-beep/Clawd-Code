// The air and pipe bench (v0.10.2; `node tools/bench.mjs --scene=air`): what air, pipes, boilers and pumps cost in a big hold.
// 200 people of a founded 128 x 128 x 20 hold; 60 rooms of 25 tiles with doors on three levels under the ground (a third with a
// forge, a third with a brazier) and passages to the sky; 6 pipe networks of about 60 pieces each (3 of water with a pump, a
// tank, a stove and a grille; 1 of steam with a boiler, an engine and a radiator; 2 of air with a fan and a grille). The whole
// game runs; only the systems of js/game/world/gas.js, pipes.js, power.js (boilers) and pumps.js are timed, each tick, over `days`.
// Budget: mean at most 1 ms a tick, no tick over 8 ms (measure it alone on the machine).
import { populatedHold } from './populate.mjs';
import { installSim } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { tickSystems } from '../../js/game/core/bus.js';
import { initRuntime } from '../../js/game/core/state.js';
import { idx, zS, TER, ctrW } from '../../js/game/core/grid.js';
import { FL, setFluid } from '../../js/game/world/pass.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { grantTech } from '../../js/game/colony/research.js';
import * as PI from '../../js/game/world/pipes.js';
import * as PW from '../../js/game/world/power.js';

const NAMES = new Set(['air', 'gas-map', 'gas-late', 'pipes', 'boilers', 'pumps']);

export async function bigHold({ pop = 200 } = {}) {
  installSim({ stage: '2', reset: true });
  const { s } = await populatedHold({ pop }), t = s.L.terrain, X0 = 40, Y0 = 40, lv = [zS - 1, zS - 2, zS - 3];
  for (const k of ['carpentry', 'simplemachines', 'smithing', 'mechanisms', 'waterworks', 'axles', 'steam']) grantTech(s, k);
  const rooms = [];
  for (const z of lv) {
    for (let ry = 0; ry < 4; ry++) {
      const y = Y0 + ry * 8 + 6;
      for (let x = X0; x < X0 + 48; x++) t[idx(x, y, z)] = TER.ROUGH;
      t[idx(X0 + 47, y, z)] = z === zS - 3 ? TER.STAIR_U : TER.STAIR_UD;
      if (z === zS - 1) t[idx(X0 + 47, y, zS)] = TER.STAIR_D;
      for (let rx = 0; rx < 5; rx++) rooms.push([X0 + rx * 7, Y0 + ry * 8, z, rx + ry]);
    }
  }
  for (const [x, y, z] of rooms) { for (let q = 0; q < 25; q++) t[idx(x + (q % 5), y + ((q / 5) | 0), z)] = TER.ROUGH; t[idx(x + 2, y + 5, z)] = TER.ROUGH; }
  initRuntime(s);
  const put = (def, x, y, z, rot = 0) => { const b = addBuilding(s, def, x, y, rot, null, { z }); completeBuilding(s, b); return b; };
  for (const [x, y, z, k] of rooms) { put('door', x + 2, y + 5, z); if (k % 3 < 2) { const b = put(k % 3 ? 'brazier' : 'forge', x, y, z); b.fuel = 1e8; } }
  // six networks in a cleared field beside the rooms, on the first level down
  const z = zS - 1, F0 = 96, wood = 'copper';
  for (let y = 40; y < 100; y++) for (let x = 90; x < 126; x++) t[idx(x, y, z)] = TER.ROUGH;
  initRuntime(s);
  const line = (x0, x1, y, kind) => { for (let x = x0; x <= x1; x++) PI.setPiece(s, idx(x, y, z), wood, kind); };
  for (let k = 0; k < 6; k++) {
    const y = 42 + k * 9, x0 = F0, x1 = F0 + 24;
    if (k < 3) {
      setFluid(s, idx(x0 - 1, y + 1, z), 7 | FL.SOURCE); put('pump', x0 - 1, y, z); put('tank', x1 + 1, y, z); put('stove', x0 + 8, y + 1, z); put('grille', x0 + 16, y + 1, z); line(x0, x1, y, 1); line(x0 + 1, x1, y + 4, 1); for (let q = 1; q < 4; q++) PI.setPiece(s, idx(x1, y + q, z), wood, 1);
    } else if (k === 3) {
      setFluid(s, idx(x0 - 2, y + 2, z), 7 | FL.SOURCE); const b = put('boiler', x0 - 2, y, z); PW.boilerFeed(s, b, 'wood', 48); put('steamengine', x1 + 1, y, z); put('radiator', x0 + 8, y + 1, z); put('gearbox', x1 + 1, y + 2, z); line(x0, x1, y, 2); line(x0 + 1, x1, y + 4, 2); for (let q = 1; q < 4; q++) PI.setPiece(s, idx(x0 + 1, y + q, z), wood, 2);
    } else { put('bellowsfan', x0 - 1, y, z); put('grille', x1 + 1, y, z); line(x0, x1, y, 3); line(x0 + 1, x1, y + 4, 3); for (let q = 1; q < 4; q++) PI.setPiece(s, idx(x0 + 1, y + q, z), wood, 3); }
  }
  s.col.forEach((c, k) => { const r = rooms[k % rooms.length]; c.x = ctrW(r[0] + 1 + (k % 3)); c.y = ctrW(r[1] + 2 + (k % 2)); c.z = r[2]; c.job = null; });
  initRuntime(s);
  return { s, rooms: rooms.length };
}

/** { rooms, networks, pieces, people, ticks, meanMs, p99Ms, maxMs, over8, by: { system: [mean, worst] } } */
export async function runAirBench({ days = 1, warm = 1200, pop = 200 } = {}) {
  const { s, rooms } = await bigHold({ pop });
  for (let k = 0; k < warm; k++) tick(s);
  let sum = 0; const by = {};
  const list = tickSystems().filter((x) => NAMES.has(x.name)), was = list.map((x) => x.fn);
  for (const x of list) { const fn = x.fn; by[x.name] = [0, 0]; x.fn = (q) => { const a = performance.now(), r = fn(q), d = performance.now() - a; sum += d; by[x.name][0] += d; if (d > by[x.name][1]) by[x.name][1] = d; return r; }; }
  const T = [], n = Math.round(days * TICKS_PER_DAY), worst = [];
  for (let k = 0; k < n; k++) { sum = 0; tick(s); T.push(sum); if (sum > 4) worst.push([s.tick % TICKS_PER_DAY, +sum.toFixed(1)]); }
  list.forEach((x, k) => { x.fn = was[k]; });
  const sorted = T.slice().sort((a, b) => a - b), r3 = (x) => +x.toFixed(3);
  return {
    rooms, networks: PI.pipeNets(s).length, pieces: s.colony.pipes.p.length, people: s.col.filter((c) => c && !c.hp.dead).length, spaces: s.rt.air.n.length, ticks: n,
    meanMs: +(T.reduce((a, b) => a + b, 0) / n).toFixed(4), p99Ms: r3(sorted[Math.floor(n * 0.99)]), maxMs: r3(sorted[n - 1]), over8: T.filter((x) => x > 8).length,
    by: Object.fromEntries(Object.entries(by).map(([k, [m, w]]) => [k, [+(m / n).toFixed(4), r3(w)]])), worst: worst.slice(0, 12),
  };
}

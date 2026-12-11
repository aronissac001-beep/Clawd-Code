// C9.4 siege engines, field works, ember forging (EMBERCROWN-CITY.md 8.2, 8.3; owners H, K expeditions, B heat).
// Oracle: engines fire only with crew and ammunition; expedition strength rises by the row (SIEGE[def].expo).
// Also: rolls draw no stream (the same state fires the same way), field works sum their bulwark, and a burning ember
// furnace on the Ember Layer heats harder and wider than off it, with a scorching mouth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { nextId } from '../../js/game/core/state.js';
import { newFoe, newZone } from '../../js/game/core/schema.js';
import { def } from '../../js/game/core/content.js';
import { ctrW, W, H, PLANE, D, zS } from '../../js/game/core/grid.js';
import { losClear } from '../../js/game/systems/pathing.js';
import { SIDE } from '../../js/game/world/pass.js';
import { spawn as spawnItem, totals } from '../../js/game/work/items.js';
import { structDef } from '../../js/game/world/defs.js';
import { engines } from '../../js/game/defence/index.js';
import { SIEGE } from '../../js/data/structures/defence.js';
import * as TEMPMOD from '../../js/game/world/temperature.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const E = engines;
function hold(seed = 'C94') {
  installSim({ stage: '2', reset: true, checks: true });
  return foundColony({ seed, name: 'Engine Hold' });
}
const hearth = (s) => centrePlaza(s);
function place(s, defId, dx, dy) {
  const hb = hearth(s), d = structDef(defId);
  const p = findSite(s, hb.x + dx, hb.y + dy, d.size[0], d.size[1], 0);
  return addBuilding(s, defId, p[0], p[1], 0, null, { st: 'done', z: hb.z | 0 });
}
function foe(s, x, y, z) {
  const f = newFoe(nextId(s, 'foe'), 'reaver_club', { raid: null, x: ctrW(x), y: ctrW(y), z, hp: { hp: 5000, max: 5000 }, nem: null, st: { prey: null, bt: null } });
  s.foes.push(f);
  return f;
}
function crewUp(s, b, n) {
  const cs = s.col.filter((c) => !c.hp.dead).slice(0, n);
  applyCommand(s, { t: 'draft', colIds: cs.map((c) => c.id), on: true });
  cs.forEach((c, k) => { c.x = ctrW(b.x - 1); c.y = ctrW(b.y + k); c.z = b.z | 0; c.sk[11][0] = 20; });
  return cs;
}
const hp = (f) => f.hp.max - f.hp.hp;
/** Spawn n of kind k on a one-tile stockpile beside building b (so it counts as stock). */
function stockpiled(s, b, k, n) {
  const z = b.z | 0, x = b.x - 2, y = b.y;
  if (!s.zones.some((zn) => zn.id === 90)) s.zones.push(newZone(90, 'stockpile', { name: 'Test store', filter: { cats: def('zonePreset', 'all').cats.slice(), mats: [], q: [0, 6] }, pri: 1 }));
  s.L.zone[z * PLANE + y * W + x] = 90;
  spawnItem(s, k, null, 0, n, x, y, { z });
}
const nOf = (s, k) => s.items.reduce((a, it) => a + (it && it.k === k ? it.n : 0), 0);
/** A tile 6-9 tiles from engine b, walkable and in its line of sight (lowest distance, then y, then x). */
function clearSpot(s, b, los = true) {
  const z = b.z | 0, cx = (b.x + 1) * 32 + 16, cy = (b.y + 1) * 32 + 16;
  for (let r = 6; r <= 9; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = b.x + 1 + dx, y = b.y + 1 + dy;
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || !s.rt.walkCost[z * PLANE + y * W + x]) continue;
    if (!los || losClear(s, cx, cy, ctrW(x), ctrW(y), SIDE.HOS, 0, z)) return [x, y];
  }
  throw new Error('no clear spot');
}

for (const def of ['stonethrower', 'boltbattery']) {
  test(`${def}: fires only with its full crew and ammunition in reach; each shot spends one`, () => {
    const s = hold('C94-' + def);
    const b = place(s, def, 8, -8), z = b.z | 0, row = SIEGE[def];
    const [fx, fy] = clearSpot(s, b, def !== 'stonethrower');
    const f = foe(s, fx, fy, z);
    assert.equal(E.fireEngine(s, b).fired, false, 'no crew, no ammo');
    crewUp(s, b, row.crew - 1);
    spawnItem(s, row.ammo.k, null, 0, 10, b.x - 2, b.y, { z });
    assert.equal(E.fireEngine(s, b).fired, false, 'one crew short');
    assert.match(E.engineState(s, b).why, /crew/);
    crewUp(s, b, row.crew);
    assert.equal(E.engineState(s, b).ready, true);
    let hits = 0, shots = 0;
    for (let k = 0; k < 20 && E.ammoNear(s, b); k++) { s.tick++; const r = E.fireEngine(s, b); assert.ok(r.fired, `shot ${k}: ${JSON.stringify(E.engineState(s, b))} foe ${f.hp.hp} ${nOf(s, row.ammo.k)}`); shots++; hits += r.hit.length; }
    assert.ok(hits > 0 && hp(f) > 0, 'it hit');
    assert.equal(shots, 10, 'ten shots from ten, one each');
    const h0 = hp(f);
    s.tick++;
    assert.equal(E.fireEngine(s, b).fired, false, 'out of ammunition');
    assert.equal(hp(f), h0);
    assert.match(E.engineState(s, b).why, /ammunition/);
    // ammo far away is out of reach
    spawnItem(s, row.ammo.k, null, 0, 5, Math.min(W - 2, b.x + 30), b.y, { z });
    assert.equal(E.fireEngine(s, b).fired, false, 'ammunition out of reach');
  });
}

test('stonethrower splash hits a crowd; rolls draw no stream (same state, same result)', () => {
  const run = () => {
    const s = hold('C94-SPLASH');
    const b = place(s, 'stonethrower', 8, -8), z = b.z | 0;
    crewUp(s, b, 2);
    spawnItem(s, 'block', null, 0, 30, b.x - 2, b.y, { z });
    const fs = [foe(s, b.x + 12, b.y + 1, z), foe(s, b.x + 13, b.y + 1, z), foe(s, b.x + 12, b.y + 2, z)];
    const out = [];
    for (let k = 0; k < 12; k++) { s.tick++; out.push(E.fireEngine(s, b).hit.length); }
    return { out, dmg: fs.map(hp), rng: JSON.stringify(s.rng) };
  };
  const a = run(), b = run();
  assert.deepEqual(a, b);
  assert.ok(a.out.some((n) => n >= 2), `a stone broke a crowd: ${a.out}`);
});

test('the tick system fires on the engine cadence only, and a hold without engines is untouched', () => {
  const s = hold('C94-SYS');
  const b = place(s, 'boltbattery', 8, -8), z = b.z | 0;
  crewUp(s, b, 2);
  spawnItem(s, 'siegebolt', null, 0, 10, b.x - 2, b.y, { z });
  const [fx, fy] = clearSpot(s, b);
  const f = foe(s, fx, fy, z);
  const every = SIEGE.boltbattery.every;
  let fired = 0;
  for (let t = 0; t < every * 3; t++) { s.tick = 1000 + t; const n0 = nOf(s, 'siegebolt'); E.enginesSystem(s); if (nOf(s, 'siegebolt') < n0) fired++; }
  assert.equal(fired, 3);
  assert.ok(hp(f) > 0, 'the volleys hit');
});

test('expedition strength rises by the row: each engine taken adds SIEGE[def].expo, crew permitting', async () => {
  const s = hold('C94-EXP');
  const X = await import('../../js/game/colony/expeditions.js');
  const ids = s.col.filter((c) => !c.hp.dead).map((c) => c.id).slice(0, 3);
  const base = X.squadStrength(s, ids);
  const st = place(s, 'stonethrower', 8, -8), bb = place(s, 'boltbattery', -8, 8);
  assert.equal(X.squadStrength(s, ids), base, 'no ammunition in stock: the engines stay home');
  stockpiled(s, st, 'block', 10);
  assert.equal(X.squadStrength(s, ids), base + SIEGE.stonethrower.expo, 'three can crew one engine of two');
  stockpiled(s, bb, 'siegebolt', 10);
  assert.equal(X.squadStrength(s, ids), base + SIEGE.stonethrower.expo, 'still one: the second needs two more');
  assert.equal(X.squadStrength(s, [...ids, ids[0] + 1000]), base + SIEGE.stonethrower.expo + SIEGE.boltbattery.expo, 'four take both');
  assert.deepEqual(E.pickEngines(s, 4, [st.id], (k) => nOf(s, k)).map((g) => g.id), [bb.id], 'an engine already out is not taken twice');
});

test('field works sum their bulwark', () => {
  const s = hold('C94-FW');
  assert.equal(E.fieldWorks(s), 0);
  place(s, 'earthwork', 6, 6); place(s, 'sallyport', -6, 6); place(s, 'murderhole', 6, -6);
  assert.equal(E.fieldWorks(s), SIEGE.earthwork.bulwark + SIEGE.sallyport.bulwark + SIEGE.murderhole.bulwark);
});

test('ember forging heat hazard: the furnace scorches wider, harder on the Ember Layer, and has a scorching mouth', () => {
  const s = hold('C94-HEAT');
  const b = place(s, 'emberfurnace', 6, 6);
  const src = TEMPMOD.heatSources(s).find((x) => x.b === b);
  assert.ok(src, 'a burning heat source');
  assert.equal(src.r, TEMPMOD.SCORCH.r);
  const d = structDef('emberfurnace');
  assert.equal(src.heat, d.heat, 'off the Ember Layer: the row heat');
  const z = b.z | 0, i = z * PLANE + b.y * W + b.x;
  assert.equal(TEMPMOD.scorchAt(s, i - 1), true, 'beside it');
  assert.equal(TEMPMOD.scorchAt(s, i + 5), false, 'four tiles off');
  if (D > 1) {
    const ez = zS - 12;
    b.z = ez;
    const e = TEMPMOD.heatSources(s).find((x) => x.b === b);
    assert.equal(e.heat, Math.floor((d.heat * TEMPMOD.SCORCH.emberPct) / 100), 'on the Ember Layer');
  }
  b.st = 'bp';
  assert.equal(TEMPMOD.scorchAt(s, i - 1), false, 'unfinished: cold');
});

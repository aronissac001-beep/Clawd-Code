// v0.9.0 W7-SHIP glue: fishing feats go into the Chronicle and so into engravings (work/fishing.js fishFeat, work/engrave.js
// holdSubjects); fishing spots respect allowed areas (work/fishing.js target and candidates); the three W7 flags are on and
// the Fishery shows in menus (stage '2'). Scene: the fishing test's pond beside the first colonist (Cook, Cooking 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { W, H, TER, ctrW, TER_PASSABLE } from '../../js/game/core/grid.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { def } from '../../js/game/core/content.js';
import { availableIn } from '../../js/data/schema.js';
import { chronLine } from '../../js/game/colony/chronicle.js';
import { ENGRAVE2, AREAS2, FISH2 } from '../../js/game/core/flags.js';
import * as F from '../../js/game/work/fishing.js';
import * as E from '../../js/game/work/engrave.js';
import * as A from '../../js/game/world/areas.js';

const WI = (w) => WORK_IDS.indexOf(w);
const SI = (k) => SKILL_IDS.indexOf(k);
function dryBlock(s, n) {
  for (let y = 10; y < H - n - 10; y += 2) for (let x = 10; x < W - n - 10; x += 2) {
    let ok = true;
    for (let dy = 0; dy < n && ok; dy++) for (let dx = 0; dx < n; dx++) {
      const i = (y + dy) * W + x + dx, t = s.L.terrain[i];
      if (!TER_PASSABLE[t] || t === TER.SHALLOW || t === TER.MARSH || s.rt.occ[i] >= 0) { ok = false; break; }
    }
    if (ok) return { x, y };
  }
  return null;
}
function scene(seed = 'SHIP090-1') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Reedholt' });
  s.st.queue.length = 0;
  tick(s);
  const b = dryBlock(s, 9);
  assert.ok(b, 'open ground for a pond');
  const px = b.x + 3, py = b.y + 3;
  for (let y = py; y < py + 3; y++) for (let x = px; x < px + 3; x++) setTerrain(s, y * W + x, x === px + 1 && y === py + 1 ? TER.DEEP : TER.SHALLOW);
  const col = s.col[0];
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  col.x = ctrW(px - 1); col.y = ctrW(py + 1);
  col.prio.fill(0); col.prio[WI('cook')] = 1;
  col.sk[SI('cooking')][0] = 6;
  return { s, col, b, pond: { x0: px, y0: py, x1: px + 2, y1: py + 2 } };
}

test('v0.9.0: ENGRAVE2, AREAS2 and FISH2 are on; the Fishery and its recipes show in Stage 2 menus', () => {
  assert.equal(ENGRAVE2, true); assert.equal(AREAS2, true); assert.equal(FISH2, true);
  assert.ok(availableIn(def('structure', 'fishery'), '2'));
  assert.ok(availableIn(def('recipe', 'clean_catch'), '2'));
});

test('v0.9.0 glue: the first catch of a fish goes into the Chronicle once, and an engraving can show it', () => {
  const { s, col, pond } = scene();
  assert.ok(applyCommand(s, { t: 'fish2', rect: pond, add: true }).ok);
  const spot = pond.y0 * W + pond.x0;
  let first = null;
  for (let k = 0; k < 400 && !first; k++) { s.tick++; const f = F.tryCatch(s, col, spot); if (f && f !== 'empty') first = f; }
  assert.ok(first, 'a catch');
  const lines = s.chron.filter((e) => e[2] === 'chron_fish_first');
  assert.equal(lines.length, 1);
  assert.equal(lines[0][3].sp, first.id);
  assert.match(chronLine(lines[0]), new RegExp(`${col.name} landed the first`));
  // the same fish again adds no line; the record keeps which kinds were caught
  for (let k = 0; k < 400; k++) { s.tick++; F.tryCatch(s, col, spot); }
  const kinds = new Set(s.chron.filter((e) => e[2] === 'chron_fish_first').map((e) => e[3].sp));
  assert.equal(kinds.size, s.chron.filter((e) => e[2] === 'chron_fish_first').length);
  assert.deepEqual([...kinds].sort(), [...s.colony.fish2.sp].sort());
  const subj = E.holdSubjects(s).filter((x) => x[0] === 'fish');
  assert.ok(subj.length >= 1);
  assert.match(subj[0][1], new RegExp(`^${col.name} landing the first .+ ever caught at Reedholt$`));
});

test('v0.9.0 glue: a colonist kept to an allowed area fishes only from a standing spot inside it', () => {
  const { s, col, pond, b } = scene('SHIP090-2');
  assert.ok(applyCommand(s, { t: 'fish2', rect: pond, add: true }).ok);
  assert.ok(F.FISH2_GIVER.candidates(s, col).length > 0, 'Anywhere: the pond is offered');
  // an area far from the pond: nothing offered
  const far = b.x > W / 2 ? { x0: 0, y0: 0, x1: 4, y1: 4 } : { x0: W - 5, y0: H - 5, x1: W - 1, y1: H - 1 };
  assert.ok(applyCommand(s, { t: 'area2', op: 'new', name: 'Far' }).ok);
  assert.ok(applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: far }).ok);
  assert.ok(applyCommand(s, { t: 'area2', op: 'assign', id: 4, colIds: [col.id] }).ok);
  assert.equal(A.colArea(s, col), 4);
  assert.deepEqual(F.FISH2_GIVER.candidates(s, col), []);
  // paint the pond and its banks into the area: offered again, and every standing spot is inside the area
  assert.ok(applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: { x0: b.x, y0: b.y, x1: b.x + 8, y1: b.y + 8 } }).ok);
  const c = F.FISH2_GIVER.candidates(s, col);
  assert.ok(c.length > 0);
  for (const t of c) assert.ok(A.inArea(s, 4, t.stand));
});

test('W7-SHIP fixture v9-w7-fish: a real v0.9.0 hold with a fishing spot and a Safe area loads, keeps its hash and plays on', async () => {
  const { readFileSync } = await import('node:fs');
  const { stateHash } = await import('../../js/game/core/state.js');
  const { loadBlob, saveBlob } = await import('../../js/game/save/colonysave.js');
  const side = JSON.parse(readFileSync(new URL('../fixtures/v9-w7-fish.json', import.meta.url), 'utf8'));
  installSim({ stage: '2' });
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v9-w7-fish.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  assert.ok(s.colony.fish2 && s.colony.fish2.n >= side.at.catches, 'the fishing record came with the hold');
  assert.ok(F.spotAt(s, (side.at.spot.z * H + side.at.spot.y) * W + side.at.spot.x) || s.colony.fish2.t.length > 0, 'its spots are there');
  assert.equal(A.areaCount(s, 2), side.at.spot.safe, 'the Safe area as painted');
  assert.ok(s.chron.some((e) => e[2] === 'chron_fish_first'), 'the first catch is in the Chronicle');
  for (let t = 0; t < 600; t++) tick(s);
  const r = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(r), stateHash(s), 'save and reload keep the hash');
});

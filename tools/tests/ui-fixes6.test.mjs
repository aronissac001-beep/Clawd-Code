// v0.6.0 hunt fixes in the UI (F-ui): the flood hint reads only water near the hold, away from the map's edge; a
// hold founded from the title keeps the new-hold records (app.js newHoldRecords, as main.js newColony); a prepared
// backup file is reused only while it is the hold as it stands (main.js backupFresh); the Threats tab promises no
// next step from a civ that wishes the hold no harm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { W, H, idx } from '../../js/game/core/grid.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { flooding } from '../../js/ui/intros.js';
import { newHoldRecords } from '../../js/ui/app.js';
import { app, backupFresh } from '../../js/main.js';
import { threatsModel } from '../../js/ui/threatsheet.js';
import { SCALE2, POLITY, CITYTYPE } from '../../js/game/core/flags.js';

function hold() {
  installSim({ stage: '2', reset: true, checks: false });
  return foundColony({ seed: 'UIFIX6', name: 'Fix Hold' });
}
function wetAt(s, cells) {
  const w = ensureWorld(s);
  w.fluid = { act: [], idle: [], q: [], cur: 0 };
  if (!s.L.fluid) s.L.fluid = new Uint8Array(W * H * Math.max(1, s.D || 1));
  for (const [x, y, z = 0] of cells) { const i = idx(x, y, z); s.L.fluid[i] = 5; w.fluid.act.push(i); }
}

test('F-ui the flood hint: river water at the map edge or far from anything built is no flood; water by a building is', () => {
  const s = hold();
  const b = s.bld.find((x) => x && x.st === 'done');
  assert.ok(b, 'a finished building (the Hearth)');
  const z = b.z | 0;
  wetAt(s, [[0, b.y, z], [1, b.y, z], [W - 1, 5, z]]);
  assert.equal(flooding(s), false, 'edge water');
  const far = b.x > W / 2 ? 4 : W - 5;
  wetAt(s, [[far, b.y, z]]);
  assert.equal(flooding(s), Math.abs(far - b.x) <= 8, 'far water');
  wetAt(s, [[b.x + 2, b.y + 1, z]]);
  assert.equal(flooding(s), true, 'water by the Hearth');
});

test('F-ui a hold founded from the title keeps the new-hold records (rules, polity, city)', () => {
  const s = hold();
  newHoldRecords(s);
  if (SCALE2) assert.equal(s.rules, 2);
  if (POLITY) assert.ok(s.colony.polity, 'polity');
  if (CITYTYPE) assert.ok(s.colony.city, 'city');
});

test('F-ui a prepared backup is reused only while the open hold is at the same tick', () => {
  const s = hold();
  s.id = 'c-fix';
  app.s = s;
  app.backupFile = { id: 'c-fix', filename: 'x.ecsave', bytes: new Uint8Array(1), file: null, at: Date.now(), tick: s.tick };
  assert.equal(backupFresh('c-fix'), true);
  s.tick += 600;
  assert.equal(backupFresh('c-fix'), false, 'the hold played on');
  assert.equal(backupFresh('other'), false);
  app.s = null; app.backupFile = null;
});

test('F-ui Threats: a civ that cannot send anyone shows no next step', () => {
  const s = hold();
  const M = threatsModel(s, null);
  for (const c of M.civs) if (c.peaceful) assert.equal(c.next, null, c.key);
});

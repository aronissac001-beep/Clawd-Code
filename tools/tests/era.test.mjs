// The hold's age (js/game/colony/era.js): a pure reading of what the hold knows, for the look of the screen only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { all } from '../../js/game/core/content.js';
import { stateHash } from '../../js/game/core/state.js';
import { grantTech } from '../../js/game/colony/research.js';
import { eraOf, ERA_IDS, ERA_NEED } from '../../js/game/colony/era.js';

installSim({ stage: '2' });
const hold = () => foundColony({ seed: 7 });
const know = (s, ...ids) => { for (const id of ids) assert.ok(grantTech(s, id), id); return s; };
const some = (n, ...eras) => all('tech').filter((t) => eras.includes(t.era)).slice(0, n).map((t) => t.id);

test('a new hold is Timber; Smithing makes it Forge', () => {
  assert.equal(ERA_IDS.length, 5);
  assert.equal(eraOf(hold()), 1);
  assert.equal(eraOf(know(hold(), 'charcoal', 'pottery', 'weaving')), 1);
  assert.equal(eraOf(know(hold(), 'smithing')), 2);
});

test('four of the eras Hold and Crown make it Crown, three do not', () => {
  assert.equal(eraOf(know(hold(), 'smithing', ...some(ERA_NEED - 1, 'hold', 'crown'))), 2);
  assert.equal(eraOf(know(hold(), ...some(ERA_NEED, 'hold', 'crown'))), 3);
  assert.equal(eraOf(know(hold(), 'steel', 'glassblowing', 'coinage', 'lime')), 3);   // both eras count together
});

test('Steam engines or four Works make it Steam; Electricity is the last, and the highest counts', () => {
  assert.equal(eraOf(know(hold(), 'steam')), 4);
  assert.equal(eraOf(know(hold(), ...some(ERA_NEED - 1, 'works'))), 1);
  assert.equal(eraOf(know(hold(), ...some(ERA_NEED, 'works'))), 4);
  assert.equal(eraOf(know(hold(), 'smithing', 'electricity')), 5);
});

test('reading the age changes nothing in the hold', () => {
  const s = know(hold(), 'smithing'), a = stateHash(s);
  for (let k = 0; k < 3; k++) eraOf(s);
  assert.equal(stateHash(s), a);
});

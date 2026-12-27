// First week: what a newcomer is told, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { saveBlob, loadBlob, savedBy } from '../../js/game/save/colonysave.js';
import { GAME_VERSION } from '../../js/engine/version.js';
import { newerThan, DECK } from '../../js/ui/intros.js';

test('a save says which version wrote it, so "The game has grown" shows only what came after', async () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'WEEK-1', name: 'First Week' });
  assert.equal(savedBy(s), null);
  assert.equal(savedBy(await loadBlob(await saveBlob(s))), GAME_VERSION);
  assert.equal(DECK.filter((c) => newerThan(c.set, GAME_VERSION)).length, 0);
  assert.ok(newerThan('v0110', '0.10.2') && !newerThan('v0110', '0.11.0') && !newerThan('v096', '0.11.2'));
  const old = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v2-s2-day60.ecsave', import.meta.url))));
  assert.equal(savedBy(old), '');
  assert.equal(DECK.filter((c) => newerThan(c.set, savedBy(old))).length, DECK.length);
});

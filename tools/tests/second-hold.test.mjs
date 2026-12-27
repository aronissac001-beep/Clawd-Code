// v0.11.2: a hold plays the same whether it is the first one opened or comes after another. The walking rule (folk,
// armour, roads) came in during the first tick, so the first hold of a page walked one tick without it.
// Oracle: the state hash of each hold as the first of this process, then again after the others have run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim } from '../../js/game/core/setup.js';
import { loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';

installSim({ stage: '2' });
const run = async (name, n) => {
  forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL(`../fixtures/${name}.ecsave`, import.meta.url)))), out = [];
  for (let k = 1; k <= n; k++) { tick(s); if (k <= 3 || k === n) out.push(stateHash(s)); }
  return out;
};
test('the first hold of a page and the same hold opened later go the same way', async () => {
  const a = await run('v5-w7-noworld', 260);   // the first of this process
  const b = await run('v17-w15-modern', 260);
  assert.deepEqual(await run('v5-w7-noworld', 260), a);
  assert.deepEqual(await run('v17-w15-modern', 260), b);
});

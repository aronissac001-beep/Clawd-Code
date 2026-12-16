// v0.9.7 W10-SHIP: the five W10 flags on, the What is new set, the Guide articles and the glue between the W10 steps.
//   node --test tools/tests/ship097.test.mjs
// Oracle: FLUIDS2, HEAT2, ATMOS2, RETIRE_ITEMS and UX2 are on; the v097 What is new set has five cards with text; the
// Guide has Water and floods, Heat and rooms, Air and smoke, Overlays and Inspect and the item changes; Orders lists
// Drain and its tool sends the flu2 command (and its undo); the hints read the real FLU / HEAT / ATM functions (no
// flood with no flood warning); the fire mode command flips a fire; the wave fixture v12-w10-flood loads, keeps its
// hash and plays on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step, tick } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand, validateCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { DECK } from '../../js/ui/intros.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { ORDERS } from '../../js/ui/architect.js';
import { drainTool } from '../../js/ui/w10ui.js';
import { floodNow, smokeNow, coldNow } from '../../js/ui/explain.js';
import { fluids2On, activeCount } from '../../js/game/world/fluids.js';
import { heat2On, isFire } from '../../js/game/world/fuel.js';
import { atmos2On } from '../../js/game/world/atmos2.js';
import { fireModeInfo } from '../../js/game/world/temperature.js';
import { CONTENT } from '../../js/data/index.js';

const H1 = TICKS_PER_HOUR;
function colony(seed) {
  installSim({ stage: '2', reset: true, checks: true });
  return foundColony({ seed, name: 'Ship Hold' });
}

test('W10-SHIP: the five W10 flags are on; the v097 What is new set; the Guide articles', () => {
  const flags = readFileSync(new URL('../../js/game/core/flags.js', import.meta.url), 'utf8');
  for (const f of ['FLUIDS2', 'HEAT2', 'ATMOS2', 'RETIRE_ITEMS', 'UX2']) assert.match(flags, new RegExp(`^export const ${f} = true;`, 'm'), f);
  assert.ok(fluids2On() && heat2On() && atmos2On());
  assert.ok(!CONTENT.get('item', 'almanac'), 'a retired item is gone');
  assert.ok(CONTENT.get('item', 'book'), 'its merge target stays');
  const set = DECK.filter((c) => c.set === 'v097').map((c) => c.id);
  assert.deepEqual(set, ['look97', 'heat97', 'water97', 'air97', 'goods97']);
  for (const id of set) { const t = WHATSNEW_TEXT.cards[id]; assert.ok(t && t.title && t.how.length > 60 && t.how.length <= 240, `${id}: ${t && t.how.length}`); }
  const byId = new Map(GUIDE.articles.map((r) => [r.id, r]));
  for (const [id, title] of [['rule.water2', 'Water and floods'], ['rule.heat2', 'Heat and rooms'], ['rule.air2', 'Air and smoke'], ['rule.overlays2', 'Overlays and Inspect'], ['rule.items097', 'Fewer, clearer goods']]) {
    assert.equal(byId.get(id) && byId.get(id).title, title, id);
    for (const k of byId.get(id).see) assert.ok(byId.has(k) || !k.startsWith('rule.'), `${id} sees ${k}`);
  }
});

test('Orders > Drain: the tool marks and unmarks an area with the flu2 command, with an undo', () => {
  assert.ok(ORDERS.some((o) => o.id === 'drain' && o.tool.kind === 'drain2'));
  const s = colony('SHIP97-drain');
  const sent = [];
  const ctx = { s, refreshBar() {}, hint() {}, redraw() {} };
  const tl = drainTool({ kind: 'drain2' }, s, ctx, { deep: true, zv: () => 0, sendOk: (cmd, undo) => sent.push([cmd, undo()]) });
  tl.strokeStart({ x: 5, y: 5 });
  tl.strokeMove({ x: 12, y: 9 });
  assert.match(tl.label(), /Drain 40 tiles/);
  tl.strokeEnd(false);
  assert.equal(sent.length, 1);
  const [cmd, undo] = sent[0];
  assert.deepEqual(cmd, { t: 'flu2', op: 'drain', rect: { x0: 5, y0: 5, x1: 12, y1: 9, z: 0 } });
  assert.equal(validateCommand(s, cmd), null);
  assert.equal(undo[0].op, 'undrain');
  // a flat Stage 2 hold has no fluid layer: the command refuses with its reason; a hold with levels keeps the mark
  const r = applyCommand(s, cmd);
  if (r.ok) assert.match(tl.hintText(), /Areas marked: 1/); else assert.match(r.reason, /no water/);
  tl.chips()[0].act();
  tl.tap({ x: 7, y: 7 });
  assert.equal(sent[1][0].op, 'undrain');
});

test('W10 glue: the hints read the real heat, air and water functions; the fire mode command', () => {
  const s = colony('SHIP97-glue');
  step(s, 2 * H1);
  assert.equal(floodNow(s), null, 'no flood warning, no flood hint');
  assert.equal(smokeNow(s), null, 'no smoky room yet');
  const c = coldNow(s);
  assert.ok(c === null || c.tile >= 0);
  const fire = s.bld.find((b) => b && b.st === 'done' && isFire(b));
  if (fire) {
    assert.ok(applyCommand(s, { t: 'heat2Mode', bId: fire.id, mode: 'cold' }).ok);
    assert.equal(fireModeInfo(s, fire).mode, 'cold');
    const h = stateHash(s);
    step(s, H1);
    assert.notEqual(stateHash(s), h);
  }
});

const FX = new URL('../fixtures/v12-w10-flood.json', import.meta.url);
test('W10-SHIP fixture v12-w10-flood: a real v0.9.7 hold loads, keeps its hash and plays on', { skip: !existsSync(FX) && 'no fixture yet' }, async () => {
  const { loadBlob, saveBlob } = await import('../../js/game/save/colonysave.js');
  const side = JSON.parse(readFileSync(FX, 'utf8'));
  installSim({ stage: '2', reset: true });
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v12-w10-flood.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  assert.ok(activeCount(s) > 0, 'the flood is still running');
  for (let t = 0; t < 600; t++) tick(s);
  const r = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(r), stateHash(s), 'save and reload keep the hash');
});

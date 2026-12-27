// Track WATER (v0.7): waterfalls and mist. Oracle: a fall down a 4-level shaft makes a deterministic mist field (a save
// mid-fall continues identically); colonists in mist get "Felt the cool mist" (the swimming peoples the stronger one);
// mist slows and puts out flames; a running fountain makes mist and a dry one does not; a hold with no fall and no
// fountain never forms the record; the fluid render draws the falling sheet on every level the fall passes and the foam
// where it lands, and nothing on the levels it does not touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, N, PLANE } from '../../js/game/core/grid.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { step } from '../../js/game/core/sim.js';
import { installWorld, mineTile, refreshBuilding } from '../../js/game/world/terrain.js';
import { setWorldStage, ensureWorld } from '../../js/game/world/worldrec.js';
import { setWorldContent } from '../../js/game/world/defs.js';
import { CONTENT } from '../../js/data/index.js';
import { FL } from '../../js/game/world/pass.js';
import { FLOW, activate, activeCount, fallsAt } from '../../js/game/world/fluids.js';
import { MIST, mistStep, mistAt, mistRec, mistCount, fountainRunning } from '../../js/game/world/mist.js';
import { MIST as MIST_FLAG } from '../../js/game/core/flags.js';

setWorldContent({ get: (k, id) => CONTENT.get(k, id) });

const ZS = 5, SX = 14, SY = 10, BOT = 1;   // the surface, the shaft column, the landing level
/** 32 x 32 x 7: rock below the surface; a 4-level open shaft (z 5..2) at (14, 10) onto a room at z 1; a spring beside the lip. */
function fallWorld(seed = 'MIST', spring = true) {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony(seed, { w: 32, d: 7, zS: ZS });
  const L = s.L;
  L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  for (let z = 2; z <= ZS; z++) L.terrain[idx(SX, SY, z)] = TER.AIR;
  for (let y = 4; y <= 20; y++) for (let x = 4; x <= 26; x++) L.terrain[idx(x, y, BOT)] = TER.ROUGH;
  if (spring) L.fluid[idx(SX - 1, SY, ZS)] = FL.SOURCE | 7;
  initRuntime(s);
  if (spring) activate(s, idx(SX - 1, SY, ZS));
  return s;
}
function reload(s) {
  const t = createColony('MIST', { w: 32, d: 7, zS: ZS });
  for (const k of Object.keys(s.L)) t.L[k] = s.L[k].slice();
  t.bld = JSON.parse(JSON.stringify(s.bld)); t.tick = s.tick;
  t.colony.world = JSON.parse(JSON.stringify(s.colony.world));
  initRuntime(t);
  return t;
}
function place(s, def, x, y, z) {
  const b = newBuilding(s.bld.length, def, x, y, 0, null, { z, st: 'done' });
  s.bld.push(b); refreshBuilding(s, b); return b;
}

test('the MIST flag is on', () => assert.equal(MIST_FLAG, true));

test('a fall down a 4-level shaft mists the shaft and the landing; deterministic across a save mid-fall', () => {
  const a = fallWorld(); step(a, 480);
  assert.ok(mistCount(a) > 0, 'mist formed');
  assert.ok(mistAt(a, idx(SX, SY, BOT)) >= MIST.feel, `landing misty (${mistAt(a, idx(SX, SY, BOT))})`);
  assert.ok(mistAt(a, idx(SX + 2, SY, BOT)) > 0, 'mist spreads round the landing');
  assert.ok(mistAt(a, idx(SX, SY, 3)) > 0, 'mist in the shaft');
  assert.ok(activeCount(a) <= FLOW.maxActive, 'within the fluid cap');
  assert.ok(mistCount(a) <= MIST.max);
  for (const [i, v] of mistRec(a)) assert.ok(Number.isInteger(i) && Number.isInteger(v) && v > 0 && v <= 255);
  const b0 = fallWorld(); step(b0, 240);
  const b = reload(b0); step(b, 240);
  assert.deepEqual(b.colony.world.mist, a.colony.world.mist, 'mist identical after a save mid-fall');
  assert.deepEqual(Array.from(b.L.fluid), Array.from(a.L.fluid));
  const c = fallWorld(); step(c, 480);
  assert.deepEqual(c.colony.world.mist, a.colony.world.mist, 'same run, same field');
});

test('mist decays away when the water stops falling, and the record goes', () => {
  const s = fallWorld(); step(s, 200);
  assert.ok(mistCount(s) > 0);
  s.L.fluid.fill(0);
  for (let k = 0; k < 40; k++) { s.tick += MIST.every; mistStep(s); }
  assert.equal(mistCount(s), 0);
  assert.equal('mist' in s.colony.world, false, 'record removed');
});

test('no fall and no fountain: the record never forms (the legacy hash rule)', () => {
  const s = fallWorld('DRY', false);
  for (let x = 2; x <= 10; x++) s.L.fluid[idx(x, 15, BOT)] = 5;   // a pool on a floor: wet but not falling
  for (let x = 2; x <= 10; x++) activate(s, idx(x, 15, BOT));
  step(s, 400);
  assert.equal(fallsAt(s, idx(5, 15, BOT)), false);
  assert.equal('mist' in (s.colony.world || {}), false);
});

test('colonists in mist feel it; the swimming peoples feel it more', () => {
  const s = fallWorld(); step(s, 320);
  const at = idx(SX + 1, SY, BOT);
  assert.ok(mistAt(s, at) >= MIST.feel);
  const mk = (id, anc, x) => ({ id, anc, x: x * 32 + 16, y: SY * 32 + 16, z: BOT, hp: { dead: false }, thoughts: [] });
  const dwarf = mk(91, 'human', SX + 1), swimmer = mk(92, 'rillkin', SX + 1), far = mk(93, 'human', 4);
  s.L.terrain[idx(4, SY, BOT)] = TER.ROUGH;
  s.col.push(dwarf, swimmer, far);
  s.tick = Math.ceil(s.tick / MIST.thinkEvery) * MIST.thinkEvery;
  mistStep(s);
  assert.ok(dwarf.thoughts.some((t) => t[0] === 'mist_cool'), 'Felt the cool mist');
  assert.ok(swimmer.thoughts.some((t) => t[0] === 'mist_cool_river'), 'the river people get the stronger thought');
  assert.equal(far.thoughts.length, 0, 'out of the mist: nothing');
  const v = (id) => CONTENT.get('thought', id).value;
  assert.ok(v('mist_cool_river') > v('mist_cool') && v('mist_cool') > 0);
  assert.equal(CONTENT.get('thought', 'mist_cool').label, 'Felt the cool mist');
});

test('mist slows a flame (fuel and heat) and heavy mist puts it out', () => {
  const s = fallWorld('FIRE', false);
  const w = ensureWorld(s);
  const a = idx(8, 8, BOT), b = idx(9, 8, BOT), c = idx(20, 8, BOT);
  w.fire = [[a, 80, 1000], [b, 80, 1000], [c, 80, 1000]];
  w.mist = [[a, 100], [b, 250]];
  s.tick = 16;
  mistStep(s);
  const fa = w.fire.find((e) => e[0] === a), fc = w.fire.find((e) => e[0] === c);
  assert.ok(fa && fa[2] < 1000 && fa[1] < 80, `light mist slows the flame (${fa})`);
  assert.equal(w.fire.some((e) => e[0] === b), false, 'heavy mist puts it out');
  assert.deepEqual(fc, [c, 80, 1000], 'a flame out of the mist is untouched');
});

test('a running fountain makes mist; a dry one does not', () => {
  const s = fallWorld('FOUNT', false);
  const dry = place(s, 'spraybasin', 6, 6, BOT);
  s.tick = 16;
  mistStep(s);
  assert.equal(fountainRunning(s, dry), false);
  assert.equal('mist' in (s.colony.world || {}), false, 'a dry fountain makes nothing');
  const wet = place(s, 'tieredfountain', 12, 12, BOT);
  s.L.fluid[idx(12, 12, BOT)] = 3;   // a pump pours into its basin
  assert.ok(fountainRunning(s, wet));
  s.tick = 32;
  mistStep(s);
  assert.ok(mistAt(s, idx(13, 13, BOT)) >= MIST.feel, 'mist over the fountain');
  assert.ok(mistAt(s, idx(16, 13, BOT)) > 0, 'and round it');
  assert.equal(mistAt(s, idx(13, 13, BOT + 1)), 0, 'not on other levels');
});

test('render: the fall is drawn on every level it passes, the foam where it lands, nothing elsewhere', async () => {
  const { FluidLayer } = await import('../../js/engine/render/fluids.js');
  const s = fallWorld(); step(s, 480);
  const g = { fillStyle: '', fillRect() {}, drawImage() {} };
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
  const view = { x0: 0, y0: 0, x1: 32 * 32, y1: 32 * 32 };
  const L = new FluidLayer();
  const at = (z) => { L.draw(g, s, view, z, 1.25); L.drawOver(g, s, view, z, 1.25); return { falls: L.fx.falls, foam: L.fx.foam, mist: L.fx.mist }; };
  for (let z = 2; z <= ZS; z++) assert.ok(at(z).falls >= 1, `sheet on level ${z}`);
  const bot = at(BOT);
  assert.equal(bot.falls, 0, 'the landing level has no sheet');
  assert.equal(bot.foam, 1, 'one foam pool where it lands');
  assert.ok(bot.mist > 0, 'the haze is drawn');
  assert.deepEqual(at(0), { falls: 0, foam: 0, mist: 0 }, 'nothing below the landing');
  assert.equal(at(ZS + 1).falls, 0, 'nothing above the lip');
  // a dry scene draws no falls
  const d = fallWorld('DRYR', false);
  for (let z = 0; z < 7; z++) assert.equal((L.draw(g, d, view, z, 1), L.fx.falls + L.fx.foam), 0);
  // Reduce motion and Battery saver still draw the fall (at rest), with no spray or splashes
  L.calm = true; L.saver = true;
  assert.ok(at(3).falls >= 1);
});

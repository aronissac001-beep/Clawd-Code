// v0.8.6 (W6-SHIP "Lamps, bridges and talk"): the three W6 flags are on, and the glue between the steps.
// - LIGHTS2, BRIDGES2 and TALK2 are on in flags.js.
// - Wall lights and bridges: a wall light on a bank wall lights the bridge decks in front of it (the light floods over a
//   finished deck as over any open floor), and a light whose face looks onto a deck can be hung there.
// - Tavern and dining talk: two at rest in a Dining hall talk of food (or as ever), a warm talk there counts venueOp more,
//   and the room is found by venueOf; outdoors it is null.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { idx, TER, N, ctrW } from '../../js/game/core/grid.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as B from '../../js/game/work/bridges.js';
import { lightRebuild } from '../../js/game/world/light.js';
import { checkMount } from '../../js/game/tools/wallmount.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { opinion } from '../../js/game/people/social.js';
import * as TK from '../../js/game/people/talk.js';
import { TALK2 as TB, TOPICS } from '../../js/data/talk.js';
import * as FL from '../../js/game/core/flags.js';

test('v0.8.6: LIGHTS2, BRIDGES2 and TALK2 are on', () => {
  assert.equal(FL.LIGHTS2, true);
  assert.equal(FL.BRIDGES2, true);
  assert.equal(FL.TALK2, true);
  assert.equal(B.bridges2On(), true);
  assert.equal(TK.talk2On(), true);
});

// a 40 x 40 surface (level 1) with a deep river x 14-23, banks either side; night
const Z = 1, X0 = 14, X1 = 23, Y = 10;
const v = (x, y) => idx(x, y, Z);
function river() {
  installSim({ stage: '2', reset: true, checks: false });
  const s = createColony('SHIP086', { w: 40, d: 2, zS: 1, terrain: TER.ROCK });
  s.L.fluid = new Uint8Array(N);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) s.L.terrain[v(x, y)] = x >= X0 && x <= X1 ? TER.DEEP : TER.GRASS;
  s.L.mat.fill(3);
  s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  s.tick = 23 * TICKS_PER_HOUR;
  initRuntime(s);
  return s;
}
const done = (s, def, x, y, rot = 0) => { const b = addBuilding(s, def, x, y, rot, 'granite', { z: Z }); completeBuilding(s, b); return b; };

test('W6 glue: a wall light on a bank wall lights the bridge decks in front of it', () => {
  const s = river();
  const r = applyCommand(s, { t: 'bridgePlan', x0: X0 - 1, y0: Y, x1: X1 + 1, y1: Y, z: Z, mat: 'stone' });
  assert.ok(r && r.ok, JSON.stringify(r));
  const g = B.bridgesOf(s)[0];
  for (let k = 0; k < g.t.length; k++) completeBuilding(s, B.deckOf(s, g, k));
  assert.ok(B.bridgeDone(s, g));
  // a wall on the near bank just south of the bridge's first deck, and a wall sconce on its north face (onto the bank end)
  done(s, 'wall', X0 - 1, Y + 1);
  const before = lightRebuild(s);
  const decks = g.t.slice(0, 4);
  assert.equal(checkMount(s, 'wall_sconce', X0 - 1, Y + 1, Z, 0), null, 'a sconce may hang on the bank wall facing the bridge');
  const m = addBuilding(s, 'wall_sconce', X0 - 1, Y + 1, 0, null, { st: 'done', z: Z });
  assert.ok(m);
  s.rt.dirty.light = true;
  const after = lightRebuild(s);
  let lit = 0;
  for (const i of decks) { assert.ok(after[i] >= before[i], `deck ${i} is never darker`); if (after[i] > before[i]) lit++; }
  assert.ok(lit >= 2, `the sconce lights the decks in front of it (${decks.map((i) => `${before[i]}->${after[i]}`).join(' ')})`);
  // and the deck is walkable ground a wall light may face: a wall built in the river is not possible, but a light on the
  // bank wall facing east looks over open water (not opaque) and may hang there too
  assert.equal(checkMount(s, 'wall_torch', X0 - 1, Y + 1, Z, 1), null);
});

/** A founded hold with a walled 7 x 7 dining hall (a table inside) and two colonists at rest in it. */
function diningHold() {
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed: 'SHIP086:dine', name: 'Dine Hold' });
  const hb = centrePlaza(s), size = 7;
  const [x0, y0] = findSite(s, hb.x + 10, hb.y + 4, size, size, 1);
  const z = hb.z | 0;
  const put = (d, x, y) => { const b = addBuilding(s, d, x, y, 0, 'granite', { z }); completeBuilding(s, b); return b; };
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) put('wall', x, y);
  put('table', x0 + 3, y0 + 3);
  for (let k = 0; k < 3; k++) tick(s);
  const [a, b] = s.col;
  a.x = ctrW(x0 + 2); a.y = ctrW(y0 + 2); a.z = z; a.job = null;
  b.x = ctrW(x0 + 4); b.y = ctrW(y0 + 2); b.z = z; b.job = null;
  return { s, a, b, out: { x: ctrW(hb.x), y: ctrW(hb.y), z } };
}

test('W6 glue: tavern and dining talk (venueOf, the food topic, a warmer talk)', () => {
  const one = diningHold();
  assert.equal(TK.venueOf(one.s, one.a), 'dining');
  assert.equal(TK.venueOf(one.s, one.out), null, 'the plaza is no talk venue');
  // the same talk with and without the venue: a warm one counts venueOp more there
  let warm = 0, food = 0;
  for (let k = 0; k < 30; k++) {
    const x = diningHold(), y = diningHold();
    x.s.tick += 977 * k; y.s.tick += 977 * k;
    const p = TK.talk(x.s, x.a, x.b, false, null), q = TK.talk(y.s, y.a, y.b, false, 'dining');
    assert.equal(p.kind, q.kind, 'the venue never changes the kind');
    if (p.d > 0) { warm++; assert.equal(q.d, p.d + TB.venueOp); assert.equal(opinion(y.s, y.a.id, y.b.id) - opinion(x.s, x.a.id, x.b.id), TB.venueOp); }
    if (q.topic === TOPICS.indexOf('food')) food++;
  }
  assert.ok(warm > 10, `warm talks ${warm}`);
  assert.ok(food > 0, 'some talk at table is of food');
});

test('W6-SHIP fixture v8-w6-lamps: a real v0.8.6 hold with a wall torch and talk loads, keeps its hash and plays on', async () => {
  const { readFileSync } = await import('node:fs');
  const { stateHash } = await import('../../js/game/core/state.js');
  const { loadBlob, saveBlob } = await import('../../js/game/save/colonysave.js');
  const { fuelSpec } = await import('../../js/game/world/fuel.js');
  const side = JSON.parse(readFileSync(new URL('../fixtures/v8-w6-lamps.json', import.meta.url), 'utf8'));
  installSim({ stage: '2' });
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v8-w6-lamps.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  const b = s.bld[side.at.lamp.id];
  assert.ok(b && b.def === 'wall_torch' && b.st === 'done' && (b.rot | 0) === side.at.lamp.face, 'the wall torch hangs where it was hung');
  assert.equal(fuelSpec(b), null, 'a wall torch burns nothing');
  assert.ok(s.colony.talk && s.colony.talk.log.length >= side.at.talkLines, 'the talk record came with the hold');
  for (let t = 0; t < 600; t++) tick(s);
  assert.ok(s.bld[b.id] && s.bld[b.id].def === 'wall_torch', 'it still hangs an hour later');
  const r = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(r), stateHash(s), 'save and reload keep the hash');
});

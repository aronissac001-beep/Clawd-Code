// Stage W6.6 (EMBERCROWN-WORLD.md 12.8; 5 P2 row 18; 11 item 18): mine-cart tracks with ramps.
// Oracle: a cart on a 40-tile route moves 10 stacks faster than 2 haulers. Plus: the four data rows, a line
// that climbs a level through a dug ramp (B's rampLinks), the ramp track placement rule, no ping-pong with a
// stockpile of the same priority, determinism, and no record at all in a hold without a cart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { newColonist, newZone, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER } from '../../js/game/core/grid.js';
import { def, structDef } from '../../js/game/core/content.js';
import { checkPlace, addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import * as I from '../../js/game/work/items.js';
import { installCarts, lineFrom, stopsOf, cartStats, cartAt, trackMask, CART, LINE } from '../../js/game/work/carts.js';
import { rampLinks } from '../../js/game/world/vertical.js';

const WI = (w) => WORK_IDS.indexOf(w);
const filt = (p) => ({ cats: def('zonePreset', p).cats.slice(), mats: [], q: [0, 6] });
const Y = 10, X0 = 4, LEN = 40, X1 = X0 + LEN;      // the line: (4, 10) .. (44, 10), 40 tiles of travel
const KINDS = [['wood', 'pine'], ['stone', 'granite'], ['wood', 'oak'], ['stone', 'basalt']];
/** 56 x 56 x d: open rough floor on the top level, a far store (zone 1) on z 1 within 2 tiles of (44, 10). */
function scene(seed, paint = null, d = 2) {
  installSim({ stage: '1a', reset: true, checks: false });
  installCarts();
  const s = createColony(seed, { w: 56, d, zS: d - 1, terrain: TER.ROCK });
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) s.L.terrain[idx(x, y, d - 1)] = TER.ROUGH;
  s.L.mat.fill(3);
  s.zones.push(newZone(1, 'stockpile', { name: 'Far store', filter: filt('all'), pri: 1 }));
  for (let y = Y + 1; y <= Y + 2; y++) for (let x = X1 - 2; x <= X1 + 2; x++) s.L.zone[idx(x, y, 1)] = 1;
  s.colony.stoneHaul = 'always';
  if (paint) paint(s);
  s.L.fog.fill(255);
  initRuntime(s);
  // ten stacks lying within 2 tiles of the line's west end (off the line)
  let k = 0;
  for (const y of [Y - 2, Y - 1, Y + 1, Y + 2]) for (let x = X0 - 2; x <= X0 + 2 && k < 10; x++, k++) {
    const [kind, m] = KINDS[k % KINDS.length];
    I.spawn(s, kind, m, 0, 5, x, y, { z: 1 });
  }
  return s;
}
function piece(s, id, x, y, z = 1) {
  assert.equal(checkPlace(s, id, x, y, 0, z), null, `${id} placeable at ${x},${y},${z}`);
  const b = addBuilding(s, id, x, y, 0, null, { z });
  completeBuilding(s, b);
  return b;
}
/** Stacks stored in the far store, counted as the 10 stacks of 5 units they started as (same kinds merge there). */
const stored = (s) => s.items.reduce((a, it) => a + (it && s.L.zone[I.stackTile(it)] === 1 ? it.n : 0), 0) / 5;
const run = (s, n, until) => { for (let t = 0; t < n; t++) { tick(s); if (until(s)) return t + 1; } return n; };
function cartLine(seed = 'CART') {
  const s = scene(seed);
  const cart = piece(s, 'minecart', X0, Y);
  for (let x = X0 + 1; x < X1; x++) piece(s, 'track', x, Y);
  const stop = piece(s, 'cartstop', X1, Y);
  return { s, cart, stop };
}

test('the data rows: track, ramp track, stop and cart (10 stacks), each a 1 x 1 construct', () => {
  for (const id of LINE) {
    const d = structDef(id);
    assert.ok(d, id);
    assert.equal(d.kind, 'construct', id);
    assert.deepEqual(d.size, [1, 1], id);
    assert.ok(d.cost && d.work > 0, `${id} costs and work`);
    assert.ok(d.text && d.text.length < 120, `${id} text`);
  }
  assert.equal(structDef('minecart').cap, 10, 'a cart carries 10 stacks');
});

test('oracle: a cart on a 40-tile route moves 10 stacks faster than 2 haulers', () => {
  // two haulers, no line
  const h = scene('HAUL');
  for (const x of [X0 - 1, X0 + 1]) {
    const id = h.next.col++;
    const c = newColonist(id, { name: `H${id}`, x: ctrW(x), y: ctrW(Y), z: 1 });
    c.prio.fill(0); c.prio[WI('haul')] = 1;
    h.col.push(c);
  }
  const tH = run(h, 30000, (st) => stored(st) >= 10);
  assert.equal(stored(h), 10, 'the haulers store all 10 stacks');
  assert.equal(h.colony.carts, undefined, 'no cart, no cart record');
  // one cart, nobody hauling
  const { s, cart, stop } = cartLine();
  const line = lineFrom(s, idx(X0, Y, 1));
  assert.equal(line.size, LEN + 1, 'the line is 41 pieces');
  assert.equal(line.get(idx(X1, Y, 1)).d, LEN, '40 tiles of travel');
  assert.deepEqual(stopsOf(s, cart).map((x) => x.b.id), [stop.id]);
  let mid = null;
  const tC = run(s, 30000, (st) => { if (!mid) { const p = cartAt(st, cart); if (p && p.i !== p.j) mid = p; } return stored(st) >= 10; });
  assert.equal(stored(s), 10, 'the cart stores all 10 stacks');
  assert.deepEqual(cartStats(s), { runs: 1, stacks: 10 }, 'in one trip');
  assert.ok(mid, 'the cart is drawn on the line while it runs');
  assert.ok(tC < tH, `cart ${tC} ticks < 2 haulers ${tH} ticks`);
  console.log(`# 10 stacks over 40 tiles: cart ${tC} ticks, 2 haulers ${tH} ticks (${(tH / tC).toFixed(1)}x)`);
  // the cart comes home and the trip record ends
  run(s, 2000, (st) => st.colony.carts.trips.length === 0);
  assert.equal(s.colony.carts.trips.length, 0, 'home again');
  assert.equal(cartAt(s, cart), null);
});

test('the same run twice gives the same state; nothing goes back from a store of the same priority', () => {
  const a = cartLine('DET').s, b = cartLine('DET').s;
  for (let t = 0; t < 3000; t++) { tick(a); tick(b); }
  assert.equal(stateHash(a), stateHash(b));
  assert.deepEqual(JSON.parse(JSON.stringify(a.colony.carts)), a.colony.carts, 'the record is plain JSON');
  // a near store of the same priority holding stacks: the cart leaves them
  const s = scene('NEAR', (st) => {
    st.zones.push(newZone(2, 'stockpile', { name: 'Near store', filter: filt('all'), pri: 1 }));
    for (let y = Y - 2; y <= Y + 2; y++) for (let x = X0 - 2; x <= X0 + 2; x++) if (y !== Y) st.L.zone[idx(x, y, 1)] = 2;
  });
  piece(s, 'minecart', X0, Y);
  for (let x = X0 + 1; x < X1; x++) piece(s, 'track', x, Y);
  piece(s, 'cartstop', X1, Y);
  run(s, 600, () => false);
  assert.equal(cartStats(s).runs, 0, 'stored stacks stay unless the stop beats their priority');
  s.zones.find((z) => z.id === 1).pri = 2;
  run(s, 600, () => false);
  assert.equal(cartStats(s).runs, 1, 'a preferred store at the stop draws them');
});

test('a line climbs a level through a dug ramp; a ramp track must stand beside a ramp', () => {
  // lower hall on z 1 (y 9..11), a ramp at (20, 10, 1) leaning on rock at (21, 10, 1), its top at (20, 10, 2)
  const R = 20;
  const s = scene('RAMP', (st) => {
    for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) { st.L.terrain[idx(x, y, 1)] = TER.ROCK; st.L.terrain[idx(x, y, 0)] = TER.ROCK; }
    for (let y = Y - 2; y <= Y + 2; y++) for (let x = X0 - 2; x < R; x++) st.L.terrain[idx(x, y, 1)] = TER.ROUGH;
    st.L.terrain[idx(R, Y, 1)] = TER.RAMP;
    st.L.terrain[idx(R, Y, 2)] = TER.RAMP_TOP;
    for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) st.L.zone[idx(x, y, 1)] = 0;
    st.zones.push(newZone(2, 'stockpile', { name: 'Top store', filter: filt('all'), pri: 1 }));
    for (let y = Y + 1; y <= Y + 2; y++) for (let x = 28; x <= 32; x++) st.L.zone[idx(x, y, 2)] = 2;
  }, 3);
  assert.match(checkPlace(s, 'ramptrack', X0 + 4, Y, 0, 1), /ramp/, 'no ramp beside it');
  const cart = piece(s, 'minecart', X0, Y);
  for (let x = X0 + 1; x < R - 1; x++) piece(s, 'track', x, Y);
  piece(s, 'ramptrack', R - 1, Y);
  for (let x = R + 1; x < 30; x++) piece(s, 'track', x, Y, 2);
  const stop = piece(s, 'cartstop', 30, Y, 2);
  assert.ok(rampLinks(s, idx(R + 1, Y, 2)).includes(idx(R - 1, Y, 1)), 'the ramp links both ways');
  assert.equal(trackMask(s, s.bld[s.rt.occ[idx(X0 + 3, Y, 1)]]), 2 | 8, 'a straight piece joins east and west');
  const line = lineFrom(s, idx(X0, Y, 1));
  const d = line.get(idx(30, Y, 2)).d;
  assert.equal(d, (R - 1 - X0) + 3 + (30 - R - 1), 'tiles on each level plus 3 for the ramp');
  assert.deepEqual(stopsOf(s, cart).map((x) => x.b.id), [stop.id]);
  const onTop = (st) => st.items.reduce((a, it) => a + (it && st.L.zone[I.stackTile(it)] === 2 && it.z === 2 ? it.n : 0), 0) / 5;
  const t = run(s, 5000, (st) => onTop(st) >= 10);
  assert.equal(onTop(s), 10, `all 10 stacks reach the upper store (${t} ticks)`);
  const runTicks = (R - 1 - X0 + 30 - R - 1) * CART.tileTicks + CART.rampTicks;
  assert.ok(t >= runTicks, 'no faster than the line allows');
});

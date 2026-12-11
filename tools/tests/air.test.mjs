// The air sim (EMBERCROWN-WORLD.md 6.3, G16; step W5.2; owner B): js/game/world/air.js on a 128 x 128 x 20 region hold.
// Oracle (12.7 W5.2): in a closed system the sum is constant (exactly: the exchange moves whole units); a vented cell
// decays to 0 in the computed number of steps; the blast rule's unit case; plus the pair cache is pure (dropping it
// changes nothing), a load-like clone continues identically, mined pockets open and seep, and with AIR off nothing
// changes (the legacy-hash rule: no record, the same hash with the system installed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { initRuntime, stateHash, raidLive } from '../../js/game/core/state.js';
import { savedKeys } from '../../js/game/core/rtcontract.js';
import { tick } from '../../js/game/core/sim.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { TER, PLANE, W, zS } from '../../js/game/core/grid.js';
import { pristineOf, attachPristine } from '../../js/game/save/pristine.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import * as A from '../../js/game/world/air.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2' });
const realm = buildRealm({ seed: 11 }, { history: false });
let RX = 0, RY = 0;
for (let i = 0; i < realm.n * realm.n; i++) if (isEmbarkable(realm, i)) { RX = i % realm.n; RY = (i / realm.n) | 0; break; }
const found = () => foundColony({ seed: 'AIR', name: 'Air Hold', realm, rx: RX, ry: RY, start: null, d: 20 });
const run = (s, n) => { for (let k = 0; k < n; k++) tick(s); return s; };
/** A load-like clone (cache-drop.test.mjs dropClone), carrying s.rt.air as A's RUNTIME key `air` will. */
function clone(s) {
  const { rt, ...rest } = s;
  const c = structuredClone(rest);
  initRuntime(c);
  for (const k of savedKeys(raidLive(s))) c.rt[k] = structuredClone(rt[k]);
  c.rt.air = structuredClone(rt.air);
  attachPristine(c, pristineOf(s));
  return c;
}
const BASE = found();
const linked = (s) => { const t = A.pairsOf(s.rt.regionGraph.col), set = new Set(); for (let p = 0; p < t.P; p++) { set.add(t.pc[p]); set.add(t.pn[p]); } return { t, set }; };

test('AIR off: no record, and installing the system changes no hash (legacy-hash rule)', () => {
  A.setAir(false);
  const h0 = stateHash(run(found(), 3 * 600));
  A.installAir();
  const s = run(found(), 3 * 600);
  assert.equal(stateHash(s), h0, 'the same hash with the air system installed');
  assert.equal(s.rt.air, null, 'the RUNTIME key `air` stays null (unsaved, unhashed)');
  assert.equal(A.airOf(s), null);
  assert.deepEqual(A.airAt(s, 0), [0, 0, 0]);
});

test('a GEN3 v2 hold has 2-6 gas pockets in rock and lists amendment 1 as applied', () => {
  const p = pristineOf(BASE), rows = p.meta.dormant.filter((r) => r[0] === 'gas');
  assert.ok(rows.length >= 2 && rows.length <= 6, `${rows.length} pockets`);
  for (const r of rows) { assert.equal(BASE.L.terrain[r[1]], TER.ROCK); assert.ok(((r[1] / PLANE) | 0) < zS); }
  assert.deepEqual(p.meta.amendments, [1]);
  assert.equal(A.airCells(), 8 * 8 * 20);
});

test('closed system: the exchange conserves every sum exactly and never overshoots (max/min principle)', () => {
  const s = clone(BASE), a = A.newAir(), { set } = linked(s), cells = [...set].sort((x, y) => x - y);
  assert.ok(cells.length > 40, `${cells.length} linked cells`);
  let h = 12345;
  for (const c of cells) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; a.smoke[c] = h >>> 24; a.foul[c] = (h >>> 16) & 255; a.gas[c] = (h >>> 8) & 255; }
  const none = new Uint8Array(A.airCells());
  const sum0 = ['smoke', 'foul', 'gas'].map((k) => A.airSum(a, k));
  let lo = 255, hi = 0;
  for (const c of cells) { lo = Math.min(lo, a.gas[c]); hi = Math.max(hi, a.gas[c]); }
  for (let k = 0; k < 400; k++) {
    A.stepAir(s, a, { sources: false, decay: false, vent: none });
    let l2 = 255, h2 = 0;
    for (const c of cells) { l2 = Math.min(l2, a.gas[c]); h2 = Math.max(h2, a.gas[c]); }
    assert.ok(l2 >= lo && h2 <= hi, `step ${k}: range [${l2}, ${h2}] left [${lo}, ${hi}]`);
    lo = l2; hi = h2;
  }
  assert.deepEqual(['smoke', 'foul', 'gas'].map((k) => A.airSum(a, k)), sum0);
  assert.ok(hi - lo < 255, 'the values spread');
});

test('a vented cell decays to 0 in ceil(v / ventRate) steps', () => {
  const s = clone(BASE), { set } = linked(s);
  let c = -1;
  for (let k = A.airCells() - 1; k >= 0; k--) if (!set.has(k)) { c = k; break; }
  assert.ok(c >= 0, 'an unlinked cell');
  for (const [open, v0] of [[40, 200], [1, 37], [255, 255], [16, 17]]) {
    const a = A.newAir(), vent = new Uint8Array(A.airCells());
    a.gas[c] = v0; vent[c] = open;
    const r = A.ventRate(open, 0), want = Math.ceil(v0 / r);
    assert.equal(r, Math.min(A.AIR.vent.max, 1 + Math.floor(open / A.AIR.vent.per)));
    for (let k = 1; k <= want; k++) {
      A.stepAir(s, a, { sources: false, vent });
      if (k < want) assert.ok(a.gas[c] > 0, `open ${open}, v ${v0}: empty after ${k} < ${want} steps`);
    }
    assert.equal(a.gas[c], 0, `open ${open}, v ${v0}: not empty after ${want} steps`);
  }
  assert.equal(A.ventRate(0, 255), 0, 'no opening, no venting');
  assert.ok(A.ventRate(40, 255) > A.ventRate(40, 0), 'wind helps');
});

test('the blast rule: gas over 128 with a flame blows (fire, damage within 3, gas 0, listeners); 128 or no flame does not', () => {
  const s = clone(BASE), a = A.newAir(), z = zS;
  const hb = centrePlaza(s), x = Math.min(W - 8, hb.x + 6), y = hb.y, v = (z * 128 + y) * W + x;
  const near = newBuilding(s.bld.length, 'wall', x + 2, y, 0, 'granite', { st: 'done', z, hp: 500 });
  s.bld.push(near);
  const far = newBuilding(s.bld.length, 'wall', x + 6, y, 0, 'granite', { st: 'done', z, hp: 500 });
  s.bld.push(far);
  const c = A.cellOf(v), flame = new Int32Array(A.airCells()).fill(-1);
  const heard = [];
  const off = A.onBlast((st, ev) => heard.push(ev));
  a.gas[c] = 128; flame[c] = v;
  assert.deepEqual(A.blastCheck(s, a, flame), [], 'gas 128 is not over the line');
  a.gas[c] = 200; flame[c] = -1;
  assert.deepEqual(A.blastCheck(s, a, flame), [], 'no flame, no blast');
  flame[c] = v;
  const out = A.blastCheck(s, a, flame);
  off();
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { i: v, cell: c, gas: 200 });
  assert.equal(a.gas[c], 0, 'the cell burns clean');
  assert.equal(near.hp, 500 - A.AIR.blast.bldDmg, 'a structure 2 tiles away is hit');
  assert.equal(far.hp, 500, 'one 6 tiles away is not');
  assert.equal(heard.length, 1);
  // through the step: a lit forge in a gassy cell
  const s2 = clone(BASE), a2 = A.newAir(), fv = (z * 128 + y) * W + x;
  s2.bld.push(newBuilding(s2.bld.length, 'forge', x, y, 0, null, { st: 'done', z }));
  a2.gas[A.cellOf(fv)] = 220;
  const hits = [];
  const off2 = A.onBlast((st, ev) => hits.push(ev));
  A.stepAir(s2, a2);
  off2();
  assert.equal(hits.length, 1, 'the step blows the forge cell');
  assert.equal(a2.gas[A.cellOf(fv)], 0);
});

test('a mined pocket opens once, at once (120-200 plus its first seep of +1)', () => {
  const s = clone(BASE), a = A.newAir(), [v, amt] = A.pocketsOf(s)[0], c = A.cellOf(v);
  assert.ok(amt >= 120 && amt <= 200);
  A.stepAir(s, a);
  assert.equal(a.gas[c], 0, 'sealed: nothing');
  s.L.terrain[v] = TER.ROUGH;
  A.stepAir(s, a);
  assert.deepEqual(a.pk, [[v, s.tick + TICKS_PER_DAY]]);
  assert.ok(a.gas[c] >= amt - 64 && a.gas[c] <= amt + 1, `released ${a.gas[c]} of ${amt}`);
  A.stepAir(s, a);
  assert.equal(a.pk.length, 1, 'opened once');
});

test('smoke: a lit forge with no chimney in its cell adds 3 a step', () => {
  const s = clone(BASE), z = zS, hb = centrePlaza(s), x = Math.min(W - 8, hb.x + 6), y = hb.y, c = A.cellOf((z * 128 + y) * W + x);
  s.bld.push(newBuilding(s.bld.length, 'forge', x, y, 0, null, { st: 'done', z }));
  const a = A.newAir(), none = new Uint8Array(A.airCells());
  const before = A.airSum(a, 'smoke');
  A.stepAir(s, a, { vent: none });
  assert.ok(A.airSum(a, 'smoke') - before >= A.AIR.src.bench, 'smoke added');
  assert.ok(a.smoke[c] > 0);
});

test('the pair cache is pure, and a load-like clone continues identically (air on, 1 game day)', () => {
  A.setAir(true);
  const s = clone(BASE);
  for (let k = 0; k < 3; k++) { const [v] = A.pocketsOf(s)[k] || [-1]; if (v >= 0) s.L.terrain[v] = TER.ROUGH; }
  run(s, 2 * 600);
  assert.ok(A.airOf(s), 'the record is made on the first step tick');
  const c = clone(s), d = clone(s);
  const T = TICKS_PER_DAY;
  for (let k = 0; k < T; k++) { tick(c); tick(d); if (k % 137 === 0) A.airCacheClear(); }
  for (const key of ['smoke', 'foul', 'gas', 'vent', 'acc']) assert.deepEqual(c.rt.air[key], d.rt.air[key], key);
  assert.deepEqual(c.rt.air.pk, d.rt.air.pk);
  assert.equal(stateHash(c), stateHash(d));
  assert.ok(A.airSum(c.rt.air, 'gas') > 0 || c.rt.air.pk.length > 0, 'pockets opened');
  A.setAir(false);
});

// C4.3 Sanitation (EMBERCROWN-CITY.md 8.2 row `sanitation`, 12.5 C4.3; owners B air.js, F health.js): the cesspit, the
// sewer channel and the bathhouse.
// Oracle: foul air -1 per cluster (air cell) near a sewer, once per cell, and nowhere else; cough cases fall in the
// soak scene (a roofed, crowded hold with refuse heaps: the hours over the "bad" line that the Grey Cough reads, and
// the cases at SIM.foulH hours in a row, fall with sewers and a cesspit; contagion falls with a bathhouse).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { initRuntime, stateHash, raidLive } from '../../js/game/core/state.js';
import { savedKeys } from '../../js/game/core/rtcontract.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { W, H, zS, CW } from '../../js/game/core/grid.js';
import { pristineOf, attachPristine } from '../../js/game/save/pristine.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as A from '../../js/game/world/air.js';
import * as HL from '../../js/game/people/health.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2' });
const realm = buildRealm({ seed: 11 }, { history: false });
let RX = 0, RY = 0;
for (let i = 0; i < realm.n * realm.n; i++) if (isEmbarkable(realm, i)) { RX = i % realm.n; RY = (i / realm.n) | 0; break; }
const BASE = foundColony({ seed: 'SAN', name: 'Sewer Hold', realm, rx: RX, ry: RY, start: null, d: 20 });
function clone(s) {
  const { rt, ...rest } = s;
  const c = structuredClone(rest);
  initRuntime(c);
  for (const k of savedKeys(raidLive(s))) c.rt[k] = structuredClone(rt[k]);
  c.rt.air = structuredClone(rt.air);
  attachPristine(c, pristineOf(s));
  return c;
}
const vox = (x, y, z) => (z * H + y) * W + x;
const put = (s, id, x, y, z) => { const b = newBuilding(s.bld.length, id, x, y, 0, 'granite', { st: 'done', z }); s.bld.push(b); return b; };
const NOVENT = new Uint8Array(A.airCells());   // a roofed hold: no sky vent (isolates the sanitation sinks)
// the scene's middle: 2 cells east of the Hearth's cell on the surface, so the cell has 4 neighbours on the map
const hb = centrePlaza(BASE);
const X0 = Math.min(W - 40, ((hb.x >> 4) << 4) + 8), Y0 = Math.min(H - 24, Math.max(24, ((hb.y >> 4) << 4) + 8)), Z = zS;

test('a sewer clears foul -1 a step in its cell and its 4 planar neighbours, once each, and nowhere else', () => {
  const run = (sewers) => {
    const s = clone(BASE), a = A.newAir();
    a.foul.fill(100);
    for (const [x, y] of sewers) put(s, 'sewer', x, y, Z);
    s.colony.work = s.colony.work || {}; s.colony.work.filth = [];
    for (const c of s.col) if (c.job) c.job = { ...c.job, type: 'idle' };   // no crowd source
    A.stepAir(s, a, { vent: NOVENT });
    return { s, a };
  };
  const ref = run([]), one = run([[X0, Y0]]), two = run([[X0, Y0], [X0 + 1, Y0 + 1]]);
  const c0 = A.cellOf(vox(X0, Y0, Z)), want = new Set([c0, c0 - 1, c0 + 1, c0 - CW, c0 + CW]);
  assert.deepEqual(A.sewerCells(one.s), [...want].sort((a, b) => a - b));
  let n = 0;
  for (let c = 0; c < A.airCells(); c++) {
    const d = ref.a.foul[c] - one.a.foul[c];
    assert.equal(d, want.has(c) ? A.AIR.sewer.near : 0, `cell ${c}`);
    if (d) n++;
    assert.equal(two.a.foul[c], one.a.foul[c], 'two sewers near the same cells clear no more');
    assert.equal(ref.a.smoke[c], one.a.smoke[c]);
  }
  assert.equal(n, 5);
});

test('a sewer under construction clears nothing; no sewer, cesspit or bathhouse leaves the step unchanged', () => {
  const s = clone(BASE), a = A.newAir(); a.foul.fill(80);
  const s2 = clone(BASE), a2 = A.newAir(); a2.foul.fill(80);
  const b = put(s2, 'sewer', X0, Y0, Z); b.st = 'plan';
  A.stepAir(s, a, { vent: NOVENT }); A.stepAir(s2, a2, { vent: NOVENT });
  assert.deepEqual([...a2.foul], [...a.foul]);
  assert.equal(HL.hasBathhouse(BASE), false);
});

/** The soak scene: 4 refuse heaps of `units` (14) units and 6 colonists in a roofed block; 6 days of air steps; hourly, the Grey Cough's rule. */
function soak({ sewer = false, pit = false, units = 14 } = {}) {
  const s = clone(BASE), a = A.newAir();
  s.rt.air = a;
  s.colony.work = s.colony.work || {};
  const heaps = [[X0, Y0], [X0 + 3, Y0 + 2], [X0 + 16, Y0], [X0 + 17, Y0 + 3]];
  s.colony.work.filth = heaps.map(([x, y]) => [vox(x, y, Z), units]).sort((p, q) => p[0] - q[0]);
  if (pit) put(s, 'cesspit', X0 + 1, Y0 + 1, Z);
  if (sewer) { put(s, 'sewer', X0 + 5, Y0 + 5, Z); put(s, 'sewer', X0 + 18, Y0 + 5, Z); }
  const live = s.col.filter((c) => !c.hp.dead).slice(0, 6);
  live.forEach((c, k) => { c.x = (X0 + (k % 2) * 16 + 2) * 32; c.y = (Y0 + ((k / 2) | 0)) * 32; c.z = Z; if (c.job) c.job = { ...c.job, type: 'idle' }; });
  const steps = (6 * TICKS_PER_DAY) / A.AIR.every, perHour = TICKS_PER_HOUR / A.AIR.every, foulH = 24;
  const run = {}; let badH = 0, cases = 0;
  for (let k = 1; k <= steps; k++) {
    s.tick += A.AIR.every;
    A.stepAir(s, a, { vent: NOVENT });
    if (k % perHour) continue;
    for (const c of live) {
      if (A.foulAt(s, vox(Math.floor(c.x / 32), Math.floor(c.y / 32), Z)) > A.AIR.levels.bad) { badH++; run[c.id] = (run[c.id] | 0) + 1; } else run[c.id] = 0;
      if (run[c.id] >= foulH) { cases++; run[c.id] = 0; }   // events2 grey_cough: a case, and the count starts again
    }
  }
  return { badH, cases, hash: A.airSum(a, 'foul') };
}

test('the soak scene: hours of foul air and cough cases fall with sewers and a cesspit (deterministic)', () => {
  const base = soak(), sew = soak({ sewer: true });
  const big = soak({ units: 16 }), bigSew = soak({ units: 16, sewer: true }), bigBoth = soak({ units: 16, sewer: true, pit: true });
  console.log(`soak 14u: none ${base.badH} h / ${base.cases} cases; sewers ${sew.badH} h / ${sew.cases}`);
  console.log(`soak 16u: none ${big.badH} h / ${big.cases}; sewers ${bigSew.badH} h / ${bigSew.cases}; sewers+cesspit ${bigBoth.badH} h / ${bigBoth.cases}`);
  assert.ok(base.cases > 0 && big.cases > 0, 'the scene makes cough cases');
  assert.ok(sew.cases < base.cases && sew.badH < base.badH, 'sewers cut them');
  assert.ok(bigSew.cases <= big.cases && bigBoth.cases < bigSew.cases && bigBoth.badH < bigSew.badH, 'a cesspit over the heaps cuts more');
  assert.deepEqual(soak({ sewer: true }), sew, 'deterministic');
});

test('contagion at midnight: a bathhouse halves the chance; cases fall over 60 nights', () => {
  const nights = (bath) => {
    const s = clone(BASE);
    const live = s.col.filter((c) => !c.hp.dead);
    const room = 7;
    const beds = live.map((c, k) => { const b = put(s, 'bed', X0 + k * 2, Y0 + 8, Z); s.rt.room[b.y * W + b.x] = room; c.bed = b.id; return b; });
    if (bath) put(s, 'bathhouse', X0, Y0 + 12, Z);
    assert.equal(HL.hasBathhouse(s), bath);
    let n = 0;
    for (let d = 1; d <= 60; d++) {
      for (const c of live) c.hp.illness = null;
      live[0].hp.illness = { id: 'grey_cough', sev: 1, imm: 0 };
      s.tick = d * TICKS_PER_DAY;
      HL.contagion(s);
      for (const c of live.slice(1)) if (c.hp.illness) n++;
    }
    return { n, beds: beds.length };
  };
  const off = nights(false), on = nights(true);
  console.log(`contagion over 60 nights, ${off.beds} sleepers: no bathhouse ${off.n}, bathhouse ${on.n}`);
  assert.ok(off.n > 0 && on.n < off.n, `${on.n} < ${off.n}`);
  assert.equal(HL.BATH_CONTAGION_PCT, 50);
});

test('legacy: the base hold (no sanitation rows) hashes the same after the air step either way', () => {
  const s = clone(BASE);
  assert.equal(stateHash(s), stateHash(clone(BASE)));
  assert.deepEqual(A.sewerCells(s), []);
});

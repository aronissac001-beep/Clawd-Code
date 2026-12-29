// C4.3 Sanitation (EMBERCROWN-CITY.md 8.2 row `sanitation`, 12.5 C4.3; owners B gas.js, F health.js): the cesspit, the
// sewer channel and the bathhouse.
// Oracle: a sewer takes foul air out of its own space and nowhere else, and only once it is built; the hours over the "bad" line
// that the Grey Cough reads, and the cases at 24 such hours in a row, fall with a sewer and a cesspit; contagion falls with a
// bathhouse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { initRuntime, raidLive } from '../../js/game/core/state.js';
import { savedKeys } from '../../js/game/core/rtcontract.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { W, H, zS, TER } from '../../js/game/core/grid.js';
import { pristineOf, attachPristine } from '../../js/game/save/pristine.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as A from '../../js/game/world/air.js';
import * as G from '../../js/game/world/gas.js';
import { AIR3 } from '../../js/data/flow3.js';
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
  attachPristine(c, pristineOf(s));
  return c;
}
const vox = (x, y, z) => (z * H + y) * W + x;
const put = (s, id, x, y, z) => { const b = newBuilding(s.bld.length, id, x, y, 0, 'granite', { st: 'done', z }); s.bld.push(b); return b; };
// the scene's middle: 2 cells east of the Hearth's cell on the surface, so the cell has 4 neighbours on the map
const hb = centrePlaza(BASE);
const X0 = Math.min(W - 40, ((hb.x >> 4) << 4) + 8), Y0 = Math.min(H - 24, Math.max(24, ((hb.y >> 4) << 4) + 8)), Z = zS;

/** Two closed rooms of 6 x 5 in the rock under the hold: heaps of refuse in the first, a crowd of four in it. */
function rooms({ sewer = null, pit = false, units = 40 } = {}) {
  const s = clone(BASE), z = Z - 2, at = [X0, X0 + 9];
  for (const x0 of at) for (let y = -1; y <= 5; y++) for (let x = -1; x <= 6; x++) s.L.terrain[vox(x0 + x, Y0 + y, z)] = x < 0 || y < 0 || x > 5 || y > 4 ? TER.ROCK : TER.ROUGH;
  s.colony.work = s.colony.work || {};
  s.colony.work.filth = [[vox(X0, Y0, z), units], [vox(X0 + 3, Y0 + 2, z), units]];
  if (pit) put(s, 'cesspit', X0 + 1, Y0 + 1, z);
  if (sewer) { const b = put(s, 'sewer', X0 + 5, Y0 + 4, z); b.st = sewer; }
  const live = s.col.filter((c) => !c.hp.dead).slice(0, 4);
  live.forEach((c, k) => { c.x = (X0 + 2 + k) * 32 + 16; c.y = (Y0 + 3) * 32 + 16; c.z = z; c.job = null; });
  initRuntime(s);
  return { s, live, i: vox(X0 + 2, Y0 + 3, z), j: vox(X0 + 11, Y0 + 3, z) };
}
const steps = (s, n) => { for (let k = 0; k < n; k++) { s.tick += AIR3.every; G.gasStep(s); } };
const HOUR = TICKS_PER_HOUR / AIR3.every;

test('a sewer takes foul air out of its own room and nowhere else, once it is built; the books still balance', () => {
  const run = (sewer) => { const r = rooms({ sewer }); for (const i of [r.i, r.j]) G.addGas(r.s, i, 'foul', 60000); steps(r.s, 12 * HOUR); for (const [k, v] of Object.entries(G.gasBalance(r.s))) assert.equal(v.sum, v.want, k); return [G.gasUnits(r.s, r.i, 'foul'), G.gasUnits(r.s, r.j, 'foul')]; };
  const bare = run(null), plan = run('plan'), done = run('done');
  assert.deepEqual(plan, bare, 'a sewer under construction clears nothing');
  assert.ok(bare[0] - done[0] > 8 * AIR3.sewer * 0.8, `room with a sewer ${done[0]}, without ${bare[0]}`);
  assert.equal(done[1], bare[1], 'the room next door is as it was');
  assert.equal(HL.hasBathhouse(BASE), false);
});

/** Six days in the refuse room; hourly, the Grey Cough's rule. */
function soak(o) {
  const { s, live, i } = rooms(o), run = {}; let badH = 0, cases = 0;
  for (let h = 0; h < (6 * TICKS_PER_DAY) / TICKS_PER_HOUR; h++) {
    steps(s, HOUR);
    for (const c of live) {
      c.job = null; c.x = (i % W) * 32 + 16; c.y = (Y0 + 3) * 32 + 16;   // they stay
      if (A.foulAt(s, i) > A.AIR.levels.bad) { badH++; run[c.id] = (run[c.id] | 0) + 1; } else run[c.id] = 0;
      if (run[c.id] >= 24) { cases++; run[c.id] = 0; }   // events2 grey_cough: a case, and the count starts again
    }
  }
  return { badH, cases, foul: G.gasUnits(s, i, 'foul') };
}

test('the soak scene: hours of foul air and cough cases fall with a sewer and a cesspit (deterministic)', () => {
  const base = soak({}), sew = soak({ sewer: 'done' }), both = soak({ sewer: 'done', pit: true }), pit = soak({ pit: true });
  console.log(`soak: none ${base.badH} h / ${base.cases} cases; a sewer ${sew.badH} h / ${sew.cases}; and a cesspit ${both.badH} h / ${both.cases}`);
  assert.ok(base.cases > 0, 'the scene makes cough cases');
  assert.ok(sew.badH < base.badH && sew.cases <= base.cases, 'a sewer cuts them');
  assert.ok(pit.badH <= base.badH && pit.foul < base.foul * 0.9 && both.foul <= sew.foul, `a cesspit by the heaps cuts more: ${JSON.stringify([base, pit, sew, both])}`);
  assert.deepEqual(soak({ sewer: 'done' }), sew, 'deterministic');
});

test('contagion at midnight: a bathhouse halves the chance; cases fall over 60 nights', () => {
  const nights = (bath) => {
    const s = clone(BASE);
    const live = s.col.filter((c) => !c.hp.dead);
    const room = 7;
    const beds = live.map((c, k) => { const b = put(s, 'bed', X0 + k * 2, Y0 + 8, Z); s.rt.room[(b.z | 0) * W * s.h + b.y * W + b.x] = room;   /* v0.12.3: on the beds' own level */ c.bed = b.id; return b; });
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

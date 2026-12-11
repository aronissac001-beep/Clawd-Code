// City C2.4 (EMBERCROWN-CITY.md 3.3 #5; owner F, K): needs, mood and joy amortised at s.rules >= 2, and the wealth
// stride. The 30-day per-tick oracle is tools/tests/amortise.test.mjs.
//   node --test tools/tests/needs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { FIX } from '../../js/game/core/schema.js';
import { verifyCaches } from '../../js/game/core/rtcontract.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import * as P from '../../js/game/people/colonists.js';
import * as N from '../../js/game/people/needs.js';
import * as M from '../../js/game/people/mood.js';
import { JOY_STRIDE } from '../../js/game/people/joy.js';
import { toilHandler } from '../../js/game/work/jobs.js';
import { bal } from '../../js/game/people/defs.js';
import * as WL from '../../js/game/colony/wealth.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });

function hold(pop, rules = 1, seed = 5) {
  const s = foundColony({ seed: `BENCH-SIZES:128:${seed}`, name: 'Needs Hold', w: 128, d: 20 });
  if (rules > 1) s.rules = rules;
  const hb = centrePlaza(s);
  while (s.col.length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x + 2 + (s.col.length % 5), hb.y + 3); c.z = FORTRESS_ZS; }
  return s;
}
const run = (s, n) => { for (let t = 0; t < n; t++) tick(s); return s; };

test('rules 1: needs step every 20 ticks by id and keep no record; the rules 2 record is only written at rules 2', () => {
  const s = run(hold(12), TICKS_PER_HOUR);
  assert.equal(N.needsEvery(s), bal('needs').every || 20);
  assert.equal(s.colony.needs2, undefined, 'no rules 2 record at rules 1');
  const s2 = run(hold(12, 2), TICKS_PER_HOUR);
  const at = s2.colony.needs2 && s2.colony.needs2.at;
  assert.ok(at && Object.keys(at).length === s2.col.filter((c) => !c.hp.dead).length, 'one entry per living colonist');
  for (const c of s2.col) assert.ok(at[c.id][0] > s2.tick - N.needsEvery(s2) - 1, 'each colonist stepped within its span');
});

test('rules 2: a quarter of the steps; the dawn sync steps everyone', () => {
  const s = hold(40, 2);
  run(s, 10);
  const at = s.colony.needs2.at;
  const before = s.col.map((c) => at[c.id][0]);
  run(s, 1);
  const stepped = s.col.filter((c, k) => at[c.id][0] === s.tick && before[k] !== s.tick - 1).length;
  assert.ok(stepped <= Math.ceil(40 / N.needsEvery(s)) + 40 / 8, `few colonists step a tick (${stepped})`);
  while (s.tick % TICKS_PER_DAY !== N.DAWN_SYNC) tick(s);
  for (const c of s.col) if (!c.hp.dead) assert.equal(at[c.id][0], s.tick, `colonist ${c.id} current at dawn`);
});

test('rules 2: a save mid-span loads and continues to the same hash', () => {
  const a = run(hold(16, 2, 6), TICKS_PER_HOUR + 37);
  const b = loadBlobSync(saveBlobSync(a));
  if ((b.rules | 0) < 2) b.rules = 2;   // s.rules is saved from state v6 (C2.5); set here until then
  assert.deepEqual(b.colony.needs2, a.colony.needs2, 'the record travels in the save');
  run(a, TICKS_PER_HOUR); run(b, TICKS_PER_HOUR);
  assert.equal(stateHash(b), stateHash(a));
});

test('rules 2: mood steps one slot of the hold each sub-step (MOOD_SLOTS), each colonist every 60', () => {
  const s = hold(16, 2);
  const every = bal('needs').moodSmoothEvery || 60;
  assert.equal(M.MOOD_SLOTS, 60);   // C2.10: one slot a tick (was 4), for the p95 at 200 people
  const t0 = s.tick - (s.tick % every) + every;
  while (s.tick < t0 - 1) tick(s);
  // a long thought on everyone: it ages by `every` once per cycle, at the colonist's own phase
  for (const c of s.col) c.thoughts.push(['ate_meal', 100 * every, 1]);
  const left = () => s.col.map((c) => (c.thoughts.find((t) => t[0] === 'ate_meal') || [0, -1])[1]);
  run(s, every);
  for (const v of left()) assert.equal(v, 99 * every, 'aged exactly once in a cycle');
  // and in slots: right after the slot-0 tick only the id % MOOD_SLOTS == 0 colonists have aged again
  while (s.tick % every !== 0) tick(s);   // ends on the slot-0 tick (one slot a tick at MOOD_SLOTS 60)
  s.col.forEach((c, k) => assert.equal(left()[k], c.id % M.MOOD_SLOTS === 0 ? 98 * every : 99 * every, `colonist ${c.id}`));
});

test('rules 2: the joy toil adds the same exact sum, every JOY_STRIDE ticks', () => {
  const s = hold(2, 1), col = s.col[0], fn = toilHandler('joy');
  const toil = { t: 'joy', kind: 'hearth', n: TICKS_PER_HOUR + 3 };
  const go = (rules) => {
    s.rules = rules; col.need[N.NEED.joy] = 10 * FIX;
    const job = { type: 'joy', toils: [toil], i: 0, work: 0 }, seen = [];
    for (let t = 0; t < toil.n; t++) { fn(s, col, job, toil); seen.push(col.need[N.NEED.joy]); }
    return seen;
  };
  const r1 = go(1), r2 = go(2);
  assert.equal(r2[r2.length - 1], r1[r1.length - 1], 'same joy at the end');
  for (let t = JOY_STRIDE - 1; t < r1.length; t += JOY_STRIDE) assert.equal(r2[t], r1[t], `same joy at tick ${t}`);
});

test('rules 2: wealth on a stride: exact at every stride tick, held between, check (e) green', () => {
  const s = run(hold(10, 2), 5);
  const hb = centrePlaza(s);
  let checked = 0;
  for (let t = 0; t < 3 * WL.WEALTH_STRIDE; t++) {
    if (t === 7) { const i = s.items.findIndex((x) => x); if (i >= 0) s.items[i].n += 25; }
    tick(s);
    assert.deepEqual(verifyCaches(s, ['wealth']), [], `check (e) at tick ${s.tick}`);
    if (s.tick % WL.WEALTH_STRIDE === 0) { assert.deepEqual(s.rt.wealth, WL.computeWealth(s)); checked++; }
  }
  assert.ok(checked >= 2 && hb);
  // rules 1: exact every tick
  const r = run(hold(10, 1), 5);
  for (let t = 0; t < 20; t++) { tick(r); assert.deepEqual(r.rt.wealth, WL.computeWealth(r)); }
});

test('the per-tick key: equal keys give equal rates (light, warmth, sleep)', () => {
  const s = hold(4, 2), c = s.col[0], act = N.activeNeeds();
  const k = N.rateKey(s, c);
  const a = c.need.slice();
  N.needsStepCol(s, c, act, s.tick, s.tick + 80); const viaNow = c.need.slice();
  c.need = a; N.needsStepCol(s, c, act, s.tick, s.tick + 80, k);
  assert.deepEqual(c.need, viaNow, 'a step under the key now equals a step read from the colonist');
});

// City C3.2 (EMBERCROWN-CITY.md 5.1, 5.2, 5.4; owner M): circles.
//   node --test tools/tests/circles.test.mjs
// Oracle: a 7-person hold has 0 circles; ties are deterministic and at most 3 per colonist; power sums to 100; the
// daily step takes < 0.5 ms (desktop, warm median) at 200 people. Also: no record, no work (the legacy-hash rule).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import * as P from '../../js/game/people/colonists.js';
import { pairKey } from '../../js/game/people/social.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });
installCity();

const SK = (id) => SKILL_IDS.indexOf(id);
function hold(pop, seed = 1) {
  const s = foundColony({ seed: `CIRCLES:${seed}`, name: 'Circle Hold', w: 128, d: 20 });
  const hb = centrePlaza(s);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  return s;
}
/** Shape a hold of `pop` into a political one (deterministic by colonist id). */
function shape(s) {
  const L = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id);
  const ancs = ['human', 'human', 'human', 'deepforge', 'murrow', 'emberkin'];
  L.forEach((c, k) => {
    c.age = 30; c.anc = ancs[k % ancs.length];
    const g = ['smithing', 'mining', 'cooking', 'masonry', 'tailoring', 'lore'][k % 6];
    c.sk[SK(g)][0] = 6 + (k % 12);
    if (k % 9 === 0) { c.soldier = true; c.squad = 1; }
  });
  s.colony.offices = { thane: L[0].id, steward: L[1].id, marshal: L[9].id };
  for (const k of [2, 3, 4]) s.rel[pairKey(L[0].id, L[k].id)] = [20, 'kin'];
  L[2].name = 'Ada Holloway'; L[0].name = 'Bren Holloway';
  return s;
}
const dawn2 = (s, day) => { s.tick = day * TICKS_PER_DAY + C.DAY_HOUR * TICKS_PER_HOUR; };

test('a 7-person hold has 0 circles', () => {
  const s = hold(7);
  dawn2(s, 3);
  const r = C.circlesDay(s);
  assert.equal(r.circles.length, 0);
  assert.equal(r.ties.length, 0);
});

test('no record, no work: the system leaves a hold without polity untouched', () => {
  const s = hold(12, 2); dawn2(s, 3);
  const h = stateHash(s);
  C.circlesSystem(s);
  assert.equal(s.colony.polity, undefined);
  assert.equal(stateHash(s), h);
});

test('ties deterministic, <= 3 each, power sums to 100, families form', () => {
  const run = () => { const s = shape(hold(60, 4)); C.ensurePolity(s); for (let d = 1; d <= 3; d++) { dawn2(s, d); C.circlesSystem(s); } return s; };
  const a = run(), b = run();
  assert.equal(JSON.stringify(a.colony.polity), JSON.stringify(b.colony.polity), 'same state, same circles and ties');
  assert.equal(stateHash(a), stateHash(b));
  const r = a.colony.polity;
  for (const e of r.ties) { assert.ok((e.length - 1) / 2 <= 3, `colonist ${e[0]} has ${(e.length - 1) / 2} ties`); for (let k = 2; k < e.length; k += 2) assert.ok(e[k] >= 1 && e[k] <= 3); }
  for (let k = 1; k < r.ties.length; k++) assert.ok(r.ties[k - 1][0] < r.ties[k][0], 'ties sorted by colonist id');
  const fams = new Set(r.circles.map((c) => c.fam));
  for (const f of ['guild', 'kin', 'watch', 'commons', 'house']) assert.ok(fams.has(f), `family ${f} formed (${[...fams]})`);
  const sum = C.activeCircles(a).reduce((n, c) => n + c.pw, 0);
  assert.equal(sum, 100);
  assert.ok(C.circleName(a, C.circleById(a, 'house:Holloway')).includes('Holloway'));
  assert.ok(C.circleName(a, C.circleById(a, 'kin:murrow')).includes('Murrow'));
  // the mood link: aggrieved members get the thought
  C.addStanding(a, 'kin:murrow', -100); dawn2(a, 4); C.circlesSystem(a);
  const m = C.membersOf(a, 'kin:murrow');
  assert.ok(m.length >= 4);
  assert.ok(a.col.find((c) => c.id === m[0]).thoughts.some((t) => t[0] === 'circle_aggrieved'));
});

test('normalise: largest remainder, sums to the total, ties to the earlier index', () => {
  assert.deepEqual(C.normalise([1, 1, 1], 100), [34, 33, 33]);
  assert.deepEqual(C.normalise([0, 0], 100), [50, 50]);
  for (let t = 0; t < 200; t++) { const ws = Array.from({ length: 1 + (t % 9) }, (_, k) => (t * 7 + k * 13) % 23); assert.equal(C.normalise(ws, 100).reduce((a, b) => a + b, 0), 100); }
});

test('dormant, then dissolved after RULES.dissolveDays; standing drifts at the season turn; rivals pay', async () => {
  const { RULES } = await import('../../js/data/city/circles.js');
  const s = shape(hold(40, 5)); C.ensurePolity(s);
  dawn2(s, 1); C.circlesDay(s);
  assert.ok(C.circleById(s, 'commons') && C.circleById(s, 'house:Holloway'));
  // rivals: Commons against Houses (tithe), Houses against Houses, Guild against Commons (monopoly)
  const before = C.circleById(s, 'house:Holloway').st;
  const out = C.grantStanding(s, 'commons', 10);
  assert.equal(out[0][1], 10);
  assert.equal(C.circleById(s, 'house:Holloway').st, before - 8);
  assert.ok(C.rivalsOf(s, 'commons').some((r) => r.cid === 'house:Holloway'));
  // a Kin rivalry needs an ethic gap of 3 on one axis
  const { def } = await import('../../js/game/core/content.js');
  const eth = (a) => def('ancestry', a).ethic;
  for (const a of ['kin:murrow', 'kin:deepforge', 'kin:emberkin']) for (const b of ['kin:murrow', 'kin:deepforge', 'kin:emberkin']) {
    if (a === b || !C.circleById(s, a) || !C.circleById(s, b)) continue;
    const rival = C.rivalsOf(s, a).some((r) => r.cid === b && r.rule === 'kin_ethic');
    assert.equal(rival, C.ethicGap(eth(a.slice(4)), eth(b.slice(4))) >= 3, `${a} vs ${b}`);
  }
  // season turn drift
  C.addStanding(s, 'commons', 40); const st0 = C.circleById(s, 'commons').st;
  dawn2(s, DAYS_PER_SEASON); C.circlesDay(s);
  assert.equal(C.circleById(s, 'commons').st, st0 - Math.max(1, Math.trunc((st0 * RULES.driftPct) / 100)));
  // the hold falls below 30 adults: the Commons go dormant (no power), then dissolve
  const L = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id);
  for (const c of L.slice(20)) c.hp.dead = true;
  const d0 = DAYS_PER_SEASON + 1; dawn2(s, d0); C.circlesDay(s);
  const com = C.circleById(s, 'commons');
  assert.ok(com && com.low === d0 && com.pw === 0);
  assert.equal(C.activeCircles(s).reduce((n, c) => n + c.pw, 0), 100);
  dawn2(s, d0 + RULES.dissolveDays); C.circlesDay(s);
  assert.equal(C.circleById(s, 'commons'), null);
});

test('daily step < 0.5 ms (warm median) at 200 people', () => {
  const s = shape(hold(200, 6)); C.ensurePolity(s);
  const t = [];
  // warm: 600 days of the step first (the JIT), then 100 measured days (the season's turn days are not daily steps)
  for (let d = 1; d <= 711; d++) { if (d % DAYS_PER_SEASON === 0) continue; dawn2(s, d); const t0 = performance.now(); C.circlesDay(s); if (d > 600) t.push(performance.now() - t0); }
  t.sort((a, b) => a - b);
  const med = t[t.length >> 1];
  console.log(`circles daily step at 200: median ${med.toFixed(3)} ms, max ${t[t.length - 1].toFixed(3)} ms, circles ${s.colony.polity.circles.length}`);
  assert.ok(med < 0.5, `median ${med} ms`);
});

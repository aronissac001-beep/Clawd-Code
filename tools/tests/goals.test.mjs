// v0.9 GOL: hold-wide goals (GOALS2). Owner GOL.
//   node --test tools/tests/goals.test.mjs
// Oracle: with the flag off a hold plays and hashes exactly as with no goals system at all, no record is made and the
// gol2 command refuses; progress is read from the hold's own records; a goal is reached once only, with one Chronicle
// line, the hold-wide thought and renown in its domain; pins are capped and the first pinned goal feeds the chip; a
// season with no one hungry counts as well fed; a save mid-way continues identically.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step, tick } from '../../js/game/core/sim.js';
import { installContent } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { tickSystems } from '../../js/game/core/bus.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, DAYS_PER_YEAR } from '../../js/game/core/time.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { bump } from '../../js/game/colony/ledger.js';
import { ensureFamily } from '../../js/game/people/family.js';
import { addThought, hasThought } from '../../js/game/people/mood.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { GOALS, GOALS2 } from '../../js/data/goals.js';
import { DATA as RENOWN } from '../../js/data/renown.js';
import * as G from '../../js/game/colony/goals.js';

const REG = buildRegistry(ENTRIES);
function colony(seed = 'GOL-1') {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  G.installGoals2();
  return foundColony({ seed, name: 'Goal Hold' });
}
const ix = (id) => GOALS.findIndex((g) => g.id === id);
const row = (id) => GOALS[ix(id)];
const nextHour = (s) => { s.tick += TICKS_PER_HOUR - (s.tick % TICKS_PER_HOUR); };
/** Run the hourly check with the round robin pointed at goal `id`. */
function checkNow(s, id) {
  G.goalsSystem(s);   // makes the record (on the hour) if needed
  nextHour(s);
  s.colony.goals2.at = ix(id);
  return G.goalsSystem(s);
}
const chronOf = (s, id) => (s.chron || []).filter((e) => e[2] === 'gol2_chron_reached' && e[3] && e[3].id === id);

test('GOL data: about thirty goals over three tiers, measures known, renown domains real, pin cap 3', () => {
  assert.ok(GOALS.length >= 28 && GOALS.length <= 40, `${GOALS.length} goals`);
  const doms = RENOWN.renown.map((d) => d.id);
  for (const g of GOALS) {
    assert.ok(G.MEASURES[g.m], `${g.id}: measure ${g.m}`);
    assert.ok(doms.includes(g.dom), `${g.id}: domain ${g.dom}`);
    assert.ok([1, 2, 3].includes(g.tier) && g.n > 0 && g.rn > 0 && g.name && g.text);
  }
  assert.equal(new Set(GOALS.map((g) => g.id)).size, GOALS.length);
  for (const t of [1, 2, 3]) assert.ok(GOALS.filter((g) => g.tier === t).length >= 6, `tier ${t}`);
  assert.equal(GOALS2.pinCap, 3);
});

test('GOL flag off: no record, the command refuses, and the hold hashes exactly as with no goals system', () => {
  const run = (bound) => {
    G.setGoals2(false);
    const s = colony('GOL-off');
    if (!bound) { const list = tickSystems(); const k = list.findIndex((x) => x.slot === 'colony' && x.name === 'goals2'); assert.ok(k >= 0); list.splice(k, 1); }
    step(s, TICKS_PER_HOUR * 30);
    assert.equal(G.goalsRec(s), null, 'no record');
    const r = applyCommand(s, { t: 'gol2', op: 'pin', id: 'first_child' });
    assert.equal(r.ok, false, 'refused while off');
    assert.equal(G.pinnedChip(s), null);
    step(s, TICKS_PER_HOUR * 10);
    return stateHash(s);
  };
  const a = run(true), b = run(false);
  G.setGoals2(null);
  assert.equal(a, b);
});

test('GOL progress is read from the hold\'s records', () => {
  G.setGoals2(true);
  const s = colony('GOL-prog');
  const live = s.col.filter((c) => !c.hp.dead).length;
  assert.equal(G.measure(s, row('twenty_souls')), live);
  assert.equal(G.measure(s, row('first_child')), 0);
  bump(s, 'born', 2);
  assert.equal(G.measure(s, row('first_child')), 0, 'a goat born in the pens is no child of the hold');
  bump(s, 'masterworks', 1); bump(s, 'raidsRepelled', 3); bump(s, 'artifacts', 2);
  assert.equal(G.measure(s, row('first_masterwork')), 1);
  assert.equal(G.measure(s, row('ten_raids')), 3);
  assert.equal(G.measure(s, row('artifact_hall')), 2);
  s.colony.tier = 4;
  assert.equal(G.measure(s, row('crownhold')), 4);
  // three generations: founders' child, then that child's child
  const [a, b] = s.col;
  const fam = ensureFamily(s);
  assert.equal(G.measure(s, row('three_generations')), 1);
  fam.kids.push([900, s.tick, a.id, b.id, 2]);
  assert.equal(G.measure(s, row('three_generations')), 2);
  assert.equal(G.measure(s, row('first_child')), 1);
  fam.kids.push([901, s.tick, 900, -1, 0]);
  assert.equal(G.measure(s, row('three_generations')), 3);
  // years from the day count
  assert.equal(G.measure(s, row('five_years')), 0);
  s.tick += DAYS_PER_YEAR * 2 * TICKS_PER_DAY;
  assert.equal(G.measure(s, row('five_years')), 2);
  // skills: a Master and a Grandmaster crafter
  const si = 2;   // woodcraft (js/game/core/schema.js SKILL_IDS)
  a.sk[si][0] = GOALS2.grandLvl; b.sk[si][0] = GOALS2.masterLvl;
  assert.equal(G.measure(s, row('first_master')), 2);
  assert.equal(G.measure(s, row('master_craftsfolk')), 1);
  // engravings
  s.colony.engr = { v: 1, list: [[1, 3, 'x', 0, a.id, 'wall'], [2, 3, 'y', 0, a.id, 'wall']], sm: [] };
  assert.equal(G.measure(s, row('engraved_halls')), 2);
  // the view reads the same counts and never makes a record on a read
  const v = G.goalsView(s, true).find((r) => r.id === 'artifact_hall');
  assert.deepEqual([v.have, v.n, v.day, v.pinned], [2, 5, -1, false]);
  G.setGoals2(null);
});

test('GOL a great hall: a Fine dining room counts its seats (benches seat two)', () => {
  G.setGoals2(true);
  const s = colony('GOL-hall');
  const hb = centrePlaza(s), size = 11;
  const [x0, y0] = findSite(s, hb.x + 8, hb.y + 8, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) completeBuilding(s, addBuilding(s, 'wall', x, y, 0, 'granite'));
  }
  const put = (d, x, y, q = 5) => { const o = addBuilding(s, d, x0 + x, y0 + y, 0, 'granite'); o.q = q; completeBuilding(s, o); };
  put('statue', 1, 1); put('statue', 9, 1); put('statue', 1, 9); put('statue', 9, 9);
  for (let y = 3; y <= 7; y += 2) { put('table', 4, y); put('bench', 2, y); put('bench', 6, y); put('chair', 5, y); }
  for (let k = 0; k < 3; k++) tick(s);
  const seats = G.measure(s, row('great_hall'));
  // three rows of two benches and a chair: 2 + 2 + 1 seats a row in a Fine dining hall
  assert.equal(seats, 15);
  G.setGoals2(null);
});

test('GOL reached once: Chronicle line, the hold-wide thought and renown; the list keeps the day', () => {
  G.setGoals2(true);
  const s = colony('GOL-reach');
  bump(s, 'masterworks', 1);
  const got = checkNow(s, 'first_masterwork');
  assert.deepEqual(got, ['first_masterwork']);
  const r = G.goalsRec(s);
  assert.equal(G.reachedDay(s, 'first_masterwork'), Math.floor(s.tick / TICKS_PER_DAY));
  assert.equal(chronOf(s, 'first_masterwork').length, 1);
  for (const c of s.col) if (!c.hp.dead) assert.ok(hasThought(c, 'gol2_reached'), `${c.name} took heart`);
  const k = RENOWN.renown.findIndex((d) => d.id === row('first_masterwork').dom);
  assert.ok(s.colony.renown && s.colony.renown.acc[k] >= row('first_masterwork').rn, 'renown in smithing');
  // a whole round more: never again
  for (let h = 0; h < GOALS.length + 2; h++) { nextHour(s); G.goalsSystem(s); }
  assert.equal(chronOf(s, 'first_masterwork').length, 1);
  assert.equal(r.done.filter((e) => e[0] === 'first_masterwork').length, 1);
  assert.equal(G.goalsView(s).find((x) => x.id === 'first_masterwork').day, G.reachedDay(s, 'first_masterwork'));
  // the round robin skips reached goals and walks the list in order
  const at = r.at; nextHour(s); G.goalsSystem(s);
  assert.notEqual(r.at, at);
  G.setGoals2(null);
});

test('GOL pins: capped, the first pinned goal feeds the chip, a reached goal unpins itself', () => {
  G.setGoals2(true);
  const s = colony('GOL-pin');
  assert.equal(applyCommand(s, { t: 'gol2', op: 'pin', id: 'nonsense' }).ok, false);
  for (const id of ['first_child', 'twenty_souls', 'gem_vault']) assert.equal(applyCommand(s, { t: 'gol2', op: 'pin', id }).ok, true, id);
  const r4 = applyCommand(s, { t: 'gol2', op: 'pin', id: 'ten_years' });
  assert.equal(r4.ok, false, 'a fourth pin is refused');
  const chip = G.pinnedChip(s);
  assert.deepEqual([chip.id, chip.have, chip.n], ['first_child', 0, 1]);
  assert.equal(G.pinnedChip(s).id, 'first_child');
  ensureFamily(s).kids.push([900, s.tick, s.col[0].id, s.col[1].id, 0]);
  nextHour(s); const got = G.goalsSystem(s);
  assert.ok(got.includes('first_child'), 'pinned goals are checked every hour');
  assert.equal(G.isPinned(s, 'first_child'), false, 'unpinned once reached');
  assert.equal(G.pinnedChip(s).id, 'twenty_souls');
  assert.equal(G.pinnedChip(s).have, s.col.filter((c) => !c.hp.dead).length);
  assert.equal(applyCommand(s, { t: 'gol2', op: 'pin', id: 'first_child' }).ok, false, 'a reached goal cannot be pinned');
  assert.equal(applyCommand(s, { t: 'gol2', op: 'unpin', id: 'twenty_souls' }).ok, true);
  assert.equal(G.pinnedChip(s).id, 'gem_vault');
  G.setGoals2(null);
});

test('GOL well fed: a season watched from its first day with no one hungry counts; a hungry one does not', () => {
  G.setGoals2(true);
  const s = colony('GOL-fed');
  const season = DAYS_PER_SEASON * TICKS_PER_DAY;
  G.goalsSystem(s);
  nextHour(s); G.goalsSystem(s);
  const r = G.goalsRec(s);
  assert.equal(r.wf[2], 1, 'founded on a season\'s first day: watched from the start');
  s.tick = season; G.goalsSystem(s);
  assert.equal(r.wfn, 1, 'the first season was well fed');
  const c = s.col.find((x) => !x.hp.dead);
  addThought(s, c, 'hungry');
  s.tick = season + TICKS_PER_HOUR; G.goalsSystem(s);
  assert.equal(r.wf[1], 1, 'hunger seen');
  s.tick = 2 * season; G.goalsSystem(s);
  assert.equal(r.wfn, 1, 'a hungry season does not count');
  G.setGoals2(null);
});

test('GOL save and reload mid-way continues identically', () => {
  G.setGoals2(true);
  const s = colony('GOL-save');
  step(s, TICKS_PER_HOUR * 20);
  assert.equal(applyCommand(s, { t: 'gol2', op: 'pin', id: 'into_stone' }).ok, true);
  ensureFamily(s).kids.push([900, s.tick, s.col[0].id, s.col[1].id, 0]);
  step(s, TICKS_PER_HOUR * 6);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(s2.colony.goals2, s.colony.goals2);
  assert.equal(stateHash(s2), stateHash(s));
  step(s, TICKS_PER_HOUR * 40); step(s2, TICKS_PER_HOUR * 40);
  assert.equal(stateHash(s2), stateHash(s), 'continues identically');
  assert.deepEqual(s2.colony.goals2, s.colony.goals2);
  assert.ok(G.reachedDay(s, 'first_child') >= 0, 'reached in the round robin');
  G.setGoals2(null);
});

test('GOL an old save (no record) loads and starts the record lazily on the hour', () => {
  G.setGoals2(false);
  const s = colony('GOL-old');
  step(s, TICKS_PER_HOUR * 3);
  const blob = saveBlobSync(s);
  G.setGoals2(true);
  const s2 = loadBlobSync(blob);
  assert.equal(G.goalsRec(s2), null);
  step(s2, TICKS_PER_HOUR * 2);
  assert.ok(G.goalsRec(s2), 'made on the hour');
  assert.equal(G.goalsRec(s2).p.length, GOALS.length);
  G.setGoals2(null);
});

// City C3.4 (EMBERCROWN-CITY.md 5.7, H17; owner M): the law book and government.
//   node --test tools/tests/laws.test.mjs
// Oracle: the old `justice` switch maps to Order; every effect applies at the next dawn and only then; cooldown
// holds. Also: no polity record, no work (the legacy-hash rule); the Order offset reaches justice.js sentences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, dayOf } from '../../js/game/core/time.js';
import * as P from '../../js/game/people/colonists.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import * as L from '../../js/game/city/laws.js';
import * as J from '../../js/game/colony/justice.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });
installCity();
L.installLaws();

const SK = (id) => SKILL_IDS.indexOf(id);
function hold(pop, seed = 1) {
  const s = foundColony({ seed: `LAWS:${seed}`, name: 'Law Hold', w: 128, d: 20 });
  const hb = centrePlaza(s);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  const live = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id);
  live.forEach((c, k) => {
    c.age = 30; c.anc = ['human', 'human', 'human', 'deepforge', 'murrow', 'emberkin'][k % 6];
    c.sk[SK(['smithing', 'mining', 'cooking', 'masonry', 'tailoring', 'lore'][k % 6])][0] = 6 + (k % 12);
    if (k % 9 === 0) { c.soldier = true; c.squad = 1; }
  });
  return s;
}
const at = (s, day, hour) => { s.tick = day * TICKS_PER_DAY + hour * TICKS_PER_HOUR; };
/** A hold with circles formed and a book (day 1). */
function political(pop = 48, seed = 1, lawsOff = false) {
  const s = hold(pop, seed);
  if (lawsOff) s.colony.laws = false;
  C.ensurePolity(s);
  for (let d = 1; d <= 2; d++) { at(s, d, C.DAY_HOUR); C.circlesSystem(s); }
  at(s, 3, L.DAWN_HOUR); L.lawsSystem(s);
  return s;
}

test('no polity record, no work: the system, the switch and sentences are as before', () => {
  const s = hold(12, 2); at(s, 3, L.DAWN_HOUR);
  const h = stateHash(s);
  L.lawsSystem(s);
  assert.equal(s.colony.polity, undefined);
  assert.equal(stateHash(s), h);
  assert.equal(L.bookOf(s), null);
  assert.equal(J.sentenceOffset(s), 0);
  for (let sev = 1; sev <= 4; sev++) for (let r = 0; r <= 4; r++) assert.deepEqual(J.sentence(sev, r), J.sentence(sev, r, 0));
  // the old switch, with no book: the old rules (off now, then the season wait)
  assert.deepEqual(J.setLaws(s, false), { ok: true });
  assert.equal(s.colony.laws, false);
  assert.equal(J.setLaws(s, true).ok, false, 'once a season');
});

test('the old justice switch maps to Order; the default Rule is Band without a liege', () => {
  const on = political(48, 3), off = political(48, 3, true);
  assert.equal(L.lawOf(on, 'justice'), 'standard');
  assert.equal(L.lawOf(off, 'justice'), 'none');
  assert.equal(L.lawOf(on, 'rule'), 'band');
  assert.equal(L.govOf(on).head, 'founder');
  assert.ok(L.lawEffect(off, 'crimePct') > 0, 'No laws: the crime effect is in force');
  // with a book the switch is a proposal of the Order law, in force at the next dawn
  at(on, 5, 14);
  const r = J.setLaws(on, false);
  assert.equal(r.ok, true);
  assert.equal(r.at, 6 * TICKS_PER_DAY + L.DAWN_HOUR * TICKS_PER_HOUR);
  assert.equal(on.colony.laws !== false, true, 'still on before the dawn');
  at(on, 6, L.DAWN_HOUR); L.lawsSystem(on);
  assert.equal(on.colony.laws, false);
  assert.equal(L.lawOf(on, 'justice'), 'none');
});

test('every effect applies at the next dawn and only then', () => {
  const s = political(48, 4);
  const seen = [];
  const fx0 = JSON.stringify(L.bookOf(s).fx);
  at(s, 4, 10);
  assert.equal(L.proposeLaw(s, 'hours', 'long').ok, true);
  assert.equal(L.proposeLaw(s, 'justice', 'harsh').ok, true);
  assert.equal(L.proposeLaw(s, 'hours', 'rest').ok, false, 'one change per law waits');
  let last = fx0;
  for (let t = s.tick; t < 8 * TICKS_PER_DAY; t += TICKS_PER_HOUR) {
    s.tick = t; L.lawsSystem(s);
    const fx = JSON.stringify(L.bookOf(s).fx);
    if (fx !== last) { seen.push(t); last = fx; }
    // reading between hours never moves an effect
    s.tick = t + 7; L.lawsSystem(s); assert.equal(JSON.stringify(L.bookOf(s).fx), last);
  }
  assert.deepEqual(seen, [5 * TICKS_PER_DAY + L.DAWN_HOUR * TICKS_PER_HOUR], 'one change, at the dawn of day 5');
  assert.equal(L.lawEffect(s, 'workPct'), 10);
  assert.equal(L.lawEffect(s, 'moodAdd'), -3);
  assert.equal(L.sentenceOffset(s), 1);
  assert.equal(J.sentenceOffset(s), 1, 'justice.js reads the Order offset');
  assert.deepEqual(J.sentence(1, 0, J.sentenceOffset(s)), J.sentence(2, 0));
  assert.equal(L.bookOf(s).since.hours, 5);
});

test('cooldown holds; a Rule change needs the Moot, a seizure or independence; a failed vote bars the law', () => {
  const s = political(48, 5);
  at(s, 4, 9); assert.equal(L.proposeLaw(s, 'curfew', 'on').ok, true);
  at(s, 5, L.DAWN_HOUR); L.lawsSystem(s);
  assert.equal(L.lawOf(s, 'curfew'), 'on');
  const cd = L.lawRow('curfew').cooldownDays;
  for (let d = 5; d < 5 + cd; d++) {
    at(s, d, 12);
    const r = L.proposeLaw(s, 'curfew', 'off');
    assert.equal(r.ok, false, `day ${d}: still cooling`);
    assert.equal(L.cooldownLeft(s, 'curfew'), 5 + cd - d);
  }
  at(s, 5 + cd, 12); assert.equal(L.proposeLaw(s, 'curfew', 'off').ok, true, 'free after cooldownDays');
  // Rule: no Moot, refused
  assert.equal(L.proposeLaw(s, 'rule', 'moot').ok, false);
  // a seizure forces it (no vote, no cooldown), at the next dawn
  assert.equal(L.enactLaw(s, 'rule', 'marshal', 'seizure').ok, true);
  assert.equal(L.lawOf(s, 'rule'), 'band');
  at(s, 6 + cd, L.DAWN_HOUR); L.lawsSystem(s);
  assert.equal(L.govOf(s).head, 'marshal');
  // with a Moot (C3.5's hook): a Moot government sends ordinary laws to a vote
  const votes = [];
  L.setVoteHook((st, p) => { votes.push(p); return { pass: p.opt !== 'tenth', yes: 8, no: 4 }; });
  try {
    at(s, 7 + cd, 12);
    assert.equal(L.voteNeed(s, 'tithe'), null, 'Marshal\'s Rule: the Moot is silent');
    L.enactLaw(s, 'rule', 'moot', 'independence');
    at(s, 8 + cd, L.DAWN_HOUR); L.lawsSystem(s);
    assert.equal(L.voteNeed(s, 'tithe'), 'majority');
    assert.equal(L.voteNeed(s, 'rule'), 'twothirds');
    at(s, 8 + cd, 12);
    const f = L.proposeLaw(s, 'tithe', 'tenth');
    assert.equal(f.ok, false); assert.equal(f.vote.pass, false);
    assert.equal(L.proposeLaw(s, 'tithe', 'fifth').ok, false, 'barred for a season after a failed vote');
    at(s, 8 + cd + 10, 12);
    assert.equal(L.proposeLaw(s, 'tithe', 'fifth').ok, true);
    assert.deepEqual(votes.map((v) => [v.law, v.opt, v.need]), [['tithe', 'tenth', 'majority'], ['tithe', 'fifth', 'majority']]);
  } finally { L.setVoteHook(null); }
});

test('standing moves at the dawn a law takes force, by stance; deterministic', () => {
  const run = () => {
    const s = political(48, 6);
    at(s, 4, 9); L.proposeLaw(s, 'tithe', 'fifth');
    const before = Object.fromEntries(C.circlesOf(s).map((c) => [c.id, c.st]));
    at(s, 4, 20); L.lawsSystem(s);
    for (const c of C.circlesOf(s)) assert.equal(c.st, before[c.id], 'nothing before the dawn');
    at(s, 5, L.DAWN_HOUR); L.lawsSystem(s);
    return { s, before };
  };
  const { s, before } = run();
  const commons = C.circlesOf(s).find((c) => c.fam === 'commons');
  assert.ok(commons, 'a Commons circle formed');
  assert.ok(commons.st < before[commons.id], 'the Commons oppose a fifth');
  const house = C.circlesOf(s).find((c) => c.fam === 'house');
  if (house) assert.ok(house.st > before[house.id], 'Houses back it');
  assert.equal(JSON.stringify(run().s.colony.polity), JSON.stringify(s.colony.polity));
  assert.equal(dayOf(s.tick), 5);
});

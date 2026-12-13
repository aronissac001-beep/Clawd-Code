// v0.9.3 MIG: migrants that never arrived. A seed-7 untended Quick start kept its 3 founders while 'migrants' entries sat in
// s.st.queue: every planned wave reached the hold, but events2's tier-up logic took it, rolled 2-4 people and sent a choice
// letter whose default (taken after 24 hours) was Refuse, so an untended hold turned every wave away. Also a hold with no
// beds was halved twice (inCrisis and the housing bands), so a fixed wave of 3 came as 1.
// Oracle: a planner wave brings its n people and joins when the letter expires unanswered; a legacy group keeps its
// Refuse default; inCrisis counts every bed kind and leaves beds to the bands in a reach hold; migrantOutlook says why
// no one comes. Run: node --test tools/tests/migrants093.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { liegeOf } from '../../js/game/threat/causes.js';
import { caravanSources } from '../../js/game/colony/caravans.js';
import { scheduleIncident, storytellerSystem } from '../../js/game/threat/storyteller.js';
import { logicOf } from '../../js/game/threat/incidents.js';
import { headCount } from '../../js/game/people/family.js';
import { t } from '../../js/ui/strings.js';
import * as A from '../../js/game/threat/arrivals.js';

const worlds = new Map();
const worldOf = (seed) => worlds.get(seed) || worlds.set(seed, buildRealm({ seed }, { history: true })).get(seed);
const embarkables = (R) => { const a = []; for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) a.push(i); return a; };
function hold(R, i) {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: `MIG093:${R.seed}:${i}`, name: 'Test Hold' });
  s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R;
  s.colony.tier = 4;
  s.st.v = 2;
  return s;
}
function friendlyHold() {
  for (let w = 1; w <= 8; w++) {
    const R = worldOf(w), all = embarkables(R);
    for (let k = 0; k < 8; k++) {
      const s = hold(R, all[Math.floor(((k + 0.5) * all.length) / 8)]);
      if (liegeOf(s, R) !== null && caravanSources(s, R).length) return { s, R };
    }
  }
  throw new Error('no friendly hold in 8 worlds');
}
const living = (s) => s.col.filter((c) => c && !c.hp.dead && !c.gone).length;
/** Run the story hour by hour to `until` (the planner, the queue, letter expiry). */
function runTo(s, until) { while (s.tick < until) { s.tick = (Math.floor(s.tick / TICKS_PER_HOUR) + 1) * TICKS_PER_HOUR; storytellerSystem(s); } }

test('MIG waveTerms: a planner wave has terms (Accept by default); a legacy group has none', () => {
  assert.deepEqual(A.waveTerms({ src: ['0', 1, 2, 3], n: 4, wave: 1 }), { n: 4, deflt: 0, wave: 1 });
  assert.equal(A.waveTerms({ n: 3 }), null, 'no src: the old storyteller group');
  assert.equal(A.waveTerms({ src: ['0', 1, 2, 3] }), null, 'no n');
  assert.equal(A.waveTerms({ src: ['0', 1, 2, 3], n: 0 }), null, 'empty wave');
  assert.equal(A.waveTerms(null), null);
});

test('MIG an untended hold takes its first wave: n people join when the letter expires', () => {
  const { s } = friendlyHold();
  assert.ok(logicOf('migrants') && logicOf('migrants').wave, 'installThreat wrapped the migrants logic');
  const before = living(s);
  runTo(s, s.tick + TICKS_PER_HOUR);   // the first story hour plans season 0
  const e = s.st.queue.find((x) => x.inc === 'migrants');
  assert.ok(e && A.waveTerms(e), 'wave 1 planned');
  const days = (e.arriveTick - s.tick) / TICKS_PER_DAY;
  assert.ok(days <= 2 * DAYS_PER_SEASON, `wave 1 arrives within two seasons (${days.toFixed(1)} days)`);
  runTo(s, e.arriveTick);
  assert.ok(!s.st.queue.includes(e), 'the entry left the queue on arrival');
  const l = (s.st.letters || []).find((x) => x.inc === 'migrants' && x.data && (x.data.k === 'join' || x.data.k === 'joinw'));
  assert.ok(l, 'the join letter was sent');
  assert.equal(l.deflt, 0, 'its default is Accept');
  assert.equal(l.data.people.length, e.n, 'the wave brings its n people');
  runTo(s, l.until + TICKS_PER_HOUR);   // nobody answers
  assert.ok(!(s.st.letters || []).includes(l), 'the letter expired');
  assert.equal(living(s), before + e.n, `the ${e.n} newcomers joined (${before} -> ${living(s)})`);
});

test('MIG refusing a wave still turns it away; a legacy (tier-up) group keeps its Refuse default', () => {
  const { s } = friendlyHold();
  const before = living(s);
  runTo(s, s.tick + TICKS_PER_HOUR);
  const e = s.st.queue.find((x) => x.inc === 'migrants');
  runTo(s, e.arriveTick);
  const l = s.st.letters.find((x) => x.inc === 'migrants');
  l.deflt = 1;   // the player chose Refuse (the letter command answers through the same handler)
  runTo(s, l.until + TICKS_PER_HOUR);
  assert.equal(living(s), before, 'refused: no one joined');
  // a legacy entry (no src): the old 2-4 roll and Refuse by default
  const g = scheduleIncident(s, 'migrants', s.tick + TICKS_PER_HOUR, s.tick + TICKS_PER_HOUR);
  delete g.src;
  runTo(s, g.arriveTick);
  const lg = s.st.letters.find((x) => x.inc === 'migrants');
  assert.ok(lg && lg.deflt === 1 && lg.data.people.length >= 2 && lg.data.people.length <= 4, 'legacy group: 2-4, default Refuse');
});

test('MIG the same hold runs the same way twice (determinism)', () => {
  const run = () => { const { s } = friendlyHold(); runTo(s, 3 * DAYS_PER_SEASON * TICKS_PER_DAY); return [living(s), s.st.waves, s.col.map((c) => c.name).join('|')]; };
  assert.deepEqual(run(), run());
});

test('MIG inCrisis: every bed kind counts; a reach hold leaves beds to the housing bands', () => {
  const { s } = friendlyHold();
  s.colony.reach = null;
  s.bld = s.bld.filter((b) => !b || !A.BED_DEFS.includes(String(b.def).split(':')[0]));
  assert.equal(A.inCrisis(s), true, 'no beds: crisis');
  let id = 90000;
  for (let k = 0; k < living(s); k++) s.bld.push({ id: id++, def: 'bedroll', st: 'done', x: 1, y: 1, z: 0 });
  assert.equal(A.inCrisis(s), false, 'a bedroll each: no crisis');
  s.bld = s.bld.filter((b) => !b || b.def !== 'bedroll');
  s.colony.reach = { v: 1 };
  assert.equal(A.inCrisis(s), false, 'reach hold: beds left to bedBand');
});

test('MIG migrantOutlook: says why no one comes, in plain words', () => {
  const { s } = friendlyHold();
  assert.equal(A.migrantOutlook(s).key, 'founders', 'season 0: the founders\' settlers are due');
  runTo(s, s.tick + TICKS_PER_HOUR);
  const o = A.migrantOutlook(s);
  assert.ok(o.key === 'expected' || o.key === 'onRoad', `a wave planned: ${o.key}`);
  // after the fixed waves, with no word abroad
  s.st.queue = s.st.queue.filter((x) => x.inc !== 'migrants');
  s.st.waves = 2; s.tick = 4 * DAYS_PER_SEASON * TICKS_PER_DAY; delete s.st.know;
  assert.equal(A.migrantOutlook(s).key, 'unknown');
  s.st.know = { [String(liegeOf(s, s.rt.realm))]: [100, 0, 3, 2, 0] };
  const w = A.migrantOutlook(s);
  assert.equal(w.key, 'word');
  assert.ok(w.vars.need > 0 && w.vars.fame > 0 && w.vars.wealth === 100 && w.vars.fameNow === 2, JSON.stringify(w.vars));
  s.st.know = { [String(liegeOf(s, s.rt.realm))]: [999999, 0, 3, 2, 0] };
  assert.equal(A.migrantOutlook(s).key, 'season');
  s.colony.popCap = 1;
  const cap = A.popCapOf(s);
  if (headCount(s) >= cap) assert.equal(A.migrantOutlook(s).key, 'full');
  // every key has a plain line (>= 1 sentence, no raw key)
  for (const k of ['onRoad', 'expected', 'founders', 'full', 'noFriends', 'unknown', 'word', 'season', 'crisis']) {
    const line = t('mig.outlook.' + k, { n: 3, cap: 30, days: 12, need: 4000, fame: 20, wealth: 100, fameNow: 2 });
    assert.ok(line && !line.startsWith('mig.') && !/\{\w+\}/.test(line), `${k}: ${line}`);
  }
  s.st.v = 1;
  assert.equal(A.migrantOutlook(s), null, 'old rules: no line');
});

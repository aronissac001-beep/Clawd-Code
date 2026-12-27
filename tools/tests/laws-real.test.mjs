// v0.11.3: every effect the law book promises is real. Each law is enacted at a dawn and its effect is read in the number it
// changes; the laws a hold is founded with change nothing but what their own row says.
//   node --test tools/tests/laws-real.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { SKILL_IDS, SCHED, FIX } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as P from '../../js/game/people/colonists.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import * as L from '../../js/game/city/laws.js';
import { LAW_DATA } from '../../js/data/laws.js';
import { LAW_EFFECTS } from '../../js/data/schema.js';
import { workSpeed } from '../../js/game/people/skills.js';
import { moodTarget, refreshConditions } from '../../js/game/people/mood.js';
import { stepUp } from '../../js/game/people/effects.js';
import { buyPrice, sellPrice, holdPricePct } from '../../js/game/colony/trade.js';
import { waveArrive } from '../../js/game/threat/arrivals.js';
import { callOf } from '../../js/game/threat/events2.js';
import { needsOf } from '../../js/game/colony/pacts.js';
import { sleepHour } from '../../js/game/people/needjobs.js';
import { inGuild, lawScale } from '../../js/game/city/citymod.js';
import { goodwill } from '../../js/game/colony/factions.js';
import { orderCalm } from '../../js/game/city/unrest.js';
import { leviesOf } from '../../js/game/colony/trade.js';
import * as K from '../../js/game/people/childhood.js';
import { effectWords } from '../../js/ui/councilui.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });
installCity();
L.installLaws();
const SK = (id) => SKILL_IDS.indexOf(id);
const at = (s, day, hour) => { s.tick = day * TICKS_PER_DAY + hour * TICKS_PER_HOUR; };
function political(pop = 36) {
  const s = foundColony({ seed: 'LAWS:real', name: 'Law Hold', w: 128, d: 20 }), hb = centrePlaza(s);
  while (s.col.length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  s.col.forEach((c, k) => { c.age = 30; c.anc = ['human', 'human', 'deepforge'][k % 3]; c.sk[SK(['smithing', 'mining', 'cooking'][k % 3])][0] = 6 + (k % 12); });
  C.ensurePolity(s);
  for (let d = 1; d <= 2; d++) { at(s, d, C.DAY_HOUR); C.circlesSystem(s); }
  at(s, 3, L.DAWN_HOUR); L.lawsSystem(s);
  return s;
}
/** Enact a law and let its dawn come. */
function enact(s, law, opt) {
  assert.equal(L.enactLaw(s, law, opt).ok, true);
  s.tick = L.nextDawn(s.tick); L.lawsSystem(s);
  assert.equal(L.lawOf(s, law), opt);
}
const moodOf = (s, c) => { refreshConditions(s, c); return moodTarget(s, c); };

test('the Labour and Order laws: work speed, mood (one thought that says so), sleep', () => {
  const s = political(), c = s.col[0], toil = { sk: 'mining' }, w0 = workSpeed(s, c, toil), m0 = moodOf(s, c), th0 = c.thoughts.length;
  assert.ok(!c.thoughts.some((t) => t[0].startsWith('laws_')), 'the founding laws are no thought');
  enact(s, 'hours', 'long');
  assert.ok(workSpeed(s, c, toil) > w0 && Math.abs(workSpeed(s, c, toil) - w0 * 1.1) <= 1);
  const m1 = moodOf(s, c);
  assert.ok(m1 < m0 && m0 - m1 >= 1 * FIX && m0 - m1 <= 5 * FIX, `${m0} ${m1}`);
  assert.deepEqual(c.thoughts.find((t) => t[0] === 'laws_hard'), ['laws_hard', -1, 3]);
  refreshConditions(s, c); assert.equal(c.thoughts.length, th0 + 1, 'one thought, not one a step');
  // two hours less sleep: the last two hours of the night
  const h0 = c.sched.findIndex((x, h) => x === SCHED.SLEEP && c.sched[(h + 1) % 24] !== SCHED.SLEEP), hours = () => { let n = 0; for (let h = 0; h < 24; h++) { at(s, 30, h); if (sleepHour(s, c)) n++; } return n; };
  const all = c.sched.filter((x) => x === SCHED.SLEEP).length;
  assert.equal(hours(), all - 2);
  at(s, 30, h0); assert.equal(sleepHour(s, c), false, 'up before the night ends');
  enact(s, 'hours', 'rest');
  assert.ok(Math.abs(workSpeed(s, c, toil) - w0 * 0.92) <= 1);
  assert.ok(moodOf(s, c) > m0);
  assert.equal(hours(), all);
  enact(s, 'militia', 'on');
  assert.ok(Math.abs(workSpeed(s, c, toil) - w0 * 0.89) <= 1);
  enact(s, 'hours', 'free'); enact(s, 'militia', 'off');
  assert.equal(workSpeed(s, c, toil), w0);
  assert.equal(moodOf(s, c), m0);
  enact(s, 'curfew', 'on');
  assert.ok(moodOf(s, c) < m0); assert.equal(orderCalm(s), 3);
  assert.ok(lawScale(s, 'crimePct', 12) < 12, 'petty crime is rarer');
});

test('guild marks: what a guild\'s member makes is a step better, and the guilds weigh more', () => {
  const s = political(), g = s.col.find((c) => inGuild(s, c.id)), o = s.col.find((c) => !inGuild(s, c.id));
  assert.ok(g, 'someone is in a guild');
  const pw = () => { C.computePower(s, s.colony.polity, new Map(s.col.map((c) => [c.id, c])), new Set()); return s.colony.polity.circles.filter((c) => c.fam === 'guild').reduce((n, c) => n + c.pw, 0); };
  g.traits = []; const q0 = stepUp(s, g, 'masonry', 1), p0 = pw();
  assert.equal(q0, 1);
  enact(s, 'monopoly', 'on');
  assert.equal(stepUp(s, g, 'masonry', 1), 2);
  assert.equal(stepUp(s, g, 'masonry', 4), 4, 'never past Masterwork');
  if (o) { o.traits = []; assert.equal(stepUp(s, o, 'masonry', 1), 1); }
  assert.ok(pw() > p0, `${p0} ${pw()}`);
});

test('the Coin laws: prices, levies and goodwill; free trade is worth 5 in 100 from the founding day', () => {
  const s = political();
  assert.equal(holdPricePct(s), 5);
  const buy = () => buyPrice(s, 'pedlar', 'wood', 1000), sell = () => sellPrice(s, 'pedlar', 'wood', 1000), b0 = buy(), s0 = sell(), g0 = goodwill(s, 'league');
  assert.ok(b0 > 0 && s0 > 0);
  enact(s, 'trade', 'tariffs');
  assert.equal(holdPricePct(s), -10);
  assert.equal(goodwill(s, 'league'), g0 - 10);
  assert.ok(buy() > b0 && sell() < s0);
  assert.equal(leviesOf(s)[0][0], 'tariffs');
  enact(s, 'trade', 'free');
  assert.equal(goodwill(s, 'league'), g0);
  enact(s, 'trade', 'bans');
  assert.equal(goodwill(s, 'league'), g0 - 5); assert.equal(holdPricePct(s), -5);
});

test('the gate: how many settle and who; the word goes round', () => {
  const s = political(6), g0 = goodwill(s, 'league');
  const come = () => { const box = () => (s.st.letters || []), n = box().length; waveArrive(s, { src: ['road', null, -1, -1], n: 5, wave: 3 }); const l = box()[box().length - 1]; assert.ok(box().length > n); return l.data.people.length; };
  s.colony.popCap = 200;
  const n0 = come();
  assert.equal(n0, 5, 'the founding law leaves a small group as it is');
  enact(s, 'gates', 'closed');
  assert.equal(come(), 4); assert.equal(goodwill(s, 'league'), g0 - 20);
  enact(s, 'gates', 'kin_first');
  let kin = 0; const none = { near: [], far: [], pct: 0 };
  for (let k = 0; k < 200; k++) if (callOf(s, none, k).anc === s.colony.polity.found) kin++;
  assert.ok(kin > 60 && kin < 140, String(kin));
});

test('the Rule: a liege\'s name or a Moot makes pacts easier', () => {
  const s = political(), need = (gw) => ['trade', 'friend', 'accord', 'defence', 'alliance'].map((id) => needsOf(s, 1, id, { goodwill: gw, scale: 'city', ethicDist: 0, sharedEnemy: true, coinAxis: 3, levyPct: 10, siteSize: 1, travelDays: 1 }));
  let moved = 0; const a = []; for (let g = -20; g <= 100; g += 5) a.push(need(g));
  enact(s, 'rule', 'liege');
  a.forEach((row, k) => need(-20 + 5 * k).forEach((ok, j) => { assert.ok(ok || !row[j]); if (ok && !row[j]) moved++; }));
  assert.ok(moved > 0);
});

test('Child apprentices: a child of ten gets a master, stands by them and every apprentice learns twice as fast', () => {
  const s = political(), kid = s.col[1], m = s.col[0], was = K.child2On();
  kid.age = 10; m.sk[SK('smithing')][0] = 12;
  K.setChild2(true);
  try {
    K.childDay(s);
    const learn = () => { let n = 0; const base = (st, c, sk, t) => { if (c === kid) n += t; return 0; }; for (const c of s.col) { c.x = kid.x; c.y = kid.y; c.z = kid.z; } const xp = K.childXp(base); for (const c of s.col) if (c !== kid) for (const id of SKILL_IDS) xp(s, c, id, 100); return n; };
    assert.equal(learn(), 0, 'without the law a child has no master');
    enact(s, 'apprentices', 'on'); K.childDay(s);
    assert.equal(learn(), 120, '60 of 100, twice over');
    assert.ok(kid.prio.every((p) => p === 0) || !kid.custom, 'and does no work of their own');
    enact(s, 'apprentices', 'off');
    assert.equal(learn(), 0);
    kid.age = 13; K.childDay(s);
    assert.equal(learn(), 60, 'a teen learns as before');
  } finally { K.setChild2(was); }
});

test('no hold moves by its founding laws but by what their rows say; every effect has words', () => {
  const s = political();
  assert.deepEqual(L.bookOf(s).fx, { migrantsPct: 10, goodwill: 10, tradePct: 5, commonsStanding: 5 });
  const seen = new Set();
  for (const r of LAW_DATA.law) for (const o of r.options) { for (const k of Object.keys(o.effects || {})) seen.add(k); const w = effectWords(o); assert.equal(!!w, Object.keys(o.effects || {}).length > 0); assert.ok(!/council\.fx/.test(w), w); }
  for (const k of seen) assert.ok(LAW_EFFECTS.includes(k));
  // the sheet says what will move: goodwill and standing by the difference, even where the new option has none of its own
  const opt = (l, id) => LAW_DATA.law.find((r) => r.id === l).options.find((o) => o.id === id);
  assert.match(effectWords(opt('trade', 'bans'), opt('trade', 'free')), /goodwill of other peoples -5/);
  assert.match(effectWords(opt('trade', 'tariffs'), opt('trade', 'free')), /goodwill of other peoples -10/);
  assert.match(effectWords(opt('trade', 'tariffs'), opt('trade', 'free')), /prices 10 % worse for you/i);
  assert.equal(effectWords(opt('trade', 'free'), opt('trade', 'free')), 'Prices 5 % better for you');
});

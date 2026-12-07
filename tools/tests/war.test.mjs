// C6.3 war goals and score (EMBERCROWN-CITY.md 7.2; owner K).
// Oracle: the score follows its table in scenes; terms offered at +50 and -50; a truce stops hosts in the arrivals planner.
// Also: closed gate and no record, nothing runs; a civ over the hostility line declares at the season turn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { emit } from '../../js/game/core/events.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { setPeoples2 } from '../../js/game/people/needs.js';
import * as F from '../../js/game/colony/factions.js';
import * as T from '../../js/game/colony/trade.js';
import * as P from '../../js/game/colony/pacts.js';
import * as W from '../../js/game/colony/war.js';
import { tapEvents } from '../../js/game/colony/ledger.js';
import { answer, pendingLetters } from '../../js/game/threat/letters.js';
import { civSources } from '../../js/game/threat/arrivals.js';
import { levyFull } from '../../js/game/threat/ladder.js';
import { WAR_SCORE, TERMS } from '../../js/data/realm/pacts.js';

const D1 = TICKS_PER_DAY;
const R0 = buildRealm({ seed: 2 }, { history: true });
const editable = (R) => ({ ...R, tables: { ...R.tables, civs: R.tables.civs.map((c) => ({ ...c, eth: c.eth.slice() })) } });
function hold() {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'C63', name: 'Test Hold' });
  const R = editable(R0), all = [];
  for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) all.push(i);
  const i = all[all.length >> 1];
  s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; F.ensureBound(s);
  s.colony.tier = 1;
  T.tradeRec(s);
  return { s, R };
}
const living = (s, R) => R.tables.civs.filter((c) => c.fell === null && c.id !== F.liegeCiv(s)).map((c) => c.id);
const gw = (s, civ) => F.civGoodwill(s, civ);
const setGw = (s, civ, v) => F.addGoodwill(s, F.factionOfCiv(s, civ), v - gw(s, civ));
const termsLetters = (s, civ) => pendingLetters(s).filter((l) => l.data && l.data.k === 'warTerms' && l.data.civ === civ);

test('closed gate and no record: no war is declared or scored', () => {
  setPeoples2(true); P.setPactsGate(false);
  const { s, R } = hold();
  for (const c of living(s, R)) setGw(s, c, -100);
  assert.equal(W.warSeason(s, R), null);
  assert.equal(P.pactRows(s), null);
  assert.equal(W.declareWar(s, living(s, R)[0]).ok, false);
  assert.equal(W.warEvent(s, living(s, R)[0], 'raidRepelled'), null);
});

test('the score follows its table', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const civ = living(s, R)[0];
  assert.equal(W.warEvent(s, civ, 'raidRepelled'), null, 'no war, no score');
  assert.deepEqual(W.declareWar(s, civ, 'takesite'), { ok: false, why: 'goal' }, 'no district beside it');
  assert.equal(W.declareWar(s, civ, 'humble').ok, true);
  assert.equal(P.pactOf(s, civ), 'war');
  assert.deepEqual(W.warsOf(s), [civ]);
  const w = W.warWith(s, civ);
  assert.equal(w.score, 0); assert.equal(w.goal, 'humble'); assert.equal(w.by, 'hold');
  const steps = [['raidRepelled', null, 10], ['figureCaptured', null, 15], ['squadLost', null, -10], ['districtOverrun', null, -25],
    ['siegeBroken', null, 25], ['expeditionWon', 17, 17], ['expeditionWon', 40, 20], ['expeditionWon', null, 10]];
  let sc = 0;
  for (const [k, n, d] of steps) {
    sc += d;
    assert.equal(W.warEvent(s, civ, k, n), sc, k);
  }
  assert.equal(WAR_SCORE.raidRepelled, 10); assert.equal(WAR_SCORE.siegeBroken, 25); assert.equal(WAR_SCORE.figureCaptured, 15);
  assert.equal(WAR_SCORE.districtOverrun, -25); assert.equal(WAR_SCORE.squadLost, -10);
  // clamped to -100..+100
  for (let k = 0; k < 10; k++) W.warEvent(s, civ, 'siegeBroken');
  assert.equal(W.warScore(s, civ), 100);
  for (let k = 0; k < 20; k++) W.warEvent(s, civ, 'districtOverrun');
  assert.equal(W.warScore(s, civ), -100);
  // the raidEnd tap scores a raid of that civ when H passes the civ; a raid of another civ does not
  const other = living(s, R)[1];
  s.tick += 1;
  emit(s, 'raidEnd', { raidId: 1, result: 'repelled', civ });
  emit(s, 'raidEnd', { raidId: 2, result: 'repelled', civ: other });
  emit(s, 'raidEnd', { raidId: 3, result: 'won', civ });
  tapEvents(s);
  assert.equal(W.warScore(s, civ), -90);
  assert.equal(W.warScore(s, other), 0);
});

test('terms are offered at +50 and asked at -50', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const [a, b, c] = living(s, R);
  // +50: the enemy offers terms
  assert.equal(W.declareWar(s, a).ok, true);
  W.warEvent(s, a, 'siegeBroken');
  assert.equal(termsLetters(s, a).length, 0, '+25: no terms');
  W.warEvent(s, a, 'raidRepelled'); W.warEvent(s, a, 'raidRepelled');
  assert.equal(W.warScore(s, a), 45);
  assert.equal(termsLetters(s, a).length, 0, '+45: no terms');
  W.warEvent(s, a, 'raidRepelled');
  assert.equal(W.warScore(s, a), TERMS.offerAt + 5);
  let L = termsLetters(s, a);
  assert.equal(L.length, 1); assert.equal(L[0].data.side, 'offer'); assert.equal(L[0].choices.length, 3);
  W.warEvent(s, a, 'raidRepelled');
  assert.equal(termsLetters(s, a).length, 1, 'one letter at a time');
  answer(s, L[0], 1);   // demand tribute: they pay
  assert.equal(P.pactOf(s, a), 'tribute');
  assert.deepEqual(P.tributes(s).find((t) => t.civ === a).dir, 'in');
  // -50: the hold is offered terms; refusing keeps the war and the next season asks again
  assert.equal(W.declareWar(s, b).ok, true);
  for (let k = 0; k < 4; k++) W.warEvent(s, b, 'squadLost');
  assert.equal(termsLetters(s, b).length, 0, '-40: no terms');
  W.warEvent(s, b, 'squadLost');
  assert.equal(W.warScore(s, b), TERMS.askAt);
  L = termsLetters(s, b);
  assert.equal(L.length, 1); assert.equal(L[0].data.side, 'ask');
  answer(s, L[0], 2);
  assert.equal(P.pactOf(s, b), 'war');
  assert.equal(termsLetters(s, b).length, 0);
  W.warEvent(s, b, 'squadLost');
  assert.equal(termsLetters(s, b).length, 0, 'refused: not asked again at once');
  W.warSeason(s, R);
  L = termsLetters(s, b);
  assert.equal(L.length, 1, 'asked again at the season turn');
  // accepting a lost war: the hold pays tribute, and every vassal's loyalty falls by lostWar
  assert.equal(P.setPact(s, c, 'vassal', { over: { scale: 'town', siteSize: 1, travelDays: 2, goodwill: 50 } }).ok, true);
  const before = P.pactRow(s, c)[3].loyalty;
  answer(s, L[0], 0);
  assert.equal(P.pactOf(s, b), 'tribute');
  assert.equal(P.tributes(s).find((t) => t.civ === b).dir, 'out');
  assert.equal(P.pactRow(s, c)[3].loyalty, before - 20);
});

test('a civ over the hostility line declares at the season turn; then it cools down', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  for (const c of living(s, R)) setGw(s, c, 100);
  assert.equal(W.warSeason(s, R), null, 'all friendly: no war');
  const inReach = (c) => levyFull(R, F.sitesNow(s, R), s.realm.rx, s.realm.ry, c) > 0;
  const civs = living(s, R).filter((c) => inReach(c) && W.hostility(s, c, { goodwill: -100 }).v > W.WAR.declareAt);
  assert.ok(civs.length > 0);
  const h = W.hostility(s, civs[0], { goodwill: -100 });
  assert.equal(h.v, h.ethic + h.grief + h.press + h.dig + 100);
  setGw(s, civs[0], -100);
  const who = W.warSeason(s, R);
  // the first civ by id past the line (others may stand there too at -100, but here only civs[0] was lowered)
  assert.equal(who, civs[0]);
  const w = W.warWith(s, who);
  assert.equal(w.by, 'them'); assert.equal(w.goal, 'humble');
  assert.equal(W.warSeason(s, R), null, 'one war at a time with a civ');
  assert.equal(W.endWar(s, who, 'peace').ok, true);
  assert.equal(P.pactOf(s, who), 'truce', 'peace comes as a truce');
  assert.equal(W.warSeason(s, R), null, 'under a truce');
  s.tick += (W.WAR.coolDays + 1) * D1;
  P.pactsSeason(s);
  assert.equal(P.pactOf(s, who), 'peace', 'the truce lapsed');
  assert.equal(W.warSeason(s, R), who, 'declares again after the cooldown');
});

test('a truce stops hosts in the arrivals planner; a war brings them', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  s.st.v = 2;
  const civ = living(s, R).find((c) => !civSources(s).some((x) => x.civ === c));
  assert.ok(civ !== undefined, 'a peaceful civ');
  assert.equal(W.declareWar(s, civ).ok, true);
  const src = civSources(s).find((x) => x.civ === civ);
  assert.ok(src && src.hostile && src.war, 'at war with the hold: a hostile source');
  s.tick += DAYS_PER_SEASON * D1;
  setGw(s, civ, -100);
  assert.ok(civSources(s).some((x) => x.civ === civ), 'hostile');
  assert.equal(P.setPact(s, civ, 'truce', { over: { levyPct: 10 } }).ok, true);
  assert.equal(W.hostsStopped(s, civ), true);
  assert.equal(civSources(s).some((x) => x.civ === civ), false, 'a truce: no host plans');
});

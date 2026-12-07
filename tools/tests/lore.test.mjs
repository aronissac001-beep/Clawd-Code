// C6.6 embassies, lore trade and marriage pacts (EMBERCROWN-CITY.md 7.3, 7.5; owners K and M).
// Oracle: a scholar halves exactly one tech's cost; a marriage moves a figure into the hold and +15 goodwill.
// Also: no pact record, no lore (legacy costs); a manuscript takes a quarter off for its coins; an embassy drifts
// goodwill +2 a season and its envoy goes home at war; the sheltered peoples bring their knowledge at half cost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, dayOf } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { setPeoples2 } from '../../js/game/people/needs.js';
import { all, def } from '../../js/game/colony/defs.js';
import * as F from '../../js/game/colony/factions.js';
import * as T from '../../js/game/colony/trade.js';
import * as D from '../../js/game/colony/diplomacy.js';
import * as P from '../../js/game/colony/pacts.js';
import * as RS from '../../js/game/colony/research.js';
import * as V from '../../js/game/colony/visitors.js';
import * as C from '../../js/game/city/circles.js';
import { figsInHold, figGrown } from '../../js/game/colony/offices.js';
import { kindOf } from '../../js/game/people/social.js';
import { ancKnows } from '../../js/data/ancestries.js';
import { figureName } from '../../js/data/text/realm.js';

const H1 = TICKS_PER_HOUR, D1 = TICKS_PER_DAY;
const R0 = buildRealm({ seed: 2 }, { history: true });
const editable = (R) => ({ ...R, tables: { ...R.tables, civs: R.tables.civs.map((c) => ({ ...c, eth: c.eth.slice() })) } });
function hold() {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'C66', name: 'Test Hold' });
  const R = editable(R0), cells = [];
  for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) cells.push(i);
  const i = cells[cells.length >> 1];
  s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; F.ensureBound(s);
  s.colony.tier = 1;
  T.tradeRec(s);
  return { s, R };
}
const gw = (s, civ) => F.goodwill(s, F.factionOfCiv(s, civ));
const setGw = (s, civ, v) => F.addGoodwill(s, F.factionOfCiv(s, civ), v - gw(s, civ));
const costs = (s) => all('tech').map((t) => RS.costOf(s, t));
const knowing = (s, R) => R.tables.civs.filter((c) => c.fell === null && c.id !== F.liegeCiv(s) && RS.loreCandidates(s, ancKnows(c.people)).length);
/** Climb to `to` on the ladder with every need met. */
function climb(s, civ, to) {
  setGw(s, civ, 70);
  const over = { goodwill: 70, coinAxis: 0, sharedEnemy: true, ethicDist: 0 };
  for (const id of ['trade', 'defence', 'alliance']) { assert.equal(P.setPact(s, civ, id, { over }).ok, true, id); if (id === to) break; }
  assert.equal(P.pactOf(s, civ), to);
}

test('no pact record: no lore, legacy costs', () => {
  setPeoples2(true); P.setPactsGate(false);
  const { s } = hold();
  const before = costs(s);
  for (let d = 0; d < DAYS_PER_SEASON + 2; d++) { s.tick += D1; D.diplomacyHour(s); V.visitorsDay(s); }
  assert.equal(P.pactRows(s), null);
  assert.equal(RS.loreRec(s), null);
  assert.equal(V.visitRec(s).emb, undefined);
  assert.deepEqual(costs(s), before);
});

test('a scholar halves exactly one tech, once a year per ally', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const civ = knowing(s, R)[0];
  assert.ok(civ, 'a civ whose people know something');
  climb(s, civ.id, 'alliance');
  const before = costs(s);
  const done = V.loreSeason(s, R).filter((x) => x[0] === civ.id);
  assert.equal(done.length, 1);
  assert.equal(done[0][1], 'scholar');
  const after = costs(s), changed = [];
  all('tech').forEach((t, k) => { if (after[k] !== before[k]) changed.push([t.id, before[k], after[k]]); });
  assert.equal(changed.length, 1, JSON.stringify(changed));
  assert.equal(changed[0][0], done[0][2]);
  assert.ok(ancKnows(civ.people).includes(changed[0][0]));
  assert.equal(changed[0][2], Math.floor(def('tech', changed[0][0]).cost / 2));
  // the same year: no second scholar
  assert.equal(V.loreSeason(s, R).filter((x) => x[0] === civ.id).length, 0);
  assert.deepEqual(costs(s), after);
  console.log(`scholar of civ ${civ.id} (${civ.people}): ${changed[0][0]} ${changed[0][1]} -> ${changed[0][2]}`);
});

test('a trade pact civ offers a manuscript: a quarter off for its coins', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const civ = knowing(s, R)[0];
  climb(s, civ.id, 'trade');
  const offer = V.loreSeason(s, R).find((x) => x[0] === civ.id);
  assert.equal(offer[1], 'ms');
  const t = def('tech', offer[2]);
  T.ensureTreasury(s); T.treasuryIn(s, 'test', 200);
  const coins = T.colonyCoins(s);
  assert.equal(V.buyManuscript(s, civ.id, t.id), true);
  assert.equal(RS.costOf(s, t), t.cost - Math.floor(t.cost / 4));
  assert.equal(T.colonyCoins(s), coins - RS.LORE.msCoins);
  assert.equal(V.buyManuscript(s, civ.id, t.id), false, 'never twice');
});

test('an embassy: +2 goodwill a season; at war the envoy goes home', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const emb = V.embassySeason(s, R, 1);
  assert.equal(emb.length, 1);
  const civ = emb[0];
  setGw(s, civ, 50);
  const g0 = gw(s, civ);
  V.embassySeason(s, R, 1);
  assert.equal(gw(s, civ), g0 + 2);
  assert.equal(P.setPact(s, civ, 'war', { over: { declared: true } }).ok, true);
  assert.ok(!V.embassySeason(s, R, 1).includes(civ));
  assert.deepEqual(V.embassySeason(s, R, 0), []);
});

test('sheltered peoples bring their knowledge at half cost', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s } = hold();
  const glass = def('tech', 'glassblowing'), c0 = RS.costOf(s, glass);
  const found = C.foundingPeople(s), other = s.col.filter((c) => c && !c.hp.dead && c.anc === found);
  other[other.length - 1].anc = 'kilnfolk';
  RS.setKinLore(s, V.kinKnows(s));
  assert.equal(RS.costOf(s, glass), Math.floor(c0 / 2));
});

test('a marriage moves a figure into the hold and +15 goodwill', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const busy = figsInHold(s);
  const ally = R.tables.civs.find((c) => c.fell === null && c.id !== F.liegeCiv(s) && (R.tables.figures || []).some((f) => f.civ === c.id && f.role !== 'ruler' && !busy.has(f.id) && figGrown(s, f) && def('ancestry', f.people)));
  assert.ok(ally);
  climb(s, ally.id, 'alliance');
  const rec = C.ensurePolity(s);
  const col = s.col.find((c) => c && !c.hp.dead && !s.col.some((o) => o && o !== c && kindOf(s, c.id, o.id) === 'spouse') && c.age >= 20) || s.col[0];
  const cid = 'house:' + col.name.split(' ').slice(1).join(' ');
  rec.circles.push({ id: cid, row: 'house', fam: 'house', sub: col.name.split(' ')[1], since: 0, low: -1, st: 0, pw: 0, n: 1 });
  rec.ties.push([col.id, cid, 3]); rec.ties.sort((a, b) => a[0] - b[0]);
  const m = C.marriageCandidate(s);
  assert.ok(m, 'a candidate');
  assert.equal(m.civ, ally.id);
  const n0 = s.col.length, g0 = gw(s, ally.id);
  const nc = C.marry(s, m);
  assert.ok(nc);
  assert.equal(s.col.length, n0 + 1);
  assert.equal(nc.name, figureName(R.tables.figures[m.fig]));
  assert.equal(kindOf(s, nc.id, m.colId), 'spouse');
  assert.ok(figsInHold(s).has(m.fig));
  assert.equal(gw(s, ally.id), g0 + 15);
  assert.equal(C.weddingPower(rec, cid, new Map([[nc.id, nc]])), C.WED.pw);
  assert.equal(C.marry(s, m), null, 'never twice');
  console.log(`marriage: ${nc.name} of civ ${ally.id}, goodwill ${g0} -> ${gw(s, ally.id)}`);
});

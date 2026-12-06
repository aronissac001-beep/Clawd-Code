// C6.2 the pact ladder and tribute (EMBERCROWN-CITY.md 7.1, 7.3; owner K).
// Oracle: the ladder moves only by its needs; an oath break costs -30 with them and -10 with all; tribute recurs each season.
// Also: a hold without the record and with PACTS closed never makes it (the legacy rows run unchanged).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { setPeoples2 } from '../../js/game/people/needs.js';
import * as F from '../../js/game/colony/factions.js';
import * as T from '../../js/game/colony/trade.js';
import * as D from '../../js/game/colony/diplomacy.js';
import * as P from '../../js/game/colony/pacts.js';

const H1 = TICKS_PER_HOUR, D1 = TICKS_PER_DAY;
const R0 = buildRealm({ seed: 2 }, { history: true });
const editable = (R) => ({ ...R, tables: { ...R.tables, civs: R.tables.civs.map((c) => ({ ...c, eth: c.eth.slice() })) } });
function hold() {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'C62', name: 'Test Hold' });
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

test('closed gate and no record: nothing is made', () => {
  setPeoples2(true); P.setPactsGate(false);
  const { s, R } = hold();
  for (let h = 0; h < 24 * 25; h++) { s.tick += H1; D.diplomacyHour(s); }
  assert.equal(P.pactRows(s), null);
  assert.equal(P.pactsOn(s), false);
  assert.equal(P.setPact(s, living(s, R)[0], 'trade', { over: { goodwill: 99, coinAxis: 2 } }).ok, false);
});

test('the ladder moves only by its needs', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const civ = living(s, R)[0];
  assert.equal(P.pactOf(s, civ), 'peace');
  // trade needs goodwill >= 25 and coin axis >= 0
  assert.deepEqual(P.setPact(s, civ, 'trade', { over: { goodwill: 24, coinAxis: 0 } }), { ok: false, why: 'needs' });
  assert.deepEqual(P.setPact(s, civ, 'trade', { over: { goodwill: 30, coinAxis: -1 } }), { ok: false, why: 'needs' });
  // one rung at a time: no alliance straight from peace, even with every need met
  assert.deepEqual(P.setPact(s, civ, 'alliance', { over: { goodwill: 90, ethicDist: 0 } }), { ok: false, why: 'step' });
  setGw(s, civ, 30); R.tables.civs[civ].eth[6] = 0;
  assert.equal(P.setPact(s, civ, 'trade').ok, true);
  assert.equal(P.pactOf(s, civ), 'trade');
  // defence needs a shared enemy
  assert.equal(P.setPact(s, civ, 'defence', { over: { goodwill: 45, sharedEnemy: false } }).ok, false);
  assert.equal(P.setPact(s, civ, 'defence', { over: { goodwill: 45, sharedEnemy: true } }).ok, true);
  // alliance needs ethic distance <= 10
  assert.equal(P.setPact(s, civ, 'alliance', { over: { goodwill: 70, ethicDist: 11 } }).ok, false);
  assert.equal(P.setPact(s, civ, 'alliance', { over: { goodwill: 70, ethicDist: 10 } }).ok, true);
  // war only when declared; truce needs a season of war and score <= -20 (either side) or levy < 50 %
  assert.equal(P.setPact(s, civ, 'war').ok, false);
  assert.equal(P.setPact(s, civ, 'war', { over: { declared: true } }).ok, true);
  assert.equal(P.setPact(s, civ, 'truce', { over: { score: -30, levyPct: 100 } }).ok, false, 'not a season yet');
  s.tick += DAYS_PER_SEASON * D1;
  assert.equal(P.setPact(s, civ, 'truce', { over: { score: -10, levyPct: 80 } }).ok, false);
  assert.equal(P.setPact(s, civ, 'peace').ok, false, 'peace needs the war ended');
  assert.equal(P.setPact(s, civ, 'truce', { over: { score: 25, levyPct: 80 } }).ok, true);
  assert.equal(P.pactOf(s, civ), 'truce');
  // vassal: town scale or a Bulwark, and a small near friendly site (or beaten)
  const v = living(s, R)[1];
  assert.equal(P.canPact(s, v, 'vassal', { scale: 'hold', siteSize: 1, travelDays: 3, goodwill: 50 }).ok, false);
  assert.equal(P.canPact(s, v, 'vassal', { scale: 'town', siteSize: 3, travelDays: 3, goodwill: 50 }).ok, false);
  assert.equal(P.canPact(s, v, 'vassal', { scale: 'town', siteSize: 3, travelDays: 30, goodwill: 0, beaten: true }).ok, true);
  assert.equal(P.canPact(s, v, 'vassal', { scale: 'hold', cityType: 'bulwark', siteSize: 2, travelDays: 8, goodwill: 30 }).ok, true);
  // the liege is not moved by the ladder
  const L = F.liegeCiv(s);
  if (L !== null) { assert.equal(P.pactOf(s, L), 'liege'); assert.equal(P.setPact(s, L, 'trade', { over: { goodwill: 99, coinAxis: 2 } }).why, 'liege'); }
});

test('an oath break costs -30 with them and -10 with all', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const [civ] = living(s, R);
  assert.equal(P.setPact(s, civ, 'war', { over: { declared: true } }).ok, true);
  s.tick += DAYS_PER_SEASON * D1;
  assert.equal(P.setPact(s, civ, 'truce', { over: { levyPct: 10 } }).ok, true);
  const facs = new Map();
  for (const c of R.tables.civs) if (c.fell === null) { const f = F.factionOfCiv(s, c.id); if (!facs.has(f)) facs.set(f, F.goodwill(s, f)); }
  const own = F.factionOfCiv(s, civ);
  assert.equal(P.setPact(s, civ, 'war', { over: { declared: true } }).ok, true);
  for (const [f, g0] of facs) {
    if (!F.GOODWILL_IDS.includes(f) && !/^c\d+$/.test(f)) continue;   // ashfang and pilgrims keep no goodwill
    const want = Math.max(-100, Math.min(100, g0 + (f === own ? -30 : -10)));
    assert.equal(F.goodwill(s, f), want, `faction ${f}`);
  }
  assert.ok(D.dipRec(s).broken.some((b) => b[0] === civ));
  // a war declared from plain peace breaks no oath
  const other = living(s, R).find((c) => F.factionOfCiv(s, c) !== own);
  if (other !== undefined) {
    const g0 = gw(s, civ);
    assert.equal(P.setPact(s, other, 'war', { over: { declared: true } }).ok, true);
    assert.equal(gw(s, civ), g0);
  }
});

test('tribute recurs each season; a truce lapses after its years', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const [a, b, c] = living(s, R);
  T.ensureTreasury(s);
  const coffer = () => T.treasuryCoins(s);
  P.ensurePacts(s);
  assert.equal(P.setPact(s, a, 'war', { over: { declared: true } }).ok, true);
  assert.equal(P.setPact(s, a, 'tribute', { over: { lostWar: true }, terms: { dir: 'in', n: 40 } }).ok, true);
  assert.equal(P.setPact(s, b, 'tribute', { over: { peacePrice: true }, terms: { dir: 'out', n: 25 } }).ok, true);
  assert.equal(P.setPact(s, b, 'tribute', { over: {} }).ok, false, 'same');
  const c0 = coffer();
  const seasons = 4, start = Math.floor(s.tick / D1 / DAYS_PER_SEASON);
  let owed = 0;
  for (let h = 0; h < seasons * DAYS_PER_SEASON * 24; h++) {
    s.tick += H1; D.diplomacyHour(s);
    owed = Math.max(owed, D.dipRec(s).open.filter((d) => d.trib && d.civ === b).length);
  }
  const turns = Math.floor(s.tick / D1 / DAYS_PER_SEASON) - start;
  assert.equal(turns, seasons);
  const asked = D.dipRec(s).hist.filter((x) => x[1] === b).length + D.dipRec(s).open.filter((d) => d.trib && d.civ === b).length;
  assert.equal(asked, seasons, 'one tribute demand a season');
  const paid = D.dipRec(s).hist.filter((x) => x[1] === b && x[3] === 1).length;
  assert.equal(coffer(), c0 + 40 * seasons - 25 * paid, 'tribute in each season, tribute out when met');
  assert.equal(owed, 1, 'each demand is judged before the next');
  // truce lapses to peace after 2 years
  assert.equal(P.setPact(s, c, 'war', { over: { declared: true } }).ok, true);
  s.tick += DAYS_PER_SEASON * D1;
  assert.equal(P.setPact(s, c, 'truce', { over: { levyPct: 0 } }).ok, true);
  for (let h = 0; h < 8 * DAYS_PER_SEASON * 24 + 24; h++) { s.tick += H1; D.diplomacyHour(s); }
  assert.equal(P.pactOf(s, c), 'peace');
});

test('a vassal pays each season and breaks away when its loyalty is spent', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const [v] = living(s, R);
  T.ensureTreasury(s);
  assert.equal(P.setPact(s, v, 'vassal', { over: { scale: 'town', beaten: true } }).ok, true);
  const n = P.pactRow(s, v)[3].n, c0 = T.treasuryCoins(s), l0 = P.pactRow(s, v)[3].loyalty;
  for (let h = 0; h < 2 * DAYS_PER_SEASON * 24; h++) { s.tick += H1; D.diplomacyHour(s); }
  assert.equal(T.treasuryCoins(s), c0 + 2 * n);
  assert.equal(P.pactRow(s, v)[3].loyalty, l0 - 10, 'no squads: a weak Watch costs 5 a season');
  P.vassalLoyalty(s, v, -100);
  assert.equal(P.pactOf(s, v), 'peace');
});

test('a save round-trips the record (plain JSON)', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  P.setPact(s, living(s, R)[0], 'war', { over: { declared: true } });
  const rows = JSON.parse(JSON.stringify(P.pactRows(s)));
  assert.deepEqual(rows, P.pactRows(s));
  P.setPactsGate(null); setPeoples2(null);
});

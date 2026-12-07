// C6.4 vassals and independence (EMBERCROWN-CITY.md 7.1 vassal, 7.4, 2.2; owners K and L).
// Oracle: loyalty 0 breaks away; independence needs Town scale and the strength rule; NPC battles end in vassalage
// per 2.2. Also: closed gate and no record, nothing runs and s.realm gains no vas; the tick with vas is split- and
// reload-identical; the 2.2 spread targets still hold with vassalage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { seasonStep, realmTickSystem, PREP_TICKS, SEASON_TICKS, TICK, vassalPair } from '../../js/game/realm/tick.js';
import { setPeoples2 } from '../../js/game/people/needs.js';
import { yearOf } from '../../js/game/core/time.js';
import * as F from '../../js/game/colony/factions.js';
import * as T from '../../js/game/colony/trade.js';
import * as P from '../../js/game/colony/pacts.js';
import * as W from '../../js/game/colony/war.js';
import * as V from '../../js/game/colony/vassals.js';
import { pendingLetters } from '../../js/game/threat/letters.js';
import { sitesNow } from '../../js/game/colony/factions.js';

const R0 = buildRealm({ seed: 2 }, { history: true });
const editable = (R) => ({ ...R, tables: { ...R.tables, civs: R.tables.civs.map((c) => ({ ...c, eth: c.eth.slice() })) } });
function hold() {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'C64', name: 'Test Hold' });
  const R = editable(R0), all = [];
  for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) all.push(i);
  const i = all[all.length >> 1];
  s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; F.ensureBound(s);
  s.colony.tier = 1;
  T.tradeRec(s);
  return { s, R };
}
const others = (s, R) => R.tables.civs.filter((c) => c.fell === null && c.id !== F.liegeCiv(s)).map((c) => c.id);
const near = { scale: 'town', siteSize: 1, travelDays: 3, goodwill: 40 };

test('closed gate and no record: no offers, no independence, no NPC vassal record', () => {
  setPeoples2(true); P.setPactsGate(false);
  const { s, R } = hold();
  s.realm.tv = 2;
  assert.deepEqual(V.vassalOffers(s, near), []);
  assert.equal(V.declareFree(s, { scale: 1, watch: 99, raid: 1 }).ok, false);
  assert.equal(V.canDeclareFree(s).why, 'off');
  assert.equal(V.vassalsSeason(s, R), null);
  for (let t = SEASON_TICKS - PREP_TICKS; t <= SEASON_TICKS; t++) { s.tick = t; realmTickSystem(s); }
  assert.ok(!('vas' in s.realm), 'no vas without pacts');
  assert.equal(P.pactRows(s), null);
});

test('a vassal: the needs, tribute and levy, and loyalty 0 breaks away', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const civ = others(s, R)[0];
  assert.equal(V.takeVassal(s, civ, { over: { ...near, scale: 'hold' } }).ok, false, 'below Town scale and no Bulwark');
  assert.equal(V.takeVassal(s, civ, { over: { ...near, siteSize: 3 } }).ok, false, 'a site too large');
  assert.equal(V.takeVassal(s, civ, { over: { ...near, travelDays: 9 } }).ok, false, 'too far');
  assert.equal(V.takeVassal(s, civ, { over: { ...near, goodwill: 29 } }).ok, false, 'goodwill');
  assert.ok(V.vassalOffers(s, near).includes(civ));
  assert.equal(V.takeVassal(s, civ, { over: near }).ok, true);
  assert.equal(P.pactOf(s, civ), 'vassal');
  assert.equal(W.hostsStopped(s, civ), true, 'its raids stop');
  const v = V.vassalsOf(s);
  assert.equal(v.length, 1); assert.equal(v[0].loyalty, 60); assert.ok(v[0].n > 0);
  assert.ok(V.vassalLevy(s) >= 0);
  // the Watch is weak (no squads): -5 a season from 60 -> 0 after 12 seasons
  assert.ok(P.watchStrength(s) < P.TRIBUTE.watchMin);
  let seasons = 0;
  while (P.pactOf(s, civ) === 'vassal' && seasons < 40) { P.pactsSeason(s); seasons++; }
  assert.equal(seasons, 12, 'loyalty 60 at -5 a season');
  assert.equal(P.pactOf(s, civ), 'peace', 'it broke away');
  assert.ok(pendingLetters(s).length >= 0);
  // beaten in war: a far, large civ may be taken
  const b = others(s, R)[1];
  assert.equal(W.declareWar(s, b, 'humble').ok, true);
  assert.equal(V.takeVassal(s, b, { over: { scale: 'hold', siteSize: 5, travelDays: 30, goodwill: -50 } }).ok, false);
  assert.equal(V.takeVassal(s, b, { beaten: true, over: { scale: 'town', siteSize: 5, travelDays: 30, goodwill: -50 } }).ok, true);
  assert.equal(P.pactOf(s, b), 'vassal');
});

test('independence needs Town scale and the strength rule; a won war makes the hold sovereign', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const L = F.liegeCiv(s);
  assert.ok(Number.isInteger(L));
  assert.ok(V.liegeRaid(s) >= V.INDEP.minRaid);
  assert.equal(V.canDeclareFree(s, { scale: 0, watch: 99, raid: 5 }).why, 'scale');
  assert.equal(V.canDeclareFree(s, { scale: 1, watch: 4, raid: 5 }).why, 'watch');
  assert.equal(V.canDeclareFree(s, { scale: 1, watch: 5, raid: 5 }).ok, true, 'watch equal to the raid is enough');
  assert.equal(V.canDeclareFree(s, { scale: 2, watch: 30, raid: 5 }).ok, true);
  assert.equal(V.declareFree(s, { scale: 0, watch: 99, raid: 1 }).ok, false);
  assert.equal(P.pactOf(s, L), 'liege');
  assert.equal(V.declareFree(s, { scale: 1, watch: 6, raid: 5 }).ok, true);
  assert.equal(P.pactOf(s, L), 'war');
  assert.equal(W.warWith(s, L).goal, 'breakliege');
  assert.equal(W.warWith(s, L).by, 'hold');
  assert.deepEqual(V.indepRec(s)[0], L);
  assert.equal(V.canDeclareFree(s, { scale: 1, watch: 6, raid: 5 }).why, 'war');
  assert.equal(V.vassalsSeason(s, R), null, 'the war goes on');
  assert.equal(W.endWar(s, L, 'peace').ok, true);
  assert.equal(V.vassalsSeason(s, R), 'free');
  assert.equal(V.isSovereign(s), true);
  assert.equal(V.freeRec(s)[0], L);
  assert.equal(V.indepRec(s), null);
  assert.equal(V.canDeclareFree(s, { scale: 1, watch: 6, raid: 5 }).why, 'liege', 'free already');
});

test('a lost independence war (tribute to the liege) leaves the hold a vassal still', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s, R } = hold();
  const L = F.liegeCiv(s);
  assert.equal(V.declareFree(s, { scale: 1, watch: 6, raid: 5 }).ok, true);
  assert.equal(W.endWar(s, L, 'tributeOut', { lost: true }).ok, true);
  assert.equal(V.vassalsSeason(s, R), 'failed');
  assert.equal(V.isSovereign(s), false);
  assert.equal(V.indepRec(s), null);
  assert.equal(V.lordStays(s), false, 'no House circle');
  assert.equal(V.mootOnFreedom(s), null, 'no Moot sits');
  // no Moot and a Liege-held government: a Lord in office refuses
  s.colony.offices = { ...(s.colony.offices || {}), lord: s.col[0].id };
  assert.equal(V.canDeclareFree(s, { scale: 1, watch: 6, raid: 5 }).why, 'gov');
});

// ---- NPC vassalage in the realm tick (2.2) --------------------------------------------------------------------------
function holdOn(R, vas) {
  const n = R.n, c = n >> 1;
  let best = -1, bd = 1e9;
  for (let i = 0; i < n * n; i++) {
    if (!isEmbarkable(R, i)) continue;
    const x = i % n, y = (i - x) / n, d = Math.max(Math.abs(x - c), Math.abs(y - c));
    if (d < bd) { bd = d; best = i; }
  }
  const rx = best % n, ry = (best - rx) / n;
  const realm = { wid: R.wid, seed: R.seed, gv: R.gv, params: R.params, rx, ry, embarkYear: R.years, year: R.years, sites: [], wars: [], dead: [], ev: [], tv: 2 };
  if (vas) realm.vas = [];
  return { tick: 0, realm, colony: {} };
}
function runYears(R, s, years, each) {
  for (let q = 1; q <= years * 4; q++) {
    s.tick = q * SEASON_TICKS;
    const y = s.realm.embarkYear + yearOf(s.tick);
    if (y > s.realm.year) s.realm.year = y;
    seasonStep(s, R);
    if (each) each(s);
  }
}

test('NPC battles end in vassalage (2.2): 50 seeds x 20 years; liege and vassal never at war; spread targets hold', () => {
  let made = 0, taken = 0, pairWars = 0, worst = 0, shareFaults = 0, freed = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const R = buildRealm({ seed }, { history: true }), s = holdOn(R, true), hold = { x: s.realm.rx, y: s.realm.ry }, rec = R.tables.sites;
    let prev = sitesNow(s, R).map((t) => t.civ), seen = new Set(), nearCh = 0, before = [];
    runYears(R, s, 20, () => {
      const sr = s.realm;
      for (const r of sr.vas) { const k = `${r[0]}:${r[1]}:${r[2]}`; if (!seen.has(k)) { seen.add(k); made++; } }
      for (const r of before) if (!sr.vas.some((x) => x[0] === r[0] && x[1] === r[1])) freed++;
      before = sr.vas.map((r) => r.slice());
      for (const w of sr.wars) if (w[3] === null && vassalPair(sr.vas, w[0], w[1])) pairWars++;
      const now = sitesNow(s, R), all = now.filter((t) => t.civ !== null).length, by = new Map();
      for (const t of now) if (t.civ !== null) by.set(t.civ, (by.get(t.civ) || 0) + 1);
      now.forEach((t, k) => {
        if (t.civ === prev[k]) return;
        if (t.civ !== null) taken++;
        if (Math.max(Math.abs(t.x - hold.x), Math.abs(t.y - hold.y)) <= 12) nearCh++;
        if (t.civ !== null && t.civ !== rec[k].civ && by.get(t.civ) * 100 > TICK.v2.sharePct * all + 100) shareFaults++;
      });
      prev = now.map((t) => t.civ);
      assert.ok(sr.vas.length <= TICK.vas.cap);
      for (const r of sr.vas) assert.equal(sr.vas.filter((x) => x[0] === r[0]).length, 1, 'one liege a vassal');
    });
    if (nearCh > worst) worst = nearCh;
  }
  console.log(`# NPC vassalage, 50 seeds x 20 years: vassal pacts made ${made}, freed or ended ${freed}, sites changing owner ${taken}, worst near changes ${worst}`);
  assert.ok(made > 0, 'battles end in vassalage');
  assert.ok(made >= taken, `vassalage (65 %) outnumbers takes (15 % plus rebellions): ${made} vs ${taken}`);
  assert.equal(pairWars, 0, 'a vassal and its liege at war');
  assert.ok(worst <= 10, `worst seed ${worst} near owner changes`);
  assert.equal(shareFaults, 0);
});

test('NPC vassalage: the PREP_TICKS split and a JSON reload give the same world as whole season steps', () => {
  P.setPactsGate(false);
  const R = buildRealm({ seed: 5 }, { history: true });
  const a = holdOn(R, true);
  runYears(R, a, 8);
  let b = holdOn(R, true);
  b.rt = { realm: R };
  for (let q = 1; q <= 32; q++) {
    const T0 = q * SEASON_TICKS;
    for (let t = T0 - PREP_TICKS; t <= T0; t++) { b.tick = t; realmTickSystem(b); }
    if (q === 13) { const rt = b.rt; b = JSON.parse(JSON.stringify({ ...b, rt: undefined })); b.rt = rt; }
  }
  assert.equal(JSON.stringify(b.realm), JSON.stringify(a.realm));
});

test('a live pacts hold gains s.realm.vas at the season prep (tv 2 only)', () => {
  setPeoples2(true); P.setPactsGate(true);
  const { s } = hold();
  for (let t = SEASON_TICKS - PREP_TICKS; t <= SEASON_TICKS; t++) { s.tick = t; realmTickSystem(s); }
  assert.ok(!('vas' in s.realm), 'tv 1 holds keep the C1 tick');
  s.realm.tv = 2;
  for (let t = 2 * SEASON_TICKS - PREP_TICKS; t <= 2 * SEASON_TICKS; t++) { s.tick = t; realmTickSystem(s); }
  assert.ok(Array.isArray(s.realm.vas));
  P.setPactsGate(null);
});

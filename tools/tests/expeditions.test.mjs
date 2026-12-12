// C6.5 expeditions (EMBERCROWN-CITY.md 7.6, H25; owner K, F's exit verb in people/draft.js).
// Oracle: a squad leaves by the edge facing its site and returns after travel days x 2; outcome bands are monotone in
// strength; away soldiers are absent from home. Also: the mission's needs veto a send, a save taken while the squad is
// away loads and the squad still comes home, and an untouched hold never carries the record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { W, H } from '../../js/game/core/grid.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable, travelDays } from '../../js/game/realm/query.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { draftableIds, atExit } from '../../js/game/people/draft.js';
import * as F from '../../js/game/colony/factions.js';
import * as T from '../../js/game/colony/trade.js';
import * as X from '../../js/game/colony/expeditions.js';
import { saveBlobSync, loadBlob } from '../../js/game/save/colonysave.js';
import { setTalk2 } from '../../js/game/people/talk.js';

// v0.8.6: TALK2 is on in the game. These rows pin it off: with talks the seed's home (five left behind, no weapons)
// meets a husk pack on day 3 and falls before the squad is due back, which stops the clock (a chance of this seed,
// not of the expeditions); with it off the home holds as before and every check here reads as it always did.
setTalk2(false);

const D1 = TICKS_PER_DAY;
const R0 = buildRealm({ seed: 2 }, { history: true });
function region(R) {
  const all = [];
  for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) all.push(i);
  const i = all[all.length >> 1];
  return [i % R.n, (i / R.n) | 0];
}
function hold(seed = 'C65') {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Test Hold' });
  const [rx, ry] = region(R0);
  s.realm = realmField(R0, rx, ry); s.rt.realm = R0; F.ensureBound(s);
  s.colony.tier = 1;
  T.tradeRec(s);
  X.installExpeditions();
  const c0 = s.col[0];
  while (s.col.filter((c) => !c.hp.dead).length < 8) spawnColonist(s, generateColonist(s, {}), c0.x >> 5, c0.y >> 5, c0.z | 0);
  return s;
}
/** A site of another civ in reach, not on the hold's own region; made hostile. */
function hostileSite(s) {
  const R = s.rt.realm, L = F.liegeCiv(s);
  const sites = F.sitesNow(s, R).filter((x) => x.civ !== null && x.civ !== L && (x.x !== s.realm.rx || x.y !== s.realm.ry))
    .map((x) => ({ x, d: travelDays(R, s.realm.rx, s.realm.ry, x.x, x.y, 13) })).filter((o) => o.d <= X.EXPED.reach && o.d >= 1)
    .sort((a, b) => a.d - b.d || a.x.id - b.x.id);
  assert.ok(sites.length, 'a site in reach');
  const site = sites[0].x;
  F.addGoodwill(s, F.factionOfCiv(s, site.civ), -100);
  return { site, days: sites[0].d };
}
const fighters = (s, n) => draftableIds(s).slice(0, n);
const expSide = (s, site) => { const dx = site.x - s.realm.rx, dy = site.y - s.realm.ry; return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n'; };

test('a squad leaves by the edge facing its site, is absent while away, and returns after travel days x 2', () => {
  const s = hold();
  assert.equal(X.expRec(s), null, 'an untouched hold carries no record');
  const { site, days } = hostileSite(s), side = expSide(s, site);
  const ids = fighters(s, 3);
  const r = X.sendExpedition(s, { kind: 'raid', site: site.id, ids });
  assert.ok(r.ok, r.reason);
  const e = X.expeditionsOut(s)[0];
  assert.equal(e.side, side);
  const last = new Map();
  let awayAt = -1;
  for (let t = 0; t < 2 * D1 && awayAt < 0; t += 10) {
    for (const id of ids) { const c = s.col.find((x) => x.id === id); if (c) last.set(id, { x: c.x, y: c.y }); }
    step(s, 10);
    if (e.stage === 'away') awayAt = s.tick;
  }
  assert.ok(awayAt > 0, 'the squad got away');
  assert.equal(e.gone.length, 3, 'all three left');
  for (const g of e.gone) assert.ok(atExit(g.plain, side), `member ${g.plain.id} left by the ${side} edge (at ${g.plain.x >> 5},${g.plain.y >> 5})`);
  for (const id of ids) assert.ok(last.has(id));
  // away soldiers are absent from home
  for (const id of ids) assert.ok(!s.col.some((c) => c.id === id), 'off the map');
  assert.deepEqual(X.awayIds(s), ids);
  for (const id of ids) assert.ok(!draftableIds(s).includes(id), 'not draftable at home');
  const want = Math.max(D1, Math.round(days * 2 * D1));
  assert.ok(e.back - awayAt <= want && e.back - awayAt > want - 10, `gone travel days x 2 (${days} d): back ${e.back - awayAt} vs ${want}`);
  console.log(`  ${days} travel days, side ${side}, left by tick ${awayAt}, back at ${e.back}`);
  step(s, e.back - s.tick - 20);
  assert.equal(X.expeditionsOut(s).length, 1, 'still away just before');
  step(s, 30);
  assert.equal(X.expeditionsOut(s).length, 0, 'back on time');
  const h = X.expRec(s).hist[0];
  const home = ids.filter((id) => s.col.some((c) => c.id === id));
  console.log(`  band ${X.EXPED.bands[h[3]]}, ${home.length} of 3 home`);
  for (const id of home) { const c = s.col.find((x) => x.id === id); assert.ok(atExit(c, side) || c.x >> 5 <= 2 || c.y >> 5 <= 2 || c.x >> 5 >= W - 3 || c.y >> 5 >= H - 3, 'came back by the edge'); }
  assert.equal(X.awayIds(s).length, 0, 'no one is left away');
});

test('outcome bands are monotone in strength (every roll), and losses do not grow with strength', () => {
  for (const def of [30, 55, 80, 200]) for (let roll = 0; roll < 100; roll++) {
    let prev = -1;
    for (let str = 0; str <= 600; str += 3) { const b = X.outcomeBand(str, def, roll); assert.ok(b >= prev, `def ${def} roll ${roll} str ${str}`); prev = b; }
  }
  for (let b = 1; b < X.EXPED.diePct.length; b++) assert.ok(X.EXPED.diePct[b] <= X.EXPED.diePct[b - 1]);
  // a stronger squad never wins less often over the 100 rolls
  const wins = (str) => { let n = 0; for (let r = 0; r < 100; r++) if (X.outcomeBand(str, 55, r) >= 2) n++; return n; };
  const w = [20, 40, 60, 90, 140].map(wins);
  for (let k = 1; k < w.length; k++) assert.ok(w[k] >= w[k - 1]);
  console.log(`  win % at strength 20/40/60/90/140 vs 55: ${w.join('/')}`);
});

test("a mission's needs and the squad size veto a send", () => {
  const s = hold('C65-veto');
  const { site } = hostileSite(s);
  assert.match(X.planExpedition(s, { kind: 'raid', site: site.id, ids: fighters(s, 2) }).why, /3 to 8/);
  assert.match(X.planExpedition(s, { kind: 'rescue', site: site.id, ids: fighters(s, 3) }).why, /held/);
  assert.match(X.planExpedition(s, { kind: 'raid', site: 99999, ids: fighters(s, 3) }).why, /no such place/);
  F.addGoodwill(s, F.factionOfCiv(s, site.civ), 200);
  assert.match(X.planExpedition(s, { kind: 'raid', site: site.id, ids: fighters(s, 3) }).why, /not hostile/);
  assert.equal(X.expRec(s), null, 'a refused plan writes nothing');
});

test('a save taken while the squad is away loads, and the squad still comes home in both', async () => {
  const s = hold('C65-save');
  const { site } = hostileSite(s);
  const ids = fighters(s, 4);
  assert.ok(X.sendExpedition(s, { kind: 'raid', site: site.id, ids }).ok);
  for (let t = 0; t < 2 * D1 && X.expeditionsOut(s)[0].stage !== 'away'; t += 10) step(s, 10);
  const e = X.expeditionsOut(s)[0];
  assert.equal(e.stage, 'away');
  const L = await loadBlob(saveBlobSync(s));
  L.rt.realm = s.rt.realm;
  assert.deepEqual(L.colony.exped, s.colony.exped);
  const n = e.back - s.tick + 20;
  step(s, n); step(L, n);
  assert.equal(X.expeditionsOut(L).length, 0);
  assert.deepEqual(L.colony.exped.hist, s.colony.exped.hist, 'the same outcome in both');
  assert.deepEqual(L.col.map((c) => c.id), s.col.map((c) => c.id));
});

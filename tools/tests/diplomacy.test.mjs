// W4.5 civ ethics in the hold: refusals, envoy demands and oaths (EMBERCROWN-WORLD.md 4.4; owner K).
// Oracle: an offending sale escalates through the three steps in order (leave, ambush, siege cause); breaking an oath
// costs -30 with that civ and -10 with every other civ (and writes an Annals event); a demand's deadline passes into a
// goodwill change exactly once. Also: realm-less holds and PEOPLES2-off realm holds never touch any of it.
// Holds are one-plane test holds with a world region's s.realm and the decoded record in s.rt.realm (as realm-colony).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { idx, W, H, TER_BUILDABLE, TER_WATER } from '../../js/game/core/grid.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { setPeoples2 } from '../../js/game/people/needs.js';
import { spawn } from '../../js/game/work/items.js';
import { setPlant } from '../../js/game/world/terrain.js';
import { plantCode } from '../../js/game/world/defs.js';
import { legendRecords } from '../../js/game/colony/legends.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { level } from '../../js/game/people/skills.js';
import { DEMANDS, REFUSE, OATH, OFFENCE } from '../../js/data/realm/ethics.js';
import * as F from '../../js/game/colony/factions.js';
import * as T from '../../js/game/colony/trade.js';
import * as P from '../../js/game/colony/diplomacy.js';
import { saveBlobSync, loadBlob } from '../../js/game/save/colonysave.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const H1 = TICKS_PER_HOUR, D1 = TICKS_PER_DAY;
const R0 = buildRealm({ seed: 2 }, { history: true });
/** A copy of the record whose civ rows can be edited (same wid: realmRec accepts it). */
const editable = (R) => ({ ...R, tables: { ...R.tables, civs: R.tables.civs.map((c) => ({ ...c, eth: c.eth.slice() })) } });
function region(R) {
  const all = [];
  for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) all.push(i);
  const i = all[all.length >> 1];
  return [i % R.n, (i / R.n) | 0];
}
function hold({ realm = true, seed = 'W45' } = {}) {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Test Hold' });
  const R = editable(R0), [rx, ry] = region(R);
  if (realm) { s.realm = realmField(R, rx, ry); s.rt.realm = R; F.ensureBound(s); }
  s.colony.tier = 1;   // Hamlet
  T.tradeRec(s);
  return { s, R };
}
/** A stockpile near the Hearth; returns a tile in it. */
function stockpile(s) {
  const h = centrePlaza(s);
  for (let r = 4; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x0 = h.x + dx, y0 = h.y + dy;
    if (x0 < 2 || y0 < 2 || x0 + 4 >= W - 2 || y0 + 4 >= H - 2) continue;
    let ok = true;
    for (let y = y0; y < y0 + 4 && ok; y++) for (let x = x0; x < x0 + 4 && ok; x++) { const i = idx(x, y); if (!TER_BUILDABLE[s.L.terrain[i]] || TER_WATER[s.L.terrain[i]] || s.rt.occ[i] >= 0 || s.L.zone[i] || s.rt.itemAt[i] >= 0) ok = false; }
    if (!ok) continue;
    const z = applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0, y0, x1: x0 + 3, y1: y0 + 3 }, preset: 'all' });
    if (z.ok) return [x0, y0];
  }
  throw new Error('no stockpile spot');
}
const contact = (s, R) => P.contactCivs(s, R).map((c) => c.id);
const gwCiv = (s, civ) => F.goodwill(s, F.factionOfCiv(s, civ));

test('refused goods: an offending sale escalates leave, ambush, siege cause, in order', () => {
  setPeoples2(true);
  try {
    const { s, R } = hold();
    const civ = contact(s, R).find((id) => id !== F.liegeCiv(s));
    assert.ok(civ !== undefined, 'a civ in reach');
    const fac = F.factionOfCiv(s, civ), beasts = 4;
    R.tables.civs[civ].eth[beasts] = 2;   // beasts are kin: leather and bone goods are refused
    assert.deepEqual(P.refusedRows(s, fac).map((r) => r.id), REFUSE.filter((r, k) => R.tables.civs[civ].eth[['trees', 'deep', 'fire', 'water', 'beasts', 'dead', 'coin', 'law'].indexOf(r.axis)] === 2).map((r) => r.id));
    const [x, y] = stockpile(s);
    spawn(s, 'bone', null, 0, 50, x, y);
    const steps = [], queued0 = s.st.queue.length;
    for (let k = 0; k < 4; k++) {
      const v = T.arrive(s, 'clothier');
      v.fac = fac;   // this civ's caravan
      const sell = [{ k: 'bone', n: 5 }];
      const chk = T.checkTrade(s, { visitId: v.id, buy: [], sell });
      assert.equal(chk.why, null);
      assert.equal(chk.refused.length, 1, 'checkTrade lists the refused good');
      const g0 = gwCiv(s, civ), bone0 = T.stockCount(s, { k: 'bone' });
      const r = T.tradeCmd(s, { visitId: v.id, buy: [], sell });
      assert.equal(r.refused, true);
      assert.equal(T.stockCount(s, { k: 'bone' }), bone0, 'no deal: nothing moved');
      assert.equal(v.until, s.tick, 'the caravan leaves early');
      steps.push(r.step);
      if (r.step === 1) assert.equal(gwCiv(s, civ), Math.max(-100, g0 + OFFENCE.gw));
      if (r.step === 2) {
        const e = s.st.queue.slice(queued0).find((q) => q.cause && q.cause[1] === 'c' + civ);
        assert.ok(e, 'the ambush is a raid caused by that civ');
        assert.equal(e.arriveTick, Math.ceil((s.tick + OFFENCE.ambushH * H1) / H1) * H1);
      }
      if (r.step === 3) { assert.ok(P.siegeCivs(s).includes(civ)); if (F.GOODWILL_IDS.includes(fac) || fac[0] === 'c') assert.ok(gwCiv(s, civ) <= OFFENCE.siegeGw); }
      s.tick += H1;
    }
    assert.deepEqual(steps, [1, 2, 3, 3]);
    assert.equal(s.st.queue.slice(queued0).filter((q) => q.cause && q.cause[1] === 'c' + civ).length, 1, 'one ambush only');
    // an acceptable good still trades with a civ that refuses others
    const v = T.arrive(s, 'clothier'); v.fac = fac;
    assert.equal(T.checkTrade(s, { visitId: v.id, buy: [], sell: [] }).refused.length, 0);
  } finally { setPeoples2(null); }
});

test('breaking an oath costs -30 with that civ and -10 with every other civ, and writes an Annals event', () => {
  setPeoples2(true);
  try {
    const { s, R } = hold();
    const civ = contact(s, R)[0];
    assert.ok(P.swearOath(s, civ));
    assert.ok(P.sworn(s, civ));
    const keys = new Map();
    for (const c of R.tables.civs) if (c.fell === null) { const f = F.factionOfCiv(s, c.id); if (!keys.has(f)) keys.set(f, c.id); }
    const before = new Map([...keys].map(([f]) => [f, F.goodwill(s, f)]));
    const ann0 = legendRecords(s).length, legend0 = (s.legend || '').length;
    assert.ok(P.breakOath(s, civ));
    assert.equal(P.sworn(s, civ), false);
    assert.ok(s.col.every((c) => c.thoughts.some((t) => t[0] === 'oath_broken')), 'the hold is ashamed (v0.12.3)');
    const clamp = (v) => Math.max(-100, Math.min(100, v));
    const own = F.factionOfCiv(s, civ);
    let others = 0;
    for (const [f, g] of before) {
      const tracked = F.GOODWILL_IDS.includes(f) || f[0] === 'c';   // ashfang and pilgrims have no goodwill row (G7)
      if (!tracked) continue;
      if (f === own) assert.equal(F.goodwill(s, f), clamp(g + OATH.breakGw), `${f} (oath civ)`);
      else { assert.equal(F.goodwill(s, f), clamp(g + OATH.everyGw), f); others++; }
    }
    assert.ok(others >= 3, `${others} other civs`);
    assert.ok((s.legend || '').length > legend0 && legendRecords(s).length >= ann0, 'an Annals event');
    assert.equal(P.breakOath(s, civ), false, 'an oath breaks once');
    // a failed demand of a sworn civ breaks its oath too
    const c2 = contact(s, R).find((id) => id !== civ);
    P.swearOath(s, c2);
    const g2 = gwCiv(s, c2), d = P.makeDemand(s, P.DEMAND_ROW.synod_coal, c2);
    P.resolveDemand(s, d, false);
    assert.equal(P.sworn(s, c2), false);
    const own2 = F.factionOfCiv(s, c2);
    if (F.GOODWILL_IDS.includes(own2) || own2[0] === 'c') assert.equal(gwCiv(s, c2), clamp(clamp(g2 + DEMANDS[d.row].gw[1]) + OATH.breakGw));
  } finally { setPeoples2(null); }
});

test("a demand's deadline passes into a goodwill change exactly once (failed, met, felled trees, a levy)", () => {
  setPeoples2(true);
  try {
    const { s, R } = hold();
    const civ = contact(s, R).find((id) => ['c', 'g'].includes(F.factionOfCiv(s, id)[0]) && Math.abs(gwCiv(s, id)) < 60);   // a c<n> or Gutterkin civ off the clamp: the legacy envoys never ask for them
    assert.ok(civ !== undefined, 'a c<n> civ in reach');
    const run = (days) => { const end = s.tick + days * D1, seen = []; let g = gwCiv(s, civ); for (s.tick = Math.ceil(s.tick / H1) * H1; s.tick < end; s.tick += H1) { T.tradeSystem(s); const n = gwCiv(s, civ); if (n !== g) { seen.push([s.tick, n - g]); g = n; } } return seen; };
    s.st.letters = [];
    // coins, none in the hold: failed, once, at the deadline
    const row = DEMANDS[P.DEMAND_ROW.crown_tithe];
    const d = P.makeDemand(s, P.DEMAND_ROW.crown_tithe, civ);
    const ch = run(row.days + 6);
    assert.equal(ch.length, 1, JSON.stringify(ch));
    assert.equal(ch[0][0], Math.ceil(d.until / H1) * H1);
    assert.equal(ch[0][1], row.gw[1]);
    assert.ok(!P.dipRec(s).open.includes(d), 'resolved and removed');
    assert.equal(P.resolveDemand(s, d), null, 'resolving again changes nothing');
    // goods, in the stockpile: met, the coal is taken
    const [x, y] = stockpile(s);
    spawn(s, 'coal', null, 0, 50, x, y);
    const rc = DEMANDS[P.DEMAND_ROW.synod_coal], d2 = P.makeDemand(s, P.DEMAND_ROW.synod_coal, civ);
    const ch2 = run(rc.days + 3);
    assert.equal(ch2.length, 1, JSON.stringify(ch2)); assert.equal(ch2[0][1], rc.gw[0]);
    assert.equal(T.stockCount(s, { k: 'coal' }), 50 - rc.n);
    assert.equal(P.dipRec(s).hist.filter((h) => h[1] === civ).length, 2);
    void d2;
    // felling: the tile hook counts surface trees cut while the demand is open
    const rf = DEMANDS[P.DEMAND_ROW.wardens_fell], d3 = P.makeDemand(s, P.DEMAND_ROW.wardens_fell, civ);
    const oak = plantCode('oak');
    for (let k = 0, n = 0; n <= rf.n && k < W * H; k++) { setPlant(s, k, oak, 255); setPlant(s, k, 0, 0); n++; }
    assert.equal(d3.cnt, rf.n + 1);
    const ch3 = run(rf.days + 1);
    assert.equal(ch3.length, 1); assert.equal(ch3[0][1], rf.gw[1]);
    // a levy: Send takes the best fighter away; at the deadline goodwill moves once, and they come home or die
    const lv = DEMANDS[P.DEMAND_ROW.liege_levy];
    while (s.col.filter((c) => !c.hp.dead).length < 5) spawnColonist(s, generateColonist(s, {}), s.col[0].x >> 5, s.col[0].y >> 5);
    const n0 = s.col.length, pick = P.levyPick(s, lv);
    assert.ok(pick, 'someone can be spared');
    const melee0 = level(pick, 'melee');
    {
      const d4 = P.makeDemand(s, P.DEMAND_ROW.liege_levy, civ);
      assert.equal(d4.until, -1, 'a levy waits for its letter');
      assert.ok(P.answerLevy(s, d4.id, true));
      assert.equal(s.col.length, n0 - 1);
      const ch4 = run(lv.days + 1);
      assert.equal(ch4.length, 1); assert.equal(ch4[0][1], lv.gw[0]);
      assert.equal(P.dipRec(s).away.length, 0);
      const back = s.col.find((c) => c.id === pick.id);
      if (back) assert.equal(level(back, 'melee'), Math.min(20, melee0 + lv.melee), 'home with more Melee');
      else assert.ok(/fell while serving/.test(s.legend || ''), 'or died far away, in the Annals');
      console.log(`  levy: ${pick.name} ${back ? 'came home' : 'died'}`);
      // Refuse: failed now, once
      const d5 = P.makeDemand(s, P.DEMAND_ROW.liege_levy, civ), g5 = gwCiv(s, civ);
      assert.equal(P.answerLevy(s, d5.id, false), false);
      assert.equal(gwCiv(s, civ), Math.max(-100, g5 + lv.gw[1]));
      assert.equal(P.answerLevy(s, d5.id, false), false);
      assert.equal(gwCiv(s, civ), Math.max(-100, g5 + lv.gw[1]), 'once');
    }
  } finally { setPeoples2(null); }
});

test('the hourly step makes demands and oath offers on its own, and is deterministic', () => {
  setPeoples2(true);
  try {
    const sum = () => {
      const { s } = hold({ seed: 'W45-run' });
      for (const c of s.col) void c;
      const end = s.tick + 120 * D1;
      for (s.tick = Math.ceil(s.tick / H1) * H1; s.tick < end; s.tick += H1) {
        T.tradeSystem(s);
        for (const l of (s.st.letters || []).slice()) if (l.data && (l.data.k === 'oathOffer' || l.data.k === 'levy')) applyCommand(s, { t: 'letter', id: l.id, choice: 0 });
      }
      return { dip: P.dipRec(s), factions: s.colony.factions, stand: s.realm.stand };
    };
    const a = sum(), b = sum();
    assert.deepEqual(a, b);
    assert.ok(a.dip.hist.length + a.dip.open.length >= 2, `demands made: ${a.dip.hist.length} judged, ${a.dip.open.length} open`);
    console.log(`  120 days: ${a.dip.hist.length} demands judged (${a.dip.hist.filter((h) => h[3]).length} met), ${a.dip.oaths.length} oaths sworn, ${a.dip.broken.length} broken`);
  } finally { setPeoples2(null); }
});

test('realm-less holds and PEOPLES2-off realm holds never touch diplomacy (legacy rows draw for draw)', () => {
  const runHold = (p2, realm) => {
    setPeoples2(p2);
    try {
      const { s } = hold({ realm, seed: 'W45-legacy' });
      const end = s.tick + 60 * D1;
      for (s.tick = Math.ceil(s.tick / H1) * H1; s.tick < end; s.tick += H1) T.tradeSystem(s);
      return JSON.stringify({ c: s.colony, st: s.st, next: s.next, rng: s.rng });
    } finally { setPeoples2(null); }
  };
  assert.equal(runHold(true, false), runHold(false, false), 'realm-less: identical with PEOPLES2 on and off');
  const off = runHold(false, true);
  assert.equal(JSON.parse(off).c.trade.dip, undefined, 'PEOPLES2 off: no record in a realm hold');
});

test('the record survives a save and load mid-levy, and the loaded hold continues identically', async () => {
  setPeoples2(true);
  try {
    const { s } = hold({ seed: 'W45-save' });
    const civ = P.contactCivs(s)[0].id;
    while (s.col.filter((c) => !c.hp.dead).length < 5) spawnColonist(s, generateColonist(s, {}), s.col[0].x >> 5, s.col[0].y >> 5);
    const d = P.makeDemand(s, P.DEMAND_ROW.liege_levy, civ);
    assert.ok(P.answerLevy(s, d.id, true));
    P.swearOath(s, civ);
    const L = await loadBlob(saveBlobSync(s));
    L.rt.realm = s.rt.realm;   // the decoded record (9.3 step 5)
    assert.deepEqual(L.colony.trade.dip, s.colony.trade.dip);
    const step = (x) => { const end = x.tick + 12 * D1; for (x.tick = Math.ceil(x.tick / H1) * H1; x.tick < end; x.tick += H1) T.tradeSystem(x); };
    step(s); step(L);
    assert.deepEqual(L.colony.trade.dip, s.colony.trade.dip);
    assert.equal(L.col.length, s.col.length);
    assert.equal(P.dipRec(L).away.length, 0, 'the levy came home (or fell) in both');
  } finally { setPeoples2(null); }
});

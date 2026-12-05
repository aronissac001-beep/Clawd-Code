// City C3.5 (EMBERCROWN-CITY.md 5.5, H16; owner M): the Moot and the Speaker.
//   node --test tools/tests/moot.test.mjs
// Oracle: seats by largest remainder sum to the seat count; without a Moot electThane is unchanged (hash); a
// two-thirds law fails at 15/24. Also: the Moot sits at 30 adults and rises below; the Speaker is chosen by seats;
// Marshal's Rule silences it; bargains swing one circle; a hold with no polity record runs nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { hash32 } from '../../js/game/core/rand.js';
import { RULES } from '../../js/data/city/circles.js';
import * as P from '../../js/game/people/colonists.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import * as L from '../../js/game/city/laws.js';
import * as M from '../../js/game/city/moot.js';
import * as O from '../../js/game/colony/offices.js';
import { spawn, destroy } from '../../js/game/work/items.js';

installSim({ stage: '2', reset: true, checks: false });
installCity();
M.installMoot();

const SK = (id) => SKILL_IDS.indexOf(id);
function hold(pop, seed = 1) {
  const s = foundColony({ seed: `MOOT:${seed}`, name: 'Moot Hold', w: 128, d: 20 });
  const hb = s.bld[s.colony.hearth.id];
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
/** Circles formed (days 1-2), the book made (day 3 dawn), the Moot stepped on day 3. */
function political(pop = 48, seed = 1) {
  const s = hold(pop, seed);
  C.ensurePolity(s);
  for (let d = 1; d <= 2; d++) { at(s, d, C.DAY_HOUR); C.circlesSystem(s); M.mootSystem(s); }
  at(s, 3, L.DAWN_HOUR); L.lawsSystem(s);
  return s;
}
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

test('seats: largest remainder sums to the seat count (12, 24, 36; random weights)', () => {
  assert.equal(M.seatsFor(29), 0); assert.equal(M.seatsFor(30), 12); assert.equal(M.seatsFor(89), 12);
  assert.equal(M.seatsFor(90), 24); assert.equal(M.seatsFor(180), 36);
  const s = political(48, 1);
  assert.ok(M.mootSits(s), 'the Moot sits at 48 adults');
  assert.equal(M.mootRec(s).total, 12);
  assert.equal(sum(s.colony.polity.seats), 12);
  for (const t of [12, 24, 36]) assert.equal(sum(M.splitSeats(s, t)), t, `split ${t}`);
  // the split is largest remainder of the power shares
  const act = C.activeCircles(s), want = C.normalise(act.map((c) => c.pw), 24), got = M.splitSeats(s, 24);
  act.forEach((c, k) => assert.equal(got[c.id] | 0, want[k], c.id));
  for (let i = 0; i < 500; i++) {
    const n = 1 + (hash32('w', i) % 25), ws = Array.from({ length: n }, (_, k) => hash32('w', i, k) % 1000);
    for (const t of [12, 24, 36]) {
      const out = C.normalise(ws, t);
      assert.equal(out.reduce((a, b) => a + b, 0), t);
      const S = ws.reduce((a, b) => a + b, 0);
      if (S > 0) out.forEach((v, k) => assert.ok(Math.abs(v - (ws[k] * t) / S) < 1, 'within one seat of the quota'));
    }
  }
  const big = political(95, 2);
  assert.equal(M.mootRec(big).total, 24);
  assert.equal(sum(big.colony.polity.seats), 24);
});

test('without a Moot electThane is unchanged (hash)', () => {
  const run = () => {
    const s = hold(20, 3);
    for (let h = 0; h < 3 * 24; h++) { at(s, Math.floor(h / 24), h % 24); O.officesSystem(s); }
    return { s, id: (O.electThane(s) || {}).id, hash: stateHash(s), name: O.officeName(s, 'thane') };
  };
  O.setMootHooks(null);
  const a = run();
  M.installMoot();
  const b = run();
  assert.equal(b.id, a.id); assert.equal(b.hash, a.hash); assert.equal(b.name, 'Thane');
  // a polity record but under 30 adults: still no Moot, electThane is the legacy choice
  const s = political(24, 4);
  assert.equal(M.mootSits(s), false);
  const viaHook = O.electThane(s);
  O.setMootHooks(null);
  assert.equal(O.electThane(s).id, viaHook.id);
  M.installMoot();
  // no polity record: the Moot's system does nothing
  const q = hold(40, 5); at(q, 4, C.DAY_HOUR); const h = stateHash(q);
  M.mootSystem(q);
  assert.equal(q.colony.polity, undefined); assert.equal(stateHash(q), h);
});

test('a two-thirds law fails at 15/24 and passes at 16/24', () => {
  assert.equal(M.carries(15, 24, 'twothirds'), false);
  assert.equal(M.carries(16, 24, 'twothirds'), true);
  assert.equal(M.carries(12, 24, 'majority'), false);
  assert.equal(M.carries(13, 24, 'majority'), true);
  const setup = (yesSeats) => {
    const s = political(95, 6);
    const st = new Map(L.stancesOn(s, 'rule', 'guilds'));
    const pro = [...st].filter(([, v]) => v > 0).map(([c]) => c), con = [...st].filter(([, v]) => v < 0).map(([c]) => c);
    assert.ok(pro.length && con.length, 'guilds back the Guild Council, the Commons oppose it');
    const seats = {};
    pro.forEach((c, k) => { seats[c] = Math.floor(yesSeats / pro.length) + (k < yesSeats % pro.length ? 1 : 0); });
    con.forEach((c, k) => { seats[c] = Math.floor((24 - yesSeats) / con.length) + (k < (24 - yesSeats) % con.length ? 1 : 0); });
    s.colony.polity.seats = Object.fromEntries(Object.keys(seats).sort().filter((k) => seats[k] > 0).map((k) => [k, seats[k]]));
    M.mootRec(s).total = 24;
    return s;
  };
  const f = setup(15), r = L.proposeLaw(f, 'rule', 'guilds');
  assert.equal(r.ok, false); assert.equal(r.vote.yes, 15); assert.equal(r.vote.no, 9); assert.equal(r.vote.pass, false);
  assert.ok(L.cooldownLeft(f, 'rule') > 0, 'a failed law waits');
  const p = setup(16), r2 = L.proposeLaw(p, 'rule', 'guilds');
  assert.equal(r2.ok, true); assert.equal(r2.vote.yes, 16);
});

test('the Speaker is chosen by seats; the Thane is titled Speaker; Marshal\'s Rule silences the Moot', () => {
  const s = political(48, 7);
  const sp = M.electSpeaker(s);
  assert.ok(sp, 'a Speaker candidate');
  assert.equal(O.holders(s).thane, sp.id, 'the first sitting chooses at once');
  assert.equal(O.officeName(s, 'thane'), M.SPEAKER_TITLE);
  // the winner is the top-regard member of the circles holding the most seats
  const votes = new Map();
  for (const [cid, n] of M.seatsOf(s)) {
    let best = null, bv = -Infinity;
    for (const id of C.membersOf(s, cid)) { const c = s.col.find((x) => x.id === id); const v = O.summedOpinion(s, c); if (v > bv) { bv = v; best = c; } }
    if (best) votes.set(best.id, (votes.get(best.id) || 0) + n);
  }
  assert.equal(votes.get(sp.id), Math.max(...votes.values()));
  // Marshal's Rule: silent
  L.ensureBook(s).cur.rule = 'marshal';
  assert.equal(M.mootSpeaks(s), false);
  assert.equal(M.mootVote(s, { law: 'justice', opt: 'harsh', need: 'majority' }), null);
  assert.equal(M.electSpeaker(s), null);
  assert.equal(O.officeName(s, 'thane'), 'Thane');
});

test('bargains swing one circle for one vote; the Moot rises below 30 adults after the dissolve days', () => {
  const s = political(48, 8);
  const [cid] = M.seatsOf(s)[0];
  s.items.forEach((it, id) => { if (it && it.k === 'coins') destroy(s, id); });
  assert.equal(M.bargain(s, cid, 'gift').ok, false, 'no coins');
  const hb = s.bld[s.colony.hearth.id];
  spawn(s, 'coins', null, 0, 200, hb.x + 2, hb.y + 2, { z: hb.z });
  assert.equal(M.bargain(s, cid, 'gift').ok, true);
  const left = s.items.reduce((n, it) => n + (it && it.k === 'coins' ? it.n : 0), 0);
  assert.equal(200 - left, Math.max(M.GIFT_MIN, M.GIFT_COINS * s.colony.polity.seats[cid]), 'the gift is paid from stock');
  const v = M.mootVote(s, { law: 'justice', opt: 'harsh', need: 'majority' });
  assert.equal(v.blocs.find((b) => b[0] === cid)[2], 1, 'the swung circle votes yes');
  assert.equal(M.mootRec(s).swing, null, 'one vote only');
  assert.equal(M.bargain(s, cid, 'office').ok, true);
  assert.equal(M.mootRec(s).owed.length, 1);
  // determinism: the same vote, the same result
  const a = political(48, 9), b = political(48, 9);
  assert.deepEqual(M.mootVote(a, { law: 'justice', opt: 'lenient', need: 'majority' }), M.mootVote(b, { law: 'justice', opt: 'lenient', need: 'majority' }));
  // rising: kill adults down to 25
  const live = s.col.filter((c) => !c.hp.dead).sort((x, y) => y.id - x.id);
  for (const c of live.slice(0, live.length - 25)) c.hp.dead = true;
  let d = 4;
  for (; d < 4 + RULES.dissolveDays; d++) { at(s, d, C.DAY_HOUR); C.circlesSystem(s); M.mootSystem(s); assert.ok(M.mootSits(s), `still sits on day ${d}`); }
  at(s, d, C.DAY_HOUR); C.circlesSystem(s); M.mootSystem(s);
  assert.equal(M.mootSits(s), false); assert.equal(sum(s.colony.polity.seats), 0);
});

test('daily step < 1 ms at 200 (desktop)', () => {
  const s = political(200, 10);
  const t0 = performance.now();
  for (let d = 4; d < 24; d++) { at(s, d, C.DAY_HOUR); M.mootDay(s); }
  const per = (performance.now() - t0) / 20;
  assert.ok(per < 1, `${per.toFixed(3)} ms`);
});

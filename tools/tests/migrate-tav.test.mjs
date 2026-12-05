// Step T.6 (docs/TAVERN.md 5 "Old taverns convert"; owner K): sub-record migration 'tav' (js/game/colony/migrate-tav.js)
// through core/state.js runSubMigrations, on the save fixtures made before stage T (the three W7 fixtures of v0.5.0 and
// v6-t-tavern, a v0.5.1 hold with a tavern hall, its guests and a pending petition): each tavern hall becomes 1 location
// with its guests bound and no letter lost; a hold with no tavern hall is not touched (no record, same hash); the
// migration is off while TAVERN is off, idempotent, survives a reload; a converted petition answers through `request`
// (yes: they join; Not now: their stay ends as a guest's); nobody becomes keeper silently.
//   node --test tools/tests/migrate-tav.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim } from '../../js/game/core/setup.js';
import { loadBlob, saveBlob } from '../../js/game/save/colonysave.js';
import { embeddedRealmOf } from '../../js/game/save/realmstore.js';
import { decodeRecord } from '../../js/game/realm/record.js';
import { runSubMigrations, subMigrations, stateHash, checkState } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { tick } from '../../js/game/core/sim.js';
import { sendLetter } from '../../js/game/threat/letters.js';
import { hallsOf, arrive, visitorsOf, visitorById } from '../../js/game/colony/visitors.js';
import { officeOf } from '../../js/game/colony/offices.js';
import { migrateTav, oldTaverns, keeperPick } from '../../js/game/colony/migrate-tav.js';
import * as FLAGS from '../../js/game/core/flags.js';

const DAY = 14400;
const ALL = { flags: { ARRIVALS: true, TAVERN: true } }, NO_TAV = { flags: { ARRIVALS: true, TAVERN: false } };
const FIX = (n) => new URL(`../fixtures/${n}.ecsave`, import.meta.url);
async function load(name) {
  installSim({ stage: '2' });
  const bytes = new Uint8Array(readFileSync(FIX(name)));
  const s = await loadBlob(bytes);
  const rec = await embeddedRealmOf(bytes);
  if (rec && s.realm) s.rt.realm = await decodeRecord(rec);
  return s;
}
const letterIds = (s) => (s.st.letters || []).map((l) => l.id).sort((a, b) => a - b);

test('T.6 the tav row is registered under TAVERN, after the arrivals rows; TAVERN is on', () => {
  const rows = subMigrations();
  const t = rows.find((r) => r.id === 'tav');
  assert.ok(t, 'registered');
  assert.equal(t.flag, 'TAVERN');
  assert.ok(rows.findIndex((r) => r.id === 'tav') > rows.findIndex((r) => r.id === 'st.v'), 'after st.v');
  assert.equal(FLAGS.TAVERN, true);
});

for (const name of ['v5-w7-day120', 'v5-w7-siege', 'v5-w7-noworld', 'v6-t-tavern']) {
  test(`T.6 ${name}: each tavern hall becomes 1 location, guests bound, no letter lost; no hall: untouched`, { skip: existsSync(FIX(name)) ? false : 'fixture missing' }, async () => {
    // reference: the same load under the arrivals rows only (TAVERN off)
    const ref = await load(name);
    runSubMigrations(ref, NO_TAV);
    const refHash = stateHash(ref);
    const s = await load(name);
    const halls = oldTaverns(s).map((h) => ({ ...h }));
    const guests = visitorsOf(s).filter((v) => v.hall === 'tavern').map((v) => v.id);
    const letters = letterIds(s);
    const changed = runSubMigrations(s, ALL);
    assert.equal(checkState(s).length, 0, 'state valid');
    if (!halls.length) {
      assert.ok(!changed.includes('tav'), 'no tavern hall: the row does nothing');
      assert.equal(s.colony.tav, undefined, 'no record');
      assert.equal(stateHash(s), refHash, 'hash identical to the arrivals-only load');
      return;
    }
    assert.ok(changed.includes('tav'));
    const t = s.colony.tav;
    assert.equal(t.locs.length, halls.length, 'one location per tavern hall');
    halls.forEach((h, k) => { assert.equal(s.rt.room[t.locs[k].at], h.room, 'anchored in its hall'); assert.equal(t.locs[k].tier, 0, 'Taproom'); });
    for (const id of guests) { const v = visitorById(s, id); assert.ok(v && Number.isInteger(v.loc) && t.locs.some((l) => l.id === v.loc), `guest ${id} bound`); assert.equal(v.room, -1, 'on a bench'); }
    const after = letterIds(s);
    for (const id of letters) assert.ok(after.includes(id), `letter ${id} kept`);
    for (const l of t.locs) assert.equal(l.keeper, null, 'nobody assigned silently');
    // idempotent, and a reload keeps it
    assert.deepEqual(runSubMigrations(s, ALL), []);
    const s2 = await loadBlob(await saveBlob(s));
    if (s.rt.realm) s2.rt.realm = s.rt.realm;
    assert.deepEqual(runSubMigrations(s2, ALL), []);
    assert.equal(stateHash(s2), stateHash(s));
  });
}

test('T.6 TAVERN off: the row never runs', async () => {
  const s = await load('v5-w7-day120');
  assert.ok(oldTaverns(s).length > 0);
  assert.ok(!runSubMigrations(s, NO_TAV).includes('tav'));
  assert.equal(s.colony.tav, undefined);
});

/** v5-w7-day120 with two legacy guests at its tavern hall, each with a pending petition letter (as askToStay). */
async function withPetitions() {
  const s = await load('v5-w7-day120');
  runSubMigrations(s, NO_TAV);
  const h = hallsOf(s).find((x) => x.id === 'tavern');
  const vs = [arrive(s, 'tavern', h.first, 'traveller'), arrive(s, 'tavern', h.first, 'bard')];
  for (const v of vs) { const l = sendLetter(s, 'choice', { title: 'A visitor asks to stay', text: `${v.name} asks to stay.`, choices: ['Let them stay', 'Not now'], deflt: 1, hours: 48, data: { k: 'petition', visitorId: v.id } }); v.asked = l.id; }
  return { s, vs };
}

test('T.6 a converted petition: bound guest, letter kept (same id), answered by `request`: yes joins, Not now ends the request', async () => {
  const { s, vs } = await withPetitions();
  const before = letterIds(s), n0 = s.col.filter((c) => c && !c.hp.dead).length;
  assert.ok(migrateTav(s));
  assert.deepEqual(letterIds(s), before, 'no letter lost or added (no tap stand: no keeper letter)');
  const [a, b] = vs.map((v) => visitorById(s, v.id));
  for (const v of [a, b]) { assert.equal(v.loc, s.colony.tav.locs[0].id); assert.equal(v.req, v.asked, 'the petition is the request'); }
  const la = s.st.letters.find((l) => l.id === a.req);
  assert.equal(la.data.k, 'tavpet'); assert.deepEqual(la.data.buttons, ['yes', 'notnow']); assert.equal(la.data.req, 'work');
  const log = [];
  const r1 = applyCommand(s, { t: 'request', visitorId: a.id, button: 'yes' }, log);
  assert.ok(r1.ok, r1.reason);
  assert.equal(visitorById(s, a.id), null, 'a joined');
  assert.ok(s.col.some((c) => c && c.id === a.id && !c.hp.dead), 'a is a colonist');
  assert.equal(s.col.filter((c) => c && !c.hp.dead).length, n0 + 1);
  const r2 = applyCommand(s, { t: 'request', visitorId: b.id, button: 'notnow' }, log);
  assert.ok(r2.ok, r2.reason);
  const vb = visitorById(s, b.id);
  assert.ok(vb, 'b stays a guest for now');
  assert.equal(vb.req, -2, 'request done');
  assert.equal(vb.asked, -2, 'petition refused');
  // b leaves on its day (the guest rules), never stuck
  const until = s.tick + (Math.max(0, vb.leave - Math.floor(s.tick / DAY)) + 2) * DAY;
  while (s.tick < until && visitorById(s, b.id)) tick(s);
  assert.equal(visitorById(s, b.id), null, 'b went home');
  assert.equal(checkState(s).length, 0);
});

test('T.6 an unanswered converted petition takes its default (Not now) when its time runs out', async () => {
  const { s, vs } = await withPetitions();
  migrateTav(s);
  const v = visitorById(s, vs[0].id), l = s.st.letters.find((x) => x.id === v.req);
  while (s.tick <= l.until + 600) tick(s);
  assert.ok(!s.st.letters.some((x) => x.id === l.id), 'expired');
  const w = visitorById(s, vs[0].id);
  if (w) assert.equal(w.req, -2);
});

test('T.6 keeper: with a tap stand a one-time letter proposes the best Social colonist with no office; Yes appoints them', async () => {
  const s = await load('v5-w7-day120');
  runSubMigrations(s, NO_TAV);
  const c = keeperPick(s);
  assert.ok(c && !officeOf(s, c.id));
  // a tap stand beside a brewery (the add-on; T.2 tavern.js tapStand): place one on a free tile touching it
  const { addBuilding } = await import('../../js/game/core/apply.js');
  const { benchHasRule } = await import('../../js/game/work/addons.js');
  const { idx } = await import('../../js/game/core/grid.js');
  let br = s.bld.find((b) => b && b.def === 'brewery' && b.st === 'done');
  assert.ok(br, 'the fixture has a brewery');
  let ok = false;
  for (const [dx, dy] of [[-1, 0], [0, -1], [3, 0], [0, 3], [2, 0], [0, 2], [1, 0], [0, 1]]) {
    const x = br.x + dx, y = br.y + dy, i = idx(x, y, br.z | 0);
    if (s.rt.occ[i] >= 0) continue;
    const ts = addBuilding(s, 'tap_stand', x, y, 0, null, { st: 'done', z: br.z | 0 });
    s.tick++;   // the add-on memo is per tick
    if (benchHasRule(s, br, 'tavernService')) { ok = true; break; }
    ts.st = 'bp';
  }
  assert.ok(ok, 'a tap stand beside the brewery');
  assert.ok(migrateTav(s));
  const l = s.st.letters.find((x) => x.data && x.data.k === 'tavkeeper');
  assert.ok(l, 'keeper letter');
  assert.equal(s.colony.tav.locs[0].keeper, null);
  assert.ok(applyCommand(s, { t: 'letter', id: l.id, choice: 0 }, []).ok);
  assert.equal(s.colony.tav.locs[0].keeper, c.id);
  assert.equal(s.st.letters.filter((x) => x.data && x.data.k === 'tavkeeper').length, 0, 'one-time');
});

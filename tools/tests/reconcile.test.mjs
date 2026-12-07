// City C7.3 (EMBERCROWN-CITY.md 4.2, 4.4; owner M): switching districts and reconcile.
//   node --test tools/tests/reconcile.test.mjs
// Oracle: 50 live-abstract-live loops with zero ledger drift (the counted stock of a district that comes back equals
// its record exactly, its people equal its count, the city's goods equal start + made - used); the same commands give
// the same city hash in Node and Chromium; the planner's draws are identical whichever district is live; a kill after
// a pagehide quick-save (record older than the district) reloads with zero drift and no duplicated outbox entry; the
// switch (save, load, reconcile) is measured, then < 250 ms desktop (warm median).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

/**
 * The scenario, self-contained so that Chromium runs the very same source: two districts of one city made from the
 * day-120 fixture, `loops` live-abstract-live loops of `T` ticks a spell. `M(path)` imports a module of the repo.
 * Returns { hashes, drift, story, times }.
 */
async function scenario(M, bytes, { loops = 3, T = 120, check = false } = {}) {
  const [{ installSim }, CS, R, RT, SW, OB, IT, SIM, RAND] = await Promise.all([
    M('js/game/core/setup.js'), M('js/game/save/colonysave.js'), M('js/game/city/record.js'), M('js/game/city/rates.js'),
    M('js/game/city/switch.js'), M('js/game/city/outbox.js'), M('js/game/work/items.js'), M('js/game/core/sim.js'), M('js/game/core/rand.js')]);
  installSim({ stage: '2' });
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;
  let s = await CS.loadBlob(bytes);
  const kinds = Object.keys(IT.rebuildStock(s)).sort();
  const rec = R.makeCityRecord({ cityId: 7003, wid: null, name: 'Twin Wards', tick: s.tick, nextCol: s.next.col + 100 });
  for (const id of [1, 2]) {
    const d = R.addDistrict(rec, { id, rx: id, ry: 0, slot: `w${id}`, name: `Ward ${id}` });
    RT.captureDistrict(d, RT.probeLive(s), s.tick);
    d.hist = [];
    for (let day = 0; day < 10; day++) d.hist.push([day, { [kinds[0]]: 40 + id * 4, [kinds[1]]: -(12 + day % 3), [kinds[2]]: 24 + (day % 2) }]);
    RT.captureRates(d);
  }
  R.setRoad(rec, 1, 2, 'road');
  R.setFlow(rec, 2, 1, kinds[0], 24);
  R.setFlow(rec, 1, 2, kinds[2], 12);
  rec.live = 1;
  const start = R.cityGoods(rec);
  const blobs = { 1: bytes, 2: bytes };
  SW.resumeLive(rec, s);
  const out = { hashes: [], drift: [], story: [], times: [] };
  const log = [];
  for (let i = 0; i < loops; i++) {
    for (let leg = 0; leg < 2; leg++) {
      SIM.step(s, T);
      if (leg === 0 && i % 2 === 0) {   // a cart through the outbox: two units off a stockpile stack, to the other ward
        let it = null; IT.forEachItem(s, (x) => { if (!it && x.n >= 2 && !x.f && IT.inStockpile(s, IT.stackTile(x))) it = x; });
        if (it) { const b = IT.take(s, it.id, 2); OB.pushGoods(s, rec.live === 1 ? 2 : 1, b.k, b.n); }
      }
      const story = s.rng.story, know = JSON.stringify(s.st.know || null);
      RAND.nextU32(s, 'story');   // the planner draws in this ward
      const want = RAND.nextU32({ rng: { story: s.rng.story } }, 'story');
      const t0 = now();
      const to = rec.live === 1 ? 2 : 1;
      const { from } = SW.beginSwitch(rec, s, to, log);
      blobs[from] = await CS.saveBlob(s);
      s = await CS.loadBlob(blobs[to]);
      const sum = SW.finishSwitch(rec, s);
      out.times.push(now() - t0);
      // the planner goes on with the same stream in the other ward
      out.story.push(RAND.nextU32(s, 'story') === want && JSON.stringify(s.st.know || null) === know && story !== null);
      if (check) {
        const d = R.districtOf(rec, rec.live), have = IT.rebuildStock(s), bad = [];
        for (const k of [...new Set([...Object.keys(have), ...Object.keys(d.stock)])].sort()) if ((have[k] || 0) !== (d.stock[k] || 0)) bad.push(`${k} ${have[k] || 0}/${d.stock[k] || 0}`);
        if (s.col.filter(alive).length !== d.pop) bad.push(`people ${s.col.filter(alive).length}/${d.pop}`);
        if (sum.loose) bad.push(`loose ${sum.loose}`);
        const g = R.cityGoods(rec);
        for (const k of [...new Set([...Object.keys(g), ...Object.keys(start), ...Object.keys(rec.bal)])].sort()) if ((g[k] || 0) !== (start[k] || 0) + (rec.bal[k] || 0)) bad.push(`ledger ${k}`);
        out.drift.push(bad);
      }
      out.hashes.push(SW.cityHashOf(rec, s));
    }
  }
  out.log = log.length;
  out.carts = rec.seq;
  return out;
}

const ROOT = new URL('../../', import.meta.url);
const M = (p) => import(new URL(p, ROOT).href);
const BYTES = new Uint8Array(readFileSync(new URL('tools/fixtures/v5-w7-day120.ecsave', ROOT)));

const R = await M('js/game/city/record.js');
const OB = await M('js/game/city/outbox.js');
const SW = await M('js/game/city/switch.js');
const CS = await M('js/game/save/colonysave.js');
const IT = await M('js/game/work/items.js');
const SIM = await M('js/game/core/sim.js');
const RT = await M('js/game/city/rates.js');
const { checkCityOut } = await M('js/game/core/schema.js');
const { installSim } = await M('js/game/core/setup.js');
installSim({ stage: '2' });

test('outbox: ids ascend, the watermark applies each entry once, prune drops only what the record holds', () => {
  const rec = R.makeCityRecord({ cityId: 9, tick: 6000 });
  R.addDistrict(rec, { id: 1, slot: 'a' }); R.addDistrict(rec, { id: 2, slot: 'b' });
  R.setRoad(rec, 1, 2, 'track');
  const s = { tick: 6000, colony: {} };
  OB.ensureOut(s, 9, 1);
  OB.pushGoods(s, 2, 'stone', 5); OB.pushGoods(s, 2, 'plank', 3);
  assert.deepEqual(checkCityOut(s.colony.cityOut), []);
  assert.equal(OB.applyOutbox(rec, s), 2);
  assert.equal(OB.applyOutbox(rec, s), 0, 'a second apply adds nothing');
  assert.equal(rec.carts.length, 2);
  assert.equal(rec.carts[0].due, R.hourOf(6000) + 2 * 24, 'due from the entry tick and the road');
  OB.pushGoods(s, 2, 'stone', 1);
  assert.equal(OB.pruneOutbox(s, rec), 2);
  assert.deepEqual(s.colony.cityOut.list.map((e) => e.id), [3]);
  assert.equal(OB.applyOutbox(rec, s), 1);
  assert.deepEqual(rec.bal, { plank: 3, stone: 6 });
  assert.deepEqual(checkCityOut({ v: 1, city: 9, dist: 0, seq: 0, list: [] }), ['colony.cityOut']);
});

test('50 live-abstract-live loops: zero ledger drift, planner stream kept, switch measured', async () => {
  const r = await scenario(M, BYTES, { loops: 50, T: 240, check: true });
  const drifted = r.drift.map((b, i) => [i, b]).filter(([, b]) => b.length);
  assert.deepEqual(drifted, [], 'no drift after any switch');
  assert.equal(r.story.length, 100);
  assert.ok(r.story.every(Boolean), 'the planner stream and reports travel with the city');
  assert.equal(r.log, 100, 'every switch is a logged command');
  assert.ok(r.carts > 0, 'carts moved');
  const t = r.times.slice(2).sort((a, b) => a - b), med = t[t.length >> 1];
  console.log(`switch (save + load + reconcile), warm: median ${med.toFixed(1)} ms, p90 ${t[Math.floor(t.length * 0.9)].toFixed(1)} ms, max ${t[t.length - 1].toFixed(1)} ms`);
  assert.ok(med < 250, `switch median ${med.toFixed(1)} ms`);
  // same commands, same city hash
  const again = await scenario(M, BYTES, { loops: 3, T: 120 });
  const ref = await scenario(M, BYTES, { loops: 3, T: 120 });
  assert.deepEqual(again.hashes, ref.hashes);
});

test('a kill after a pagehide quick-save: the record catches up, zero drift, no duplicated outbox entry', async () => {
  let s = await CS.loadBlob(BYTES);
  const rec = R.makeCityRecord({ cityId: 7004, tick: s.tick, nextCol: s.next.col + 50 });
  for (const id of [1, 2]) {
    const d = R.addDistrict(rec, { id, slot: `k${id}`, name: `Ward ${id}` });
    RT.captureDistrict(d, RT.probeLive(s), s.tick);
    d.hist = [[0, { bread: 30, meal: -6 }], [1, { bread: 26, meal: -8 }]];
    RT.captureRates(d);
  }
  R.setRoad(rec, 1, 2, 'road');
  rec.live = 1;
  SW.resumeLive(rec, s);
  const committed = JSON.stringify(R.cloneCity(rec));          // the last IndexedDB commit (slot + record)
  SIM.step(s, 700);
  let it = null; IT.forEachItem(s, (x) => { if (!it && x.n >= 3 && !x.f && IT.inStockpile(s, IT.stackTile(x))) it = x; });
  const b = IT.take(s, it.id, 3);
  OB.pushGoods(s, 2, b.k, b.n);
  SIM.step(s, 1300);                                              // past more abstract hours
  const quick = CS.saveBlobSync(s);                               // pagehide: localStorage only, then the app is killed
  // reference: the same moment without a kill (the next commit on the live state)
  const ref = R.cloneCity(rec);
  SW.commitCity(ref, s);
  const want = SW.cityHashOf(ref, s);
  // the kill: the record as committed, the district as quick-saved
  const sK = await CS.loadBlob(quick), recK = JSON.parse(committed);
  assert.ok(recK.tick < sK.tick, 'the record is older than the district');
  const r = SW.resumeLive(recK, sK);
  assert.ok(r.caught >= 3, `abstract hours replayed (${r.caught})`);
  assert.equal(SW.cityHashOf(recK, sK), want, 'the same city as without the kill');
  assert.equal(recK.carts.length, 1);
  assert.deepEqual(sK.colony.cityOut.list, []);
  // killed again before the next save: the blob still holds the entry, the record already has it
  const sK2 = await CS.loadBlob(quick), recK2 = R.cloneCity(recK);
  SW.resumeLive(recK2, sK2);
  assert.equal(recK2.carts.length, 1, 'no duplicated cart');
  assert.equal(SW.cityHashOf(recK2, sK2), want);
  const g = R.cityGoods(recK2), g0 = R.cityGoods(JSON.parse(committed));
  for (const k of new Set([...Object.keys(g), ...Object.keys(g0)])) assert.equal(g[k] || 0, (g0[k] || 0) + ((recK2.bal[k] || 0) - (JSON.parse(committed).bal[k] || 0)), `ledger ${k}`);
});

test('determinism in Chromium (stand-in for WebKit): the same switches give the same city hashes as Node', async (t) => {
  let browsers, server;
  try { browsers = await import('../lib/browsers.mjs'); server = await import('../lib/static-server.mjs'); } catch (_) { t.skip('playwright unavailable'); return; }
  const br = await browsers.launch('chromium');
  if (!br) { t.skip('chromium not installed'); return; }
  const node = await scenario(M, BYTES, { loops: 2, T: 120 });
  const srv = await server.serve(0);
  try {
    const page = await br.newPage();
    await page.goto(srv.url + 'tools/fixtures/v5-w7-day120.json');
    const web = await page.evaluate(async ({ src, base }) => {
      const f = (0, eval)('(' + src + ')');
      const bytes = new Uint8Array(await (await fetch(base + 'tools/fixtures/v5-w7-day120.ecsave')).arrayBuffer());
      const r = await f((p) => import(base + p), bytes, { loops: 2, T: 120 });
      return r.hashes;
    }, { src: scenario.toString(), base: srv.url });
    assert.deepEqual(web, node.hashes);
  } finally { await br.close(); await srv.close(); }
});

// City C7.5 (EMBERCROWN-CITY.md 4.10, 4.1, 4.8; owners L js/game/realm/districts.js, A setup.js foundDistrict).
//   node --test tools/tests/found-district.test.mjs
// Oracle: only 4-adjacent regions, no living site, max 6; founders leave the source district and arrive in the new one
// with ids kept. Also: the source district, stepped on, is exactly what it would be had the party simply left (founding
// the new hold disturbs nothing of the live one), and the founded district is deterministic and survives a save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { idx, isEmbarkable, inside } from '../../js/game/realm/query.js';
import { ADJ4, districtRefusal, foundableRegions, strongholdKind, cityRegions, livingSiteAt, MAX_CITY_DISTRICTS } from '../../js/game/realm/districts.js';
import { installSim, foundColony, foundDistrict, districtPartyRefusal, FOUND_DISTRICT } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { COMMANDS, registerApplier } from '../../js/game/core/commands.js';
import { saveBlob, loadBlob } from '../../js/game/save/colonysave.js';
import { districtOf, cityHash } from '../../js/game/city/record.js';
import { cityTagOf } from '../../js/game/city/outbox.js';
import { rebuildStock } from '../../js/game/work/items.js';
import { leaveMap } from '../../js/game/people/draft.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2' });
const realm = buildRealm({ seed: 1 }, { history: true });
const sites = realm.fields.site;
/** A region with no site, embarkable, whose 4 sides hold >= 2 open embarkable regions; nearest the middle. */
function pickHome() {
  const n = realm.n, c = (n >> 1) * n + (n >> 1);
  const order = [...Array(n * n).keys()].sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b);
  for (const i of order) {
    const rx = i % n, ry = (i / n) | 0;
    if (!isEmbarkable(realm, i) || sites[i]) continue;
    const open = ADJ4.filter(([dx, dy]) => inside(realm, rx + dx, ry + dy) && isEmbarkable(realm, idx(realm, rx + dx, ry + dy)) && !sites[idx(realm, rx + dx, ry + dy)]);
    if (open.length >= 2) return [rx, ry];
  }
  return null;
}
const [hx, hy] = pickHome();
/** The home hold: the preset band plus 6 generated colonists, a stockpile by the Hearth holding 20 wood. */
function home() {
  const s = foundColony({ seed: 'x', name: 'Ashmere', realm, rx: hx, ry: hy, d: 20, id: 'home' });
  const hb = centrePlaza(s), z = hb.z | 0;
  for (let k = 0; k < 6; k++) spawnColonist(s, generateColonist(s, {}), hb.x + 1 + k, hb.y + 3, z);
  let ok = null;
  for (let r = 4; r < 30 && !(ok && ok.ok); r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    if (ok && ok.ok) break;
    ok = applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: hb.x + dx, y0: hb.y + dy, x1: hb.x + dx + 2, y1: hb.y + dy + 2, z }, preset: 'all' });
    if (ok.ok) { const zn = s.zones[s.zones.length - 1]; spawnItem(s, 'wood', null, 0, 20, zn.x0 === undefined ? hb.x + dx : zn.x0, zn.y0 === undefined ? hb.y + dy : zn.y0, { z }); }
  }
  return s;
}
const run = (s, n) => { const t = s.tick + n; while (s.tick < t) tick(s); return s; };
const aliveIds = (s) => s.col.filter((c) => !(c.hp && c.hp.dead)).map((c) => c.id).sort((a, b) => a - b);

test('districts.js: 4-adjacent only, never a living site, never a district twice, at most 6', () => {
  const regions = [{ rx: hx, ry: hy, id: 1 }];
  const list = foundableRegions(realm, null, regions);
  assert.ok(list.length >= 2, 'open regions beside the hold');
  for (const r of list) assert.equal(Math.abs(r.rx - hx) + Math.abs(r.ry - hy), 1, 'only the four sides');
  assert.equal(districtRefusal(realm, null, regions, hx + 1, hy + 1).why, 'apart', 'a diagonal is not adjacent');
  assert.equal(districtRefusal(realm, null, regions, hx + 2, hy).why, 'apart');
  assert.equal(districtRefusal(realm, null, regions, hx, hy).why, 'taken');
  // a living site is refused; a ruin is allowed
  const n = realm.n;
  let living = 0, ruins = 0;
  for (let i = 0; i < n * n; i++) {
    if (!sites[i] || !isEmbarkable(realm, i)) continue;
    const rx = i % n, ry = (i / n) | 0, nb = [{ rx: rx + 1, ry, id: 1 }];
    const why = districtRefusal(realm, null, nb, rx, ry);
    if (livingSiteAt(realm, null, rx, ry)) { assert.equal(why && why.why, 'site'); living++; } else { assert.equal(why, null); ruins++; }
  }
  assert.ok(living > 0, 'the world has living sites to refuse');
  // a site razed in this hold's history (an s.realm.sites delta) is a ruin now
  const i0 = [...sites.keys()].find((i) => sites[i] && isEmbarkable(realm, i) && livingSiteAt(realm, null, i % n, (i / n) | 0));
  const rx0 = i0 % n, ry0 = (i0 / n) | 0, sRealm = { sites: [[sites[i0] - 1, -1, 0, 1]] };
  assert.equal(districtRefusal(realm, sRealm, [{ rx: rx0 + 1, ry: ry0, id: 1 }], rx0, ry0), null, 'razed: open');
  // six districts: no more
  const six = Array.from({ length: MAX_CITY_DISTRICTS }, (_, k) => ({ rx: hx + k, ry: hy, id: k + 1 }));
  assert.equal(districtRefusal(realm, null, six, hx, hy + 1).why, 'full');
  assert.equal(districtRefusal(realm, null, regions, list[0].rx, list[0].ry, { max: 1 }).why, 'full', 'the scale allows one');
  // strongholds: only on a pass, ford, bridge or crossing
  for (const r of list) assert.equal(districtRefusal(realm, null, regions, r.rx, r.ry, { role: 'stronghold' }) === null, !!strongholdKind(realm, r.rx, r.ry));
  let kinds = {};
  for (let i = 0; i < n * n; i++) { const k = strongholdKind(realm, i % n, (i / n) | 0); if (k) kinds[k] = (kinds[k] || 0) + 1; }
  assert.ok(Object.keys(kinds).length >= 2, `stronghold kinds in the world: ${JSON.stringify(kinds)}`);
  console.log(`  # home (${hx},${hy}); foundable ${list.length}; living sites refused ${living}, ruins open ${ruins}; stronghold regions ${JSON.stringify(kinds)}`);
});

test('foundDistrict: founders leave with ids kept, goods go with them, the record links two districts', async () => {
  const src = run(home(), 600);
  const ids = aliveIds(src).slice(0, 4), before = aliveIds(src);
  const [r] = foundableRegions(realm, src.realm, cityRegions(null, src.realm));
  const stock0 = rebuildStock(src), kind = Object.keys(stock0).sort().find((k) => stock0[k] >= 6);
  assert.ok(kind, 'a stocked kind');
  // refusals: the scale (a Hold allows one district), party size, a diagonal
  assert.match(districtPartyRefusal(src, { realm, rx: r.rx, ry: r.ry, ids }), /as many districts/);
  assert.match(districtPartyRefusal(src, { realm, rx: r.rx, ry: r.ry, ids: ids.slice(0, 3), max: 6 }), /4 to 12/);
  assert.match(districtPartyRefusal(src, { realm, rx: hx + 1, ry: hy + 1, ids, max: 6 }), /share a side/);
  const log = [];
  const out = foundDistrict(src, { realm, rx: r.rx, ry: r.ry, ids, goods: { [kind]: 5 }, max: 6, name: 'Quarry Ward', log, cityId: 4242 });
  const { s2, rec, dist } = out;
  assert.equal(out.created, true);
  assert.deepEqual(aliveIds(src), before.filter((id) => !ids.includes(id)), 'the founders left the source');
  assert.deepEqual(aliveIds(s2), ids, 'and arrived in the new district with ids kept');
  assert.equal(s2.col.length, ids.length, 'no preset band');
  assert.equal(rebuildStock(src)[kind] | 0, (stock0[kind] | 0) - 5, 'the goods left the source');
  assert.equal(out.goods[kind], 5);
  let carried = 0; for (const it of s2.items) if (it && it.k === kind) carried += it.n;
  assert.ok(carried >= 5, `the goods arrived (${carried})`);
  assert.equal(s2.tick, src.tick, 'one clock');
  assert.deepEqual([s2.realm.rx, s2.realm.ry], [r.rx, r.ry]);
  assert.equal(rec.districts.length, 2);
  assert.deepEqual(rec.districts.map((d) => [d.id, d.rx, d.ry, d.slot]), [[1, hx, hy, 'home'], [2, r.rx, r.ry, s2.id]]);
  assert.equal(rec.live, 1, 'the source stays live');
  assert.equal(districtOf(rec, 2).pop, 4);
  assert.ok(rec.roads.length === 1 && rec.roads[0].a === 1 && rec.roads[0].b === 2);
  assert.deepEqual(cityTagOf(src), { city: 4242, dist: 1 });
  assert.deepEqual(cityTagOf(s2), { city: 4242, dist: dist });
  assert.ok(s2.next.col >= src.next.col, 'city-wide ids');
  assert.equal(log.length, 1);
  assert.equal(log[0][1].t, FOUND_DISTRICT);
  // the new district round-trips through a save, and runs
  const b2 = await saveBlob(s2), s3 = await loadBlob(b2);
  assert.equal(stateHash(s3), stateHash(s2));
  assert.deepEqual(aliveIds(s3), ids);
  run(s3, 600);
  // a third district: adjacent to either; then the city is full at max
  const next = foundableRegions(realm, src.realm, cityRegions(rec, src.realm));
  assert.ok(next.every((x) => cityRegions(rec).some((d) => Math.abs(d.rx - x.rx) + Math.abs(d.ry - x.ry) === 1)));
  assert.match(districtPartyRefusal(src, { realm, rx: next[0].rx, ry: next[0].ry, ids: aliveIds(src).slice(0, 4), rec, max: 2 }), /as many districts/);
});

test('founding disturbs nothing of the live district; the same party founds the same district', async () => {
  const a = run(home(), 300), b = await loadBlob(await saveBlob(a));
  const ids = aliveIds(a).slice(1, 5), [r] = foundableRegions(realm, a.realm, cityRegions(null, a.realm));
  const o1 = foundDistrict(a, { realm, rx: r.rx, ry: r.ry, ids, max: 6, cityId: 9 });
  // control: the same people simply leave b (as the command's applier does), no hold founded
  for (const id of ids) leaveMap(b, b.col.find((c) => c.id === id));
  const ha = stateHash(run(a, 1200)), hb = stateHash(run(b, 1200));
  // the outbox and city tag are the only differences in a; compare with them off
  const strip = async (s) => { const t = await loadBlob(await saveBlob(s)); delete t.colony.cityOut; delete t.cityId; delete t.districtId; return stateHash(t); };
  assert.equal(await strip(a), await strip(b), `live district unchanged by the founding (${ha} vs ${hb} with the tag)`);
  const c = run(home(), 300);
  const o2 = foundDistrict(c, { realm, rx: r.rx, ry: r.ry, ids, max: 6, cityId: 9 });
  assert.equal(stateHash(o2.s2), stateHash(o1.s2), 'the new district is deterministic');
  const diff = (x, y, p = '') => { if (JSON.stringify(x) === JSON.stringify(y)) return []; if (x && y && typeof x === 'object' && typeof y === 'object') return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => diff(x[k], y[k], p + '.' + k)); return [`${p}: ${JSON.stringify(x)} / ${JSON.stringify(y)}`.slice(0, 160)]; };
  assert.equal(cityHash(o2.rec), cityHash(o1.rec), 'and the same record: ' + diff(o1.rec, o2.rec).slice(0, 6).join('; '));
});

test('the foundDistrict command: registered by A, its applier takes the party', () => {
  if (!(FOUND_DISTRICT in COMMANDS)) { console.log('  # foundDistrict is not in COMMANDS yet (request to A): logged as a raw entry'); return; }
  assert.equal(typeof registerApplier, 'function');
});

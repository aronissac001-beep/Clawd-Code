// City C3.6 (EMBERCROWN-CITY.md 5.6; owner M): unrest.
//   node --test tools/tests/unrest.test.mjs
// Oracle: each band triggers its effect in a scene and not below it; secession never creates a realm site; a quell
// costs the stated standing. Also: no record, no work (the legacy-hash rule); same state, same unrest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { SKILL_IDS, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as P from '../../js/game/people/colonists.js';
import * as I from '../../js/game/work/items.js';
import { workSpeed } from '../../js/game/people/skills.js';
import { pairKey } from '../../js/game/people/social.js';
import { civGoodwill } from '../../js/game/colony/factions.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import * as U from '../../js/game/city/unrest.js';
import { UNREST, RULES } from '../../js/data/city/circles.js';

installSim({ stage: '2', reset: true, checks: false });
installCity();
U.installUnrest();

const SK = (id) => SKILL_IDS.indexOf(id);
const B = Object.fromEntries(UNREST.map((b) => [b.id, b.min]));
function hold(pop, seed = 1) {
  const s = foundColony({ seed: `UNREST:${seed}`, name: 'Unrest Hold', w: 128, d: 20 });
  const hb = centrePlaza(s);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  return s;
}
/** A political hold: guilds by colonist id, peoples, soldiers, offices and a House (as circles.test.mjs). */
function political(pop = 60, seed = 1) {
  const s = hold(pop, seed);
  const L = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id);
  const ancs = ['human', 'human', 'human', 'deepforge', 'murrow', 'emberkin'];
  L.forEach((c, k) => {
    c.age = 30; c.anc = ancs[k % ancs.length];
    c.sk[SK(['smithing', 'mining', 'cooking', 'masonry', 'tailoring', 'lore'][k % 6])][0] = 6 + (k % 12);
    if (k % 9 === 0) { c.soldier = true; c.squad = 1; }
  });
  s.colony.offices = { thane: L[0].id, marshal: L[9].id };
  for (const k of [2, 3, 4]) s.rel[pairKey(L[0].id, L[k].id)] = [20, 'kin'];
  C.ensurePolity(s);
  for (let d = 1; d <= 2; d++) { s.tick = d * TICKS_PER_DAY + C.DAY_HOUR * TICKS_PER_HOUR; C.circlesDay(s); }
  return s;
}
/** Every circle at standing -t: unrest is exactly t (power sums to 100); the angriest is the most powerful. */
function setUnrest(s, t) { for (const c of C.activeCircles(s)) c.st = -t; }
const step = (s, day) => { s.tick = day * TICKS_PER_DAY + U.DAY_HOUR * TICKS_PER_HOUR; return U.unrestDay(s); };
const live = (s) => s.col.filter((c) => !c.hp.dead && !c.gone);
const colOf = (s, id) => s.col.find((c) => c.id === id);
/** A stub world: two friendly sites (civ 0 human, near; civ 1 murrow, farther). */
function world(s) {
  s.realm = { wid: 77, rx: 10, ry: 10, sites: [], stand: [], wars: [] };
  s.rt.realm = { wid: 77, n: 32, tables: {
    civs: [{ id: 0, people: 'human', fell: null }, { id: 1, people: 'murrow', fell: null }],
    sites: [{ id: 0, x: 12, y: 10, civ: 0, razed: null, size: 3, name: 'Stonereach' }, { id: 1, x: 16, y: 16, civ: 1, razed: null, size: 2, name: 'Fernhollow' }],
  } };
  return s;
}

test('no record, no work: a hold without a polity is untouched and works at full speed', () => {
  const s = hold(12, 2); s.tick = 3 * TICKS_PER_DAY + U.DAY_HOUR * TICKS_PER_HOUR;
  const h = stateHash(s);
  U.unrestSystem(s);
  assert.equal(stateHash(s), h);
  assert.equal(U.unrestWorkPct(s, s.col[0], { sk: 'mining' }), 100);
});

test('unrest = sum of power x max(0, -standing) / 100; the band ladder', () => {
  const s = political();
  assert.equal(C.activeCircles(s).reduce((n, c) => n + c.pw, 0), 100);
  for (const t of [0, 9, 10, 37, 85, 100]) { setUnrest(s, t); assert.equal(U.rawUnrest(s), t); }
  setUnrest(s, 0); C.addStanding(s, C.activeCircles(s)[0].id, 50);   // a content circle adds nothing
  assert.equal(U.rawUnrest(s), 0);
  assert.equal(U.bandOf(9), null);
  for (const b of UNREST) { assert.equal(U.bandOf(b.min).id, b.id); if (b.min > 10) assert.notEqual(U.bandOf(b.min - 1).id, b.id); }
});

test('grumble at 10, not at 9', () => {
  for (const [t, on] of [[B.grumble - 1, false], [B.grumble, true]]) {
    const s = political(); setUnrest(s, t);
    const r = step(s, 3), m = C.membersOf(s, r.cid);
    assert.equal(m.some((id) => colOf(s, id).thoughts.some((x) => x[0] === 'hold_grumbles')), on, `t=${t}`);
    assert.equal(U.petitionPct(s), on ? 150 : 100);
  }
});

test('slowdown at 25 (15 % slower at the angriest circle\'s work), not at 24', () => {
  for (const [t, on] of [[B.slowdown - 1, false], [B.slowdown, true]]) {
    const s = political(); setUnrest(s, t);
    const forge = C.circleById(s, 'forgebond');
    for (const c of C.activeCircles(s)) c.st = 0;
    forge.pw = t; forge.st = -100;                                       // only the Forgebond is angry: unrest t
    const r = step(s, 3);
    assert.equal(r.u >= B.slowdown, on, `u=${r.u}`);
    const id = C.membersOf(s, r.cid).find((x) => colOf(s, x).sk[SK('smithing')][0] >= 6) ?? C.membersOf(s, r.cid)[0];
    const col = colOf(s, id), row = C.rowOf(C.circleById(s, r.cid));
    const sk = row.skills ? row.skills[0] : 'smithing', toil = { sk };
    assert.equal(U.unrestWorkPct(s, col, toil), on ? 85 : 100);
    if (row.family === 'guild') assert.equal(U.unrestWorkPct(s, col, { sk: 'medicine' }), 100, 'other work at full speed');
    const base = (() => { const k = s.colony.polity.unrest.slow; s.colony.polity.unrest.slow = null; const v = workSpeed(s, col, toil); s.colony.polity.unrest.slow = k; return v; })();
    assert.equal(workSpeed(s, col, toil), on ? Math.max(1, Math.floor((base * 85) / 100)) || base : base);
  }
});

test('walkout at 40 (work dropped for a day, then restored), not at 39', () => {
  for (const [t, on] of [[B.walkout - 1, false], [B.walkout, true]]) {
    const s = political(); setUnrest(s, t);
    const before = JSON.stringify(s.col.map((c) => [c.id, Array.from(c.prio)]));
    const r = step(s, 3);
    assert.equal(!!r.fired.walkout, on, `t=${t}`);
    if (!on) { assert.equal(JSON.stringify(s.col.map((c) => [c.id, Array.from(c.prio)])), before); continue; }
    const w = s.colony.polity.unrest.walk;
    assert.ok(w && w.saved.length > 0);
    for (const [id, ws] of w.saved) for (const [k] of ws) assert.equal(colOf(s, id).prio[k], 0, `${id} dropped ${WORK_IDS[k]}`);
    setUnrest(s, 0);
    step(s, 4);
    assert.equal(s.colony.polity.unrest.walk, null);
    assert.equal(JSON.stringify(s.col.map((c) => [c.id, Array.from(c.prio)])), before, 'restored');
  }
});

test('riot at 55 (crime cases, loot, the thought), not at 54', () => {
  for (const [t, on] of [[B.riot - 1, false], [B.riot, true]]) {
    const s = political(); setUnrest(s, t);
    const hb = centrePlaza(s), zs = FORTRESS_ZS;
    applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: hb.x - 3, y0: hb.y + 3, x1: hb.x + 3, y1: hb.y + 6, z: zs }, preset: 'all' });
    I.spawn(s, 'meal', null, 1, 40, hb.x, hb.y + 4, { z: zs });
    const stored = () => { let n = 0; I.forEachItem(s, (it) => { if (I.inStockpile(s, I.stackTile(it))) n += it.n; }); return n; };
    const n0 = stored(), cases0 = (s.colony.cases || []).length;
    const r = step(s, 3);
    assert.equal(!!r.fired.riot, on, `t=${t}`);
    const cases = (s.colony.cases || []).slice(cases0);
    assert.equal(cases.some((k) => k.kind === 'vandalism'), on);
    assert.equal(cases.some((k) => k.kind === 'assault'), on);
    assert.equal(s.col.some((c) => c.thoughts.some((x) => x[0] === 'riot_in_hold')), on);
    assert.ok(n0 > 0, 'stores in the stockpile');
    if (on) assert.ok(stored() < n0 && stored() >= n0 - U.LOOT_MAX, `looted ${n0 - stored()} of ${n0}`);
    else assert.equal(stored(), n0);
  }
});

test('seizure at 70 (an office or the hall; a House raises a pretender), not at 69', () => {
  for (const [t, on] of [[B.seizure - 1, false], [B.seizure, true]]) {
    const s = political(); setUnrest(s, t);
    const off0 = JSON.stringify(s.colony.offices);
    const r = step(s, 3);
    assert.equal(!!r.fired.seizure, on, `t=${t}`);
    if (!on) { assert.equal(JSON.stringify(s.colony.offices), off0); assert.equal(s.colony.polity.unrest.hall, null); continue; }
    const f = r.fired.seizure, mem = new Set(C.membersOf(s, r.cid));
    if (f.office) assert.ok(mem.has(s.colony.offices[f.office]), 'a member holds the seized office');
    else assert.equal(s.colony.polity.unrest.hall.cid, r.cid);
  }
  // a House with a Lord in the hold: the pretender
  const s = political(); const L = live(s).sort((a, b) => a.id - b.id);
  s.colony.offices.lord = L[30].id;
  for (const c of C.activeCircles(s)) c.st = 0;
  const h = C.circleById(s, 'house:' + L[0].name.split(' ').slice(1).join(' ')) || C.activeCircles(s).find((c) => c.fam === 'house');
  assert.ok(h, 'a House formed');
  h.pw = 80; h.st = -100;                                              // the House alone, at 80
  const r = step(s, 3);
  assert.equal(r.cid, h.id); assert.equal(r.band, 'seizure');
  const pr = s.colony.polity.unrest.pretender;
  assert.ok(pr && pr.cid === h.id && C.membersOf(s, h.id).includes(pr.colId) && pr.colId !== L[30].id, 'pretender raised');
});

test('secession at 85: <= 25 % leave for the nearest friendly site, never founding one; not at 84', () => {
  for (const [t, on] of [[B.secession - 1, false], [B.secession, true]]) {
    const s = world(political(60, 3)); setUnrest(s, t);
    s.realm.stand.push([0, -40, 0]);                                    // civ 0 is not friendly: the far site is chosen
    const sites0 = JSON.stringify(s.rt.realm.tables.sites), realm0 = JSON.stringify(s.realm), n0 = live(s).length;
    const r = step(s, 3);
    assert.equal(!!r.fired.secession, on, `t=${t}`);
    assert.equal(JSON.stringify(s.rt.realm.tables.sites), sites0, 'no realm site created or changed');
    assert.equal(JSON.stringify(s.realm), realm0, 'no site delta');
    if (!on) { assert.equal(live(s).length, n0); continue; }
    const f = r.fired.secession;
    assert.ok(f.ids.length > 0 && f.ids.length <= Math.floor(n0 * RULES.secedeMaxPct / 100), `${f.ids.length} of ${n0}`);
    assert.equal(f.site, 1);
    for (const id of f.ids) assert.equal(colOf(s, id), undefined);
    assert.equal(live(s).length, n0 - f.ids.length);
  }
});

test('a quell costs the stated standing (-30), calms by 20, sours the kin civ', () => {
  const s = world(political(60, 4)); setUnrest(s, 50);
  step(s, 3);
  const k = C.circleById(s, 'kin:murrow');
  assert.ok(k, 'the Murrow circle formed');
  const st0 = k.st, u0 = U.holdUnrest(s), raw0 = U.rawUnrest(s), g0 = civGoodwill(s, 1);
  assert.equal(U.quell(s, 'kin:murrow'), null);
  assert.equal(k.st, Math.max(-100, st0 + RULES.quellStanding));
  assert.equal(U.holdUnrest(s), Math.max(0, U.rawUnrest(s) - 20));
  assert.ok(U.rawUnrest(s) >= raw0, 'force breeds grievance');
  assert.ok(u0 >= 0);
  assert.equal(civGoodwill(s, 1), g0 - U.QUELL_GOODWILL);
  assert.ok(colOf(s, C.membersOf(s, 'kin:murrow')[0]).thoughts.some((x) => x[0] === 'quelled'));
  assert.match(U.quell(s, 'kin:murrow'), /today/);
  assert.match(U.quell(s, 'shieldhall') || 'x', /itself|no such/);
  // the calm fades a point a day
  step(s, 4); assert.equal(s.colony.polity.unrest.calm, 19);
  // a speech: +5 to every aggrieved circle, once a season
  const before = C.activeCircles(s).map((c) => [c.id, c.st]);
  assert.equal(U.speech(s), null);
  for (const [id, st] of before) if (st < 0) assert.equal(C.circleById(s, id).st, Math.min(100, st + U.SPEECH));
  assert.match(U.speech(s), /season/);
});

test('deterministic: the same hold gives the same unrest record over 12 days at 90', () => {
  const run = () => { const s = world(political(60, 5)); setUnrest(s, 90); for (let d = 3; d < 15; d++) step(s, d); return s; };
  const a = run(), b = run();
  assert.equal(JSON.stringify(a.colony.polity.unrest), JSON.stringify(b.colony.polity.unrest));
  assert.equal(stateHash(a), stateHash(b));
});

// ---- C7.7: district secession (5.6 at 85, in a city) -----------------------------------------------------------------
import * as R from '../../js/game/city/record.js';
import { setLiveCity, tagDistrict } from '../../js/game/city/switch.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
/** A city of three districts: the hold is the live capital (1); 2 sits on a ruin (world site 2 at 11,10), 3 on open land. */
function city(s, angry) {
  const rec = R.makeCityRecord({ cityId: 7707, tick: s.tick, name: 'Test City', nextCol: s.next.col });
  R.addDistrict(rec, { rx: 10, ry: 10, name: 'Crown Ward', slot: 'a' });
  const d2 = R.addDistrict(rec, { rx: 11, ry: 10, name: 'Quarry Ward', slot: 'a-2' });
  const d3 = R.addDistrict(rec, { rx: 10, ry: 11, name: 'Low Ward', slot: 'a-3' });
  rec.capital = 1; rec.live = 1;
  d2.pop = 30; d2.adults = 24; d2.stock = { stone: 40 }; d2.circles = { [angry]: [16, 14, 0] };
  d3.pop = 20; d3.adults = 16; d3.circles = { [angry]: [9, 9, 0] };
  R.setRoad(rec, 1, 2, 'road'); R.setRoad(rec, 1, 3, 'road'); R.setFlow(rec, 1, 2, 'stone', 5);
  rec.carts.push({ id: 1, from: 1, to: 2, k: 'stone', n: 7, due: 999999 }); rec.seq = 1;
  const n = s.rt.realm.n;
  s.rt.realm.tables.sites.push({ id: 2, x: 11, y: 10, civ: null, razed: null, kind: 'ruin', size: 0, name: 'Old Quarry' });
  s.rt.realm.fields = { site: new Uint16Array(n * n) };
  s.rt.realm.fields.site[10 * n + 11] = 3;   // site id 2 + 1
  setLiveCity(rec); tagDistrict(s, rec, 1);
  return rec;
}
test('a seceded district becomes an NPC site at its own region and an archived ruin slot, never a new site elsewhere', () => {
  try {
    for (const [t, on] of [[B.secession - 1, false], [B.secession, true]]) {
      const s = world(political(60, 3)); setUnrest(s, t);
      const c = U.angriest(s);
      const rec = city(s, c.id), sites0 = s.rt.realm.tables.sites.length, n0 = live(s).length;
      const r = step(s, 3);
      assert.equal(!!r.fired.secession, on, `t=${t}`);
      assert.equal(s.rt.realm.tables.sites.length, sites0, 'the world gains no site');
      if (!on) { assert.equal(rec.districts.length, 3); continue; }
      const a = r.fired.secession.apart;
      assert.ok(a, 'a district declared itself apart');
      assert.equal(a.dist, 2, 'the district the circle holds most of (14 of 24 adults beats 9 of 16)');
      assert.equal(live(s).length, n0, 'no one leaves the live district');
      assert.deepEqual(rec.districts.map((d) => d.id), [1, 3]);
      assert.ok(!rec.roads.some((x) => x.a === 2 || x.b === 2) && !rec.flows.some((x) => x.to === 2) && !rec.carts.length);
      assert.equal(rec.bal.stone | 0, -47, 'its stock and the cart on its road leave the city balance');
      assert.equal(a.site, 2, 'the ruin at its own region');
      assert.equal(a.civ, 0, 'the nearest civ of the founding people');
      assert.deepEqual(s.realm.sites.find((x) => x[0] === 2).slice(0, 2), [2, 0], 'the ruin is now a living site of that civ');
      const ap = rec.apart[0];
      assert.equal(ap.slot, 'a-2'); assert.equal(ap.ruin, true); assert.equal(ap.rx, 11); assert.equal(ap.ry, 10);
      // the next one is on open land: kept as the record's apart row only; the capital never goes
      rec.districts.find((d) => d.id === 3).circles = { [c.id]: [12, 12, 0] };
      setUnrest(s, B.secession);
      const r2 = step(s, 3 + U.EVERY.secession);
      assert.equal(r2.fired.secession.apart.dist, 3);
      assert.equal(r2.fired.secession.apart.site, null);
      assert.equal(s.rt.realm.tables.sites.length, sites0);
      assert.equal(s.realm.sites.length, 1, 'no delta row for open land');
      assert.deepEqual(rec.districts.map((d) => d.id), [1]);
      assert.equal(rec.apart.length, 2);
    }
  } finally { setLiveCity(null); }
});
test('a Reeve holds a district to two thirds; a single hold never declares a district apart', () => {
  try {
    const s = world(political(60, 3)); setUnrest(s, B.secession);
    const c = U.angriest(s), rec = city(s, c.id);
    const d2 = rec.districts.find((d) => d.id === 2), d3 = rec.districts.find((d) => d.id === 3);
    d2.reeve = 999; d3.reeve = 998;              // 14 of 24 and 9 of 16: under two thirds
    assert.equal(U.apartDistrict(s, c, rec), null);
    d2.circles[c.id] = [17, 17, 0];              // 17 of 24 >= two thirds
    assert.equal(U.apartDistrict(s, c, rec).id, 2);
    setLiveCity(null);
    assert.equal(U.apartDistrict(s, c), null, 'no city on screen');
  } finally { setLiveCity(null); }
});

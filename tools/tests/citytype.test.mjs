// City C5.2 (EMBERCROWN-CITY.md 6.1, 6.4, H19-H21; owner M): city type scoring, hysteresis, cityMod and scale.
//   node --test tools/tests/citytype.test.mjs
// Oracle: 9 scripted holds each reach their intended type; a type never flips back and forth within 2 seasons; the score
// step (gather, score, apply) takes < 0.4 ms (desktop, warm median). Also: no record, no work (the legacy-hash rule);
// every mod is neutral without a type; scale rows by adults.
globalThis.location = globalThis.location || { search: '?citytype=1' };   // the signature rows' content gate (CITYTYPE is off until C5.6)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { centrePlaza } from '../../js/game/colony/centre.js';
const { installSim, foundColony } = await import('../../js/game/core/setup.js');
const { stateHash, runSubMigrations } = await import('../../js/game/core/state.js');
const { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } = await import('../../js/game/core/time.js');
const P = await import('../../js/game/people/colonists.js');
const { DOMAINS } = await import('../../js/game/colony/renown.js');
const CT = await import('../../js/game/city/citytype.js');
const SC = await import('../../js/game/city/scale.js');
const { RULES, CITY_MOD_KEYS, DATA } = await import('../../js/data/city/citytypes.js');

installSim({ stage: '2', reset: true, checks: false });
CT.installCityType();

const SEASON = DAYS_PER_SEASON * TICKS_PER_DAY;
function hold(pop, seed) {
  const s = foundColony({ seed: `CITYTYPE:${seed}`, name: 'Type Hold', w: 64, d: 20 });
  const hb = centrePlaza(s);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  for (const c of s.col) c.age = 30;
  return s;
}
/** Shape hold s by a script: built [id, n, z?], peoples {anc: share of 20}, circles {key: [fam, pw]}, laws, renown, place. */
function script(s, sc) {
  const L = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id), hb = centrePlaza(s);
  let k = 0;
  for (const [anc, n] of Object.entries(sc.peoples)) for (let j = 0; j < n && k < L.length; j++) L[k++].anc = anc;
  let id = s.bld.length;
  for (const [def, n, z] of sc.built) for (let j = 0; j < n; j++) s.bld.push({ id: id++, def, st: 'done', x: hb.x, y: hb.y, z: z === undefined ? hb.z : z, mat: null, q: 0 });
  s.colony.polity = { v: 1, circles: Object.entries(sc.circles || {}).map(([row, [fam, pw]]) => ({ id: row, row, fam, low: -1, pw, st: 0, n: 5 })),
    book: { v: 2, cur: { ...(sc.laws || {}) }, pend: [], fx: {} } };
  s.colony.renown = { v: 1, pts: DOMAINS.map((d) => ((sc.renown || []).includes(d) ? 500 : 0)), known: (sc.renown || []).slice() };
  s.realm = Object.assign(s.realm || {}, { rx: 5, ry: 5, embark: sc.place || {} });
  return s;
}
const lvls = (id, n, from, to) => { const out = []; for (let z = from; z <= to; z++) out.push([id, n, z]); return out; };
const HOLDS = {
  deephall: { built: [['greatstair', 1], ['deephallnave', 1], ...lvls('headframe', 1, 2, 9), ['crypt', 2]], peoples: { deepforge: 12, murrow: 4, human: 4 },
    circles: { delvers: ['guild', 30], chiselry: ['guild', 15] }, renown: ['delving'], place: { massifPct: 44 } },
  fairstead: { built: [['markethall', 1], ['countinghouse', 1], ['tradepost', 2], ['mint', 1]], peoples: { human: 10, tarnfolk: 6, deepforge: 4 },
    circles: { shuttle: ['guild', 20], wheelwrights: ['guild', 15] }, laws: { trade: 'tariffs' }, renown: ['trade'],
    place: { river: { cls: 2 }, edges: { caravan: { n: 2, e: 2, s: 2, w: 1 } } } },
  shrinehold: { built: [['hightemple', 1], ['pilgrimsrest', 1], ['temple', 3], ['cathedral', 1]], peoples: { greyborn: 8, human: 8, deepforge: 4 },
    circles: { temple_hearth: ['temple', 40] }, laws: { rule: 'temple', faith: 'hearth', tithe: 'tenth' }, place: { blight: 18 } },
  bulwark: { built: [['wardkeep', 1], ['keep', 1], ['stonetower', 4], ['barracks', 2], ['ballista', 2]], peoples: { emberkin: 10, wendrel: 6, human: 4 },
    circles: { shieldhall: ['watch', 35] }, laws: { rule: 'marshal', militia: 'on' }, renown: ['arms'], place: { massifPct: 38 } },
  anvilseat: { built: [['greatforge', 1], ['blastfurnace', 2], ['cruciblefurnace', 1], ['jeweller', 1]], peoples: { kilnfolk: 10, human: 6, wendrel: 4 },
    circles: { forgebond: ['guild', 35] }, laws: { apprentices: 'on', monopoly: 'on' }, renown: ['smithing'], place: { ember: { pools: [5, 7] } } },
  breadhold: { built: [['granaryvault', 1], ['granary', 2], ['barn', 2], ['watermill', 1], ['windmill', 1], ['smokehouse', 2]], peoples: { sylvari: 10, murrow: 4, human: 6 },
    circles: { hearthbound: ['guild', 35] }, laws: { hours: 'rest' }, renown: ['growing'], place: { river: { cls: 2 }, climate: { rain: 150 }, soil: { clay: 20 } } },
  lanternhold: { built: [['greatscriptorium', 1], ['scriptorium', 2], ['observatory', 1], ['study', 3]], peoples: { greyborn: 10, lamplost: 4, human: 6 },
    circles: { lampwrights: ['guild', 35] }, laws: { apprentices: 'on' }, renown: ['lore'], place: { edges: { caravan: { n: 2, e: 1 } } } },
  chartertown: { built: [['moothall', 1], ['charterstone', 1], ['courtbench', 2], ['guildtable', 2]], peoples: { human: 6, murrow: 5, tarnfolk: 5, wendrel: 4 },
    circles: { 'kin:murrow': ['kin', 25], commons: ['commons', 30] }, laws: { rule: 'moot', gates: 'closed' }, place: { edges: { caravan: { n: 2, e: 2 } } } },
  havenhold: { built: [['hospice', 1], ['refugegate', 1], ['infirmary', 2], ['shrine', 2]], peoples: { lamplost: 6, tarnfolk: 6, sylvari: 4, human: 4 },
    circles: { commons: ['commons', 30], 'kin:lamplost': ['kin', 20] }, laws: { gates: 'open', justice: 'lenient', rule: 'band' }, place: { blight: 18 } },
};

test('9 scripted holds each reach their intended type (becoming after 1 season, held after 2)', () => {
  let k = 0;
  const out = {};
  for (const [want, sc] of Object.entries(HOLDS)) {
    const s = script(hold(20, ++k), sc);
    const rec = CT.ensureCity(s);
    const t0 = s.tick;
    s.tick = t0 + SEASON; CT.rollSeason(s);
    const bars = CT.typeBars(s).map((b) => `${b.id}:${b.score}`).join(' ');
    assert.equal(CT.becomingOf(s), want, `${want} becoming after one season; ${bars}`);
    assert.equal(CT.typeOf(s), null, `${want}: nothing held after one season`);
    s.tick = t0 + 2 * SEASON; CT.rollSeason(s);
    assert.equal(CT.typeOf(s), want, `${want} held after two seasons; ${bars}`);
    out[want] = rec.scores[CT.TYPE_IDS.indexOf(want)];
    // the mods of the held type read through cityMod; others neutral
    const row = DATA.citytype.find((r) => r.id === want);
    for (const key of CITY_MOD_KEYS) {
      const sec = rec.second ? (DATA.citytype.find((r) => r.id === rec.second).mods[key] | 0) : 0;
      assert.equal(CT.cityMod(s, key), (row.mods[key] | 0) + Math.trunc(sec / 2), `${want} ${key}`);
    }
    for (const w of row.world) assert.ok(CT.worldEffect(s, w));
    for (const sig of row.signature) assert.equal(CT.sigBoostPct(s, sig), RULES.sigBoostPct);
  }
  console.log('# primary scores', JSON.stringify(out));
});

test('hysteresis: a type never flips back and forth within 2 seasons (10,000 random seasons)', () => {
  let x = 12345;
  const rnd = () => { x = (x * 1103515245 + 12345) >>> 0; return x >>> 8; };
  const rec = { v: 1, season: 0, type: null, second: null, cand: null, candN: 0, low: 0, sc: null, scN: 0, slow: 0, scores: [], hist: [] };
  let sc = CT.TYPE_IDS.map(() => 30), changes = 0, types = new Set();
  // per slot: the value before the last change and when it changed. A change back to that value (A -> B -> A) must not
  // come within holdSeasons of the first; a change to a new held type needs holdSeasons as candidate (checked by count).
  const track = { type: { before: null, at: -99 }, second: { before: null, at: -99 } };
  for (let i = 0; i < 10000; i++) {
    sc = sc.map((v) => Math.max(0, Math.min(100, v + (rnd() % 31) - 15)));
    const prev = { type: rec.type, second: rec.second };
    CT.applyScores(rec, sc, i);
    for (const k of ['type', 'second']) {
      if (rec[k] === prev[k]) continue;
      if (rec[k] !== null && rec[k] === track[k].before) assert.ok(i - track[k].at >= RULES.holdSeasons, `${k} flipped back at ${i} after ${i - track[k].at}`);
      track[k] = { before: prev[k], at: i };
      if (k === 'type' && rec.type) { changes++; types.add(rec.type); }
    }
    assert.notEqual(rec.type && rec.type === rec.second, true, 'primary and secondary differ');
  }
  assert.ok(changes > 20 && types.size >= 5, `the walk exercised the rule (${changes} changes, ${types.size} types)`);
  // A held type keeps through one bad season and a challenger needs two leading seasons
  const r2 = { v: 1, type: 'bulwark', second: null, cand: 'bulwark', candN: 5, low: 0, sc: null, scN: 0, slow: 0, scores: [], hist: [] };
  const at = (id, v, base = 10) => CT.TYPE_IDS.map((t) => (t === id ? v : base));
  CT.applyScores(r2, at('fairstead', 70), 1);
  assert.equal(r2.type, 'bulwark', 'one season of a challenger does not flip');
  CT.applyScores(r2, at('bulwark', 70), 2);
  assert.equal(r2.type, 'bulwark');
  CT.applyScores(r2, at('fairstead', 70), 3); CT.applyScores(r2, at('fairstead', 70), 4);
  assert.equal(r2.type, 'fairstead', 'two leading seasons take it');
});

test('a held type is lost after 2 seasons below its threshold; no lead, no candidate', () => {
  const r = { v: 1, type: 'deephall', second: null, cand: null, candN: 0, low: 0, sc: null, scN: 0, slow: 0, scores: [], hist: [] };
  const flat = CT.TYPE_IDS.map(() => 20);
  CT.applyScores(r, flat, 1); assert.equal(r.type, 'deephall');
  CT.applyScores(r, flat, 2); assert.equal(r.type, null);
  const close = CT.TYPE_IDS.map(() => 45);   // all above threshold, none leads by 1.3x
  CT.applyScores(r, close, 3); assert.equal(r.cand, null);
});

test('no record, no work: the system leaves a hold without colony.city untouched; mods neutral', () => {
  const s = hold(10, 50);
  s.tick = 3 * SEASON + CT.HOUR * TICKS_PER_HOUR;
  const h = stateHash(s);
  CT.cityTypeSystem(s);
  assert.equal(s.colony.city, undefined);
  assert.equal(stateHash(s), h);
  for (const key of CITY_MOD_KEYS) assert.equal(CT.cityMod(s, key), 0);
  assert.equal(CT.cityMul(s, 'minePct'), 1);
  assert.deepEqual(runSubMigrations(s, { flags: { CITYTYPE: false } }).includes('city'), false);
  assert.deepEqual(runSubMigrations(s, { flags: { CITYTYPE: true, ARRIVALS: false, SCALE2: false, TAVERN: false, POLITY: false, ERAS2: false } }), ['city']);
  assert.ok(CT.cityOn(s));
});

test('the system rolls once a season at its hour, from the next season (10.3)', () => {
  const s = script(hold(20, 60), HOLDS.anvilseat);
  s.tick = 5 * SEASON + CT.HOUR * TICKS_PER_HOUR;
  const rec = CT.ensureCity(s);
  CT.cityTypeSystem(s); assert.equal(rec.hist.length, 0, 'not in the founding season');
  s.tick += SEASON; CT.cityTypeSystem(s); assert.equal(CT.becomingOf(s), 'anvilseat');
  s.tick += TICKS_PER_DAY; CT.cityTypeSystem(s); assert.equal(rec.candN, 1, 'once per season');
  s.tick += SEASON - TICKS_PER_DAY; CT.cityTypeSystem(s); assert.equal(CT.typeOf(s), 'anvilseat');
  assert.deepEqual(rec.hist.map((h) => h[1]), ['becoming', 'type']);
  // deterministic: the same script gives the same record
  const s2 = script(hold(20, 60), HOLDS.anvilseat);
  s2.tick = 5 * SEASON + CT.HOUR * TICKS_PER_HOUR; CT.ensureCity(s2);
  for (let i = 0; i < 2; i++) { s2.tick += SEASON; CT.cityTypeSystem(s2); }
  assert.deepEqual(s2.colony.city, rec);
});

test('score step < 0.4 ms (warm median, gather + score + apply) in a 60-person hold', () => {
  const s = script(hold(60, 70), HOLDS.fairstead);
  for (let j = 0; j < 400; j++) s.bld.push({ id: s.bld.length, def: 'palisade', st: 'done', x: 1, y: 1, z: s.bld[1] ? s.bld[1].z : 10, mat: null, q: 0 });
  CT.ensureCity(s);
  const t = [];
  for (let i = 0; i < 60; i++) { const a = performance.now(); CT.rollSeason(s); t.push(performance.now() - a); }
  t.sort((a, b) => a - b);
  const med = t[t.length >> 1];
  const rooms = (s.rt.rooms || []).filter((r) => r && r.roofed && (r.doors > 0 || r.built > 0)).length;
  console.log(`# score step median ${med.toFixed(3)} ms (${s.bld.length} structures, ${(s.rt.rooms || []).length} rooms, ${rooms} built)`);
  assert.ok(med < 0.4, `median ${med} ms`);
});

test('scale: rows by adults across the city; opens accumulate; the district hook adds', () => {
  assert.equal(SC.scaleForAdults(0).id, 'hold');
  assert.equal(SC.scaleForAdults(39).id, 'hold');
  assert.equal(SC.scaleForAdults(40).id, 'town');
  assert.equal(SC.scaleForAdults(90).id, 'city');
  assert.equal(SC.scaleForAdults(180).id, 'great');
  const s = hold(42, 80);
  s.col[0].age = 5;   // a child does not count
  assert.equal(SC.holdAdults(s), 41);
  assert.equal(SC.scaleOf(s).id, 'town');
  assert.ok(SC.scaleOpens(s, 'eraWorks'));
  assert.ok(!SC.scaleOpens(s, 'eraGearwork'));
  assert.deepEqual(SC.nextScale(s).next.id, 'city');
  assert.equal(SC.nextScale(s).need, 49);
  SC.setDistrictAdults(() => 50);
  assert.equal(SC.scaleOf(s).id, 'city');
  assert.ok(SC.scaleOpens(s, 'eraWorks') && SC.scaleOpens(s, 'mootChamber'));
  assert.equal(SC.districtsAllowed(s), 4);
  SC.setDistrictAdults(null);
  assert.equal(SC.gearworkCostPct(s), 0);
  // the record notes a scale change once
  CT.ensureCity(s);
  s.colony.city.scale = 'hold';
  s.tick += SEASON; const ch = CT.rollSeason(s);
  assert.ok(ch.some((c) => c[0] === 'scale' && c[1] === 'town'));
});

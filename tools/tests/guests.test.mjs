// Step T.4 (docs/TAVERN.md 2.6 reporting, 2.7, 2.8, 2.10): guests from the roads, requests, residents, tales, the
// festival venue and Tavern Night. Owners K (colony/visitors.js, festivals.js) and H (threat/arrivals.js, know.js).
//   node --test tools/tests/guests.test.mjs
// Oracle: every guest has src, path and why, and none comes from beyond the reported tier's reach; a tier unreported
// draws nothing new (Hall of Song built, no guest leaves, draw unchanged); each request appears only at its tier;
// residents never pass the population cap; every rumour mark names an existing realm row (1,000 random realms: 0
// invented); no tale changes realm tables except slayBeast; the festival venue picks the location.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField, findSite } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { installContent } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { idx } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { hash32 } from '../../js/game/core/rand.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { spawn } from '../../js/game/work/items.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { travelField } from '../../js/game/colony/caravans.js';
import { realmSites, liegeOf } from '../../js/game/threat/causes.js';
import { scheduleIncident } from '../../js/game/threat/storyteller.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { TAV, TIERS, REQUESTS } from '../../js/data/tavern.js';
import * as A from '../../js/game/threat/arrivals.js';
import * as K from '../../js/game/threat/know.js';
import * as V from '../../js/game/colony/visitors.js';
import * as F from '../../js/game/colony/festivals.js';
import * as TV from '../../js/game/colony/tavern.js';
import { setGuests2 } from '../../js/game/colony/guests.js';   // v0.9.3: the T.4 oracle pins the pre-GUESTS2 stay
import * as J from '../../js/game/colony/justice.js';
import { composeWork } from '../../js/game/colony/works.js';
import { headCount } from '../../js/game/people/family.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const REG = buildRegistry(ENTRIES);
const worlds = new Map();
const worldOf = (seed) => worlds.get(seed) || worlds.set(seed, buildRealm({ seed }, { history: true })).get(seed);
const embarkables = (R) => { const a = []; for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) a.push(i); return a; };
const fakeLoc = (s, tier = 0) => ({ id: 1, kind: 'tav', name: 'The Patient Ox', at: idx(centrePlaza(s).x, centrePlaza(s).y + 2, centrePlaza(s).z | 0),
  closed: false, rules: TV.defaultRules(), keeper: null, perf: [], rooms: [], renown: 0, tier, night: -1, kegs: [], sv: 0, bd: -1, dry: -1 });
function realmHold(R, i, seed = 'T4') {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  const s = foundColony({ seed: `${seed}:${R.seed}:${i}`, name: 'Guest Hold' });
  s.realm = realmField(R, i % R.n, (i / R.n) | 0);
  s.rt.realm = R;
  s.colony.tier = 4;
  s.st.v = 2;
  return s;
}
/** Holds on a few worlds with friendly sites in reach (every civ has a report of the hold). */
function holds(n = 3) {
  const out = [];
  for (const seed of ['tav-a', 'tav-b', 'tav-c', 'tav-d']) {
    const R = worldOf(seed), cand = embarkables(R);
    for (let k = 0; k < cand.length && out.length < n; k += Math.max(1, (cand.length / 3) | 0)) {
      const s = realmHold(R, cand[k]);
      for (const c of R.tables.civs) if (c.fell === null) K.seedReport(s, c.id, [5000, 0, 10, 10, 0]);
      const tf = travelField(R, s.realm.rx, s.realm.ry, 20), sites = realmSites(s, R);
      if (sites.some((x) => x.civ !== null && tf[x.y * R.n + x.x] <= 8)) out.push({ s, R });
    }
    if (out.length >= n) break;
  }
  return out;
}
const ctxOf = (s, R) => ({ sites: realmSites(s, R), tf: travelField(R, s.realm.rx, s.realm.ry, 20), friends: new Set(), L: liegeOf(s, R) });
const atSeason = (s, k) => { s.tick = k * DAYS_PER_SEASON * TICKS_PER_DAY; };

test('T.4 planner: every guest party has src, path and why, from within the reported tier\'s reach', () => {
  const hs = holds(3);
  assert.ok(hs.length >= 2, 'holds with sites in reach');
  let total = 0, far = 0;
  for (const { s, R } of hs) {
    s.colony.tav = { v: 1, seq: 2, locs: [fakeLoc(s, 3)], works: [], stat: [0, 0, 0, 0] };
    for (let k = 0; k < 8; k++) {
      // each season a random told tier per civ (0..3)
      for (const key of K.knowers(s)) s.st.know[key][K.REPORT.tav] = hash32('tier', key, k) % 4;
      atSeason(s, k);
      s.st.road = [];
      A.planSources(s, scheduleIncident);
      const tf = travelField(R, s.realm.rx, s.realm.ry, 20);
      let n = 0;
      for (const e of s.st.road.filter((x) => x.k === 'guest')) {
        total++; n += e.n;
        assert.ok(Array.isArray(e.src) && e.src.length === 4 && e.src[0] === String(e.civ), 'src');
        assert.ok(Array.isArray(e.path) && e.path.length >= 1 && e.path[e.path.length - 1] === s.realm.ry * R.n + s.realm.rx, 'path ends at the hold');
        assert.ok(typeof e.why === 'string' && e.why.includes(TIERS[e.tier].name) && e.why.includes(R.tables.sites[e.site].name), `why: ${e.why}`);
        const site = R.tables.sites[e.site], d = tf[site.y * R.n + site.x];
        assert.equal(e.tier, K.reportedTier(s, e.civ), 'the told tier');
        assert.ok(d <= TIERS[e.tier].reach, `site ${e.site} at ${d} days beyond ${TIERS[e.tier].reach}`);
        if (d > TIERS[0].reach) far++;
        assert.ok(e.n >= 1 && e.n <= 3, 'per site');
      }
      assert.ok(n <= TIERS[3].guests, 'at most the best tier\'s guests a season');
    }
  }
  console.log(`# guest parties planned: ${total}, ${far} from beyond the Taproom reach`);
  assert.ok(total > 0 && far > 0, `guests planned (${total}, ${far} from beyond the Taproom reach)`);
});

test('T.4 a tier unreported draws nothing new: Hall of Song built, no guest leaves, draw unchanged', () => {
  let s = null, R = null;
  for (const h of holds(3)) {
    h.s.colony.tav = { v: 1, seq: 2, locs: [fakeLoc(h.s, 0)], works: [], stat: [0, 0, 0, 0] };
    for (let k = 0; k < 16 && !s; k++) { atSeason(h.s, k); if (A.guestSources(h.s, h.R, ctxOf(h.s, h.R)).length) ({ s, R } = h); }
    if (s) break;
  }
  assert.ok(s, 'a hold with a Taproom source');
  const before = JSON.stringify(A.guestSources(s, R, ctxOf(s, R)).map((g) => [g.key, g.site.id, g.n, g.tier]));
  s.colony.tav.locs[0].tier = 3; s.colony.tav.locs[0].renown = 900;           // a Hall of Song now stands
  const after = JSON.stringify(A.guestSources(s, R, ctxOf(s, R)).map((g) => [g.key, g.site.id, g.n, g.tier]));
  assert.equal(after, before, 'nobody has told of it: the same draw');
  // a guest of a civ leaves: that civ is told the Hall of Song, and only that civ
  const civ = A.guestSources(s, R, ctxOf(s, R))[0];
  assert.ok(civ, 'a source');
  const g = { id: 9001, kind: 'traveller', name: 'Teller', plain: null, loc: 1, civ: civ.civ, site: civ.site.id, day: 0, room: -1, heard: [] };
  s.colony.visitors = [g]; V.ensureVisits(s);
  V.guestLeaves(s, g);
  assert.equal(K.reportedTier(s, civ.civ), 3);
  for (const k of K.knowers(s)) if (k !== String(civ.civ)) assert.equal(K.reportedTier(s, k), 0, `civ ${k} untold`);
  // a later caravan of that civ keeps the told tier; the ally's rumour copy carries it
  K.carrierLeft(s, civ.civ, 'caravan', R);
  assert.equal(K.reportedTier(s, civ.civ), 3, 'kept');
  // no tavern record: the report stays five long (legacy hash)
  const s2 = realmHold(R, s.realm.ry * R.n + s.realm.rx, 'T4-legacy');
  K.carrierLeft(s2, civ.civ, 'caravan', R);
  assert.equal(s2.st.know[String(civ.civ)].length, 5);
  assert.equal(A.guestSources(s2, R, ctxOf(s2, R)).length, 0, 'no tavern: no guest source');
});

// v0.9.3: GUESTS2 is on; this oracle pins the tavern stay it extends (setGuests2(false): no stay letter, no extra kinds;
// tools/tests/guests2.test.mjs covers GUESTS2's kinds, letters and stays).
test('T.4 arrivals: guests carry src, path and why; kinds only from the told tier; residents never pass the cap', (t) => {
  setGuests2(false); t.after(() => setGuests2(null));
  const { s, R } = holds(1)[0];
  const loc = fakeLoc(s, 0);
  s.colony.tav = { v: 1, seq: 2, locs: [loc], works: [], stat: [0, 0, 0, 0] };
  atSeason(s, 1);
  const party = { id: -1, k: 'guest', civ: R.tables.civs.find((c) => c.fell === null).id, site: 0, src: ['0', 0, 1, 1], path: [5, 6], why: 'Why: your Taproom, as told in X.', n: 3, tier: 0, people: null };
  const opened0 = new Set(TIERS[0].opens);
  for (const k of V.guestKinds(s, R, party)) assert.ok(opened0.has(k.id), `Taproom opens ${k.id}?`);
  const got = V.arriveGuests(s, party);
  assert.equal(got.length, V.guestsOf(s).length);
  assert.ok(got.length <= TV.guestCap(s, loc), 'never more than the location houses');
  assert.equal(s.colony.visitRec.turned | 0, 3 - got.length, 'the rest turned back');
  for (const v of got) {
    assert.deepEqual(v.src, party.src); assert.deepEqual(v.path, party.path); assert.equal(v.why, party.why);
    assert.equal(v.loc, loc.id);
  }
  // requests: each appears only at its tier
  const v = got[0];
  for (const r of REQUESTS) {
    v.kind = r.kinds[0];
    for (let t = 0; t < TIERS.length; t++) {
      loc.tier = t;
      const q = V.requestFor(s, v, loc);
      if (t < r.tier) assert.equal(q, null, `${r.id} below its tier (${t})`);
      else if (r.effect === 'join' || r.effect === 'perform' || r.effect === 'serve') assert.equal(q && q.id, r.id, `${r.id} at tier ${t}`);
    }
  }
  loc.tier = 0; v.kind = 'traveller';
  // the stays run out day by day (the daily step at hour 8): every guest leaves and tells their civ of the Taproom
  const civKey = String(party.civ);
  s.st.know[civKey][K.REPORT.tav] = 2;
  for (const g of V.guestsOf(s)) g.req = -2;
  { const hb = centrePlaza(s); for (let k = 0; k < 6; k++) spawn(s, 'ale', null, 2, 25, hb.x - 3, hb.y - 3 - k); }
  let stayed = 0;
  for (let d = 1; d <= 12 && V.guestsOf(s).length; d++) { s.tick = (DAYS_PER_SEASON + d) * TICKS_PER_DAY + 8 * TICKS_PER_DAY / 24; V.visitorsDay(s); stayed++; }
  assert.equal(V.guestsOf(s).length, 0, 'all gone home');
  assert.ok(stayed >= 2, `they stayed ${stayed} days`);
  assert.equal(K.reportedTier(s, party.civ), 0, 'told of the Taproom they saw');
  // a new party at the next due tick
  s.st.road = [{ ...party, id: -9, arrive: s.tick, depart: s.tick - TICKS_PER_DAY, seen: s.tick - TICKS_PER_DAY, n: 1 }];
  V.visitorsDay(s);
  assert.equal(V.guestsOf(s).length, 1, 'a due party comes in');
  assert.equal((s.st.road || []).length, 0, 'taken off the road');
  const v2 = V.guestsOf(s)[0];
  // the population cap: fill the hold to its cap; a Yes changes nothing
  s.st.sw = { pop: Math.max(20, headCount(s)) };
  while (headCount(s) < A.popCapOf(s)) s.col.push({ ...s.col[0], id: 50000 + s.col.length, hp: { ...s.col[0].hp }, res: undefined });
  v2.kind = 'traveller';
  const l = V.askRequest(s, v2, REQUESTS[0]);
  assert.ok(l && v2.req === l.id);
  const n0 = headCount(s);
  assert.equal(V.answerRequest(s, v2.id, 'yes'), false, 'no room under the cap');
  assert.equal(headCount(s), n0);
  assert.ok(headCount(s) <= A.popCapOf(s));
});

test('T.4 rumours: every mark names an existing realm row (1,000 random realms: 0 invented)', () => {
  let x = 7, invented = 0, told = 0;
  const r = (n) => { x = hash32('rum', x) >>> 0; return x % n; };
  for (let k = 0; k < 1000; k++) {
    const n = 4 + r(12), tf = Float32Array.from({ length: n * n }, () => r(30));
    const T = {
      sites: Array.from({ length: r(8) }, (_, i) => ({ id: i, x: r(n), y: r(n), kind: r(3) ? 'town' : 'lair', razed: r(3) ? null : 700 + r(100), civ: 0, name: 'S' + i })),
      beasts: Array.from({ length: r(4) }, (_, i) => ({ id: i, x: r(n), y: r(n), alive: !!r(2), name: 'B' + i, site: 0, kills: r(9) })),
      artifacts: Array.from({ length: r(5) }, (_, i) => ({ id: i, lost: r(2) ? [700, 0] : null, x: r(2) ? r(n) : null, y: r(n) })),
      civs: [{ id: 0, fell: null }],
    };
    const R = { n, tables: T }, have = new Set(r(2) ? ['ws0', 'wb0', 'wa0'] : []);
    const p = V.pickRumour(R, { tf, have, h: r(1 << 30), news: !!r(2) });
    if (!p) continue;
    told++;
    const bad = (() => {
      if (p.id === 'news') return p.key !== null;
      if (have.has(p.key)) return true;
      const id = +p.key.slice(2);
      if (p.id === 'place') { const s = T.sites[id]; return !s || p.key !== 'ws' + id || !(s.razed !== null || s.kind === 'lair') || !(tf[s.y * n + s.x] <= 20); }
      if (p.id === 'beast') { const b = T.beasts[id]; return !b || p.key !== 'wb' + id || !b.alive || !(tf[b.y * n + b.x] <= 20); }
      if (p.id === 'thing') { const a = T.artifacts[id]; return !a || p.key !== 'wa' + id || !a.lost || !Number.isInteger(a.x); }
      return true;
    })();
    if (bad) invented++;
  }
  assert.ok(told > 500, `tales told: ${told}`);
  assert.equal(invented, 0, 'invented');
});

test('T.4 tales on a real realm change no realm table; marks are typed and capped', () => {
  const { s, R } = holds(1)[0];
  s.colony.tav = { v: 1, seq: 2, locs: [fakeLoc(s, 2)], works: [], stat: [0, 0, 0, 0] };
  V.ensureVisits(s);
  s.colony.visitRec.marks = [3];                                   // an old bare artifact id reads as 'wa3'
  assert.deepEqual(V.markKeys(s), ['wa3']);
  const snap = JSON.stringify(R.tables);
  let marks = 0;
  for (let k = 0; k < 120; k++) {
    const r = V.tellTale(s, R, { id: 7000 + k, name: 'Teller', civ: 0, fig: 0, day: 0 });
    if (r && r.key) marks++;
  }
  assert.equal(JSON.stringify(R.tables), snap, 'no realm table changed');
  const keys = V.markKeys(s);
  assert.ok(keys.length <= TAV.marksCap, 'capped');
  assert.equal(new Set(keys).size, keys.length, 'no mark twice');
  for (const m of keys) assert.ok(/^w[asb]\d+$/.test(m), m);
  assert.ok(marks > 0, 'some marks');
  assert.equal(V.worldMarks(s, R).length, keys.length, 'every mark is a row on the map');
});

// ---- the festival venue and Tavern Night (a built tavern room) ------------------------------------------------------
function colony(seed) {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  J.installJustice();
  const s = foundColony({ seed, name: 'Venue Hold' });
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; c.age = 30; }
  s.rt.res = rebuildFromJobs(s);
  return s;
}
function room(s, furn, dx, dy, size = 7) {
  const hb = centrePlaza(s), z = hb.z | 0;
  const [x0, y0] = findSite(s, hb.x + dx, hb.y + dy, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) {
      const door = x === x0 + 3 && y === y0 + size - 1;
      const w = addBuilding(s, door ? 'door' : 'wall', x, y, 0, door ? null : 'granite'); completeBuilding(s, w);
    }
  }
  for (const [fx, fy, d] of furn) { const o = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); o.q = 4; completeBuilding(s, o); }
  for (let k = 0; k < 3; k++) tick(s);
  return { i: idx(x0 + 3, y0 + 3, z) };
}

test('T.4 the festival venue picks the location; Tavern Night once a season', () => {
  const s = colony('T4-venue');
  const r = room(s, [[1, 1, 'statue'], [5, 1, 'statue'], [3, 4, 'dicetable'], [1, 4, 'table'], [5, 5, 'tapkeg'], [4, 5, 'tapkeg']], 6, 6);
  const loc = TV.defineLoc(s, r.i);
  assert.ok(loc);
  assert.equal(F.venueOf(s), null, 'a Taproom is no venue');
  assert.equal(F.rawInputs(s, 5).venue, undefined);
  loc.tier = 1;
  const v = F.venueOf(s);
  assert.equal(v && v.loc.id, loc.id, 'the Wayhouse is the venue');
  const raw = F.rawInputs(s, 5);
  assert.equal(raw.venue, loc.id);
  assert.equal(raw.venueMusic, v.music);
  // the festival opens with the most famous work (+5)
  const w = composeWork(s, s.col[0], { form: 'song' });
  assert.ok(w, 'a work');
  {
    w.fame = 20;
    const f = { id: 'test_fest', on: 'date', weights: { food: 25, drink: 25, music: 25, room: 25 }, thoughts: [] };
    const res = F.holdFestival(s, f);
    assert.equal(res.venue, loc.id); assert.equal(res.work, w.id); assert.equal(w.fame, 25);
  }
  // Tavern Night: once a season
  s.tick = 10 * TICKS_PER_DAY;
  assert.equal(F.callNight(s, loc.id), true);
  assert.equal(F.nightWhy(s, loc.id), 'season');
  assert.equal(F.callNight(s, loc.id), false);
  const before = loc.renown;
  const n = F.holdNight(s, loc);
  assert.ok(n && n.q >= 0 && loc.renown === Math.min(TAV.renown.max, before + Math.floor(n.q / TAV.night.renownDiv)));
  s.tick = (2 * DAYS_PER_SEASON + 2) * TICKS_PER_DAY;
  assert.equal(F.nightWhy(s, loc.id), null, 'a new season');
});

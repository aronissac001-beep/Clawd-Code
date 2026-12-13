// v0.9 VIS: visitors with stories (GUESTS2). Owner VIS.
//   node --test tools/tests/guests2.test.mjs
// Oracle: with the flag off a hold with a tavern, guests and performances hashes exactly as with no GUESTS2 code bound;
// guests come only with an open tavern (scholars with a library, pilgrims with a shrine); each arrival asks to stay in a
// letter (Send them on: gone, remembered as refused); a guest performance gives the room thoughts that grow with skill and
// an instrument; a scholar's book lands in the library and gives research; at the season's end a guest asks to join or
// goes home, and Welcome them adds a colonist; a save mid-stay continues identically; trouble is caught by a Warden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step, tick } from '../../js/game/core/sim.js';
import { installContent } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { stateHash } from '../../js/game/core/state.js';
import { WORK_IDS, fromPlain, toPlain } from '../../js/game/core/schema.js';
import { idx } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, dayOf } from '../../js/game/core/time.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { spawn } from '../../js/game/work/items.js';
import { pendingLetters, answer } from '../../js/game/threat/letters.js';
import { skillIndex } from '../../js/game/people/skills.js';
import { headCount } from '../../js/game/people/family.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { VISITS } from '../../js/data/visitors.js';
import { GUESTS2, GUEST_KINDS } from '../../js/data/guests.js';
import * as VS from '../../js/game/colony/visitors.js';
import * as TV from '../../js/game/colony/tavern.js';
import * as G from '../../js/game/colony/guests.js';
import * as PF from '../../js/game/people/perform.js';
import * as A from '../../js/game/threat/arrivals.js';
import * as J from '../../js/game/colony/justice.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { realmField } from '../../js/game/core/setup.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';

const REG = buildRegistry(ENTRIES);
function colony(seed = 'VIS-1') {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  G.installGuests2();
  const s = foundColony({ seed, name: 'Guest Hold' });
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; }
  s.rt.res = rebuildFromJobs(s);
  return s;
}
function room(s, furn, dx, dy, size = 7) {
  const hb = centrePlaza(s);
  const [x0, y0] = findSite(s, hb.x + dx, hb.y + dy, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) completeBuilding(s, addBuilding(s, 'wall', x, y, 0, 'granite'));
  }
  const b = [];
  for (const [fx, fy, d, q = 4] of furn) { const o = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); o.q = q; completeBuilding(s, o); b.push(o); }
  for (let k = 0; k < 3; k++) tick(s);
  return { x0, y0, z: hb.z | 0, i: idx(x0 + 3, y0 + 3, hb.z | 0), b };
}
const tavernRoom = (s) => room(s, [[1, 1, 'statue'], [5, 1, 'statue'], [3, 4, 'dicetable'], [1, 4, 'table']], 6, 6);
const temple = (s) => room(s, [[1, 1, 'statue'], [5, 1, 'statue'], [3, 3, 'shrine']], -14, 6);
function library(s) {
  const l = room(s, [[1, 1, 'statue'], [5, 1, 'statue'], [1, 3, 'study'], [5, 4, 'shelf'], [5, 5, 'shelf']], 6, -14);
  for (let k = 0; k < 3; k++) spawn(s, 'book', null, 2, 1, l.b[3].x, l.b[3].y);
  for (let k = 0; k < 2; k++) spawn(s, 'book', null, 2, 1, l.b[4].x, l.b[4].y);
  tick(s);
  return l;
}
function ale(s, n = 200) {
  const hb = centrePlaza(s), [x0, y0] = findSite(s, hb.x - 12, hb.y - 10, 8, 1, 1);
  for (let k = 0; k < 8 && n > 0; k++) {
    const b = addBuilding(s, 'shelf', x0 + k, y0, 0, 'granite'); completeBuilding(s, b);
    for (let j = 0; j < 3 && n > 0; j++) { const m = Math.min(25, n); spawn(s, 'ale', null, 2, m, b.x, b.y); n -= m; }
  }
  for (let k = 0; k < 2; k++) tick(s);
}
/** A hold with a tavern location (a real room) and drink. */
function hold(seed) {
  const s = colony(seed);
  const t = tavernRoom(s);
  ale(s);
  const loc = TV.defineLoc(s, t.i) || (() => { const l = { id: 1, kind: 'tav', name: 'The Patient Ox', at: t.i, closed: false, rules: TV.defaultRules(), keeper: null, perf: [], rooms: [], renown: 0, tier: 3, night: -1, kegs: [], sv: 0, bd: -1, dry: -1 }; s.colony.tav = { v: 1, seq: 2, locs: [l], works: [], stat: [0, 0, 0, 0] }; return l; })();
  loc.tier = 3;
  return { s, t, loc };
}
const party = (n = 3, tier = 3, id = -1) => ({ id, k: 'guest', civ: 'league', site: null, src: ['league', null, -1, -1], path: [0], why: 'Why: your tavern.', n, tier, people: null });
const atDay = (s, d = 1) => { s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + d) * TICKS_PER_DAY + VISITS.hour * TICKS_PER_HOUR; VS.visitorsDay(s); };
const letters = (s, k) => pendingLetters(s).filter((l) => l.data && l.data.k === k);
const chronHas = (s, id) => (s.chron || []).some((e) => e[2] === id);

test('VIS flag off: a hold with tavern guests and performances hashes exactly as with no GUESTS2 code bound', () => {
  const run = (bound) => {
    G.setGuests2(false);
    const { s, loc } = hold('VIS-off');
    if (!bound) { VS.bindGuests2(null); PF.bindGuestStage(null); }
    VS.arriveGuests(s, party(3));
    for (let d = 0; d < 12; d++) {
      atDay(s);
      for (let hr = 0; hr < 24; hr++) { s.tick += TICKS_PER_HOUR - (s.tick % TICKS_PER_HOUR); PF.performSystem(s); }
    }
    assert.equal(G.guestsRec(s), null, 'no record');
    assert.ok(VS.guestsOf(s).every((v) => v.g2 === undefined));
    return stateHash(s) + ':' + JSON.stringify(s.colony.visitors) + JSON.stringify(loc);
  };
  const a = run(true), b = run(false);
  G.installGuests2(); G.setGuests2(null);
  assert.equal(a, b);
});

test('VIS arrival gating: only with an open tavern; scholars need a library, pilgrims a shrine', () => {
  G.setGuests2(true);
  const s = colony('VIS-gate');
  assert.equal(A.tavernLive(s), false);
  assert.deepEqual(A.guestSources(s, null, null), [], 'no tavern: nobody comes');
  const t = tavernRoom(s); ale(s);
  const loc = TV.defineLoc(s, t.i); assert.ok(loc, 'a tavern location'); loc.tier = 3;
  assert.equal(A.tavernLive(s), true);
  let ids = VS.guestKinds(s, null, party(1, 3)).map((k) => k.id);
  assert.ok(!ids.includes('scholar') && !ids.includes('road_pilgrim'), `no library, no shrine: ${ids}`);
  assert.ok(ids.includes('poet') && ids.includes('dancer') && ids.includes('merchant_kin') && ids.includes('adventurer'), `${ids}`);
  assert.ok(!VS.guestKinds(s, null, party(1, 0)).some((k) => k.id === 'dancer'), 'dancers wait for a better told tier');
  library(s); temple(s);
  ids = VS.guestKinds(s, null, party(1, 3)).map((k) => k.id);
  assert.ok(ids.includes('scholar') && ids.includes('road_pilgrim'), `library and shrine: ${ids}`);
  G.setGuests2(false);
  ids = VS.guestKinds(s, null, party(1, 3)).map((k) => k.id);
  assert.ok(!GUEST_KINDS.some((k) => ids.includes(k.id)), 'flag off: no GUESTS2 kinds');
  G.setGuests2(null);
});

test('VIS the stay letter: each guest asks; Send them on and they go; Let them stay for a season; the story', () => {
  G.setGuests2(true);
  const { s, loc } = hold('VIS-stay');
  const got = VS.arriveGuests(s, party(2));
  assert.equal(got.length, 2);
  const L = letters(s, 'gst2stay');
  assert.equal(L.length, 2, 'one letter each');
  for (const v of got) { assert.equal(v.g2.st, 'ask'); assert.ok(v.g2.story.length > 20, v.g2.story); assert.ok(L[0].text.includes(loc.name)); }
  console.log(`# ${L[0].text}`);
  answer(s, L[0], 1);
  assert.equal(VS.visitorById(s, got[0].id), null, 'sent on');
  assert.equal(G.guestsRec(s).past[0].out, 'refused');
  assert.ok(chronHas(s, 'gst2_chron_refused'));
  answer(s, L[1], 0);
  assert.equal(got[1].g2.st, 'stay');
  assert.equal(got[1].leave, dayOf(s.tick) + GUESTS2.stayDays);
  assert.ok(chronHas(s, 'gst2_chron_stay'));
  const view = G.guestsView(s);
  assert.equal(view.now.length, 1); assert.equal(view.past.length, 1);
  G.setGuests2(null);
});

test('VIS performance: the audience takes thoughts, better with skill and an instrument', () => {
  G.setGuests2(true);
  const { s, loc } = hold('VIS-perf');
  const [v] = VS.arriveGuests(s, party(1));
  v.kind = 'bard'; v.g2.st = 'stay';
  const setArt = (lvl) => { const c = fromPlain('col', v.plain); c.sk[skillIndex('art')][0] = lvl; v.plain = toPlain('col', c); };
  const scene = (insts) => ({ room: s.rt.room[loc.at], tier: 2, present: s.col.slice(0, 3), performers: [], guests: [v], insts, stands: insts.length, stage: false, floor: false });
  s.tick = 20 * TICKS_PER_HOUR;
  setArt(2);
  const low = PF.performByGuest(s, loc, scene([]), v, 'song', GUESTS2.movingAt);
  setArt(14);
  const high = PF.performByGuest(s, loc, scene([{ k: 'lute', q: 5, id: 1 }]), v, 'song', GUESTS2.movingAt);
  assert.ok(low && high, 'performances held');
  console.log(`# guest song: skill 2 no instrument q=${low.q}; skill 14 with a masterwork instrument q=${high.q}`);
  assert.ok(high.q > low.q + 40, `${high.q} vs ${low.q}`);
  assert.ok(high.q >= GUESTS2.movingAt);
  const c = s.col[0], ids = (c.thoughts || c.mood && c.mood.thoughts || []).map((x) => x.id || x[0]);
  assert.ok(ids.includes('gst2_moved') || JSON.stringify(c).includes('gst2_moved'), 'moved by the guest');
  assert.ok(JSON.stringify(c).includes('tav_fine_song'), 'a fine song');
  // the stage: one guest performance a day, recorded in what they did
  const r = G.guestStage(s, loc, scene([{ k: 'lute', q: 5, id: 1 }]));
  assert.ok(r && r.guest);
  assert.equal(G.guestStage(s, loc, scene([])), null, 'once a day');
  assert.equal(v.g2.did[0][0], 'perf');
  G.setGuests2(null);
});

test('VIS a scholar writes a book that stays in the library and gives research', () => {
  G.setGuests2(true);
  const { s } = hold('VIS-book');
  library(s);
  const [v] = VS.arriveGuests(s, party(1));
  v.kind = 'scholar';
  answer(s, letters(s, 'gst2stay')[0], 0);
  const books = () => s.items.reduce((n, it) => n + (it && it.k === 'book' ? it.n : 0), 0);
  const b0 = books(), lore0 = (s.colony.lore | 0) + ((s.colony.research && s.colony.research.pts) | 0);
  for (let d = 0; d <= GUESTS2.bookDay; d++) atDay(s);
  assert.ok(books() >= b0 + 1, 'a book');
  const lore1 = (s.colony.lore | 0) + ((s.colony.research && s.colony.research.pts) | 0);
  assert.ok(lore1 >= lore0 + GUESTS2.bookLore, `research ${lore0} -> ${lore1}`);
  assert.ok(v.g2.did.some((d) => d[0] === 'book'));
  const lib = VS.hallsOf(s).find((h) => h.id === 'library');
  assert.ok(s.items.some((it) => it && it.k === 'book' && it.name && s.rt.room[idx(it.x, it.y, it.z | 0)] === s.rt.room[lib.first]), 'in the library');
  G.setGuests2(null);
});

test('VIS the season\'s end: a guest asks to join or goes home; Welcome them adds a colonist; save mid-stay continues identically', () => {
  G.setGuests2(true);
  const { s } = hold('VIS-pet');
  let asker = null;
  for (let k = 0; k < 20 && !asker; k++) {
    const [v] = VS.arriveGuests(s, party(1, 3, -1 - k));
    for (const l of letters(s, 'gst2stay')) answer(s, l, 0);
    if (v && G.petitionRoll2(s, v)) asker = v; else if (v) VS.guestLeaves(s, v);
  }
  assert.ok(asker, 'a guest who will ask');
  atDay(s); step(s, TICKS_PER_DAY);   // a jumped day leaves room needs stale until a real tick (the same with the flag off)
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(s2.colony.visitors, s.colony.visitors);
  step(s, TICKS_PER_DAY); step(s2, TICKS_PER_DAY);
  assert.equal(stateHash(s2), stateHash(s), 'a save mid-stay continues identically');
  for (let d = 0; d <= GUESTS2.stayDays + 1 && !letters(s, 'gst2pet').length; d++) atDay(s);
  const L = letters(s, 'gst2pet');
  assert.ok(L.length >= 1, 'asks to join');
  console.log(`# ${L[0].text}`);
  const n0 = headCount(s), id = L[0].data.visitorId, name = VS.visitorById(s, id).name;
  answer(s, L[0], 0);
  assert.equal(headCount(s), n0 + 1);
  assert.ok(s.col.some((c) => c && c.id === id && c.name === name), 'joined as a colonist');
  assert.ok(chronHas(s, 'gst2_chron_joined'));
  assert.ok(G.guestsRec(s).past.some((p) => p.id === id && p.out === 'joined'));
  G.setGuests2(null);
});

test('VIS trouble: a theft is caught by the Warden while the laws are on; else the coins go', () => {
  G.setGuests2(true);
  const { s, loc } = hold('VIS-trouble');
  const hb = centrePlaza(s);
  spawn(s, 'coins', null, 0, 100, hb.x + 1, hb.y + 1);
  const coins = () => s.items.reduce((n, it) => n + (it && it.k === 'coins' && !it.f ? it.n : 0), 0);
  let thefts = 0, rowdy = 0;
  for (let k = 0; k < 12; k++) {
    const [v] = VS.arriveGuests(s, party(1, 3, -10 - k));
    if (!v) break;
    v.g2.st = 'stay';
    const c0 = coins();
    const gone = G.makeTrouble(s, v, loc, 100 + k);
    if (gone) { thefts++; assert.equal(VS.visitorById(s, v.id), null); assert.ok(coins() < c0, 'no warden: the coins went'); }
    else { rowdy++; VS.guestLeaves(s, v); }
  }
  console.log(`# trouble: ${thefts} thefts, ${rowdy} loud nights`);
  assert.ok(thefts > 0 && rowdy > 0);
  assert.ok(chronHas(s, 'gst2_chron_trouble'));
  // with a Warden and the laws on, a theft is caught: the coins stay
  J.ensureJustice(s).warden = s.col[0].id;
  assert.ok(J.wardenOf(s), 'a warden');
  let caught = 0;
  for (let k = 0; k < 12; k++) {
    const [v] = VS.arriveGuests(s, party(1, 3, -40 - k));
    if (!v) break;
    v.g2.st = 'stay';
    const c0 = coins();
    if (G.makeTrouble(s, v, loc, 200 + k)) { caught++; assert.equal(coins(), c0, 'caught: the coins stay'); } else VS.guestLeaves(s, v);
  }
  assert.ok(caught > 0, 'thefts caught');
  G.setGuests2(null);
});

test('VIS stories come from the world: home site and civ, a figure\'s own deeds or a tale of their civ', () => {
  G.setGuests2(true);
  const R = buildRealm({ seed: 'vis-story' }, { history: true });
  let i = 0; while (!isEmbarkable(R, i)) i++;
  const { s, loc } = hold('VIS-story');
  s.realm = realmField(R, i % R.n, (i / R.n) | 0);
  s.rt.realm = R;
  let told = 0, figs = 0;
  for (const site of R.tables.sites.filter((x) => x && x.name && Number.isInteger(x.civ) && R.tables.civs[x.civ] && R.tables.civs[x.civ].fell === null).slice(0, 8)) {
    const [v] = VS.arriveGuests(s, { ...party(1, 3, -100 - site.id), civ: site.civ, site: site.id, src: [String(site.civ), site.id, site.x, site.y] });
    if (!v) continue;
    assert.ok(v.g2.story.includes(site.name), v.g2.story);
    assert.equal(v.g2.home, site.name);
    told++; if (Number.isInteger(v.fig)) figs++;
    if (told <= 2) console.log(`# ${v.name} the ${v.kind}: ${v.g2.story}`);
    VS.guestLeaves(s, v);
  }
  assert.ok(told >= 3, `${told} stories`);
  assert.equal(G.guestsView(s).past.length, told);
  assert.ok(loc);
  G.setGuests2(null);
});

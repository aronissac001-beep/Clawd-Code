// Performances and works (docs/TAVERN.md 2.4, 2.11; step T.3). Oracle: a song without its instrument scores 30 lower; a
// dance needs a musician and the floor; no performance with < 2 listeners; quality is monotone in skill and instrument
// quality; a composed work gets a name, a subject from the Annals of the last 2 years and a `wk` legend; fame follows the
// 2.4 rules over 2 seasons; the 64 cap forgets only fame-0 works.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { TAV, WORK_NAMES, NAME_WORDS } from '../../js/data/tavern.js';
import { legendEvent, legendOf, addLegend } from '../../js/game/colony/legends.js';
import * as P from '../../js/game/people/perform.js';
import * as WK from '../../js/game/colony/works.js';
import { colTile } from '../../js/game/work/reserve.js';
import { toilHandler } from '../../js/game/work/jobs.js';

installSim({ stage: '2' });
const ART = SKILL_IDS.indexOf('art');
const fresh = (seed = 7) => foundColony({ seed, name: 'Song Hold', d: 20 });
const setArt = (c, n) => { c.sk[ART][0] = n; };
let x = 99991;
const rnd = (n) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % n; };

test('a song without its instrument scores exactly 30 lower (500 draws)', () => {
  for (let k = 0; k < 500; k++) {
    const inp = { skill: 7 + rnd(3), instQ: 0, workQ: rnd(60), roomTier: rnd(4), drunk: false };   // inside 0-100 either way
    const h = rnd(1 << 30);
    const a = P.perfQuality({ ...inp, noInst: false }, h), b = P.perfQuality({ ...inp, noInst: true }, h);
    assert.equal(a - b, 30, JSON.stringify(inp));
  }
});

test('quality is monotone in skill and instrument quality (3000 draws), within 0-100 and +-8 of the formula', () => {
  for (let k = 0; k < 3000; k++) {
    const inp = { skill: rnd(21), instQ: rnd(21), workQ: rnd(101), roomTier: rnd(6), drunk: rnd(2) === 1, noInst: rnd(2) === 1 };
    const h = rnd(1 << 30), q = P.perfQuality(inp, h);
    assert.ok(q >= 0 && q <= 100);
    if (inp.skill < 20) assert.ok(P.perfQuality({ ...inp, skill: inp.skill + 1 }, h) >= q, 'skill');
    if (inp.instQ < 20) assert.ok(P.perfQuality({ ...inp, instQ: inp.instQ + 1 }, h) >= q, 'instrument');
    const raw = inp.skill * 6 + inp.instQ + Math.floor(inp.workQ / 4) + inp.roomTier * 2 - (inp.drunk ? 15 : 0) - (inp.noInst ? 30 : 0);
    assert.ok(Math.abs(q - Math.max(0, Math.min(100, raw))) <= 8);
  }
  for (let iq = 0; iq < 5; iq++) assert.ok(P.instScore(iq + 1) >= P.instScore(iq));
});

function scene(s, { perf = 1, listeners = 3, floor = false, insts = [], guests = [] } = {}) {
  const cs = s.col.filter(Boolean);
  const performers = cs.slice(0, perf), others = cs.slice(perf, perf + listeners);
  return { room: 1, tier: 2, present: [...performers, ...others], performers, guests, insts, stands: insts.length, stage: true, floor };
}
const LOC = { id: 1, kind: 'tav', at: 0, rules: ['all', true, false, true, 'evening'], perf: [] };

test('a dance needs a musician playing and the dance floor (400 hashes per case)', () => {
  const s = fresh();
  WK.tavRec(s);
  const c0 = s.col[0];
  const w = WK.composeWork(s, c0, { form: 'dance', art: 10 });
  assert.equal(w.form, 'dance');
  for (const [perf, floor, ok] of [[1, false, false], [1, true, false], [2, false, false], [2, true, true]]) {
    const sc = scene(s, { perf, floor });
    let dances = 0;
    for (let h = 0; h < 400; h++) if (P.pickPiece(s, sc, sc.performers[0], h * 2654435761 >>> 0).form === 'dance') dances++;
    if (ok) assert.ok(dances > 0, 'a dance with a musician and a floor'); else assert.equal(dances, 0, `perf ${perf} floor ${floor}`);
  }
});

test('no performance with fewer than 2 listeners; with 2 the listeners take thoughts and the work gains a play', () => {
  const s = fresh();
  s.tick = 3 * TICKS_PER_DAY + 18 * TICKS_PER_HOUR;
  const cs = s.col.filter(Boolean);
  assert.ok(cs.length >= 3, 'three colonists');
  setArt(cs[0], 12);
  WK.composeWork(s, cs[1], { form: 'poem', art: 12 });
  assert.equal(P.performScene(s, LOC, scene(s, { listeners: 1 })), null, 'one listener');
  assert.equal(P.performScene(s, LOC, scene(s, { listeners: 0, guests: [] })), null, 'none');
  // one colonist and one guest make two
  const g = { id: 9999, kind: 'traveller', leave: 10, loc: 1 };
  const r = P.performScene(s, LOC, scene(s, { listeners: 1, guests: [g] }));
  assert.ok(r && r.listeners === 2, 'performed to two');
  const band = r.q < P.PERF.wretchedBelow ? 'tav_wretched' : null;
  const th = cs[1].thoughts.map((t) => t[0]);
  assert.ok(th.some((id) => id.startsWith('tav_')), `listener thought: ${th}`);
  if (band) assert.ok(th.includes(band));
  if (r.work !== null) assert.ok(g.heard.includes(r.work));
});

test('a composed work: a grammar name, a subject from the Annals of the last 2 years, and a wk legend', () => {
  const s = fresh();
  const c = s.col[0];
  addLegend(s, 'c', c.id);
  // an old siege (3 years back) and a recent death: only the death may be the subject
  s.tick = 0; legendEvent(s, 'siege');
  s.tick = 3 * DAYS_PER_YEAR * TICKS_PER_DAY; legendEvent(s, 'death', ['c' + c.id.toString(36)]);
  s.tick = (3 * DAYS_PER_YEAR + 5) * TICKS_PER_DAY;
  const subs = WK.subjectsOf(s);
  assert.deepEqual(subs.map((x) => x.t), ['death'], 'only the last 2 years');
  const words = new Set([...NAME_WORDS, ...WORK_NAMES.word.flatMap((w) => w.split(' '))]);
  for (let k = 0; k < 20; k++) {
    const w = WK.composeWork(s, c, { art: 8 });
    assert.ok(w.name && w.name.length > 3);
    assert.equal(WK.parseSubj(w.subj).t, 'death');
    assert.ok(legendOf(s, WK.workKey(w)), 'wk legend');
    // every fixed word of the name comes from the grammar; the rest is the subject's figure or the hold's name
    const rest = w.name.replace(c.name, '').replace('Song Hold', '').replace(WK.SUBJECT_EVENT.death, '').split(/[\s']+/).filter(Boolean).filter((t) => t !== 's');
    for (const t of rest) assert.ok(words.has(t), `${w.name}: ${t}`);
  }
  const s2 = fresh(8);
  const w2 = WK.composeWork(s2, s2.col[0], { art: 8 });
  assert.equal(w2.subj, 'hold', 'no Annals events: the hold itself');
});

test('fame follows the 2.4 rules over 2 seasons', () => {
  const s = fresh();
  const c = s.col[0];
  s.tick = 2 * TICKS_PER_DAY;
  const w = WK.composeWork(s, c, { form: 'song', art: 10 });
  assert.equal(WK.onPerformed(s, w.id, 80, 3), 0, 'fewer than 4 listeners: no fame');
  assert.equal(WK.onPerformed(s, w.id, 80, 4), 3, '+q/25');
  assert.equal(WK.onFestival(s, w.id), 5);
  assert.equal(WK.onGuestLeft(s, [w.id], 41), 1);
  assert.equal(w.fame, 11);
  assert.deepEqual(w.heard, [41]);
  for (let site = 42; site < 50; site++) WK.onGuestLeft(s, [w.id], site);
  assert.equal(w.heard.length, TAV.works.heardAtMax, 'heardAt holds 4 sites');
  const fame0 = w.fame;
  // season 1 ends: it was performed in it, no fade
  s.tick = DAYS_PER_SEASON * TICKS_PER_DAY;
  assert.equal(WK.worksSeason(s), 0);
  assert.equal(w.fame, fame0);
  // season 2 passes unplayed: -1
  s.tick = 2 * DAYS_PER_SEASON * TICKS_PER_DAY;
  assert.equal(WK.worksSeason(s), 1);
  assert.equal(w.fame, fame0 - 1);
  // fame caps at 100 and is known at 50
  for (let k = 0; k < 40; k++) WK.onFestival(s, w.id);
  assert.equal(w.fame, 100);
  assert.ok(WK.isKnown(w) && WK.knownCount(s) === 1);
});

test('the 64 cap forgets only fame-0 works (the oldest first), never a famous one', () => {
  const s = fresh();
  const c = s.col[0];
  const ws = [];
  for (let k = 0; k < 64; k++) { s.tick = k * TICKS_PER_HOUR; ws.push(WK.composeWork(s, c, { art: 8 })); }
  for (let k = 0; k < 64; k += 2) WK.onFestival(s, ws[k].id);   // even ones famous
  const n = WK.composeWork(s, c, { art: 8 });
  assert.equal(WK.worksOf(s).length, 64);
  assert.ok(!WK.workById(s, ws[1].id), 'the oldest fame-0 work is forgotten');
  assert.ok(WK.workById(s, n.id));
  assert.ok(legendOf(s, WK.workKey(ws[1])), 'its Annals line stays');
  for (const w of WK.worksOf(s)) WK.onFestival(s, w.id);
  const before = WK.worksOf(s).map((w) => w.id).join();
  const m = WK.composeWork(s, c, { art: 8 });
  assert.equal(m.kept, false, 'no fame-0 work: the new one is not kept');
  assert.equal(WK.worksOf(s).map((w) => w.id).join(), before, 'no famous work forgotten');
});

test('a real room: sceneOf reads posted performers, listeners, instruments on stands; performSystem runs only in open hours', () => {
  const s = fresh();
  const cs = s.col.filter(Boolean);
  // a hand-made room over the colonists' tiles (ids above any real room)
  const tiles = cs.map(colTile);
  const id = s.rt.rooms.length;
  const z = cs[0].z | 0, W = 128;
  const xs = tiles.map((i) => i % W), ys = tiles.map((i) => Math.floor(i / W) % W);
  const rec = { id, z, n: 0, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), first: tiles[0], doors: [], built: 0, sky: 0, under: false, roofed: true };
  s.rt.rooms.push(rec);
  for (const i of tiles) s.rt.room[i] = id;
  setArt(cs[0], 14);
  const loc = { id: 3, kind: 'tav', at: tiles[0], closed: false, rules: ['all', true, false, true, 'evening'], perf: [cs[0].id] };
  s.colony.tav = { v: 1, seq: 3, locs: [loc], works: [], stat: [0, 0, 0, 0] };
  const sc = P.sceneOf(s, loc);
  assert.ok(sc && sc.performers.length === 1 && sc.present.length === cs.length);
  s.tick = 5 * TICKS_PER_DAY + 10 * TICKS_PER_HOUR;
  assert.deepEqual(P.performSystem(s), [], 'closed hours: none');
  assert.deepEqual(P.listenLocs(s), []);
  s.tick = 5 * TICKS_PER_DAY + 19 * TICKS_PER_HOUR;
  assert.equal(P.listenLocs(s).length, 1);
  const out = P.performSystem(s);
  assert.equal(out.length, 1);
  assert.equal(out[0].by, cs[0].id);
  assert.ok(out[0].listeners === cs.length - 1);
  // determinism: the same state performs the same
  const s2 = fresh(); const cs2 = s2.col.filter(Boolean);
  s2.rt.rooms.push({ ...rec }); for (const i of tiles) s2.rt.room[i] = id; setArt(cs2[0], 14);
  s2.colony.tav = { v: 1, seq: 3, locs: [{ ...loc, perf: [cs2[0].id] }], works: [], stat: [0, 0, 0, 0] };
  s2.tick = s.tick;
  assert.deepEqual(P.performSystem(s2), out);
  loc.closed = true;
  assert.equal(P.sceneOf(s, loc), null, 'a closed location holds none');
});

test('compose job: Art >= 6 only; the toil writes a work after 16 work hours', () => {
  const s = fresh();
  const c = s.col[0];
  setArt(c, 5); assert.equal(P.canCompose(c), false);
  setArt(c, 6); assert.equal(P.canCompose(c), true);
  assert.equal(P.composeJob(s, c), null, 'no music stand: no job');
  const job = { work: 0 }, toil = { t: 'compose', n: TAV.compose.workH * TICKS_PER_HOUR };
  let r = 0, ticks = 0;
  while ((r = toilHandler('compose')(s, c, job, toil)) === 0) ticks++;
  assert.equal(ticks + 1, TAV.compose.workH * TICKS_PER_HOUR);
  assert.equal(WK.worksOf(s).length, 1);
  assert.equal(WK.worksOf(s)[0].by, c.id);
});

test('legacy: a hold with no tavern record performs nothing and keeps its hash', () => {
  const s = fresh();
  const h0 = stateHash(s);
  assert.equal(P.performSystem(s), null);
  assert.deepEqual(P.listenLocs(s, 19), []);
  assert.equal(s.colony.tav, undefined);
  assert.equal(stateHash(s), h0);
});

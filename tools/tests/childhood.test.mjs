// v0.9 KID: children's lives (js/game/people/childhood.js, hooks in js/game/people/family.js, js/data/childhood.js).
//   node --test tools/tests/childhood.test.mjs
// CHILD2 is forced on per test with setChild2 (off in flags.js until the ship step). The scene: a founded Stage 2 hold
// with its colonists off work; s.col[2] is made a child (or a teen) of s.col[0] and s.col[1] in the family record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step, tick } from '../../js/game/core/sim.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { stateHash } from '../../js/game/core/state.js';
import { WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { ctrW, tx, ty } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { workHooks, thinkHooks, setWorkHooks, setThinkHooks } from '../../js/game/work/jobs.js';
import { stepJob } from '../../js/game/work/toils.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { spawn } from '../../js/game/work/items.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { setKind } from '../../js/game/people/social.js';
import { kill } from '../../js/game/people/health.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { def } from '../../js/game/core/content.js';
import { FAMILY } from '../../js/data/visitors.js';
import { CHILD2, MARKS } from '../../js/data/childhood.js';
import * as FM from '../../js/game/people/family.js';
import * as CH from '../../js/game/people/childhood.js';

const on = (fn) => { CH.setChild2(true); try { return fn(); } finally { CH.setChild2(null); } };
const SI = (k) => SKILL_IDS.indexOf(k);
const WI = (k) => WORK_IDS.indexOf(k);

function scene(seed = 'KID-1', { kidAge = 7, n = 5 } = {}) {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Littlehold' });
  s.st.queue.length = 0;
  const p = centrePlaza(s);
  while (s.col.length < n) spawnColonist(s, generateColonist(s), p.x, p.y + 2);
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; c.path = null; c.x = ctrW(p.x); c.y = ctrW(p.y + 2); }
  s.rt.res = rebuildFromJobs(s);
  const [a, b, ch] = s.col;
  a.age = 34; b.age = 36;
  ch.age = kidAge;
  for (const x of ch.sk) { x[0] = 0; x[1] = 0; x[3] = 0; }
  FM.ensureFamily(s).kids.push([ch.id, 0, a.id, b.id, 0]);
  setKind(s, ch.id, a.id, 'kin'); setKind(s, ch.id, b.id, 'kin');
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  return { s, a, b, ch, p };
}
/** Run col's job to its end (goto teleports); others: extra colonists whose jobs step in lockstep. */
function runJob(s, col, others = [], max = 20000) {
  const all = [col, ...others];
  for (let k = 0; k < max && col.job; k++) {
    for (const c of all) {
      if (!c.job) continue;
      const toil = c.job.toils[c.job.i];
      if (toil && toil.t === 'goto') { c.x = ctrW(tx(toil.i)); c.y = ctrW(ty(toil.i)); c.path = null; c.job.i++; c.job.work = 0; continue; }
      stepJob(s, c);
    }
    s.tick++;
  }
}
const atHour = (s, h) => { s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + h * TICKS_PER_HOUR; };

test('KID data: the Lesson bench, the Schoolroom, the thoughts and the Chronicle line register', () => {
  installSim({ stage: '2', reset: true });
  assert.ok(def('structure', 'school_bench'));
  assert.equal(def('structure', 'school_bench').stage, '2', 'shown from v0.9.3 (the ship step)');
  assert.ok(def('room', 'schoolroom'));
  for (const id of ['kid2_played_friends', 'kid2_played_toy', 'kid2_explored', 'kid2_copied_work', 'kid2_lesson', 'kid2_taught', 'kid2_apprentice']) assert.ok(def('thought', id), id);
  assert.ok(def('text', 'chron_grew_up'));
  for (const m of MARKS) assert.ok(!m.trait || def('trait', m.trait), m.id);
});

test('KID off: no play job, no record; a teen keeps every role and coming of age writes the old line', () => {
  CH.setChild2(false);
  try {
    const { s, ch } = scene('KID-off');
    assert.equal(CH.childJob(s, ch), null);
    const fb = thinkHooks().fallback(s, ch);
    assert.ok(!fb || fb.type !== 'play2');
    ch.age = 12; FM.familyDay(s);
    assert.ok(!ch.custom, 'roles back as before');
    ch.age = 16; FM.familyDay(s);
    assert.ok(s.chron.some((e) => e[2] === 'chron_grown'));
    assert.ok(!s.chron.some((e) => e[2] === 'chron_grew_up'));
    assert.equal(s.colony.child2, undefined, 'no record');
  } finally { CH.setChild2(null); }
});

test('KID off: a day of a hold with a child hashes the same with or without the childhood hooks', () => {
  CH.setChild2(false);
  try {
    const a = scene('KID-legacy').s, b = loadBlobSync(saveBlobSync(a));
    // a runs with the KID hooks installed; b with them stripped (the pre-KID chain each wrapper keeps as .base)
    const h = workHooks(), th = thinkHooks();
    assert.ok(h.xp.child2 && th.fallback.child2 && th.schedule.child2, 'the hooks are installed');
    step(a, TICKS_PER_DAY);
    assert.equal(a.colony.child2, undefined);
    setWorkHooks({ xp: h.xp.base }); setThinkHooks({ fallback: th.fallback.base, schedule: th.schedule.base });
    try { step(b, TICKS_PER_DAY); } finally { setWorkHooks({ xp: h.xp }); setThinkHooks({ fallback: th.fallback, schedule: th.schedule }); }
    assert.equal(stateHash(a), stateHash(b));
  } finally { CH.setChild2(null); }
});

test('KID play: a child plays with another child, with a toy, explores or copies a parent, and remembers it', () => on(() => {
  const { s, a, ch, p } = scene('KID-play', { n: 6 });
  atHour(s, 16);
  // a playmate
  const mate = s.col[3]; mate.age = 8;
  const seen = new Set();
  for (let k = 0; k < 24; k++) {
    s.tick += TICKS_PER_HOUR;
    const j = CH.childJob(s, ch);
    assert.ok(j && j.type === 'play2', 'a play job');
    seen.add(j.play);
  }
  assert.ok(seen.has('friends') && seen.has('explore'), `kinds seen: ${[...seen]}`);
  // a toy on the ground nearby
  spawn(s, 'spintop', null, 0, 1, p.x + 2, p.y + 2);
  let toyJob = null;
  for (let k = 0; k < 48 && !toyJob; k++) { s.tick += TICKS_PER_HOUR; const j = CH.childJob(s, ch); if (j.play === 'toy') toyJob = j; }
  assert.ok(toyJob, 'plays with the spinning top');
  ch.job = toyJob; runJob(s, ch);
  assert.ok(ch.thoughts.some((t) => t[0] === 'kid2_played_toy'), 'the toy thought');
  const e = CH.kidEntry(s, ch.id);
  assert.equal(e[CH.K.PLAY], 1); assert.equal(e[CH.K.TOY], 1);
  // copying a parent at work: a play job with the parent's skill gives a little XP
  const job = { type: 'play2', toils: [{ t: 'play2', kind: 'mimic', n: CHILD2.playMin * 10, sk: SI('masonry') }], i: 0, work: 0, claims: [], carry: null, haul: null };
  ch.job = job; runJob(s, ch);
  assert.ok(ch.sk[SI('masonry')][3] >= CHILD2.mimicXp, 'learned by copying');
  assert.ok(ch.thoughts.some((t) => t[0] === 'kid2_copied_work'));
  assert.equal(CH.kidEntry(s, ch.id)[CH.K.MIMSK], SI('masonry'));
  void a;
}));

test('KID lessons: in lesson hours a child goes to the bench, an elder or scholar comes to teach, the child learns', () => on(() => {
  const { s, a, ch, p } = scene('KID-school');
  const [x0, y0] = findSite(s, p.x + 4, p.y + 4, 2, 1, 1);
  const bench = addBuilding(s, 'school_bench', x0, y0, 0, 'oak'); completeBuilding(s, bench);
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  // no teacher in the hold: no lessons, play instead
  for (const c of s.col) { c.sk[SI('lore')][0] = 0; if (c !== ch) c.age = 30; }
  atHour(s, 9);
  let j = CH.childJob(s, ch);
  assert.ok(j && j.type === 'play2', 'no teacher, no lessons');
  // a scholar: Lore 6
  a.sk[SI('lore')][0] = 6;
  assert.ok(CH.canTeach(a));
  s.tick++;
  j = CH.childJob(s, ch);
  assert.ok(j && j.type === 'lesson2' && j.bench === bench.id, 'to lessons');
  ch.job = j;
  s.tick++;
  const tj = CH.teachJob(s, a);
  assert.ok(tj && tj.type === 'teach2', 'the scholar comes to teach');
  a.job = tj;
  s.tick++;
  assert.equal(CH.teachJob(s, s.col[1]), null, 'one teacher a bench');
  const before = ch.sk[SI('lore')][3];
  runJob(s, ch, [a]);
  assert.ok(ch.sk[SI('lore')][3] - before >= CHILD2.lessonXp, 'a skill seed in Lore');
  assert.ok(ch.thoughts.some((t) => t[0] === 'kid2_lesson'));
  const e = CH.kidEntry(s, ch.id);
  assert.equal(e[CH.K.SCHOOL], 1); assert.equal(e[CH.K.TID], a.id); assert.equal(e[CH.K.LSK], SI('lore'));
  runJob(s, a);
  assert.ok(a.thoughts.some((t) => t[0] === 'kid2_taught'));
  // outside lesson hours: play
  atHour(s, 17);
  assert.equal(CH.childJob(s, ch).type, 'play2');
}));

test('KID apprentices: a teen beside a master learns the trade much faster than one alone', () => on(() => {
  const run = (withMaster) => {
    const { s, a, ch } = scene('KID-appr', { kidAge: 13 });
    a.sk[SI('masonry')][0] = 12;
    for (const c of s.col) if (c !== a) for (const x of c.sk) x[0] = Math.min(x[0], 5);
    FM.familyDay(s);   // teen: light work; a master is picked
    const e = CH.kidEntry(s, ch.id);
    assert.ok(ch.prio[WI('haul')] > 0 && ch.prio[WI('mine')] === 0, 'light work only');
    assert.equal(e[CH.K.MID], a.id, 'the parent with the skill is the master');
    assert.equal(e[CH.K.MSK], SI('masonry'));
    assert.equal(ch.prio[WI('craft')], 1, 'the master\'s work');
    if (!withMaster) ch.x += 32 * 20;   // far from the master
    const xp = workHooks().xp, si = SI('masonry'), t0 = ch.sk[si][3];
    for (let t = 0; t < 400; t++) { s.tick++; xp(s, a, 'masonry', 1); }
    return ch.sk[si][3] - t0;
  };
  const near = run(true), far = run(false);
  assert.ok(near >= 200 && near <= 280, `about 60 % of 400 ticks beside the master (${near})`);
  assert.equal(far, 0, 'nothing from afar');
}));

test('KID upbringing: marks follow what happened and are deterministic; coming of age writes the line', () => on(() => {
  const mk = (over) => { const e = [1, 0, 0, 0, -1, 0, -1, -1, 0, 0, 0, 0, 0, -1, 0, -1, 0]; for (const [k, v] of Object.entries(over)) e[CH.K[k]] = v; return e; };
  const ids = MARKS.map((m) => m.id);
  assert.equal(ids[CH.markOf(null)], 'quiet');
  assert.equal(ids[CH.markOf(mk({ LOST: 1, SCHOOL: 40 }))], 'lost', 'a lost parent marks first');
  assert.equal(ids[CH.markOf(mk({ SIEGE: 3 }))], 'siege');
  assert.equal(ids[CH.markOf(mk({ SCHOOL: 12, TID: 5 }))], 'school');
  assert.equal(ids[CH.markOf(mk({ PLAY: 30 }))], 'play');
  assert.equal(ids[CH.markOf(mk({ HOME: 40, HOMED: 10 }))], 'fine');
  assert.equal(ids[CH.markOf(mk({ HOME: 0, HOMED: 20 }))], 'poor');
  assert.deepEqual(CH.biasOf(mk({ MSK: 3, MID: 2, APPR: 40 })), [3, 2]);
  assert.deepEqual(CH.biasOf(mk({ LSK: 13, SCHOOL: 2 })), [13, 1]);
  // two identical holds grow up identically
  const grow = () => {
    const { s, a, ch } = scene('KID-grow', { kidAge: 11 });
    a.sk[SI('lore')][0] = 6;
    const e = CH.kidEntry(s, ch.id) || (FM.familyDay(s), CH.kidEntry(s, ch.id));
    e[CH.K.SCHOOL] = 14; e[CH.K.TID] = a.id; e[CH.K.TN] = 9; e[CH.K.LSK] = SI('lore'); e[CH.K.LN] = 9;
    const lore0 = ch.sk[SI('lore')][0];
    ch.age = 16; FM.familyDay(s);
    const g = CH.grewUpOf(s, ch.id);
    return { g, lore: ch.sk[SI('lore')][0] - lore0, chron: s.chron.find((x) => x[2] === 'chron_grew_up'), traits: ch.traits.slice(), hash: stateHash(s), a };
  };
  const r1 = grow(), r2 = grow();
  assert.deepEqual(r1.g, r2.g); assert.equal(r1.hash, r2.hash);
  assert.equal(MARKS[r1.g[1]].id, 'school');
  assert.ok(r1.g[5].startsWith('Grew up at ') && r1.g[5].includes(r1.a.name.split(' ')[0]), r1.g[5]);
  assert.equal(r1.lore, 1, 'a Lore head start');
  assert.ok(r1.chron && r1.chron[3].line === r1.g[5], 'the Chronicle line');
  assert.ok(!r1.chron || !r1.traits.length || r1.g[2] === null || r1.traits.includes('quick_learner'));
}));

test('KID: losing a parent marks a child; a save carries the record and continues identically', () => on(() => {
  const { s, a, ch } = scene('KID-save');
  FM.familyDay(s);
  assert.ok(s.colony.child2 && CH.kidEntry(s, ch.id), 'the record exists once a child is counted');
  kill(s, a, 'cut', null);
  assert.equal(CH.kidEntry(s, ch.id)[CH.K.LOST], 1);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(s2.colony.child2, s.colony.child2);
  assert.equal(stateHash(s2), stateHash(s));
  step(s, TICKS_PER_DAY); step(s2, TICKS_PER_DAY);
  assert.equal(stateHash(s2), stateHash(s));
  assert.ok(CH.kidEntry(s, ch.id)[CH.K.HOMED] >= 2);
}));

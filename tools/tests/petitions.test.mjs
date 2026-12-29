// City C3.3 (EMBERCROWN-CITY.md 5.3; owner M): petitions.
//   node --test tools/tests/petitions.test.mjs
// Oracle: <= 3 heard a season; a promise is judged on its deadline; a broken ban opens a justice case; Steward mode
// never grants a law-breaking demand. Also: no record, no work (the legacy-hash rule); same state, same petitions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { all, def } from '../../js/game/core/content.js';
import * as P from '../../js/game/people/colonists.js';
import { pairKey } from '../../js/game/people/social.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import * as PT from '../../js/game/city/petitions.js';
import { letterById, answer } from '../../js/game/threat/letters.js';
import { installJustice } from '../../js/game/colony/justice.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });
installCity();
installJustice();
PT.installPetitions();

const SK = (id) => SKILL_IDS.indexOf(id);
function hold(pop, seed = 1) {
  const s = foundColony({ seed: `PETITIONS:${seed}`, name: 'Plea Hold', w: 128, d: 20 });
  const hb = centrePlaza(s);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  const L = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id);
  const ancs = ['human', 'human', 'human', 'deepforge', 'murrow', 'emberkin'];
  L.forEach((c, k) => {
    c.age = 30; c.anc = ancs[k % ancs.length];
    c.sk[SK(['smithing', 'mining', 'cooking', 'masonry', 'tailoring', 'lore'][k % 6])][0] = 6 + (k % 12);
    if (k % 9 === 0) { c.soldier = true; c.squad = 1; }
  });
  s.colony.offices = { thane: L[0].id, steward: L[1].id, marshal: L[9].id };
  for (const k of [2, 3, 4]) s.rel[pairKey(L[0].id, L[k].id)] = [20, 'kin'];
  L[2].name = 'Ada Holloway'; L[0].name = 'Bren Holloway';
  C.ensurePolity(s);
  return s;
}
const at = (s, day) => { s.tick = day * TICKS_PER_DAY + C.DAY_HOUR * TICKS_PER_HOUR; };
/** Run the circles and petitions daily steps for days a..b. */
function days(s, a, b) { for (let d = a; d <= b; d++) { at(s, d); C.circlesSystem(s); PT.petitionsSystem(s); } }
const sea = (day) => Math.floor(day / DAYS_PER_SEASON);

test('no record, no work: a hold without polity is untouched', () => {
  const s = foundColony({ seed: 'PETITIONS:none', name: 'Plain', w: 128, d: 20 });
  at(s, 12);
  const h = stateHash(s);
  PT.petitionsSystem(s);
  PT.noteBanTrade(s, 'sword', null, 3);
  assert.equal(s.colony.polity, undefined);
  assert.equal(stateHash(s), h);
});

test('no petition in the season a circle formed; <= 3 heard a season; the rest wait and cost standing', () => {
  const s = hold(60, 2);
  days(s, 1, DAYS_PER_SEASON - 1);
  assert.equal(PT.petitionsOf(s).length, 0, 'circles formed this season: no petition');
  const heard = new Map();
  for (let d = DAYS_PER_SEASON; d < DAYS_PER_SEASON * 6; d++) {
    days(s, d, d);
    const pet = PT.petRec(s);
    assert.ok(pet.heard <= 3, `day ${d}: heard ${pet.heard}`);
    heard.set(sea(d), pet.heard);
    // refuse whatever letter came, so more circles stay aggrieved and keep asking
    for (const l of (s.st.letters || []).slice()) if (l.data && l.data.k === 'plea') answer(s, l, 2);
  }
  console.log(`heard per season: ${[...heard.values()].join(', ')}; waiting at the end: ${PT.petitionsOf(s).filter((p) => p.st === 'wait').length}`);
  assert.ok([...heard.values()].some((n) => n === 3), `some season heard 3 (${[...heard.values()]})`);
  const waiting = PT.petitionsOf(s).filter((p) => p.st === 'wait');
  assert.ok(waiting.length > 0, 'some petitions wait');
  const p = waiting[0], c0 = C.circleById(s, p.c).st;
  const d = DAYS_PER_SEASON * 6 + 1; at(s, d);
  PT.petitionsDay(s);
  if (PT.petitionById(s, p.id) && PT.petitionById(s, p.id).st === 'wait') assert.equal(C.circleById(s, p.c).st, c0 - 1, 'waiting costs standing');
  // determinism: same state, same petitions
  const t = hold(60, 2);
  days(t, 1, DAYS_PER_SEASON * 2);
  const u = hold(60, 2);
  days(u, 1, DAYS_PER_SEASON * 2);
  assert.equal(JSON.stringify(t.colony.polity.pet), JSON.stringify(u.colony.polity.pet));
  assert.equal(stateHash(t), stateHash(u));
});

/** A hold with one petition of row `rowId` heard from circle cid (made by hand, so the test picks the demand). */
function petition(s, cid, rowId, day) {
  at(s, day);
  const pet = PT.ensurePet(s), c = C.circleById(s, cid);
  const b = PT.resolveDemand(s, c, def('circleDemand', rowId), day);
  assert.ok(b, `${rowId} fits ${cid}`);
  const p = { id: pet.id++, c: cid, ...b, ask: day, st: 'heard', due: -1, base: 0, sold: false, lt: null };
  pet.list.push(p);
  return p;
}

test('a promise is judged on its deadline (and a grant every dawn)', () => {
  const s = hold(60, 3);
  days(s, 1, 2);
  const cid = 'hearthbound';
  assert.ok(C.circleById(s, cid), 'the Hearthbound formed');
  const p = petition(s, cid, 'hearth_ale', 3);
  const st0 = C.circleById(s, cid).st;
  assert.equal(PT.answerPetition(s, p.id, 1), null);
  assert.equal(C.circleById(s, cid).st, st0 + p.w, 'a promise counts as granted now');
  assert.equal(p.st, 'promise');
  assert.equal(p.due, 3 + p.days);
  // no ale in store on every dawn before the deadline: the promise stands
  for (let d = 4; d < p.due; d++) { at(s, d); PT.petitionsDay(s); assert.ok(PT.petitionById(s, p.id), `day ${d}: still open`); }
  const stBefore = C.circleById(s, cid).st;
  at(s, p.due); PT.petitionsDay(s);
  assert.equal(PT.petitionById(s, p.id), null, 'judged on the deadline');
  assert.equal(C.circleById(s, cid).st, Math.max(-100, stBefore - 2 * p.w), 'a broken promise costs double');
  assert.ok(s.col.filter((c) => c.thoughts.some((t) => t[0] === 'promise_broken')).length >= 1, 'and its people feel it (v0.12.3)');
  // the same as a grant breaks on the first dawn below its stock, for weight once
  const only = (keep) => { const pet = PT.petRec(s); pet.list = pet.list.filter((x) => x.c !== cid || x.id === keep.id); pet.raised[cid] = 1e9; };
  const q = petition(s, cid, 'hearth_ale', p.due + 1);
  only(q);
  PT.answerPetition(s, q.id, 0);
  const st1 = C.circleById(s, cid).st;
  at(s, p.due + 2); PT.petitionsDay(s);
  assert.equal(PT.petitionById(s, q.id), null, 'a grant is judged every dawn');
  assert.equal(C.circleById(s, cid).st, Math.max(-100, st1 - q.w));
  // a kept promise: a law the circle asked for is in force on the deadline (and not before it is judged)
  const g = 'forgebond';
  const pg = PT.petRec(s); pg.list = pg.list.filter((x) => x.c !== g); pg.raised[g] = 1e9;
  const r = petition(s, g, 'guild_monopoly', p.due + 3);
  PT.answerPetition(s, r.id, 1);
  s.colony.polity.laws = { monopoly: 'on' };
  const st2 = C.circleById(s, g).st;
  at(s, r.due - 1); PT.petitionsDay(s);
  assert.ok(PT.petitionById(s, r.id), 'not judged before its deadline');
  at(s, r.due); PT.petitionsDay(s);
  assert.equal(PT.petitionById(s, r.id), null, 'judged on its deadline');
  assert.equal(C.circleById(s, g).st, st2, 'kept: no cost');
  delete s.colony.polity.laws;
});

test('a broken ban opens a justice case (the Steward answers for it)', () => {
  const s = hold(60, 4);
  days(s, 1, 2);
  const cid = 'forgebond';
  assert.ok(C.circleById(s, cid));
  const p = petition(s, cid, 'forge_ban', 3);
  PT.answerPetition(s, p.id, 0);
  assert.ok(PT.banBars(s, 'sword', null));
  const cases0 = (s.colony.cases || []).length;
  PT.noteBanTrade(s, 'sword', 'iron', 1);
  assert.equal(PT.petitionById(s, p.id), null, 'the granted ban is broken at once');
  const cases = s.colony.cases || [];
  assert.equal(cases.length, cases0 + 1, 'a case opened');
  const k = cases[cases.length - 1];
  assert.equal(k.kind, 'mandate');
  assert.equal(k.off, s.colony.offices.steward, 'the Steward answers for it');
  assert.ok(C.membersOf(s, cid).includes(k.vic), 'a member of the circle is wronged');
  // a promised ban: the trade marks it, the case comes on the deadline
  const q = petition(s, cid, 'forge_ban', 4);
  PT.answerPetition(s, q.id, 1);
  PT.noteBanTrade(s, 'sword', null, 1);
  assert.ok(PT.petitionById(s, q.id), 'a promise waits for its deadline');
  at(s, q.due); PT.petitionsDay(s);
  assert.equal(PT.petitionById(s, q.id), null);
  assert.equal((s.colony.cases || []).length, cases0 + 2);
});

test('Steward mode never grants a law-breaking demand (every demand row, under every law setting)', () => {
  const s = hold(60, 5);
  days(s, 1, 2);
  // law settings to sweep: the Rule (vote or not), Trade, Faith
  const rule = def('law', 'rule').options.map((o) => o.id), trade = def('law', 'trade').options.map((o) => o.id), faith = def('law', 'faith').options.map((o) => o.id);
  const r = s.colony.polity;
  let n = 0, breaking = 0, grants = 0;
  const circles = C.circlesOf(s);
  for (const ru of rule) for (const tr of trade) for (const fa of faith) {
    r.laws = { rule: ru, trade: tr, faith: fa };
    for (const c of circles) for (const row of all('circleDemand')) {
      if (row.circle ? row.circle !== c.row : row.family !== c.fam) continue;
      const b = PT.resolveDemand(s, c, row, 3);
      if (!b) continue;
      const p = { id: -1, c: c.id, ...b, st: 'heard', due: -1, base: 0, sold: false };
      const ch = PT.stewardChoice(s, p);
      n++;
      if (PT.breaksLaw(s, p)) { breaking++; assert.notEqual(ch, 0, `${row.id} for ${c.id} under ${ru}/${tr}/${fa}`); }
      if (ch === 0) grants++;
      assert.notEqual(ch, 1, 'the Steward never promises');
    }
  }
  console.log(`steward sweep: ${n} demands, ${breaking} law-breaking (0 granted), ${grants} granted`);
  assert.ok(n > 200 && breaking > 20 && grants > 0, `n ${n}, law-breaking ${breaking}, grants ${grants}`);
  // end to end: with the setting on, petitions are answered with no letter, and a ban under Free trade is refused
  delete r.laws;
  PT.setStewardAnswers(s, true);
  const p = petition(s, 'forgebond', 'forge_ban', 3);
  p.st = 'wait';
  const before = (s.st.letters || []).filter((l) => l.data && l.data.k === 'plea').length;
  const fst = C.circleById(s, 'forgebond').st;
  at(s, 3); PT.petitionsDay(s);
  assert.equal(PT.petitionById(s, p.id), null, 'refused');
  assert.equal(C.circleById(s, 'forgebond').st, Math.max(-100, fst - p.w), 'one day waiting is free (waitEvery 5), then refused (weight)');
  assert.equal((s.st.letters || []).filter((l) => l.data && l.data.k === 'plea').length, before, 'no new petition letter');
  assert.ok(PT.petitionsOf(s).every((x) => x.st !== 'heard'), 'no petition waits on a letter');
});

test('a petition letter: Grant in one answer; a lapsed letter takes the Steward\'s answer', () => {
  const s = hold(60, 6);
  days(s, 1, DAYS_PER_SEASON * 3);
  const l = (s.st.letters || []).find((x) => x.data && x.data.k === 'plea');
  assert.ok(l, 'a petition letter waits');
  assert.deepEqual(l.choices, ['Grant', 'Promise', 'Refuse']);
  const p = PT.petitionById(s, l.data.pid);
  const st0 = C.circleById(s, p.c).st;
  assert.equal(answer(s, l, 0), null);
  assert.equal(C.circleById(s, p.c).st, Math.min(100, st0 + p.w));
  assert.ok(['grant'].includes(PT.petitionById(s, p.id) ? PT.petitionById(s, p.id).st : 'grant'));
  const view = PT.petitionsOf(s)[0];
  if (view) { const v = PT.petitionView(s, view); assert.ok(v.circle && typeof v.standing === 'number' && Array.isArray(v.grant)); }
  assert.equal(letterById(s, l.id), null);
  // a letter left past its time: the Steward's answer (here a ban under Free trade: refused, never granted)
  const pet = PT.petRec(s), day = Math.floor(s.tick / TICKS_PER_DAY) + 1;
  pet.list = pet.list.filter((x) => x.c !== 'forgebond' && x.st !== 'wait'); pet.raised.forgebond = 1e9; pet.heard = 0; pet.sea = sea(day);
  const q = petition(s, 'forgebond', 'forge_ban', day); q.st = 'wait';
  const fst = C.circleById(s, 'forgebond').st;
  PT.petitionsDay(s);
  const lq = (s.st.letters || []).find((x) => x.data && x.data.pid === q.id);
  assert.ok(lq, 'the ban was heard by letter');
  s.tick = lq.until;
  assert.equal(answer(s, lq, lq.deflt), null);
  assert.equal(PT.petitionById(s, q.id), null);
  assert.equal(C.circleById(s, 'forgebond').st, Math.max(-100, fst - q.w), 'one day waiting is free (waitEvery 5), then the Steward refused it');
});

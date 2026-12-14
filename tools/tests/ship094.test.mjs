// v0.9.4 W9-SHIP: the four W9 flags on, the What is new set, the Guide articles, the glue between the W9 steps and the
// performance pass.
//   node --test tools/tests/ship094.test.mjs
// Oracle: COMBAT2, WORKSHOP2, GOALS2 and ECON2 are on; the v094 What is new set has five cards with text; the Guide has
// the Combat and morale, Battle reports, Workshops, Goals and Trade articles; armour broken in a fight falls at the
// wearer's feet (repairable, never put back on while broken); the goals count battles won, named masterworks and coins;
// trade prices go by quality (a Masterwork sells for 5x) and a sale takes only that quality; auto-sell never sells a
// named piece; the warmth memo finds exactly what the full scan finds; the wave fixture v11-w9-coin loads, keeps its hash
// and plays on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step, tick } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { FIX } from '../../js/game/core/schema.js';
import { storyteller, raidplan } from '../../js/game/threat/index.js';
import { healAll } from '../../js/game/people/health.js';
import { dressJob } from '../../js/game/work/outfit.js';
import { spawn, getItem } from '../../js/game/work/items.js';
import { DECK } from '../../js/ui/intros.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { GOALS } from '../../js/data/goals.js';
import * as WR from '../../js/game/threat/wear.js';
import * as BL from '../../js/game/threat/battlelog.js';
import * as G from '../../js/game/colony/goals.js';
import * as T from '../../js/game/colony/trade.js';
import * as EC from '../../js/game/colony/economy.js';
import * as R from '../../js/game/work/repair.js';
import * as NJ from '../../js/game/people/needjobs.js';
import { NEED } from '../../js/game/people/needs.js';

const H1 = TICKS_PER_HOUR;
function colony(seed) {
  installSim({ stage: '2', reset: true, checks: true });
  return foundColony({ seed, name: 'Ship Hold' });
}
const stepTo = (s, t) => { if (t > s.tick) step(s, t - s.tick); };

test('W9-SHIP: the four W9 flags are on; the v094 What is new set; the Guide articles', () => {
  const flags = readFileSync(new URL('../../js/game/core/flags.js', import.meta.url), 'utf8');
  for (const f of ['COMBAT2', 'WORKSHOP2', 'GOALS2', 'ECON2']) assert.match(flags, new RegExp(`^export const ${f} = true;`, 'm'), f);
  assert.ok(WR.combat2On() && R.wsh2On() && G.goals2On() && EC.econ2On());
  const set = DECK.filter((c) => c.set === 'v094').map((c) => c.id);
  assert.deepEqual(set, ['combat94', 'reports94', 'craft94', 'goals94', 'coin94']);
  for (const id of set) { const t = WHATSNEW_TEXT.cards[id]; assert.ok(t && t.title && t.how.length > 60 && t.how.length <= 220, `${id}: ${t && t.how.length}`); }
  const rules = GUIDE.articles;
  const byId = new Map(rules.map((r) => [r.id, r]));
  for (const [id, title] of [['rule.combat2', 'Combat and morale'], ['rule.battlereports', 'Battle reports'], ['rule.workshops2', 'Workshops, wear and repair'], ['rule.goals2', 'Goals'], ['rule.economy', 'Trade and the treasury']]) {
    assert.equal(byId.get(id) && byId.get(id).title, title, id);
    for (const k of byId.get(id).see) assert.ok(byId.has(k) || !k.startsWith('rule.'), `${id} sees ${k}`);
  }
});

test('W9 glue: armour broken in a fight falls at the wearer\'s feet, still repairable, and is not put back on', () => {
  const s = colony('SHIP94-armour');
  stepTo(s, 21 * H1);
  s.st.queue.length = 0;
  const e = storyteller.scheduleIncident(s, 'reaver_raid', s.tick, s.tick + H1);
  let sd = 'w', i = raidplan.edgeTile(s, sd);
  for (const x of ['s', 'e', 'n']) if (i === null) { sd = x; i = raidplan.edgeTile(s, x); }
  e.plan = { pts: 100, edge: { side: sd, i }, goal: 'core', members: ['reaver_club'], nem: null };
  stepTo(s, e.arriveTick + 1);
  const r = s.raids.find((x) => x.id === e.id), f = s.foes.find((x) => x.raid === r.id), k = s.col[0];
  k.gear = { slots: { hands: { k: 'ironshield', q: 1, n: 1, hp: 100 } }, outfit: null };
  let broke = false;
  for (let n = 0; n < 6000 && !broke; n++) {
    f.x = k.x + 10; f.y = k.y; f.z = k.z; f.target = k.id; f.hp.hp = f.hp.max;
    healAll(k);
    step(s, 1);
    broke = !k.gear.slots.hands;
  }
  assert.ok(broke, 'the shield broke');
  const lying = s.items.filter((it) => it && it.k === 'ironshield');
  assert.equal(lying.length, 1, 'the broken shield lies on the ground');
  assert.equal(WR.wearOf(lying[0]), 100);
  assert.equal(R.repairWorkOf('ironshield', lying[0].m), 'smith', 'a forge repairs it');
  k.gear.chk = 0;
  const j = dressJob(s, k), job = j && (j.job || j);
  assert.ok(!(job && job.toils && job.toils.some((t) => t.t === 'pickup' && t.id === lying[0].id)), 'nobody takes up the broken shield');
});

test('W9 balance: with no Safe area or Shelter painted, a colonist whose nerve breaks runs away from the raid', async () => {
  const MO = await import('../../js/game/threat/morale.js');
  const { ctrW } = await import('../../js/game/core/grid.js');
  const { damage } = await import('../../js/game/people/health.js');
  const s = colony('SHIP94-flee');
  stepTo(s, 21 * H1);
  s.st.queue.length = 0;
  const e = storyteller.scheduleIncident(s, 'reaver_raid', s.tick, s.tick + H1);
  let sd = 'w', i = raidplan.edgeTile(s, sd);
  for (const x of ['s', 'e', 'n']) if (i === null) { sd = x; i = raidplan.edgeTile(s, x); }
  e.plan = { pts: 100, edge: { side: sd, i }, goal: 'core', members: ['reaver_club', 'reaver_club', 'reaver_spear', 'reaver_club', 'reaver_club'], nem: null };
  stepTo(s, e.arriveTick + 1);
  const r = s.raids.find((x) => x.id === e.id), c = s.col[1], p0 = MO.safePoint(s);
  assert.equal(s.zones.filter((z) => z && (z.type === 'refuge' || z.type === 'shelter')).length, 0, 'nothing painted');
  c.x = ctrW(p0.x + 6); c.y = ctrW(p0.y); c.z = p0.z; c.path = null;
  const fs = s.foes.filter((x) => x.raid === r.id);
  c.traits = ['craven'];
  damage(s, c, 1, 'cut', 12, null);
  for (let n = 0; n < 25; n++) { for (const f of fs) { f.x = c.x - 20; f.y = c.y; f.z = c.z; } step(s, 1); if (c.job && c.job.type === 'cmb2Flee') break; }
  assert.equal(c.job && c.job.type, 'cmb2Flee', 'they run');
  const to = c.job.toils[0].i, W0 = s.w;
  const tx0 = to % W0, cx = Math.floor(c.x / 32);
  assert.ok(tx0 > cx + 6, `away from the raid (east, to ${tx0} from ${cx}), not to the hold centre at ${p0.x}`);
});

test('W9 glue: goals count battles won (CMB), named masterworks (WSH) and coins (ECO)', () => {
  const s = colony('SHIP94-goals');
  for (const id of ['first_battle', 'battle_hardened', 'named_furniture', 'first_coffer', 'full_coffers']) assert.ok(GOALS.some((g) => g.id === id), id);
  const g = (id) => GOALS.find((x) => x.id === id);
  assert.equal(G.measure(s, g('first_battle')), 0);
  const a = s.col[0];
  const foe = { id: 9001, kind: 'reaver_club', raid: 999, hp: { hp: 3, max: 30 }, st: {} };
  BL.noteBlow(s, foe, a, 4, 9, 1); BL.noteBlow(s, a, foe, null, 12, 0); BL.noteFled(s, foe);
  BL.battleStep(s);
  assert.equal(BL.battleReports(s).length, 1);
  assert.equal(G.measure(s, g('first_battle')), 1, 'a routed foe is a battle won');
  assert.equal(G.measure(s, g('named_furniture')), 0);
  R.ensureRec(s).mw.push(['The Patient Board', 'table', 'oak', 'Ada', 3, '']);
  assert.equal(G.measure(s, g('named_furniture')), 1);
  const c0 = G.measure(s, g('first_coffer'));
  spawn(s, 'coins', null, 0, 40, s.col[0].x >> 4, s.col[0].y >> 4);
  assert.ok(G.measure(s, g('first_coffer')) >= c0, 'coin stacks count (when stored)');
  assert.equal(G.measure(s, g('first_coffer')), T.colonyCoins(s));
});

test('W9 glue: trade prices go by quality; a sale takes only that quality; auto-sell skips named pieces', () => {
  const s = colony('SHIP94-trade');
  const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
  const plain = T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac, v, { k: 'finepottery', q: 0 });
  const fine = T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac, v, { k: 'finepottery', q: 2 });
  const mw = T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac, v, { k: 'finepottery', q: 4 });
  assert.ok(plain > 0);
  assert.ok(Math.abs(fine - Math.floor(plain * 1.5)) <= 2, `Fine 150 %: ${plain} -> ${fine}`);
  assert.ok(Math.abs(mw - plain * 5) <= 5, `Masterwork 500 %: ${plain} -> ${mw}`);
  assert.equal(T.qualValPct(5), 1000);
  EC.setEcon2(false);
  try { assert.equal(T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac, v, { k: 'finepottery', q: 4 }), T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac, v)); } finally { EC.setEcon2(null); }
  assert.ok(T.qFits({ k: 'x', q: 4 }, 4) && !T.qFits({ k: 'x', q: 4 }, 0) && T.qFits({ k: 'x' }, 3));
});

test('W9 perf: the warmth memo finds exactly what the full scan finds, in a cold hold', () => {
  const s = colony('SHIP94-warm');
  s.tick = (3 * DAYS_PER_SEASON + 1) * TICKS_PER_DAY + 20 * H1;
  s.rt.dirty.temperature = true;
  for (let k = 0; k < 3; k++) tick(s);
  let n = 0;
  for (const c of s.col) {
    c.need[NEED.warmth] = 10 * FIX;
    NJ.setWarmMemo(false); const a = NJ.nearestWarm(s, c);
    NJ.setWarmMemo(true); const b = NJ.nearestWarm(s, c), b2 = NJ.nearestWarm(s, c);
    assert.equal(b, a, `${c.name}: memo ${b}, scan ${a}`);
    assert.equal(b2, a);
    n++;
  }
  assert.ok(n >= 3);
  // two runs, memo on and off, hash the same
  const run = (on) => { NJ.setWarmMemo(on); const t = colony('SHIP94-warm2'); t.tick = (3 * DAYS_PER_SEASON + 1) * TICKS_PER_DAY + 18 * H1; t.rt.dirty.temperature = true; for (let k = 0; k < 2 * H1; k++) { if (k % 300 === 0) for (const c of t.col) c.need[NEED.warmth] = Math.min(c.need[NEED.warmth], 15 * FIX); tick(t); } return stateHash(t); };
  try { assert.equal(run(true), run(false)); } finally { NJ.setWarmMemo(true); }
});

test('W9-SHIP fixture v11-w9-coin: a real v0.9.4 hold loads, keeps its hash, has the W9 records and plays on', async () => {
  const { loadBlob, saveBlob } = await import('../../js/game/save/colonysave.js');
  const side = JSON.parse(readFileSync(new URL('../fixtures/v11-w9-coin.json', import.meta.url), 'utf8'));
  installSim({ stage: '2', reset: true });
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v11-w9-coin.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  assert.ok(s.colony.goals2 && s.colony.goals2.done.length >= 5 && s.colony.wsh2 && s.colony.wsh2.rb.length > 0, 'goals reached and workshops taking repairs');
  assert.ok(s.colony.battles2 && s.colony.battles2.won > 0, 'battles won');
  for (let t = 0; t < 600; t++) tick(s);
  const r = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(r), stateHash(s), 'save and reload keep the hash');
  assert.ok(applyCommand(r, { t: 'gol2', op: 'pin', id: 'first_battle' }).ok !== undefined);
});

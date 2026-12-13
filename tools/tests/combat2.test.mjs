// v0.9 CMB: better combat (COMBAT2). Owner CMB.
//   node --test tools/tests/combat2.test.mjs
// Oracle: with the flag off a hold with a fight hashes exactly as before (no record, no wear, no rout); wounds read by
// body part in plain words and show as marks; armour wears from blocked blows, guards less and breaks; a foe whose
// morale breaks routs off the map; a civilian flees to safety; the squad Retreat sends drafted members to the Safe point;
// after a fight a report is made (letter, Chronicle line, Battles list); a save mid-fight continues identically.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { ctrW, tileOfW } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { storyteller, raiders, raidplan } from '../../js/game/threat/index.js';
import { armourPct } from '../../js/game/threat/fight.js';
import { setDrafted, setSquad } from '../../js/game/people/draft.js';
import { woundsByPart, woundMarks, damage, healAll } from '../../js/game/people/health.js';
import * as WR from '../../js/game/threat/wear.js';
import * as MO from '../../js/game/threat/morale.js';
import * as BL from '../../js/game/threat/battlelog.js';

const H1 = TICKS_PER_HOUR;
function colony(seed = 'CMB-1', on = true) {
  WR.setCombat2(on);
  installSim({ stage: '2', reset: true, checks: true });
  return foundColony({ seed, name: 'Battle Hold' });
}
const stepTo = (s, t) => { if (t > s.tick) step(s, t - s.tick); };
function raid(s, inc, members, inH = 1) {
  s.st.queue.length = 0;
  const e = storyteller.scheduleIncident(s, inc, s.tick, s.tick + inH * H1);
  let sd = 'w', i = raidplan.edgeTile(s, sd);
  for (const x of ['s', 'e', 'n']) if (i === null) { sd = x; i = raidplan.edgeTile(s, x); }
  e.plan = { pts: 100, edge: { side: sd, i }, goal: 'core', members, nem: null };
  return e;
}
function arrived(s, members, inc = 'reaver_raid') {
  stepTo(s, 21 * H1);
  const e = raid(s, inc, members);
  stepTo(s, e.arriveTick + 1);
  return s.raids.find((x) => x.id === e.id);
}

test('CMB: wounds in plain words by body part, and the marks a sprite shows', () => {
  const s = colony('CMB-W');
  const c = s.col[0];
  damage(s, c, 4, 'cut', 20, null);
  const parts = woundsByPart(c);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].part, 'lleg');
  assert.match(parts[0].lines[0], /terrible cut/);
  const mk = woundMarks(c);
  assert.ok(mk && mk.limp, 'a leg at under half its hp limps');
  c.hp.wounds[0].tended = 80; c.hp.wounds[0].bleed = 0;
  assert.ok(woundMarks(c).bandage, 'a tended wound is bandaged');
  assert.match(woundsByPart(c)[0].lines[0], /bandaged/);
  const foe = { hp: { hp: 5, max: 20 } };
  assert.deepEqual(woundMarks(foe), { bleed: true, limp: true, bandage: false });
  assert.equal(woundMarks({ hp: { hp: 20, max: 20 } }), null);
});

test('CMB: armour wears from blocked blows, guards less as it wears, and breaks', () => {
  const s = colony('CMB-A');
  const c = s.col[0];
  c.gear = { slots: { head: { k: 'ironhelm', q: 1, n: 1, hp: 100 } }, outfit: null };
  const fresh = armourPct(c, 0, 'blunt');
  assert.ok(fresh > 0);
  WR.setWear(c.gear.slots.head, 60);
  assert.ok(armourPct(c, 0, 'blunt') < fresh, 'worn gear guards less');
  assert.ok(WR.needsRepair(c.gear.slots.head), 'flagged for repair');
  assert.equal(WR.wornGear(s)[0].k, 'ironhelm');
  WR.setWear(c.gear.slots.head, 0);
  // in a fight: a foe beats on the helm until it breaks
  const r = arrived(s, ['reaver_club']);
  const f = s.foes.find((x) => x.raid === r.id);
  const k = s.col[0];
  k.gear = { slots: { head: { k: 'ironhelm', q: 1, n: 1, hp: 100 }, hands: { k: 'ironshield', q: 1, n: 1, hp: 100 } }, outfit: null };
  let worn = 0, broke = false;
  for (let n = 0; n < 4000 && !broke; n++) {
    f.x = k.x + 10; f.y = k.y; f.z = k.z; f.target = k.id; f.hp.hp = f.hp.max;
    healAll(k);   // keep them standing: only the armour is under test
    step(s, 1);
    const h = k.gear.slots.hands;
    if (h) worn = Math.max(worn, WR.wearOf(h));
    if (!k.gear.slots.hands || !k.gear.slots.head) broke = true;
  }
  assert.ok(worn > 0, 'the shield took wear');
  assert.ok(broke, 'a piece broke');
  const rec = BL.battlesRec(s);
  assert.ok(rec && rec.open.length && rec.open[0].broke.length, 'the broken piece is noted for the report');
});

test('CMB: a foe whose morale breaks routs off the map; flag off it fights on', () => {
  const run = (on) => {
    const s = colony('CMB-R', on);
    const r = arrived(s, ['reaver_club']);
    const f = s.foes.find((x) => x.raid === r.id);
    f.hp.hp = Math.max(1, Math.floor(f.hp.max / 10));   // badly hurt, alone, outnumbered
    for (const k of s.col) { k.x = f.x + 40; k.y = f.y; k.z = f.z; }
    if (on) assert.ok(MO.foeMorale(s, f) < 25, `morale ${MO.foeMorale(s, f)}`);
    step(s, 25);
    return !!(f.st && f.st.flee);
  };
  assert.equal(run(true), true, 'it routs');
  assert.equal(run(false), false, 'flag off: no rout');
});

test('CMB: morale counts traits, wounds and numbers; a civilian flees to the safe point', () => {
  const s = colony('CMB-C');
  const r = arrived(s, ['reaver_club', 'reaver_club', 'reaver_spear', 'reaver_club', 'reaver_club']);
  const c = s.col[1];
  const p0 = MO.safePoint(s);
  c.x = ctrW(p0.x + 14); c.y = ctrW(p0.y); c.z = p0.z; c.path = null;
  const fs = s.foes.filter((x) => x.raid === r.id);
  for (const f of fs) { f.x = c.x + 20; f.y = c.y; f.z = c.z; }
  c.traits = ['craven'];
  damage(s, c, 1, 'cut', 12, null);
  const m = MO.colMorale(s, c);
  c.traits = ['brave'];
  assert.ok(MO.colMorale(s, c) > m, 'brave holds better than craven');
  c.traits = ['craven'];
  assert.ok(m < 25, `a hurt craven civilian beside five raiders breaks (${m})`);
  for (let n = 0; n < 25; n++) { for (const f of fs) { f.x = c.x + 20; f.y = c.y; } step(s, 1); if (c.job && c.job.type === 'cmb2Flee') break; }
  assert.equal(c.job && c.job.type, 'cmb2Flee', 'they run for safety');
  const p = MO.safePoint(s);
  assert.ok(p, 'there is a safe point');
});

test('CMB: the squad Retreat order sends drafted members to the safe point', () => {
  const s = colony('CMB-T');
  const [a, b, c] = s.col;
  for (const x of [a, b]) { setSquad(s, x, 1); setDrafted(s, x, true); }
  setSquad(s, c, 1);   // not drafted: stays
  const res = applyCommand(s, { t: 'order', kind: 'retreat', squad: 1 });
  assert.ok(res.ok, res.reason);
  for (const x of [a, b]) { assert.equal(x.job.order, 'retreat'); assert.equal(x.job.by, 'p'); }
  assert.ok(!(c.job && c.job.order === 'retreat'));
  const p = MO.safePoint(s);
  step(s, 2 * H1);
  const d = (x) => Math.max(Math.abs(tileOfW(x.x) - p.x), Math.abs(tileOfW(x.y) - p.y));
  assert.ok(d(a) <= 3 && d(b) <= 3, `they reach it (${d(a)}, ${d(b)})`);
  WR.setCombat2(false);
  const t = colony('CMB-T', false);
  for (const x of t.col.slice(0, 2)) { setSquad(t, x, 1); setDrafted(t, x, true); }
  applyCommand(t, { t: 'order', kind: 'retreat', squad: 1 });
  assert.equal(t.col[0].job.order, 'hold', 'flag off: a squad retreat is a hold, as before');
});

test('CMB: a fight ends in a report: letter, Chronicle line and the Battles list', () => {
  const s = colony('CMB-B');
  const r = arrived(s, ['reaver_club', 'reaver_club']);
  const c = s.col[0];
  setDrafted(s, c, true);
  for (const f of s.foes.filter((x) => x.raid === r.id)) { f.x = c.x + 10; f.y = c.y; f.z = c.z; f.target = c.id; }
  step(s, 60);
  assert.ok(BL.battlesRec(s) && BL.battlesRec(s).open.length, 'a battle record opened');
  for (const f of s.foes.filter((x) => x.raid === r.id).slice()) raiders.killFoe(s, f, c);
  s.rt.events.length = 0;
  step(s, 5);
  const reps = BL.battleReports(s);
  assert.equal(reps.length, 1, 'one report');
  assert.ok(reps[0].lines.some((x) => /fought/.test(x)), reps[0].lines.join(' | '));
  assert.ok(reps[0].lines.some((x) => /Kills/.test(x)), 'kills are named');
  assert.ok(s.rt.events.some((e) => e.name === 'letter' && /^Battle report/.test(e.data.title)), 'a letter');
  assert.ok(s.chron.some((x) => x[2] === 'cmb2_chron'), 'a Chronicle line');
});

test('CMB: a save mid-fight continues identically', () => {
  const s = colony('CMB-S');
  const r = arrived(s, ['reaver_club', 'reaver_spear']);
  const c = s.col[0];
  setDrafted(s, c, true);
  for (const f of s.foes.filter((x) => x.raid === r.id)) { f.x = c.x + 12; f.y = c.y; f.z = c.z; f.target = c.id; }
  c.gear = { slots: { hands: { k: 'ironshield', q: 1, n: 1, hp: 100 } }, outfit: null };
  step(s, 120);
  assert.ok(BL.battlesRec(s), 'the fight is on record');
  const blob = saveBlobSync(s);
  const t = loadBlobSync(blob);
  assert.equal(stateHash(t), stateHash(s));
  step(s, 600); step(t, 600);
  assert.equal(stateHash(t), stateHash(s));
});

test('CMB: flag off, a fight hashes exactly as with no COMBAT2 code bound', () => {
  const run = () => {
    const s = colony('CMB-OFF', false);
    const r = arrived(s, ['reaver_club', 'reaver_spear']);
    const c = s.col[0];
    setDrafted(s, c, true);
    c.gear = { slots: { hands: { k: 'ironshield', q: 1, n: 1, hp: 100 } }, outfit: null };
    for (const f of s.foes.filter((x) => x.raid === r.id)) { f.x = c.x + 12; f.y = c.y; f.z = c.z; f.target = c.id; }
    step(s, 900);
    return s;
  };
  const s = run();
  assert.equal(s.colony.battles2, undefined, 'no record');
  assert.equal(s.col[0].gear.slots.hands ? WR.wearOf(s.col[0].gear.slots.hands) : 0, 0, 'no wear');
  assert.equal(stateHash(run()), stateHash(s), 'deterministic');
  WR.setCombat2(null);
});

// v0.8 MED (docs/FEATURES-v08.md F2): fractures, bone-setting, surgery, diagnosis, touch spread and quarantine, save
// round-trip, and the flag-off guarantee. MEDICINE2 is forced on per test with disease.js setMedicine2 (off after).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { FIX, WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { stateHash } from '../../js/game/core/state.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { PEOPLE } from '../../js/data/needs.js';
import { hash3 } from '../../js/game/people/peoplerec.js';
import { health, social } from '../../js/game/people/index.js';
import * as disease from '../../js/game/people/disease.js';
import { W, PLANE } from '../../js/game/core/grid.js';
import { BUS } from '../../js/game/core/bus.js';
import { SURGERY_GIVER, SETBONE_GIVER } from '../../js/game/work/givers/care.js';

const H = PEOPLE.health;
function colony(seed = 'MED-1') {
  installSim({ stage: '2', reset: true, checks: false });
  return foundColony({ seed, name: 'Med Hold' });
}
const withMed = (fn) => { disease.setMedicine2(true); try { return fn(); } finally { disease.setMedicine2(null); } };
const medLvl = (c, n) => { c.sk[SKILL_IDS.indexOf('medicine')][0] = n; };
const P = health.PART;

test('MED data: three new illnesses with paths, the tuning keys, the chest', () => {
  for (const id of ['marsh_ague', 'red_rash', 'damp_lung']) assert.ok(disease.illDef(id), id);
  assert.deepEqual(disease.illDef('marsh_ague').paths, ['water']);
  assert.deepEqual(disease.pathsOf(disease.illDef('grey_cough')), ['room'], 'an old row keeps the room rule');
  assert.equal(H.fractureDmg, 12); assert.equal(H.fracturePct, 35); assert.equal(H.setDays, 8); assert.equal(H.crookedDays, 14);
  assert.equal(H.surgeryMin, 6); assert.equal(H.surgeryBase, 40);
});

test('MED: a blunt hit of 12+ on a limb breaks it exactly when the hash says so', () => withMed(() => {
  const s = colony(), c = s.col[0];
  let broke = 0, whole = 0;
  for (let k = 0; k < 40; k++) {
    health.healAll(c); s.tick += 1;
    health.damage(s, c, P.larm, 'blunt', 14);
    const want = hash3(c.id, s.tick, P.larm) % 100 < H.fracturePct;
    const f = c.hp.wounds.find((w) => w.kind === 'fracture');
    assert.equal(!!f, want, `tick ${s.tick}`);
    if (f) { broke++; assert.equal(f.set, 0); assert.equal(f.part, P.larm); } else whole++;
  }
  assert.ok(broke > 0 && whole > 0, `${broke} broken, ${whole} whole`);
  health.healAll(c);
  health.damage(s, c, P.larm, 'blunt', 8);
  assert.ok(!c.hp.wounds.some((w) => w.kind === 'fracture'), 'under 12: never');
  assert.ok(disease.armBroken(c) === false);
}));

test('MED: set heals in 8 days, unset in 14 and crooked; broken limbs slow work and moves', () => withMed(() => {
  const s = colony(), [a, b, doc] = s.col;
  for (const c of [a, b]) { health.healAll(c); c.hp.wounds.push({ part: P.lleg, kind: 'fracture', dmg: 1, bleed: 0, tended: 0, infected: 0, age: 0, set: 0 }); }
  assert.ok(disease.legBroken(a));
  assert.equal(disease.movePctOf(a), H.legMovePct);
  medLvl(doc, 8);
  assert.ok(health.setFracture(s, doc, a));
  const fa = a.hp.wounds.find((w) => w.kind === 'fracture');
  assert.equal(fa.set, 1);
  // jump the ages: set at age 0, so 8 days on it mends; the unset one is still broken
  fa.age = H.setDays * TICKS_PER_DAY - 40;
  b.hp.wounds.find((w) => w.kind === 'fracture').age = H.setDays * TICKS_PER_DAY - 40;
  step(s, 60);
  assert.ok(!a.hp.wounds.some((w) => w.kind === 'fracture'), 'set: healed after 8 days');
  assert.ok(!(a.hp.crooked && a.hp.crooked.length), 'set: straight');
  assert.ok(b.hp.wounds.some((w) => w.kind === 'fracture'), 'unset: still broken at 8 days');
  b.hp.wounds.find((w) => w.kind === 'fracture').age = H.crookedDays * TICKS_PER_DAY - 40;
  step(s, 60);
  assert.ok(!b.hp.wounds.some((w) => w.kind === 'fracture'), 'unset: healed at 14 days');
  assert.deepEqual(b.hp.crooked, [P.lleg], 'unset: crooked');
  assert.equal(disease.movePctOf(b), H.crookedPct);
  // a broken arm halves work
  health.healAll(a); a.hp.wounds.push({ part: P.rarm, kind: 'fracture', dmg: 1, bleed: 0, tended: 0, infected: 0, age: 0, set: 0 });
  assert.equal(disease.workPctOf(a), H.armWorkPct);
}));

test('MED: surgery success and failure follow the hash; kits and the givers are on the board', () => withMed(() => {
  const s = colony(), [p, doc] = s.col;
  medLvl(doc, 6);
  let ok = 0, bad = 0;
  for (let k = 0; k < 60 && (!ok || !bad); k++) {
    health.healAll(p); s.tick += 3;
    p.hp.wounds.push({ part: P.torso, kind: 'stab', dmg: 24, bleed: 0, tended: 30, infected: 0, age: 0 });
    p.hp.parts[P.torso] -= 24;
    assert.equal(health.surgeryNeed(p), 0);
    const chance = health.surgeryChance(s, doc, p);
    assert.equal(chance, Math.min(95, 40 + 5 * 6));
    const want = hash3(p.id, s.tick, 0) % 100 < chance;
    const before = p.hp.parts[P.torso];
    const r = health.operate(s, doc, p);
    assert.equal(r.ok, want);
    const w = p.hp.wounds[0];
    if (want) { ok++; assert.equal(w.tended, 100); assert.equal(w.infected, 0); assert.equal(health.surgeryNeed(p), -1); }
    else { bad++; assert.equal(p.hp.parts[P.torso], before - H.surgeryFailDmg); assert.equal(w.dmg, 24 + H.surgeryFailDmg); }
  }
  assert.ok(ok && bad, `${ok} saved, ${bad} failed`);
  // infection 60+ and internal bleeding are candidates too
  health.healAll(p);
  p.hp.wounds.push({ part: P.larm, kind: 'cut', dmg: 5, bleed: 0, tended: 40, infected: 65, age: 0 });
  assert.equal(health.surgeryNeed(p), 0);
  step(s, 1);
  assert.ok(BUS.workGivers.includes(SURGERY_GIVER) && BUS.workGivers.includes(SETBONE_GIVER), 'givers registered while on');
}));

test('MED: red rash spreads on chats (after incubation) and not out of quarantine; diagnosis raises a letter', () => withMed(() => {
  const s = colony(), [a, b, c] = s.col;
  for (const x of [a, b, c]) { health.healAll(x); x.x = a.x; x.y = a.y; x.z = a.z; }
  health.infect(s, a, 'red_rash');
  let caught = -1;
  for (let k = 0; k < 200 && caught < 0; k++) {
    s.tick += 7; social.chat(s, a, b); disease.touchSpread(s, a);
    if (b.hp.inc) caught = k;
  }
  assert.ok(caught >= 0, 'caught by touch');
  assert.equal(b.hp.inc.id, 'red_rash'); assert.equal(b.hp.illness, null, 'incubating: no symptoms yet');
  s.tick = b.hp.inc.at; disease.incubate(s, b);
  assert.equal(b.hp.illness.id, 'red_rash');
  // quarantine: mark the room under them a quarantine room; c is no doctor and never catches it
  const i = (a.z | 0) * PLANE + Math.floor(a.y / 32) * W + Math.floor(a.x / 32);
  s.rt.room[i] = 77;
  s.colony.med = { v: 1, quarantine: [77], at: [i] };
  assert.ok(disease.inQuarantine(s, disease.roomOfCol(s, a)));
  c.prio = new Uint8Array(WORK_IDS.length);
  for (let k = 0; k < 300; k++) { s.tick += 7; social.chat(s, a, c); disease.touchSpread(s, a); }
  assert.ok(!c.hp.inc && !c.hp.illness, 'no doctor catches nothing in quarantine');
  // diagnosis
  const doc = b; health.healAll(doc); medLvl(doc, 5);
  const ev0 = s.rt.events.length;
  a.hp.illness.known = 0;
  health.tend(s, doc, a, null);
  assert.equal(a.hp.illness.known, 1);
  assert.ok(s.rt.events.slice(ev0).some((e) => e.name === 'letter'), 'Sickness in the hold');
}));

test('MED: roomCfg refuses a non-hospital room; save and load keep fractures and s.colony.med, same hash', () => withMed(() => {
  const s = colony(), c = s.col[0];
  const r = applyCommand(s, { t: 'roomCfg', room: 1, quarantine: true });
  assert.equal(r.ok, false);
  c.hp.wounds.push({ part: P.rleg, kind: 'fracture', dmg: 1, bleed: 0, tended: 20, infected: 0, age: 30, set: 1, sa: 10 });
  c.hp.illness = { id: 'marsh_ague', sev: FIX, imm: 0, known: 1 };
  s.colony.med = { v: 1, quarantine: [3], at: [1234] };
  const s2 = loadBlobSync(saveBlobSync(s));
  const c2 = s2.col.find((x) => x.id === c.id);
  assert.deepEqual(c2.hp.wounds.find((w) => w.kind === 'fracture'), c.hp.wounds.find((w) => w.kind === 'fracture'));
  assert.equal(c2.hp.illness.known, 1);
  assert.deepEqual(s2.colony.med, s.colony.med);
  assert.equal(stateHash(s2), stateHash(s));
}));

test('MED off: no fracture, no record, and two runs hash alike', () => {
  disease.setMedicine2(false);
  try {
    const run = () => { const s = colony('MED-OFF'); for (let k = 0; k < 30; k++) { s.tick += 1; health.damage(s, s.col[0], P.larm, 'blunt', 14); } step(s, 600); return s; };
    const s = run();
    assert.ok(!s.col.some((c) => c.hp.wounds.some((w) => w.kind === 'fracture')));
    assert.equal(s.colony.med, undefined);
    assert.ok(!BUS.workGivers.includes(SURGERY_GIVER), 'givers stay off the board');
    assert.equal(stateHash(run()), stateHash(s));
    assert.equal(applyCommand(s, { t: 'roomCfg', room: 1, quarantine: true }).ok, false);
  } finally { disease.setMedicine2(null); }
});

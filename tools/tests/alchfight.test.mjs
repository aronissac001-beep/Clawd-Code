// Mixtures at work (v0.10.3 THROW; js/game/threat/alchfight.js, mixuse.js, mixstate.js; docs/SYSTEMS-V10.md, Alchemy).
// Oracles: every effect by every delivery that makes sense, on a colonist, a foe, an animal and a guest; harm is never thrown
// where a friend would be caught, and a healing flask goes to the friend who bleeds without an order; coated arrows and
// engine loads carry the effect and run out into plain shot; the stronger stays and opposites undo each other; the changed
// are themselves again on open ground, and dead if killed; raiders bring a flask rarely and only to a hold that makes its own;
// harm done to our own on an order is an assault; a save in the middle of a flight, a cloud and a change goes on the same way;
// and with nothing used, or the flag off, the hold hashes as before.
import './alch2url.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { setAlch2 } from '../../js/game/core/flags.js';
import { ctrW, tileOfW, idx, W, H, TER } from '../../js/game/core/grid.js';
import { FIX } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { fireCount, canBurn } from '../../js/game/world/fire.js';
import { gasUnits } from '../../js/game/world/gas.js';
import { startBreak } from '../../js/game/people/breaks.js';
import { endJob } from '../../js/game/work/reserve.js';
import { END, workHooks } from '../../js/game/work/jobs.js';
import { losClear } from '../../js/game/systems/pathing.js';
import { SIDE } from '../../js/game/world/pass.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { storyteller, raiders, raidplan } from '../../js/game/threat/index.js';
import { moraleOf } from '../../js/game/threat/morale.js';
import { reportLines, battlesRec } from '../../js/game/threat/battlelog.js';
import { setDrafted, setSquad, leaveMap } from '../../js/game/people/draft.js';
import { damage, kill, bleedRate, pain } from '../../js/game/people/health.js';
import { hasThought } from '../../js/game/people/mood.js';
import { spawn } from '../../js/game/work/items.js';
import { SKILL_IDS, WORK_IDS } from '../../js/game/core/schema.js';
import { spawnAnimal } from '../../js/game/animals/spawn.js';
import { fromPlain, toPlain } from '../../js/game/core/schema.js';
import { fireEngine } from '../../js/game/defence/engines.js';
import { fireBallista } from '../../js/game/defence/ballista.js';
import { ALCH_WORDS } from '../../js/data/alchemy.js';
import { ALCHF, FX } from '../../js/data/alchfight.js';
import * as MIX from '../../js/game/colony/alchemy.js';
import * as F from '../../js/game/threat/alchfight.js';

const H1 = 600;
// one mixture for each effect, strong enough to see
const KEY = { heal: 'spirit+gem.emerald', sleep: 'spirit+draught', frost: 'brine+gem.sapphire', smoke: 'water+ash', acid: 'water+acid', glow: 'water+glowcap', haste: 'water+gem.garnet',
  stoneskin: 'water+ingot.iron', fear: 'spirit+bone', change: 'spirit+gem.amber', blast: 'ember+saltpetre', fire: 'spirit+gem.ruby' };

function hold(seed = 'THR1') { installSim({ stage: '2', reset: true, checks: true }); return foundColony({ seed, name: 'Flask Hold' }); }
/** A bare field of 25 x 25 open tiles near the middle, with nothing that burns: its centre tile. */
function field(s, R = 12) {
  const cx = (W >> 1) + 20, cy = (H >> 1) + 20;
  for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
    const i = idx(x, y, 0), b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null;
    if (b) removeBuilding(s, b, false);
    s.L.plant[i] = 0; if (s.L.growth) s.L.growth[i] = 0;
    s.L.floor[i] = 0; s.L.roof[i] = 0;
    setTerrain(s, i, TER.DIRT);
  }
  s.anim.length = 0;
  return [cx, cy];
}
const ease = (s, c) => { if (c.job) endJob(s, c, END.CANCEL); return c; };
const put = (e, x, y) => { e.x = ctrW(x); e.y = ctrW(y); e.z = 0; e.path = null; return e; };
/** A raid on the map with its foes out of the way, and the field: { s, at: [x, y], foes, col }. */
function arena(seed, kinds = ['reaver_club'], o = {}) {
  const s = hold(seed), at = field(s);
  s.st.queue.length = 0;
  step(s, 5 * H1 - s.tick % H1);
  const e = storyteller.scheduleIncident(s, 'reaver_raid', s.tick, s.tick + 60);
  let sd = 'w', i = raidplan.edgeTile(s, sd);
  for (const x of ['s', 'e', 'n']) if (i === null) { sd = x; i = raidplan.edgeTile(s, x); }
  e.plan = { pts: 100, edge: { side: sd, i }, goal: 'core', members: kinds, nem: null };
  step(s, e.arriveTick + 1 - s.tick);
  assert.equal(s.foes.length, kinds.length, 'the raid came');
  s.foes.forEach((f, k) => { put(f, at[0] + 5, at[1] - 3 + 2 * k); if (o.hp) f.hp = { hp: o.hp, max: o.hp }; });
  s.col.forEach((c, k) => { put(c, at[0] - 11, at[1] - 11 + 2 * k); if (c.job) endJob(s, c, END.CANCEL); });
  return { s, at, foes: s.foes.slice(), col: s.col.slice() };
}
const T = (n) => ({ x: n[0], y: n[1], z: 0 });
const has = (e, a) => F.effectsOn(e).some((x) => x.aspect === a);
/** Run until everything in the air is down; those in `still` stay where they are meanwhile. */
const land = (s, ...still) => { const at = still.map((e) => [e, e.x, e.y]); let n = 0; while (F.shots(s).some((f) => !f.draw) && n++ < 200) { step(s, 1); for (const [e, x, y] of at) if (F.shots(s).some((f) => !f.draw)) { e.x = x; e.y = y; } } };
const give = (c, slot, key, n = 3) => { if (!c.gear) c.gear = { slots: {}, outfit: null }; c.gear[slot] = { k: slot === 'coat' ? 'coated' : 'flask', m: key, q: 0, n, hp: 100, age: 0, name: null, maker: null }; };
const reload = (s) => { const b = loadBlobSync(saveBlobSync(s)); return b && b.s ? b.s : b; };

// ---- every effect, every delivery --------------------------------------------------------------------------------------------------
for (const a of Object.keys(KEY)) {
  test(`${a}: thrown, it works on everyone where it lands and on nobody else`, () => {
    const { s, at, foes, col } = arena('T-' + a, ['reaver_club', 'reaver_club'], { hp: 400 });
    const [near, far] = foes;
    put(near, at[0], at[1]); put(far, at[0] + 9, at[1]);
    if (a === 'heal') near.hp.hp = 100;
    const hp0 = near.hp.hp, far0 = far.hp.hp, m0 = moraleOf(s, near);
    const r = F.useMix(s, KEY[a], { how: 'throw', by: col[0], at: T(at) });
    assert.equal(r.ok, true, r.why);
    assert.ok(F.shots(s).length === 1 && !F.liveClouds(s).length, 'it is in the air first');
    land(s, near, far);
    assert.equal(F.liveClouds(s).length, 1, 'and then it bursts');
    assert.ok(!F.effectsOn(far).length && far.hp.hp === far0, 'nine tiles away: nothing');
    if (a === 'blast') { assert.ok(near.hp.hp < hp0 - 20, `hurt: ${hp0 - near.hp.hp}`); assert.equal(fireCount(s), 0, 'a blast lights nothing'); return; }
    if (a === 'smoke') { assert.ok(F.inSmoke(s, near)); assert.ok(F.hiddenMix(s, col[0], near)); assert.equal(F.aimMix(s, near, far), FX.smoke.aimPct); return; }
    assert.ok(has(near, a), JSON.stringify(F.effectsOn(near)));
    if (a === 'heal') assert.ok(near.hp.hp > hp0);
    if (a === 'acid') { assert.ok(near.hp.hp < hp0); assert.ok(F.guardMix(near) > 100, 'its armour is eaten'); }
    if (a === 'fire') { const h1 = near.hp.hp; assert.ok(h1 < hp0); step(s, 45); assert.ok(near.hp.hp < h1, 'it goes on burning'); assert.equal(fireCount(s), 0, 'bare ground does not'); }
    if (a === 'glow') assert.ok(s.colony.alchw.li.length === 1 && s.L.terrain[F.liveClouds(s)[0].i] === TER.DIRT);
    if (a === 'fear') assert.ok(moraleOf(s, near) < m0, 'it loses heart');
    if (a === 'haste') assert.ok(F.speedMix(near) > 100 && F.everyMix(near, 40) < 40);
    if (a === 'stoneskin') assert.ok(F.guardMix(near) < 80);
    if (a === 'sleep' || a === 'change') { assert.ok(F.heldMix(near)); const x = near.x; put(col[1], at[0] + 1, at[1]); const h = col[1].hp.blood; step(s, 60); assert.ok(a === 'change' || near.x === x, 'it does not walk'); assert.equal(col[1].hp.blood, h, 'nor fight'); }
    if (a === 'change') { assert.equal(F.formOf(near), F.SHAPES ? F.SHAPES[near.id % 4] : F.shapeOf(near)); assert.ok(!F.heldMix(far)); }
    if (a === 'frost') { assert.equal(F.speedMix(near), FX.frost.slowPct); assert.ok(!F.heldMix(near), 'slow at first'); step(s, FX.frost.freezeAfter + 2); assert.ok(F.heldMix(near), 'then frozen fast'); }
  });
}

test('drunk: what may be drunk works on the drinker alone; what may not says why in the words of the bench', () => {
  const s = hold('D1'), [c, d] = s.col;
  for (const a of Object.keys(KEY)) {
    delete c.hp.mx;
    const r = F.useMix(s, KEY[a], { how: 'drink', by: c });
    const why = MIX.whyNot('potion', KEY[a]);
    if (why) { assert.deepEqual([r.ok, r.why], [false, why]); continue; }
    assert.equal(r.ok, true, a + ' ' + r.why);
    assert.ok(has(c, a), a); assert.ok(!F.effectsOn(d).length);
  }
  assert.equal(F.useMix(s, 'water+salt+gem.ruby', { how: 'throw', by: c, at: 5 }).ok, false, 'one that spoils does nothing');
  assert.equal(F.useMix(s, 'nonsense', { how: 'drink', by: c }).ok, false);
  // the few that smoke and may be drunk leave a little smoke about the drinker
  assert.equal(F.useMix(s, 'water+honey+ash', { how: 'drink', by: d }).ok, true);
  assert.ok(has(d, 'heal') && F.inSmoke(s, d));
});

test('every mixture there is, by every delivery: it works, or it has a plain reason', () => {
  const { s, at, foes, col } = arena('ALL', ['reaver_club'], { hp: 30000 });
  put(foes[0], at[0], at[1]);
  const WAY = { drink: 'potion', throw: 'flask', shot: 'coated', siege: 'vessel' };
  let ok = 0, no = 0;
  for (const key of MIX.allMixes()) for (const how of Object.keys(WAY)) {
    foes[0].hp = { hp: 30000, max: 30000 }; delete col[0].hp.mx; s.colony.alchw = undefined; delete s.colony.alchw;
    const r = F.useMix(s, key, how === 'drink' ? { how, by: col[0] } : how === 'shot' ? { how, by: col[0], target: foes[0] } : { how, by: col[0], at: T(at) });
    if (!r.ok) { no++; assert.ok(typeof r.why === 'string' && r.why.length > 8 && /[.!]$/.test(r.why), `${key} ${how}: ${r.why}`); assert.equal(r.why, MIX.whyNot(WAY[how], key)); continue; }
    ok++;
    if (how === 'throw' || how === 'siege') { const f = F.shots(s)[0]; f.t1 = s.tick; F.mixSystem(s); }
    const b = how === 'drink' ? col[0] : foes[0];
    assert.ok(F.effectsOn(b).length || F.liveClouds(s).length, `${key} ${how} did something`);
  }
  assert.ok(ok > 2000 && no > 500, `${ok} work, ${no} say why`);
});

test('shot: a coated arrow carries its effect for half the time, to the one it hits', () => {
  for (const a of ['sleep', 'frost', 'acid', 'fear', 'change', 'fire', 'glow', 'blast', 'smoke']) {
    const { s, at, foes, col } = arena('S-' + a, ['reaver_club', 'reaver_club'], { hp: 190 });
    put(foes[0], at[0], at[1]); put(foes[1], at[0] + 4, at[1]);
    const r = F.useMix(s, KEY[a], { how: 'shot', by: col[0], target: foes[0] });
    assert.equal(r.ok, true, a + ' ' + r.why);
    if (a === 'blast') assert.ok(foes[0].hp.hp < 190); else if (a === 'smoke') assert.ok(F.inSmoke(s, foes[0]));
    else { const e = F.effectsOn(foes[0]).find((x) => x.aspect === a), full = MIX.mixInfo(KEY[a]).effects[0].ticks; assert.ok(e, a); assert.equal(e.until - s.tick, Math.max(20, full >> 1), a); }
    assert.ok(!F.effectsOn(foes[1]).length && foes[1].hp.hp === 190);
    if (a === 'blast' || a === 'fire') assert.equal(fireCount(s), 0);
  }
});

test('healing: it stops the bleeding, gives back blood and eases pain, gets them up; not a broken bone, nor a sickness', () => {
  const s = hold('HEAL'), c = s.col[0];
  damage(s, c, 4, 'cut', 26, null); damage(s, c, 5, 'cut', 24, null);
  c.hp.wounds.push({ part: 2, kind: 'fracture', dmg: 5, bleed: 0, tended: 0, infected: 0, age: 0 });
  c.hp.wounds[0].infected = 20; c.hp.illness = null; c.hp.taint = 1;
  c.hp.blood = 45 * FIX;
  for (let k = 0; k < 600 && !c.hp.down; k++) { c.hp.blood = Math.min(c.hp.blood, 45 * FIX); step(s, 1); }
  assert.ok(c.hp.down && bleedRate(c) > 0);
  c.hp.wounds[0].infected = 20; c.hp.taint = 1;
  const p0 = pain(c), b0 = c.hp.blood;
  assert.equal(F.useMix(s, KEY.heal, { how: 'drink', by: s.col[1], target: c }).ok, true);
  assert.equal(bleedRate(c), 0); assert.ok(pain(c) < p0); assert.ok(c.hp.blood > b0 + 20 * FIX);
  assert.equal(c.hp.down, false, 'on their feet');
  assert.ok(hasThought(c, 'mix_saved'), 'and they remember it');
  assert.equal(c.hp.wounds.length, 3, 'the wounds are still there to be tended');
  assert.ok(c.hp.wounds[0].infected === 20 && c.hp.taint === 1 && c.hp.wounds.some((w) => w.kind === 'fracture'));
});

test('two effects on one: the stronger stays, opposites undo each other, the rest work side by side', () => {
  const { s, foes, col } = arena('TWO', ['reaver_club'], { hp: 400 }), f = foes[0], by = col[0];
  const shoot = (key) => assert.equal(F.useMix(s, key, { how: 'shot', by, target: f }).ok, true);
  const on = () => F.effectsOn(f).map((x) => x.aspect + x.strength).sort();
  shoot('water+salt'); assert.deepEqual(on(), ['frost1']);
  shoot('brine+gem.sapphire'); assert.deepEqual(on(), ['frost5'], 'the stronger replaces the weaker');
  shoot('water+salt'); assert.deepEqual(on(), ['frost5'], 'the weaker adds nothing');
  shoot('oil+charcoal'); assert.deepEqual(on(), [], 'fire and frost: both gone');
  shoot('water+bone'); shoot('water+acid'); shoot('water+dimroot');
  assert.equal(F.effectsOn(f).length, 3, 'three side by side');
  const c = col[1];
  F.useMix(s, 'water+gem.garnet', { how: 'drink', by: c }); assert.ok(has(c, 'haste'));
  F.useMix(s, 'water+dimroot', { how: 'drink', by: c }); assert.deepEqual(F.effectsOn(c), [], 'sleep and haste undo each other');
});

test('great foes shake a change off in a quarter of the time', () => {
  const { s, foes, col } = arena('GREAT', ['reaver_club', 'reaver_club'], { hp: 100 }), [a, b] = foes;
  b.hp = { hp: 400, max: 400 };
  for (const f of foes) F.useMix(s, KEY.change, { how: 'shot', by: col[0], target: f });
  const left = (f) => F.effectsOn(f)[0].until - s.tick;
  assert.equal(left(b), Math.floor(left(a) / 4));
});

// ---- who throws, and where ---------------------------------------------------------------------------------------------------------------
const soldier = (s, c, x, y) => { put(c, x, y); setDrafted(s, c, true); return c; };
test('a soldier throws harm at foes in reach and sight, never where a friend would be caught', () => {
  const { s, at, foes, col } = arena('AUTO', ['reaver_club', 'reaver_club', 'reaver_club'], { hp: 4000 });
  const c = soldier(s, col[0], at[0] - 4, at[1]);
  give(c, 'flask', KEY.sleep, 2);
  foes.forEach((f, k) => { put(f, at[0] + 1, at[1] + k); f.st.net = null; });
  put(col[1], at[0] + 2, at[1] + 1); setDrafted(s, col[1], true);   // a friend among them
  for (let k = 0; k < 45; k++) { put(col[1], at[0] + 2, at[1] + 1); foes.forEach((f, j) => put(f, at[0] + 1, at[1] + j)); put(c, at[0] - 4, at[1]); step(s, 1); }
  assert.equal(c.gear.flask.n, 2, 'a friend would be caught: nothing thrown');
  assert.equal(F.shots(s).length + F.liveClouds(s).length, 0);
  put(col[1], at[0] - 11, at[1]);
  for (let k = 0; k < 45 && c.gear.flask.n === 2; k++) { foes.forEach((f, j) => put(f, at[0] + 1, at[1] + j)); put(c, at[0] - 4, at[1]); step(s, 1); }
  assert.equal(c.gear.flask.n, 1, 'thrown now');
  land(s);
  assert.equal(foes.filter((f) => F.heldMix(f)).length, 3, 'all three asleep');
  assert.ok(!F.effectsOn(c).length && !F.effectsOn(col[1]).length);
  step(s, 200);
  assert.equal(c.gear.flask.n, 1, 'and not wasted on sleepers');
  // one who runs in while it flies, or through what lingers, was warned; the foes in it are not
  const [i] = [idx(at[0] + 1, at[1] + 6, 0)];
  F.useMix(s, KEY.sleep, { how: 'throw', by: c, at: i }); put(col[1], at[0] + 1, at[1] + 6); land(s, col[1]); step(s, 40);
  put(col[1], at[0] + 1, at[1] + 6); delete foes[0].hp.mx; put(foes[0], at[0] + 1, at[1] + 6); step(s, FX.sleep.every);
  assert.ok(!F.effectsOn(col[1]).length && has(foes[0], 'sleep'));
});

test('a healing grenade needs no order: it goes to the friend who bleeds', () => {
  const { s, at, foes, col } = arena('MEDIC', ['reaver_club'], { hp: 4000 });
  const c = soldier(s, col[0], at[0] - 4, at[1]), v = soldier(s, col[1], at[0], at[1]);
  put(foes[0], at[0] + 9, at[1] + 9); foes[0].st.net = null;
  give(c, 'flask', KEY.heal, 3);
  for (let k = 0; k < 45; k++) { put(foes[0], at[0] + 9, at[1] + 9); step(s, 1); }
  assert.equal(c.gear.flask.n, 3, 'nobody needs it: kept');
  damage(s, v, 4, 'cut', 25, foes[0]); v.hp.blood = 50 * FIX;
  const b0 = v.hp.blood;
  for (let k = 0; k < 45 && c.gear.flask.n === 3; k++) { put(foes[0], at[0] + 9, at[1] + 9); step(s, 1); }
  assert.equal(c.gear.flask.n, 2); land(s);
  assert.equal(bleedRate(v), 0); assert.ok(v.hp.blood > b0);
  foes[0].hp.hp = 2000; put(foes[0], at[0] + 1, at[1]); step(s, FX.heal.every);
  assert.ok(!has(foes[0], 'heal'), 'a foe who runs into what lingers gets nothing of it');
  put(foes[0], at[0] + 9, at[1] + 9); v.hp.wounds.length = 0;
  step(s, 220);
  assert.equal(c.gear.flask.n, 2, 'one was enough');
});

test('left to themselves they keep blasts off our walls and fire off what burns; an order does as it is told', () => {
  const { s, at, foes, col } = arena('CARE', ['reaver_club'], { hp: 4000 }), f = foes[0];
  const c = soldier(s, col[0], at[0] - 5, at[1]);
  const w = addBuilding(s, 'wall', at[0] + 1, at[1], 0, 'granite', { st: 'done' }), hold0 = w.hp;
  give(c, 'flask', KEY.blast, 3);
  const wait = (n) => { for (let k = 0; k < n; k++) { put(f, at[0], at[1]); put(c, at[0] - 5, at[1]); step(s, 1); } };
  wait(45);
  assert.equal(c.gear.flask.n, 3, 'beside our wall: not on their own');
  const r = applyCommand(s, { t: 'mixUse', how: 'throw', colId: c.id, key: KEY.blast, at: T(at) });
  assert.equal(r.ok, true, r.reason); wait(40);
  assert.equal(c.gear.flask.n, 2); assert.ok(f.hp.hp < 4000); assert.ok(w.hp < hold0, 'the wall took it too');
  assert.equal(fireCount(s), 0);
  // fire
  const i = idx(at[0] - 2, at[1] + 4, 0);
  spawn(s, 'wood', null, 0, 20, at[0] - 2, at[1] + 4, { z: 0 });
  assert.ok(canBurn(s, i));
  give(c, 'flask', KEY.fire, 3); c.hp.mxT = 0;
  for (let k = 0; k < 45; k++) { put(f, at[0] - 2, at[1] + 4); put(c, at[0] - 5, at[1]); step(s, 1); }
  assert.equal(c.gear.flask.n, 3, 'on wood: not on their own');
  assert.equal(applyCommand(s, { t: 'mixUse', how: 'throw', colId: c.id, key: KEY.fire, at: { x: at[0] - 2, y: at[1] + 4, z: 0 } }).ok, true);
  land(s);
  assert.equal(fireCount(s), 1, 'ordered: only where it lands, and it burns');
});

test('Throw here says plainly why not: too far, out of sight, nothing carried', () => {
  const { s, at, col } = arena('ORDER'), c = put(col[0], at[0], at[1]);
  const go = (x, y) => applyCommand(s, { t: 'mixUse', how: 'throw', colId: c.id, key: KEY.sleep, at: { x, y, z: 0 } });
  assert.match(go(at[0] + 2, at[1]).reason, /carry none/);
  give(c, 'flask', KEY.sleep);
  assert.match(go(at[0] + 9, at[1]).reason, /Too far/);
  for (let y = at[1] - 3; y <= at[1] + 3; y++) setTerrain(s, idx(at[0] + 3, y, 0), TER.ROCK);
  assert.ok(!losClear(s, c.x, c.y, ctrW(at[0] + 5), c.y, SIDE.HOS, 0, 0));
  assert.match(go(at[0] + 5, at[1]).reason, /cannot see/);
  assert.equal(go(at[0] + 2, at[1]).ok, true); assert.equal(c.gear.flask.n, 2);
  land(s);
  assert.ok(!F.liveClouds(s)[0].t.some((i) => i % W > at[0] + 3), 'rock stops it');
});

test('a squad with flasks and coated arrows in its kit fetches them, fights with them, and falls back to plain ones', () => {
  const s = hold('KIT'), c = s.col[0];
  setSquad(s, c, 1);
  const no = applyCommand(s, { t: 'squad', id: 1, uniform: { coat: KEY.heal } });
  assert.equal(no.ok, false); assert.equal(no.reason, ALCH_WORDS.friendArrow);
  assert.equal(applyCommand(s, { t: 'squad', id: 1, uniform: { flask: KEY.sleep, coat: KEY.change } }).ok, true);
  assert.deepEqual(F.kitMix(s, 1), { flask: KEY.sleep, coat: KEY.change });
  const [x, y] = [tileOfW(c.x), tileOfW(c.y)];
  spawn(s, 'flask', KEY.sleep, 0, 5, x + 1, y, { z: 0 }); spawn(s, 'flask', KEY.heal, 0, 5, x, y + 1, { z: 0 }); spawn(s, 'coated', KEY.change, 0, 20, x + 2, y, { z: 0 });
  assert.equal(applyCommand(s, { t: 'alert', level: 'muster' }).ok, true);
  for (let k = 0; k < 800 && F.carried(s, c).length < 2; k++) step(s, 1);
  assert.deepEqual(F.carried(s, c).map((q) => [q.key, q.n, q.way]), [[KEY.sleep, 3, 'throw'], [KEY.change, 12, 'shot']]);
  applyCommand(s, { t: 'squad', id: 1, uniform: { flask: null } });
  for (let k = 0; k < 200 && c.gear.flask; k++) step(s, 1);
  assert.equal(c.gear.flask, undefined, 'taken off the kit: laid down');
});

test('coated arrows: spent only on a foe not already so touched; plain arrows then', () => {
  const { s, at, foes, col } = arena('BOW', ['reaver_club'], { hp: 9000 }), c = soldier(s, col[0], at[0] - 5, at[1]), f = foes[0];
  c.gear = { slots: { weapon: { k: 'longbow', q: 2, n: 1, hp: 100 } }, outfit: null };
  c.sk[SKILL_IDS.indexOf('archery')][0] = 20;
  give(c, 'coat', KEY.sleep, 12);
  let n = 0;
  for (; n < 900 && !has(f, 'sleep'); n++) { put(f, at[0], at[1]); put(c, at[0] - 5, at[1]); step(s, 1); }
  assert.ok(has(f, 'sleep') && c.gear.coat.n < 12, 'the arrow put it to sleep');
  const left = c.gear.coat.n, u = F.effectsOn(f)[0].until, hp0 = f.hp.hp;
  assert.ok(F.coatFor(s, c, f) === null, 'none wasted on a sleeper');
  assert.ok(u > s.tick && left > 0 && hp0 < 9000);
  put(col[1], at[0], at[1] + 1); give(c, 'coat', KEY.blast, 12); delete f.hp.mx;
  assert.equal(F.coatFor(s, c, f), null, 'no blast beside a friend');
  put(col[1], at[0] - 11, at[1]); assert.equal(F.coatFor(s, c, f), KEY.blast);
});

// ---- engines ----------------------------------------------------------------------------------------------------------------------------------
function engine(s, at, def, foes, col) {
  const b = addBuilding(s, def, at[0] - 8, at[1], 0, null, { st: 'done' });
  col.slice(0, 3).forEach((c, k) => { soldier(s, c, at[0] - 9, at[1] + k); c.sk[SKILL_IDS.indexOf('archery')][0] = 20; });
  foes.forEach((f, k) => put(f, at[0] + 1, at[1] + k));
  return b;
}
test('the stonethrower throws vessels where no friend stands, and stones when they run out', () => {
  const { s, at, foes, col } = arena('LOB', ['reaver_club', 'reaver_club'], { hp: 9000 }), b = engine(s, at, 'stonethrower', foes, col);
  assert.equal(F.engineWay(b), 'siege');
  assert.equal(applyCommand(s, { t: 'engineLoad', bId: b.id, mix: KEY.heal }).reason, ALCH_WORDS.friendSiege);
  assert.equal(applyCommand(s, { t: 'engineLoad', bId: b.id, mix: KEY.change }).ok, true);
  assert.equal(F.loadOf(s, b), KEY.change);
  spawn(s, 'block', null, 0, 5, b.x + 3, b.y + 4, { z: 0 }); spawn(s, 'stone', 'granite', 0, 5, b.x, b.y + 4, { z: 0 });
  s.colony.alchw.mag.push([b.id, { k: 'vessel', m: KEY.change, q: 0, n: 1, hp: 100, age: 0, name: null, maker: null }]);
  put(col[2], at[0] + 2, at[1]);
  let r = fireEngine(s, b);
  assert.notEqual(r.mix, KEY.change, 'a friend beside them: no vessel');
  put(col[2], at[0] - 9, at[1] + 2);
  for (let k = 0; k < 20 && !(r.mix === KEY.change); k++) { r = fireEngine(s, b); if (!r.mix) step(s, 1); foes.forEach((f, j) => put(f, at[0] + 1, at[1] + j)); }
  assert.equal(r.mix, KEY.change); assert.equal(F.shots(s).filter((f) => f.how === 'siege').length, 1);
  assert.equal(s.colony.alchw.mag.length, 0);
  const next = fireEngine(s, b);
  assert.ok(!next.mix, 'none left: a plain stone, or nothing');
  if (r.hit.length) { land(s); assert.ok(foes.some((f) => has(f, 'change')) && foes.some((f) => f.hp.hp < 9000), 'changed, and hit by the pot'); }
});
for (const def of ['boltbattery', 'ballista']) test(`${def}: coated bolts, then plain ones`, () => {
  const { s, at, foes, col } = arena('BOLT-' + def, ['reaver_club', 'reaver_club'], { hp: 9000 }), b = engine(s, at, def, foes, col);
  assert.equal(F.engineWay(b), 'shot');
  assert.equal(applyCommand(s, { t: 'engineLoad', bId: b.id, mix: KEY.acid }).ok, true);
  s.colony.alchw.mag.push([b.id, { k: 'coated', m: KEY.acid, q: 0, n: 2, hp: 100, age: 0, name: null, maker: null }]);
  spawn(s, 'siegebolt', null, 0, 5, b.x, b.y + 4, { z: 0 });
  const fire = () => { const r = def === 'ballista' ? fireBallista(s, b) : fireEngine(s, b).hit; s.tick++; return r; };
  let hit = [];
  for (let k = 0; k < 2; k++) hit = hit.concat(fire());
  assert.equal(s.colony.alchw.mag.length, 0, 'two volleys, two bolts');
  if (hit.length) assert.ok(foes.some((f) => has(f, 'acid')));
  for (let k = 0; k < 12 && !hit.length; k++) hit = fire();
  const hp0 = foes[0].hp.hp + foes[1].hp.hp; let more = [];
  for (let k = 0; k < 12 && !more.length; k++) more = fire();
  assert.ok(more.length && foes[0].hp.hp + foes[1].hp.hp < hp0, 'it still shoots plain');
});
test('haulers keep a loaded engine in shot, and unloading lays the store down', () => {
  const s = hold('MAG'), c = s.col[0], p = findSite(s, tileOfW(c.x) + 4, tileOfW(c.y), 3, 3, 0);
  const b = addBuilding(s, 'boltbattery', p[0], p[1], 0, null, { st: 'done' });
  spawn(s, 'coated', KEY.sleep, 0, 14, tileOfW(c.x) - 3, tileOfW(c.y), { z: 0 });
  assert.equal(applyCommand(s, { t: 'engineLoad', bId: b.id, mix: KEY.sleep }).ok, true);
  for (const q of s.col) { q.prio.fill(0); q.prio[WORK_IDS.indexOf('haul')] = 1; q.sched.fill(1); }
  for (let k = 0; k < 1500 && !F.loadReady(s, b); k++) { for (const q of s.col) q.need.fill(9000); step(s, 1); }
  assert.equal(F.loadReady(s, b), KEY.sleep);
  assert.equal(s.colony.alchw.mag[0][1].n, ALCHF.load);
  assert.equal(applyCommand(s, { t: 'engineLoad', bId: b.id, mix: null }).ok, true);
  assert.equal(F.loadOf(s, b), null); assert.equal(s.colony.alchw.mag.length, 0);
  assert.equal(s.items.reduce((n, it) => n + (it && it.k === 'coated' ? it.n : 0), 0) + s.col.reduce((n, q) => n + (q.job && q.job.carry && q.job.carry.k === 'coated' ? q.job.carry.n : 0), 0), 14, 'nothing lost');
});

// ---- potions ----------------------------------------------------------------------------------------------------------------------------------------
test('a carer brings a healing potion to one who lies bleeding, unless told not to; Drink fetches and drinks', () => {
  const s = hold('POT'), [a, b, c] = s.col;
  for (const q of s.col) { q.prio.fill(0); q.sched.fill(1); }
  a.prio[WORK_IDS.indexOf('care')] = 1;
  spawn(s, 'potion', KEY.heal, 0, 3, tileOfW(a.x) + 2, tileOfW(a.y), { z: 0 }); spawn(s, 'potion', KEY.haste, 0, 3, tileOfW(a.x), tileOfW(a.y) + 2, { z: 0 });
  assert.equal(applyCommand(s, { t: 'mixRule', on: false }).ok, true);
  const hurt = () => { damage(s, b, 4, 'cut', 26, null); b.hp.blood = 40 * FIX; };
  hurt();
  const GIVE = F.POTION_GIVER;
  assert.equal(!!GIVE.board(s), false, 'told not to');
  applyCommand(s, { t: 'mixRule', on: true });
  for (let k = 0; k < 900 && !has(b, 'heal'); k++) { for (const q of s.col) q.need.fill(9000); step(s, 1); }
  assert.ok(has(b, 'heal') && bleedRate(b) === 0, 'given');
  const r = applyCommand(s, { t: 'mixUse', how: 'drink', colId: c.id, key: KEY.haste });
  assert.equal(r.ok, true, r.reason);
  for (let k = 0; k < 600 && !has(c, 'haste'); k++) step(s, 1);
  assert.ok(has(c, 'haste')); assert.ok(hasThought(c, 'mix_brisk'));
  assert.match(applyCommand(s, { t: 'mixUse', how: 'drink', colId: c.id, key: KEY.sleep }).reason, /none of it/);
  assert.equal(applyCommand(s, { t: 'mixUse', how: 'drink', colId: c.id, key: KEY.fire }).reason, MIX.whyNot('potion', KEY.fire));
});

// ---- the changed ---------------------------------------------------------------------------------------------------------------------------------------
test('changed: they hop on open ground, keep name, wounds and goods, and are themselves again, never in a wall', () => {
  const s = hold('HARE'), c = s.col[0], at = field(s);
  put(c, at[0], at[1]);
  c.gear = { slots: { weapon: { k: 'sword', q: 2, n: 1, hp: 100 } }, outfit: null, chk: s.tick + 99999 };
  damage(s, c, 4, 'cut', 6, null);
  const name = c.name, w = JSON.stringify(c.hp.wounds.length), gear = JSON.stringify(c.gear);
  // a ring of walls two tiles off: a hare does not get out
  for (let d = -2; d <= 2; d++) for (const [x, y] of [[at[0] + d, at[1] - 2], [at[0] + d, at[1] + 2], [at[0] - 2, at[1] + d], [at[0] + 2, at[1] + d]]) if (s.rt.occ[idx(x, y, 0)] < 0) addBuilding(s, 'wall', x, y, 0, 'granite', { st: 'done' });
  F.useMix(s, KEY.change, { how: 'drink', by: s.col[1], target: c });
  assert.ok(F.isChanged(c) && F.heldMix(c));
  const until = F.effectsOn(c)[0].until, seen = new Set();
  while (s.tick < until - 1) { step(s, 1); seen.add(tileOfW(c.x) + ',' + tileOfW(c.y)); assert.ok(Math.abs(tileOfW(c.x) - at[0]) < 2 && Math.abs(tileOfW(c.y) - at[1]) < 2, 'inside the ring'); assert.equal(c.job && c.job.type, 'mixHeld'); }
  assert.ok(seen.size > 2, `it hops: ${seen.size} tiles`);
  // a wall goes up where it stands
  const x = tileOfW(c.x), y = tileOfW(c.y);
  addBuilding(s, 'wall', x, y, 0, 'granite', { st: 'done' });
  step(s, 3);
  assert.ok(!F.isChanged(c)); assert.equal(s.rt.occ[idx(tileOfW(c.x), tileOfW(c.y), 0)], -1, 'beside it, not in it');
  assert.equal(c.name, name); assert.equal(JSON.stringify(c.hp.wounds.length), w); assert.equal(JSON.stringify(c.gear), gear);
  assert.ok(hasThought(c, 'mix_' + F.shapeOf(c)));
  step(s, 40); assert.notEqual(c.job && c.job.type, 'mixHeld', 'and goes back to work');
});

test('killed, brought down, or gone from the map while changed: it is that one, and nothing is left behind', () => {
  const { s, at, foes, col } = arena('END', ['reaver_club', 'reaver_club'], { hp: 60 });
  foes.forEach((f, k) => { put(f, at[0], at[1] + k); F.useMix(s, KEY.change, { how: 'shot', by: col[0], target: f }); });
  const id = foes[0].id;
  raiders.killFoe(s, foes[0], col[0], 'cut');
  assert.ok(!s.foes.some((f) => f.id === id) && !s.colony.alchw.on.some((o) => o[0] === 'f' && o[1] === id), 'the foe died');
  raiders.downFoe(s, foes[1], col[0]);
  assert.ok(foes[1].st.down && !F.isChanged(foes[1]), 'a captive is itself again');
  foes[1].hp.hp = 5; F.useMix(s, KEY.heal, { how: 'drink', by: col[2], target: foes[1] }); assert.ok(foes[1].hp.hp > 5 && foes[1].st.down, 'and a captive can be healed');
  F.useMix(s, KEY.sleep, { how: 'drink', by: col[2], target: foes[1] }); assert.ok(has(foes[1], 'sleep')); raiders.removeFoe && raiders.removeFoe(s, foes[1]);
  const [a, b] = col;
  for (const c of [a, b]) { c.hp.dead = false; F.useMix(s, KEY.change, { how: 'drink', by: c }); assert.ok(F.isChanged(c)); }
  give(a, 'flask', KEY.sleep, 2); kill(s, a, 'cut', null);
  assert.ok(!a.hp.mx, 'a colonist who died as a hare died'); assert.ok(s.items.some((it) => it && it.k === 'flask' && it.m === KEY.sleep && it.n === 2), 'what they carried lies there');
  leaveMap(s, b); assert.ok(!b.hp.mx);
  step(s, 5);
  assert.equal(s.colony.alchw.on.length, 0);
});

test('animals and guests: asleep, changed, frightened, healed, and themselves again', () => {
  const s = hold('BEASTS'), at = field(s);
  const a = spawnAnimal(s, 'boar', at[0], at[1]) || spawnAnimal(s, 'deer', at[0], at[1]);
  assert.ok(a);
  a.st = { mode: 'manhunt', until: s.tick + 4000, target: s.col[0].id, aggro: true, bite: 0 };
  F.useMix(s, 'water+dimroot', { how: 'throw', by: s.col[0], at: T(at) }); land(s, a);
  assert.ok(F.heldMix(a) && a.st.mode === 'held');
  const x = a.x; step(s, 100); assert.equal(a.x, x, 'fast asleep');
  const e = F.effectsOn(a)[0]; step(s, e.until - s.tick + 1);
  assert.equal(a.st.mode, 'manhunt', 'it picks up where it left off');
  a.st = { mode: 'graze', until: 0, target: null };
  F.useMix(s, KEY.fear, { how: 'shot', by: s.col[0], target: a }); assert.equal(a.st.mode, 'flee');
  a.hp.hp = 5; F.useMix(s, KEY.heal, { how: 'drink', by: s.col[0], target: a }); assert.ok(a.hp.hp > 5);
  // a guest is a plain record with a tile
  const v = { id: 900, kind: 'poet', hall: 'tavern', at: idx(at[0] + 4, at[1], 0), name: 'Odo Vey', plain: toPlain('col', s.col[1]), day: 0, leave: 99, entry: 'edge', asked: -1, book: false, paid: 0 };
  s.colony.visitors = [v];
  F.useMix(s, KEY.change, { how: 'throw', by: null, at: { x: at[0] + 4, y: at[1], z: 0 } }); land(s);
  assert.ok(F.isChanged(v)); assert.equal(F.effectsOn(v)[0].aspect, 'change');
  step(s, F.effectsOn(v)[0].until - s.tick + 1); assert.ok(!F.isChanged(v) && !v.plain.hp.mx);
  assert.ok(fromPlain('col', v.plain));
});

// ---- the ground ------------------------------------------------------------------------------------------------------------------------------------------
test('frost freezes the shallows for a while and chills a room; smoke fills only a room; a blast breaks doors, walls and rubble, not rock', () => {
  const s = hold('GROUND'), at = field(s), [x, y] = at, by = s.col[0];
  setTerrain(s, idx(x, y + 1, 0), TER.SHALLOW); setTerrain(s, idx(x + 1, y, 0), TER.DEEP);
  F.useMix(s, KEY.frost, { how: 'throw', by, at: T(at) }); land(s);
  assert.equal(s.L.terrain[idx(x, y + 1, 0)], TER.ICE); assert.equal(s.L.terrain[idx(x + 1, y, 0)], TER.DEEP, 'deep water does not');
  step(s, ALCHF.ice + 5); assert.equal(s.L.terrain[idx(x, y + 1, 0)], TER.SHALLOW, 'and thaws');
  // a room
  const [rx, ry] = [x - 7, y - 7];
  for (let d = 0; d < 6; d++) for (const [a, b] of [[rx + d, ry], [rx + d, ry + 5], [rx, ry + d], [rx + 5, ry + d]]) if (s.rt.occ[idx(a, b, 0)] < 0 && !(a === rx + 2 && b === ry + 5)) addBuilding(s, 'wall', a, b, 0, 'granite', { st: 'done' });
  const door = addBuilding(s, 'door', rx + 2, ry + 5, 0, 'wood', { st: 'done' });
  for (let a = rx; a < rx + 6; a++) for (let b = ry; b < ry + 6; b++) s.L.roof[idx(a, b, 0)] = 1;
  s.rt.dirty.roof = true; s.rt.dirty.regions = true; s.rt.dirty.temperature = true;
  step(s, 5);
  const c = idx(rx + 2, ry + 2, 0), room = s.rt.room[c];
  assert.ok(room > 0, 'a room');
  const t0 = s.rt.roomTemp[room], g0 = gasUnits(s, idx(x + 6, y + 6, 0), 'smoke');
  F.useMix(s, KEY.frost, { how: 'throw', by, at: c }); land(s); step(s, 2);
  assert.ok(s.rt.roomTemp[s.rt.room[c]] < t0, `colder: ${t0} -> ${s.rt.roomTemp[s.rt.room[c]]}`);
  F.useMix(s, KEY.smoke, { how: 'throw', by, at: c }); land(s);
  assert.ok(gasUnits(s, c, 'smoke') > 0, 'smoke in the room');
  F.useMix(s, KEY.smoke, { how: 'throw', by, at: { x: x + 6, y: y + 6, z: 0 } }); land(s);
  assert.equal(gasUnits(s, idx(x + 6, y + 6, 0), 'smoke'), g0, 'none under the sky');
  // the blast
  setTerrain(s, idx(rx + 4, ry + 6, 0), TER.RUBBLE); setTerrain(s, idx(rx, ry + 6, 0), TER.ROCK);
  const w = s.bld[s.rt.occ[idx(rx + 3, ry + 5, 0)]], w0 = w.hp;
  F.useMix(s, 'ember+saltpetre+acid', { how: 'siege', by, at: { x: rx + 2, y: ry + 7, z: 0 } }); land(s);
  assert.ok(!s.bld[door.id] || s.bld[door.id].hp < door.hp || door.hp <= 0, 'the door'); assert.ok(w.hp < w0, 'the wall');
  assert.notEqual(s.L.terrain[idx(rx + 4, ry + 6, 0)], TER.RUBBLE); assert.equal(s.L.terrain[idx(rx, ry + 6, 0)], TER.ROCK, 'rock stays');
  assert.equal(fireCount(s), 0);
});

// ---- the others ------------------------------------------------------------------------------------------------------------------------------------------------
test('raiders bring a flask only to a hold that has made its own, rarely, never two dozen; a beaten one leaves it', () => {
  const s = hold('RAID'), r = { id: 77, members: [] };
  const mk = (id) => ({ id, kind: 'reaver_club', raid: 77, st: {}, x: 0, y: 0, hp: { hp: 1, max: 1 } });
  const share = () => { let n = 0; for (let k = 0; k < 2000; k++) { const f = mk(5000 + k); s.foes = [f]; F.packFlask(s, r, f); if (f.st.mix) n++; } s.foes = []; return n; };
  assert.equal(share(), 0, 'a hold with no mixtures of its own: none');
  spawn(s, 'flask', KEY.heal, 0, 1, tileOfW(s.col[0].x), tileOfW(s.col[0].y), { z: 0 });
  const n = share(); assert.ok(n > 100 && n < 260, `${n} of 2000`);
  s.foes = []; for (let k = 0; k < 400; k++) { const f = mk(9000 + k); s.foes.push(f); F.packFlask(s, r, f); }
  assert.equal(s.foes.filter((f) => f.st.mix).length, ALCHF.raidMax);
  s.foes = []; assert.equal(MIX.knows(s, 'oil+charcoal'), false);
  let taught = 0; for (let k = 0; k < 40; k++) { const f = { ...mk(300 + k), st: { mix: ['oil+charcoal', 1] }, x: s.col[0].x, y: s.col[0].y, z: s.col[0].z | 0 }; F.onDowned(s, f); assert.ok(!f.st.mix); if (!taught && MIX.knows(s, 'oil+charcoal')) taught = k + 1; }
  assert.ok(taught > 0 && taught < 15, `the recipe came with number ${taught}`);
  assert.equal(s.rt.events.filter((e) => e.name === 'letter' && /^A recipe: /.test(e.data.title || '')).length, 1, 'one letter, once');
  setAlch2(false); s.foes = []; const f = mk(1); F.packFlask(s, r, f); assert.ok(!f.st.mix); setAlch2(true);
});
test('a raider throws its flask at our people, away from its own; one brought down leaves flask or recipe', () => {
  const { s, at, foes, col } = arena('FOEMIX', ['reaver_club', 'reaver_club'], { hp: 4000 }), [f, g] = foes;
  soldier(s, col[0], at[0], at[1]); put(f, at[0] + 4, at[1]); put(g, at[0] + 9, at[1] + 9);
  f.st.mix = ['spirit+dimroot', 1];
  for (let k = 0; k < 25 && f.st.mix; k++) { put(f, at[0] + 4, at[1]); put(g, at[0] + 9, at[1] + 9); put(col[0], at[0], at[1]); step(s, 1); }
  assert.ok(!f.st.mix); land(s); assert.ok(has(col[0], 'sleep'), 'our soldier sleeps');
  assert.equal(col[0].job.type, 'mixHeld'); assert.ok(col[0].drafted);
  const wood = idx(at[0], at[1], 0); spawn(s, 'wood', null, 0, 10, at[0], at[1], { z: 0 }); assert.ok(canBurn(s, wood));
  F.useMix(s, 'oil+charcoal', { how: 'throw', by: f, at: wood }); land(s);
  assert.equal(fireCount(s), 0, 'a raider\'s fire burns people, not the hold');
  g.st.mix = ['oil+charcoal', 1]; raiders.killFoe(s, g, col[1], 'cut');
  assert.ok(s.items.some((it) => it && it.k === 'flask' && it.m === 'oil+charcoal'));
  const rec = battlesRec(s).open[0];
  assert.ok(rec.mx.length && reportLines(rec).some((l) => /^Mixtures used: /.test(l)), JSON.stringify(rec.mx));
});

test('harm done to our own on an order is an assault; helping them, or calming one who raves, is not', () => {
  const s = hold('LAW'), [a, b] = s.col, at = field(s);
  put(a, at[0] - 3, at[1]); put(b, at[0], at[1]); a.age = b.age = 30;
  const cases = () => (s.colony.cases || []).filter((k) => k.kind === 'assault' && k.off === a.id).length;
  const go = (key) => { give(a, 'flask', key, 1); const r = applyCommand(s, { t: 'mixUse', how: 'throw', colId: a.id, key, at: T(at) }); assert.equal(r.ok, true, r.reason); land(s); };
  go(KEY.heal); assert.equal(cases(), 0);
  go(KEY.change); assert.equal(cases(), 1); assert.ok(hasThought(b, 'mix_hurt'));
  delete b.hp.mx; assert.ok(startBreak(s, b, 'major') !== false && b.breakState, 'in a break');
  put(a, at[0] - 3, at[1]); put(b, at[0], at[1]);
  go(KEY.sleep); assert.equal(cases(), 1, 'one who raves is put to sleep, and wakes calm'); assert.equal(b.breakState, null);
});

// ---- saves ---------------------------------------------------------------------------------------------------------------------------------------------------------
test('a save in the middle of a flight, a cloud and a change goes on the same way', () => {
  const { s, at, foes, col } = arena('SAVE', ['reaver_club', 'reaver_bow', 'reaver_club'], { hp: 500 });
  soldier(s, col[0], at[0] - 3, at[1]); soldier(s, col[1], at[0] - 4, at[1] + 1); give(col[0], 'flask', KEY.sleep, 3); give(col[1], 'coat', KEY.frost, 12);
  col[1].gear.slots.weapon = { k: 'shortbow', q: 2, n: 1, hp: 100 };
  foes[2].st.mix = ['oil+ash', 1];
  F.useMix(s, KEY.change, { how: 'shot', by: col[0], target: foes[0] });
  F.useMix(s, KEY.change, { how: 'drink', by: col[2] });
  F.useMix(s, KEY.frost, { how: 'throw', by: col[0], at: { x: at[0] + 3, y: at[1] + 5, z: 0 } }); land(s);
  F.useMix(s, KEY.glow, { how: 'drink', by: col[0] });
  F.useMix(s, KEY.smoke, { how: 'throw', by: col[0], at: T(at) });
  F.useMix(s, KEY.fire, { how: 'siege', by: col[0], at: { x: at[0] + 5, y: at[1], z: 0 } });
  step(s, 3);
  assert.ok(F.shots(s).length && F.liveClouds(s).length && F.isChanged(foes[0]) && F.isChanged(col[2]));
  const s2 = reload(s);
  assert.equal(stateHash(s2), stateHash(s));
  for (let k = 0; k < 12; k++) { step(s, 100); step(s2, 100); assert.equal(stateHash(s2), stateHash(s), `the same after ${(k + 1) * 100} ticks`); }
});

test('nothing used: a hold with the flag on and one with it off play the same, tick for tick', () => {
  const run = (on) => { setAlch2(on); const s = hold('QUIET'); s.st.queue.length = 0; step(s, 1500); const h = stateHash(s); assert.ok(!s.colony.alchw); return h; };
  const a = run(false), b = run(true); setAlch2(true);
  assert.equal(a, b);
});
test('switched off, nothing can be used and the reason is plain', () => {
  const s = hold('OFF'); setAlch2(false);
  try {
    assert.match(F.useMix(s, KEY.heal, { how: 'drink', by: s.col[0] }).why, /later version/);
    for (const c of [{ t: 'mixUse', how: 'drink', colId: s.col[0].id, key: KEY.heal }, { t: 'engineLoad', bId: 0, mix: KEY.heal }, { t: 'mixRule', on: true }]) assert.match(applyCommand(s, c).reason, /later version/);
    assert.ok(!s.colony.alchw);
  } finally { setAlch2(true); }
});

// ---- legs, hands, light, and a hold with levels ------------------------------------------------------------------------------------------------------------------------
test('haste and frost change how far they walk and how fast they work, and a drunk light goes with its bearer', () => {
  const s = hold('LEGS'), at = field(s), [a, b, c] = s.col;
  step(s, 3);
  const walk = (q, key, y) => {
    ease(s, q); q.need.fill(9000); put(q, at[0] - 11, y); delete q.hp.mx; setDrafted(s, q, true);
    if (key) assert.equal(F.useMix(s, key, { how: 'shot', by: b, target: q }).ok || F.useMix(s, key, { how: 'drink', by: q }).ok, true);
    assert.equal(applyCommand(s, { t: 'order', colIds: [q.id], kind: 'move', target: { x: at[0] + 11, y, z: 0 } }).ok, true);
    const x = q.x; for (let k = 0; k < 90; k++) step(s, 1); return q.x - x;
  };
  const plain = walk(a, null, at[1]), fast = walk(a, KEY.haste, at[1] + 1), slow = walk(a, 'water+salt', at[1] + 2);
  assert.ok(plain > 100, `${plain}`); assert.ok(fast > plain * 1.3 && fast < plain * 1.7, `${fast} against ${plain}`); assert.ok(slow > plain * 0.35 && slow < plain * 0.75, `${slow} against ${plain}`);
  const w = workHooks().speed; put(c, at[0], at[1]);
  const v0 = w(s, c, { t: 'build' }); F.useMix(s, KEY.haste, { how: 'drink', by: c });
  assert.equal(w(s, c, { t: 'build' }), Math.floor((v0 * FX.haste.workPct) / 100));
  // light: night, a bearer in a dark field
  while (s.rt.light[idx(at[0], at[1], 0)] > 1) step(s, 300);
  setDrafted(s, c, true); put(c, at[0], at[1]); assert.ok(s.rt.light[idx(at[0], at[1], 0)] <= 1);
  F.useMix(s, KEY.glow, { how: 'drink', by: c }); step(s, 2);
  assert.ok(s.rt.light[idx(at[0], at[1], 0)] >= 2, 'light about them');
  put(c, at[0] + 9, at[1]); step(s, ALCHF.lightEvery + 1);
  assert.ok(s.rt.light[idx(at[0] + 9, at[1], 0)] >= 2 && s.rt.light[idx(at[0], at[1], 0)] <= 1, 'and it goes along');
  assert.equal(c.path === null || c.job !== null, true);
});

test('a hold with levels: a burst stays on its own, and one changed on a stair or moved a level down is itself again there', () => {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'LEV', name: 'Deep Hold', w: 128, d: 20 }), c = s.col[0], z = c.z | 0, x = tileOfW(c.x), y = tileOfW(c.y);
  assert.ok(z > 2);
  // a small room two levels down, a stair to it
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setTerrain(s, idx(x + dx, y + dy, z - 2), TER.ROUGH);
  step(s, 2);
  for (const q of s.col) { ease(s, q); setDrafted(s, q, true); }
  const [a, b] = s.col;
  a.z = z; a.x = ctrW(x); a.y = ctrW(y); b.z = z - 2; b.x = ctrW(x); b.y = ctrW(y);
  assert.equal(F.useMix(s, KEY.sleep, { how: 'throw', by: null, at: { x, y, z: z - 2 } }).ok, true); land(s, a, b);
  assert.ok(has(b, 'sleep') && !F.effectsOn(a).length, 'only below');
  F.useMix(s, KEY.glow, { how: 'throw', by: null, at: { x, y, z: z - 2 } }); land(s); step(s, 1);
  assert.ok(s.rt.light[idx(x, y, z - 2)] >= 2, 'light in the dark');
  delete b.hp.mx;
  F.useMix(s, KEY.change, { how: 'drink', by: a });
  a.z = z - 2; a.x = ctrW(x + 1); a.y = ctrW(y + 1);   // the ground gave way under the hare
  const s2 = reload(s); assert.equal(stateHash(s2), stateHash(s));
  const end = F.effectsOn(a)[0].until - s.tick + 1; step(s, end); step(s2, end);
  assert.equal(stateHash(s2), stateHash(s));
  assert.ok(!F.isChanged(a)); assert.equal(a.z, z - 2);
  assert.ok(s.rt.walkCost[idx(tileOfW(a.x), tileOfW(a.y), a.z)] > 0, 'on open ground');
});

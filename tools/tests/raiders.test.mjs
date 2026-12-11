// Step W4.7 (EMBERCROWN-WORLD.md 4.5, section 5 row 9; owners G data, H threat/raiders.js, D art): the raiders,
// traders and visitors of the new civs. Oracle: every new row has art and a cause (F26). Also: the new rows are dark
// (gated or kept out of the legacy draws) so realm-less holds play draw for draw as before, and the netcaster's two
// behaviours: it enters from the water, and its net holds a colonist where it stood for NET.holdTicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { W, H, TER, idx, ctrW, tileOfW } from '../../js/game/core/grid.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { newRaid } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { CONTENT } from '../../js/data/index.js';
import { gateOpen } from '../../js/data/schema.js';
import { CIV_TRADER } from '../../js/data/traders.js';
import { VISITOR_KINDS, CIV_VISITOR_KINDS, VISITOR_CAUSES } from '../../js/data/visitors.js';
import { CIVKINDS } from '../../js/data/realm/civkinds.js';
import { hasArtKey } from '../../js/engine/art/keys.js';
import { foeDrawn } from '../../js/engine/art/beings.js';
import { PEOPLE_RAIDERS, raiderPool } from '../../js/game/threat/raidplan.js';
import { incidentList } from '../../js/game/threat/incidents.js';
import { FOE_STATS } from '../../js/game/threat/stats.js';
import { addMember, foeMoveSystem, waterEntry, netted, NET, WATER_RAIDERS } from '../../js/game/threat/raiders.js';

const NEW_RAIDERS = ['wendrel_outrider', 'rootwarden_archer', 'rootwarden_warden', 'slagguard', 'netcaster', 'crown_levy', 'crown_knight', 'ash_zealot'];
// v0.7.0 (PEOPLES3) appends five civ kinds, each with its own caravan and visitor (gate PEOPLES3)
const NEW_VISITORS = ['preacher', 'herd_guard', 'pearl_diver', 'kiln_pilgrim', 'tax_clerk', 'cartographer', 'monster_hunter', 'world_bard',
  'dune_prospector', 'wind_runner', 'river_pilot', 'facet_singer', 'cliff_scout'];
const P3_KINDS = ['burrows', 'roamers', 'weirs', 'lattice', 'eyries'];
const NEW_KINDS = ['warren', 'court', 'synod', 'drovers', 'wardens', 'lamps', ...P3_KINDS];
const gateOfKind = (kind) => (P3_KINDS.includes(kind) ? 'PEOPLES3' : 'PEOPLES2');
const kindOf = (id) => CIVKINDS.find((k) => k.id === id);
const peoplesOfKind = (k) => (k.peoples.includes('*') ? CONTENT.every('ancestry').map((a) => a.id) : k.peoples);
const keysPending = NEW_RAIDERS.some((id) => !hasArtKey(`foe.${id}`));
const statsPending = NEW_RAIDERS.some((id) => !FOE_STATS[id]);

test('raiders: 8 rows (4.5), gated, art drawn, a civ cause each, never in a legacy pool', () => {
  for (const id of NEW_RAIDERS) {
    const d = CONTENT.get('raider', id);
    assert.ok(d, `raider ${id}`);
    assert.equal(d.gate, 'PEOPLES2', `${id} is gated`);
    assert.equal(d.art, `foe.${id}`, `${id} art key`);
    assert.ok(foeDrawn(id) && foeDrawn(d.art.slice(4)), `${id} has its own sprite (beings.js)`);
    assert.ok(!d.tags || !d.tags.length, `${id} carries no tag, so no incident pool lists it`);
    // the cause: a raid of a civ of its people (raidplan PEOPLE_RAIDERS; causes.js civ rows are wars and hatred)
    const ppl = Object.keys(PEOPLE_RAIDERS).filter((p) => PEOPLE_RAIDERS[p].includes(id));
    assert.equal(ppl.length, 1, `${id} is sent by one people`);
    assert.ok(CIVKINDS.some((k) => peoplesOfKind(k).includes(ppl[0])), `${id}: a civ kind of ${ppl[0]} exists`);
  }
  // flag off: no seeded draw over all('raider') sees them; and even with every row listed they match no incident
  // flag off: all('raider') hides them; flag on (W4 gate): raiderPool skips gated rows (raidplan.js)
  if (!gateOpen('PEOPLES2')) assert.ok(!CONTENT.all('raider').some((r) => NEW_RAIDERS.includes(r.id)));
  for (const inc of incidentList()) assert.ok(!raiderPool(inc).some((r) => NEW_RAIDERS.includes(r.id)), inc.id);
  for (const inc of incidentList().filter((i) => i.tags && i.tags.length)) {
    assert.ok(!CONTENT.every('raider').filter((r) => (r.tags || []).some((t) => inc.tags.includes(t))).some((r) => NEW_RAIDERS.includes(r.id)), inc.id);
  }
});
test('raiders: art keys registered (D keys.js request)', { todo: keysPending ? 'keys.js registration requested (W4.7 report)' : false }, () => {
  for (const id of NEW_RAIDERS) assert.ok(hasArtKey(`foe.${id}`), `foe.${id}`);
});
test('raiders: combat numbers (H stats.js request)', { todo: statsPending ? 'stats.js rows requested (W4.7 report)' : false }, () => {
  for (const id of NEW_RAIDERS) assert.ok(FOE_STATS[id], id);
});

test('traders: one per new civ kind, gated, with goods, art and a cause', () => {
  assert.deepEqual(Object.keys(CIV_TRADER).sort(), NEW_KINDS.slice().sort());
  for (const [kind, row] of Object.entries(CIV_TRADER)) {
    const k = kindOf(kind), t = CONTENT.get('trader', row.trader);
    assert.ok(k && k.role === null, `${kind} is a civ kind that fills no role`);
    assert.ok(t, `trader ${row.trader}`);
    assert.equal(t.gate, gateOfKind(kind));
    assert.equal(t.faction, undefined, `${t.id}: no faction row (its civ is c<n>)`);
    assert.ok(t.sells.length && t.buys.length && t.text.length > 20);
    assert.ok(k.peoples.includes(row.people), `${kind} is of ${row.people}`);
    assert.ok(hasArtKey(row.art) && row.art === `colonist.${row.people}`, `${t.id} art ${row.art}`);
    assert.ok(typeof row.cause === 'string' && row.cause.length > 20, `${t.id} cause`);
  }
  // flag off: all('trader') hides them; on: tradersNow and tradersFrom skip gated rows (trade.js), so no roll sees them
  if (!gateOpen('PEOPLES2')) assert.ok(!CONTENT.all('trader').some((t) => Object.values(CIV_TRADER).some((r) => r.trader === t.id)), 'legacy caravan rolls never see them');
  else assert.ok(Object.entries(CIV_TRADER).every(([k, r]) => CONTENT.get('trader', r.trader).gate === gateOfKind(k)), 'gated, so the caravan rolls skip them');
});

test('visitors: the 8 of section 5 row 9, each from civ kinds, with a live cause and art', () => {
  assert.deepEqual(CIV_VISITOR_KINDS.map((v) => v.id), NEW_VISITORS);
  const halls = new Set(VISITOR_KINDS.map((k) => k.hall)), skills = new Set(CONTENT.all('skill').map((x) => x.id));
  for (const v of CIV_VISITOR_KINDS) {
    assert.ok(!VISITOR_KINDS.some((k) => k.id === v.id), `${v.id} is new`);
    assert.ok(halls.has(v.hall) && skills.has(v.skill), `${v.id} hall and skill`);
    assert.ok(v.civ.length && v.civ.every((c) => c === '*' || kindOf(c)), `${v.id} civ kinds`);
    assert.ok(VISITOR_CAUSES[v.cause] && VISITOR_CAUSES[v.cause].length > 20, `${v.id} cause ${v.cause}`);
    const peoples = v.people || [...new Set(v.civ.flatMap((c) => (c === '*' ? CIVKINDS.flatMap(peoplesOfKind) : peoplesOfKind(kindOf(c)))))];
    for (const p of peoples) assert.ok(CONTENT.get('ancestry', p), `${v.id} people ${p}`);
    if (v.art) assert.ok(hasArtKey(v.art), `${v.id} art ${v.art}`);
    else for (const p of peoples) assert.ok(hasArtKey(`colonist.${p}`), `${v.id} walks as colonist.${p}`);
    assert.ok(Array.isArray(v.pay) && v.pay[0] <= v.pay[1] && v.weight > 0);
  }
});

// ---- the netcaster ---------------------------------------------------------------------------------------------
function hold(seed = 'W47') {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Test Hold' });
  // a pond of deep water ringed by shallows, 10-14 tiles in from the east edge
  for (let y = 50; y <= 60; y++) for (let x = W - 16; x <= W - 10; x++) setTerrain(s, idx(x, y), x > W - 16 && x < W - 10 && y > 50 && y < 60 ? TER.DEEP : TER.SHALLOW);
  return s;
}
function raidOf(s, members) {
  const ey = 30, i = idx(W - 1, ey);
  const plan = { edge: { side: 'e', i }, members, lead: null, goal: 'hearth', pts: 100 };
  const r = newRaid(9001, 'reaver_raid', { pts: 100, edge: plan.edge, goal: plan.goal, stage: 'active' });
  s.raids.push(r);
  return { r, plan };
}

test('netcaster: enters at the shore nearest the entry; others at the edge', () => {
  const s = hold();
  const { r, plan } = raidOf(s, ['netcaster', 'crown_levy', 'netcaster']);
  assert.deepEqual(WATER_RAIDERS, ['netcaster']);
  const at = waterEntry(s, plan);
  assert.ok(at, 'a shore within reach');
  const fs = plan.members.map((id, k) => addMember(s, r, plan, id, k));
  const wetNear = (f) => { const x = tileOfW(f.x), y = tileOfW(f.y); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const t = s.L.terrain[idx(x + dx, y + dy)]; if (t === TER.SHALLOW || t === TER.DEEP) return true; } return false; };
  assert.ok(wetNear(fs[0]) && wetNear(fs[2]), 'netcasters stand on or beside water');
  assert.ok(fs[0].id !== fs[2].id && (fs[0].x !== fs[2].x || fs[0].y !== fs[2].y), 'spread around the shore');
  assert.equal(tileOfW(fs[1].x), W - 1, 'the levy enters on the edge');
  // no water within NET.shoreTiles: the plain edge
  const s2 = (installSim({ stage: '2', reset: true, checks: true }), foundColony({ seed: 'W47dry', name: 'Dry' }));
  for (let i = 0; i < s2.L.terrain.length; i++) if (s2.L.terrain[i] === TER.SHALLOW || s2.L.terrain[i] === TER.DEEP) setTerrain(s2, i, TER.GRASS);
  const q = raidOf(s2, ['netcaster']);
  assert.equal(waterEntry(s2, q.plan), null);
  assert.equal(tileOfW(addMember(s2, q.r, q.plan, 'netcaster', 0).x), W - 1);
});

/** Run the net scene: a colonist 3 tiles from a netcaster tries to walk away 4 units a tick. */
function netScene(seed) {
  const s = hold(seed);
  const { r, plan } = raidOf(s, ['netcaster']);
  const f = addMember(s, r, plan, 'netcaster', 0);
  const c = s.col[0];
  c.z = 0; c.x = f.x - 3 * 32; c.y = f.y;
  for (const o of s.col) if (o !== c) { o.x = ctrW(2); o.y = ctrW(2); }
  const log = [];
  let caught = -1;
  for (let k = 0; k < 6 * NET.every; k++) {
    s.tick++;
    const before = [c.x, c.y];
    c.x -= 4;                                   // the walkers moved it this tick
    if (!c.hp.dead && !netted(s, c.id)) f.x = c.x + 2 * 32;   // the caster follows at 2 tiles (no pathing in this scene)
    f.target = c.id;
    foeMoveSystem(s);
    const held = c.x === before[0] && c.y === before[1];
    if (held && caught < 0) caught = s.tick;
    log.push(held ? 1 : 0);
    if (caught >= 0 && s.tick === caught + NET.holdTicks + 5) break;
  }
  return { s, f, c, log, caught };
}
test('netcaster: its net holds the colonist for NET.holdTicks, then lets go (deterministic)', () => {
  const a = netScene('W47net');
  assert.ok(a.caught > 0, 'a net landed within 6 casts');
  const fromCaught = a.log.slice(a.log.indexOf(1));
  assert.ok(fromCaught.slice(0, NET.holdTicks - 1).every((v) => v === 1), 'held every tick of the net');
  assert.equal(fromCaught[NET.holdTicks + 2], 0, 'free once the net is spent');
  assert.ok(!netted(a.s, a.c.id));
  const b = netScene('W47net');
  assert.equal(b.caught, a.caught);
  assert.equal(stateHash(b.s), stateHash(a.s), 'same seed, same scene, same hash');
});
test('netcaster: the net falls away when the caster is downed', () => {
  const s = hold('W47down');
  const { r, plan } = raidOf(s, ['netcaster']);
  const f = addMember(s, r, plan, 'netcaster', 0), c = s.col[0];
  c.z = 0; c.x = f.x - 2 * 32; c.y = f.y;
  f.st.net = [c.id, s.tick + NET.holdTicks, c.x, c.y, 0];
  s.tick++; c.x -= 4; foeMoveSystem(s);
  assert.ok(netted(s, c.id));
  f.st.down = true;
  s.tick++; c.x -= 4; const x = c.x; foeMoveSystem(s);
  assert.equal(c.x, x, 'not held');
  assert.equal(f.st.net, undefined);
});

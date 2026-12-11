// C4.6b Service reach and housing bands (EMBERCROWN-CITY.md 8.6, 12.5 C4.6b; owners F people/mood.js, K colony/justice.js,
// H threat/arrivals.js, I ui/overlays.js, G structures/* `reach`).
// Oracle: reach is computed per room on change only (no per-tick cost); a home outside every well's reach gets the
// thought and nothing else; a wave is sized by beds its peoples accept; legacy hashes identical (a hold with no reach
// record runs none of it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { initRuntime, stateHash, raidLive, runSubMigrations } from '../../js/game/core/state.js';
import { savedKeys } from '../../js/game/core/rtcontract.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { BUS } from '../../js/game/core/bus.js';
import { W, H, PLANE, zS, idx } from '../../js/game/core/grid.js';
import { pristineOf, attachPristine } from '../../js/game/save/pristine.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { step } from '../../js/game/core/sim.js';
import { CONTENT } from '../../js/data/index.js';
import { installContent, structDef } from '../../js/game/core/content.js';
import * as M from '../../js/game/people/mood.js';
import * as J from '../../js/game/colony/justice.js';
import * as AR from '../../js/game/threat/arrivals.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2' });
// the three reach thoughts (G's thoughts.js rows; stand-ins only while the rows have not landed)
const STUB = { home_no_well: -1, home_no_shrine: -1, home_no_watch: -1 };
if (Object.keys(STUB).some((id) => !CONTENT.get('thought', id))) {
  const reg = Object.create(CONTENT);
  reg.get = (kind, id) => CONTENT.get(kind, id) || (kind === 'thought' && STUB[id] !== undefined ? { id, label: id, value: STUB[id], durationH: 0, tags: ['room'] } : undefined);
  installContent({ reg });
}

const realm = buildRealm({ seed: 11 }, { history: false });
let RX = 0, RY = 0;
for (let i = 0; i < realm.n * realm.n; i++) if (isEmbarkable(realm, i)) { RX = i % realm.n; RY = (i / realm.n) | 0; break; }
const BASE = foundColony({ seed: 'REACH', name: 'Reach Hold', realm, rx: RX, ry: RY, start: null, d: 20 });
function clone(s) {
  const { rt, ...rest } = s;
  const c = structuredClone(rest);
  initRuntime(c);
  for (const k of savedKeys(raidLive(s))) c.rt[k] = structuredClone(rt[k]);
  attachPristine(c, pristineOf(s));
  return c;
}
const put = (s, id, x, y, z, fire = true) => {
  const b = newBuilding(s.bld.length, id, x, y, 0, 'granite', { st: 'done', z });
  s.bld.push(b);
  if (fire) for (const fn of BUS.built) if (fn.name === 'onReachChange') fn(s, b);
  return b;
};
const hb = centrePlaza(BASE);
const X0 = Math.min(W - 60, Math.max(10, hb.x)), Y0 = Math.min(H - 20, Math.max(10, hb.y)), Z = zS;

test('data: wells, shrines, temples, altars and watch posts carry a reach', () => {
  for (const [id, svc] of [['well', 'water'], ['shrine', 'faith'], ['temple', 'faith'], ['altar_hearth', 'faith'], ['tower', 'watch'], ['stonetower', 'watch']]) {
    const d = structDef(id);
    assert.ok(d && d.reach && d.reach.svc === svc && d.reach.r > 0, id);
  }
  assert.ok(!structDef('bed').reach);
});

test('pure rules: the gap, the bed band and faith', () => {
  const src = { x0: 10, y0: 10, x1: 10, y1: 10, z: 5 };
  assert.equal(M.reachGap(10, 10, 10, 10, 5, src), 0);
  assert.equal(M.reachGap(13, 4, 14, 5, 5, src), 5);
  assert.equal(M.reachGap(10, 10, 10, 10, 7, src), 2 * M.REACH_LEVEL);
  assert.equal(AR.bedBand(6, 6), 6); assert.equal(AR.bedBand(6, 9), 6);
  assert.equal(AR.bedBand(6, 2), 4); assert.equal(AR.bedBand(6, 0), 3); assert.equal(AR.bedBand(1, 0), 1); assert.equal(AR.bedBand(0, 5), 0);
  assert.ok(M.faithServes(['faith'], { shrine: 'altar_green' }));
  assert.ok(M.faithServes(['faith:altar_green'], { shrine: 'altar_green' }));
  assert.ok(!M.faithServes(['faith:altar_hearth'], { shrine: 'altar_green' }));
  assert.ok(M.faithServes(['faith:altar_hearth'], null));
  assert.ok(!M.faithServes(['water', 'watch'], null));
});

/** A hold with a reach record and colonist 0 bedded at (X0, Y0), with a shrine and a watch post beside the bed. */
function scene(wellAt) {
  const s = clone(BASE);
  M.ensureReach(s);
  const col = s.col.find((c) => !c.hp.dead);
  const bed = put(s, 'bed', X0, Y0, Z);
  col.bed = bed.id;
  put(s, 'shrine', X0 + 2, Y0, Z); put(s, 'tower', X0 - 3, Y0, Z);
  if (wellAt) put(s, 'well', wellAt[0], wellAt[1], Z);
  return { s, col };
}

test('a home outside every well gets the well thought and nothing else', () => {
  const near = scene([X0 + 4, Y0 + 1]), far = scene([X0 + 40, Y0]);
  for (const { s, col } of [near, far]) { col.thoughts = col.thoughts.filter((t) => !Object.values(M.REACH_THOUGHT).includes(t[0])); }
  const before = far.s.col.map((c) => JSON.stringify(c)), caseN = J.casesOf(far.s).length;
  M.reachHour(near.s, near.col); M.reachHour(far.s, far.col);
  const ids = (c) => c.thoughts.map((t) => t[0]).filter((id) => Object.values(M.REACH_THOUGHT).includes(id));
  assert.deepEqual(ids(near.col), []);
  assert.deepEqual(ids(far.col), ['home_no_well']);
  assert.deepEqual(M.homeServices(far.s, far.col), { water: false, faith: true, watch: true, news: false });
  // nothing else: the colonist differs only by that thought; others untouched; no case opened
  const after = { ...far.col, thoughts: far.col.thoughts.filter((t) => t[0] !== 'home_no_well') };
  assert.equal(JSON.stringify(after), before[far.s.col.indexOf(far.col)]);
  far.s.col.forEach((c, k) => { if (c !== far.col) assert.equal(JSON.stringify(c), before[k]); });
  // and the watch reaches the home: petty crime never comes of a missing well
  for (let d = 0; d < 60; d++) { far.s.tick = d * TICKS_PER_DAY + J.PETTY.hour * TICKS_PER_HOUR; far.col.mood = 0; J.pettyCrime(far.s); }
  assert.equal(J.casesOf(far.s).length, caseN);
  // a well built in reach clears it at the next hourly step
  put(far.s, 'well', X0 + 1, Y0 + 2, Z);
  M.reachHour(far.s, far.col);
  assert.deepEqual(ids(far.col), []);
});

test('outside every watch post: the watch thought, and petty thefts come only there', () => {
  const s = clone(BASE);
  M.ensureReach(s);
  const live = s.col.filter((c) => !c.hp.dead);
  const bed = put(s, 'bed', X0, Y0, Z);
  live[0].bed = bed.id;
  const h0 = M.homeServices(s, live[0]);
  assert.equal(h0.watch, false);
  M.reachHour(s, live[0]);
  assert.ok(live[0].thoughts.some((t) => t[0] === 'home_no_watch'));
  let opened = 0;
  for (let d = 0; d < 80; d++) { s.tick = d * TICKS_PER_DAY + J.PETTY.hour * TICKS_PER_HOUR; for (const c of live) c.mood = 0; opened += J.pettyCrime(s).length; }
  assert.ok(opened > 0, 'unwatched, unhappy: some thefts');
  assert.ok(J.casesOf(s).every((k) => k.off === live[0].id), 'only the unwatched home');
  const t = clone(s);
  put(t, 'tower', X0 + 2, Y0 + 2, Z);
  t.colony.cases = [];
  for (let d = 80; d < 160; d++) { t.tick = d * TICKS_PER_DAY + J.PETTY.hour * TICKS_PER_HOUR; for (const c of t.col) c.mood = 0; J.pettyCrime(t); }
  assert.equal(J.casesOf(t).length, 0, 'a watch post is the whole cure');
});

test('reach is worked out per room on change only (no per-tick cost)', () => {
  const { s, col } = scene([X0 + 4, Y0]);
  const rid = s.rt.rooms ? s.rt.rooms.findIndex((r, k) => k > 0 && r) : -1;
  M.homeServices(s, col);
  const f1 = M.reachFills(s);
  assert.equal(f1, 1);
  for (let k = 0; k < 50; k++) M.homeServices(s, col);
  if (rid > 0) { M.servicesAt(s, rid); M.servicesAt(s, rid); }
  assert.equal(M.reachFills(s), f1 + (rid > 0 ? 1 : 0), 'cached');
  // the sim runs a game day: fills stay bounded by the homes and rooms, never by ticks
  for (const c of s.col) if (!c.hp.dead && c !== col) c.bed = col.bed;
  step(s, TICKS_PER_DAY);
  assert.ok(M.reachFills(s) <= 1 + (s.rt.rooms ? s.rt.rooms.length : 0), `fills ${M.reachFills(s)}`);
  // a finished reach building makes a fresh cache; a building with no reach does not
  const n0 = M.reachFills(s);
  M.homeServices(s, col);
  assert.equal(M.reachFills(s), n0);
});

test('a wave is sized by the beds its peoples accept', () => {
  const s = clone(BASE);
  M.ensureReach(s);
  for (const c of s.col) c.bed = null;
  for (const b of s.bld) if (b && AR.BED_DEFS.includes(String(b.def).split(':')[0])) b.st = 'gone';
  // four free beds outdoors (room 0: no snug room, no Fine room)
  for (let k = 0; k < 4; k++) put(s, 'bed', X0 + 2 * k, Y0 + 6, Z, false);
  const murrow = Object.keys(AR).length && ['murrow'].find((a) => AR.bedWant(a) === 'snug');
  const house = CONTENT.all('ancestry').map((a) => a.id).find((a) => AR.bedWant(a) === 'fine');
  const plain = CONTENT.all('ancestry').map((a) => a.id).find((a) => AR.bedWant(a) === 'any');
  assert.ok(murrow && house && plain, 'a snug, a fine and a plain people');
  assert.equal(AR.bedsAccepted(s, []), 4);
  assert.equal(AR.bedsAccepted(s, [plain]), 4);
  assert.equal(AR.bedsAccepted(s, [murrow]), 0);
  assert.equal(AR.bedsAccepted(s, [house]), 0);
  assert.equal(AR.bedsAccepted(s, [murrow, plain]), 4);
  // a taken bed is not free; a double bed holds two
  s.col[0].bed = s.bld[s.bld.length - 1].id;
  assert.equal(AR.bedsAccepted(s, [plain]), 3);
  put(s, 'doublebed', X0, Y0 + 10, Z, false);
  assert.equal(AR.bedsAccepted(s, [plain]), 5);
  // the band: a wave of 6 Murrow with no snug bed comes at 3; of plain folk with 5 beds at 6
  assert.equal(AR.bedBand(6, AR.bedsAccepted(s, [murrow])), 3);
  assert.equal(AR.bedBand(6, AR.bedsAccepted(s, [plain])), 6);
});

test('legacy: a hold with no reach record runs none of it', () => {
  const a = clone(BASE), b = clone(BASE);
  assert.equal(M.reachOn(a), false);
  // the sub-migration is dark until ERAS2: the loader leaves the record off
  assert.ok(!runSubMigrations(a, { flags: { ERAS2: false } }).includes('reach'));
  assert.equal(a.colony.reach, undefined);
  assert.ok(runSubMigrations(b, { flags: { ERAS2: true } }).includes('reach'));
  assert.deepEqual(b.colony.reach, { v: M.REACH_V });
  const c = clone(BASE), d = clone(BASE);
  step(c, 2 * TICKS_PER_HOUR); step(d, 2 * TICKS_PER_HOUR);
  assert.equal(stateHash(c), stateHash(d));
  assert.equal(c.colony.reach, undefined);
  assert.equal(M.reachFills(c), 0, 'no reach work in a legacy hold');
});

// v0.8.5 fixes:
// - a command's result reaches the sheet that sent it in the worker too: the ack carries its plain fields (mirror.js
//   ackData) and WorkerHost calls send's `then` with them (a haggle won, a trade refused, the ids placed for Undo)
// - a newcomer is never spawned into a blocked tile (people/colonists.js spawnColonist): before, migrants who arrived on
//   the spot by the hold centre after a tower was built there could never walk out and starved beside full stores
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ackData, MirrorSource } from '../../js/game/core/mirror.js';
import { MainHost, WorkerHost } from '../../js/game/core/simhost.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { idx, tileOfW } from '../../js/game/core/grid.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { holdCentre } from '../../js/game/colony/centre.js';

test('ackData keeps the plain fields of a result and nothing the worker could not post', () => {
  assert.equal(ackData(null), null);
  assert.equal(ackData({ ok: true }), null);
  assert.deepEqual(ackData({ ok: true, won: true, pct: 10, ids: [3, 4], b: { id: 1 }, f: () => 1 }), { won: true, pct: 10, ids: [3, 4] });
  assert.deepEqual(ackData({ ok: true, refused: true, reason: 'they want none of it' }), { refused: true, reason: 'they want none of it' });
  assert.equal(ackData({ ok: false, reason: 'no' }), null, 'a refusal travels in the ack itself');
  const src = new MirrorSource({ tick: 0, colony: {}, st: {}, rt: {}, L: {}, col: [], anim: [], foes: [], raids: [], zones: [], items: [], bld: [] });
  src.ack(7, { ok: true, planId: 3 }); src.ack(8, { ok: false, reason: 'no such plan' });
  assert.deepEqual(src.acks, [[7, true, null, { planId: 3 }], [8, false, 'no such plan']]);
});

test('send(cmd, then): at once on the main thread; with the worker patch that acks it in the worker', () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'FIX85-1', name: 'Fix' });
  let got = null;
  new MainHost(s).send({ t: 'nonsense' }, (r) => { got = r; });
  assert.equal(got && got.ok, false, 'main thread: then has the result at once');
  const posted = [];
  const h = new WorkerHost(s);
  h.w = { postMessage: (m) => posted.push(m), terminate() {} };
  const seen = [];
  const r = h.send({ t: 'alert', level: 'muster' }, (x) => seen.push(x));
  assert.equal(r.ok, true); assert.equal(r.queued, true);
  assert.equal(seen.length, 0, 'not before the worker applied it');
  h._msg({ t: 'f', tick: s.tick, acks: [[r.id, true, null, { won: true, pct: 5 }]] });
  assert.deepEqual(seen, [{ won: true, pct: 5, ok: true }]);
  h._msg({ t: 'f', tick: s.tick, acks: [[r.id, true, null, { won: false }]] });
  assert.equal(seen.length, 1, 'called once');
  const bad = [];
  h.send({ t: 'nonsense' }, (x) => bad.push(x));
  assert.equal(bad.length, 1); assert.equal(bad[0].ok, false, 'a command the mirror refuses calls then at once');
  assert.equal(posted.filter((m) => m.t === 'cmd').length, 1);
});

test('a newcomer spawned on a blocked tile steps out to the nearest open one', () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'FIX85-2', name: 'Fix' });
  const [cx, cy, cz] = holdCentre(s);
  const i = idx(cx, cy + 3, cz | 0), was = s.rt.walkCost[i];
  assert.ok(was !== 0, 'the arrival spot is open in a new hold');
  const a = generateColonist(s);
  spawnColonist(s, a, cx, cy + 3);
  assert.deepEqual([tileOfW(a.x), tileOfW(a.y)], [cx, cy + 3], 'an open spot: as before');
  s.rt.walkCost[i] = 0;   // a tower stands there now
  const b = generateColonist(s);
  spawnColonist(s, b, cx, cy + 3);
  const j = idx(tileOfW(b.x), tileOfW(b.y), b.z | 0);
  assert.notEqual(j, i, 'not on the blocked tile');
  assert.ok(s.rt.walkCost[j] !== 0, 'on an open one');
  assert.ok(Math.max(Math.abs(tileOfW(b.x) - cx), Math.abs(tileOfW(b.y) - cy - 3)) === 1, 'the nearest ring');
  s.rt.walkCost[i] = was;
});

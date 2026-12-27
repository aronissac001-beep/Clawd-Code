// Birds and bats fly outdoors only (v0.11.4): a flock crossing the hold was drawn, with its shadow, over the floors inside roofed
// rooms, where it looked like cobwebs and dirt. Node only: the layer runs against a recording blit.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { CritterLayer, CK } = await import('../../js/engine/render/critters.js');
const G = await import('../../js/game/core/grid.js');

test('a flock, its shadow, a bat and a butterfly show over open ground and not inside a roofed room', () => {
  const C = new CritterLayer(), T = G.TILE, roof = new Uint8Array(G.PLANE), out = [];
  for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) roof[y * G.W + x] = G.ROOF.BUILT;
  C.s = { L: { roof } }; C.on = true; C.sheet = {}; C.drawRuins = () => {}; C.frameOf = () => 'body';
  C.blit = (g, f, x, y) => out.push([f === 'body' ? 'body' : 'shadow', Math.floor((x * 2) / T), Math.floor((y * 2) / T)]);
  Object.assign(C.v, { x0: 0, y0: 0, x1: 40 * T, y1: 40 * T });
  const put = (i, k, x, y, alt) => { C.kind[i] = k; C.x[i] = (x + 0.5) * T; C.y[i] = (y + 0.5) * T; C.alt[i] = alt; C.st.live = i + 1; };
  put(0, CK.FLOCK, 15, 15, 32); put(1, CK.FLOCK, 30, 30, 32); put(2, CK.BAT, 14, 16, 32); put(3, CK.BUTTERFLY, 16, 14, 8); put(4, CK.MOTH, 13, 13, 0);
  put(5, CK.FLOCK, 15, 20, 64);   // over open ground, its body drawn over the room
  C.drawShadows({}); C.draw({});
  assert.deepEqual(out.filter((o) => o[0] === 'shadow').map((o) => o.slice(1)), [[30, 30], [15, 20]], 'shadows on open ground only');
  assert.deepEqual(out.filter((o) => o[0] === 'body').map((o) => o.slice(1)), [[30, 29], [13, 13]], 'bodies over open ground, and the moth at its lamp indoors');
});

test('petals and leaves on the wind stay out of roofed rooms', () => {
  const C = new CritterLayer(), T = G.TILE, roof = new Uint8Array(G.PLANE).fill(G.ROOF.BUILT);
  let n = 0;
  C.s = { L: { roof } }; C.on = true; C.sheet = {}; C.blit = () => { n++; }; C.time = 0; C.dt = 0; C.dN = 8; C.dKind = 0;
  for (let k = 0; k < 8; k++) { C.dx[k] = 40 + k * 50; C.dy[k] = 60 + k * 30; }
  const view = { x0: 0, y0: 0, x1: 20 * T, y1: 20 * T }, ctx = { atmos: { windX: 0, windY: 0, gust: 0 } };
  C.drawDebris({}, view, ctx); assert.equal(n, 0, 'none inside');
  roof.fill(G.ROOF.OPEN); C.drawDebris({}, view, ctx); assert.equal(n, 8, 'all of them outside');
});

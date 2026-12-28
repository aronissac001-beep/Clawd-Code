// Taking roofs off and putting them back (v0.12.1): the `roof` command. What is over a tile and what can go is
// js/game/world/roofs.js. Off (on: false): a built roof goes at once, as it came; rock over a room is marked (vdig.js
// VD.OPENROOF) and a miner digs it out from the room below. Back (on: true): marks are lifted, and tiles that were opened
// get a built roof again, where a wall or rock within reach can hold it.
//   { t: 'roof', on, rect }        a dragged area on rect.z
//   { t: 'roof', on, tiles }       these voxels (a whole room from its card; undo)
// Result: { ok, n (tiles changed), now (built roofs off), dig (tiles marked), skip: { level, way, building, water, deep, held },
//           done: [voxels changed] } or { ok: false, reason }.

import { W, H, N, PLANE, TER_ROOFABLE, ROOF } from '../core/grid.js';
import { registerApplier } from '../core/commands.js';
import { setRoof, skyZAt } from '../world/terrain.js';
import { mineAllowed } from '../world/support.js';
import { ROOM } from '../world/rooms.js';
import { RK, RK_WHY, roofKind, roofWall, keptOpen, keepOpen } from '../world/roofs.js';
import { vdigAt, setVdig, VD } from './vdig.js';

const WHY = Object.freeze({ level: 'another level lies over it: open that one first', way: 'a ramp or stairs lie over it: take those out first', building: 'something is built over it', water: 'water would pour in',
  deep: 'too much rock lies over it', held: 'the rock over it holds up the level above' });

function tilesOf(c) {
  if (c.tiles) return c.tiles.filter((i) => i < N);
  const r = c.rect, b = (r.z | 0) * PLANE, out = [];
  const x0 = Math.max(0, Math.min(r.x0, r.x1)), x1 = Math.min(W - 1, Math.max(r.x0, r.x1)), y0 = Math.max(0, Math.min(r.y0, r.y1)), y1 = Math.min(H - 1, Math.max(r.y0, r.y1));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(b + y * W + x);
  return out;
}
/** Can a built roof stand over i now: a floor under the open sky with a wall, a pillar or rock within reach? */
const canRoof = (s, i) => s.L.roof[i] === ROOF.OPEN && TER_ROOFABLE[s.L.terrain[i]] === 1 && !roofWall(s, i) && skyZAt(s, i) <= ((i / PLANE) | 0) && s.rt.support[i] <= ROOM.roofReach;

function off(s, c) {
  const skip = { level: 0, way: 0, building: 0, water: 0, deep: 0, held: 0 }, done = [], layers = [];
  let now = 0, dig = 0;
  for (const i of tilesOf(c)) {
    if (vdigAt(s, i)) continue;
    layers.length = 0;
    const k = roofKind(s, i, layers);
    if (k === RK.BUILT) { if (s.rt.room[i]) keepOpen(s, i); setRoof(s, i, ROOF.OPEN); now++; done.push(i); }
    else if (k === RK.ROCK) {
      if (!layers.every((j) => mineAllowed(s, j))) { skip.held++; continue; }
      setVdig(s, i, VD.OPENROOF); dig++; done.push(i);
    } else if (RK_WHY[k]) skip[RK_WHY[k]]++;
  }
  if (done.length) return { ok: true, n: done.length, now, dig, skip, done };
  const top = Object.keys(skip).sort((a, b) => skip[b] - skip[a])[0];
  return { ok: false, reason: skip[top] ? WHY[top] : 'there is no roof to take off there', skip };
}
function back(s, c) {
  const done = [];
  for (const i of tilesOf(c)) {
    if (vdigAt(s, i) === VD.OPENROOF) { setVdig(s, i, 0); done.push(i); continue; }
    const kept = keepOpen(s, i, false);
    if ((kept || c.tiles) && canRoof(s, i)) { setRoof(s, i, ROOF.BUILT); done.push(i); } else if (kept) done.push(i);
  }
  return done.length ? { ok: true, n: done.length, done } : { ok: false, reason: 'nothing was opened there' };
}
/** Is any tile of the command open or marked (the room card's button)? */
export const roofOpened = (s, tiles) => tiles.some((i) => keptOpen(s, i) || vdigAt(s, i) === VD.OPENROOF);

/** work/index.js: the roof command. */
export function installRoofing() { registerApplier('roof', (s, c) => (c.on ? back(s, c) : off(s, c))); }

// Clearing rough stone (v0.12.2). Mined stone lies where it fell: the Haul giver leaves it alone and a bill or a frame that
// wants stone fetches it from there (haul.js stoneMode 'needed'). Whoever would otherwise stand idle carries it away, but only
// to a dump or a stockpile for stone (and blocks) alone. A stockpile for other goods too would be buried in it, so it never gets
// any; stone already lying in one that does not name it is cleared out of it as well. A dump heaps up to HEAP piles a tile
// (items.js capAt), and whoever clears stone drags a whole pile at once (two in the arms at a time took a hold's idle days).
//
//   takesStone(z)        does zone z name rough stone? (then stone in it stays)
//   stoneHome(z)         do idle people bring it there?
//   stoneZones(s)        the zones they bring it to that have a free tile
//   tidyJob(s, col)      the haul for an idle colonist { job, claims }, or null: stone in rooms first, then the nearest
//
// Pure reads of the state (no randomness), nothing saved. A hold without such a zone leaves after one look at its zones.

import { idx } from '../core/grid.js';
import { WORK_IDS } from '../core/schema.js';
import { getItem, freeCount, categoryOf, HEAP } from './items.js';
import { colTileXY } from './reserve.js';
import { isStorage, findDest, freeCells } from './stockpiles.js';
import { zoneById } from '../core/state.js';
import { haulJob, stoneMode } from './haul.js';
import { isUnreachable, keyItem } from './jobs.js';
import { reachableFrom } from './windex.js';

export { HEAP };
/** Stone in a room comes before stone outdoors or in a tunnel this many tiles nearer. */
const ROOM_FIRST = 60;
/** Piles tried in one look (the nearest ones). */
const TRIES = 6;
const HAUL = WORK_IDS.indexOf('haul');

export function takesStone(z) {
  if (!isStorage(z) || !z.filter) return false;
  const f = z.filter;
  if ((f.xk && f.xk.includes('stone')) || (f.x && f.x.includes('stone'))) return false;
  return f.cats.includes('stone') || !!(f.k && f.k.includes('stone'));
}
/** Where idle people bring it: a dump, or a stockpile for stone (and blocks) alone. A stockpile for everything would soon be full of it, with no place left for food and goods. */
export function stoneHome(z) {
  if (!takesStone(z)) return false;
  return z.type === 'dump' || (z.filter.cats.every(stony) && (z.filter.k || []).every((k) => stony(categoryOf(k))));
}
const stony = (c) => c === 'stone' || c === 'blocks';
export const stoneZones = (s) => s.zones.filter((z) => stoneHome(z) && freeCells(s, z.id).length > 0);

export function tidyJob(s, col) {
  if (!(col.prio[HAUL] > 0) || s.foes.length || stoneMode(s) !== 'needed') return null;
  const ids = s.rt.idx.items.stone;
  if (!ids || !ids.length || !stoneZones(s).length) return null;
  const L = s.L.zone, room = s.rt.room, near = [], [cx, cy, cz] = colTileXY(col);
  for (const id of ids) {
    const it = getItem(s, id);
    if (!it || it.f || it.name) continue;
    const i = idx(it.x, it.y, it.z | 0);
    if (L[i] && takesStone(zoneById(s, L[i]))) continue;
    const d = Math.max(Math.abs(it.x - cx), Math.abs(it.y - cy)) + 6 * Math.abs((it.z | 0) - cz) + (room && room[i] ? 0 : ROOM_FIRST);
    if (near.length === TRIES && d >= near[TRIES - 1][0]) continue;
    if (freeCount(s, id, col.id) <= 0 || isUnreachable(s, col, keyItem(id)) || !reachableFrom(s, col, i)) continue;   // before it takes a place among the nearest
    let k = near.length; while (k > 0 && near[k - 1][0] > d) k--;
    near.splice(k, 0, [d, id]); if (near.length > TRIES) near.pop();
  }
  for (const [, id] of near) {
    const it = getItem(s, id), dest = findDest(s, col, it, stoneHome);
    if (!dest) continue;
    const r = haulJob(s, col, it, { dest, whole: true, more: (o) => { const z = L[idx(o.x, o.y, o.z | 0)]; return !z || !takesStone(zoneById(s, z)); } });
    if (r) return r;
  }
  return null;
}

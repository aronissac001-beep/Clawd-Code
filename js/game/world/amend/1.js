// World amendment 1 (owner B; EMBERCROWN-WORLD.md 6.3, EMBERCROWN-FORTRESS.md 5.6, Stage W5.2): gas pockets for old holds.
//
//   Firedamp pockets are dormant rows ['gas', voxel, seed] in the pristine meta (the air sim, ../air.js, opens one when
//   its voxel is mined). mapgen3 places 2-6 of them in GEN3 v2 worlds (gasRows below, with every chunk allowed) and
//   marks this amendment applied; a v1 world, and a v2 world made before W5.2, gets them here, once, at load, before
//   initRuntime: the same picker on the pristine layers, kept only where the voxel's chunk (16 x 16 x 1, codec chunks)
//   is never seen (no fog or known bit in it) and never touched (every layer equals the pristine there).
//   The rows are the only write: no voxel changes, so the pristine CRCs, the XOR save and the state hash stay as they
//   were. Pure: a function of (seed, pristine, live layers).
//
//   gasRows(L, seed, ok)  the picker: rock voxels with coal ore below the surface, and rock voxels on the level just
//                         above an ember pool voxel; 2 + h % 5 pockets, alternating coal and ember lists, at least
//                         GAS.minD tiles apart on a level; ok(v) filters the candidates (amendments: unseen chunks).

import { W, H, D, N, PLANE, CW, CH, zS, TER, LAYERS } from '../../core/grid.js';
import { hashString } from '../../core/rand.js';
import { depositId } from '../defs.js';
import { FL } from '../pass.js';
import { PRISTINE_LAYERS } from '../../save/codec.js';

export const N_AMEND = 1;
export const GAS = Object.freeze({ count: [2, 6], minD: 12, tries: 400 });
export const gasRowSeed = (v, seed) => hashString(`gas:row:${v}:${seed >>> 0}`);

/** Candidate voxels: { coal, ember } in voxel order, from layers L (terrain, ore, fluid). */
export function gasCandidates(L) {
  const coal = [], ember = [], ter = L.terrain, ore = L.ore, fl = L.fluid, cid = depositId('coal');
  const top = Math.min(D, zS);   // below the surface level only
  for (let i = 0; i < top * PLANE; i++) if (ter[i] === TER.ROCK && cid && ore[i] === cid) coal.push(i);
  if (fl) {
    for (let i = 0; i < N - PLANE; i++) {
      if (!(fl[i] & FL.EMBER) || !(fl[i] & FL.DEPTH)) continue;
      const j = i + PLANE;
      if ((j / PLANE | 0) < top && ter[j] === TER.ROCK) ember.push(j);
    }
  }
  return { coal, ember };
}

/** The gas rows of a world: [['gas', voxel, seed]] sorted by voxel. ok(v) -> bool filters the candidates (null: all). */
export function gasRows(L, seed, ok = null) {
  const c = gasCandidates(L);
  const lists = [ok ? c.coal.filter(ok) : c.coal, ok ? c.ember.filter(ok) : c.ember];
  let h = hashString(`gas:${seed >>> 0}`);
  const next = () => { h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; h ^= h >>> 12; return h >>> 0; };
  const want = GAS.count[0] + (next() % (GAS.count[1] - GAS.count[0] + 1)), out = [];
  const far = (v) => out.every((u) => ((u / PLANE) | 0) !== ((v / PLANE) | 0) || Math.max(Math.abs((u % W) - (v % W)), Math.abs((((u % PLANE) / W) | 0) - (((v % PLANE) / W) | 0))) >= GAS.minD);
  for (let t = 0; t < GAS.tries && out.length < want; t++) {
    let li = (out.length + t) & 1;
    if (!lists[li].length) li ^= 1;
    const list = lists[li];
    if (!list.length) break;
    const v = list[next() % list.length];
    if (!out.includes(v) && far(v)) out.push(v);
  }
  out.sort((a, b) => a - b);
  return out.map((v) => ['gas', v, gasRowSeed(v, seed)]);
}

// ---- the chunk test (5.6: never seen, never touched) -----------------------------------------------------------------
const chunkOf = (i) => { const z = (i / PLANE) | 0, r = i - z * PLANE; return (z * CH + (((r / W) | 0) >> 4)) * CW + ((r % W) >> 4); };
function chunkClean(s, p, ch) {
  const z = (ch / (CW * CH)) | 0, r = ch - z * CW * CH, x0 = (r % CW) * 16, y0 = ((r / CW) | 0) * 16;
  const x1 = Math.min(W, x0 + 16), y1 = Math.min(H, y0 + 16);
  for (const l of LAYERS) {
    const live = s.L[l.name];
    if (!live) continue;
    const base = PRISTINE_LAYERS.includes(l.name) ? p.layers[l.name] : null;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (z * H + y) * W + x;
      if (l.enc === 1) { if ((live[i >> 3] >> (i & 7)) & 1) return false; continue; }   // fog, known: any bit = seen
      if (live[i] !== (base ? base[i] : 0)) return false;
    }
  }
  const fl = s.L.fluid, pf = p.layers.fluid;
  if (fl && pf) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (z * H + y) * W + x; if (fl[i] !== pf[i]) return false; }
  return true;
}

/** Apply amendment 1 to state s with pristine p (meta.dormant gains the rows). Returns the rows added. */
export function amend1(s, p) {
  const rows = p.meta.dormant || (p.meta.dormant = []);
  if (rows.some((r) => Array.isArray(r) && r[0] === 'gas')) return [];
  const memo = new Map();
  const ok = (v) => { const ch = chunkOf(v); let k = memo.get(ch); if (k === undefined) { k = chunkClean(s, p, ch); memo.set(ch, k); } return k; };
  const add = gasRows(p.layers, s.seed, ok);
  for (const r of add) rows.push(r);
  return add;
}

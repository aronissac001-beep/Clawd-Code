// v0.9 FLU (liquid physics polish; FLUIDS2): the player text of the water read-outs, for the UX overlays, the inspect
// card and the alert bar to show (this file draws nothing and opens nothing). Pure formatters over world/fluids2.js and
// world/pumps.js data:
//   floodWarningText(s) -> null | { text, why, tile }   the worst flood, naming where the water comes in
//   floodLines(s)       -> [{ text, tile }]             every flood now (Hold-wide list)
//   pumpLine(s, b)      -> text                         "Powered: 30 steps of water an hour" / why it does not run
//   waterLine(s, i)     -> text | ''                    "Water 5/7, flowing east" for a tapped tile
//   drainLine(m)        -> text                         a Drain mark and what is left in it

import { t } from './strings.js';
import { levelName } from './levels.js';
import { floodWarning, activeFloods, waterAt } from '../game/world/fluids2.js';
import { pumpInfo } from '../game/world/pumps.js';
import { W, PLANE } from '../game/core/grid.js';
import { fluidRec, FLOW } from '../game/world/fluids.js';

/**
 * v0.9.9: deep water moving in or by the hold (a room, a zone, or within NEAR tiles of a building on its level), as a
 * voxel index, or -1. A river settling at the map's edge on a new hold is not a flood the player has to act on, so the
 * flood alert and hint only speak of water where the hold is.
 */
const NEAR = 3;
export function holdFloodVoxel(s, ember = false) {
  const r = fluidRec(s), fl = s && s.L && s.L.fluid;
  if (!r || !fl || !r.act.length) return -1;
  let byZ = null;
  const near = (i) => {
    if (s.rt && s.rt.room && s.rt.room[i]) return true;
    if (s.L.zone && s.L.zone[i]) return true;
    if (!byZ) { byZ = new Map(); for (const b of s.bld) if (b) { const z = b.z | 0; if (!byZ.has(z)) byZ.set(z, []); byZ.get(z).push(b); } }
    const z = (i / PLANE) | 0, p = i % PLANE, x = p % W, y = (p / W) | 0, list = byZ.get(z);
    if (list) for (const b of list) if (Math.abs(b.x - x) <= NEAR + 1 && Math.abs(b.y - y) <= NEAR + 1) return true;
    return false;
  };
  for (const i of r.act) {
    const v = fl[i];
    if (v & 16) continue;   // a source (the river itself)
    if (ember ? !(v & 8) || !(v & 7) : (v & 8) || (v & 7) < FLOW.alertDepth) continue;
    if (near(i)) return i;
  }
  return -1;
}

function fromText(from, lvl, x, y) {
  if (from === 'river') return t('flu2.warn.river', { lvl, x, y });
  if (from === 'spring') return t('flu2.warn.spring', { lvl, x, y });
  if (from === 'above') return t('flu2.warn.above', { lvl, x, y });
  if (from === 'pump') return t('flu2.warn.pump', { lvl, x, y });
  return t('flu2.warn.spread', { lvl, x, y });
}
export function floodWarningText(s) {
  const w = floodWarning(s);
  if (!w) return null;
  const [x, y, z] = w.tile;
  return { text: fromText(w.key.slice('flu2.warn.'.length), levelName(z), x, y), why: t('flu2.warn.why'), tile: w.tile };
}
export function floodLines(s) {
  return activeFloods(s).map((f) => ({ text: fromText(f.from, levelName(f.z), f.at[0], f.at[1]), tile: f.at }));
}
function stateText(st) {
  if (st === 'stopped') return t('flu2.pump.stopped');
  if (st === 'dry') return t('flu2.pump.dry');
  if (st === 'blocked') return t('flu2.pump.blocked');
  if (st === 'full') return t('flu2.pump.full');
  if (st === 'unbuilt') return t('flu2.pump.unbuilt');
  return '';
}
export function pumpLine(s, b) {
  const p = pumpInfo(s, b);
  if (!p.running) return stateText(p.state);
  return p.powered ? t('flu2.pump.powered', { n: p.perHour }) : t('flu2.pump.worker', { n: p.perHour });
}
const DIRS = () => [t('flu2.dir.n'), t('flu2.dir.e'), t('flu2.dir.s'), t('flu2.dir.w')];
export function waterLine(s, i) {
  const w = waterAt(s, i);
  if (w.kind === 'magma') return t('flu2.magma', { d: w.depth });
  if (w.kind !== 'water') return w.source ? t('flu2.water.source') : '';
  if (w.flowDir === 4) return t('flu2.water.falling', { d: w.depth });
  if (w.flowDir >= 0) return t('flu2.water.flowing', { d: w.depth, dir: DIRS()[w.flowDir] });
  return w.source ? t('flu2.water.spring', { d: w.depth }) : t('flu2.water.still', { d: w.depth });
}
export function drainLine(m) {
  const lvl = levelName(m.z);
  // v0.9.8: and who is carrying buckets (people bail now, so a mark with nobody free waits)
  const who = ' ' + t('w10.bail.who', { n: m.bailers | 0 });
  if (m.pumps.length) return t('flu2.drain.pumps', { lvl, n: m.water, p: m.pumps.length }) + who;
  return t('flu2.drain.left', { lvl, n: m.water }) + who;
}
/** The Drain tool's label and help (for the UX tool bar). */
export const drainTool = () => ({ label: t('flu2.drain.label'), help: t('flu2.drain.help') });
export const tileOf = (i) => [i % W, ((i % PLANE) / W) | 0, (i / PLANE) | 0];

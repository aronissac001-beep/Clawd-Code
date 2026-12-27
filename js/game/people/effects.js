// v0.11.2: what tools, heavy armour, folk, floors and helper buildings do for the people of the hold. Their rows
// always said so ("a miner who carries one digs faster"), but nothing read the numbers. The numbers stay on the rows
// (`mods`), who they help and how far they reach is js/data/effects.js, and each function here answers one question of the
// system that owns the work. No random draw unless a trait or a Great Anvil asks for one, so a hold without these
// things runs as before.
//   toolSystem(s)              once an hour: every tool in the stores is lent to one worker (saved on col.gear.tools)
//   workEffectPct(s, col, toil) percent of the usual work speed: tools, helper buildings, soil diggers, herd-hands
//   moveEffectPct(s, col)      percent of the usual walking speed: folk, armour, a road underfoot
//   restPct(s, bed)            percent of a bed's rest; tendTool(col) points of tending quality
//   stepUp(s, col, skill, q)   a finished piece's quality after a Craftmaster or a Great Anvil
//   harvestMore(s, col, i, k, n) what a harvest brings: a Green Thumb, a compost heap, a mushroom bed
//   againstPct(col, foe, ranged), parryPct(col)  the brave, weapons made for plate, and swords that turn a blow
import { TICKS_PER_HOUR } from '../core/time.js';
import { W, H, PLANE, TER, idx } from '../core/grid.js';
import { WORK_IDS, SKILL_IDS } from '../core/schema.js';
import { bldById } from '../core/state.js';
import { nextU32 } from '../core/rand.js';
import { structDef, sizeOf } from '../core/content.js';
import { keyId } from '../work/jobs.js';
import { cityMod, lawEffect, inGuild } from '../city/citymod.js';
import { all, def, registry, traitFlag, traitPct } from './defs.js';
import { STONES } from '../../data/worldgen.js';
import { TOOL_WORK, TOOL_AT, HELPERS, NEAR, TABLE_R, STEP_PCT } from '../../data/effects.js';

// (light imports only: work/ and world/ modules import this file, and the order those load in is the order they register)
const NO = Object.freeze([]);
const colTile = (c) => idx((c.x / 32) | 0, (c.y / 32) | 0, c.z | 0);
const level = (c, sk) => { const r = c.sk && c.sk[SKILL_IDS.indexOf(sk)]; return r ? r[0] | 0 : 0; };
/** The value of mod `key` on a content row (0 without it). */
export function modVal(d, key) { if (d && d.mods) for (const m of d.mods) if (m.key === key) return m.value; return 0; }

// ---- tools ---------------------------------------------------------------------------------------------------------
let TOOLS = null, TOOLS_OF = null;
/** The tool kinds and what each does: [{ k, key, rule, v }] (once per content registry). */
function toolKinds() {
  if (TOOLS && TOOLS_OF === registry()) return TOOLS;
  TOOLS = []; TOOLS_OF = registry();
  for (const d of all('item')) if (d.tags && d.tags.includes('tool')) for (const m of d.mods || NO) if (TOOL_WORK[m.key]) TOOLS.push({ k: d.id, key: m.key, rule: TOOL_WORK[m.key], v: m.value });
  return TOOLS;
}
/** The tools of the stores lent to this colonist now ([] none). In the gear record, which is saved whole. */
export const toolsOf = (col) => (col.gear && col.gear.tools) || NO;
const worksAt = (c, w) => (c.prio && c.prio[w] > 0 ? c.prio[w] : 0);
/** Lend every tool in the stores (not forbidden) to one worker: those who do that work first, then the most skilled. */
export function lendTools(s) {
  const st = s.rt.stock, got = new Map();
  for (const t of toolKinds()) {
    const n = st[t.k] | 0;
    if (n <= 0) continue;
    const w = WORK_IDS.indexOf(t.rule.work), sk = t.rule.skills[0] || 'medicine';
    const list = s.col.filter((c) => !c.hp.dead && worksAt(c, w));
    list.sort((a, b) => worksAt(a, w) - worksAt(b, w) || level(b, sk) - level(a, sk) || a.id - b.id);
    for (let i = 0; i < list.length && i < n; i++) { const g = got.get(list[i].id); if (g) g.push(t.k); else got.set(list[i].id, [t.k]); }
  }
  for (const c of s.col) {
    const g = got.get(c.id);
    if (g) { if (!c.gear) c.gear = { slots: {}, outfit: null }; c.gear.tools = g; } else if (c.gear && c.gear.tools) delete c.gear.tools;
  }
}
/** Tick system (slot 'needs'): once an hour. */
export function toolSystem(s) { if (s.tick % TICKS_PER_HOUR === TOOL_AT) lendTools(s); }
const fits = (rule, toil, type) => rule.skills.includes(toil.sk) && (!rule.job || rule.job === type) && (!rule.not || rule.not !== type);

// ---- soil ----------------------------------------------------------------------------------------------------------
const SOILS = new Set(['loam', 'clay', 'sand'].map((k) => STONES.indexOf(k)));
/** Is the voxel this toil digs soil, not rock? */
function onSoil(s, toil) {
  if (toil.key === undefined || toil.key < 0) return false;
  const i = keyId(toil.key);
  return s.L.terrain[i] === TER.ROCK && SOILS.has(s.L.mat[i]) && !s.L.ore[i];
}

// ---- helper buildings ------------------------------------------------------------------------------------------------
const AIDS = new Set([...Object.keys(HELPERS), ...Object.keys(NEAR)]);
export const isAid = (b) => !!b && b.st === 'done' && AIDS.has(b.def);
/** Tiles from building b's edge to voxel i (Infinity on another level). */
function edgeDist(b, i) {
  if ((b.z | 0) !== ((i / PLANE) | 0)) return Infinity;
  const p = i % PLANE, x = p % W, y = (p / W) | 0, [w, h] = sizeOf(structDef(b.def), b.rot | 0);
  return Math.max(b.x - x, x - (b.x + w - 1), b.y - y, y - (b.y + h - 1), 0);
}
/** The finished `defId` within its reach of voxel i, or null. */
export function aidNear(s, defId, i, r = NEAR[defId]) {
  for (const id of s.rt.idx.aids || NO) { const b = s.bld[id]; if (b && b.def === defId && edgeDist(b, i) <= r) return b; }
  return null;
}

// ---- work speed ------------------------------------------------------------------------------------------------------
/** Percent of the usual work speed for a toil. */
export function workEffectPct(s, col, toil) {
  if (!toil || !toil.sk) return 100;
  const type = col.job ? col.job.type : '';
  let p = 100;
  const soil = toil.sk === 'mining' && onSoil(s, toil);
  const mine = toolsOf(col);
  if (mine.length) for (const t of toolKinds()) if (mine.includes(t.k) && fits(t.rule, toil, type) && (!t.rule.soil || soil)) p += t.v;
  const aids = s.rt.idx.aids;
  if (aids && aids.length) {
    const at = colTile(col), used = [];
    for (const id of aids) {
      const b = s.bld[id], h = b && HELPERS[b.def];
      if (!h || used.includes(b.def) || !fits(h, toil, type) || edgeDist(b, at) > h.r) continue;
      used.push(b.def); p += modVal(structDef(b.def), h.key);
    }
  }
  if (soil) p = Math.floor((p * traitPct(col, 'work.dig.soil')) / 100);
  if (toil.sk === 'animals') p = Math.floor((p * traitPct(col, 'tend.speed')) / 100);
  return p;
}

// ---- walking ---------------------------------------------------------------------------------------------------------
const SLOTS = Object.freeze(['head', 'body', 'outer', 'hands', 'feet']);
/** Percent of the usual walking speed. */
export function moveEffectPct(s, col) {
  let p = traitPct(col, 'move.speed');
  const sl = col.gear && col.gear.slots;
  if (sl) for (const k of SLOTS) { const it = sl[k]; if (it) p += modVal(def('item', typeof it === 'object' ? it.k : it), 'move.speed'); }
  const o = s.rt.occ[colTile(col)], b = o >= 0 ? bldById(s, o) : null;
  if (b && b.def === 'road' && b.st === 'done') p += modVal(structDef('road'), 'move.speed');
  return p;
}

// ---- beds, the sickroom, the finished piece ----------------------------------------------------------------------------
/** Percent of the usual rest a bed gives: its own, and an end table beside it. */
export function restPct(s, bed) {
  if (!bed) return 100;
  const d = structDef(bed.def), [w, h] = sizeOf(d, bed.rot | 0), base = (bed.z | 0) * PLANE;
  let p = 100 + modVal(d, 'need.rest.restore');
  for (let y = Math.max(0, bed.y - TABLE_R); y < Math.min(H, bed.y + h + TABLE_R); y++) for (let x = Math.max(0, bed.x - TABLE_R); x < Math.min(W, bed.x + w + TABLE_R); x++) {
    const o = s.rt.occ[base + y * W + x], b = o >= 0 ? s.bld[o] : null;
    if (b && b.st === 'done' && b.def === 'endtable') return p + modVal(structDef('endtable'), 'need.rest.restore');
  }
  return p;
}
/** Tending quality from a kit lent to this doctor. */
export function tendTool(col) {
  let v = 0;
  const mine = toolsOf(col);
  if (mine.length) for (const t of toolKinds()) if (t.key === 'tend.quality' && mine.includes(t.k)) v += t.v;
  return v;
}
/** A finished piece's quality (0-5): a Craftmaster's work, or a smith's by a Great Anvil, is sometimes a step better (never past Masterwork). */
export function stepUp(s, col, skill, q) {
  if (q >= 4) return q;
  { const a = lawEffect(s, 'qualityAdd'); if (a && col && inGuild(s, col.id)) q = Math.max(0, Math.min(4, q + a)); }   // Guild marks: what a guild's member makes
  if (skill === 'smithing') { const p = cityMod(s, 'artifactPct'); if (p > 0 && nextU32(s, 'main') % 100 < p) q++; }   // an Anvilseat
  if (q < 4 && traitFlag(col, 'quality.step') && nextU32(s, 'main') % 100 < STEP_PCT.craftmaster) q++;
  if (q < 4 && skill === 'smithing' && aidNear(s, 'greatanvil', colTile(col)) && nextU32(s, 'main') % 100 < STEP_PCT.greatanvil) q++;
  return q;
}
/** A harvest of n units of item `k` from tile i: a Green Thumb, a compost heap by the field, a mushroom bed by the glowcaps. */
export function harvestMore(s, col, i, k, n) {
  let pct = traitPct(col, 'yield.grow') - 100;
  if (s.L.zone[i] && aidNear(s, 'compost', i)) pct += modVal(structDef('compost'), 'yield.crop');
  if (k === 'glowcap' && aidNear(s, 'mushbed', i)) pct += modVal(structDef('mushbed'), 'yield.glowcap');
  if (pct <= 0) return n;
  const more = n * pct;
  return n + Math.floor(more / 100) + (more % 100 && nextU32(s, 'main') % 100 < more % 100 ? 1 : 0);
}

// ---- the fight ---------------------------------------------------------------------------------------------------------
const weaponRow = (col) => { const w = col.gear && col.gear.slots ? col.gear.slots.weapon : null; const d = w ? def('item', typeof w === 'object' ? w.k : w) : null; return d ? d.weapon : null; };
/** Percent of a blow's harm: the brave strike harder in melee, and a weapon made for plate bites an armoured foe. */
export function againstPct(col, foe, ranged) {
  let p = ranged ? 100 : traitPct(col, 'dmg.melee');
  if (foe.st && foe.st.aff && foe.st.aff.includes('armoured')) p = Math.floor((p * (100 + modVal(weaponRow(col), 'dmg.armour'))) / 100);
  return p;
}
/** Chance in a hundred that the weapon in hand turns a melee blow (0 without one that parries). */
export const parryPct = (col) => modVal(weaponRow(col), 'dmg.parry');

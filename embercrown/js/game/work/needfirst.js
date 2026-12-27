// What people need comes first when a material is short (v0.10.3 SAFE).
//
// A hold's timber went into 55 end tables while twelve planned beds were never built, so fewer settlers came: a bed takes 35 wood
// at once, an end table 20, and whichever bill the carpenter could start first ate each log as it came in.
//
//   Needs: beds, doors, storage and work benches still to be built, and the furniture items the benches make for those plans (the
//   bills a blueprint adds). Extras: statues, hangings and other art, trade goods, chairs, end tables and the like. Everything
//   else (walls, floors, tables, tools, food, fuel) is neither, and goes on as always.
//   While the needs together still want more of a material than the hold would have left, nobody starts an extra that takes it:
//   not at a bench (billHeld, asked by bills.js) and not as a delivery to a plan (pieceHeld, asked by construct.js); and builders
//   bring materials to the needs first (rankOf, asked by givers/build.js). With enough for the needs, every order is as before.
//   At the benches the same: one with a need to make for a plan, and the material in store, comes before a nearer one (needWaits).
//   The player's word stands: a bill moved above the bills for the needs at its bench, and a piece someone was sent to
//   ('Prioritise'), are never held.
//
// Deterministic: sums over s.bld and the item indexes; nothing saved, and what is kept lives for one think tick.

import { def, structDef, hasFlag } from '../core/content.js';
import { categoryOf, matFits } from './items.js';
import { needFilter, openNeeds, remaining } from './construct.js';
import { BILL_HOOKS, recipeOf, billSkillOk, billWanted } from './bills.js';
import { WORK_IDS } from '../core/schema.js';

const EXTRA_ITEMS = new Set(['chair', 'stool', 'bench', 'endtable', 'wardrobe', 'displaycase', 'gamingtable', 'fountain', 'rug', 'carpetkit']);
const EXTRA_CATS = new Set(['art', 'goods']);
/** Beds, doors, storage, work benches: what people need of a structure def. */
export const isNeed = (d) => !!d && (hasFlag(d, 'bed') || hasFlag(d, 'door') || hasFlag(d, 'storage') || !!d.store || !!d.workbench || d.id === 'cradle');
/** Decoration and comfort. */
export const isExtra = (d) => !!d && !isNeed(d) && (d.kind === 'furniture' ? EXTRA_ITEMS.has(d.item || d.id) || EXTRA_CATS.has(catOf(d.item || d.id)) : d.kind === 'construct' && d.cat === 'civic' && (d.beauty | 0) > 0);
const catOf = (k) => (def('item', k) ? categoryOf(k) : null);
const isExtraItem = (k) => EXTRA_ITEMS.has(k) || EXTRA_CATS.has(catOf(k));
const needItem = (k) => { const d = structDef(k); return !!d && d.kind === 'furniture' && isNeed(d); };

const keyOf = (f) => (f.k ? `k:${f.k}` : `c:${f.cat}`) + (f.m ? `/${f.m}` : '');
/** Free units of a filter in the hold. */
function stockOf(s, f) {
  const a = s.rt.idx && s.rt.idx.items ? s.rt.idx.items[f.k || '@' + f.cat] : null;
  let n = 0;
  if (a) for (const id of a) { const it = s.items[id]; if (it && !it.f && matFits(it, f.m)) n += it.n | 0; }
  return n;
}
function workable(s, b, bl) {
  const wb = (structDef(b.def) || {}).workbench, w = WORK_IDS.indexOf((wb && wb.workType) || 'craft');
  return s.col.some((c) => c && !c.hp.dead && c.prio && (w < 0 || c.prio[w] > 0) && billSkillOk(c, bl));
}
let live = false, memo = null;
/** thinkTick opens and closes the memo: nothing asked between ticks (the UI, a command) can leave an answer behind for the sim. */
export function wantsMemo(on) { live = on; memo = null; }
/** What the needs still want: [{ f filter, want units, have units }], one per material. */
export function wants(s) {
  if (live && memo) return memo;
  const m = new Map(), add = (f, n) => { const k = keyOf(f), e = m.get(k); if (e) e.want += n; else m.set(k, { f, want: n, have: 0 }); };
  for (const b of s.bld) {
    if (!b) continue;
    if (b.st !== 'done') {
      const d = structDef(b.def);
      if (!isNeed(d) || d.kind === 'furniture') continue;   // furniture wants its item: the bench's bill below asks for the material
      for (const key of openNeeds(b)) add(needFilter(key, b), remaining(b, key));
    } else if (b.bills) {
      for (const bl of b.bills) {
        if (!bl.bp || bl.paused || !(bl.n > 0)) continue;
        const r = recipeOf(bl);
        if (!r || !r.out[0] || !needItem(r.out[0].k) || !workable(s, b, bl)) continue;
        for (const x of r.in || []) if (x.cat !== 'fuel') add(x.k ? { k: x.k, m: x.mat || undefined } : { cat: x.cat }, x.n * bl.n);
      }
    }
  }
  const out = [...m.values()];
  for (const e of out) e.have = stockOf(s, e.f);
  if (live) memo = out;
  return out;
}
const meets = (f, g) => (f.k && g.k ? f.k === g.k : (f.k ? catOf(f.k) : f.cat) === (g.k ? catOf(g.k) : g.cat)) && (!f.m || !g.m || f.m === g.m);
/** Would taking n of filter f leave the needs short? The want it would leave short, or null. */
const shortBy = (s, f, n) => wants(s).find((e) => meets(e.f, f) && e.have - n < e.want) || null;
/** Is any material the needs want short right now? */
export const anyShort = (s) => wants(s).some((e) => e.have < e.want);
/** Build order while something is short: needs 0, the rest 1, extras 2. */
export const rankOf = (b) => { const d = structDef(b.def); return isNeed(d) ? 0 : isExtra(d) ? 2 : 1; };
/** Does the plan b (an extra) wait so the needs get the material? Null, or { f } the material. */
export function pieceHeld(s, b) {
  if (!b || b.st === 'done' || !isExtra(structDef(b.def))) return null;
  for (const key of openNeeds(b)) { const f = needFilter(key, b), e = shortBy(s, f, 1); if (e) return { f }; }
  return null;
}
/** Does bill bi of bench b wait so the needs get the material? Null, or { f } the material. */
export function billHeld(s, b, bi) {
  const bl = b.bills[bi], r = bl && !bl.bp ? recipeOf(bl) : null;
  if (!r || !r.out || !r.out[0] || !isExtraItem(r.out[0].k)) return null;
  // moved above this bench's bills for the needs: the player wants it first
  const first = b.bills.findIndex((x) => x.bp && needItem(((recipeOf(x) || { out: [] }).out[0] || {}).k));
  if (first > bi) return null;
  for (const x of r.in || []) {
    if (x.cat === 'fuel') continue;
    const f = x.k ? { k: x.k, m: x.mat || undefined } : { cat: x.cat };
    if (shortBy(s, f, x.n)) return { f };
  }
  return null;
}
/**
 * Does bench b wait to make a piece people need for a plan (a bed, a door, a store), with the material lying ready, and is that
 * the first thing colonist col would do there? Then it comes before nearer benches (givers/craft.js): the nearest bench nearly
 * always has some "keep so many" bill, so six planned beds waited twelve days at a carpenter's a little further off.
 */
export function needWaits(s, col, b) {
  for (const bl of b.bills || []) {
    if (!billWanted(s, bl) || !billSkillOk(col, bl)) continue;
    if (!bl.bp) return false;
    const r = recipeOf(bl);
    if (!r || !r.out || !r.out[0] || !needItem(r.out[0].k)) return false;
    return (r.in || []).every((x) => x.cat === 'fuel' || stockOf(s, x.k ? { k: x.k, m: x.mat || undefined } : { cat: x.cat }) >= x.n);
  }
  return false;
}
export function installNeedFirst() { BILL_HOOKS.held = billHeld; }

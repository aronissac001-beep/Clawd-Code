// v0.9.7 ITM (remove useless items; docs/ITEMS-AUDIT.md). An old hold's retired item kinds and recipes move to what
// replaces them, once, on load: sub-record migration 'items.retire' (flags.js RETIRE_ITEMS; the loader runs it after the
// state chain, core/state.js runSubMigrations). Idempotent: a hold with nothing retired is untouched (returns false).
//
//   retireItems(s)        the migration: every retired stack (js/data/items.js RETIRED_ITEMS) on the map becomes its merge
//                         target, one for one, or its value in coins (n x value / 10, at least 1), on its own tile (put()
//                         merges and spills as any drop; forbidden stays forbidden); a retired bundle a colonist or animal
//                         carries is converted in place; a bill for a retired recipe (js/data/recipes.js RETIRED_RECIPES)
//                         becomes the merged recipe's bill (same mode, count and limits) when the bench makes it and has no
//                         such bill yet, else it goes; stockpile filters drop retired kinds (a named merge target is kept
//                         named); a visiting caravan's retired lines become their target or leave its stock
//   convertOf(k, n, d)    what n units of kind k become: { k, n } or null (k not retired)
//   retiredEntries(ents)  the content manifest (js/data/index.js ENTRIES) with every retired row taken out, for tests that
//                         try the trimmed registry while the flag is off (buildRegistry(retiredEntries(ENTRIES)))
// Item values come from the full rows (items.js DATA keeps them while the flag is off; RETIRED_VALUES below otherwise).

import { RETIRED_ITEMS, DATA as ITEM_DATA } from '../../data/items.js';
import { RETIRED_RECIPES } from '../../data/recipes.js';
import { registerSubMigration } from './state.js';
import { BUS } from './bus.js';
import { def } from './content.js';
import { spawn, destroy } from '../work/items.js';

// Unit values (tenths of a coin) of the retired kinds, frozen here so the coin conversion never needs the retired rows.
export const RETIRED_VALUES = Object.freeze({
  almanac: 700, herbal: 900, songbook: 760, bestiary: 1000, treatise: 1200, primer: 260, atlas: 1400, chart: 240, ledger: 160,
  waxtablet: 50, taper: 12, scentcandle: 20, mourncandle: 50, herbsoap: 16, urn: 120,
  cruciblepot: 340, bonebeads: 25, bonecomb: 45, dice: 20, whistle: 15, inlaybox: 520, pearlbox: 640, grovecharm: 70,
  glassbeads: 40, marbles: 30, cutglassbowl: 460, glowlantern: 380, glasslantern: 45, handlamp: 90, firejar: 110,
  gravenbar: 260, seedbundle: 60, saddlecloth: 150, paintedware: 90, rushlight: 3, keystone: 10,
});
const isRetired = (k) => typeof k === 'string' && Object.hasOwn(RETIRED_ITEMS, k);
const isRetiredRecipe = (id) => typeof id === 'string' && Object.hasOwn(RETIRED_RECIPES, id);

/** What n units of retired kind k become: { k, n, m? } (coins: the value, at least 1), or null when k is not retired. */
export function convertOf(k, n) {
  if (!isRetired(k)) return null;
  const to = RETIRED_ITEMS[k], cnt = Math.max(0, n | 0);
  if (to === 'coins') return { k: 'coins', n: Math.max(1, Math.floor((cnt * (RETIRED_VALUES[k] | 0)) / 10)), m: null, q: 0 };
  return { k: to, n: Math.max(1, cnt) };
}
/** The material a converted stack keeps: its own when the target carries materials, else none. */
function matFor(to, m) {
  const d = def('item', to);
  return d && d.mat ? m || null : null;
}
/** Convert a bundle ({ k, m, q, n, ... }: a colonist's or an animal's carry) in place. True when it changed. */
function convertBundle(b) {
  if (!b || typeof b !== 'object' || !isRetired(b.k)) return false;
  const c = convertOf(b.k, b.n);
  b.k = c.k; b.n = c.n;
  b.m = c.k === 'coins' ? null : matFor(c.k, b.m);
  if (c.k === 'coins') { b.q = 0; b.name = null; b.maker = null; }
  return true;
}
function convertJob(j) {
  if (!j || typeof j !== 'object') return false;
  let ch = convertBundle(j.carry);
  if (Array.isArray(j.held)) for (const b of j.held) ch = convertBundle(b) || ch;
  return ch;
}
/** A kind list (filter k / xk) without retired kinds; a merge target (not coins) is named instead. */
function cleanKinds(list, keepTargets) {
  if (!Array.isArray(list) || !list.some(isRetired)) return null;
  const out = new Set();
  for (const k of list) {
    if (!isRetired(k)) out.add(k);
    else if (keepTargets && RETIRED_ITEMS[k] !== 'coins') out.add(RETIRED_ITEMS[k]);
  }
  return [...out].sort();
}

/** The migration (see the file head). Returns true when it changed s. */
export function retireItems(s) {
  let changed = false;
  // 1. stacks on the map, in id order: destroy then spawn on the same tile (the item API keeps every cache exact)
  if (Array.isArray(s.items)) {
    const ids = [];
    for (const it of s.items) if (it && isRetired(it.k)) ids.push(it.id);
    for (const id of ids) {
      const it = s.items[id];
      const c = convertOf(it.k, it.n), coins = c.k === 'coins';
      const m = coins ? null : matFor(c.k, it.m), q = coins ? 0 : it.q | 0;
      const { x, y } = it, z = it.z | 0, f = !!it.f;
      const opts = { z, f, hp: it.hp, age: coins ? 0 : it.age | 0, name: coins ? null : it.name ?? null, maker: coins ? null : it.maker ?? null };
      destroy(s, id);
      if (def('item', c.k)) spawn(s, c.k, m, q, c.n, x, y, opts);
      changed = true;
    }
  }
  // 2. carried bundles (colonists and animals: job.carry, job.held)
  for (const key of ['col', 'anim']) if (Array.isArray(s[key])) for (const e of s[key]) if (e && convertJob(e.job)) changed = true;
  // 3. bills
  if (Array.isArray(s.bld)) {
    for (const b of s.bld) {
      if (!b || !Array.isArray(b.bills) || !b.bills.some((bl) => bl && isRetiredRecipe(bl.recipe))) continue;
      const out = [];
      for (const bl of b.bills) {
        if (!bl || !isRetiredRecipe(bl.recipe)) { out.push(bl); continue; }
        const to = RETIRED_RECIPES[bl.recipe], r = to && def('recipe', to);
        const fits = r && (r.bench || []).includes(b.def) && !b.bills.some((x) => x && x.recipe === to) && !out.some((x) => x && x.recipe === to);
        if (fits) { const nb = { ...bl, recipe: to, ingredients: null }; delete nb.batch; out.push(nb); }
      }
      b.bills = out;
      for (const fn of BUS.billsChanged) fn(s, b);
      changed = true;
    }
  }
  // 4. stockpile filters (zones, and storage buildings that carry one)
  for (const key of ['zones', 'bld']) {
    if (!Array.isArray(s[key])) continue;
    for (const z of s[key]) {
      const f = z && z.filter;
      if (!f || typeof f !== 'object') continue;
      const k = cleanKinds(f.k, true), xk = cleanKinds(f.xk, false);
      if (!k && !xk) continue;
      if (k) f.k = k;
      if (xk) f.xk = xk;
      if (key === 'zones') for (const fn of BUS.zoneCfg) fn(s, z);
      changed = true;
    }
  }
  // 5. a visiting caravan's stock lines
  const visits = s.colony && s.colony.trade && Array.isArray(s.colony.trade.visits) ? s.colony.trade.visits : [];
  for (const v of visits) {
    if (!v || !Array.isArray(v.stock) || !v.stock.some((e) => e && isRetired(e.k))) continue;
    const out = [];
    for (const e of v.stock) {
      if (!e || !isRetired(e.k)) { out.push(e); continue; }
      const to = RETIRED_ITEMS[e.k];
      if (to === 'coins') continue;
      const same = out.find((x) => x && x.k === to && x.q === e.q && x.m === null);
      if (same) same.n += e.n; else out.push({ ...e, k: to, m: null });
    }
    v.stock = out;
    changed = true;
  }
  return changed;
}

/** The content manifest with every retired item and recipe row taken out (magma twins included: gems.js mg_ rows). */
export function retiredEntries(entries) {
  const madeOnly = (r) => Array.isArray(r.out) && r.out.length > 0 && r.out.every((o) => isRetired(o.k));
  return entries.map((e) => {
    const d = e.mod && e.mod.DATA;
    if (!d || (!d.item && !d.recipe)) return e;
    const D = { ...d };
    if (D.item) D.item = D.item.filter((x) => !isRetired(x.id));
    if (D.recipe) D.recipe = D.recipe.filter((r) => !isRetiredRecipe(r.id) && !madeOnly(r));
    return { ...e, mod: { ...e.mod, DATA: D } };
  });
}
/** True when items.js still carries the retired rows (RETIRE_ITEMS off): tests compare values against them. */
export const retiredRowsPresent = () => ITEM_DATA.item.some((d) => isRetired(d.id));

registerSubMigration('items.retire', retireItems, { flag: 'RETIRE_ITEMS', order: 80 });

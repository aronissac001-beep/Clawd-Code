// v0.9.8 ORE: ores you can find and recognise (owner: "I was struggling to find ores as well as identifying them").
// UI only: every function here reads the colony (or its worker mirror) and writes nothing; actions go through ctx.
// Nothing hidden is told: a deposit counts once its rock is known (L.known: the exposed-rock bitset that the map
// draws ore on), and "where to look" reads the generator's own rules (js/data/worldgen.js), never the hidden tiles.
//   oreTitle(name) / oreUse(name)       'Iron ore' / 'Iron ore: smelt at a bloomery into iron ingots for ...'
//   oreAtTile(s, i)                     the known deposit name of voxel i, or null
//   knownDeposits(s)                    [{ ore, name, n, levels: [[z, n, [tiles]]], near }] (cached per game minute)
//   oreLevels(s)                        levels with known ore (the level control's ticks while the Ores overlay is on)
//   whereText(s, name) / wherePlan(s, name)   where that ore usually lies here and the level to prospect first
//   oresWanted(s, f)                    the ore names a need f (an ingot, an ore, coal, clay) comes from
//   oreNeedNow(s, rows)                 the first ore the hold waits on that it does not know or has not marked
//   fillOres(s, z, out, st)             the Ores overlay's classes (ore id 1..14, 15 plain rock)
//   oreLabels(s, getZ)                  the map labels' draw hook (zoomed in: one name per deposit on the view level)
//   oreKeyGrid(names, size)             the key: each ore's own rock art and its name (key card, Guide page, Minerals)
//   openMinerals(ctx) / openOreKey(ctx) / mountOreKey(root, ctx, hooks)
// t-keys: ore.name.* ore.use.* ore.look.* ore.band.* ore.min.* ore.key.* ore.where.* ore.need.*

import { h, onTap, icon, clear } from './kit.js';
import { t } from './strings.js';
import { W, H, D, PLANE, zS, TILE, TER, DESIG, getBit } from '../game/core/grid.js';
import { DEPOSITS, DATA as GEN_DATA, GEN3 } from '../data/worldgen.js';
import { paintGround } from '../engine/art/index.js';
import { ORE_KEY } from '../engine/art/palette.js';
import { levelText as relText } from '../game/tools/levels.js';
/** '-6', or 'Surface' for the valley floor. */
const levelText = (z) => (z === zS ? t('levels.surface') : relText(z));
import { secHead, empty, guideLink } from './widgets.js';

// ---- names and uses ---------------------------------------------------------------------------------------------
export const ORE_ORDER = Object.freeze(DEPOSITS.slice(1));
/** The kinds with their own rock art (palette.js ORE_KEY, ground.js oreCanvas), in L.ore order. */
export const ORE_ART_NAMES = Object.freeze(ORE_ORDER.filter((n) => !!ORE_KEY[n]));
const GEMS = new Set(['amber', 'garnet', 'sapphire', 'emerald', 'ruby', 'heartstone']);
export const isGem = (name) => GEMS.has(name);
/** 'Iron ore', 'Coal', 'Sapphire'. */
export const oreTitle = (name) => t('ore.name.' + name);
/** One plain sentence: what it is for and where it goes. */
export const oreUse = (name) => (GEMS.has(name) ? t('ore.use.gem', { name: oreTitle(name) }) : t('ore.use.' + name));
/** The look in words (the key card): 'rust-red bands'. */
export const oreLook = (name) => t('ore.look.' + name);
/** The body colour (the Ores overlay tint, the legend swatch). */
export const oreColour = (name) => (ORE_KEY[name] ? ORE_KEY[name].b : '#888');
const idOf = (name) => DEPOSITS.indexOf(name);

/** The known deposit of voxel i (rock whose ore the hold has seen), or null. */
export function oreAtTile(s, i) {
  const L = s && s.L;
  if (!L || !L.ore || !(i >= 0) || i >= L.ore.length) return null;
  const o = L.ore[i];
  if (!o || L.terrain[i] !== TER.ROCK || (L.known && getBit(L.known, i) !== 1)) return null;
  return DEPOSITS[o] || null;
}

// ---- the known deposits (one scan, cached by the game minute) ------------------------------------------------------
const CACHE = new WeakMap();
const tileXYZ = (i) => [i % W, ((i % PLANE) / W) | 0, (i / PLANE) | 0];
/** Every known ore and gem voxel, grouped: Map ore id -> Map z -> [voxel]. */
function scan(s) {
  const L = s.L, key = Math.floor((s.tick | 0) / 10);
  let c = CACHE.get(L);
  if (c && c.key === key) return c.by;
  const by = new Map(), ore = L.ore, ter = L.terrain, kn = L.known;
  if (ore) {
    for (let i = 0, n = ore.length; i < n; i++) {
      const o = ore[i];
      if (!o || ter[i] !== TER.ROCK || (kn && getBit(kn, i) !== 1)) continue;
      let m = by.get(o);
      if (!m) by.set(o, (m = new Map()));
      const z = (i / PLANE) | 0;
      let a = m.get(z);
      if (!a) m.set(z, (a = []));
      a.push(i);
    }
  }
  CACHE.set(L, { key, by });
  return by;
}
/** Tests: forget the cache (a test writes L.known by hand). */
export function forgetOres(s) { if (s && s.L) CACHE.delete(s.L); }
/** Where the hold's people are (the mean tile of the living), for "distance". */
function holdCentre(s) {
  let x = 0, y = 0, z = 0, n = 0;
  for (const c of s.col || []) { if (!c || (c.hp && c.hp.dead)) continue; x += c.x / TILE; y += c.y / TILE; z += c.z | 0; n++; }
  return n ? [x / n, y / n, Math.round(z / n)] : [W / 2, H / 2, zS];
}
/** [{ ore, name, gem, n, levels: [{ z, n, tiles, d }], d (nearest, in tiles), marked }], commonest first. */
export function knownDeposits(s) {
  const by = scan(s), [cx, cy, cz] = holdCentre(s), out = [];
  const desig = s.L.desig;
  for (const [o, m] of by) {
    const name = DEPOSITS[o];
    if (!name) continue;
    const levels = [];
    let n = 0, marked = 0, dmin = Infinity;
    for (const [z, tiles] of m) {
      let d = Infinity;
      for (const i of tiles) {
        const [x, y] = tileXYZ(i);
        const dd = Math.round(Math.hypot(x - cx, y - cy) + Math.abs(z - cz) * 4);
        if (dd < d) d = dd;
        if (desig && desig[i] & DESIG.MINE) marked++;
      }
      levels.push({ z, n: tiles.length, tiles, d });
      n += tiles.length;
      if (d < dmin) dmin = d;
    }
    levels.sort((a, b) => b.z - a.z);
    out.push({ ore: o, name, gem: GEMS.has(name), n, levels, d: dmin, marked });
  }
  out.sort((a, b) => (a.gem - b.gem) || ORE_ORDER.indexOf(a.name) - ORE_ORDER.indexOf(b.name));
  return out;
}
/** Levels with known ore or gems (highest first). */
export function oreLevels(s) {
  const zs = new Set();
  for (const m of scan(s).values()) for (const z of m.keys()) zs.add(z);
  return [...zs].sort((a, b) => b - a);
}
/** The known deposit of ore name, or null. */
export const knownOf = (s, name) => knownDeposits(s).find((d) => d.name === name) || null;

// ---- where to look (the generator's rules, never the hidden tiles) ------------------------------------------------
const BAND_OF_DEPTH = (d) => { for (const [hi, b] of GEN3.bandDepth) if (d <= hi) return b; return 'underdeep'; };
/** { lo, hi (relative levels), bands: [band ids], hills } for an ore name, from js/data/worldgen.js. */
export function oreRule(name) {
  const dep = GEN_DATA.deposit.find((d) => d.id === name);
  if (dep) {
    const bands = [];
    for (let k = dep.depth[0]; k <= dep.depth[1]; k++) { const b = BAND_OF_DEPTH(k); if (!bands.includes(b)) bands.push(b); }
    let lo = 0, hi = -99;
    for (const b of bands) { const r = GEN3.stone[b] && GEN3.stone[b].rel; if (!r) continue; lo = Math.min(lo, r[0]); hi = Math.max(hi, r[1]); }
    return { lo, hi, bands, hills: true };
  }
  const v = GEN3.veins.find((x) => x.id === name);
  if (!v) return null;
  const bands = Object.keys(GEN3.stone).filter((b) => { const r = GEN3.stone[b].rel; return r[1] >= v.rel[0] && r[0] <= v.rel[1]; });
  return { lo: v.rel[0], hi: v.rel[1], bands, hills: !!v.massif };
}
/** The levels (z) of an ore's band on this map, shallowest first. */
function ruleLevels(r) {
  const out = [];
  for (let rel = r.hi; rel >= r.lo; rel--) { const z = zS + rel; if (z >= 0 && z < D) out.push(z); }
  return out;
}
/** True when level z has open ground the hold has reached (an explored, standable voxel). */
function reached(s, z) {
  const L = s.L, f = L.fog, ter = L.terrain, base = z * PLANE;
  for (let p = 0; p < PLANE; p += 3) {
    const i = base + p, v = ter[i];
    if (v === TER.ROCK || v === TER.AIR) continue;
    if (!f || getBit(f, i) === 1) return true;
  }
  return false;
}
/** The plan for ore name: { name, known (deposit or null), z (level to look at), reached, rule, text }. */
export function wherePlan(s, name) {
  const r = oreRule(name), dep = knownOf(s, name);
  if (dep) {
    const lv = dep.levels.slice().sort((a, b) => a.d - b.d)[0];
    return { name, known: dep, z: lv.z, reached: true, rule: r, text: t('ore.where.known', { name: oreTitle(name), n: dep.n, lv: levelText(lv.z) }) };
  }
  if (!r) return null;
  const zs = ruleLevels(r);
  const hit = zs.find((z) => reached(s, z));
  const z = hit !== undefined ? hit : zs.length ? zs[0] : zS;
  const bands = r.bands.filter((b) => t('ore.band.' + b)).map((b) => t('ore.band.' + b));
  const text = t('ore.where.rule', { name: oreTitle(name), bands: bands.join(t('ore.where.and')), hills: r.hills ? t('ore.where.hills') : '', lo: levelText(zS + r.hi), hi: levelText(zS + r.lo) })
    + ' ' + (hit !== undefined ? t('ore.where.reach', { lv: levelText(z) }) : t('ore.where.dig', { lv: levelText(z) }));
  return { name, known: null, z, reached: hit !== undefined, rule: r, text };
}
/** One line: where ore name lies (known: how many tiles on which level; else its rock bands and the level to prospect). */
export const whereText = (s, name) => { const p = wherePlan(s, name); return p ? p.text : ''; };

// ---- what the hold needs ---------------------------------------------------------------------------------------------
const METAL_ORES = Object.freeze({ iron: ['iron'], copper: ['copper'], tin: ['tin'], silver: ['silver'], gold: ['gold'], bronze: ['copper', 'tin'], steel: ['iron', 'coal'] });
/** The ore names a need f ({ k, m } or { cat }) comes from: an ingot's ores, an ore, coal or clay; [] otherwise. */
export function oresWanted(f) {
  if (!f) return [];
  if (f.k === 'ore' && f.m) return DEPOSITS.includes(f.m) ? [f.m] : [];
  if (f.k === 'ingot' && f.m && METAL_ORES[f.m]) return METAL_ORES[f.m];
  if (f.k === 'coal') return ['coal'];
  if (f.k === 'clay') return ['clay'];
  return [];
}
/** Units of ore name in the hold (the raw goods: ore of that metal, coal, clay). */
function oreStock(s, name) {
  let n = 0;
  for (const it of s.items || []) {
    if (!it || it.f) continue;
    if (name === 'coal' ? it.k === 'coal' : name === 'clay' ? it.k === 'clay' : it.k === 'ore' && it.m === name) n += it.n | 0;
  }
  return n;
}
/** The ore a need f waits on that the hold has none of and has not marked to mine: { name, plan } or null. */
export function oreNeedOf(s, f) {
  for (const name of oresWanted(f)) {
    if (oreStock(s, name) > 0) continue;
    const plan = wherePlan(s, name);
    if (!plan) continue;
    if (plan.known && plan.known.marked > 0) continue;   // already marked: the miners will get to it
    return { name, plan };
  }
  return null;
}
/** The first ore that the rows of why.js holdWaits (each with its need f) wait on: { name, plan, row } or null. */
export function oreNeedNow(s, rows) {
  for (const r of rows || []) { const n = r && r.f ? oreNeedOf(s, r.f) : null; if (n) return { ...n, row: r }; }
  return null;
}
/** The why line's tail for a need f: where its ore lies ('' when its ore is in stock or marked, or f is no ore). */
export function oreWhyTail(s, f) {
  try { const n = oreNeedOf(s, f); return n ? n.plan.text : ''; } catch (_) { return ''; }
}

// ---- the Ores overlay ---------------------------------------------------------------------------------------------
export const ORE_PLAIN = 15;
/** One class per tile of level z: the ore id of known ore and gem rock, ORE_PLAIN for other rock. st.n counts each class. */
export function fillOres(s, z, out, st) {
  const L = s.L, base = z * PLANE, ter = L.terrain, ore = L.ore, kn = L.known, n = st.n;
  for (let p = 0; p < PLANE; p++) {
    const i = base + p;
    if (ter[i] !== TER.ROCK) continue;
    const o = ore ? ore[i] : 0, k = !kn || getBit(kn, i) === 1;
    const c = o && k ? o : ORE_PLAIN;
    out[p] = c;
    if (c < n.length) n[c]++;
    else st.floor++;
  }
  return st;
}
// ---- map labels -------------------------------------------------------------------------------------------------------
/** Clusters (4-neighbour, same ore) of the known deposits on level z: [{ name, x, y (tile centre), n }]. */
function clustersOn(s, z) {
  const by = scan(s), out = [];
  for (const [o, m] of by) {
    const tiles = m.get(z);
    if (!tiles) continue;
    const set = new Set(tiles), seen = new Set();
    for (const i of tiles) {
      if (seen.has(i)) continue;
      const stack = [i];
      seen.add(i);
      let sx = 0, sy = 0, n = 0, top = i;
      while (stack.length) {
        const j = stack.pop(), x = j % W, y = ((j % PLANE) / W) | 0;
        sx += x; sy += y; n++;
        if (j < top) top = j;
        for (const k of [j - 1, j + 1, j - W, j + W]) if (set.has(k) && !seen.has(k) && Math.abs((k % W) - x) <= 1) { seen.add(k); stack.push(k); }
      }
      out.push({ name: DEPOSITS[o], x: sx / n + 0.5, y: sy / n + 0.5, n });
    }
  }
  return out;
}
const LABEL_CACHE = { key: '', list: [] };
/** The labels' draw hook: zoomed in (a tile >= 40 pt on screen), one name per deposit cluster on the view level. */
export function oreLabels(s, getZ) {
  return (g, st, view) => {
    if (!view || TILE * view.z < 40) return;
    const z = getZ(), key = `${z}|${Math.floor((s.tick | 0) / 10)}`;
    if (LABEL_CACHE.key !== key) { LABEL_CACHE.key = key; try { LABEL_CACHE.list = clustersOn(s, z); } catch (_) { LABEL_CACHE.list = []; } }
    const list = LABEL_CACHE.list;
    if (!list.length) return;
    const fs = 14 / view.z, pad = 4 / view.z;
    g.save();
    g.font = `600 ${fs}px system-ui, -apple-system, sans-serif`;
    g.textBaseline = 'middle';
    let n = 0;
    for (const c of list) {
      const wx = c.x * TILE, wy = c.y * TILE;
      if (wx < view.x0 - 200 || wx > view.x1 + 200 || wy < view.y0 - 50 || wy > view.y1 + 50) continue;
      if (++n > 60) break;
      const txt = oreTitle(c.name), w = g.measureText(txt).width;
      const x = wx - w / 2 - pad, y = wy - TILE * 0.5 - fs;
      g.fillStyle = 'rgba(16, 14, 22, 0.82)';
      g.fillRect(x, y - fs * 0.62, w + pad * 2, fs * 1.24);
      g.fillStyle = oreColour(c.name);
      g.fillRect(x, y - fs * 0.62, 3 / view.z, fs * 1.24);
      g.fillStyle = '#f1ead8';
      g.fillText(txt, x + pad, y);
    }
    g.restore();
  };
}

// ---- the key ----------------------------------------------------------------------------------------------------------
/** A size x size canvas with ore name's own rock art (granite under it; the gems on marble, coal on limestone). */
export function oreArt(name, size = 44) {
  const dpr = Math.min(3, Math.max(1, Math.round((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1)));
  const c = h('canvas.ec-ore-art', { width: String(size * dpr), height: String(size * dpr), 'aria-hidden': 'true' });
  c.style.width = c.style.height = size + 'px';
  try {
    const g = c.getContext('2d');
    if (g) { g.imageSmoothingEnabled = false; g.scale((size * dpr) / TILE, (size * dpr) / TILE); paintGround(g, 'ore.' + name, 0, 0, { mask: 0, mat: name === 'coal' ? 'limestone' : 'granite' }); }
  } catch (_) { /* no canvas: the name stands alone */ }
  return c;
}
/** The key: each ore's art, name and look in words. */
export function oreKeyGrid(names = ORE_ART_NAMES, size = 44) {
  const grid = h('div.ec-ore-key', { role: 'list' });
  for (const n of names) grid.append(h('div.ec-ore-cell', { role: 'listitem', 'data-ore': n }, oreArt(n, size), h('span.ec-ore-cap', null, h('b', { text: oreTitle(n) }), h('small', { text: oreLook(n) }))));
  return grid;
}
/** The key sheet: every ore and gem. */
export function openOreKey(ctx) {
  ctx.openSheet(t('ore.key.title'), (el) => {
    el.classList.add('ec-ore-sheet');
    el.append(h('p.ec-note', { text: t('ore.key.help') }));
    el.append(secHead('pick', t('ore.key.ores')));
    el.append(oreKeyGrid(ORE_ART_NAMES.filter((n) => !GEMS.has(n))));
    el.append(secHead('gold', t('ore.key.gems')));
    el.append(oreKeyGrid(ORE_ART_NAMES.filter((n) => GEMS.has(n))));
    const b = h('button.ec-act', { type: 'button', 'data-act': 'ore-key-minerals', text: t('ore.min.open') });
    onTap(b, () => { ctx.closeSheet(); openMinerals(ctx); });
    el.append(h('div.ec-ore-acts', null, b), guideLink('rule.ores'));
  }, { detent: 'large' });
}

// ---- the Minerals list --------------------------------------------------------------------------------------------------
function goTo(ctx, z, i) {
  const [x, y] = tileXYZ(i);
  if (ctx.setLevel) ctx.setLevel(z);
  if (ctx.centerOn) ctx.centerOn((x + 0.5) * TILE, (y + 0.5) * TILE);
}
/** The bounding box of tiles on level z. */
function boxOf(tiles, z) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const i of tiles) { const [x, y] = tileXYZ(i); if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, z };
}
/** Mark every known tile of deposit dep to mine (one 'ore'-filtered Mine mark per level). Returns tiles marked. */
export function mineAll(ctx, dep) {
  let n = 0;
  for (const lv of dep.levels) {
    const r = ctx.send({ t: 'designate', kind: 'mine', rect: boxOf(lv.tiles, lv.z), add: true, ore: dep.ore }, null, true);
    if (r && r.ok) n += r.n | 0;
  }
  ctx.toast(n ? t('ore.min.marked', { n, name: oreTitle(dep.name) }) : t('ore.min.markedNone', { name: oreTitle(dep.name) }));
  return n;
}
/** The buttons under a why line that waits on an ore: go there and mine it, or prospect for it where it usually lies (null: no ore, in stock, or marked). */
export function oreWhyActs(ctx, f) {
  let n = null;
  try { n = oreNeedOf(ctx.s, f); } catch (_) { n = null; }
  if (!n) return null;
  const { name, plan } = n, dep = plan.known, mine = dep && name !== 'lumenite', near = dep ? dep.levels.slice().sort((a, b) => a.d - b.d)[0] : null;
  const btn = (cls, act, text, fn) => { const b = h('button.ec-act' + cls, { type: 'button', 'data-act': act, 'data-ore': name, text }); onTap(b, fn); return b; };
  return h('div.ec-ore-acts', null,
    dep ? btn('', 'ore-go', t('ore.min.go', { lv: levelText(near.z) }), () => { ctx.closeSheet(); goTo(ctx, near.z, near.tiles[0]); }) : btn('', 'ore-prospect', t('ore.min.prospect', { lv: levelText(plan.z) }), () => { ctx.closeSheet(); prospectAt(ctx, plan.z); }),
    mine ? btn('.primary', 'ore-mine', t('ore.min.mine'), () => { mineAll(ctx, dep); ctx.closeSheet(); goTo(ctx, near.z, near.tiles[0]); }) : null);
}
/** The Minerals sheet: every known deposit by ore (tiles, levels, distance), Go to and Mine all; then what is not found. */
export function openMinerals(ctx, o = {}) {
  ctx.openSheet(t('ore.min.title'), (el) => {
    el.classList.add('ec-ore-sheet', 'ec-minerals');
    const s = ctx.s, list = knownDeposits(s);
    el.append(h('p.ec-note', { text: t('ore.min.help') }));
    if (!list.length) el.append(empty('search', t('ore.min.none'), t('ore.min.noneHelp')));
    for (const dep of list) {
      const box = h('section.ec-ore-dep', { 'data-ore': dep.name });
      const lvTxt = dep.levels.map((lv) => t('ore.min.lvN', { lv: levelText(lv.z), n: lv.n })).join(', ');
      box.append(h('div.ec-ore-head', null, oreArt(dep.name, 44), h('div.ec-ore-cap', null, h('b', { text: oreTitle(dep.name) }),
        h('span', { text: t('ore.min.sub', { n: dep.n, levels: lvTxt, d: dep.d }) }),
        dep.marked ? h('span.ec-ore-marked', { text: t('ore.min.markedN', { n: dep.marked }) }) : null)));
      box.append(h('p.ec-ore-use', { text: oreUse(dep.name) }));
      const near = dep.levels.slice().sort((a, b) => a.d - b.d)[0];
      const go = h('button.ec-act', { type: 'button', 'data-act': 'ore-go', 'data-ore': dep.name, text: t('ore.min.go', { lv: levelText(near.z) }) });
      onTap(go, () => { ctx.closeSheet(); goTo(ctx, near.z, near.tiles[0]); });
      const acts = h('div.ec-ore-acts', null, go);
      if (dep.name !== 'lumenite') {
        const mine = h('button.ec-act.primary', { type: 'button', 'data-act': 'ore-mine', 'data-ore': dep.name, text: t('ore.min.mine') });
        onTap(mine, () => { mineAll(ctx, dep); ctx.closeSheet(); goTo(ctx, near.z, near.tiles[0]); });
        acts.append(mine);
      }
      box.append(acts);
      el.append(box);
    }
    // the ores not found yet, with where they usually lie
    const known = new Set(list.map((d) => d.name));
    const miss = ['iron', 'copper', 'tin', 'coal', 'silver', 'gold'].filter((n) => !known.has(n));
    if (miss.length) {
      el.append(secHead('search', t('ore.min.notFound')));
      for (const n of miss) {
        const p = wherePlan(s, n);
        if (!p) continue;
        const row = h('section.ec-ore-dep.miss', { 'data-ore': n }, h('div.ec-ore-head', null, oreArt(n, 44), h('div.ec-ore-cap', null, h('b', { text: oreTitle(n) }), h('span', { text: p.text }))));
        const b = h('button.ec-act', { type: 'button', 'data-act': 'ore-prospect', 'data-ore': n, text: t('ore.min.prospect', { lv: levelText(p.z) }) });
        onTap(b, () => { ctx.closeSheet(); prospectAt(ctx, p.z); });
        row.append(h('div.ec-ore-acts', null, b));
        el.append(row);
      }
    }
    const key = h('button.ec-act', { type: 'button', 'data-act': 'ore-key', text: t('ore.key.open') });
    onTap(key, () => { ctx.closeSheet(); openOreKey(ctx); });
    el.append(h('div.ec-ore-acts', null, key));
  }, { detent: 'large', ...o });
}
/** Go to level z (near the hold's reach there) and open the Prospect tool. */
export function prospectAt(ctx, z) {
  const s = ctx.s;
  if (ctx.setLevel) ctx.setLevel(z);
  // centre on the explored open ground of that level nearest the hold's people
  const [cx, cy] = holdCentre(s), L = s.L, base = z * PLANE;
  let best = -1, bd = Infinity;
  for (let p = 0; p < PLANE; p += 2) {
    const i = base + p, v = L.terrain[i];
    if (v === TER.ROCK || v === TER.AIR || (L.fog && getBit(L.fog, i) !== 1)) continue;
    const d = Math.hypot((p % W) - cx, ((p / W) | 0) - cy);
    if (d < bd) { bd = d; best = i; }
  }
  if (best >= 0) goTo(ctx, z, best);
  ctx.startTool({ kind: 'engrave2', id: 'prospect' });
}

// ---- the one-time key card --------------------------------------------------------------------------------------------
const KEY = 'ec2.ore.key';
const seenKey = () => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'; } catch (_) { return false; } };
/** A card or hint put away before this many ms was too short to read: it comes again. */
export const READ_MS = 4000;
const markKey = (seen = true) => { try { if (typeof localStorage !== 'undefined') { if (seen) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } } catch (_) { /* private mode */ } };
/** Tests: forget that the key card was shown. */
export function resetOreKey() { try { if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY); } catch (_) { /* private mode */ } }
/**
 * The key card: once per device, the first time the hold knows an ore or gem (and nothing else is up), a card with the
 * art and name of each kind it knows, and buttons to the full key and the Minerals list. hooks: { busy() }.
 */
export function mountOreKey(root, ctx, hooks = {}) {
  const el = h('div.ec-ux2-hint.ec-ore-card', { hidden: true, role: 'status', 'aria-live': 'polite' });
  root.append(el);
  let n = 0, on = false, at = 0;
  function hide() { el.hidden = true; on = false; }
  function show() {
    const names = knownDeposits(ctx.s).map((d) => d.name).slice(0, 6);
    markKey();
    on = true; at = Date.now();
    const all = h('button.ec-ux2-hint-fix', { type: 'button', 'data-act': 'ore-card-key', text: t('ore.key.all') });
    const min = h('button.ec-ux2-hint-fix', { type: 'button', 'data-act': 'ore-card-minerals', text: t('ore.min.open') });
    const x = h('button.ec-ux2-hint-x', { type: 'button', 'data-act': 'ore-card-x', 'aria-label': t('ux2.hint.close'), html: icon('x') });
    onTap(all, () => { hide(); openOreKey(ctx); });
    onTap(min, () => { hide(); openMinerals(ctx); });
    onTap(x, hide);
    el.replaceChildren(h('div.ec-ux2-hint-body', null, h('b', { text: t('ore.key.cardTitle') }), h('p', { text: t('ore.key.cardText') }), oreKeyGrid(names, 36), h('div.ec-ore-acts', null, all, min)), x);
    el.hidden = false;
  }
  return {
    el, show, hide, current: () => on,
    check() {
      if (on) { if (hooks.busy && hooks.busy()) { if (Date.now() - at < READ_MS) markKey(false); hide(); } return; }
      if (seenKey() || n++ % 5) return;
      if (hooks.busy && hooks.busy()) return;
      let any = false;
      try { any = knownDeposits(ctx.s).some((d) => d.name !== 'clay'); } catch (_) { any = false; }
      if (any) show();
    },
    destroy() { el.remove(); },
  };
}

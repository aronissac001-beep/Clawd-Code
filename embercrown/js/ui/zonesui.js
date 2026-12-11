// Zones menu and the zone sheets (owner I; doc 5.6, 10.3). Preset first: a new stockpile is made
// from a preset ("All", "Raw", "Workshop goods", "Food store", "Armoury", "Dump", "Medicine",
// "Valuables"); Customise opens the category tree (E's full filters, Stage 2) and the quality range.
// Zone types (10.3): Stockpile, Grow (with the crop to sow), Pen (K's animals: tamed animals live
// in it), Dump, Home area (where colonists fight fires), Burial and Allowed area (their systems are
// not in the sim yet: locked with the reason). Zone tools: New, Expand, Shrink, Delete.
// Commands: zone (new / expand / shrink / delete), zoneCfg (filter, priority, crop, name) (C3).
import { h, onTap } from './kit.js';
import { def, all } from '../game/core/content.js';
import { availableIn } from '../data/schema.js';
import { penRoom } from '../game/animals/pens.js';
import { card } from './architect.js';
import { presets } from './toolbar.js';
import { STAGE } from './stage.js';
import { t } from './strings.js';
// ---- v0.8 FARM (animals and farming): the grow card's seasons, fertility and irrigation; the pen's breeding ----
import { farm2On, isFarm2Crop, inWindow, nextWindow, seasonName, cropWindow, farmRec, fertWanted, growTilesOf, holdBiome } from '../game/world/plants.js';
import { ploughOf } from '../game/animals/roles.js';
import { penBreeding, workingAnimals, openAnimalSheet } from './animalsui.js';
import { meter } from './widgets.js';
import { seasonOf } from '../game/core/time.js';
import { FARM2 } from '../data/farm2.js';
import { D, PLANE, zS, ROOF } from '../game/core/grid.js';
import { coverAt } from '../game/world/vertical.js';

export const PRIORITIES = Object.freeze([[t('zonesui.low'), 0], [t('zonesui.normal'), 1], [t('zonesui.preferred'), 2], [t('zonesui.critical'), 3]]);
const S2 = STAGE !== '1a' && STAGE !== '1b';
const ZONE_TYPES = [
  { id: 'stockpile', label: t('zonesui.stockpile'), icon: 'crate', sub: t('zonesui.pickAPresetDrag') },
  { id: 'grow', label: t('zonesui.grow'), icon: 'farm', sub: t('zonesui.dragOverSoilPick'), tool: { kind: 'zone', op: 'new', type: 'grow' } },
  { id: 'pen', label: t('zonesui.pen'), icon: 'gate', sub: t('zonesui.tamedAnimalsLiveHere'), tool: { kind: 'zone', op: 'new', type: 'pen' }, stage2: true },
  { id: 'dump', label: t('zonesui.dump'), icon: 'trash', sub: t('zonesui.chunksAndCorpsesGo'), tool: { kind: 'zone', op: 'new', type: 'dump', preset: 'dump' }, stage2: true },
  { id: 'home', label: t('zonesui.homeArea'), icon: 'flame', sub: t('zonesui.colonistsFightFiresHere'), tool: { kind: 'zone', op: 'new', type: 'home' }, stage2: true },
  { id: 'burial', label: t('zonesui.burial'), icon: 'skull', locked: t('zonesui.buildGravesBuildUtility') },
  { id: 'area', label: t('zonesui.allowedArea'), icon: 'map', locked: t('zonesui.comesInALater') },
];
const ZONE_WORD = { stockpile: t('zonesui.stockpile'), grow: t('zonesui.growZone'), pen: t('zonesui.pen'), dump: t('zonesui.dump'), home: t('zonesui.homeArea'), burial: t('zonesui.burial'), area: t('zonesui.allowedArea') };

/** Crops a grow zone can sow (plants with `sow`), data order. */
export const crops = () => all('plant').filter((p) => p.sow && (farm2On() || !isFarm2Crop(p.id)));   // v0.8 FARM: new crops wait for FARM2
export const cropName = (id) => (def('plant', id) || { name: t('zonesui.hearthroot') }).name;

/** The preset a zone's filter matches (same category set), or null for a custom filter. */
export function presetOf(z) {
  if (!z || !z.filter) return null;
  const cats = [...z.filter.cats].sort().join(',');
  const p = presets().find((x) => [...x.cats].sort().join(',') === cats);
  return p ? p.id : null;
}

/** Zones panel: the zone types, then New / Expand / Shrink / Delete. state.pick: show the presets. */
export function zonesPanel(el, ctx, state) {
  if (state.pick) {
    el.append(h('p.ec-note', { text: t('zonesui.pickWhatTheStockpile') }));
    const grid = h('div.ec-grid');
    for (const p of presets()) grid.append(card(p.name, presetIcon(p.id), { sub: p.text || '', act: 'preset-' + p.id, onPick: () => { state.pick = false; ctx.startTool({ kind: 'zone', op: 'new', preset: p.id }); } }));
    const back = h('button.ec-act.ec-wide', { type: 'button', 'data-act': 'zones-back', text: t('zonesui.back') });
    onTap(back, () => { state.pick = false; ctx.reopenPanel(); });
    el.append(grid, back);
    return;
  }
  const grid = h('div.ec-grid');
  grid.append(h('p.ec-note.ec-span.ec-help-line', { text: t('zonesui.zonesTellColonistsWhere') }));
  for (const z of ZONE_TYPES) {
    const locked = z.locked || (z.stage2 && !S2 ? t('zonesui.comesInALater') : null);
    grid.append(card(z.label, z.icon, { sub: z.sub || null, locked, act: 'zone-' + z.id, toast: ctx.toast,
      onPick: () => { if (z.tool) { ctx.startTool(z.tool); return; } state.pick = true; ctx.reopenPanel(); } }));
  }
  const hasZones = ctx.s.zones.length > 0;
  const why = hasZones ? null : t('zonesui.makeAZoneFirst');
  grid.append(
    card(t('zonesui.expand'), 'plus', { sub: t('zonesui.dragFromAZone'), locked: why, act: 'zone-expand', toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'zone', op: 'expand' }) }),
    card(t('zonesui.shrink'), 'minus', { sub: t('zonesui.dragOverAZone'), locked: why, act: 'zone-shrink', toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'zone', op: 'shrink' }) }),
    card('Delete', 'trash', { sub: t('zonesui.tapAZone'), locked: why, act: 'zone-delete', toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'zone', op: 'delete' }) }),
  );
  el.append(grid);
}
const presetIcon = (id) => (id === 'store' ? 'food' : id === 'armoury' ? 'sword' : id === 'dump' ? 'trash' : id === 'raw' ? 'stone' : id === 'goods' ? 'hammer' : id === 'medicine' ? 'heart' : id === 'valuables' ? 'gold' : 'crate');

function tileCount(s, z) { let n = 0; for (let i = 0; i < s.L.zone.length; i++) if (s.L.zone[i] === z.id) n++; return n; }

/** The sheet of a zone: by type. ui: { custom } (kept between refreshes). */
export function zoneSheet(el, ctx, z, ui = {}) {
  const s = ctx.s, tiles = tileCount(s, z);
  if (z.type === 'grow') return growSheet(el, ctx, z, tiles);
  if (z.type === 'pen') return penSheet(el, ctx, z, tiles);
  if (z.type === 'home') { el.append(h('p.ec-note', { text: t('zonesui.tilesColonistsPutOut', { tiles }) })); return; }
  const cur = presetOf(z);
  el.append(h('p.ec-note', { text: `${tiles} tiles. Haulers bring what it takes; higher priority fills first.` }));
  el.append(h('h3.ec-sub', { text: t('zonesui.preset') }));
  const grid = h('div.ec-grid');
  for (const p of presets()) {
    const b = card(p.name, p.id === cur ? 'check' : presetIcon(p.id), { sub: p.text || '', act: 'set-preset-' + p.id, onPick: () => {
      ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: p.cats.slice(), mats: [], q: [0, 6] }, pri: p.pri } }, `${z.name}: ${p.name}.`);
      ctx.refreshSheet();
    } });
    if (p.id === cur) b.classList.add('on');
    grid.append(b);
  }
  el.append(grid);
  el.append(h('h3.ec-sub', { text: t('zonesui.priority') }));
  const seg = h('div.ec-seg', { role: 'radiogroup', 'aria-label': t('zonesui.priority') });
  for (const [name, v] of PRIORITIES) {
    const b = h('button.ec-seg-b' + (z.pri === v ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': z.pri === v ? 'true' : 'false', 'data-act': 'pri-' + v, text: name });
    onTap(b, () => { ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { pri: v } }); ctx.refreshSheet(); });
    seg.append(b);
  }
  el.append(seg);
  if (!S2) { el.append(card(t('zonesui.customise'), 'gear', { locked: t('zonesui.theFullFilterComes'), toast: ctx.toast, act: 'zone-customise' })); return; }
  el.append(h('h3.ec-sub', { text: cur ? t('zonesui.customise') : t('zonesui.customiseCustomFilter') }));
  filterTree(el, ctx, z);
}

/**
 * The category tree (E's full filter, 5.6): top categories with their children; a tap toggles the
 * category (a parent toggles all its children). Then the quality range.
 */
function filterTree(el, ctx, z) {
  const cats = all('itemCat');
  const tops = cats.filter((c) => !c.parent);
  const on = new Set(z.filter.cats);
  const has = (c) => on.has(c.id) || (c.parent && on.has(c.parent));
  const send = (next) => { ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: [...next].sort(), mats: (z.filter.mats || []).slice(), q: z.filter.q.slice() } } }); ctx.refreshSheet(); };
  const tree = h('div.ec-tree', { role: 'list' });
  for (const t of tops) {
    const kids = cats.filter((c) => c.parent === t.id);
    const all1 = on.has(t.id) || (kids.length && kids.every((k) => on.has(k.id)));
    const some = !all1 && kids.some((k) => on.has(k.id));
    const row = h('button.ec-row.ec-toggle.ec-tree-top', { type: 'button', role: 'switch', 'aria-checked': all1 ? 'true' : 'false', 'data-act': 'cat-' + t.id },
      h('span.ec-row-n', { text: t.name }), h('span.ec-row-s', { text: all1 ? t('zonesui.all') : some ? t('zonesui.some') : t('zonesui.none') }));
    onTap(row, () => {
      const next = new Set(on);
      if (all1) { next.delete(t.id); for (const k of kids) next.delete(k.id); } else { next.add(t.id); for (const k of kids) next.delete(k.id); }
      send(next);
    });
    tree.append(row);
    if (kids.length && (some || all1 || on.has(t.id) === false)) {
      const chips = h('div.ec-chipset');
      for (const k of kids) {
        const kon = has(k);
        const c = h('button.ec-tchip' + (kon ? '.on' : ''), { type: 'button', 'aria-pressed': kon ? 'true' : 'false', 'data-act': 'cat-' + k.id, text: k.name });
        onTap(c, () => {
          const next = new Set(on);
          if (on.has(t.id)) { next.delete(t.id); for (const o of kids) if (o.id !== k.id) next.add(o.id); }
          else if (kon) next.delete(k.id); else next.add(k.id);
          send(next);
        });
        chips.append(c);
      }
      tree.append(chips);
    }
  }
  el.append(tree);
  const Q = [t('zonesui.awful'), t('zonesui.poor'), t('zonesui.normal'), t('zonesui.good'), t('zonesui.excellent'), t('zonesui.masterwork'), t('zonesui.legendary')];
  const [q0, q1] = z.filter.q;
  const qrow = (label, act, v, fn, lo, hi) => {
    const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': act + '-minus', 'aria-label': label + ' lower', text: '-', disabled: v <= lo });
    const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': act + '-plus', 'aria-label': label + ' higher', text: '+', disabled: v >= hi });
    onTap(minus, () => fn(v - 1)); onTap(plus, () => fn(v + 1));
    return h('div.ec-bill-line', null, h('span', { text: `${label}: ${Q[v] || v}` }), minus, plus);
  };
  const setQ = (a, b) => { ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: z.filter.cats.slice(), mats: (z.filter.mats || []).slice(), q: [a, b] } } }); ctx.refreshSheet(); };
  el.append(h('h3.ec-sub', { text: t('zonesui.quality') }), qrow(t('zonesui.from'), 'q0', q0, (v) => setQ(v, q1), 0, q1), qrow(t('zonesui.to'), 'q1', q1, (v) => setQ(q0, v), q0, 6));
}

function growSheet(el, ctx, z, tiles) {
  if (farm2On()) return growSheet2(el, ctx, z, tiles);   // v0.8 FARM
  const cur = z.crop || 'hearthroot';
  el.append(h('p.ec-note', { text: t('zonesui.tilesGrowersSowTend', { tiles }) }));
  el.append(h('h3.ec-sub', { text: t('zonesui.crop') }));
  const grid = h('div.ec-grid');
  for (const p of crops()) {
    const b = card(p.name, p.id === cur ? 'check' : 'farm', { sub: t('zonesui.days', { days: p.days, v1: p.minTemp ? `, ${p.minTemp} C+` : '', v2: p.underground ? t('zonesui.underground') : '' }), act: 'crop-' + p.id, onPick: () => {
      ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { crop: p.id } }, `${z.name}: ${p.name}.`);
      ctx.refreshSheet();
    } });
    if (p.id === cur) b.classList.add('on');
    grid.append(b);
  }
  el.append(grid);
}

function penSheet(el, ctx, z, tiles) {
  const s = ctx.s;
  let room = null;
  try { room = penRoom(s, z.id); } catch (_) { room = null; }
  const inPen = s.anim.filter((a) => a.pen === z.id);
  const f2 = farm2On();   // v0.8 FARM: rows open the animal sheet (roles); Breed and the cap; pets and working animals
  el.append(h('p.ec-note', { text: `${tiles} tiles${room ? t('zonesui.roomForUsed', { cap: room.cap, used: room.used }) : ''}. Handlers tame farm animals near the hold while a pen has room; fence it so they stay in.` }));
  el.append(h('h3.ec-sub', { text: inPen.length ? t('zonesui.animals') : t('zonesui.noAnimalsYet') }));
  for (const a of inPen) {
    const d = def('animal', a.kind) || { name: a.kind };
    const row = h('button.ec-row', { type: 'button', 'data-act': 'pen-animal' }, h('span.ec-row-n', { text: a.name || d.name }), h('span.ec-row-s', { text: d.name }));
    onTap(row, () => { if (f2) { openAnimalSheet(ctx, a); return; } ctx.closeSheet(); ctx.centerOn(a.x, a.y); ctx.select({ kind: 'animal', id: a.id }); });
    el.append(row);
  }
  if (f2) { penBreeding(el, ctx, z); workingAnimals(el, ctx); }
}

// ---- v0.8 FARM (animals and farming; FARM2) ----
/** Where a grow zone lies: { open (sky), under (underground), ember (the ember layer), biome, irr (tiles irrigated) }. */
function zonePlace(s, z) {
  const tl = growTilesOf(s, z.id), i = tl.length ? tl[tl.length >> 1] : -1;
  const open = i >= 0 && (D > 1 ? coverAt(s, i) === 0 : s.L.roof[i] === ROOF.OPEN);
  const F = farmRec(s), r = F && F.z ? F.z[String(z.id)] : null;
  return { open, under: !open, ember: i >= 0 && D > 1 && ((i / PLANE) | 0) - zS === -12, biome: holdBiome(s), rec: r, tiles: tl.length };
}
/** Can crop d grow where this zone lies (ignoring the season)? */
function fitsPlace(d, pl) {
  if (d.ember && !pl.ember) return false;
  if (!pl.open && !d.underground) return false;
  const w = cropWindow(d);
  if (pl.open && w.biomes.length && pl.biome && !w.biomes.includes(pl.biome)) return false;
  if (d.irrig && !(pl.rec && pl.rec.irr > 0)) return false;
  return true;
}
function growSheet2(el, ctx, z, tiles) {
  const s = ctx.s, cur = z.crop || 'hearthroot', pl = zonePlace(s, z), k = seasonOf(s.tick);
  el.append(h('p.ec-note', { text: t('zonesui.tilesGrowersSowTend', { tiles }) }));
  const fert = pl.rec ? pl.rec.fert : FARM2.fertStart;
  el.append(meter(t('farm2.fertility'), fert, { value: fert, ic: 'farm', tone: fert < 30 ? 'bad' : fert < 60 ? 'warn' : 'good' }));
  const facts = h('div.ec-facts');
  const row = (a, b) => facts.append(h('div.ec-fact', null, h('span', { text: a }), h('b', { text: b })));
  row(t('farm2.yield'), `${Math.round(((50 + fert) * 100) / 110)}%`);
  row(t('farm2.irrigated'), pl.rec ? (pl.rec.irr ? t('farm2.irrYes', { n: pl.rec.irr, of: pl.tiles }) : t('farm2.irrNo')) : t('farm2.irrSoon'));
  const ox = ploughOf(s, z.id);
  row(t('farm2.plough'), ox ? (ox.name || (def('animal', ox.kind) || { name: ox.kind }).name) : t('farm2.noPlough'));
  el.append(facts);
  el.append(h('p.ec-note', { text: fertWanted(s, z.id) ? t('farm2.wantsFert') : t('farm2.fertHelp') }));
  const all1 = crops().filter((p) => fitsPlace(p, pl));
  const now = all1.filter((p) => !pl.open || inWindow(p, k)), later = all1.filter((p) => pl.open && !inWindow(p, k));
  const grid = (list, chipFn) => {
    const g = h('div.ec-grid');
    for (const p of list) {
      const b = card(p.name, p.id === cur ? 'check' : 'farm', { sub: `${chipFn(p)} · ${t('zonesui.days', { days: p.days, v1: p.minTemp ? `, ${p.minTemp} C+` : '', v2: p.underground ? t('zonesui.underground') : '' })}`, act: 'crop-' + p.id, onPick: () => {
        ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { crop: p.id } }, `${z.name}: ${p.name}.`);
        ctx.refreshSheet();
      } });
      if (p.id === cur) b.classList.add('on');
      g.append(b);
    }
    return g;
  };
  el.append(h('h3.ec-sub', { text: t('farm2.sowNowHead', { season: seasonName(k) }) }));
  if (now.length) el.append(grid(now, () => t('farm2.sowNow'))); else el.append(h('p.ec-note', { text: t('farm2.rests') }));
  if (later.length) {
    el.append(h('h3.ec-sub', { text: t('farm2.laterHead') }));
    el.append(grid(later, (p) => t('farm2.next', { season: seasonName(nextWindow(p, k)) })));
  }
  const cd = def('plant', cur);
  if (cd && pl.open && !inWindow(cd, k)) el.append(h('p.ec-note.ec-farm-rest', { text: t('farm2.restsUntil', { crop: cd.name, season: seasonName(nextWindow(cd, k)) }) }));
}

export const zoneLabel = (z) => {
  if (z.type === 'grow') return t('zonesui.growZone2', { v1: cropName(z.crop || 'hearthroot') });
  if (z.type === 'pen' || z.type === 'home') return ZONE_WORD[z.type];
  const p = presetOf(z);
  return `${p ? def('zonePreset', p).name : t('zonesui.custom')} · ${(PRIORITIES.find((x) => x[1] === z.pri) || [t('zonesui.normal')])[0]}`;
};
export const zoneWord = (type) => ZONE_WORD[type] || t('zonesui.zone');
void availableIn;

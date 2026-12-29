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
import { D, N, PLANE, zS, ROOF, idx } from '../game/core/grid.js';
import { coverAt } from '../game/world/vertical.js';
// ---- v0.8 ZON (allowed areas and the full stockpile filter; AREAS2) ----
import { areas2On, areaList, areaCount, insideOn, areasRec, AREA_MAX, SAFE_ID } from '../game/world/areas.js';
import { AREA_TINT } from '../game/tools/areatool.js';
import { catChain, isStorage } from '../game/work/stockpiles.js';
import { categoryOf, capAt } from '../game/work/items.js';
import { secHead } from './widgets.js';
// ---- v0.8 FSH (fishing; FISH2): the Fishing spot card (js/ui/fishui.js) ----
import { fishCard } from './fishui.js';
import { plantThumb } from './thumbs.js';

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
    if (z.id === 'area' && areas2On()) { grid.append(card(z.label, z.icon, { sub: t('zon2.cardSub'), act: 'zone-area', onPick: () => openAreas(ctx) })); continue; }   // v0.8 ZON
    const locked = z.locked || (z.stage2 && !S2 ? t('zonesui.comesInALater') : null);
    grid.append(card(z.label, z.icon, { sub: z.sub || null, locked, act: 'zone-' + z.id, toast: ctx.toast,
      onPick: () => { if (z.tool) { ctx.startTool(z.tool); return; } state.pick = true; ctx.reopenPanel(); } }));
  }
  { const fc = fishCard(ctx); if (fc) grid.append(fc); }   // v0.8 FSH: the Fishing spot card (null while FISH2 is off)
  const hasZones = ctx.s.zones.length > 0;
  const why = hasZones ? null : t('zonesui.makeAZoneFirst');
  grid.append(
    card(t('zonesui.expand'), 'plus', { sub: t('zonesui.dragFromAZone'), locked: why, act: 'zone-expand', toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'zone', op: 'expand' }) }),
    card(t('zonesui.shrink'), 'minus', { sub: t('zonesui.dragOverAZone'), locked: why, act: 'zone-shrink', toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'zone', op: 'shrink' }) }),
    card('Delete', 'trash', { sub: t('zonesui.tapAZone'), locked: why, act: 'zone-delete', toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'zone', op: 'delete' }) }),
  );
  el.append(grid);
}
export const presetIcon = (id) => (id === 'store' ? 'food' : id === 'armoury' ? 'sword' : id === 'dump' ? 'trash' : id === 'raw' ? 'stone' : id === 'goods' ? 'hammer' : id === 'medicine' ? 'heart' : id === 'valuables' ? 'gold' : 'crate');

function tileCount(s, z) { let n = 0; for (let i = 0; i < s.L.zone.length; i++) if (s.L.zone[i] === z.id) n++; return n; }

/** The sheet of a zone: by type. ui: { custom } (kept between refreshes). */
/** v0.12.2: how full a stockpile or a dump is, { used, room } in piles; null for other zones. */
export function zoneFill(s, z) {
  if (!isStorage(z)) return null;
  let used = 0, room = 0;
  for (let i = 0; i < N; i++) if (s.L.zone[i] === z.id) room += capAt(s, i);
  for (const it of s.items) if (it && s.L.zone[idx(it.x, it.y, it.z | 0)] === z.id) used++;
  return { used, room };
}
/** The same in words ('' for other zones). */
export function zoneFillText(s, z) {
  const f = zoneFill(s, z);
  return !f || !f.room ? '' : f.used >= f.room ? t('zonesui.fillFull') : t('zonesui.fill', { n: f.used, m: f.room });
}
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
  if (areas2On()) quickFilter(el, ctx, z);   // v0.8 ZON: Food / Stone / Wood / Weapons / Everything, Copy and Paste
  el.append(h('h3.ec-sub', { text: cur ? t('zonesui.customise') : t('zonesui.customiseCustomFilter') }));
  filterTree(el, ctx, z);
  if (areas2On()) fullFilter(el, ctx, z, ui);   // v0.8 ZON: item kinds, materials, freshness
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
  const send = (next) => { ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: [...next].sort(), mats: (z.filter.mats || []).slice(), q: z.filter.q.slice(), ...keepExtra(z.filter) } } }); ctx.refreshSheet(); };
  const tree = h('div.ec-tree', { role: 'list' });
  for (const top of tops) {   // v0.8 ZON: was `t`, which hid the strings function (the tree threw on open)
    const kids = cats.filter((c) => c.parent === top.id);
    const all1 = on.has(top.id) || (kids.length && kids.every((k) => on.has(k.id)));
    const some = !all1 && kids.some((k) => on.has(k.id));
    const row = h('button.ec-row.ec-toggle.ec-tree-top', { type: 'button', role: 'switch', 'aria-checked': all1 ? 'true' : 'false', 'data-act': 'cat-' + top.id },
      h('span.ec-row-n', { text: top.name }), h('span.ec-row-s', { text: all1 ? t('zonesui.all') : some ? t('zonesui.some') : t('zonesui.none') }));
    onTap(row, () => {
      const next = new Set(on);
      if (all1) { next.delete(top.id); for (const k of kids) next.delete(k.id); } else { next.add(top.id); for (const k of kids) next.delete(k.id); }
      send(next);
    });
    tree.append(row);
    if (kids.length && (some || all1 || on.has(top.id) === false)) {
      const chips = h('div.ec-chipset');
      for (const k of kids) {
        const kon = has(k);
        const c = h('button.ec-tchip' + (kon ? '.on' : ''), { type: 'button', 'aria-pressed': kon ? 'true' : 'false', 'data-act': 'cat-' + k.id, text: k.name });
        onTap(c, () => {
          const next = new Set(on);
          if (on.has(top.id)) { next.delete(top.id); for (const o of kids) if (o.id !== k.id) next.add(o.id); }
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
  const setQ = (a, b) => { ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: z.filter.cats.slice(), mats: (z.filter.mats || []).slice(), q: [a, b], ...keepExtra(z.filter) } } }); ctx.refreshSheet(); };
  el.append(h('h3.ec-sub', { text: t('zonesui.quality') }), qrow(t('zonesui.from'), 'q0', q0, (v) => setQ(v, q1), 0, q1), qrow(t('zonesui.to'), 'q1', q1, (v) => setQ(q0, v), q0, 6));
}

/** The line under a crop: the days it takes, the least warmth, and whether it stays and bears again (v0.12.3). */
const growLine = (p) => t('zonesui.days', { days: p.days, v1: p.minTemp ? `, ${p.minTemp} C+` : '', v2: p.perennial ? t('zonesui.perennial') : '' });
function growSheet(el, ctx, z, tiles) {
  if (farm2On()) return growSheet2(el, ctx, z, tiles);   // v0.8 FARM
  const cur = z.crop || 'hearthroot';
  el.append(h('p.ec-note', { text: t('zonesui.tilesGrowersSowTend', { tiles }) }));
  el.append(h('h3.ec-sub', { text: t('zonesui.crop') }));
  const grid = h('div.ec-grid');
  for (const p of crops()) {
    const b = card(p.name, 'farm', { pic: plantThumb(p, 32), sub: growLine(p), act: 'crop-' + p.id, onPick: () => {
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
  el.append(inPen.length ? h('h3.ec-sub', { text: t('zonesui.animals') }) : h('p.ec-note', { text: t('zonesui.noAnimalsYet') }));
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
  if (pl.open && d.dark) return false;   // v0.12.3: it never grows in daylight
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
      const b = card(p.name, 'farm', { pic: plantThumb(p, 32), sub: [chipFn(p), growLine(p)].filter(Boolean).join(' · '), act: 'crop-' + p.id, onPick: () => {
        ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { crop: p.id } }, `${z.name}: ${p.name}.`);
        ctx.refreshSheet();
      } });
      if (p.id === cur) b.classList.add('on');
      g.append(b);
    }
    return g;
  };
  el.append(h('h3.ec-sub', { text: t('farm2.sowNowHead', { season: seasonName(k) }) }));
  if (now.length) el.append(grid(now, () => '')); else el.append(h('p.ec-note', { text: t('farm2.rests') }));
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

// ---- v0.8 ZON (allowed areas and the full stockpile filter; AREAS2) ----
// t-keys: zon2.kind.home zon2.kind.safe zon2.kind.inside zon2.preset.* zon2.fresh.*
/** An area's name: its own, else the standing name, else "Area n". */
export const areaName = (a) => (a.name || (a.kind === 'custom' ? t('zon2.areaN', { n: a.id }) : t('zon2.kind.' + a.kind)));
const areaOpts = (s) => [[0, t('zon2.anywhere')], ...areaList(s).map((a) => [a.id, areaName(a)])];
/** A compact <select> of Anywhere and the areas (iOS shows its own wheel). */
function areaPick(s, act, label, cur, onPick) {
  const sel = h('select.ec-gem-pick.ec-area-pick', { 'data-act': act, 'aria-label': label });
  for (const [v, text] of areaOpts(s)) { const o = h('option', { value: String(v), text }); if (v === (cur || 0)) o.selected = true; sel.append(o); }
  sel.addEventListener('change', () => onPick(Number(sel.value) | 0));
  return sel;
}
/** The colonist sheet's compact row: "Allowed area [Anywhere v]" (js/ui/colonistui.js Gear tab, AREAS2). */
export function areaRow(el, ctx, c) {
  if (!areas2On()) return;
  const cur = c.area && areaList(ctx.s).some((a) => a.id === c.area) ? c.area : 0;
  const sel = areaPick(ctx.s, 'col-area', t('zon2.colLabel'), cur, (id) => { ctx.send({ t: 'area2', op: 'assign', id, colIds: [c.id] }); ctx.refreshSheet(); });
  el.append(h('div.ec-bill-line.ec-area-row', null, h('span', { text: t('zon2.colLabel') }), sel));
}
/** Everyone inside: on gives all the Safe area during danger, off puts their areas back (the threat peek and the Areas sheet). */
export function toggleInside(ctx) {
  const on = !insideOn(ctx.s);
  ctx.send({ t: 'area2', op: 'inside', on }, on ? t('zon2.insideOn') : t('zon2.insideOff'));
}
/** The Everyone inside switch row (the Areas sheet, and the Military tab under the alert: v0.9.0 W7-SHIP). */
export function insideToggle(ctx, act = 'area-inside') {
  const s = ctx.s, inside = insideOn(s), safeN = areaCount(s, SAFE_ID);
  // v0.9.0 W7-SHIP: a real switch (the council's switch row), with its help line under the label
  const tog = h('button.ec-row.ec-toggle.ec-swrow' + (inside ? '.on' : ''), { type: 'button', role: 'switch', 'aria-checked': inside ? 'true' : 'false', 'data-act': act },
    h('span.ec-row-n', null, t('zon2.inside'), h('span.ec-row-help', { text: inside ? t('zon2.insideNow') : safeN ? t('zon2.insideHelp') : t('zon2.insideRooms') })),
    h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(tog, () => { toggleInside(ctx); ctx.refreshSheet(); });
  return tog;
}
/** The Areas sheet. */
export function openAreas(ctx) {
  const ui = { rename: 0 };
  ctx.openSheet(t('zon2.title'), (el) => areasSheet(el, ctx, ui), { push: true });
}
function areasSheet(el, ctx, ui) {
  const s = ctx.s, list = areaList(s);
  el.append(h('p.ec-note', { text: t('zon2.intro') }));
  el.append(insideToggle(ctx));
  el.append(secHead('map', t('zon2.areas'), { count: list.length }));
  for (const a of list) {
    const n = areaCount(s, a.id), tint = AREA_TINT[a.id] || AREA_TINT[1];
    const row = h('div.ec-area-card', { role: 'group', 'aria-label': areaName(a) },
      h('div.ec-area-head', null, h('span.ec-area-sw', { style: { background: tint[0], borderColor: tint[1] } }),
        h('b.ec-area-n', { text: areaName(a) }), h('span.ec-row-s', { text: n ? t('zon2.tiles', { n }) : t('zon2.empty') })));
    if (ui.rename === a.id) {
      const inp = h('input.ec-input.ec-area-name', { type: 'text', value: areaName(a), maxLength: '24', 'aria-label': t('zon2.rename'), 'data-act': 'area-name-input' });
      const ok = h('button.ec-act', { type: 'button', 'data-act': 'area-name-ok', text: t('zon2.save') });
      onTap(ok, () => { ctx.send({ t: 'area2', op: 'rename', id: a.id, name: inp.value.slice(0, 24) }); ui.rename = 0; ctx.refreshSheet(); });
      row.append(h('div.ec-area-acts', null, inp, ok));
    } else {
      const act = (label, key, fn, dis = false) => { const b = h('button.ec-act.ec-area-b', { type: 'button', 'data-act': 'area-' + key + '-' + a.id, text: label, disabled: dis }); onTap(b, fn); return b; };
      row.append(h('div.ec-area-acts', null,
        act(t('zon2.paint'), 'paint', () => { ctx.closeSheet(); ctx.startTool({ kind: 'area', area: a.id }); }),
        act(t('zon2.erase'), 'erase', () => { ctx.closeSheet(); ctx.startTool({ kind: 'area', area: a.id, erase: true }); }, !n),
        act(t('zon2.rename'), 'rename', () => { ui.rename = a.id; ctx.refreshSheet(); }),
        a.kind === 'custom' ? act(t('zon2.delete'), 'delete', () => { ctx.send({ t: 'area2', op: 'delete', id: a.id }, t('zon2.deleted', { name: areaName(a) })); ctx.refreshSheet(); })
          : act(t('zon2.clear'), 'clear', () => { ctx.send({ t: 'area2', op: 'clear', id: a.id }); ctx.refreshSheet(); }, !n)));
    }
    el.append(row);
  }
  if (list.length < AREA_MAX) {
    const add = h('button.ec-act.ec-wide', { type: 'button', 'data-act': 'area-new', text: t('zon2.new') });
    onTap(add, () => { ctx.send({ t: 'area2', op: 'new' }); ctx.refreshSheet(); });
    el.append(add);
  }
  // colonists: everyone at once, then one compact row each
  const cols = s.col.filter((c) => !(c.hp && c.hp.dead));
  el.append(secHead('pop', t('zon2.colonists'), { count: cols.length, help: t('zon2.colHelp') }));
  if (cols.length) {
    el.append(h('div.ec-bill-line.ec-area-row', null, h('span', { text: t('zon2.everyone') }),
      areaPick(s, 'area-all', t('zon2.everyone'), -1, (id) => { ctx.send({ t: 'area2', op: 'assign', id, colIds: cols.slice(0, 200).map((c) => c.id) }); ctx.refreshSheet(); })));
    for (const c of cols) {
      el.append(h('div.ec-bill-line.ec-area-row', null, h('span.ec-area-who', { text: c.name }),
        areaPick(s, 'area-col-' + c.id, c.name, c.area || 0, (id) => { ctx.send({ t: 'area2', op: 'assign', id, colIds: [c.id] }); ctx.refreshSheet(); })));
    }
  }
  // tame animals: pen groups, then the animals outside pens
  const rec = areasRec(s), pens = s.zones.filter((z) => z.type === 'pen'), free = s.anim.filter((a) => a.tame && (a.pen === null || a.pen === undefined));
  if (pens.length || free.length) {
    el.append(secHead('gate', t('zon2.animals'), { help: t('zon2.animHelp') }));
    for (const z of pens) {
      el.append(h('div.ec-bill-line.ec-area-row', null, h('span.ec-area-who', { text: t('zon2.penGroup', { name: z.name || t('zonesui.pen') }) }),
        areaPick(s, 'area-pen-' + z.id, z.name || t('zonesui.pen'), rec ? rec.pen[String(z.id)] || 0 : 0, (id) => { ctx.send({ t: 'area2', op: 'pen', id, zoneId: z.id }); ctx.refreshSheet(); })));
    }
    for (const a of free.slice(0, 60)) {
      const nm = a.name || (def('animal', a.kind) || { name: a.kind }).name;
      el.append(h('div.ec-bill-line.ec-area-row', null, h('span.ec-area-who', { text: nm }),
        areaPick(s, 'area-anim-' + a.id, nm, rec ? rec.anim[String(a.id)] || 0 : 0, (id) => { ctx.send({ t: 'area2', op: 'animal', id, animal: a.id }); ctx.refreshSheet(); })));
    }
  }
}

// ---- The full stockpile filter (AREAS2) ----------------------------------------------------------------------------
/** Filter keys the old sends dropped (excluded categories, kinds, freshness): kept by every send while AREAS2 is on. */
function keepExtra(f) {
  if (!areas2On() || !f) return {};
  const o = {};
  for (const k of ['x', 'k', 'xk']) if (f[k] && f[k].length) o[k] = f[k].slice();
  if (f.fr) o.fr = f.fr;
  return o;
}
const ALL_KEEP = ['raw', 'materials', 'food', 'medicine', 'apparel', 'weapons', 'armour', 'tools', 'furniture', 'art', 'gems', 'coins', 'goods', 'stone', 'corpses'];
/** Quick presets (zon2): a filter each; the zone keeps its priority. */
export const QUICK = Object.freeze([
  { id: 'food', icon: 'food', cats: ['food'] }, { id: 'stone', icon: 'stone', cats: ['stone', 'blocks'] }, { id: 'wood', icon: 'wood', cats: ['wood'] },
  { id: 'weapons', icon: 'sword', cats: ['weapons'] }, { id: 'everything', icon: 'crate', cats: ALL_KEEP },
]);
let CLIP = null;   // the copied filter and priority (UI memory for this page, never saved)
function quickFilter(el, ctx, z) {
  el.append(h('h3.ec-sub', { text: t('zon2.quick') }));
  const row = h('div.ec-chipset.ec-area-chips');
  const cur = [...z.filter.cats].sort().join(',');
  for (const p of QUICK) {
    const has = [...p.cats].filter((c) => !!def('itemCat', c)).sort().join(',') === cur && !z.filter.k && !z.filter.xk && !z.filter.x;
    const b = h('button.ec-tchip' + (has ? '.on' : ''), { type: 'button', 'aria-pressed': has ? 'true' : 'false', 'data-act': 'quick-' + p.id, text: t('zon2.preset.' + p.id) });
    onTap(b, () => { ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: p.cats.filter((c) => !!def('itemCat', c)), mats: [], q: [0, 6] } } }, `${z.name || t('zonesui.stockpile')}: ${t('zon2.preset.' + p.id)}.`); ctx.refreshSheet(); });
    row.append(b);
  }
  el.append(row);
  const copy = h('button.ec-act', { type: 'button', 'data-act': 'filter-copy', text: t('zon2.copy') });
  onTap(copy, () => { CLIP = { filter: JSON.parse(JSON.stringify(z.filter)), pri: z.pri, from: z.name || t('zonesui.stockpile') }; ctx.toast(t('zon2.copied', { name: CLIP.from })); ctx.refreshSheet(); });
  const paste = h('button.ec-act', { type: 'button', 'data-act': 'filter-paste', text: CLIP ? t('zon2.pasteFrom', { name: CLIP.from }) : t('zon2.paste'), disabled: !CLIP });
  onTap(paste, () => {
    if (!CLIP) return;
    const f = CLIP.filter;
    ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: f.cats.slice(), mats: (f.mats || []).slice(), q: (f.q || [0, 6]).slice(), ...keepExtra(f) }, pri: CLIP.pri } }, t('zon2.pasted'));
    ctx.refreshSheet();
  });
  el.append(h('div.ec-area-acts', null, copy, paste));
}
function sendFilter(ctx, z, patch) {
  const f = z.filter, nf = { cats: f.cats.slice(), mats: (f.mats || []).slice(), q: f.q.slice(), ...keepExtra(f), ...patch };
  for (const k of ['x', 'k', 'xk']) if (nf[k] && !nf[k].length) delete nf[k];
  if (!nf.fr) delete nf.fr;
  ctx.send({ t: 'zoneCfg', zoneId: z.id, patch: { filter: nf } });
  ctx.refreshSheet();
}
/** Does the zone's category list take kind k (before its kind lists)? */
const catTakes = (f, k) => { for (const c of catChain(categoryOf(k))) { if (f.x && f.x.includes(c)) return false; if (f.cats.includes(c)) return true; } return false; };
const kindOn = (f, k) => (f.xk && f.xk.includes(k) ? false : f.k && f.k.includes(k) ? true : catTakes(f, k));
function fullFilter(el, ctx, z, ui) {
  const s = ctx.s, f = z.filter;
  // item kinds of one category: chips that override the category (on: in k, off: in xk)
  el.append(secHead('crate', t('zon2.kinds'), { help: t('zon2.kindsHelp') }));
  const cats = all('itemCat');
  const kcat = ui.kcat && cats.some((c) => c.id === ui.kcat) ? ui.kcat : (f.cats[0] || 'raw');
  const sel = h('select.ec-gem-pick', { 'data-act': 'kinds-cat', 'aria-label': t('zon2.kinds') });
  for (const c of cats) { const o = h('option', { value: c.id, text: c.parent ? `${(def('itemCat', c.parent) || { name: '' }).name}: ${c.name}` : c.name }); if (c.id === kcat) o.selected = true; sel.append(o); }
  sel.addEventListener('change', () => { ui.kcat = sel.value; ctx.refreshSheet(); });
  el.append(sel);
  const kinds = all('item').filter((d) => d.cat && !d.hidden && catChain(d.cat).includes(kcat)).slice(0, 48);
  const chips = h('div.ec-chipset.ec-area-chips');
  for (const d of kinds) {
    const onK = kindOn(f, d.id);
    const b = h('button.ec-tchip' + (onK ? '.on' : ''), { type: 'button', 'aria-pressed': onK ? 'true' : 'false', 'data-act': 'kind-' + d.id, text: d.name });
    onTap(b, () => {
      const k = (f.k || []).filter((x) => x !== d.id), xk = (f.xk || []).filter((x) => x !== d.id);
      if (onK) { if (catTakes(f, d.id)) xk.push(d.id); } else if (!catTakes(f, d.id)) k.push(d.id);
      sendFilter(ctx, z, { k: k.sort(), xk: xk.sort() });
    });
    chips.append(b);
  }
  if (!kinds.length) chips.append(h('p.ec-note', { text: t('zon2.noKinds') }));
  el.append(chips);
  // materials: Any, or the materials of goods in the hold this filter takes (and the ones already chosen)
  el.append(secHead('stone', t('zon2.mats'), { help: t('zon2.matsHelp') }));
  const seen = new Set(f.mats || []);
  for (const it of s.items) { if (seen.size >= 30) break; if (it && it.m && catTakes({ cats: f.cats, x: f.x }, it.k)) seen.add(it.m); }
  const mrow = h('div.ec-chipset.ec-area-chips');
  const anyB = h('button.ec-tchip' + (!(f.mats || []).length ? '.on' : ''), { type: 'button', 'data-act': 'mat-any', text: t('zon2.anyMat') });
  onTap(anyB, () => sendFilter(ctx, z, { mats: [] }));
  mrow.append(anyB);
  for (const m of [...seen].sort()) {
    const md = def('material', m);
    if (!md) continue;
    const onM = (f.mats || []).includes(m);
    const b = h('button.ec-tchip' + (onM ? '.on' : ''), { type: 'button', 'aria-pressed': onM ? 'true' : 'false', 'data-act': 'mat-' + m, text: md.name });
    onTap(b, () => sendFilter(ctx, z, { mats: onM ? f.mats.filter((x) => x !== m) : [...(f.mats || []), m].sort() }));
    mrow.append(b);
  }
  el.append(mrow);
  // freshness
  el.append(secHead('food', t('zon2.freshHead'), { help: t('zon2.freshHelp') }));
  const seg = h('div.ec-seg', { role: 'radiogroup', 'aria-label': t('zon2.freshHead') });
  for (const [v, key] of [[0, 'any'], [1, 'fresh'], [2, 'old']]) {
    const on = (f.fr | 0) === v;
    const b = h('button.ec-seg-b' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'fresh-' + key, text: t('zon2.fresh.' + key) });
    onTap(b, () => sendFilter(ctx, z, { fr: v }));
    seg.append(b);
  }
  el.append(seg);
}

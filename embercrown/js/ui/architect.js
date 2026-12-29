// Build menu, the Architect (owner I; doc 10.3, 10.11; W1.4 compact cards, EMBERCROWN-WORLD.md 8.1). A horizontally
// scrolling strip of icon-and-label tabs, each a 2-column grid of one-line cards: art, name, cost line, tier badge.
// Tabs (10.3 order): Rooms (the stamps and the saved rooms), Structure, Housing, Storage, Farm,
// Workshops, Furniture, Defence, Light, Utility, Civic (Monuments and Charter arrive in Stage 3).
// Menus show what this build of the game offers (availableIn(def, STAGE), stage.js and schema.js); a
// card the colony cannot place yet stays visible, greyed, with its reason in one line ("Needs
// Smelting (research)", "Needs the Hamlet tier", K's research.lockedWhy). Tapping a card starts its
// tool (toolbar.js). Zones (stockpile, grow, pen, burial, dump) live in the Zones menu, not here.
import { h, onTap, icon } from './kit.js';
import { all, structDef, hasFlag, def } from '../game/core/content.js';
import { availableIn } from '../data/schema.js';
import { costText } from '../game/tools/place.js';
import { stampDefs } from '../game/tools/stamp.js';
import { lockedWhy as researchLocked, hasTech } from '../game/colony/research.js';
import { defThumb, buildThumb, itemThumb } from './thumbs.js';
import { heroCard, pill } from './widgets.js';
import { t, list, t as $t } from './strings.js';

import { STAGE } from './stage.js';
import { bridges2On } from '../game/tools/bridgetool.js';   // v0.8 BRG (and ?bridges2=1)
import { DECK_DEFS } from '../game/world/pass.js';   // v0.8 BRG
import { lights2On } from '../game/world/fuel.js';   // v0.8 LIT
import '../game/tools/wallmount.js';   // v0.8 LIT: ?lights2=1
import { engrave2On } from '../game/work/engrave.js';   // v0.8 ENG (and ?engrave2=1)
import { isMachineDef, setupCards } from './mechui.js';   // v0.10.1 MUI: the Machines group
import { flowSetupCards, flowHidden } from './flowui.js';   // v0.10.2 FUI: pipes, steam and air
import { isModernDef, modernShown, modernPage } from './modernui.js';   // v0.11.0 MUI: the group 'Modern'
export { STAGE };
const notZone = (d) => d.kind !== 'zone' && d.kind !== 'designation';
/** Build tabs (doc 10.3 order); each picks its defs. */
export const BUILD_TABS = Object.freeze([
  { id: 'rooms', label: $t('architect.rooms'), icon: 'rooms', help: $t('architect.aWholeRoomIn') },
  { id: 'structure', label: $t('architect.structure'), icon: 'wall', pick: (d) => d.cat === 'walls', help: 'Walls, doors, floors and supports. A roof needs support within 4 tiles.' },
  { id: 'housing', label: $t('architect.housing'), icon: 'bed', pick: (d) => d.cat === 'housing' && !hasFlag(d, 'light'), help: $t('architect.bedsAndHutsA') },
  { id: 'storage', label: $t('architect.storage'), icon: 'crate', pick: (d) => d.cat === 'storage' && notZone(d), help: $t('architect.shelvesAndRacksHold') },
  { id: 'farm', label: $t('architect.farm'), icon: 'farm', pick: (d) => d.cat === 'farming' && notZone(d), help: $t('architect.fieldsFencesCoopsAnd') },
  { id: 'workshops', label: $t('architect.workshops'), icon: 'hammer', pick: (d) => d.cat === 'workshops', help: $t('architect.benchesMakeWhatTheir') },
  { id: 'furniture', label: $t('architect.furniture'), icon: 'chair', pick: (d) => d.cat === 'civic' && d.kind === 'furniture', help: $t('architect.tablesChairsStatuesAnd') },
  { id: 'defence', label: $t('architect.defence'), icon: 'shield', pick: (d) => d.cat === 'defence' && !hasFlag(d, 'light'), help: 'Traps, towers, barricades and the ballista. Hostiles break walls; towers warn earlier.' },
  // v0.8 LIT: wall lights (mount 'wall', js/data/lights2.js) are listed while LIGHTS2 is on, with the no-fuel help line
  { id: 'light', label: $t('architect.light'), icon: 'flame', pick: (d) => hasFlag(d, 'light') && d.cat !== 'workshops' && !hasFlag(d, 'start') && (!d.mount || lights2On()), get help() { return lights2On() ? $t('lit2.menuHelp') : $t('architect.theHollowHateLight'); } },
  { id: 'machines', label: $t('mech2.tab'), icon: 'mach.lever', pick: (d) => d.cat === 'utility' && isMachineDef(d), help: $t('mech2.tabHelp') },   // v0.10.1
  { id: 'utility', label: $t('architect.utility'), icon: 'gear', pick: (d) => d.cat === 'utility' && !isMachineDef(d) && notZone(d) && !hasFlag(d, 'start') && !hasFlag(d, 'light'), help: $t('architect.wellsGravesLeversPlates') },
  { id: 'civic', label: $t('architect.civic'), icon: 'house', pick: (d) => d.cat === 'civic' && d.kind !== 'furniture' && notZone(d) && !hasFlag(d, 'light'), help: $t('architect.shrinesTavernsTheTrade') },
]);
/** Card icons by def id or flag (icons.js and kit.js glyphs). */
const DEF_ICON = { wall: 'wall', door: 'door', f_planks: 'floor', f_flag: 'floor', f_brick: 'floor', f_carpet: 'floor', road: 'floor', bridge: 'floor', prop: 'prop', pillar: 'pillar', bed: 'bed', table: 'table', chair: 'chair',
  carpenter: 'saw', mason: 'hammer', sconce: 'flame', campfire: 'flame', brazier: 'brazier', lantern: 'flame', beacon: 'beacon', tower: 'tower', stonetower: 'tower', platform: 'tower',
  gate: 'gate', fencegate: 'gate', liftbridge: 'gate', floodgate: 'gate', fence: 'gate', palisade: 'wall', rwall: 'wall', embrasure: 'wall', stonedoor: 'door', shelf: 'crate', granary: 'crate', barrelrack: 'crate', strongbox: 'lock',
  weaponrack: 'sword', icehouse: 'crate', farm: 'farm', planter: 'farm', mushbed: 'farm', scarecrow: 'farm', coop: 'farm', barn: 'house', trough: 'farm', beehive: 'farm', huntstand: 'eye', fisher: 'farm',
  grave: 'skull', crypt: 'skull', sarcophagus: 'skull', burialurn: 'skull', well: 'gear', lever: 'gear', plate: 'gear', waystone: 'relic', shrine: 'shrine', temple: 'shrine', tradepost: 'merchant', tavern: 'house', dicetable: 'dice',
  stage: 'banner', banner: 'banner', statue: 'relic', bigstatue: 'relic', tapestry: 'banner', infirmary: 'heart', surgery: 'heart', memorial: 'relic', observatory: 'eye', arena: 'sword',
  hut: 'house', longhouse: 'house', stonehouse: 'house', barracks: 'barracks', spiketrap: 'trap', deadfall: 'trap', emberpit: 'flame', ballista: 'tower', barricade: 'wall', alarmbell: 'alert', wardstone: 'relic',
  study: 'book', scriptorium: 'book', trainingyard: 'sword', quarry: 'quarry', woodyard: 'lumber', bellows: 'flame', headframe: 'pick', waterwheel: 'gear', hearthfire: 'flame', hearth: 'flame',
  heat_vent: 'flame', padded_door: 'door', draft_curtain: 'door', panel_wall: 'wall' };   // v0.9.7 HEAT
const STAMP_ICON = { guestbunks: 'bed', bedroom: 'bed', workshop: 'hammer', store: 'crate', plain: 'rooms', dorm: 'bed', dining: 'table', infirmary: 'heart', barracks: 'shield', kitchen: 'flame',
  storeroom: 'crate', foodstore: 'food', cellar: 'crate', shrine: 'shrine' };
export const defIcon = (d) => { const ic = DEF_ICON[d.id] || (d.mount ? 'flame' : null) || (hasFlag(d, 'wall') ? 'wall' : hasFlag(d, 'trap') ? 'skull' : d.kind === 'furniture' ? 'chair' : 'hammer'); return ic === 'trap' ? 'skull' : ic; };
const STAMP_TEXT = {
  bedroom: $t('architect.wallsADoorFloor'), workshop: $t('architect.wallsADoorFloor2'), store: $t('architect.wallsADoorFloor3'), plain: $t('architect.wallsADoorAnd'),
  dining: $t('architect.tablesAndChairsFor'), kitchen: $t('architect.aCampfireToCook'), barracks: $t('architect.aBunkPer8'), storeroom: $t('architect.aStockpileAndShelves'), foodstore: $t('architect.aFoodStockpile'),
  infirmary: $t('architect.infirmaryBedsForThe'), cellar: 'Casks; best underground.', shrine: $t('architect.aShrineForFaith'),
  guestbunks: $t('architect.guestBunks'), embassy: $t('architect.embassy'),
};
/** What a room comes with, in a word or two: the line on its card (the whole sentence is said when the card is held down). */
const STAMP_SUB = {
  bedroom: $t('architect.sub.bed'), workshop: $t('architect.sub.bench'), store: $t('architect.sub.stockpile'), plain: $t('architect.sub.empty'), dining: $t('architect.sub.tables'),
  kitchen: $t('architect.sub.campfire'), barracks: $t('architect.sub.bunks'), storeroom: $t('architect.sub.shelves'), foodstore: $t('architect.sub.food'), infirmary: $t('architect.sub.sickBeds'),
  cellar: $t('architect.sub.casks'), shrine: $t('architect.sub.shrine'), guestbunks: $t('architect.sub.bunks'), embassy: $t('architect.sub.seat'),
};

/** Defs on a Build tab, in data order (available in this build, never zones, designations or a start-only def). */
export function tabDefs(tab) {
  const t = BUILD_TABS.find((x) => x.id === tab);
  if (!t || !t.pick) return [];
  return all('structure').filter((d) => availableIn(d, STAGE) && d.kind !== 'zone' && d.kind !== 'designation' && !hasFlag(d, 'start') && !DECK_DEFS.has(d.id) && !flowHidden(d) && !isModernDef(d) && t.pick(d));   // v0.8 BRG: decks come from the Bridge tool; v0.11.0 MUI: the nine stand in their own group (Machines > Modern)
}

/**
 * Why a def is locked for this colony, or null: the tier first, then the research (K's gates; the
 * place command refuses the same defs). Short and capitalised for the card line.
 */
export function lockedWhy(s, d) {
  const tiers = all('tier');
  if (d.tier && tiers.length) {
    const need = tiers.findIndex((x) => x.id === d.tier);
    if (need > (s.colony.tier | 0)) return $t('architect.needs', { v1: tiers[need].name });
  }
  if (STAGE !== '1a' && STAGE !== '1b' && d.tech) {
    const why = researchLocked(s, d);
    if (why) { const t = def('tech', d.tech); return $t('architect.needsResearch', { v1: t ? t.name : d.tech }); }
  }
  return null;
}
/** The tier badge of a def ("Hamlet") when it is above Camp. */
const tierBadge = (d) => { if (!d.tier || d.tier === 'camp') return null; const t = def('tier', d.tier); return t ? t.name : null; };

/** True on the first visit to `key` on this device (marks it seen): the shared "ec2.seen." keys of the sheet engine. */
const SEEN = 'ec2.seen.';
const seenNow = new Set();
function firstVisit(key) {
  if (seenNow.has(key)) return false;
  seenNow.add(key);
  let v = null;
  try { v = localStorage.getItem(SEEN + key); } catch (_) { v = null; }
  if (v) return false;
  try { localStorage.setItem(SEEN + key, '1'); } catch (_) { /* private mode: this session remembers */ }
  return true;
}

/**
 * Fill the Build panel (W1.4, EMBERCROWN-WORLD.md 8.1 slot 1, 11 item 9). ctx: { s, isLand(), startTool(spec),
 * toast(text) }; state: { tab, later } (kept by the shell between openings, so the last tab stays chosen).
 * Compact cards: the art, a one-line name (ellipsis) and a cost line; the description on long-press. The
 * tab's paragraph shows on its first visit only, then behind the panel's "?". Cards the hold cannot place
 * yet collapse into one "More later (N)" row that names the reasons; a tap there lists them.
 */
export function buildPanel(el, ctx, state) {
  const strip = h('div.ec-strip.ec-bstrip', { role: 'tablist', 'aria-label': t('build.tabs') });
  const grid = h('div.ec-grid.ec-bgrid.ec-bgrid2', { role: 'tabpanel' });
  const show = (id, keepLater = false) => {
    if (!keepLater && state.tab !== id) { state.later = false; state.info = null; }
    state.tab = id;
    for (const b of strip.children) { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    while (grid.firstChild) grid.removeChild(grid.firstChild);
    const tb = BUILD_TABS.find((x) => x.id === id);
    if (tb && tb.help && firstVisit('build.' + id)) grid.append(h('p.ec-note.ec-span.ec-help-line', { text: tb.help }));
    let shut = [];
    const info = (d) => { state.info = d.id; show(id, true); const pn = grid.closest('.ec-panel'); if (pn) pn.scrollTop = 0; };
    const sel = state.info ? structDef(state.info) : null;
    if (sel && id !== 'rooms' && tabDefs(id).includes(sel)) grid.append(infoCard(ctx, sel, () => { state.info = null; show(id, true); }));
    // v0.11.0 MUI: Machines has two pages once electricity is well begun: 'Gears and pipes' and 'Modern'
    const five = id === 'machines' && modernShown(ctx.s);
    if (five) grid.append(h('div.ec-seg.ec-span', { role: 'group', 'aria-label': t('modern.group') }, ...[['old', 'modern.group.old'], ['new', 'modern.group.new']].map(([k, key]) => { const on = (state.age || 'old') === k, x = h('button.ec-seg-b' + (on ? '.on' : ''), { type: 'button', 'data-act': 'build-age-' + k, 'aria-pressed': on ? 'true' : 'false', text: t(key) }); onTap(x, () => { state.age = k; state.info = null; show(id, true); }); return x; })));   // t-keys: modern.group.*
    if (five && state.age === 'new') { if (sel && isModernDef(sel)) grid.append(infoCard(ctx, sel, () => { state.info = null; show(id, true); })); grid.append(...modernPage(ctx, buildCard, info)); return; }
    if (id === 'machines') { const sc = setupCards(ctx, buildCard); sc.splice(sc.length - 1, 0, ...flowSetupCards(ctx, buildCard)); grid.append(...sc); }   // v0.10.1 MUI, v0.10.2 FUI (before the Parts head)
    if (id === 'rooms') shut = roomCards(grid, ctx);
    else {
      // cards the hold can place first; the locked ones collapse into "More later (N)"
      for (const d of tabDefs(id)) { if (lockedWhy(ctx.s, d)) shut.push(() => defCard(ctx, d, info)); else grid.append(defCard(ctx, d, info)); }
    }
    if (shut.length) laterRow(grid, ctx, state, shut, () => show(id, true));
    if (!grid.children.length) grid.append(h('p.ec-note', { text: t('build.empty') }));
  };
  for (const tb of BUILD_TABS) {
    if (tb.pick && !tabDefs(tb.id).length) continue;
    const b = h('button.ec-strip-tab', { type: 'button', role: 'tab', 'data-tab': tb.id, 'data-act': 'build-tab-' + tb.id }, h('span', { html: icon(tb.icon) }), h('span', { text: tb.label }));
    onTap(b, () => { show(tb.id); if (b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    strip.append(b);
  }
  el.append(strip, grid);
  show(state.tab || 'rooms', true);
  // the open tab stands in view when the panel opens on it
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { const on = strip.querySelector('.on'); if (on && on.offsetLeft + on.offsetWidth > strip.clientWidth - 22) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2; });
}

/**
 * "More later (N)": one row for the cards the hold cannot place yet, naming their reasons; a tap lists the
 * cards (greyed, each with its reason) and a second tap folds them again. make: [() => card].
 */
function laterRow(grid, ctx, state, make, redraw) {
  const cards = make.map((f) => f());
  const why = [...new Set(cards.map((c) => c.dataset.why).filter(Boolean))];
  const open = !!state.later;
  const b = h('button.ec-row.ec-span.ec-later', { type: 'button', 'data-act': 'build-later', 'aria-expanded': open ? 'true' : 'false' },
    h('span.ec-row-n', null, t('build.later', { n: cards.length }), h('span.ec-row-help', { text: list(why, 3) })),
    h('span.ec-later-ic', { html: icon(open ? 'up' : 'chevDown') }));
  onTap(b, () => { state.later = !open; redraw(); });
  grid.append(b);
  if (open) grid.append(...cards);
}

/** The Orders and Zones card (icon, name, sub line); build cards use buildCard below. */
export function card(label, ic, { sub = null, locked = null, act, onPick, toast, badge = null, thumb = undefined, pic: picture = null } = {}) {
  // build cards (thumb given, even null) show the item's pixel art in a well, its cost and a lock badge
  const art = thumb !== undefined;
  if (!art) {
    // v0.8.8: the Orders and Zones cards take the Build cards' form (an icon in a small well, the name, the line under it)
    const well = h('span.ec-bc-art', picture ? null : { html: icon(ic) }, picture);   // v0.12.3: or a picture (the crop picker)
    const line = locked || sub || '';
    const b = h('button.ec-card.ec-bc' + (locked ? '.locked' : ''), { type: 'button', 'data-act': act || 'card', 'aria-disabled': locked ? 'true' : null },
      well, h('span.ec-bc-t', null, h('span.ec-card-n', null, label, badge ? h('span.ec-tier', { text: badge }) : null),
        line ? h('span.' + (locked ? 'ec-card-why' : 'ec-card-sub'), { text: line }) : null));
    onTap(b, () => (locked ? toast && toast(`${label}: ${locked}`) : onPick && onPick()));
    return b;
  }
  const pic = h('span.ec-card-ic.ec-bcard-art', thumb ? null : { html: icon(ic) }, thumb || null);
  if (art && locked) pic.append(h('span.ec-bcard-lock', { html: icon('lock') }));
  const b = h('button.ec-card' + (art ? '.ec-bcard' : '') + (locked ? '.locked' : ''), { type: 'button', 'data-act': act || 'card', 'aria-disabled': locked ? 'true' : null },
    pic, h('span.ec-card-n', null, label, badge ? h('span.ec-tier', { text: badge }) : null),
    locked ? h('span.ec-card-why', { text: locked }) : sub ? h('span.ec-card-sub', { text: sub }) : null);
  onTap(b, () => (locked ? toast && toast(`${label}: ${locked}`) : onPick && onPick()));
  return b;
}

/** What stands in the hold now, by item and by item with its material: a Map 'block' -> n, 'ingot:iron' -> n. */
function haveOf(s) {
  const out = new Map(), add = (k, n) => out.set(k, (out.get(k) || 0) + n);
  for (const it of s.items) if (it && !it.f) { add(it.k, it.n); if (it.m) add(`${it.k}:${it.m}`, it.n); }
  return out;
}
let haveAt = { s: null, tick: -1, map: null };
/** The cost as small pictures of the goods with their numbers (a number the hold cannot pay now is red), or null: say it in words. */
function costChips(s, d) {
  if (!d || d.kind === 'zone') return null;
  const one = (k, n) => {
    const [id, mat] = k.split(':'), it = def('item', id) || all('item').find((x) => x.cat === id) || null, key = it ? (mat ? `${it.id}:${mat}` : it.id) : k;
    const pic = it ? itemThumb(it, 22, mat || null) : null, short = (haveAt.map.get(key) || 0) < n;
    return h('span.ec-cost' + (short ? '.short' : ''), null, pic || h('span.ec-cost-ic', { html: icon((it && it.icon) || 'crate') }), h('b', { text: String(n) }));
  };
  if (haveAt.s !== s || haveAt.tick !== s.tick) haveAt = { s, tick: s.tick, map: haveOf(s) };
  if (d.kind === 'furniture') {
    // made at a bench: the one the hold has, else the first that can make it (the words, and the card held down, name them all)
    const at = [...new Set(all('recipe').filter((r) => r.out.some((o) => o.k === (d.item || d.id))).map((r) => r.bench).flat())];
    if (!at.length) return null;
    const own = at.find((b) => s.bld.some((x) => x && x.def === b && x.st === 'done')), bd = structDef(own || at[0]);
    return [h('span.ec-cost.made' + (own ? '' : '.short'), null, h('span.ec-cost-ic', { html: icon('hammer') }), h('b', { text: bd ? bd.name.replace(/'s bench$/, '') : at[0] }))];
  }
  const tile = d.size && d.size[0] * d.size[1] === 1 && (hasFlag(d, 'wall') || hasFlag(d, 'floor')) ? [h('span.ec-cost-per', { text: t('build.perTile') })] : [];
  if (d.costByMat) return [...d.costByMat.flatMap((e, k) => [k ? h('span.ec-cost-per', { text: t('build.or') }) : null, one(e.cat, e.n)]).filter(Boolean), ...tile];
  const ks = Object.keys(d.cost || {}).sort();
  return ks.length ? [...ks.map((k) => one(k, d.cost[k])), ...tile] : null;
}
/** The card's picture for a def: large, on whole pixels, else the small one. */
const cardArt = (d) => (d ? buildThumb(d, ...(document.body.classList.contains('land') ? [88, 45] : [96, 54])) || defThumb(d, 44) : null);

/**
 * A build card: the item's own pixel art large on top, its name, then what it costs as small pictures of the goods.
 * (Before the look of the ages, 11 item 9:)
 * A compact build card (11 item 9): the item's pixel art in a small well, the name on one line (an ellipsis
 * past the width; the full name is the button's label), the cost line, a lock and its reason when locked.
 * Long-press: the description in a toast. o: { thumb, ic, cost (words), chips (cost nodes in their place), room (a stamp:
 * the picture stands in a walled room), locked, badge, act, text, onPick, toast }.
 */
export function buildCard(label, o) {
  const art = h('span.ec-bc-art' + (o.room ? '.room' : ''), o.thumb ? null : { html: icon(o.ic || 'hammer') }, o.thumb || null);
  if (o.locked) art.append(h('span.ec-bcard-lock', { html: icon('lock') }));
  const line = o.locked || [o.cost, o.badge].filter(Boolean).join(' \u00b7 ');
  const chips = !o.locked && o.chips && o.chips.length ? h('span.ec-costs', { 'aria-hidden': 'true' }, ...o.chips, o.badge ? h('span.ec-cost-per', { text: o.badge }) : null) : null;
  const b = h('button.ec-card.ec-bc.ec-bt' + (o.locked ? '.locked' : ''), { type: 'button', 'data-act': o.act, 'aria-disabled': o.locked ? 'true' : null,
    'aria-label': `${label}. ${line}`, 'data-why': o.locked || null },
  art, h('span.ec-bc-t', null, h('span.ec-card-n', { text: label }), chips || h('span.' + (o.locked ? 'ec-card-why' : 'ec-card-sub'), { text: line || ' ' })));
  const say = o.info || (() => o.toast && o.toast([label, o.text].filter(Boolean).join(': ') + (line ? ` (${line})` : '')));
  onTap(b, () => (o.locked ? o.toast && o.toast(`${label}: ${o.locked}`) : o.onPick && o.onPick()), { longpress: say });
  return b;
}

function defCard(ctx, d, info = null) {
  if (d.id === 'bridge' && bridges2On()) return bridgeCard(ctx);   // v0.8 BRG: the Bridge card starts the bridge tool
  return buildCard(d.name, { thumb: cardArt(d), chips: costChips(ctx.s, d), ic: defIcon(d), cost: [emberBadge(d) || siteBadge(d), costText(d)].filter(Boolean).join(' \u00b7 '), locked: lockedWhy(ctx.s, d), badge: tierBadge(d), act: 'build-' + d.id, text: d.text, toast: ctx.toast,
    info: info ? () => info(d) : null, onPick: () => ctx.startTool({ kind: 'place', def: d.id }) });
}
// ---- v0.8 BRG (bridges over water): while BRIDGES2 is on the Bridge card drags a whole bridge (js/game/tools/bridgetool.js) ----
function bridgeCard(ctx) {
  const d = structDef('bridge_wood');
  return buildCard(t('brg2.title'), { thumb: cardArt(d), ic: 'floor', cost: t('brg2.cardCost'), act: 'build-bridge', text: t('brg2.cardText'), toast: ctx.toast,
    onPick: () => ctx.startTool({ kind: 'bridge' }) });
}
/** The card held down (v0.7.0 menus): its art, what it does, cost, work, size, beauty and why it is locked, with Place and Close. */
function infoCard(ctx, d, close) {
  const locked = lockedWhy(ctx.s, d);
  const chips = [];
  for (const [k, n] of Object.entries(d.cost || {})) { const it = def('item', k.split(':')[0]); chips.push(pill(`${it ? it.name : k} ${n}`, 'brass')); }
  if (d.work) chips.push(pill(t('mx.bi.work', { n: d.work }), '', 'hammer'));
  if (d.size) chips.push(pill(`${d.size[0]} x ${d.size[1]}`, '', 'region'));
  if (d.beauty) chips.push(pill(t('mx.bi.beauty', { n: d.beauty }), 'good', 'nova'));
  if (d.comfort) chips.push(pill(t('mx.bi.comfort', { n: d.comfort }), 'good'));
  const tb = tierBadge(d);
  if (tb) chips.push(pill(tb, 'warn', 'crown'));
  if (emberBadge(d)) chips.push(pill(t('gem.nextToEmber'), 'warn', 'flame'), pill(t('gem.noFuel'), 'good'));   // v0.8 GEM
  if (siteBadge(d)) chips.push(pill(siteBadge(d), 'warn', 'map'));
  if (locked) chips.push(pill(locked, 'bad', 'lock'));
  const x = h('button.ec-act', { type: 'button', 'data-act': 'build-info-close', text: t('mx.bi.close') });
  onTap(x, close);
  const go = h('button.ec-act.primary', { type: 'button', 'data-act': 'build-info-place', text: t('mx.bi.place'), disabled: locked ? true : null });
  onTap(go, () => { if (!locked) ctx.startTool({ kind: 'place', def: d.id }); });
  return h('div.ec-span.ec-binfo', { role: 'region', 'aria-label': d.name }, heroCard({ art: defThumb(d, 52), ic: defIcon(d), title: d.name, sub: locked ? t('mx.bi.lockedSub') : t('mx.bi.readySub'), chips, text: d.text || null }), h('div.ec-peek-acts', null, x, go));
}

const STAMP_THUMB = Object.freeze({ workshop: 'carpenter', store: 'shelf', plain: 'door' });
/** The Rooms tab: the stamps (open ones in the grid; locked ones returned for "More later") and the copied rooms. */
function roomCards(grid, ctx) {
  const shut = [];
  for (const sd of stampDefs()) {
    if (sd.stage && !availableIn(sd, STAGE)) continue;
    // a stamp whose own furniture is still locked (the Infirmary's beds need Hamlet) is locked with
    // its reason (X 2.7 play-test: it built an empty "Hall" with no word why)
    let locked = null;
    for (const f of sd.furnish || []) { const fd = def('structure', f.def); if (fd && fd.kind !== 'zone' && (locked = lockedWhy(ctx.s, fd))) break; }
    // v0.8.7: a stamp with no furniture of its own shows the piece it is for (a bench, a shelf, a door), not an icon
    const main = (sd.furnish || []).map((f) => def('structure', f.def)).find((fd) => fd && fd.kind !== 'zone') || def('structure', STAMP_THUMB[sd.id]);
    const mk = () => buildCard(sd.name, { room: true, thumb: main ? buildThumb(main, 92, 44) || defThumb(main, 40) : null, ic: STAMP_ICON[sd.id] || 'rooms', cost: STAMP_SUB[sd.id] || STAMP_TEXT[sd.id] || t('build.stamp'), locked, act: 'stamp-' + sd.id,
      text: STAMP_TEXT[sd.id], toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'stamp', stamp: sd.id }) });
    if (locked) shut.push(mk); else grid.append(mk());
  }
  const tms = ctx.s.colony.templates;
  for (const tm of tms) {
    // what stands in it, the biggest piece first: its picture and names tell one copy from another
    const own = [...new Set(tm.cells.map((c) => c[2]))].map((id) => def('structure', id)).filter((d) => d && !hasFlag(d, 'wall') && !hasFlag(d, 'door')).sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1] || (b.work || 0) - (a.work || 0));
    const size = t('build.copied', { w: tm.w, h: tm.h });
    grid.append(buildCard(tm.name, { room: true, thumb: own.length ? buildThumb(own[0], 92, 44) || defThumb(own[0], 40) : null, ic: 'copy', cost: own.length ? `${own.slice(0, 2).map((d) => d.name).join(', ')} \u00b7 ${size}` : size, act: 'paste-' + tm.id, toast: ctx.toast, onPick: () => ctx.startTool({ kind: 'paste', templateId: tm.id }) }));
  }
  if (!tms.length) grid.append(h('p.ec-note.ec-span.ec-bc-note', { text: t('build.copyHint') }));
  return shut;
}

/** Orders menu (10.3): each is a tool. */
export const ORDERS = Object.freeze([
  { id: 'mine', label: $t('architect.mine'), icon: 'pick', tool: { kind: 'rect', id: 'mine' } },
  { id: 'carve', label: $t('architect.carveHall'), icon: 'carve', tool: { kind: 'carve' } },
  { id: 'chop', label: $t('architect.chop'), icon: 'axe', tool: { kind: 'rect', id: 'chop' } },
  { id: 'harvest', label: $t('architect.harvest'), icon: 'farm', tool: { kind: 'rect', id: 'harvest' }, stage: '2' },
  { id: 'roof', label: $t('roof.tool'), icon: 'ov.roof', tool: { kind: 'roof' } },   // v0.12.1 (js/ui/roofui.js)
  { id: 'haul', label: $t('architect.haul'), icon: 'wood', tool: { kind: 'pick', id: 'haul' } },
  { id: 'hunt', label: $t('architect.hunt'), icon: 'sword', tool: { kind: 'pick', id: 'hunt' }, stage: '2' },
  { id: 'tame', label: $t('architect.tame'), icon: 'heart', tool: { kind: 'pick', id: 'tame' }, stage: '2' },
  { id: 'smooth', label: $t('architect.smooth'), icon: 'stone', tool: { kind: 'rect', id: 'smooth' }, stage: '2' },
  // v0.8 ENG: open while ENGRAVE2 is on (js/game/work/engrave.js, prospect.js; the tool in js/ui/engraveui.js)
  { id: 'engrave', label: $t('architect.engrave'), icon: 'hammer', locked: $t('architect.comesWithTheSculptor'), eng2: true, tool: { kind: 'engrave2', id: 'engrave' } },
  { id: 'prospect', label: $t('architect.prospect'), icon: 'eye', locked: $t('architect.comesWithTheSurvey'), eng2: true, tool: { kind: 'engrave2', id: 'prospect' } },
  // v0.9.7 W10-SHIP: mark flooded tiles for the bucket line (the flu2 command; js/ui/w10ui.js drainTool)
  { id: 'drain', label: $t('flu2.drain.label'), icon: 'ov.water', tool: { kind: 'drain2' } },
  { id: 'deconstruct', label: $t('architect.deconstruct'), icon: 'trash', tool: { kind: 'rect', id: 'deconstruct' } },
  { id: 'forbid', label: $t('architect.forbidAllow'), icon: 'lock', tool: { kind: 'rect', id: 'forbid' } },
  { id: 'cancel', label: $t('architect.cancel'), icon: 'x', tool: { kind: 'rect', id: 'cancel' } },
]);
/** Stage Z1 (EMBERCROWN-FORTRESS.md 4.4): the level orders, next to Mine and Carve hall on a map with levels. */
export const LEVEL_ORDERS = Object.freeze([
  { id: 'stairs', label: $t('architect.stairs'), icon: 'stairs', tool: { kind: 'vert', id: 'stairs' } },
  { id: 'ramp', label: $t('architect.ramp'), icon: 'ramp', tool: { kind: 'vert', id: 'ramp' } },
  { id: 'channel', label: $t('architect.channel'), icon: 'channel', tool: { kind: 'vert', id: 'channel' } },
  { id: 'removestairs', label: $t('architect.removeStairs'), icon: 'minus', tool: { kind: 'vert', id: 'removestairs' } },
  { id: 'blast', label: $t('architect.blast'), icon: 'flame', tool: { kind: 'vert', id: 'blast' } },
]);
/** The Orders list for this colony: with levels, Stairs beside Mine (first row, both orientations), then Chop and Harvest
 *  (v0.9.9: the everyday orders, and the coach's first step, were below the fold behind four level orders), then Carve
 *  hall, Channel, Ramp, Remove stairs. */
export const ordersFor = (deep, blast = false) => (deep ? [ORDERS[0], LEVEL_ORDERS[0], ORDERS[2], ORDERS[3], ORDERS[1], LEVEL_ORDERS[2], LEVEL_ORDERS[1], LEVEL_ORDERS[3], ...(blast ? [LEVEL_ORDERS[4]] : []), ...ORDERS.slice(4)] : ORDERS);
const ORDER_SUB = { stairs: $t('architect.tapAStairDown'), ramp: $t('architect.joinsALevelTo'), channel: $t('architect.opensAFloorTo'), removestairs: $t('architect.stairOrRampTo'), blast: $t('architect.blastSub'), mine: $t('architect.dragOverRock'), carve: $t('architect.aHallWithIts'), chop: $t('architect.dragOverTrees'), harvest: $t('architect.ripeCropsAndWild'), haul: $t('architect.tapAStackCarried'),
  hunt: $t('architect.tapAnAnimalMeat'), tame: $t('architect.tapAnAnimalInto'), smooth: $t('architect.smoothStoneWallsAnd'), cancel: $t('architect.clearMarksAndPlans'),
  deconstruct: $t('architect.takeStructuresDown'), forbid: $t('architect.keepItemsUntouched'),
  engrave: $t('eng2.sub.engrave'), prospect: $t('eng2.sub.prospect'),   // v0.8 ENG
  drain: $t('w10.drain.sub'), roof: $t('roof.sub') };   // v0.9.7
const ORDER_LATER = { harvest: $t('architect.comesWithFarming'), hunt: $t('architect.comesWithAnimals'), tame: $t('architect.comesWithAnimals'), smooth: $t('architect.comesWithStoneworking') };
export function ordersPanel(el, ctx) {
  const grid = h('div.ec-grid');
  grid.append(h('p.ec-note.ec-span.ec-help-line', { text: $t('architect.ordersMarkWorkColonists') }));
  // Recent (4.4 tap budgets): the last Orders tool, with its settings (long-press Orders opens it too)
  const rec = ctx.ui && ctx.ui.recentOrder ? ordersFor(!!ctx.deep, !!ctx.s && hasTech(ctx.s, 'blasting')).find((o) => o.tool && o.tool.kind === ctx.ui.recentOrder.kind && o.tool.id === ctx.ui.recentOrder.id) : null;
  if (rec) grid.append(card($t('architect.again', { label: rec.label }), rec.icon, { sub: $t('architect.theLastOrder'), act: 'order-recent', toast: ctx.toast, onPick: () => ctx.startTool(ctx.ui.recentOrder) }));
  for (const o of ordersFor(!!ctx.deep, !!ctx.s && hasTech(ctx.s, 'blasting'))) {
    const later = o.stage && !availableIn(o, STAGE) ? ORDER_LATER[o.id] || $t('architect.comesLater') : null;
    const lock = o.eng2 && engrave2On() ? null : o.locked;   // v0.8 ENG: Engrave and Prospect open with ENGRAVE2
    grid.append(card(o.label, o.icon, { sub: ORDER_SUB[o.id], locked: lock || later, act: 'order-' + o.id, toast: ctx.toast, onPick: () => ctx.startTool(o.tool) }));
  }
  el.append(grid);
}

// ---- v0.8 GEM (gems and magma; docs/FEATURES-v08.md F3) ----
// A structure that must stand next to an ember pool (the magma smelter, kiln and glass furnace: needs 'emberPool') says so
// on its card ("Next to an ember pool", ahead of the cost) and on its info card with "No fuel". Placing it
// elsewhere: the ghost is red with the same reason (js/game/work/addons.js emberPlaceWhy through the place check).
const emberBadge = (d) => (d && d.needs && d.needs.includes('emberPool') ? t('gem.nextToEmber') : null);
// v0.12.0: the same for what lives off the land beside it (addons.js sitePlaceWhy).
const SITE = { riverEdge: () => t('gem.byWater'), shore: () => t('gem.byShore'), rockFace: () => t('gem.byRock') };
const siteBadge = (d) => { const k = d && d.needs ? d.needs.find((n) => SITE[n]) : null; return k ? SITE[k]() : null; };

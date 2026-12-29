// Full sheets (owner I; doc 10.1 "Full sheet", 10.3, 10.5, 10.8; EMBERCROWN-WORLD.md 8.1 G21, 8.4 G22).
// The sheet engine (W1.2, createSheets below): one sheet at a time; a sub-screen pushes inside it with a back
// arrow and a breadcrumb ("Hold / Offices") and never opens a second sheet; two detents in portrait, medium
// (about half the height, the map visible above) and large (full height under the top bar): a tap on the
// grabber (the whole head row) cycles them, a swipe down closes; in landscape the sheet is 48 % of the width
// at full height. A sheet's paragraph (opts.intro) shows on the first visit only, then sits behind "?". The
// shell hands the engine its hooks and moves the camera (hooks.cover) so the selection stays visible.
// Subjects: colonist (colonistui.js), building (bills, billsui.js; info; the room it stands in), zone
// (zonesui.js), animal, item and tile (details, the room). The Colony sheet lives in holdui.js; the Menu
// and Settings in menu.js and settingsui.js (re-exported here).
import { h, clear, onTap, icon } from './kit.js';
import { t as tx } from './strings.js';   // aliased: openSubjectSheet has a local t (the terrain)
import { def, structDef } from '../game/core/content.js';
import { TER_NAMES, TILE, idx } from '../game/core/grid.js';
import { colonistHeader, colonistTab, tabsFor } from './colonistui.js';
import { billsTab, benchRecipes } from './billsui.js';
import { zoneSheet } from './zonesui.js';
import { buildingStatus } from './peek.js';
import { openColony as colonySheet, COLONY_TABS as TABS } from './holdui.js';
import { roomInfo } from '../game/world/rooms.js';
import { feastWhy, mealsFree, mouths } from '../game/colony/feastday.js';
import { FIX } from '../game/core/schema.js';
import { secHead, tiles, pill, irow, heroCard, meter, empty, guideLink, openGuideAt, stripEdges } from './widgets.js';
import { defThumb, itemThumb, colonistThumb } from './thumbs.js';
import { itemSheet } from './iteminfo.js';
import { panelArticle } from './guideindex.js';
import { addonLines } from '../game/work/addons.js';
import { scholarLine, runGo } from './techtree.js';
import { keyBld } from '../game/work/jobs.js';
import { all as allDefs } from '../game/core/content.js';
import { farmUiOn, openAnimalSheet } from './animalsui.js';   // v0.8 W2-SHIP (glue): the animal sheet with its Role row
import { wsh2BuildingSection, wsh2RoomSection } from './workshop2ui.js';   // v0.9 WSH (WORKSHOP2 only)
import { remaining, needFilter } from '../game/work/construct.js';
import { frameWhy, needName } from './why.js';   // v0.9.6: what a frame waits for
import { roofRoomSection } from './roofui.js';   // v0.12.1
import { w10BuildingSection, w10RoomSection } from './w10ui.js';   // v0.9.7 W10-SHIP: fire modes, pump flow, room heat and air

// ---- the sheet engine ------------------------------------------------------------------------------------
const SEEN_KEY = 'ec2.seen.';
const seenNow = new Set();
/** True when the paragraph `key` was shown before (this device); marks it shown. UI memory, never sim state. */
export function seenBefore(key) {
  if (seenNow.has(key)) return true;
  seenNow.add(key);
  let v = null;
  try { v = localStorage.getItem(SEEN_KEY + key); } catch (_) { v = null; }
  if (v) return true;
  try { localStorage.setItem(SEEN_KEY + key, '1'); } catch (_) { /* private mode: this session remembers */ }
  return false;
}
/** Forget the shown paragraphs (Help > show the notes again; tests). */
export function resetSeen() {
  seenNow.clear();
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith(SEEN_KEY)) localStorage.removeItem(k); } } catch (_) { /* nothing stored */ }
}
/** The world point (world units) of a selection, for keeping it in view; null when it has none. */
export function selectionPoint(s, sel) {
  if (!s || !sel) return null;
  const ent = sel.kind === 'colonist' ? s.col.find((c) => c.id === sel.id) : sel.kind === 'animal' ? (s.anim || []).find((a) => a.id === sel.id) : null;
  if (ent) return { x: ent.x, y: ent.y };
  const b = sel.kind === 'building' ? s.bld[sel.id] : null;
  if (b) { const d = structDef(b.def) || {}, sz = d.size || [1, 1]; return { x: (b.x + sz[0] / 2) * TILE, y: (b.y + sz[1] / 2) * TILE }; }
  if (sel.x !== undefined && sel.y !== undefined) return { x: (sel.x + 0.5) * TILE, y: (sel.y + 0.5) * TILE };
  return null;
}

/**
 * The sheet engine on one element (the shell's section.ec-sheet). hooks (all optional):
 *   before()           an open is starting (close the panel, the context menu)
 *   shown(title)       the sheet shows `title` (after open, back, crumb)
 *   hidden(sync)       the sheet closed
 *   help(key)          a "?" button for sheets without an intro paragraph (help.js helpButton), or null
 *   land()             true in landscape (one full-height detent, no grabber)
 *   cover(rect|null)   the sheet's rect after any open, detent change or relayout (null when closed): the shell
 *                      insets the camera and keeps the selection visible
 * open(title, build(el, tab), opts): opts.tabs, opts.tab, opts.head() (a node under the head row),
 *   opts.push (or the older opts.back): a sub-screen of the sheet now open (breadcrumb, back arrow);
 *   opts.tabIcons: an icon name for each tab: picture tabs, as in the Build menu;
 *   opts.crumb: this screen's breadcrumb label (a string, or fn(tab)); default the title;
 *   opts.detent: 'medium' (default) or 'large'; a push keeps the detent unless it names one;
 *   opts.intro: { key, text } or a string: the paragraph shown on the first visit, then behind "?";
 *   opts.help: the help.js key of the "?" (sheets without an intro); opts.onClose().
 *   opts.guide (v0.8 ENC): the Guide article of this sheet: the intro paragraph ends in "More in the Guide", and a
 *   sheet without an intro gets a "?" that opens the Guide there (help.js helpButton keys still win for panels).
 */
export function createSheets(el, hooks = {}) {
  const stack = [];
  let cur = null, detent = 'medium';
  const land = () => !!(hooks.land && hooks.land());
  const crumbOf = (e) => { const c = e.opts.crumb; return typeof c === 'function' ? c(e.tab) || e.title : c || e.title; };
  // v0.8 ENC: the Guide article of a screen: its own opts.guide, else the one its title maps to (GUIDE.panels)
  const guideOf = (e) => e.opts.guide || panelArticle(e.title) || panelArticle(crumbOf(e));
  const introOf = (e) => { const x = e.opts.intro; if (!x) return null; return typeof x === 'string' ? { key: e.title.toLowerCase().replace(/\s+/g, '-'), text: x } : x; };
  el.setAttribute('role', 'dialog');
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) { e.preventDefault(); if (stack.length) back(); else close(); } });

  function open(title, build, opts = {}) {
    const push = !!(opts.push || opts.back) && !!cur;
    if (hooks.before) hooks.before();
    if (hooks.help) hooks.help(null);   // v0.8 ENC: points the shared Guide opener (widgets.js) at the shell's ctx
    if (push) { const b = el.querySelector('.ec-sheet-body'); cur.sy = b ? b.scrollTop : 0; stack.push(cur); }
    else {
      const closers = [cur, ...stack].map((x) => x && x.opts.onClose).filter(Boolean);
      stack.length = 0; cur = null;
      for (const f of closers) f();
    }
    if (!push || opts.detent) detent = opts.detent === 'large' ? 'large' : 'medium';
    cur = { title, build, opts, tab: opts.tab || (opts.tabs ? opts.tabs[0] : null), sy: 0, intro: false };
    const ii = introOf(cur);
    if (ii) cur.intro = !seenBefore(ii.key);
    show(false, 0);
  }
  function show(keep, sy) {
    render(keep, sy);
    el.hidden = false;
    applyDetent();
    litTab();   // a sheet opened at a tab past the strip's edge: only now, on the screen, can the strip slide to it
    if (hooks.shown) hooks.shown(cur.title);
    relayout();
  }
  function applyDetent() {
    el.dataset.detent = land() ? 'side' : detent;
    el.classList.toggle('tall', !land() && detent === 'large');
    const g = el.querySelector('.ec-sheet-head > .ec-grab');
    if (g) g.setAttribute('aria-label', detent === 'large' ? tx('sheet.shorter') : tx('sheet.taller'));
  }
  function setDetent(d) { if (!cur || land()) return; detent = d === 'large' ? 'large' : 'medium'; applyDetent(); relayout(); }
  /** The layout rect (offsets: the opening slide's transform is left out), then hooks.cover. */
  function relayout() {
    if (!cur) return;
    applyDetent();
    if (!hooks.cover) return;
    const left = el.offsetLeft, top = el.offsetTop, width = el.offsetWidth, height = el.offsetHeight;
    hooks.cover({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
  }

  function render(keep = true, sy0 = null) {
    if (!cur) return;
    const oldBody = el.querySelector('.ec-sheet-body'), oldStrip = el.querySelector('.ec-strip');
    const sy = sy0 !== null ? sy0 : keep && oldBody ? oldBody.scrollTop : 0, sx = keep && oldStrip ? oldStrip.scrollLeft : 0;
    clear(el);
    el.setAttribute('aria-label', cur.title);
    el.classList.toggle('main', !stack.length && !!cur.opts.tabs && typeof cur.opts.crumb === 'function');   // Hold, People, World: their picture tabs stand in the head row
    el.append(headRow());
    if (cur.opts.head) el.append(cur.opts.head());
    const bodyEl = h('div.ec-sheet-body');
    const ii = introOf(cur);
    const gid = guideOf(cur);
    if (ii && cur.intro) bodyEl.append(gid ? h('div.ec-sheet-intro', { role: 'note', 'data-intro': ii.key }, h('span', { text: ii.text }), guideLink(gid))
      : h('p.ec-sheet-intro', { role: 'note', 'data-intro': ii.key, text: ii.text }));
    if (cur.opts.tabs) {
      // more than 5 tabs: one scrolling row instead of 2 or 3 wrapped rows that leave the body a line or two (H-ui 10)
      const ics = cur.opts.tabIcons || null;
      const st = h('div.ec-strip' + (cur.opts.tabs.length > 5 ? '.many' : '') + (ics ? '.pics' : ''), { role: 'tablist' });
      cur.opts.tabs.forEach((n, k) => {
        const b = h('button.ec-strip-tab' + (n === cur.tab ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': n === cur.tab ? 'true' : 'false', 'data-tab': n, 'data-act': 'sheet-tab', text: ics ? null : n },
          ics ? h('span', { html: icon(ics[k] || 'info'), 'aria-hidden': 'true' }) : null, ics ? h('span', { text: n }) : null);
        onTap(b, () => setTab(n));
        st.append(b);
      });
      el.append(st, bodyEl);
      cur.build(bodyEl, cur.tab);
      st.scrollLeft = sx;
      if (!keep) litTab();
      stripEdges(st);
    } else { el.append(bodyEl); cur.build(bodyEl, null); }
    bodyEl.scrollTop = sy;
    applyDetent();
  }
  /** Slide the strip so that the tab on show stands in it. */
  function litTab() { const on = el.querySelector(':scope > .ec-strip .on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  /** Show another tab of the open screen (its strip; a link inside a tab). */
  function setTab(n) { if (!cur || !cur.opts.tabs || !cur.opts.tabs.includes(n)) return; cur.tab = n; if (!cur.introAsked) cur.intro = false; render(false); }
  /** The head row: the grabber under everything, back, the breadcrumb, "?" and close. */
  function headRow() {
    const row = h('div.ec-panel-head.ec-sheet-head');
    const grab = h('button.ec-grab', { type: 'button', 'data-act': 'sheet-detent', 'aria-label': tx('sheet.taller') }, h('i', { 'aria-hidden': 'true' }));
    grabGestures(grab);
    row.append(grab);
    if (stack.length) {
      const bk = h('button.ec-ibtn.ec-close', { type: 'button', 'data-act': 'sheet-back', 'aria-label': tx('sheet.backTo', { title: crumbOf(stack[stack.length - 1]) }), html: icon('back') });
      onTap(bk, () => back());
      row.append(bk);
    }
    // v0.8.8: the current page's title shows in full (it wraps to a second line before it is cut); the earlier levels
    // fold into one "..." crumb (back to the first page) and the parent's crumb, and the parent's crumb goes too when
    // the title needs its room (deep in the Guide every crumb was cut to a letter: "M... / G... / Altar of the An...")
    const nav = h('nav.ec-crumbs', { 'aria-label': tx('sheet.crumbs') });
    if (stack.length >= 2) {
      const more = h('button.ec-crumb.ec-crumb-more', { type: 'button', 'data-act': 'sheet-crumb', 'data-depth': '0', 'aria-label': tx('sheet.backTo', { title: crumbOf(stack[0]) }), text: '\u2026' });
      onTap(more, () => popTo(0));
      nav.append(more, h('span.ec-crumb-sep', { 'aria-hidden': 'true', text: '/' }));
    }
    let parent = null, psep = null;
    if (stack.length) {
      const i = stack.length - 1;
      parent = h('button.ec-crumb', { type: 'button', 'data-act': 'sheet-crumb', 'data-depth': String(i), text: crumbOf(stack[i]) });
      psep = h('span.ec-crumb-sep', { 'aria-hidden': 'true', text: '/' });
      onTap(parent, () => popTo(i));
      nav.append(parent, psep);
    }
    const title = h('h2', { text: stack.length ? crumbOf(cur) : cur.title });
    nav.append(title);
    if (parent) {
      // once laid out: the parent's crumb gives way when the title would wrap or the row overflows
      // (it stays while it shows its whole word or at least about six letters)
      const fit = () => {
        if (!parent.isConnected) return;
        const pw = parent.getBoundingClientRect().width, need = Math.min(parent.scrollWidth, 96);
        if (title.getBoundingClientRect().height > 40 || pw + 1 < need) { parent.remove(); psep.remove(); }
      };
      requestAnimationFrame(fit);
    }
    const x = h('button.ec-ibtn.ec-close', { type: 'button', 'data-act': 'close-sheet', 'aria-label': tx('sheet.close'), html: icon('x') });
    onTap(x, () => close());
    const ii = introOf(cur);
    let q = null;
    if (ii) {
      q = h('button.ec-ibtn.ec-help', { type: 'button', 'data-act': 'sheet-intro', 'aria-expanded': cur.intro ? 'true' : 'false', 'aria-label': tx('sheet.about', { title: cur.title }), text: '?' });
      onTap(q, () => { cur.intro = !cur.intro; cur.introAsked = cur.intro; render(true); });
    } else if (cur.opts.guide && !cur.opts.help) {
      const gid = cur.opts.guide;
      q = h('button.ec-ibtn.ec-help', { type: 'button', 'data-act': 'sheet-guide', 'data-guide': gid, 'aria-label': tx('sheet.about', { title: cur.title }), text: '?' });
      onTap(q, () => openGuideAt(gid));
    } else if (hooks.help) q = hooks.help(cur.opts.help || cur.title);
    row.append(nav, h('span.ec-head-r', null, q, x));
    return row;
  }
  /** Grabber: a tap cycles medium and large; a swipe up makes it large; a swipe down shrinks, then closes. */
  function grabGestures(grab) {
    let y0 = null, id = null;
    grab.addEventListener('pointerdown', (e) => { y0 = e.clientY; id = e.pointerId; try { grab.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } });
    grab.addEventListener('pointercancel', () => { y0 = null; });
    grab.addEventListener('pointerup', (e) => {
      if (y0 === null || e.pointerId !== id) return;
      const dy = e.clientY - y0; y0 = null;
      if (dy < -30) setDetent('large');
      else if (dy > 30) { if (detent === 'large') setDetent('medium'); else close(); }
      else if (Math.abs(dy) < 12) setDetent(detent === 'large' ? 'medium' : 'large');
    });
    grab.addEventListener('click', (e) => { if (e.detail === 0) setDetent(detent === 'large' ? 'medium' : 'large'); });   // keyboard
  }
  function back() { if (stack.length) popTo(stack.length - 1); else close(); }
  /** Back to the breadcrumb level i (0 = the sheet first opened). */
  function popTo(i) {
    if (!cur || i < 0 || i >= stack.length) return;
    const dropped = [cur, ...stack.slice(i + 1)];
    cur = stack[i]; stack.length = i;
    for (const e of dropped) if (e.opts.onClose) { const f = e.opts.onClose; e.opts.onClose = null; f(); }
    show(false, cur.sy || 0);
  }
  function close(sync = true) {
    if (!cur) return;
    const closers = [cur, ...stack].map((x) => x && x.opts.onClose).filter(Boolean);
    cur = null; stack.length = 0; el.hidden = true;
    for (const f of closers) f();
    if (hooks.cover) hooks.cover(null);
    if (hooks.hidden) hooks.hidden(sync);
  }
  return {
    open, render: (keep = true) => render(keep), back, close, popTo, setDetent, setTab, relayout,
    isOpen: () => !!cur, title: () => (cur ? cur.title : null), tab: () => (cur ? cur.tab : null),
    detent: () => (cur ? (land() ? 'side' : detent) : null), depth: () => stack.length,
    crumbs: () => (cur ? [...stack.map(crumbOf), crumbOf(cur)] : []),
  };
}

/** The room building b stands in, on its own level (v0.12.3: it looked on the lowest one, so no Room page ever showed), or 0. */
export const roomOfBld = (s, b) => (s.rt.room ? s.rt.room[idx(b.x, b.y, b.z | 0)] : 0);
/** Open the sheet of a selection. tab: the tab to show first (colonists, workbenches). */
export function openSubjectSheet(ctx, sel, tab = null) {
  const s = ctx.s;
  if (!sel) return;
  if (sel.kind === 'colonist') {
    const c = s.col.find((x) => x.id === sel.id);
    if (!c) return;
    const nav = (dir) => {
      const k = s.col.indexOf(c), n = s.col[(k + dir + s.col.length) % s.col.length];
      ctx.select({ kind: 'colonist', id: n.id }, false, true);
      openSubjectSheet(ctx, { kind: 'colonist', id: n.id }, ctx.sheetTab());
    };
    ctx.openSheet(c.name, (el, t) => colonistTab(el, ctx, c, t), { ...tabsFor(c, tab || tx('sheet.needs')), head: () => colonistHeader(ctx, c, nav), subject: sel, intro: { key: 'colonist', text: tx('sheet.intro.colonist') }, guide: 'rule.needs' });
    return;
  }
  if (sel.kind === 'building') {
    const b = s.bld[sel.id];
    if (!b) return;
    const d = structDef(b.def) || { name: b.def };
    const ui = { more: new Set() };
    const bench = !!(d.workbench && benchRecipes(b).length);
    const rid = roomOfBld(s, b);
    const tabs = [bench ? tx('sheet.bills') : null, tx('sheet.info'), rid ? tx('sheet.room') : null].filter(Boolean);
    const unbuilt = b.st === 'bp' || b.st === 'frame';   // v0.9.9: a frame opens on Info (its materials and what it waits for)
    ctx.openSheet(d.name, (el, t) => (t === 'Bills' ? billsTab(el, ctx, b, ui) : t === 'Room' ? roomTab(el, ctx, rid) : buildingInfo(el, ctx, b, d)), { tabs: tabs.length > 1 ? tabs : null, tab: tab || (unbuilt ? tx('sheet.info') : tabs[0]), subject: sel, guide: 'structure.' + b.def });
    return;
  }
  if (sel.kind === 'zone') {
    const z = s.zones.find((x) => x.id === sel.id);
    if (!z) return;
    const ui = {};
    ctx.openSheet(z.name, (el) => zoneSheet(el, ctx, z, ui), { subject: sel, guide: z.type === 'grow' ? 'rule.farming' : z.type === 'pen' ? 'rule.animals' : 'rule.zones' });
    return;
  }
  if (sel.kind === 'animal') {
    const a = s.anim.find((x) => x.id === sel.id);
    if (!a) return;
    if (a.tame && farmUiOn()) { openAnimalSheet(ctx, a); return; }   // v0.8 W2-SHIP (glue): a tame animal's sheet has FARM's Role row (FARM2)
    const d = def('animal', a.kind) || { name: a.kind };
    ctx.openSheet(a.name || d.name, (el) => animalInfo(el, ctx, a, d), { subject: sel, guide: 'animal.' + a.kind });
    return;
  }
  if (sel.kind === 'item') {
    const it = s.items[sel.id];
    if (!it) return;
    const d = def('item', it.k) || { name: it.k };
    ctx.openSheet(d.name, (el) => { itemSheet(el, it, tx('sheet.inThisStack', { n: it.n, v1: it.m ? ', ' + (def('material', it.m) || { name: it.m }).name : '', v2: '' }).trim()); }, { subject: sel, guide: 'item.' + it.k });
    return;
  }
  const t = s.L.terrain[sel.tile];
  const rid = s.rt.room ? s.rt.room[sel.tile] : 0;
  if (rid) { ctx.openSheet(TER_NAMES[t], (el) => { el.append(h('p.ec-note', { text: tx('sheet.tile', { x: sel.x, y: sel.y }) })); roomTab(el, ctx, rid); }, { subject: sel, guide: 'rule.rooms' }); return; }
  ctx.openSheet(TER_NAMES[t], (el) => { el.append(h('p.ec-note', { text: tx('sheet.tile', { x: sel.x, y: sel.y }) })); }, { subject: sel, guide: 'rule.digging' });
}

/** A room's role, tier and stats (B's roomInfo, 7.11). */
export function roomTab(el, ctx, rid) {
  let inf = null;
  try { inf = roomInfo(ctx.s, rid); } catch (_) { inf = null; }
  if (!inf) { el.append(h('p.ec-note', { text: tx('sheet.notARoomIt') })); return; }
  const role = def('room', inf.role) || { name: inf.role.charAt(0).toUpperCase() + inf.role.slice(1), text: '' };
  const tier = def('roomTier', inf.tier) || { name: inf.tier };
  const rec = ctx.s.rt.rooms && ctx.s.rt.rooms[rid];
  el.append(h('h3.ec-sub', { text: `${role.name}, ${tier.name}` }));
  const facts = h('div.ec-facts');
  const row = (k, v) => facts.append(h('div.ec-fact', null, h('span', { text: k }), h('b', { text: v })));
  row(tx('sheet.impressiveness'), String(inf.imp));
  row(tx('sheet.size'), tx('sheet.tilesFree', { v1: rec ? rec.n : '?', space: inf.stats.space }));
  row(tx('sheet.wealth'), String(inf.stats.wealth));
  row(tx('sheet.beauty'), inf.beautyAvg.toFixed(1));
  row(tx('sheet.clean'), inf.stats.clean + '%');
  row(tx('sheet.light'), inf.stats.light + '%');
  el.append(facts, h('p.ec-note', { text: tx('sheet.wealthBeautySpaceAnd', { v1: role.text ? role.text + ' ' : '' }) }));
  if (inf.role === 'dining') feastSection(el, ctx, rid);   // v0.12.3
  roofRoomSection(el, ctx, rid);   // v0.12.1: what is over it, and taking it off
  wsh2RoomSection(el, ctx, rid);   // v0.9 WSH: the room's furniture by quality
  w10RoomSection(el, ctx, rid);    // v0.9.7: the room's temperature and air, and why
}

/** v0.12.3: a feast in this dining hall: call one, or read what is still missing. */
function feastSection(el, ctx, rid) {
  const why = feastWhy(ctx.s, rid), n = { have: mealsFree(ctx.s), need: mouths(ctx.s) };
  el.append(h('h3.ec-sub', { text: tx('feast.title') }), h('p.ec-note', { text: tx('feast.what') }));
  if (why) { el.append(h('p.ec-note', { 'data-feast': why, text: why === 'cook' ? tx('feast.cook') : why === 'food' ? tx('feast.food', n) : why === 'called' ? tx('feast.called') : tx('feast.season') })); return; }
  const b = h('button.ec-btn', { type: 'button', 'data-act': 'feast', style: { minHeight: '44px', width: '100%' } }, h('span.ec-btn-label', { text: tx('feast.call') }));
  onTap(b, () => { ctx.send({ t: 'feast', roomId: rid }, tx('feast.called')); ctx.refreshSheet(); });
  el.append(b);
}
/** An animal: kind, tame or wild, its pen, health. */
function animalInfo(el, ctx, a, d) {
  const s = ctx.s;
  const facts = h('div.ec-facts');
  const row = (k, v) => facts.append(h('div.ec-fact', null, h('span', { text: k }), h('b', { text: v })));
  row(tx('sheet.kind'), d.name);
  row(tx('sheet.state'), a.st && a.st.mode === 'manhunt' ? tx('sheet.huntingPeople') : a.tame ? tx('sheet.tame') : tx('sheet.wild'));
  if (a.tame) { const z = a.pen !== null ? s.zones.find((x) => x.id === a.pen) : null; row(tx('sheet.pen'), z ? z.name : tx('sheet.noneMakeAPen')); }
  if (a.hp && a.hp.max) row(tx('sheet.health'), `${Math.round((a.hp.hp / a.hp.max) * 100)}%`);
  el.append(facts);
  if (d.text) el.append(h('p.ec-note', { text: d.text }));
  el.append(h('p.ec-note', { text: a.tame ? 'Handlers milk, shear and feed tame animals; an overfull pen is culled.' : tx('sheet.ordersTameAFarm') }));
}

/** A count line for a recipe's inputs or outputs: "Wood 35", with the item's art. */
function stuffChips(list) {
  return (list || []).map((x) => {
    const id = x.k || x.cat;
    const d = x.k ? def('item', x.k) : null;
    const name = d ? d.name : (def('itemCat', x.cat) || { name: x.cat || '?' }).name;
    const art = d ? itemThumb(d, 20) : null;
    return h('span.ec-pill', { 'data-item': id }, art || h('span', { html: icon('gear') }), h('span', { text: `${name} ${x.n || 1}` }));
  });
}
function buildingInfo(el, ctx, b, d) {
  const s = ctx.s;
  const status = buildingStatus(s, b);
  const built = !(b.st === 'bp' || b.st === 'frame');
  const mat = b.mat ? (def('material', b.mat) || { name: b.mat }).name : null;
  const ql = (b.q | 0) >= 2 ? (allDefs('quality')[b.q | 0] || null) : null;
  const chips = [pill(built ? (b.dcon ? tx('mx.st.down') : tx('mx.st.standing')) : b.st === 'frame' ? tx('mx.st.frame') : tx('mx.st.plan'), built ? (b.dcon ? 'warn' : 'good') : 'warn')];
  if (d.cat) chips.push(pill(tx('mx.cat', { cat: d.cat.charAt(0).toUpperCase() + d.cat.slice(1) }), 'brass'));
  if (ql) chips.push(pill(ql.name, ql.value >= 250 ? 'good' : ql.value < 100 ? 'bad' : ''));
  el.append(heroCard({ art: defThumb(d, 60, b.mat), ic: 'house', title: d.name, sub: status === mat || status === tx('peek.built') ? null : status, chips, text: d.text || null }));
  const cond = b.hp !== undefined && d.hp ? Math.min(100, Math.round((b.hp / d.hp) * 100)) : null;   // a strong stone stands over the plan's own strength
  el.append(tiles([
    mat ? { ic: 'stone', label: tx('sheet.material'), value: mat } : null,
    d.size ? { ic: 'region', label: tx('sheet.size'), value: `${d.size[0]} x ${d.size[1]}` } : null,
    cond !== null ? { ic: 'shield', label: tx('sheet.condition'), value: cond + '%', tone: cond < 40 ? 'bad' : cond < 80 ? 'warn' : 'good' } : null,
    d.beauty ? { ic: 'nova', label: tx('mx.beauty'), value: (d.beauty > 0 ? '+' : '') + d.beauty } : null,
    d.comfort ? { ic: 'house', label: tx('mx.comfort'), value: d.comfort } : null,
  ]));
  if (cond !== null && cond < 100) el.append(meter(tx('sheet.condition'), cond, { ic: 'shield', value: cond + '%', tone: cond < 40 ? 'bad' : cond < 80 ? 'warn' : 'good' }));
  // what it does: a bench's recipes (inputs -> outputs)
  let recs = [];
  try { recs = d.workbench ? benchRecipes(b) : []; } catch (_) { recs = []; }
  if (d.workbench) {
    const shop = !d.workbench.workplace;   // a hut, a quarry, a study: work is done there, nothing is made from a list
    if (shop) el.append(secHead('hammer', tx('mx.makes'), { count: recs.length, help: tx('mx.makesHelp') }));
    if (shop && !recs.length) el.append(empty('hammer', tx('mx.noRecipes'), tx('mx.noRecipesText')));
    for (const r of recs.slice(0, 8)) {
      el.append(h('div.ec-flow', { role: 'listitem' }, h('span.ec-flow-n', { text: r.name }), ...stuffChips(r.in), h('span.ec-flow-arrow', { text: '>' , 'aria-label': tx('mx.makesArrow') }), ...stuffChips(r.out)));
    }
    if (recs.length > 8) el.append(h('p.ec-note', { text: tx('mx.moreRecipes', { n: recs.length - 8 }) }));
    if (d.id === 'study') { const sl = scholarLine(s); if (sl) {
      el.append(irow({ ic: 'book', title: sl.title, sub: sl.text }));
      if (sl.label) { const go = h('button.ec-act.primary.ec-wide', { type: 'button', 'data-act': 'scholar-go', text: sl.label }); onTap(go, () => runGo(ctx, sl)); el.append(go); }
    } }   // what there is to read, and who reads
    // who works here now
    const skill = (def('worktype', d.workbench.workType || 'craft') || { name: d.workbench.workType || 'craft' }).name;
    const workers = s.col.filter((c) => c && c.job && c.job.target === keyBld(b.id) && !(c.hp && c.hp.dead));
    el.append(secHead('pop', tx('mx.workers'), { count: workers.length }));
    if (!workers.length) el.append(irow({ ic: 'pop', title: tx('mx.nobodyHere'), sub: shop ? tx('mx.nobodyHereText', { skill }) : tx('mx.nobodyHerePlace', { skill }), tone: 'dim' }));
    for (const c of workers) el.append(irow({ art: colonistThumb(c, 36, { s }) || undefined, ic: 'pop', title: c.name, sub: tx('mx.workingHere') }));
    let ad = [];
    try { ad = addonLines(s, b); } catch (_) { ad = []; }
    if (ad.length) {
      el.append(secHead('plus', tx('mx.addons'), { count: `${ad.filter((a) => a[2]).length}/${ad.length}`, help: tx('mx.addonsHelp') }));
      for (const [name, verb, open] of ad) el.append(irow({ ic: open ? 'check' : 'plus', title: name, sub: verb && verb.toLowerCase() !== name.toLowerCase() ? verb : null, chips: [pill(open ? tx('mx.addonOpen') : tx('mx.addonClosed'), open ? 'good' : '')], tone: open ? '' : 'dim' }));
    }
  } else if (d.cost && Object.keys(d.cost).length) {
    el.append(secHead('crate', tx('mx.builtFrom')), h('div.ec-reasons', null, ...stuffChips(Object.entries(d.cost).map(([k, n]) => ({ k: k.split(':')[0], n })))));
  }
  if (!built) {
    const need = b.need || {}, got = b.got || {};
    el.append(secHead('crate', tx('mx.materials')));
    for (const k of Object.keys(need).sort()) {
      // v0.9.6: delivered units by need key (got is kept by kind, construct.js gotFor), named with their material
      const nm = needName(needFilter(k, b), need[k] | 0);
      const have = Math.min(need[k] | 0, (need[k] | 0) - remaining(b, k));
      el.append(meter(nm.charAt(0).toUpperCase() + nm.slice(1), ((have * 100) / Math.max(1, need[k] | 0)), { value: `${have}/${need[k] | 0}`, tone: have >= (need[k] | 0) ? 'good' : 'warn' }));
    }
    const w = frameWhy(ctx.s, b);
    if (w) el.append(h('p.ec-note.ec-why', { role: 'status', 'data-why': 'frame', text: w.text }));
  }
  wsh2BuildingSection(el, ctx, b, d);   // v0.9 WSH: furniture make and wear; a workshop's worker, odds, products, repairs
  w10BuildingSection(el, ctx, b, d);    // v0.9.7: a fire's mode and its room's temperature; a pump's flow
}

export const COLONY_TABS = TABS;
/** The Colony sheet (10.3; holdui.js). */
export function openColony(ctx, tab = tx('sheet.people')) { colonySheet(ctx, tab); }

// The Menu and Settings (W1.4, EMBERCROWN-WORLD.md 8.7) live in menu.js and settingsui.js.
export { openMenu } from './menu.js';
export { openSettings, settingsList } from './settingsui.js';


// The Hold sheet (owner I; EMBERCROWN-WORLD.md 8.1 bar slot 4, 8.5, 11 item 28, step W1.3b). Tabs: Overview
// (name, tier and year; wealth and renown; food and fire fuel days; the threat in sight; offices filled;
// visitors, which pushes "Hold / Halls": renown, the halls and their visitors; the Chronicle and deeds; the
// tier's next step (wealth, colonists, buildings and lore), the season), Stock, Research and Offices (Offices and Justice as
// two segments, with the customs). Four tabs, so the strip is one row in portrait. Sub-screens push inside the
// sheet ("Hold / Chronicle"); never a second sheet (G21). The paragraph of the tab on show is the sheet's "?"
// (shown on the first visit only), so the Research and Stock cards sit above the fold (11 item 28).
// Read-only views of state; every change is a command (C3).
//   openHold(ctx, tab, opts)   open the sheet; tab: a key of HOLD_KEYS or an old Colony tab name
//                              ('Hold', 'Chronicle', 'Justice', ...); opts.detent keeps the detent on a tab jump
//   openChronicle(ctx)         "Hold / Chronicle": the hold's history and its deeds (pushed)
//   openHalls(ctx)             "Hold / Halls": renown, the halls and their visitors (pushed)
//   openColony(ctx, tab)       the old entry point: with the new shell People, Work, Schedule and Military land
//                              on the People sheet and the rest here; without it the 8-tab Colony sheet below
// Strings: the 'hold.*' rows of strings-en.js (G25); the code moved from colonyui.js keeps its words until W7.7.
// W6.4a: a fifth tab, Creeds, on holds that keep creeds (realm holds: js/game/people/creed.js creedsView): the creeds
// the hold keeps, their faithful, tenets, shrine and yearly rite, and how many conversion talks there have been.
// t-keys: hold.tab.* hold.intro.* hold.seg.* holdui.noHall.*
import { h, onTap, icon } from './kit.js';
import { tiles, secHead, irow, empty, openGuideAt } from './widgets.js';
import { eraLine } from './era.js';
import { knownDeposits, openMinerals } from './ores.js';   // v0.9.8 ORE
import { itemThumb } from './thumbs.js';
import { itemValue, itemUse } from './iteminfo.js';
import { t } from './strings.js';
import { def, all } from '../game/core/content.js';
import { idx } from '../game/core/grid.js';
import { dayOf, seasonOf, yearOf, SEASON_NAMES, dayOfSeason } from '../game/core/time.js';
import { tierView } from '../game/colony/tiers.js';
import { computeWealth } from '../game/colony/wealth.js';
import { groupDigits } from '../game/threat/causes.js';
import { chronLine } from '../game/colony/chronicle.js';
import { progress as deedProgress } from '../game/colony/deeds.js';
import { weatherText } from '../game/world/weather.js';
import { outdoorTemp } from '../game/world/temperature.js';
import { foodDaysShown as foodDays } from '../data/advice.js';   // the HUD chip's count, so the two agree
import { fuelStockDays } from '../game/world/fuel.js';
import { officesView } from '../game/colony/offices.js';
import { hallsView, visitorsOf } from '../game/colony/visitors.js';
import { locsOf } from '../game/colony/tavern.js';
import { inStockpile } from '../game/work/items.js';
import { renownLines } from '../game/colony/renown.js';
import { birthsOn } from '../game/people/family.js';
import { peopleList } from './rolesui.js';
import { SHELL2_ON, openPeople, workTab, scheduleTab } from './peopleui.js';
import { militaryTab } from './military.js';
import { officesPanel, openOffices } from './officesui.js';
import { justicePanel, openJustice, lawsSwitch } from './justiceui.js';
import { openAnnals } from './annals.js';
import { openDead } from './burialui.js';
import { chipView, jumpToEdge } from './threatui.js';
import { factionsBlock } from './worldui.js';
import { STAGE } from './stage.js';
import { creedRec, creedsView } from '../game/people/creed.js';
import { arrivalsUi, threatsPane } from './threatsheet.js';
import { guestsSection } from './guestsui.js';   // v0.9 VIS (visitors with stories)
import { treasurySection } from './treasuryui.js';   // v0.9 ECO (trade and economy)
import { econ2On } from '../game/colony/economy.js';
import { goalsLine, openGoals } from './goalsui.js';   // v0.9 GOL (hold-wide goals)
import { TAV_KEY, tavUi, tavernPane } from './tavernui.js';
import { COUNCIL_KEY, polUi, councilPane } from './councilui.js';
import { tierStep, runGo, treePane } from './techtree.js';   // v0.10 TREE
import { CHAR_KEY, charUi, characterPane } from './characterui.js';
// ---- v0.8 MED (medicine) ----
import { hospitalOn, openHospital, hospitalRow } from './hospitalui.js';

const S2 = STAGE !== '1a' && STAGE !== '1b';
export const HOLD_KEYS = Object.freeze(['overview', 'stock', 'research', 'offices']);
/** Old Colony tab names (links, the ledger, the coach, the stock chip) to the Hold tab that carries them. */
/** The Creeds tab (W6.4a): shown only on a hold that keeps creeds. */
export const CREEDS_KEY = 'creeds';
/** The Threats tab (CITY 9.2, C1.7): shown once the arrivals views are on (threatsheet.js arrivalsUi). */
export const THREATS_KEY = 'threats';
// T.5 (docs/TAVERN.md 3): the Tavern tab (tavernui.js), shown once the tavern views are on (tavUi).
const keysOf = (s) => [...HOLD_KEYS, ...(creedRec(s) ? [CREEDS_KEY] : []), ...(arrivalsUi(s) ? [THREATS_KEY] : []), ...(tavUi(s) ? [TAV_KEY] : []), ...(polUi(s) ? [COUNCIL_KEY] : []), ...(charUi(s) ? [CHAR_KEY] : [])];
// C3.7 (EMBERCROWN-CITY.md 9.4): the Council tab (councilui.js), shown once the polity views are on (polUi).
// C5.5 (EMBERCROWN-CITY.md 9.7): the Character tab (characterui.js), shown once the city type views are on (charUi).
const OLD_TO_KEY = { Creeds: 'creeds', Overview: 'overview', Hold: 'overview', Chronicle: 'overview', Stock: 'stock', treasury: 'stock', Research: 'research', Offices: 'offices', Justice: 'offices', Halls: 'overview', Threats: 'threats', Tavern: 'tavern', Council: 'council', Character: 'character' };
const PEOPLE_TABS = { People: t('holdui.list'), Work: t('holdui.list'), Schedule: t('holdui.schedule'), Military: t('holdui.list') };
/** UI memory (never saved): the Offices tab's and the Stock tab's segments. */
const mem = { seg: 'offices', stock: 'goods', chron: 'story' };
const tabLabel = (k) => t('hold.tab.' + k);
/** The picture over each tab's name. */
const TAB_IC = Object.freeze({ overview: 'castle', stock: 'crate', research: 'book', offices: 'crown', [CREEDS_KEY]: 'shrine', [THREATS_KEY]: 'skull', [TAV_KEY]: 'brazier', [COUNCIL_KEY]: 'pop', [CHAR_KEY]: 'nova' });

/** The Hold sheet. tab: a HOLD_KEYS key or an old Colony tab name. */
export function openHold(ctx, tab = 'overview', opts = {}) {
  const keys = keysOf(ctx.s);
  let want = keys.includes(tab) ? tab : OLD_TO_KEY[tab] || 'overview';
  if (!keys.includes(want)) want = 'overview';
  if (tab === 'Justice' || tab === 'justice') mem.seg = 'justice';
  else if (tab === 'Offices') mem.seg = 'offices';
  mem.stock = tab === 'treasury' ? 'treasury' : 'goods';   // v0.10.1 BAL: Stock opens on the goods
  // Research and Stock open with their cards first: their paragraph waits behind "?" (11 item 28)
  // (sheet.js seenBefore's record, written here: importing sheet.js would close an import cycle at load)
  if (want === 'research' || want === 'stock') { try { localStorage.setItem('ec2.seen.hold', '1'); } catch (_) { /* private mode */ } }
  const labels = keys.map(tabLabel);
  const keyOf = (lab) => keys[Math.max(0, labels.indexOf(lab))];
  const ost = { pick: null }, jst = { pick: false };
  // the paragraph of the tab on show: behind "?" after the first visit (G21; 11 item 28)
  const intro = { key: 'hold', get text() { let lab = null; try { lab = ctx.sheets && ctx.sheets.tab(); } catch (_) { lab = null; } return t('hold.intro.' + keyOf(lab || labels[0])); } };
  ctx.openSheet(t('hold.title'), (el, lab) => {
    const k = keyOf(lab);
    if (k === 'stock') stockTab(el, ctx);
    else if (k === 'research') researchTab(el, ctx);
    else if (k === 'offices') officesTab(el, ctx, ost, jst);
    else if (k === CREEDS_KEY) creedsTab(el, ctx);
    else if (k === THREATS_KEY) threatsPane(el, ctx);
    else if (k === TAV_KEY) tavernPane(el, ctx);
    else if (k === COUNCIL_KEY) councilPane(el, ctx);
    else if (k === CHAR_KEY) characterPane(el, ctx);
    else overviewTab(el, ctx);
  }, { tabs: labels, tabIcons: keys.map((k) => TAB_IC[k]), tab: tabLabel(want), crumb: () => t('hold.title'), intro, detent: opts.detent });
  if (tab === 'Chronicle' || tab === 'chronicle') openChronicle(ctx);
  else if (tab === 'Halls' || tab === 'halls') openHalls(ctx);
}
/** Jump to another tab of the open Hold sheet (the same sheet: it is opened again on that tab). */
function goTab(ctx, k) {
  let d = null;
  try { d = ctx.sheets && ctx.sheets.detent(); } catch (_) { d = null; }
  openHold(ctx, k, { detent: d === 'large' ? 'large' : undefined });
}

// ---- Overview (8.5) -------------------------------------------------------------------------------------------
/** A summary line; with fn it is a 44 pt row that goes somewhere (a chevron says so). */
function line(text, act = null, fn = null, tone = null) {
  if (!fn) return h('div.ec-row.ec-hold-row' + (tone ? '.' + tone : ''), { 'data-row': act || null }, h('span.ec-row-n', { text }));
  const b = h('button.ec-row.ec-hold-row' + (tone ? '.' + tone : ''), { type: 'button', 'data-act': act },
    h('span.ec-row-n', { text }), h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { display: 'inline-flex', width: '24px', flex: '0 0 24px' } }));
  onTap(b, fn);
  return b;
}
/** What the hold is known for, or its closest renown. */
function renownWord(s) {
  let rl = [];
  try { rl = renownLines(s); } catch (_) { rl = []; }
  const known = rl.filter((r) => r[4]).map((r) => String(r[1]).toLowerCase());
  return known.length ? known.join(', ') : t('hold.ov.renownNone');
}
function overviewTab(el, ctx) {
  const s = ctx.s;
  const tv = tierView(s);
  el.append(h('h3.ec-sub.ec-banner', null, h('span.ec-banner-ic', { html: icon('castle') }), h('span', { text: t('hold.ov.head', { name: s.name || t('hold.title'), tier: tv.name || t('holdui.camp'), year: yearOf(s.tick) + 1 }) })));
  let w = null;
  try { w = computeWealth(s); } catch (_) { w = null; }
  {
    const live = s.col.filter((c) => c && !(c.hp && c.hp.dead));
    const mood = live.length ? Math.round(live.reduce((n, c) => n + (c.mood | 0), 0) / live.length / 100) : 0;
    let fd = 0, fu = 99;
    try { fd = Math.min(99, Math.floor(foodDays(s))); } catch (_) { fd = 0; }
    try { fu = Math.floor(fuelStockDays(s)); } catch (_) { fu = 99; }
    el.append(tiles([
      { ic: 'pop', label: t('mx.people'), value: live.length, sub: t('mx.moodAvg', { n: mood }), tone: mood < 30 ? 'warn' : '', act: 'hold-tile-people', fn: () => ctx.openPeople && ctx.openPeople() },
      { ic: 'gold', label: t('holdui.wealth'), value: groupDigits(w ? w.total : 0), act: 'hold-tile-wealth', fn: () => goTab(ctx, 'treasury') },
      { ic: 'food', label: t('mx.foodDays'), value: fd, sub: t('mx.days', { n: fd }), tone: fd < 3 ? 'bad' : fd < 8 ? 'warn' : 'good', act: 'hold-tile-food', fn: () => goTab(ctx, 'stock') },
      { ic: 'flame', label: t('mx.fuelDays'), value: fu >= 99 ? '-' : fu, sub: fu >= 99 ? t('mx.noFires') : t('mx.days', { n: fu }), tone: fu < 3 ? 'warn' : '' },
    ], { cls: 'ec-tiles-4' }));
  }
  // the threat in sight: the row jumps to the edge it comes from
  let th = null;
  try { th = chipView(s); } catch (_) { th = null; }
  el.append(th ? line(t('hold.ov.threat', { what: th.label }), 'hold-threat', () => { ctx.closeSheet(); jumpToEdge(ctx, th.view); }, th.tone || 'warn') : line(t('hold.ov.noThreat'), 'hold-threat'));
  const steps = ctx.nextSteps();
  if (steps.length) {
    el.append(banner('crown', t('ledger.nextSteps')));
    for (const st of steps) el.append(line(st.text, 'hold-step', () => { ctx.closeSheet(); ctx.runStep(st); }));
  }
  tierBlock(el, ctx);
  // the hold's age and what brings the next (js/game/colony/era.js); a tap opens the Guide's page on the ages
  el.append(line(eraLine(), 'hold-age', () => openGuideAt('rule.ages')));
  if (S2) {
    let offs = [];
    try { offs = officesView(s); } catch (_) { offs = []; }
    const open = offs.filter((o) => o.open), held = offs.filter((o) => o.holder);
    el.append(line(t('hold.ov.offices', { n: held.length, m: open.length }), 'hold-go-offices', () => goTab(ctx, 'offices')));
    let vis = [];
    try { vis = visitorsOf(s); } catch (_) { vis = []; }
    el.append(line(t('hold.ov.halls', { n: vis.length, renown: renownWord(s) }), 'hold-halls', () => openHalls(ctx)));
    // v0.8 MED: the Hospital card (Hold > Hospital, two taps from the map)
    if (hospitalOn()) { const r = hospitalRow(s); el.append(line(r.text, 'hold-hospital', () => openHospital(ctx), r.tone)); }
    // v0.9 GOL: the Goals row (Hold > Goals; GOALS2 only)
    { const gl = goalsLine(s); if (gl) el.append(line(gl, 'hold-goals', () => openGoals(ctx))); }
  }
  const deeds = S2 ? all('deed') : [];
  el.append(line(deeds.length ? t('hold.ov.chronicle', { n: (s.colony.deeds || []).length, m: deeds.length }) : t('hold.chronicle'), 'hold-chronicle', () => openChronicle(ctx)));
  wealthBlock(el, w);
  seasonBlock(el, ctx, false);
}

// ---- Creeds (W6.4a; EMBERCROWN-WORLD.md 5 row 16) ---------------------------------------------------------------
const cap1 = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : '');
const signed = (n) => (n > 0 ? '+' + n : String(n));
function creedsTab(el, ctx) {
  let v = null;
  try { v = creedsView(ctx.s); } catch (_) { v = null; }
  if (!v || !v.on) { el.append(h('p.ec-note', { text: t('hold.creeds.none') })); return; }
  // a fifth tab can sit past the strip's edge (landscape): bring the one on show into view
  requestAnimationFrame(() => { const on = el.closest('.ec-sheet') && el.closest('.ec-sheet').querySelector('[data-act=sheet-tab].on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  const kept = v.rows.filter((r) => r.faithful.length);
  el.append(line(t('hold.creeds.summary', { n: kept.length })), line(t('hold.creeds.talks', { n: v.talks, m: v.conv }), 'creed-talks'));
  if (v.none) el.append(line(t('hold.creeds.unsworn', { n: v.none })));
  for (const r of v.rows) {
    const box = h('div.ec-creed', { 'data-creed': r.id });
    box.append(banner(r.id === 'hearth' ? 'flame' : 'book', cap1(r.name) + (r.liege ? ' ' + t('hold.creeds.liegeMark') : '')),
      h('p.ec-bio-d', { text: r.text }));
    const facts = h('div.ec-facts');
    facts.append(h('div.ec-fact' + (r.faithful.length > 1 ? '.ec-fact-list' : ''), null, h('span', { text: t('hold.creeds.faithful') }), h('b', { text: r.faithful.length ? r.faithful.join(', ') : t('hold.creeds.nobody') })),
      h('div.ec-fact', null, h('span', { text: t('hold.creeds.shrine') }), h('b', { text: r.shrine ? r.shrineName : t('hold.creeds.noShrine', { name: r.shrineName }) })),
      h('div.ec-fact', null, h('span', { text: t('hold.creeds.rite') }), h('b', { text: t('hold.creeds.riteOn', { name: r.rite.name, day: r.day }) })));
    for (const tn of r.tenets) facts.append(h('div.ec-fact', { title: tn.label }, h('span', { text: tn.text }), h('b', { text: t('hold.creeds.mood', { v: signed(tn.value) }) })));
    box.append(facts);
    el.append(box);
  }
}

/** The tier and the next one (wealth, colonists, the buildings and lore it asks for); wealth (the old Hold tab's blocks). */
function tierBlock(el, ctx) {
  const s = ctx.s;
  const tv = tierView(s);
  el.append(h('div.ec-hold-tier', null, h('span.ec-letter-ic', { html: icon('crown') }), h('div', null, h('b', { text: tv.name || t('holdui.camp') }), h('p.ec-bio-d', { text: tv.text || '' }))));
  if (tv.next) {
    const n = tv.next;
    el.append(banner('crown', t('holdui.toward', { name: n.name })), bar(t('holdui.wealth'), n.wealth[0], n.wealth[1]), bar(t('holdui.colonists'), n.colonists[0], n.colonists[1]));
    // the buildings (finished) and the lore (known) the next rank asks for: one row each, built or not yet
    const asks = h('div.ec-facts');
    for (const b of n.bld || []) asks.append(h('div.ec-fact' + (b.done ? '' : '.warn'), { 'data-need': 'bld-' + b.id }, h('span', { text: b.name }), h('b', { text: b.done ? t('holdui.built') : t('holdui.notBuiltYet') })));
    for (const x of n.techs || []) asks.append(h('div.ec-fact' + (x.done ? '' : '.warn'), { 'data-need': 'tech-' + x.id }, h('span', { text: x.name }), h('b', { text: x.done ? t('holdui.known') : t('holdui.notKnownYet') })));
    if (asks.childNodes.length) el.append(asks);
    { let st = null; try { st = tierStep(s); } catch (_) { st = null; }   // v0.10 TREE: one thing missing: say what to do, with a button
      if (st) { const b = h('button.ec-act.primary.ec-tt-go', { type: 'button', 'data-act': 'tier-go', text: st.label }); onTap(b, () => runGo(ctx, st)); el.append(h('p.ec-note', { text: st.why }), b); }
      else el.append(h('p.ec-note', { text: t('holdui.allThreeMustHold') })); }
  }
}
/** What the wealth is made of (computeWealth's parts, in coins: they add up to the total). */
function wealthBlock(el, w) {
  if (w) el.append(banner('gold', t('holdui.wealth2', { total: groupDigits(w.total) })), h('div.ec-facts', null,
    h('div.ec-fact', null, h('span', { text: t('holdui.goods') }), h('b', { text: groupDigits(w.items) })),
    h('div.ec-fact', null, h('span', { text: t('holdui.buildings') }), h('b', { text: groupDigits(w.bld) })),
    h('div.ec-fact', null, h('span', { text: t('holdui.people') }), h('b', { text: groupDigits(w.pop) }))), h('p.ec-note', { text: t('holdui.raidsGrowWithWealth') }));
}
/** Season, weather, the storyteller and the day. */
function seasonBlock(el, ctx, titled = true) {
  const s = ctx.s;
  const sd = def('storyteller', s.colony.storyteller), diff = s.colony.difficulty;
  const wx = (() => { try { return weatherText(s); } catch (_) { return null; } })();
  const tmp = (() => { try { return Math.round(outdoorTemp(s.tick, s)); } catch (_) { return null; } })();
  el.append(banner('map', titled ? t('holdui.theWorld') : t('hold.ov.season')), h('div.ec-facts', null,
    h('div.ec-fact', null, h('span', { text: t('holdui.season') }), h('b', { text: t('holdui.dayOf10', { v1: SEASON_NAMES[seasonOf(s.tick)], v2: dayOfSeason(s.tick) + 1 }) })),
    wx ? h('div.ec-fact', null, h('span', { text: t('holdui.weather') }), h('b', { text: wx })) : null,
    tmp !== null ? h('div.ec-fact', null, h('span', { text: t('holdui.outside') }), h('b', { text: `${tmp} C` })) : null,
    h('div.ec-fact', null, h('span', { text: t('holdui.storyteller') }), h('b', { text: sd ? sd.name : s.colony.storyteller })),
    h('div.ec-fact', null, h('span', { text: t('holdui.difficulty') }), h('b', { text: diff ? diff.charAt(0).toUpperCase() + diff.slice(1) : '' })),
    h('div.ec-fact', null, h('span', { text: t('holdui.day') }), h('b', { text: String(dayOf(s.tick) + 1) }))));
}

/** "Hold / Chronicle": the hold's history as it happened and the deeds it works toward. */
export function openChronicle(ctx) {
  mem.chron = 'story';
  ctx.openSheet(t('hold.chronicle'), (el) => chronicleTab(el, ctx), { push: true });
}

// ---- Offices and Justice (two segments) and the customs ------------------------------------------------------
/** A two-way choice at the top of a tab, kept in mem[key]. */
function segments(ctx, key, ids, label) {
  const seg = h('div.ec-seg', { role: 'radiogroup', 'aria-label': label });
  for (const k of ids) {
    const on = mem[key] === k;
    const b = h('button.ec-seg-b' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'hold-seg-' + k, text: t('hold.seg.' + k) });
    onTap(b, () => { mem[key] = k; ctx.refreshSheet(); });
    seg.append(b);
  }
  return seg;
}
function officesTab(el, ctx, ost, jst) {
  if (!S2) { el.append(h('p.ec-note', { text: t('hold.offices.later') })); return; }
  el.append(segments(ctx, 'seg', ['offices', 'justice'], t('hold.tab.offices')));
  const box = h('div');
  el.append(box);
  if (mem.seg === 'justice') { justicePanel(box, ctx.s, ctx, jst); customsBlock(el, ctx); }
  else officesPanel(box, ctx.s, ctx, ost);
}
/** Births (the laws are on the Justice segment). */
function customsBlock(el, ctx) {
  const s = ctx.s;
  el.append(banner('book', t('holdui.customs')));
  const on = birthsOn(s);
  const row = h('div.ec-laws', { 'data-births': on ? 'on' : 'off' });
  const b = h('button.ec-act', { type: 'button', 'data-act': 'births-toggle', text: on ? t('holdui.stopBirths') : t('holdui.allowBirths') });
  onTap(b, () => { ctx.send({ t: 'births', on: !on }, on ? t('holdui.noMoreChildrenWill') : t('holdui.couplesInAFine')); ctx.refreshSheet(); });
  row.append(h('h3.ec-sub', { text: t('holdui.births'), style: { margin: '0 0 2px' } }), h('p.ec-bio-d', { text: on ? t('holdui.onACoupleSharing') : t('holdui.offNoChildrenAre') }), h('div.ec-rchips', { style: { justifyContent: 'flex-start' } }, b));
  el.append(row);
}

// ---- Halls and visitors (renown steers who comes) ---------------------------------------------------------------
/** "Hold / Halls" (pushed). */
export function openHalls(ctx) {
  ctx.openSheet(t('hold.halls'), (el) => hallsTab(el, ctx), { push: true });
}
function hallsTab(el, ctx) {
  const s = ctx.s;
  let rl = [];
  try { rl = renownLines(s); } catch (_) { rl = []; }
  const known = rl.filter((r) => r[4]).map((r) => r[1]);
  const lead = rl.filter((r) => !r[4] && r[2] > 0).sort((a, b) => b[2] - a[2])[0];
  el.append(h('p.ec-note', { text: known.length ? t('holdui.knownForRenownSteers', { v1: known.join(', ').toLowerCase() }) : lead ? t('holdui.notYetKnownClosest', { v1: lead[1].toLowerCase(), v2: lead[2], v3: lead[3] }) : t('holdui.notYetKnownFor') }));
  let hv = [];
  try { hv = hallsView(s); } catch (_) { hv = []; }
  if (!hv.length) { el.append(h('p.ec-note', { text: t('hold.halls.none') })); return; }
  el.append(banner('merchant', t('holdui.hallsAndVisitors')));
  const taverns = locsOf(s);   // the hold's named taverns (T.5) are its tavern halls
  for (const x of hv) {
    const names = x.id === 'tavern' ? taverns.map((l) => l.name) : [], here = x.count || names.length || x.visitors.length;
    el.append(h('div.ec-thought.ec-hall.' + (here ? 'good' : 'bad'), null, h('span.ec-thought-n', { text: names.length ? `${x.name}: ${names.join(', ')}` : x.name }),
      h('span.ec-thought-w', { text: x.visitors.length ? x.visitors.map((v) => `${v.name} (${v.kind.toLowerCase()})`).join(', ') : here ? t('holdui.noVisitorsNow') : t('holdui.noHall.' + x.id) })));
  }
  guestsSection(el, ctx);   // v0.9 VIS: the Guests list (GUESTS2 only)
}

// ---- Research: the tree, in js/ui/techtree.js -----------------------------------------------------------
const researchTab = (el, ctx) => { if (STAGE !== '1a' && STAGE !== '1b') treePane(el, ctx); else el.append(h('p.ec-note', { text: t('holdui.researchComesWithThe') })); };

// ---- Stock: every item by category; tap a kind to find a stack ------------------------------------------------
const CAT_IC = { raw: 'wood', materials: 'stone', food: 'food', gems: 'nova', goods: 'crate', manufactured: 'hammer', weapons: 'sword', armour: 'shield', apparel: 'shield', furniture: 'house', art: 'nova', medicine: 'plus', fuel: 'flame', tools: 'pick' };
function stockTab(el, ctx) {
  const s = ctx.s;
  // v0.10.1 BAL: the Treasury (v0.9 ECO, ECON2 only) is a segment of its own; above the goods it pushed them off the first screen
  if (econ2On()) {
    el.append(segments(ctx, 'stock', ['goods', 'treasury'], t('hold.tab.stock')));
    if (mem.stock === 'treasury') { treasurySection(el, ctx); return; }
  }
  // v0.9.8 ORE: the Minerals list (every known deposit, Go to and Mine all)
  { let n = 0; try { n = knownDeposits(ctx.s).length; } catch (_) { n = 0; }
    el.append(irow({ act: 'stock-minerals', ic: 'pick', title: t('ore.min.row'), sub: t('ore.min.rowSub', { n }), fn: () => openMinerals(ctx, { push: true }) })); }
  const tot = new Map(), stored = new Map();
  for (const it of s.items) {
    if (!it || it.f) continue;
    tot.set(it.k, (tot.get(it.k) || 0) + it.n);
    if (inStockpile(s, idx(it.x, it.y, it.z | 0))) stored.set(it.k, (stored.get(it.k) || 0) + it.n);
  }
  if (!tot.size) { el.append(empty('crate', t('mx.emptyStock'), t('holdui.nothingInStock'))); return; }
  const cats = all('itemCat');
  const topOf = (cat) => { const c = cats.find((x) => x.id === cat); return c && c.parent ? c.parent : cat; };
  const groups = new Map();
  for (const k of [...tot.keys()].sort()) {
    const d = def('item', k) || { name: k, cat: 'goods' };
    const top = topOf(d.cat || 'goods');
    if (!groups.has(top)) groups.set(top, []);
    groups.get(top).push([k, d]);
  }
  const order = cats.filter((c) => !c.parent).map((c) => c.id);
  for (const g of [...groups.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b))) {
    const c = cats.find((x) => x.id === g);
    const list = groups.get(g);
    el.append(secHead(CAT_IC[g] || 'crate', `${c ? c.name : g} (${list.reduce((n, [k]) => n + tot.get(k), 0)})`));
    for (const [k, d] of list) {
      const n = tot.get(k);
      const row = irow({ act: 'stock-' + k, art: itemThumb(d, 32) || undefined, ic: CAT_IC[g] || 'crate', title: d.name, sub: t('mx.stockSub', { use: itemUse(d), v: itemValue(d, null, 0, n) }) + (n > (stored.get(k) || 0) ? t('mx.stockLoose', { n: n - (stored.get(k) || 0) }) : ''), right: n, fn: () => { const it = s.items.find((x) => x && x.k === k); if (it) { ctx.closeSheet(); if (ctx.setLevel && it.z !== undefined) ctx.setLevel(it.z | 0); ctx.centerOn((it.x + 0.5) * 32, (it.y + 0.5) * 32); ctx.select({ kind: 'item', id: it.id, tile: it.y * s.w + it.x + (it.z | 0) * s.w * s.h, x: it.x, y: it.y }); } } });
      el.append(row);
    }
  }
}

// ---- Chronicle (9.9) ------------------------------------------------------------------------------------------
function chronicleTab(el, ctx) {
  const s = ctx.s;
  const deeds = S2 ? all('deed') : [];
  if (deeds.length) {   // the deeds came after 120 lines of story, where nobody found them
    el.append(segments(ctx, 'chron', ['story', 'deeds'], t('hold.chronicle')));
    if (mem.chron === 'deeds') { deedRows(el, s, deeds); return; }
  }
  const list = s.chron || [];
  if (!list.length) el.append(h('p.ec-note', { text: t('holdui.nothingWrittenYetThe') }));
  let lastYear = null;
  for (let k = list.length - 1; k >= 0 && k >= list.length - 120; k--) {
    const e = list[k], tick = e[0] | 0, y = yearOf(tick);
    if (y !== lastYear) { lastYear = y; el.append(h('h3.ec-sub', { text: t('holdui.year', { v1: y + 1 }) })); }
    el.append(h('div.ec-log', null, h('span.ec-log-d', { text: e[1] === 'year' ? t('holdui.summary') : `${SEASON_NAMES[seasonOf(tick)]} ${dayOfSeason(tick) + 1}` }), h('span.ec-log-t', { text: chronLine(e) })));
  }
}
/** The deeds: the open ones first (what to do and how far), then the done ones. */
function deedRows(el, s, deeds) {
  const done = s.colony.deeds || [];
  el.append(h('h3.ec-sub', { text: t('holdui.deedsOf', { length: done.length, length2: deeds.length }) }));
  const rows = deeds.slice().sort((a, b) => (done.includes(a.id) ? 1 : 0) - (done.includes(b.id) ? 1 : 0));
  for (const d of rows) {
    const ok = done.includes(d.id);
    let p = 0; try { p = deedProgress(s, d); } catch (_) { p = 0; }
    el.append(h('div.ec-thought.' + (ok ? 'good' : 'bad') + '.ec-deed', null, h('span.ec-thought-n', { text: d.name }), h('span.ec-thought-w', { text: ok ? t('holdui.done') : d.text || '' }), h('b', { text: ok ? '' : `${p}/${d.goal.n}` })));
  }
}

// ---- shared bits ----------------------------------------------------------------------------------------------
function bar(label, have, need) {
  const pct = need > 0 ? Math.min(100, Math.round((have * 100) / need)) : 100;
  return h('div.ec-need.' + (have >= need ? 'good' : 'warn'), { role: 'meter', 'aria-label': t('holdui.of', { label, have, need }) },
    h('span.ec-need-n', { text: label }), h('span.ec-skill-bar', null, h('i', { style: { width: pct + '%' } })), h('b.ec-skill-l', { text: `${short(have)}/${short(need)}` }));
}
const short = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : String(n));
/** An illustrated section header: a pixel glyph on a brass-edged banner. */
export const banner = (ic, text) => h('h3.ec-sub.ec-banner', null, h('span.ec-banner-ic', { html: icon(ic) }), h('span', { text }));

// ---- the old entry point and the 8-tab Colony sheet (the shell without SHELL2) -----------------------------------
const OLD_TABS = Object.freeze([t('holdui.people'), t('holdui.work'), t('holdui.schedule'), t('holdui.research'), t('holdui.stock'), t('holdui.military'), t('holdui.chronicle'), t('holdui.hold')]);
export const COLONY_TABS = SHELL2_ON ? Object.freeze(HOLD_KEYS.map(tabLabel)) : OLD_TABS;
const TAB_HELP = {
  People: t('holdui.everyoneInTheHold'),
  Work: t('holdui.rolesSetEachColonist'),
  Schedule: 'Each hour is Sleep, Work, Joy or Anything. Joy hours fill the Joy need; sleep in a bed.',
  Research: 'Scholars at a study turn lore into techs. Pick one; points left over are banked for the next.',
  Stock: t('holdui.everythingTheColonyOwns'),
  Chronicle: t('holdui.theHoldSHistory'),
  Military: t('holdui.squadsTheirUniformsAnd'),
  Hold: t('holdui.howFarTheHold'),
};
/** The old links ("Colony > Work", the ledger's "Hold", the stock chip's long-press) land on the new sheets. */
export function openColony(ctx, tab = t('holdui.people')) {
  if (SHELL2_ON) {
    if (PEOPLE_TABS[tab]) { openPeople(ctx, { view: tab === 'Work' && ctx.settings && ctx.settings().advancedGrid ? t('holdui.grid') : PEOPLE_TABS[tab], military: tab === 'Military' }); return; }
    openHold(ctx, tab);
    return;
  }
  const ui = { page: 0, grid: null };
  ctx.openSheet(t('holdui.colony'), (el, tb) => {
    if (TAB_HELP[tb]) el.append(h('p.ec-note.ec-help-line', { text: TAB_HELP[tb] }));
    if (tb === 'People') peopleList(el, ctx);
    else if (tb === 'Work') workTab(el, ctx, ui);
    else if (tb === 'Schedule') scheduleTab(el, ctx);
    else if (tb === 'Research') researchTab(el, ctx);
    else if (tb === 'Stock') stockTab(el, ctx);
    else if (tb === 'Chronicle') chronicleTab(el, ctx);
    else if (tb === 'Military') militaryTab(el, ctx);
    else if (tb === 'Hold') legacyHoldTab(el, ctx);
  }, { tabs: OLD_TABS, tab: OLD_TABS.includes(tab) ? tab : t('holdui.people'), crumb: (tb) => tb });
}
/** The old Hold tab: its hub of screens (each pushes), renown, halls, customs and laws, tier, world, factions. */
function legacyHoldTab(el, ctx) {
  if (S2) {
    const go = (label, act, fn) => { const b = h('button.ec-act', { type: 'button', 'data-act': act, text: label }); onTap(b, () => fn(ctx)); return b; };
    el.append(banner('castle', t('holdui.theHold')), h('div.ec-rchips.ec-hold-go', { style: { justifyContent: 'flex-start', flexWrap: 'wrap', gap: '6px' } },
      go(t('holdui.offices'), 'hold-offices', openOffices), go(t('holdui.justice'), 'hold-justice', openJustice), go(t('holdui.annals'), 'hold-annals', (c) => openAnnals(c)), go(t('holdui.theDead'), 'hold-dead', openDead)));
    hallsTab(el, ctx);
    customsBlock(el, ctx);
    lawsSwitch(el, ctx.s, ctx, () => ctx.refreshSheet());
  }
  tierBlock(el, ctx);
  { let w = null; try { w = computeWealth(s); } catch (_) { w = null; } wealthBlock(el, w); }
  seasonBlock(el, ctx, true);
  if (S2) factionsBlock(el, ctx, true);
}

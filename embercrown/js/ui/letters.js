// Letters, the nemesis card, the demand card and the trade sheet (owner I; doc 9.8, 9.10, 4.5, 10.6).
// t-keys: letters.inc.*
//   Letters (10.6): every incident speaks through the C8 `letter` event. Choice letters (a wanderer,
//   refugees, a captive, a stolen heirloom: H's s.st.letters) open as a card sheet with their choices
//   (the `letter` command) and an "If you do not answer" line; incident and nemesis letters wait as
//   unread mail (the envelope alert) and open from it; minor news is a toast, and waits as mail too when it is long. Every letter stays in
//   Menu > Letters for the session; the Chronicle keeps the history.
//   The nemesis card (9.10): who it is (name and epithet), what it is, its scar and affixes, whom it
//   hates and how often it came back; shown for nemesis letters and inside the omen of a nemesis-led raid.
//   The demand card (4.5): an Ember-touched colonist's demand (F's demandCard): each material with
//   have / need, the bench, the days left and what happens when it is met or not.
//   The trade sheet (9.8): the visiting trader's stock and what the hold can sell, prices from K's
//   buyPrice / sellPrice, a basket, and one `trade` command.
// UI memory only (never saved): the session's letter list and which letters were read.
// W1.9 (EMBERCROWN-WORLD.md 8.10, 11 item 27): mountLetters installs the a11y layer (a11y.js: sheets are modal
//   dialogs with a focus trap, letters and alerts are read out); a letter about a threat from an edge (an omen, a
//   storm front later) opens at the medium detent with the camera turned toward that edge (faceThreat).
import { h, onTap, icon } from './kit.js';
import { def, all } from '../game/core/content.js';
import { on } from '../game/core/events.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../game/core/time.js';
import { pendingLetters, letterById } from '../game/threat/letters.js';
import { fullName, nemesisById } from '../game/threat/nemesis.js';
import { demandCard } from '../game/people/embertouch.js';
import { buyPrice, sellPrice, colonyCoins, visitFaction, checkTrade } from '../game/colony/trade.js';
import { refusedRows } from '../game/colony/diplomacy.js';
import { nemesisRow, openWorld } from './worldui.js';
import { termsNote, pactsUi, PACTS_TEXT } from './pactsui.js';
import { expeditionNote } from './expeditionui.js';
import { characterNote } from './characterui.js';
import { W, PLANE, D, TER, DESIG } from '../game/core/grid.js';
import { stoneId } from '../game/world/defs.js';
import { vdigAt } from '../game/work/vdig.js';
import { H, TILE, zS } from '../game/core/grid.js';
import { requestNote } from './tavernui.js';
import { petitionNote } from './councilui.js';
import { threatViews } from '../game/threat/warnings.js';
import { installA11y } from './a11y.js';
import { t as $t, has as hasText } from './strings.js';
import { tradeUiOn, openTrade2 } from './tradeui.js';   // v0.8 TRD: the depot trade sheet (TRADE2)
import { adviceNote } from './fishui.js';   // v0.8 FSH: the early-food letter's tool buttons
import { openMoodCard } from './moodui.js';   // v0.8 W3-SHIP: the demand card is the mood card while NOBLES2 is on
import { nobles2On } from '../game/people/seizures.js';
import { learnedLetters, openLearned } from './techtree.js';   // v0.10 TREE: what was learned, as one letter
/** F's ember record: met is the tick the demand was met, or -1 (null in older records). */
const emberMet = (em) => typeof em.met === 'number' ? em.met >= 0 : !!em.met;

const CAP = 40;
const KIND_ICON = { choice: 'book', incident: 'alert', nemesis: 'skull', trader: 'merchant', envoy: 'banner', envoyMet: 'banner', envoyFailed: 'banner', omen: 'omen', minor: 'info', city: 'crown' };
const MINOR = new Set(['minor']);

/** Words for letters whose event carries ids, not text (K's trade and envoys). Perks send no letter (EMBERCROWN-FORTRESS.md 3.1). */
function letterWords(s, e) {
  const d = e.data || {};
  if (d.kind === 'trader') {
    const t = def('trader', d.trader) || { name: $t('letters.aTrader'), text: '' };
    return { title: $t('letters.atTheGate', { name: t.name }), text: $t('letters.theyStayOneDay', { v1: t.text || '' }).trim() };
  }
  if (d.kind === 'envoy') { const f = def('faction', d.faction) || { name: d.faction }, it = def('item', d.k) || { name: d.k }; return { title: $t('letters.anEnvoyOfThe', { name: f.name }), text: $t('letters.theyAskForKeep', { n: d.n, v1: it.name.toLowerCase() }) }; }
  if (d.kind === 'envoyMet') { const f = def('faction', d.faction) || { name: d.faction }; return { title: $t('letters.theEnvoyIsPleased'), text: $t('letters.theTookWhatThey', { name: f.name }) }; }
  if (d.kind === 'envoyFailed') { const f = def('faction', d.faction) || { name: d.faction }; return { title: $t('letters.theEnvoyLeftEmpty'), text: $t('letters.theWillRememberIt', { name: f.name }) }; }
  return { title: d.title || (def('incident', d.inc) || {}).name || incTitle(d.inc) || $t('letters.aLetter'), text: sayKnow(d.text || '') };
}

/** A saved letter names research as 'Smithing +170' (of 1000, knowsources.js): shown as '17%', and a newcomer's as what they bring. */
export function sayKnow(text) {
  const names = all('tech').map((d) => d.name).join('|');
  return text.replace(new RegExp(`( was [^:.]*): (?=(?:${names}) \\+\\d)`, 'g'), (_, a) => a + $t('letters.bringsResearch')).replace(new RegExp(`(${names}) \\+(\\d+)`, 'g'), (_, n, k) => `${n} ${Math.round(k / 10)}%`);
}

const NEWS_MAX = 100;
/** Small news as a toast: all of it when it is short, else as much as fits (cut: the letter keeps the rest, unread). */
export function shortNews({ title, text }) {
  const all = title ? `${title}: ${text}` : text;
  if (all.length <= NEWS_MAX) return { text: all, cut: false };
  const first = (title ? `${title}: ` : '') + (/^.*?[.!?](?=\s|$)/s.exec(text) || [text])[0];
  return { text: first.length <= NEWS_MAX || !title ? first : `${title}.`, cut: true };
}

/**
 * The letter tracker for one colony. ctx: shell context; hooks: { pause(on) -> restore fn, settings() }.
 * check() once a second (opens a waiting choice letter when the screen is free).
 */
export function mountLetters(ctx, hooks = {}) {
  const s = ctx.s;
  installA11y();
  const list = [];            // [{ id, kind, title, text, tick, read, data }]
  const seenChoice = new Set();
  const off = on('letter', (e) => {
    const d = e.data || {};
    if (!d || d.letterId === undefined) return;
    if (list.some((x) => x.id === d.letterId && x.kind === d.kind)) return;
    const w = letterWords(s, e);
    const rec = { id: d.letterId, kind: d.kind, title: w.title || '', text: w.text || '', tick: e.tick, read: MINOR.has(d.kind) || d.kind === 'omen', data: d };
    list.unshift(rec);
    while (list.length > CAP) list.pop();
    if (MINOR.has(d.kind)) { const n = shortNews(rec); rec.read = !n.cut; ctx.toast(n.text); }
    else if (d.kind === 'trader') { rec.read = true; ctx.toast($t('letters.tapTheTraderAlert', { title: rec.title })); }
    else if (d.kind !== 'omen' && d.kind !== 'choice') ctx.toast($t('letters.tapTheLetterAlert', { v1: rec.title || $t('letters.aLetter') }));
  });
  const offEmber = on('emberTouched', (e) => { const d = e.data || {}; pendingDemand = d.colId === undefined ? true : d.colId; });
  let pendingDemand = null;
  const offTech = learnedLetters(ctx, list, CAP);   // v0.10 TREE
  const api = {
    list: () => list,
    unread: () => list.filter((x) => !x.read),
    /** Choice letters waiting for an answer (H's record), oldest first. */
    waiting: () => { try { return pendingLetters(s).filter((l) => l.choices && l.choices.length); } catch (_) { return []; } },
    check(free) {
      if (!free) return;
      if (pendingDemand !== null && s.colony.ember) { pendingDemand = null; openDemand(ctx, hooks); return; }
      for (const l of api.waiting()) {
        if (seenChoice.has(l.id)) continue;
        seenChoice.add(l.id);
        openChoice(ctx, l, hooks);
        return;
      }
    },
    open(rec) { rec.read = true; openLetter(ctx, rec, hooks); },
    openNewest() { const u = api.unread()[0] || list[0]; if (u) api.open(u); else ctx.toast($t('letters.noLetters')); },
    destroy() { off(); offEmber(); offTech(); },
  };
  return api;
}

const captive = (l) => !!(l.data && l.data.k === 'captive');
const hoursLeft = (s, until) => Math.max(0, Math.ceil((until - s.tick) / TICKS_PER_HOUR));
/** A waiting choice letter (H): its text, the choices, and the default taken when time runs out. */
export function openChoice(ctx, l, hooks = {}) {
  const s = ctx.s;
  const restore = hooks.pause ? hooks.pause(true) : null;
  ctx.openSheet(l.title || $t('letters.aLetter'), (el) => {
    el.classList.add('ec-letter');
    const ic = l.kind === 'nemesis' ? 'skull' : KIND_ICON[l.kind] && KIND_ICON[l.kind] !== 'omen' ? KIND_ICON[l.kind] : 'book';
    const who = (l.data && (l.data.from || l.data.who || l.data.name)) || null;
    el.append(h('div.ec-letter-from', null, h('span.ec-irow-art', { html: icon(ic) }),
      h('span.ec-letter-from-t', null, h('b', { text: who ? $t('mx.let.from', { who }) : $t('mx.let.aChoice') }),
        h('span', { text: l.until ? $t('mx.let.answerIn', { n: hoursLeft(s, l.until) }) : $t('mx.let.noRush') }))),
      h('p.ec-letter-t', { text: sayKnow(l.text || '') }));
    const left = letterById(s, l.id);
    if (!left) { el.append(h('p.ec-note', { text: $t('letters.thisLetterHasBeen') })); return; }
    const acts = h('div.ec-choices');
    l.choices.forEach((label, k) => {
      const b = h('button.ec-act' + (k === 0 ? '.primary' : ''), { type: 'button', 'data-act': 'letter-choice-' + k, text: label });
      onTap(b, () => { const r = ctx.send({ t: 'letter', id: l.id, choice: k }); if (r && r.ok) { ctx.closeSheet(); if (captive(l)) ctx.toast($t('letters.captive.' + k)); } });   // t-keys: letters.captive.0 letters.captive.1 letters.captive.2
      acts.append(b);
    });
    el.append(acts);
    if (l.deflt !== null && l.deflt !== undefined && l.choices[l.deflt]) el.append(h('p.ec-note', { text: $t('letters.ifYouDoNot', { v1: hoursLeft(s, l.until), v2: l.choices[l.deflt] }) }));
    if (captive(l)) l.choices.forEach((label, k) => el.append(h('p.ec-note', null, h('b', { text: label + ': ' }), $t('letters.captive.' + k))));   // what each answer brings
    requestNote(el, ctx, l);   // T.5: a guest's request: where they stay (the Guests tab)
    petitionNote(el, ctx, l);  // C3.7: a petition: heard this season, and the Council
    termsNote(el, ctx, l);     // C6.7: a terms letter: the war score, their aim, what each answer does
    adviceNote(el, ctx, l);    // v0.8 FSH: the early-food letter: a button for each tool
    if (l.data && l.data.k === 'warTerms') pactsLink(el, ctx);
  }, { onClose: () => { if (restore) restore(); }, letter: true, back: !!hooks.back });
}

// ---- 11 item 27: a threat letter faces its edge ------------------------------------------------------------
const SIDE = Object.freeze({ n: [0.5, 0], s: [0.5, 1], e: [1, 0.5], w: [0, 0.5], ne: [1, 0], nw: [0, 0], se: [1, 1], sw: [0, 1] });
const SIDE_WORD = Object.freeze({ north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw' });
/** The world point (and level) a threat comes from: its edge marker (H's view.edge, tiles), else a side
 *  ('n'..'sw' or the word; a storm front) at the middle of that map edge; null when it has neither. */
export function threatPoint(v) {
  if (!v) return null;
  const e = v.edge;
  if (e && Number.isFinite(e.x) && Number.isFinite(e.y)) return { x: (e.x + 0.5) * TILE, y: (e.y + 0.5) * TILE, z: Number.isFinite(e.z) ? e.z : zS };
  const sd = v.side || (e && e.side) || v.from;
  const k = typeof sd === 'string' ? (SIDE[sd] ? sd : SIDE_WORD[sd.toLowerCase()]) : null;
  if (!k) return null;
  const [fx, fy] = SIDE[k];
  return { x: fx * W * TILE, y: fy * H * TILE, z: zS };
}
/** Turn the camera toward the edge a threat comes from (beside the open sheet: the shell's centerOn aims at
 *  the map left uncovered; the camera clamp keeps the edge in view). Call after the letter's openSheet. */
export function faceThreat(ctx, v) {
  const p = threatPoint(v);
  if (!p || !ctx || !ctx.centerOn) return false;
  if (D > 1 && ctx.setLevel && (ctx.z === undefined || ctx.z() !== p.z)) ctx.setLevel(p.z);
  ctx.centerOn(p.x, p.y);
  return true;
}
/** The live threat view of an omen letter (its incident), or null once it is gone. */
const omenView = (s, rec) => { try { return threatViews(s).find((v) => v.inc === rec.data.inc && v.stage !== 'retreat') || null; } catch (_) { return null; } };

/** A letter from the list: a choice letter still waiting opens with its choices; a nemesis letter with its card. */
export function openLetter(ctx, rec, hooks = {}) {
  const s = ctx.s;
  if (rec.kind === 'choice') { const l = letterById(s, rec.id); if (l) { openChoice(ctx, l, hooks); return; } }
  if (rec.kind === 'trader') { openTrade(ctx, rec.data.visitId); return; }
  if (rec.kind === 'tech') { openLearned(ctx, rec.data.ids, { back: !!hooks.back }); return; }   // v0.10 TREE
  const threat = rec.kind === 'omen' ? omenView(s, rec) : rec.data && (rec.data.edge || rec.data.side) ? rec.data : null;
  ctx.openSheet(rec.title || $t('letters.aLetter'), (el) => {
    el.classList.add('ec-letter');
    el.append(h('div.ec-letter-ic', { html: icon(KIND_ICON[rec.kind] || 'book') }), h('p.ec-letter-t', { text: rec.text || '' }));
    if (rec.kind === 'city') characterNote(el, ctx, rec);
    // C6.7: an expedition's return (the band, who came home); war and pact letters link to World > Pacts
    const k = pactKind(rec);
    if (k === 'expedition') expeditionNote(el, ctx, rec);
    if (k) pactsLink(el, ctx);
    if (rec.kind === 'nemesis') {
      const n = (s.st.nemeses || []).find((x) => fullName(x) === rec.title) || null;
      if (n) el.append(nemesisCard(ctx, n));
    }
    el.append(h('p.ec-note', { text: $t('letters.day', { v1: Math.floor(rec.tick / TICKS_PER_DAY) + 1 }) }));
  }, { back: !!hooks.back, letter: true, ...(threat ? { detent: 'medium' } : {}) });
  if (threat) faceThreat(ctx, threat);
}

// ---- C6.7: terms and expedition letters (CITY 7.2, 7.6, 9.1) ----------------------------------------------------
/** v0.9.9: an incident's letter title ('Rats in the stores'), or null. */
function incTitle(id) { const k = 'letters.inc.' + id; return id && hasText(k) ? $t(k) : null; }
/** The pact family of a letter: 'expedition' | 'war' | 'pact' (H's event carries data.k once asked; the title until then), or null. */
const pactKind = (rec) => {
  const k = rec && rec.data && rec.data.k;
  if (k === 'expedition' || k === 'war' || k === 'pact' || k === 'warTerms') return k === 'warTerms' ? 'war' : k;
  const t = rec && rec.title;
  return t === 'The squad returns' ? 'expedition' : t === 'War' ? 'war' : t === 'Pacts' ? 'pact' : null;   // ui-raw: K's letter titles (war.js, pacts.js, expeditions.js TX.title)
};
function pactsLink(el, ctx) {
  if (!pactsUi(ctx.s)) return;
  const b = h('button.ec-btn', { type: 'button', 'data-act': 'letter-pacts', style: { minHeight: '44px', marginTop: '8px' } }, h('span', { html: icon('banner') }), h('span.ec-btn-label', { text: PACTS_TEXT.openPacts }));
  onTap(b, () => { try { ctx.closeSheet(); } catch (_) { /* closed */ } openWorld(ctx, 'pacts'); });
  el.append(b);
}

/** Menu > Letters: waiting choices first, then the session's letters, newest first. */
export function openLetters(ctx, letters) {
  ctx.openSheet($t('letters.letters'), (el) => {
    const waiting = letters.waiting();
    if (waiting.length) el.append(h('h3.ec-sub', { text: $t('letters.waitingForAnAnswer') }));
    for (const l of waiting) {
      const b = h('button.ec-row', { type: 'button', 'data-act': 'letter-open' }, h('span', { html: icon('book') }), h('span.ec-row-n', { text: l.title || $t('letters.aLetter') }), h('span.ec-row-s', { text: `${hoursLeft(ctx.s, l.until)} h` }));
      onTap(b, () => openChoice(ctx, l, { back: true }));
      el.append(b);
    }
    const list = letters.list();
    el.append(list.length ? h('h3.ec-sub', { text: $t('letters.thisSession') }) : h('p.ec-note', { text: $t('letters.noLettersYet') }));
    if (!list.length) el.append(h('p.ec-note', { text: $t('letters.raidsTradersVisitorsAnd') }));
    for (const rec of list) {
      const b = h('button.ec-row' + (rec.read ? '' : '.unread'), { type: 'button', 'data-act': 'letter-read' }, h('span', { html: icon(KIND_ICON[rec.kind] || 'book') }),
        h('span.ec-row-n', { text: rec.title || (rec.text || '').slice(0, 40) || $t('letters.aLetter') }), h('span.ec-row-s', { text: $t('letters.day2', { v1: Math.floor(rec.tick / TICKS_PER_DAY) + 1 }) }));
      onTap(b, () => { rec.read = true; openLetter(ctx, rec, { back: true }); });
      el.append(b);
    }
  }, { back: true });
}

// ---- The nemesis card (9.10) ------------------------------------------------------------------------------
export function nemesisCard(ctx, n) {
  return h('div.ec-nemcard', { role: 'group', 'aria-label': $t('letters.nemesis', { v1: fullName(n) }) }, h('span.ec-nemcard-ic', { html: icon('skull') }), nemesisRow(ctx, n));
}
/** The nemesis leading a queued raid (storyteller entry.nem), or null. */
export function nemesisOf(s, view) {
  const e = s.st && s.st.queue ? s.st.queue.find((x) => x.id === view.id) : null;
  if (!e || e.nem === undefined || e.nem === null) return null;
  return nemesisById(s, e.nem);
}

// ---- The demand card (4.5) ----------------------------------------------------------------------------------
export function openDemand(ctx, hooks = {}) {
  if (nobles2On()) { openMoodCard(ctx); return; }   // v0.8 W3-SHIP: with NOBLES2 the strange mood's checklist card (moodui.js)
  const s = ctx.s;
  const em = s.colony.ember;
  if (!em) { ctx.toast($t('letters.nobodyIsEmberTouched')); return; }
  const c = s.col.find((x) => x.id === em.colId);
  const restore = hooks.pause ? hooks.pause(true) : null;
  ctx.openSheet($t('letters.isEmberTouched', { v1: c ? c.name.split(' ')[0] : $t('letters.someone') }), (el) => {
    el.classList.add('ec-letter');
    const sk = def('skill', em.skill) || { name: em.skill };
    el.append(h('div.ec-letter-ic', { html: icon('flame') }),
      h('p.ec-letter-t', { text: $t('letters.hasBeenSeizedBy', { v1: c ? c.name : $t('letters.aCrafter'), name: sk.name }) }));
    let rows = [];
    try { rows = demandCard(s); } catch (_) { rows = []; }
    const list = h('div.ec-needs', { role: 'list' });
    for (const r of rows) {
      const it = def('item', r.k) || { name: r.k }, md = r.m ? (def('material', r.m) || { name: r.m }).name : '', mat = md && md.toLowerCase() !== it.name.toLowerCase() ? md + ' ' : '';
      const pct = Math.min(100, Math.round((r.have * 100) / Math.max(1, r.n)));
      list.append(h('div.ec-need.' + (r.ok ? 'good' : 'bad'), { role: 'listitem', 'aria-label': $t('letters.of', { mat, name: it.name, have: r.have, n: r.n }) },
        h('span.ec-need-n', { text: `${mat}${it.name}`.replace(/^./, (x) => x.toUpperCase()) }), h('span.ec-skill-bar', null, h('i', { style: { width: pct + '%' } })), h('b.ec-skill-l', { text: `${Math.min(r.have, r.n)}/${r.n}` })));
    }
    el.append(h('h3.ec-sub', { text: emberMet(em) ? $t('letters.demandMetTheyAre') : $t('letters.theDemand') }), list);
    const days = em.deadline !== undefined ? Math.max(0, Math.ceil((em.deadline - s.tick) / TICKS_PER_DAY)) : null;
    const bench = em.bench !== null && em.bench !== undefined && s.bld[em.bench] ? (def('structure', s.bld[em.bench].def) || { name: $t('letters.theirBench') }).name : null;
    el.append(h('div.ec-facts', null,
      bench ? h('div.ec-fact', null, h('span', { text: $t('letters.bench') }), h('b', { text: bench })) : h('div.ec-fact', null, h('span', { text: $t('letters.bench') }), h('b', { text: $t('letters.noneYetTheyWait') })),
      days !== null ? h('div.ec-fact', null, h('span', { text: $t('letters.timeLeft') }), h('b', { text: emberMet(em) ? $t('letters.working') : $t('letters.days', { days }) })) : null));
    el.append(h('p.ec-note', { text: $t('letters.everythingMustBeIn') }));
    const acts = h('div.ec-peek-acts');
    const btn = (label, act, fn) => { const b = h('button.ec-act', { type: 'button', 'data-act': act, text: label }); onTap(b, fn); acts.append(b); };
    if (c) btn($t('letters.showThem'), 'demand-locate', () => { ctx.closeSheet(); ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); });
    btn($t('letters.trade'), 'demand-trade', () => openTrade(ctx));
    btn($t('letters.gotIt'), 'demand-ok', () => ctx.closeSheet());
    el.append(acts);
  }, { onClose: () => { if (restore) restore(); }, letter: true });
}

// ---- The trade sheet (9.8) ----------------------------------------------------------------------------------
/** The live visit (K's s.colony.trade), the given id or the first. */
export function visitNow(s, visitId) {
  const v = s.colony.trade && s.colony.trade.visits ? s.colony.trade.visits.filter((x) => x.until > s.tick) : [];
  return (visitId !== undefined && visitId !== null ? v.find((x) => x.id === visitId) : null) || v[0] || null;
}
const ITEM = (k) => (def('item', k) || { name: k }).name;
/** Stock the hold can sell to this trader: stored stacks whose category the trader buys. */
function sellables(s, tr) {
  const buys = new Set(tr.buys || []);
  const cats = all('itemCat');
  const topOf = (cat) => { const c = cats.find((x) => x.id === cat); return c && c.parent ? c.parent : cat; };
  const tot = new Map();
  for (const it of s.items) {
    if (!it || it.f || it.k === 'coins') continue;
    const d = def('item', it.k);
    if (!d || !(buys.has(d.cat) || buys.has(topOf(d.cat)))) continue;
    const key = it.k + '|' + (it.m || '');
    tot.set(key, (tot.get(key) || 0) + it.n);
  }
  return [...tot].map(([key, n]) => { const [k, m] = key.split('|'); return { k, m: m || null, n }; }).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
}
export function openTrade(ctx, visitId) {
  const s = ctx.s;
  const v = visitNow(s, visitId);
  if (!v) { ctx.toast('No trader is here. Traders come every few days; a trade post brings more.'); return; }
  if (tradeUiOn() && Number.isInteger(v.depot)) { openTrade2(ctx, v); return; }   // v0.8 TRD: a visit made under TRADE2
  const tr = def('trader', v.trader) || { name: $t('letters.trader'), buys: [], sells: [] };
  const basket = { buy: new Map(), sell: new Map() };
  const key = (g) => g.k + '|' + (g.m || '') + '|' + (g.q || 0);
  ctx.openSheet($t('letters.trade2', { name: tr.name }), (el) => {
    const coins = colonyCoins(s);
    let cost = 0, gain = 0;
    const price = (side, g, n) => { try { return side === 'buy' ? buyPrice(s, v.trader, g.k, n, visitFaction(s, v)) : sellPrice(s, v.trader, g.k, n, visitFaction(s, v)); } catch (_) { return 0; } };
    for (const [, x] of basket.buy) cost += price('buy', x.g, x.n);
    for (const [, x] of basket.sell) gain += price('sell', x.g, x.n);
    const net = Math.floor(gain / 10) - Math.ceil(cost / 10);   // K's prices are tenths of a coin
    el.append(h('div.ec-facts', null,
      h('div.ec-fact', null, h('span', { text: $t('letters.yourCoins') }), h('b', { text: String(coins) })),
      h('div.ec-fact', null, h('span', { text: $t('letters.theirCoins') }), h('b', { text: String(v.coins | 0) })),
      h('div.ec-fact', null, h('span', { text: $t('letters.leavesIn') }), h('b', { text: `${hoursLeft(s, v.until)} h` }))));
    const basketCmd = () => ({ t: 'trade', visitId: v.id, buy: [...basket.buy.values()].map((x) => ({ k: x.g.k, m: x.g.m || null, q: x.g.q || 0, n: x.n })), sell: [...basket.sell.values()].map((x) => ({ k: x.g.k, m: x.g.m || null, n: x.n })) });
    let refused = new Set();   // W4.5: goods in the basket this civ will not take
    try { const chk = checkTrade(s, basketCmd()); refused = new Set((chk.refused || []).map((x) => x.k + '|' + (x.m || ''))); } catch (_) { /* no check: no marks */ }
    const row = (side, g, have) => {
      const k = key(g), cur = basket[side].get(k), n = cur ? cur.n : 0, step = have >= 50 ? 10 : 1;
      const p1 = price(side, g, 1), each = p1 % 10 ? (p1 / 10).toFixed(1) : String(p1 / 10);
      const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `${side}-minus`, 'aria-label': $t('letters.less'), html: icon('minus'), disabled: n <= 0 });
      const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `${side}-plus`, 'aria-label': $t('letters.more'), html: icon('plus'), disabled: n >= have });
      onTap(minus, () => { const m = Math.max(0, n - step); if (m) basket[side].set(k, { g, n: m }); else basket[side].delete(k); ctx.refreshSheet(); });
      onTap(plus, () => { basket[side].set(k, { g, n: Math.min(have, n + step) }); ctx.refreshSheet(); });
      const mat = g.m ? (def('material', g.m) || { name: g.m }).name + ' ' : '';
      return h('div.ec-trade-row', null, h('span.ec-trade-n', null, h('b', { text: `${mat}${ITEM(g.k)}`.replace(/^./, (x) => x.toUpperCase()) }), h('span', { text: $t('letters.coinsEach', { have, v1: side === 'buy' ? $t('letters.forSale') : $t('letters.inStore'), each, v2: side === 'sell' && refused.has(g.k + '|' + (g.m || '')) ? $t('letters.theyWillNotTake') : '' }) })), minus, h('b.ec-bill-n', { text: String(n) }), plus);
    };
    el.append(h('h3.ec-sub', { text: $t('letters.buy') }));
    const stock = (v.stock || []).filter((g) => g.n > 0);
    if (!stock.length) el.append(h('p.ec-note', { text: $t('letters.soldOut') }));
    for (const g of stock) el.append(row('buy', g, g.n));
    el.append(h('h3.ec-sub', { text: $t('letters.sell') }));
    let wont = [];
    try { wont = refusedRows(s, visitFaction(s, v)); } catch (_) { wont = []; }
    if (wont.length) el.append(h('p.ec-note', { text: $t('letters.willNotTakePressing', { v1: wont.map((x) => x.name).join(', ') }) }));
    const sell = sellables(s, tr);
    if (!sell.length) el.append(h('p.ec-note', { text: `They buy ${(tr.buys || []).map((c) => (all('itemCat').find((x) => x.id === c) || { name: c }).name.toLowerCase()).join(', ') || 'nothing'}; none is in your stores.` }));
    for (const g of sell) el.append(row('sell', g, g.n));
    const deal = h('button.ec-act.primary.ec-wide', { type: 'button', 'data-act': 'trade-deal', text: net >= 0 ? $t('letters.dealYouGetCoins', { net }) : $t('letters.dealYouPayCoins', { v1: -net }), disabled: !basket.buy.size && !basket.sell.size });
    onTap(deal, () => {
      ctx.send(basketCmd(), null, false, (r) => {
        if (r && r.ok && r.refused) { const why = String(r.reason || $t('letters.theTraderRefuses')); ctx.toast(why.charAt(0).toUpperCase() + why.slice(1) + (/[.!?]$/.test(why) ? '' : '.')); ctx.closeSheet(); return; }
        if (r && r.ok) { ctx.toast($t('letters.tradedTheGoodsLand')); basket.buy.clear(); basket.sell.clear(); ctx.refreshSheet(); }
      });
    });
    el.append(deal, h('p.ec-note', { text: `${tr.text || ''} Goodwill with their faction lowers prices; an envoy with Social bargains better.`.trim() }));
  }, { back: true });
}

// ---- The Seal asks first (owner decision 3; EMBERCROWN-FORTRESS.md 3.12 Hollow King) -----------------------------
// The first order that would cut the Seal-stone (a Mine, Risky, Stairs, Ramp or Channel mark, or a carved hall,
// over one of its 3 x 3 voxels) raises one letter before it is sent: break the Seal, or leave it. Once the Seal
// is marked or cut (state), or the player said yes on this device, it never asks again. UI only: the command
// itself is unchanged, so the sim and its determinism are untouched.
const SEAL_KEY = (s) => 'ec2.seal.' + (s.id || 'colony');
const CUTS = new Set(['mine', 'risky', 'stairs', 'ramp', 'channel']);
const sealCache = new WeakMap();
/** The Seal-stone voxels of this hold (ascending; [] at D = 1 or when the world has none). */
export function sealVoxels(s) {
  if (D <= 1 || !s.L || !s.L.mat) return [];
  let v = sealCache.get(s.L.mat);
  if (v) return v;
  const id = stoneId('sealstone'), m = s.L.mat;
  v = [];
  if (id) for (let i = 0; i < m.length; i++) if (m[i] === id) v.push(i);
  sealCache.set(s.L.mat, v);
  return v;
}
/** True when the Seal has been agreed to: a Seal voxel cut or marked, or a yes on this device. */
export function sealAgreed(s) {
  try { if (localStorage.getItem(SEAL_KEY(s)) === '1') return true; } catch (_) { /* private mode: state alone */ }
  for (const i of sealVoxels(s)) if (s.L.terrain[i] !== TER.ROCK || (s.L.desig[i] & (DESIG.MINE | DESIG.RISKY)) || vdigAt(s, i)) return true;
  return false;
}
/** The levels a command reaches: its rect's level, and `levels` down (or up) from it. */
function cmdLevels(c) {
  const z = c.rect.z | 0, n = Math.max(1, c.levels | 0);
  return c.dir === 'up' ? [z, z + n - 1] : [z - n + 1, z];
}
/** True when command c would cut a Seal-stone voxel that is not yet agreed to. */
export function cutsSeal(s, c) {
  if (!c || !c.rect || c.rect.z === undefined) return false;
  if (!((c.t === 'designate' && c.add !== false && CUTS.has(c.kind)) || c.t === 'carve')) return false;
  const vs = sealVoxels(s);
  if (!vs.length) return false;
  const r = c.rect, x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1), [z0, z1] = cmdLevels(c);
  const hit = vs.some((i) => { const z = (i / PLANE) | 0, p = i - z * PLANE, x = p % W, y = (p / W) | 0; return z >= z0 && z <= z1 && x >= x0 && x <= x1 && y >= y0 && y <= y1; });
  return hit && !sealAgreed(s);
}
/** The Seal's letter: yes sends `go()` (the order as given) and remembers the answer; no sends nothing. */
export function openSealLetter(ctx, go) {
  const s = ctx.s;
  ctx.openSheet($t('letters.theSealStone'), (el) => {
    el.classList.add('ec-letter');
    el.append(h('div.ec-letter-ic', { html: icon('book') }),
      h('p.ec-letter-t', { text: $t('letters.theOldSongsSay') }));
    const acts = h('div.ec-choices');
    const yes = h('button.ec-act', { type: 'button', 'data-act': 'seal-break', text: $t('letters.breakTheSeal') });
    const no = h('button.ec-act.primary', { type: 'button', 'data-act': 'seal-leave', text: $t('letters.leaveItSealed') });
    onTap(yes, () => { try { localStorage.setItem(SEAL_KEY(s), '1'); } catch (_) { /* the marks themselves remember */ } ctx.closeSheet(); go(); });
    onTap(no, () => { ctx.closeSheet(); if (ctx.toast) ctx.toast($t('letters.theSealStaysWhole')); });
    acts.append(no, yes);
    el.append(acts, h('p.ec-note', { text: $t('letters.youAreAskedOnce') }));
  }, { letter: true });
}

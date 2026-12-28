// World > Pacts and terms (owner I; EMBERCROWN-CITY.md 9.8, 7.1-7.4; step C6.7).
// The words (PACTS_TEXT) are strings-en.js rows (pacts.*) since C10.3.
// One row per civ the hold keeps a pact with (the liege first, then wars, then the rest by civ id): its name, the pact
// word (colour is never the only signal), since when, and the terms that matter (a war's score and goal, a vassal's
// loyalty, a tribute's coins). A war row carries [Offer terms] and [Send a squad]; Offer terms opens the terms in place
// and one more tap answers (2 taps from the war row): a terms letter already waiting shows its own choices (the
// `letter` command); otherwise the hold's own offers go as the `pact` command once A has it (act 'terms'). A row at
// peace or better names the next rung up the ladder with its needs (canPact) and proposes it (act 'propose'); the liege
// row offers "Declare ourselves free" (act 'free', 7.4). Under the rows: the squads out on expeditions and "Offers
// waiting" (the terms letters still unanswered; a tap opens the first).
//   pactsUi(s)                    the Pacts tab shows: a hold in a world where pacts are live (pacts.js pactsOn)
//   pactsPane(el, ctx, showSite)  the tab body (worldui.js)
//   pactRowsView(s)               the model: [{ civ, name, pact, word, since, score, goal, loyalty, n, dir, site }]
//   termsNote(el, ctx, l)         a terms letter's extra lines (letters.js openChoice): the score, the goal, the answers
//   PACTS_TEXT                    the words (expeditionui.js and letters.js read them too)
// UI memory only (never saved): which war row has its terms open.
import { h, onTap, icon } from './kit.js';
import { TICKS_PER_DAY, DAYS_PER_YEAR, dayOf } from '../game/core/time.js';
import { COMMAND_NAMES } from '../game/core/commands.js';
import { DATA as PDATA, LADDER } from '../data/realm/pacts.js';
import { pactsOn, pactRows, canPact, rankOf } from '../game/colony/pacts.js';
import { lawEffect } from '../game/city/citymod.js';
import { realmRec, liegeCiv, civGoodwill } from '../game/colony/factions.js';
import { pendingLetters } from '../game/threat/letters.js';
import { expeditionsOut } from '../game/colony/expeditions.js';
import { canDeclareFree } from '../game/colony/vassals.js';
import { civName } from '../data/text/realm.js';
import { openSendSquad, expeditionPlace, reachSites } from './expeditionui.js';
import { openChoice } from './letters.js';
import { t as $t } from './strings.js';
import { tiles, empty } from './widgets.js';

const F = Object.freeze;
// Every word comes from strings-en.js ('pacts.*'); getters read the table when the UI draws, not at import (C10.3).
const gets = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { get: v, enumerable: true }]));
const g = (o, base = {}) => F(Object.defineProperties(base, gets(o)));
const signed = (n) => (n > 0 ? '+' : '') + n;
export const PACTS_TEXT = g({
  tab: () => $t('pacts.tab'), intro: () => $t('pacts.intro'), none: () => $t('pacts.none'),
  offerTerms: () => $t('pacts.offerTerms'), sendSquad: () => $t('pacts.sendSquad'), free: () => $t('pacts.free'), freeNote: () => $t('pacts.freeNote'),
  termsHead: () => $t('pacts.termsHead'), termsWaiting: () => $t('pacts.termsWaiting'), termsLater: () => $t('pacts.termsLater'),
  notYet: () => $t('pacts.notYet'), out: () => $t('pacts.out'), sent: () => $t('pacts.sent'), takeVassal: () => $t('pacts.takeVassal'), openPacts: () => $t('pacts.openPacts'),
}, {
  word: g({ war: () => $t('pacts.word.war'), truce: () => $t('pacts.word.truce'), peace: () => $t('pacts.word.peace'), trade: () => $t('pacts.word.trade'),
    defence: () => $t('pacts.word.defence'), alliance: () => $t('pacts.word.alliance'), tribute: () => $t('pacts.word.tribute'),
    vassal: () => $t('pacts.word.vassal'), liege: () => $t('pacts.word.liege') }),
  since: (y) => $t('pacts.since', { y }),
  score: (n) => $t('pacts.score', { n: signed(n) }),
  loyalty: (n) => $t('pacts.loyalty', { n }),
  tribIn: (n) => $t('pacts.tribIn', { n }),
  tribOut: (n) => $t('pacts.tribOut', { n }),
  truceTo: (y) => $t('pacts.truceTo', { y }),
  goal: (goal) => $t('pacts.goal', { goal }),
  vassalDone: (name) => $t('pacts.vassalDone', { name }),
  freeWhy: F({ scale: () => $t('pacts.freeWhy.scale'), watch: (c) => $t('pacts.freeWhy.watch', { watch: c.watch, raid: c.raid }), gov: () => $t('pacts.freeWhy.gov'), war: () => $t('pacts.freeWhy.war') }),
  goodwill: (n) => $t('pacts.goodwill', { n: signed(n) }),
  offers: g({ peace: () => $t('pacts.offers.peace'), tributeIn: () => $t('pacts.offers.tributeIn'), tributeOut: () => $t('pacts.offers.tributeOut') }),
  offerHelp: g({ peace: () => $t('pacts.offerHelp.peace'), tributeIn: () => $t('pacts.offerHelp.tributeIn'), tributeOut: () => $t('pacts.offerHelp.tributeOut') }),
  propose: (p) => $t('pacts.propose', { pact: p.toLowerCase() }),
  needs: g({ step: () => $t('pacts.needs.step'), war: () => $t('pacts.needs.war'), liege: () => $t('pacts.needs.liege') }, {
    goodwill: (n) => $t('pacts.needs.goodwill', { n }), coinAxis: () => $t('pacts.needs.coinAxis'),
    sharedEnemy: () => $t('pacts.needs.sharedEnemy'), ethicDist: (n) => $t('pacts.needs.ethicDist', { n }),
  }),
  outRow: (kind, place, day) => $t('pacts.outRow', { kind, place, day }),
  outLeaving: (kind, place) => $t('pacts.outLeaving', { kind, place }),
  waiting: (n) => $t('pacts.waiting', { n }),
  answers: g({ offer: () => $t('pacts.answers.offer'), ask: () => $t('pacts.answers.ask') }),
  termsScore: (n, goal) => (goal ? $t('pacts.termsScoreGoal', { n: signed(n), goal }) : $t('pacts.termsScore', { n: signed(n) })),
});
const T = PACTS_TEXT;
/** Does the `pact` command exist yet (A's commands.js)? */
const pactCmd = () => COMMAND_NAMES.includes('pact');
/** The Pacts tab shows: a hold in a world where pacts are live. */
export const pactsUi = (s) => { try { return !!(s && s.realm && realmRec(s) && pactsOn(s)); } catch (_) { return false; } };

const goalRow = (id) => (id ? PDATA.wargoal.find((g) => g.id === id) || null : null);
const goalWord = (id) => { const g = goalRow(id); return g ? `${g.name} (${g.terms.wins})` : null; };
const yearOf = (tick) => Math.floor(dayOf(tick) / DAYS_PER_YEAR) + 1;
const termsLetters = (s, civ = null) => { try { return pendingLetters(s).filter((l) => l.data && l.data.k === 'warTerms' && l.choices && (civ === null || l.data.civ === civ)); } catch (_) { return []; } };

/** The model of the Pacts tab: the liege first, then wars (by civ), then every other row by civ. */
export function pactRowsView(s) {
  const R = realmRec(s);
  if (!R) return [];
  const civs = R.tables.civs, out = [], L = liegeCiv(s);
  const one = (civ, pact, r) => {
    const c = civs[civ];
    if (!c || c.fell !== null) return null;
    const t = (r && r[3]) || {};
    return { civ, name: civName(c), pact, word: T.word[pact] || pact.toUpperCase(), since: r ? yearOf(r[2]) : null, score: pact === 'war' ? t.score | 0 : null,
      goal: pact === 'war' ? goalWord(t.goal || 'humble') : null, loyalty: pact === 'vassal' ? t.loyalty | 0 : null, n: t.n | 0, dir: t.dir || null,
      until: pact === 'truce' && Number.isInteger(t.until) ? Math.floor(t.until / DAYS_PER_YEAR) + 1 : null, goodwill: civGoodwill(s, civ) };   // the number Peoples and the Map show, and the terms read
  };
  if (L !== null && L !== undefined) { const x = one(L, 'liege', null); if (x) out.push(x); }
  const rows = (pactRows(s) || []).map((r) => one(r[0], PDATA.pact[r[1]].id, r)).filter(Boolean);
  rows.sort((a, b) => (a.pact === 'war' ? 0 : 1) - (b.pact === 'war' ? 0 : 1) || a.civ - b.civ);
  out.push(...rows.filter((r) => r.civ !== L));
  return out;
}

const btn = (label, act, fn, { primary = false, off = null, civ = null } = {}) => {
  const b = h('button.ec-act' + (primary ? '.primary' : ''), { type: 'button', 'data-act': act, ...(civ !== null ? { 'data-civ': String(civ) } : {}), text: label,
    style: { minHeight: '44px', height: 'auto', padding: '8px 12px', whiteSpace: 'normal', flex: '1 1 auto' } });
  if (off) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); } else onTap(b, fn);
  return b;
};
const line = (text, extra = {}) => h('p.ec-bio-d', { text, style: { margin: '2px 0', fontSize: 'var(--fs-2)' }, ...extra });
const mem = { open: null };
const again = (ctx) => { try { if (ctx.sheets && ctx.sheets.isOpen()) ctx.sheets.render(true); } catch (_) { /* closed */ } };

/** The next rung up the ladder from `pact` (null at alliance, war, liege or a side pact). */
function nextRung(pact) {
  if (!LADDER.includes(pact) || pact === 'war' || pact === 'truce') return null;
  const k = rankOf(pact) + 1;
  return k < LADDER.length ? LADDER[k] : null;
}
function needsWords(id, ease = 0) {
  const p = PDATA.pact.find((x) => x.id === id);
  if (!p) return '';
  return Object.entries(p.needs).filter(([k]) => T.needs[k]).map(([k, v]) => T.needs[k](k === 'goodwill' ? v - ease : v)).join(', ');
}

/** The Pacts tab. */
export function pactsPane(el, ctx, showSite) {
  const s = ctx.s, box = h('div.ec-pacts', { 'data-pane': 'pacts' });
  el.append(box);
  const rows = pactRowsView(s);
  {
    const out0 = expeditionsOut(s), wait0 = termsLetters(s);
    box.append(tiles([{ ic: 'banner', label: $t('mx.pac.pacts'), value: rows.length }, { ic: 'sword', label: $t('mx.pac.out'), value: out0.length, tone: out0.length ? 'warn' : '' }, { ic: 'book', label: $t('mx.pac.offers'), value: wait0.length, tone: wait0.length ? 'warn' : '' }]));
  }
  if (!rows.length) box.append(h('div', { 'data-pacts': 'empty' }, empty('banner', $t('mx.pac.noneTitle'), T.none)));
  for (const r of rows) box.append(pactRow(ctx, r, showSite));
  // squads out
  const out = expeditionsOut(s);
  if (out.length) {
    box.append(h('h3.ec-sub', { text: T.out }));
    for (const e of out) {
      const kind = (PDATA.expedition[e.kind] || {}).name || '';
      const place = expeditionPlace(s, e);
      const back = e.back >= 0 ? Math.floor(e.back / TICKS_PER_DAY) + 1 : null;
      box.append(h('div.ec-row', { 'data-row': 'pact-out', style: { minHeight: '52px' } }, h('span', { html: icon('banner'), style: { flex: 'none', width: '24px', display: 'inline-flex' } }),
        h('span.ec-row-n', { text: back !== null ? T.outRow(kind, place, back) : T.outLeaving(kind, place), style: { minWidth: '0', overflowWrap: 'anywhere' } })));
    }
  }
  // offers waiting
  const waiting = termsLetters(s);
  if (waiting.length) {
    const b = h('button.ec-row', { type: 'button', 'data-act': 'pact-offers' }, h('span', { html: icon('book'), style: { flex: 'none', width: '24px', display: 'inline-flex' } }),
      h('span.ec-row-n', { text: T.waiting(waiting.length) }), h('span', { html: icon('chev'), style: { flex: 'none', width: '20px', display: 'inline-flex' } }));
    onTap(b, () => openChoice(ctx, waiting[0], { back: true }));
    box.append(b);
  }
}

function pactRow(ctx, r, showSite) {
  const s = ctx.s;
  const item = h('section.ec-pact', { 'data-row': 'pact', 'data-civ': String(r.civ), 'data-pact': r.pact,
    style: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '10px 0', borderBottom: '1px solid var(--line-faint, rgba(201,151,62,0.2))' } });
  const right = r.pact === 'war' ? T.score(r.score) : r.pact === 'vassal' ? T.loyalty(r.loyalty) : r.pact === 'tribute' ? (r.dir === 'out' ? T.tribOut(r.n) : T.tribIn(r.n))
    : r.pact === 'truce' && r.until ? T.truceTo(r.until) : r.pact === 'liege' ? T.goodwill(r.goodwill) : r.since ? T.since(r.since) : '';
  item.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' } },
    h('b', { text: r.name, style: { flex: '1 1 auto', minWidth: '0', overflowWrap: 'anywhere', fontSize: 'var(--fs-3)' } }),
    h('span', { 'data-row': 'pact-word', text: r.word, style: { flex: 'none', fontWeight: '700', letterSpacing: '0.06em', fontSize: 'var(--fs-1)', color: r.pact === 'war' ? 'var(--bad, #e06a4f)' : 'var(--brass, #c9973e)' } }),
    h('span.ec-row-s', { 'data-row': 'pact-terms', text: right, style: { flex: 'none', fontSize: 'var(--fs-2)' } })));
  if (r.goal) item.append(line(T.goal(r.goal), { 'data-row': 'pact-goal' }));
  const acts = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } });
  if (r.pact === 'war') {
    const open = mem.open === r.civ;
    const ot = btn(T.offerTerms, 'pact-terms', () => { mem.open = open ? null : r.civ; again(ctx); }, { civ: r.civ, primary: !open });
    ot.setAttribute('aria-expanded', open ? 'true' : 'false');
    acts.append(ot, btn(T.sendSquad, 'pact-squad', () => openSendSquad(ctx, { civ: r.civ }, { showSite }), { civ: r.civ, off: !reachSites(s, r.civ).length }));
    item.append(acts);
    if (open) { const tb = termsBox(ctx, r); item.append(tb); requestAnimationFrame(() => { try { tb.scrollIntoView({ block: 'nearest' }); } catch (_) { /* gone */ } }); }
  } else if (r.pact === 'liege') {
    // v0.12.2: what still stands in the way is said here, not as a bare word after the tap
    let chk = null; try { chk = canDeclareFree(s); } catch (_) { /* a screen test's bare state */ }
    if (pactCmd()) { acts.append(btn(T.free, 'pact-free', () => { ctx.send({ t: 'pact', civ: r.civ, act: 'free' }, T.sent); again(ctx); }, { civ: r.civ, off: !!chk && !chk.ok })); item.append(acts); }
    if (chk && !chk.ok && T.freeWhy[chk.why]) item.append(line(T.freeWhy[chk.why](chk), { 'data-row': 'pact-needs' }));
    item.append(line(T.freeNote));
  } else {
    const nx = nextRung(r.pact);
    if (nx && pactCmd()) {
      const p = PDATA.pact.find((x) => x.id === nx), chk = canPact(s, r.civ, nx);
      acts.append(btn(T.propose(p.name), 'pact-propose', () => { ctx.send({ t: 'pact', civ: r.civ, act: 'propose', pact: nx }, T.sent); again(ctx); }, { civ: r.civ, off: !chk.ok }));
      item.append(acts);
      // v0.12.2: a small neighbour who thinks well of us may be taken as a vassal (the rule had no button)
      if (r.pact !== 'vassal' && canPact(s, r.civ, 'vassal').ok) acts.append(btn(T.takeVassal, 'pact-vassal', () => { ctx.send({ t: 'takeVassal', civ: r.civ }, T.vassalDone(r.name)); again(ctx); }, { civ: r.civ }));
      if (!chk.ok) item.append(line(T.notYet + (T.needs[chk.why] || needsWords(nx, lawEffect(s, 'pactEase'))), { 'data-row': 'pact-needs' }));
    }
  }
  return item;
}

/** The terms of a war, open in place: a waiting terms letter's own choices, else the hold's offers. */
function termsBox(ctx, r) {
  const s = ctx.s, box = h('div', { 'data-row': 'pact-termsbox', style: { display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '8px', borderLeft: '2px solid var(--line-soft, rgba(201,151,62,0.32))' } });
  const l = termsLetters(s, r.civ)[0];
  if (l) {
    box.append(line(T.termsWaiting), line(l.text || ''));
    l.choices.forEach((label, k) => box.append(btn(label, 'pact-answer-' + k, () => {
      const res = ctx.send({ t: 'letter', id: l.id, choice: k }, `${label}.`);
      if (res && res.ok) { mem.open = null; again(ctx); }
    }, { primary: k === 0 })));
    return box;
  }
  if (!pactCmd()) { box.append(line(T.termsLater, { 'data-row': 'pact-later' })); return box; }
  for (const how of ['peace', 'tributeIn', 'tributeOut']) {
    box.append(btn(T.offers[how], 'pact-offer-' + how, () => {
      const res = ctx.send({ t: 'pact', civ: r.civ, act: 'terms', how }, T.sent);
      if (res && res.ok) { mem.open = null; again(ctx); }
    }, { primary: how === 'peace' }), line(T.offerHelp[how]));
  }
  return box;
}

/** A terms letter's extra lines (letters.js openChoice): the score, their aim, what the answers do. */
export function termsNote(el, ctx, l) {
  if (!l || !l.data || l.data.k !== 'warTerms') return;
  const row = (pactRows(ctx.s) || []).find((x) => x[0] === l.data.civ && PDATA.pact[x[1]].id === 'war');
  const t = row ? row[3] : null;
  el.append(h('p.ec-note', { 'data-row': 'terms-note', text: (t ? T.termsScore(t.score | 0, goalWord(t.goal || 'humble')) + ' ' : '') + (T.answers[l.data.side] || '') }));
}

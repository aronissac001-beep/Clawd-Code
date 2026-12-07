// World > Pacts and terms (owner I; EMBERCROWN-CITY.md 9.8, 7.1-7.4; step C6.7). ui-raw: file - the C6.7 English rows
// (PACTS_TEXT) wait for their move into strings-en.js as pacts.* (a request in the C6.7 report); no t() here until then.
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
import { realmRec, liegeCiv, civGoodwill } from '../game/colony/factions.js';
import { pendingLetters } from '../game/threat/letters.js';
import { expeditionsOut } from '../game/colony/expeditions.js';
import { civName } from '../data/text/realm.js';
import { openSendSquad, expeditionPlace, reachSites } from './expeditionui.js';
import { openChoice } from './letters.js';

const F = Object.freeze;
export const PACTS_TEXT = F({
  tab: 'Pacts',
  intro: 'Every pact the hold keeps: wars and their score, truces, trade, defence, alliances, tribute and vassals. A war ends by terms.',
  none: 'The hold keeps no pacts yet. Every neighbour is at peace with it.',
  word: F({ war: 'WAR', truce: 'TRUCE', peace: 'PEACE', trade: 'TRADE', defence: 'DEFENCE', alliance: 'ALLIANCE', tribute: 'TRIBUTE', vassal: 'VASSAL', liege: 'LIEGE' }),
  since: (y) => `since Y${y}`,
  score: (n) => `score ${n > 0 ? '+' : ''}${n}`,
  loyalty: (n) => `loyalty ${n}`,
  tribIn: (n) => `pays ${n} a season`,
  tribOut: (n) => `we pay ${n} a season`,
  truceTo: (y) => `until Y${y}`,
  goal: (g) => `goal: ${g}`,
  goodwill: (g) => `goodwill ${g > 0 ? '+' : ''}${g}`,
  offerTerms: 'Offer terms',
  sendSquad: 'Send a squad',
  free: 'Declare ourselves free...',
  freeNote: 'Needs Town scale and a Watch at least as strong as the liege\'s raid; the government must agree. It means war with the liege.',
  termsHead: 'Terms',
  termsWaiting: 'Their terms letter waits for an answer:',
  offers: F({ peace: 'Offer peace (a truce)', tributeIn: 'Demand tribute', tributeOut: 'Offer tribute' }),
  offerHelp: F({
    peace: 'Two years without hosts. They take it when the war has turned against them.',
    tributeIn: 'They pay coins each season. They take it only when they are beaten (score +50).',
    tributeOut: 'The hold pays coins each season, and the war ends now.',
  }),
  termsLater: 'Terms come by letter: at +50 they offer to yield, at -50 they ask the hold to yield.',
  propose: (p) => `Propose a ${p.toLowerCase()}`,
  needs: F({ goodwill: (n) => `goodwill ${n}+`, coinAxis: () => 'a people that trades', sharedEnemy: () => 'a shared enemy', ethicDist: (n) => `ways within ${n} of ours`, step: 'one rung at a time', war: 'not while at war', liege: 'not with the liege' }),
  notYet: 'Not yet: ',
  out: 'Squads out',
  outRow: (kind, place, day) => `${kind} to ${place}, back about day ${day}`,
  outLeaving: (kind, place) => `${kind} to ${place}, leaving now`,
  waiting: (n) => `Offers waiting: ${n}`,
  sent: 'Sent.',
  answers: F({ offer: 'They yield. Accept peace ends the war with a truce; Demand tribute makes them pay each season; Fight on keeps the war.',
    ask: 'They want the hold to yield. Accepting or offering tribute ends the war with tribute paid each season; Fight on keeps the war.' }),
  termsScore: (n, g) => `The war stands at ${n > 0 ? '+' : ''}${n}${g ? '; their aim: ' + g : ''}.`,
  openPacts: 'World > Pacts',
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
      until: pact === 'truce' && Number.isInteger(t.until) ? Math.floor(t.until / DAYS_PER_YEAR) + 1 : null, goodwill: civGoodwill(s, civ) };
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
const line = (text, extra = {}) => h('p.ec-bio-d', { text, style: { margin: '2px 0', fontSize: '15px' }, ...extra });
const mem = { open: null };
const again = (ctx) => { try { if (ctx.sheets && ctx.sheets.isOpen()) ctx.sheets.render(true); } catch (_) { /* closed */ } };

/** The next rung up the ladder from `pact` (null at alliance, war, liege or a side pact). */
function nextRung(pact) {
  if (!LADDER.includes(pact) || pact === 'war' || pact === 'truce') return null;
  const k = rankOf(pact) + 1;
  return k < LADDER.length ? LADDER[k] : null;
}
function needsWords(id) {
  const p = PDATA.pact.find((x) => x.id === id);
  if (!p) return '';
  return Object.entries(p.needs).filter(([k]) => T.needs[k]).map(([k, v]) => T.needs[k](v)).join(', ');
}

/** The Pacts tab. */
export function pactsPane(el, ctx, showSite) {
  const s = ctx.s, box = h('div.ec-pacts', { 'data-pane': 'pacts' });
  el.append(box);
  const rows = pactRowsView(s);
  if (!rows.length) box.append(h('p.ec-note', { 'data-pacts': 'empty', text: T.none }));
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
    h('b', { text: r.name, style: { flex: '1 1 auto', minWidth: '0', overflowWrap: 'anywhere', fontSize: '16px' } }),
    h('span', { 'data-row': 'pact-word', text: r.word, style: { flex: 'none', fontWeight: '700', letterSpacing: '0.06em', fontSize: '14px', color: r.pact === 'war' ? 'var(--bad, #e06a4f)' : 'var(--brass, #c9973e)' } }),
    h('span.ec-row-s', { 'data-row': 'pact-terms', text: right, style: { flex: 'none', fontSize: '15px' } })));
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
    if (pactCmd()) { acts.append(btn(T.free, 'pact-free', () => { ctx.send({ t: 'pact', civ: r.civ, act: 'free' }, T.sent); again(ctx); }, { civ: r.civ })); item.append(acts); }
    item.append(line(T.freeNote));
  } else {
    const nx = nextRung(r.pact);
    if (nx && pactCmd()) {
      const p = PDATA.pact.find((x) => x.id === nx), chk = canPact(s, r.civ, nx);
      acts.append(btn(T.propose(p.name), 'pact-propose', () => { ctx.send({ t: 'pact', civ: r.civ, act: 'propose', pact: nx }, T.sent); again(ctx); }, { civ: r.civ, off: !chk.ok }));
      item.append(acts);
      if (!chk.ok) item.append(line(T.notYet + (T.needs[chk.why] || needsWords(nx)), { 'data-row': 'pact-needs' }));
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

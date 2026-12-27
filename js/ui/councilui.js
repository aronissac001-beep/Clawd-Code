// The Council (owner I; EMBERCROWN-CITY.md 9.4-9.6, step C3.7). Hold > Council: the hold's circles, their petitions,
// the Moot and the law book. Read-only views over M's js/game/city/* (circles, petitions, laws, unrest; the Moot of
// C3.5 through polity.seats); every change is a command (A: law, petitionSteward, quell, speech, letter).
//   polUi(s)                   the Council views are on: flags.js POLITY, or the hold already keeps a polity record
//   councilPane(el, ctx)       the Hold sheet's Council tab (holdui.js): the unrest bar, then Circles | Petitions | Moot | Laws
//   openCouncil(ctx, sub)      the Hold sheet on its Council tab, on sub 'circles' | 'petitions' | 'moot' | 'laws'
//   openPropose(ctx, law, opt) "Council / Propose" (9.6): who is for and against, what it needs, bargains, Call the vote
//   voteTally(s, law, opt)     { seats, need, needN, total, yes, no, unsure: [{ cid, name, n, stance }] } (pure)
//   petitionNote(el, ctx, l)   a petition letter's line: heard this season and the Council link (letters.js)
// Taps: the Council in 2 from the map (Hold, Council); a petition answered in 1 from its letter (letters.js choices) or
// in 2 from Petitions; a vote called in 3 from the Hold sheet (Council, an option of a law under Laws, Call the vote).
// UI memory only (never saved): the sub-tab.
// t-keys: council.*
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { empty } from './widgets.js';
import { def } from '../game/core/content.js';
import { gateOpen } from '../data/schema.js';
import { COMMANDS } from '../game/core/commands.js';
import { RULES, FAMILIES } from '../data/city/circles.js';
import { lifeStage } from '../game/people/family.js';
import { holderOf } from '../game/colony/offices.js';
import { polityRec, circlesOf, activeCircles, circleById, circleName, membersOf, rivalsOf, rowOf } from '../game/city/circles.js';
import { pendingPetitions, petitionView, heardThisSeason, stewardAnswers } from '../game/city/petitions.js';
import { lawBookView, stancesOn, voteNeed, lawOf, optionOf, govOf } from '../game/city/laws.js';
import { unrestView } from '../game/city/unrest.js';

export const COUNCIL_KEY = 'council';
const SUBS = Object.freeze(['circles', 'petitions', 'moot', 'laws']);
const mem = { sub: 'circles' };
const row44 = { minHeight: '44px' };
const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;

/** The Council views are on: the POLITY flag, or the hold already keeps a polity record. */
export const polUi = (s) => gateOpen('POLITY') || !!polityRec(s);

/** The Hold sheet on its Council tab. */
export async function openCouncil(ctx, sub = null) {
  if (sub && SUBS.includes(sub)) mem.sub = sub;
  const { openHold } = await import('./holdui.js');
  openHold(ctx, COUNCIL_KEY);
}

// ---- small pieces ------------------------------------------------------------------------------------------------
const chev = () => h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: 'none', width: '20px', display: 'inline-flex' } });
const main = (s) => h('span.ec-row-n', { text: s, style: { overflowWrap: 'anywhere' } });
const help = (s) => h('span.ec-row-help', { text: s });
const col = (...lines) => h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } }, ...lines);
function rowBtn(act, lines, fn, extra = {}) {
  const b = h('button.ec-row', { type: 'button', 'data-act': act, ...extra, style: { ...row44, alignItems: 'flex-start' } }, col(...lines), chev());
  onTap(b, fn);
  return b;
}
const info = (lines, extra = {}) => h('div.ec-row', { ...extra, style: row44 }, col(...lines));
function seg(label, opts, cur, act, pick) {
  const g = h('div.ec-seg', { role: 'radiogroup', 'aria-label': label, style: { flexWrap: 'wrap' } });
  for (const [k, lab] of opts) {
    const on = k === cur;
    const b = h('button.ec-seg-b' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': `${act}-${k}`, text: lab });
    onTap(b, () => pick(k));
    g.append(b);
  }
  return g;
}
function swRow(act, label, sub, on, tap) {
  const b = h('button.ec-row.ec-toggle.ec-swrow', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': act },
    h('span.ec-row-n', null, label, h('span.ec-row-help', { text: sub })), h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(b, () => { const now = b.getAttribute('aria-checked') !== 'true'; if (tap(now) !== false) b.setAttribute('aria-checked', now ? 'true' : 'false'); });
  return b;
}
function act(label, dataAct, fn, primary = false, disabled = null) {
  const b = h('button.ec-act' + (primary ? '.primary' : ''), { type: 'button', 'data-act': dataAct, text: label, style: { minHeight: '44px' } });
  if (disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
  else onTap(b, fn);
  return b;
}
const signed = (n) => (n > 0 ? '+' + n : String(n));
/** A circle's name where a line starts ("The Stroke-sworn"). */
const circleCap = (s, c) => circleName(s, c).replace(/^./, (x) => x.toUpperCase());
/** A circle's mood word from its standing (colour is never the only signal: the word is always shown). */
export const moodOf = (st) => (st >= 10 ? 'content' : st > -10 ? 'uneasy' : st > -30 ? 'aggrieved' : 'angry');
const moodWord = (st) => t('council.mood.' + moodOf(st | 0));
const famWord = (c) => t('council.fam.' + (FAMILIES[c.fam] ? c.fam : 'commons'));
const adults = (s) => s.col.filter((x) => alive(x) && lifeStage(x) === 'adult').length;
const refresh = (ctx) => { try { ctx.refreshSheet(); } catch (_) { /* closed */ } };

// ---- the Moot's seats (C3.5 writes polity.seats; until then the Council shows the split it would make) -----------
/** The seats of each live circle: [[cid, n]] (polity.seats, which the Moot (C3.5) writes while it sits; [] before). */
export function seatsOf(s) {
  const r = polityRec(s);
  if (!r || !r.seats) return [];
  return activeCircles(s).map((c) => [c.id, r.seats[c.id] | 0]).filter((x) => x[1] > 0);
}
/** The vote on changing law to opt, as the Council would call it now. */
export function voteTally(s, law, opt) {
  const need = voteNeed(s, law), seats = seatsOf(s), st = new Map(stancesOn(s, law, opt));
  const total = seats.reduce((a, x) => a + x[1], 0);
  const out = { need, total, seats: seats.length > 0, yes: 0, no: 0, needN: 0, rows: [] };
  for (const [cid, n] of seats) {
    const c = circleById(s, cid), v = st.get(cid) | 0;
    out.rows.push({ cid, name: circleCap(s, c), n, stance: v });
    if (v > 0) out.yes += n; else if (v < 0) out.no += n;
  }
  out.needN = need === 'twothirds' ? Math.ceil((2 * total) / 3) : Math.floor(total / 2) + 1;   // moot.js carries()
  return out;
}

// ---- the pane ----------------------------------------------------------------------------------------------------
/** The Hold sheet's Council tab. */
export function councilPane(el, ctx) {
  const s = ctx.s, box = h('div.ec-council', { 'data-pane': 'council' });
  el.append(box);
  if (!polityRec(s) || !circlesOf(s).length) {
    box.append(empty('banner', t('mx.cou.noneTitle'), t('council.none', { n: RULES.mootAdults })));
    if (!polityRec(s)) return;
  }
  box.append(unrestBar(s));
  const np = pendingPetitions(s).length;
  const labs = { circles: t('council.sub.circles'), petitions: np ? t('council.petitionsN', { n: np }) : t('council.sub.petitions'), moot: t('council.sub.moot'), laws: t('council.sub.laws') };
  box.append(seg(t('hold.tab.council'), SUBS.map((k) => [k, labs[k]]), mem.sub, 'cou-sub', (k) => { mem.sub = k; refresh(ctx); }));
  const body = h('div', { 'data-sub': mem.sub });
  box.append(body);
  if (mem.sub === 'petitions') petitionsSub(body, ctx);
  else if (mem.sub === 'moot') mootSub(body, ctx);
  else if (mem.sub === 'laws') lawsSub(body, ctx);
  else circlesSub(body, ctx);
}

function unrestBar(s) {
  let v = null;
  try { v = unrestView(s); } catch (_) { v = null; }
  const u = v ? Math.max(0, Math.min(100, v.u | 0)) : 0;
  const word = t('council.band.' + ((v && v.band) || 'calm'));
  return h('div.ec-need.' + (u >= 40 ? 'warn' : 'good'), { role: 'meter', 'aria-label': t('council.unrestAria', { n: u, word }), 'aria-valuenow': String(u), 'aria-valuemin': '0', 'aria-valuemax': '100', 'data-row': 'cou-unrest', style: { margin: '6px 0' } },
    h('span.ec-need-n', { text: t('council.unrest') }), h('span.ec-skill-bar', null, h('i', { style: { width: u + '%' } })), h('b.ec-skill-l', { text: `${u} ${word}` }));
}

// ---- Circles -----------------------------------------------------------------------------------------------------
function circlesSub(el, ctx) {
  const s = ctx.s, pets = pendingPetitions(s);
  const list = activeCircles(s).slice().sort((a, b) => (b.pw | 0) - (a.pw | 0) || (a.id < b.id ? -1 : 1));
  if (!list.length && circlesOf(s).length) el.append(h('p.ec-note', { text: t('council.noCircles') }));
  for (const c of list) {
    const lines = [main(t('council.circleLine', { name: circleCap(s, c), fam: famWord(c), pw: c.pw | 0 })),
      help(t('council.standingLine', { st: signed(c.st | 0), mood: moodWord(c.st) }))];
    const p = pets.find((x) => x.c === c.id);
    if (p) { const row = def('circleDemand', p.d); lines.push(help(t('council.wants', { what: row ? row.text : p.d }))); }
    const rv = rivalsOf(s, c.id);
    if (rv.length) lines.push(help(t('council.rivals', { list: rv.map((r) => circleName(s, circleById(s, r.cid))).join(', ') })));
    el.append(rowBtn('cou-circle', lines, () => openCircle(ctx, c.id), { 'data-cid': c.id }));
  }
  el.append(swRow('cou-steward', t('council.steward'), t('council.stewardHelp'), stewardAnswers(s), (on) => { const r = ctx.send({ t: 'petitionSteward', on }); return !!(r && r.ok); }));
}

/** "Council / a circle": who, how strong, how they feel, their rivals and members; Quell (the Watch) and the Speaker. */
function openCircle(ctx, cid) {
  ctx.openSheet(t('council.title'), (el) => {
    const s = ctx.s, c = circleById(s, cid);
    if (!c) { el.append(h('p.ec-note', { text: t('council.gone') })); return; }
    const row = rowOf(c);
    el.append(h('h3.ec-sub', { text: circleCap(s, c) }));
    if (row && row.text) el.append(h('p.ec-note', { text: row.text }));
    el.append(info([main(t('council.circleLine', { name: famWord(c), fam: t('council.members', { n: membersOf(s, cid).length }), pw: c.pw | 0 })),
      help(t('council.standingLine', { st: signed(c.st | 0), mood: moodWord(c.st) }))], { 'data-row': 'cou-circle-facts' }));
    const seats = seatsOf(s).find((x) => x[0] === cid);
    if (seats) el.append(info([main(t('council.seatsOf', { n: seats[1] }))]));
    const rv = rivalsOf(s, cid);
    if (rv.length) el.append(info([main(t('council.rivalsH')), help(rv.map((r) => `${circleName(s, circleById(s, r.cid))} (${t('council.rivalCost', { n: r.cost })})`).join(', '))]));
    const p = pendingPetitions(s).find((x) => x.c === cid);
    if (p) el.append(petitionCard(ctx, petitionView(s, p)));
    const qr = (() => { try { return canQuellWhy(s, cid); } catch (_) { return 'no'; } })();
    const acts = h('div.ec-choices');
    acts.append(act(t('council.quell'), 'cou-quell', () => { ctx.send({ t: 'quell', cid }, t('council.quelled')); refresh(ctx); }, false, qr));
    el.append(acts);
    el.append(h('p.ec-note', { text: qr ? t('council.quellNo', { why: qr }) : t('council.quellHelp') }));
  }, { push: true });
}
function canQuellWhy(s, cid) {
  // unrestView(s).quell answers for the angriest circle only; the rule for any circle is the same check
  const c = circleById(s, cid);
  if (!c) return t('council.noCircle');
  if (c.fam === 'watch') return t('council.quellWatch');
  const anySoldier = !!holderOf(s, 'marshal') || s.col.some((x) => alive(x) && (x.soldier || (x.squad !== null && x.squad !== undefined)));
  return anySoldier ? null : t('council.noWatch');
}

// ---- Petitions ---------------------------------------------------------------------------------------------------
function petitionCard(ctx, v) {
  const s = ctx.s;
  const box = h('div.ec-card', { 'data-row': 'cou-pet', 'data-pid': String(v.id), style: { padding: '8px 0' } });
  box.append(h('h3.ec-sub', { text: t('council.petitionOf', { circle: v.circle }) }));
  box.append(h('p.ec-letter-t', { text: v.text }));
  box.append(h('p.ec-row-help', { text: t('council.standingPower', { st: signed(v.standing | 0), pw: v.power | 0, days: v.days }) }));
  box.append(h('p.ec-row-help', { text: t('council.ifGranted', { list: v.grant.map(([cid, d]) => `${circleName(s, circleById(s, cid))} ${signed(d)}`).join(', ') }) }));
  if (v.breaksLaw) box.append(h('p.ec-row-help', { text: t('council.breaksLaw') }));
  if (v.st === 'grant' || v.st === 'promise') {
    box.append(h('p.ec-row-help', { text: t('council.pledged.' + v.st, { n: v.daysLeft === null ? '-' : v.daysLeft }) }));
  } else if (v.letterId !== null) {
    const acts = h('div.ec-choices');
    ['grant', 'promise', 'refuse'].forEach((k, i) => acts.append(act(t('council.' + k), 'cou-pet-' + k, () => { ctx.send({ t: 'letter', id: v.letterId, choice: i }, t('council.answered.' + k)); refresh(ctx); }, i === 0)));
    box.append(acts);
  } else box.append(h('p.ec-row-help', { text: t('council.waiting') }));
  return box;
}
function petitionsSub(el, ctx) {
  const s = ctx.s, list = pendingPetitions(s);
  el.append(h('p.ec-row-help', { text: t('council.heard', { n: heardThisSeason(s), m: RULES.petitionsPerSeason | 0 }), style: { margin: '6px 0' } }));
  if (!list.length) el.append(h('p.ec-note', { text: t('council.noPetitions') }));
  for (const p of list) el.append(petitionCard(ctx, petitionView(s, p)));
  // pledges still open (granted or promised, judged later)
  const pledged = polityRec(s) && polityRec(s).pet ? polityRec(s).pet.list.filter((p) => p.st === 'grant' || p.st === 'promise') : [];
  if (pledged.length) {
    el.append(h('h3.ec-sub', { text: t('council.pledges') }));
    for (const p of pledged) {
      const v = petitionView(s, p);
      el.append(info([main(t('council.petitionOf', { circle: v.circle })), help(v.text), help(t('council.pledged.' + v.st, { n: v.daysLeft === null ? '-' : v.daysLeft }))], { 'data-row': 'cou-pledge' }));
    }
  }
}

// ---- Moot --------------------------------------------------------------------------------------------------------
function mootSub(el, ctx) {
  const s = ctx.s, gov = govOf(s), n = adults(s), seats = seatsOf(s);
  el.append(info([main(t('council.gov', { name: gov.name })), help(t('council.govMoot.' + (gov.moot === 'vote' ? 'vote' : 'advise')))], { 'data-row': 'cou-gov' }));
  const sp = holderOf(s, 'speaker') || holderOf(s, 'thane');
  el.append(info([main(sp ? t('council.speakerIs', { name: sp.name }) : t('council.noSpeaker'))], { 'data-row': 'cou-speaker' }));
  if (!seats.length) el.append(h('p.ec-note', { text: t('council.noMoot', { n: RULES.mootAdults, have: n }) }));
  else {
    el.append(h('h3.ec-sub', { text: t('council.seatsH', { n: seats.reduce((a, x) => a + x[1], 0) }) }));
    for (const [cid, k] of seats.slice().sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
      const c = circleById(s, cid);
      el.append(info([main(t('council.seatRow', { name: circleCap(s, c), n: k })), help(t('council.standingLine', { st: signed(c.st | 0), mood: moodWord(c.st) }))], { 'data-row': 'cou-seat' }));
    }
  }
  let v = null;
  try { v = unrestView(s); } catch (_) { v = null; }
  const acts = h('div.ec-choices');
  acts.append(act(t('council.propose'), 'cou-to-laws', () => { mem.sub = 'laws'; refresh(ctx); }, true));
  acts.append(act(t('council.speech'), 'cou-speech', () => { ctx.send({ t: 'speech' }, t('council.spoke')); refresh(ctx); }, false, v && v.speech ? v.speech : null));
  el.append(acts);
  if (v && v.speech) el.append(h('p.ec-note', { text: t('council.speechNo', { why: v.speech }) }));
  else el.append(h('p.ec-note', { text: t('council.speechHelp') }));
}

// ---- Laws --------------------------------------------------------------------------------------------------------
function lawsSub(el, ctx) {
  const s = ctx.s;
  let book = null;
  try { book = lawBookView(s); } catch (_) { book = null; }
  if (!book) { el.append(h('p.ec-note', { text: t('council.noBook') })); return; }
  el.append(h('p.ec-row-help', { text: t('council.lawsHelp'), style: { margin: '6px 0' } }));
  for (const cat of book.cats) {
    if (!cat.laws.length) continue;
    el.append(h('h3.ec-sub', { text: cat.name }));
    for (const L of cat.laws) {
      const cur = L.options.find((o) => o.id === L.cur);
      const lines = [main(t('council.lawLine', { name: L.name, cur: cur ? cur.name : L.cur }))];
      if (L.pend) { const po = L.options.find((o) => o.id === L.pend.opt); lines.push(help(t('council.lawPend', { opt: po ? po.name : L.pend.opt }))); }
      else if (L.cooldown) lines.push(help(t('council.lawCool', { n: L.cooldown })));
      lines.push(help(L.vote ? t('council.lawVote.' + L.vote) : t('council.lawHead')));
      el.append(info(lines, { 'data-row': 'cou-law', 'data-law': L.id }));
      if (L.pend || L.cooldown) continue;
      const g = h('div.ec-rchips', { style: { justifyContent: 'flex-start', flexWrap: 'wrap', gap: '6px', margin: '0 0 8px' } });
      for (const o of L.options) {
        if (o.id === L.cur) continue;
        const b = h('button.ec-chip', { type: 'button', 'data-act': 'cou-opt', 'data-law': L.id, 'data-opt': o.id, text: o.name, style: { minHeight: '44px', minWidth: '44px', fontSize: 'var(--fs-2)' } });
        onTap(b, () => openPropose(ctx, L.id, o.id));
        g.append(b);
      }
      el.append(g);
    }
  }
}

/** What an option changes, in numbers, from its own row: 'Work speed +10 %, mood -3, sleep -2 hours'. What holds while the
 *  law is in force is its own size; goodwill and standing move once, by the difference from the option it replaces. */
export function effectWords(o, cur = null) {
  const to = (o && o.effects) || {}, from = (cur && cur.effects) || {}, once = (k) => k === 'goodwill' || k.endsWith('Standing');
  const keys = [...Object.keys(to), ...Object.keys(from).filter((k) => once(k) && !(k in to))];
  const sg = (n) => (n > 0 ? '+' : '-') + Math.abs(n);
  return keys.map((k) => [k, (to[k] | 0) - (once(k) ? from[k] | 0 : 0)]).filter(([, n]) => n).map(([k, n]) => (k === 'tradePct' && n < 0 ? t('council.fx.tradeWorse', { n: -n }) : t('council.fx.' + k, { n: k === 'coinsSeason' || k === 'pactEase' || k === 'tradePct' ? n : sg(n) }))).join(', ').replace(/^./, (x) => x.toUpperCase());   // t-keys: council.fx.sentence council.fx.crimePct council.fx.workPct council.fx.learnPct council.fx.moodAdd council.fx.restHours council.fx.qualityAdd council.fx.guildPower council.fx.coinsSeason council.fx.tradePct council.fx.migrantsPct council.fx.goodwill council.fx.pactEase council.fx.commonsStanding council.fx.watchStanding council.fx.templeStanding council.fx.kinStanding
}

/** "Council / Propose" (9.6). */
export function openPropose(ctx, law, opt) {
  ctx.openSheet(t('council.proposeTitle'), (el) => {
    const s = ctx.s, row = def('law', law), o = optionOf(law, opt), cur = optionOf(law, lawOf(s, law));
    if (!row || !o) { el.append(h('p.ec-note', { text: t('council.gone') })); return; }
    const cat = def('lawCat', row.cat);
    el.append(h('h3.ec-sub', { text: t('council.proposeLine', { cat: cat ? cat.name : row.cat, law: row.name, from: cur ? cur.name : '-', to: o.name }) }));
    if (o.text) el.append(h('p.ec-note', { text: o.text }));
    const fx = effectWords(o, cur);
    if (fx) el.append(h('p.ec-row-help', { 'data-row': 'cou-effects', text: fx }));
    const v = voteTally(s, law, opt);
    const box = h('div', { 'data-row': 'cou-tally' });
    el.append(box);
    if (v.need && v.seats) {
      const side = (k) => v.rows.filter((r) => r.stance === k);
      const line = (lab, list, sum) => info([main(`${lab}: ${list.length ? list.map((r) => `${r.name} ${r.n}`).join(', ') : t('council.nobody')}${sum !== null ? ` = ${sum}` : ''}`)]);
      box.append(line(t('council.for'), side(1), v.yes), line(t('council.against'), side(-1), v.no), line(t('council.unsure'), side(0), null));
      box.append(h('p.ec-row-help', { text: t('council.needs.' + v.need, { total: v.total, n: v.needN }), style: { margin: '6px 0' } }));
      // bargains (5.5): swing one circle not yet for it: grant its waiting petition, or a gift from stock. With A's
      // `bargain { cid, how, pid? }` command (moot.js bargainCmd) the swing holds for today's vote; before it, the grant
      // goes through the petition's letter.
      const BARGAIN = 'bargain' in COMMANDS;
      const notFor = v.rows.filter((r) => r.stance <= 0);
      const pets = pendingPetitions(s).map((p) => petitionView(s, p)).filter((p) => (BARGAIN || p.letterId !== null) && notFor.some((r) => r.cid === p.cid));
      if (pets.length || (BARGAIN && notFor.length)) el.append(h('h3.ec-sub', { text: t('council.winOver') }));
      for (const p of pets.slice(0, 3)) {
        el.append(act(t('council.grantTheirs', { circle: p.circle }), 'cou-bargain', () => {
          if (BARGAIN) ctx.send({ t: 'bargain', cid: p.cid, how: 'petition', pid: p.id }, t('council.answered.grant'));
          else ctx.send({ t: 'letter', id: p.letterId, choice: 0 }, t('council.answered.grant'));
          refresh(ctx);
        }));
      }
      if (BARGAIN) for (const r of notFor.slice(0, 2)) el.append(act(t('council.giftTo', { circle: r.name }), 'cou-gift', () => { ctx.send({ t: 'bargain', cid: r.cid, how: 'gift' }, t('council.gifted')); refresh(ctx); }));
    } else if (v.need) box.append(h('p.ec-note', { text: row.cat === 'rule' ? t('council.needMootRule') : t('council.noMootYet') }));
    else box.append(h('p.ec-note', { text: t('council.headDecides') }));
    const label = v.need && v.seats ? t('council.callVote') : t('council.change');
    const res = h('p.ec-note', { 'data-row': 'cou-result', 'aria-live': 'polite' });
    const b = act(label, 'cou-call', () => {
      const r = ctx.send({ t: 'law', law, opt });
      const vt = r && r.vote ? t('council.voteWas', { yes: r.vote.yes | 0, no: r.vote.no | 0 }) : '';
      res.textContent = r && r.ok ? t('council.passed') + vt : `${(r && r.reason) || t('council.failed')}${vt}`;
      b.disabled = true;
    }, true);
    el.append(h('div.ec-choices', null, b), res);
  }, { push: true });
}

// ---- the petition letter (letters.js) ------------------------------------------------------------------------------
/** A petition letter's footnote: petitions heard this season, and the Council link. */
export function petitionNote(el, ctx, l) {
  if (!l || !l.data || l.data.k !== 'plea' || l.data.pid === undefined) return;
  const s = ctx.s;
  el.append(h('p.ec-note', { text: t('council.heard', { n: heardThisSeason(s), m: RULES.petitionsPerSeason | 0 }) }));
  const b = h('button.ec-row', { type: 'button', 'data-act': 'cou-letter-open', style: row44 }, col(main(t('council.openCouncil'))), chev());
  onTap(b, () => { mem.sub = 'petitions'; openCouncil(ctx, 'petitions'); });
  el.append(b);
}

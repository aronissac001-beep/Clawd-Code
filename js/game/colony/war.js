// Wars of the hold: causes, goals, a score and terms (EMBERCROWN-CITY.md 7.2, H24; step C6.3). Owner K.
// Data: js/data/realm/pacts.js (DATA.wargoal, WAR_SCORE, TERMS, WAR_CAUSES; owner G). The pact row itself is pacts.js's.
//
// Saved state: the war pact row of pacts.js, s.colony.trade.dip.pacts [civ, state 'war', since, terms], whose terms are
//   { score, goal, by: 'them' | 'hold', cause, off }   score -100..+100 (the hold's side); goal a DATA.wargoal id; by: who
//   declared; cause a WAR_CAUSES id or null; off: 1 while an offer letter (score >= +50) was sent and the score has not
//   fallen back under +offerAt - TERMS_HYST since, -1 likewise for an ask letter (score <= -50), else 0.
// and s.colony.trade.dip.wend = [[civ, day]] (the day each civ's last war with the hold ended; capped, created lazily).
// Nothing is drawn: every rule here is a pure function of the save (no stream, no hash).
//
// Declarations (7.2): at the season tick (realm/tick.js realmTickSystem calls warSeason) each living civ in reach that is
// at peace with the hold computes hostility = ethic distance x 2 + grievances + pressure (known wealth and fame against
// its strength) + digging under its side - goodwill; the first civ (by id) over WAR.declareAt declares war, goal Humble.
// The hold may declare war itself (declareWar; the command and the screen are C6.7's). Score (warEvent): raids repelled
// +10, a siege broken +25, a figure captured +15, an expedition won +10..+20 (expeditions.js gives the number), a district
// overrun -25, a squad lost -10. At +50 the enemy offers terms; at -50 the hold is offered terms: a choice letter
// (accept, counter with tribute, refuse). A season later an unanswered or refused offer is made again while the score
// still stands there. A lost war costs every vassal loyalty (pacts.js vassalLoyalty, lostWar).
// Live only where pacts are live (pacts.js pactsOn): a hold without the record and with PACTS closed never runs any of it.

import { dayOf } from '../core/time.js';
import { DATA as PDATA, WAR_SCORE, TERMS, WAR_CAUSES } from '../../data/realm/pacts.js';
import { realmRec, sitesNow, liegeCiv, civGoodwill } from './factions.js';
import { dipRec, civTitle, offenceStep, siegeCivs } from './diplomacy.js';
import { scaleIdx } from '../city/scale.js';
import { DEMANDS } from '../../data/realm/ethics.js';
import { pactsOn, ensurePacts, pactRow, pactRows, pactOf, pactFacts, setPact, vassalLoyalty, tributes } from './pacts.js';
import { onExpeditionDone, heldKin } from './expeditions.js';
import { onTap } from './ledger.js';
import { reportOf, REPORT } from '../threat/know.js';
import { levyFull } from '../threat/ladder.js';
import { sendLetter, fillText, onChoice } from '../threat/letters.js';
import { legendEvent } from './legends.js';

export const WAR_V = 1;
/**
 * Declaration numbers (7.2; G may move them to js/data/realm/pacts.js). declareAt: the hostility a civ must pass;
 * grief: points per grievance (an oath the hold broke with it, offence step 3, a siege cause); dig: digging under its
 * side (an open depth demand that the hold has dug past); pressDiv / pressMax: pressure = min(pressMax,
 * (known wealth / 1000 + known fame) x its full levy / pressDiv); coolDays: days after a war with the hold ends before
 * the same civ may declare again; endKeep: rows kept in dip.wend; hyst: an offer is made again only after the score
 * fell back this far from its bound.
 */
export const WAR = Object.freeze({ declareAt: 80, grief: 25, dig: 15, pressDiv: 4000, pressMax: 40, coolDays: 2 * 112, endKeep: 16, hyst: 20 });
const TX = Object.freeze({
  title: 'War',
  declared: '{civ} declare war on the hold. Their aim: {goal}',
  declaredHold: 'The hold declares war on {civ}. Our aim: {goal}',
  offer: '{civ} send word: they will lay down arms. The war stands at {score} in our favour.',
  ask: '{civ} send word: lay down arms on their terms ({goal}). The war stands at {score} against us.',
  peace: 'The war with {civ} is over. A truce holds for two years.',
  tributeIn: 'The war with {civ} is over. They will pay tribute each season.',
  tributeOut: 'The war with {civ} is over. The hold will pay them tribute each season.',
  refused: 'The hold refused the terms of {civ}. The war goes on.',
});
/** Choice labels of a terms letter (offer: they yield; ask: we are asked to yield). */
export const TERMS_CHOICES = Object.freeze({
  offer: Object.freeze(['Accept peace', 'Demand tribute', 'Fight on']),
  ask: Object.freeze(['Accept their terms', 'Offer tribute', 'Fight on']),
});
const Cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const goalRow = (id) => PDATA.wargoal.find((g) => g.id === id) || null;
const goalText = (id) => { const g = goalRow(id); return g ? g.text.charAt(0).toLowerCase() + g.text.slice(1) : 'war'; };
const clamp = (v) => Math.max(TERMS.min, Math.min(TERMS.max, v));

// ---- reading ---------------------------------------------------------------------------------------------------------
/** The war terms with civ ({ score, goal, by, cause, off }), or null when the hold is not at war with it. */
export function warWith(s, civ) {
  const r = pactRow(s, civ);
  return r && PDATA.pact[r[1]].id === 'war' ? r[3] : null;
}
/** The civs at war with the hold, ascending. */
export const warsOf = (s) => (pactRows(s) || []).filter((r) => PDATA.pact[r[1]].id === 'war').map((r) => r[0]);
/** The war score with civ (0 when not at war). */
export const warScore = (s, civ) => { const w = warWith(s, civ); return w ? w.score | 0 : 0; };
/** Is civ under a truce with the hold (no hosts either way, 7.1)? The arrivals planner reads this (H request). */
export const truceWith = (s, civ) => pactOf(s, civ) === 'truce';
/** Hosts from civ are stopped by a pact (truce: no hosts; vassal: its raids stop). */
export function hostsStopped(s, civ) { const p = pactOf(s, civ); return p === 'truce' || p === 'vassal'; }

/** The war goals the hold may name against civ now (7.2 needs): ids in data order. `over` replaces facts (tests). */
export function goalsAgainst(s, civ, over = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(over, k);
  const f = {
    siteNextToDistrict: has('siteNextToDistrict') ? !!over.siteNextToDistrict : false,   // districts: C7
    kinHeld: has('kinHeld') ? !!over.kinHeld : heldKin(s, civ).length > 0,
    liege: has('liege') ? !!over.liege : civ === liegeCiv(s),
    scale: has('scale') ? over.scale : scaleIdx(s),
    slainFigure: has('slainFigure') ? !!over.slainFigure : false,
  };
  const out = [];
  for (const g of PDATA.wargoal) {
    const n = g.needs;
    if (n.siteNextToDistrict && !f.siteNextToDistrict) continue;
    if (n.kinHeld && !f.kinHeld) continue;
    if (n.liege && !f.liege) continue;
    if (n.scale === 'town' && !(f.scale >= 1)) continue;
    if (n.slainFigure && !f.slainFigure) continue;
    out.push(g.id);
  }
  return out;
}

/**
 * Hostility of civ toward the hold (7.2), with its parts: { v, ethic, grief, press, dig, gw }. `over`: facts to replace
 * (tests): ethicDist, goodwill, grievances, pressure, digging.
 */
export function hostility(s, civ, over = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(over, k);
  const R = realmRec(s);
  const ethic = 2 * (has('ethicDist') ? over.ethicDist | 0 : pactFacts(s, civ, { goodwill: 0, coinAxis: 0, sharedEnemy: false, levyPct: 100, siteSize: 0, travelDays: 0 }).ethicDist);
  const gw = has('goodwill') ? over.goodwill | 0 : civGoodwill(s, civ);
  let grief = 0, dig = 0, press = 0;
  if (has('grievances')) grief = (over.grievances | 0) * WAR.grief;
  else {
    const d = dipRec(s);
    const oaths = d && Array.isArray(d.broken) ? d.broken.filter((b) => b[0] === civ).length : 0;
    grief = (Math.min(2, oaths) + (offenceStep(s, civ) >= 3 ? 1 : 0) + (siegeCivs(s).includes(civ) ? 1 : 0)) * WAR.grief;
  }
  if (has('digging')) dig = over.digging ? WAR.dig : 0;
  else { const d = dipRec(s); dig = d && Array.isArray(d.open) && d.open.some((x) => x.civ === civ && (x.cnt | 0) > 0 && DEMANDS[x.row] && DEMANDS[x.row].cond === 'depth') ? WAR.dig : 0; }
  if (has('pressure')) press = over.pressure | 0;
  else if (R && s.realm) {
    const rep = reportOf(s, civ);
    if (rep) {
      const full = levyFull(R, sitesNow(s, R), s.realm.rx, s.realm.ry, civ);
      const temp = Math.floor((rep[REPORT.wealth] | 0) / 1000) + (rep[REPORT.fame] | 0);
      press = Math.min(WAR.pressMax, Math.floor((temp * full) / WAR.pressDiv));
    }
  }
  return { v: ethic + grief + press + dig - gw, ethic, grief, press, dig, gw };
}

// ---- declaring -----------------------------------------------------------------------------------------------------
function letter(s, kind, key, vars, data, extra = {}) {
  const t = fillText(TX[key], vars);
  return sendLetter(s, kind, { title: TX.title, text: t, data: { k: 'war', ...data }, ...extra });
}
function causeOf(s, civ) {
  const d = dipRec(s);
  if (d && Array.isArray(d.broken) && d.broken.some((b) => b[0] === civ)) return 'oathBroken';
  if (offenceStep(s, civ) >= 3) return 'offence';
  return null;
}
/** Begin a war (both directions). Returns { ok, why }. */
function beginWar(s, civ, by, goal, cause) {
  const r = setPact(s, civ, 'war', { over: { declared: true } });
  if (!r.ok) return r;
  const w = warWith(s, civ);
  w.score = 0; w.goal = goal; w.by = by; w.cause = cause && WAR_CAUSES.includes(cause) ? cause : null; w.off = 0;
  const R = realmRec(s), civT = civTitle(R, civ);
  const t = letter(s, 'incident', by === 'them' ? 'declared' : 'declaredHold', { civ: Cap(civT), goal: goalText(goal) }, { civ, ev: 'declared', goal, by }).text;
  legendEvent(s, 'renown', [], t);
  return { ok: true, why: null };
}
/** The hold declares war on civ with goal `goal` (a goal goalsAgainst allows). `over`: goal facts (tests). */
export function declareWar(s, civ, goal = 'humble', { cause = null, over = {} } = {}) {
  if (!pactsOn(s)) return { ok: false, why: 'off' };
  if (!goalsAgainst(s, civ, over).includes(goal)) return { ok: false, why: 'goal' };
  return beginWar(s, civ, 'hold', goal, cause);
}
/** The civs that may declare on the hold now: living, not the liege, at peace, home in reach, past their cooldown. */
function candidates(s, R) {
  const day = dayOf(s.tick), d = dipRec(s), ended = (d && d.wend) || [], sites = sitesNow(s, R), L = liegeCiv(s), out = [];
  for (const c of R.tables.civs) {
    if (!c || c.fell !== null || c.id === L) continue;
    if (pactOf(s, c.id) !== 'peace') continue;
    const e = ended.find((x) => x[0] === c.id);
    if (e && day - e[1] < WAR.coolDays) continue;
    if (!(levyFull(R, sites, s.realm.rx, s.realm.ry, c.id) > 0)) continue;
    out.push(c.id);
  }
  return out;
}
/**
 * The season turn (realm/tick.js, at the season tick): one declaration at most (the first civ by id whose hostility
 * passes WAR.declareAt), then the standing offers are made again. A no-op unless pactsOn. Returns the declaring civ or null.
 */
export function warSeason(s, R = realmRec(s)) {
  if (!R || !s.realm || !s.colony || !s.colony.trade || !pactsOn(s)) return null;
  ensurePacts(s);
  let who = null;
  for (const civ of candidates(s, R)) {
    if (hostility(s, civ).v > WAR.declareAt) { who = civ; break; }
  }
  if (who !== null) beginWar(s, who, 'them', 'humble', causeOf(s, who));
  for (const civ of warsOf(s)) { const w = warWith(s, civ); if (w) { w.off = 0; checkTerms(s, civ, w); } }
  return who;
}

// ---- the score ---------------------------------------------------------------------------------------------------------
const pendingTerms = (s, civ) => ((s.st && s.st.letters) || []).some((l) => l.data && l.data.k === 'warTerms' && l.data.civ === civ);
/** Send an offer or an ask letter when the score stands at a bound and none is pending (7.2). */
function checkTerms(s, civ, w) {
  const sc = w.score | 0;
  if (w.off === 1 && sc < TERMS.offerAt - WAR.hyst) w.off = 0;
  if (w.off === -1 && sc > TERMS.askAt + WAR.hyst) w.off = 0;
  if (pendingTerms(s, civ)) return null;
  const side = sc >= TERMS.offerAt && w.off !== 1 ? 'offer' : sc <= TERMS.askAt && w.off !== -1 ? 'ask' : null;
  if (!side) return null;
  w.off = side === 'offer' ? 1 : -1;
  const civT = civTitle(realmRec(s), civ);
  return sendLetter(s, 'choice', { title: TX.title, text: fillText(TX[side], { civ: Cap(civT), score: Math.abs(sc), goal: goalText(w.goal) }),
    data: { k: 'warTerms', civ, side }, choices: TERMS_CHOICES[side].slice(), deflt: 2, hours: 48 });
}
/**
 * A war score event with civ (7.2): key a WAR_SCORE key ('raidRepelled', 'siegeBroken', 'figureCaptured',
 * 'districtOverrun', 'squadLost'), or 'expeditionWon' with n (10..20). Returns the new score, or null when not at war.
 */
export function warEvent(s, civ, key, n = null) {
  const w = warWith(s, civ);
  if (!w) return null;
  let d = WAR_SCORE[key];
  if (Array.isArray(d)) d = Number.isInteger(n) ? Math.max(d[0], Math.min(d[1], n)) : d[0];
  else if (!Number.isInteger(d)) d = Number.isInteger(n) ? n : 0;
  w.score = clamp((w.score | 0) + d);
  checkTerms(s, civ, w);
  return w.score;
}

// ---- ending ------------------------------------------------------------------------------------------------------------
function noteEnd(s, civ) {
  const d = dipRec(s);
  if (!d) return;
  if (!Array.isArray(d.wend)) d.wend = [];
  const k = d.wend.findIndex((x) => x[0] === civ);
  if (k >= 0) d.wend.splice(k, 1);
  d.wend.push([civ, dayOf(s.tick)]);
  while (d.wend.length > WAR.endKeep) d.wend.shift();
}
/**
 * End the war with civ: how 'peace' (a truce: its years without hosts, then peace) | 'tributeIn' (they pay) |
 * 'tributeOut' (the hold pays). lost: the hold lost (every
 * vassal's loyalty falls by the vassal row's lostWar). Returns { ok, why }.
 */
export function endWar(s, civ, how = 'peace', { lost = false } = {}) {
  if (!warWith(s, civ)) return { ok: false, why: 'peace' };
  const r = how === 'tributeIn' ? setPact(s, civ, 'tribute', { over: { lostWar: true }, terms: { dir: 'in' } })
    : how === 'tributeOut' ? setPact(s, civ, 'tribute', { over: { lostWar: true }, terms: { dir: 'out' } })
      : setPact(s, civ, 'truce', { over: { warSeasons: 1, levyPct: 0 } });   // the ladder climbs a rung at a time: peace comes as a truce
  if (!r.ok) return r;
  noteEnd(s, civ);
  if (lost) {
    const L = PDATA.pact.find((p) => p.id === 'vassal').terms.loyalty.lostWar;
    for (const t of tributes(s)) if (pactOf(s, t.civ) === 'vassal') vassalLoyalty(s, t.civ, L);
  }
  return { ok: true, why: null };
}
/** The terms letter's answer (letters.js onChoice 'warTerms'). */
export function answerTerms(s, l, choice) {
  const civ = l.data.civ, side = l.data.side, w = warWith(s, civ);
  if (!w) return;
  const R = realmRec(s), civT = Cap(civTitle(R, civ));
  if (choice === 2) { letter(s, 'minor', 'refused', { civ: civT }, { civ, ev: 'refused' }); return; }
  if (side === 'offer') {
    const how = choice === 1 ? 'tributeIn' : 'peace';
    if (endWar(s, civ, how).ok) letter(s, 'minor', how, { civ: civT }, { civ, ev: how });
  } else {
    // accept: their goal wins (Humble and every other goal the hold cannot pay in land yet: tribute); counter: tribute too,
    // but the hold keeps whatever else the goal named (C7 districts) - today both end in tribute out.
    if (endWar(s, civ, 'tributeOut', { lost: true }).ok) letter(s, 'minor', 'tributeOut', { civ: civT }, { civ, ev: 'tributeOut' });
  }
}

// ---- hooks ------------------------------------------------------------------------------------------------------------
let hooked = false;
/** Install the hooks (idempotent): expeditions' returns, the raidEnd tap (when H passes the civ) and the terms letters. */
export function installWar() {
  if (hooked) return;
  hooked = true;
  onChoice('warTerms', answerTerms);
  onExpeditionDone((s, r) => { if (Number.isInteger(r.civ) && r.score && warWith(s, r.civ)) warEvent(s, r.civ, r.won ? 'expeditionWon' : 'squadLost', r.won ? r.score : null); });
  onTap((s, e) => {
    const d = e.data;
    if (e.name !== 'raidEnd' || !d || !Number.isInteger(d.civ) || (d.result !== 'repelled' && d.result !== 'fled')) return;
    warEvent(s, d.civ, d.siege ? 'siegeBroken' : 'raidRepelled');
  });
}
// installWar() is called from realm/tick.js installRealmTick (a top-level call here hit an import cycle via expeditions.js)

// Petitions: what the circles ask of the hold (EMBERCROWN-CITY.md 5.3; step C3.3). Owner M. Data (G):
// js/data/city/circles.js (circleDemand rows, DEMAND_KINDS, JUDGES, RULES). Reads circles.js (C3.2).
//
// A circle with standing below RULES.petitionBelow raises one demand at a time (at most one a season, none in the
// season it formed), drawn by hash32(seed, 'circle', id, season) from the circleDemand rows that fit it. At most
// RULES.petitionsPerSeason petitions are heard a season, oldest first; the rest wait and cost RULES.waitCost
// standing a day. A heard petition is a choice letter (data.k 'plea'; the visitors' 'petition' kind is theirs): Grant, Promise or Refuse.
//   Grant    standing +weight now (rivals pay their rivalry cost, circles.js grantStanding); the hold takes the
//            pledge at once: a law demand is enacted through the law hook (C3.4) when it may be, and the pledge is
//            judged every dawn: met early closes it, a keep below its stock or a ban traded away breaks it.
//   Promise  the same standing now; nothing is done now and the pledge is judged only on its deadline.
//   Refuse   standing -weight.
// A broken pledge costs weight, a broken promise RULES.promiseBreakMult x weight. A broken ban is a justice case as a
// broken Keep mandate is today (justice.js mandateBroken: the Steward answers for it).
// Let the Steward answer (pet.stew, a Council setting): each heard petition is answered at once, Grant when it is
// cheap and lawful, else Refuse; the Steward never grants a demand that breaks a law in force (breaksLaw). A letter
// left unanswered past its time is answered the Steward's way too.
//
// Saved state: s.colony.polity.pet (plain JSON on the polity record, created lazily by the daily step):
//   { v: 1, id: next petition id, sea: season index of `heard`, heard: petitions heard that season, stew: bool,
//     raised: { cid: season last raised }, list: [Petition] }   (list in id order)
//   Petition { id, c: circle id, d: demand row id, kind, k, m, n, tier, law, opt, off, creed, w: weight, days,
//     ask: day raised, st: 'wait' | 'heard' | 'grant' | 'promise', due: deadline day, base: made count when
//     pledged, sold: a ban traded away, lt: letter id }
// A hold without s.colony.polity runs nothing here (the legacy-hash rule, 12.1).
// Determinism: hash32 only, no s.rng; every loop in id order. The daily step runs at circles.js DAY_HOUR, after it.

import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, DAYS_PER_YEAR, SEASONS, dayOf } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { def, all } from '../core/content.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { RULES, DEMAND_KINDS } from '../../data/city/circles.js';
import { LAW_LEGACY } from '../../data/laws.js';
import { polityRec, circleById, circlesOf, membersOf, circleName, addStanding, grantStanding, rivalsOf, DAY_HOUR } from './circles.js';
import * as O from '../colony/offices.js';
import { mandateBroken } from '../colony/justice.js';
import { totalsMat } from '../work/items.js';
import { roomInfo } from '../world/rooms.js';
import { roomTiers } from '../world/defs.js';
import { shrinesBuilt } from '../people/creed.js';
import { extraNeeds, XNEED_BASE, NEED_MAX } from '../people/needs.js';
import { addThought } from '../people/mood.js';
import { colById } from '../core/state.js';
import { sendLetter, onChoice, letterById, fillText } from '../threat/letters.js';
import { petitionPct } from './unrest.js';

export const PET_V = 1;
export const CHOICES = Object.freeze(['Grant', 'Promise', 'Refuse']);
export const LETTER_HOURS = 72;
const BAN_CASE_BASE = 1000000;   // justice case key space of petition bans (mandate ids stay far below)
export const TEXT = Object.freeze({
  title: 'Petition - {circle}',
  body: '"{text}" ({days} days.) Standing {st}, power {pw}. If granted: {gain}.',
  met: '{circle}: the petition was met ({what}).',
  broken: '{circle}: the petition was not met ({what}). Standing {d}.',
  steward: 'The Steward answered {circle}: {answer}.',
});
const seasonIx = (day) => Math.floor(day / DAYS_PER_SEASON);
const alive = (c) => !!c && !c.hp.dead && !c.gone;

// ---- the record ------------------------------------------------------------------------------------------------
/** The petitions record, or null. */
export const petRec = (s) => { const r = polityRec(s); return (r && r.pet) || null; };
export function ensurePet(s) {
  const r = polityRec(s);
  if (!r) return null;
  if (!r.pet || typeof r.pet !== 'object') r.pet = { v: PET_V, id: 1, sea: -1, heard: 0, stew: false, raised: {}, list: [] };
  const p = r.pet;
  if (!Array.isArray(p.list)) p.list = [];
  if (!p.raised || typeof p.raised !== 'object') p.raised = {};
  return p;
}
export const petitionsOf = (s) => (petRec(s) ? petRec(s).list : []);
export const petitionById = (s, id) => petitionsOf(s).find((p) => p.id === id) || null;
/** Petitions waiting to be heard or answered (the Council's count). */
export const pendingPetitions = (s) => petitionsOf(s).filter((p) => p.st === 'wait' || p.st === 'heard');
/** Heard this season (the "2/3" line). */
export function heardThisSeason(s) { const p = petRec(s); return p && p.sea === seasonIx(dayOf(s.tick)) ? p.heard | 0 : 0; }
export const stewardAnswers = (s) => !!(petRec(s) && petRec(s).stew);
/** The Council setting "Let the Steward answer". */
export function setStewardAnswers(s, on) { const p = ensurePet(s); if (!p) return false; p.stew = !!on; return true; }

// ---- laws (C3.4 sets the hooks; until then: the rows' defaults and the legacy justice switch) ----------------------
let LAW_HOOKS = {};
/** laws.js (C3.4): { option(s, lawId) -> optId, canChange(s, lawId, optId) -> bool, enact(s, lawId, optId) -> bool }. */
export function setLawHooks(h) { LAW_HOOKS = h || {}; }
const lawRow = (id) => def('law', id) || null;
/** The option of law `id` in force. */
export function lawOption(s, id) {
  if (LAW_HOOKS.option) { const v = LAW_HOOKS.option(s, id); if (v) return v; }
  const r = polityRec(s), L = r && ((r.book && r.book.cur) || r.laws);   // C3.4's book, or a plain map
  if (L && typeof L === 'object') { const v = typeof L[id] === 'string' ? L[id] : L[id] && L[id].opt; if (v) return v; }
  if (id === 'justice' && LAW_LEGACY.justice) return s.colony && s.colony.laws === false ? LAW_LEGACY.justice.off : LAW_LEGACY.justice.on;
  const row = lawRow(id);
  return row ? row.default : null;
}
/** May the law change to opt now without breaking the Rule law (no vote needed, off cooldown)? */
export function lawChangeLawful(s, id, opt) {
  if (LAW_HOOKS.canChange) return !!LAW_HOOKS.canChange(s, id, opt);
  const rule = lawRow('rule'), ro = rule && rule.options.find((o) => o.id === lawOption(s, 'rule'));
  return !(ro && ro.gov && ro.gov.moot === 'vote');
}

// ---- fitting a demand -------------------------------------------------------------------------------------------
const tierIx = (id) => { const t = roomTiers(); const k = t.findIndex((x) => x.id === id); return k < 0 ? 0 : k; };
/** Best tier index of a room of role (-1: none). */
function bestRoom(s, role) {
  const rooms = (s.rt && s.rt.rooms) || [];
  let best = -1;
  for (let id = 1; id < rooms.length; id++) {
    if (!rooms[id]) continue;
    let info = null;
    try { info = roomInfo(s, id); } catch { info = null; }
    if (info && info.role === role && info.tierIdx > best) best = info.tierIdx;
  }
  return best;
}
/** Days from `day` to the next rite day of a creed (0: today), or -1. */
function riteIn(cr, day) {
  const d = cr && cr.day;
  if (!d) return -1;
  const si = SEASONS.indexOf(d.season);
  if (si < 0) return -1;
  const at = si * DAYS_PER_SEASON + ((d.day | 0) - 1), now = day % DAYS_PER_YEAR;
  return (at - now + DAYS_PER_YEAR) % DAYS_PER_YEAR;
}
/** The circle's creed (temples) or null. */
const creedOfCircle = (c) => (c.fam === 'temple' ? c.sub : null);
/** Resolve a demand row for a circle into a petition body, or null when it does not fit now. */
export function resolveDemand(s, c, row, day = dayOf(s.tick)) {
  const kd = DEMAND_KINDS[row.kind];
  if (!kd) return null;
  const b = { d: row.id, kind: row.kind, k: null, m: null, n: row.n | 0 || 1, tier: null, law: null, opt: null, off: null, creed: null, w: row.weight | 0, days: row.days | 0 || 28 };
  switch (row.kind) {
    case 'make': case 'keep': case 'ban': {
      if (!def('item', row.what) || (row.mat && !def('material', row.mat))) return null;
      b.k = row.what; b.m = row.mat || null;
      return b;
    }
    case 'build': {
      if (row.what === 'need') {
        if (c.fam !== 'kin') return null;
        const anc = def('ancestry', c.sub), nd = (anc && anc.needs) || [];
        if (!nd.length) return null;
        b.k = 'need'; b.opt = nd[0];
        return needMet(s, c, b) ? null : b;
      }
      b.k = row.what; b.tier = row.tier || 'plain';
      if (bestRoom(s, row.what) >= tierIx(b.tier)) return null;   // already stands
      return b;
    }
    case 'law': {
      let law, opt;
      if (row.what === 'lean') {
        if (c.fam !== 'kin') return null;
        const lean = ((def('ancestry', c.sub) || {}).lawLean || []).map((x) => x.split(':')).filter(([l, o]) => lawRow(l) && lawOption(s, l) !== o);
        if (!lean.length) return null;
        [law, opt] = lean[hash32(s.seed, 'lean', c.id, seasonIx(day)) % lean.length];
      } else [law, opt] = String(row.what).split(':');
      const lr = lawRow(law);
      if (!lr || !lr.options.some((o) => o.id === opt) || lawOption(s, law) === opt) return null;
      b.law = law; b.opt = opt;
      return b;
    }
    case 'office': {
      if (row.what === 'seat') { const r = polityRec(s); if (!r || !Object.keys(r.seats || {}).length) return null; b.off = 'seat'; return b; }
      if (row.what === 'own') { b.off = 'own'; return officeMet(s, c, b) ? null : b; }
      const mr = row.what === 'speaker' ? (polityRec(s) || {}).moot : null;
      const off = mr && mr.on && mr.total > 0 ? 'thane' : row.what;   // C3.5: the Speaker is the Thane while the Moot sits
      if (!O.OFFICE_IDS.includes(off)) return null;   // priest: once it exists
      b.off = off;
      return officeMet(s, c, b) ? null : b;
    }
    case 'rite': {
      const cid = creedOfCircle(c), cr = cid ? def('creed', cid) : null;
      if (!cr) return null;
      const at = riteIn(cr, day);
      if (at < 0 || at >= b.days) return null;   // no rite day before the deadline
      b.creed = cid;
      return b;
    }
  }
  return null;
}
/** The demand rows that may be asked by circle c, in data order. */
export const rowsFor = (c) => all('circleDemand').filter((r) => (r.circle ? r.circle === c.row : r.family === c.fam));

// ---- the judges (JUDGES in the data) -----------------------------------------------------------------------------
function needMet(s, c, b) {
  const ids = membersOf(s, c.id);
  if (!ids.length) return false;
  for (const id of ids) {
    const col = s.col.find((x) => x.id === id);
    if (!alive(col)) continue;
    const k = extraNeeds(col).indexOf(b.opt);
    if (k < 0) continue;
    if ((col.need[XNEED_BASE + k] | 0) * 2 < NEED_MAX) return false;
  }
  return true;
}
function officeMet(s, c, b) {
  if (b.off === 'seat') { const r = polityRec(s); return ((r && r.seats && r.seats[c.id]) | 0) >= b.n; }
  const mem = new Set(membersOf(s, c.id)), h = O.holders(s);
  if (b.off === 'own') return Object.keys(h).some((o) => mem.has(h[o]));
  return mem.has(h[b.off]);
}
/** Is the demand met right now (make: made since the pledge)? */
export function demandMet(s, p) {
  const c = circleById(s, p.c);
  switch (p.kind) {
    case 'make': return O.heldCount(s, p.k, p.m) - (p.base | 0) >= p.n;
    case 'keep': return totalsMat(s, p.k, p.m) >= p.n;
    case 'ban': return !p.sold;
    case 'build': return p.k === 'need' ? (!!c && needMet(s, c, p)) : bestRoom(s, p.k) >= tierIx(p.tier);
    case 'law': return lawOption(s, p.law) === p.opt;
    case 'office': return !!c && officeMet(s, c, p);
    case 'rite': return !!p.sold;   // `sold` marks the rite kept (set on its day with a shrine built)
  }
  return false;
}

/** Does granting this demand break a law in force (5.3: the Steward never grants it)? */
export function breaksLaw(s, p) {
  const faith = lawOption(s, 'faith');
  switch (p.kind) {
    case 'ban': return lawOption(s, 'trade') !== 'bans';
    case 'law': return !lawChangeLawful(s, p.law, p.opt);
    case 'rite': return faith === 'none';
    case 'build': return p.k === 'temple' && faith === 'none';
    case 'office': return p.off === 'priest' && faith === 'none';
    case 'make': case 'keep': return false;
  }
  return false;
}
/** Is it cheap (the Steward grants it)? Law and office demands are the player's to weigh: never cheap. */
export function cheap(s, p) {
  switch (p.kind) {
    case 'keep': return totalsMat(s, p.k, p.m) >= p.n;
    case 'make': return p.n <= 3 && !!O.benchFor(s, p.k, null);
    case 'build': return p.k !== 'need' && bestRoom(s, p.k) >= tierIx(p.tier);
    case 'ban': return true;
    case 'rite': return !!p.creed && shrinesBuilt(s).has(p.creed);
  }
  return false;
}
/** The Steward's answer: 0 Grant or 2 Refuse (never Promise; never Grant what breaks a law). */
export const stewardChoice = (s, p) => (!breaksLaw(s, p) && cheap(s, p) ? 0 : 2);

// ---- raising and hearing -----------------------------------------------------------------------------------------
/** The petition circle c would raise this season, or null (pure). */
export function draw(s, c, day = dayOf(s.tick)) {
  const sea = seasonIx(day), fits = [];
  let tot = 0;
  for (const row of rowsFor(c)) { const b = resolveDemand(s, c, row, day); if (b && b.w > 0) { fits.push(b); tot += b.w; } }
  if (!fits.length) return null;
  let h = hash32(s.seed, 'circle', c.id, sea) % tot;
  for (const b of fits) { if (h < b.w) return b; h -= b.w; }
  return fits[fits.length - 1];
}
function raise(s, pet, c, day) {
  const b = draw(s, c, day);
  if (!b) return null;
  const pct = petitionPct(s);   // C3.6: 150 while the hold grumbles (unrest 10+)
  if (pct > 100 && (b.kind === 'make' || b.kind === 'keep') && b.n > 1) b.n = Math.floor((b.n * pct) / 100);   // 5.6: they ask for more
  const p = { id: pet.id++, c: c.id, ...b, ask: day, st: 'wait', due: -1, base: 0, sold: false, lt: null };
  pet.list.push(p);
  pet.raised[c.id] = seasonIx(day);
  return p;
}
const what = (s, p) => {
  const row = def('circleDemand', p.d);
  return row ? row.text.replace(/\.$/, '').toLowerCase() : p.d;
};
/** The standing changes a Grant makes: [[cid, d]] (the asker first, then its rivals). */
export function grantPreview(s, p) {
  const out = [[p.c, p.w]];
  for (const rv of rivalsOf(s, p.c)) out.push([rv.cid, -rv.cost]);
  return out;
}
function hear(s, pet, p) {
  p.st = 'heard';
  pet.heard++;
  if (pet.stew) { answerPetition(s, p.id, stewardChoice(s, p), true); return; }
  const c = circleById(s, p.c), name = circleName(s, c), row = def('circleDemand', p.d);
  const gain = grantPreview(s, p).map(([cid, d]) => `${circleName(s, circleById(s, cid))} ${d >= 0 ? '+' : ''}${d}`).join(', ');
  if (!s.st) { answerPetition(s, p.id, stewardChoice(s, p), true); return; }
  const l = sendLetter(s, 'choice', { title: fillText(TEXT.title, { circle: name }),
    text: fillText(TEXT.body, { text: row ? row.text : p.d, days: p.days, st: c ? c.st : 0, pw: c ? c.pw : 0, gain }),
    choices: CHOICES.slice(), deflt: 2, hours: LETTER_HOURS, data: { k: 'plea', pid: p.id } });
  p.lt = l.id;
}

/**
 * Answer a heard (or waiting) petition: 0 Grant, 1 Promise, 2 Refuse. bySteward: the Steward answered (a letter
 * is sent). Returns null or a reason.
 */
export function answerPetition(s, pid, choice, bySteward = false) {
  const pet = petRec(s), p = pet && pet.list.find((x) => x.id === pid);
  if (!p) return 'no such petition';
  if (p.st !== 'heard' && p.st !== 'wait') return 'already answered';
  if (p.st === 'wait') { p.st = 'heard'; bumpHeard(s, pet); }
  const c = circleById(s, p.c);
  if (!c) { pet.list.splice(pet.list.indexOf(p), 1); return null; }
  const day = dayOf(s.tick);
  if (choice !== 1) feel(s, p.c, choice === 2 ? 'petition_refused' : 'petition_granted');   // v0.12.3 (a promise is judged when it falls due)
  if (choice === 2) {
    addStanding(s, p.c, -p.w);
    pet.list.splice(pet.list.indexOf(p), 1);
  } else {
    grantStanding(s, p.c, p.w);
    p.st = choice === 0 ? 'grant' : 'promise';
    p.due = day + p.days;
    p.base = p.kind === 'make' ? O.heldCount(s, p.k, p.m) : 0;
    p.sold = false;
    if (choice === 0 && p.kind === 'law' && LAW_HOOKS.enact && lawChangeLawful(s, p.law, p.opt)) LAW_HOOKS.enact(s, p.law, p.opt);
  }
  if (bySteward && s.st) sendLetter(s, 'minor', { title: fillText(TEXT.title, { circle: circleName(s, c) }), text: fillText(TEXT.steward, { circle: circleName(s, c), answer: CHOICES[choice === 0 ? 0 : 2].toLowerCase() }), data: { k: 'plea' } });
  return null;
}
function bumpHeard(s, pet) {
  const sea = seasonIx(dayOf(s.tick));
  if (pet.sea !== sea) { pet.sea = sea; pet.heard = 0; }
  pet.heard++;
}

/** v0.12.3: every member of circle `c` takes the thought. */
function feel(s, c, id) { for (const k of membersOf(s, c)) { const col = colById(s, k); if (col && !col.hp.dead) addThought(s, col, id); } }

// ---- judging -----------------------------------------------------------------------------------------------------
function close(s, pet, p, met) {
  pet.list.splice(pet.list.indexOf(p), 1);
  const c = circleById(s, p.c);
  if (!c) return;
  const name = circleName(s, c);
  feel(s, p.c, met ? 'petition_granted' : 'promise_broken');
  if (met) { if (s.st) sendLetter(s, 'minor', { title: fillText(TEXT.title, { circle: name }), text: fillText(TEXT.met, { circle: name, what: what(s, p) }), data: { k: 'plea' } }); return; }
  const d = -p.w * (p.st === 'promise' ? (RULES.promiseBreakMult | 0 || 2) : 1);
  addStanding(s, p.c, d);
  if (p.kind === 'ban') banCase(s, p);
  if (s.st) sendLetter(s, 'minor', { title: fillText(TEXT.title, { circle: name }), text: fillText(TEXT.broken, { circle: name, what: what(s, p), d }), data: { k: 'plea' } });
}
/** A broken ban: a justice case as a broken Keep mandate (the Steward answers for it). Returns the case or false. */
function banCase(s, p) {
  const st = O.holderOf(s, 'steward');
  const by = membersOf(s, p.c).find((id) => !st || id !== st.id);
  if (by === undefined) return false;
  const md = { id: BAN_CASE_BASE + p.id, by, office: null, kind: 'keep', k: p.k, m: p.m, n: 0, sold: true };
  const fn = O.mandateBrokenCase || mandateBroken;
  return fn(s, md);
}
/** Judge the pledges on this dawn: a Grant every dawn, a Promise only on its deadline. */
function judge(s, pet, day) {
  for (const p of pet.list.slice()) {
    if (p.st !== 'grant' && p.st !== 'promise') continue;
    if (!circleById(s, p.c)) { pet.list.splice(pet.list.indexOf(p), 1); continue; }
    if (p.kind === 'rite' && !p.sold) { const cr = def('creed', p.creed); if (cr && riteIn(cr, day) === 0 && shrinesBuilt(s).has(p.creed)) p.sold = true; }
    const due = day >= p.due;
    if (p.st === 'promise') { if (due) close(s, pet, p, demandMet(s, p)); continue; }
    if (p.kind === 'keep' || p.kind === 'ban' || p.kind === 'law') {
      const ok = demandMet(s, p);
      if (!ok && (p.kind !== 'law' || due)) close(s, pet, p, false);   // a law is judged at the deadline
      else if (due) close(s, pet, p, true);
    } else if (demandMet(s, p)) close(s, pet, p, true);
    else if (due) close(s, pet, p, false);
  }
}
/** Trade (offices.js noteTradeOut hook, K C3.3a): n of (k, m) left the hold; a ban on it is broken. */
export function noteBanTrade(s, k, m = null, n = 1) {
  const pet = petRec(s);
  if (!pet || n <= 0) return;
  for (const p of pet.list.slice()) {
    if (p.kind !== 'ban' || (p.st !== 'grant' && p.st !== 'promise') || p.k !== k || (p.m && p.m !== m)) continue;
    p.sold = true;
    if (p.st === 'grant') close(s, pet, p, false);   // a promise is judged on its deadline
  }
}
/** Trade: is (k, m) barred by a granted or promised ban? */
export const banBars = (s, k, m = null) => petitionsOf(s).some((p) => p.kind === 'ban' && (p.st === 'grant' || p.st === 'promise') && p.k === k && (!p.m || p.m === m));

// ---- the daily step ------------------------------------------------------------------------------------------------
/** Judge, cost the waiting, hear up to the season's limit, raise new demands. Returns the record. */
export function petitionsDay(s) {
  const r = polityRec(s);
  if (!r) return null;
  const pet = ensurePet(s), day = dayOf(s.tick), sea = seasonIx(day);
  if (pet.sea !== sea) { pet.sea = sea; pet.heard = 0; }
  // drop petitions of circles gone
  for (const p of pet.list.slice()) if (!circleById(s, p.c)) pet.list.splice(pet.list.indexOf(p), 1);
  judge(s, pet, day);
  // waiting costs standing (a heard letter still unanswered does not)
  const every = RULES.waitEvery | 0 || 1;
  for (const p of pet.list) if (p.st === 'wait' && day > p.ask && (day - p.ask) % every === 0) addStanding(s, p.c, -(RULES.waitCost | 0));
  // raise: one demand at a time, at most one a season, none in the season the circle formed
  const busy = new Set(pet.list.map((p) => p.c));
  for (const c of circlesOf(s)) {
    if (c.low >= 0 || busy.has(c.id) || (c.st | 0) >= RULES.petitionBelow) continue;
    if (seasonIx(c.since | 0) === sea || pet.raised[c.id] === sea) continue;
    raise(s, pet, c, day);
  }
  // hear, oldest first
  const cap = RULES.petitionsPerSeason | 0;
  for (const p of pet.list.slice()) {
    if (pet.heard >= cap) break;
    if (p.st === 'wait') hear(s, pet, p);
  }
  return pet;
}
/** The system: the daily step at DAY_HOUR, only in a hold with a polity record (after circles: order 143). */
export function petitionsSystem(s) {
  if (!s.colony || !s.colony.polity) return;
  if (s.tick % TICKS_PER_DAY !== DAY_HOUR * TICKS_PER_HOUR) return;
  petitionsDay(s);
}

// ---- letters and commands ----------------------------------------------------------------------------------------
/** The petition letter's answer (letters.js onChoice). A letter run out is answered the Steward's way. */
export function onPetitionLetter(s, l, choice) {
  const pid = l.data && l.data.pid;
  if (pid === undefined) return;
  const lapsed = s.tick >= l.until && choice === l.deflt;
  const p = petitionById(s, pid);
  if (!p) return;
  answerPetition(s, pid, lapsed ? stewardChoice(s, p) : choice, lapsed);
}
/** Register the letter handler, the trade hook and the `petitionSteward { on }` applier when A's spec exists (idempotent). */
export function installPetitions() {
  onChoice('plea', onPetitionLetter);
  if (O.addTradeOutHook) O.addTradeOutHook(noteBanTrade);
  if ('petitionSteward' in COMMANDS) registerApplier('petitionSteward', (s, c) => (setStewardAnswers(s, c.on) ? { ok: true } : { ok: false, reason: 'no circles yet' }));
}
/** The Council's view of one petition (I, C3.7). */
export function petitionView(s, p) {
  const c = circleById(s, p.c), row = def('circleDemand', p.d), l = p.lt !== null ? letterById(s, p.lt) : null;
  return { id: p.id, circle: c ? circleName(s, c) : p.c, cid: p.c, kind: p.kind, kindName: (DEMAND_KINDS[p.kind] || {}).name || p.kind,
    text: row ? row.text : p.d, st: p.st, days: p.days, daysLeft: p.due >= 0 ? Math.max(0, p.due - dayOf(s.tick)) : null,
    standing: c ? c.st : 0, power: c ? c.pw : 0, grant: grantPreview(s, p), letterId: l ? l.id : null,
    breaksLaw: breaksLaw(s, p), cheap: cheap(s, p), met: p.st === 'grant' || p.st === 'promise' ? demandMet(s, p) : null };
}

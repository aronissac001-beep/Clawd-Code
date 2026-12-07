// The Moot and the Speaker (EMBERCROWN-CITY.md 5.5, H16; step C3.5). Owner M. Data (G): js/data/city/circles.js
// RULES (mootAdults, seats, aggrievedNoPct, dissolveDays), js/data/laws.js (the Rule options' gov: moot, seats).
// Reads circles.js (power, members), laws.js (stances, the government) and petitions.js (bargains); hands laws.js
// its vote (setVoteHook) and offices.js the Speaker (setMootHooks).
//
// Rules (5.5):
//   - the Moot sits at RULES.mootAdults adults (life stage adult). Seats: the RULES.seats row reached (12, 24 at 90,
//     36 at 180). More seats are added at once; fewer wait for Founding Day. Below the opening size the Moot keeps
//     its seats for RULES.dissolveDays, then rises (closes) with a letter.
//   - seats are split among the circles that are not dormant by largest remainder (circles.normalise) on the
//     opening day, on each Founding Day (festivals.foundingDay), when the seat count grows and when a seated circle
//     is gone. The weights follow the government's `seats`: 'power' (power), 'guild' (guild circles' power only),
//     'temple' (power; the strongest temple is lifted above every other circle). Seats add to power (circles.js).
//   - a vote (laws.js proposals that need one, and later war and pacts): each circle votes its seats as a bloc.
//     Backing the change (stance +1, laws.stancesOn) votes yes, opposing it no; a circle with no stance votes yes
//     with a chance of 50 % + standing / 4 (5-95 %). An aggrieved circle (standing < 0) votes no half again as
//     often (RULES.aggrievedNoPct). Draws: hash32(seed, 'moot', day, law, opt, circle). A majority needs more
//     than half the seats; two thirds needs 3 x yes >= 2 x seats (so 15 of 24 fails, 16 passes).
//     A Moot under a Rule whose gov.moot is 'none' (Marshal's Rule) is silent: no votes, no Speaker.
//   - bargains (before a vote): swing one circle for the next vote this day by granting one of its pending
//     petitions, promising an office (judged a season later: no member in an office costs RULES.promiseBreakMult x
//     BARGAIN_STANDING) or a gift of coins from stock (GIFT_COINS a seat, at least GIFT_MIN).
//   - the Speaker: with a speaking Moot the Thane is the Speaker of the Moot, chosen (offices.electThane through
//     the hook) by seats: each seated circle names its member held in the highest regard (offices.summedOpinion;
//     ties: the lower id), and the one named by the most seats wins (ties: the higher regard, then the lower id).
//     offices.js chooses at the Year's Turning and on a vacancy; the Moot's first sitting chooses at once.
//     Without a Moot the hook answers null and electThane is unchanged (old saves identical).
//   - districts (C7.7): in a city the Moot counts the adults of every district (the live one's colonists, the
//     abstract ones' `adults`). Each district with RULES.mootAdultsDistrict adults or more sends seats: the seat
//     count is shared among those districts by their adults (largest remainder, ties: the lower id), and each
//     district's seats among the circles by the government's weights x the circle's adults in that district (the
//     live district counts its members; an abstract one its `circles` entry, captured here each day while it is
//     live), falling back to the weights alone. The district shares (moot.dist) are re-split at once when a district
//     would gain seats, joins or leaves, and otherwise on Founding Day, so seats follow district adults. Each day
//     the live district's entry gets `circles` { cid: [members, adults, office holders] } and `reeve` (its Reeve's
//     id). Every district but the capital has a Reeve (offices.js, through setReeveHooks).
//
// Saved state: s.colony.polity.moot (plain JSON on the polity record, created lazily by the daily step; a hold
// without s.colony.polity runs nothing here, so the legacy hashes hold until C3.8 re-baselines):
//   { v: 1, on: bool, total: seats, since: day it sat (-1), low: day adults fell below the opening size (-1),
//     split: day of the last split (-1), dist: [[districtId, seats]] (cities only, C7.7), swing: [cid, day] | null, owed: [[cid, due day]], log: [[day, law, opt,
//     yes, no, pass 0|1]] (the last LOG_MAX votes) }
//   seats live in s.colony.polity.seats ({ cid: n }, keys sorted; circles.js reads them for power).
// Determinism: hash32 only, no s.rng; circles in id order. The daily step runs at circles.js DAY_HOUR, after it.

import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, DAYS_PER_YEAR, dayOf } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { RULES } from '../../data/city/circles.js';
import { lifeStage } from '../people/family.js';
import { forEachItem, consume } from '../work/items.js';
import { sendLetter } from '../threat/letters.js';
import { foundingDay } from '../colony/festivals.js';
import { summedOpinion, holders, officeOf, officeOpen, setMootHooks, chooseThaneNow } from '../colony/offices.js';
import { polityRec, activeCircles, circleById, membersOf, circleName, addStanding, normalise, DAY_HOUR } from './circles.js';
import { setVoteHook, govOf, stancesOn, lawRow } from './laws.js';
import { pendingPetitions, answerPetition } from './petitions.js';
import { setReeveHooks, reeveOf } from '../colony/offices.js';
import { liveCity } from './switch.js';
import { cityTagOf } from './outbox.js';
import { districtOf } from './record.js';

export const MOOT_V = 1;
export const LOG_MAX = 12;
export const BARGAIN_STANDING = 10;   // a broken office promise costs RULES.promiseBreakMult x this
export const GIFT_COINS = 5, GIFT_MIN = 10;
export const SPEAKER_TITLE = 'Speaker of the Moot';
export const TEXT = Object.freeze({
  satTitle: 'The Moot sits',
  sat: 'With {n} grown folk the hold is too large for one voice. The circles send {seats} to a Moot: {list}.',
  roseTitle: 'The Moot rises',
  rose: 'Too few grown folk remain to fill the benches. The Moot rises until the hold grows again.',
  splitTitle: 'The Moot\'s benches',
  split: 'The benches are shared out anew: {list}.',
  speakerTitle: '{name} speaks for the Moot',
  speakerText: 'The circles have named their own, and the benches have chosen: {name} is Speaker of the Moot.',
  owedTitle: 'A promise not kept',
  owed: '{circle} were promised an office and none of theirs holds one. They will remember it.',
  noMoot: 'The Moot does not sit.', silent: 'The Moot is silent under this rule.', noCircle: 'No such circle in the Moot.',
  swung: 'Already won over today.', noPetition: 'That circle has no petition waiting.', noCoins: 'Not enough coins in stock ({n} needed).',
  badHow: 'No such bargain.',
});
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? String(v[k]) : m));
const alive = (c) => !!c && !c.hp.dead && !c.gone;
const isAdult = (c) => lifeStage(c) === 'adult';
const seatWord = (n) => `${n} ${n === 1 ? 'seat' : 'seats'}`;

// ---- the record --------------------------------------------------------------------------------------------------
export const mootRec = (s) => { const p = polityRec(s); return (p && p.moot) || null; };
export function ensureMoot(s) {
  const p = polityRec(s);
  if (!p) return null;
  if (!p.moot || typeof p.moot !== 'object') p.moot = { v: MOOT_V, on: false, total: 0, since: -1, low: -1, split: -1, swing: null, owed: [], log: [] };
  const m = p.moot;
  if (!Array.isArray(m.owed)) m.owed = [];
  if (!Array.isArray(m.log)) m.log = [];
  if (!p.seats || typeof p.seats !== 'object') p.seats = {};
  return m;
}
/** Living adults (life stage adult) of this hold (the live district only). */
export function liveAdults(s) { let n = 0; for (const c of s.col) if (alive(c) && isAdult(c)) n++; return n; }

// ---- the city (C7.7) -----------------------------------------------------------------------------------------------
/** The live city's record when `s` is its live district, else null (a single hold: always null). */
export function cityOf(s) {
  const rec = liveCity(), tag = cityTagOf(s);
  return rec && tag && (tag.city >>> 0) === (rec.cityId >>> 0) && tag.dist === rec.live && districtOf(rec, tag.dist) ? rec : null;
}
/** Adults by district: [[districtId, adults]] in id order (the live district counted from its colonists). */
export function districtAdults(s, rec = cityOf(s)) {
  if (!rec) return [];
  return rec.districts.map((d) => [d.id, d.id === rec.live ? liveAdults(s) : Math.max(0, d.adults | 0)]);
}
/** Living adults: the hold's, or in a city every district's. */
export function adultsOf(s) {
  const rec = cityOf(s);
  return rec ? districtAdults(s, rec).reduce((n, e) => n + e[1], 0) : liveAdults(s);
}
/** The seats each district sends: [[districtId, n]] (id order, n > 0), `total` shared by adults among the districts
 *  with RULES.mootAdultsDistrict adults or more (all of them when none has). Pure. */
export function districtSeats(s, total, rec = cityOf(s)) {
  if (!rec || total <= 0) return [];
  const all = districtAdults(s, rec), min = RULES.mootAdultsDistrict | 0 || 6;
  let el = all.filter((e) => e[1] >= min);
  if (!el.length) el = all.filter((e) => e[1] > 0);
  if (!el.length) return [];
  const n = normalise(el.map((e) => e[1]), total);
  return el.map((e, k) => [e[0], n[k]]).filter((e) => e[1] > 0);
}
/** Circle adults in a district: Map cid -> adults (live: its members; abstract: its captured `circles` entry). */
function presence(s, rec, distId, act) {
  const m = new Map();
  if (distId === rec.live) {
    const byId = new Map();
    for (const c of s.col) if (alive(c)) byId.set(c.id, c);
    for (const c of act) { let n = 0; for (const id of membersOf(s, c.id)) { const x = byId.get(id); if (x && isAdult(x)) n++; } m.set(c.id, n); }
  } else {
    const d = districtOf(rec, distId), cs = (d && d.circles) || {};
    for (const c of act) { const e = cs[c.id]; m.set(c.id, Array.isArray(e) ? Math.max(0, e[1] | 0) : 0); }
  }
  return m;
}
/** Capture the live district's circles and Reeve into its city entry (each day while it is live). */
export function captureLive(s, rec = cityOf(s)) {
  if (!rec) return null;
  const d = districtOf(rec, rec.live), act = activeCircles(s), byId = new Map();
  for (const c of s.col) if (alive(c)) byId.set(c.id, c);
  const out = {};
  for (const c of act) {
    let n = 0, a = 0, o = 0;
    for (const id of membersOf(s, c.id)) { const x = byId.get(id); if (!x) continue; n++; if (isAdult(x)) a++; if (officeOf(s, id)) o++; }
    if (n) out[c.id] = [n, a, o];
  }
  d.circles = out;
  const rv = reeveOf(s);
  d.reeve = rv ? rv.id : null;
  return d;
}
/** The Reeve's office is open in every district of the live city but its capital. */
export const reeveOpenIn = (s) => { const rec = cityOf(s); return !!rec && rec.live !== rec.capital; };
/** Seats for a count of adults (0 below the opening size). */
export function seatsFor(adults) {
  let n = 0;
  for (const [a, k] of RULES.seats) if (adults >= a) n = k;
  return adults >= (RULES.mootAdults | 0) ? n : 0;
}
/** Does the Moot sit (seats shared)? */
export const mootSits = (s) => { const m = mootRec(s); return !!(m && m.on && m.total > 0); };
/** Does it speak: it sits and the Rule lets it (Marshal's Rule silences it). */
export const mootSpeaks = (s) => mootSits(s) && govOf(s).moot !== 'none';
/** Seats by circle: [[cid, n]] in id order (n > 0). */
export function seatsOf(s) {
  const p = polityRec(s);
  if (!p || !p.seats) return [];
  return Object.keys(p.seats).sort().map((k) => [k, p.seats[k] | 0]).filter((e) => e[1] > 0);
}

// ---- the split ---------------------------------------------------------------------------------------------------
/** The weights the government shares seats by, for the active circles (id order). */
export function seatWeights(s, act = activeCircles(s), mode = govOf(s).seats) {
  let ws = act.map((c) => Math.max(0, c.pw | 0));
  if (mode === 'guild' && act.some((c) => c.fam === 'guild' && (c.pw | 0) > 0)) ws = act.map((c, k) => (c.fam === 'guild' ? ws[k] : 0));
  else if (mode === 'temple') {
    let t = -1;
    act.forEach((c, k) => { if (c.fam === 'temple' && (t < 0 || ws[k] > ws[t])) t = k; });
    if (t >= 0) { let hi = 0; ws.forEach((w, k) => { if (k !== t && w > hi) hi = w; }); if (ws[t] <= hi) ws[t] = hi + 1; }
  }
  return ws;
}
/** Share `total` seats among the active circles by largest remainder. Returns { cid: n } (keys sorted, n > 0). */
export function splitSeats(s, total, rec = cityOf(s)) {
  const act = activeCircles(s), out = {};
  if (!act.length || total <= 0) return out;
  const ws = seatWeights(s, act);
  if (!rec) {
    const n = normalise(ws, total);
    act.forEach((c, k) => { if (n[k] > 0) out[c.id] = n[k]; });
    return out;
  }
  // a city (C7.7): each district's seats among the circles present there
  const add = {};
  for (const [dist, k] of districtSeats(s, total, rec)) {
    const pr = presence(s, rec, dist, act);
    let dw = act.map((c, i) => ws[i] * (pr.get(c.id) | 0));
    if (!dw.some((w) => w > 0)) dw = ws;
    const n = normalise(dw, k);
    act.forEach((c, i) => { if (n[i] > 0) add[c.id] = (add[c.id] | 0) + n[i]; });
  }
  for (const c of act) if (add[c.id] > 0) out[c.id] = add[c.id];
  return out;
}
const distKey = (ds) => ds.map((e) => e.join(':')).join(',');
function share(s, m, day, letterOn) {
  const p = polityRec(s), rec = cityOf(s);
  p.seats = splitSeats(s, m.total, rec);
  if (rec) m.dist = districtSeats(s, m.total, rec); else if (m.dist) delete m.dist;
  m.split = day;
  if (letterOn && seatsOf(s).length) sendLetter(s, 'minor', { title: TEXT.splitTitle, text: fill(TEXT.split, { list: seatList(s) }), data: { k: 'moot' } });
}
function seatList(s) { return seatsOf(s).map(([cid, n]) => `${circleName(s, circleById(s, cid))} ${seatWord(n)}`).join(', '); }

// ---- the daily step ----------------------------------------------------------------------------------------------
/** Open, grow, split, shrink and rise; judge office promises. Returns the record (or null with no polity). */
export function mootDay(s) {
  const m = ensureMoot(s);
  if (!m) return null;
  const rec = cityOf(s);
  if (rec) captureLive(s, rec);
  const day = dayOf(s.tick), adults = adultsOf(s), want = seatsFor(adults), p = polityRec(s);
  if (m.swing && m.swing[1] !== day) m.swing = null;
  if (!want) {
    if (m.on) {
      if (m.low < 0) m.low = day;
      if (day - m.low >= (RULES.dissolveDays | 0)) {
        m.on = false; m.total = 0; m.low = -1; p.seats = {}; m.swing = null; if (m.dist) delete m.dist;
        sendLetter(s, 'minor', { title: TEXT.roseTitle, text: TEXT.rose, data: { k: 'moot' } });
      }
    }
  } else {
    m.low = -1;
    const founding = ((day % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR === foundingDay(s) && day >= DAYS_PER_YEAR;
    if (!m.on) {
      if (activeCircles(s).length) {
        m.on = true; m.total = want; m.since = day;
        share(s, m, day, false);
        sendLetter(s, 'minor', { title: TEXT.satTitle, text: fill(TEXT.sat, { n: adults, seats: seatWord(want), list: seatList(s) }), data: { k: 'moot' } });
        if (mootSpeaks(s) && officeOpen(s, 'thane')) chooseThaneNow(s);
      }
    } else if (want > m.total || (founding && m.split !== day)) {
      m.total = want;
      share(s, m, day, founding);
    } else {
      const gone = seatsOf(s).some(([cid]) => { const c = circleById(s, cid); return !c || c.low >= 0; });
      if (gone || (rec && districtsMoved(s, m, rec)) || (!rec && m.dist)) share(s, m, day, false);
    }
  }
  // office promises (bargains) judged on their day
  if (m.owed.length) {
    const keep = [];
    for (const e of m.owed) {
      if (e[1] > day) { keep.push(e); continue; }
      const c = circleById(s, e[0]);
      if (c && !membersOf(s, e[0]).some((id) => officeOf(s, id))) {
        addStanding(s, e[0], -(RULES.promiseBreakMult | 0 || 2) * BARGAIN_STANDING);
        sendLetter(s, 'minor', { title: TEXT.owedTitle, text: fill(TEXT.owed, { circle: circleName(s, c) }), data: { cid: e[0] } });
      }
    }
    m.owed = keep;
  }
  return m;
}
/** In a city: has a district joined, left or come to deserve more seats than it holds? (Fewer wait for Founding Day.) */
function districtsMoved(s, m, rec) {
  const want = districtSeats(s, m.total, rec), had = new Map((m.dist || []).map((e) => [e[0], e[1]]));
  if (want.length !== had.size) return distKey(want) !== distKey(m.dist || []);
  return want.some(([id, n]) => !had.has(id) || n > had.get(id));
}
/** The system: hour DAY_HOUR (after the circles), only in a hold with a polity record. */
export function mootSystem(s) {
  if (!s.colony || !s.colony.polity) return;
  if (s.tick % TICKS_PER_DAY !== DAY_HOUR * TICKS_PER_HOUR) return;
  mootDay(s);
}

// ---- votes -------------------------------------------------------------------------------------------------------
/** Does `yes` of `total` seats carry? 'twothirds': 3 yes >= 2 total; else more than half. */
export function carries(yes, total, need) {
  if (total <= 0) return false;
  return need === 'twothirds' ? 3 * yes >= 2 * total : 2 * yes > total;
}
/** The chance (percent) a circle with no stance votes yes; an aggrieved one votes no half again as often. */
export function yesPct(stance, st) {
  if (stance > 0) return 100;
  if (stance < 0) return 0;
  let y = 50 + Math.trunc((st | 0) / 4);
  y = y < 5 ? 5 : y > 95 ? 95 : y;
  if ((st | 0) < 0) y = Math.max(0, 100 - Math.trunc(((100 - y) * (100 + (RULES.aggrievedNoPct | 0))) / 100));
  return y;
}
/**
 * The Moot votes on changing `law` to `opt` (`need` 'majority' | 'twothirds'). Returns { pass, yes, no, total,
 * blocs: [[cid, seats, 1|0]] }, or null when the Moot does not speak (laws.js then decides as with no Moot).
 */
export function mootVote(s, { law, opt, need = 'majority' } = {}) {
  if (!mootSpeaks(s)) return null;
  const m = mootRec(s), day = dayOf(s.tick), st = new Map(stancesOn(s, law, opt));
  const swing = m.swing && m.swing[1] === day ? m.swing[0] : null;
  let yes = 0, no = 0;
  const blocs = [];
  for (const [cid, n] of seatsOf(s)) {
    const c = circleById(s, cid);
    let aye;
    if (cid === swing) aye = 1;
    else {
      const y = yesPct(st.get(cid) | 0, c ? c.st | 0 : 0);
      aye = (hash32(s.seed, 'moot', day, law, opt, cid) % 100) < y ? 1 : 0;
    }
    if (aye) yes += n; else no += n;
    blocs.push([cid, n, aye]);
  }
  const total = yes + no, pass = carries(yes, total, need);
  if (swing) m.swing = null;
  m.log.push([day, law, opt, yes, no, pass ? 1 : 0]);
  if (m.log.length > LOG_MAX) m.log.splice(0, m.log.length - LOG_MAX);
  return { pass, yes, no, total, blocs };
}
/** A forecast of a vote with no draw (the screen): seats for, against and in doubt. */
export function mootForecast(s, law, opt) {
  if (!mootSpeaks(s)) return null;
  const st = new Map(stancesOn(s, law, opt));
  let yes = 0, no = 0, doubt = 0;
  for (const [cid, n] of seatsOf(s)) { const v = st.get(cid) | 0; if (v > 0) yes += n; else if (v < 0) no += n; else doubt += n; }
  return { yes, no, doubt, total: yes + no + doubt };
}

// ---- bargains ----------------------------------------------------------------------------------------------------
function coinsInStock(s) { let n = 0; forEachItem(s, (it) => { if (it.k === 'coins') n += it.n | 0; }); return n; }
/** Swing one seated circle for the next vote today. how: 'petition' (grant one of its pending petitions; pid
 * optional), 'office' (a promise judged in a season), 'gift' (coins from stock). Returns { ok, reason? }. */
export function bargain(s, cid, how, pid = null) {
  if (!mootSits(s)) return { ok: false, reason: TEXT.noMoot };
  if (!mootSpeaks(s)) return { ok: false, reason: TEXT.silent };
  const m = mootRec(s), day = dayOf(s.tick);
  if (!(polityRec(s).seats[cid] > 0)) return { ok: false, reason: TEXT.noCircle };
  if (m.swing && m.swing[0] === cid && m.swing[1] === day) return { ok: false, reason: TEXT.swung };
  if (how === 'petition') {
    const p = pendingPetitions(s).find((x) => x.c === cid && (pid === null || x.id === pid));
    if (!p) return { ok: false, reason: TEXT.noPetition };
    const r = answerPetition(s, p.id, 0);
    if (r) return { ok: false, reason: r };
  } else if (how === 'office') {
    m.owed.push([cid, day + DAYS_PER_SEASON]);
  } else if (how === 'gift') {
    const need = Math.max(GIFT_MIN, GIFT_COINS * (polityRec(s).seats[cid] | 0));
    if (coinsInStock(s) < need) return { ok: false, reason: fill(TEXT.noCoins, { n: need }) };
    let left = need;
    for (let id = 0; id < s.items.length && left > 0; id++) { const it = s.items[id]; if (it && it.k === 'coins') left -= consume(s, id, Math.min(left, it.n | 0)); }
  } else return { ok: false, reason: TEXT.badHow };
  m.swing = [cid, day];
  return { ok: true };
}
export const bargainCmd = (s, c) => bargain(s, c.cid, c.how, c.pid === undefined ? null : c.pid);

// ---- the Speaker -------------------------------------------------------------------------------------------------
/** The Speaker the benches would choose now (pure), or null without a speaking Moot or with no candidate. */
export function electSpeaker(s) {
  if (!mootSpeaks(s)) return null;
  const lord = holders(s).lord, regard = new Map(), byId = new Map();
  for (const c of s.col) if (alive(c)) byId.set(c.id, c);
  const regardOf = (c) => { let v = regard.get(c.id); if (v === undefined) { v = summedOpinion(s, c); regard.set(c.id, v); } return v; };
  const votes = new Map();
  for (const [cid, n] of seatsOf(s)) {
    let best = null;
    for (const id of membersOf(s, cid)) {
      const c = byId.get(id);
      if (!c || !isAdult(c) || c.id === lord) continue;
      if (!best || regardOf(c) > regardOf(best)) best = c;
    }
    if (best) votes.set(best.id, (votes.get(best.id) || 0) + n);
  }
  let win = null, wv = -1;
  for (const id of [...votes.keys()].sort((a, b) => a - b)) {
    const c = byId.get(id), v = votes.get(id);
    if (v > wv || (v === wv && regardOf(c) > regardOf(win))) { win = c; wv = v; }
  }
  return win;
}
/** The Thane's title: the Speaker of the Moot while the Moot speaks. */
export const thaneTitle = (s) => (mootSpeaks(s) ? SPEAKER_TITLE : null);
const speakerLetter = (s, c) => ({ title: fill(TEXT.speakerTitle, { name: c.name }), text: fill(TEXT.speakerText, { name: c.name }) });

// ---- the screen (pure) ---------------------------------------------------------------------------------------------
export function mootView(s) {
  const m = mootRec(s), adults = adultsOf(s);
  return {
    sits: mootSits(s), speaks: mootSpeaks(s), total: m && m.on ? m.total : 0, adults, opensAt: RULES.mootAdults | 0,
    seats: seatsOf(s).map(([cid, n]) => ({ cid, name: circleName(s, circleById(s, cid)), n })),
    swing: m && m.swing && m.swing[1] === dayOf(s.tick) ? m.swing[0] : null,
    log: m ? m.log.map(([day, law, opt, yes, no, pass]) => ({ day, law, opt, name: (lawRow(law) || {}).name || law, yes, no, pass: !!pass })) : [],
    dist: (() => { const rec = cityOf(s); return rec && m && m.on && Array.isArray(m.dist) ? m.dist.map(([id, n]) => { const d = districtOf(rec, id); return { id, name: d ? d.name : '', n, adults: id === rec.live ? liveAdults(s) : (d ? d.adults | 0 : 0), reeve: d ? d.reeve : null }; }) : []; })(),
    gov: govOf(s).id, speaker: (() => { const id = holders(s).thane; const c = s.col.find((x) => x.id === id); return mootSpeaks(s) && alive(c) ? { id: c.id, name: c.name } : null; })(),
  };
}

/** Register the system, the vote hook, the Speaker hooks and the applier (idempotent). Order 144: after petitions. */
export function installMoot() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'moot')) registerSystem('colony', 'moot', mootSystem, 144);
  setVoteHook(mootVote);
  setReeveHooks({ open: reeveOpenIn });
  setMootHooks({ speaker: electSpeaker, title: thaneTitle, letter: (s, c) => (mootSpeaks(s) ? speakerLetter(s, c) : null) });
  if ('bargain' in COMMANDS) registerApplier('bargain', bargainCmd);
}

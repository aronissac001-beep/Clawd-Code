// Unrest: what angry circles do (EMBERCROWN-CITY.md 5.6, H18; step C3.6). Owner M. Data (G): js/data/city/circles.js
// UNREST (the bands) and RULES (quellUnrest, quellStanding, speechDays, secedeMaxPct); thoughts hold_grumbles,
// riot_in_hold, quelled, speaker_spoke (js/data/thoughts.js).
//
// Hold unrest = sum over the circles that are not dormant of power x max(0, -standing) / 100 (0-100), less a calm
// offset (a quell, the Order laws). The bands stack: a hold at riot also slows and walks out.
//   10 grumble    members of every aggrieved circle get "Grumbling in the halls"; petitions ask for more (petitionPct)
//   25 slowdown   the angriest circle's members work 15 % slower at its work (skills.js workSpeed hook): a guild at its
//                 skills, any other circle at all skilled work
//   40 walkout    its members drop its work types for a day (a guild: its `work` rows; any other circle: the members'
//                 first-priority work but hauling), restored the next day; a letter names circle and cause
//   55 riot       two members open vandalism and assault cases (justice.js reportCrime), one stockpile stack is
//                 looted (a quarter, at most 20), everyone gets "A riot in the hold"
//   70 seizure    the circle takes an appointed office for its best-tied member, else seizes its hall; a House with a
//                 Lord in the hold raises a pretender (recorded; C4 reads it)
//   85 secession  up to 25 % of the hold (that circle's members, never the Lord, never below exileMinLeft free) leave
//                 for the nearest friendly realm site. Never founds a site: the realm record is not touched.
//                 In a city (C7.7) a district may declare itself apart instead: see "District secession" below.
// Each event fires on the first day its band is reached, then again after its cooldown (EVERY) while the band holds;
// who and what are chosen by hash32(seed, 'unrest', what, day, ...). No s.rng.
//
// Calming (5.6): grants, festivals and laws move standing (petitions.js, laws.js); the Order laws (harsh justice,
// curfew: lawEffect crimePct < 0) calm by -crimePct / 5; a Speaker's speech (once a season: +SPEECH standing to every
// aggrieved circle); force: quell(cid) (the Watch: calm +20, that circle's standing -30, "Put down by the Watch", and
// for a Kin circle a grievance of -QUELL_GOODWILL with the nearest civ of its people).
//
// Saved state: s.colony.polity.unrest (plain JSON; created by the first daily step of a hold with a polity record, so
// a hold without circles keeps every legacy hash):
//   { v: 1, day, u, band, cid, slow, calm, walk: null | { cid, until, saved: [[colId, [[w, p]...], custom]] },
//     last: { walkout, riot, seizure, secession }, speech, pretender: null | { cid, colId, day }, hall: null | { cid,
//     role, day }, gone: [{ cid, day, n, site, dist? }] }
//
// District secession (C7.7, 5.6 at 85): in a city, when the angriest circle holds most of an abstract district that is
// not the capital (its adults there, from the district's captured `circles` entry, are more than half the district's
// adults; two thirds when the district has a Reeve), that district declares itself apart in place of the members'
// leaving (the one with the largest share; ties: the lower id). It becomes an NPC site of the city's people at its
// own region, never a new site elsewhere: the world site there (a ruin the district was founded on) takes an owner
// delta row in s.realm.sites ([site, civ, size, year]) when the city's people have a civ (the nearest civ of the
// founding people, else the liege); open land is kept as the city record's `apart` row { id, rx, ry, slot, name, civ,
// people, site, pop, adults, day, cid, ruin: true }, which is also the archived ruin slot (A archives the slot).
// The district leaves the record with its roads, flows, carts, people in transit, inbound and stock (the drift
// balance takes the stock and carts off), so nothing is created anywhere.

import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, dayOf } from '../core/time.js';
import { WORK_IDS } from '../core/schema.js';
import { hash32 } from '../core/rand.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { bldById } from '../core/state.js';
import { UNREST, RULES } from '../../data/city/circles.js';
import { RULES as LAW_RULES } from '../../data/laws.js';
import { addThought, homeServices } from '../people/mood.js';
import { hasTech, WORKS_FX } from '../colony/research.js';
import { lifeStage } from '../people/family.js';
import { forget } from '../people/social.js';
import { leaveSquad } from '../people/draft.js';
import { bindUnrestHook } from '../people/skills.js';
import { endJob } from '../work/reserve.js';
import { END } from '../work/jobs.js';
import { forEachItem, inStockpile, stackTile, freeCount, consume } from '../work/items.js';
import { reportCrime, servingOf } from '../colony/justice.js';
import { holdsOn } from '../colony/fall.js';
import { holderOf, officeOf, officeOpen, canAppoint, appoint, APPOINTED, officeName } from '../colony/offices.js';
import { civGoodwill, addGoodwill } from '../colony/factions.js';
import { realmRecord } from '../threat/nemesis.js';
import { realmSites } from '../threat/causes.js';
import { sendLetter } from '../threat/letters.js';
import { polityRec, activeCircles, circleById, membersOf, tiesOf, circleName, addStanding, rowOf } from './circles.js';
import { lawEffect } from './laws.js';
import { cityOf } from './moot.js';
import { cityScale } from './citymod.js';
import { districtOf, ledgerLine, balance, hourOf } from './record.js';
import { siteNowAt } from '../realm/districts.js';
import { liegeCiv } from '../colony/factions.js';

export const UNREST_V = 1;
export const DAY_HOUR = 3;                       // after the circles' step (hour 2)
export const EVERY = Object.freeze({ walkout: 5, riot: 5, seizure: 20, secession: 40 });
export const SPEECH = 5;                         // standing a speech gives each aggrieved circle
export const QUELL_GOODWILL = 10;                // goodwill a quelled Kin circle's civ loses
export const CALM_DECAY = 1;                     // calm offset lost a day
export const LOOT_MAX = 20;
const BAND = Object.fromEntries(UNREST.map((b) => [b.id, b]));
const SLOW_PCT = 100 + (BAND.slowdown.workPct | 0);
const QUELL_CALM = Math.abs(RULES.quellUnrest | 0) || 20;
const QUELL_ST = RULES.quellStanding | 0 || -30;
const SECEDE_PCT = BAND.secession.maxPct || RULES.secedeMaxPct || 25;
const HAUL = WORK_IDS.indexOf('haul');
const alive = (c) => !!c && !c.hp.dead && !c.gone;
const adult = (c) => lifeStage(c) === 'adult';
const colBy = (s, id) => s.col.find((c) => c.id === id) || null;
const first = (c) => (c ? String(c.name).split(' ')[0] : 'someone');
const TEXT = Object.freeze({
  walkTitle: 'A walkout',
  walk: '{circle} lay down their tools for a day. They say the hold has not heard them.',
  riotTitle: 'A riot',
  riot: '{circle} riot in the halls{loot}.',
  seizeTitle: 'An office seized',
  seize: '{circle} put {name} in the office of {office} by their own say.',
  hallTitle: 'A hall seized',
  hall: '{circle} hold their hall and let no one else in.',
  pretenderTitle: 'A pretender',
  pretender: '{circle} name {name} the rightful holder of the hold\'s high seat.',
  apartTitle: '{district} declares itself apart',
  apart: '{circle} hold {district} and will no longer answer to the city. Its {n} folk keep their own counsel now{civ}.',
  secedeTitle: 'They leave',
  secede: '{n} of {circle} leave the hold{site}.',
  quellTitle: 'The Watch moves',
  quell: 'The Watch puts down {circle}. The halls are quiet, and bitter.',
  speechTitle: 'A speech',
  speech: '{name} speaks to the hold, and tempers cool.',
});
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (m, k) => (k in o ? String(o[k]) : m));

// ---- reading ---------------------------------------------------------------------------------------------------
/** The unrest record, or null. */
export const unrestRec = (s) => { const p = polityRec(s); return (p && p.unrest) || null; };
export function ensureUnrest(s) {
  const p = polityRec(s);
  if (!p) return null;
  if (!p.unrest || typeof p.unrest !== 'object') p.unrest = { v: UNREST_V, day: -1, u: 0, band: null, cid: null, slow: null, calm: 0, walk: null, last: {}, speech: -1, pretender: null, hall: null, gone: [] };
  const r = p.unrest;
  if (!r.last || typeof r.last !== 'object') r.last = {};
  if (!Array.isArray(r.gone)) r.gone = [];
  return r;
}
/** Each circle's share of unrest: power x max(0, -standing) / 100 (fractional). */
export const anger = (c) => (c && c.low < 0 ? ((c.pw | 0) * Math.max(0, -(c.st | 0))) / 100 : 0);
/** Raw hold unrest (before calm): the sum of anger over the circles that are not dormant, floored, 0-100. */
export function rawUnrest(s) {
  let u = 0;
  for (const c of activeCircles(s)) { const a = anger(c); u += a > 0 && (rowOf(c) || {}).family === 'kin' ? cityScale(s, 'kinUnrestPct', a * 100) / 100 : a; }   // v0.11.2: a Charter Town's Kin circles
  return Math.max(0, Math.min(100, Math.floor(cityScale(s, 'unrestPct', u * 100) / 100)));   // v0.11.2: a Shrinehold
}
/** The Order laws' calm (harsh justice -20 crime: 4; curfew -15: 3). */
export const orderCalm = (s) => Math.max(0, Math.floor(-lawEffect(s, 'crimePct') / 5));
/**
 * C8.5 (8.2 Broadsheets): a news board calms the hold by newsPct (10 %) of raw unrest for the share of adults whose home is
 * in a finished news board's reach (people/mood.js homeServices 'news'): floor(raw x newsPct x inReach / (100 x adults)).
 * 0 without the tech or a finished board (a Works tech is never known while POWER is dark: legacy hashes hold).
 */
export function newsCalm(s, raw = rawUnrest(s)) {
  if (raw <= 0 || !hasTech(s, 'broadsheets') || !s.bld.some((b) => b && b.def === 'newsboard' && b.st === 'done')) return 0;
  let n = 0, inReach = 0;
  for (const c of s.col) {
    if (!alive(c) || !adult(c)) continue;
    n++;
    const h = homeServices(s, c);
    if (h && h.news) inReach++;
  }
  return n ? Math.floor((raw * WORKS_FX.newsPct * inReach) / (100 * n)) : 0;
}
/** Hold unrest now (0-100): raw, less the saved calm, the Order laws and the news boards (C8.5). */
export function holdUnrest(s) {
  const r = unrestRec(s), raw = rawUnrest(s);
  return Math.max(0, raw - ((r && r.calm) | 0) - orderCalm(s) - newsCalm(s, raw));
}
/** The highest band at u, or null below the first. */
export function bandOf(u) { let b = null; for (const x of UNREST) if (u >= x.min) b = x; return b; }
export const bandAtLeast = (band, id) => !!band && band.min >= BAND[id].min;
/** The angriest circle (most anger, ties: lowest id), or null when no circle is aggrieved. */
export function angriest(s) {
  let best = null, ba = 0;
  for (const c of activeCircles(s)) { const a = anger(c); if (a > ba) { best = c; ba = a; } }
  return best;
}
/** Petition amounts while the hold grumbles (5.6 "petitions ask for more"): percent, 100 below grumbling. */
export function petitionPct(s) { const r = unrestRec(s); return r && r.band && bandAtLeast(BAND[r.band], 'grumble') ? 150 : 100; }

// ---- the slowdown hook (skills.js workSpeed) -----------------------------------------------------------------------
let memo = { rec: null, day: -1, cid: null, set: null, skills: null };
function slowSet(s, r) {
  const day = r.day;
  if (memo.rec !== r || memo.day !== day || memo.cid !== r.slow) {
    const c = circleById(s, r.slow), row = rowOf(c);
    memo = { rec: r, day, cid: r.slow, set: new Set(c ? membersOf(s, c.id) : []), skills: c && c.fam === 'guild' && row ? new Set(row.skills || []) : null };
  }
  return memo;
}
/** Work speed percent from unrest for a toil (100 when none). */
export function unrestWorkPct(s, col, toil) {
  const p = s.colony && s.colony.polity, r = p && p.unrest;
  if (!r || r.slow === null || r.slow === undefined || !toil || !toil.sk) return 100;
  const m = slowSet(s, r);
  if (!m.set.has(col.id)) return 100;
  if (m.skills && !m.skills.has(toil.sk)) return 100;
  return SLOW_PCT;
}

// ---- the walkout ---------------------------------------------------------------------------------------------------
/** Work type indexes a circle's member drops in a walkout. */
function walkWorks(c, col) {
  const row = rowOf(c);
  if (c.fam === 'guild' && row) return (row.work || []).map((w) => WORK_IDS.indexOf(w)).filter((w) => w >= 0);
  const out = [];
  for (let w = 0; w < WORK_IDS.length; w++) if (w !== HAUL && col.prio && col.prio[w] === 1) out.push(w);
  return out;
}
function startWalkout(s, r, c, day) {
  const saved = [];
  for (const id of membersOf(s, c.id)) {
    const col = colBy(s, id);
    if (!alive(col) || !adult(col) || servingOf(s, id) || !col.prio) continue;
    const ws = walkWorks(c, col).filter((w) => col.prio[w] > 0);
    if (!ws.length) continue;
    saved.push([id, ws.map((w) => [w, col.prio[w]]), !!col.custom]);
    for (const w of ws) col.prio[w] = 0;
    col.custom = true;
  }
  r.walk = { cid: c.id, until: (day + (BAND.walkout.days | 0 || 1)) * TICKS_PER_DAY + DAY_HOUR * TICKS_PER_HOUR, saved };
  sendLetter(s, 'minor', { title: TEXT.walkTitle, text: fill(TEXT.walk, { circle: circleName(s, c) }), data: { cid: c.id } });
  return saved.length;
}
/** End the walkout: each dropped work type comes back (unless the player set it since); a serving fine keeps it saved. */
export function endWalkout(s, r = unrestRec(s)) {
  if (!r || !r.walk) return;
  for (const [id, ws, custom] of r.walk.saved) {
    const col = colBy(s, id);
    if (!alive(col)) continue;
    const sv = servingOf(s, id), into = sv && sv.prio ? sv.prio : col.prio;
    for (const [w, p] of ws) if (!(into[w] > 0)) into[w] = p;
    if (sv && sv.prio) sv.custom = custom; else col.custom = custom;
  }
  r.walk = null;
}

// ---- the riot ------------------------------------------------------------------------------------------------------
function riot(s, r, c, day) {
  const seed = s.seed >>> 0;
  const mem = membersOf(s, c.id).map((id) => colBy(s, id)).filter((x) => alive(x) && adult(x) && holdsOn(s, x));
  const others = s.col.filter((x) => alive(x) && adult(x) && !mem.includes(x)).sort((a, b) => a.id - b.id);
  const pick = (L, tag) => (L.length ? L[hash32(seed, 'unrest', tag, day) % L.length] : null);
  const a = pick(mem, 'vandal'), b = pick(mem.filter((x) => x !== a), 'brawler'), v = pick(others, 'victim');
  const key = s.tick;
  if (a) reportCrime(s, 'vandalism', a, { what: 'the halls', key });
  if (b) reportCrime(s, 'assault', b, { victim: v ? v.id : null, key });
  // loot: one stockpile stack (lowest hash of its id this day), a quarter of it, at most LOOT_MAX
  let best = null, bh = 0;
  forEachItem(s, (it) => {
    if (it.f || !(it.n > 0) || !inStockpile(s, stackTile(it))) return;
    const h = hash32(seed, 'unrest', 'loot', day, it.id);
    if (!best || h < bh) { best = it; bh = h; }
  });
  let loot = '';
  if (best) {
    const n = Math.min(LOOT_MAX, Math.max(1, Math.floor(best.n / 4)), freeCount(s, best.id));
    if (n > 0 && consume(s, best.id, n) > 0) loot = `, and ${n} of the stores are carried off`;
  }
  for (const x of s.col) if (alive(x) && adult(x)) addThought(s, x, BAND.riot.thought || 'riot_in_hold');
  sendLetter(s, 'minor', { title: TEXT.riotTitle, text: fill(TEXT.riot, { circle: circleName(s, c), loot }), data: { cid: c.id } });
  return { vandal: a ? a.id : null, brawler: b ? b.id : null, loot };
}

// ---- the seizure ---------------------------------------------------------------------------------------------------
/** The member with the strongest tie (then the lowest id). */
function bestMember(s, cid, ok = () => true) {
  let best = null, bs = 0;
  for (const id of membersOf(s, cid)) {
    const col = colBy(s, id);
    if (!alive(col) || !adult(col) || !ok(col)) continue;
    const t = tiesOf(s, id).find((x) => x[0] === cid), str = t ? t[1] : 0;
    if (str > bs) { best = col; bs = str; }
  }
  return best;
}
function seize(s, r, c, day) {
  const name = circleName(s, c), mem = new Set(membersOf(s, c.id));
  let out = null;
  for (const o of APPOINTED) {
    if (!officeOpen(s, o)) continue;
    const h = holderOf(s, o);
    if (h && mem.has(h.id)) continue;
    const who = bestMember(s, c.id, (x) => !officeOf(s, x.id) && !canAppoint(s, o, x.id));
    if (!who || !appoint(s, o, who.id).ok) continue;
    sendLetter(s, 'minor', { title: TEXT.seizeTitle, text: fill(TEXT.seize, { circle: name, name: who.name, office: officeName(s, o) }), data: { cid: c.id, colId: who.id } });
    out = { office: o, colId: who.id };
    break;
  }
  if (!out) {
    const row = rowOf(c);
    r.hall = { cid: c.id, role: (row && row.hall) || null, day };
    sendLetter(s, 'minor', { title: TEXT.hallTitle, text: fill(TEXT.hall, { circle: name }), data: { cid: c.id } });
    out = { hall: r.hall.role };
  }
  if (c.fam === 'house' && holderOf(s, 'lord') && !r.pretender) {
    const p = bestMember(s, c.id, (x) => officeOf(s, x.id) !== 'lord');
    if (p) {
      r.pretender = { cid: c.id, colId: p.id, day };
      sendLetter(s, 'minor', { title: TEXT.pretenderTitle, text: fill(TEXT.pretender, { circle: name, name: p.name }), data: { cid: c.id, colId: p.id } });
      out.pretender = p.id;
    }
  }
  return out;
}

// ---- the secession -------------------------------------------------------------------------------------------------
/** The nearest friendly living realm site (goodwill >= 0, its civ standing), or null. Reads the record, never writes it. */
export function friendlySite(s) {
  const R = realmRecord(s);
  if (!R || !s.realm) return null;
  let best = null, bd = Infinity;
  for (const x of realmSites(s, R)) {
    if (x.civ === null || x.civ === undefined) continue;
    const civ = R.tables.civs[x.civ];
    if (!civ || (civ.fell !== null && civ.fell !== undefined) || civGoodwill(s, x.civ) < 0) continue;
    const d = Math.max(Math.abs(x.x - s.realm.rx), Math.abs(x.y - s.realm.ry));
    if (d < bd || (d === bd && x.id < best.id)) { best = x; bd = d; }
  }
  return best;
}
/** A colonist leaves the hold for good (as justice's exile: job, beds, squad, office, cases, relations). */
function depart(s, col) {
  if (col.job) endJob(s, col, END.INTERRUPT);
  if (col.bed !== null && col.bed !== undefined) { const b = bldById(s, col.bed); if (b && b.owner === col.id) b.owner = null; col.bed = null; }
  for (const b of s.bld) if (b && b.owner === col.id) b.owner = null;
  if (col.squad !== null && col.squad !== undefined) leaveSquad(s, col);
  const jr = s.colony.justiceRec;
  if (jr && jr.warden === col.id) { jr.warden = null; jr.wardenSince = -1; }
  const off = officeOf(s, col.id);
  if (off && APPOINTED.includes(off)) appoint(s, off, null);
  for (const k of s.colony.cases || []) if (k.st === 'open' && k.off === col.id) k.st = 'dropped';
  forget(s, col.id);
  s.col.splice(s.col.indexOf(col), 1);
}
/** The abstract district the angriest circle would take apart now, or null (pure; a single hold: always null). */
export function apartDistrict(s, c, rec = cityOf(s)) {
  if (!rec || !c) return null;
  let best = null, bn = 0, bd = 1;
  for (const d of rec.districts) {
    if (d.id === rec.live || d.id === rec.capital) continue;
    const A = d.adults | 0, e = d.circles && d.circles[c.id], a = Array.isArray(e) ? e[1] | 0 : 0;
    if (A <= 0 || a <= 0) continue;
    const hold = d.reeve !== null && d.reeve !== undefined ? 3 * a >= 2 * A + 1 : 2 * a > A;   // a Reeve holds to two thirds
    if (!hold) continue;
    if (!best || a * bd > bn * A) { best = d; bn = a; bd = A; }
  }
  return best;
}
/** The civ of the city's people: the nearest civ of the founding people, else the liege; null with neither. */
export function cityPeopleCiv(s) {
  const p = polityRec(s), k = p && p.found ? kinCiv(s, p.found) : null;
  if (k !== null && k !== undefined) return k;
  const L = liegeCiv(s);
  return Number.isInteger(L) ? L : (L && Number.isInteger(L.id) ? L.id : null);
}
/** District d of the city declares itself apart (see the header). Returns { dist, site, civ, n }. */
export function declareApart(s, rec, d, c, day) {
  const R = realmRecord(s), civ = cityPeopleCiv(s), hour = hourOf(s.tick);
  let site = null;
  if (R && R.fields && s.realm) { try { const x = siteNowAt(R, s.realm, d.rx, d.ry); if (x) site = x.id; } catch { site = null; } }
  if (site !== null && civ !== null) {
    const rows = s.realm.sites || (s.realm.sites = []);
    const row = [site, civ, Math.max(1, 1 + Math.floor((d.pop | 0) / 60)), (s.realm.year | 0)];
    const i = rows.findIndex((x) => Array.isArray(x) && x[0] === site);
    if (i >= 0) rows[i] = row; else rows.push(row);
  }
  // the district leaves the record: stock, carts to and from it, its roads, flows and people in transit
  for (const k of Object.keys(d.stock || {})) { balance(rec, k, -(d.stock[k] | 0)); ledgerLine(rec, hour, d.id, 'apart', k, d.stock[k] | 0); }
  rec.carts = rec.carts.filter((x) => { const on = x.to === d.id || x.from === d.id; if (on) balance(rec, x.k, -(x.n | 0)); return !on; });
  rec.roads = rec.roads.filter((x) => x.a !== d.id && x.b !== d.id);
  rec.flows = rec.flows.filter((x) => x.from !== d.id && x.to !== d.id);
  rec.people = rec.people.filter((x) => x[1] !== d.id);
  if (rec.outs) delete rec.outs[d.id];
  rec.districts = rec.districts.filter((x) => x !== d);
  if (!Array.isArray(rec.apart)) rec.apart = [];
  const R2 = R && civ !== null ? R.tables.civs[civ] : null;
  rec.apart.push({ id: d.id, rx: d.rx | 0, ry: d.ry | 0, slot: d.slot, name: d.name, civ, people: (polityRec(s) || {}).found || null,
    site, pop: d.pop | 0, adults: d.adults | 0, day, cid: c.id, ruin: true });
  ledgerLine(rec, hour, d.id, 'apart', null, d.pop | 0);
  r_gone(s, { cid: c.id, day, n: d.pop | 0, site, dist: d.id });
  addStanding(s, c.id, Math.max(0, -(c.st | 0)));
  const cn = R2 && R2.name ? ` under ${R2.name}` : '';
  sendLetter(s, 'minor', { title: fill(TEXT.apartTitle, { district: d.name || 'A district' }),
    text: fill(TEXT.apart, { circle: circleName(s, c), district: d.name || 'the district', n: d.pop | 0, civ: cn }), data: { cid: c.id, dist: d.id } });
  return { dist: d.id, site, civ, n: d.pop | 0 };
}
function r_gone(s, e) { const r = ensureUnrest(s); r.gone.push(e); while (r.gone.length > 8) r.gone.shift(); }
function secede(s, r, c, day) {
  const rec = cityOf(s), ad = apartDistrict(s, c, rec);
  if (ad) return { ids: [], site: null, apart: declareApart(s, rec, ad, c, day) };
  const seed = s.seed >>> 0;
  const living = s.col.filter((x) => alive(x)).length;
  let free = s.col.filter((x) => holdsOn(s, x)).length;
  const cap = Math.floor((living * SECEDE_PCT) / 100), minLeft = LAW_RULES.exileMinLeft | 0 || 4;
  const L = membersOf(s, c.id).map((id) => colBy(s, id))
    .filter((x) => alive(x) && officeOf(s, x.id) !== 'lord' && !servingOf(s, x.id))
    .sort((a, b) => hash32(seed, 'unrest', 'secede', day, a.id) - hash32(seed, 'unrest', 'secede', day, b.id) || a.id - b.id);
  const site = friendlySite(s), gone = [];
  for (const x of L) {
    if (gone.length >= cap) break;
    const f = holdsOn(s, x) ? 1 : 0;
    if (free - f < minLeft) continue;
    free -= f;
    gone.push(x.id);
    depart(s, x);
  }
  if (!gone.length) return null;
  const R = realmRecord(s), nm = site && R && R.tables.sites[site.id] ? R.tables.sites[site.id].name : null;
  r.gone.push({ cid: c.id, day, n: gone.length, site: site ? site.id : null });
  while (r.gone.length > 8) r.gone.shift();
  addStanding(s, c.id, Math.max(0, -(c.st | 0)));   // the angry have gone: what is left starts even
  sendLetter(s, 'minor', { title: TEXT.secedeTitle, text: fill(TEXT.secede, { n: gone.length, circle: circleName(s, c), site: nm ? ` for ${nm}` : ' for the open roads' }), data: { cid: c.id } });
  return { ids: gone, site: site ? site.id : null };
}

// ---- the daily step ------------------------------------------------------------------------------------------------
const due = (r, k, day) => r.last[k] === undefined || r.last[k] < 0 || day - r.last[k] >= EVERY[k];
/** The daily step (also the tests' entry): returns { u, band, cid, fired: { ... } }. */
export function unrestDay(s) {
  const r = ensureUnrest(s);
  if (!r) return null;
  const day = dayOf(s.tick);
  if (r.walk && s.tick >= r.walk.until) endWalkout(s, r);
  r.calm = Math.max(0, (r.calm | 0) - (r.day >= 0 && day > r.day ? CALM_DECAY * (day - r.day) : 0));
  r.day = day;
  const u = holdUnrest(s), band = bandOf(u), c = angriest(s), fired = {};
  r.u = u; r.band = band ? band.id : null; r.cid = c ? c.id : null;
  r.slow = c && bandAtLeast(band, 'slowdown') ? c.id : null;
  if (!band || !c) return { u, band: r.band, cid: r.cid, fired };
  if (bandAtLeast(band, 'grumble')) {
    for (const k of activeCircles(s)) if ((k.st | 0) < 0) for (const id of membersOf(s, k.id)) { const x = colBy(s, id); if (alive(x)) addThought(s, x, BAND.grumble.thought || 'hold_grumbles'); }
    fired.grumble = true;
  }
  if (bandAtLeast(band, 'walkout') && !r.walk && due(r, 'walkout', day)) { r.last.walkout = day; fired.walkout = startWalkout(s, r, c, day); }
  if (bandAtLeast(band, 'riot') && due(r, 'riot', day)) { r.last.riot = day; fired.riot = riot(s, r, c, day); }
  if (bandAtLeast(band, 'seizure') && due(r, 'seizure', day)) { r.last.seizure = day; fired.seizure = seize(s, r, c, day); }
  if (bandAtLeast(band, 'secession') && due(r, 'secession', day)) {
    if (r.walk && r.walk.cid === c.id) endWalkout(s, r);
    r.last.secession = day; fired.secession = secede(s, r, c, day);
  }
  return { u, band: r.band, cid: r.cid, fired };
}
/** The system: hour DAY_HOUR, only in a hold with a polity record. */
export function unrestSystem(s) {
  if (!s.colony || !s.colony.polity) return;
  if (s.tick % TICKS_PER_DAY !== DAY_HOUR * TICKS_PER_HOUR) return;
  unrestDay(s);
}

// ---- calming verbs -------------------------------------------------------------------------------------------------
/** The Watch can act: a living soldier or squad member, or a Marshal. */
export const watchReady = (s) => !!holderOf(s, 'marshal') || s.col.some((x) => alive(x) && (x.soldier || (x.squad !== null && x.squad !== undefined)));
/** null when the Watch may quell circle cid now, else the reason. */
export function canQuell(s, cid) {
  const r = unrestRec(s), c = circleById(s, cid);
  if (!polityRec(s)) return 'the hold has no circles';
  if (!c) return 'no such circle';
  if (c.fam === 'watch') return 'the Watch will not put down itself';
  if (!watchReady(s)) return 'the hold has no Watch';
  if (r && r.quelled && r.quelled[cid] === dayOf(s.tick)) return 'already put down today';
  return null;
}
/** Force (5.6): unrest -20 (a calm offset that fades a point a day), the circle's standing -30, "Put down by the Watch"
 *  for its members, and for a Kin circle a grievance with the nearest civ of its people. Returns null or the reason. */
export function quell(s, cid) {
  const why = canQuell(s, cid);
  if (why) return why;
  const r = ensureUnrest(s), c = circleById(s, cid);
  r.calm = (r.calm | 0) + QUELL_CALM;
  if (r.day < 0) r.day = dayOf(s.tick);
  (r.quelled || (r.quelled = {}))[cid] = dayOf(s.tick);
  addStanding(s, cid, QUELL_ST);
  for (const id of membersOf(s, cid)) { const x = colBy(s, id); if (alive(x)) addThought(s, x, 'quelled'); }
  if (c.fam === 'kin') { const civ = kinCiv(s, c.sub); if (civ !== null) addGoodwill(s, 'c' + civ, -QUELL_GOODWILL); }
  r.u = holdUnrest(s);
  sendLetter(s, 'minor', { title: TEXT.quellTitle, text: fill(TEXT.quell, { circle: circleName(s, c) }), data: { cid } });
  return null;
}
/** The civ of a people nearest the hold (living sites), or null. */
export function kinCiv(s, people) {
  const R = realmRecord(s);
  if (!R || !s.realm) return null;
  let best = null, bd = Infinity;
  for (const x of realmSites(s, R)) {
    const civ = x.civ !== null && x.civ !== undefined ? R.tables.civs[x.civ] : null;
    if (!civ || civ.people !== people) continue;
    const d = Math.max(Math.abs(x.x - s.realm.rx), Math.abs(x.y - s.realm.ry));
    if (d < bd) { best = x.civ; bd = d; }
  }
  return best;
}
/** Who gives a speech: the Speaker (C3.5) or, before the Moot, the Thane. */
export const speakerOf = (s) => holderOf(s, 'speaker') || holderOf(s, 'thane');
export function canSpeak(s) {
  if (!polityRec(s)) return 'the hold has no circles';
  if (!speakerOf(s)) return 'no Speaker or Thane to speak';
  const r = unrestRec(s);
  if (r && r.speech >= 0 && dayOf(s.tick) - r.speech < DAYS_PER_SEASON) return 'a speech was given this season';
  return null;
}
/** A speech (5.6, a 1-day verb, once a season): +SPEECH standing to every aggrieved circle, "The Speaker spoke well". */
export function speech(s) {
  const why = canSpeak(s);
  if (why) return why;
  const r = ensureUnrest(s), who = speakerOf(s);
  r.speech = dayOf(s.tick);
  for (const c of activeCircles(s)) if ((c.st | 0) < 0) addStanding(s, c.id, SPEECH);
  for (const x of s.col) if (alive(x) && adult(x)) addThought(s, x, 'speaker_spoke');
  sendLetter(s, 'minor', { title: TEXT.speechTitle, text: fill(TEXT.speech, { name: first(who) }) });
  return null;
}
export const quellCmd = (s, c) => quell(s, c.cid);
export const speechCmd = (s) => speech(s);

/** What the Council screen shows (pure). */
export function unrestView(s) {
  const r = unrestRec(s), c = r && r.cid ? circleById(s, r.cid) : null;
  return { u: holdUnrest(s), raw: rawUnrest(s), calm: ((r && r.calm) | 0) + orderCalm(s) + newsCalm(s), band: r ? r.band : null, bands: UNREST.map((b) => ({ id: b.id, min: b.min })),
    angriest: c ? { cid: c.id, name: circleName(s, c), anger: Math.floor(anger(c)) } : null, walkout: !!(r && r.walk),
    pretender: r && r.pretender ? { ...r.pretender, name: (colBy(s, r.pretender.colId) || {}).name || null } : null,
    quell: canQuell(s, r && r.cid), speech: canSpeak(s) };
}

/** Register the system, the work-speed hook and the appliers (idempotent). Order 143: right after the circles (142). */
export function installUnrest() {
  bindUnrestHook(unrestWorkPct);
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'unrest')) registerSystem('colony', 'unrest', unrestSystem, 143);
  if ('quell' in COMMANDS) registerApplier('quell', quellCmd);
  if ('speech' in COMMANDS) registerApplier('speech', speechCmd);
}

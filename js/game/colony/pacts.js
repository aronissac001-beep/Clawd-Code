// The pact ladder and tribute of the hold (EMBERCROWN-CITY.md 7.1, 7.3, H23; step C6.2). Owner K.
// Data: js/data/realm/pacts.js (DATA.pact rows, LADDER, PACT_INDEX, EMBASSY; owner G).
//
// Saved state (plain JSON on the diplomacy record, created lazily, G31/H30):
//   s.colony.trade.dip.pacts = [[civ, state, since, terms]]   state: the DATA.pact index; since: the tick it was made
//   s.colony.trade.dip.pseason = the season index (dayOf / DAYS_PER_SEASON) whose turn last ran
//   terms per state: war { score } (C6.3 keeps the score), truce { until } (a day), tribute { dir: 'in' | 'out', n },
//   vassal { n, loyalty }, every other state {}.
// A civ with no row is at peace, or is the liege when it is liegeCiv (today's liege). Live only where diplomacy is live
// (diplomacy.js dipOn) and the record exists or PACTS is open (flags.js, ?pacts=1): the sim reads the record, never the
// flag, so a hold without it runs the legacy rows draw for draw. No stream is drawn; there are no rolls at all.
//
// The ladder moves only by its needs (7.1 table): setPact checks the target row's needs (all of them; an anyOf list holds
// when one entry holds), climbs one rung at a time (war < truce < peace < trade < defence < alliance; a side pact counts
// as peace), and enters war only when declared. Leaving a pact whose terms carry oathBreak for war (breaking a truce) costs
// oathBreak[0] goodwill with that civ and oathBreak[1] with every other living civ, with an Annals event and a letter.
// Each season (pactsHour, from diplomacy.js diplomacyHour): a truce past its years falls to peace; tribute 'in' and
// vassals pay coins into the hold; tribute 'out' is a recurring demand row (diplomacy.js makeTribute) judged at its
// deadline like any demand; a vassal's loyalty falls by weakWatch while the Watch is weak, and at 0 it breaks away.

import { DAYS_PER_SEASON, DAYS_PER_YEAR, dayOf } from '../core/time.js';
import { gateOpen } from '../../data/schema.js';
import { DATA as PDATA, LADDER, PACT_INDEX, DEFAULT_PACT } from '../../data/realm/pacts.js';
import { ETHIC_AXES } from '../../data/realm/ethics.js';
import { DATA as ADATA } from '../../data/ancestries.js';
import { realmRec, sitesNow, liegeCiv, civGoodwill, factionOfCiv, addGoodwill } from './factions.js';
import { dipOn, dipRec, ensureDip, civTitle, makeTribute } from './diplomacy.js';
import { treasuryOf, treasuryIn } from './trade.js';
import { legendEvent } from './legends.js';
import { travelField } from './caravans.js';
import { levyFull, levyNow } from '../threat/ladder.js';
import { scaleIdx } from '../city/scale.js';
import { cityRec } from '../city/citytype.js';
import { lawEffect } from '../city/citymod.js';
import { foundingPeople } from '../city/circles.js';
import { spawn } from '../work/items.js';
import { sendLetter, fillText } from '../threat/letters.js';
import { holdCentre } from './centre.js';

export const PACTS_V = 1;
/** Tribute (7.1): coins a season, base + perTier x the payer's tier (the hold's tier when the hold pays); the demand's
 *  days and goodwill [met, failed]. A vassal pays vassalPct % of a tribute. The Watch is weak under watchMin squad members. */
export const TRIBUTE = Object.freeze({ base: 30, perTier: 30, days: 10, gw: Object.freeze([3, -12]), vassalPct: 50, watchMin: 3 });
const TX = Object.freeze({
  title: 'Pacts',
  made: '{civ} and the hold now keep a {pact}.',
  war: '{civ} and the hold are at war.',
  peace: 'The {pact} with {civ} has lapsed; the hold and {civ} are at peace.',
  oath: 'The hold broke its {pact} with {civ}. Every civ hears of it.',
  paidIn: '{civ} paid {n} coins of tribute.',
  away: '{civ} no longer serves the hold: its loyalty is spent.',
});
const Cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const AX_COIN = ETHIC_AXES.indexOf('coin');
const IX = PACT_INDEX;
const rowOf = (id) => PDATA.pact[IX[id]];
const seasonNo = (tick) => Math.floor(dayOf(tick) / DAYS_PER_SEASON);

// ---- the record -----------------------------------------------------------------------------------------------------
let GATE = null;
/** Is PACTS open (flags.js or ?pacts=1)? Read once; tests set it with setPactsGate. Never sim state. */
export const pactsGate = () => (GATE === null ? (GATE = gateOpen('PACTS')) : GATE);
export function setPactsGate(on = null) { GATE = on === null ? null : !!on; }
/** The saved rows, or null (read only). */
export const pactRows = (s) => { const r = dipRec(s); return r && Array.isArray(r.pacts) ? r.pacts : null; };
/** Are pacts live in this hold (diplomacy live, and the record made or PACTS open)? */
export const pactsOn = (s) => dipOn(s) && (!!pactRows(s) || pactsGate());
/** Create the record if absent (idempotent). */
export function ensurePacts(s) {
  const d = ensureDip(s);
  if (!Array.isArray(d.pacts)) { d.pacts = []; d.pseason = seasonNo(s.tick); }
  return d.pacts;
}
/** The row of civ, or null. */
export const pactRow = (s, civ) => { const p = pactRows(s); return p ? p.find((r) => r[0] === civ) || null : null; };
/** The pact id with civ: its row, else 'liege' for the liege, else peace. */
export function pactOf(s, civ) {
  const r = pactRow(s, civ);
  if (r) return PDATA.pact[r[1]].id;
  return civ === liegeCiv(s) ? 'liege' : DEFAULT_PACT;
}
/** The ladder rank of a pact id (a side pact counts as peace). */
export const rankOf = (id) => { const k = LADDER.indexOf(id); return k >= 0 ? k : LADDER.indexOf(DEFAULT_PACT); };

// ---- the facts the needs read -------------------------------------------------------------------------------------
function openRealmWars(s, R) {
  const all = new Map();
  const put = (a, b, began, ended) => { if (Number.isInteger(a) && Number.isInteger(b)) all.set(`${Math.min(a, b)}:${Math.max(a, b)}:${began | 0}`, [a, b, ended === undefined ? null : ended]); };
  for (const w of R.tables.wars || []) put(w.a, w.b, w.began, w.ended);
  for (const d of (s.realm && s.realm.wars) || []) if (Array.isArray(d)) put(d[0], d[1], d[2], d[3]);
  return [...all.values()].filter((w) => w[2] === null);
}
/** Squad members alive (the Watch's strength, 7.1 vassal loyalty). */
export const watchStrength = (s) => s.col.filter((c) => c && c.hp && !c.hp.dead && c.squad !== null && c.squad !== undefined).length;
/**
 * The facts for civ's needs (7.1). `over` replaces any of them (tests, and the war and terms steps that know more):
 * goodwill, coinAxis, ethicDist, sharedEnemy, warSeasons, score, levyPct, scale ('hold'|'town'|...), cityType,
 * siteSize (its largest living site), travelDays (to its nearest), lostWar, peacePrice, declared, beaten, warEnded, liege.
 */
export function pactFacts(s, civ, over = {}) {
  const R = realmRec(s), c = R && R.tables.civs[civ], has = (k) => Object.prototype.hasOwnProperty.call(over, k);
  const f = { ...over };
  if (!has('goodwill')) f.goodwill = civGoodwill(s, civ);
  if (!has('ease')) f.ease = lawEffect(s, 'pactEase');   // the Rule: a liege's name or a Moot's word opens doors
  if (!has('coinAxis')) f.coinAxis = c && c.eth ? c.eth[AX_COIN] | 0 : 0;
  if (!has('ethicDist')) {
    const a = ADATA.ancestry.find((x) => x.id === foundingPeople(s)), e = (a && a.ethic) || [];
    let d = 0; for (let k = 0; k < ETHIC_AXES.length; k++) d += Math.abs(((c && c.eth && c.eth[k]) | 0) - (e[k] | 0));
    f.ethicDist = d;
  }
  if (!has('sharedEnemy')) f.sharedEnemy = !!R && openRealmWars(s, R).some(([a, b]) => (a === civ || b === civ) && pactOf(s, a === civ ? b : a) === 'war');
  const row = pactRow(s, civ), cur = pactOf(s, civ);
  if (!has('warSeasons')) f.warSeasons = cur === 'war' && row ? seasonNo(s.tick) - seasonNo(row[2]) : 0;
  if (!has('score')) f.score = cur === 'war' && row && row[3] ? row[3].score | 0 : 0;
  if (!has('scale')) f.scale = scaleIdx(s);
  else if (typeof f.scale === 'string') f.scale = ['hold', 'town', 'city', 'great'].indexOf(f.scale);
  if (!has('cityType')) { const cr = cityRec(s); f.cityType = cr ? cr.type : null; }
  if (!has('levyPct') || !has('siteSize') || !has('travelDays')) {
    let full = 0, size = 0, days = Infinity;
    if (R && s.realm) {
      const sites = sitesNow(s, R).filter((x) => x.civ === civ), tf = travelField(R, s.realm.rx, s.realm.ry, 16);
      for (const x of sites) { size = Math.max(size, x.size | 0); days = Math.min(days, tf[x.y * R.n + x.x]); }
      if (!has('levyPct')) full = levyFull(R, sitesNow(s, R), s.realm.rx, s.realm.ry, civ);
    }
    if (!has('levyPct')) f.levyPct = full > 0 ? Math.floor((levyNow(s, civ, full) * 100) / full) : 100;
    if (!has('siteSize')) f.siteSize = size;
    if (!has('travelDays')) f.travelDays = days;
  }
  if (!has('liege')) f.liege = civ === liegeCiv(s);
  if (!has('warEnded')) f.warEnded = cur !== 'war';
  return f;
}
const TOWN = 1;
/** Does one needs object hold for facts f? (orBeaten is handled by needsOf.) */
function holds(n, f) {
  if (n.anyOf && !n.anyOf.some((m) => holds(m, f))) return false;
  if (n.declared && !f.declared) return false;
  if (n.warSeasons !== undefined && !(f.warSeasons >= n.warSeasons)) return false;
  if (n.scoreAtMost !== undefined && !(f.score <= n.scoreAtMost || -f.score <= n.scoreAtMost)) return false;   // either side
  if (n.levyBelowPct !== undefined && !(f.levyPct < n.levyBelowPct)) return false;
  if (n.warEnded && !f.warEnded) return false;
  if (n.goodwill !== undefined && !(f.goodwill + (f.ease | 0) >= n.goodwill)) return false;
  if (n.coinAxis !== undefined && !(f.coinAxis >= n.coinAxis)) return false;
  if (n.sharedEnemy && !f.sharedEnemy) return false;
  if (n.ethicDist !== undefined && !(f.ethicDist <= n.ethicDist)) return false;
  if (n.scale !== undefined && !(f.scale >= (n.scale === 'town' ? TOWN : 0))) return false;
  if (n.cityType !== undefined && f.cityType !== n.cityType) return false;
  if (n.siteSizeMax !== undefined && !(f.siteSize <= n.siteSizeMax)) return false;
  if (n.travelDaysMax !== undefined && !(f.travelDays <= n.travelDaysMax)) return false;
  if (n.lostWar && !f.lostWar) return false;
  if (n.peacePrice && !f.peacePrice) return false;
  if (n.liege && !f.liege) return false;
  return true;
}
/** Are the needs of pact `id` met with civ (7.1)? */
export function needsOf(s, civ, id, over = {}) {
  const p = rowOf(id);
  if (!p) return false;
  const f = pactFacts(s, civ, over);
  if (holds(p.needs, f)) return true;
  if (p.needs.orBeaten && f.beaten) { const { siteSizeMax, travelDaysMax, goodwill, ...rest } = p.needs; return holds(rest, f); }
  return false;
}
/** May the hold move from its pact with civ to `id` now? { ok, why } (why: 'same' | 'war' | 'step' | 'needs' | 'liege'). */
export function canPact(s, civ, id, over = {}) {
  const cur = pactOf(s, civ);
  if (!rowOf(id)) return { ok: false, why: 'needs' };
  if (cur === id) return { ok: false, why: 'same' };
  if (id === 'liege' || (cur === 'liege' && id !== 'war')) return { ok: false, why: 'liege' };   // independence is 7.4's road
  if (id === 'war') return over.declared ? { ok: true, why: null } : { ok: false, why: 'war' };
  if (LADDER.includes(id) && rankOf(id) > rankOf(cur) + 1) return { ok: false, why: 'step' };
  if (cur === 'war' && id !== 'truce' && !(over.warEnded || over.lostWar || over.peacePrice || over.beaten)) return { ok: false, why: 'war' };
  return needsOf(s, civ, id, over) ? { ok: true, why: null } : { ok: false, why: 'needs' };
}

// ---- making and breaking ------------------------------------------------------------------------------------------
function letter(s, key, vars, data) {
  const t = fillText(TX[key], vars);
  sendLetter(s, 'minor', { title: TX.title, text: t, data: { k: 'pact', ...data } });
  return t;
}
/** Every living civ but civ loses d goodwill (once per faction), civ loses d0: an oath broken (7.1 truce). */
function oathBreak(s, R, civ, [d0, dAll]) {
  const own = factionOfCiv(s, civ), done = new Set([own]);
  addGoodwill(s, own, d0);
  for (const c of R.tables.civs) {
    if (c.id === civ || c.fell !== null) continue;
    const f = factionOfCiv(s, c.id);
    if (done.has(f)) continue;
    done.add(f); addGoodwill(s, f, dAll);
  }
}
const tributeN = (tier) => TRIBUTE.base + TRIBUTE.perTier * Math.max(0, tier | 0);
/**
 * Move the pact with civ to `id` if canPact allows (the ladder moves only by its needs). `over`: facts (pactFacts) and
 * declared / warEnded; `terms`: extra terms for the row (tribute: dir 'in' | 'out', n). Returns { ok, why }.
 */
export function setPact(s, civ, id, { over = {}, terms = {} } = {}) {
  const R = realmRec(s);
  if (!pactsOn(s) || !R || !R.tables.civs[civ]) return { ok: false, why: 'off' };
  const chk = canPact(s, civ, id, over);
  if (!chk.ok) return chk;
  const rows = ensurePacts(s), cur = pactOf(s, civ), from = rowOf(cur);
  const civT = civTitle(R, civ);
  if (id === 'war' && from.terms.oathBreak) {
    oathBreak(s, R, civ, from.terms.oathBreak);
    const d = dipRec(s); d.broken.push([civ, s.tick]); while (d.broken.length > 16) d.broken.shift();
    const t = letter(s, 'oath', { pact: from.name.toLowerCase(), civ: civT }, { civ, pact: 'oathBroken' });
    legendEvent(s, 'oath', [], t) || legendEvent(s, 'renown', [], t);
  }
  const p = rowOf(id), t = {};
  if (id === 'war') t.score = 0;
  if (id === 'truce') t.until = dayOf(s.tick) + (p.terms.years | 0) * DAYS_PER_YEAR;
  if (id === 'tribute') { t.dir = terms.dir === 'out' ? 'out' : 'in'; t.n = terms.n > 0 ? terms.n | 0 : tributeN(t.dir === 'out' ? s.colony.tier : 0); }
  if (id === 'vassal') { t.n = terms.n > 0 ? terms.n | 0 : Math.floor((tributeN(0) * TRIBUTE.vassalPct) / 100); t.loyalty = p.terms.loyalty.start; }
  const k = rows.findIndex((r) => r[0] === civ);
  if (id === DEFAULT_PACT) { if (k >= 0) rows.splice(k, 1); }
  else if (k >= 0) rows[k] = [civ, IX[id], s.tick, t];
  else { rows.push([civ, IX[id], s.tick, t]); rows.sort((a, b) => a[0] - b[0]); }
  if (id === 'war') letter(s, 'war', { civ: Cap(civT) }, { civ, pact: id });
  else if (id === DEFAULT_PACT) letter(s, 'peace', { pact: from.name.toLowerCase(), civ: civT }, { civ, pact: id });
  else letter(s, 'made', { civ: Cap(civT), pact: p.name.toLowerCase() }, { civ, pact: id });
  return { ok: true, why: null };
}
/** Tribute rows [{ civ, dir, n }] (vassals as 'in'). */
export function tributes(s) {
  const out = [];
  for (const r of pactRows(s) || []) {
    const id = PDATA.pact[r[1]].id;
    if (id === 'tribute') out.push({ civ: r[0], dir: r[3].dir, n: r[3].n | 0 });
    else if (id === 'vassal') out.push({ civ: r[0], dir: 'in', n: r[3].n | 0 });
  }
  return out;
}
/** A vassal's loyalty falls by `d` (C6.3: lostWar); at 0 it breaks away. */
export function vassalLoyalty(s, civ, d) {
  const r = pactRow(s, civ);
  if (!r || PDATA.pact[r[1]].id !== 'vassal') return null;
  r[3].loyalty = Math.max(0, Math.min(100, (r[3].loyalty | 0) + d));
  if (r[3].loyalty <= 0) {
    const rows = pactRows(s); rows.splice(rows.indexOf(r), 1);
    const R = realmRec(s); letter(s, 'away', { civ: Cap(civTitle(R, civ)) }, { civ, pact: 'vassalLost' });
  }
  return r[3].loyalty;
}
function payIn(s, n) {
  if (treasuryOf(s)) return treasuryIn(s, 'tribute', n);
  const [hx, hy, hz] = holdCentre(s);
  spawn(s, 'coins', null, 0, n, hx - 1, hy - 1, (s.d || 1) > 1 ? { z: hz } : {});
  return n;
}

// ---- the season ----------------------------------------------------------------------------------------------------
/** One season's turn (7.1): truces lapse, tribute is paid and asked, vassal loyalty. */
export function pactsSeason(s) {
  const R = realmRec(s), rows = pactRows(s);
  if (!R || !rows) return;
  const day = dayOf(s.tick), weak = watchStrength(s) < TRIBUTE.watchMin;
  for (const r of rows.slice()) {
    const id = PDATA.pact[r[1]].id, civ = r[0], c = R.tables.civs[civ];
    if (!c || c.fell !== null) { rows.splice(rows.indexOf(r), 1); continue; }
    if (id === 'truce' && day >= (r[3].until | 0)) setPact(s, civ, DEFAULT_PACT);
    else if (id === 'tribute' && r[3].dir === 'out') makeTribute(s, civ, r[3].n | 0, TRIBUTE);
    else if (id === 'tribute' || id === 'vassal') {
      const n = payIn(s, r[3].n | 0);
      if (n > 0) letter(s, 'paidIn', { civ: Cap(civTitle(R, civ)), n }, { civ, pact: id, n });
      if (id === 'vassal' && weak) vassalLoyalty(s, civ, rowOf('vassal').terms.loyalty.weakWatch);
    }
  }
}
/** Hourly (diplomacy.js diplomacyHour): runs the season turn once per season. A no-op unless pactsOn. */
export function pactsHour(s) {
  if (!pactsOn(s)) return;
  ensurePacts(s);
  const d = dipRec(s), q = seasonNo(s.tick);
  if (d.pseason === q) return;
  d.pseason = q;
  pactsSeason(s);
}

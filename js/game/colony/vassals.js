// Vassals and independence of the hold (EMBERCROWN-CITY.md 7.1 vassal, 7.4; step C6.4). Owner K.
// The vassal pact row, its tribute and its loyalty are pacts.js's (C6.2); a lost war's loyalty cost is war.js's (C6.3).
// This module adds what is left of 7.1 and 7.4:
//   - vassal offers: the civs the hold may take as vassals now (Town scale or a Bulwark; a site of size <= 2 within 8
//     travel days with goodwill >= 30; or a civ beaten in war), and taking one (the levy on call reads vassalLevy);
//   - independence (7.4): a hold with a liege may declare itself free when it is Town scale and its Watch strength
//     (squad members alive) is at least the liege's estimated raid size (liegeRaid, shown on the screen). Where a Moot
//     sits, the Moot must agree (a majority of its seats, whatever the government); with none, the government holder
//     does, except a Liege-held government whose head is a Lord in office (the liege's own man refuses). The result is war with the liege, goal Break the liege. When that war ends and the hold did not pay
//     for its peace (no tribute 'out'), the hold is sovereign: dip.free is set, the liege role is cleared (factions.js
//     liegeCiv reads isSovereign: K request) and the Lord stays or leaves by House politics. No victory screen.
//
// Saved state (lazily created keys on the diplomacy record, s.colony.trade.dip; plain JSON):
//   dip.indep = [civ, day]   an independence war with civ declared on day (cleared when that war ends)
//   dip.free  = [civ, day, lordStayed]   the hold is sovereign since day; civ was its liege; lordStayed 1 | 0
// Determinism: the Moot's vote draws hash32(s.seed, 'indep', day, circle), never s.rng. Live only where pacts are live
// (pacts.js pactsOn): a hold without the pact record and with PACTS closed never runs any of it.

import { dayOf } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { DATA as PDATA } from '../../data/realm/pacts.js';
import { realmRec, sitesNow, liegeCiv } from './factions.js';
import { dipRec, civTitle } from './diplomacy.js';
import { pactsOn, ensurePacts, pactRows, pactRow, pactOf, canPact, setPact, watchStrength } from './pacts.js';
import { declareWar, warWith } from './war.js';
import { levyFull, levyNow } from '../threat/ladder.js';
import { scaleIdx } from '../city/scale.js';
import { circlesOf, activeCircles } from '../city/circles.js';
import { govOf } from '../city/laws.js';
import { mootSits, seatsOf, yesPct } from '../city/moot.js';
import { holderOf, officeRec } from './offices.js';
import { leaveMap } from '../people/draft.js';
import { sendLetter, fillText } from '../threat/letters.js';
import { legendEvent } from './legends.js';

export const VASSALS_V = 1;
/**
 * Independence numbers (7.4; G may move them to js/data/realm/pacts.js). The liege's estimated raid size is
 * ceil(its levy now x raidPct / 100 / perHead) heads, at least minRaid. The Lord stays when a living House circle
 * holds at least housePw power (0-100). In a Moot vote House circles stand against (-1), Watch circles for (+1).
 */
export const INDEP = Object.freeze({ raidPct: 25, perHead: 10, minRaid: 4, housePw: 20, town: 1 });
const TX = Object.freeze({
  title: 'Independence',
  declared: 'The hold declares itself free of {civ}. War follows: our aim is to break the liege.',
  refusedMoot: 'The Moot would not vote for freedom from {civ} ({yes} of {total} seats).',
  free: 'The war with {civ} is over, and the hold answers to no liege.',
  failed: 'The hold bought its peace from {civ}; it serves its liege still.',
  lordStays: 'The {title} stays on as one of the hold\'s own.',
  lordLeaves: 'The {title} leaves the hold for the court of {civ}.',
  vassal: '{civ} now serves the hold as a vassal.',
});
const Cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pactId = (r) => PDATA.pact[r[1]].id;

// ---- reading -----------------------------------------------------------------------------------------------------
/** The sovereign record [formerLiege, day, lordStayed], or null. */
export const freeRec = (s) => { const d = dipRec(s); return d && Array.isArray(d.free) ? d.free : null; };
/** Is the hold sovereign (7.4)? factions.js liegeCiv returns null when it is (K request). */
export const isSovereign = (s) => !!freeRec(s);
/** The open independence war [civ, day], or null. */
export const indepRec = (s) => { const d = dipRec(s); return d && Array.isArray(d.indep) ? d.indep : null; };
/** The hold's vassals: [{ civ, n, loyalty }] by civ id. */
export function vassalsOf(s) {
  const out = [];
  for (const r of pactRows(s) || []) if (pactId(r) === 'vassal') out.push({ civ: r[0], n: r[3].n | 0, loyalty: r[3].loyalty | 0 });
  return out;
}
/** The levy on call of the hold's vassals (7.1 levyOnCall): the sum of their levies now. */
export function vassalLevy(s) {
  const R = realmRec(s);
  if (!R || !s.realm) return 0;
  const sites = sitesNow(s, R);
  let n = 0;
  for (const v of vassalsOf(s)) n += levyNow(s, v.civ, levyFull(R, sites, s.realm.rx, s.realm.ry, v.civ));
  return n;
}
/** The civs the hold may take as vassals now (canPact 'vassal'), by id. `over`: facts (tests). */
export function vassalOffers(s, over = {}) {
  const R = realmRec(s);
  if (!R || !pactsOn(s)) return [];
  const L = liegeCiv(s), out = [];
  for (const c of R.tables.civs) {
    if (!c || c.fell !== null || c.id === L) continue;
    if (canPact(s, c.id, 'vassal', over).ok) out.push(c.id);
  }
  return out;
}
/** Take civ as a vassal (7.1): the needs, or `beaten` (a war the hold won). Returns { ok, why }. */
export function takeVassal(s, civ, { beaten = false, over = {} } = {}) {
  const o = beaten ? { ...over, beaten: true } : over;
  const r = setPact(s, civ, 'vassal', { over: o });
  if (r.ok) {
    const t = fillText(TX.vassal, { civ: Cap(civTitle(realmRec(s), civ)) });
    legendEvent(s, 'renown', [], t);
  }
  return r;
}

// ---- independence (7.4) -------------------------------------------------------------------------------------------
/** The liege's estimated raid size in heads (7.4, shown on the screen), or 0 with no liege. */
export function liegeRaid(s, L = liegeCiv(s)) {
  const R = realmRec(s);
  if (!R || !s.realm || L === null) return 0;
  const full = levyFull(R, sitesNow(s, R), s.realm.rx, s.realm.ry, L), now = levyNow(s, L, full);
  return Math.max(INDEP.minRaid, Math.ceil((now * INDEP.raidPct) / (100 * INDEP.perHead)));
}
/**
 * May the hold declare itself free now? { ok, why, scale, watch, raid }; why: 'off' | 'liege' (none, or sovereign) |
 * 'war' (already at war with it) | 'scale' (below Town) | 'watch' (weaker than the raid) | 'gov' (no Moot, and a
 * Liege-held government whose Lord is in office).
 * `over`: { scale, watch, raid } replace the facts (tests).
 */
export function canDeclareFree(s, over = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(over, k);
  const L = liegeCiv(s);
  const scale = has('scale') ? over.scale | 0 : scaleIdx(s);
  const watch = has('watch') ? over.watch | 0 : watchStrength(s);
  const raid = has('raid') ? over.raid | 0 : liegeRaid(s, L);
  const res = (why) => ({ ok: !why, why: why || null, scale, watch, raid });
  if (!pactsOn(s)) return res('off');
  if (L === null || isSovereign(s) || !realmRec(s) || !realmRec(s).tables.civs[L]) return res('liege');
  if (indepRec(s) || pactOf(s, L) === 'war') return res('war');
  if (scale < INDEP.town) return res('scale');
  if (watch < raid) return res('watch');
  if (!mootSits(s) && govOf(s).head === 'liege' && holderOf(s, 'lord')) return res('gov');
  return res(null);
}
/** A circle's stance on freedom: House against (the liege's blood), Watch for, the rest by their standing. */
const stanceFree = (c) => (c && c.fam === 'house' ? -1 : c && c.fam === 'watch' ? 1 : 0);
/** The Moot's vote on freedom (a majority of its seats), or null when no Moot sits. */
export function mootOnFreedom(s) {
  if (!mootSits(s)) return null;
  const day = dayOf(s.tick), byId = new Map(circlesOf(s).map((c) => [c.id, c]));
  let yes = 0, total = 0;
  for (const [cid, n] of seatsOf(s)) {
    const c = byId.get(cid), y = yesPct(stanceFree(c), c ? c.st | 0 : 0);
    if ((hash32(s.seed, 'indep', day, cid) >>> 0) % 100 < y) yes += n;
    total += n;
  }
  return { pass: total > 0 && 2 * yes > total, yes, total };
}
/**
 * The hold declares itself free of its liege (7.4): canDeclareFree, then the Moot where one sits, then war with the
 * liege, goal Break the liege. Returns { ok, why } (why as canDeclareFree, or 'moot', or declareWar's).
 */
export function declareFree(s, over = {}) {
  const chk = canDeclareFree(s, over);
  if (!chk.ok) return { ok: false, why: chk.why };
  const L = liegeCiv(s), R = realmRec(s), civT = civTitle(R, L);
  const v = mootOnFreedom(s);
  if (v && !v.pass) {
    sendLetter(s, 'minor', { title: TX.title, text: fillText(TX.refusedMoot, { civ: civT, yes: v.yes, total: v.total }), data: { k: 'indep', civ: L, ev: 'moot' } });
    return { ok: false, why: 'moot' };
  }
  const w = declareWar(s, L, 'breakliege', { cause: 'titheRefused', over: { liege: true, scale: Math.max(INDEP.town, chk.scale) } });
  if (!w.ok) return w;
  ensurePacts(s);
  dipRec(s).indep = [L, dayOf(s.tick)];
  const t = fillText(TX.declared, { civ: civT });
  sendLetter(s, 'minor', { title: TX.title, text: t, data: { k: 'indep', civ: L, ev: 'declared' } });
  legendEvent(s, 'renown', [], t);
  return { ok: true, why: null };
}
/** The Lord stays when a living House circle holds INDEP.housePw power or more (House politics). */
export const lordStays = (s) => activeCircles(s).some((c) => c.fam === 'house' && (c.pw | 0) >= INDEP.housePw);
/** The independence war has ended: sovereign unless the hold pays the liege tribute. Returns 'free' | 'failed' | null. */
function settle(s, R) {
  const ir = indepRec(s);
  if (!ir) return null;
  const civ = ir[0];
  if (warWith(s, civ)) return null;
  const d = dipRec(s), row = pactRow(s, civ), civT = civTitle(R, civ);
  d.indep = null;
  if (row && pactId(row) === 'tribute' && row[3].dir === 'out') {
    sendLetter(s, 'minor', { title: TX.title, text: fillText(TX.failed, { civ: civT }), data: { k: 'indep', civ, ev: 'failed' } });
    return 'failed';
  }
  const stay = lordStays(s), lord = holderOf(s, 'lord');
  d.free = [civ, dayOf(s.tick), stay ? 1 : 0];
  let t = fillText(TX.free, { civ: civT });
  if (lord) {
    const title = (officeRec(s).lord && officeRec(s).lord.title) || 'Lord';
    t += ' ' + fillText(stay ? TX.lordStays : TX.lordLeaves, { title, civ: civT });
    if (!stay) leaveMap(s, lord);
  }
  sendLetter(s, 'minor', { title: TX.title, text: t, data: { k: 'indep', civ, ev: 'free' } });
  legendEvent(s, 'renown', [], t);
  return 'free';
}

// ---- the season ----------------------------------------------------------------------------------------------------
/**
 * The season turn (realm/tick.js, at the season tick after war.js warSeason): an independence war that has ended is
 * settled. A no-op unless pacts are live. Returns 'free' | 'failed' | null.
 */
export function vassalsSeason(s, R = realmRec(s)) {
  if (!R || !s.realm || !pactsOn(s) || !dipRec(s)) return null;
  return settle(s, R);
}

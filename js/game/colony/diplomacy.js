// Civ ethics in the hold: refusals, envoy demands and oaths (EMBERCROWN-WORLD.md 4.4, G13; step W4.5). Owner K.
// Data: js/data/realm/ethics.js (REFUSE, OFFENCE, DEMANDS, DEMAND_PACE, OATH, DIPLO_TEXT; owner G).
//
// Live only in a hold whose realm record with history is loaded (factions.js realmRec), and only once PEOPLES2 is on
// (needs.js peoples2) or the hold already carries this record (G31: the saved data, never the flag, runs the sim). A
// realm-less hold, or one whose record is lost (9.2), never reads or writes any of it: the legacy rows run draw for draw.
// No stream is drawn: every roll is hash32 of the world id, the day and ids.
//
// Saved state (plain JSON on K's trade record, created by the first hourly step that needs it):
//   s.colony.trade.dip = { v: 1, nid, next, off: [[civ, steps, tick, refuseRow]], siege: [civ], open: [Demand],
//     last: [[civ, day]], hist: [[row, civ, day, met]] (last 16), oaths: [[civ, tick]], broken: [[civ, tick]] (last 16),
//     offer: { civ, letter } | null, offered: [[civ, day]], away: [Levy],
//     pacts, pseason }   (C6.2, created lazily by pacts.js: the pact ladder and tribute; see there)
//   Demand = { id, row (DEMANDS index), civ, made (tick), until (tick | -1 while a levy letter waits), base, cnt,
//              side ('n' | 'e' | 's' | 'w' | null), letter, colId, trib? ({ n, gw }: a tribute the hold owes, C6.2) }
//   Levy   = { dem, civ, colId, back (tick), plain (the colonist, schema.toPlain) }
//
// Refusals (4.4): a civ refuses the goods of a REFUSE row whose axis it holds at sign x 2. checkTrade lists them
// (refused); selling them anyway (the trade command) is refused as a whole and is an offence: the visit leaves now, the
// civ loses OFFENCE.gw, and the civ's offence count climbs one step: 1 the caravan leaves early, 2 an ambush (a raid
// scheduled with that civ as its cause), 3 a siege cause (goodwill at OFFENCE.siegeGw or lower, and the civ is listed in
// dip.siege for H's hostileCivs). Pressing goods on a sworn civ also breaks the oath.
// Demands (4.4 table): every DEMAND_PACE.everyD days a civ in reach (or the liege) with a fitting row may ask; the
// condition is judged once at the deadline (resolveDemand removes the demand, so its goodwill changes exactly once):
// met +gw[0], failed gw[1]; a failed demand of a sworn civ breaks the oath. A levy asks with a choice letter: Refuse is a
// failure now; Send takes the best fighter who can be spared away for the row's days, who comes home with Melee levels
// or dies (hash roll). Oaths: a civ in reach at OATH.offerAt goodwill offers its oath (civs.js oathText of its row);
// swearing it is a choice letter. breakOath: OATH.breakGw with that civ, OATH.everyGw with every other living civ, an
// Annals event and a letter.

import { TICKS_PER_HOUR, TICKS_PER_DAY, dayOf, hourOf } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { W, H, PLANE, zS as gridZS, TER_MINEABLE } from '../core/grid.js';
import { toPlain, fromPlain } from '../core/schema.js';
import { CIVKINDS } from '../../data/realm/civkinds.js';
import { ETHIC_AXES, REFUSE, OFFENCE, DEMANDS, DEMAND_PACE, OATH, DIPLO_TEXT as TX } from '../../data/realm/ethics.js';
import { LEVELS } from '../../data/levels.js';
import { oathText } from '../realm/civs.js';
import { def } from './defs.js';
import { realmRec, sitesNow, civOfFaction, factionOfCiv, liegeCiv, goodwill, addGoodwill } from './factions.js';
import { atLeast } from './tiers.js';
import { legendEvent } from './legends.js';
import { officeOf } from './offices.js';
import { servingOf, justiceRec } from './justice.js';
import { stockCount, takeStock, colonyCoins } from './trade.js';
import { peoples2 } from '../people/needs.js';
import { isChild } from '../people/family.js';
import { level, SK, MAX_LVL } from '../people/skills.js';
import { spawnColonist } from '../people/colonists.js';
import { forget } from '../people/social.js';
import { addThoughtAll } from '../people/mood.js';
import { endJob } from '../work/reserve.js';
import { END } from '../work/jobs.js';
import { onTileWrite } from '../world/terrain.js';
import { plantCode } from '../world/defs.js';
import { FL } from '../world/pass.js';
import { isBurning } from '../world/fuel.js';
import { sendLetter, onChoice, fillText } from '../threat/letters.js';
import { scheduleIncident } from '../threat/storyteller.js';
import { pactsHour } from './pacts.js';
import { holdCentreBelow } from './centre.js';

const D1 = TICKS_PER_DAY, H1 = TICKS_PER_HOUR;
const HIST_MAX = 16;
const ROW_OF = Object.freeze(Object.fromEntries(DEMANDS.map((r, i) => [r.id, i])));
export { ROW_OF as DEMAND_ROW };

// ---- the record -------------------------------------------------------------------------------------------------
/** The saved record, or null (read only: never creates it). */
export const dipRec = (s) => (s && s.colony && s.colony.trade && s.colony.trade.dip) || null;
/** Is diplomacy live in this hold (a realm record with history, and PEOPLES2 on or the record already made)? */
export function dipOn(s) { return !!realmRec(s) && (!!dipRec(s) || peoples2()); }
export function ensureDip(s) {
  const t = s.colony.trade;
  if (!t.dip) t.dip = { v: 1, nid: 1, next: dayOf(s.tick) + DEMAND_PACE.everyD, off: [], siege: [], open: [], last: [], hist: [], oaths: [], broken: [], offer: null, offered: [], away: [] };
  return t.dip;
}
const rowFind = (rows, civ) => rows.find((r) => r[0] === civ) || null;
const pushSorted = (rows, row) => { rows.push(row); rows.sort((a, b) => a[0] - b[0]); return row; };
const capList = (a) => { while (a.length > HIST_MAX) a.shift(); };

// ---- civs -------------------------------------------------------------------------------------------------------
const kindOf = (c) => (typeof c.kind === 'number' ? (CIVKINDS[c.kind] || {}).id : c.kind);
/** "the Salt Court" (as the record names it, with "the"). */
export function civTitle(R, id) { const c = R && R.tables.civs[id]; return !c ? 'strangers' : c.name.startsWith('the ') ? c.name : `the ${c.name}`; }
const Cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** The civ's oath words (its row's oath id), or a name from the world id when the row has none. */
export function oathName(R, id) {
  const c = R && R.tables.civs[id];
  if (c && Number.isInteger(c.oath)) return oathText(c.oath);
  const h = hash32(R ? R.wid >>> 0 : 0, id, 'oath');
  return oathText(20000 + (h % 10) * 100 + ((h >>> 8) % 10));
}
const facOf = (s, civ) => factionOfCiv(s, civ);
const gwOf = (s, civ) => goodwill(s, facOf(s, civ));
const addGw = (s, civ, d) => addGoodwill(s, facOf(s, civ), d);
/** The living civs the hold deals with: a living site within DEMAND_PACE.reach regions, or the liege. [{ id, d }] by id. */
export function contactCivs(s, R = realmRec(s)) {
  if (!R) return [];
  const best = new Map(), L = liegeCiv(s);
  for (const x of sitesNow(s, R)) {
    const c = x.civ === null ? null : R.tables.civs[x.civ];
    if (!c || c.fell !== null) continue;
    const d = Math.max(Math.abs(x.x - s.realm.rx), Math.abs(x.y - s.realm.ry)), o = best.get(c.id);
    if (o === undefined || d < o) best.set(c.id, d);
  }
  const out = [];
  for (const [id, d] of best) if (d <= DEMAND_PACE.reach || id === L) out.push({ id, d });
  return out.sort((a, b) => a.id - b.id);
}
/** The side of the hold facing the civ's nearest living site ('n' | 'e' | 's' | 'w'), or null (none, or in this region). */
export function sideToward(s, R, civ) {
  let best = null, bd = 0;
  for (const x of sitesNow(s, R)) {
    if (x.civ !== civ) continue;
    const d = Math.max(Math.abs(x.x - s.realm.rx), Math.abs(x.y - s.realm.ry));
    if (best === null || d < bd) { best = x; bd = d; }
  }
  if (!best) return null;
  const dx = best.x - s.realm.rx, dy = best.y - s.realm.ry;
  if (!dx && !dy) return null;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n');
}
const onSide = (side, x, y) => (side === 'e' ? x >= W >> 1 : side === 'w' ? x < W >> 1 : side === 's' ? y >= H >> 1 : y < H >> 1);
const SIDE_WORD = Object.freeze({ n: 'north', e: 'east', s: 'south', w: 'west' });

// ---- refusals ---------------------------------------------------------------------------------------------------
/** The REFUSE row index the faction's civ refuses good g ({ k, m }) under, or -1 (none, or diplomacy is not live). */
export function refusalOf(s, fac, g) {
  if (!g || !dipOn(s)) return -1;
  const R = realmRec(s), id = civOfFaction(s, fac), c = id !== null ? R.tables.civs[id] : null;
  if (!c || !Array.isArray(c.eth)) return -1;
  const d = def('item', g.k);
  for (let r = 0; r < REFUSE.length; r++) {
    const row = REFUSE[r], ax = ETHIC_AXES.indexOf(row.axis);
    if (ax < 0 || c.eth[ax] !== 2 * row.sign) continue;
    if (row.items.includes(g.k)) return r;
    if (g.m !== undefined && g.m !== null && row.mats.includes(g.m) && (!row.cats || (d && row.cats.includes(d.cat)))) return r;
  }
  return -1;
}
/** What a faction's civ refuses: [{ row, id, name }] (for the trade sheet; [] when nothing). */
export function refusedRows(s, fac) {
  if (!dipOn(s)) return [];
  const R = realmRec(s), id = civOfFaction(s, fac), c = id !== null ? R.tables.civs[id] : null;
  if (!c || !Array.isArray(c.eth)) return [];
  return REFUSE.map((row, r) => ({ row: r, id: row.id, name: row.name, ax: ETHIC_AXES.indexOf(row.axis), sign: row.sign }))
    .filter((x) => x.ax >= 0 && c.eth[x.ax] === 2 * x.sign).map(({ row, id: rid, name }) => ({ row, id: rid, name }));
}
/** The offence step a civ has reached (0 none, 1 leave, 2 ambush, 3 siege). */
export const offenceStep = (s, civ) => { const r = dipRec(s), o = r ? rowFind(r.off, civ) : null; return o ? o[1] : 0; };
/** Civs with a siege cause from refused goods (H's hostileCivs reads this: EMBERCROWN-WORLD.md 4.4). */
export const siegeCivs = (s) => { const r = dipRec(s); return r ? r.siege.slice() : []; };

/**
 * Refused goods pressed on a visit's civ (the trade command, after checkTrade listed them). The deal is refused, the
 * visit leaves now, and the civ's offence count climbs a step (OFFENCE.steps). Returns { step, why } or null.
 */
export function offend(s, v, fac, refuseRow) {
  const R = realmRec(s), civ = civOfFaction(s, fac);
  if (!R || civ === null || !R.tables.civs[civ]) return null;
  const rec = ensureDip(s), row = REFUSE[refuseRow] || REFUSE[0];
  const o = rowFind(rec.off, civ) || pushSorted(rec.off, [civ, 0, s.tick, refuseRow]);
  o[1] = Math.min(OFFENCE.steps.length, o[1] + 1); o[2] = s.tick; o[3] = refuseRow;
  const step = o[1], who = civTitle(R, civ), vars = { civ: who, goods: row.name };
  if (v) v.until = s.tick;   // step 1, and every offence: the caravan leaves early
  addGw(s, civ, OFFENCE.gw);
  if (step >= 2 && step < 3) ambush(s, R, civ, vars);
  if (step >= 3) {
    if (!rec.siege.includes(civ)) { rec.siege.push(civ); rec.siege.sort((a, b) => a - b); }
    const g = gwOf(s, civ);
    if (g > OFFENCE.siegeGw) addGw(s, civ, OFFENCE.siegeGw - g);
  }
  sendLetter(s, 'minor', { title: TX.refuseTitle, text: fillText(TX.refuse[step - 1], vars), data: { k: 'refused', civ, step } });
  if (sworn(s, civ)) breakOath(s, civ);
  return { step, why: fillText(TX.refuseWhy, vars) };
}
/** Step 2: a raid with this civ as its cause, OFFENCE.ambushH hours from now (the highest tier's incident in OFFENCE.ambush). */
function ambush(s, R, civ, vars) {
  let inc = null;
  for (const [tier, id] of OFFENCE.ambush) if (atLeast(s, tier)) inc = id;
  if (!inc) return null;
  const at = s.tick + OFFENCE.ambushH * H1, side = sideToward(s, R, civ);
  const init = { cause: ['grievance', 'c' + civ], why: fillText(TX.ambushWhy, { ...vars, civ: Cap(vars.civ) }) };
  if (side) init.side = side;
  return scheduleIncident(s, inc, s.tick, at, init);
}

// ---- oaths ------------------------------------------------------------------------------------------------------
/** Has the hold sworn this civ's oath (and not broken it)? */
export const sworn = (s, civ) => { const r = dipRec(s); return !!r && r.oaths.some((o) => o[0] === civ); };
/** Swear a civ's oath now (the oath letter's Swear). True when sworn. */
export function swearOath(s, civ) {
  const R = realmRec(s);
  if (!R || !R.tables.civs[civ] || sworn(s, civ)) return false;
  const rec = ensureDip(s);
  pushSorted(rec.oaths, [civ, s.tick]);
  addGw(s, civ, OATH.swearGw);
  const text = fillText(TX.sworn, { oath: oathName(R, civ), civ: civTitle(R, civ) });
  annals(s, text);
  sendLetter(s, 'minor', { title: TX.oathTitle, text, data: { k: 'oath', civ } });
  return true;
}
/** Break a sworn oath: OATH.breakGw with that civ, OATH.everyGw with every other living civ, an Annals event. */
export function breakOath(s, civ) {
  const R = realmRec(s), rec = dipRec(s);
  if (!R || !rec) return false;
  const k = rec.oaths.findIndex((o) => o[0] === civ);
  if (k < 0) return false;
  rec.oaths.splice(k, 1);
  rec.broken.push([civ, s.tick]); capList(rec.broken);
  const own = facOf(s, civ), done = new Set([own]);
  addGoodwill(s, own, OATH.breakGw);
  for (const c of R.tables.civs) {
    if (c.id === civ || c.fell !== null) continue;
    const f = facOf(s, c.id);
    if (done.has(f)) continue;
    done.add(f);
    addGoodwill(s, f, OATH.everyGw);
  }
  const text = fillText(TX.broken, { oath: oathName(R, civ), civ: civTitle(R, civ) });
  annals(s, text);
  addThoughtAll(s, 'oath_broken');   // v0.12.3
  sendLetter(s, 'minor', { title: TX.brokenTitle, text, data: { k: 'oathBroken', civ } });
  return true;
}
const annals = (s, text) => legendEvent(s, 'oath', [], text) || legendEvent(s, 'renown', [], text);
function offerOath(s, R, rec, day) {
  if (rec.offer) return null;
  const cs = contactCivs(s, R).filter((c) => !sworn(s, c.id) && gwOf(s, c.id) >= OATH.offerAt && !rec.offered.some((o) => o[0] === c.id && day - o[1] < OATH.reofferD));
  if (!cs.length) return null;
  const civ = cs[hash32(R.wid >>> 0, day, 'oath') % cs.length].id;
  const l = sendLetter(s, 'choice', { title: TX.oathTitle, text: fillText(TX.oathOffer, { civ: Cap(civTitle(R, civ)), oath: oathName(R, civ) }),
    choices: TX.oathChoices.slice(), deflt: 1, hours: OATH.answerH, data: { k: 'oathOffer', civ } });
  rec.offer = { civ, letter: l.id };
  const o = rowFind(rec.offered, civ);
  if (o) o[1] = day; else pushSorted(rec.offered, [civ, day]);
  return l;
}
onChoice('oathOffer', (s, l, choice) => {
  const rec = dipRec(s);
  if (rec && rec.offer && rec.offer.letter === l.id) rec.offer = null;
  if (choice === 0) swearOath(s, l.data.civ);
});

// ---- demands ----------------------------------------------------------------------------------------------------
const merePlanes = () => { const m = LEVELS.find((l) => l.id === 'mere'); return m ? m.rel : []; };
/** Water voxels on the Mere's levels now (0 when the hold has none). */
export function mereWater(s) {
  const fl = s.L && s.L.fluid, zs = s.zS === undefined ? gridZS : s.zS, D = s.d || 1;
  if (!fl) return 0;
  const [a, b] = merePlanes();
  if (a === undefined) return 0;
  let n = 0;
  for (let rel = a; rel <= b; rel++) {
    const z = zs + rel;
    if (z < 0 || z >= D) continue;
    for (let i = z * PLANE, e = i + PLANE; i < e; i++) if (fl[i] & FL.DEPTH) n++;
  }
  return n;
}
const levyOk = (s, c) => c && !c.hp.dead && !c.hp.down && !c.drafted && !isChild(c) && (c.squad === null || c.squad === undefined) && officeOf(s, c.id) === null
  && !servingOf(s, c.id) && justiceRec(s).warden !== c.id;
/** The colonist a levy takes: the best Melee of those who can be spared (lower id on a tie), or null (too few left). */
export function levyPick(s, row = DEMANDS[ROW_OF.liege_levy]) {
  let up = 0, best = null, bl = -1;
  for (const c of s.col) if (c && !c.hp.dead && !c.hp.down) up++;
  if (up - 1 < (row.keep | 0 || 3)) return null;
  for (const c of s.col) { if (!levyOk(s, c)) continue; const lv = level(c, 'melee'); if (lv > bl) { best = c; bl = lv; } }
  return best;
}
const demandAmount = (s, row) => (row.cond === 'coins' ? row.n + (row.perTier | 0) * (s.colony.tier | 0) : row.n | 0);
/** Can this civ ask this row now (the row's own preconditions)? */
function rowFits(s, R, row, c, L) {
  if (row.kind !== null && kindOf(c) !== row.kind) return false;
  if (row.liege && c.id !== L) return false;
  if (row.cond === 'depth' && !sideToward(s, R, c.id)) return false;
  if (row.cond === 'mere' && mereWater(s) <= 0) return false;
  if (row.cond === 'levy' && !levyPick(s, row)) return false;
  return true;
}
/** Make a demand now (also for tests). Returns the demand. */
export function makeDemand(s, rowIdx, civ) {
  const R = realmRec(s), row = DEMANDS[rowIdx];
  if (!R || !row || !R.tables.civs[civ]) return null;
  const rec = ensureDip(s), day = dayOf(s.tick);
  const d = { id: rec.nid++, row: rowIdx, civ, made: s.tick, until: row.cond === 'levy' ? -1 : s.tick + row.days * D1, base: 0, cnt: 0, side: null, letter: -1, colId: null };
  if (row.cond === 'depth') d.side = sideToward(s, R, civ);
  if (row.cond === 'mere') d.base = mereWater(s);
  rec.open.push(d);
  const l = rowFind(rec.last, civ);
  if (l) l[1] = day; else pushSorted(rec.last, [civ, day]);
  const what = fillText(row.text, { level: row.level, side: SIDE_WORD[d.side] || '', n: demandAmount(s, row) });
  const text = fillText(TX.demand, { civ: Cap(civTitle(R, civ)), what, days: row.days });
  const title = fillText(TX.demandTitle, { civ: civTitle(R, civ) });
  const l2 = row.cond === 'levy'
    ? sendLetter(s, 'choice', { title, text, choices: TX.levyChoices.slice(), deflt: 1, hours: row.answerH | 0 || 48, data: { k: 'levy', dem: d.id } })
    : sendLetter(s, 'minor', { title, text, data: { k: 'demand', dem: d.id, civ } });
  d.letter = l2.id;
  return d;
}
/**
 * A tribute the hold owes (C6.2, pacts.js each season): a recurring demand row of n coins, judged at its deadline like any
 * demand (d.trib = { n, gw: [met, failed] }; row is the coin row so readers of DEMANDS see a coin demand). Returns it.
 */
export function makeTribute(s, civ, n, T) {
  const R = realmRec(s);
  if (!R || !R.tables.civs[civ] || !(n > 0)) return null;
  const rec = ensureDip(s);
  const d = { id: rec.nid++, row: ROW_OF.crown_tithe, civ, made: s.tick, until: s.tick + T.days * D1, base: 0, cnt: 0, side: null, letter: -1, colId: null, trib: { n, gw: [T.gw[0], T.gw[1]] } };
  rec.open.push(d);
  const what = fillText(TX.tribute || 'Pay the season\'s tribute of {n} coins.', { n });
  const l = sendLetter(s, 'minor', { title: fillText(TX.demandTitle, { civ: civTitle(R, civ) }), text: fillText(TX.demand, { civ: Cap(civTitle(R, civ)), what, days: T.days }), data: { k: 'demand', dem: d.id, civ } });
  d.letter = l.id;
  return d;
}
/** Judge a demand's condition now (no change): true met, false failed. */
export function demandMet(s, d) {
  if (d.trib) return colonyCoins(s) >= d.trib.n;
  const row = DEMANDS[d.row];
  switch (row.cond) {
    case 'depth': return d.cnt === 0;
    case 'mere': return mereWater(s) * 100 >= d.base * row.keepPct;
    case 'forge': return s.bld.some((b) => b && b.st === 'done' && row.blds.includes(b.def) && isBurning(s, b));
    case 'goods': return stockCount(s, { k: row.k }) >= row.n;
    case 'fell': return d.cnt <= row.n;
    case 'coins': return colonyCoins(s) >= demandAmount(s, row);
    case 'levy': return d.colId !== null;
    default: return true;
  }
}
/** Resolve a demand once: its goodwill change, the goods taken, the letter; a sworn civ's failed demand breaks the oath. */
export function resolveDemand(s, d, met = demandMet(s, d)) {
  const rec = dipRec(s), k = rec ? rec.open.indexOf(d) : -1;
  if (k < 0) return null;   // already resolved: exactly once
  rec.open.splice(k, 1);
  const R = realmRec(s), row = DEMANDS[d.row];
  if (met && row.cond === 'goods' && !d.trib) takeStock(s, { k: row.k }, row.n);
  if (met && row.cond === 'coins') takeStock(s, { k: 'coins' }, d.trib ? d.trib.n : demandAmount(s, row));
  addGw(s, d.civ, d.trib ? d.trib.gw[met ? 0 : 1] : met ? row.gw[0] : row.gw[1]);
  rec.hist.push([d.row, d.civ, dayOf(s.tick), met ? 1 : 0]); capList(rec.hist);
  const who = R ? civTitle(R, d.civ) : 'strangers';
  if (row.cond !== 'levy' || !met) sendLetter(s, 'minor', { title: met ? TX.metTitle : TX.failedTitle, text: fillText(met ? TX.met : TX.failed, { civ: Cap(who) }), data: { k: 'demandDone', dem: d.id, met } });
  if (!met && sworn(s, d.civ)) breakOath(s, d.civ);
  return met;
}
/** The levy letter's answer: Send (0) takes levyPick away for the row's days; Refuse (or no one to spare) fails it now. */
export function answerLevy(s, demId, send) {
  const rec = dipRec(s), d = rec ? rec.open.find((x) => x.id === demId) : null;
  if (!d || d.colId !== null) return false;
  const R = realmRec(s), row = DEMANDS[d.row], col = send ? levyPick(s, row) : null;
  if (!col) {
    if (send && R) sendLetter(s, 'minor', { title: fillText(TX.demandTitle, { civ: civTitle(R, d.civ) }), text: fillText(TX.levyNone, { civ: civTitle(R, d.civ) }) });
    resolveDemand(s, d, false);
    return false;
  }
  if (col.job) endJob(s, col, END.INTERRUPT);
  for (const b of s.bld) if (b && b.owner === col.id) b.owner = null;
  col.bed = null;
  forget(s, col.id);
  d.colId = col.id;
  d.until = s.tick + row.days * D1;
  rec.away.push({ dem: d.id, civ: d.civ, colId: col.id, back: d.until, plain: toPlain('col', col) });
  s.col.splice(s.col.indexOf(col), 1);
  sendLetter(s, 'minor', { title: fillText(TX.demandTitle, { civ: civTitle(R, d.civ) }), text: fillText(TX.levyGone, { name: col.name, civ: civTitle(R, d.civ) }) });
  return true;
}
onChoice('levy', (s, l, choice) => { answerLevy(s, l.data.dem, choice === 0); });
/** A levy's season is over: they come home at the hold centre with more Melee, or died far away (hash roll). */
function levyHome(s, R, a) {
  const row = DEMANDS[ROW_OF.liege_levy], rec = dipRec(s);
  rec.away.splice(rec.away.indexOf(a), 1);
  const name = (a.plain && a.plain.name) || 'Someone', who = civTitle(R, a.civ);
  if (hash32(R.wid >>> 0, a.colId, a.back, 'levy') % 100 < row.diePct) {
    const text = fillText(TX.levyDied, { name, civ: who });
    legendEvent(s, 'death', ['c' + (a.colId >>> 0).toString(36)], text);
    sendLetter(s, 'minor', { title: fillText(TX.demandTitle, { civ: who }), text });
    return null;
  }
  const c = fromPlain('col', a.plain), i = SK.melee;
  if (i !== undefined && c.sk && c.sk[i]) c.sk[i][0] = Math.min(MAX_LVL, (c.sk[i][0] | 0) + (row.melee | 0));
  const [hx, hy, hz] = holdCentreBelow(s);
  spawnColonist(s, c, hx, hy, (s.d || 1) > 1 ? hz : null);
  sendLetter(s, 'minor', { title: fillText(TX.demandTitle, { civ: who }), text: fillText(TX.levyBack, { name: c.name, civ: who }), data: { colId: c.id } });
  return c;
}
function newDemand(s, R, rec, day) {
  if (!atLeast(s, DEMAND_PACE.tier) || rec.open.length >= DEMAND_PACE.maxOpen) return null;
  const L = liegeCiv(s), cand = [];
  for (const { id } of contactCivs(s, R)) {
    if (rec.open.some((d) => d.civ === id)) continue;
    const l = rowFind(rec.last, id);
    if (l && day - l[1] < DEMAND_PACE.civGapD) continue;
    const c = R.tables.civs[id];
    for (let r = 0; r < DEMANDS.length; r++) if (rowFits(s, R, DEMANDS[r], c, L)) cand.push([r, id]);
  }
  if (!cand.length) return null;
  const [r, id] = cand[hash32(R.wid >>> 0, day, 'demand') % cand.length];
  return makeDemand(s, r, id);
}

// ---- the tile hooks: digging below a warren's line, felling old trees ---------------------------------------------
let hooked = false, codes = null;
const treeCodes = () => codes || (codes = Object.fromEntries(DEMANDS.filter((r) => r.plants).map((r) => [r.id, r.plants.map(plantCode).filter((c) => c > 0)])));
function tileHook(s, i, layer, before, after) {
  const rec = s.colony && s.colony.trade && s.colony.trade.dip;
  if (!rec || !rec.open.length || before === after) return;
  if (layer === 'terrain') {
    if (TER_MINEABLE[before] !== 1 || TER_MINEABLE[after] === 1) return;
    const z = (i / PLANE) | 0, p = i - z * PLANE, x = p % W, y = (p / W) | 0, rel = z - (s.zS === undefined ? gridZS : s.zS);
    for (const d of rec.open) { const row = DEMANDS[d.row]; if (row.cond === 'depth' && d.side && rel < row.level && onSide(d.side, x, y)) d.cnt++; }
  } else if (layer === 'plant') {
    const t = treeCodes();
    for (const d of rec.open) { const row = DEMANDS[d.row]; if (row.cond === 'fell' && (t[row.id] || []).includes(before)) d.cnt++; }
  }
}
/** Install the tile hook (idempotent; the colony's install). */
export function installDiplomacy() { if (!hooked) { hooked = true; onTileWrite(tileHook); } }

// ---- the hourly step (trade.js tradeSystem) ----------------------------------------------------------------------
/** Hourly: deadlines, levies home, and at their hours the day's demand and oath offer. A no-op unless dipOn. */
export function diplomacyHour(s) {
  if (!dipOn(s)) return;
  const R = realmRec(s), rec = ensureDip(s), day = dayOf(s.tick), hr = hourOf(s.tick);
  for (const d of rec.open.slice()) if (d.until >= 0 && s.tick >= d.until) resolveDemand(s, d);
  for (const a of rec.away.slice()) if (s.tick >= a.back) levyHome(s, R, a);
  if (rec.offer && !(s.st && (s.st.letters || []).some((l) => l.id === rec.offer.letter))) rec.offer = null;   // answered or dropped
  if (hr === DEMAND_PACE.hour && day >= rec.next) { rec.next = day + DEMAND_PACE.everyD; newDemand(s, R, rec, day); }
  if (hr === OATH.hour) offerOath(s, R, rec, day);
  pactsHour(s);   // C6.2: a no-op unless the pacts record exists or PACTS is open
}

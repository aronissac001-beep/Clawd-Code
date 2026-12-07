// Expeditions (EMBERCROWN-CITY.md 7.6, H25; Stage C6.5). Owner K. Data: js/data/realm/pacts.js DATA.expedition (G).
//
// From World > a site > Send a squad: 3-8 soldiers and supplies from stock leave on a mission to a site (or a great beast)
// in reach: Raid (loot, war score), Rescue (kin held there), Escort (a caravan; goodwill), Hunt (a beast; the Annals) or
// Demand tribute (a weaker neighbour). Each member walks off the map by the edge facing the target (people/draft.js
// exitOrder, F's exit verb) and is taken off the map there (leaveMap): while away the squad is absent from the hold, for
// raids at home as for everything else. The squad is gone `travel days x away` (the row's `away`, 2) from the moment its
// last member left; then hash32 decides the outcome band from squad strength x gear x skill (and supplies) against the
// target's defence, the dead are mourned, the fallen of a rout may be taken captive (a later Rescue brings them home),
// loot, goodwill and Annals entries follow, the survivors come back by the same edge, and a letter tells it.
// The hold never travels; only its people do. No stream is drawn: every roll is hash32 of the world id and ids.
//
// Saved state (plain JSON, created by the first expedition sent; an untouched hold never carries it, so legacy hashes hold):
//   s.colony.exped = { v: 1, nid, out: [Exp], held: [[civ, Gone]], hist: [[id, kind, civ, band, day]] (last 16) }
//   Exp  = { id, kind (DATA.expedition index), site (-1), beast (-1), civ (null), side, days (travel days), made (tick),
//            ids: [colId] still to leave, gone: [Gone], str (strength of those gone), sup (supplies 0..100),
//            stage: 'leaving' | 'away', back (tick, -1 while leaving), eng?: [bldId] (C9.4: siege engines taken along) }
//   Gone = { plain, rel, own } (people/draft.js leaveMap)
// Hooks for C6.3 (war score) and C6.2 (tribute): onExpeditionDone(fn) gets (s, result) on every return.

import { TICKS_PER_DAY, dayOf } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { colById } from '../core/state.js';
import { registerApplier, hasApplier } from '../core/commands.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { DATA, WAR_SCORE } from '../../data/realm/pacts.js';
import { travelDays } from '../realm/query.js';
import { realmRec, sitesNow, factionOfCiv, goodwill, addGoodwill, liegeCiv } from './factions.js';
import { caravanSources } from './caravans.js';
import { stockCount, takeStock, treasuryIn } from './trade.js';
import { legendEvent } from './legends.js';
import { hostileCivs } from '../threat/causes.js';
import { sendLetter } from '../threat/letters.js';
import { draftVeto, setDrafted, exitOrder, isExiting, atExit, leaveMap, returnToMap, squadMembers } from '../people/draft.js';
import { canSoldier } from '../people/family.js';
import { level, SK, MAX_LVL } from '../people/skills.js';
import { spawn as spawnItem } from '../work/items.js';
import { pickEngines } from '../defence/engines.js';

const D1 = TICKS_PER_DAY;
const ROWS = DATA.expedition;
export const EXP_INDEX = Object.freeze(Object.fromEntries(ROWS.map((r, i) => [r.id, i])));
/**
 * Tuning (K). reach: the most travel days a target may be; leaveMax: ticks a squad has to walk off before stragglers stay
 * home; every: ticks between steps; bands and cut: outcome bands by effective ratio (strength x 100 / defence, plus a roll
 * of -50..+49); diePct: chance each member dies, by band; takenPct: of the fallen of a rout or loss, the share taken
 * captive; supplies: rations each member carries per travel day; hungry: the most strength lost without supplies (%).
 */
export const EXPED = Object.freeze({
  reach: 12, leaveMax: D1, every: 10, histMax: 16,
  bands: Object.freeze(['rout', 'loss', 'win', 'triumph']), cut: Object.freeze([60, 100, 160]),
  diePct: Object.freeze([40, 20, 8, 0]), takenPct: 50,
  supplies: Object.freeze(['ration', 'smokedmeat', 'smokedfish', 'saltmeat', 'saltfish', 'cheese', 'pickles', 'bread', 'honeycake', 'meal']),
  perDay: 1, hungry: 30,
  defBase: 30, defPerSize: 25, defBeast: 80, defBeastKill: 10, defEscort: 45, hostileGw: -15, lootPer: 1,
});
const TX = Object.freeze({
  title: 'The squad returns',
  rout: 'The squad sent to {place} was broken. {lost}',
  loss: 'The squad sent to {place} came back beaten. {lost}',
  win: 'The squad sent to {place} came back with what it went for. {lost}',
  triumph: 'The squad sent to {place} came back in triumph. {lost}',
  none: 'All came home.',
  lostN: '{n} did not come home.',
  stayed: 'The squad never got clear of the hold: no one left.',
  hunt: 'A squad of the hold hunted {beast} near {place}.',
  died: '{name} fell on an expedition to {place}.',
});
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => (v[k] === undefined ? '' : String(v[k])));

// ---- the record ----------------------------------------------------------------------------------------------------
/** The saved record, or null (read only). */
export const expRec = (s) => (s && s.colony && s.colony.exped) || null;
function ensureExp(s) {
  if (!s.colony.exped) s.colony.exped = { v: 1, nid: 1, out: [], held: [], hist: [] };
  return s.colony.exped;
}
/** The expeditions out now (leaving or away). */
export const expeditionsOut = (s) => (expRec(s) ? expRec(s).out : []);
/** Colonist ids away on an expedition (off the map). */
export function awayIds(s) { const out = []; for (const e of expeditionsOut(s)) for (const g of e.gone) out.push(g.plain.id); return out.sort((a, b) => a - b); }
/** The hold's kin held by a civ (captives of a lost expedition), as Gone records. */
export const heldKin = (s, civ) => (expRec(s) ? expRec(s).held.filter((h) => h[0] === civ).map((h) => h[1]) : []);

const listeners = [];
/** C6.2 / C6.3 hook: fn(s, result) on every return; result { id, kind, civ, site, beast, band, won, score, dead, back, loot }. */
export function onExpeditionDone(fn) { if (!listeners.includes(fn)) listeners.push(fn); }

// ---- strength ------------------------------------------------------------------------------------------------------
/** One member's strength: (10 + 2 x best of Melee and Archery) x gear (weapon +30 %, each armour piece +10 %). */
export function memberStrength(col) {
  const sk = Math.max(SK.melee !== undefined ? level(col, 'melee') | 0 : 0, SK.archery !== undefined ? level(col, 'archery') | 0 : 0);
  const sl = (col.gear && col.gear.slots) || {};
  let gear = 100;
  for (const k of Object.keys(sl)) if (sl[k]) gear += k === 'weapon' ? 30 : (k === 'head' || k === 'body' || k === 'outer' || k === 'feet' || k === 'hands') ? 10 : 0;
  return Math.floor(((10 + 2 * sk) * gear) / 100);
}
/** The target's defence: a site by its size, a beast by its kills; an escort guards a road (a flat defence). */
export function targetDefence(R, kind, site, beast) {
  const K = EXPED;
  if (ROWS[kind].id === 'hunt' && beast) return K.defBeast + K.defBeastKill * (beast.kills | 0);
  if (ROWS[kind].id === 'escort') return K.defEscort;
  return K.defBase + K.defPerSize * ((site && site.size) | 0);
}
/** The outcome band index (0 rout .. 3 triumph): monotone in strength for any one roll (0..99). */
export function outcomeBand(str, def, roll) {
  const eff = Math.floor((str * 100) / Math.max(1, def)) + (roll % 100) - 50;
  let b = 0;
  for (const c of EXPED.cut) if (eff >= c) b++;
  return b;
}

// ---- planning --------------------------------------------------------------------------------------------------------
const sideTo = (s, x, y) => {
  const dx = x - s.realm.rx, dy = y - s.realm.ry;
  if (!dx && !dy) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'e' : 'w';
  return dy > 0 ? 's' : 'n';
};
const wid = (s) => (s.realm && s.realm.wid) >>> 0;
function isHostile(s, R, civ) {
  if (civ === null) return false;
  if (hostileCivs(s, R).some((h) => h.id === civ)) return true;
  return goodwill(s, factionOfCiv(s, civ)) <= EXPED.hostileGw;
}
/**
 * Check a send: c = { kind ('raid' | 'rescue' | 'escort' | 'hunt' | 'demand' or its index), site?, beast?, ids?: [colId],
 * squad?: n }. Returns { why } (a reason) or { why: null, plan } with plan { kind, site, beast, civ, side, days, ids, def, x, y }.
 */
export function planExpedition(s, c) {
  const R = realmRec(s);
  if (!R || !s.realm) return { why: 'the hold knows no world beyond its edges' };
  const kind = typeof c.kind === 'number' ? c.kind : EXP_INDEX[c.kind];
  const row = ROWS[kind];
  if (!row) return { why: 'no such mission' };
  let site = null, beast = null, x, y;
  if (Number.isInteger(c.beast)) {
    beast = (R.tables.beasts || [])[c.beast] || null;
    if (!beast || !beast.alive) return { why: 'that beast is not to be found' };
    x = beast.x; y = beast.y;
  } else {
    site = Number.isInteger(c.site) ? sitesNow(s, R)[c.site] || null : null;
    if (!site) return { why: 'no such place' };
    x = site.x; y = site.y;
  }
  const civ = site ? site.civ : null;
  const side = sideTo(s, x, y);
  if (!side) return { why: 'that is the hold\'s own land' };
  const days = travelDays(R, s.realm.rx, s.realm.ry, x, y, EXPED.reach + 1);
  if (!(days <= EXPED.reach)) return { why: 'too far to reach' };
  // the target this mission may name (the row's needs)
  const n = row.needs;
  if (n.hostile && !isHostile(s, R, civ)) return { why: 'they are not hostile' };
  if (n.kinHeld && (civ === null || !heldKin(s, civ).length)) return { why: 'none of ours is held there' };
  if (n.tradeRoute && (civ === null || !(caravanSources(s, R).some((v) => v.civ === civ) || goodwill(s, factionOfCiv(s, civ)) >= 25))) return { why: 'no caravan road runs there' };
  if (n.beast && !beast) {
    const near = (R.tables.beasts || []).find((b) => b && b.alive && Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= 2);
    if (!near) return { why: 'no great beast roams near there' };
    beast = near;
  }
  if (n.weaker && (civ === null || civ === liegeCiv(s) || (site.size | 0) > 2)) return { why: 'they are not weaker than the hold' };
  // the squad
  let ids = Array.isArray(c.ids) ? c.ids.slice() : Number.isInteger(c.squad) ? squadMembers(s, c.squad) : [];
  ids = [...new Set(ids)].sort((a, b) => a - b);
  const away = new Set(awayIds(s)), busy = new Set(expeditionsOut(s).flatMap((e) => e.ids));
  for (const id of ids) {
    const col = colById(s, id);
    if (!col || away.has(id)) return { why: 'someone in the squad is not here' };
    if (busy.has(id)) return { why: `${col.name} is already leaving` };
    if (!canSoldier(col)) return { why: `${col.name} is too young to fight` };
    const v = draftVeto(s, col);
    if (v) return { why: `${col.name}: ${v}` };
  }
  const [lo, hi] = row.terms.squad;
  if (ids.length < lo || ids.length > hi) return { why: `this mission needs ${lo} to ${hi} soldiers` };
  const def = targetDefence(R, kind, site, beast);
  if (n.weaker) { const str = squadStrength(s, ids); if (str <= def) return { why: 'they are not weaker than the squad' }; }
  return { why: null, plan: { kind, site: site ? site.id : -1, beast: beast ? beast.id : -1, civ, side, days, ids, def, x, y } };
}

// ---- sending -----------------------------------------------------------------------------------------------------------
/** Send a squad (the `expedition` command). Returns { ok, reason?, id? }. Supplies come out of stock now. */
export function sendExpedition(s, c) {
  const p = planExpedition(s, c);
  if (p.why) return { ok: false, reason: p.why };
  const { plan } = p, rec = ensureExp(s);
  installExpeditions();
  const need = plan.ids.length * Math.max(1, Math.ceil(plan.days)) * EXPED.perDay;
  let got = 0;
  for (const k of EXPED.supplies) { if (got >= need) break; const have = stockCount(s, { k }); if (have > 0) got += takeStock(s, { k }, Math.min(have, need - got)); }
  const e = { id: rec.nid++, kind: plan.kind, site: plan.site, beast: plan.beast, civ: plan.civ, side: plan.side, days: plan.days, made: s.tick,
    ids: plan.ids.slice(), gone: [], str: 0, sup: Math.floor((got * 100) / need), stage: 'leaving', back: -1 };
  rec.out.push(e);
  for (const id of e.ids) { const col = colById(s, id); if (col) exitOrder(s, col, e.side); }
  return { ok: true, id: e.id };
}

// ---- the step ------------------------------------------------------------------------------------------------------------
/** Every EXPED.every ticks: members walk off and leave, a squad all gone goes away, a squad due back resolves. */
export function expeditionSystem(s) {
  const rec = s.colony && s.colony.exped;
  if (!rec || !rec.out.length || s.tick % EXPED.every !== 0) return;
  for (const e of rec.out.slice()) {
    if (e.stage === 'leaving') stepLeaving(s, rec, e);
    else if (s.tick >= e.back) resolve(s, rec, e);
  }
}
function stepLeaving(s, rec, e) {
  const late = s.tick - e.made >= EXPED.leaveMax;
  for (const id of e.ids.slice()) {
    const col = colById(s, id);
    if (!col || col.hp.dead) { e.ids.splice(e.ids.indexOf(id), 1); continue; }
    if (atExit(col, e.side) && !col.hp.down) {
      e.str += memberStrength(col);
      e.gone.push(leaveMap(s, col));
      e.ids.splice(e.ids.indexOf(id), 1);
      continue;
    }
    if (late) { if (col.drafted) setDrafted(s, col, false); e.ids.splice(e.ids.indexOf(id), 1); continue; }   // stays home
    if (!isExiting(col) && !col.hp.down && !col.breakState) exitOrder(s, col, e.side);
  }
  if (e.ids.length) return;
  if (!e.gone.length) {   // no one got clear: the expedition never left
    rec.out.splice(rec.out.indexOf(e), 1);
    sendLetter(s, 'minor', { title: TX.title, text: TX.stayed, data: { k: 'expedition', id: e.id } });
    return;
  }
  e.stage = 'away';
  e.back = s.tick + Math.max(D1, Math.round(e.days * ROWS[e.kind].terms.away * D1));
  takeEngines(s, rec, e);
}
/**
 * C9.4 (EMBERCROWN-CITY.md 8.2 Siege engines): the squad takes the hold's done siege engines its numbers can crew (and
 * a few shots of each from stock; an engine with none stays home). Each adds its SIEGE row's `expo` to the squad's
 * strength. `e.eng` is set only when an engine goes (a hold without engines never carries it).
 */
function takeEngines(s, rec, e) {
  const taken = [];
  for (const o of rec.out) if (o !== e && o.eng) taken.push(...o.eng);
  const got = pickEngines(s, e.gone.length, taken, (k) => stockCount(s, { k }));
  if (!got.length) return;
  e.eng = [];
  for (const g of got) {
    if (takeStock(s, { k: g.ammo }, g.shots) < 1) continue;
    e.eng.push(g.id);
    e.str += g.expo;
  }
  if (!e.eng.length) delete e.eng;
}
/** A squad's strength as it would leave now: its members plus the siege engines they could take (C9.4; for the UI). */
export function squadStrength(s, ids) {
  let str = 0;
  for (const id of ids) { const c = colById(s, id); if (c) str += memberStrength(c); }
  const taken = [];
  for (const o of expeditionsOut(s)) if (o.eng) taken.push(...o.eng);
  for (const g of pickEngines(s, ids.length, taken, (k) => stockCount(s, { k }))) str += g.expo;
  return str;
}
function placeName(s, R, e) {
  if (e.site >= 0 && R && R.tables.sites[e.site]) return R.tables.sites[e.site].name || 'a far place';
  if (e.beast >= 0 && R && R.tables.beasts[e.beast]) return R.tables.beasts[e.beast].name || 'the wilds';
  return 'a far place';
}
function hearthTile(s) { const h = s.colony.hearth, hb = h && h.id !== null ? s.bld.find((b) => b && b.id === h.id) : null; return hb ? [hb.x + 1, hb.y + 3, hb.z | 0] : [s.w >> 1, s.h >> 1, 0]; }

/** The squad is back: band, losses, gains, a letter. Returns the result. */
function resolve(s, rec, e) {
  const R = realmRec(s), row = ROWS[e.kind], W0 = wid(s);
  rec.out.splice(rec.out.indexOf(e), 1);
  const site = R && e.site >= 0 ? sitesNow(s, R)[e.site] : null, beast = R && e.beast >= 0 ? R.tables.beasts[e.beast] : null;
  const def = targetDefence(R, e.kind, site, beast);
  const str = Math.floor((e.str * (100 - Math.floor((EXPED.hungry * (100 - Math.min(100, e.sup))) / 100))) / 100);
  const band = outcomeBand(str, def, hash32(W0, e.id, e.made, 'exp'));
  const won = band >= 2, place = placeName(s, R, e);
  const dead = [], back = [];
  for (const g of e.gone) {
    const id = g.plain.id;
    if (hash32(W0, e.id, id, 'die') % 100 < EXPED.diePct[band]) {
      if (band <= 1 && e.civ !== null && hash32(W0, e.id, id, 'taken') % 100 < EXPED.takenPct) { rec.held.push([e.civ, g]); dead.push(id); continue; }
      dead.push(id);
      legendEvent(s, 'death', ['c' + (id >>> 0).toString(36)], fill(TX.died, { name: g.plain.name || 'Someone', place }));
      continue;
    }
    const c = returnToMap(s, g, e.side);
    if (won) { const i = SK.melee; if (i !== undefined && c.sk && c.sk[i]) c.sk[i][0] = Math.min(MAX_LVL, (c.sk[i][0] | 0) + 1); }
    back.push(c.id);
  }
  // gains
  let loot = 0;
  const fac = e.civ !== null ? factionOfCiv(s, e.civ) : null;
  if (row.id === 'raid') {
    if (won) {
      loot = def * EXPED.lootPer * (band === 3 ? 2 : 1);
      if (!treasuryIn(s, 'loot', loot)) { const [x, y, z] = hearthTile(s); spawnItem(s, 'coins', null, 0, loot, x, y, { z }); }
    }
    if (fac !== null) addGoodwill(s, fac, -10);
  } else if (row.id === 'rescue' && won) {
    for (const h of rec.held.filter((x) => x[0] === e.civ && !dead.includes(x[1].plain.id))) { rec.held.splice(rec.held.indexOf(h), 1); back.push(returnToMap(s, h[1], e.side).id); }
  } else if (row.id === 'escort' && fac !== null) addGoodwill(s, fac, won ? (band === 3 ? 10 : 5) : -3);
  else if (row.id === 'hunt' && beast) legendEvent(s, 'beast', [], fill(TX.hunt, { beast: beast.name || 'a great beast', place }));
  else if (row.id === 'demand' && fac !== null) addGoodwill(s, fac, -5);
  const sc = row.terms.score;
  const score = won ? (band === 3 ? sc[1] : sc[0]) : band === 0 ? WAR_SCORE.squadLost : 0;
  rec.hist.push([e.id, e.kind, e.civ, band, dayOf(s.tick)]);
  while (rec.hist.length > EXPED.histMax) rec.hist.shift();
  const lost = dead.length ? fill(TX.lostN, { n: dead.length }) : TX.none;
  sendLetter(s, 'minor', { title: TX.title, text: fill(TX[EXPED.bands[band]], { place, lost }), data: { k: 'expedition', id: e.id, band, colIds: back } });
  const result = { id: e.id, kind: row.id, civ: e.civ, site: e.site, beast: e.beast, band: EXPED.bands[band], won, score, dead, back, loot };
  for (const fn of listeners) fn(s, result);
  return result;
}

// ---- install ----------------------------------------------------------------------------------------------------------
/** Register the step (slot 'social', after the military) and the `expedition` applier. Idempotent (also after a bus reset). */
export function installExpeditions() {
  if (!tickSystems().some((x) => x.slot === 'social' && x.name === 'expeditions')) registerSystem('social', 'expeditions', expeditionSystem, 26);
  if (!hasApplier('expedition')) try { registerApplier('expedition', (s, c) => sendExpedition(s, c)); } catch { /* A has not added the command yet */ }
}

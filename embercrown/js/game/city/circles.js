// Circles: the hold's inner factions (EMBERCROWN-CITY.md 5.1, 5.2, 5.4; H15; step C3.2). Owner M. Data (G):
// js/data/city/circles.js (FAMILIES, RULES, the circle and rivalry rows). Petitions (5.3), laws (5.7), the Moot (5.5)
// and unrest (5.6) are C3.3-C3.6 and read this module.
//
// Saved state: s.colony.polity (plain JSON on the colony record, so colonyToPlain / colonyFromPlain save it). It is
// created only by ensurePolity (the POLITY switch's migration at C3.8, tests and the debug URL): a hold without it
// runs nothing here, so the legacy hashes hold until C3.8 re-baselines.
//   { v: 1, found: anc,                      the founding people (the largest share when the record was made)
//     day: -1,                               last game day stepped
//     circles: [{ id, row, fam, sub, since, low, st, pw, n }]   sorted by id. id: the row id ('forgebond',
//               'temple_hearth', 'shieldhall', 'commons'), 'house:<surname>' or 'kin:<anc>'; sub: the surname, people
//               or creed; since: day formed; low: day it fell below its forming size (-1 while it holds; a dormant
//               circle has no power and dissolves after RULES.dissolveDays); st: standing -100..100; pw: power 0-100
//               (sums to 100 over the circles that are not dormant); n: members.
//     ties: [[colId, cid, str, cid, str, ...]]   sorted by colId; at most RULES.maxTies ties, strongest first, only
//               to circles in the list
//     halls: { role: tierIdx }, makers: [colId]  refreshed at each season's turn (rooms and artifacts are costly)
//     seats: { cid: n } }                    Moot seats (C3.5 writes them; they add to power)
//
// C4.4 (8.2 guildcharters): with Guild charters known, the best guildhall room (role GUILDHALL) adds twice its tier to the
// power of every guild (computePower); the room needs the guildtable, so a hold without one records and runs as before.
//
// Determinism: no random draws. Ties are recomputed once a day in colonist id order; every choice is ordered by
// strength, then family order, then circle id. The daily step runs at hour 2 (a stagger slot no other daily system
// uses); the season's turn (drift, halls, makers) runs in the same step on the first day of a season.

import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, dayOf } from '../core/time.js';
import { def, all } from '../core/content.js';
import { SKILL_IDS } from '../core/schema.js';
import { FAMILIES, FAMILY_IDS, RULES } from '../../data/city/circles.js';
import { creedIdOf } from '../people/creed.js';
import { lifeStage } from '../people/family.js';
import { pairKey } from '../people/social.js';
import { hasTech } from '../colony/research.js';
import { roomInfo } from '../world/rooms.js';
import { registerSubMigration } from '../core/state.js';
import { DAYS_PER_YEAR } from '../core/time.js';
import { TILE } from '../core/grid.js';
import { hash32 } from '../core/rand.js';
import { pairKey as pk2, kindOf, setKind } from '../people/social.js';
import { generateColonist, spawnColonist } from '../people/colonists.js';
import { addThought } from '../people/mood.js';
import { sendLetter, onChoice, fillText } from '../threat/letters.js';
import { MARRIAGE } from '../../data/realm/pacts.js';
import { figureName } from '../../data/text/realm.js';
import { pactRows, pactOf } from '../colony/pacts.js';
import { realmRec, factionOfCiv, addGoodwill } from '../colony/factions.js';
import { figGrown, figsInHold } from '../colony/offices.js';
import { addLegend, legendEvent } from '../colony/legends.js';
import { figureJoined } from '../colony/visitors.js';
import { lawScale } from './citymod.js';

export const POLITY_V = 1;
/** C4.4 (8.2 guildcharters): the guildhall room role, and the tech that makes it count double for every guild. */
export const GUILDHALL = 'guildhall';
export const GUILD_TECH = 'guildcharters';
export const DAY_HOUR = 2;
const MAX_TIES = RULES.maxTies | 0 || 3;
const FAM_ORDER = Object.fromEntries(FAMILY_IDS.map((f, k) => [f, k]));
const clampSt = (v) => (v < RULES.standingMin ? RULES.standingMin : v > RULES.standingMax ? RULES.standingMax : v);
const alive = (c) => !!c && !c.hp.dead && !c.gone;
const surnameOf = (name) => { const p = String(name || '').split(' '); return p.length > 1 ? p.slice(1).join(' ') : p[0]; };

// ---- the record ------------------------------------------------------------------------------------------------
/** The polity record, or null (no circles in this hold). */
export const polityRec = (s) => (s && s.colony && s.colony.polity) || null;
export const polityOn = (s) => !!polityRec(s);

/** The people with the largest share of the living (ties: the lowest colonist id's people). */
export function foundingPeople(s) {
  const n = new Map(); let best = null, bn = 0;
  for (const c of s.col) if (alive(c)) n.set(c.anc, (n.get(c.anc) || 0) + 1);
  for (const c of s.col) if (alive(c) && n.get(c.anc) > bn) { best = c.anc; bn = n.get(c.anc); }
  return best || 'human';
}
/** Create the record if absent (idempotent). */
export function ensurePolity(s) {
  const c = s.colony;
  if (!c.polity || typeof c.polity !== 'object') c.polity = { v: POLITY_V, found: foundingPeople(s), day: -1, circles: [], ties: [], halls: {}, makers: [], seats: {} };
  const r = c.polity;
  if (!Array.isArray(r.circles)) r.circles = [];
  if (!Array.isArray(r.ties)) r.ties = [];
  if (!r.halls || typeof r.halls !== 'object') r.halls = {};
  if (!Array.isArray(r.makers)) r.makers = [];
  if (!r.seats || typeof r.seats !== 'object') r.seats = {};
  return r;
}
// C3.8: an old hold gains its polity record on load once POLITY is on
registerSubMigration('polity', (s) => { if (!s.colony || s.colony.polity) return false; ensurePolity(s); return true; }, { flag: 'POLITY', order: 60 });

// ---- rows ------------------------------------------------------------------------------------------------------
let ROWS = null, ROWS_KEY = null;
function rows() {
  const list = all('circle');
  if (ROWS && ROWS_KEY === list) return ROWS;
  const byId = new Map(), guilds = [], temples = new Map();
  let house = null, kin = null, watch = null, commons = null;
  for (const r of list) {
    byId.set(r.id, r);
    if (r.family === 'guild') guilds.push(r);
    else if (r.family === 'temple') temples.set(r.creed, r);
    else if (r.family === 'house' && !house) house = r;
    else if (r.family === 'kin' && !kin) kin = r;
    else if (r.family === 'watch' && !watch) watch = r;
    else if (r.family === 'commons' && !commons) commons = r;
  }
  guilds.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  ROWS = { byId, guilds, temples, house, kin, watch, commons }; ROWS_KEY = list;
  return ROWS;
}
/** The data row of a live circle. */
export const rowOf = (c) => (c ? rows().byId.get(c.row) || null : null);

// ---- ties ------------------------------------------------------------------------------------------------------
const guildStr = (lvl) => (lvl >= 15 ? 3 : lvl >= 10 ? 2 : lvl >= (FAMILIES.guild.bestSkill | 0) ? 1 : 0);
const SKILL_IX = new Map(SKILL_IDS.map((id, k) => [id, k]));
/** Holders: colId -> office id (the living only), and the Marshal. */
function officeMap(s, live) {
  const m = new Map(), h = (s.colony && s.colony.offices) || {};
  for (const o of Object.keys(h).sort()) { const id = h[o]; if (id !== null && id !== undefined && live.has(id) && !m.has(id)) m.set(id, o); }
  return m;
}
/** House candidates: colId -> [houseKey, str]; houseKey -> { surname, holders, kinAdults } (5.1 House row). */
function houseTies(s, live, offices) {
  const tie = new Map(), houses = new Map();
  const holders = [...offices.keys()].sort((a, b) => a - b);
  for (const hid of holders) {
    const h = live.get(hid), sur = surnameOf(h.name), key = `house:${sur}`;
    let H = houses.get(key);
    if (!H) houses.set(key, (H = { sur, kin: new Set() }));
    tie.set(hid, [key, 3]);
  }
  for (const hid of holders) {
    const key = tie.get(hid)[0], H = houses.get(key);
    for (const c of live.values()) {
      if (c.id === hid || offices.has(c.id)) continue;
      const r = s.rel[pairKey(hid, c.id)];
      if (!r || (r[1] !== 'kin' && r[1] !== 'spouse')) continue;
      if (lifeStage(c) === 'adult') H.kin.add(c.id);
      if (!tie.has(c.id)) tie.set(c.id, [key, 2]);
    }
  }
  return { tie, houses };
}

/** Per-people circle bias, cached by people id. */
const BIAS = new Map();
function biasOf(anc) {
  let b = BIAS.get(anc);
  if (!b) { const cb = (def('ancestry', anc) || {}).circleBias || {}; b = FAMILY_IDS.map((f) => cb[f] | 0); BIAS.set(anc, b); }
  return b;
}
/** Guild skill indexes, cached per row. */
const GSK = new Map();
const guildSkills = (g) => { let v = GSK.get(g); if (!v) { v = (g.skills || []).map((id) => SKILL_IX.get(id)).filter((k) => k !== undefined); GSK.set(g, v); } return v; };
// Candidates are kept in reusable parallel arrays: a slot (the day's index of a circle id), a strength and a sort key
// (strength first, then family order, then the guild's place among the guild rows, which are sorted by id). A
// colonist has at most one candidate of each family but the guilds, so the key orders exactly as (strength desc,
// family, circle id).
const CK = [], CS = [], CV = [];
let CN = 0;
function pushTie(bias, slot, f, sub, str) {
  const v = str + bias[f] > 3 ? 3 : str + bias[f];
  if (v <= 0) return;
  CK[CN] = (3 - v) * 1000 + f * 100 + sub; CS[CN] = slot; CV[CN] = v; CN++;
}
/** Fill the candidate arrays for one colonist (before the cap). */
function candidates(s, rec, col, ctx) {
  const R = rows(), bias = biasOf(col.anc), sk = col.sk;
  CN = 0;
  // guilds: best skill in the guild's skills
  for (let gi = 0; gi < R.guilds.length; gi++) {
    const g = R.guilds[gi];
    if (g.tech && !ctx.techs.get(g.tech)) continue;
    let best = 0;
    for (const k of guildSkills(g)) { const e = sk[k]; if (e && e[0] > best) best = e[0]; }
    const str = guildStr(best);
    if (str) pushTie(bias, ctx.slot(g.id, g), FAM_ORDER.guild, gi, str);
  }
  // temple: the colonist's creed
  const cr = ctx.creeds ? creedIdOf(s, col.id) : null;
  const tr = cr ? R.temples.get(cr) : null;
  if (tr) pushTie(bias, ctx.slot(tr.id, tr), FAM_ORDER.temple, 0, 1);
  // house: an office holder and their kin
  const ht = ctx.house.tie.get(col.id);
  if (ht && R.house) pushTie(bias, ctx.slot(ht[0], R.house), FAM_ORDER.house, 0, ht[1]);
  // kin: not the founding people
  if (R.kin && col.anc !== rec.found) pushTie(bias, ctx.slot(ctx.kinKey(col.anc), R.kin), FAM_ORDER.kin, 0, 2);
  // the Watch: soldiers, squad members and the Marshal
  if (R.watch) {
    if (ctx.offices.get(col.id) === 'marshal') pushTie(bias, ctx.slot(R.watch.id, R.watch), FAM_ORDER.watch, 0, 3);
    else if (col.soldier || (col.squad !== null && col.squad !== undefined)) pushTie(bias, ctx.slot(R.watch.id, R.watch), FAM_ORDER.watch, 0, 2);
  }
}

/** Forming test of a candidate circle (5.1 Forms at). */
function forms(R, cid, row, members, ctx) {
  switch (row.family) {
    case 'commons': return ctx.adults >= (FAMILIES.commons.adults | 0 || 30);
    case 'house': { const H = ctx.house.houses.get(cid); return !!H && H.kin.size >= (FAMILIES.house.minKin | 0) && members >= (row.forms | 0); }
    case 'kin': return members >= (row.forms | 0) && members * 100 >= (row.pct | 0) * ctx.living;
    default: return members >= (row.forms | 0);
  }
}

// ---- the daily step --------------------------------------------------------------------------------------------
/**
 * Recompute ties, form and dissolve circles, and normalise power (5.1, 5.2). Then the mood link. On the first day
 * of a season, first the season's turn (standing drift, halls, artifact makers). Returns the record.
 */
export function circlesDay(s) {
  const rec = ensurePolity(s), R = rows(), day = dayOf(s.tick);
  if (day % DAYS_PER_SEASON === 0 && rec.day !== day) seasonTurn(s, rec);
  rec.day = day;
  const live = new Map(), stages = new Map();
  let adults = 0;
  for (const c of s.col) if (alive(c)) { live.set(c.id, c); const st = lifeStage(c); stages.set(c.id, st); if (st === 'adult') adults++; }
  const ids = [...live.keys()].sort((a, b) => a - b);
  const offices = officeMap(s, live);
  const techs = new Map();
  for (const g of R.guilds) if (g.tech && !techs.has(g.tech)) { let k = false; try { k = hasTech(s, g.tech); } catch { k = false; } techs.set(g.tech, k); }
  const kinKeys = new Map(), slotOf = new Map(), slotId = [], slotRow = [], count = [];
  const slot = (cid, row) => { let k = slotOf.get(cid); if (k === undefined) { k = slotId.length; slotOf.set(cid, k); slotId.push(cid); slotRow.push(row); count.push(0); } return k; };
  const ctx = { slot, kinKey: (anc) => { let k = kinKeys.get(anc); if (!k) kinKeys.set(anc, (k = `kin:${anc}`)); return k; },
    living: ids.length, adults, offices, techs, creeds: !!(s.colony && s.colony.creed), house: houseTies(s, live, offices) };
  const commonsSlot = R.commons ? slot(R.commons.id, R.commons) : -1;
  // 1. each colonist's chosen ties (children have none: weight 0): the MAX_TIES smallest keys
  const chosen = [];
  for (const id of ids) {
    const col = live.get(id), stage = stages.get(id);
    if (stage === 'child') continue;
    candidates(s, rec, col, ctx);
    let hi = 0;
    for (let i = 0; i < CN; i++) if (CV[i] > hi) hi = CV[i];
    if (stage === 'adult' && commonsSlot >= 0 && hi <= 1) { CK[CN] = 2000 + FAM_ORDER.commons * 100; CS[CN] = commonsSlot; CV[CN] = 1; CN++; }
    if (!CN) continue;
    const e = [id];
    for (let n = 0; n < MAX_TIES && n < CN; n++) {
      let m = -1;
      for (let i = 0; i < CN; i++) if (CK[i] >= 0 && (m < 0 || CK[i] < CK[m])) m = i;
      e.push(CS[m], CV[m]); count[CS[m]]++; CK[m] = -1;
    }
    chosen.push(e);
  }
  // 2. form, wake, fall dormant, dissolve
  const byId = new Map(rec.circles.map((c) => [c.id, c]));
  const order = slotId.map((cid, k) => k).sort((a, b) => (slotId[a] < slotId[b] ? -1 : 1));
  for (const k of order) {
    const cid = slotId[k], row = slotRow[k];
    if (byId.has(cid) || !forms(R, cid, row, count[k], ctx)) continue;
    const sub = row.family === 'house' ? cid.slice(6) : row.family === 'kin' ? cid.slice(4) : row.family === 'temple' ? row.creed : null;
    byId.set(cid, { id: cid, row: row.id, fam: row.family, sub, since: day, low: -1, st: 0, pw: 0, n: 0 });
  }
  const keep = [];
  for (const c of [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const row = rowOf(c);
    const sk = slotOf.get(c.id), n = sk === undefined ? 0 : count[sk];
    const ok = !!row && forms(R, c.id, row, n, ctx);
    if (ok) c.low = -1;
    else if (c.low < 0) c.low = day;
    if (!ok && day - c.low >= (RULES.dissolveDays | 0)) continue;   // dissolved
    c.n = n;
    keep.push(c);
  }
  rec.circles = keep;
  const kept = slotId.map(() => false);
  for (const c of keep) { const k = slotOf.get(c.id); if (k !== undefined) kept[k] = true; }
  // 3. ties stored (only to circles in the list)
  const ties = [];
  for (const ch of chosen) {
    const e = [ch[0]];
    for (let k = 1; k < ch.length; k += 2) if (kept[ch[k]]) e.push(slotId[ch[k]], ch[k + 1]);
    if (e.length > 1) ties.push(e);
  }
  rec.ties = ties;
  // 4. power
  computePower(s, rec, live, offices);
  // 5. the mood link
  moodLink(s, rec, live);
  return rec;
}

/** Power (5.2): members' tie x weight, the hall's tier, renown in the circle's domain and Moot seats; normalised. */
export function computePower(s, rec, live, offices) {
  const raw = new Map(), makers = new Set(rec.makers || []);
  const active = rec.circles.filter((c) => c.low < 0);
  for (const c of rec.circles) c.pw = 0;
  if (!active.length) return;
  const W = RULES.weights;
  for (const e of rec.ties) {
    const col = live.get(e[0]);
    if (!col) continue;
    const stage = lifeStage(col);
    const w = stage === 'child' ? W.child : offices.has(col.id) ? W.office : makers.has(col.id) ? W.artifact : W.adult;
    for (let k = 1; k < e.length; k += 2) raw.set(e[k], (raw.get(e[k]) || 0) + e[k + 1] * w);
  }
  const ren = s.colony && s.colony.renown;
  for (const c of active) {
    const row = rowOf(c);
    let v = raw.get(c.id) || 0;
    if (row && row.hall && rec.halls[row.hall] !== undefined) v += rec.halls[row.hall] | 0;
    if (c.fam === 'guild' && rec.halls[GUILDHALL] !== undefined && hasTech(s, GUILD_TECH)) v += 2 * (rec.halls[GUILDHALL] | 0);   // C4.4: a guildhall's tier counts double, for every guild
    if (row && row.domain && ren) {
      const rows2 = all('renown'), k = rows2.findIndex((d) => d.id === row.domain), d = rows2[k];
      if (k >= 0 && ren.pts && d && d.threshold > 0) v += Math.min(5, Math.floor(((ren.pts[k] | 0) * 5) / d.threshold));
      if ((ren.known || []).includes(row.domain)) v += 5;
    }
    v += (rec.seats[c.id] | 0);
    if (c.fam === 'house' && rec.wed) v += weddingPower(rec, c.id, live);   // C6.6: a House's living marriage pacts
    if (c.fam === 'guild') v = lawScale(s, 'guildPower', v);   // the laws that favour the guilds
    raw.set(c.id, v);
  }
  const shares = normalise(active.map((c) => raw.get(c.id) || 0), 100);
  active.forEach((c, k) => { c.pw = shares[k]; });
}
/** Largest-remainder split of `total` by weights (ties: the earlier index); all-zero weights split evenly. */
export function normalise(ws, total) {
  const n = ws.length;
  if (!n) return [];
  let sum = 0;
  for (const w of ws) sum += Math.max(0, w);
  const W2 = sum > 0 ? ws.map((w) => Math.max(0, w)) : ws.map(() => 1), S = sum > 0 ? sum : n;
  const out = W2.map((w) => Math.floor((w * total) / S));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = W2.map((w, k) => [((w * total) % S), k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let i = 0; left > 0; i = (i + 1) % n, left--) out[order[i][1]]++;
  return out;
}

/** The mood link (5.2): one aggregate thought per tied colonist, stack by standing x tie strength. */
const T_OK = 'circle_content', T_BAD = 'circle_aggrieved';
function setThought(col, id, k) {
  const th = col.thoughts;
  let at = -1, extra = false;
  for (let i = 0; i < th.length; i++) { const t0 = th[i][0]; if (t0 === T_OK || t0 === T_BAD) { if (at < 0) at = i; else extra = true; } }
  if (extra) { for (let i = th.length - 1; i > at; i--) if (th[i][0] === T_OK || th[i][0] === T_BAD) th.splice(i, 1); }
  if (!id || k <= 0) { if (at >= 0) th.splice(at, 1); return; }
  if (at >= 0) { const e = th[at]; e[0] = id; e[1] = -1; e[2] = k; } else th.push([id, -1, k]);
}
function moodLink(s, rec, live) {
  const st = new Map(), max = RULES.moodMax | 0 || 3;
  for (const c of rec.circles) st.set(c.id, c.low < 0 ? c.st | 0 : 0);
  const tied = new Set();
  for (const e of rec.ties) {
    const col = live.get(e[0]);
    if (!col) continue;
    tied.add(e[0]);
    let v = 0;
    for (let k = 1; k < e.length; k += 2) v += st.get(e[k]) * e[k + 1];
    const k = Math.min(max, Math.floor(Math.abs(v) / 40));
    setThought(col, v > 0 ? T_OK : v < 0 ? T_BAD : null, k);
  }
  if (tied.size < live.size) for (const col of live.values()) if (!tied.has(col.id)) setThought(col, null, 0);
}

/** The season's turn: standing drifts toward 0; hall tiers and artifact makers are refreshed. */
export function seasonTurn(s, rec = ensurePolity(s)) {
  const pct = RULES.driftPct | 0;
  for (const c of rec.circles) {
    if (!c.st) continue;
    const d = Math.max(1, Math.trunc((Math.abs(c.st) * pct) / 100));
    c.st = c.st > 0 ? Math.max(0, c.st - d) : Math.min(0, c.st + d);
  }
  rec.halls = hallTiers(s);
  rec.makers = artifactMakers(s);
  if (pactRows(s)) offerMarriage(s, rec);   // C6.6: only where the pact record exists
}
/** Best room tier index per hall role ({ role: tierIdx }); only roles a circle row names. */
export function hallTiers(s) {
  const want = new Set(all('circle').map((r) => r.hall).filter(Boolean)), out = {};
  want.add(GUILDHALL);   // C4.4: rooms need the guildtable (Guild charters), so a hold without one records nothing new
  const rooms = (s.rt && s.rt.rooms) || [];
  for (let id = 1; id < rooms.length; id++) {
    if (!rooms[id]) continue;
    let info = null;
    try { info = roomInfo(s, id); } catch { info = null; }
    if (!info || !want.has(info.role)) continue;
    if (out[info.role] === undefined || info.tierIdx > out[info.role]) out[info.role] = info.tierIdx;
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}
/** Living colonists who made a named item still in the hold (sorted ids). */
export function artifactMakers(s) {
  const out = new Set();
  for (const it of s.items || []) if (it && it.name && it.maker !== null && it.maker !== undefined) out.add(it.maker);
  return [...out].sort((a, b) => a - b);
}

/** The system: the daily step at hour DAY_HOUR, only in a hold with a polity record. */
export function circlesSystem(s) {
  if (!s.colony || !s.colony.polity) return;
  if (s.tick % TICKS_PER_DAY !== DAY_HOUR * TICKS_PER_HOUR) return;
  circlesDay(s);
}

// ---- reading ---------------------------------------------------------------------------------------------------
/** Live circles (dormant ones included; `low >= 0` marks them), sorted by id. */
export const circlesOf = (s) => (polityRec(s) ? polityRec(s).circles : []);
/** Circles that are not dormant. */
export const activeCircles = (s) => circlesOf(s).filter((c) => c.low < 0);
export const circleById = (s, cid) => circlesOf(s).find((c) => c.id === cid) || null;
/** A colonist's ties: [[cid, str]], strongest first. */
export function tiesOf(s, colId) {
  const r = polityRec(s);
  if (!r) return [];
  let lo = 0, hi = r.ties.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1, e = r.ties[m];
    if (e[0] === colId) { const out = []; for (let k = 1; k < e.length; k += 2) out.push([e[k], e[k + 1]]); return out; }
    if (e[0] < colId) lo = m + 1; else hi = m - 1;
  }
  return [];
}
/** Member colonist ids of a circle (ascending). */
export function membersOf(s, cid) {
  const r = polityRec(s), out = [];
  if (!r) return out;
  for (const e of r.ties) for (let k = 1; k < e.length; k += 2) if (e[k] === cid) { out.push(e[0]); break; }
  return out;
}
/** A circle's name with {surname}, {people} and {hold} filled. */
export function circleName(s, c) {
  const row = rowOf(c);
  if (!row) return String(c && c.id);
  const people = c.fam === 'kin' ? ((def('ancestry', c.sub) || {}).name || c.sub).replace(/man$/, 'mans') : '';   // the Humans; the other peoples' names are plural already
  return row.name.replace('{surname}', c.sub || '').replace('{people}', people).replace('{hold}', (s && s.name) || 'the hold');
}

// ---- standing --------------------------------------------------------------------------------------------------
/** Move a circle's standing by d (clamped). Returns the new standing, or null when there is no such circle. */
export function addStanding(s, cid, d) {
  const c = circleById(s, cid);
  if (!c) return null;
  c.st = clampSt((c.st | 0) + (d | 0));
  return c.st;
}

// ---- rivalries (5.4) -------------------------------------------------------------------------------------------
const sideMatch = (side, c) => side === c.row || side === c.fam;
function ethicOfCircle(c) {
  if (c.fam === 'kin') return (def('ancestry', c.sub) || {}).ethic || null;
  if (c.fam === 'temple') return (def('creed', c.sub) || {}).ethic || null;
  return null;
}
/** Largest per-axis gap of two ethic vectors. */
export function ethicGap(a, b) { let m = 0; for (let k = 0; k < Math.min(a.length, b.length); k++) m = Math.max(m, Math.abs((a[k] | 0) - (b[k] | 0))); return m; }
function rivalryHolds(r, c, d) {
  if (r.why !== 'ethic' || !(r.dist > 0)) return true;
  const ea = ethicOfCircle(c), eb = ethicOfCircle(d);
  if (!ea || !eb) return true;   // a named row against a named row: the row itself is the conflict
  return ethicGap(ea, eb) >= r.dist;
}
/** The rivals of a circle among the live circles: [{ cid, cost, opinion, rule }] (one entry per rival, the costliest rule). */
export function rivalsOf(s, cid) {
  const c = circleById(s, cid);
  if (!c) return [];
  const out = new Map();
  for (const r of all('rivalry')) {
    for (const d of circlesOf(s)) {
      if (d.id === c.id) continue;
      if (!((sideMatch(r.a, c) && sideMatch(r.b, d)) || (sideMatch(r.b, c) && sideMatch(r.a, d)))) continue;
      if (!rivalryHolds(r, c, d)) continue;
      const prev = out.get(d.id);
      if (!prev || r.cost > prev.cost) out.set(d.id, { cid: d.id, cost: r.cost | 0, opinion: r.opinion | 0, rule: r.id });
    }
  }
  return [...out.values()].sort((a, b) => (a.cid < b.cid ? -1 : 1));
}
/**
 * A demand of `cid` granted (C3.3): its standing rises by `weight`, each rival's falls by its rivalry cost.
 * Returns [[cid, newStanding]].
 */
export function grantStanding(s, cid, weight) {
  const out = [];
  const v = addStanding(s, cid, weight);
  if (v === null) return out;
  out.push([cid, v]);
  for (const r of rivalsOf(s, cid)) out.push([r.cid, addStanding(s, r.cid, -r.cost)]);
  return out;
}
/** Opinion two colonists lose of each other through rival circles (social.js reads it; 0 when none). */
export function rivalOpinion(s, a, b) {
  const ta = tiesOf(s, a), tb = tiesOf(s, b);
  if (!ta.length || !tb.length) return 0;
  let m = 0;
  for (const [ca] of ta) { const rv = rivalsOf(s, ca); for (const [cb] of tb) for (const r of rv) if (r.cid === cb && r.opinion > m) m = r.opinion; }
  return m;
}

// ---- C6.6 marriage pacts (EMBERCROWN-CITY.md 7.5) ---------------------------------------------------------------
// Only where the pact record exists (colony/pacts.js pactRows): at the season's turn a House circle with an unwed adult
// member offers, at most once a year (WED.everyDays since the last wedding or offer), to wed them to a grown world
// figure of an allied civ (pact 'alliance', whose terms carry marriage). A choice letter (k 'wed', default Not now).
// Agreed (marry): the figure arrives as a colonist beside their spouse, the two are spouses, the figure counts as in
// the hold for good (visitors.js figureJoined), the civ's goodwill rises by MARRIAGE.gw (15) and the House gains
// WED.pw power for each marriage whose spouse lives. Saved: polity.wed = [[cid, civ, figId, colId, day]] and
// polity.wedAsk (the day of the last offer), both created on first use. Determinism: hash32 picks the figure.
export const WED = Object.freeze({ pw: 5, everyDays: DAYS_PER_YEAR, hours: 48 });
const WT = Object.freeze({
  title: 'A marriage pact',
  ask: 'The {house} would wed {name} to {fig} of {civ}, binding the hold and {civ} closer.',
  choices: Object.freeze(['Agree', 'Not now']),
  done: '{fig} of {civ} has come to the hold and wed {name} of the {house}.',
});
/** Power a House draws from its marriages (living spouses). */
export function weddingPower(rec, cid, live) {
  let n = 0;
  for (const w of rec.wed || []) if (w[0] === cid && live.has(w[3])) n += WED.pw;
  return n;
}
const hasSpouse = (s, col) => s.col.some((o) => o && o.id !== col.id && !o.hp.dead && kindOf(s, col.id, o.id) === 'spouse');
const civName = (R, civ) => { const c = R && R.tables.civs[civ]; return !c ? 'strangers' : c.name.startsWith('the ') ? c.name : `the ${c.name}`; };
/** A possible marriage now: { cid, colId, civ, fig } or null (pure). */
export function marriageCandidate(s) {
  const R = realmRec(s), rec = polityRec(s);
  if (!R || !rec || !pactRows(s)) return null;
  const civs = R.tables.civs.filter((c) => c.fell === null && pactOf(s, c.id) === 'alliance').map((c) => c.id);
  if (!civs.length) return null;
  const busy = figsInHold(s), day = dayOf(s.tick);
  for (const c of activeCircles(s)) {
    if (c.fam !== 'house') continue;
    const colId = membersOf(s, c.id).find((id) => { const col = s.col.find((x) => x && x.id === id); return !!col && alive(col) && lifeStage(col) === 'adult' && !hasSpouse(s, col); });
    if (colId === undefined) continue;
    for (const civ of civs) {
      const pool = (R.tables.figures || []).filter((f) => f && f.civ === civ && f.role !== 'ruler' && !busy.has(f.id) && figGrown(s, f) && def('ancestry', f.people));
      if (!pool.length) continue;
      const f = pool[hash32((s.seed >>> 0) || 1, 'wed', c.id, civ, day) % pool.length];
      return { cid: c.id, colId, civ, fig: f.id };
    }
  }
  return null;
}
/** The season's offer (seasonTurn). Returns the letter or null. */
export function offerMarriage(s, rec = polityRec(s)) {
  const day = dayOf(s.tick);
  if (!rec || (rec.wedAsk !== undefined && day - rec.wedAsk < WED.everyDays)) return null;
  const m = marriageCandidate(s);
  if (!m) return null;
  rec.wedAsk = day;
  const R = realmRec(s), col = s.col.find((x) => x && x.id === m.colId), f = R.tables.figures[m.fig];
  const text = fillText(WT.ask, { house: circleName(s, circleById(s, m.cid)), name: col.name, fig: figureName(f), civ: civName(R, m.civ) });
  return sendLetter(s, 'choice', { title: WT.title, text, choices: WT.choices.slice(), deflt: 1, hours: WED.hours, data: { k: 'wed', ...m } });
}
/**
 * Marry a House member to a world figure of an allied civ (7.5). The figure moves into the hold as a colonist, the
 * civ's goodwill +MARRIAGE.gw. Returns the new colonist, or null when the match no longer holds.
 */
export function marry(s, { cid, colId, civ, fig }) {
  const R = realmRec(s), rec = polityRec(s), c = circleById(s, cid);
  const col = s.col.find((x) => x && x.id === colId), f = R && R.tables.figures[fig];
  if (!R || !rec || !c || c.fam !== 'house' || !col || !alive(col) || hasSpouse(s, col)) return null;
  if (!f || f.civ !== civ || !figGrown(s, f) || figsInHold(s).has(fig) || pactOf(s, civ) !== 'alliance') return null;
  const nc = generateColonist(s, { name: figureName(f), anc: def('ancestry', f.people) ? f.people : col.anc });
  spawnColonist(s, nc, Math.floor(col.x / TILE), Math.floor(col.y / TILE), col.z | 0);
  addThought(s, nc, 'new_arrival');
  const k = pk2(col.id, nc.id), r = s.rel[k] || [0, null];
  s.rel[k] = [Math.max(r[0] | 0, 40), 'spouse'];
  setKind(s, col.id, nc.id, 'spouse');
  figureJoined(s, fig);
  addGoodwill(s, factionOfCiv(s, civ), MARRIAGE.gw);
  if (!rec.wed) rec.wed = [];
  rec.wed.push([cid, civ, fig, nc.id, dayOf(s.tick)]);
  const text = fillText(WT.done, { fig: figureName(f), civ: civName(R, civ), name: col.name, house: circleName(s, c) });
  const key = addLegend(s, 'c', nc.id, { links: ['wf' + fig], text });
  legendEvent(s, 'arrived', [key], text);
  sendLetter(s, 'minor', { title: WT.title, text, data: { k: 'wed', colId: nc.id, civ } });
  return nc;
}
onChoice('wed', (s, l, choice) => { if (choice === 0) marry(s, l.data); });

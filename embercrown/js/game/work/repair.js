// v0.9 WSH: deeper workshops (owner WSH; behind WORKSHOP2, js/game/core/flags.js; tests and ?workshop2=1 force it with
// setWorkshop2). Balance and words: js/data/workshops2.js.
//
// The record (created lazily, on the first daily pass or command with the flag on, so a hold that never runs it saves and
// hashes as before): s.colony.wsh2 = { v: 1, auto, rb, bw, rp, mw }
//   auto  1: 'Repair worn gear' (a worn piece a colonist wears is set down for repair while a workshop of its kind has
//         its repair bill on), 0: off
//   rb    ids of the workshops whose repair bill is on (ascending)
//   rs    ids of the workshops the daily pass has seen finished (v0.9.4: each takes repairs from the start; ascending)
//   bw    furniture wear { <buildingId>: [wear, defId] } (js/game/work/wear.js)
//   rp    recent products { <workshopId>: [[kind, quality, makerId, day], ...] } (newest last, WORKSHOP2.recentCap)
//   mw    named masterworks [[name, kind, material, maker, day, decoration]] (work/masterworks.js)
//
// Wear (the daily pass at WORKSHOP2.hour): each piece a colonist wears gains perDay wear by its category (weapons only on
// a soldier), each tool in the hold's stores a point, and furniture in use (beds, tables, seats, chests) a point every
// furnEvery days. A piece reaching 100 breaks: a worn one falls off its slot at the wearer's feet (broken, still
// repairable), with a Chronicle line. With Repair worn gear on, a worn piece at repairAt or more is set down at the
// wearer's feet, forbidden to everyone but the repairer, when a workshop of its kind has its repair bill on.
//
// The Repair job (one giver per work type: smith, tailor, craft): a worker of the workshop's type fetches the worn piece
// (a stack at repairAt or more: a set-down one, or any lying in the hold) and REPAIR_MAT material, works WORKSHOP2.
// repairWork minutes at the bench and sets the piece down like new beside it (material used). Worn furniture is mended
// in place by a craft worker of a workshop with its repair bill on. Which workshop repairs a piece: REPAIR_WORK by the
// piece's material group.
//
// Determinism: integer maths, id-ordered scans, no stream draws (names are hashes). Flag off: the command refuses, the
// givers have no target, the daily pass and the events tap return at once, so every hold plays and hashes as before.

import { WORKSHOP2 as WORKSHOP2_ON } from '../core/flags.js';
import { idx, tx, ty, tz, cheb } from '../core/grid.js';
import { bldById } from '../core/state.js';
import { structDef, def } from '../core/content.js';
import { registerApplier } from '../core/commands.js';
import { registerSystem, tickSystems, BUS } from '../core/bus.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MIN, dayOf } from '../core/time.js';
import { RUN, NEXT, END, T, keyBld, keyItem, makeJob, registerToil, myClaim, workHooks } from './jobs.js';
import { candidates as itemCandidates, findNearest, put, categoryOf, forEachItem, getItem } from './items.js';
import { release, colTile } from './reserve.js';
import { standSpot, openTarget, reachableFrom } from './windex.js';
import { footprint } from '../world/pass.js';
import { cityWorkSpeed } from './bills.js';
import { addChron } from '../colony/chronicle.js';
import { onTap, offTap } from '../colony/ledger.js';
import { wearOf, setWear, addWear, furnWear, setFurnWear, wearBand } from './wear.js';
import { ROOM_FURN, buildingBeauty } from '../world/rooms.js';
import { buildingValue } from '../colony/wealth.js';
import { nameMasterwork } from './masterworks.js';
import { WORKSHOP2, REPAIR_MAT, REPAIR_WORK, WEAR_CATS, MW_WORDS } from '../../data/workshops2.js';

let FORCE = null;
/** Is WORKSHOP2 on (the flag, or a test or debug override)? */
export const wsh2On = () => (FORCE === null ? WORKSHOP2_ON : FORCE);
/** Tests and ?workshop2=1: force on (true) or off (false); null follows the flag. */
export function setWorkshop2(on) { FORCE = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && location && location.search) {
  try { if (new URLSearchParams(location.search).get('workshop2') === '1') setWorkshop2(true); } catch (_) { /* no URL */ }
}

/** The record, or null (never created by a read). */
export const wsh2Rec = (s) => (s && s.colony && s.colony.wsh2) || null;
export function ensureRec(s) {
  const c = s.colony;
  if (!c.wsh2 || typeof c.wsh2 !== 'object') c.wsh2 = { v: 1, auto: 1, rb: [], bw: {}, rp: {}, mw: [] };
  const r = c.wsh2;
  if (!Array.isArray(r.rb)) r.rb = [];
  if (!r.bw || typeof r.bw !== 'object') r.bw = {};
  if (!r.rp || typeof r.rp !== 'object') r.rp = {};
  if (!Array.isArray(r.mw)) r.mw = [];
  if (!Array.isArray(r.rs)) r.rs = [];
  return r;
}

// ---- What repairs what ---------------------------------------------------------------------------------------------
/** The material group of a piece (its material's group, else its def's first material group), or null. */
export function groupOf(k, m) {
  const md = m ? def('material', m) : null;
  if (md && md.group) return md.group;
  const d = def('item', k);
  const g = d ? [].concat(d.mat || [])[0] : null;
  return g || null;
}
/** The work type whose workshop repairs this piece (item kind and material). */
export const repairWorkOf = (k, m) => REPAIR_WORK[groupOf(k, m)] || 'craft';
/** The repair material item kind for this piece. */
export const repairMatOf = (k, m) => REPAIR_MAT[groupOf(k, m)] || 'wood';
const SKILL_OF = Object.freeze({ smith: 'smithing', tailor: 'tailoring', craft: 'woodcraft' });
/** Does an item kind wear (a category that wears, or furniture as a stack)? */
export function wears(k) { const c = categoryOf(k); return WEAR_CATS.includes(c) || c === 'furniture'; }
/** Furniture that wears with use: beds, tables, seats and chests (by MW_WORDS noun). */
const USE_NOUNS = new Set(['Rest', 'Board', 'Seat', 'Keep', 'Cradle']);
export function furnitureWears(b) {
  const d = structDef(b.def);
  return !!d && d.kind === 'furniture' && USE_NOUNS.has(MW_WORDS.noun[b.def] || MW_WORDS.noun[d.item || ''] || '');
}
const workOfBench = (b) => { const d = structDef(b.def); return d && d.workbench ? d.workbench.workType || 'craft' : null; };
/** Is the repair bill of workshop b on? */
export const repairBillOn = (s, b) => { const r = wsh2Rec(s); return !!r && !!b && r.rb.includes(b.id); };
/** Finished workshops of work type `work` with the repair bill on, ascending. */
function repairBenches(s, work) {
  const r = wsh2Rec(s), out = [];
  if (!r) return out;
  for (const id of r.rb) { const b = bldById(s, id); if (b && b.st === 'done' && !b.dcon && workOfBench(b) === work) out.push(b); }
  return out;
}

// ---- The daily pass ------------------------------------------------------------------------------------------------
const SLOTS = Object.freeze(['head', 'body', 'outer', 'feet', 'hands', 'weapon']);
const itemLabel = (k) => { const d = def('item', k); return d ? d.name.charAt(0).toLowerCase() + d.name.slice(1) : k; };
/** The wear pass (slot 'colony', once a day at WORKSHOP2.hour). */
export function wsh2Day(s) {
  if (!wsh2On() || s.tick % TICKS_PER_DAY !== WORKSHOP2.hour * TICKS_PER_HOUR) return;
  const rec = ensureRec(s), day = dayOf(s.tick), per = WORKSHOP2.perDay;
  const cols = s.col.slice().sort((a, b) => a.id - b.id);
  for (const c of cols) {
    const sl = c.gear && c.gear.slots;
    if (!sl || (c.hp && c.hp.dead)) continue;
    const ci = colTile(c);
    for (const slot of SLOTS) {
      const b = sl[slot];
      if (!b || typeof b !== 'object') continue;
      const cat = categoryOf(b.k);
      const n = cat === 'weapons' ? (c.soldier ? per.weapons : 0) : per[cat] | 0;
      if (n > 0 && addWear(b, n)) {
        delete sl[slot];
        put(s, b, tx(ci), ty(ci), { z: tz(ci) });
        addChron(s, 'craft', 'wsh2_chron_broke', { name: c.name, item: itemLabel(b.k) });
        continue;
      }
      // Repair worn gear: set a worn piece down for its workshop (forbidden: only the repairer takes it)
      if (rec.auto && wearOf(b) >= WORKSHOP2.repairAt && repairBenches(s, repairWorkOf(b.k, b.m)).length) {
        delete sl[slot];
        put(s, b, tx(ci), ty(ci), { z: tz(ci), f: true });
      }
    }
  }
  // tools in the hold's stores (not forbidden): a point a day
  if (per.tools > 0) forEachItem(s, (it) => { if (!it.f && categoryOf(it.k) === 'tools' && wearOf(it) < WORKSHOP2.breakAt) addWear(it, per.tools); });
  // furniture in use: a point every furnEvery days (staggered by id)
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !furnitureWears(b) || (day + b.id) % WORKSHOP2.furnEvery !== 0) continue;
    const w = furnWear(s, b);
    if (w < WORKSHOP2.breakAt) setFurnWear(s, b, w + per.furniture);
  }
  // v0.9.4 W9-SHIP: a workshop that can repair takes repairs from the start (its bill on the first time the pass sees it
  // finished; rs keeps the ids seen, so a bill the player turned off stays off). Without this nothing was ever mended in
  // a hold whose player never opened a workshop card, and worn armour cost lives.
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || b.dcon || !canRepairAt(b) || rec.rs.includes(b.id)) continue;
    rec.rs.push(b.id); rec.rs.sort((p, q) => p - q);
    if (!rec.rb.includes(b.id)) { rec.rb.push(b.id); rec.rb.sort((p, q) => p - q); }
  }
  // stale rows: furniture wear and recent products of buildings that are gone
  for (const key of Object.keys(rec.bw)) { const b = bldById(s, +key); if (!b || b.def !== rec.bw[key][1]) delete rec.bw[key]; }
  for (const key of Object.keys(rec.rp)) { const b = bldById(s, +key); if (!b || !structDef(b.def) || !structDef(b.def).workbench) delete rec.rp[key]; }
  rec.rb = rec.rb.filter((id) => { const b = bldById(s, id); return !!b && !!workOfBench(b); });
  rec.rs = rec.rs.filter((id) => { const b = bldById(s, id); return !!b && !!workOfBench(b); });
}

// ---- The events tap: recent products and named masterworks --------------------------------------------------------
/** The finished workshop nearest the stack (Chebyshev 2 of its footprint, same level), or null. */
function benchNear(s, it) {
  let best = null, bd = 99;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !workOfBench(b) || (b.z | 0) !== (it.z | 0)) continue;
    if (Math.abs(b.x - it.x) > 6 || Math.abs(b.y - it.y) > 6) continue;
    for (const i of footprint(s, b)) { const d = cheb(tx(i), ty(i), it.x, it.y); if (d < bd) { bd = d; best = b; } }
  }
  return bd <= 2 ? best : null;
}
/** ledger.onTap listener: 'crafted' (recent products of the workshop) and 'masterwork' (furniture gets a name). */
export function wsh2Tap(s, e) {
  if (!wsh2On()) return;
  const d = e.data || {};
  if (e.name === 'crafted' && d.itemId !== null && d.itemId !== undefined && d.itemId >= 0) {
    const it = getItem(s, d.itemId);
    if (!it) return;
    const b = benchNear(s, it);
    if (!b) return;
    const rec = ensureRec(s);
    const list = rec.rp[b.id] || (rec.rp[b.id] = []);
    list.push([d.k, d.q | 0, d.colId === null || d.colId === undefined ? -1 : d.colId, dayOf(s.tick)]);
    if (list.length > WORKSHOP2.recentCap) list.splice(0, list.length - WORKSHOP2.recentCap);
  } else if (e.name === 'masterwork') {
    nameMasterwork(s, ensureRec(s), d.itemId, d.colId);
  }
}

// ---- The Repair job ------------------------------------------------------------------------------------------------
/** Is the stack a piece this workshop work type repairs now (worn, kind and material match)? */
function repairable(s, it, work) {
  if (!it || it.n !== 1 || !wears(it.k) || wearOf(it) < WORKSHOP2.repairAt) return false;
  return repairWorkOf(it.k, it.m) === work;
}
const CATS = Object.freeze([...WEAR_CATS, 'furniture']);
/** The nearest worn stack this colonist could take to a workshop of type `work`, or null. */
function wornStack(s, col, work, from) {
  const reach = (i) => reachableFrom(s, col, i);
  let best = null, bd = Infinity;
  for (const cat of CATS) {
    const it = findNearest(s, { cat, forbidden: true, holder: col.id, pred: (x) => repairable(s, x, work) }, from, reach);
    if (!it) continue;
    const d = (it.x - tx(from)) ** 2 + (it.y - ty(from)) ** 2;
    if (d < bd || (d === bd && it.id < best.id)) { best = it; bd = d; }
  }
  return best;
}
/** Worn furniture this colonist could mend (craft work, a workshop with the repair bill on), nearest first. */
function wornFurniture(s, col) {
  const r = wsh2Rec(s);
  if (!r) return [];
  const ci = colTile(col), out = [];
  for (const key of Object.keys(r.bw)) {
    const b = bldById(s, +key);
    if (!b || b.st !== 'done' || b.dcon || furnWear(s, b) < WORKSHOP2.repairAt) continue;
    if (repairWorkOf(b.def, b.mat) !== 'craft' && !(b.mat && REPAIR_WORK[groupOf(b.def, b.mat)] === 'craft')) continue;
    out.push([cheb(tx(ci), ty(ci), b.x, b.y), b.id]);
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((x) => bldById(s, x[1]));
}
function matNear(s, col, k, m, from) {
  return findNearest(s, { k: repairMatOf(k, m), holder: col.id, minN: WORKSHOP2.repairMat }, from, (i) => reachableFrom(s, col, i));
}

/** The repair job plan at bench b for col, or null. */
function benchPlan(s, col, b, work) {
  if (!openTarget(s, col, keyBld(b.id))) return null;
  const st = standSpot(s, col, footprint(s, b));
  if (st.i < 0 || st.d === Infinity) return null;
  const it = wornStack(s, col, work, st.i);
  if (it) {
    const mat = matNear(s, col, it.k, it.m, st.i);
    if (!mat) return null;
    const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, 1), { t: 'stow' }, T.goto(idx(mat.x, mat.y, mat.z | 0)), T.pickup(mat.id, WORKSHOP2.repairMat),
      T.goto(st.i), { t: 'wsh2rep', b: b.id, n: WORKSHOP2.repairWork * TICKS_PER_MIN, sk: SKILL_OF[work] || null }];
    return { d: st.d, plan: { job: makeJob('repair', keyBld(b.id), toils), claims: [[keyBld(b.id), 0], [keyItem(it.id), 1], [keyItem(mat.id), WORKSHOP2.repairMat]] } };
  }
  if (work !== 'craft') return null;
  for (const f of wornFurniture(s, col)) {
    if (!openTarget(s, col, keyBld(f.id))) continue;
    const fs = standSpot(s, col, footprint(s, f));
    if (fs.i < 0 || fs.d === Infinity) continue;
    const mat = matNear(s, col, f.def, f.mat, fs.i);
    if (!mat) continue;
    const toils = [T.goto(idx(mat.x, mat.y, mat.z | 0)), T.pickup(mat.id, WORKSHOP2.repairMat), T.goto(fs.i),
      { t: 'wsh2fix', b: f.id, n: WORKSHOP2.repairWork * TICKS_PER_MIN, sk: SKILL_OF.craft }];
    return { d: fs.d, plan: { job: makeJob('repair', keyBld(f.id), toils), claims: [[keyBld(f.id), 0], [keyItem(mat.id), WORKSHOP2.repairMat]] } };
  }
  return null;
}

/** The repair giver of work type `work` (smith, tailor, craft): after the bench bills (order 1). */
export function repairGiver(work) {
  return Object.freeze({
    id: 'wsh2rep_' + work, work, order: 1,
    candidates(s, col, k) {
      if (!wsh2On()) return [];
      const out = [];
      for (const b of repairBenches(s, work)) {
        if (!openTarget(s, col, keyBld(b.id))) continue;
        const st = standSpot(s, col, footprint(s, b));
        if (st.i >= 0 && st.d !== Infinity) out.push({ key: keyBld(b.id), id: b.id, d: st.d, plan: null });
      }
      out.sort((p, q) => p.d - q.d || p.key - q.key);
      return out.slice(0, k);
    },
    valid(s, col, t) {
      if (!wsh2On()) return false;
      const b = bldById(s, t.id);
      if (!b || b.st !== 'done' || !repairBillOn(s, b)) return false;
      const p = benchPlan(s, col, b, work);
      t.plan = p ? p.plan : null;
      return !!t.plan;
    },
    make(s, col, t) { return t.plan; },
    keyOf: (t) => t.key,
    fromTarget(s, col, tg) {
      if (!wsh2On() || !tg || tg.kind !== 'bld') return null;
      const b = bldById(s, tg.id);
      if (!b || !repairBillOn(s, b) || workOfBench(b) !== work) return null;
      const st = standSpot(s, col, footprint(s, b));
      return st.i < 0 ? null : { key: keyBld(b.id), id: b.id, d: st.d, plan: null };
    },
  });
}
export const REPAIR_GIVERS = Object.freeze(['smith', 'tailor', 'craft'].map(repairGiver));

/** Work at speed: true when the toil's work is done. */
function worked(s, col, job, toil) {
  const h = workHooks();
  const sp = cityWorkSpeed(s, toil, h.speed(s, col, toil) | 0);
  if (sp > 0) job.work += sp;
  if (toil.sk && h.xp) h.xp(s, col, toil.sk, 1);
  return job.work >= toil.n * 100;
}
registerToil('wsh2rep', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || b.st !== 'done') return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  if (!worked(s, col, job, toil)) return RUN;
  const bundles = [...(job.held || []), ...(job.carry ? [job.carry] : [])];
  const piece = bundles.find((x) => x.n === 1 && wears(x.k) && wearOf(x) >= WORKSHOP2.repairAt) || null;
  if (!piece) return 'nothingToRepair';
  const matK = repairMatOf(piece.k, piece.m);
  const mat = bundles.find((x) => x !== piece && x.k === matK && x.n >= WORKSHOP2.repairMat) || null;
  if (!mat) return 'missingIngredients';
  setWear(piece, 0);
  mat.n -= WORKSHOP2.repairMat;
  job.held = null; job.carry = null;
  const ci = colTile(col);
  put(s, piece, tx(ci), ty(ci), { z: tz(ci) });
  if (mat.n > 0) put(s, mat, tx(ci), ty(ci), { z: tz(ci) });
  release(s, col, keyBld(b.id));
  return NEXT;
});
registerToil('wsh2fix', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || b.st !== 'done' || b.dcon) return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  if (!worked(s, col, job, toil)) return RUN;
  const mat = job.carry;
  if (!mat || mat.k !== repairMatOf(b.def, b.mat) || mat.n < WORKSHOP2.repairMat) return 'missingIngredients';
  mat.n -= WORKSHOP2.repairMat;
  job.carry = mat.n > 0 ? mat : null;
  if (wsh2Rec(s)) setFurnWear(s, b, 0);
  release(s, col, keyBld(b.id));
  return NEXT;
});

// ---- Furniture in rooms ---------------------------------------------------------------------------------------------
/**
 * The WORKSHOP2 change to a furniture's room beauty and wealth (rooms.js ROOM_FURN): quality weighs more (furnBeautyQ in
 * place of the old +1 a level above Fine; furnWealthPct of its value), a badly worn piece loses a point of beauty and a
 * broken one is an eyesore (-2 in all) worth half. null for anything else or while the flag is off.
 */
export function furnRoomDelta(s, b) {
  if (!wsh2On()) return null;
  const d = structDef(b.def);
  if (!d || d.kind !== 'furniture') return null;
  const q = Math.max(0, Math.min(5, b.q | 0));
  let beauty = WORKSHOP2.furnBeautyQ[q] - Math.max(0, q - 2), pct = WORKSHOP2.furnWealthPct[q];
  const band = wearBand(furnWear(s, b));
  if (band === 4) { beauty = -buildingBeauty(b) - 2; pct = 50; } else if (band === 3) beauty -= 1;
  return { beauty, wealth10: Math.trunc((buildingValue(b) * (pct - 100)) / 100) };
}

// ---- The command ---------------------------------------------------------------------------------------------------
/** wsh2 { op: 'auto', on } (Repair worn gear) | { op: 'bill', bId, on } (a workshop's repair bill). */
export function wsh2Cmd(s, c) {
  if (!wsh2On()) return { ok: false, reason: 'Repairs are not open yet' };
  if (c.op === 'auto') { ensureRec(s).auto = c.on ? 1 : 0; return { ok: true }; }
  const b = bldById(s, c.bId);
  if (!b || b.st !== 'done' || !workOfBench(b)) return { ok: false, reason: 'not a workshop' };
  if (!SKILL_OF[workOfBench(b)]) return { ok: false, reason: 'this workshop does no repairs' };
  const rec = ensureRec(s);
  const has = rec.rb.includes(b.id);
  if (c.on && !has) { rec.rb.push(b.id); rec.rb.sort((p, q) => p - q); }
  if (!c.on && has) rec.rb = rec.rb.filter((x) => x !== b.id);
  return { ok: true };
}
/** Can workshop b take a repair bill (smith, tailor or craft)? */
export const canRepairAt = (b) => !!b && !!SKILL_OF[workOfBench(b) || ''];

// ---- Install (work/index.js installWork) ---------------------------------------------------------------------------
export function installWorkshop2({ giver = true } = {}) {
  registerApplier('wsh2', wsh2Cmd);
  ROOM_FURN.fn = furnRoomDelta;
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'wsh2-day')) registerSystem('colony', 'wsh2-day', wsh2Day);
  offTap(wsh2Tap); onTap(wsh2Tap);
  if (giver) for (const g of REPAIR_GIVERS) if (!BUS.workGivers.includes(g)) BUS.workGivers.push(g);
}

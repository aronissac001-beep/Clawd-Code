// Construction (doc 5.1 Build, 7.1; owner E): blueprint > frame > done, deliveries, deconstruction,
// and the carve-hall pillars planned on rock.
//
// Building records (schema C2): st 'bp' (a blueprint: nothing delivered yet), 'frame' (at least one
// delivery), 'done'. need { needKey: n } comes from A's needOf (furniture: its item kind; constructs:
// their cost, a kind, 'kind:material' or a category such as 'blocks'); got { itemKind: n } records
// what was delivered by actual item kind, so A's removeBuilding drops exactly those items when a
// frame is cancelled (5.4: a frame cancelled mid-build drops its materials). work is the build
// progress (x100 work units), kept on the building so a builder change or a save resumes it.
//
// Jobs: 'deliver' (fetch a needed material, then put it into one or more blueprints nearby that
// need the same thing), 'construct' (all materials in: work, then done) and 'deconstruct'. Every
// target building is claimed exclusively (keyBld) for the whole job, so one builder serves a frame
// at a time and a cancelled blueprint ends the job through endJobsOn.

import { W, H, PLANE, TER, idx, tx, ty, tz } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { emit } from '../core/events.js';
import { bldById } from '../core/state.js';
import { def, all, structDef, hasFlag } from '../core/content.js';
import { TICKS_PER_MIN } from '../core/time.js';
import { addBuilding, removeBuilding, checkPlace, needOf, floorIdOf } from '../core/apply.js';
import { setOcc, setFloor, passable } from '../world/terrain.js';
import { footprint } from '../world/pass.js';
import { onCaveIn } from '../world/support.js';
import { fallTarget, fallItemHp } from '../world/vertical.js';
import {
  WORK, RUN, NEXT, END, T, makeJob, registerToil, registerEffect, keyBld, keyItem, keyId, myClaim, workHooks, isReserved,
} from './jobs.js';
import { itemDef, categoryOf, take, put, putAt, carried, spawn, freeCount, stackAt, stacksOn, countOn, capAt, withZoneEdit } from './items.js';
import { release, colTile } from './reserve.js';
import { carryPct } from '../people/needs.js';
import { refreshBuildingIndex, standSpot, distTo, reachableFrom } from './windex.js';
import { shutBy, shutByNow, standOn } from './shutin.js';   // v0.10.3 SAFE: nobody is walled in
import { pieceHeld } from './needfirst.js';   // v0.10.3 SAFE: beds before end tables
import { hasGrant } from '../people/perkrules.js';   // v0.11.2: a Salvager
import { TALENT } from '../../data/talents.js';
export { footprint };

// ---- Needs ------------------------------------------------------------------------------------------
/** Material groups an item kind can carry (items.js def `mat`: a group or a list of groups). */
function groupsOfKind(k) {
  const d = def('item', k);
  if (!d || !d.mat) return [];
  return Array.isArray(d.mat) ? d.mat : [d.mat];
}
const groupOfMat = (m) => { const d = m ? def('material', m) : null; return d ? d.group : null; };
/** Kinds whose category is `cat` (data order). */
const kindsOfCat = (cat) => all('item').filter((d) => d.cat === cat).map((d) => d.id);

/**
 * Item filter for a need key on building b: { k } for a kind, { k, m } for 'kind:material', { cat }
 * for a category. When the building has a material and the needed items can carry that material's
 * group (blocks for a granite wall), the filter asks for that exact material. Only structures whose
 * material is chosen (costByMat: walls, floors) are locked to it; a fixed-cost structure (a bloomery's
 * 6 rough stone) takes any stone, whatever its first delivery was (1b: a frame no longer waits for a
 * stone that is all used up).
 */
export function needFilter(key, b = null) {
  let f;
  if (key.includes(':')) { const [k, m] = key.split(':'); f = { k, m }; }
  else if (def('item', key)) f = { k: key };
  else f = { cat: key };
  const sd = b ? structDef(b.def) || {} : {};
  if (b && b.mat && f.m === undefined && sd.costByMat) {
    const g = groupOfMat(b.mat);
    const groups = f.k ? groupsOfKind(f.k) : kindsOfCat(f.cat).flatMap(groupsOfKind);
    if (g && groups.includes(g) && sd.kind !== 'furniture') f.m = b.mat;
  }
  return f;
}
/** Does an item (kind k, material m) satisfy need key `key` of building b? */
export function fitsNeed(key, k, m, b = null) {
  const f = needFilter(key, b);
  if (f.k ? f.k !== k : categoryOf(k) !== f.cat) return false;
  return f.m === undefined || f.m === null || f.m === m;
}
/** Units of need key `key` delivered to b. */
export function gotFor(b, key) {
  const f = needFilter(key);
  let n = 0;
  for (const k of Object.keys(b.got || {}).sort()) if (f.k ? f.k === k : categoryOf(k) === f.cat) n += b.got[k] | 0;
  return n;
}
/** Units still to deliver for need key `key`. */
export const remaining = (b, key) => Math.max(0, ((b.need && b.need[key]) | 0) - gotFor(b, key));
/** Need keys of b with something left to deliver (sorted). */
export const openNeeds = (b) => Object.keys(b.need || {}).sort().filter((k) => remaining(b, k) > 0);
/** All materials delivered? */
export const supplied = (b) => openNeeds(b).length === 0;

// ---- Upgrades (Stage 2; doc 7.1, 8.4): a finished building with an open `need` is being upgraded ----------
// to level b.lvl + 1 (its def's levels[b.lvl - 1]: cost, work, tier, tech). Haulers deliver the cost
// like a frame's, a builder works levels[].work game minutes, then b.lvl rises. The `upgrade` command starts it.
/** The level a finished building would upgrade to next (its def's levels entry), or null. */
export const nextLevel = (b) => { const d = structDef(b.def); return d && d.levels ? d.levels[(b.lvl | 0 || 1) - 1] || null : null; };
/** Is b a finished building being upgraded? */
export const upgrading = (b) => !!b && b.st === 'done' && !!b.need && Object.keys(b.need).length > 0;
let upgradeGate = null;
/** K plugs in the tier and tech test: fn(s, level) -> reason | null. */
export function setUpgradeGate(fn) { upgradeGate = fn || null; }
/** Start an upgrade of b: null or the reason it cannot. */
export function startUpgrade(s, b) {
  if (!b || b.st !== 'done') return 'only finished buildings can be upgraded';
  if (upgrading(b)) return 'already being upgraded';
  const lv = nextLevel(b);
  if (!lv) return 'it has no further level';
  const why = upgradeGate ? upgradeGate(s, lv) : null;
  if (why) return why;
  b.need = { ...lv.cost }; b.got = {}; b.work = 0;
  refreshBuildingIndex(s, b);
  return null;
}
function finishUpgrade(s, b, col) {
  b.lvl = (b.lvl | 0 || 1) + 1;
  b.need = {}; b.got = {}; b.work = 0;
  refreshBuildingIndex(s, b);
  emit(s, 'built', { bId: b.id, def: b.def, colId: col ? col.id : null });
}
/** The 'upgrade' command applier: { bId }. */
export function upgradeCmd(s, c) { const why = startUpgrade(s, bldById(s, c.bId)); return why ? { ok: false, reason: why } : { ok: true }; }

/** Build work of b in work units x100 (game minutes x material work% x ticks per minute x 100). */
export function buildWork(b) {
  const d = structDef(b.def);
  if (upgrading(b)) { const lv = nextLevel(b); return Math.max(1, lv ? lv.work | 0 : 60) * TICKS_PER_MIN * 100; }
  const min = d && d.work ? d.work : d && d.kind === 'furniture' ? WORK.installMin : WORK.installMin;
  const md = b.mat ? def('material', b.mat) : null;
  const pct = md && md.work ? md.work : 100;
  return Math.max(1, Math.floor((min * pct) / 100)) * TICKS_PER_MIN * 100;
}

// ---- v0.8 FARM (animals and farming) ----
let carryHook = null;
/** v0.8 FARM: fn(col) -> carry percent (animals/roles.js installRoles: mulePct with a pack mule while FARM2 is on). */
export function setCarryHook(fn) { carryHook = typeof fn === 'function' ? fn : null; }
/** Carry capacity in units of kind k for a colonist (5.6: 35 mass x Might factor). */
export function capUnits(col, k) {
  const might = col.at ? col.at[0] | 0 : 2;
  let massCap = Math.floor((Math.floor((WORK.carryMass * (100 + WORK.carryMightPct * (might - 2))) / 100) * carryPct(col)) / 100);   // W4.2: the people's carry
  if (carryHook) massCap = Math.floor((massCap * carryHook(col)) / 100);   // v0.8 FARM: a pack mule (animals/roles.js; 100 unless FARM2)
  const m = itemDef(k).mass;
  if (!(m > 0)) return 1 << 20;
  return Math.max(1, Math.floor(massCap / m));
}

// ---- Delivery plans --------------------------------------------------------------------------------------
/**
 * Can work on blueprint b go on now: it has all it needs, or the hold has a free unit of something it still wants? (Reach and
 * claims are the job maker's to check.) `memo` (a Map) keeps the answers of one look round. v0.10.4: a builder weighs the 12
 * nearest plans, and twelve walls waiting for wood hid the floor a little further off that could be laid at once.
 */
export function canGoOn(s, b, memo = null) {
  const open = openNeeds(b);
  if (!open.length) return true;
  for (const key of open) {
    const id = memo ? `${key}/${b.mat || ''}/${b.def}` : '';
    let has = memo ? memo.get(id) : undefined;
    if (has === undefined) {
      const f = needFilter(key, b), a = s.rt.idx.items[f.k || '@' + f.cat];
      has = false;
      if (a) for (const i of a) { const it = s.items[i]; if (it && !it.f && it.n > 0 && (!f.k || !f.cat || categoryOf(it.k) === f.cat) && (f.m === undefined || f.m === null || it.m === f.m)) { has = true; break; } }
      if (memo) memo.set(id, has);
    }
    if (has) return true;
  }
  return false;
}
/** Matching stacks free for `col`, in col's component, nearest by straight distance (at most k). */
function sourcesFor(s, col, f, k = WORK.candidatesK) {
  const b = s.rt.idx.items;
  const bucket = f.k ? b[f.k] : b['@' + f.cat];
  if (!bucket) return [];
  const ci = colTile(col), cx = tx(ci), cy = ty(ci), cz = tz(ci);
  const out = [];
  for (const id of bucket) {
    const it = s.items[id];
    if (it.f || (f.k && f.cat && categoryOf(it.k) !== f.cat)) continue;
    if (f.m !== undefined && f.m !== null && it.m !== f.m) continue;
    if (freeCount(s, id, col.id) <= 0) continue;
    if (!reachableFrom(s, col, idx(it.x, it.y, it.z | 0))) continue;
    out.push([(it.x - cx) * (it.x - cx) + (it.y - cy) * (it.y - cy) + 4 * ((it.z | 0) - cz) * ((it.z | 0) - cz), id]);
  }
  out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return out.slice(0, k).map((p) => s.items[p[1]]);
}

/**
 * A delivery for blueprint b: the nearest (region-graph) source stack of its first open need that
 * has one, the amount, extra blueprints within WORK.deliverR needing the same thing, and a top-up.
 * @returns {null | { job, claims }}
 */
export function deliveryJob(s, col, b) {
  for (const key of openNeeds(b)) {
    const f = needFilter(key, b);
    const src = sourcesFor(s, col, f);
    if (!src.length) continue;
    let it = null, bd = Infinity;
    for (const c of src) { const d = distTo(s, col, idx(c.x, c.y, c.z | 0)); if (d < bd) { bd = d; it = c; } }
    if (!it) continue;
    const cap = capUnits(col, it.k);
    // targets: b first, then other open blueprints nearby with the same need and material
    const targets = [[b, Math.min(remaining(b, key), cap)]];
    let total = targets[0][1];
    if (total < cap && (structDef(b.def) || {}).kind !== 'furniture') {
      const near = [];
      for (const o of s.bld) {
        if (!o || o === b || o.st === 'done' || o.dcon || Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) > WORK.deliverR) continue;
        if (!o.need || !(key in o.need) || remaining(o, key) <= 0) continue;
        const of = needFilter(key, o);
        if (of.m !== undefined && of.m !== it.m) continue;
        if (isReserved(s, keyBld(o.id), col.id)) continue;
        if (pieceHeld(s, o)) continue;   // v0.10.3 SAFE: decoration waits while a need is short of it
        near.push([Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)), o.id, o]);
      }
      near.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      for (const [, , o] of near) {
        if (targets.length >= WORK.deliverMax || total >= cap) break;
        const n = Math.min(remaining(o, key), cap - total);
        targets.push([o, n]); total += n;
      }
    }
    const take1 = Math.min(total, freeCount(s, it.id, col.id));
    if (take1 <= 0) continue;
    const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, take1)];
    const claims = [[keyItem(it.id), take1]];
    let got = take1;
    // top-up: same kind, material and quality within WORK.topUpR of the first stack
    if (got < total) {
      for (const o of sourcesFor(s, col, { k: it.k, m: it.m })) {
        if (o.id === it.id || o.q !== it.q || Math.max(Math.abs(o.x - it.x), Math.abs(o.y - it.y)) > WORK.topUpR) continue;
        const n2 = Math.min(total - got, freeCount(s, o.id, col.id));
        if (n2 <= 0) continue;
        toils.push(T.goto(idx(o.x, o.y, o.z | 0)), T.pickup(o.id, n2));
        claims.push([keyItem(o.id), n2]);
        got += n2;
        break;
      }
    }
    // trim targets to what is carried
    let left = got;
    const fin = [];
    for (const [o, n] of targets) { if (left <= 0) break; const m = Math.min(n, left); fin.push([o, m]); left -= m; }
    for (const [o, m] of fin) {
      const st = standSpot(s, col, footprint(s, o));
      if (st.i < 0) { if (o === b) return null; continue; }
      toils.push({ t: 'carry', i: st.i, adj: 0 }, { t: 'deliver', b: o.id, n: m });
      claims.push([keyBld(o.id), 0]);
    }
    return { job: makeJob('deliver', keyBld(b.id), toils), claims };
  }
  return null;
}

/** A construct job for a fully supplied blueprint or frame. */
export function constructJob(s, col, b) {
  // v0.10.3 SAFE: a piece that would shut someone in waits; one that parts the ground is built from the side of the hold
  const cut = b.st === 'done' ? null : shutByNow(s, b, col);
  if (cut && cut.who.length) return null;
  const st = cut ? standOn(s, col, footprint(s, b), cut.onMain) : standSpot(s, col, footprint(s, b));
  if (st.i < 0) return null;
  return { job: makeJob('construct', keyBld(b.id), [T.goto(st.i), { t: 'construct', b: b.id, sk: 'construction' }]), claims: [[keyBld(b.id), 0]] };
}
// ---- v0.8 BRG (bridges over water): work/bridges.js plugs in the deck rules (builders lay a bridge from its banks
// outward; one job takes a whole bridge down from a bank). Unset, every building builds and comes down as before.
let buildGateFn = null, deconHookFn = null;
/** fn(s, b) -> false when the Build giver must not offer b now (work/bridges.js buildGate). */
export function setBuildGate(fn) { buildGateFn = typeof fn === 'function' ? fn : null; }
/** fn(s, col, b) -> a job plan, null (no job now) or undefined (the plain deconstruct job) (work/bridges.js deconHook). */
export function setDeconHook(fn) { deconHookFn = typeof fn === 'function' ? fn : null; }
/** May the Build giver offer b now? */
export const buildGateOk = (s, b) => !buildGateFn || buildGateFn(s, b) !== false;

/** A deconstruct job for a finished building marked dcon. */
export function deconstructJob(s, col, b) {
  if (deconHookFn) { const r = deconHookFn(s, col, b); if (r !== undefined) return r; }   // v0.8 BRG
  const st = standSpot(s, col, footprint(s, b));
  if (st.i < 0) return null;
  const n = Math.max(1, Math.floor(buildWork(b) / 200));   // half the build work, in ticks
  return { job: makeJob('deconstruct', keyBld(b.id), [T.goto(st.i), T.work(n, { sk: 'construction', fx: 'deconstruct', key: keyBld(b.id) })]), claims: [[keyBld(b.id), 0]] };
}

// ---- Toils -------------------------------------------------------------------------------------------
const nearBld = (s, col, b) => {
  const ci = colTile(col), x = tx(ci), y = ty(ci), z = tz(ci);
  for (const i of footprint(s, b)) if (tz(i) === z && Math.max(Math.abs(tx(i) - x), Math.abs(ty(i) - y)) <= 1) return true;
  return false;
};
registerToil('deliver', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || (b.st === 'done' && !upgrading(b))) return END.TARGET_GONE;
  const up = b.st === 'done';
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  const c = carried(col);
  if (!c) return NEXT;
  if (!nearBld(s, col, b)) return 'notThere';
  let n = Math.min(c.n, toil.n);
  for (const key of openNeeds(b)) {
    if (n <= 0) break;
    if (!fitsNeed(key, c.k, c.m, b)) continue;
    const amt = Math.min(n, remaining(b, key));
    if (amt <= 0) continue;
    c.n -= amt; n -= amt;
    b.got[c.k] = (b.got[c.k] | 0) + amt;
    if (up) continue;
    if (!b.mat && c.m) b.mat = c.m;
    if ((structDef(b.def) || {}).kind === 'furniture') { b.q = c.q | 0; if (c.maker !== null && c.maker !== undefined) b.maker = c.maker; if (c.name) b.name = c.name; }
    if (b.st === 'bp') b.st = 'frame';
  }
  if (c.n <= 0) job.carry = null;
  return NEXT;
});
registerToil('construct', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || (b.st === 'done' && !upgrading(b))) return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  if (!supplied(b)) return 'needsMaterials';
  if (!nearBld(s, col, b)) return 'notThere';
  const h = workHooks();
  const sp = h.speed(s, col, toil) | 0;
  if (sp > 0) b.work += sp;
  if (h.xp) h.xp(s, col, toil.sk, 1);
  if (b.work < buildWork(b)) return RUN;
  if (b.st !== 'done') {   // v0.10.3 SAFE: someone went behind it, or the builder stands on the wrong side: the last blow waits (the work is kept)
    const cut = shutBy(s, b, col);
    if (cut && (cut.who.length || !cut.onMain(colTile(col)))) { b.work = buildWork(b); return 'wouldShut'; }
  }
  release(s, col, keyBld(b.id));
  if (b.st === 'done') finishUpgrade(s, b, col); else completeBuilding(s, b, col);
  return NEXT;
});

/**
 * Move stacks off a finished building's footprint (a storage building keeps what fits: items.capAt),
 * and colonists out of a footprint that now blocks.
 */
function clearFootprint(s, b) {
  for (const i of footprint(s, b)) {
    for (let guard = 0; guard < 16 && countOn(s, i) > capAt(s, i); guard++) {
      const ids = stacksOn(s, i);
      const it = s.items[ids[ids.length - 1]];
      const bundle = take(s, it.id, it.n);
      if (bundle) putAt(s, bundle, i);
    }
  }
}
function pushOutColonists(s, b) {
  const fp = footprint(s, b);
  for (const c of s.col) {
    const ci = colTile(c);
    if (!fp.includes(ci) || passable(s, ci, 0)) continue;
    const to = nearestOpen(s, tx(ci), ty(ci), tz(ci));
    if (to >= 0) { c.x = tx(to) * 32 + 16; c.y = ty(to) * 32 + 16; c.path = null; }
  }
}
function nearestOpen(s, x, y, z = 0) {
  for (let r = 1; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      if (passable(s, idx(xx, yy, z), 0)) return idx(xx, yy, z);
    }
  }
  return -1;
}

/** Blueprint or frame done: floors go into the floor layer, everything else becomes a finished building. */
export function completeBuilding(s, b, col = null) {
  const d = structDef(b.def);
  if (hasFlag(d, 'pipe')) {   // v0.10.2 PIPE: a piece goes into the pipe layer (world/pipes.js onBuilt), and its plan is done with
    b.st = 'done';
    for (const fn of BUS.built) fn(s, b);
    emit(s, 'built', { bId: b.id, def: b.def, colId: col ? col.id : null });
    removeBuilding(s, b);
    return;
  }
  if (hasFlag(d, 'floor')) {
    b.st = 'done';
    const fid = floorIdOf(b.def);
    for (const i of footprint(s, b)) setFloor(s, i, fid);
    for (const fn of BUS.built) fn(s, b);
    emit(s, 'built', { bId: b.id, def: b.def, colId: col ? col.id : null });
    removeBuilding(s, b);
    return;
  }
  // B's setOcc derives walk, support and opacity changes by comparing the tiles before and after
  // the call, so the footprint is lifted, the record changed, and the footprint put back.
  // a storage building's tiles start counting as stock: recount what lies there across the change
  withZoneEdit(s, d && d.store ? footprint(s, b) : [], () => {
    setOcc(s, b, false);
    b.st = 'done';
    b.got = {}; b.need = {}; b.work = 0;
    const md = b.mat ? def('material', b.mat) : null;
    if (d && d.hp) b.hp = Math.floor((d.hp * (md && md.hp ? md.hp : 100)) / 100);
    setOcc(s, b, true);
  });
  clearFootprint(s, b);
  pushOutColonists(s, b);
  refreshBuildingIndex(s, b);
  for (const fn of BUS.built) fn(s, b);
  emit(s, 'built', { bId: b.id, def: b.def, colId: col ? col.id : null });
}

/** What deconstructing b returns: [[kind, mat, q, n]]. Furniture: its item; constructs: refundPct of the cost. */
export function refundOf(b, pct = WORK.refundPct) {
  const d = structDef(b.def);
  if (!d) return [];
  if (d.kind === 'furniture') return def('item', d.item || d.id) ? [[d.item || d.id, b.mat, b.q | 0, 1]] : [];
  const out = [];
  const cost = needOf(d, b.mat);
  for (const key of Object.keys(cost).sort()) {
    const n = Math.floor(((cost[key] | 0) * pct) / 100);
    if (n <= 0) continue;
    let k = key, m = b.mat;
    if (key.includes(':')) [k, m] = key.split(':');
    if (!def('item', k)) { const ks = kindsOfCat(key); if (!ks.length) continue; k = ks[0]; }
    const groups = groupsOfKind(k), g = groupOfMat(m);
    out.push([k, g && groups.includes(g) ? m : null, 0, n]);
  }
  return out;
}
registerEffect('deconstruct', (s, col, job) => {
  const b = bldById(s, keyId(job.target));
  if (!b || b.st !== 'done' || !b.dcon) return END.TARGET_GONE;
  const back = refundOf(b, hasGrant(col, 'salvager') ? TALENT.refundPct : undefined);   // v0.11.2: a Salvager gets it all back
  const x = b.x, y = b.y, z = b.z | 0;
  release(s, col, keyBld(b.id));
  removeBuilding(s, b);
  for (const [k, m, q, n] of back) spawn(s, k, m, q, n, x, y, { z });
  return undefined;
});

// ---- Carve-hall pillars on rock (A's plans: colony.plans[].pillars minus natural) -------------------------
const supportDef = (pattern) => {
  const sup = all('structure').filter((d) => hasFlag(d, 'support') && !hasFlag(d, 'wall') && !hasFlag(d, 'door'));
  const want = pattern === 'prop' ? 'prop' : 'pillar';
  return sup.find((d) => d.id.includes(want)) || sup.find((d) => d.id.includes(want === 'prop' ? 'pillar' : 'prop')) || null;
};
/** Tile i was just mined: if a carve plan wants a built pillar or prop there, plan its blueprint now. */
export function placePlannedSupport(s, i) {
  for (const p of s.colony.plans || []) {
    if (p.kind !== 'carve' || !p.pillars.includes(i) || p.natural.includes(i)) continue;
    if (p.pattern !== 'pillar' && p.pattern !== 'prop') continue;
    const d = supportDef(p.pattern);
    if (!d) return null;
    if (checkPlace(s, d.id, tx(i), ty(i), 0, tz(i))) return null;
    const b = addBuilding(s, d.id, tx(i), ty(i), 0, null, tz(i) ? { z: tz(i) } : {});
    if (Array.isArray(p.built)) p.built.push(b.id);
    return b.id;
  }
  return null;
}

/** Ranking key for a Build candidate (region-graph distance to its standing spot). */
export function buildDist(s, col, b) { return standSpot(s, col, footprint(s, b)).d; }

// ---- Wide bridges (W7.8; EMBERCROWN-WORLD.md 11 item 20, the pier rule in support.js) ---------------------
/**
 * A deck voxel that let go (a hanging floor turned to AIR by a cave-in) takes the buildings standing on it
 * down: each one is wrecked (destroyed, no job finishes it) and what it returns (a finished building: its
 * deconstruction refund; a frame: what was delivered) lands where the fall ends, worn by the fall (2.3).
 * Buildings in id order, items in refund order: deterministic. Nothing happens on a map without levels.
 */
export function wreckFallen(s, tiles) {
  const occ = s.rt && s.rt.occ;
  if (!occ || !tiles || !tiles.length) return 0;
  const ids = new Set(), at = new Map();
  for (const j of tiles) {
    if (j < PLANE || s.L.terrain[j] !== TER.AIR) continue;
    const id = occ[j];
    if (id >= 0 && s.bld[id] && !ids.has(id)) { ids.add(id); at.set(id, j); }
  }
  if (!ids.size) return 0;
  for (const id of [...ids].sort((a, b) => a - b)) {
    const b = s.bld[id];
    if (!b) continue;
    const j = at.get(id), to = fallTarget(s, j), levels = ((j - to) / PLANE) | 0;
    let back;
    if (b.st === 'done') back = refundOf(b);
    else back = Object.keys(b.got || {}).sort().filter((k) => (b.got[k] | 0) > 0 && def('item', k)).map((k) => [k, b.mat, 0, b.got[k] | 0]);
    b.got = {};                       // removeBuilding would drop a frame's materials in the air: they fall instead
    removeBuilding(s, b, true);
    const hp = Math.max(1, 100 - fallItemHp(Math.max(0, levels)));
    for (const [k, m, q, n] of back) spawn(s, k, m, q, n, tx(to), ty(to), { z: tz(to), hp });
  }
  return ids.size;
}
onCaveIn((s, tiles) => { wreckFallen(s, tiles); });

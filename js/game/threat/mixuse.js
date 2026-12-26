// v0.10.3 THROW: who uses a mixture, and when (owner THROW; behind ALCH2). What it then does is useMix (alchfight.js), which
// re-exports everything here.
//
//   A SQUAD'S KIT      squad { uniform: { flask, coat } }: its members fetch ALCHF.keep of each (needMix, orders.js mixOrder) and
//                      carry them as col.gear.flask and col.gear.coat, the very bundle that lay in stock
//   IN A FIGHT         mixTurn(s, col): a drafted soldier throws within 6 tiles it can see. Healing and helping flasks go to
//                      friends who need them, harmful ones to foes, and never where a friend would be caught; a blast keeps off
//                      the hold's own walls, and fire off anything that burns (only an order lights that). coatHit(s, col, f):
//                      a coated arrow, spent only on a foe not already so touched, and never a wide one beside a friend
//   ENGINES            engineWay(b) 'siege' | 'shot' | null; loadOf(s, b); loadReady(s, b); fireLoad(...) (engines.js),
//                      takeLoad(s, b, key) (ballista.js). Haulers keep a loaded engine in shot; with none left it shoots plain
//   CARERS             a standing order (mixRule { on }): whoever has Doctor work brings a healing potion to one who bleeds badly
//                      or lies down. rulesOf(s)
//   FOES               packFlask(s, r, f) (raiders.js addMember): one in eleven raiders, two a raid at most, and only once this
//                      hold has made mixtures of its own, brings one simple flask; foesThrow(s) uses it
//   READS              carried(s, c) [{ key, n, way }], throwReach(s, c), canThrow(s, c, key, at), caughtAt(s, i, r) friends there,
//                      kitMix(s, squad) { flask, coat }

import { W, PLANE, idx, tileOfW, ctrW, inB, cheb } from '../core/grid.js';
import { colById, bldById } from '../core/state.js';
import { FIX } from '../core/schema.js';
import { hash32 } from '../core/rand.js';
import { alch2On } from '../core/flags.js';
import { BUS } from '../core/bus.js';
import { registerApplier, COMMANDS } from '../core/commands.js';
import { SIDE } from '../world/pass.js';
import { canBurn } from '../world/fire.js';
import { losClear } from '../systems/pathing.js';
import { NEXT, T, makeJob, keyItem, keyCol, keyBld, registerToil } from '../work/jobs.js';
import { beginJob, endJob, colTile, colTileXY } from '../work/reserve.js';
import { candidates as itemCands, carried as inHand, put, stacksOn, freeCount, take } from '../work/items.js';
import { boardOnce, reachableFrom, distTo, openTarget } from '../work/windex.js';
import { bleedRate } from '../people/health.js';
import { squadMil } from '../people/draft.js';
import { awardXp } from '../people/skills.js';
import { def } from './defs.js';
import { raidById, foeById } from './raiders.js';
import { foeStats, COMBAT } from './stats.js';
import { STAND, installStandToil } from './orders.js';
import { sendLetter } from './letters.js';
import { FX, ALCHF, ALCHF_WORDS as WD } from '../../data/alchfight.js';
import { fxOf, heldMix, isChanged, mixRec, hiddenMix } from './mixstate.js';
import { askMix, infoOf, nameOf, ensureMix, useMix, refOf, no, reachOf, guestsHere, voxOfPos, clearMix, deadRef } from './alchfight.js';

const TW = 32;
export const itemOf = (delivery) => askMix('itemOfDelivery', null, delivery);
export const mixIn = (b) => (b ? askMix('mixOf', null, b) : null);
const WAY = Object.freeze({ potion: 'drink', flask: 'throw', coated: 'shot', vessel: 'siege' });
const d2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
const sees = (s, a, b) => (a.z | 0) === (b.z | 0) && losClear(s, a.x, a.y, b.x, b.y, SIDE.HOS, 0, a.z | 0);
const live = (s, f) => { if (f.st && f.st.down) return false; const r = raidById(s, f.raid); return !!r && r.stage === 'active'; };
const at = (i) => ({ x: ctrW((i % PLANE) % W), y: ctrW(((i % PLANE) / W) | 0), z: (i / PLANE) | 0 });

// ---- what a person carries --------------------------------------------------------------------------------------------------------
/** The mixtures c carries: [{ key, n, way: 'throw' | 'shot' }]. */
export function carried(s, c) {
  const g = c && c.gear, out = [];
  if (g) for (const [slot, way] of [['flask', 'throw'], ['coat', 'shot']]) { const b = g[slot], key = b && mixIn(b); if (key) out.push({ key, n: b.n | 0, way }); }
  return out;
}
export const throwReach = () => ALCHF.range;
/** One less of what c carries in a slot. */
function spend(c, slot) { const b = c.gear[slot]; b.n -= 1; if (b.n <= 0) delete c.gear[slot]; }
/** The kit rows of a squad: { flask: key | null, coat: key | null }. */
export function kitMix(s, n) { const e = squadMil(s, n), k = e && e[6]; return { flask: (k && k.flask) || null, coat: (k && k.coat) || null }; }
const KIT = Object.freeze([['flask', 'flask'], ['coat', 'coated']]);
/** Put what a slot holds on the ground where c stands. */
function layDown(s, c, slot) { const b = c.gear && c.gear[slot]; if (!b) return; delete c.gear[slot]; const [x, y, z] = colTileXY(c); put(s, b, x, y, { z }); }
/** The next stack c should fetch for its squad's kit: { it, n } or null (people/draft.js direct). */
export function needMix(s, c) {
  if (!alch2On() || !c.squad) return null;
  const kit = kitMix(s, c.squad);
  for (const [slot, d] of KIT) {
    const key = kit[slot], have = c.gear && c.gear[slot];
    if (have && mixIn(have) !== key) layDown(s, c, slot);
    if (!key) continue;
    const keep = ALCHF.keep[d], n = have && mixIn(have) === key ? have.n : 0;
    if (n * 2 > keep) continue;
    const it = itemCands(s, { k: itemOf(d), holder: c.id, minN: 1, pred: (q) => mixIn(q) === key }, colTile(c), (i) => reachableFrom(s, c, i), 1)[0];
    if (it) return { it, n: keep - n };
  }
  return null;
}
function stowMix(s, col, job) {
  const b = inHand(col), d = b && askMix('deliveryOfItem', null, b.k), slot = d === 'coated' ? 'coat' : d === 'flask' ? 'flask' : null;
  if (!slot) return NEXT;
  if (!col.gear) col.gear = { slots: {}, outfit: null };
  const old = col.gear[slot];
  if (old && mixIn(old) === mixIn(b)) old.n += b.n; else { layDown(s, col, slot); col.gear[slot] = { ...b }; }
  job.carry = null;
  return NEXT;
}

// ---- who would be caught -------------------------------------------------------------------------------------------------------------
/** Friends within r tiles of voxel i (colonists, guests, tame animals), as refs. */
export function caughtAt(s, i, r) {
  const p = at(i), R = (r + 0.5) * TW, out = [];
  const close = (e) => (e.z | 0) === p.z && Math.abs(e.x - p.x) <= R && Math.abs(e.y - p.y) <= R;
  for (const c of s.col) if (!c.hp.dead && close(c)) out.push({ k: 'c', e: c });
  for (const v of guestsHere(s)) if (close(at(v.at))) out.push({ k: 'g', e: v });
  for (const a of s.anim) if (a.tame && close(a)) out.push({ k: 'a', e: a });
  return out;
}
const safeAt = (s, i, r) => !caughtAt(s, i, r).length;
/** Would a wide harm there hit what the hold built, or light something? */
function costly(s, i, info) {
  const blast = info.effects.some((e) => e.aspect === 'blast' || e.aspect === 'acid'), fire = info.lights || info.effects.some((e) => e.aspect === 'fire');
  if (fire && canBurn(s, i)) return true;
  if (!blast) return false;
  const x = (i % PLANE) % W, y = ((i % PLANE) / W) | 0, z = (i / PLANE) | 0, R = ALCHF.noBlast;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (inB(x + dx, y + dy, z) && s.rt.occ[idx(x + dx, y + dy, z)] >= 0) return true;
  return false;
}
/** Who needs a helping mixture now. Healing: one who bleeds, is badly hurt or lies down; the rest: a friend a foe is near to. */
function needs(info, c, foeNear) {
  if (c.hp.dead || isChanged(c)) return false;
  if (info.effects[0].aspect === 'heal' || info.effects.some((e) => e.aspect === 'heal')) {
    const x = fxOf(c, 'heal'), bad = bleedRate(c) > 0 || c.hp.blood < ALCHF.hurtBlood * FIX || (c.hp.down && !x);
    return bad && !(x && x[6] > 0 && !bleedRate(c));
  }
  return foeNear && !c.hp.down && info.effects.some((e) => FX[e.aspect] && FX[e.aspect].good && !fxOf(c, e.aspect));
}
const touched = (info, f) => info.effects.every((e) => { const F = FX[e.aspect]; return !F || !F.ticks || !!fxOf(f, e.aspect); }) && info.effects.some((e) => FX[e.aspect] && FX[e.aspect].ticks);

/** Where col would throw `info` now, or -1. */
function aimThrow(s, col, info, key) {
  const R = (ALCHF.range + 0.5) * TW, r = reachOf(key, 'throw'), near = (e) => (e.z | 0) === (col.z | 0) && d2(col, e) <= R * R;
  let best = -1, score = 0, bd = Infinity;
  if (info.good || !info.harms) {
    if (info.good) {
      let foe = false;
      for (const f of s.foes) if (live(s, f) && (f.z | 0) === (col.z | 0) && d2(f, col) <= (10 * TW) ** 2) { foe = true; break; }
      for (const c of s.col) {
        if (!near(c) || !needs(info, c, foe) || (c !== col && !sees(s, col, c))) continue;
        let n = 0;
        for (const q of s.col) if ((q.z | 0) === (c.z | 0) && d2(q, c) <= ((r + 0.4) * TW) ** 2 && needs(info, q, foe)) n += q.hp.down ? 3 : 2;
        for (const f of s.foes) if (live(s, f) && f.hp.hp < f.hp.max && (f.z | 0) === (c.z | 0) && d2(f, c) <= ((r + 0.4) * TW) ** 2) n--;   // it would heal them too
        const d = d2(col, c);
        if (n > score || (n === score && n > 0 && d < bd)) { score = n; bd = d; best = voxOfPos(c); }
      }
      return best;
    }
    // smoke and light: blind the ones who shoot, show the ones in the dark
    const smoke = info.effects.some((e) => e.aspect === 'smoke');
    for (const f of s.foes) {
      if (!live(s, f) || !near(f) || heldMix(f) || (smoke ? !foeStats(f.kind).ranged : fxOf(f, 'glow') || (s.rt.light && s.rt.light[voxOfPos(f)] > 1)) || !sees(s, col, f)) continue;
      const i = voxOfPos(f), d = d2(col, f);
      if (d < bd && (!smoke || !mixRec(s) || !mixRec(s).cl.some((c) => c.sm && c.t.includes(i))) && safeAt(s, i, smoke ? r : 0)) { bd = d; best = i; }
    }
    return best;
  }
  for (const f of s.foes) {
    if (!live(s, f) || !near(f) || touched(info, f) || (heldMix(f) && info.effects.some((e) => FX[e.aspect] && FX[e.aspect].held))) continue;
    let n = 0;
    for (const g of s.foes) if (live(s, g) && (g.z | 0) === (f.z | 0) && !touched(info, g) && d2(f, g) <= ((r + 0.4) * TW) ** 2) n++;
    const d = d2(col, f);
    if (n < score || (n === score && d >= bd)) continue;
    const i = voxOfPos(f);
    if (!sees(s, col, f) || !safeAt(s, i, r + 1) || costly(s, i, info)) continue;
    score = n; bd = d; best = i;
  }
  return best;
}
/** A drafted soldier's turn with a flask (fight.js): true when one was thrown, so there is no blow this tick. */
export function mixTurn(s, col) {
  const b = col.gear && col.gear.flask;
  if (!b || (s.tick + 7 * col.id) % ALCHF.look !== 0 || s.tick < (col.hp.mxT | 0) || !alch2On()) return false;
  const key = mixIn(b), info = infoOf(key);
  if (!info || !info.effects.length) return false;
  const i = aimThrow(s, col, info, key);
  if (i < 0) return false;
  return hurl(s, col, key, i, false).ok;
}
function hurl(s, col, key, i, ord) {
  const r = useMix(s, key, { how: 'throw', by: { k: 'c', e: col }, at: i, ord });
  if (!r.ok) return r;
  spend(col, 'flask');
  col.hp.mxT = s.tick + ALCHF.throwEvery;
  awardXp(s, col, 'archery', COMBAT.xpPerSwing);
  return r;
}
/** Can c throw `key` to voxel i now? { ok, why }. */
export function canThrow(s, c, key, i) {
  if (!alch2On()) return no('off');
  if (!c || c.hp.dead) return no('dead');
  if (c.hp.down || heldMix(c) || c.breakState) return no('down');
  const b = c.gear && c.gear.flask;
  if (!b || mixIn(b) !== key) return no('carry');
  const p = at(i);
  if ((c.z | 0) !== p.z || Math.max(Math.abs(c.x - p.x), Math.abs(c.y - p.y)) > (ALCHF.range + 0.5) * TW) return no('far');
  return losClear(s, c.x, c.y, p.x, p.y, SIDE.HOS, 0, p.z) ? { ok: true } : no('sight');
}

// ---- coated arrows and bolts --------------------------------------------------------------------------------------------------------------
const wide = (info) => info.effects.some((e) => e.aspect === 'blast' || e.aspect === 'smoke' || e.aspect === 'acid');
/** The coated arrow col would loose at foe f now, or null: a bow, a coat, and a foe it is not wasted on (fight.js swing). */
export function coatFor(s, col, f) {
  const b = col.gear && col.gear.coat;
  if (!b || !alch2On()) return null;
  const key = mixIn(b), info = infoOf(key);
  if (!info || info.spoils || info.good || touched(info, f)) return null;
  if (f.st && f.st.down) return null;
  return wide(info) && !safeAt(s, voxOfPos(f), 2) ? null : key;
}
export const spendCoat = (col) => spend(col, 'coat');
/** The arrow hit. */
export function coatHit(s, by, f, key) { if (foeById(s, f.id) === f && f.hp.hp > 0) useMix(s, key, { how: 'shot', by, target: { k: 'f', e: f } }); }

// ---- engines ---------------------------------------------------------------------------------------------------------------------------------
const ENGINE_WAY = Object.freeze({ stonethrower: 'siege', boltbattery: 'shot', ballista: 'shot' });
/** What a finished engine can be loaded with: 'siege' (vessels), 'shot' (coated bolts) or null. */
export const engineWay = (b) => (b && b.st === 'done' && ENGINE_WAY[b.def]) || null;
const itemFor = (b) => itemOf(ENGINE_WAY[b.def] === 'siege' ? 'vessel' : 'coated');
/** The mixture engine b is told to shoot, or null (plain). */
export function loadOf(s, b) { const r = mixRec(s), e = r && r.load.length ? r.load.find((x) => x[0] === b.id) : null; return e ? e[1] : null; }
const magOf = (s, b) => { const r = mixRec(s); return r ? r.mag.find((x) => x[0] === b.id) || null : null; };
function nearLoad(s, b, key) {
  const k = itemFor(b), z = b.z | 0, R = 2;
  for (let y = b.y - R; y <= b.y + R + 2; y++) for (let x = b.x - R; x <= b.x + R + 2; x++) {
    if (!inB(x, y, z)) continue;
    for (const id of stacksOn(s, idx(x, y, z))) { const it = s.items[id]; if (it && it.k === k && !it.f && mixIn(it) === key && freeCount(s, id) > 0) return it; }
  }
  return null;
}
/** The load engine b would shoot now: its mixture while there is some at the engine or right beside it, else null. */
export function loadReady(s, b) {
  const key = loadOf(s, b);
  if (!key || !alch2On()) return null;
  const m = magOf(s, b);
  return (m && mixIn(m[1]) === key && m[1].n > 0) || nearLoad(s, b, key) ? key : null;
}
/** Take one from the engine's own store, else from beside it. */
export function takeLoad(s, b, key) {
  const r = mixRec(s), m = magOf(s, b);
  if (m && mixIn(m[1]) === key && m[1].n > 0) { m[1].n--; if (!m[1].n) r.mag.splice(r.mag.indexOf(m), 1); return true; }
  const it = nearLoad(s, b, key);
  if (!it) return false;
  take(s, it.id, 1);
  return true;
}
/** The stonethrower's shot with a vessel (engines.js): a foe no friend stands near, a miss that falls off a little. [foe ids] or null. */
export function fireLoad(s, b, key, cand, crew, from, row, pct) {
  const info = infoOf(key), R = reachOf(key, 'siege');
  if (!info || info.spoils || info.good) return null;
  const free = (i) => safeAt(s, i, R + 1);
  const t = cand.find(({ f }) => !touched(info, f) && free(voxOfPos(f)));
  if (!t || !takeLoad(s, b, key)) return null;
  let i = voxOfPos(t.f);
  const h = hash32(s.tick, b.id, t.f.id, 'eng');
  if (h % 100 >= pct) for (let k = 0; k < 8; k++) {
    const a = ((h >>> 8) + k) % 8, x = tileOfW(t.f.x) + [1, 1, 0, -1, -1, -1, 0, 1][a] * ALCHF.miss, y = tileOfW(t.f.y) + [0, 1, 1, 1, 0, -1, -1, -1][a] * ALCHF.miss;
    if (inB(x, y, t.f.z | 0) && free(idx(x, y, t.f.z | 0))) { i = idx(x, y, t.f.z | 0); break; }
  }
  useMix(s, key, { how: 'siege', by: { k: 'c', e: crew[0] }, at: i, from, dm: Math.floor((row.dmg * ALCHF.siegePct) / 100) });
  return h % 100 >= pct ? [] : [t.f.id];
}
/** May a coated bolt go to this foe (engines.js, ballista.js)? */
export const boltOk = (s, key, f) => { const i = infoOf(key); return !!i && !i.spoils && !i.good && !(wide(i) && !safeAt(s, voxOfPos(f), 2)); };

// ---- jobs: a load to an engine, a potion to someone, a drink ----------------------------------------------------------------------------------
const stackOf = (s, col, k, key) => itemCands(s, { k, holder: col.id, minN: 1, pred: (q) => mixIn(q) === key }, colTile(col), (i) => reachableFrom(s, col, i), 1)[0] || null;
const wantsLoad = (s, b) => { const key = b && engineWay(b) ? loadOf(s, b) : null, m = key && magOf(s, b); return key && !(m && mixIn(m[1]) === key && m[1].n >= ALCHF.loadAt) ? key : null; };
const goTo = (it) => T.goto(idx(it.x, it.y, it.z | 0));
/** Haul: a loaded engine is kept in shot. */
export const LOAD_GIVER = Object.freeze({
  id: 'mixload', work: 'haul', order: -1,
  board: (s) => { const r = mixRec(s); return !!r && r.load.length > 0 && alch2On() && boardOnce(s, 'haul.mixload', (st) => mixRec(st).load.some((e) => wantsLoad(st, st.bld[e[0]]))); },
  candidates(s, col, k) {
    const r = mixRec(s), out = [];
    if (!r || !alch2On()) return out;
    for (const [id] of r.load) { const b = bldById(s, id); if (b && wantsLoad(s, b) && openTarget(s, col, keyBld(id))) out.push({ key: keyBld(id), id, d: cheb(tileOfW(col.x), tileOfW(col.y), b.x, b.y) }); }
    return out.sort((a, b) => a.d - b.d || a.id - b.id).slice(0, k);
  },
  valid(s, col, t) {
    const b = bldById(s, t.id), key = b && wantsLoad(s, b), it = key && stackOf(s, col, itemFor(b), key);
    if (!it) return false;
    const n = Math.min(ALCHF.load, freeCount(s, it.id, col.id));
    t.plan = { job: makeJob('mixload', keyBld(b.id), [goTo(it), T.pickup(it.id, n), T.goto(idx(b.x, b.y, b.z | 0), true), { t: 'mixStow', b: b.id }]), claims: [[keyBld(b.id), 0], [keyItem(it.id), n]] };
    return n > 0;
  },
  make: (s, col, t) => t.plan,
  keyOf: (t) => t.key,
});
/** Is the standing order on (it is until someone turns it off)? */
export const rulesOf = (s) => { const r = mixRec(s); return { heal: !(r && r.noHeal) }; };
const healKey = (it) => { const key = mixIn(it), i = key && infoOf(key); return !!i && i.good && i.effects.some((e) => e.aspect === 'heal'); };
const poorly = (c) => !c.hp.dead && !c.away && (c.hp.down || (bleedRate(c) > 0 && c.hp.blood < ALCHF.hurtBlood * FIX)) && !fxOf(c, 'heal') && !isChanged(c);
const potionIds = (s) => { const k = itemOf('potion'), l = k && s.rt.idx && s.rt.idx.items ? s.rt.idx.items[k] : null; return l && l.length ? k : null; };
/** Doctor work: a healing potion to one who bleeds badly or lies down. It holds them; the wound is still to be tended. */
export const POTION_GIVER = Object.freeze({
  id: 'mixpotion', work: 'care', order: 0.2,
  board: (s) => alch2On() && !!potionIds(s) && boardOnce(s, 'care.mixpotion', (st) => rulesOf(st).heal && st.col.some(poorly)),
  candidates(s, col, k) {
    const out = [];
    if (!alch2On() || !potionIds(s) || !rulesOf(s).heal) return out;
    for (const p of s.col) { if (!poorly(p) || !openTarget(s, col, keyCol(p.id)) || !reachableFrom(s, col, colTile(p))) continue; out.push({ key: keyCol(p.id), id: p.id, d: distTo(s, col, colTile(p)) }); }
    return out.sort((a, b) => a.d - b.d || a.id - b.id).slice(0, k);
  },
  valid(s, col, t) {
    const p = colById(s, t.id), k = potionIds(s);
    const it = p && k && poorly(p) ? itemCands(s, { k, holder: col.id, minN: 1, pred: healKey }, colTile(col), (i) => reachableFrom(s, col, i), 1)[0] : null;
    if (!it) return false;
    t.plan = giveJob(col, p, it);
    return true;
  },
  make: (s, col, t) => t.plan,
  keyOf: (t) => t.key,
});
/** The job of fetching a potion and giving it to p (itself: drinking it). */
function giveJob(col, p, it, extra = {}) {
  const self = p.id === col.id && p.plain === undefined, toils = [goTo(it), T.pickup(it.id, 1)];
  if (!self) toils.push(T.goto(p.plain ? p.at : idx(tileOfW(p.x), tileOfW(p.y), p.z | 0), true));
  toils.push({ t: 'mixGive', k: extra.k || 'c', id: p.id });
  const claims = [[keyItem(it.id), 1]];
  if (!self && (extra.k || 'c') === 'c') claims.unshift([keyCol(p.id), 0]);
  return { job: makeJob('mixgive', self ? keyItem(it.id) : keyCol(p.id), toils, extra.forced ? { forced: true } : {}), claims };
}
function installJobs() {
  registerToil('stowMix', stowMix);
  registerToil('mixStow', (s, col, job, toil) => {
    const b = bldById(s, toil.b), c = inHand(col), r = mixRec(s);
    if (!b || !c || !r || mixIn(c) !== loadOf(s, b)) return NEXT;   // told otherwise on the way: endJob lays it down
    const m = magOf(s, b);
    if (m && mixIn(m[1]) === mixIn(c)) m[1].n += c.n;
    else { if (m) { put(s, m[1], b.x, b.y, { z: b.z | 0 }); r.mag.splice(r.mag.indexOf(m), 1); } r.mag.push([b.id, { ...c }]); }
    job.carry = null;
    return NEXT;
  });
  registerToil('mixGive', (s, col, job, toil) => {
    const t = refOf(s, [toil.k, toil.id]), c = inHand(col), key = mixIn(c);
    if (!t || deadRef(t) || !key) return NEXT;
    const p = t.k === 'g' ? at(t.e.at) : t.e;
    if ((col.z | 0) !== (p.z | 0) || cheb(tileOfW(col.x), tileOfW(col.y), tileOfW(p.x), tileOfW(p.y)) > 2) return 'notThere';
    if (useMix(s, key, { how: 'drink', by: { k: 'c', e: col }, target: t }).ok) { c.n -= 1; if (c.n <= 0) job.carry = null; if (toil.id !== col.id) awardXp(s, col, 'medicine', 40); }
    return NEXT;
  });
}

// ---- foes who brought one ------------------------------------------------------------------------------------------------------------------------
/** Has this hold made mixtures of its own (one lies in stock, or one was used)? */
export function hasMade(s) {
  const r = mixRec(s);
  if (r && r.own) return true;
  return ['potion', 'flask', 'coated', 'vessel'].some((d) => { const l = s.rt.idx && s.rt.idx.items && s.rt.idx.items[itemOf(d)]; return !!l && l.length > 0; });
}
/** A new raider may have a flask along (raiders.js addMember): people only, rarely, two in a raid at most. */
export function packFlask(s, r, f) {
  if (!alch2On()) return;
  const d = def('raider', f.kind);
  if (!d || (d.kind !== 'reaver' && d.kind !== 'gutterkin') || hash32((s.seed >>> 0) || 1, r.id, f.id, 'flask') % 100 >= ALCHF.raidPct || !hasMade(s)) return;
  if (s.foes.filter((g) => g.raid === r.id && g.st && g.st.mix).length >= ALCHF.raidMax) return;
  const key = ALCHF.raidKeys[hash32((s.seed >>> 0) || 1, r.id, f.id, 'which') % ALCHF.raidKeys.length];
  if (infoOf(key)) f.st.mix = [key, 1];
}
/** Every 20 ticks (alchfight.js): a foe with a flask throws it at our people, away from its own. */
export function foesThrow(s) {
  for (const f of s.foes) {
    if (!f.st || !f.st.mix || !live(s, f) || heldMix(f) || f.st.flee) continue;
    const [key] = f.st.mix, info = infoOf(key), r = reachOf(key, 'throw'), R = ALCHF.raidRange * TW;
    if (!info) { delete f.st.mix; continue; }
    let best = null, bd = Infinity;
    for (const c of s.col) {
      const d = d2(f, c);
      if (c.hp.dead || c.hp.down || heldMix(c) || (c.z | 0) !== (f.z | 0) || d > R * R || d >= bd || !sees(s, f, c) || hiddenMix(s, f, c)) continue;
      if (info.harms && s.foes.some((g) => live(s, g) && (g.z | 0) === (c.z | 0) && d2(g, c) <= ((r + 1) * TW) ** 2)) continue;
      bd = d; best = c;
    }
    if (best && useMix(s, key, { how: 'throw', by: { k: 'f', e: f }, target: { k: 'c', e: best } }).ok) delete f.st.mix;
  }
}
/** One who carried a flask is beaten: it lies there, and now and then the hold learns how it was made. */
function leaveFlask(s, f, x, y, z) {
  const key = f.st && f.st.mix && f.st.mix[0];
  if (!key) return;
  delete f.st.mix;
  put(s, { k: itemOf('flask'), m: key, q: 0, n: 1, hp: 100, age: 0, name: null, maker: null }, x, y, { z });
  if (hash32((s.seed >>> 0) || 1, f.id, 'recipe') % 100 < ALCHF.recipePct && askMix('learnMix', false, s, key, 'quiet')) {
    const who = (def('raider', f.kind) || { name: 'raider' }).name, v = { who, name: nameOf(key) };
    sendLetter(s, 'minor', { title: WD.recipeTitle.replace('{name}', v.name), text: WD.recipe.replace('{who}', `A ${who.toLowerCase()}`).replace('{name}', v.name), data: { k: 'mix', mix: key } });
  }
}
/** Someone died: what they carried falls, and nothing works on them any more. */
function onKill(s, v) {
  if (!v || !v.hp) return;
  const t = refOf(s, v);
  if (!t || (t.k !== 'c' && t.k !== 'f')) return;
  clearMix(s, t);
  if (t.k === 'c') { if (v.gear) { layDown(s, v, 'flask'); layDown(s, v, 'coat'); } } else leaveFlask(s, v, tileOfW(v.x), tileOfW(v.y), v.z | 0);
}
/** A foe was brought down alive (raiders.js downFoe): itself again, and its flask is ours. */
export function onDowned(s, f) { clearMix(s, { k: 'f', e: f }); leaveFlask(s, f, tileOfW(f.x), tileOfW(f.y), f.z | 0); }
/** An engine is gone: its store lies where it stood. */
function onRemoved(s, b) {
  const r = mixRec(s);
  if (!r || !b) return;
  const m = magOf(s, b);
  if (m) { r.mag.splice(r.mag.indexOf(m), 1); put(s, m[1], b.x, b.y, { z: b.z | 0 }); }
  if (r.load.some((e) => e[0] === b.id)) r.load = r.load.filter((e) => e[0] !== b.id);
}

// ---- commands --------------------------------------------------------------------------------------------------------------------------------------
const bad = (r) => ({ ok: false, reason: r.why });
function cmdUse(s, c) {
  if (!alch2On()) return bad(no('off'));
  const col = colById(s, c.colId), info = infoOf(c.key);
  if (!info || info.spoils) return bad(no('key'));
  if (c.how === 'throw') {
    const t = c.to ? refOf(s, c.to) : null, i = c.at ? idx(c.at.x, c.at.y, c.at.z | 0) : t ? voxOfPos(t.k === 'g' ? at(t.e.at) : t.e) : -1;
    if (i < 0) return bad(no('target'));
    const r = canThrow(s, col, c.key, i);
    if (!r.ok) return bad(r);
    const u = hurl(s, col, c.key, i, true);
    return u.ok ? { ok: true, id: u.id } : bad(u);
  }
  const why = askMix('whyNot', null, 'potion', c.key);
  if (why) return { ok: false, reason: why };
  const t = c.to ? refOf(s, c.to) : { k: 'c', e: col };
  if (!t || t.k === 'b' || deadRef(t)) return bad(no(t && t.k !== 'b' ? 'dead' : 'target'));
  // who brings it: colId, or somebody free when colId cannot get up
  const fit = (q) => !q.hp.dead && !q.hp.down && !q.breakState && !q.away && !heldMix(q);
  let who = fit(col) ? col : null;
  if (!who && t.e === col) for (const q of s.col) if (q !== col && fit(q) && !q.drafted && reachableFrom(s, q, colTile(col)) && (!who || d2(q, col) < d2(who, col))) who = q;
  if (!who) return bad(no(t.e === col ? 'nobody' : 'down'));
  const it = stackOf(s, who, itemOf('potion'), c.key);
  if (!it) return bad(no('none'));
  if (who.job) endJob(s, who, 'cancel');
  who.path = null;
  const p = giveJob(who, t.e, it, { k: t.k, forced: true });
  if (who.drafted) { installStandToil(); const i = colTile(who), a = at(i); p.job = makeJob('order', p.job.key, [...p.job.toils, STAND], { order: 'equip', hx: a.x, hy: a.y, foe: null, by: 'p' }); }
  return beginJob(s, who, p.job, p.claims) ? { ok: true, by: who.id } : bad(no('nobody'));
}
function cmdLoad(s, c) {
  if (!alch2On()) return bad(no('off'));
  const b = bldById(s, c.bId), way = engineWay(b), key = c.mix || null;
  if (!way) return bad(no('engine'));
  if (key) { const why = !infoOf(key) ? no('key').why : askMix('whyNot', null, way === 'siege' ? 'vessel' : 'coated', key); if (why) return { ok: false, reason: why }; }
  else if (!mixRec(s)) return { ok: true };
  const r = ensureMix(s), m = magOf(s, b);
  r.load = r.load.filter((e) => e[0] !== b.id);
  if (key) r.load.push([b.id, key]);
  if (m && mixIn(m[1]) !== key) { r.mag.splice(r.mag.indexOf(m), 1); put(s, m[1], b.x, b.y, { z: b.z | 0 }); }
  return { ok: true };
}
/** Commands, jobs, givers and hooks (idempotent; js/game/threat/index.js). */
export function installMixUse({ givers = true } = {}) {
  if ('mixUse' in COMMANDS) registerApplier('mixUse', cmdUse);
  if ('engineLoad' in COMMANDS) registerApplier('engineLoad', cmdLoad);
  if ('mixRule' in COMMANDS) registerApplier('mixRule', (s, c) => { if (!alch2On()) return bad(no('off')); const r = ensureMix(s); if (c.on) delete r.noHeal; else r.noHeal = 1; return { ok: true }; });
  installJobs();
  if (!BUS.kill.includes(onKill)) BUS.kill.unshift(onKill);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  if (givers) for (const g of [LOAD_GIVER, POTION_GIVER]) if (!BUS.workGivers.includes(g)) BUS.workGivers.push(g);
}

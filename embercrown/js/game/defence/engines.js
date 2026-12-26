// Siege engines (EMBERCROWN-CITY.md 8.2 Siege engines; step C9.4; owner H). Data: js/data/structures/defence.js SIEGE (G).
//
// The stonethrower and the bolt battery are worked engines. One fires only when it has its full crew and ammunition:
//   crew  SIEGE[def].crew drafted, standing colonists beside its footprint on its level (lowest ids first);
//   ammo  a stack of SIEGE[def].ammo (kind, and `mat` when the row names one), not forbidden and not claimed by others,
//         within ENGINE.ammoR tiles of the footprint on the engine's level. Each shot uses one unit of it.
// Every SIEGE[def].every ticks ((tick + 7 x building id) % every, as the ballista) a ready engine aims at the nearest
// live foe on its level within SIEGE[def].range tiles of its centre and at least ENGINE.minR (ties by foe id):
//   stonethrower  a lobbed stone (no line of sight needed): on a hit, every live foe within `splash` tiles (Chebyshev)
//                 of the target takes `dmg` blunt; a miss still spends the stone.
//   boltbattery   a fan of up to ENGINE.fan bolts at the nearest foes it sees (line of sight), one roll and `dmg` stab
//                 each; the volley spends one siege bolt.
// A hit rolls the best Archery of the crew (COMBAT.rangedHitPct + hitPerLvlPct a level, capped): the roll is hash32 of
// the tick, the engine and the foe (H29: no stream is drawn). Nothing is saved but the building.
//
// Expeditions (K, colony/expeditions.js): pickEngines(s, n, taken) names the done engines a squad of n can take along
// (crew go with it; an engine with no ammunition in stock stays home); each adds SIEGE[def].expo to the squad's strength.
// Field works (earthwork, sally port, murder hole, the Star Bastion) carry SIEGE[def].bulwark: fieldWorks(s) sums it
// for M's Bulwark score and a stronghold's defence (the murder hole's drop is B's, world/mechanisms.js).

import { W, H, tileOfW, cheb } from '../core/grid.js';
import { hash32 } from '../core/rand.js';
import { SIDE, footprint } from '../world/pass.js';
import { losClear } from '../systems/pathing.js';
import { awardXp, level } from '../people/skills.js';
import { stage2 } from '../people/defs.js';
import { damageFoe, raidById } from '../threat/raiders.js';
import { COMBAT } from '../threat/stats.js';
import { stacksOn, freeCount, take, totals } from '../work/items.js';
import { structDef } from '../world/defs.js';
import { SIEGE } from '../../data/structures/defence.js';
import { loadReady, takeLoad, fireLoad, boltOk, coatHit } from '../threat/mixuse.js';   // v0.10.3 THROW: vessels and coated bolts

export const SIEGE_DEFS = Object.freeze(['stonethrower', 'boltbattery']);
/** H's tuning: ammo reach in tiles, the closest a foe may be, bolts in a volley, stock shots a squad takes per engine. */
export const ENGINE = Object.freeze({ ammoR: 6, minR: 3, fan: 5, expShots: 6 });
const TW = 32;
const P = W * H;
export const isEngine = (b) => !!b && b.st === 'done' && SIEGE_DEFS.includes(b.def) && !!SIEGE[b.def];

const liveFoe = (s, f) => {
  if (!f || (f.st && f.st.down) || !(f.hp && f.hp.hp > 0)) return false;
  if (f.raid === null || f.raid === undefined) return true;
  const r = raidById(s, f.raid);
  return !!r && (r.stage === 'active' || r.stage === 'retreat');
};
function box(b) {
  const d = structDef(b.def), sz = (d && d.size) || [1, 1], r = b.rot | 0, w = r & 1 ? sz[1] : sz[0], h = r & 1 ? sz[0] : sz[1];
  return { x0: b.x, y0: b.y, x1: b.x + w - 1, y1: b.y + h - 1, cx: (b.x + (w >> 1)) * TW + (TW >> 1), cy: (b.y + (h >> 1)) * TW + (TW >> 1) };   // a tile centre (not a corner: LOS)
}
function beside(s, c, b) {
  const x = tileOfW(c.x), y = tileOfW(c.y);
  for (const i of footprint(s, b)) if (((i / P) | 0) === (c.z | 0) && cheb(x, y, i % W, ((i % P) / W) | 0) <= 1) return true;
  return false;
}
/** The crew at engine b now: drafted, standing colonists beside it, by id (at most the row's crew). */
export function crewOf(s, b) {
  const row = SIEGE[b.def], out = [];
  if (!row) return out;
  for (const c of s.col) {
    if (out.length >= row.crew) break;
    if (!c.drafted || c.hp.dead || c.hp.down || c.away) continue;
    if (crewHook && !crewHook(s, b, c)) continue;   // v0.8 MIL: with a defence plan, only its station crew
    if (beside(s, c, b)) out.push(c);
  }
  return out;
}
/** The first ammunition stack in reach of engine b (lowest tile, then lowest id), or null. */
export function ammoNear(s, b) {
  const row = SIEGE[b.def], a = row && row.ammo;
  if (!a) return null;
  const { x0, y0, x1, y1 } = box(b), z = b.z | 0, R = ENGINE.ammoR;
  for (let y = Math.max(0, y0 - R); y <= Math.min(H - 1, y1 + R); y++) {
    for (let x = Math.max(0, x0 - R); x <= Math.min(W - 1, x1 + R); x++) {
      for (const id of stacksOn(s, z * P + y * W + x)) {
        const it = s.items[id];
        if (!it || it.k !== a.k || (a.mat && it.m !== a.mat) || it.f) continue;
        if (freeCount(s, id) > 0) return it;
      }
    }
  }
  return null;
}
/** Why engine b cannot fire now (a short phrase for the peek), or null when it is ready. */
export function engineState(s, b) {
  const row = SIEGE[b.def];
  if (!row || !row.crew) return { ready: false, crew: 0, need: 0, ammo: false, why: 'not an engine' };
  const crew = crewOf(s, b).length, ammo = !!ammoNear(s, b) || !!loadReady(s, b);
  const why = b.st !== 'done' ? 'not finished' : crew < row.crew ? `needs ${row.crew} crew (${crew} at it)` : !ammo ? 'no ammunition in reach' : null;
  return { ready: !why, crew, need: row.crew, ammo, why };
}
const hitPct = (crew) => {
  let lv = 0;
  for (const c of crew) lv = Math.max(lv, level(c, 'archery') | 0);
  return Math.min(COMBAT.hitMaxPct, COMBAT.rangedHitPct + COMBAT.hitPerLvlPct * lv);
};
/** Fire engine b now if it can. Returns { fired, hit: [foe ids] }. */
export function fireEngine(s, b) {
  const row = SIEGE[b.def];
  if (!isEngine(b)) return { fired: false, hit: [] };
  const crew = crewOf(s, b);
  if (crew.length < row.crew) return { fired: false, hit: [] };
  const ammo = ammoNear(s, b), load = loadReady(s, b);   // v0.10.3: the mixture it was told to shoot, while there is some
  if (!ammo && !load) return { fired: false, hit: [] };
  const { cx, cy } = box(b), z = b.z | 0, R = row.range * TW, R0 = ENGINE.minR * TW, lob = b.def === 'stonethrower';
  const cand = [];
  for (const f of s.foes) {
    if ((f.z | 0) !== z || !liveFoe(s, f)) continue;
    const d = (f.x - cx) ** 2 + (f.y - cy) ** 2;
    if (d > R * R || d < R0 * R0) continue;
    if (!lob && !losClear(s, cx, cy, f.x, f.y, SIDE.HOS, 0, z)) continue;
    cand.push({ f, d });
  }
  if (!cand.length) return { fired: false, hit: [] };
  cand.sort((a, c) => a.d - c.d || a.f.id - c.f.id);
  const pct = hitPct(crew), op = crew[0], hit = [];
  if (load && lob) {   // v0.10.3: a vessel, where no friend stands; else a plain stone
    const ids = fireLoad(s, b, load, cand, crew, { x: cx, y: cy, z }, row, pct);
    if (ids) { awardXp(s, op, 'archery', COMBAT.xpPerSwing); return { fired: true, hit: ids, mix: load }; }
    if (!ammo) return { fired: false, hit: [] };
  }
  const coat = load && !lob && cand.slice(0, ENGINE.fan).some(({ f }) => boltOk(s, load, f)) && takeLoad(s, b, load) ? load : null;
  if (!coat) { if (!ammo) return { fired: false, hit: [] }; take(s, ammo.id, 1); }
  awardXp(s, op, 'archery', COMBAT.xpPerSwing);
  if (lob) {
    const t = cand[0].f;
    if (hash32(s.tick, b.id, t.id, 'eng') % 100 >= pct) return { fired: true, hit };
    const tx = tileOfW(t.x), ty = tileOfW(t.y);
    const under = s.foes.filter((f) => (f.z | 0) === z && liveFoe(s, f) && cheb(tileOfW(f.x), tileOfW(f.y), tx, ty) <= (row.splash | 0));
    for (const f of under) if (s.foes.includes(f) && liveFoe(s, f)) { damageFoe(s, f, row.dmg, 'blunt', op); hit.push(f.id); }
    return { fired: true, hit };
  }
  for (const { f } of cand.slice(0, ENGINE.fan)) {
    if (!s.foes.includes(f) || !liveFoe(s, f)) continue;
    if (hash32(s.tick, b.id, f.id, 'eng') % 100 >= pct) continue;
    damageFoe(s, f, row.dmg, 'stab', op);
    hit.push(f.id);
    if (coat && boltOk(s, coat, f)) coatHit(s, op, f, coat);
  }
  return coat ? { fired: true, hit, mix: coat } : { fired: true, hit };
}
/** Tick system (slot 'defence'). */
export function enginesSystem(s) {
  if (!stage2() || !s.foes.length) return;
  for (const b of s.bld) {
    if (!isEngine(b)) continue;
    if ((s.tick + 7 * b.id) % SIEGE[b.def].every !== 0) continue;
    fireEngine(s, b);
  }
}

// ---- expeditions and field works -------------------------------------------------------------------------------------
/**
 * The engines a squad of n people can take: done engines by id, not in `taken` (ids already out with another squad), while
 * the crew they need fits in the squad and the hold holds at least one shot of their ammunition. Returns [{ id, def, crew,
 * expo, ammo, shots }] (read only: the caller takes the shots from stock). `count(k)` is the stock of kind k (default: stockpiled).
 */
export function pickEngines(s, n, taken = [], count = (k) => totals(s, k)) {
  const out = [];
  let left = n | 0;
  const stock = {};
  for (const b of s.bld) {
    if (!isEngine(b) || taken.includes(b.id)) continue;
    const row = SIEGE[b.def], k = row.ammo && row.ammo.k;
    if (!row.expo || row.crew > left || !k) continue;
    if (stock[k] === undefined) stock[k] = count(k) | 0;
    if (stock[k] < 1) continue;
    const shots = Math.min(ENGINE.expShots, stock[k]);
    stock[k] -= shots;
    left -= row.crew;
    out.push({ id: b.id, def: b.def, crew: row.crew, expo: row.expo, ammo: k, shots });
  }
  return out;
}
/** The hold's field works: the sum of SIEGE[def].bulwark over done buildings (0 in a hold without any). */
export function fieldWorks(s) {
  let v = 0;
  for (const b of s.bld) if (b && b.st === 'done' && SIEGE[b.def] && SIEGE[b.def].bulwark) v += SIEGE[b.def].bulwark;
  return v;
}

// ---- v0.8 MIL (military depth) ----
// MIL2 (defence/plans.js crewOk): with any defence plan made, an engine is crewed only by members the raised plan stationed
// on it. The hook is null until installPlans binds it, and crewOk passes everyone while MIL2 is off.
let crewHook = null;
/** Bind the crew filter fn(s, b, c) -> bool (defence/plans.js). */
export function setCrewHook(fn) { crewHook = fn; }

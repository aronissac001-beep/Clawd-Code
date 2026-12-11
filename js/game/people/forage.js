// Starter aid (owner F; the STARVE step of EMBERCROWN-CITY.md 12): a hold the player founds from the title is fair to
// a player who has not learned fields yet.
//   s.colony.aid = { v: 1 }   a lazily created sub-record, written once at founding by the UI (app.js foundNew via
//                             starterAid). Holds without it (every old save, every bot and test hold that founds with
//                             setup.js foundColony directly) never forage and keep their hashes (12.1 legacy-hash rule).
//   Foraging                  hourly, while the stores hold less than NEEDS.forage.belowDays days of food for the
//                             living, the band marks the nearest ripe wild food plants (berry bushes, cloudberries,
//                             wild herbs that feed) around the hold centre for Harvest, up to NEEDS.forage.marks open
//                             marks in all. The marks are ordinary Harvest designations: the Grow work picks them and
//                             the berries are stored and eaten like any raw food. The player sees and can cancel them.
//   Firewood                  hourly, while the hold's fires (any finished fuelled light) hold under
//                             NEEDS.forage.woodDays days of fuel in place and in store (fuel.js fuelStockDays) and the
//                             stores under woodN free wood, the band marks the trees nearest the hold centre for Chop,
//                             up to NEEDS.forage.chop open Chop marks in all (ordinary Chop designations, as the Mark
//                             tool makes). A hold with no fire marks none.
//   No starter field          v0.6.2: a new hold gets no grow zone or field; growing is the player's to start (the
//                             food-days alert points at the Zones card). Instead starterAid sets down the watch's
//                             provisions by the hold centre: NEEDS.forage.prov = [item, days], that many days of food
//                             for the band, and wild food foraging carries it on. v0.7.1: the provisions are
//                             'provisions' (Founding stores, a few sacks, a day's food for one a unit): preserved, so
//                             the vermin incident never touches them (it took a fifth of the grain every ten days),
//                             slow to spoil and slower under a roof. A hold whose aid gave grain keeps it.
//   Spears                    starterAid also gives each unarmed colonist of the band a spear (NEEDS.forage.arms).
//   The band stands together   while hostiles are near (NEEDS.forage.draftR tiles of the hold centre or of a colonist
//                             on their feet) and the player has nobody drafted, the fit (not badly hurt, tainted, ill
//                             or in a break) draft themselves and guard the hold centre; the badly hurt stand down to be
//                             tended; all stand down once no hostile is within standR. Colonists the player drafts
//                             are never touched, and while the player has anyone drafted the band leaves the fight
//                             to them. s.colony.aid.dr: the ids the band drafted itself.
//   Binding wounds            a downed colonist on an aid hold binds one untended wound of their own every
//                             NEEDS.forage.bindH game hours (the worst bleeder first, tended NEEDS.forage.bindPct):
//                             a band all downed by pain alone, with nobody left to tend them, does not fall for it.
// Deterministic: plain scans in index order, no random draw.
import { idx, inB, DESIG, D } from '../core/grid.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { def, registry } from '../core/content.js';
import { applyCommand } from '../core/commands.js';
import { plantDef, isTreeCode } from '../world/defs.js';
import { fuelSpec, fuelStockDays, usesFuel } from '../world/fuel.js';
import { holdCentre, holdCentreBelow } from '../colony/centre.js';
import { isRipe } from '../world/plants.js';
import { setDesig } from '../work/windex.js';
import { spawn as spawnItem } from '../work/items.js';
import { setDrafted, draftVeto } from './draft.js';
import { TILE } from '../core/grid.js';

const F_ = () => { const b = registry().get('balance', 'needs'); return ((b && b.values) || {}).forage || {}; };
const DEF = Object.freeze({ belowDays: 3, marks: 10, r: 32, perDay: 33, prov: ['provisions', 40], draftR: 14, standR: 24, every: 60, hurtBlood: 60, arms: ['spear', 'iron', 2], bindH: 2, bindPct: 15, taintMax: 25, woodDays: 2, woodN: 12, chop: 6 });
const P = (k) => (F_()[k] !== undefined ? F_()[k] : DEF[k]);

/** Is the starter aid on for this hold? */
export const aidOn = (s) => !!(s.colony && s.colony.aid && s.colony.aid.v >= 1);

const living = (s) => s.col.filter((c) => c && c.hp && !c.hp.dead).length;
/** Days of food in the hold's unforbidden stacks for the living (raw and cooked alike). */
export function storeDays(s) {
  const n = living(s);
  if (!n) return 99;
  let pts = 0;
  for (const it of s.items) {
    if (!it || it.f) continue;
    const d = def('item', it.k);
    if (d && d.food && d.food.kind !== 'drink') pts += (d.food.nutr | 0) * it.n;
  }
  return pts / (P('perDay') * n);
}
/** The hold centre as { x, y, z } (the rings' middle; v0.6.2: there is no Hearth). */
export function centreOf(s) { const [x, y, z] = holdCentre(s); return { x, y, z }; }
/** A ripe wild plant on tile i whose yield is food (never a sown crop: fields are the player's). */
function wildFood(s, i) {
  const d = plantDef(s.L.plant[i]);
  if (!d || d.sow || (d.kind !== 'bush' && d.kind !== 'wild') || !d.yield) return false;
  const k = Object.keys(d.yield)[0], it = k && def('item', k);
  return !!(it && it.food && it.food.nutr > 0) && isRipe(s, i);
}
/** Open marks of one kind ('harvest' or 'chop') in the hold (any level). */
function openMarks(s, key = 'harvest', bit = DESIG.HARVEST) {
  const lists = s.rt && s.rt.idx && s.rt.idx.desig && s.rt.idx.desig[key];
  if (lists) { let n = 0; for (const l of lists) n += l ? l.length : 0; return n; }
  let n = 0; const ds = s.L.desig; for (let i = 0; i < ds.length; i++) if (ds[i] & bit) n++; return n;
}
/**
 * Mark up to `marks` open Harvest designations on the ripe wild food plants nearest the hold centre (ring by ring,
 * Chebyshev distance, then index order). Returns how many were marked now.
 */
export function forageMarks(s) {
  return ringMarks(s, P('marks') - openMarks(s), DESIG.HARVEST, (i) => wildFood(s, i));
}
/** Mark up to NEEDS.forage.chop open Chop designations on the trees nearest the hold centre. Returns how many now. */
export function firewoodMarks(s) {
  const tree = (i) => isTreeCode(s.L.plant[i]), b = centreOf(s);
  let room = P('chop') - openMarks(s, 'chop', DESIG.CHOP);
  let n = ringMarks(s, room, DESIG.CHOP, tree);
  // F-sim (H-play 2): a treeless centre level (tundra, ashlands) still has cave trees below or slopes above;
  // look on the other levels, nearest level first (up before down on a tie), the same ring round the centre.
  room -= n;
  if (!b || room <= 0) return n;
  const z0 = b.z | 0;
  for (let dz = 1; room > 0 && (z0 - dz >= 0 || z0 + dz < D); dz++) {
    for (const z of [z0 - dz, z0 + dz]) {
      if (z < 0 || z >= D || room <= 0) continue;
      const m = ringMarks(s, room, DESIG.CHOP, tree, z);
      n += m; room -= m;
    }
  }
  return n;
}
/** Free units of fuel kind k in the hold's unforbidden stacks. */
function storedFuel(s, k) { let n = 0; for (const it of s.items) if (it && !it.f && it.k === k && (it.holder === null || it.holder === undefined)) n += it.n; return n; }
/** The ring scan round the hold centre: set `bit` on up to `room` tiles that pass ok (no zone, not marked or forbidden). */
function ringMarks(s, room, bit, ok, zAt = null) {
  const b = centreOf(s);
  if (!b || room <= 0) return 0;
  const R = P('r'), z = zAt === null ? b.z | 0 : zAt, L = s.L;
  let n = 0;
  for (let r = 1; r <= R && room > 0; r++) {
    for (let y = b.y - r; y <= b.y + r && room > 0; y++) {
      const edge = y === b.y - r || y === b.y + r;
      for (let x = b.x - r; x <= b.x + r && room > 0; x += edge ? 1 : 2 * r) {
        if (!inB(x, y, z)) continue;
        const i = idx(x, y, z);
        if (L.desig[i] & (DESIG.HARVEST | DESIG.FORBID | DESIG.CHOP)) continue;
        if (L.zone && L.zone[i]) continue;
        if (!ok(i)) continue;
        setDesig(s, i, L.desig[i] | bit);
        room--; n++;
      }
    }
  }
  return n;
}
/** Tick system (slot 'needs'): once a game hour, on a hold with the aid, while the stores are low. */
export function forageSystem(s) {
  if (!aidOn(s) || s.tick % TICKS_PER_HOUR !== 37) return;
  if (storeDays(s) >= P('belowDays')) return;
  const n = forageMarks(s);
  if (n) s.colony.aid.foraged = (s.colony.aid.foraged | 0) + n;
}
/** Tick system (slot 'needs'): once a game hour, on a hold with the aid, while its fires and the wood stores are low. */
export function firewoodSystem(s) {
  if (!aidOn(s) || s.tick % TICKS_PER_HOUR !== 41) return;
  const b = s.bld.find((x) => usesFuel(s, x)), f = b ? fuelSpec(b) : null;
  if (!f || storedFuel(s, f.k) >= P('woodN') || fuelStockDays(s) >= P('woodDays')) return;
  const n = firewoodMarks(s);
  if (n) s.colony.aid.chopped = (s.colony.aid.chopped | 0) + n;
}

/**
 * The starter aid, once, at founding (app.js foundNew; never by the sim): s.colony.aid and the band's spears.
 * v0.6.2: no starter field (a player's hold starts with no grow zone); `name` is kept for the caller and unused.
 * Returns { field: 0 }.
 */
export function starterAid(s, { name = null } = {}) {
  if (!s || !s.colony || aidOn(s)) return { field: 0 };
  s.colony.aid = { v: 1, foraged: 0 };
  // the watch kept its spears: each unarmed colonist of the band starts with one (NEEDS.forage.arms)
  const arms = P('arms');
  if (arms && def('item', arms[0])) {
    for (const c of s.col) {
      if (!c || c.hp.dead) continue;
      const g = c.gear || (c.gear = { slots: {}, outfit: null });
      if (!g.slots) g.slots = {};
      if (!g.slots.weapon) g.slots.weapon = { k: arms[0], m: arms[1] || null, q: arms[2] | 0, n: 1, hp: 100, age: 0, name: null, maker: null };
      // the Worker outfit carries no weapons (outfit.js): the band keeps theirs under Any (the player may change it)
      if (g.slots.weapon && g.outfit === null && def('outfit', 'any')) g.outfit = 'any';
    }
  }
  // the watch's provisions (v0.6.2, in place of the starter field): prov[1] days of food for the band
  const prov = P('prov'), pd = prov && def('item', prov[0]), fd = pd && pd.food;
  if (fd && fd.nutr > 0 && (prov[1] | 0) > 0) {
    const n = Math.ceil(((prov[1] | 0) * P('perDay') * living(s)) / fd.nutr);
    const [x, y, z] = holdCentre(s);
    if (n > 0) { spawnItem(s, prov[0], null, 1, n, x - 3, y + 1, { z }); s.colony.aid.prov = n; }
  }
  return { field: 0 };
}

// ---- The band stands together ---------------------------------------------------------------------------------
const tileOf = (v) => Math.floor(v / TILE);
/** A hostile within r tiles of the hold centre or of a colonist on their feet (same level), or null. */
function foeNear(s, b, r) {
  for (const f of s.foes) {
    if (!f || (f.st && (f.st.down || f.st.flee))) continue;
    const fx = tileOf(f.x), fy = tileOf(f.y), fz = f.z | 0;
    if (b && fz === (b.z | 0) && Math.max(Math.abs(fx - b.x), Math.abs(fy - b.y)) <= r) return f;
    for (const c of s.col) if (c && !c.hp.dead && !c.hp.down && (c.z | 0) === fz && Math.max(Math.abs(fx - tileOf(c.x)), Math.abs(fy - tileOf(c.y))) <= r) return f;
  }
  return null;
}
/**
 * Not fit to be drafted: down, low on blood, badly ill, or tainted past NEEDS.forage.taintMax % (the taint spreads
 * about a third a day in one who is up, and falls only at rest: a band that stood guard all day against a lurking
 * husk turned). A bite or an infected wound does not keep one in bed while a beast is at the door (the headless
 * runs: wolves killed a bitten band resting in its beds). A drafted one stands down when low on blood or tainted.
 */
const tainted = (c) => (c.hp.taint | 0) >= P('taintMax') * 100;
const unfit = (c) => c.hp.blood < P('hurtBlood') * 100 || c.hp.down || tainted(c) || (!!c.hp.illness && (c.hp.illness.sev | 0) >= 2000);
/** Tick system (slot 'needs'): every NEEDS.forage.every ticks on a hold with the aid. */
export function bandDefence(s) {
  if (!aidOn(s) || s.tick % P('every') !== 11) return;
  const a = s.colony.aid, mine = a.dr || (a.dr = []);
  for (let k = mine.length - 1; k >= 0; k--) { const c = s.col.find((x) => x && x.id === mine[k]); if (!c || c.hp.dead || !c.drafted) mine.splice(k, 1); }
  if (s.col.some((c) => c && c.drafted && !c.hp.dead && !mine.includes(c.id))) return;   // the player is in command
  const b = centreOf(s);
  const f = foeNear(s, b, mine.length ? P('standR') : P('draftR'));
  if (!f) {
    for (const id of mine.splice(0)) { const c = s.col.find((x) => x && x.id === id); if (c) setDrafted(s, c, false); }
    return;
  }
  for (let k = mine.length - 1; k >= 0; k--) {
    const c = s.col.find((x) => x && x.id === mine[k]);
    if (c && (c.hp.down || c.hp.blood < P('hurtBlood') * 100 || tainted(c))) { setDrafted(s, c, false); mine.splice(k, 1); }
  }
  const add = [];
  for (const c of s.col) if (c && !c.drafted && !c.hp.dead && !draftVeto(s, c) && !unfit(c)) add.push(c.id);
  if (!add.length) return;
  add.sort((x, y) => x - y);
  for (const id of add) { const c = s.col.find((x) => x && x.id === id); if (setDrafted(s, c, true) === null && c.drafted) mine.push(id); }
  const ids = add.filter((id) => mine.includes(id));
  if (!ids.length) return;
  const [gx, gy, gz] = holdCentreBelow(s), at = { x: gx, y: gy, z: gz };
  const r = at ? applyCommand(s, { t: 'order', colIds: ids, kind: 'guard', target: at }) : null;
  if (!r || !r.ok) applyCommand(s, { t: 'order', colIds: ids, kind: 'hold' });
}

/** Tick system (slot 'health'): once every bindH game hours on a hold with the aid, each downed colonist binds one wound. */
export function bandBind(s) {
  if (!aidOn(s) || s.tick % (P('bindH') * TICKS_PER_HOUR) !== 23) return;
  for (const c of s.col) {
    if (!c || c.hp.dead || !c.hp.down) continue;
    let w = null;
    for (const x of c.hp.wounds) if (x.tended === 0 && (!w || x.bleed > w.bleed || (x.bleed === w.bleed && x.dmg > w.dmg))) w = x;
    if (w) w.tended = P('bindPct');
  }
}

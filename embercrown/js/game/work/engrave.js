// v0.8 ENG: Engrave (the Orders card; owner ENG). Every rule runs only while ENGRAVE2 is on (js/game/core/flags.js;
// tests and the debug URL ?engrave2=1 force it with setEngrave2). With it off the `engrave` command refuses, the giver
// has no target, no record is made and the room hook adds nothing, so every hold plays and hashes as before.
//
// The order: `engrave { rect, add }` sets the Engrave mark (DESIG.ENGRAVE, the old windex 'engrave' index) on the rock
// walls (TER.ROCK) and the floors (rough rock, TER.ROUGH with no floor laid, or the smoothed stone floor) of the
// rectangle on its level. The giver (Art; order 8): a worker goes to the tile (a floor: on it; a wall: the nearest
// open 4-neighbour, the miner's stand) and, if the rock is still rough, smooths it first (ENG2.smoothMin, Masonry XP:
// a floor becomes the smoothed floor, a wall face is listed in rec.sm), then carves (ENG2.engraveMin, Art XP).
// The old Stage 2.9b ENGRAVE_GIVER (givers/stone.js) reads the same mark but never has a target (no f_engraved floor).
//
// The engraving: quality rollQuality(max(Art, Masonry / 2)) on the 'main' stream (the only draw); the subject by
// hash32(seed, 'eng', voxel, day) from the hold's own story (Chronicle lines: the founding, deaths, artifacts,
// masterworks, raids thrown back, tier ups, research, tamings), the vale's legends (prehistoryOf: figures and tales,
// the world's chapter in a hold with history) or a pattern (js/data/engrave.js PATTERNS). Its words are made once and
// kept, so the peek card reads the same after the Chronicle folds: "An engraving of {subject}. {quality line}".
//
// Saved state (lazy: absent until the first smoothed wall or engraving):
//   s.colony.engr = { v: 1, list: [[voxel, q, text, day, colId, kind]], sm: [voxel] }
//   list sorted by voxel (kind 0 floor, 1 wall); sm the smoothed wall faces not yet engraved, sorted.
// A record is dropped when its tile changes under it (the wall mined, the floor replaced: onTileWrite).
//
// Effects: rooms (world/rooms.js ROOM_EXTRA): each engraved floor of a room and each engraved wall touching it (4-way)
// adds ENG2.beauty x the quality beauty percent and ENG2.value x the value percent; a smoothed wall face adds
// ENG2.smoothBeauty. Passers-by (slot 'colony', every ENG2.admireEvery ticks): a living colonist on or beside a Fine+
// engraving gets 'Admired a fine engraving' (Masterwork+: 'Admired a great engraving').

import { W, H, PLANE, TER, DESIG, DX4, DY4, idx, getBit } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { hash32 } from '../core/rand.js';
import { TICKS_PER_MIN, dayOf } from '../core/time.js';
import { ENGRAVE2 } from '../core/flags.js';
import { def } from '../core/content.js';
import { setFloor, onTileWrite } from '../world/terrain.js';
import { ROOM_EXTRA } from '../world/rooms.js';
import { T, makeJob, registerEffect, keyTile, keyId } from './jobs.js';
import { collect, standSpot, openTarget, setDesig, clearDesig, postedIn } from './windex.js';
import { smoothId } from './givers/stone.js';
import { rollQuality, skillLevel } from './quality.js';
import { colTile } from './reserve.js';
import { didDeed } from '../people/coldeeds.js';
import { addThought } from '../people/mood.js';
import { prehistoryOf } from '../colony/legends.js';
import { ENG2, PATTERNS, QUALITY_LINES, SUBJECTS } from '../../data/engrave.js';
import { talentQuality } from '../people/talents.js';   // v0.11.2: Chronicler

let FORCE = null, offWrite = null;
/** Is ENGRAVE2 on (the flag, or a test or debug override)? */
export const engrave2On = () => (FORCE === null ? ENGRAVE2 : FORCE);
/** Tests and ?engrave2=1: force on (true) or off (false); null follows the flag. */
export function setEngrave2(on) { FORCE = on === null || on === undefined ? null : !!on; if (engrave2On()) hookWrites(); }
if (typeof location !== 'undefined' && location && location.search) {
  try { const q = new URLSearchParams(location.search); if (q.get('engrave2') === '1') setEngrave2(true); } catch (_) { /* no URL */ }
}

export const KIND = Object.freeze({ FLOOR: 0, WALL: 1 });

// ---- the record --------------------------------------------------------------------------------------------
/** The record, or null (never created by a read). */
export const engrRec = (s) => (s && s.colony && s.colony.engr) || null;
function ensureRec(s) {
  hookWrites();
  if (!s.colony.engr) s.colony.engr = { v: 1, list: [], sm: [] };
  return s.colony.engr;
}
/** Every engraving: [[voxel, q, text, day, colId, kind]] sorted by voxel. */
export const engravingsOf = (s) => { const r = engrRec(s); return r ? r.list : []; };
function find(list, i) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m][0] < i) lo = m + 1; else hi = m; }
  return lo;
}
function findN(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; }
  return lo;
}
/** The engraving at voxel i as { i, q, text, day, by, kind }, or null. */
export function engravingAt(s, i) {
  const r = engrRec(s);
  if (!r || !r.list.length) return null;
  const k = find(r.list, i), e = r.list[k];
  return e && e[0] === i ? { i, q: e[1], text: e[2], day: e[3], by: e[4], kind: e[5] } : null;
}
/** Is the rock wall face at voxel i smoothed (or engraved)? */
export function wallSmoothed(s, i) {
  const r = engrRec(s);
  if (!r) return false;
  const k = findN(r.sm, i);
  if (r.sm[k] === i) return true;
  const e = engravingAt(s, i);
  return !!e && e.kind === KIND.WALL;
}

// ---- tiles ----------------------------------------------------------------------------------------------------
/** A rock face with an open, walkable 4-neighbour on its own level (a wall of the hold, not the inside of the massif). */
function onFace(s, i) {
  const w = s.rt.walkCost;
  if (!w) return false;
  const x = i % W, y = ((i % PLANE) / W) | 0;
  return (y > 0 && w[i - W] !== 0) || (y < H - 1 && w[i + W] !== 0) || (x > 0 && w[i - 1] !== 0) || (x < W - 1 && w[i + 1] !== 0);
}
/** What tile i is for the Engrave order: 'wall', 'rough' (a floor to smooth first), 'floor' (smoothed) or null. */
export function engraveKind(s, i) {
  const t = s.L.terrain[i], f = s.L.floor[i], sid = smoothId();
  if (t === TER.ROCK) return 'wall';
  if (s.rt.occ && s.rt.occ[i] >= 0) return null;
  if (t === TER.ROUGH && f === 0) return 'rough';
  if (sid > 0 && f === sid) return 'floor';
  return null;
}
/** Can tile i be marked to engrave (the command)? Seen by the hold, not engraved yet, and a wall only where it faces open floor. */
export function engraveFits(s, i) {
  const k = engraveKind(s, i);
  if (!k || engravingAt(s, i) || !getBit(s.L.fog, i)) return false;
  return k !== 'wall' || onFace(s, i);
}
/** Does tile i still need its rough rock smoothed before carving? */
export function needsSmooth(s, i) {
  const k = engraveKind(s, i);
  return k === 'rough' || (k === 'wall' && !wallSmoothed(s, i));
}

// ---- the command ----------------------------------------------------------------------------------------------
function rectZ(r) { return Number.isInteger(r.z) ? r.z : 0; }
function engraveCmd(s, c) {
  if (!engrave2On()) return { ok: false, reason: 'engraving comes in a later update' };
  const r = c.rect, z = rectZ(r);
  const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y, z), v = s.L.desig[i];
    if (c.add) { if (!(v & DESIG.ENGRAVE) && engraveFits(s, i) && setDesig(s, i, v | DESIG.ENGRAVE)) n++; }
    else if (v & DESIG.ENGRAVE) { setDesig(s, i, v & ~DESIG.ENGRAVE); n++; }
  }
  if (!n) return { ok: false, reason: c.add ? 'nothing to engrave there: rock walls and stone floors of the hold only' : 'nothing to remove' };
  return { ok: true, n };
}

// ---- the giver --------------------------------------------------------------------------------------------------
function target(s, col, i) {
  const v = s.L.desig[i];
  if (!(v & DESIG.ENGRAVE) || (v & DESIG.FORBID)) return null;
  const k = engraveKind(s, i);
  if (!k || engravingAt(s, i)) return null;
  if (k === 'wall' && !onFace(s, i)) return null;
  if (!openTarget(s, col, keyTile(i))) return null;
  const st = k === 'wall' ? standSpot(s, col, [i]) : standSpot(s, col, [i], { onTarget: true });
  return st.i < 0 ? null : { key: keyTile(i), i, stand: st.i, d: st.d };
}
export const ENGRAVE2_GIVER = Object.freeze({
  id: 'engrave2', work: 'art', order: 8,
  board: (s) => engrave2On() && postedIn(s.rt.idx.desig.engrave) > 0,
  candidates(s, col, k) { if (!engrave2On()) return []; const d = s.rt.idx.desig.engrave; return d ? collect(s, col, d, (i) => target(s, col, i), k) : []; },
  valid(s, col, t) { return engrave2On() && !!target(s, col, t.i); },
  make(s, col, t) {
    const key = keyTile(t.i), toils = [T.goto(t.stand)];
    if (needsSmooth(s, t.i)) toils.push(T.work(ENG2.smoothMin * TICKS_PER_MIN, { sk: 'masonry', fx: 'eng2smooth', key }));
    toils.push(T.work(ENG2.engraveMin * TICKS_PER_MIN, { sk: 'art', fx: 'eng2carve', key }));
    return { job: makeJob('engrave2', key, toils), claims: [[key, 0]] };
  },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { if (!engrave2On() || !tg || tg.x === undefined) return null; return target(s, col, idx(tg.x, tg.y, tg.z | 0)); },
});

/** Smooth the rough rock at i (the effect, also for tests). */
export function smoothForEngrave(s, col, i) {
  const k = engraveKind(s, i);
  if (k === 'rough') {
    if (smoothId() <= 0) return false;
    setFloor(s, i, smoothId());
    if (s.L.desig[i] & DESIG.SMOOTH) clearDesig(s, i, DESIG.SMOOTH);
  } else if (k === 'wall') {
    const r = ensureRec(s), j = findN(r.sm, i);
    if (r.sm[j] !== i) r.sm.splice(j, 0, i);
  } else return k === 'floor';
  if (col) didDeed(s, col, 'stone_worked');
  return true;
}

// ---- subjects ---------------------------------------------------------------------------------------------------
const fill = (t, a) => t.replace(/\{(\w+)\}/g, (m, k) => (a && a[k] !== undefined && a[k] !== null && a[k] !== '' ? String(a[k]) : 'someone'));
const lowerFirst = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
// v0.9.0 W7-SHIP: a tale that starts with a name keeps its capital ("Thulrak the Ember Crawler went..."); only a common
// first word is lowered ("The war..." reads "an old tale: the war...")
const COMMON_START = new Set(['the', 'a', 'an', 'in', 'on', 'at', 'when', 'once', 'after', 'before', 'long', 'for', 'there', 'it', 'two', 'three', 'many', 'some', 'all']);
const taleStart = (t) => { const w = String(t || '').split(/[\s,]/)[0].toLowerCase(); return COMMON_START.has(w) ? lowerFirst(t) : t; };
const noStop = (t) => String(t || '').replace(/[.\s]+$/, '');
/** The hold's own story as subject phrases, oldest first (from the Chronicle). */
export function holdSubjects(s) {
  const out = [], hold = s.name || 'the hold';
  for (const e of s.chron || []) {
    const a = e[3] || {};
    switch (e[2]) {
      case 'chron_founded': out.push(['founded', fill(SUBJECTS.founded, { hold: a.hold || hold, season: a.season || 'the thaw' })]); break;
      case 'chron_death': if (a.name) out.push(['death', fill(SUBJECTS.death, { name: a.name, cause: a.cause || 'unknown causes' })]); break;
      case 'chron_artifact': if (a.item) out.push(['artifact', fill(SUBJECTS.artifact, { item: a.item, maker: a.maker })]); break;
      case 'chron_masterwork': if (a.item) out.push(['masterwork', fill(SUBJECTS.masterwork, { maker: a.maker, item: lowerFirst(a.item) })]); break;
      case 'chron_raid': out.push(['raid', fill(SUBJECTS.raid, { hold })]); break;
      case 'chron_tier': if (a.name) out.push(['tier', fill(SUBJECTS.tier, { hold, name: lowerFirst(a.name) })]); break;
      case 'chron_research': if (a.name) out.push(['research', fill(SUBJECTS.research, { hold, name: lowerFirst(a.name) })]); break;
      case 'chron_tamed': if (a.tamer && a.kind) out.push(['tamed', fill(SUBJECTS.tamed, { tamer: a.tamer, kind: String(a.kind).replace(/_/g, ' ') })]); break;
      // v0.9.0 W7-SHIP: fishing feats (work/fishing.js fishFeat)
      case 'chron_fish_first': if (a.fisher && a.fish) out.push(['fish', fill(SUBJECTS.fish, { fisher: a.fisher, fish: lowerFirst(a.fish), hold })]); break;
      case 'chron_fish_many': if (a.n) out.push(['fishmany', fill(SUBJECTS.fishmany, { n: a.n, hold })]); break;
      default: break;
    }
  }
  return out;
}
/** The vale's legends as subject phrases: figures, then tales. */
export function legendSubjects(s) {
  const out = [];
  let pre = null;
  try { pre = prehistoryOf(s); } catch (_) { pre = null; }
  if (!pre) return out;
  for (const f of pre.figures || []) if (f && f.name) out.push(['figure', fill(SUBJECTS.figure, { name: f.name, title: lowerFirst(f.title || 'of old') })]);
  for (const e of pre.events || []) if (e && e.text) out.push(['tale', fill(SUBJECTS.tale, { text: taleStart(noStop(e.text)) })]);
  return out;
}
const seedKey = (s) => (typeof s.seed === 'number' ? s.seed >>> 0 : String(s.seed));
/**
 * The subject of an engraving at voxel i carved on game day `day`: [source, phrase]. Pure (hash32 only): the same hold
 * state, voxel and day give the same subject.
 */
export function subjectFor(s, i, day) {
  const h = hash32(seedKey(s), 'eng', i, day), roll = h % 100, pick = (a) => a[(h >>> 8) % a.length];
  if (roll >= ENG2.patternPct) {
    const hold = holdSubjects(s), leg = legendSubjects(s);
    const wantLegend = hold.length === 0 || ((h >>> 4) % 100) < ENG2.legendPct;
    if (wantLegend && leg.length) return pick(leg);
    if (hold.length) return pick(hold);
    if (leg.length) return pick(leg);
  }
  return ['pattern', pick(PATTERNS)];
}
/** The plain words of an engraving: "An engraving of {subject}. {quality line}" */
export const engravingText = (phrase, q) => `An engraving of ${phrase}. ${QUALITY_LINES[Math.max(0, Math.min(5, q | 0))]}`;

/** Carve the engraving at i (the effect, also for tests): the record, the mark cleared, the deeds. Returns it or null. */
export function carveEngraving(s, col, i) {
  const k = engraveKind(s, i);
  if (!k || k === 'rough' || engravingAt(s, i)) return null;
  const lvl = col ? Math.max(skillLevel(col, 'art'), skillLevel(col, 'masonry') >> 1) : 0;
  const q = talentQuality(s, col, 'engraving', rollQuality(s, lvl), () => rollQuality(s, lvl));   // v0.11.2: a Chronicler's second try
  const day = dayOf(s.tick), [, phrase] = subjectFor(s, i, day);
  const r = ensureRec(s), text = engravingText(phrase, q), kind = k === 'wall' ? KIND.WALL : KIND.FLOOR;
  r.list.splice(find(r.list, i), 0, [i, q, text, day, col ? col.id : -1, kind]);
  const j = findN(r.sm, i);
  if (r.sm[j] === i) r.sm.splice(j, 1);
  if (s.L.desig[i] & DESIG.ENGRAVE) clearDesig(s, i, DESIG.ENGRAVE);
  if (col) { didDeed(s, col, 'stone_worked'); didDeed(s, col, 'walls_engraved'); }
  return engravingAt(s, i);
}
registerEffect('eng2smooth', (s, col, job) => (smoothForEngrave(s, col, keyId(job.target)) ? undefined : 'targetGone'));
registerEffect('eng2carve', (s, col, job) => (carveEngraving(s, col, keyId(job.target)) ? undefined : 'targetGone'));

// ---- the tile changing under a record -----------------------------------------------------------------------
// The hook is put in only once the rule is on (or a record is made), so a hold with ENGRAVE2 off pays nothing per write.
// v0.9.1: a 'solid' hook (terrain and floor writes only: the fog's many 'known' writes never call it), and it returns
// at once while the hold has no engraving and no smoothed wall face
function hookWrites() { if (!offWrite) offWrite = onTileWrite(onWrite, { solid: true }); }
function onWrite(s, i) {
  const r = s.colony && s.colony.engr;
  if (!r || (!r.list.length && !r.sm.length)) return;
  const t = s.L.terrain[i];
  const j = findN(r.sm, i);
  if (r.sm[j] === i && t !== TER.ROCK) r.sm.splice(j, 1);
  const k = find(r.list, i), e = r.list[k];
  if (!e || e[0] !== i) return;
  const sid = smoothId();
  const keep = e[5] === KIND.WALL ? t === TER.ROCK : t !== TER.ROCK && sid > 0 && s.L.floor[i] === sid;
  if (!keep) r.list.splice(k, 1);
}

// ---- rooms -----------------------------------------------------------------------------------------------------
const QIDS = Object.freeze(['crude', 'plain', 'fine', 'superior', 'masterwork', 'legendary']);
const qPct = (q, field) => { const d = def('quality', QIDS[Math.max(0, Math.min(5, q | 0))]); return d ? d[field] | 0 : 100; };
/** Beauty of one engraving (integer). */
export const engravingBeauty = (q) => Math.max(1, Math.floor((ENG2.beauty * qPct(q, 'beauty')) / 100));
/** Wealth x10 of one engraving. */
export const engravingWealth10 = (q) => Math.floor((ENG2.value * 10 * qPct(q, 'value')) / 100);
const touches = (s, a, id, i) => {
  const x = i % W, y = ((i % PLANE) / W) | 0;
  for (let k = 0; k < 4; k++) {
    const nx = x + DX4[k], ny = y + DY4[k];
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    if (a[i - x - y * W + ny * W + nx] === id) return true;
  }
  return false;
};
/** The room hook: engraved floors in room `id` and engraved or smoothed walls touching it. */
export function roomEngravings(s, rec, id) {
  const r = engrRec(s);
  if (!r || (!r.list.length && !r.sm.length)) return null;
  const a = s.rt.room, z = rec.z | 0, b0 = z * PLANE;
  let beauty = 0, wealth10 = 0;
  const inBox = (i) => {
    if (i < b0 || i >= b0 + PLANE) return false;
    const p = i - b0, x = p % W, y = (p / W) | 0;
    return x >= rec.x0 - 1 && x <= rec.x1 + 1 && y >= rec.y0 - 1 && y <= rec.y1 + 1;
  };
  for (let k = find(r.list, b0); k < r.list.length && r.list[k][0] < b0 + PLANE; k++) {
    const e = r.list[k], i = e[0];
    if (!inBox(i)) continue;
    if (e[5] === KIND.FLOOR ? a[i] === id : touches(s, a, id, i)) { beauty += engravingBeauty(e[1]); wealth10 += engravingWealth10(e[1]); }
  }
  for (let k = findN(r.sm, b0); k < r.sm.length && r.sm[k] < b0 + PLANE; k++) {
    const i = r.sm[k];
    if (inBox(i) && touches(s, a, id, i)) beauty += ENG2.smoothBeauty;
  }
  return beauty || wealth10 ? { beauty, wealth10 } : null;
}

// ---- passers-by ------------------------------------------------------------------------------------------------
/** The best engraving quality on or 4-beside voxel i (-1 for none). */
export function bestEngravingNear(s, i) {
  const r = engrRec(s);
  if (!r || !r.list.length) return -1;
  let best = -1;
  const look = (j) => { const k = find(r.list, j), e = r.list[k]; if (e && e[0] === j && e[1] > best) best = e[1]; };
  look(i);
  const x = i % W, y = ((i % PLANE) / W) | 0;
  if (y > 0) look(i - W);
  if (y < H - 1) look(i + W);
  if (x > 0) look(i - 1);
  if (x < W - 1) look(i + 1);
  return best;
}
/** The admire tick (slot 'colony'): quiet with no engraving. */
export function engraveTick(s) {
  if (s.tick % ENG2.admireEvery !== 0) return;
  const r = engrRec(s);
  if (!r || !r.list.length) return;
  for (const col of s.col) {
    if (!col || (col.hp && col.hp.dead)) continue;
    const q = bestEngravingNear(s, colTile(col));
    if (q < ENG2.admireMin) continue;
    addThought(s, col, q >= ENG2.greatMin ? 'admired_engraving_great' : 'admired_engraving');
  }
}

/** Install (work/index.js installWork): the command, the giver, the room hook, the tile hook and the admire tick. */
export function installEngrave({ giver = true } = {}) {
  registerApplier('engrave', engraveCmd);
  if (giver && !BUS.workGivers.includes(ENGRAVE2_GIVER)) BUS.workGivers.push(ENGRAVE2_GIVER);
  ROOM_EXTRA.fn = roomEngravings;
  if (engrave2On()) hookWrites();
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'engrave2')) registerSystem('colony', 'engrave2', engraveTick);
}

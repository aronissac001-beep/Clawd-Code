// Relationships (light; doc 4.7). Owner F. Provisional API; chats arrive in Stage 2.
//
// s.rel (C2) maps a pair key to [op, kind]: key = a x 65536 + b (state v6; v5 was a x 1024 + b) with a < b (colonist ids), stored
// as an object key (a string in JSON). op -100..100; kind null | 'kin' | 'friend' | 'rival' |
// 'lover' | 'spouse'. friend and rival follow op (>= 40, <= -40); kin, lover and spouse are set
// by events and kept. Sim code never takes an order from s.rel's keys: lists go over s.col in id order (C2.1's
// lovers and weddings read s.rel as an index, then sort the pairs back into s.col order).

import { PAIR_SPAN as SCHEMA_PAIR_SPAN, PAIR_SPAN_V5 } from '../core/schema.js';
import { FIX } from '../core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { PEOPLE, stage2, traitFlag } from './defs.js';
import { ensurePeople, putKey, getKey, peopleRec, hash3, emitIf } from './peoplerec.js';
import { satisfy } from './needs.js';
import { addThought } from './mood.js';
import { roomInfo } from '../world/rooms.js';
import { chatPct } from './personality.js';
import { p2Of, ancOf } from './needs.js';
import { ETHIC_AXES } from '../../data/realm/ethics.js';

export const REL_KINDS = Object.freeze(['kin', 'friend', 'rival', 'lover', 'spouse']);
export const FRIEND_OP = 40, RIVAL_OP = -40, PAIR_SPAN = SCHEMA_PAIR_SPAN;   // state v6: 2^16 (core/schema.js)
/** The v5 pair key (a x 1024 + b), kept only as a hash input so seeded rolls do not move (12.1). */
export const pairSeedKey = (a, b) => (a < b ? a * PAIR_SPAN_V5 + b : b * PAIR_SPAN_V5 + a);

export const pairKey = (a, b) => (a < b ? a * PAIR_SPAN + b : b * PAIR_SPAN + a);
export function relation(s, a, b) { return s.rel[pairKey(a, b)] || null; }
export const opinion = (s, a, b) => { const r = relation(s, a, b); return r ? r[0] : 0; };
export const kindOf = (s, a, b) => { const r = relation(s, a, b); return r ? r[1] : null; };

const derived = (op, kind) => (kind === 'kin' || kind === 'lover' || kind === 'spouse' ? kind : op >= FRIEND_OP ? 'friend' : op <= RIVAL_OP ? 'rival' : null);

/** Change the pair's opinion by d (clamped), updating friend / rival. Returns the new opinion. */
export function addOpinion(s, a, b, d) {
  if (a === b) return 0;
  const k = pairKey(a, b);
  const r = s.rel[k] || [0, null];
  const op = Math.max(-100, Math.min(100, r[0] + d));
  const kind = derived(op, r[1]);
  if (op === 0 && kind === null) delete s.rel[k]; else s.rel[k] = [op, kind];
  return op;
}
/** Set a lasting kind (kin, lover, spouse); null clears it back to the opinion-derived kind. */
export function setKind(s, a, b, kind) {
  const k = pairKey(a, b);
  const r = s.rel[k] || [0, null];
  s.rel[k] = [r[0], kind === null ? derived(r[0], null) : kind];
}

/** The colonist's n strongest relations as [[otherId, op, kind]], by |op| then id (the Social tab). */
export function strongest(s, colId, n = 5) {
  const out = [];
  for (const c of s.col) {
    if (c.id === colId) continue;
    const r = relation(s, colId, c.id);
    if (r) out.push([c.id, r[0], r[1]]);
  }
  out.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]) || x[0] - y[0]);
  return out.slice(0, n);
}

/** Drop every relation of a colonist who left the colony for good (not on death: grief needs them). */
export function forget(s, colId) {
  if (TALK_HOOK && TALK_HOOK.on()) TALK_HOOK.forget(s, colId);   // v0.8 SOC: their pairs' last words go too
  for (const c of s.col) if (c.id !== colId) delete s.rel[pairKey(colId, c.id)];
}

// ---- Chats, lovers and loneliness (Stage 2) ------------------------------------------------------------------
// Every game hour each colonist (staggered by id over the hour) who is at joy or eating looks for
// another within PEOPLE.social.chatR tiles who is too (lowest id first); with chatPermille they chat:
// the pair's opinion moves opMin..opMax (a hash of the pair and the tick), x1.5 when either is Kind,
// +1 for a shared ancestry, +1 for a shared passion, -5 for each Abrasive one; both gain PEOPLE.joy.chat
// joy (twice for friends; Loners get none) and "A good talk" when it went well; both chat times are
// saved (s.colony.people.chat) for "Lonely" (3 days without one, mood.js). Once a day at midnight a
// pair at opinion >= loverOp, neither with a lover, may fall in love (loverPermille).
// W4.2 (EMBERCROWN-WORLD.md 4.2 "Mixed holds"): the peoples' `relations` offsets add to every chat (each side's
// offset toward the other's people); once a day, a pair whose peoples' ethics differ by CLASH_GAP or more on an axis
// has a CLASH_PCT % chance (hashed) of a clash of custom when an act offends on that axis (either carries the
// offend_<axis> thought): both take "A clash of custom", the opinion falls CLASH_OP, and a 'clash' event goes out.

const SO = PEOPLE.social;
const social = (col) => !!col.job && (col.job.type === 'joy' || col.job.type === 'eat') && !col.hp.dead && !col.hp.down;
/** The peoples' opinion offset of a pair (each side's `relations` toward the other's people; 4.3). */
export function relOffset(a, b) {
  let d = 0;
  if (p2Of(a)) d += ancOf(a, 'relations')[b.anc] | 0;
  if (p2Of(b)) d += ancOf(b, 'relations')[a.anc] | 0;
  return d;
}
export const CLASH_GAP = 3, CLASH_PCT = 5, CLASH_OP = -10;
/** The first ethic axis on which a and b's peoples differ by CLASH_GAP+ and an act offends now, or -1. */
export function clashAxis(a, b) {
  if (!p2Of(a) || !p2Of(b)) return -1;
  const ea = ancOf(a, 'ethic'), eb = ancOf(b, 'ethic');
  for (let k = 0; k < ETHIC_AXES.length; k++) {
    if (Math.abs((ea[k] | 0) - (eb[k] | 0)) < CLASH_GAP) continue;
    const t = 'offend_' + ETHIC_AXES[k];
    if (a.thoughts.some((x) => x[0] === t) || b.thoughts.some((x) => x[0] === t)) return k;
  }
  return -1;
}
/** The ethic axes on which the colonist carries an offend_<axis> thought, as a bitmask (C2.1: clashes' fast skip). */
function offendMask(c) {
  let m = 0;
  for (const x of c.thoughts) {
    const id = x[0];
    if (typeof id !== 'string' || !id.startsWith('offend_')) continue;
    const k = ETHIC_AXES.indexOf(id.slice(7));
    if (k >= 0) m |= 1 << k;
  }
  return m;
}
/**
 * Once a day: the clashes of custom of a mixed hold. Returns how many. C2.1 (EMBERCROWN-CITY.md 3.3 #1): a pair
 * where neither carries an offend_ thought has no clash axis (clashAxis returns -1), so it is skipped without the
 * ethic lookups; the pairs, their order and every roll are the brute-force loop's.
 */
export function clashes(s) {
  let n = 0;
  const cs = s.col, mask = new Array(cs.length);
  for (let i = 0; i < cs.length; i++) mask[i] = cs[i].hp.dead ? 0 : offendMask(cs[i]);
  let hot = [];                                     // the indices with an offend_ thought, in s.col order
  const reHot = () => { hot = []; for (let i = 0; i < cs.length; i++) if (mask[i]) hot.push(i); };
  reHot();
  if (!hot.length) return 0;
  // the next j after j to look at: every index while a has an offend_ thought, else only the hot ones
  const next = (i, j) => { if (mask[i]) return j + 1; for (const h of hot) if (h > j) return h; return cs.length; };
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i];
    if (a.hp.dead || !p2Of(a)) continue;
    for (let j = next(i, -1); j < cs.length; j = next(i, j)) {
      const b = cs[j];
      if (b.id <= a.id || b.hp.dead || !(mask[i] | mask[j])) continue;
      const k = clashAxis(a, b);
      if (k < 0 || hash3(a.id, b.id, s.tick ^ 0xc1a5) % 100 >= CLASH_PCT) continue;
      addOpinion(s, a.id, b.id, CLASH_OP);
      addThought(s, a, 'clash_of_custom'); addThought(s, b, 'clash_of_custom');
      emitIf(s, 'clash', { a: a.id, b: b.id, axis: ETHIC_AXES[k] });
      n++;
      mask[i] = offendMask(a); mask[j] = offendMask(b); reHot();   // a thought hook may have changed them
    }
  }
  return n;
}
// ---- v0.8 SOC (talk and thoughts): people/talk.js installTalk sets { on, tick, forget } (a hook, so social.js does not
// import talk.js and change the module order); with TALK2 on its talks replace the hourly chat below.
let TALK_HOOK = null;
export function setTalkHook(h) { TALK_HOOK = h || null; }
// City 5.4: the circles' rivalry opinion cost, set by city/index.js installCity (a hook, so people/ does
// not import city/ and close an import cycle). It only applies once s.colony.polity exists.
let rivalOpinionFn = null;
export function setRivalOpinion(fn) { rivalOpinionFn = fn; }

/** One chat between colonists a and b. Returns the opinion change. */
export function chat(s, a, b) {
  const h = hash3(Math.min(a.id, b.id), Math.max(a.id, b.id), s.tick);
  let d = SO.opMin + (h % (SO.opMax - SO.opMin + 1));
  if (traitFlag(a, 'mood.kind') || traitFlag(b, 'mood.kind')) d = Math.floor((d * SO.kindPct) / 100);
  if (a.anc === b.anc) d += SO.sameAnc;
  d += relOffset(a, b);
  for (let i = 0; i < a.sk.length; i++) if (a.sk[i][2] > 0 && b.sk[i][2] > 0) { d += SO.samePassion; break; }
  // an Abrasive tongue: the talk never helps, and each Abrasive one costs SO.abrasive (-5)
  const abr = (traitFlag(a, 'mood.abrasive') ? 1 : 0) + (traitFlag(b, 'mood.abrasive') ? 1 : 0);
  if (abr) d = Math.min(d, 0) + SO.abrasive * abr;
  if (rivalOpinionFn && s.colony.polity) d -= rivalOpinionFn(s, a.id, b.id);
  const op = addOpinion(s, a.id, b.id, d);
  const joy = PEOPLE.joy.chat * FIX * (op >= FRIEND_OP ? 2 : 1);
  for (const c of [a, b]) {
    if (!traitFlag(c, 'mood.loner')) satisfy(c, 'joy', joy);
    if (d > 0) addThought(s, c, 'chat_good');
    putKey(ensurePeople(s).chat, [c.id, s.tick]);
  }
  return d;
}
/** Ticks since the colonist's last chat (since arrival when never: the record's absence counts from 0). */
export function sinceChat(s, col) { const e = getKey(peopleRec(s).chat, col.id); return s.tick - (e ? e[1] : 0); }

/** Tick system (slot 'social'): chats (hourly per colonist), lovers (daily). */
export function socialSystem(s) {
  if (!stage2()) return;
  // ---- v0.8 SOC (talk and thoughts): with TALK2 the talks of people/talk.js take the old chat's place ----
  const talkOn = !!TALK_HOOK && TALK_HOOK.on();
  if (talkOn) TALK_HOOK.tick(s);
  const slot = s.tick % TICKS_PER_HOUR;
  const R = SO.chatR * 32;
  if (!talkOn) for (const a of s.col) {
    if ((a.id * 37) % TICKS_PER_HOUR !== slot || !social(a)) continue;
    for (const b of s.col) {
      if (b === a || !social(b) || Math.abs(a.x - b.x) > R || Math.abs(a.y - b.y) > R) continue;
      // Z2 (3.2): Sociability scales the chance, x(1 + 0.15 f) of the one who starts the talk
      if (hash3(a.id, b.id, s.tick) % 1000 < Math.floor((SO.chatPermille * chatPct(s, a)) / 100)) chat(s, a, b);
      break;
    }
  }
  if (s.tick % TICKS_PER_DAY !== 0) return;
  // v0.8.8: the pairs of s.rel are read once for the midnight (lovers, then weddings re-reading each pair's live
  // opinion and kind): with talk more frequent a hold keeps more relations, and building the list twice cost the most
  DAY_PAIRS = { s, tick: s.tick, col: s.col, n: s.col.length, at: null, pairs: null };
  try {
    DAY.lovers(s);
    DAY.clashes(s);
    DAY.weddings(s);
  } finally { DAY_PAIRS = null; }
}
let DAY_PAIRS = null;
/** The midnight's shared relPairs (with each pair's s.rel key last), or a fresh list outside socialSystem's midnight. */
function dayPairs(s) {
  const d = DAY_PAIRS;
  if (!d || d.s !== s || d.tick !== s.tick || d.col !== s.col || d.n !== s.col.length) { const at = colIndex(s); return { at, pairs: relPairs(s, at, true), shared: false }; }
  if (!d.pairs) { d.at = colIndex(s); d.pairs = relPairs(s, d.at, true); }
  return { at: d.at, pairs: d.pairs, shared: true };
}
// the day loops; tools/tests/social-scale.test.mjs swaps in the brute-force references to compare hashes (never sim state)
const LIVE_DAY = { lovers: (s) => lovers(s), clashes: (s) => clashes(s), weddings: (s) => weddings(s), venue: (s) => weddingVenue(s) };
let DAY = LIVE_DAY;
/** Tests only: replace the day loops ({ lovers, clashes, weddings, venue }), or null for the live ones. */
export function __setDayLoops(o) { DAY = o ? { ...LIVE_DAY, ...o } : LIVE_DAY; }

// ---- Lovers and weddings over s.rel (C2.1, EMBERCROWN-CITY.md 3.3 #1) --------------------------------------------
// The old loops were O(n^3) (a hasLover scan per pair): 317-387 ms at midnight with 200 people. These read s.rel once
// (an index, never an order: every candidate list is sorted back into s.col order), so the pairs tried, their order,
// every hash roll and the result equal the brute-force loops (tools/tests/social-scale.test.mjs on 500 states).
/** Map colonist id -> index in s.col. */
function colIndex(s) { const m = new Map(); for (let i = 0; i < s.col.length; i++) m.set(s.col[i].id, i); return m; }
/**
 * The pairs of s.rel between two colonists in s.col as [ia, ib, op, kind] (s.col indices; s.col[ia].id < s.col[ib].id),
 * v0.8.8: only those lovers and weddings read (a lover or spouse, or opinion >= loverOp; weddingOp is above it).
 */
function relPairs(s, at, withKey = false) {
  const out = [];
  // v0.8.8: ids to s.col indices through a flat array (the Map lookups were most of the cost at a few thousand pairs)
  let top = 0;
  for (const c of s.col) if (c.id > top) top = c.id;
  const ix = new Int32Array(top + 1).fill(-1);
  for (const [id, i] of at) if (id >= 0 && id <= top) ix[id] = i;
  for (const key in s.rel) {
    const k = +key, a = Math.floor(k / PAIR_SPAN), b = k - a * PAIR_SPAN;
    const ia = a <= top && a >= 0 ? ix[a] : -1, ib = b <= top && b >= 0 ? ix[b] : -1;
    if (ia < 0 || ib < 0 || a >= b) continue;   // pairKey always puts the lower id first
    const r = s.rel[key];
    // only the pairs lovers and weddings can act on: a lover or spouse (taken; a wedding) or warm enough to fall in love
    if (r[1] !== 'lover' && r[1] !== 'spouse' && r[0] < SO.loverOp) continue;
    out.push(withKey ? [ia, ib, r[0], r[1], key] : [ia, ib, r[0], r[1]]);
  }
  return out;
}
/** The brute-force lover loop (the legacy reference; tests compare against it). */
export function loversBrute(s) {
  const hasLover = (c) => s.col.some((o) => o !== c && !o.hp.dead && (kindOf(s, c.id, o.id) === 'lover' || kindOf(s, c.id, o.id) === 'spouse'));
  for (const a of s.col) {
    if (a.hp.dead || hasLover(a)) continue;
    for (const b of s.col) {
      if (b.id <= a.id || b.hp.dead || hasLover(b) || opinion(s, a.id, b.id) < SO.loverOp) continue;
      if (hash3(a.id, b.id, s.tick) % 1000 >= SO.loverPermille) continue;
      setKind(s, a.id, b.id, 'lover');
      addThought(s, a, 'new_lover'); addThought(s, b, 'new_lover');
      break;
    }
  }
}
/** Once a day: a pair at opinion >= loverOp, neither with a living lover or spouse, may fall in love. */
export function lovers(s) {
  const cs = s.col, n = cs.length;
  const taken = new Uint8Array(n), cand = new Array(n);
  for (const [ia, ib, op, kind] of dayPairs(s).pairs) {
    const a = cs[ia], b = cs[ib];
    if (kind === 'lover' || kind === 'spouse') { if (!b.hp.dead) taken[ia] = 1; if (!a.hp.dead) taken[ib] = 1; }
    if (op >= SO.loverOp && !a.hp.dead && !b.hp.dead) (cand[ia] || (cand[ia] = [])).push(ib);
  }
  for (let i = 0; i < n; i++) {
    const a = cs[i], c = cand[i];
    if (!c || a.hp.dead || taken[i]) continue;
    if (c.length > 1) c.sort((x, y) => x - y);
    for (const j of c) {
      const b = cs[j];
      if (taken[j]) continue;
      if (hash3(a.id, b.id, s.tick) % 1000 >= SO.loverPermille) continue;
      setKind(s, a.id, b.id, 'lover');
      addThought(s, a, 'new_lover'); addThought(s, b, 'new_lover');
      taken[i] = 1; taken[j] = 1;
      break;
    }
  }
}

/** A wedding venue (4.7): a Temple room, or a dining hall of weddingHallTiles+ tiles (a Great hall). */
export function weddingVenue(s) {
  const rooms = s.rt.rooms || [];
  for (let id = 1; id < rooms.length; id++) {
    if (!rooms[id]) continue;
    const r = roomInfo(s, id);
    if (r && (r.role === 'temple' || (r.role === 'dining' && rooms[id].n >= SO.weddingHallTiles))) return id;
  }
  return 0;
}
/**
 * Once a day at midnight: lovers at opinion >= weddingOp marry with weddingPermille when the hold has a
 * venue. They become spouses ("Newly wed"); everyone else alive takes "A wedding in the hold" (+10).
 * Spouses who sleep in different beds feel "Sleeping apart" (surround.js).
 */
function weddings(s) {
  const cs = s.col, list = [], dp = dayPairs(s);
  for (const q of dp.pairs) {
    // the shared list was read before lovers and clashes: each pair's opinion and kind as they stand now
    const r = dp.shared ? s.rel[q[4]] : null;
    if (dp.shared && !r) continue;
    const p = dp.shared ? [q[0], q[1], r[0], r[1]] : q;
    if (p[3] !== 'lover' || p[2] < SO.weddingOp || cs[p[0]].hp.dead || cs[p[1]].hp.dead) continue;
    list.push(p);
  }
  if (!list.length) return;
  list.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let venue = -1;
  for (const [ia, ib] of list) {
    const a = cs[ia], b = cs[ib];
    if (hash3(a.id, b.id, s.tick ^ 0x3edd) % 1000 >= SO.weddingPermille) continue;
    if (venue < 0) venue = DAY.venue(s);
    if (!venue) return;
    setKind(s, a.id, b.id, 'spouse');
    for (const c of s.col) if (!c.hp.dead) addThought(s, c, c === a || c === b ? 'married' : 'wedding');
    emitIf(s, 'wedding', { a: a.id, b: b.id, roomId: venue });
    return;   // one wedding a day
  }
}
/** The brute-force wedding loop (the legacy reference; tests compare against it). */
export function weddingsBrute(s) {
  let venue = -1;
  for (const a of s.col) {
    if (a.hp.dead) continue;
    for (const b of s.col) {
      if (b.id <= a.id || b.hp.dead || kindOf(s, a.id, b.id) !== 'lover' || opinion(s, a.id, b.id) < SO.weddingOp) continue;
      if (hash3(a.id, b.id, s.tick ^ 0x3edd) % 1000 >= SO.weddingPermille) continue;
      if (venue < 0) venue = DAY.venue(s);
      if (!venue) return;
      setKind(s, a.id, b.id, 'spouse');
      for (const c of s.col) if (!c.hp.dead) addThought(s, c, c === a || c === b ? 'married' : 'wedding');
      emitIf(s, 'wedding', { a: a.id, b: b.id, roomId: venue });
      return;
    }
  }
}
export { weddings };

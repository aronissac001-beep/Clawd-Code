// The arc tower (v0.11 ARC; docs/SYSTEMS-V10.md, the modern age): the one electric defence. Owner ARC. Behind MODERN.
//
// A finished arc tower needs nobody. Every ARC.every ticks it looks for the nearest active foe in sight within ARC.range tiles
// (a foe that can still act before one held fast; ties by foe id) and, when an accumulator on its wire has ELECTRIC.arctower.shot
// units stored (world/current.js drawShot), strikes: the first foe takes ARC.dmg[0], then the strike jumps to the nearest other
// foe in sight of the last one within ARC.jumpR tiles, at most ARC.dmg.length - 1 times, each jump weaker. Whoever is struck
// stands still for ARC.stun ticks. More for one who stands in water or out in the rain; less for great beasts of the deep and
// spiders, least for a body of stone, salt or glass (which is not stunned either).
// It looks at s.foes and nothing else, so it cannot touch our people, guests, prisoners or animals; it damages no building and
// calls no fire. With nothing stored it takes nothing and does nothing.
// It draws no random number: the cadence is (tick + 7 x building id) % every. Saved: only what the stun leaves on a foe
// (hp.mx, as a mixture's: threat/mixstate.js), which alchfight.js takes off when its time is up.
//
//   arcSystem(s)          tick system (slot 'defence'): nothing at all without a foe on the map or a wire in the hold
//   strikeNow(s, b)       one strike of tower b now if it can: the foes struck [id], or []
//   shotsLeft(s, b)       strikes stored on its wire
//   arcWhy(s, b)          why it would not strike now: { key, args, fix, text } as currentWhy, or null (it is ready)
//   arcTowers(s)          the finished ones, by id

import { W, H, PLANE, TILE, TER_WATER, tileOfW } from '../core/grid.js';
import { emit } from '../core/events.js';
import { modernOn } from '../core/flags.js';
import { SIDE } from '../world/pass.js';
import { losClear } from '../systems/pathing.js';
import { weatherKind, skyOpen } from '../world/weather.js';
import { circuitOf, currentWhy, drawShot } from '../world/current.js';
import { ELECTRIC } from '../../data/modern.js';
import { damageFoe, raidById } from '../threat/raiders.js';
import { ensureMix } from '../threat/alchfight.js';
import { heldMix, fxOf, isGreat } from '../threat/mixstate.js';
import { foeStats } from '../threat/stats.js';
import { beastByKey, visitorBeast } from '../threat/beasts/index.js';
import { shotClear } from './vertical.js';

/** Percents are of the damage. Measured on a standard raid: more than one ballista with an average crew, less than two with good ones. */
export const ARC = Object.freeze({
  every: 60, range: 9, dmg: Object.freeze([24, 15, 10]), jumpR: 3,
  stun: 24, greatStun: 8,
  wetPct: 150, rainPct: 125, deepPct: 60, stonePct: 30,
  stone: Object.freeze(['stone', 'salt', 'glass']), deep: Object.freeze(['great_spider', 'cave_spider']),
});
/** Words (js/game text as ELEC_WORDS: a reason is a sentence and what fixes it). */
export const ARC_WORDS = Object.freeze({
  noStore: 'No accumulator is on its wire: a strike takes {n} stored current at once.',
  empty: 'The accumulators on its wire hold {have}, and a strike takes {n}. They fill when the dynamo makes more than is used.',
});
const SHOT = ELECTRIC.arctower.shot, FAR2 = (ARC.range * TILE) ** 2, JUMP2 = (ARC.jumpR * TILE) ** 2;
const fill = (t, a) => t.replace(/\{(\w+)\}/g, (_, k) => String(a[k]));

export const isArc = (b) => !!b && b.def === 'arctower' && b.st === 'done';
export function arcTowers(s) { const out = []; for (const b of s.bld) if (isArc(b)) out.push(b); return out; }
export function shotsLeft(s, b) { const c = isArc(b) ? circuitOf(s, b) : null; return c ? Math.floor(c.stored / SHOT) : 0; }
export function arcWhy(s, b) {
  if (!isArc(b)) return null;
  const w = currentWhy(s, b), c = circuitOf(s, b);
  if (c && c.stored >= SHOT && (!w || w.key === 'elec.why.short' || w.key === 'elec.why.still' || w.key === 'elec.why.noDynamo')) return null;   // what is stored is enough for a strike
  if (w) return w;
  const k = c && c.cap > 0 ? 'empty' : 'noStore', args = { n: SHOT, have: c ? Math.floor(c.stored) : 0 };
  return { key: 'arc.why.' + k, args, fix: k === 'empty' ? 'dynamo' : 'accumulator', text: fill(ARC_WORDS[k], args) };
}

const live = (s, f) => { if (!f.hp || f.hp.hp <= 0 || (f.st && f.st.down)) return false; const r = raidById(s, f.raid); return !!r && r.stage === 'active'; };
const beastOf = (s, f) => { const k = f.st && f.st.gb; return k ? beastByKey(s, k) || (/^wb\d+$/.test(String(k)) ? visitorBeast(s, k) : null) : null; };
const voxOf = (f) => (f.z | 0) * PLANE + Math.max(0, Math.min(H - 1, tileOfW(f.y))) * W + Math.max(0, Math.min(W - 1, tileOfW(f.x)));
/** The nearest foe near point p in its sight: one that can act before one that is held, then the nearer, then the lower id. */
function pick(s, p, r2, not) {
  let best = null, bd = Infinity, bh = 2;
  for (const f of s.foes) {
    if (not.includes(f.id) || !live(s, f)) continue;
    const dx = f.x - p.x, dy = f.y - p.y, d = dx * dx + dy * dy;
    if (d > r2) continue;
    const h = heldMix(f) ? 1 : 0;
    if (h > bh || (h === bh && d >= bd)) continue;
    const z = p.z | 0;
    if (!shotClear(s, p, f, () => losClear(s, p.x, p.y, f.x, f.y, SIDE.HOS, 0, z))) continue;
    best = f; bd = d; bh = h;
  }
  return best;
}
/** What gets through to foe f, in percent: { pct, stun }. */
export function arcPct(s, f) {
  const i = voxOf(f), k = weatherKind(s), b = beastOf(s, f);
  let pct = 100, stun = ARC.stun;
  if (TER_WATER[s.L.terrain[i]] || (s.L.fluid && (s.L.fluid[i] & 7) > 0)) pct = ARC.wetPct;
  else if ((k === 'rain' || k === 'storm') && skyOpen(s, i)) pct = ARC.rainPct;
  if (b && ARC.stone.includes(b.mat)) { pct = Math.floor((pct * ARC.stonePct) / 100); stun = 0; }
  else if (b || ARC.deep.includes(f.kind)) { pct = Math.floor((pct * ARC.deepPct) / 100); stun = ARC.greatStun; }
  else if (isGreat(f, !!foeStats(f.kind).elite)) stun = ARC.greatStun;
  return { pct, stun };
}
function stun(s, f, ticks) {
  if (ticks <= 0) return;
  const x = fxOf(f, 'arc'), until = s.tick + ticks;
  if (x) { if (until > x[1]) x[1] = until; return; }
  if (!f.hp.mx) f.hp.mx = [];
  f.hp.mx.push(['arc', until, 1, 1, null, -1, s.tick, -1, -1]);
  const r = ensureMix(s);
  if (!r.on.some((o) => o[0] === 'f' && o[1] === f.id)) r.on.push(['f', f.id]);
}
export function strikeNow(s, b) {
  if (!isArc(b)) return [];
  const top = { x: (b.x + 0.5) * TILE, y: (b.y + 0.5) * TILE, z: b.z | 0 }, hit = [], pts = [];
  let at = top, f = pick(s, top, FAR2, hit);
  if (!f || !drawShot(s, b, SHOT)) return [];
  for (let k = 0; f && k < ARC.dmg.length; k++) {
    const { pct, stun: t } = arcPct(s, f);
    hit.push(f.id); pts.push([Math.round(f.x), Math.round(f.y), f.z | 0]);
    at = { x: f.x, y: f.y, z: f.z | 0 };
    damageFoe(s, f, Math.max(1, Math.floor((ARC.dmg[k] * pct) / 100)), 'burn', null);
    if (f.hp.hp > 0 && s.foes.includes(f)) stun(s, f, t);
    f = k + 1 < ARC.dmg.length ? pick(s, at, JUMP2, hit) : null;
  }
  emit(s, 'arc', { b: b.id, pts });
  return hit;
}
/** Tick system (slot 'defence'). */
export function arcSystem(s) {
  if (!s.foes.length || !s.colony.current || !modernOn()) return;
  for (const b of s.bld) if (b && b.def === 'arctower' && b.st === 'done' && (s.tick + 7 * b.id) % ARC.every === 0) strikeNow(s, b);
}

// v0.10.3 AART: the look of alchemy (owner AART; docs/SYSTEMS-V10.md "Alchemy"). Render only: it reads what a mixture is
// (js/game/colony/alchemy.js mixInfo) and what it did to someone (js/game/threat/alchfight.js effectsOn) and never writes
// the sim. js/engine/render/alchfx.js draws what moves (clouds, throws, bursts); this file holds the pictures.
//
//   ASPECT_ART        aspect id -> { r: [dark, mid, light], icon: 12 rows, mote, sound }: one row an effect
//   BASE_ART, DELIVERY_ART   the same for the five bases and the four deliveries
//   aspectArt(id)     the row, or a plain one for an effect this file does not know yet (the second age adds rows here)
//   mixLook(key)      { a, b, base, id }: the first effect, the second (or null) and the base of a mixture. A mixture looks
//                     like its effects, so the endless pairings share a small set of sprites and never bake one each
//   mixSprite(delivery, key, n)      the item: potion, flask, coated ammunition, vessel (n: one, or a small group)
//   benchSprite(key, on, n, rot)     the alchemist's bench: its retort holds and bubbles in the colour of the mixture
//   beastKind(id), beastSprite(kind, colour, frame, flip)    what a changed target looks like: hare, hen, frog or piglet by
//                     id, with a neckerchief in the colour of who it was
//   coatSprite(sp, 'stone' | 'rime')  a person's own sprite turned to stone, or rimed with frost (cached on the sprite)
//   effectIcon / baseIcon / deliveryIcon(id, px)   canvases for panels (12 art px a side: crisp at 24, 36 and 48 px)
//   mixIcon(delivery, key, px)       the item with its mixture in it
//   mixColour(key)    the CSS colour of a mixture
//   ALCH2_PARTS, installAlchemy2, drawMixItem     registration (keys.js, index.js)
//   alchClock(ctx, s), benchNow(s, b)     the render clock of everything here; what a bench is doing
//   bindAlch2({ mix, fight })    tests and the contact sheet: other sim modules in their place
//
// The one-bit icons of js/ui/icons.js ('alch.<id>') are these same grids (bitsOf), so a button and a card agree.

import { PAL as P, RAMP } from './palette.js';
import { block, board } from './kit.js';
import { bake, peek } from './pixel.js';
import * as SP from '../sprites.js';
import { TILE as T } from '../../game/core/grid.js';
import * as RULES from '../../game/colony/alchemy.js';
import { effectsOn, mixRec } from '../../game/threat/mixstate.js';   // the leaf the fight writes (alchfight.js pulls in most of the sim)

const WD = RAMP.wood, DW = RAMP.darkwood, IR = RAMP.iron, GR = RAMP.granite;

// ---- the effects -----------------------------------------------------------------------------------------------------
// 'a' dark, 'b' mid, 'c' light of the row's own ramp; the rest are fixed colours (FIX). '.' is clear.
const FIX = Object.freeze({ w: P.bone, k: P.ink, r: P.danger, p: P.peach, q: P.rose, s: P.slate3, S: P.slate1, f: P.flame, g: P.gold, u: P.umber3, U: P.umber1, t: P.tan, T: P.sand, m: P.mist, i: P.slate2, I: P.slate0, y: P.gold, e: P.umber2, G: P.frost, N: P.plum1, v: P.violet, l: P.moss3 });
const row = (r, sound, mote, icon) => Object.freeze({ r: Object.freeze(r), sound, mote, icon: Object.freeze(icon) });
/** What an effect looks and sounds like. Shape first, colour second: every icon has its own outline. */
export const ASPECT_ART = Object.freeze({
  heal: row([P.plum1, P.rose, P.peach], 'mendchime', 'plus', [
    '............', '..cc...bb...', '.cbbb.bbbb..', 'cbbbbbbbbbb.', 'cbbbwwbbbba.', 'cbbbwwbbbba.', 'bbwwwwwwbba.', '.bwwwwwwba..', '..bbwwbba...', '...bwwba....', '....bba.....', '.....a......']),
  sleep: row([P.deep, P.water, P.shallow], 'poof', 'zed', [
    '....ccc.....', '..ccb...mmm.', '.ccb......m.', '.cbb.....m..', 'ccbb....mmm.', 'cbbb........', 'cbbbb.......', 'cbbbbb....b.', '.bbbbbbbbbb.', '.abbbbbbbba.', '..aabbbbaa..', '....aaaa....']),
  frost: row([P.shallow, P.frost, P.bone], 'frostcrack', 'flake', [
    '.....bb.....', '..b..bb..b..', '...b.bb.b...', '.a..bccb..a.', '..a..cc..a..', 'bbbbcwwcbbbb', 'bbbbcwwcbbbb', '..a..cc..a..', '.a..bccb..a.', '...b.bb.b...', '..b..bb..b..', '.....bb.....']),
  smoke: row([P.slate1, P.slate2, P.slate3], 'poof', 'curl', [
    '....ccc.....', '..ccbbbcc...', '.cbbbbbbbc..', '.cbbcccbbbc.', 'cbbcbbbbbbbc', 'cbbbbbbccbba', 'abbbbbcbbbba', '.aabbbbbbaa.', '............', '.bbbbb.bbb..', '............', '...bbb.bbbb.']),
  acid: row([P.moss1, P.moss3, P.flame], 'mixsplash', 'drip', [
    '.....cc.....', '.....cb.....', '....cbbb....', '....cwbb....', '...cwbbbb...', '...cwbbba...', '...bbbbba...', '....baaa....', 'mmm......mmm', 'sssi.bb.isss', 'isssi..isssi', '.iii..b.iii.']),
  glow: row([P.umber3, P.flame, P.bone], 'mixsplash', 'spark', [
    '.....yy.....', '.y........y.', '..y.bbbb.y..', '...bccccb...', '..bccwwccb..', 'y.bcwwwwcb.y', 'y.bcwwwwcb.y', '..bccwwccb..', '...bccccb...', '..y.bbbb.y..', '.y........y.', '.....yy.....']),
  haste: row([P.water, P.teal, P.bone], 'poof', 'dash', [
    '............', '...ccb......', '....ccb.ccb.', 'aa...ccb.ccb', '......ccb.cc', 'aaaa...ccb.c', 'aaaa...ccb.c', '......ccb.cc', 'aa...ccb.ccb', '....ccb.ccb.', '...ccb......', '............']),
  stoneskin: row([P.stone0, P.stone1, P.sand], 'mixsplash', 'grit', [
    '.cccccccccc.', '.cbbbkcbbba.', '.cbbbkcbbba.', '.kkkkkkkkkk.', '.cbkcbbbkca.', '.cbkcbbbkca.', '.kkkkkkkkkk.', '.cbbbkcbbba.', '..bbbkcbba..', '...kkkkkk...', '....bbba....', '.....aa.....']),
  fear: row([P.night, P.plum0, P.plum1], 'poof', 'eyes', [
    '...vvvvvv...', '..vNNNNNNv..', '.vNNNNNNNNa.', '.vkkNNNNkka.', '.vkrkNNkrka.', '.vNkkNNkkNa.', '.vNNNNNNNNa.', '..vNNkkNNa..', '..vNkkkkNa..', '..vNkkkkNa..', '...vkkkka...', '....aaaa....']),
  change: row([P.plum1, P.violet, P.bone], 'poof', 'star', [
    '..bb....bb..', '.bbb....bbb.', '.bpb....bpb.', '.bpb....bpb.', '..bpb..bpb..', '..bbbbbbbb..', '.bbbbbbbbbb.', '.bkwbbbbkwb.', '.bkkbbbbkkb.', '.abbbqqbbba.', '..abbkkbba..', '...aaaaaa...']),
  blast: row([P.ember0, P.danger, P.flame], 'blastthump', 'rubble', [
    '.....b......', '.b...bb...b.', '.bb..bcb.bb.', '..bb.ccb.b..', 'b..bbccbbb.b', 'bbbbccccbbbb', '.bbccwwccbb.', '..bcwwwwcb..', 'bbbcwwwwcbbb', 'sssssssssssS', '.sSs.sSs.sS.', 's...s....s..']),
  fire: row([P.ember1, P.orange, P.flame], 'mixsplash', 'flame', [
    '.....a......', '.....ba.....', '..a..bba....', '..b..bbb..a.', '..ba.bcbb.b.', '.abbbbccbbb.', '.bbbccccbbb.', 'abbcccwccbba', 'abbccwwccbba', '.bbccwwccbb.', '..bbcwwcbb..', '...abbbba...']),
  // ---- v0.11.0 MART: the five that work in machines (the modern age) ----
  seal: row([P.stone0, P.umber3, P.sand], 'mixsplash', 'grit', [
    '............', '............', '...cccccc...', '..cbbbbbba..', 'mmcbwbbbbamm', 'ssbwbbbbbbss', 'ssbbbbbbbbss', 'iibbbbbbbaii', '..bbbbbbaa..', '...aaaaaa...', '............', '............']),
  filter: row([P.stone1, P.sand, P.bone], 'poof', 'grit', [
    's..s...s..s.', '..s..s......', 's.......s..s', 'cccccccccccc', 'ckbkbkbkbkba', 'cbkbkbkbkbka', 'ckbkbkbkbkba', 'aaaaaaaaaaaa', '............', '..w......w..', '..w..w...w..', '.....w......']),
  purify: row([P.water, P.mist, P.bone], 'mixsplash', 'spark', [
    '.....cc.....', '.....cc.....', '....cwwc....', '.cccwwwwccc.', '.cccwwwwccc.', '....cwwc....', '.....cc.....', '.....cc.....', '............', 'bb...bbb..bb', '.bb.bb.bbbb.', '..bbb...bb..']),
  clean: row([P.umber2, P.slate3, P.frost], 'mixsplash', 'spark', [
    '.uuuuuuuuuu.', 'uttttttttttu', 'uuuuuuuuuuuu', '.b.b.b.b.b.b', '.b.b.b.b.b.b', '.b.b.b.b.b.b', '.c.c.c.c.c.c', '............', '.w.....w....', 'www...www..w', '.w.....w....', '............']),
  cool: row([P.deep, P.shallow, P.frost], 'frostcrack', 'flake', [
    '..mm....bb..', '.m..m...bb..', '.m..m...bb..', '.m..m...bb..', '.m..m...bb..', '.m..m...bb..', '.m..m.bbbbbb', '.mccm..bbbb.', 'm.cc.m..bb..', 'mccccm......', 'mccccm......', '.mmmm.......']),
});
const OTHER = row([P.water, P.shallow, P.mist], 'mixsplash', 'drip', ['............', '............', '....bbbb....', '...bccccb...', '..bcwwccbb..', '..bcwccbbb..', '..bccccbba..', '..bccbbbba..', '...bbbbba...', '....aaaa....', '............', '............']);
export const aspectArt = (id) => ASPECT_ART[id] || OTHER;

/** The five bases: what each one looks like in its dish. wax: the stopper of a bottle made with it. */
const base = (r, wax, icon) => Object.freeze({ r: Object.freeze(r), wax, icon: Object.freeze(icon) });
export const BASE_ART = Object.freeze({
  water: base([P.water, P.shallow, P.frost], P.shallow, ['.....cc.....', '.....cb.....', '....cbbb....', '....cbbb....', '...cbbbbb...', '..cbbbbbbb..', '..cwbbbbbb..', '.cbwbbbbbba.', '.cbwwbbbbba.', '.cbbbbbbbba.', '..bbbbbbba..', '...aaaaaa...']),
  spirit: base([P.slate1, P.mist, P.bone], P.bone, ['..b...b...b.', '.b...b...b..', '..b...b...b.', '...b...b...b', '..b...b...b.', '............', 'cccccccccccc', '.bmwwwwwwma.', '.bbmmmmmmba.', '..bbbbbbba..', '....bbba....', '...aaaaaa...']),
  oil: base([P.umber2, P.tan, P.flame], P.gold, ['....uu......', '....uu......', '...cbbbaa...', '...cbbb..a..', '..cbbbbb..a.', '.cbbbbbbb.a.', '.cwbbbbbbaa.', '.cwbbbbbb...', '.cbbbbbbb...', '.bbbbbbba.g.', '..bbbbba.gfg', '...aaaa...g.']),
  brine: base([P.slate2, P.frost, P.bone], P.slate3, ['...ccccc....', '..cwwwwb....', '.cwwwwbbk...', '.bbbbbbakccc', '.bbbbbbkcwwb', '.bbbbbakbbba', '..kkkkkkbbba', '.kccckkkbbba', '.cwwwbkkaaaa', '.bbbbba.....', '.bbbbba.....', '..aaaa......']),
  ember: base([P.ember0, P.ember1, P.orange], P.orange, ['...f........', '.......g....', '..g..b......', '....cbb..f..', '....bbbb....', '...cbfbba...', '..cbbbbfba..', '..bbfbbbba..', '.cbbbbfbbba.', '.bfbbbbbbfa.', 'bbbbbfbbbbba', 'aaaaaaaaaaaa']),
  // ---- v0.11.0 MART: the two bases of the second age ----
  steam: base([P.slate2, P.slate3, P.bone], P.frost, ['.........cc.', '........cccc', '....uu...cc.', '...uuuu.....', '..mmmmm..mm.', '.mwbbbbm.mm.', 'mwbbbbbbmm..', 'mbbbbbbbm...', 'mbbbbbbba...', '.mbbbbba....', '..aaaaa.....', '.f..g..f....']),
  wax: base([P.umber3, P.gold, P.flame], P.gold, ['..ccc.......', '.cbbba......', 'cbbkbba.....', 'cbbkbbaccc..', '.bbbbacbbba.', '..aaacbbkbba', '..ccccbbkbba', '.cbbbabbbba.', 'cbbkbba.aaa.', 'cbbkbba.....', '.bbbba......', '..aaa.......']),
});
/** A base row by its id, whatever word the data uses for the salts ('ember', 'embersalt' ...). */
export function baseArt(id) { const k = String(id || ''); return BASE_ART[k] || (k.startsWith('ember') ? BASE_ART.ember : k.startsWith('spirit') ? BASE_ART.spirit : BASE_ART.water); }

// ---- the four deliveries ---------------------------------------------------------------------------------------------
// The liquid is 'a' 'b' 'c' (the first effect) and 'x' 'z' (the second, else the first again); 'W' is the base's wax.
const G = P.mist;
const ITEM = Object.freeze({
  potion: ['...WW...', '...uu...', '..mccm..', '...cb...', '...cb...', '..ccbb..', '.cwbbbb.', 'GcwbbbbG', 'GwbbbbbG', 'GbbbbbbG', 'GxxxxxzG', '.GxxxzG.', '..GGGG..'],
  flask: ['....WW....', '...WWWW...', '...GcbG...', '..tTtTtT..', '..GccbbG..', '.GwcbbbbG.', 'GwwcbbbbbG', 'GwcbbbbbbG', 'tTtTtTtTtT', 'GbbbbbbbaG', '.GxxxxxzG.', '..GGGGGG..'],
  coated: ['..c....c....c..', '..b....b....b..', '.cbz..cbz..cbz.', '.cbz..cbz..cbz.', 'cbbbzcbbbzcbbbz', 'x.T.zx.T.zx.T.z', '..T....T....T..', '.eeeeeeeeeeeee.', '.eteeeeteeeete.', '..T....T....T..', '.mTs..mTs..mTs.', '.mTs..mTs..mTs.', '.m.s..m.s..m.s.'],
  vessel: ['....WWWW....', '...WWWWWW...', '...eeeeee...', '..UuuuuuuU..', '.uuttuuuuue.', 'uuiiiiiiiiue', 'uiccccbbbbie', 'uicwwbbbbbie', 'uicwbbbbbbie', 'uixxxxxxzzie', 'uuiiiiiiiiee', 'IIIIIIIIIIII', '.uuuuuuuuee.', '..uuuuueee..', '...eeeeee...'],
  // v0.11.0 MART: brass at both ends, a band of glass between, a stopcock on top
  canister: ['.tWWt.....', '...tt.....', '..gffgu...', '.ugfgggtu.', 'ugffggggtu', 'eueeeeeeee', 'GwccbbbbbG', 'GwcbbbbbbG', 'GwbbbbbbbG', 'GxxxxxxzzG', 'GxxxxxzzzG', 'ugffggggtu', 'ugffggggtu', '.uggggttu.', '..eeeeee..'],
});
export const DELIVERIES = Object.freeze(Object.keys(ITEM));
/** The delivery an item kind is ('potion' ...), or null. */
export const deliveryOf = (k) => (typeof k === 'string' && ITEM[k] ? k : null);
const colsOf = (A, B, wax) => ({ ...FIX, a: A.r[0], b: A.r[1], c: A.r[2], x: B.r[1], z: B.r[0], G, W: wax || P.umber3 });
/** Paint rows of chars at (x, y): pixels of one colour in a run become one rectangle. */
function grid(p, rows, x, y, col, flip = false) {
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j], n = r.length;
    for (let i = 0; i < n;) {
      const ch = r[i];
      if (ch === '.' || !col[ch]) { i++; continue; }
      let w = 1; while (i + w < n && r[i + w] === ch) w++;
      p.rect(flip ? x + n - i - w : x + i, y + j, w, 1, col[ch]);
      i += w;
    }
  }
}

// ---- what a mixture looks like ---------------------------------------------------------------------------------------
const NONE = Object.freeze([]);
const WORLD = Object.freeze({ effectsOn, liveClouds: (s) => { const r = mixRec(s); return r ? r.cl : NONE; }, shots: (s) => { const r = mixRec(s); return r ? r.fl : NONE; } });   // as alchfight.js liveClouds and shots
let MIX = RULES, FIGHT = WORLD;
const LOOK = new Map();
/** Other modules in place of the hold's own (tests, the contact sheet); null: the hold's own. */
export function bindAlch2({ mix, fight } = {}) { if (mix !== undefined) MIX = mix || RULES; if (fight !== undefined) FIGHT = fight || WORLD; LOOK.clear(); EFF = new WeakMap(); }
/** Ask a sim module something; a part that is not there, or that fails, says nothing. */
export const ask = (M, fn, ...a) => { if (!M || typeof M[fn] !== 'function') return null; try { return M[fn](...a); } catch (_) { return null; } };
export const mixMod = () => MIX, fightMod = () => FIGHT;
const NOLOOK = Object.freeze({ a: 'other', b: null, base: 'water', id: 'other' });
/** What mixture key looks like: its first effect, its second, its base. */
export function mixLook(key) {
  if (!key) return NOLOOK;
  let v = LOOK.get(key);
  if (v) return v;
  const inf = ask(MIX, 'mixInfo', key), fx = (inf && Array.isArray(inf.effects) ? inf.effects : []).map((e) => e && e.aspect).filter(Boolean);
  const a = fx[0] || 'other', b = fx.find((k) => k !== a) || null;
  v = Object.freeze({ a, b, base: (inf && inf.base) || String(key).split('+')[0], id: b ? `${a}/${b}` : a });
  if (LOOK.size > 600) LOOK.clear();
  LOOK.set(key, v);
  return v;
}
export const mixColour = (key) => aspectArt(mixLook(key).a).r[1];
/** The mixture an item stack carries, or null. */
export const mixKeyOf = (it) => (it ? ask(MIX, 'mixOf', it) : null);

/** The item a delivery makes, holding mixture key. n: 0 one, 1 a small group. A 16 px cell. */
export function mixSprite(delivery, key, n = 0) {
  const d = ITEM[delivery] ? delivery : 'potion', L = mixLook(key), wax = baseArt(L.base).wax, k = `alch:${d}:${L.id}:${wax}:${n ? 1 : 0}`;
  return peek(k) || bake(k, 20, 20, 2, 2, (p) => {
    const A = aspectArt(L.a), B = aspectArt(L.b || L.a), rows = ITEM[d], col = colsOf(A, B, wax), w = rows[0].length, y = 17 - rows.length;
    p.shadow(10, 17, n || w > 9 ? 7 : 4, 1.4, 6);
    if (!n || d === 'coated') grid(p, rows, 10 - (w >> 1), y, col);
    else if (d === 'potion') { grid(p, rows, 11, y - 2, col); grid(p, rows, 3, y, col); }
    else { const s = Math.max(1, 9 - (w >> 1)); grid(p, rows, 18 - w, y - 2, col); p.outline(P.ink); p.fs = null; grid(p, rows, 11 - (w >> 1) - s, y, col); }
  });
}
/** Draw a delivery's stack at its tile. Returns false when it is not one, or carries no mixture (the kit draws it). */
export function drawMixItem(g, it) {
  const delivery = deliveryOf(it.k), key = delivery ? mixKeyOf(it) : null;
  if (!key) return false;
  const sp = mixSprite(delivery, key, (it.n | 0) > 2 ? 1 : 0);
  g.drawImage(sp.c, it.x * T - sp.ax, it.y * T - sp.ay, sp.w, sp.h);
  return true;
}

/** The kit base of the four items (build cards, legends, a stack whose mixture is not known): clear water in the glass. */
const PLAIN = Object.freeze({ ...FIX, a: P.water, b: P.shallow, c: P.frost, x: P.shallow, z: P.water, G: P.mist, W: P.umber3 });
export const ALCH2_PARTS = Object.freeze({ mixture2(p, o) { const rows = ITEM[deliveryOf((o.key || '').replace(/^item\./, '')) || 'potion'], w = rows[0].length; p.shadow(8, 15, w > 9 ? 6 : 4, 1.3, 6); grid(p, rows, 8 - (w >> 1), 15 - rows.length, PLAIN); } });

// ---- the alchemist's bench -------------------------------------------------------------------------------------------
export const BENCH_TOP = 24;
const BUBBLE = Object.freeze([[-2, 2], [2, 1], [0, 3], [-1, 0], [3, 3]]);
/** The bench: a brick burner under a glass retort whose neck runs down into a receiving flask; vials, a mortar, a page. */
function bench2(p, o) {
  const { W, H, on, n } = o, side = W < 24, A = aspectArt(o.a), B = aspectArt(o.b || o.a), r = A.r, full = !!o.a;
  p.shadow(W >> 1, H - 2, (W >> 1) - 2, 2, 6);
  p.rect(2, 7, 2, H - 9, DW[1]); p.rect(W - 4, 7, 2, H - 9, DW[1]);                      // the bench
  if (side) {                                                                            // seen end on: the whole top shows, with a page and a rack of vials on it
    p.rect(0, 2, W, H - 9, WD[2]); p.vl(0, 2, H - 9, WD[3]); p.vl(W - 1, 2, H - 9, WD[0]); for (const y of [9, 16]) p.hl(1, y, W - 2, WD[1]);
    board(p, 0, H - 8, W, 3, WD); p.rect(1, 11, 5, 6, P.bone); p.hl(2, 12, 3, P.slate2); p.hl(2, 14, 2, P.slate2);
    for (const [x, c] of [[1, P.teal], [4, P.gold]]) { p.rect(x, 20, 2, 3, c); p.px(x, 19, P.umber1); p.px(x, 20, P.bone); }
  }
  board(p, 0, side ? 1 : 4, W, 3, WD); p.hl(2, H - 4, W - 4, DW[2]);
  const jars = side ? [] : [[8, P.teal], [13, P.moss3], [18, P.gold]];
  for (const [x, c] of jars) { p.rect(x, H - 8, 3, 4, c); p.hl(x, H - 9, 3, P.umber1); p.px(x, H - 7, P.bone); }
  const bx = side ? 5 : 8, by = side ? 1 : 4;                                             // the burner
  p.rect(bx - 5, by - 7, 11, 7, P.umber2); p.hl(bx - 5, by - 7, 11, P.umber3); p.vl(bx + 5, by - 7, 7, P.umber1);
  for (let j = 0; j < 3; j++) p.px(bx - 4 + j * 4, by - 5 + (j & 1) * 2, P.umber1);
  p.rect(bx - 2, by - 4, 5, 4, P.ink);
  if (on) { p.hl(bx - 2, by - 1, 5, P.orange); p.px(bx - 1 + (n & 1) * 2, by - 2, P.gold); p.px(bx, by - 1, P.flame); } else { p.hl(bx - 2, by - 1, 5, P.night); p.px(bx, by - 1, P.slate0); }
  const cx = bx, cy = by - 13;                                                            // the retort
  p.disc(cx + 0.5, cy + 0.5, 6, P.shallow); p.disc(cx + 0.5, cy + 0.5, 5, full ? P.frost : P.mist);
  const lev = full ? cy - 1 : cy + 3;
  for (let y = lev; y <= cy + 4; y++) { const v = (y - cy) / 5.2, hw = Math.round(5 * Math.sqrt(Math.max(0, 1 - v * v))); p.rect(cx + 1 - hw, y, hw * 2 - 1, 1, full ? (y === lev ? r[2] : y > cy + 2 ? B.r[1] : r[1]) : P.shallow); }
  if (full) for (const [k, q] of BUBBLE.entries()) { const y = cy + q[1] - (on ? (n + k) & 3 : 0); if (y > lev) p.px(cx + q[0], y, r[2]); else if (on && y === lev - 1) p.px(cx + q[0], y, r[2]); }
  p.px(cx - 3, cy - 3, P.bone); p.px(cx - 4, cy - 2, P.bone); p.px(cx - 3, cy - 2, P.bone);
  p.rect(cx - 1, cy - 8, 3, 2, P.umber3); p.hl(cx - 1, cy - 8, 3, P.tan);                 // its stopper
  const ex = side ? 11 : 23, ey = side ? H - 16 : by - 9;                                 // the neck, down to the receiver
  if (side) { p.line(cx + 5, cy - 1, ex, cy + 6, P.mist); p.line(cx + 5, cy, ex - 1, cy + 6, P.shallow); p.vl(ex, cy + 6, ey - cy - 5, P.mist); p.vl(ex - 1, cy + 7, ey - cy - 6, P.shallow); }
  else { p.line(cx + 4, cy - 3, ex, ey - 1, P.mist); p.line(cx + 5, cy - 1, ex, ey, P.shallow); p.line(cx + 4, cy - 2, ex - 1, ey - 1, full && on ? r[2] : P.frost); p.vl(ex, ey, 2, P.mist); }
  const fx = ex, fy = side ? H - 11 : by - 4;                                              // the receiver
  if (full && on) p.px(ex, ey + 2 + (n & 1), r[2]);
  p.disc(fx + 0.5, fy + 0.5, 3.6, P.mist); p.rect(fx - 1, fy - 5, 3, 2, P.mist); p.rect(fx, fy - 4, 1, 2, P.shallow);
  p.disc(fx + 0.5, fy + 0.5, 2.6, full ? r[1] : P.frost); if (full) { p.hl(fx - 1, fy - 1, 3, r[2]); p.hl(fx - 1, fy + 2, 3, B.r[1]); } p.px(fx - 1, fy - 1, P.bone);
  if (!side) { p.rect(28, by - 5, 3, 5, P.bone); p.hl(28, by - 4, 2, P.slate2); p.hl(28, by - 2, 3, P.slate2); block(p, 15, by - 3, 4, 3, GR); p.line(17, by - 4, 19, by - 7, P.bone); }
}
const BO = { W: 32, H: 16, on: 0, n: 0, a: '', b: null };
/** The bench sprite. key null: clean glass; on: the burner is lit and the retort bubbles (n 0-3). */
export function benchSprite(key, on = false, n = 0, rot = 0) {
  const L = key ? mixLook(key) : null, side = rot & 1, k = `alch:bench:${L ? L.id : '-'}:${on ? 1 : 0}${n & 3}${side}`, hit = peek(k);
  if (hit) return hit;
  const w = side ? 16 : 32, h = side ? 32 : 16;
  const sp = bake(k, w + 4, h + BENCH_TOP + 4, 2, BENCH_TOP, (p) => { p.ox = 2; p.oy = BENCH_TOP; const o = BO; o.W = w; o.H = h; o.on = on; o.n = n & 3; o.a = L ? L.a : ''; o.b = L ? L.b : null; bench2(p, o); });
  sp.k = k;
  return sp;
}

// ---- change shape ----------------------------------------------------------------------------------------------------
// Four small animals of our own, facing right. 'C' and 'D' are the neckerchief: the colour of who it was. Two frames: still, hop.
const BEAST = Object.freeze({
  hare: { col: { b: P.tan, d: P.umber3, l: P.sand, n: P.umber2 }, rows: ['........bd..bd', '........bp.bpd', '........bp.bp.', '........bpbbp.', '.........bbbb.', '........bbbwwb', '..ddbbb.bbbwkn', '.dbbbbbbbbbbll', '.bbbbbbCCCCCl.', 'wbbbbbbbDCCll.', 'wwbbbbbbbCll..'], legs: [['.ddbb..bb..', '.bbbbb..bbb'], ['ddb.....bbb.', 'bb........bb']] },
  hen: { col: { b: P.bone, d: P.mist, l: P.bone, n: P.slate3 }, rows: ['.........rr...', '........brrb..', '........bwwb..', 'd.......bwkbgg', 'dd......bbbbr.', 'ddd....CCCCC..', '.dbbbbbbDCCb..', '.dbbnnnbbCbb..', '..bbbnnnbbb...', '...bbbbbbb....'], legs: [['....g..g....', '...gg.gg....'], ['...g....g...', '..gg.....gg.']] },
  frog: { col: { b: P.moss3, d: P.moss2, l: P.sand, n: P.moss1 }, rows: ['.......bb..bb.', '......bwwbbwwb', '......bwkbbwkb', '..ddbbbbbbbbbb', '.dbbbbbbbnnnnn', 'dbbnbbbbllllll', 'dbbbbbCCCCCCl.', 'ddbbbbbDCCll..'], legs: [['.dddb..bbll.', 'ddbbb..bb.bb'], ['ddb.....bb..', 'dd.......bb.']] },
  piglet: { col: { b: P.peach, d: P.rose, l: P.bone, n: P.ember0 }, rows: ['.......dd..dd..', '.......bdbbdb..', '........bbbbbb.', 'd.bbbbbbbwwbbb.', '.dbbbbbbbwkbddd', '.bbbbbbbbbbbnbn', '.bbbbbbbbbbbddd', '.bbbbbbCCCCCb..', '.dbbbbbbDCCb...', '..dbbbbbbCb....'], legs: [['..bb.bb.bb.bb', '..dd.dd.dd.dd'], ['.bb..bb..bb..bb', '.dd..dd..dd..dd']] },
});
export const BEASTS = Object.freeze(Object.keys(BEAST));
/** What target id turns into (always the same for the same one). */
export const beastKind = (id) => BEASTS[(((id | 0) % 4) + 4) % 4];
export function beastSprite(kind, colour, frame = 0, flip = false) {
  const b = BEAST[kind] || BEAST.hare, k = `alch:beast:${kind}:${colour}:${frame & 1}${flip ? 1 : 0}`, hit = peek(k);
  if (hit) return hit;
  const c = Array.isArray(colour) ? colour : [P.night, colour];
  const sp = bake(k, 24, 24, 12, 20, (p) => {
    const col = { ...FIX, ...b.col, C: c[1], D: c[0] }, h = b.rows.length, up = frame & 1 ? 2 : 0, x0 = 12 - (b.rows[0].length >> 1);
    const put = (rows, x, y) => grid(p, rows, flip ? 24 - x - rows[0].length : x, y, col, flip);
    put(b.legs[frame & 1], x0, 20 - 2); put(b.rows, x0, 18 - h - up + (up ? 1 : 0));
  }, { after: (p) => p.shadow(12, 21, 5, 1.2, 8) });
  sp.k = k;
  return sp;
}

// ---- stone and rime over a person's own sprite -----------------------------------------------------------------------
const COAT = new WeakMap();
const STONE = [P.stone0, P.stone0, P.stone1, P.slate3, P.mist], RIME = [P.slate3, P.mist, P.frost, P.bone, P.bone];
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const LUT = { stone: STONE.map(rgb), rime: RIME.map(rgb) };
/** sp with its body gone to stone, or white with rime from the ground up. The head stays as it is, so the face is still theirs. */
export function coatSprite(sp, how) {
  if (!sp || !sp.c || typeof document === 'undefined') return sp;
  let m = COAT.get(sp); if (!m) COAT.set(sp, (m = {}));
  if (m[how]) return m[how];
  const w = sp.c.width, h = sp.c.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); let d = null;
  try { d = SP.readPixels(sp.c, w, h); } catch (_) { d = null; }
  if (!d) return (m[how] = sp);
  const img = g.createImageData(w, h), o = img.data, L = LUT[how], stone = how === 'stone', head = Math.round(h * 0.46), foot = Math.round(h * 0.88);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, al = d[i + 3];
    o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = al;
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    if (al < 200 || lum < 24 || y > foot) continue;                                       // clear, outline or shadow
    const top = y > 0 && d[i - w * 4 + 3] < 96, on = stone ? y >= head : y >= Math.round(h * 0.62) || top || (y >= head && ((x + y) & 1));
    if (!on) continue;
    const q = L[Math.min(4, (lum / 52) | 0)], crack = stone && (x * 5 + y * 3) % 11 === 0;
    o[i] = crack ? 71 : q[0]; o[i + 1] = crack ? 73 : q[1]; o[i + 2] = crack ? 96 : q[2];
  }
  g.putImageData(img, 0, 0);
  return (m[how] = { ...sp, c, flash: null, rim: null, k: sp.k ? `${sp.k}:${how}` : undefined });
}

// ---- who has what on them --------------------------------------------------------------------------------------------
let EFF = new WeakMap();   // entity -> { at, list }: read five times a second
/** The effects on entity e at render time t: [{ aspect, until, strength }]. */
export function effectsNow(e, t) {
  let q = EFF.get(e);
  if (q && t >= q.at && t - q.at < 0.2) return q.list;
  const l = ask(FIGHT, 'effectsOn', e);
  if (!q) EFF.set(e, (q = { at: 0, list: null }));
  q.at = t; q.list = Array.isArray(l) && l.length ? l : null;
  return q.list;
}

// ---- panels ----------------------------------------------------------------------------------------------------------
/** A canvas px CSS px square: n x n art px of draw(p). Null outside a page. */
function canvasOf(px, n, draw, cls) {
  if (typeof document === 'undefined') return null;
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1, k = Math.max(1, Math.round((px * dpr) / n)), c = document.createElement('canvas');
  c.width = c.height = n * k; c.className = cls;
  if (c.style) { c.style.width = c.style.height = px + 'px'; c.style.imageRendering = 'pixelated'; }
  if (c.setAttribute) c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  draw(g, k);
  return c;
}
const gridIcon = (rows, col, px) => canvasOf(px, 12, (g, k) => grid({ rect(x, y, w, h, c) { g.fillStyle = c; g.fillRect(x * k, y * k, w * k, h * k); } }, rows, 0, 0, col), 'alch-ic');
const tone = (r) => ({ ...FIX, a: r[0], b: r[1], c: r[2] });
/** The icon of an effect, a base or a delivery, in colour. 24, 36 or 48 px draw every art pixel the same size. */
export const effectIcon = (id, px = 24) => gridIcon(aspectArt(id).icon, tone(aspectArt(id).r), px);
export const baseIcon = (id, px = 24) => gridIcon(baseArt(id).icon, tone(baseArt(id).r), px);
export const deliveryIcon = (id, px = 24) => gridIcon(DELIVERY_ART[id] || DELIVERY_ART.potion, tone([P.water, P.shallow, P.frost]), px);
/** An item with its mixture in it (16 art px: use 32 or 48 px). */
export const mixIcon = (delivery, key, px = 32) => canvasOf(px, 16, (g, k) => { const sp = mixSprite(delivery, key, 0); g.drawImage(sp.c, 2, 2, 16, 16, 0, 0, 16 * k, 16 * k); }, 'alch-ic');
const WAY = Object.freeze({ drink: 'potion', throw: 'flask', shot: 'coated', siege: 'vessel', machine: 'canister' });
/** What js/ui/alchui.js asks for: a picture of an effect ('fx'), a use ('way': drink, throw, shot, siege) or a base ('base'), and an item with its mixture. */
export function alchIcon(kind, id, px = 28) {
  if (kind === 'fx') return ASPECT_ART[id] ? effectIcon(id, px) : null;
  if (kind === 'way' || kind === 'delivery') return DELIVERY_ART[WAY[id] || id] ? deliveryIcon(WAY[id] || id, px) : null;
  return kind === 'base' ? baseIcon(id, px) : null;
}
export const alchThumb = (delivery, key, px = 32) => (ITEM[delivery] && key ? mixIcon(delivery, key, px) : null);
/** The deliveries as 12 px icons: a bottle to drink, a flask in flight, a coated head, a vessel with its straps. */
export const DELIVERY_ART = Object.freeze({
  potion: ['....uuu.....', '....uuu.....', '....mbm.....', '....mbm.....', '...mccbm....', '..mccbbbm...', '.mcwbbbbbm..', '.mcwbbbbbm..', '.mbbbbbbam..', '.mbbbbbaam..', '..mbbbaam...', '...mmmmm....'],
  flask: ['........uu..', '.s.....uuu..', '..s...mbm...', 's....tTt....', '.s..mcbbm...', '...mcwbbbm..', '..mcwbbbbbm.', '..mcbbbbbbm.', '..mbbbbbbam.', '..mbbbbbaam.', '...mbbbaam..', '....mmmmm...'],
  coated: ['........cccc', '.......ccwwb', '......ccwbbb', '......cbbbbb', '.....tTbbbb.', '....tT.bbb..', '...tT....a..', '..tT........', 'rtT.......a.', 'wrw.........', 'wwr.........', '.ww.........'],
  vessel: ['....gggg....', '...gggggg...', '..uuuuuuue..', '.uuuuuuuuee.', '.uccccccbue.', 'uubcwbbbbuee', 'uubwbbbbauee', '.ubbbbbaaue.', 'IIIIIIIIIIII', '.uuuuuuuee..', '..uuuuuee...', '...eeeee....'],
  canister: ['....ggg.....', '...ggggg....', '.....g......', '..gfffggtu..', '.gffggggttu.', '.tmmmmmmmmt.', '..mcwbbbbm..', '..mcbbbbbm..', '..mbbbbbam..', '.tmmmmmmmmt.', '.gffggggttu.', '..uuuuuuuu..'],   // v0.11.0 MART
});
/** The 16 x 16 one-bit bitmap of a 12 px grid as js/ui/icons.js writes it: ink and the dark tone are the holes. */
export function bitsOf(rows) {
  let h = '00000000';
  for (const r of rows) { let v = 0; for (let x = 0; x < 12; x++) if (r[x] !== '.' && !'kIS'.includes(r[x])) v |= 1 << (13 - x); h += v.toString(16).padStart(4, '0'); }
  return h + '00000000';
}

// ---- the clock -------------------------------------------------------------------------------------------------------
const CK = { t: -1, now: 0, tick: -1, moved: -9, run: false, still: false };
/** One step of the render clock a drawn frame: it runs only while the sim's tick moves and never under Reduce motion. */
export function alchClock(ctx, s) {
  const t = ctx.time || 0;
  if (t === CK.t) return CK;
  const dt = CK.t < 0 || t < CK.t ? 0 : Math.min(0.1, t - CK.t);
  if (t < CK.t) CK.moved = -9;
  CK.t = t; CK.still = !!ctx.reduceMotion;
  if (s && s.tick !== CK.tick) { CK.tick = s.tick; CK.moved = t; }
  CK.run = t - CK.moved < 0.35;
  if (CK.run) CK.now += dt;        // bursts live by it, so a pause holds them; still pictures use CK.still
  return CK;
}

// ---- the bench at work -----------------------------------------------------------------------------------------------
const BENCHES = new Map();   // building id -> { b, at, key, on }: read four times a second
/** What the alchemist's bench b is doing: { key, on }. key: the mixture in the retort (null: nothing, or plain chemicals). */
export function benchNow(s, b) {
  let e = BENCHES.get(b.id);
  if (e && e.b === b && CK.t >= e.at && CK.t - e.at < 0.25) return e;
  if (!e || e.b !== b) { if (BENCHES.size > 200) BENCHES.clear(); BENCHES.set(b.id, (e = { b, at: 0, key: null, on: false })); }
  e.at = CK.t; e.on = false; let key = null;
  for (const c of s.col || []) {
    const j = c.job, q = j && j.toils ? j.toils[j.i] : null;
    if (!q || q.t !== 'craft' || q.b !== b.id) continue;
    const bl = Array.isArray(b.bills) ? b.bills[q.bi] : null;
    e.on = true; key = q.mix || (bl && bl.ingredients && bl.ingredients.mix) || null;
    break;
  }
  if (e.on) e.key = typeof key === 'string' ? key : null; else if (e.key && !(b.bills || []).length) e.key = null;   // the last mixture stands in the glass
  return e;
}

/** Wrap the bench's entry (index.js installKit): it draws its own art and what is in the retort. */
export function installAlchemy2(registerArt, entryFor, getState, artMeta) {
  const id = 'alchemist', key = `struct.${id}`, m = artMeta(key);
  if (!m || m.kind !== 'struct') return [];
  const plain = entryFor(id, key, getState);
  const e = { ...plain, own: true, draw(g, b, ctx, st) {
    const s = (getState && getState()) || st || ctx.state;
    if (b.def !== id || b.st !== 'done' || !s || !s.col) { plain.draw(g, b, ctx, st); return; }
    alchClock(ctx, s);
    const q = benchNow(s, b), n = q.on && !CK.still ? (CK.now * 5 + b.id) & 3 : 0, sp = benchSprite(q.key, q.on, n, b.rot | 0);
    const x = b.x * T - sp.ax, y = b.y * T - sp.ay;
    g.drawImage(sp.c, x, y, sp.w, sp.h);
    if (b.hitT > 0) { const f = sp.flash || SP.flashOf(sp, sp.k, 0.5); g.globalAlpha = Math.min(1, b.hitT / 0.14) * 0.7; g.drawImage(f.c, x, y, sp.w, sp.h); g.globalAlpha = 1; }
  } };
  registerArt(id, e);
  return [id];
}

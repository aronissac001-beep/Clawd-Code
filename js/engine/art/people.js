// Colonist art (owner D; doc 14.6 "Human art with 4 hair styles x 6 palettes", 12.4 integer sprite
// keys, docs/ART-STYLE.md; EMBERCROWN-WORLD.md 7.2 item 5, 4.3). One pixel rig for every ancestry, 11-16 px
// tall in a 24 x 24 px cell. The rig is data-driven (W4.4): the ancestry ids come from js/data/ancestries.js
// (ANC_IDS, the four pre-W4 peoples first, append-only) and each row's `rig` gives the height (the leg,
// torso and head rows), the width offset (torso width), the head shape (oval, round, long, broad, thin)
// and part slots (ears, horns, tusks, frills, tail, snout, mantle, ridge, stripe, lantern, core, crown,
// wrap, hands, hooves, cracks); `hairless` rows draw no hair and use the hair index for a part variant.
// The four pre-W4 peoples keep their own accents and draw pixel for pixel as before in frames 0-7.
// Head (skin ramps per ancestry), hair (4 styles x 6 colours), beard (5), a tunic in the colour of the
// colonist's ROLE (miner ember, builder ochre, crafter blue, hauler green, generalist slate; other
// roles plum), trousers and trim from the look's clothes palette, profession looks (miner, cleric,
// runesmith), the tool in hand while working and the frames (FRAME):
//   0 idle (also the passing pose of the walk), 1-2 walk strides (the 4-frame cycle is 1, 0, 2, 0),
//   3-4 work swing (3 wind-up, 4 strike), 5 carry idle, 6-7 carry strides,
//   8 idle breath (sub-pixel: the collar lifts a shade; ember cracks and lantern flames pulse; idle alternates
//     0 and 8), 9 sit (on the ground, legs forward; also Kilnfolk dormancy), 10 sleep (lying, eyes shut, a
//     blanket), 11 eat (seated, a bowl; coal for a mineral diet).
// A cold-weather layer (hood and cloak, `cold`) is drawn over any frame (outdoors in Deepcold; the renderer decides).
// The look fields come from the colonist (schema.js `look`: { skin, hair, hairC, beard, cloth }).
//
//   colonistSprite(c, frame, flip, scale, tool?, prof?, cold?)  cached sprite; c: a colonist or { anc, look, role };
//                         tool: '' | pick | axe | hammer | saw | mallet | hoe | spear; prof: a look key; c.job.carry -> carry bundle
//   colonistKey(anc, look, frame, flip, tool, prof, role?, carry?, cold?)  the integer cache key (pre-W4 keys unchanged)
//   restFrame(c, t)       the still pose of a colonist's job (sleep, sit, eat) or the breathing idle 0 / 8 at time t (s)
//   downedSprite(c, flip)  a downed colonist lying on the ground (Stage 1b health)
//   toolOfJob(type, def)  the tool a job shows (mine: pick, chop: axe, build: hammer, craft at a bench: saw / mallet)
//   selectRing(on)        the pixel selection ring (a sprite drawn under a selected colonist)
//   PEOPLE_PARTS          kit parts for keys.js (body.*, hair.*, beard.*, clothes, outfit.*, held.* tools)
//   SKIN, HAIR_COLOURS, CLOTH, ROLE_TUNIC, skinRamps(anc), FRILL   the palettes (palette.js colours)
//   ANC_IDS, rigOf(anc)   the ancestry order of the keys and a row's rig (data, with the neutral default)
// Sprite box: 24 x 24 px (48 x 48 world units), anchor (12, 20) px at the feet.

import { PAL, RAMP } from './palette.js';
import { bake, Px, peek } from './pixel.js';
import { HAIR_STYLES, BEARDS, CLOTH_PALETTES } from './keys.js';
import { drawFolk } from './folk2.js';
import { DATA as ANCESTRIES } from '../../data/ancestries.js';

const P = PAL;
/** A plain soft shadow under the feet, behind the figure (no checker). */
function soft(p, r) { const g = p.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.fillStyle = 'rgba(20,12,30,0.38)'; g.fillRect(12 - r, 20, r * 2, 1); g.fillRect(12 - r + 1, 21, r * 2 - 2, 1); g.restore(); }
/** The kind of figure under trial (pictures only): 'a', 'b' or 'c'. */
export const CW = 48, CH = 48, CAX = 24, CAY = 40; // world units (px x 2)
const BW = 24, BH = 24, AX = 12, AY = 20;

/** Skin ramps [shadow, base, light] per ancestry. */
export const SKIN = Object.freeze([[P.tan, P.peach, P.bone], [P.umber3, P.sand, P.peach], [P.umber3, P.tan, P.sand], [P.umber2, P.umber3, P.tan], [P.umber1, P.umber2, P.umber3], [P.umber0, P.umber1, P.umber2]]);
const SKIN_SYLVARI = [[P.moss2, P.moss3, P.sand], [P.moss1, P.moss2, P.moss3], [P.umber3, P.sand, P.peach], [P.moss1, P.moss3, P.sand]];
const SKIN_EMBER = [[P.ember0, P.ember1, P.orange], [P.umber1, P.ember1, P.tan], [P.ember1, P.orange, P.sand], [P.ember0, P.umber2, P.ember1]];
// W4 peoples (4.3 looks): Murrow umber and ochre fur; Tarnfolk grey-green; Wendrel brown hide; Lamplost chalk;
// Kilnfolk basalt grey; Greyborn desaturated greys. Shadow leans cold, highlight warm (7.1).
const SKIN_NEW = {
  murrow: [[P.umber1, P.umber2, P.umber3], [P.umber2, P.umber3, P.tan], [P.umber0, P.umber1, P.umber2], [P.umber2, P.tan, P.sand]],
  tarnfolk: [[P.moss1, P.leaf, P.moss2], [P.leaf, P.moss2, P.slate3], [P.slate1, P.slate2, P.moss3], [P.moss0, P.leaf, P.teal]],
  wendrel: [[P.umber1, P.umber2, P.tan], [P.umber0, P.umber1, P.umber3], [P.umber2, P.umber3, P.sand], [P.stone0, P.stone1, P.mist]],
  lamplost: [[P.slate3, P.mist, P.bone], [P.stone1, P.mist, P.bone], [P.slate2, P.frost, P.bone]],
  kilnfolk: [[P.night, P.slate0, P.slate1], [P.slate0, P.slate1, P.slate2], [P.stone0, P.slate1, P.stone1]],
  greyborn: [[P.slate1, P.slate2, P.slate3], [P.slate2, P.slate3, P.mist], [P.stone0, P.stone1, P.slate3]],
  // PEOPLES3: Quillet sand and rust; Ostrel pale down; Rillkin sleek brown pelts; Lithen quartz, amethyst and blue spar;
  // Corvane dark plumage.
  quillet: [[P.umber2, P.umber3, P.tan], [P.ember0, P.umber2, P.umber3], [P.umber1, P.tan, P.sand], [P.stone0, P.stone1, P.sand]],
  ostrel: [[P.stone1, P.sand, P.bone], [P.umber3, P.tan, P.sand], [P.slate2, P.slate3, P.mist], [P.umber2, P.umber3, P.peach]],
  rillkin: [[P.umber0, P.umber1, P.umber2], [P.umber1, P.umber2, P.umber3], [P.umber0, P.umber2, P.tan], [P.slate0, P.slate1, P.stone1]],
  lithen: [[P.slate2, P.mist, P.frost], [P.plum1, P.violet, P.mist], [P.water, P.shallow, P.frost]],
  corvane: [[P.ink, P.night, P.slate1], [P.night, P.slate0, P.slate2], [P.umber0, P.umber1, P.stone0], [P.slate0, P.slate1, P.slate3]],
};
/** Ostrel crest plume colours [dark, light], by the look's hair colour. */
export const CREST = Object.freeze([[P.ember1, P.orange], [P.deep, P.shallow], [P.moss2, P.moss3], [P.plum1, P.rose], [P.umber2, P.gold], [P.ink, P.slate2]]);
/** Quillet quill colours [shaft, tip], by the look's hair colour. */
export const QUILL = Object.freeze([[P.umber0, P.sand], [P.ink, P.bone], [P.ember0, P.tan], [P.stone0, P.mist]]);
/** The skin ramps [shadow, base, light] of a people (unknown: the human ramps). */
export function skinRamps(anc) { return anc === 'sylvari' ? SKIN_SYLVARI : anc === 'emberkin' ? SKIN_EMBER : SKIN_NEW[anc] || SKIN; }
/** Tarnfolk frill colours [dark, light] (they show frill colour instead of hair), by the look's hair colour. */
export const FRILL = Object.freeze([[P.teal, P.mist], [P.rose, P.peach], [P.gold, P.flame], [P.shallow, P.frost], [P.violet, P.mist], [P.leaf, P.moss3]]);
/** Frame indices (see the header). */
export const FRAME = Object.freeze({ idle: 0, walk1: 1, walk2: 2, wind: 3, strike: 4, carry: 5, carry1: 6, carry2: 7, breath: 8, sit: 9, sleep: 10, eat: 11 });
/** Hair colours [dark, light]. */
export const HAIR_COLOURS = Object.freeze([[P.ink, P.night], [P.umber0, P.umber1], [P.umber1, P.umber2], [P.ember0, P.ember1], [P.tan, P.sand], [P.slate2, P.slate3]]);
/** Clothes palettes: [trousers dark, trousers, trim]. */
export const CLOTH = Object.freeze({
  russet: [P.ember0, P.umber1, P.tan], moss: [P.moss0, P.moss1, P.sand], slate: [P.slate0, P.slate1, P.mist],
  ochre: [P.umber0, P.umber2, P.gold], plum: [P.plum0, P.plum1, P.peach], teal: [P.deep, P.water, P.teal],
});
/** Tunic ramps [dark, mid, light] by role (js/data/roles.js ids); any other role wears plum. */
export const ROLE_TUNIC = Object.freeze({
  miner: [P.ember0, P.ember1, P.orange], builder: [P.umber2, P.tan, P.sand], crafter: [P.deep, P.water, P.shallow],
  hauler: [P.moss1, P.moss2, P.moss3], generalist: [P.slate1, P.slate2, P.slate3], other: [P.plum0, P.plum1, P.violet],
});
const ROLE_IX = { generalist: 0, miner: 1, builder: 2, crafter: 3, hauler: 4 };
const ROLE_IDS = ['generalist', 'miner', 'builder', 'crafter', 'hauler', 'other'];
/** Ancestry order of the sprite keys: the four pre-W4 peoples first (their keys never change), then data order. */
const LEGACY = ['human', 'sylvari', 'deepforge', 'emberkin'];
export const ANC_IDS = Object.freeze([...new Set([...LEGACY, ...ANCESTRIES.ancestry.map((r) => r.id)])]);
const ANC = Object.fromEntries(ANC_IDS.map((id, i) => [id, i]));
const ROWS = Object.fromEntries(ANCESTRIES.ancestry.map((r) => [r.id, r]));
const RIG0 = Object.freeze({ h: 15, w: 0, head: 'oval', parts: Object.freeze([]) });
/** A people's rig (data `rig`, the neutral human rig when left out or unknown). */
export function rigOf(anc) { const r = ROWS[anc] && ROWS[anc].rig; return r ? { ...RIG0, ...r, parts: r.parts || [] } : RIG0; }
const LOOKS = { '': 0, 'look.miner': 1, 'look.cleric': 2, 'look.runesmith': 3, miner: 1, cleric: 2, runesmith: 3 };
const LOOK_IDS = ['', 'miner', 'cleric', 'runesmith'];
const TOOLS = { '': 0, pick: 1, axe: 2, hammer: 3, saw: 4, mallet: 5, hoe: 6, spear: 7 };
const TOOL_IDS = ['', 'pick', 'axe', 'hammer', 'saw', 'mallet', 'hoe', 'spear'];
/** Carry bundles: 0 none, 1 logs, 2 stone, 3 a sack (anything else). */
const CARRY_OF = { wood: 1, stone: 2, block: 2, ore: 2, coal: 2, pillar: 2 };

/** The tool a job shows in hand. def: the bench def for craft jobs (carpenter: saw, mason: mallet). */
export function toolOfJob(type, def) {
  switch (type) {
    case 'mine': return 'pick';
    case 'chop': return 'axe';
    case 'build': case 'construct': case 'deconstruct': return 'hammer';
    case 'craft': case 'bill': return def === 'mason' ? 'mallet' : 'saw';
    case 'grow': case 'sow': return 'hoe';
    default: return '';
  }
}
/** Carry bundle index of a colonist (its job's carried stack), 0 when empty-handed. */
export function carryOf(c) {
  const j = c && c.job, k = j && j.carry && j.carry.k;
  return k ? CARRY_OF[k] || 3 : 0;
}
const roleOf = (c) => { const r = c && c.role ? (Array.isArray(c.role) ? c.role[0] : c.role) : 'generalist'; return r in ROLE_IX ? ROLE_IX[r] : r ? 5 : 0; };

/**
 * Integer sprite key (doc 12.4: integer keys, no strings per frame). The low 31 bits and the 2^32 base are the
 * pre-W4 layout (ancestry index low 2 bits, frames 0-7), so the four old peoples keep their keys; W4 adds the
 * ancestry index high bits at 2^35, the frame high bit (frames 8-11) at 2^37 and the cold layer at 2^38
 * (downedSprite adds 2^34, a bit no colonist key sets).
 */
export function colonistKey(anc, look, frame, flip, tool, prof, role = 0, carry = 0, cold = false) {
  const L = look || {}, ai = ANC[anc] | 0;
  const lo = ((ai & 3) | ((L.skin & 7) << 2) | ((L.hair & 3) << 5) | ((L.hairC & 7) << 8) | ((L.beard & 7) << 11) | ((L.cloth & 7) << 14)
    | ((LOOKS[prof || ''] | 0) << 17) | ((TOOLS[tool || ''] | 0) << 19) | ((frame & 7) << 22) | ((flip ? 1 : 0) << 25)) >>> 0;
  return 4294967296 + lo + (role & 7) * 67108864 + (carry & 3) * 536870912
    + ((ai >> 2) & 3) * 34359738368 + ((frame >> 3) & 1) * 137438953472 + (cold ? 274877906944 : 0);
}

/** Cached colonist sprite. c: a colonist (anc, look, role, job) or { anc, look, role }. cold: the hood and cloak. */
export function colonistSprite(c, frame = 0, flip = false, scale = 2, tool = '', prof = '', cold = false) {
  const anc = c.anc || 'human', look = c.look || {}, role = roleOf(c);
  frame = frame >= 0 && frame <= 11 ? frame | 0 : 0;
  const carry = frame >= 5 && frame <= 7 ? carryOf(c) || 3 : 0;
  if (frame >= 9) tool = '';
  const key = colonistKey(anc, look, frame, flip, tool, prof, role, carry, cold), hit = peek(key);
  if (hit) return hit;
  if (frame === FRAME.sleep) {
    return bake(key, BW, BH, AX, AY, (p) => {
      lying(p, flip, (q) => drawColonist(q, anc, look, 0, '', prof, role, 0, { cold, shut: true }));
      blanket(p, look, flip);
    }, { after: (p) => soft(p, 8) });
  }
  let head = null;
  const out = bake(key, BW, BH, AX, AY, (p) => {
    if (flip) { p.g.translate(BW, 0); p.g.scale(-1, 1); }
    const h = drawColonist(p, anc, look, frame, tool, prof, role, carry, { cold });
    if (h) head = { x: flip ? BW - h.x - h.w : h.x, y: h.y, w: h.w };
    if (flip) p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => soft(p, 5) });
  if (head) out.head = head;
  out.ty = bodyRow(anc, frame);   // wound marks sit on the body (art/combat2.js)
  return out;
}

/**
 * The still pose of a colonist's current job, for the renderer while the colonist is not walking: 10 sleep
 * (sleep, bed rest, a catatonic lie), 9 sit (a dormant Kilnfolk, a sulk), 11 eat (at the eat toil), else
 * the breathing idle (0 and 8 alternating about every 1.6 s, phased by id). t: seconds (render time).
 */
export function restFrame(c, t = 0) {
  const j = c && c.job, ty = j && j.type, toil = j && j.toils && j.i < j.toils.length ? j.toils[j.i] : null, tt = toil && toil.t;
  if (ty === 'sleep' && tt === 'sleep') return toil.dorm ? FRAME.sit : FRAME.sleep;
  if ((ty === 'bedrest' && tt === 'bedrest') || (ty === 'catatonic' && tt === 'wait')) return FRAME.sleep;
  if (ty === 'eat' && tt === 'eat') return FRAME.eat;
  if (ty === 'sulk' && tt === 'wait') return FRAME.sit;
  return ((t * 0.625 + ((c && c.id) | 0) * 0.37) | 0) & 1 ? FRAME.breath : FRAME.idle;
}

/** The top row of the body in the cell (12 for a tall people; a short people or a seated person: lower). */
export function bodyRow(anc, frame = 0) { const G = geom(ANC_IDS.includes(anc) ? anc : 'human', rigOf(anc)); return G.ty + (frame === FRAME.sit || frame === FRAME.eat ? Math.max(0, G.legH - 1) : 0); }
/** Body rows of a rig: torso (tx, ty, tw, th), head (hx, hy, hw, hh), leg rows; the pre-W4 peoples keep their numbers. */
function geom(a, rig) {
  if (LEGACY.includes(a)) {
    const short = a === 'deepforge' ? 1 : 0;
    return { legacy: true, short, tx: 9 - short, tw: 6 + short * 2, ty: 12 + short, th: 5 - short, hx: 9, hy: 7 + short, hw: 6, hh: 5, legH: 3, head: 'oval' };
  }
  const h = Math.max(10, Math.min(18, rig.h | 0 || 15)), d = 15 - h;
  const legH = d >= 4 ? 1 : d >= 2 ? 2 : 3, th = h >= 16 ? 6 : d >= 1 ? 4 : 5;
  const head = rig.head || 'oval', hw = head === 'round' || head === 'broad' ? 7 : head === 'thin' ? 5 : 6, hh = head === 'long' ? 6 : 5;
  const tw = Math.max(4, Math.min(10, 6 + 2 * (rig.w | 0))), tx = 12 - (tw >> 1), ty = 20 - legH - th;
  return { legacy: false, short: 0, tx, tw, ty, th, hx: 12 - (hw >> 1), hy: ty - hh, hw, hh, legH, head };
}

/**
 * Draw a colonist into a 24 x 24 px cell (feet on row 20), facing right. role: ROLE_IDS index;
 * carry: bundle index (frames 5-7). o: { cold, shut } (the cold layer; eyes shut for the sleep pose).
 */
export function drawColonist(p, anc, look, frame, tool = '', prof = '', role = 0, carry = 0, o = null) {
  return drawFolk(p, 'a', anc, look, frame, tool, prof, role, carry, o);
  const a = ANC_IDS.includes(anc) ? anc : 'human';
  const rig = rigOf(a), parts = rig.parts, has = (k) => !LEGACY.includes(a) && parts.includes(k);
  const L = look || {};
  const skins = skinRamps(a);
  const sk = skins[(L.skin | 0) % skins.length];
  const hc = HAIR_COLOURS[(L.hairC | 0) % 6];
  const cl = CLOTH[CLOTH_PALETTES[(L.cloth | 0) % 6]];
  const style = rig.hairless ? 'none' : HAIR_STYLES[(L.hair | 0) % 4];
  const beard = a === 'sylvari' || rig.hairless ? 'none' : BEARDS[(L.beard | 0) % 5];
  const pf = typeof prof === 'string' ? prof.replace('look.', '') : '';
  const tun = pf === 'cleric' ? [P.slate3, P.mist, P.bone] : ROLE_TUNIC[ROLE_IDS[role] || 'generalist'];
  const G = geom(a, rig), short = G.short; // deepforge: a head shorter, a pixel wider
  const cold = !!(o && o.cold), shut = !!(o && o.shut);
  const breath = frame === 8, sit = frame === 9 || frame === 11, eat = frame === 11;
  const work = frame === 3 || frame === 4, carrying = frame >= 5 && frame <= 7;
  const stride = frame === 1 || frame === 6 ? 1 : frame === 2 || frame === 7 ? 2 : 0;
  const sy = sit ? Math.max(0, G.legH - 1) : 0; // seated: the upper body sinks to the hips on row 19
  const tx = G.tx, tw = G.tw, ty = G.ty + sy, th = G.th, hx = G.hx, hy = G.hy + sy, hw = G.hw;
  const legTop = 20 - G.legH;
  const pulse = breath ? P.gold : P.orange; // Kilnfolk cracks and core
  const hoof = has('hooves');
  // a Lamplost lantern pole rides behind the body (the lantern hangs above the back shoulder)
  if (has('lantern')) { const lx = tx - 2, ly = ty - 7; p.vl(lx, ly, 20 - ly, WOODH); p.hl(lx - 1, ly, 3, P.umber1); p.rect(lx - 2, ly + 1, 3, 3, P.umber1); p.px(lx - 1, ly + 2, breath ? P.flame : P.gold); }
  // PEOPLES3 parts behind the body: the Corvane folded wing-cloak, the Quillet back quills
  if (has('wings')) {
    const wt = sit ? ty : ty - 1;
    p.rect(tx - 2, wt + 1, 2, th + (sit ? 1 : 3), sk[0]); p.vl(tx - 2, wt + 1, th + (sit ? 0 : 2), sk[1]);
    p.px(tx - 2, wt, sk[1]); p.px(tx - 3, wt - 1, sk[0]); p.px(tx - 1, wt, sk[0]);
    for (let k = 0; k < th + 2; k += 2) p.px(tx - 3, wt + 2 + k, sk[0]);
  }
  if (has('quills')) { const q = QUILL[(L.hairC | 0) % QUILL.length]; for (let k = 0; k < th + 1; k += 2) { p.px(tx - 1, ty + k, q[0]); p.px(tx - 2, ty + k - 1, q[0]); if (!(k & 2)) p.px(tx - 3, ty + k - 2, q[1]); } }
  // a tail behind (rig part 'tail')
  // (it was a one-pixel line, a thin stick behind the legs): the Ostrel carry a feather plume in their crest colours,
  // fanned back from the hips; the Rillkin a thick tail tapering to the ground
  if (has('tail')) {
    const b = ty + th;
    if (a === 'ostrel') {
      const c = CREST[(L.hairC | 0) % CREST.length], lift = breath ? 1 : 0;
      p.rect(tx - 2, b - 3, 2, 3, c[0]);
      p.hl(tx - 4, b - 4 - lift, 3, c[1]); p.hl(tx - 5, b - 3 - lift, 3, c[0]); p.hl(tx - 5, b - 2, 3, c[1]); p.hl(tx - 4, b - 1, 2, c[0]);
      p.px(tx - 6, b - 3 - lift, c[1]); p.px(tx - 3, b - 2, P.ink);
    } else {
      p.rect(tx - 2, b - 2, 2, 3, sk[0]); p.px(tx - 2, b - 2, sk[1]);
      p.rect(tx - 4, b, 2, 2, sk[0]); p.px(tx - 4, b, sk[1]); p.px(tx - 5, Math.min(20, b + 1), sk[1]);
    }
  }
  // legs and boots (rows legTop..19, boots on row 20)
  const leg = (x, c) => { p.rect(x, legTop, 2, G.legH, c); p.rect(x, 20, 2, 1, hoof ? P.ink : P.umber0); if (hoof) p.px(x + 1, 20, P.night); };
  if (sit) { // seated on the ground, legs forward along rows 19-20
    const lc = pf === 'cleric' ? tun : null;
    p.rect(tx + 1, 19, tw + 1, 2, lc ? lc[1] : cl[1]); p.hl(tx + 1, 20, tw + 1, lc ? lc[0] : cl[0]);
    p.rect(tx + tw + 2, 19, 1, 2, hoof ? P.ink : P.umber0); p.px(tx + tw + 2, 18, hoof ? P.night : P.umber1);
  } else if (pf === 'cleric') { p.rect(tx, legTop - 1, tw + 1, G.legH + 1, tun[1]); p.vl(tx + tw, legTop - 1, G.legH + 1, tun[0]); p.rect(10, 20, 2, 1, P.umber0); p.rect(13, 20, 2, 1, P.umber0); }
  else if (stride === 1) { leg(9, cl[0]); leg(13, cl[1]); p.px(15, 20, P.umber0); }
  else if (stride === 2) { leg(9, cl[1]); leg(13, cl[0]); p.px(15, 20, P.umber0); }
  else { leg(10, cl[0]); leg(12, cl[1]); p.px(14, 20, P.umber0); }
  // back arm (behind the body)
  const swing = stride === 1 ? 1 : stride === 2 ? -1 : 0;
  if (!carrying) { p.rect(tx - 1, ty + (swing > 0 ? 1 : 0), 1, 4, tun[0]); p.px(tx - 1, ty + 4 + (swing > 0 ? 1 : 0), sk[0]); }
  if (cold) p.rect(tx - 1, ty, 1, th + (sit ? 1 : 2), cl[0]); // the cloak's back drape
  // torso: tunic lit from the top-left, belt with a buckle, the palette's trim at the collar
  p.rect(tx, ty, tw, th, tun[1]); p.vl(tx, ty, th, tun[2]); p.vl(tx + tw - 1, ty, th, tun[0]); p.hl(tx, ty + th - 1, tw, tun[0]);
  p.hl(tx + 1, ty, tw - 2, breath ? tun[2] : cl[2]); // breath: the collar lifts a shade (sub-pixel, 7.1)
  if (pf !== 'cleric') { p.hl(tx, ty + th - 2, tw, P.umber0); p.px(tx + (tw >> 1), ty + th - 2, P.gold); }
  else p.vl(tx + (tw >> 1), ty, th + 3 - sy, P.gold);
  if (pf === 'runesmith') { p.rect(tx + 1, ty + 1, tw - 2, th + 2 - sy, P.umber2); p.hl(tx + 1, ty + 1, tw - 2, P.umber3); }
  if (pf === 'miner') p.hl(tx, ty + 1, tw, P.umber2);
  if (has('core')) { const cx = tx + (tw >> 1); p.px(cx - 1, ty + 1, P.ember1); p.px(cx, ty + 1, pulse); p.px(cx - 1, ty + 2, pulse); p.px(cx, ty + 2, breath ? P.flame : P.gold); }
  if (has('mantle')) { const mc = hc; p.rect(tx - 1, ty, tw + 2, 2, mc[0]); p.px(tx, ty, mc[1]); p.px(tx + 2, ty, mc[1]); for (let i = 0; i < tw + 2; i += 2) p.px(tx - 1 + i, ty + 2, mc[0]); }
  if (has('wrap')) { p.rect(tx - 1, ty, tw + 1, 2, P.stone0); p.hl(tx, ty, tw - 1, P.stone1); for (let i = 0; i < tw; i += 2) p.px(tx + i, ty + th, P.stone0); p.px(tx + tw - 1, ty + th + 1, P.stone0); }
  if (cold) { p.hl(tx - 1, ty, tw + 1, cl[1]); p.hl(tx, ty + 1, tw - 1, cl[0]); p.px(tx + tw - 1, ty, P.bone); p.px(tx + tw - 1, ty + 1, P.frost); }
  // head: the rig's shape (pre-W4 peoples: 6 x 5 with cut corners), two eyes (facing right), the ancestry's parts
  drawHead(p, G, sk, hx, hy);
  const ex0 = hx + hw - 4, ex1 = hx + hw - 2, ey = hy + 2;
  if (shut) { p.px(ex0, ey, sk[0]); p.px(ex1, ey, sk[0]); }
  else if (a === 'lamplost') { p.px(ex0, ey, P.frost); p.px(ex1, ey, P.frost); p.px(ex0, ey + 1, P.shallow); p.px(ex1, ey + 1, P.shallow); }
  else if (a === 'greyborn') { p.px(ex0, ey, P.violet); p.px(ex1, ey, P.violet); }
  else if (a === 'kilnfolk') { p.px(ex0, ey, pulse); p.px(ex1, ey, P.flame); }
  else if (a === 'lithen') { p.px(ex0, ey, P.frost); p.px(ex1, ey, breath ? P.teal : P.frost); }
  else if (a === 'corvane') { p.px(ex0, ey, P.gold); p.px(ex1, ey, P.gold); p.px(ex1, ey + 1, P.ink); }
  else if (a === 'rillkin') { p.px(ex0, ey, P.ink); p.px(ex1, ey, P.ink); p.px(ex1, ey - 1, P.ink); p.px(ex0, ey - 1, P.ink); }
  else { p.px(ex0, ey, P.ink); p.px(ex1, ey, P.ink); }
  if (a === 'sylvari') { p.px(hx - 1, hy + 1, sk[1]); p.px(hx - 2, hy, sk[1]); }
  if (a === 'emberkin') { p.px(hx + 1, hy - 1, P.umber0); p.px(hx + 1, hy - 2, P.umber0); p.px(hx + 4, hy - 1, P.umber0); p.px(hx + 4, hy - 2, P.umber0); p.px(hx + 1, hy + 3, P.gold); }
  if (!LEGACY.includes(a)) drawParts(p, a, parts, G, sk, hc, L, hx, hy, breath, pulse);
  drawBeard(p, beard, hx, hy, hc, short);
  const covered = pf === 'miner' || pf === 'cleric' || cold;
  drawHair(p, style, hx, hy, hc, covered, hw);
  // Stage 2 ancestry accents over the hair (doc 4.1): Sylvari long ears and a leaf sprig; Deepforge a
  // heavy brow and a gold beard bead; Emberkin swept bone horns and eyes that glow like coals
  if (a === 'sylvari') { p.px(hx - 1, hy + 1, sk[1]); p.px(hx - 2, hy, sk[2]); p.px(hx - 3, hy - 1, sk[1]); if (!covered) { p.px(hx + 4, hy - 2, P.moss3); p.px(hx + 5, hy - 3, P.moss2); p.px(hx + 3, hy - 2, P.moss2); } }
  if (a === 'deepforge') { p.hl(hx + 1, hy + 1, 5, sk[0]); p.px(hx + 3, hy + 6 - short, P.gold); p.px(hx + 6, hy + 2, sk[1]); }
  if (a === 'emberkin') {
    if (!covered) { p.px(hx, hy - 1, P.stone1); p.px(hx - 1, hy - 2, P.bone); p.px(hx + 5, hy - 1, P.stone1); p.px(hx + 6, hy - 2, P.bone); }
    if (!shut) { p.px(hx + 2, hy + 2, P.gold); p.px(hx + 4, hy + 2, P.flame); }
  }
  if (cold) { // the hood (the face stays clear); horns and the shard crown come through it
    p.rect(hx - 1, hy - 1, hw + 1, 2, cl[1]); p.vl(hx - 1, hy + 1, 4, cl[0]); p.vl(hx, hy + 1, 2, cl[0]); p.px(hx + hw - 1, hy - 1, cl[2]); p.px(hx + hw - 1, hy, P.bone);
    if (has('horns')) hornsOf(p, hx, hy, hw);
    if (has('crown')) crownOf(p, hx, hy, hw, L);
  } else if (pf === 'miner') { p.rect(hx, hy - 1, hw, 2, P.umber2); p.hl(hx - 1, hy + 1, hw + 2, P.umber1); p.rect(hx + 2, hy - 3, 1, 2, P.bone); p.px(hx + 2, hy - 4, P.gold); }
  else if (pf === 'cleric') { p.rect(hx - 1, hy - 1, hw + 2, 2, P.mist); p.vl(hx - 1, hy + 1, 4, P.mist); p.vl(hx - 1, hy + 1, 4, P.slate3); p.hl(hx, hy - 1, hw, P.bone); }
  else if (pf === 'runesmith') { p.hl(hx, hy, hw, P.umber0); p.px(hx + 2, hy, P.teal); p.px(hx + 4, hy, P.teal); }
  // front arm, the tool or the carried bundle
  const ax = tx + tw, ay = ty, hand = has('hands') ? (a === 'murrow' || a === 'quillet' ? P.bone : P.teal) : null;
  if (eat) { // a bowl held at the chest, the spoon hand at the mouth
    p.px(ax, ay, tun[0]); p.px(ax, ay + 1, tun[0]); p.px(ax + 1, ay - 1, sk[1]);
    const coal = (ROWS[a] && ROWS[a].diet) === 'mineral';
    p.rect(ax - 1, ay + 3, 4, 2, P.umber2); p.hl(ax - 1, ay + 3, 4, coal ? P.ink : P.tan); p.px(ax, ay + 3, coal ? P.slate1 : P.sand); p.px(ax + 2, ay + 5, P.umber1);
  } else if (carrying) {
    drawBundle(p, carry, ax - 2, ay - 2);
    p.px(ax - 1, ay + 1, sk[1]); p.px(tx - 1, ay + 1, sk[0]);
  } else if (work && tool) {
    if (frame === 3) { p.vl(ax, ay - 2, 3, tun[1]); p.px(ax, ay - 3, sk[1]); drawTool(p, tool, ax, ay - 3, 'up'); }
    else { p.px(ax, ay, tun[1]); p.px(ax + 1, ay + 1, tun[1]); p.px(ax + 2, ay + 2, sk[1]); drawTool(p, tool, ax + 2, ay + 2, 'down'); }
  } else if (tool === 'spear') { // drafted, at rest or walking: the spear held upright in the front hand
    p.rect(ax, ay, 1, 3, tun[0]); p.px(ax + 1, ay + 2, sk[1]);
    p.vl(ax + 2, ay - 7, 13, WOODH); p.px(ax + 2, ay + 1, P.tan);
    p.rect(ax + 1, ay - 10, 3, 2, P.slate2); p.px(ax + 2, ay - 11, P.mist); p.px(ax + 1, ay - 10, P.slate3);
  } else {
    p.rect(ax, ay, 1, 4, tun[0]); p.px(ax + (swing < 0 ? 1 : 0), ay + 4, sk[1]);
    if (hand) { p.px(ax + (swing < 0 ? 2 : 1), ay + 4, hand); if (a === 'murrow') p.px(ax + (swing < 0 ? 1 : 0), ay + 5, sk[1]); }
  }
  if (cold) p.px(tx - 1, ty + th + (sit ? 0 : 1), P.bone); // cloak hem
}
/** The head of a rig's shape at (hx, hy), lit from the top-left (pre-W4 peoples: the 6 x 5 oval). */
function drawHead(p, G, sk, hx, hy) {
  const hw = G.hw, hh = G.hh;
  p.rect(hx, hy, hw, hh, sk[1]);
  p.vl(hx, hy + 1, hh - 2, sk[0]); p.hl(hx + 1, hy + hh - 1, hw - 1, sk[0]); p.px(hx + hw - 2, hy + 1, sk[2]);
  switch (G.head) {
    case 'round': // a full round burrower's head: two corners cut each side on top, a soft chin
      clearPx(p, hx, hy); clearPx(p, hx + 1, hy); clearPx(p, hx + hw - 1, hy); clearPx(p, hx, hy + hh - 1); clearPx(p, hx + hw - 1, hy + hh - 1); break;
    case 'long': // a long face: the muzzle juts one pixel forward at the bottom, the crown narrower
      clearPx(p, hx, hy); clearPx(p, hx + hw - 1, hy); clearPx(p, hx, hy + hh - 1); p.rect(hx + hw, hy + 3, 1, 2, sk[1]); p.px(hx + hw, hy + 4, sk[0]); break;
    case 'broad': // square jaw: only the top corners cut
      clearPx(p, hx, hy); clearPx(p, hx + hw - 1, hy); p.hl(hx + 1, hy + hh - 1, hw - 2, sk[0]); break;
    default: // oval, thin
      clearPx(p, hx, hy); clearPx(p, hx + hw - 1, hy); clearPx(p, hx, hy + hh - 1); clearPx(p, hx + hw - 1, hy + hh - 1); break;
  }
}
const hornsOf = (p, hx, hy, hw) => { // two curled horns: up from the temples, curling back
  for (const [x, d] of [[hx, -1], [hx + hw - 2, 1]]) { p.px(x, hy - 1, P.stone1); p.px(x + d, hy - 2, P.bone); p.px(x + d, hy - 3, P.bone); p.px(x, hy - 4, P.stone1); p.px(x - d, hy - 3, P.stone0); }
};
const crownOf = (p, hx, hy, hw, L) => { // a crown of stone shards (the hair index picks how many stand tall)
  const tall = (L.hair | 0) % 2;
  for (let i = 0, x = hx + 1; x < hx + hw - 1; x += 2, i++) { const hgt = 2 + ((i + tall) & 1); p.vl(x, hy - hgt, hgt, P.slate2); p.px(x, hy - hgt, P.mist); }
};
/** The W4 rig parts (4.3 looks), drawn after the head and before the hair. */
function drawParts(p, a, parts, G, sk, hc, L, hx, hy, breath, pulse) {
  const hw = G.hw, v = (L.hair | 0);
  for (const part of parts) {
    switch (part) {
      case 'snout': p.rect(hx + hw - 2, hy + 3, 2, 2, P.peach); p.px(hx + hw, hy + 3, P.rose); p.px(hx + hw - 1, hy + 4, P.sand); break;
      case 'ridge': p.hl(hx + 1, hy, hw - 2, sk[0]); p.px(hx + 1, hy - 1, sk[0]); p.px(hx + 3, hy - 1, sk[0]); p.px(hx + 4, hy - 1, P.peach); if (v === 1) p.px(hx + 2, hy - 1, sk[2]); if (v === 2) p.px(hx + hw - 3, hy + 3, sk[2]); break;
      case 'frills': { const f = FRILL[(L.hairC | 0) % FRILL.length], tall = v & 1, wide = v >> 1; // gill frills at the jaw and a crest
        p.vl(hx - 1, hy + 1, 3, f[0]); p.px(hx - 2, hy + 1 + tall, f[1]); if (wide) p.px(hx - 2, hy + 3, f[0]);
        p.hl(hx + 1, hy - 1, hw - 2, f[0]); p.px(hx + 2, hy - 1 - tall, f[1]); p.px(hx + 4, hy - 1, f[1]); break; }
      case 'stripe': p.hl(hx + 1, hy, hw - 2, sk[0]); p.px(hx, hy + 1, sk[0]); break;
      case 'horns': hornsOf(p, hx, hy, hw); break;
      case 'ears': p.px(hx - 1, hy + 1, sk[1]); p.px(hx - 2, hy, sk[2]); break;
      case 'tusks': p.px(hx + hw - 1, hy + 4, P.bone); p.px(hx + hw - 1, hy + 3, P.bone); break;
      case 'cracks': p.px(hx + 1, hy + 1, pulse); p.px(hx + 2, hy + 3 + (v & 1), pulse); p.px(hx + hw - 2, hy + 4, breath ? P.flame : pulse); break;
      case 'crown': crownOf(p, hx, hy, hw, L); break;
      case 'wrap': p.rect(hx - 1, hy - 1, hw + 1, 2, P.stone0); p.hl(hx, hy - 1, hw - 1, P.stone1); p.vl(hx - 1, hy + 1, 5, P.stone0); p.px(hx - 2, hy + 4, P.stone0); break;
      // PEOPLES3 head parts
      case 'quills': { const q = QUILL[(L.hairC | 0) % QUILL.length]; // a fan of quills from the crown back
        for (let i = 0; i < hw - 1; i += 2) { p.px(hx + i, hy - 1, q[0]); p.px(hx + i - 1, hy - 2, q[0]); p.px(hx + i - 2, hy - 3, q[1]); }
        p.px(hx - 1, hy + 1, q[0]); p.px(hx - 2, hy, q[1]); if (v === 1) p.px(hx + hw - 2, hy - 2, q[1]); break; }
      case 'crest': { const c = CREST[(L.hairC | 0) % CREST.length]; // a plume swept back from the crown
        p.vl(hx + 1, hy - 3, 3, c[0]); p.px(hx, hy - 4, c[1]); p.px(hx - 1, hy - 3, c[0]); p.px(hx + 2, hy - 2, c[1]);
        if (v & 1) { p.px(hx - 2, hy - 4, c[1]); p.px(hx + 3, hy - 1, c[0]); } break; }
      case 'whiskers': p.px(hx + 1, hy - 1, sk[0]); p.px(hx + hw - 3, hy - 1, sk[0]); p.px(hx + hw - 1, hy + 2, P.ink);
        p.px(hx + hw, hy + 3, P.mist); p.px(hx + hw + 1, hy + 2, P.bone); p.px(hx + hw + 1, hy + 4, P.bone); p.hl(hx + 2, hy + 4, hw - 3, sk[2]); break;
      case 'facets': { const cx = G.tx + (G.tw >> 1); // crystal spikes on the crown and the shoulders, a gem at the chest
        p.px(hx + 1, hy - 1, sk[2]); p.vl(hx + 3, hy - 2, 2, sk[1]); p.px(hx + 3, hy - 3, P.frost); p.px(hx + hw - 2, hy - 1, sk[2]);
        p.px(hx + 1, hy + 1, sk[2]); p.px(hx + 2, hy + 2, P.frost);
        p.vl(G.tx - 1, G.ty - 1, 2, sk[1]); p.px(G.tx - 1, G.ty - 2, P.frost); p.vl(G.tx + G.tw, G.ty - 1, 2, sk[0]);
        p.px(cx - 1, G.ty + 1, breath ? P.frost : P.teal); p.px(cx, G.ty + 2, P.teal); break; }
      case 'beak': p.rect(hx + hw, hy + 2, 2, 1, P.gold); p.px(hx + hw, hy + 3, P.umber3); p.px(hx + hw + 2, hy + 2, P.umber3); p.px(hx + 1, hy - 1, sk[1]); p.px(hx, hy - 2, sk[0]); break;
      default: break; // lantern, core, mantle, hands, hooves, tail: drawn with the body
    }
  }
}
function clearPx(p, x, y) { p.g.clearRect(x + p.ox, y + p.oy, 1, 1); }

function drawHair(p, style, hx, hy, c, covered, hw = 6) {
  const [d, l] = c;
  if (style === 'none') return;
  if (covered) { p.vl(hx, hy + 1, 2, d); return; }
  switch (style) {
    case 'cropped':
      p.hl(hx + 1, hy - 1, hw - 2, d); p.hl(hx, hy, hw, d); p.vl(hx, hy + 1, 2, d); p.px(hx + 2, hy - 1, l); p.px(hx + 3, hy, l);
      break;
    case 'braid':
      p.hl(hx + 1, hy - 1, hw - 2, d); p.hl(hx, hy, hw, d); p.vl(hx, hy + 1, 2, d); p.px(hx + 3, hy - 1, l);
      for (let k = 0; k < 5; k++) p.px(hx - 1, hy + 2 + k, k & 1 ? l : d);
      p.px(hx - 1, hy + 7, P.gold);
      break;
    case 'mane':
      p.hl(hx, hy - 1, hw, d); p.hl(hx - 1, hy, hw + 1, d); p.rect(hx - 1, hy + 1, 2, 5, d); p.px(hx + hw - 1, hy + 1, d);
      p.px(hx + 2, hy - 1, l); p.px(hx + 4, hy, l); p.vl(hx - 1, hy + 2, 3, l);
      break;
    case 'topknot':
      p.hl(hx, hy, hw, d); p.px(hx, hy + 1, d); p.rect(hx + 2, hy - 3, 3, 2, d); p.px(hx + 3, hy - 3, l); p.px(hx + 3, hy - 1, P.gold);
      break;
    default: break;
  }
}
function drawBeard(p, beard, hx, hy, c, big) {
  const [d, l] = c;
  switch (beard) {
    case 'stubble': p.dither(hx + 2, hy + 3, 4, 2, d, 6); break;
    case 'short': p.hl(hx + 2, hy + 4, 4, d); p.px(hx + 5, hy + 3, d); p.px(hx + 3, hy + 4, l); break;
    case 'full': p.rect(hx + 1, hy + 3, 5, 2 + big, d); p.hl(hx + 2, hy + 5 + big, 3, d); p.px(hx + 3, hy + 4, l); p.px(hx + 4, hy + 2, d); break;
    case 'forked': p.rect(hx + 1, hy + 3, 5, 2, d); p.px(hx + 2, hy + 5, d); p.px(hx + 4, hy + 5, d); p.px(hx + 2, hy + 6, l); p.px(hx + 4, hy + 6, l); break;
    default: break;
  }
}
const WOODH = P.umber2;
/** A tool held at (x, y) (the hand): 'up' raised behind the head (wind-up), 'down' swung forward (strike), 'rest' shown alone. */
function drawTool(p, tool, x, y, pose) {
  const up = pose === 'up';
  // handle: up -> runs up-left from the hand; down -> runs down-right
  const hx = up ? x - 3 : x + 4, hy = up ? y - 5 : y + 3;
  if (tool !== 'saw' && tool !== 'spear') p.line(x, y, hx, hy, WOODH);
  switch (tool) {
    case 'pick': if (up) { p.line(hx - 3, hy + 1, hx + 2, hy - 2, P.slate3); p.px(hx - 3, hy + 2, P.slate2); p.px(hx + 2, hy - 2, P.mist); } else { p.line(hx - 2, hy + 3, hx + 1, hy - 2, P.slate3); p.px(hx - 2, hy + 3, P.mist); } break;
    case 'axe': if (up) { p.rect(hx - 2, hy - 1, 3, 3, P.slate3); p.px(hx - 2, hy - 1, P.mist); } else { p.rect(hx, hy - 2, 3, 3, P.slate3); p.px(hx + 2, hy, P.mist); } break;
    case 'hammer': if (up) { p.rect(hx - 2, hy - 1, 4, 2, P.slate2); p.hl(hx - 2, hy - 1, 4, P.slate3); } else { p.rect(hx - 1, hy, 2, 3, P.slate2); p.vl(hx - 1, hy, 3, P.slate3); } break;
    case 'mallet': if (up) { p.rect(hx - 2, hy - 2, 4, 3, P.umber3); p.hl(hx - 2, hy - 2, 4, P.tan); } else { p.rect(hx - 1, hy, 3, 3, P.umber3); p.vl(hx - 1, hy, 3, P.tan); } break;
    case 'saw': { const dx = up ? -1 : 1, dy = up ? -1 : 1; p.px(x, y, P.umber2); for (let k = 1; k <= 5; k++) p.px(x + dx * k, y + dy * k, k & 1 ? P.mist : P.slate3); break; }
    case 'hoe': if (up) { p.rect(hx - 2, hy, 2, 2, P.slate2); } else { p.rect(hx, hy, 3, 1, P.slate2); p.px(hx + 2, hy - 1, P.slate3); } break;
    case 'spear': // a long haft: raised over the shoulder (wind-up), then thrust level (strike)
      if (up) { p.line(x - 4, y + 4, x + 3, y - 5, WOODH); p.px(x + 4, y - 6, P.slate3); p.px(x + 5, y - 7, P.mist); p.px(x + 4, y - 7, P.slate2); }
      else { p.hl(x - 6, y, 11, WOODH); p.px(x - 1, y, P.tan); p.rect(x + 5, y - 1, 2, 3, P.slate2); p.px(x + 7, y, P.mist); p.px(x + 5, y - 1, P.slate3); }
      break;
    default: break;
  }
}
function drawBundle(p, carry, x, y) {
  if (carry === 1) { // logs
    for (let k = 0; k < 2; k++) { p.rect(x - 2, y + k * 2, 6, 2, RAMP.wood[1]); p.hl(x - 2, y + k * 2, 6, RAMP.wood[2]); p.px(x + 4, y + k * 2, RAMP.wood[3]); }
  } else if (carry === 2) { // a stone
    p.rect(x - 1, y, 5, 4, P.slate2); p.hl(x - 1, y, 5, P.slate3); p.px(x + 3, y + 3, P.slate1);
  } else { // a sack
    p.rect(x - 1, y, 5, 4, P.tan); p.hl(x - 1, y, 5, P.sand); p.px(x + 1, y - 1, P.umber2); p.px(x + 3, y + 3, P.umber3);
  }
}

/** Draw a standing figure turned a quarter onto its back (head to the west), as the downed and sleep poses do. */
function lying(p, flip, draw) {
  const q = new Px(p.g, 0, 0);
  p.g.save();
  if (flip) { p.g.translate(BW, 0); p.g.scale(-1, 1); }
  p.g.translate(-1, 29); p.g.rotate(-Math.PI / 2);
  draw(q);
  p.g.restore();
}
/** The sleeper's blanket over the body and legs (the look's clothes palette), a fold lit from the top-left. */
function blanket(p, look, flip) {
  const cl = CLOTH[CLOTH_PALETTES[((look && look.cloth) | 0) % 6]], x = flip ? BW - 20 : 11;
  p.rect(x, 15, 9, 5, cl[1]); p.hl(x, 15, 9, cl[2]); p.vl(flip ? x + 8 : x, 15, 5, cl[0]); p.hl(x, 19, 9, cl[0]); p.px(x + 4, 17, cl[0]);
}

/**
 * A downed colonist (cached): the standing pose turned a quarter onto its back (a 90 degree turn of a
 * pixel grid stays pixel exact), lying along the ground with the head to the west, and a dithered
 * pool of blood under it. Same 24 x 24 px box and anchor as colonistSprite.
 */
export function downedSprite(c, flip = false) {
  const anc = c.anc || 'human', look = c.look || {}, role = roleOf(c);
  const key = 2 ** 34 + colonistKey(anc, look, 0, flip, '', '', role, 0), hit = peek(key);
  if (hit) return hit;
  return bake(key, BW, BH, AX, AY, (p) => {
    p.dither(5, 18, 14, 3, P.ember0, 6);
    const q = new Px(p.g, 0, 0);
    p.g.save();
    // rotate -90 degrees about the cell so the figure (feet at row 20, head at row 7) lies along row ~17
    if (flip) { p.g.translate(BW, 0); p.g.scale(-1, 1); }
    p.g.translate(-1, 29); p.g.rotate(-Math.PI / 2);
    drawColonist(q, anc, look, 0, '', '', role, 0);
    p.g.restore();
  }, { after: (p) => soft(p, 8) });
}

/** The pixel selection ring under a colonist (an elliptical dashed ring, 20 x 8 px; gold, or red for drafted). */
export function selectRing(drafted = false) {
  const hit = peek(drafted ? 'selring:d' : 'selring');
  if (hit) return hit;
  return bake(drafted ? 'selring:d' : 'selring', 22, 10, 11, 5, (p) => {
    const c = drafted ? P.danger : P.flame;
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, x = Math.round(11 + Math.cos(a) * 9.5), y = Math.round(5 + Math.sin(a) * 3.5);
      p.px(x, y, (k >> 2) & 1 ? c : P.bone);
    }
  });
}

// ---- Kit parts for the contact sheet and the KIT_PARTS check (a 16 x 16 px cell, origin top-left) ----
function cell(p, anc, look, frame = 0, tool = '', prof = '', role = 0) {
  const q = new Px(p.g, p.ox - 4, p.oy - 6);
  drawColonist(q, anc, look, frame, tool, prof, role, frame >= 5 ? 3 : 0);
}
export const PEOPLE_PARTS = {
  'body.human': (p, o) => cell(p, 'human', o.look || { skin: 1, hair: 0, hairC: 1, beard: 2, cloth: 0 }),
  'body.sylvari': (p, o) => cell(p, 'sylvari', o.look || { skin: 1, hair: 2, hairC: 4, beard: 0, cloth: 1 }, 0, '', '', 3),
  'body.deepforge': (p, o) => cell(p, 'deepforge', o.look || { skin: 2, hair: 3, hairC: 3, beard: 3, cloth: 3 }, 0, '', '', 1),
  'body.emberkin': (p, o) => cell(p, 'emberkin', o.look || { skin: 0, hair: 1, hairC: 0, beard: 1, cloth: 4 }, 0, '', '', 2),
  'body.murrow': (p, o) => cell(p, 'murrow', o.look || { skin: 0, hair: 0, hairC: 1, beard: 0, cloth: 3 }, 0, '', '', 2),
  'body.tarnfolk': (p, o) => cell(p, 'tarnfolk', o.look || { skin: 0, hair: 1, hairC: 0, beard: 0, cloth: 5 }, 0, '', '', 3),
  'body.wendrel': (p, o) => cell(p, 'wendrel', o.look || { skin: 0, hair: 2, hairC: 2, beard: 0, cloth: 0 }, 0, '', '', 4),
  'body.lamplost': (p, o) => cell(p, 'lamplost', o.look || { skin: 0, hair: 1, hairC: 5, beard: 0, cloth: 2 }, 0, '', '', 0),
  'body.kilnfolk': (p, o) => cell(p, 'kilnfolk', o.look || { skin: 1, hair: 0, hairC: 0, beard: 0, cloth: 4 }, 0, '', '', 1),
  'body.greyborn': (p, o) => cell(p, 'greyborn', o.look || { skin: 0, hair: 0, hairC: 5, beard: 1, cloth: 2 }, 0, '', '', 5),
  'body.quillet': (p, o) => cell(p, 'quillet', o.look || { skin: 0, hair: 0, hairC: 0, beard: 0, cloth: 3 }, 0, '', '', 1),
  'body.ostrel': (p, o) => cell(p, 'ostrel', o.look || { skin: 0, hair: 1, hairC: 0, beard: 0, cloth: 1 }, 0, '', '', 4),
  'body.rillkin': (p, o) => cell(p, 'rillkin', o.look || { skin: 1, hair: 0, hairC: 0, beard: 0, cloth: 5 }, 0, '', '', 3),
  'body.lithen': (p, o) => cell(p, 'lithen', o.look || { skin: 0, hair: 0, hairC: 0, beard: 0, cloth: 2 }, 0, '', '', 2),
  'body.corvane': (p, o) => cell(p, 'corvane', o.look || { skin: 0, hair: 1, hairC: 0, beard: 0, cloth: 4 }, 0, '', '', 0),
  'outfit.miner': (p) => cell(p, 'human', { skin: 2, hair: 0, hairC: 2, beard: 3, cloth: 3 }, 3, 'pick', 'miner', 1),
  'outfit.cleric': (p) => cell(p, 'human', { skin: 0, hair: 1, hairC: 5, beard: 0, cloth: 2 }, 0, '', 'cleric'),
  'outfit.runesmith': (p) => cell(p, 'human', { skin: 4, hair: 3, hairC: 0, beard: 4, cloth: 0 }, 4, 'mallet', 'runesmith', 3),
  hair: (p, o) => cell(p, 'human', { skin: 1, hair: (o.v | 0) % 4, hairC: (o.v | 0) % 6, beard: 0, cloth: 2 }),
  beard: (p) => cell(p, 'human', { skin: 2, hair: 0, hairC: 1, beard: 3, cloth: 0 }),
  clothes: (p, o) => cell(p, 'human', { skin: 1, hair: 0, hairC: 1, beard: 0, cloth: Math.max(0, CLOTH_PALETTES.indexOf(o.tint)) }, 1),
};
for (const t of TOOL_IDS.slice(1)) PEOPLE_PARTS[`held.${t}`] = (p) => { const q = new Px(p.g, p.ox, p.oy); drawTool(q, t, 6, 11, 'down'); };
for (const [i, h] of HAIR_STYLES.entries()) PEOPLE_PARTS[`hair.${h}`] = (p, o) => cell(p, 'human', { skin: (i + 1) % 6, hair: i, hairC: (o.v ?? i * 2) % 6, beard: 0, cloth: i }, 0, '', '', i);
for (const [i, b] of BEARDS.entries()) if (i) PEOPLE_PARTS[`beard.${b}`] = (p) => cell(p, 'human', { skin: 2, hair: 0, hairC: i, beard: i, cloth: 5 });
export const PEOPLE_TOOLS = TOOL_IDS.slice(1);
export const PEOPLE_LOOKS = LOOK_IDS.slice(1);
export const ROLE_LIST = ROLE_IDS;

// ---- v0.11 ARC: someone asleep in a bed -----------------------------------------------------------------------------
/**
 * The head and shoulders of a sleeper (eyes shut) for a bed turned rot (0 head north, 1 east, 2 south, 3 west), cut off
 * where the bed's own blanket begins; anchored on the bed's top-left corner. The renderer draws it right after the bed,
 * which used to be painted over the sleeper (js/engine/render/entities.js drawSleeper).
 */
export function sleeperSprite(c, rot = 0) {
  const anc = c.anc || 'human', look = c.look || {}, role = roleOf(c), r = rot & 3;
  const key = `slp:${r}:${colonistKey(anc, look, 0, false, '', '', role, 0)}`, hit = peek(key);
  if (hit) return hit;
  const a = ANC_IDS.includes(anc) ? anc : 'human', G = geom(a, rigOf(a)), hy = G.hy, end = Math.min(20 - G.legH, hy + 11);
  const ax = r === 1 ? -5 - hy : r === 3 ? hy - 3 : 4, ay = r === 0 ? hy - 2 : r === 2 ? -6 - hy : 9;
  return bake(key, BW, BH, ax, ay, (p) => {
    const q = new Px(p.g, 0, 0), body = () => { p.g.beginPath(); p.g.rect(0, 0, BW, end); p.g.clip(); drawColonist(q, anc, look, 0, '', '', role, 0, { shut: true }); };
    p.g.save();
    if (r === 2) { p.g.translate(BW, BH); p.g.rotate(Math.PI); body(); }
    else if (r === 0) body();
    else { if (r === 1) { p.g.translate(BW, 0); p.g.scale(-1, 1); } p.g.translate(-1, 29); p.g.rotate(-Math.PI / 2); body(); }
    p.g.restore();
  });
}

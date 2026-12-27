// People on the map (owner D; doc 12.4 integer sprite keys). The figure itself is folk2.js: small people with dot eyes, in a
// 24 x 24 px cell. This file keeps the peoples' order, the sprite keys and the cached sprites: standing, walking, at work,
// carrying, resting, lying hurt or asleep. The look comes from the colonist (schema.js `look`: { skin, hair, hairC, beard,
// cloth }), the tunic's colour from the role.
//
// Frames (FRAME): 0 idle (also the passing pose of the walk), 1-2 strides (the walk is 1, 0, 2, 0), 3-4 a blow (raised,
// struck), 5 carrying, 6-7 its strides, 8 the breath of the idle, 9 sit, 10 sleep (lying, eyes shut, a blanket), 11 eat,
// 12-13 play the lute, 14-15 read aloud, 16-17 dance.
//
//   colonistSprite(c, frame, flip, scale, tool?, prof?, cold?, wear?)  the cached sprite; c: a colonist or { anc, look, role };
//                         tool: a TOOL_IDS name (folk2.js); cold: hood and cloak; c.job.carry -> what is carried. The record
//                         also says where the body starts (ty) and where the head is (head), for bandages (combat2.js)
//   colonistKey(anc, look, frame, flip, tool, prof, role?, carry?, cold?, wear?)  the integer cache key
//   wearOf(c, armed, small?)   what someone wears: { helm, armour, shield, small, old } (one shared record, read it at once):
//                         helmet, armour and shield only while called to arms, a crown always; small 1 a teen, 2 a child
//   youthOf(c)            0 grown, 1 a teen, 2 a child; weaponOn(c) the kind of weapon someone has on them
//   weaponTool(kind)      the thing a weapon of js/data/items.js is drawn as
//   restFrame(c, t)       the still pose of a colonist's job (sleep, sit, eat, read, play) or the breathing idle 0 / 8 at t (s)
//   downedSprite(c, flip, wear?)  a downed colonist lying on the ground; sleeperSprite(c, rot, wear?) one asleep in a bed
//   toolOfJob(type, def)  the tool a job shows (mine: pick, chop: axe, build: hammer, craft at a bench: saw / mallet)
//   selectRing(on)        the selection ring (a sprite drawn under a selected colonist)
//   PEOPLE_PARTS          kit parts for keys.js (body.*, hair.*, beard.*, clothes, outfit.*, held.* tools)
//   ANC_IDS, rigOf(anc), ageStep(anc, age)   the order of the peoples in the keys, a row's rig (data), 0 child 1 adult 2 elder
// Sprite box: 24 x 24 px (48 x 48 world units), anchor (12, 20) px at the feet.

import { PAL } from './palette.js';
import { bake, Px, peek } from './pixel.js';
import { KIN } from './kindled.js';
import { HAIR_STYLES, BEARDS, CLOTH_PALETTES } from './keys.js';
import { drawFolk, drawHeld, folkBox, ROLES, TOOL_IDS, HELM, ARMOUR, SHIELD } from './folk2.js';
import { DATA as ANCESTRIES } from '../../data/ancestries.js';
import { FAMILY } from '../../data/visitors.js';

/** What lies behind a finished figure: a plain soft shadow, or the blood under someone who fell (no checker). */
function behind(p, draw) { const g = p.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; draw(g); g.restore(); }
const soft = (p, r) => behind(p, (g) => { g.fillStyle = 'rgba(20,12,30,0.38)'; g.fillRect(12 - r, 20, r * 2, 1); g.fillRect(12 - r + 1, 21, r * 2 - 2, 1); });
export const CW = 48, CH = 48, CAX = 24, CAY = 40; // world units (px x 2)
const BW = 24, BH = 24, AX = 12, AY = 20;

/** Frame indices (see the header). */
export const FRAME = Object.freeze({ idle: 0, walk1: 1, walk2: 2, wind: 3, strike: 4, carry: 5, carry1: 6, carry2: 7, breath: 8, sit: 9, sleep: 10, eat: 11, play: 12, read: 14, dance: 16 });
const FRAMES = 18;
const ROLE_IX = { generalist: 0, miner: 1, builder: 2, crafter: 3, hauler: 4 };
/** Ancestry order of the sprite keys: the four pre-W4 peoples first (their keys never change), then data order. */
export const ANC_IDS = Object.freeze([...new Set(['human', 'sylvari', 'deepforge', 'emberkin', ...ANCESTRIES.ancestry.map((r) => r.id)])]);
const ANC = Object.fromEntries(ANC_IDS.map((id, i) => [id, i]));
const ROWS = Object.fromEntries(ANCESTRIES.ancestry.map((r) => [r.id, r]));
const RIG0 = Object.freeze({ h: 15, w: 0, head: 'oval', parts: Object.freeze([]) });
/** A people's rig (data `rig`, the neutral human rig when left out or unknown). */
export function rigOf(anc) { const r = ROWS[anc] && ROWS[anc].rig; return r ? { ...RIG0, ...r, parts: r.parts || [] } : RIG0; }
const LIFE0 = [18, 60, 90];
/** 0 a child, 1 grown, 2 old, by the people's own span of life. */
export function ageStep(anc, age) { const [adult, old] = (ROWS[anc] && ROWS[anc].lifespan) || LIFE0; return age < adult ? 0 : age >= old ? 2 : 1; }
/** 0 grown, 1 a teen, 2 a child by years (js/data/visitors.js FAMILY); anyone without an age is grown. */
export function youthOf(c) { const a = c && typeof c.age === 'number' ? c.age | 0 : 99; return a < FAMILY.childTo ? 2 : a < FAMILY.teenTo ? 1 : 0; }
const LOOKS = { '': 0, 'look.miner': 1, 'look.cleric': 2, 'look.runesmith': 3, miner: 1, cleric: 2, runesmith: 3 };
const TOOLS = Object.fromEntries(TOOL_IDS.map((t, i) => [t, i]));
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

// ---- what someone wears and holds ------------------------------------------------------------------------
const HELMS = { leathercap: HELM.cap, ironhelm: HELM.iron, steelhelm: HELM.steel, hood: HELM.hood, emberhood: HELM.emberhood, paddedcoif: HELM.coif,
  bonehelm: HELM.cap, greathelm: HELM.steel, mailcoif: HELM.coif };
const PLATES = { mailshirt: ARMOUR.mail, brigandine: ARMOUR.brigandine, lamellar: ARMOUR.lamellar, emberward: ARMOUR.emberward, cloak: ARMOUR.cloak, furmantle: ARMOUR.fur, gambeson: ARMOUR.padded, jerkin: ARMOUR.brigandine,
  studdedjerkin: ARMOUR.brigandine, breastplate: ARMOUR.lamellar, plateharness: ARMOUR.lamellar, scalecoat: ARMOUR.mail, furcoat: ARMOUR.fur };
const SHIELDS = { woodshield: SHIELD.wood, ironshield: SHIELD.iron, towershield: SHIELD.tower,
  buckler: SHIELD.iron, hideshield: SHIELD.wood, kiteshield: SHIELD.tower };
const WEAPON = { spear: 'spear', barbedspear: 'spear', javelin: 'spear', pike: 'spear', halberd: 'polearm', glaive: 'polearm', quarterstaff: 'staff', shortsword: 'sword', sword: 'sword', crescentblade: 'sword',
  greatsword: 'greatsword', dagger: 'dagger', axe: 'axe', handaxe: 'axe', beardedaxe: 'axe', club: 'club', spikedclub: 'club', mace: 'mace', flail: 'mace', maul: 'maul', warhammer: 'maul', warpick: 'pick',
  shortbow: 'bow', longbow: 'bow', hornbow: 'bow', crossbow: 'crossbow', sling: 'sling' };
export const weaponTool = (kind) => WEAPON[kind] || '';
const slot = (c, k) => { const S = c && c.gear && c.gear.slots, b = S && S[k]; return b && typeof b === 'object' ? b.k : b || ''; };
/** The kind of weapon someone has on them ('' for bare hands). */
export const weaponOn = (c) => slot(c, 'weapon');
const WORN = { helm: 0, armour: 0, shield: 0, small: 0, old: 0 };
export function wearOf(c, armed = false, small = 0) {
  WORN.helm = (armed && HELMS[slot(c, 'head')]) || (/^(crown|circlet)$/.test(slot(c, 'trinket')) ? HELM.crown : 0);
  WORN.armour = armed ? PLATES[slot(c, 'outer')] || PLATES[slot(c, 'body')] || 0 : 0;
  WORN.shield = armed ? SHIELDS[slot(c, 'hands')] || 0 : 0;
  WORN.small = small | 0; WORN.old = c && typeof c.age === 'number' && ageStep(c.anc, c.age) === 2 ? 1 : 0;
  return WORN;
}

/**
 * Integer sprite key (doc 12.4: integer keys, no strings per frame). The low 31 bits and the 2^32 base are the first layout
 * (the people's low 2 bits, frames 0-7, eight tools); above them: 2^34 a downed figure, 2^35 the people's high bits, 2^37 and
 * 2^39 the frame's, 2^38 the cold cloak, 2^40 the tool's, 2^42 the helmet, 2^45 the armour, 2^48 the shield, 2^50 a child or
 * a teen, 2^52 grey with age. A figure without the newer things keeps the key it always had.
 */
export function colonistKey(anc, look, frame, flip, tool, prof, role = 0, carry = 0, cold = false, wear = null) {
  const L = look || {}, ai = ANC[anc] | 0, ti = TOOLS[tool || ''] | 0;
  const lo = ((ai & 3) | ((L.skin & 7) << 2) | ((L.hair & 3) << 5) | ((L.hairC & 7) << 8) | ((L.beard & 7) << 11) | ((L.cloth & 7) << 14)
    | ((LOOKS[prof || ''] | 0) << 17) | ((ti & 7) << 19) | ((frame & 7) << 22) | ((flip ? 1 : 0) << 25)) >>> 0;
  let k = 4294967296 + lo + (role & 7) * 67108864 + (carry & 3) * 536870912
    + ((ai >> 2) & 3) * 34359738368 + ((frame >> 3) & 1) * 137438953472 + (cold ? 274877906944 : 0) + ((frame >> 4) & 1) * 549755813888 + (ti >> 3) * 1099511627776;
  if (wear) k += (wear.helm & 7) * 4398046511104 + (wear.armour & 7) * 35184372088832 + (wear.shield & 3) * 281474976710656 + (wear.small & 3) * 1125899906842624 + (wear.old ? 4503599627370496 : 0);
  return k;
}

/** Cached colonist sprite. c: a colonist (anc, look, role, job) or { anc, look, role }. cold: the hood and cloak. wear: wearOf. */
export function colonistSprite(c, frame = 0, flip = false, scale = 2, tool = '', prof = '', cold = false, wear = null) {
  const anc = c.anc || 'human', look = c.look || {}, role = roleOf(c);
  frame = frame >= 0 && frame < FRAMES ? frame | 0 : 0;
  const carry = frame >= 5 && frame <= 7 ? carryOf(c) || 3 : 0;
  if (frame >= 9) tool = '';
  const key = colonistKey(anc, look, frame, flip, tool, prof, role, carry, cold, wear), hit = peek(key);
  if (hit) return hit;
  const o = wear ? { ...wear, cold } : { cold };
  if (frame === FRAME.sleep) {
    return bake(key, BW, BH, AX, AY, (p) => {
      lying(p, flip, (q) => drawFolk(q, anc, look, 0, '', prof, role, 0, { small: o.small, old: o.old, shut: true }));
      blanket(p, anc, look, flip, o.small);
    }, { after: (p) => soft(p, 8) });
  }
  let head = null;
  const out = bake(key, BW, BH, AX, AY, (p) => {
    if (flip) { p.g.translate(BW, 0); p.g.scale(-1, 1); }
    const h = drawFolk(p, anc, look, frame, tool, prof, role, carry, o);
    head = { x: flip ? BW - h.x - h.w : h.x, y: h.y, w: h.w };
    if (flip) p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => soft(p, 5) });
  const G = folkBox(anc, frame, o.small);
  if (head) out.head = head;
  out.body = { x: flip ? BW - G.tx - G.tw : G.tx, w: G.tw };
  out.ty = G.ty;   // wound marks sit on the body (art/combat2.js)
  return out;
}

/**
 * The still pose of a colonist's current job, for the renderer while the colonist is not walking: 10 sleep (sleep, bed
 * rest, a catatonic lie), 9 sit (a dormant Kilnfolk, a sulk), 11 eat (at the eat toil), 14 read (a book, a lesson given),
 * 12 play and 16 dance (someone who performs, music being written, children at play), else the breathing idle (0 and 8
 * alternating about every 1.6 s, phased by id). t: seconds (render time).
 */
export function restFrame(c, t = 0) {
  const j = c && c.job, ty = j && j.type, toil = j && j.toils && j.i < j.toils.length ? j.toils[j.i] : null, tt = toil && toil.t;
  if (ty === 'sleep' && tt === 'sleep') return toil.dorm ? FRAME.sit : FRAME.sleep;
  if ((ty === 'bedrest' && tt === 'bedrest') || (ty === 'catatonic' && tt === 'wait')) return FRAME.sleep;
  if (ty === 'eat' && tt === 'eat') return FRAME.eat;
  if (ty === 'sulk' && tt === 'wait') return FRAME.sit;
  if (tt && tt !== 'goto') {
    const beat = ((t * 1.7 + ((c && c.id) | 0) * 0.37) | 0) & 1;
    if (ty === 'perform') return [FRAME.play, FRAME.read, FRAME.dance][(((c && c.id) | 0) + ((t / 40) | 0)) % 3] + beat;
    if (ty === 'compose') return FRAME.play + beat;
    if (ty === 'play2') return FRAME.dance + beat;
    if (ty === 'readdoc' || ty === 'teach2') return FRAME.read;
  }
  return ((t * 0.625 + ((c && c.id) | 0) * 0.37) | 0) & 1 ? FRAME.breath : FRAME.idle;
}

/** The top row of the body in the cell (13 for a tall people; a short people, a child or a seated person: lower). */
export function bodyRow(anc, frame = 0, small = 0) { return folkBox(anc, frame, small).ty; }
/** The kit's painter of one figure (index.js, the contact sheet): folk2.js drawFolk. */
export const drawColonist = drawFolk;

/** Draw a standing figure turned a quarter onto its back (head to the west), as the downed and sleep poses do. */
function lying(p, flip, draw) {
  const q = new Px(p.g, 0, 0);
  p.g.save();
  if (flip) { p.g.translate(BW, 0); p.g.scale(-1, 1); }
  p.g.translate(-1, 29); p.g.rotate(-Math.PI / 2);   // a quarter turn of a pixel grid stays pixel exact: the figure lies along row 17
  draw(q);
  p.g.restore();
}
const BLANKET = [KIN.cloth, KIN.green, KIN.slate, KIN.brass, KIN.violet, KIN.blue];   // by the look's clothes, as CLOTH_PALETTES
/** The sleeper's blanket over the body and legs: one plain cloth, its turned edge pale. */
function blanket(p, anc, look, flip, small) {
  const c = BLANKET[((look && look.cloth) | 0) % 6], G = folkBox(anc, 0, small), x0 = G.ty, w = 21 - x0, y = 28 - G.tx - G.tw, h = G.tw + 1, X = (x, n) => (flip ? BW - x - n : x);
  p.rect(X(x0, w), y, w, h, c[2]); p.hl(X(x0, w), y, w, c[3]); p.hl(X(x0, w), y + h - 1, w, c[1]); p.rect(X(x0, 2), y, 2, h, '#efe2c8'); p.vl(X(x0 + 2, 1), y, h, c[1]);
}

/** A downed colonist (cached): the standing figure on its back along the ground, eyes shut, blood under it. */
export function downedSprite(c, flip = false, wear = null) {
  const anc = c.anc || 'human', look = c.look || {}, role = roleOf(c);
  const key = 2 ** 34 + colonistKey(anc, look, 0, flip, '', '', role, 0, false, wear), hit = peek(key);
  if (hit) return hit;
  const o = { ...wear, shield: 0, shut: true };
  return bake(key, BW, BH, AX, AY, (p) => lying(p, flip, (q) => drawFolk(q, anc, look, 0, '', '', role, 0, o)),
    { after: (p) => behind(p, (g) => { g.fillStyle = '#7c2226'; g.fillRect(4, 19, 15, 2); g.fillRect(6, 21, 11, 1); }) });
}

/** The pixel selection ring under a colonist (an elliptical dashed ring, 20 x 8 px; gold, or red for drafted). */
export function selectRing(drafted = false) {
  const hit = peek(drafted ? 'selring:d' : 'selring');
  if (hit) return hit;
  return bake(drafted ? 'selring:d' : 'selring', 22, 10, 11, 5, (p) => {
    const c = drafted ? PAL.danger : PAL.flame;
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, x = Math.round(11 + Math.cos(a) * 9.5), y = Math.round(5 + Math.sin(a) * 3.5);
      p.px(x, y, (k >> 2) & 1 ? c : PAL.bone);
    }
  });
}

// ---- Kit parts for the contact sheet and the KIT_PARTS check (a 16 x 16 px cell, origin top-left) ----
function cell(p, anc, look, frame = 0, tool = '', prof = '', role = 0) {
  const q = new Px(p.g, p.ox - 4, p.oy - 6);
  drawFolk(q, anc, look, frame, tool, prof, role, frame >= 5 ? 3 : 0);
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
for (const t of TOOL_IDS.slice(1, 8)) PEOPLE_PARTS[`held.${t}`] = (p) => drawHeld(new Px(p.g, p.ox, p.oy), t, 5, 9, 13, t === 'spear' ? 2 : 0, '#8f5d3e', '#8f5d3e');
for (const [i, h] of HAIR_STYLES.entries()) PEOPLE_PARTS[`hair.${h}`] = (p, o) => cell(p, 'human', { skin: (i + 1) % 6, hair: i, hairC: (o.v ?? i * 2) % 6, beard: 0, cloth: i }, 0, '', '', i);
for (const [i, b] of BEARDS.entries()) if (i) PEOPLE_PARTS[`beard.${b}`] = (p) => cell(p, 'human', { skin: 2, hair: 0, hairC: i, beard: i, cloth: 5 });
export const ROLE_LIST = ROLES;

// ---- v0.11 ARC: someone asleep in a bed -----------------------------------------------------------------------------
/**
 * The head and shoulders of a sleeper (eyes shut) for a bed turned rot (0 head north, 1 east, 2 south, 3 west), cut off
 * where the bed's own blanket begins; anchored on the bed's top-left corner. The renderer draws it right after the bed,
 * which used to be painted over the sleeper (js/engine/render/entities.js drawSleeper).
 */
export function sleeperSprite(c, rot = 0, wear = null) {
  const anc = c.anc || 'human', look = c.look || {}, role = roleOf(c), r = rot & 3;
  const key = `slp:${r}:${colonistKey(anc, look, 0, false, '', '', role, 0, false, wear)}`, hit = peek(key);
  if (hit) return hit;
  const o = { ...wear, shield: 0, armour: 0, shut: true }, G = folkBox(anc, 0, o.small), hy = G.hy, end = Math.min(20 - G.lh, hy + 11);
  const ax = r === 1 ? -5 - hy : r === 3 ? hy - 3 : 4, ay = r === 0 ? hy - 2 : r === 2 ? -6 - hy : 9;
  return bake(key, BW, BH, ax, ay, (p) => {
    const q = new Px(p.g, 0, 0), body = () => { p.g.beginPath(); p.g.rect(0, 0, BW, end); p.g.clip(); drawFolk(q, anc, look, 0, '', '', role, 0, o); };
    p.g.save();
    if (r === 2) { p.g.translate(BW, BH); p.g.rotate(Math.PI); body(); }
    else if (r === 0) body();
    else { if (r === 1) { p.g.translate(BW, 0); p.g.scale(-1, 1); } p.g.translate(-1, 29); p.g.rotate(-Math.PI / 2); body(); }
    p.g.restore();
  });
}

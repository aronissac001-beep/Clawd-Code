// Foes (owner D). People who come to raid are the same small figures as ours (folk2.js) and still told apart at a glance,
// by more than colour: ours show a lit face with dark eyes, a foe's face is covered, a dark band or a visor with bright eyes
// in it under a pointed hood or a war helmet, and the weapon is always in hand. The Gutterkin are small, green and long-eared.
// The Hollow wear no clothes and have no mouth: pale, stooped, long in the arm, with big pale eyes that shine at night
// (pixel.js pixelRim). Beasts that attack are the animals of animals.js in a darker coat, hackles up and eyes red.
//
//   foeSprite(kind, frame, flip)   kind: a raider's id or an art name; frame 0 idle, 1-2 walk, 3 strike, 4 lying down
//                                  (a person who fell and lives). 24 x 24 px (the great spider and the rift 32 x 32), anchor at the
//                                  feet; .tall is its height over the feet; the two legends come from beasts.js at their own size
//   foeDrawn(kind)                 true when a kind has its own sprite (an unknown kind draws the husk)

import { bake, skey, peek, Px } from './pixel.js';
import { drawFolk, folkBox, HELM, SHIELD } from './folk2.js';
import { quad, head, paintAnimal, spiderLegs } from './animals.js';
import { beastSprite } from './beasts.js';

const FOE_N = { husk: 0, hound: 1, delver: 2, wyrm: 3, colossus: 4, swift: 5, shade: 6, knight: 7, rift: 8, thief: 9, reaver: 10, reaver_spear: 11, reaver_bow: 12,
  reaver_xbow: 13, captain: 14, wolf: 15, boar: 16, spider: 17, great_spider: 18, outrider: 19, rw_archer: 20, rw_warden: 21, slagguard: 22, netcaster: 23, levy: 24, crown_knight: 25, zealot: 26 };
const FOE_ALIAS = { gloom_hound: 'hound', hound: 'hound', husk: 'husk', delver: 'delver', gloomwyrm: 'wyrm', colossus: 'colossus',
  swift_husk: 'swift', shade: 'shade', hollow_knight: 'knight', knight: 'knight', rift: 'rift', gutter_thief: 'thief', thief: 'thief',
  reaver_club: 'reaver', reaver: 'reaver', reaver_spear: 'reaver_spear', reaver_bow: 'reaver_bow', reaver_xbow: 'reaver_xbow', reaver_captain: 'captain', captain: 'captain',
  wolf: 'wolf', boar: 'boar', cave_spider: 'spider', spider: 'spider', great_spider: 'great_spider',
  wendrel_outrider: 'outrider', rootwarden_archer: 'rw_archer', rootwarden_warden: 'rw_warden', slagguard: 'slagguard', netcaster: 'netcaster',
  crown_levy: 'levy', crown_knight: 'crown_knight', ash_zealot: 'zealot' };

// ---- people-shaped foes: a row of folk2.js's figure and what it wears --------------------------------------------------
const MASK = '#2a1f2e', RAGE = '#ffd35a', BLOOD = ['#5e1f28', '#96302f', '#c94f37'], LEATHER = ['#33262c', '#54404a', '#7a606a'], BLACK = ['#241d2a', '#3f3442', '#62525f'];
const GREEN = { skin: [['#3c6138', '#62913f', '#94bd55']], h: -3, w: 1, mark: 'ears', eye: '#ffe066' };
const PALLID = ['#54506e', '#8a86a4', '#b2aec8'], GLOW = '#fff3c4';
const DRESS = {
  // the Ashfang: black leather, a red sash, red hoods and dark iron
  reaver: { who: 'human', skin: 1, tool: 'club', dress: { tun: LEATHER, leg: '#3b2b33', eye: RAGE, mask: MASK, helm: HELM.hood, hood: BLOOD, sash: BLOOD[1] } },
  reaver_spear: { who: 'human', skin: 2, tool: 'spear', dress: { tun: LEATHER, leg: '#3b2b33', eye: RAGE, mask: MASK, helm: HELM.spiked, sash: BLOOD[1] } },
  reaver_bow: { who: 'human', skin: 0, tool: 'bow', dress: { tun: ['#4b3a34', '#6f5546', '#94735a'], leg: '#3b2b33', eye: RAGE, mask: MASK, helm: HELM.hood, hood: BLACK, sash: BLOOD[1] } },
  reaver_xbow: { who: 'human', skin: 2, tool: 'crossbow', dress: { tun: BLACK, leg: '#33262c', eye: RAGE, mask: MASK, helm: HELM.spiked, sash: BLOOD[1] } },
  captain: { who: { skin: [['#a9684e', '#d69468', '#f2b988']], h: 2, w: 2 }, tool: 'greatsword', dress: { tun: BLACK, leg: '#33262c', eye: RAGE, mask: MASK, helm: HELM.horned, hood: BLACK, cape: BLOOD, sash: '#f8c54e' } },
  // the hostile holds, each with the mark of its people
  outrider: { who: 'wendrel', skin: 0, tool: 'spear', dress: { tun: ['#54443a', '#7d6650', '#a88d68'], leg: '#3f2a2b', eye: RAGE, mask: MASK, helm: HELM.cap, cape: ['#4b3a34', '#7a5a40'], sash: BLOOD[1] } },
  rw_archer: { who: 'sylvari', skin: 1, tool: 'bow', dress: { tun: ['#2a4631', '#40663a', '#6b9048'], leg: '#33402c', eye: RAGE, mask: MASK, helm: HELM.hood, hood: ['#23402c', '#3a5f38', '#628546'], sash: BLOOD[1] } },
  rw_warden: { who: 'sylvari', skin: 1, tool: 'club', shield: SHIELD.wood, dress: { tun: ['#4b3a2c', '#75593c', '#a07f52'], leg: '#33402c', eye: RAGE, mask: MASK, helm: HELM.spiked, sash: '#3a5f38' } },
  slagguard: { who: 'kilnfolk', skin: 0, tool: 'maul', dress: { tun: ['#332c40', '#4c4658', '#6c6676'], leg: '#2b2636', eye: '#ff9c3c', mask: '#1f1826', helm: HELM.iron, sash: '#ff8a3c' } },
  netcaster: { who: 'tarnfolk', skin: 0, tool: 'net', dress: { tun: ['#23404f', '#38606f', '#5a8a92'], leg: '#2b3a48', eye: RAGE, mask: MASK, sash: BLOOD[1] } },
  levy: { who: 'human', skin: 1, tool: 'spear', dress: { tun: ['#5b5f7c', '#878fa6', '#b9c1cb'], leg: '#4a3a3e', eye: RAGE, mask: MASK, helm: HELM.kettle, tabard: ['#27477f', '#3a69ad'] } },
  crown_knight: { who: 'human', skin: 1, tool: 'sword', shield: SHIELD.tower, dress: { tun: ['#7a8298', '#b4bcc6', '#eef2ec'], leg: '#6a7088', eye: RAGE, helm: HELM.visor, tabard: ['#27477f', '#3a69ad'], cape: ['#1f335c', '#3a69ad'] } },
  zealot: { who: 'greyborn', skin: 0, tool: 'sickle', dress: { tun: ['#5a5560', '#857f86', '#aca6a8'], leg: '#4a4656', eye: '#d9b8ff', mask: '#241a34', helm: HELM.hood, hood: ['#46424f', '#6b6673', '#928d95'], sash: '#7d4878' } },
  // the Gutterkin
  delver: { who: GREEN, tool: 'pick', lamp: true, dress: { tun: ['#54342c', '#7b4d35', '#a67044'], leg: '#3f2a2b' } },
  thief: { who: GREEN, tool: 'dagger', sack: true, dress: { tun: BLACK, leg: '#33262c', helm: HELM.hood, hood: BLACK } },
  // the Hollow's own soldier: old plate, a horned helmet, no face in it
  knight: { who: { skin: [PALLID], h: 2, w: 2 }, tool: 'greatsword', shield: SHIELD.iron, dress: { tun: ['#3a3852', '#5f5c7c', '#8a87a6'], leg: '#33314a', eye: GLOW, helm: HELM.horned, hood: ['#3a3852', '#5f5c7c', '#8a87a6'], cape: ['#33244a', '#563768'] } },
};
/** Our walk is 1, 0, 2, 0 and a blow is raised and struck; a foe's four frames are idle, two strides and the blow. */
function person(p, k, f) {
  const d = DRESS[k], fr = f === 3 ? (d.tool === 'bow' || d.tool === 'crossbow' ? 3 : 4) : f === 4 ? 0 : f, G = folkBox(d.who, fr);
  if (d.sack) { p.rect(G.tx - 5, G.ty - 1, 5, 5, '#d8b272'); p.hl(G.tx - 4, G.ty - 2, 3, '#8a5f3c'); p.hl(G.tx - 5, G.ty + 3, 5, '#a37848'); p.hl(G.tx - 5, G.ty - 1, 4, '#f6dda4'); }
  const h = drawFolk(p, d.who, { skin: d.skin | 0, hair: 0, hairC: 0, beard: 0, cloth: 0 }, fr, f === 4 ? '' : d.tool, '', 0, 0, { dress: d.dress, shield: d.shield | 0, shut: f === 4 });
  if (d.lamp) { p.rect(G.tx - 2, G.ty + 1, 2, 3, '#f8c54e'); p.px(G.tx - 2, G.ty + 1, '#fff3b8'); }
  return h;
}

// ---- the Hollow --------------------------------------------------------------------------------------------------------
const eyes = (p, x, y, gap) => { p.vl(x, y, 2, GLOW); p.vl(x + gap, y, 2, GLOW); };
const HOLLOW = {
  husk(p, f) { // stooped, the head ahead of the shoulders, arms to the knee
    const st = f === 1 ? 1 : f === 2 ? -1 : 0, C = PALLID, hit = f === 3;
    p.rect(9 - st, 16, 2, 5, C[0]); p.rect(13 + st, 16, 2, 5 - (st ? 1 : 0), C[1]);
    if (hit) p.hl(14, 10, 6, C[0]); else p.vl(8 + (st > 0 ? 1 : 0), 11, 7, C[0]);
    p.rect(9, 9, 7, 7, C[1]); p.hl(9, 9, 4, C[2]); p.vl(9, 10, 5, C[2]); p.vl(15, 11, 5, C[0]);
    p.rect(9, 15, 7, 2, '#563768'); p.hl(9, 16, 7, '#332647');
    p.rect(12, 4, 7, 6, C[1]); p.rect(11, 5, 9, 4, C[1]); p.hl(12, 4, 7, C[2]); p.hl(12, 9, 7, C[0]); eyes(p, 14, 6, 4);
    if (hit) { p.hl(15, 11, 6, C[1]); p.rect(20, 10, 2, 2, C[2]); } else { p.vl(16 + (st < 0 ? 1 : 0), 11, 6, C[1]); p.rect(16 + (st < 0 ? 1 : 0), 17, 2, 1, C[2]); }
  },
  swift(p, f) { // the same folk running: thin, bent low, the arms flung back
    const st = f === 2 ? 1 : 0, C = ['#4c3f66', '#7f6b9c', '#a994c4'], hit = f === 3;
    p.line(10, 14, st ? 9 : 5, 20, C[0]); p.line(11, 14, st ? 10 : 6, 20, C[0]); p.line(12, 14, st ? 12 : 16, 20, C[1]); p.line(13, 14, st ? 13 : 17, 20, C[1]);
    p.rect(8, 12, 4, 3, C[1]); p.rect(10, 10, 5, 4, C[1]); p.hl(9, 11, 3, C[2]); p.hl(11, 9, 4, C[2]);
    if (hit) { p.hl(14, 12, 7, C[1]); p.rect(20, 11, 2, 2, C[2]); } else { p.line(11, 11, 4, 9 + st, C[1]); p.rect(3, 9 + st, 2, 1, C[2]); }
    p.rect(14, 6, 6, 5, C[1]); p.rect(13, 7, 8, 3, C[1]); p.hl(14, 6, 6, C[2]); p.hl(14, 10, 6, C[0]); eyes(p, 16, 7, 3); p.rect(12, 5, 3, 1, C[2]);
  },
  hound(p, f) { // a lean pale hound, a crest of dark spines
    const C = PALLID, d = f === 3 ? 1 : 0;
    quad(p, f, { x: 4, y: 11, w: 12, h: 5, c: C, hackles: '#563768' }); p.px(8, 9, '#563768'); p.px(12, 9, '#563768');
    p.rect(1, 9, 1, 3, C[1]); p.rect(2, 11, 3, 1, C[1]); p.rect(13, 9, 3, 4, C[1]);
    head(p, { x: 14 + d, y: 8, w: 6, h: 5, c: C, muz: [2, 2], eye: GLOW, bite: f === 3 }); p.vl(18 + d, 10, 2, GLOW); p.rect(14 + d, 7, 2, 2, C[0]);
  },
  shade(p, f) { // a hanging cloak with nothing in it but eyes; it does not touch the ground
    const C = ['#2c2446', '#463a70', '#6f60a4'], s = f === 1 ? 1 : f === 2 ? -1 : 0;
    p.rect(9, 3, 6, 3, C[1]); p.rect(8, 4, 8, 7, C[1]); p.rect(7, 9, 10, 6, C[1]); p.rect(6 + s, 13, 12, 4, C[1]); for (const x of [6, 10, 14]) p.rect(x + s, 17, 3, 2, C[0]);
    p.hl(9, 3, 6, C[2]); p.vl(8, 5, 5, C[2]); p.vl(7, 10, 3, C[2]); p.vl(16, 10, 5, C[0]); p.rect(10, 5, 5, 4, '#1b1530'); eyes(p, 11, 6, 2);
    if (f === 3) { p.rect(16, 9, 5, 2, C[1]); p.hl(16, 9, 5, C[2]); p.rect(20, 11, 1, 2, C[2]); }
  },
  rift(p, f) { // a standing tear of calm violet light, on a 32 px canvas
    const g = f & 1, ring = (w, h, c) => { for (let y = -h; y <= h; y++) { const n = Math.round(w * Math.sqrt(1 - (y * y) / (h * h + 1))); if (n > 0) p.hl(16 - n, 16 + y, n * 2, c); } };
    ring(8, 13, '#3a2b60'); ring(6, 11, '#6d55b0'); ring(4 + g, 9, '#a690f2'); ring(2 + g, 6, '#e6dcff');
    p.rect(5, 27, 22, 2, '#33244a'); p.hl(7, 26, 18, '#563768');
  },
};
const BEASTS = {
  wolf: (p, f) => paintAnimal(p, 'wolf', f, true), boar: (p, f) => paintAnimal(p, 'boar', f, true), spider: (p, f) => paintAnimal(p, 'spider', f, true),
  great_spider(p, f) { // the cave spider twice as big, on a 32 px canvas
    const C = ['#54465c', '#8f7f92', '#c6b8c2'];
    spiderLegs(p, f, 16, 19, 1.7, C); p.rect(7, 11, 9, 9, C[1]); p.rect(6, 12, 11, 7, C[1]); p.hl(7, 11, 9, C[2]); p.hl(7, 19, 9, C[0]);
    p.rect(9, 13, 5, 4, '#73507f'); p.hl(9, 13, 5, '#a07bab'); p.rect(17, 14, 8, 6, C[1]); p.hl(17, 14, 8, C[2]); p.hl(17, 19, 8, C[0]); p.rect(20, 16, 2, 2, '#e8483c'); p.rect(23, 16, 2, 2, '#e8483c'); p.rect(21, 20, 1, 2, '#f3e6c4'); p.rect(24, 20, 1, f === 3 ? 3 : 2, '#f3e6c4');
  },
};
const LEGEND = { wyrm: { plan: 'winged', mat: 'ash', size: 3, legend: 'gloomwyrm' }, colossus: { plan: 'giant', mat: 'bone', size: 3, legend: 'colossus' } };
const PAINT = (k) => HOLLOW[k] || BEASTS[k] || (DRESS[k] ? (p, f) => person(p, k, f) : null);
export const foeDrawn = (kind) => { const k = Object.prototype.hasOwnProperty.call(FOE_ALIAS, kind) ? FOE_ALIAS[kind] : ''; return !!(k && (LEGEND[k] || PAINT(k))); };
/** How far a foe without a dress reaches above its feet (art px): its health bar goes over it. */
const TALL = { husk: 17, swift: 16, hound: 14, shade: 18, rift: 27, wolf: 15, boar: 13, spider: 11, great_spider: 18 };
/** Foe kinds drawn on a 32 px canvas, and those that hang over the ground. */
const BIG = new Set(['great_spider', 'rift']), ADRIFT = new Set(['shade', 'rift']);

/** A foe sprite (cached). People-shaped ones say where the head and the body are, as ours do (marks of wounds, combat2.js). */
export function foeSprite(kind, frame = 0, flip = false) {
  const k = FOE_ALIAS[kind] || 'husk', f = frame === 4 ? (DRESS[k] || k === 'husk' ? 4 : 0) : frame & 3;
  if (LEGEND[k]) return beastSprite(LEGEND[k], f & 1, flip);
  const key = skey('foe', FOE_N[k] * 16 + f * 2 + (flip ? 1 : 0)), hit = peek(key);
  if (hit) return hit;
  const big = BIG.has(k), w = big ? 32 : 24, ax = w / 2, ay = big ? 28 : 20, paint = PAINT(k);
  let at = null;
  const out = bake(key, w, w, ax, ay, (p) => {
    if (flip) { p.g.translate(w, 0); p.g.scale(-1, 1); }
    if (f === 4) { const q = new Px(p.g); p.g.translate(-1, 29); p.g.rotate(-Math.PI / 2); paint(q, 4); } else at = paint(p, f);
    p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => { if (!ADRIFT.has(k)) p.shadow(ax, ay + 1, big ? 10 : f === 4 ? 8 : 5, 1.4, 8); } });
  if (at && DRESS[k]) { out.head = { x: flip ? w - at.x - at.w : at.x, y: at.y, w: at.w }; const G = folkBox(DRESS[k].who, f); out.ty = G.ty; out.body = { x: flip ? w - G.tx - G.tw : G.tx, w: G.tw }; }
  out.eyes = DRESS[k] ? [DRESS[k].dress.eye || GREEN.eye] : HOLLOW[k] ? [GLOW] : ['#e8483c'];   // what shines in the dark (pixel.js pixelRim)
  out.tall = at && DRESS[k] ? 24 - at.y : TALL[k] || 17;
  return out;
}

// The figures of the game: small people with dot eyes, few pixels, flat clear shapes, one mark for each people and the
// tunic in the colour of the work. One painter for everybody: the hold's people and guests (people.js), their portraits
// (portrait.js) and the people-shaped foes (foes.js).
//
//   drawFolk(p, who, look, frame, tool, prof, role, carry, o)   into the 24 x 24 px cell of people.js, facing right, feet on
//                 row 20. who: a people's id, or a row like FOLK's (foes.js). frame: people.js FRAME. tool: TOOL_IDS name.
//                 o: { cold, shut, small (1 teen, 2 child), old, helm (HELM), armour (ARMOUR), shield (SHIELD), badge, dress }
//                 dress (foes.js): { tun, leg, eye, mask, hood, helm, cape, sash, tabard }. Returns the head { x, y, w }
//   folkBox(who, frame, small)   where the body sits: { hx, hy, hw, hh, tx, ty, tw, th, lh }
//   folkPortrait(spec, prof, role, bg)   the 32 x 32 grid of a portrait: the same figure seen close, with its mood
//   drawHeld(p, tool, ax, ay, ty, pose, hand, sleeve)   what is held: pose 0 at rest, 1 raised, 2 struck

const INKY = '#241a2c';
// every ramp: [shade, body, light]; shade leans violet, light leans yellow
const SKIN = [['#c98a6c', '#f0b98d', '#ffd9ae'], ['#a9684e', '#d69468', '#f2b988'], ['#8a5142', '#b97752', '#dba070'], ['#5f3838', '#8a5443', '#b07755'], ['#4a2c33', '#6d423a', '#93604a']];
const FOLK = {
  human: { skin: SKIN, beards: 1 },
  sylvari: { skin: [['#4d7a4a', '#7fae5c', '#b3d37c'], ['#3f6d55', '#66a06c', '#9acb8a'], ['#93814b', '#c4b063', '#e8dc93']], thin: 1, mark: 'leaf' },
  deepforge: { skin: [SKIN[1], SKIN[2], SKIN[0]], h: -2, w: 1, mark: 'beard' },
  emberkin: { skin: [['#9c3a34', '#d2583c', '#f58a50'], ['#7d2f3a', '#b04638', '#dc6d47'], ['#a5502f', '#dc7e3e', '#f8b05c']], w: 1, mark: 'horns', beards: 1 },
  murrow: { skin: [['#7b4a37', '#a86c45', '#d09a62'], ['#8d6238', '#c08d50', '#e6bd7a'], ['#54393b', '#7a5548', '#a37b60'], ['#6c5f66', '#968a88', '#c0b6a8']], h: -3, w: 1, mark: 'mole' },
  tarnfolk: { skin: [['#2f6d66', '#4c9c87', '#86cbaa'], ['#3f6f86', '#5f9fae', '#9bd0cf'], ['#5e7d4c', '#8baa5e', '#bdd486']], mark: 'fin' },
  wendrel: { skin: [['#74473a', '#a16c4c', '#c99a69'], ['#4c3036', '#734b43', '#9c6f56'], ['#8c8489', '#bcb4ae', '#e6dfd0']], h: 1, w: 1, mark: 'ram', beards: 1 },
  lamplost: { skin: [['#a8a0b8', '#d8d2d8', '#fbf6ea'], ['#8f93b4', '#c2c8d8', '#eef2f2']], thin: 1, mark: 'lamp', hair: 1 },
  kilnfolk: { skin: [['#332c40', '#514858', '#756a72'], ['#3e3a4e', '#625c6c', '#8a8388']], h: -1, w: 2, mark: 'kiln', eye: '#ffc24a' },
  greyborn: { skin: [['#6d7089', '#a0a3b4', '#cfd1d6'], ['#7d7486', '#b1a8b0', '#ddd6d2']], h: 1, thin: 1, mark: 'grey' },
  quillet: { skin: [['#8a5b3c', '#c08a55', '#ecc184'], ['#7a4038', '#ab6444', '#d8935e']], h: -4, w: 1, mark: 'quills' },
  ostrel: { skin: [['#b39a80', '#e2cfa8', '#fff2d0'], ['#93908f', '#c6c4bb', '#f0eee0']], h: 2, thin: 1, mark: 'plume' },
  rillkin: { skin: [['#4a3036', '#74504a', '#a27a5f'], ['#5c4a3c', '#8c7455', '#bda27a']], h: -1, mark: 'otter' },
  lithen: { skin: [['#3f7fae', '#6fbfdc', '#c4f0f2'], ['#7a5fae', '#ab8fdc', '#dccaf8'], ['#4f9a94', '#86d2bc', '#d2f6dc']], h: 0, mark: 'crystal', eye: '#fffbe8' },
  corvane: { skin: [['#1f1c30', '#35304a', '#5a5474'], ['#2b2a3c', '#46465e', '#6f718a']], mark: 'bird', eye: '#ffd35a' },
};
/** Tunic ramps by role (people.js ROLE_LIST order): slate, red, ochre, blue, green; plum for every other. */
export const TUNIC = Object.freeze({
  generalist: ['#5b5f7c', '#878fa6', '#b9c1cb'], miner: ['#a03838', '#d95f43', '#f79760'], builder: ['#b06a2c', '#e5a03e', '#fbd06c'],
  crafter: ['#2f55a0', '#4a86cf', '#86bfea'], hauler: ['#3b7a41', '#63a84c', '#a2d169'], other: ['#6b3f86', '#9c65b0', '#cb98cf'],
});
export const ROLES = Object.freeze(['generalist', 'miner', 'builder', 'crafter', 'hauler', 'other']);
const LEGS = ['#5a3a35', '#4a4a5e', '#4c5a3c', '#6d4b34', '#59405c', '#35566a'], FAR = ['#3f2a2b', '#353548', '#37422f', '#4e3629', '#402e45', '#273f50'];   // the near leg, the far one in a stride
const AGED = ['#8f8c9c', '#cbc8cb'], SNOW = ['#c6c1ca', '#fbf7ee'];   // grey with age; white for those who were silver all along
const HAIR = [['#2b2233', '#4a3c4c'], ['#4a2f2c', '#74493a'], ['#7a4a30', '#a8703f'], ['#a8432f', '#dc6f3d'], ['#c99a4e', '#f0cc78'], AGED];
const PLUME = [['#c94a3a', '#f48a4a'], ['#2f6fb0', '#6fb4e0'], ['#5f9a48', '#a6d060'], ['#8f4f94', '#d08ac0'], ['#d08a34', '#ffd060'], ['#44405a', '#7a7690']];
const BOOT = '#3d2830', GOLD = '#f8c54e', WOOD = '#8f5d3e', PALE = '#c68f58', STEEL = ['#7a8298', '#b4bcc6', '#eef2ec'], IRON = ['#4c4d67', '#777d95', '#a9b0c0'], FUR = ['#5f3c36', '#8a5a48', '#e6d3ae'];

/** Headgear in one clear shape each. The first seven are the hold's (js/data/items.js, slot head), the rest a foe's. */
export const HELM = Object.freeze({ cap: 1, iron: 2, steel: 3, hood: 4, emberhood: 5, coif: 6, crown: 7, spiked: 8, kettle: 9, visor: 10, horned: 11 });
export const ARMOUR = Object.freeze({ mail: 1, brigandine: 2, lamellar: 3, emberward: 4, cloak: 5, fur: 6, padded: 7 });
export const SHIELD = Object.freeze({ wood: 1, iron: 2, tower: 3 });
/** Everything a hand can hold: tools, then weapons and what is thrown (people.js keeps the order: it is in the sprite keys). */
export const TOOL_IDS = Object.freeze(['', 'pick', 'axe', 'hammer', 'saw', 'mallet', 'hoe', 'spear', 'sword', 'greatsword', 'dagger', 'club', 'mace', 'maul', 'polearm', 'staff', 'bow', 'crossbow', 'sling', 'flask', 'sickle', 'net']);

/** Body rows and columns of a people (a row of FOLK, or a foe's own row), by pose and age. */
export function folkBox(who, frame = 0, small = 0) {
  const F = typeof who === 'object' && who ? who : FOLK[who] || FOLK.human, h = F.h || 0, thin = F.thin || 0;
  let hw = 7 - thin, hh = 6, tw = 6 + (F.w || 0) - thin, th = Math.max(3, 5 + Math.min(0, Math.ceil(h / 2))), lh = Math.max(1, 3 + (h > 0 ? h : Math.floor(h / 2)));
  if (small === 1) { tw = Math.max(5, tw - 1); th = Math.max(3, th - 1); lh = Math.max(1, lh - 1); }
  else if (small === 2) { hw--; hh--; tw = Math.max(4, tw - 2); th = Math.max(2, th - 2); lh = Math.max(1, lh - (lh > 3 ? 2 : 1)); }
  const sit = frame === 9 || frame === 11, step = frame === 1 || frame === 2 || frame === 6 || frame === 7;
  const drop = sit || step && lh > 1 ? Math.min(sit ? 9 : 1, lh - 1) : 0, ty = 21 - lh - th + drop;   // in a stride the body dips a pixel
  return { F, hw, hh, tw, th, lh, sit, hx: 12 - (hw >> 1), hy: ty - hh, tx: 12 - (tw >> 1), ty };
}

export function drawFolk(p, who, look, frame, tool = '', prof = '', role = 0, carry = 0, o = null) {
  const O = o || {}, D = O.dress || null, G = folkBox(who, frame, O.small | 0), { F, hw, hh, tw, th, lh, sit, hx, hy, tx, ty } = G;
  const L = look || {}, sk = F.skin[(L.skin | 0) % F.skin.length], hue = (L.hairC | 0) % 6, old = !!O.old, hair = old ? (hue === 5 ? SNOW : AGED) : HAIR[hue], plume = old ? AGED : PLUME[hue], pf = String(prof || '').replace('look.', '');
  const tun = D && D.tun ? D.tun : pf === 'cleric' ? ['#b0a6b0', '#e4dcd4', '#fffaf0'] : TUNIC[ROLES[role] || 'generalist'], li = (L.cloth | 0) % 6, leg = D && D.leg ? D.leg : LEGS[li];
  const cold = !!O.cold, breath = frame === 8, eat = frame === 11, work = frame === 3 || frame === 4, carrying = frame >= 5 && frame <= 7;
  const stride = frame === 1 || frame === 6 ? 1 : frame === 2 || frame === 7 ? 2 : 0, pose = frame >= 12 ? frame : 0, dance = frame >> 1 === 8 ? frame - 15 : 0;
  const cx = hx + (hw >> 1), helm = D && D.helm ? D.helm : O.helm | 0, arm = O.armour | 0, cape = D && D.cape ? D.cape : arm === ARMOUR.cloak ? ['#4b3350', '#7b5a86'] : cold ? FUR : arm === ARMOUR.fur ? FUR : null;
  // behind the body
  if (F.mark === 'lamp') { p.vl(tx - 2, hy + 1, 20 - hy, WOOD); p.rect(tx - 4, hy + 1, 3, 3, GOLD); p.px(tx - 3, hy + 2, '#fff3b8'); }
  if (F.mark === 'quills') { const t = hy + 1, n = 20 - t; for (let k = 0; k < n; k++) { const w = k === 0 || k === n - 1 ? 1 : 2 + (k & 1); p.hl(hx - w, t + k, w + 1, '#6d4538'); if (k & 1) p.px(hx - w, t + k, '#f4e2b4'); } }
  if (F.mark === 'bird') { p.rect(tx - 2, ty, 3, th + 1, sk[0]); p.px(tx - 3, ty + th, sk[0]); p.px(tx - 3, ty + th + 1, sk[0]); }
  if (F.mark === 'otter') { p.rect(tx - 3, 18, 3, 2, sk[1]); p.px(tx - 4, 18, sk[1]); }
  if (F.mark === 'plume') { p.rect(tx - 3, ty + th - 2, 3, 2, plume[0]); p.rect(tx - 4, ty + th - 3, 3, 2, plume[1]); }
  if (cape && !sit) { const n = th + (D ? Math.max(1, lh - 1) : 1); p.rect(tx - 2, ty + 1, 3, n - 1, cape[0]); p.vl(tx - 1, ty, n, cape[1]); }
  // legs: two plain posts and a boot; in a stride one foot is out in front and the other pushes off behind
  if (sit) { p.rect(tx + 1, 19, tw + 1, 2, leg); p.rect(tx + tw + 1, 19, 2, 2, BOOT); }
  else if (stride || dance) {
    const out = dance || (stride === 1 ? 1 : -1), far = D && D.leg ? D.leg : FAR[li], a = out > 0 ? leg : far, b = out > 0 ? far : leg, f = tx + tw - 2, up = lh > 1 ? 1 : 0;
    p.rect(tx, 20 - lh, 2, lh - up, b); p.hl(tx - 1, 20 - up, 2, BOOT); if (lh > 2) p.hl(tx - 1, 18, 2, b);
    p.rect(f, 20 - lh, 2, lh, a); p.hl(f + (up ? 1 : 0), 20, 2, BOOT); if (lh > 2) p.hl(f + 1, 19, 2, a);
  } else { const l2 = tw < 6 ? 12 : 13, l1 = 10; p.rect(l1, 20 - lh, 2, lh + 1, leg); p.rect(l2, 20 - lh, 2, lh + 1, leg); p.hl(l1, 20, 2, BOOT); p.hl(l2, 20, 2, BOOT); }
  // body: one shape, a lit side and a shaded side
  p.rect(tx, ty, tw, th, tun[1]); p.vl(tx + tw - 1, ty, th, tun[0]); p.vl(tx, ty, th - 1, tun[2]); p.hl(tx, ty + th - 1, tw, tun[0]);
  if (pf === 'runesmith') p.rect(tx + 2, ty + 1, tw - 3, th - 1, '#7a4c36');
  if (D && D.sash) { p.hl(tx, ty + th - 2, tw, D.sash); }
  if (D && D.tabard) { p.rect(tx + 1, ty, tw - 2, th, D.tabard[1]); p.vl(tx + tw - 2, ty, th, D.tabard[0]); p.vl(cx, ty + 1, 2, GOLD); }
  if (arm && !cold) armour(p, arm, tx, ty, tw, th);
  if (F.mark === 'kiln') p.rect(cx - 1, ty + 1, 2, 2, breath ? '#ffe07a' : '#ff8a3c');
  if (cold || arm === ARMOUR.cloak) p.hl(tx - 1, ty, tw + 1, cape[1]);
  if (arm === ARMOUR.fur && !cold) { p.hl(tx - 1, ty, tw + 2, FUR[2]); p.hl(tx - 1, ty + 1, tw + 2, FUR[1]); }
  if (O.badge) { p.hl(tx + 1, ty, tw - 2, GOLD); p.px(cx, ty + 1, GOLD); }
  // the head
  p.rect(hx + 1, hy, hw - 2, hh, sk[1]); p.rect(hx, hy + 1, hw, hh - 2, sk[1]);
  p.hl(hx + 1, hy + hh - 1, hw - 2, sk[0]); if (F.mark === 'crystal') p.vl(hx, hy + 1, hh - 2, sk[2]);
  p.hl(hx + 1, hy, hw - 2, sk[2]);
  const ey = hy + 3, e1 = hx + hw - 5, e2 = hx + hw - 2;
  if (D && D.mask) p.rect(hx, ey - 1, hw, hh - 3, D.mask);
  const eye = O.shut ? (D && D.mask ? D.mask : sk[0]) : D && D.eye ? D.eye : F.eye || INKY;
  p.px(e1, ey, eye); p.px(e2, ey, eye);
  // hair or the one mark of a people
  const cover = pf === 'miner' || pf === 'cleric' || cold || (helm && helm !== HELM.crown), st = (L.hair | 0) % 4;
  const cap = (c, back) => { p.hl(hx + 1, hy - 1, hw - 2, c[1]); p.hl(hx, hy, hw, c[0]); p.vl(hx, hy + 1, back, c[0]); };
  const long = !F.mark || F.hair;   // whose hair has a style: cropped, long, a bun, a band
  if (F.beards || long || F.mark === 'beard' || F.mark === 'leaf') cap(F.mark === 'beard' && hue === 0 && !old ? HAIR[3] : hair, long && st === 1 ? hh - 1 : 2);
  if (long) { if (st === 1) p.vl(hx - 1, hy + 1, hh, hair[0]); if (st === 2 && !cover) { p.rect(cx - 1, hy - 3, 3, 2, hair[0]); p.px(cx, hy - 3, hair[1]); } }
  if (F.mark === 'grey') { const c = ['#7f7a92', '#d3d0d4']; cap(c, hh - 1); p.vl(hx - 1, hy + 1, hh + 1, c[1]); }
  if (old && !F.beards && !long && F.mark !== 'beard' && F.mark !== 'leaf') { const c = F.mark === 'grey' ? SNOW : ['#b3b0b8', '#dedbd8']; p.hl(hx + 1, hy, hw - 2, c[1]); p.hl(hx, hy + 1, hw, c[0]); }   // the crown of an old one goes grey, a Greyborn's white
  if (F.mark === 'beard' || (F.beards && (L.beard | 0) > 1 && O.small !== 2)) {
    const dw = F.mark === 'beard', big = dw && O.small !== 2 ? 2 : 0, y = hy + hh - 2, hb = dw && hue === 0 && !old ? HAIR[3] : hair;
    p.rect(hx + 2, y, hw - 2, 2 + big, hb[1]); p.hl(hx + 3, y + 1 + big, hw - 4, hb[0]); if (dw) p.px(hx + (hw >> 1) + 1, y + 1 + big, GOLD);
  }
  // hats: of the cold, of war, of a trade
  if (cold && !helm) { p.hl(hx, hy - 1, hw - 1, FUR[1]); p.hl(hx - 1, hy, hw + 1, FUR[1]); p.vl(hx - 1, hy + 1, hh, FUR[1]); p.vl(hx, hy + 1, hh - 1, FUR[2]); p.hl(hx + 1, hy + 1, hw - 3, FUR[2]); }
  else if (helm) headgear(p, helm, G, ey, D && D.hood, D && D.eye);
  mark(p, F, G, L, sk, plume, ey, cx, breath, helm && helm !== HELM.crown || cold ? 1 : 0, cover);
  const bare = !cold && !helm;
  if (bare && pf === 'miner') { p.rect(hx, hy - 2, hw, 3, GOLD); p.hl(hx + 1, hy - 3, hw - 2, '#ffe596'); p.hl(hx, hy + 1, hw + 1, '#b8752c'); p.px(hx + hw - 2, hy - 1, '#fffbe0'); }
  else if (bare && pf === 'cleric') { p.rect(hx - 1, hy - 1, hw + 1, 2, '#fffaf0'); p.vl(hx - 1, hy + 1, hh - 1, '#d2c8cc'); }
  // the arms: a sleeve and a hand; tools, loads and a shield in front
  const ax = tx + tw - 1, ay = ty + 1, hand = F.mark === 'mole' ? '#ffb4a8' : sk[1], sw = stride === 1 ? 1 : stride === 2 ? -1 : 0;
  if (eat) { p.rect(ax, ay + 1, 4, 2, WOOD); p.hl(ax, ay + 1, 4, '#ffe3a4'); p.px(ax + 1, ay - 1, hand); }
  else if (carrying) load(p, carry, ax - 2, Math.min(ay - 1, 14), hand);
  else if (pose) act(p, frame, G, tun, hand, sk[0]);
  else if (work && tool) { drawHeld(p, tool, ax, ay, ty, frame - 2, hand, tun[1]); }
  else if (tool && !sit) { drawHeld(p, tool, ax, ay, ty, 0, hand, tun[0]); p.px(tx, ay + 3, sk[0]); }
  else if (!sit) { const n = Math.min(3, th), x = ax + (sw < 0 ? 1 : 0); p.vl(x, ay, n, tun[0]); p.px(x, ay + n, hand); p.px(tx - (sw > 0 ? 1 : 0), ay + n, sk[0]); }
  if (O.shield) shield(p, O.shield, tx, ty, th);
  return { x: hx, y: hy, w: hw };   // where the head is (a bandage goes round it)
}

/** The one mark of a people that hair and hats leave showing. up: 1 under a hood or a helmet (the mark stands through it). */
function mark(p, F, G, L, sk, plume, ey, cx, breath, up, cover) {
  const { hx, hw } = G, hy = G.hy - up;
  switch (F.mark) {
    case 'mole': p.px(hx, hy, sk[1]); p.px(hx, hy - 1, sk[1]); p.px(hx + 1, hy - 1, sk[1]); p.px(hx + hw - 2, hy - 1, sk[1]); p.px(hx + hw - 1, hy - 1, sk[1]); p.px(hx + hw - 1, hy, sk[1]); p.px(hx + hw - 1, ey + 1, '#ff9c9c'); p.hl(hx + hw - 3, ey + 1, 2, sk[2]); break;
    case 'crystal': { const t = (L.hair | 0) & 1; for (const [x, n] of [[0, 1], [2, 3 + t], [4, 2]]) { p.vl(hx + x, hy - n, n, sk[1]); if (x === 2) p.vl(hx + x + 1, hy - n + 1, n - 1, sk[0]); p.px(hx + x, hy - n, '#f4fff8'); } break; }
    case 'kiln': p.rect(cx - 1, hy - 1, 3, 1, '#e8562e'); p.px(cx, hy - 2, '#ff9c3c'); p.px(cx + (breath ? 1 : 0), hy - 3, '#ffd65a'); break;
    case 'horns': if (!cover || up) { p.vl(hx, hy - 2, 2, '#f3e6c4'); p.vl(hx + hw - 1, hy - 2, 2, '#f3e6c4'); } break;
    case 'ram': p.rect(hx - 1, hy, 2, 2, '#e9dcbc'); p.px(hx - 1, hy + 2, '#e9dcbc'); p.rect(hx + hw - 2, hy - 2, 2, 2, '#e9dcbc'); break;
    case 'fin': p.hl(hx + 1, hy - 1, hw - 2, plume[0]); p.hl(hx + 1, hy - 2, hw - 4, plume[1]); p.vl(hx - 1, hy + 2, 2, plume[1]); break;
    case 'plume': p.vl(hx + 1, hy - 3, 3, plume[0]); p.vl(hx + 2, hy - 2, 2, plume[1]); p.px(hx, hy - 3, plume[1]); p.rect(hx + hw, ey + 1, 2, 1, '#e9a53b'); break;
    case 'bird': p.rect(hx + hw, ey, 2, 1, '#f0b040'); p.px(hx + hw, ey + 1, '#b97a30'); if (!up) p.px(hx + 1, hy - 1, sk[1]); break;
    case 'otter': p.px(hx, hy - 1, sk[1]); p.px(hx + hw - 2, hy - 1, sk[1]); p.hl(hx + hw - 3, ey + 1, 3, sk[2]); p.px(hx + hw - 1, ey + 1, INKY); break;
    case 'quills': if (!up) { p.hl(hx, hy - 1, hw - 2, '#6d4538'); p.hl(hx - 1, hy, 3, '#6d4538'); for (let k = 0; k < hw - 2; k += 2) p.px(hx + k, hy - 2, '#f4e2b4'); } p.px(hx + hw, ey + 1, '#5a3036'); break;
    case 'grey': p.px(hx - 2, G.hy + 2, sk[1]); break;
    case 'leaf': p.px(hx - 1, G.hy + 2, sk[1]); p.px(hx - 2, G.hy + 1, sk[2]); if (!cover || up) { p.rect(cx, hy - 3, 2, 2, '#9ccc58'); p.px(cx + 2, hy - 4, '#d2ee88'); } break;
    case 'ears': p.rect(hx - 2, hy + 1, 2, 2, sk[1]); p.px(hx - 3, hy, sk[2]); p.rect(hx + hw, hy + 1, 2, 2, sk[1]); p.px(hx + hw + 2, hy, sk[2]); break;
    default: break;
  }
}

function headgear(p, id, G, ey, cloth, eye) {
  const { hx, hy, hw, hh } = G, dome = (c, up) => { p.rect(hx, hy - up + 1, hw, up + 1, c[1]); p.hl(hx + 1, hy - up, hw - 2, c[2]); p.hl(hx, hy + 1, hw, c[0]); };
  const hood = (c) => { p.hl(hx + 1, hy - 2, hw - 3, c[2]); p.hl(hx, hy - 1, hw, c[1]); p.hl(hx - 1, hy, hw + 1, c[1]); p.vl(hx - 1, hy + 1, hh, c[0]); p.vl(hx, hy + 1, hh - 1, c[1]); p.hl(hx + 1, hy + 1, hw - 2, c[0]); };
  switch (id) {
    case HELM.cap: dome(['#54342c', '#8a5a3c', '#b98253'], 1); break;
    case HELM.iron: dome(IRON, 2); p.vl(hx, hy + 1, hh - 2, IRON[0]); break;
    case HELM.steel: dome(STEEL, 2); p.vl(hx, hy + 1, hh - 2, STEEL[0]); p.px(hx + (hw >> 1), hy - 3, GOLD); break;
    case HELM.hood: hood(cloth || ['#544a56', '#7d7280', '#a59aa0']); break;
    case HELM.emberhood: hood(['#742222', '#b93f2a', '#eb7b30']); break;
    case HELM.coif: hood(['#a08a72', '#d8c09a', '#f5edda']); break;
    case HELM.crown: p.hl(hx, hy - 1, hw, GOLD); p.hl(hx, hy, hw, '#b8752c'); for (const x of [0, hw >> 1, hw - 1]) p.px(hx + x, hy - 2, '#ffe596'); break;
    case HELM.spiked: dome(IRON, 2); p.vl(hx + (hw >> 1), hy - 4, 2, IRON[2]); p.vl(hx, hy + 1, hh - 2, IRON[0]); break;
    case HELM.kettle: p.rect(hx + 1, hy - 2, hw - 2, 2, STEEL[1]); p.hl(hx + 2, hy - 3, hw - 4, STEEL[2]); p.hl(hx - 1, hy, hw + 2, STEEL[2]); p.hl(hx, hy + 1, hw, STEEL[0]); break;
    case HELM.visor: case HELM.horned: { const c = cloth || STEEL; dome(c, 1); p.rect(hx, hy + 1, hw, hh - 1, c[1]); p.vl(hx, hy + 1, hh - 1, c[0]); p.hl(hx + 1, ey, hw - 1, INKY); if (eye) { p.px(hx + hw - 5, ey, eye); p.px(hx + hw - 2, ey, eye); } p.hl(hx + 1, hy + hh - 1, hw - 2, c[0]);
      p.vl(hx + hw - 3, ey + 1, hh - 4, c[0]); if (id === HELM.horned) { p.vl(hx - 1, hy - 2, 3, '#e9dcbc'); p.vl(hx + hw, hy - 2, 3, '#e9dcbc'); p.px(hx - 2, hy - 3, '#e9dcbc'); p.px(hx + hw + 1, hy - 3, '#e9dcbc'); } break; }
    default: break;
  }
}
/** Body armour: one plain plate over the tunic, whose sleeve and hem still tell the work. */
function armour(p, id, x, y, w, h) {
  const c = id === ARMOUR.mail ? IRON : id === ARMOUR.brigandine ? ['#54342c', '#7b4d35', '#a67044'] : id === ARMOUR.lamellar ? STEEL : id === ARMOUR.emberward ? ['#4a2230', '#7d2f34', '#c2492f'] : id === ARMOUR.padded ? ['#a08a72', '#cdb48c', '#ece0c0'] : null;
  if (!c) return;
  const n = Math.max(2, h - 1);
  p.rect(x, y, w - 1, n, c[1]); p.hl(x, y, w, c[2]); p.vl(x, y, n, c[2]); p.vl(x + w - 1, y + 1, n - 1, c[0]);
  if (id === ARMOUR.lamellar && n > 2) p.hl(x + 1, y + 2, w - 2, c[0]);
  if (id === ARMOUR.brigandine) p.vl(x + (w >> 1), y, n, c[0]);
}
/** A shield on the far arm: round and wooden, iron with a boss, or a tall one that covers the legs. */
function shield(p, id, tx, ty, th) {
  const x = tx - 3, y = ty;
  if (id === SHIELD.tower) { p.rect(x, y - 1, 5, th + 4, '#7b4d35'); p.vl(x, y - 1, th + 4, '#a67044'); p.vl(x + 4, y - 1, th + 4, '#54342c'); p.hl(x, y - 1, 5, STEEL[1]); p.hl(x, y + th + 2, 5, STEEL[0]); p.rect(x + 2, y + 1, 1, th, GOLD); return; }
  const c = id === SHIELD.iron ? IRON : ['#7b4d35', '#a9743f', '#d3a261'];
  p.rect(x + 1, y, 3, 5, c[1]); p.rect(x, y + 1, 5, 3, c[1]); p.hl(x + 1, y, 3, c[2]); p.vl(x, y + 1, 3, c[2]); p.vl(x + 4, y + 1, 3, c[0]); p.hl(x + 1, y + 4, 3, c[0]); p.px(x + 2, y + 2, id === SHIELD.iron ? STEEL[2] : GOLD);
}
/** What is carried: 1 two logs, 2 a stone, anything else a tied sack. */
function load(p, kind, x, y, hand) {
  if (kind === 1) { for (const j of [0, 3]) { p.rect(x, y + j, 7, 3, '#a9713f'); p.hl(x, y + j, 7, '#d09d5f'); p.hl(x, y + j + 2, 7, '#74473a'); p.rect(x + 5, y + j, 2, 2, '#f0d29f'); } }
  else if (kind === 2) { p.rect(x + 1, y, 4, 5, STEEL[1]); p.rect(x, y + 1, 6, 3, STEEL[1]); p.hl(x + 1, y, 4, STEEL[2]); p.hl(x + 1, y + 4, 4, STEEL[0]); p.vl(x + 5, y + 1, 3, STEEL[0]); }
  else { p.rect(x + 2, y - 1, 2, 1, '#a37848'); p.rect(x + 1, y, 4, 5, '#d8b272'); p.rect(x, y + 1, 6, 4, '#d8b272'); p.hl(x + 1, y, 4, '#8a5f3c'); p.hl(x + 1, y + 1, 3, '#f6dda4'); p.hl(x, y + 4, 6, '#a37848'); }
  p.px(x, y + 3, hand);
}
/** The poses of an evening: 12-13 a lute played, 14-15 a book read aloud, 16-17 a dance. */
function act(p, frame, G, tun, hand, far) {
  const { tx, tw } = G, ty = Math.min(G.ty, 15), ax = tx + tw - 1, b = frame & 1;
  if (frame < 14) { // the lute across the body, its neck to the front; the near hand strums
    p.line(ax, ty + 2, ax + 5, ty - 2, WOOD); p.px(ax + 6, ty - 3, PALE);
    p.rect(ax - 4, ty + 1, 5, 4, PALE); p.hl(ax - 4, ty + 1, 5, '#efc588'); p.hl(ax - 4, ty + 4, 5, WOOD); p.px(ax - 2, ty + 2, BOOT);
    p.px(ax + 3, ty - 1, far); p.px(ax - 1, ty + (b ? 4 : 2), hand);
  } else if (frame < 16) { // an open book in one hand, the other raised as the voice rises
    p.rect(ax + 1, ty + 1, 5, 3, '#f5edda'); p.vl(ax + 3, ty + 1, 3, '#b8aea4'); p.hl(ax + 1, ty + 4, 5, '#8f3c33'); p.px(ax + 1, ty + 3, hand);
    p.vl(tx - 1, b ? ty - 2 : ty, 3, tun[2]); p.px(tx - 1, b ? ty - 3 : ty + 3, hand);
  } else { // both arms out, one up and one down, and over again
    p.hl(ax, ty + 1, 2, tun[0]); p.vl(ax + 2, b ? ty + 1 : ty - 1, 2, tun[0]); p.px(ax + 2, b ? ty + 3 : ty - 2, hand);
    p.hl(tx - 1, ty + 1, 1, tun[2]); p.vl(tx - 2, b ? ty - 1 : ty + 1, 2, tun[2]); p.px(tx - 2, b ? ty - 2 : ty + 3, hand);
  }
}

/** Tools and weapons. (ax, ay): the shoulder of the near arm. pose 0 held at rest, 1 raised to strike, 2 struck. */
export function drawHeld(p, tool, ax, ay, ty, pose, hand, sleeve) {
  const S = STEEL, W = WOOD;
  if (pose === 2) return struck(p, tool, ax, ay, hand, sleeve);
  const up = pose === 1, x = ax + 1, y = up ? ay - 2 : ay + 2, sx = x + 1;
  // things with a pose of their own
  if (tool === 'bow') { // held out in front; drawn back for the shot
    const by = up ? ay + 1 : ay + 2, bx = ax + 4; p.px(bx - 1, by - 5, W); p.rect(bx, by - 4, 1, 9, PALE); p.vl(bx + 1, by - 2, 5, PALE); p.px(bx - 1, by + 5, W);
    if (up) { p.line(bx - 1, by - 4, bx - 4, by, S[2]); p.line(bx - 4, by, bx - 1, by + 4, S[2]); p.hl(bx - 4, by, 6, W); p.px(bx + 2, by, S[2]); p.px(ax, by, hand); } else { p.vl(bx - 1, by - 4, 9, S[1]); p.vl(ax, ay, 2, sleeve); }
    p.px(up ? bx + 1 : bx - 2, by, hand); return; }
  if (tool === 'crossbow') { const by = up ? ay + 1 : ay + 2; p.rect(ax - 1, by, 7, 2, W); p.hl(ax - 1, by, 6, PALE); p.vl(ax + 5, by - 3, 7, S[1]); p.px(ax + 4, by - 3, S[1]); p.px(ax + 4, by + 3, S[1]); if (up) p.px(ax + 6, by, S[2]); p.px(ax + 1, by + 1, hand); return; }
  if (tool === 'net') { p.rect(x, ay + 1, 4, 5, '#d8c79c'); for (const [i, j] of [[1, 1], [3, 1], [0, 3], [2, 3]]) p.px(x + i, ay + 1 + j, '#6b5a4c'); p.px(x, ay + 1, hand); return; }
  if (tool === 'sling') { p.vl(ax, ay, 2, sleeve); if (up) { p.line(x, y, x + 3, y - 4, '#a67044'); p.rect(x + 3, y - 6, 2, 2, S[1]); } else { p.vl(sx, y, 3, '#a67044'); p.rect(x, y + 3, 3, 2, S[1]); } p.px(x, y, hand); return; }
  if (up) p.vl(x, ay - 1, 2, sleeve); else p.vl(ax, ay, 2, sleeve);
  const top = Math.max(1, ty - 12), pole = (from) => p.vl(sx, from, 21 - from, W);
  switch (tool) {
    case 'spear': if (up) { p.line(x - 5, y + 3, x + 4, y - 5, W); p.rect(x + 4, y - 7, 2, 2, S[1]); p.px(x + 6, y - 8, S[2]); } else { pole(top + 4); p.rect(sx - 1, top + 1, 3, 3, S[1]); p.px(sx, top, S[2]); } break;
    case 'polearm': if (up) { p.line(x - 4, y + 3, x + 4, y - 5, W); p.rect(x + 3, y - 7, 3, 4, S[1]); p.vl(x + 6, y - 7, 4, S[2]); } else { pole(top + 2); p.px(sx, top + 1, S[2]); p.rect(sx + 1, top + 2, 2, 4, S[1]); p.vl(sx + 3, top + 2, 4, S[2]); } break;
    case 'staff': if (up) p.line(x - 4, y + 4, x + 4, y - 4, W); else { pole(top + 3); p.px(sx, top + 3, PALE); } break;
    case 'sword': p.vl(sx, y - 7, 6, S[2]); p.vl(sx + 1, y - 6, 5, S[1]); p.hl(sx - 1, y - 1, 4, GOLD); break;
    case 'greatsword': p.vl(sx, y - 8, 7, S[2]); p.rect(sx + 1, y - 8, 2, 7, S[1]); p.hl(sx - 1, y - 1, 5, GOLD); p.px(sx, y + 1, W); break;
    case 'dagger': p.vl(sx, y - 3, 3, S[2]); p.hl(sx - 1, y, 3, GOLD); break;
    case 'pick': p.vl(sx, y - 4, 6, W); p.hl(sx - 1, y - 5, 4, S[1]); p.px(sx - 2, y - 4, S[1]); p.px(sx + 3, y - 4, S[1]); p.px(sx, y - 5, S[2]); break;
    case 'axe': p.vl(sx, y - 5, 7, W); p.rect(sx + 1, y - 6, 2, 4, S[1]); p.vl(sx + 3, y - 6, 4, S[2]); break;
    case 'club': p.vl(sx, y - 2, 3, W); p.rect(sx - 1, y - 6, 3, 4, PALE); p.vl(sx + 1, y - 6, 4, W); break;
    case 'mace': p.vl(sx, y - 3, 5, W); p.rect(sx - 1, y - 6, 3, 3, S[1]); p.px(sx, y - 7, S[1]); p.px(sx - 1, y - 6, S[2]); break;
    case 'maul': p.vl(sx, y - 4, 7, W); p.rect(sx - 2, y - 8, 5, 4, IRON[1]); p.hl(sx - 2, y - 8, 5, IRON[2]); p.hl(sx - 2, y - 5, 5, IRON[0]); break;
    case 'hoe': p.vl(sx, y - 6, 8, W); p.hl(sx, y - 6, 3, S[1]); break;
    case 'saw': p.rect(sx, y - 1, 5, 2, S[1]); p.hl(sx, y - 1, 5, S[2]); break;
    case 'flask': if (up) { p.rect(sx - 1, y - 4, 3, 3, '#6fcfc0'); p.px(sx - 1, y - 4, '#d8f6ea'); p.px(sx, y - 5, S[1]); } break;
    case 'sickle': p.vl(sx, y - 2, 4, W); p.hl(sx, y - 6, 3, S[2]); p.px(sx, y - 5, S[1]); p.vl(sx + 3, y - 5, 2, S[2]); break;
    default: { const m = tool === 'mallet' ? [W, PALE, '#efc588'] : S; p.vl(sx, y - 3, 5, W); p.rect(sx - 1, y - 6, 4, 3, m[1]); p.hl(sx - 1, y - 6, 4, m[2]); }
  }
  p.px(x, y, hand);
}
/** The blow: the arm out in front, the head of the thing where it lands. */
function struck(p, tool, ax, ay, hand, sleeve) {
  const S = STEEL, W = WOOD, long = tool === 'sword' || tool === 'greatsword' || tool === 'spear' || tool === 'polearm' || tool === 'staff', X = ax + (long ? 2 : 3), Y = ay + 1, hX = X + 3;
  if (tool === 'bow' || tool === 'crossbow') { drawHeld(p, tool, ax, ay, 0, 0, hand, sleeve); return; }
  p.hl(ax, ay, X - ax, sleeve);
  switch (tool) {
    case 'pick': p.hl(X + 1, Y, 3, W); p.vl(hX + 1, Y - 2, 5, S[1]); p.px(hX, Y - 3, S[1]); p.px(hX, Y + 3, S[2]); break;
    case 'axe': p.hl(X + 1, Y, 3, W); p.rect(hX, Y, 2, 4, S[1]); p.hl(hX, Y + 3, 2, S[2]); break;
    case 'saw': p.hl(X + 1, Y, 3, W); p.rect(X + 1, Y, 5, 2, S[1]); p.hl(X + 1, Y, 5, S[2]); break;
    case 'hoe': p.hl(X + 1, Y, 3, W); p.vl(hX + 1, Y, 4, S[1]); break;
    case 'spear': p.hl(X - 7, Y, 11, W); p.rect(X + 4, Y - 1, 2, 3, S[1]); p.px(X + 6, Y, S[2]); break;
    case 'staff': p.hl(X - 6, Y, 12, W); p.px(X + 6, Y, PALE); break;
    case 'polearm': p.hl(X - 7, Y, 13, W); p.rect(X + 3, Y + 1, 3, 2, S[1]); p.hl(X + 3, Y + 3, 3, S[2]); break;
    case 'sword': case 'greatsword': p.vl(X + 1, Y - 1, 3, GOLD); p.hl(X + 2, Y, 5, S[2]); p.hl(X + 2, Y + 1, tool === 'sword' ? 4 : 5, S[1]); if (tool !== 'sword') p.hl(X + 2, Y - 1, 4, S[1]); break;
    case 'dagger': p.px(X + 1, Y, GOLD); p.hl(X + 2, Y, 3, S[2]); break;
    case 'club': p.hl(X + 1, Y, 2, W); p.rect(X + 2, Y - 1, 4, 3, PALE); p.hl(X + 2, Y + 1, 4, W); break;
    case 'sling': p.hl(X + 1, Y, 3, '#a67044'); break;
    case 'flask': break;                                                         // it has left the hand
    case 'sickle': p.hl(X + 1, Y, 2, W); p.vl(X + 3, Y - 2, 3, S[2]); p.hl(X + 3, Y - 3, 2, S[2]); p.px(X + 5, Y - 2, S[1]); break;
    case 'net': for (let k = 0; k < 6; k += 2) { p.vl(X + 1 + k, Y - 4, 7, '#d8c79c'); p.hl(X, Y - 4 + k, 6, '#d8c79c'); } break;
    default: { const m = tool === 'mallet' ? [W, PALE, '#efc588'] : tool === 'maul' ? IRON : S, n = tool === 'maul' ? 1 : 0; p.hl(X + 1, Y, 3, W); p.rect(hX, Y - 1 - n, 3, 4 + n * 2, m[1]); p.vl(hX, Y - 1 - n, 4 + n * 2, m[2]); p.hl(hX, Y + 2 + n, 3, m[0]); }
  }
  p.px(X, Y, hand);
}

const lum = (c) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10; };
/** A portrait: the figure itself seen close (its head and shoulders, every pixel doubled) on a plain ground, with its mood and its hurts. */
export function folkPortrait(spec, prof, role, bg) {
  const n = 24, px = new Array(n * n).fill(null), put = (x, y, c) => { if (x >= 0 && y >= 0 && x < n && y < n) px[y * n + x] = c; };
  const p = { px: put, rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); }, hl(x, y, w, c) { this.rect(x, y, w, 1, c); }, vl(x, y, h, c) { this.rect(x, y, 1, h, c); },
    line(x0, y0, x1, y1, c) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= s; i++) put(Math.round(x0 + ((x1 - x0) * i) / s), Math.round(y0 + ((y1 - y0) * i) / s), c); } };
  const h = drawFolk(p, spec.anc, spec.look, 0, '', prof, role, 0, { small: spec.age === 0 ? 2 : 0, old: spec.age === 2, helm: spec.bg === 'ruler' ? HELM.crown : 0, badge: spec.bg === 'office' });
  if (spec.band) { p.hl(h.x, h.y + 1, h.w, '#fff6e2'); p.vl(h.x - 1, h.y + 1, 2, '#d8c8c4'); }
  const ink = '#15131c', solid = px.slice(), at = (x, y) => x >= 0 && y >= 0 && x < n && y < n && solid[y * n + x];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) px[y * n + x] = ink;
  const N = 32, out = new Array(N * N), x0 = 4, y0 = Math.max(0, h.y - 5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const sx = x0 + (x >> 1), sy = y0 + (y >> 1), c = sy < 21 ? px[sy * n + sx] : null; out[y * N + x] = c || (y > 21 ? bg[0] : x + y < 20 ? bg[1] : bg[0]); }
  // the face, in the finer pixels: a mouth and brows for the mood, a scar, a patch over a lost eye. Dark on a light face, pale on a dark one
  const X = (x) => (x - x0) * 2, Y = (y) => (y - y0) * 2, get = (x, y) => out[y * N + x], set = (x, y, c = line) => { if (x >= 0 && x < N && y >= 0 && y < N) out[y * N + x] = c; };
  const mx = X(h.x + h.w - 4) + 1, my = Y(h.y + 4) + 1, line = lum(get(mx + 1, my)) < 95 ? '#d8c8c8' : INKY, m = spec.mood | 0, e1 = X(h.x + h.w - 5), e2 = X(h.x + h.w - 2), by = Y(h.y + 2) + 1;
  if (m === 3) { set(mx, my); set(mx + 1, my + 1); set(mx + 2, my + 1); set(mx + 3, my); } else if (m === 2) { set(mx, my); set(mx + 1, my); set(mx + 2, my); }
  else if (m === 1) { set(mx, my + 1); set(mx + 1, my); set(mx + 2, my); set(mx + 3, my + 1); } else { for (let i = 0; i < 3; i++) { set(mx + i, my); set(mx + i, my + 1); } }
  if (!spec.band && m === 0) { set(e1, by); set(e1 + 1, by - 1); set(e2, by - 1); set(e2 + 1, by); }                                    // brows drawn up in the middle
  if (spec.scars) { const c = '#d0574e'; for (let i = 0; i < 4; i++) set(e1 - 1 + (i >> 1), Y(h.y + 3) + 1 + i, i & 1 ? '#ffd9c4' : c); }
  if (spec.eye) { for (let i = -1; i < 3; i++) for (let j = 0; j < 3; j++) set(e1 + i, Y(h.y + 3) + j - 0, '#2b2233'); for (let x = X(h.x); x < X(h.x + h.w); x++) if (get(x, by) !== ink) set(x, by, '#2b2233'); }
  return out;
}

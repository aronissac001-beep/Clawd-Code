// Simple figures (the Kindled look): few pixels, flat clear shapes, one mark for each people, the tunic in the colour of the
// work. Three kinds: 'a' small figures with dot eyes, 'b' round heads on small bodies, 'c' plain figures without a face.
//   drawFolk(p, kind, anc, look, frame, tool, prof, role, carry, o)   into the 24 x 24 px cell of people.js, feet on row 20

const INKY = '#241a2c';
// every ramp: [shade, body, light]; shade leans violet, light leans yellow
const SKIN = [['#c98a6c', '#f0b98d', '#ffd9ae'], ['#a9684e', '#d69468', '#f2b988'], ['#8a5142', '#b97752', '#dba070'], ['#5f3838', '#8a5443', '#b07755'], ['#4a2c33', '#6d423a', '#93604a']];
const FOLK = {
  human: { skin: SKIN },
  sylvari: { skin: [['#4d7a4a', '#7fae5c', '#b3d37c'], ['#3f6d55', '#66a06c', '#9acb8a'], ['#93814b', '#c4b063', '#e8dc93']], thin: 1, mark: 'leaf' },
  deepforge: { skin: [SKIN[1], SKIN[2], SKIN[0]], h: -2, w: 1, mark: 'beard' },
  emberkin: { skin: [['#9c3a34', '#d2583c', '#f58a50'], ['#7d2f3a', '#b04638', '#dc6d47'], ['#a5502f', '#dc7e3e', '#f8b05c']], w: 1, mark: 'horns' },
  murrow: { skin: [['#7b4a37', '#a86c45', '#d09a62'], ['#8d6238', '#c08d50', '#e6bd7a'], ['#54393b', '#7a5548', '#a37b60'], ['#6c5f66', '#968a88', '#c0b6a8']], h: -3, w: 1, mark: 'mole' },
  tarnfolk: { skin: [['#2f6d66', '#4c9c87', '#86cbaa'], ['#3f6f86', '#5f9fae', '#9bd0cf'], ['#5e7d4c', '#8baa5e', '#bdd486']], mark: 'fin' },
  wendrel: { skin: [['#74473a', '#a16c4c', '#c99a69'], ['#4c3036', '#734b43', '#9c6f56'], ['#8c8489', '#bcb4ae', '#e6dfd0']], h: 1, w: 1, mark: 'ram' },
  lamplost: { skin: [['#a8a0b8', '#d8d2d8', '#fbf6ea'], ['#8f93b4', '#c2c8d8', '#eef2f2']], thin: 1, mark: 'lamp' },
  kilnfolk: { skin: [['#332c40', '#514858', '#756a72'], ['#3e3a4e', '#625c6c', '#8a8388']], h: -1, w: 2, mark: 'kiln', eye: '#ffc24a' },
  greyborn: { skin: [['#6d7089', '#a0a3b4', '#cfd1d6'], ['#7d7486', '#b1a8b0', '#ddd6d2']], h: 1, thin: 1, mark: 'grey' },
  quillet: { skin: [['#8a5b3c', '#c08a55', '#ecc184'], ['#7a4038', '#ab6444', '#d8935e']], h: -4, w: 1, mark: 'quills' },
  ostrel: { skin: [['#b39a80', '#e2cfa8', '#fff2d0'], ['#93908f', '#c6c4bb', '#f0eee0']], h: 2, thin: 1, mark: 'plume' },
  rillkin: { skin: [['#4a3036', '#74504a', '#a27a5f'], ['#5c4a3c', '#8c7455', '#bda27a']], h: -1, mark: 'otter' },
  lithen: { skin: [['#3f7fae', '#6fbfdc', '#c4f0f2'], ['#7a5fae', '#ab8fdc', '#dccaf8'], ['#4f9a94', '#86d2bc', '#d2f6dc']], h: 0, mark: 'crystal', eye: '#fffbe8' },
  corvane: { skin: [['#1f1c30', '#35304a', '#5a5474'], ['#2b2a3c', '#46465e', '#6f718a']], mark: 'bird', eye: '#ffd35a' },
};
const TUNIC = {
  generalist: ['#5b5f7c', '#878fa6', '#b9c1cb'], miner: ['#a03838', '#d95f43', '#f79760'], builder: ['#b06a2c', '#e5a03e', '#fbd06c'],
  crafter: ['#2f55a0', '#4a86cf', '#86bfea'], hauler: ['#3b7a41', '#63a84c', '#a2d169'], other: ['#6b3f86', '#9c65b0', '#cb98cf'],
};
const ROLES = ['generalist', 'miner', 'builder', 'crafter', 'hauler', 'other'];
const LEGS = ['#5a3a35', '#4a4a5e', '#4c5a3c', '#6d4b34', '#59405c', '#35566a'];
const HAIR = [['#2b2233', '#4a3c4c'], ['#4a2f2c', '#74493a'], ['#7a4a30', '#a8703f'], ['#a8432f', '#dc6f3d'], ['#c99a4e', '#f0cc78'], ['#8f8c9c', '#cbc8cb']];
const PLUME = [['#c94a3a', '#f48a4a'], ['#2f6fb0', '#6fb4e0'], ['#5f9a48', '#a6d060'], ['#8f4f94', '#d08ac0'], ['#d08a34', '#ffd060'], ['#44405a', '#7a7690']];
const BOOT = '#3d2830', GOLD = '#f8c54e', WOOD = '#8f5d3e', STEEL = ['#7a8298', '#b4bcc6', '#eef2ec'];

export function drawFolk(p, kind, anc, look, frame, tool = '', prof = '', role = 0, carry = 0, o = null) {
  const F = FOLK[anc] || FOLK.human, L = look || {}, sk = F.skin[(L.skin | 0) % F.skin.length], hair = HAIR[(L.hairC | 0) % 6], pf = String(prof || '').replace('look.', '');
  const tun = pf === 'cleric' ? ['#b0a6b0', '#e4dcd4', '#fffaf0'] : TUNIC[ROLES[role] || 'generalist'], leg = LEGS[(L.cloth | 0) % 6];
  const cold = !!(o && o.cold), shut = !!(o && o.shut), breath = frame === 8, sit = frame === 9 || frame === 11, eat = frame === 11, work = frame === 3 || frame === 4, carrying = frame >= 5 && frame <= 7;
  const stride = frame === 1 || frame === 6 ? 1 : frame === 2 || frame === 7 ? 2 : 0, face = kind !== 'c', B = kind === 'b';
  // proportions of the kind, then of the people
  const hw = (B ? 9 : kind === 'c' ? 5 : 7) - (F.thin && !B ? 1 : 0) + (B && F.w ? 1 : 0), hh = B ? 8 : kind === 'c' ? 5 : 6;
  const tw = (B ? 7 : 6) + (F.w || 0) - (F.thin && !B ? 1 : 0), th = Math.max(3, (B ? 4 : kind === 'c' ? 6 : 5) + Math.min(0, Math.ceil((F.h || 0) / 2))), lh = Math.max(1, (B ? 2 : 3) + (F.h > 0 ? F.h : Math.floor((F.h || 0) / 2)));
  const drop = sit ? Math.max(0, lh - 1) : 0, legTop = 21 - lh, ty = legTop - th + drop, tx = 12 - (tw >> 1), hx = 12 - (hw >> 1), hy = ty - hh + (B ? 1 : 0), cx = hx + (hw >> 1);
  const box = (x, y, w, h, c, cut = 1) => { p.rect(x + cut, y, w - 2 * cut, h, c); p.rect(x, y + cut, w, h - 2 * cut, c); };
  // behind the body
  if (F.mark === 'lamp') { p.vl(tx - 2, hy + 1, 20 - hy, WOOD); p.rect(tx - 4, hy + 1, 3, 3, GOLD); p.px(tx - 3, hy + 2, '#fff3b8'); }
  if (F.mark === 'quills') { const t = hy + 1, n = 20 - t; for (let k = 0; k < n; k++) { const w = k === 0 || k === n - 1 ? 1 : 2 + (k & 1); p.hl(hx - w, t + k, w + 1, '#6d4538'); if (k & 1) p.px(hx - w, t + k, '#f4e2b4'); } }
  if (F.mark === 'bird') { p.rect(tx - 2, ty, 3, th + 1, sk[0]); p.px(tx - 3, ty + th, sk[0]); p.px(tx - 3, ty + th + 1, sk[0]); }
  if (F.mark === 'otter') { p.rect(tx - 3, 18, 3, 2, sk[1]); p.px(tx - 4, 18, sk[1]); }
  if (F.mark === 'plume') { const c = PLUME[(L.hairC | 0) % 6]; p.rect(tx - 3, ty + th - 2, 3, 2, c[0]); p.rect(tx - 4, ty + th - 3, 3, 2, c[1]); }
  // legs: two plain posts and a boot
  if (sit) { p.rect(tx + 1, 19, tw + 1, 2, leg); p.rect(tx + tw + 1, 19, 2, 2, BOOT); }
  else {
    const L1 = stride ? 9 : 10, L2 = stride ? 13 : 13 - (tw < 6 ? 1 : 0);
    const lift = stride === 1 ? [1, 0] : stride === 2 ? [0, 1] : [0, 0];
    p.rect(L1, legTop - 1, 2, lh + 1 - lift[0], leg); p.rect(L2, legTop - 1, 2, lh + 1 - lift[1], leg);
    p.hl(L1, 20 - lift[0], 2, BOOT); p.hl(L2, 20 - lift[1], 2, BOOT);
  }
  // body: one shape, a lit side and a shaded side; the plain kind wears it long and flared
  if (kind === 'c' && !sit) { p.rect(tx, ty, tw, th + 1, tun[1]); p.hl(tx - 1, ty + th - 1, tw + 2, tun[1]); p.hl(tx - 1, ty + th, tw + 2, tun[0]); p.vl(tx + tw - 1, ty + 1, th - 1, tun[0]); p.vl(tx, ty, th - 1, tun[2]); }
  else { p.rect(tx, ty, tw, th, tun[1]); p.vl(tx + tw - 1, ty, th, tun[0]); p.vl(tx, ty, th - 1, tun[2]); if (!B) p.hl(tx, ty + th - 1, tw, tun[0]); }
  if (pf === 'runesmith') p.rect(tx + 2, ty + 1, tw - 3, th - 1, '#7a4c36');
  if (F.mark === 'kiln' ) { p.rect(cx - (kind === 'c' ? 0 : 1), ty + 1, 2, 2, breath ? '#ffe07a' : '#ff8a3c'); }
  if (cold) { p.rect(tx - 1, ty, tw + 2, 2, '#8a5a48'); p.hl(tx - 1, ty, tw + 2, '#f0e2c4'); p.vl(tx - 1, ty, th + 1, '#8a5a48'); }
  // the head
  const cut = hw > 6 && !(F.mark === 'kiln') ? (B ? 2 : 1) : 1;
  p.rect(hx + cut, hy, hw - 2 * cut, hh, sk[1]); p.rect(hx, hy + cut, hw, hh - 2 * cut, sk[1]); if (cut === 2) p.rect(hx + 1, hy + 1, hw - 2, hh - 2, sk[1]);
  p.hl(hx + cut, hy + hh - 1, hw - 2 * cut, sk[0]); p.vl(hx, hy + cut, hh - 2 * cut, F.mark === 'crystal' ? sk[2] : sk[1]);
  p.hl(hx + cut, hy, hw - 2 * cut, sk[2]);
  const ey = hy + (B ? 4 : 3), e1 = hx + hw - (B ? 6 : 5), e2 = hx + hw - 2, eye = shut ? sk[0] : F.eye || INKY;
  if (face) { if (B && !shut) { p.vl(e1, ey - 1, 2, eye); p.vl(e2, ey - 1, 2, eye); } else { p.px(e1, ey, eye); p.px(e2, ey, eye); } }
  // hair or the one mark of a people
  const cover = pf === 'miner' || pf === 'cleric' || cold, st = (L.hair | 0) % 4;
  const cap = (c, back) => { p.hl(hx + cut, hy - 1, hw - 2 * cut, c[1]); p.rect(hx, hy + (cut > 1 ? 1 : 0), hw, 1, c[0]); p.hl(hx + 1, hy, hw - 2, c[0]); p.vl(hx, hy + 1, back, c[0]); if (B) { p.vl(hx + 1, hy + 1, Math.max(1, back - 1), c[0]); p.hl(hx + 2, hy + 1, hw - 5, c[0]); } };
  switch (F.mark) {
    case 'mole': if (B) { p.rect(hx, hy - 1, 2, 2, sk[1]); p.rect(hx + hw - 3, hy - 1, 2, 2, sk[1]); } else { p.px(hx, hy, sk[1]); p.px(hx, hy - 1, sk[1]); p.px(hx + 1, hy - 1, sk[1]); p.px(hx + hw - 2, hy - 1, sk[1]); p.px(hx + hw - 1, hy - 1, sk[1]); p.px(hx + hw - 1, hy, sk[1]); } p.rect(hx + hw - (face ? 1 : 0), ey + 1, B ? 2 : 1, B ? 2 : 1, '#ff9c9c'); if (face) p.hl(hx + hw - (B ? 4 : 3), ey + 1, B ? 3 : 2, sk[2]); break;
    case 'crystal': { const t = (L.hair | 0) & 1; for (const [x, n] of B ? [[1, 2], [3, 4 + t], [6, 3]] : [[0, 1], [2, 3 + t], [4, 2]]) { p.vl(hx + x, hy - n, n, sk[1]); if (B || x === 2) p.vl(hx + x + 1, hy - n + 1, n - 1, sk[0]); p.px(hx + x, hy - n, '#f4fff8'); } break; }
    case 'kiln': p.rect(cx - 1, hy - 1, 3, 1, '#e8562e'); p.px(cx, hy - 2, '#ff9c3c'); p.px(cx + (breath ? 1 : 0), hy - 3, '#ffd65a'); break;
    case 'horns': if (!cover) { p.vl(hx, hy - 2, 2, '#f3e6c4'); p.vl(hx + hw - 1, hy - 2, 2, '#f3e6c4'); } cap(hair, 2); break;
    case 'ram': cap(hair, 2); p.rect(hx - 1, hy, 2, 2, '#e9dcbc'); p.px(hx - 1, hy + 2, '#e9dcbc'); p.rect(hx + hw - 2, hy - 2, 2, 2, '#e9dcbc'); break;
    case 'fin': { const c = PLUME[(L.hairC | 0) % 6]; p.hl(hx + 1, hy - 1, hw - 2, c[0]); p.hl(hx + 1, hy - 2, hw - 4, c[1]); p.vl(hx - 1, hy + 2, 2, c[1]); break; }
    case 'plume': { const c = PLUME[(L.hairC | 0) % 6]; p.vl(hx + 1, hy - 3, 3, c[0]); p.vl(hx + 2, hy - 2, 2, c[1]); p.px(hx, hy - 3, c[1]); p.rect(hx + hw, ey + 1, 2, 1, '#e9a53b'); break; }
    case 'bird': p.rect(hx + hw, ey, 2, 1, '#f0b040'); p.px(hx + hw, ey + 1, '#b97a30'); p.px(hx + 1, hy - 1, sk[1]); break;
    case 'otter': p.px(hx, hy - 1, sk[1]); p.px(hx + hw - 2, hy - 1, sk[1]); p.hl(hx + hw - 3, ey + 1, 3, sk[2]); if (face) p.px(hx + hw - 1, ey + 1, INKY); break;
    case 'quills': p.hl(hx, hy - 1, hw - 2, '#6d4538'); p.hl(hx - 1, hy, 3, '#6d4538'); for (let k = 0; k < hw - 2; k += 2) p.px(hx + k, hy - 2, '#f4e2b4'); p.px(hx + hw, ey + 1, '#5a3036'); break;
    case 'grey': { const c = ['#7f7a92', '#d3d0d4']; cap(c, hh - 1); p.vl(hx - 1, hy + 1, hh + 1, c[1]); if (B || kind === 'c') p.vl(hx, hy + 1, hh, c[1]); p.px(hx - 2, hy + 2, sk[1]); break; }
    case 'beard': cap((L.hairC | 0) % 6 === 0 ? HAIR[3] : hair, 2); break;
    case 'leaf': cap(hair, 2); p.px(hx - 1, hy + 2, sk[1]); p.px(hx - 2, hy + 1, sk[2]); if (!cover) { p.rect(cx, hy - 3, 2, 2, '#9ccc58'); p.px(cx + 2, hy - 4, '#d2ee88'); } break;
    default: { // hair: cropped, long, bun, bare with a band
      cap(hair, st === 1 ? hh - 1 : 2); if (st === 1) p.vl(hx - 1, hy + 1, hh, hair[0]); if (st === 2 && !cover) { p.rect(cx - 1, hy - 3, 3, 2, hair[0]); p.px(cx, hy - 3, hair[1]); }
    }
  }
  if (F.mark === 'beard' || ((anc === 'human' || anc === 'emberkin' || anc === 'wendrel') && (L.beard | 0) > 1)) { const dw = F.mark === 'beard', big = dw ? (B ? 1 : 2) : 0, y = hy + hh - 2 + (kind === 'c' ? 0 : 0), hb = dw && (L.hairC | 0) % 6 === 0 ? HAIR[3] : hair; p.rect(hx + 2, y, hw - 2, 2 + big, hb[1]); p.hl(hx + 3, y + 1 + big, hw - 4, hb[0]); if (dw) p.px(hx + (hw >> 1) + 1, y + 1 + big, GOLD); }
  // hats of a trade
  if (cold) { p.rect(hx - 1, hy - 1, hw + 1, 2, '#8a5a48'); p.vl(hx - 1, hy, hh, '#8a5a48'); p.hl(hx - 1, hy + 1, hw, '#f0e2c4'); }
  else if (pf === 'miner') { p.rect(hx, hy - 2, hw, 3, GOLD); p.hl(hx + 1, hy - 3, hw - 2, '#ffe596'); p.hl(hx, hy + 1, hw + 1, '#b8752c'); p.px(hx + hw - 2, hy - 1, '#fffbe0'); }
  else if (pf === 'cleric') { p.rect(hx - 1, hy - 1, hw + 1, 2, '#fffaf0'); p.vl(hx - 1, hy + 1, hh - 1, '#d2c8cc'); }
  // the near arm: a sleeve and a hand; tools and loads in front
  const ax = tx + tw - 1, ay = ty + (B ? 0 : 1), hand = F.mark === 'mole' ? '#ffb4a8' : sk[1], sw = stride === 1 ? 1 : stride === 2 ? -1 : 0;
  if (eat) { p.rect(ax, ay + 1, 4, 2, WOOD); p.hl(ax, ay + 1, 4, '#ffe3a4'); p.px(ax + 1, ay - 1, hand); }
  else if (carrying) { const c = carry === 1 ? ['#74473a', '#b67e50', '#f0d29f'] : carry === 2 ? STEEL : ['#a37848', '#d8b272', '#f6dda4']; box(ax - 2, ay - 1, 6, 5, c[1]); p.hl(ax - 1, ay - 1, 4, c[2]); p.hl(ax - 1, ay + 3, 4, c[0]); p.px(ax - 2, ay + 2, hand); }
  else if (work && tool) {
    const up = frame === 3, X = up ? ax + 1 : ax + 3, Y = up ? ay - 2 : ay + 1;
    if (up) { p.vl(ax + 1, ay - 1, 2, tun[1]); } else { p.hl(ax, ay, 3, tun[1]); }
    p.px(X, Y, hand);
    const hX = up ? X + 1 : X + 3, hY = up ? Y - 5 : Y + 1; if (up) p.line(X, Y - 1, hX, hY, WOOD); else p.hl(X + 1, Y, 3, WOOD);
    if (!up) { const m = tool === 'mallet' ? ['#8f5d3e', '#c68f58', '#efc588'] : STEEL; if (tool === 'pick') { p.vl(hX + 1, Y - 2, 5, m[1]); p.px(hX, Y - 3, m[1]); p.px(hX, Y + 3, m[2]); } else if (tool === 'axe') { p.rect(hX, Y, 2, 4, m[1]); p.hl(hX, Y + 3, 2, m[2]); } else if (tool === 'saw') { p.rect(X + 1, Y, 5, 2, m[1]); p.hl(X + 1, Y, 5, m[2]); } else if (tool === 'hoe') { p.vl(hX + 1, Y, 4, m[1]); } else if (tool === 'spear') { p.hl(X - 5, Y, 11, WOOD); p.rect(X + 5, Y - 1, 2, 3, m[1]); p.px(X + 7, Y, m[2]); } else { p.rect(hX, Y - 1, 3, 4, m[1]); p.vl(hX, Y - 1, 4, m[2]); p.hl(hX, Y + 2, 3, m[0]); } }
    else if (tool === 'pick') { p.hl(hX - 2, hY - 1, 5, STEEL[1]); p.px(hX - 3, hY, STEEL[1]); p.px(hX + 3, hY, STEEL[1]); p.px(hX, hY - 1, STEEL[2]); }
    else if (tool === 'axe') { p.rect(hX, hY - 1, 3, 3, STEEL[1]); p.vl(hX + 2, hY - 1, 3, STEEL[2]); }
    else if (tool === 'hoe') { p.hl(hX, hY - 1, 3, STEEL[1]); }
    else if (tool === 'saw') { p.rect(X + 1, Y - 1, 5, 2, STEEL[1]); p.hl(X + 1, Y - 1, 5, STEEL[2]); }
    else if (tool === 'spear') { p.line(X - 3, Y + 2, X + 5, Y - 6, WOOD); p.px(X + 6, Y - 7, STEEL[2]); }
    else { const m = tool === 'mallet' ? ['#8f5d3e', '#c68f58', '#efc588'] : STEEL; p.rect(hX - 1, hY - 2, 4, 3, m[1]); p.hl(hX - 1, hY - 2, 4, m[2]); }
  } else if (tool === 'spear') { p.vl(ax + 2, ty - 8, 21 - ty + 7, WOOD); p.rect(ax + 1, ty - 11, 3, 3, STEEL[1]); p.px(ax + 2, ty - 12, STEEL[2]); p.px(ax + 1, ay + 2, hand); }
  else if (!sit) { const x = ax + (sw < 0 ? 1 : 0) + (kind === 'c' ? 0 : 0); p.vl(x, ay, B ? 2 : 3, tun[0]); p.px(x, ay + (B ? 2 : 3), hand); if (!B) { p.px(tx - (sw > 0 ? 1 : 0), ay + 3, sk[0]); } }
  return { x: hx, y: hy, w: hw };   // where the head is (a bandage goes round it)
}

/** A portrait: the figure itself seen close (its head and shoulders, every pixel doubled) on a plain ground, with a mouth for the mood. */
export function folkPortrait(kind, spec, prof, role, bg) {
  const n = 24, px = new Array(n * n).fill(null), put = (x, y, c) => { if (x >= 0 && y >= 0 && x < n && y < n) px[y * n + x] = c; };
  const p = { px: put, rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); }, hl(x, y, w, c) { this.rect(x, y, w, 1, c); }, vl(x, y, h, c) { this.rect(x, y, 1, h, c); },
    line(x0, y0, x1, y1, c) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= s; i++) put(Math.round(x0 + ((x1 - x0) * i) / s), Math.round(y0 + ((y1 - y0) * i) / s), c); } };
  const L = spec.age === 2 ? { ...spec.look, hairC: 5 } : spec.look, h = drawFolk(p, kind, spec.anc, L, 0, '', prof, role, 0, null);
  if (spec.band) p.hl(h.x, h.y + 1, h.w, '#fff6e2');
  const ink = '#15131c', solid = px.slice(), at = (x, y) => x >= 0 && y >= 0 && x < n && y < n && solid[y * n + x];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) px[y * n + x] = ink;
  const N = 32, out = new Array(N * N), x0 = 4, y0 = Math.max(0, h.y - 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const sx = x0 + (x >> 1), sy = y0 + (y >> 1), c = sy < 20 ? px[sy * n + sx] : null; out[y * N + x] = c || (y > 21 ? bg[0] : x + y < 20 ? bg[1] : bg[0]); }
  if (kind !== 'c' && !spec.beardy) { // the mouth: glad, content, low, distressed
    const mx = (h.x + h.w - (kind === 'b' ? 4 : 4) - x0) * 2 + 1, my = (h.y + (kind === 'b' ? 6 : 4) - y0) * 2 + 1, set = (x, y) => { if (x >= 0 && x < N && y >= 0 && y < N) out[y * N + x] = INKY; }, m = spec.mood | 0;
    if (m === 3) { set(mx, my); set(mx + 1, my + 1); set(mx + 2, my + 1); set(mx + 3, my); } else if (m === 2) { set(mx, my); set(mx + 1, my); set(mx + 2, my); }
    else if (m === 1) { set(mx, my + 1); set(mx + 1, my); set(mx + 2, my); set(mx + 3, my + 1); } else { for (let i = 0; i < 3; i++) { set(mx + i, my); set(mx + i, my + 1); } }
  }
  return out;
}

// v0.9 GOL: goal icons (owner GOL; render only, for js/ui/goalsui.js while GOALS2 is on). One small original pixel glyph
// per icon key of js/data/goals.js (9 x 9 art px palette grids, '.' clear), baked whole-pixel on a round plate: brass
// for a reached goal, slate for one still ahead. goalIcon(key, px, reached) returns a canvas (null outside a page).

import { PAL } from './palette.js';

const C = Object.freeze({
  o: PAL.ink, y: PAL.gold, f: PAL.flame, r: PAL.ember1, e: PAL.orange, b: PAL.umber1, w: PAL.umber3, t: PAL.tan, p: PAL.bone,
  s: PAL.slate3, m: PAL.mist, g: PAL.moss3, k: PAL.moss2, a: PAL.shallow, v: PAL.violet, l: PAL.teal, h: PAL.peach, d: PAL.slate1,
});
/** Icon grids, top row first. */
export const ICONS = Object.freeze({
  sun: ['....y....', '.y..y..y.', '..yffy...', '..yfffy..', 'yyfffffyy', '..yfffy..', '...yffy..', '.y..y..y.', '....y....'],
  people: ['.hh...hh.', '.hh...hh.', '.......w.', 'rrr..aaa.', 'rrrr.aaaa', 'rrr...aaa', '.r.....a.', '.b.b.b.b.', '.b.b.b.b.'],
  cradle: ['.........', '..hh.....', '.hhhh....', 'wppppppw.', 'wppppppw.', '.wwwwww..', '..w..w...', '.w....w..', 'ww....ww.'],
  bowl: ['..f.f.f..', '...f.f...', '.........', 'eeeeeeeee', 'wttttttw.', '.wttttw..', '..wwww...', '...ww....', '..wwww...'],
  hammer: ['.ssssss..', '.sssssss.', '.ssssss..', '....w....', '....w....', '....w....', '....w....', '....w....', '...www...'],
  star: ['....y....', '....y....', '...yfy...', 'yyyfffyyy', '.yfffffy.', '..yfffy..', '..yf.fy..', '.yf...fy.', '.y.....y.'],
  bridge: ['.........', '.........', 'wwwwwwwww', 'tttttttt.', 'w.w...w.w', 'w..w.w..w', 'aaaaaaaaa', 'aa.aaa.aa', 'aaaaaaaaa'],
  shield: ['.sssssss.', 'syyyryyys', 'syyyryyys', 'srrrrrrrs', 'syyyryyys', '.syyryys.', '.syyryys.', '..syrys..', '...sss...'],
  scroll: ['.tttttt..', 'tpppppppt', '.pdddddp.', '.ppppppp.', '.pdddddp.', '.ppppppp.', '.pddddp..', 'tpppppppt', '.tttttt..'],
  paw: ['.........', '.t.....t.', '.tt.t.tt.', '..t.t.t..', '.........', '..ttttt..', '.ttttttt.', '.ttttttt.', '..tt.tt..'],
  pick: ['.sssssss.', 's...w...s', '....w....', '....w....', '....w....', '....w....', '....w....', '....w....', '...www...'],
  hall: ['....y....', '...yyy...', '..yyyyy..', '.yyyyyyy.', '.s.s.s.s.', '.s.s.s.s.', '.s.s.s.s.', '.s.s.s.s.', 'sssssssss'],
  gem: ['.........', '..lllll..', '.lmmllll.', 'llllllll.', '.llllll..', '..llll...', '...ll....', '.........', '.........'],
  crown: ['.........', 'y...y...y', 'yy.yry.yy', 'yyyyyyyyy', 'yryyyyyry', 'yyyyyyyyy', '.........', '.........', '.........'],
  book: ['.........', 'rrrrrrrr.', 'rpppppprr', 'rpddddpr.', 'rpppppprr', 'rpddddpr.', 'rpppppprr', 'rrrrrrrr.', '.........'],
  chisel: ['......s..', '.....sss.', '....sss..', '...www...', '..www....', '.www.....', 'ss.......', 'ddd.d.d.d', 'd.d.d.d.d'],
  bed: ['.........', '.........', 'w........', 'wpp......', 'wpprrrrrr', 'wrrrrrrrw', 'wwwwwwwww', 'w.......w', 'w.......w'],
  temple: ['....y....', '...yfy...', '..sssss..', '.sssssss.', '.s.s.s.s.', '.s.s.s.s.', '.s.s.s.s.', 'sssssssss', 'sssssssss'],
  cave: ['ddddddddd', 'ddd...ddd', 'dd.....dd', 'd...l...d', 'd..lll..d', 'd...l...d', 'd.......d', 'dd.....dd', 'ddddddddd'],
  dove: ['.........', '......pp.', '.....ppo.', 'pp..pppp.', '.ppppppg.', '..pppppg.', '...ppp...', '....p....', '.........'],
  coin: ['..yyyyy..', '.yfffffy.', 'yffyyyffy', 'yfyfffffy', 'yfyfffffy', 'yffyyyffy', '.yfffffy.', '..yyyyy..', '.........'],
  flame: ['....r....', '...re....', '...ree...', '..reey...', '.reeyyr..', '.reyfyer.', '.reyffye.', '..reffe..', '...rrr...'],
  tree: ['...kkk...', '..kgggk..', '.kgggggk.', '.kggkggk.', '..kgggk..', '...kwk...', '....w....', '..w.w.w..', '.w.....w.'],
});

/** A Goals list or chip icon: `px` CSS px square; reached: brass plate, else slate (a canvas, or null outside a page). */
export function goalIcon(key, px = 40, reached = false) {
  if (typeof document === 'undefined') return null;
  const rows = ICONS[key] || ICONS.star;
  const n = 13, k = Math.max(1, Math.floor((px * 2) / n));
  const c = document.createElement('canvas');
  c.width = n * k; c.height = n * k;
  c.style.width = px + 'px'; c.style.height = px + 'px';
  c.style.imageRendering = 'pixelated';
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.fillStyle = reached ? PAL.umber2 : PAL.slate0;
  g.beginPath(); g.arc(c.width / 2, c.height / 2, c.width / 2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = reached ? PAL.gold : PAL.slate2;
  g.lineWidth = k;
  g.beginPath(); g.arc(c.width / 2, c.height / 2, c.width / 2 - k / 2, 0, Math.PI * 2); g.stroke();
  for (let r = 0; r < rows.length; r++) for (let q = 0; q < rows[r].length; q++) {
    const ch = rows[r][q];
    if (ch === '.' || !C[ch]) continue;
    g.fillStyle = C[ch];
    g.fillRect((2 + q) * k, (2 + r) * k, k, k);
  }
  c.setAttribute('aria-hidden', 'true');
  return c;
}

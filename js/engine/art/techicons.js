// v0.10 TREE: one small pixel picture per technology and per branch (render only, for js/ui/techtree.js).
// 9 x 9 art px palette grids ('.' clear), drawn whole-pixel on a square plate whose frame says the state as well as the
// words beside it: brass for known, ember for being learned or open, a plain dark plate for one that needs another first.
//   TECH_ICONS             { techId: rows }
//   BRANCH_ICONS           { branch: rows }
//   techIcon(id, px, st)   a canvas for a technology ('known' | 'learning' | 'open' | 'needs'); null outside a page
//   branchIcon(id, px)     a canvas for a branch
import { PAL } from './palette.js';

const C = Object.freeze({
  o: PAL.ink, y: PAL.gold, f: PAL.flame, r: PAL.ember1, e: PAL.orange, b: PAL.umber1, w: PAL.umber3, t: PAL.tan, p: PAL.bone,
  s: PAL.slate3, m: PAL.mist, g: PAL.moss3, k: PAL.moss2, a: PAL.shallow, v: PAL.violet, l: PAL.teal, h: PAL.peach, d: PAL.slate2, n: PAL.stone1,
});
const R = (x) => Object.freeze(x.split('|'));
export const TECH_ICONS = Object.freeze({
  masonry: R('.........|nnnnonnnn|nnnnonnnn|ooooooooo|nnonnnonn|nnonnnonn|ooooooooo|nnnnonnnn|nnnnonnnn'),
  carpentry: R('.......ww|......www|.mmmmmw..|mmmmmm...|mmmmm....|.m.m.....|ttttttttt|wwwwwwwww|.w.....w.'),
  smelting: R('..yyyyy..|.yyyyyyy.|ooooooooo|....f....|...fef...|.dfeeefd.|.ddeeedd.|.ddddddd.|..ddddd..'),
  cooking: R('..p...p..|...p...p.|..p...p..|sssssssss|sddddddds|.ddddddd.|..ddddd..|...e.e...|..erfre..'),
  fletching: R('..www....|.p..ww...|.p...ww..|.p....w..|sttttttty|.p....w..|.p...ww..|.p..ww...|..www....'),
  tanning: R('w.......w|wtt...ttw|wttttttt.|w.tttttt.|w.tttttt.|w.tttttt.|wttttttt.|wtt...ttw|w.......w'),
  pottery: R('...rrr...|..rrrrr..|...ooo...|..eeeee..|.eeeeeee.|.epepepe.|.eeeeeee.|..eeeee..|...rrr...'),
  charcoal: R('...m.....|..m.m....|...m.....|..ddddd..|.ddddddd.|.dddoddd.|ddooeoodd|ddoeeeodd|ddoefeodd'),
  hunting: R('b.b...b.b|bbb...bbb|..bb.bb..|..ttttt..|.totttot.|..ttttt..|...ttt...|...tot...|....t....'),
  herbalism: R('....g....|.gg.g.gg.|.ggggggg.|..ggggg..|...ggg...|....k....|sssssssss|.ddddddd.|..ddddd..'),
  roofing: R('....r....|...rrr...|..rrerr..|.rrerrrr.|rrrrrerrr|.t.....t.|.t.www.t.|.t.www.t.|.t.www.t.'),
  smithing: R('......ss.|......ss.|....wwss.|..ww..ss.|.........|mmmmmmmm.|.ssssssss|...sss...|..sssss..'),
  brewing: R('.ppppp...|ppppppp..|.yyyyyww.|.yyyyy.w.|.yfyfy.w.|.yfyfy.w.|.yyyyyww.|.yyyyy...|.wwwww...'),
  milling: R('p...w...p|.pp.w.pp.|..ppwpp..|wwwwowwww|..ppwpp..|.pp.w.pp.|p..www..p|...www...|..wwwww..'),
  weaving: R('wwwwwwwww|w.p.p.p.w|wrrrrrrrw|wpyypyypw|wrrrrrrrw|wpyypyypw|w.p.p.p.w|w.p.p.p.w|w.......w'),
  tailoring: R('......mm.|.....m..m|....m.mm.|...m.r...|..m..r...|.m..r....|m...r..r.|.....rr..|.........'),
  husbandry: R('.........|.pp.pp...|ppppppp..|pppppppdd|ppppppodd|ppppppdd.|.pppppp..|.d.d.d...|.d.d.d...'),
  smokehouse: R('m..m..m..|.m..m..m.|m..m..m..|wwwwwwwww|..s...s..|.eee.eee.|.eee.eee.|.eee.eee.|..e...e..'),
  supports: R('wwwwwwwww|wwwwwwwww|.wt...tw.|.w.t.t.w.|.w..t..w.|.w.....w.|.w.....w.|.w.....w.|nnnnnnnnn'),
  watchtowers: R('...rrr...|..rrrrr..|..w.f.w..|..wwwww..|...w.w...|...wtw...|..w.t.w..|..wt.tw..|.w.....w.'),
  steel: R('......mm.|.....mmm.|....mmm..|...mmm...|w.mmm....|.wmm.....|..ww.....|.w..w....|w........'),
  glassblowing: R('.......ww|......ww.|.....ww..|....ww...|..aaaa...|.aapaaa..|.apaaaa..|.aaaaaa..|..aaaa...'),
  jewellery: R('...lll...|..lpllv..|...lvv...|....v....|..yyyyy..|.yy...yy.|.y.....y.|.yy...yy.|..yyyyy..'),
  sculpture: R('...mmm...|...mmm...|....m....|..mmmmm..|.m.mmm.m.|...mmm...|...m.m...|..nnnnn..|.nnnnnnn.'),
  medicine2: R('...www...|...ppp...|..lllll..|.lllplll.|.llppplll|.lllplll.|.lllllll.|..lllll..|.........'),
  prospecting: R('.ssss....|s.yy.s...|s.yyys...|s..yys...|.ssss....|.....w...|......w..|nnynnnw..|nyynnnnyn'),
  waterworks: R('..wwwww..|.w..w..w.|w.w.w.w.w|w..www..w|wwwwowwww|w..www..w|aaw.w.waa|aaaaaaaaa|.aaa.aaa.'),
  masonry2: R('s.s...s.s|sss...sss|sssssssss|snsssssns|sssssssss|sssooosss|ssoyoyoss|ssoooooss|ssoyoyoss'),
  siegecraft: R('....s....|..ws.sw..|.w..s..w.|w...s...w|ppppspppp|....s....|...www...|..w.w.w..|.w..w..w.'),
  lanterns: R('...ss....|..s..s...|.ddddddd.|.d.fff.d.|.dffyffd.|.dfyyyfd.|.dffyffd.|.ddddddd.|..ddddd..'),
  mechanisms: R('...ss....|.s.ss.s..|.ssssss..|sss..sss.|ss.oo.ss.|sss..sss.|.ssssss..|.s.ss.syy|...ss..yy'),
  bloomery: R('....e....|...rfr...|..nnnnn..|..nnnnn..|.nnnnnnn.|.nnooonn.|nnoefeonn|nnofffonn|nnnnnnnnn'),
  coinage: R('..yyyyy..|.yfffffy.|yfyyyyyfy|yfyfyfyfy|yfyyyyyfy|yfyyyyyfy|.yfffffy.|..yyyyy..|.........'),
  lawcodes: R('....y....|yyyyyyyyy|y...y...y|yy..y..yy|ppp.y.ppp|.p..y..p.|....y....|....y....|..yyyyy..'),
  guildcharters: R('.ppppppp.|.pddddpp.|.ppppppp.|.pdddddp.|.ppppppp.|.pddpprr.|.pppprerr|......rr.|.....r..r'),
  aqueducts: R('aaaaaaaaa|nnnnnnnnn|nnnnnnnnn|n..nnn..n|n...n...n|n...n...n|n...n...n|n...n...n|n...n...n'),
  irrigation: R('..g...g..|.ggg.ggg.|..g...g..|..k...k..|bbbbbbbbb|aaaaaaaaa|.aa.aa.aa|bbbbbbbbb|bbbbbbbbb'),
  sanitation: R('.........|.ss......|s..s.p.p.|s...p.p..|s........|wwwwwwwww|waaaaaaaw|.wwwwwww.|..w...w..'),
  crucible: R('.........|.rr...rr.|.rfffffr.|.rfyyyfr.|.rryyyrr.|..rrrrr..|..rrrrr..|...rrr...|.dddddddd'),
  lime: R('...ppp...|..ppppp..|.ppmpppp.|ppppppmpp|wwwwwwwww|.wwwwwww.|.wwwwwww.|..wwwww..|...www...'),
  axles: R('..s.s....|.sssss...|.ss.ss...|.sssss.d.|..s.s.ddd|wwwwwd.dd|......ddd|.......d.|.........'),
  treadwheel: R('..wwwww..|.w..h..w.|w...h...w|w..rrr..w|w...r...w|w..b.b..w|w.b...b.w|.wwwwwww.|..wwwww..'),
  triphammer: R('.........|ss.......|sswwwwwww|ss....w..|.y....w..|yfy...w..|sssss.w..|.sss..w..|sssss.www'),
  sawmill: R('...m.m...|..mmmmm..|.mmmmmmm.|..mmomm..|.mmmmmmm.|tttttttt.|ttttttttt|w.......w|w.......w'),
  lenses: R('..yyyy...|.yaapay..|yapaaaay.|yaaaaaay.|yaaaapay.|.yaaaay..|..yyyyw..|.......w.|........w'),
  alchemy: R('...ppp...|....p....|....p....|...p.p...|...pvp...|..pvvvp..|.pvvlvvp.|pvvvvvvvp|ppppppppp'),
  blasting: R('......f..|.....fef.|....w.f..|...w.....|..rrr....|.rrprr...|.rrrrr...|.rrrrr...|..rrr....'),
  printing: R('....s....|..sssss..|....s....|.wwwswww.|.w.sss.w.|.wdddddw.|.wpppppw.|.wwwwwww.|.w.....w.'),
  broadsheets: R('ppppppppp|pddddpddp|pppppppbp|pddppddpp|pddpppppp|pppppdddp|pdddppppp|pppppdddp|ppppppppp'),
  brass: R('....y....|...yyy...|..yyfyy..|..yfyyy..|..yfyyy..|..yfyyy..|.yyyyyyy.|yyyyyyyyy|....w....'),
  linkage: R('.y.......|yyy...ss.|.yddddsss|.d....ss.|.d....d..|.d....d..|ss....d..|sssddddy.|ss.....yy'),
  hoists: R('wwwwwwwww|.w.sss...|.wsssss..|.w.sss...|.w..p....|.w..p....|.w.ttt...|.w.ttt...|ww.ttt...'),
  cartways: R('.........|n.nnn.nn.|sssssssss|.wwwwwww.|.wwwwwww.|..wwwww..|..d...d..|sssssssss|w.w.w.w.w'),
  steam: R('.mm..mm..|m..mm..m.|...mm....|...ss....|.sssssss.|.syfysss.|.sssssss.|..erere..|.dddddddd'),
  pumpworks: R('.....sss.|....sws..|.sss.w...|.s.s.w...|.s.sww...|as.sws...|a..sss...|a.aaaaaa.|aaaaaaaaa'),
  siegeengines: R('.nn......|.nnw.....|...w.....|....w....|....ww...|...w.ww..|wwwwwwwww|.dd...dd.|.dd...dd.'),
  fieldworks: R('....r....|....rr...|....s....|...sss...|n..sss..n|nnnsssnnn|.nnnnnnn.|..nnnnn..|.nn...nn.'),
  emberforge: R('....f....|..e.fe...|.eeffee..|.efyyfe..|.efpyfe.d|ddefeedd.|.dddddd..|..dddd...|.dddddd..'),
  simplemachines: R('.rr......|rrrr.....|.rrw.....|...ww....|....ww...|.....w...|..sswwss.|.ssmttmss|sssssssss'),
  mixtures: R('...ww....|...pp..y.|...pp.yyy|..paap.y.|.paaaap..|paallaap.|paaaalap.|.paaaap..|..pppp...'),
  // ---- v0.11.0 MART (the modern age) ----
  electricity: R('..yyyyy..|.y....py.|y...pp..y|y..pp...y|y.ppppp.y|y...pp..y|y..pp...y|.yp....y.|..yyyyy..'),
  motors: R('.........|..yyyyy..|.eyfyfyw.|.eyfyfywm|.eyfyfywm|.eyfyfyw.|..wwwww..|..d...d..|ddddddddd'),
  growlamps: R('....b....|..yyyyy..|.yyyyyyy.|...vfv...|v...v...v|....g....|.gg.g.gg.|..ggggg..|wwwwwwwww'),
  compressedair: R('..sssss..|....s....|y...s...y|y.sssss.y|y.......y|ya.a.a.ay|yaaaaaaay|yaaaaaaay|yyyyyyyyy'),
  refrigeration: R('eeeeeeee.|.......e.|.eeeeeee.|.e.......|.eeeeeeee|....p....|.p.ppp.p.|..ppppp..|.p.ppp.p.'),
  automatic: R('.yyyyyyy.|yppppprpy|ypppprppy|ypopppppy|.yyyyyyy.|.........|f.f.r.s.s|f.f.r.s.s|wwwwwwwww'),
  chemistry: R('ww.......|yyyyyyy..|y.lll.yyy|ylplllyyy|ylllllyyy|y.lll.yyy|yyyyyyy..|.d...d...|dd...dd..'),
  arcworks: R('.yyy.....|yfyyy.pp.|yyyyypp..|.yyy.ppp.|..e....p.|.www..pp.|.eee.p...|.www.....|ddddd..r.'),
});
export const BRANCH_ICONS = Object.freeze({
  stone: TECH_ICONS.masonry,
  fire: R('....r....|...re....|...ree...|..reey...|.reeyyr..|.reyfyer.|.reyffye.|..reffe..|...rrr...'),
  water: R('....a....|....a....|...aaa...|..aapaa..|..apaaa..|.aapaaaa.|.aaaaaaa.|..aaaaa..|...aaa...'),
  air: R('....mm...|......m..|mmmmmm...|.........|pppppppp.|........p|..mmmm.p.|......m..|....mm...'),
  craft: R('.ssssss..|.sssssss.|.ssssss..|....w....|....w....|....w....|....w....|....w....|...www...'),
  life: R('.......gg|....gggg.|..gggkgg.|..ggkggg.|.ggkgggg.|.gkgggg..|.kgggg...|k........|k........'),
  war: R('.sssssss.|syyyryyys|syyyryyys|srrrrrrrs|syyyryyys|.syyryys.|.syyryys.|..syrys..|...sss...'),
});
const PLATE = Object.freeze({
  known: [PAL.umber1, PAL.gold], learning: [PAL.slate0, PAL.orange], open: [PAL.slate0, PAL.mist], needs: [PAL.night, PAL.slate1], branch: [PAL.umber0, PAL.umber2],
});
function paint(rows, px, st) {
  if (typeof document === 'undefined') return null;
  const n = 13, k = Math.max(2, Math.round((px * 2) / n)), [bg, line] = PLATE[st] || PLATE.open;
  const c = document.createElement('canvas');
  c.width = c.height = n * k;
  c.style.width = c.style.height = px + 'px';
  c.style.imageRendering = 'pixelated';
  c.className = 'ec-tt-ic';
  const g = c.getContext('2d');
  if (!g) return null;
  // a square plate with its corners cut by one art pixel
  g.fillStyle = line; g.fillRect(k, 0, (n - 2) * k, n * k); g.fillRect(0, k, n * k, (n - 2) * k);
  g.fillStyle = bg; g.fillRect(k, k, (n - 2) * k, (n - 2) * k);
  if (st === 'needs') g.globalAlpha = 0.5;
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
    const ch = rows[y][x];
    if (ch === '.' || !C[ch]) continue;
    g.fillStyle = C[ch]; g.fillRect((2 + x) * k, (2 + y) * k, k, k);
  }
  c.setAttribute('aria-hidden', 'true');
  return c;
}
/** A technology's picture: px CSS px square on the plate of its state. */
export const techIcon = (id, px = 40, st = 'open') => paint(TECH_ICONS[id] || BRANCH_ICONS.craft, px, st);
/** A branch's picture. */
export const branchIcon = (id, px = 26) => paint(BRANCH_ICONS[id] || BRANCH_ICONS.craft, px, 'branch');

// ===== glyphs.js : drawn icons for buildings, relics, policies, beliefs, natural wonders and markers =====
// Each icon is a list of layers [path, fill, strokeWidth = 1.4, stroke = ink] in a 24x24 box, inked and lit
// like icons.js. The same data paints SVG for the DOM (registered with iconize, so the emoji in any text become
// these icons) and canvas through Path2D (city banners, natural wonder medallions and religion marks on the map).
const GI = '#10141a';
const GK = { gold: '#f2c84b', gold2: '#b8892f', goldL: '#fff4c8', cream: '#ece2c6', parch: '#ead9b0', brown: '#8a6a3a', wood: '#b07a42', woodD: '#6b4a2b',
  stone: '#cdd2d9', stoneD: '#8f98a4', white: '#f2f5f8', red: '#e5604f', redD: '#a83a2e', green: '#8fd38a', greenD: '#3f9a5e', blue: '#7fb4ff', blueD: '#4a78c8',
  sky: '#a8d2f0', sea: '#5f9fd4', purple: '#d99af0', orange: '#f0a050', teal: '#3fbf86', brick: '#c8704a', slate: '#5b6472', sand: '#e6c88e' };
const gC = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const gE = (x, y, rx, ry, a) => { const t = (a || 0) * Math.PI / 180, dx = +(rx * Math.cos(t)).toFixed(3), dy = +(rx * Math.sin(t)).toFixed(3);
  return `M${x - dx} ${y - dy}a${rx} ${ry} ${a || 0} 1 0 ${2 * dx} ${2 * dy}a${rx} ${ry} ${a || 0} 1 0 ${-2 * dx} ${-2 * dy}z`; };
const gR = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;
const gP = (...n) => { let d = ''; for (let i = 0; i < n.length; i += 2) d += (i ? 'L' : 'M') + n[i] + ' ' + n[i + 1]; return d + 'Z'; };
const gL = (...n) => { let d = ''; for (let i = 0; i < n.length; i += 2) d += (i ? 'L' : 'M') + n[i] + ' ' + n[i + 1]; return d; };
const gStar = (x, y, n, r0, r1, rot) => { const o = []; for (let i = 0; i < n * 2; i++) { const a = (rot || -90) * Math.PI / 180 + i * Math.PI / n, r = i % 2 ? r1 : r0; o.push(+(x + Math.cos(a) * r).toFixed(2), +(y + Math.sin(a) * r).toFixed(2)); } return gP(...o); };
// metal or wooden rods: an ink line under a coloured one
const gRod = (d, col, w) => [[d, 'none', (w || 1.8) + 2, GI], [d, 'none', w || 1.8, col]];
const GLYPH = {
  // ---- buildings ----
  monument: [[gR(5.5, 19, 13, 2.6), GK.stoneD], [gP(9.8, 19, 10.6, 6, 12, 3.4, 13.4, 6, 14.2, 19), GK.stone], [gL(11.3, 7, 11, 17.6), 'none', 1, '#fff'], [gR(10.6, 10.5, 2.8, 1.2), GK.gold, 0]],
  shrine: [[gR(6, 13, 12, 7.5), GK.stone], [gR(4.6, 11, 14.8, 2.4), GK.stoneD], [gR(9.6, 15.4, 4.8, 5.1), '#6d7682', 0], ['M12 3c2.8 2.8 3.6 4.8 1.7 7.4h-3.4C8.4 7.8 9.2 5.8 12 3z', GK.orange], ['M12 6.2c1.1 1.3 1.4 2.4.7 3.8h-1.4c-.7-1.4-.4-2.5.7-3.8z', GK.gold, 0]],
  granary: [['M6.5 10.5a5.5 5.5 0 0 1 11 0z', GK.wood], [gR(6.5, 10.5, 11, 10), GK.parch], [gL(6.5, 13.6, 17.5, 13.6) + gL(6.5, 17, 17.5, 17), 'none', 1, GK.brown], [gR(10.5, 15, 3, 5.5), GK.woodD], [gL(12, 5, 12, 3.4), 'none', 1.4]],
  library: [['M4 15.4h15.4a1 1 0 0 1 0 4.6H4z', GK.red], ['M5.6 11h13a1 1 0 0 1 0 4.4h-13z', GK.blue], ['M7 6.6h10.2a1 1 0 0 1 0 4.4H7z', GK.green], [gL(17.8, 16.6, 19.6, 16.6) + gL(17.8, 18.6, 19.6, 18.6) + gL(16.8, 12.2, 18.6, 12.2) + gL(16.2, 7.8, 17.6, 7.8), 'none', 0.9, '#fff6e0'], [gR(8.4, 15.4, 1.4, 4.6), GK.goldL, 0]],
  market: [...gRod(gL(6, 11, 6, 20.5), GK.woodD, 1.4), ...gRod(gL(18, 11, 18, 20.5), GK.woodD, 1.4), [gR(4, 15.8, 16, 4.8), GK.wood], [gC(8.4, 15, 1.7), GK.orange, 1.1], [gC(12, 14.8, 1.7), GK.green, 1.1], [gC(15.6, 15, 1.7), GK.red, 1.1],
    ['M3.4 5.5h17.2l-.8 5q-1.4 1.6-2.85 0q-1.4 1.6-2.85 0q-1.45 1.6-2.9 0q-1.45 1.6-2.9 0q-1.4 1.6-2.85 0z', GK.red], [gL(7.7, 6, 7.4, 10.4) + gL(13.4, 6, 13.4, 10.4), 'none', 2, '#fff']],
  temple: [[gR(7, 12, 10, 8.4), GK.parch], ['M3.4 12.8q8.6-2.4 17.2 0l-2-3H5.4z', GK.red], [gR(9, 6.4, 6, 3.4), GK.parch], ['M5.8 7.1q6.2-2 12.4 0l-1.7-2.6H7.5z', GK.red], [gR(10.6, 15, 2.8, 5.4), GK.woodD], [gL(3.6, 20.5, 20.4, 20.5), 'none', 1.6]],
  amphitheater: [['M2.5 19.5a9.5 9.5 0 0 1 19 0z', GK.sand], ['M5.6 19.5a6.4 6.4 0 0 1 12.8 0z', '#d4b278', 1], ['M8.6 19.5a3.4 3.4 0 0 1 6.8 0z', '#bf9a60', 1], [gR(9, 17.4, 6, 2.4), GK.wood, 1.1], [gL(2.5, 19.5, 21.5, 19.5), 'none', 1.6]],
  arena: [['M3 9.6q9-4.2 18 0v8.4q-9 4.2-18 0z', GK.sand], ['M3 9.6q9-4.2 18 0q-9 3.8-18 0z', '#f2deb0', 1.2],
    ['M5.4 12.6h1.6v2.6H5.4zM9.1 13.4h1.6V16H9.1zM13.3 13.4h1.6V16h-1.6zM17 12.6h1.6v2.6H17z', GK.woodD, 0], [gL(3, 12.2, 21, 12.2), 'none', 0.9, GK.brown]],
  harbor: [...gRod('M12 6.6V20.4M8 9.6h8M5 13.6q.8 6.8 7 6.8t7-6.8', GK.stone, 1.9), [gC(12, 4.8, 1.9), 'none', 3.2, GI], [gC(12, 4.8, 1.9), 'none', 1.5, GK.stone], [gP(3.4, 14.8, 5, 12, 6.6, 14.8), GK.stone, 1], [gP(17.4, 14.8, 19, 12, 20.6, 14.8), GK.stone, 1]],
  courthouse: [...gRod('M12 4.4V19M5 7h14M5.6 7.2L3.4 13M5.6 7.2L7.8 13M18.4 7.2L16.2 13M18.4 7.2L20.6 13', GK.gold2, 1.2), ['M2.4 13h6.6a3.3 2.2 0 0 1-6.6 0zM15 13h6.6a3.3 2.2 0 0 1-6.6 0z', GK.gold], [gP(8, 21, 16, 21, 14.6, 18.6, 9.4, 18.6), GK.gold], [gC(12, 4.2, 1.3), GK.gold, 1.1]],
  grand_temple: [[gR(5, 13, 14, 7), GK.parch], ['M6 13a6 6 0 0 1 12 0z', GK.gold], [gL(12, 7, 12, 3.8), 'none', 1.4], [gC(12, 3.4, 1.1), GK.gold, 1.1], [gL(8, 14.6, 8, 19.4) + gL(10.7, 14.6, 10.7, 19.4) + gL(13.3, 14.6, 13.3, 19.4) + gL(16, 14.6, 16, 19.4), 'none', 1.2, GK.brown], [gR(3.6, 19.6, 16.8, 1.9), GK.stoneD], ['M8.4 10.6a3.8 3.8 0 0 1 2.4-2.8', 'none', 1, GK.goldL]],
  aqueduct: [[gR(2.5, 5.4, 19, 2.6), GK.sea], ['M2.5 8h19v12.5H19v-5.6a2.875 2.875 0 0 0-5.75 0v5.6h-2.5v-5.6a2.875 2.875 0 0 0-5.75 0v5.6H2.5z', GK.stone], [gL(2.5, 11, 21.5, 11), 'none', 0.9, GK.stoneD], [gL(4, 6.6, 7, 6.6) + gL(12, 6.6, 15, 6.6), 'none', 0.9, '#dff1ff']],
  workshop: [[gR(3, 11, 18, 3), GK.wood], [gR(4.6, 14, 2.4, 7), GK.woodD], [gR(17, 14, 2.4, 7), GK.woodD], ...gRod(gL(7, 9.6, 14.5, 5), GK.wood, 1.4), [gP(13, 3, 16.6, 1.8, 17.8, 5.4, 14.2, 6.6), GK.slate, 1.2], [gC(17.6, 9, 1.6), GK.stone, 1.1]],
  university: [['M6.4 11v4.4q5.6 3 11.2 0V11L12 13z', '#3a4452'], [gP(2.4, 9, 12, 4.8, 21.6, 9, 12, 13.2), '#4a5568'], [gL(12, 9, 18.6, 10.2, 18.6, 15.4), 'none', 1.1, GK.gold], [gC(18.6, 16.2, 1.1), GK.gold, 1]],
  lighthouse: [[gR(6.4, 19.4, 11.2, 2), GK.stoneD], [gP(9, 19.6, 10, 7.4, 14, 7.4, 15, 19.6), GK.white], [gP(9.5, 14.4, 14.5, 14.4, 14.75, 17.2, 9.25, 17.2), GK.red, 0], [gP(9.78, 10, 14.22, 10, 14.42, 12.3, 9.58, 12.3), GK.red, 0],
    [gL(9, 19.6, 10, 7.4) + gL(14, 7.4, 15, 19.6), 'none', 1.4], [gR(9.6, 4.6, 4.8, 2.8), GK.gold], [gP(9, 4.8, 12, 2.4, 15, 4.8), GK.red, 1.2], [gL(15.6, 5.2, 21, 3.4) + gL(15.6, 6.6, 21, 8) + gL(8.4, 5.2, 3, 3.4) + gL(8.4, 6.6, 3, 8), 'none', 1.2, GK.gold]],
  bank: [['M4 9h16v10.6a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 19.6z', GK.slate], [gR(4, 9, 16, 3), '#7a8494'], [gC(12, 15.6, 2.8), GK.gold, 1.2], [gC(12, 15.6, 1), GK.gold2, 0], [gC(6, 18.6, .7) + gC(18, 18.6, .7), GK.stone, 0],
    [gE(9, 7.2, 2.8, 1.2), GK.gold, 1.1], [gE(13, 6, 2.8, 1.2), GK.gold, 1.1], [gE(16.4, 7.4, 2.4, 1.1), GK.gold, 1.1]],
  printing: [[gP(5, 3.5, 16.4, 3.5, 19, 6.1, 19, 20.5, 5, 20.5), GK.white], [gP(16.4, 3.5, 16.4, 6.1, 19, 6.1), GK.stone, 1], [gR(7, 6, 8, 2.4), '#3a4452', 0], [gL(7, 11, 17, 11) + gL(7, 13.6, 12.6, 13.6) + gL(7, 16.2, 12.6, 16.2), 'none', 1.1, GK.stoneD], [gR(14, 13, 3, 4), GK.sky, 1]],
  observatory: [[gR(5, 13, 14, 7.6), GK.stone], ['M5.4 13a6.6 6.6 0 0 1 13.2 0z', GK.white], [gP(11.1, 6.6, 12.9, 6.6, 12.6, 13, 11.4, 13), '#3a4452', 0], ...gRod(gL(12, 9.6, 17.6, 4), GK.gold2, 1.6), [gR(10.6, 16, 2.8, 4.6), GK.woodD, 1], [gL(3.8, 20.6, 20.2, 20.6), 'none', 1.6]],
  opera: [[gC(7.4, 17.6, 2.7), GK.purple], [gC(15.6, 15.6, 2.7), GK.purple], [gL(9.9, 17.4, 9.9, 6.4) + gL(18.1, 15.4, 18.1, 4.4), 'none', 1.6], [gP(9.9, 5.8, 18.1, 3.8, 18.1, 6.6, 9.9, 8.6), GK.purple, 1.2]],
  museum: [[gR(3.4, 5, 17.2, 14), GK.gold], [gR(6, 7.6, 12, 8.8), GK.sky, 1], ['M6 16.4l4-4.4 2.8 2.8 2-1.8 3.2 3.4z', GK.greenD, 0.9], [gC(15.4, 10, 1.3), GK.goldL, 0], [gL(3.4, 5, 6, 7.6) + gL(20.6, 5, 18, 7.6) + gL(3.4, 19, 6, 16.4) + gL(20.6, 19, 18, 16.4), 'none', 0.9, GK.gold2]],
  factory: [['M3 20.6V12.4l4 2.6v-2.6l4 2.6v-2.6l4 2.6V4.2h3.6v16.4z', GK.brick], [gR(5, 16.8, 2, 2), GK.gold, 0.9], [gR(9, 16.8, 2, 2), GK.gold, 0.9], [gR(12.4, 16.8, 2, 2), GK.gold, 0.9], [gL(15, 7, 18.6, 7), 'none', 1, GK.redD], [gC(18.8, 2.6, 1.4), GK.stone, 0.9], [gL(2.6, 20.6, 21.4, 20.6), 'none', 1.6]],
  laboratory: [[gR(10.4, 3, 3.2, 7.4), GK.white], [gC(12, 15.4, 6), GK.white], ['M6.1 16a5.9 5.9 0 0 0 11.8 0z', GK.blue, 0], [gC(12, 15.4, 6), 'none', 1.4], [gR(9.6, 2.4, 4.8, 1.6), GK.stone, 1], [gC(10, 13.4, .9) + gC(13.6, 12, .7), '#fff', 0]],
  hospital: [['M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', GK.white], ['M10 6.6h4v3.4h3.4v4H14v3.4h-4V14H6.6v-4H10z', GK.red, 1.2]],
  power: [[gP(13.8, 2.4, 5.4, 13.6, 11, 13.6, 9.4, 21.6, 18.6, 9.4, 12.8, 9.4, 15.2, 2.4), GK.gold, 1.5], [gL(12.6, 5, 9.4, 11), 'none', 1, GK.goldL]],
  research_lab: [[gC(12, 12, 9), 'none', 0], ...gRod(gE(12, 12, 9, 3.4, 0), GK.blue, 1.2), ...gRod(gE(12, 12, 9, 3.4, 60), GK.blue, 1.2), ...gRod(gE(12, 12, 9, 3.4, -60), GK.blue, 1.2), [gC(12, 12, 2.2), GK.red, 1.2]],
  broadcast: [...gRod('M8.6 21L12 4.4l3.4 16.6M9.7 15.8h4.6M10.6 11.4h2.8', GK.stoneD, 1.4), [gC(12, 4.2, 1.5), GK.red, 1.1], [gL(8, 3.2, 8, 3.2) + 'M8.6 2.2q-2.4 2.6 0 5.2M6 1.2q-3.8 4.2 0 8.4M15.4 2.2q2.4 2.6 0 5.2M18 1.2q3.8 4.2 0 8.4', 'none', 1.3, GK.blue]],
  stadium: [[gE(12, 12, 9.6, 7.2), GK.stone], [gE(12, 12, 6.4, 4.2), GK.green, 1.1], [gL(12, 7.8, 12, 16.2), 'none', 0.9, '#fff'], [gC(12, 12, 1.4), 'none', 0.9, '#fff'], [gC(4, 6, 1) + gC(20, 6, 1) + gC(4, 18, 1) + gC(20, 18, 1), GK.goldL, 0.8]],
  supermarket: [[gC(9, 9.4, 2.4), GK.red, 1.1], [gC(13.4, 8.6, 2.4), GK.green, 1.1], [gC(16, 10.4, 1.9), GK.orange, 1.1], ['M7.4 10.6Q12 2.6 16.6 10.6', 'none', 1.6], [gP(3.6, 10.6, 20.4, 10.6, 18.2, 20.4, 5.8, 20.4), GK.wood], [gL(5, 13.6, 19, 13.6) + gL(5.6, 17, 18.4, 17), 'none', 0.9, GK.woodD]],
  stock: [[gR(6.4, 14, 2.6, 6), GK.blue, 1.1], [gR(10.6, 11, 2.6, 9), GK.blue, 1.1], [gR(14.8, 8, 2.6, 12), GK.blue, 1.1], [gL(4, 3.6, 4, 20, 20.4, 20), 'none', 1.6], ...gRod(gL(5.4, 13, 10, 8.6, 13, 11, 19, 5), GK.teal, 1.6), [gP(20.4, 3.6, 20.4, 8, 16.2, 5), GK.teal, 1.1]],
  walls: [['M3 20.6V9h3v2.4h2.6V9h3v2.4h2.6V9h3v2.4h2.6V9H21v11.6z', '#cfae84'], [gL(3, 14.6, 21, 14.6) + gL(3, 17.6, 21, 17.6) + gL(7.6, 11.6, 7.6, 14.6) + gL(13, 14.6, 13, 17.6) + gL(9, 17.6, 9, 20.6) + gL(17, 11.6, 17, 14.6) + gL(16, 17.6, 16, 20.6), 'none', 0.9, GK.brown]],
  castle: [[gR(6.5, 11, 11, 10), GK.stone], ['M2.8 21V5.4h1.7v1.6h1.6V5.4h1.7v1.6h1.5V5.4H11V21z', GK.stone], ['M13 21V5.4h1.7v1.6h1.5V5.4h1.7v1.6h1.6V5.4h1.7V21z', GK.stone], ['M10 21v-4a2 2 0 0 1 4 0v4z', GK.woodD, 1.2],
    [gR(5.6, 10, 1.6, 2.4), '#3a4452', 0], [gR(16.8, 10, 1.6, 2.4), '#3a4452', 0], [gL(12, 11, 12, 3.4), 'none', 1.1], [gP(12.4, 3.4, 16.4, 4.8, 12.4, 6.2), GK.red, 1]],
  bastion: [['M12 2.8l8.4 3v6.4c0 4.8-3.6 8.4-8.4 9.8-4.8-1.4-8.4-5-8.4-9.8V5.8z', GK.stone], ...gRod(gL(7.6, 14.2, 15.8, 9.6), GK.slate, 2.4), [gC(9, 15.2, 2.1), GK.woodD, 1.2], [gC(16.6, 8.8, 1.3), '#3a4452', 0]],
  barracks: [[gP(2.8, 20.4, 12, 6.2, 21.2, 20.4), '#b7a37a'], [gP(10, 20.4, 12, 13.4, 14, 20.4), GK.woodD, 1.1], [gL(12, 6.2, 12, 2.6), 'none', 1.2], [gP(12.4, 2.6, 16, 3.7, 12.4, 4.8), GK.red, 1], [gL(7, 14, 8.6, 11.6) + gL(17, 14, 15.4, 11.6), 'none', 0.9, '#8a7a52']],
  armory: [...gRod(gL(4, 4, 18.4, 18.4) + gL(20, 4, 5.6, 18.4), GK.stone, 1.8), ['M12 7.4l5.2 2v4.2c0 3.2-2.3 5.4-5.2 6.4-2.9-1-5.2-3.2-5.2-6.4V9.4z', GK.red], [gC(12, 13, 1.5), GK.gold, 1]],
  palace: [['M3.6 18l-1-10.4 5 4.4L12 4.6l4.4 7.4 5-4.4-1 10.4z', GK.gold], [gR(3.6, 17.4, 16.8, 3), GK.gold2], [gC(12, 18.9, 1.1), GK.red, 0.9]],
  // ---- relics ----
  sunstone: [[gStar(12, 9.4, 10, 8, 5.6), GK.gold, 1.1], ['M7.6 21.4v-9.6a4.4 4.4 0 0 1 8.8 0v9.6z', '#c9a27a'], [gR(9.4, 11.6, 1.8, 1.4), GI, 0], [gR(12.8, 11.6, 1.8, 1.4), GI, 0], [gL(10.2, 16, 13.8, 16), 'none', 1.2], [gL(6.4, 21.4, 17.6, 21.4), 'none', 1.6]],
  star_chart: [[gR(4.6, 5, 14.8, 14), GK.parch], [gR(3, 4, 3, 16), '#d4bf8a', 1.2], [gR(18, 4, 3, 16), '#d4bf8a', 1.2], [gL(7.6, 15.6, 10.6, 11, 13.6, 13, 16.4, 7.6), 'none', 1, GK.blueD], [gStar(7.6, 15.6, 4, 1.8, .6) + gStar(10.6, 11, 4, 1.6, .5) + gStar(13.6, 13, 4, 1.6, .5) + gStar(16.4, 7.6, 4, 2, .7), GK.blueD, 0]],
  golden_scarab: [[gL(6, 9, 3.6, 7.4) + gL(18, 9, 20.4, 7.4) + gL(5.6, 13.4, 3, 13.4) + gL(18.4, 13.4, 21, 13.4) + gL(6.2, 17.4, 4, 19.6) + gL(17.8, 17.4, 20, 19.6), 'none', 1.4], [gE(12, 14, 6.4, 7.4, 90), GK.gold], [gC(12, 5.6, 2.6), GK.gold2], [gL(12, 7.4, 12, 21.2), 'none', 1.1], ['M8.6 11a4 4 0 0 1 2-2.4', 'none', 1, GK.goldL]],
  muse_lyre: [...gRod('M7.4 3.6Q4 10 8.6 15.4M16.6 3.6Q20 10 15.4 15.4M6.6 6.4h10.8', GK.gold, 1.8), [gL(10, 6.4, 10, 15.4) + gL(12, 6.4, 12, 15.4) + gL(14, 6.4, 14, 15.4), 'none', 0.8, '#fff'], [gR(8.2, 15.2, 7.6, 3.4), GK.gold], [gR(9.2, 18.6, 5.6, 2.2), GK.gold2, 1.2]],
  weeping_icon: [[gR(5.6, 2.8, 12.8, 18.4), GK.gold], [gR(7.6, 4.8, 8.8, 14.4), '#5070b8', 1], [gC(12, 9.4, 3.6), GK.gold, 0], [gC(12, 9.6, 2.4), GK.parch, 1], ['M8.8 19.2v-4.4q3.2-2 6.4 0v4.4z', '#8a3a5a', 1], ['M13.4 11.4q1 1.6 0 2.4q-1-.8 0-2.4z', GK.sky, 0.6]],
  horn_plenty: [['M3.6 19.8q-.4-2.4 2-3.4q8-2.6 11.2-10.2l3.6 2.6Q17.4 17.6 7 19.8q-2.4.6-3.4 0z', GK.wood], [gE(18.6, 7.4, 2.4, 1.4, 36), GK.woodD, 1.2], [gC(18.4, 4.6, 2.2), GK.red, 1.1], [gC(21, 8.4, 1.6), GK.gold, 1.1], [gC(15.4, 3.6, 1.7), GK.green, 1.1], [gL(6, 18, 14, 13), 'none', 0.9, GK.parch]],
  war_banner: [...gRod(gL(6, 3, 6, 21.4), GK.wood, 1.4), ['M6.6 4h12.4l-3 4.6 3 4.6H6.6z', GK.red], [gC(11.2, 8.6, 2), GK.gold, 1.1], [gC(6, 2.6, 1.2), GK.gold, 1]],
  drill_manual: [['M5.4 3.6h12a1 1 0 0 1 1 1v15.2a1 1 0 0 1-1 1h-12z', GK.blueD], [gR(5.4, 3.6, 2.6, 17.2), '#34558f', 1], [gL(10.6, 9, 15.4, 14) + gL(15.4, 9, 10.6, 14), 'none', 1.4, GK.gold], [gL(10, 17, 16, 17), 'none', 0.9, GK.gold]],
  ledger: [['M12 6.6Q8 4 3 5v13.4q5-1 9 1.6q4-2.6 9-1.6V5q-5-1-9 1.6z', GK.parch], [gL(12, 6.6, 12, 20), 'none', 1.1], [gL(5, 8.4, 10, 9.4) + gL(5, 11, 10, 12) + gL(14, 9.4, 19, 8.4), 'none', 0.9, GK.stoneD], [gC(16.6, 14.4, 2.4), GK.gold, 1.1]],
  laughing_mask: [['M3.6 5q8.4 3 16.8 0q1.2 9.2-3 13.2q-5.4 3.6-10.8 0Q2.4 14.2 3.6 5z', GK.gold], ['M7 10.2q1.6-1.8 3.2 0M13.8 10.2q1.6-1.8 3.2 0', 'none', 1.5], ['M8.4 13.6q3.6 4.2 7.2 0z', '#3a2414', 1.2], ['M5.6 7.6q2 .8 4 .8', 'none', 1, GK.goldL]],
  astrolabe: [[gC(12, 13.4, 7.6), GK.gold], [gC(12, 13.4, 5.2), GK.parch, 1.1], [gL(12, 8.2, 12, 18.6) + gL(6.8, 13.4, 17.2, 13.4), 'none', 0.9, GK.brown], ...gRod(gL(8.4, 17, 15.6, 9.8), GK.gold2, 1), [gC(12, 3.8, 1.6), 'none', 1.4], [gC(12, 13.4, .9), GI, 0]],
  old_crown: [['M3.8 18l-1-10 5 4.2L12 5l4.2 7.2 5-4.2-1 10z', '#d9b45a'], [gR(3.8, 17.4, 16.4, 3), GK.gold2], [gC(12, 18.9, 1.1), GK.red, 0.9], [gC(7.4, 18.9, .9) + gC(16.6, 18.9, .9), GK.blue, 0.8], [gL(9.6, 10.6, 10.8, 13.4, 9.8, 15.6), 'none', 0.9]],
  founders_cart: [[gC(9, 8.6, 2.4), GK.parch, 1.1], [gC(13.4, 8, 2.6), GK.parch, 1.1], [gP(3.6, 10.4, 19.4, 10.4, 18.4, 16, 4.6, 16), GK.wood], ...gRod(gL(19.4, 12, 22, 9.4), GK.wood, 1.2), [gC(7.6, 17.6, 2.8), GK.woodD, 1.3], [gC(16.4, 17.6, 2.8), GK.woodD, 1.3], [gC(7.6, 17.6, .8) + gC(16.4, 17.6, .8), GK.parch, 0]],
  golden_bough: [...gRod('M4.6 20.4Q10 14 19.6 3.6', GK.gold2, 1.2), [gE(8.6, 14.2, 3.2, 1.6, -20), GK.gold, 1.1], [gE(10.2, 18.4, 3, 1.5, 30), GK.gold, 1.1], [gE(12.4, 9.8, 3.2, 1.6, -35), GK.gold, 1.1], [gE(15.6, 12.4, 3, 1.5, 15), GK.gold, 1.1], [gE(16, 5.8, 2.8, 1.4, -50), GK.gold, 1.1]],
  prayer_wheel: [...gRod(gL(12, 17.6, 12, 22), GK.wood, 1.6), [gR(7, 7, 10, 10), GK.gold], [gR(6.4, 5.4, 11.2, 2), GK.gold2, 1.2], [gR(6.4, 16.6, 11.2, 2), GK.gold2, 1.2], [gL(9, 9.8, 15, 9.8) + gL(9, 12, 15, 12) + gL(9, 14.2, 15, 14.2), 'none', 1, GK.redD], [gC(12, 4.4, 1.2), GK.gold, 1], [gL(17.6, 8, 19.6, 10), 'none', 0.9], [gC(20, 10.6, 1.3), GK.gold2, 1]],
  starmetal_anvil: [['M2.6 8.4h13.2q4.2 0 5.6 2.6-3.2.4-5.4 1.4l-.8 2.8h1.6v3.6H7v-3.6h1.6L7.8 12.4Q4 11.4 2.6 8.4z', GK.slate], [gL(4.4, 9.8, 14, 9.8), 'none', 1, '#9aa4b2'], [gStar(18.4, 4.4, 4, 3.4, 1.1), GK.gold, 1], [gStar(13.4, 3.4, 4, 1.8, .6), GK.goldL, 0.8]],
  dowsing_rod: [...gRod('M12 21.2V12L5 3.4M12 12l7-8.6', GK.wood, 1.8), [gStar(12, 12, 4, 2.6, .9), GK.sky, 1], [gStar(5, 15, 4, 1.8, .6) + gStar(19, 16, 4, 1.8, .6), GK.blue, 0.8]],
  blood_crown: [['M3.8 17.6l-1-10 5 4.2L12 4.6l4.2 7.2 5-4.2-1 10z', '#c8403a'], [gR(3.8, 17, 16.4, 3), GK.redD], ['M8 20v1.6a1 1 0 0 0 2 0V20M14.6 20v2.6a1 1 0 0 0 2 0V20', GK.red, 1], [gC(12, 18.5, 1.1), '#3a0a0a', 0]],
  hungry_coin: [[gC(12, 12, 8.6), GK.gold, 1.6], [gC(12, 12, 6.2), 'none', 1, GK.gold2], ['M7 12.6q5 4.4 10 0q-5 1.8-10 0z', '#3a2414', 1.1], [gP(8.6, 13.1, 9.4, 14.6, 10.2, 13.4) + gP(13.8, 13.4, 14.6, 14.6, 15.4, 13.1), '#fff', 0], [gC(9.4, 9.2, 1) + gC(14.6, 9.2, 1), GI, 0]],
  mad_skull: [['M12 3.2a7.6 7.6 0 0 1 7.6 7.6q0 3.6-2.6 5.4v3.6H7v-3.6q-2.6-1.8-2.6-5.4A7.6 7.6 0 0 1 12 3.2z', '#ece6d6'], [gC(9.2, 10.6, 2), '#2a2f38', 0], [gC(14.8, 10.6, 2), '#2a2f38', 0], [gP(12, 13, 11, 15, 13, 15), '#2a2f38', 0], [gL(9.6, 17, 9.6, 19.8) + gL(12, 17, 12, 19.8) + gL(14.4, 17, 14.4, 19.8), 'none', 1], [gL(13, 3.4, 12.2, 6, 13.4, 7.4), 'none', 0.9], [gC(9.2, 10.6, .7) + gC(14.8, 10.6, .7), GK.purple, 0]],
  iron_oath: [...gRod(gE(7.6, 7.6, 5, 2.6, 45), GK.stone, 1.8), ...gRod(gE(16.4, 16.4, 5, 2.6, 45), GK.stone, 1.8), ...gRod(gE(12, 12, 4, 2.2, -45), '#9aa4b2', 1.8)],
  // ---- natural wonders ----
  skyfall_crater: [[gE(12, 15.6, 9.8, 4.8), GK.sand], [gE(12, 16, 6.2, 2.6), GK.brown, 1.1], [gC(12, 15.4, 1.8), GK.blue, 1.1], [gL(20.4, 3, 15, 10), 'none', 2.4, GK.orange], [gL(20.4, 3, 15.4, 9.4), 'none', 1, GK.goldL], [gC(14.6, 10.6, 1.4), GK.slate, 1]],
  emerald_falls: [[gE(12, 19.2, 9, 2.6), GK.sea], ['M2 5.4h7.4V20H2z', GK.greenD], ['M14.6 5.4H22V20h-7.4z', GK.greenD], [gR(9.4, 5.4, 5.2, 12.8), GK.sky, 1.1], [gL(10.8, 6.6, 10.8, 16.4) + gL(13, 6.6, 13, 16.4), 'none', 0.9, '#fff'], [gC(9.6, 18.2, 1.6) + gC(14.4, 18.2, 1.6) + gC(12, 18.8, 1.8), '#eef6ff', 0], [gL(2, 5.4, 9.4, 5.4) + gL(14.6, 5.4, 22, 5.4), 'none', 1.4, '#6fd08a']],
  elder_grove: [[gP(10.4, 21.2, 11, 13, 13, 13, 13.6, 21.2), GK.wood], [gC(7.2, 11.4, 4.2), GK.greenD], [gC(16.8, 11.4, 4.2), GK.greenD], [gC(12, 7.6, 6), '#4fb06a'], [gC(10, 5.6, 1) + gC(15.6, 9, .9) + gC(6.4, 12, .8), GK.goldL, 0], [gL(3.6, 21.2, 20.4, 21.2), 'none', 1.4]],
  glass_sea: [[gE(12, 15.4, 10, 5.4), GK.sand], [gP(5.6, 14, 10, 11.6, 13, 14.4, 8.6, 16.6), '#bfe6f5', 0.9], [gP(12.4, 17.4, 16.4, 14.8, 19.2, 16.8, 15, 19.4), '#bfe6f5', 0.9], [gP(13.2, 11.2, 16, 9.8, 17.6, 11.6, 14.6, 12.8), '#d8f2fb', 0.9], [gL(7.6, 14, 9.6, 13) + gL(14.6, 16.8, 16.4, 15.8), 'none', 0.9, '#fff']],
  frost_mirror: [[gP(2.6, 13.4, 8, 5, 11.6, 10.4, 15, 6.6, 21.4, 13.4), GK.white], [gP(8, 5, 9.6, 7.4, 8.6, 9.2, 11.6, 10.4) , GK.sky, 0], [gE(12, 16, 10, 4.8), '#cfe8f6'], [gP(6, 14.4, 8, 18.6, 10, 14.4) + gP(13.6, 14.4, 15, 17.2, 16.6, 14.4), '#a8d2f0', 0], [gL(5, 16.4, 9, 16.4) + gL(14, 18, 18.4, 18), 'none', 0.9, '#fff']],
  ember_caldera: [[gP(2.6, 20.6, 9, 8.2, 15, 8.2, 21.4, 20.6), '#7a4a3a'], [gE(12, 8.4, 3, 1.2), GK.orange, 1.1], [gL(10.8, 9.4, 9.2, 15.4) + gL(13.4, 9.4, 14.6, 14), 'none', 1.5, GK.orange], [gC(10, 4.4, 2), GK.stoneD, 1], [gC(13.6, 3.2, 1.7), GK.stone, 1], [gL(2.6, 20.6, 21.4, 20.6), 'none', 1.4]],
  singing_stones: [['M3.6 20.4l1-9.4 3-1 1 10.4z', GK.stone], ['M9.4 20.4l.4-12.4 2.6-1.6 2.6 1.6.4 12.4z', '#b9bfc8'], ['M15.8 20.4l.6-8.4 2.6-.8 1.2 9.2z', GK.stone], [gC(19.4, 5.6, 1.3), GK.purple, 1], [gL(20.6, 5.6, 20.6, 1.8, 22.4, 2.6), 'none', 1.2], [gL(2.4, 20.4, 21.6, 20.4), 'none', 1.4], [gL(12, 9, 12, 13), 'none', 0.9, GK.blue]],
  sunken_pillars: [[gE(12, 17, 10, 4.2), GK.sea], [gP(5.6, 17, 5.6, 9, 7, 8, 8.4, 9.4, 8.4, 17), GK.cream], [gP(10.6, 17, 10.6, 5.6, 13.4, 5.6, 13.4, 17), GK.cream], [gP(15.6, 17, 15.6, 11, 17, 10, 18.4, 11.6, 18.4, 17), GK.cream], [gR(9.8, 4.4, 4.4, 1.6), GK.cream, 1.1], ['M2.6 16.6q2.35-1.4 4.7 0t4.7 0t4.7 0t4.7 0', 'none', 1.1, '#fff']],
  pearl_lagoon: [['M3 13.6q9 8.6 18 0z', '#c9b8d6'], ['M3 12.8q9-11 18 0z', '#ddd0e6'], [gL(7.4, 10.6, 9, 6.6) + gL(12, 9.6, 12, 4.4) + gL(16.6, 10.6, 15, 6.6), 'none', 0.9, '#a898b8'], [gC(12, 13.4, 2.7), '#fbfbff', 1.2], ['M11 12.6a1.4 1.4 0 0 1 1.2-.9', 'none', .8, '#c0c8ff']],
  thunder_peak: [[gP(2.4, 20.4, 9.6, 5.4, 13.4, 11, 15.4, 8.6, 21.6, 20.4), GK.stone], [gP(8, 8.6, 9.6, 5.4, 11.4, 8.8, 9.6, 8), GK.white, 0.9], ['M12.6 6.4a2.6 2.6 0 0 1 4.8-1.6a2.1 2.1 0 0 1 3.4 2.6h-8.2z', GK.slate], [gP(17, 7.4, 15.4, 10.6, 17, 10.6, 15.6, 14, 19.2, 9.4, 17.6, 9.4, 18.8, 7.4), GK.gold, 1], [gL(4, 20.4, 20, 20.4), 'none', 1.4]],
  // ---- religion marks ----
  flame: [['M12 2.4c4.2 4 6.6 7.6 5.6 11.6a5.7 5.7 0 0 1-11.2 0c-.5-2.6.8-4.6 2.6-6 .2 1.6.8 2.6 2 3 0-3 .3-5.6 1-8.6z', GK.orange], ['M12 11c1.8 1.8 2.7 3.4 2.1 5a2.15 2.15 0 0 1-4.2 0c-.3-1.6.6-3.2 2.1-5z', GK.gold, 0]],
  wave: [['M2.4 14.6q3-6.4 8.2-5.4-3 2.2-.8 5.2 3.2 3 7.2-1.2 2.2-2 5.2-.8v8.2H2.4z', GK.sea], ['M5.6 11.4q2-2.2 4.6-2.2M12.6 15.4q2.2.6 4.2-1.2', 'none', 1.1, '#fff']],
  leaf: [[gE(12, 12, 9, 4.6, -40), GK.green], [gL(5.4, 18.6, 18.6, 5.4), 'none', 1.1, GK.greenD], [gL(9, 15, 9.6, 11.4) + gL(12, 12, 12.6, 8.6) + gL(9.8, 14.2, 13.2, 14.6) + gL(12.8, 11.2, 16, 11.4), 'none', 0.8, GK.greenD]],
  sun: [[gStar(12, 12, 12, 10, 6.6), GK.gold, 1.2], [gC(12, 12, 4.8), '#ffe08a', 1.3], ['M9.6 10.2a3 3 0 0 1 2-1.6', 'none', 1, '#fff']],
  star: [[gStar(12, 12.4, 5, 9.6, 4.2), GK.gold, 1.4], ['M10.6 8.6l1.4-3.4', 'none', 1, GK.goldL]],
  spark: [[gStar(11, 12, 4, 9, 2.8), GK.goldL, 1.3], [gStar(18.4, 5.4, 4, 3.4, 1.1), GK.gold, 1]],
  candle: [[gR(9, 9.4, 6, 10.6), GK.cream], ['M12 2.8c1.8 2 2.3 3.5 1.4 5.4h-2.8c-.9-1.9-.4-3.4 1.4-5.4z', GK.orange, 1.1], [gL(12, 8.2, 12, 9.4), 'none', 1], ['M5.6 20h12.8v1.8H5.6z', GK.gold2, 1.2], ['M13.6 9.4v3.2a.8.8 0 0 0 1.4 0V9.4', '#fff', 0]],
  moon: [['M14.6 3.2a8.8 8.8 0 1 0 6.2 14.6 7.2 7.2 0 1 1-6.2-14.6z', '#f6e7a8'], [gC(9.4, 13.6, 1) + gC(11.4, 17.4, .8), '#d8c47a', 0]],
  rune: [['M7 21l.8-13.2L12 3.6l4.2 4.2L17 21z', GK.stone], [gL(12, 8.6, 12, 17.4) + gL(12, 11, 14.6, 9.2) + gL(12, 13.8, 9.4, 12), 'none', 1.5, GK.blueD], [gL(5, 21, 19, 21), 'none', 1.4]],
  // ---- policy trees ----
  crown: [['M3.6 17.8l-1-10.6 5 4.6L12 4.4l4.4 7.4 5-4.6-1 10.6z', GK.gold], [gR(3.6, 17.2, 16.8, 3.2), GK.gold2], [gC(12, 18.8, 1.2), GK.red, 0.9], [gC(7.4, 18.8, 1) + gC(16.6, 18.8, 1), GK.blue, 0.8], [gC(2.6, 7.2, 1.1) + gC(12, 4.4, 1.2) + gC(21.4, 7.2, 1.1), GK.goldL, 1]],
  compass: [[gC(12, 12, 9.2), GK.gold], [gC(12, 12, 7), '#fff8e6', 1.1], [gP(12, 4.8, 14, 12, 10, 12), GK.red, 1], [gP(12, 19.2, 14, 12, 10, 12), GK.stoneD, 1], [gC(12, 12, 1), GI, 0]],
  purse: [['M7.6 9q-4.4 5-2.8 9.6Q5.8 21 12 21t7.2-2.4Q20.8 14 16.4 9z', '#c9a27a'], ['M8 9l-1.6-4 3.2 1.6L12 4l2.4 2.6 3.2-1.6L16 9z', '#b88d5c'], [gL(7.6, 9, 16.4, 9), 'none', 2, GK.red], [gC(12, 15.4, 2.6), GK.gold, 1.1]],
  quill: [['M20.4 2.6Q11 4.4 8.6 14l1.8 1.8Q20 13.4 20.4 2.6z', GK.white], [gL(19, 4.4, 9.4, 14.6), 'none', 0.9, GK.stoneD], [gL(10.4, 13.8, 5.6, 18.6), 'none', 1.4], [gR(2.8, 17.8, 6, 3.8), '#3a4452']],
  // ---- markers and misc ----
  tools: [...gRod(gL(4.6, 19.4, 15, 9), GK.wood, 1.6), [gP(13, 6.6, 16.6, 3, 21, 7.4, 17.4, 11), GK.slate, 1.3], ...gRod(gL(19.4, 19.4, 9.4, 9.4), GK.stone, 1.8), ['M5 5.4a3.4 3.4 0 0 0 4.8 4.8L8.2 8.6l.4-1.6 1.6-.4 1.6 1.6A3.4 3.4 0 0 0 7.2 3.4z', GK.stone, 1.2]],
  rail: [[gL(6.6, 18.6, 17.4, 18.6) + gL(7.4, 14, 16.6, 14) + gL(8.2, 9.6, 15.8, 9.6) + gL(8.8, 5.6, 15.2, 5.6), 'none', 1.8, GK.wood], ...gRod(gL(8, 21, 10.6, 3) + gL(16, 21, 13.4, 3), GK.stone, 1.3)],
  camel: [['M3.4 13.4q.8-3.8 4-3.2Q9 6 11.6 9.8q1.2-2.4 3.2-1.2 1.8-4 4-2.2l1.6 1.2-1 1.6-1-.6q-1 3.4-3.2 5.2v5.6h-1.8V14.6H9.6v4.8H7.8v-4.6q-3.2-.2-4.4-1.4z', GK.sand], [gC(18.8, 6.4, .6), GI, 0]],
  bulb: [['M8 13.6a6 6 0 1 1 8 0v1.6H8z', '#ffe08a'], [gR(9, 15.2, 6, 4), GK.stone, 1.2], [gL(9, 17.2, 15, 17.2), 'none', 0.8], [gL(10.2, 10.4, 11.2, 12, 12.2, 10.4, 13.2, 12, 14.2, 10.4), 'none', 0.9, GK.orange], [gL(10.4, 20.6, 13.6, 20.6), 'none', 1.6], ['M9 7.6a3.4 3.4 0 0 1 2-1.8', 'none', 1, '#fff']],
  boat: [[gP(3, 15, 21, 15, 18, 19.6, 6, 19.6), GK.wood], [gL(12, 15, 12, 3.6), 'none', 1.4], [gP(12.6, 4.2, 19, 14, 12.6, 14), GK.white, 1.2], [gP(11.4, 6.2, 11.4, 14, 6, 14), GK.white, 1.2]],
  logs: [[gC(12, 9.6, 3.6), GK.wood], [gC(8, 16, 3.6), GK.wood], [gC(16, 16, 3.6), GK.wood], [gC(12, 9.6, 2) + gC(8, 16, 2) + gC(16, 16, 2), GK.sand, 0], [gC(12, 9.6, .6) + gC(8, 16, .6) + gC(16, 16, .6), GK.brown, 0]],
  alert: [[gC(12, 12, 8.6), GK.red, 1.5], [gR(10.8, 6.4, 2.4, 7.4), '#fff', 0], [gC(12, 16.8, 1.4), '#fff', 0]],
  ruins: [[gR(2.6, 19.4, 18.8, 2), GK.stoneD], [gP(4.4, 19.4, 4.4, 8.6, 7.4, 8.6, 7.4, 19.4), GK.cream], [gP(10.4, 19.4, 10.4, 12.6, 11.6, 11.4, 12.6, 12.8, 13.4, 11.8, 13.4, 19.4), GK.cream], [gP(16.6, 19.4, 16.6, 6.8, 19.6, 6.8, 19.6, 19.4), GK.cream],
    [gR(3.4, 6.6, 6, 2), GK.cream, 1.2], [gR(15.6, 4.8, 5, 2), GK.cream, 1.2], [gC(14.8, 18.6, 1.2), GK.stoneD, 1]],
  tent: [[gP(2.8, 20.4, 12, 5.4, 21.2, 20.4), '#d99a52'], [gP(9.8, 20.4, 12, 12.8, 14.2, 20.4), '#6b4022', 1.1], [gL(12, 5.4, 12, 3), 'none', 1.2], [gL(5.6, 16, 8.4, 11.6), 'none', 0.9, '#f0c48a']],
  city: [[gR(3, 11, 5, 9.6), '#7a8ca8'], [gR(8, 5, 5.4, 15.6), '#9aaecb'], [gR(13.4, 8.6, 4.6, 12), '#7a8ca8'], [gR(18, 13.4, 3.4, 7.2), '#9aaecb'], [gL(10, 7.6, 10, 18.6) + gL(11.6, 7.6, 11.6, 18.6) + gL(15, 11, 15, 18.6) + gL(16.6, 11, 16.6, 18.6), 'none', 0.9, '#ffe9a8'], [gL(2.4, 20.6, 21.6, 20.6), 'none', 1.5]],
  statue: [[gR(7.6, 16.2, 8.8, 5), GK.stone], ['M10.4 16.2V9.6a1.6 1.6 0 0 1 3.2 0v6.6z', '#7fc9b0'], [gC(12, 6.6, 1.9), '#7fc9b0', 1.2], ...gRod(gL(13.4, 9.4, 16, 4.2), '#7fc9b0', 1.2), [gC(16.3, 3.2, 1.2), GK.gold, 1], [gL(8, 18.6, 16, 18.6), 'none', 0.8, GK.stoneD]],
  flag: [...gRod(gL(6, 3, 6, 21.4), GK.woodD, 1.4), ['M6.6 4h12.6q-2.2 3 0 6.2H6.6z', '#2a2f38'], [gC(12, 6.8, 1.6), '#ece6d6', 0.8], [gL(10.6, 9, 13.4, 9), 'none', 0.8, '#ece6d6']],
  basket: [[gC(9.4, 9.8, 2.6), GK.parch, 1.1], [gC(14.4, 9.4, 2.6), GK.parch, 1.1], ['M7 11Q12 1.6 17 11', 'none', 1.6], [gP(3.6, 11, 20.4, 11, 18.4, 20.4, 5.6, 20.4), GK.wood], [gL(5, 14.2, 19, 14.2) + gL(5.6, 17.4, 18.4, 17.4) + gL(9, 11, 9.6, 20.4) + gL(15, 11, 14.4, 20.4), 'none', 0.8, GK.woodD]],
  horn: [...gRod('M17 10H9a4.6 4.6 0 0 0 0 9.2h3.6', GK.gold, 1.8), [gP(16.4, 7.4, 21.6, 4.2, 21.6, 15.6, 16.4, 12.6), GK.gold, 1.3], [gC(12.6, 19.2, 1.2), GK.gold2, 1]],
  pick: [...gRod(gL(12, 5.4, 12, 21.4), GK.wood, 1.8), ...gRod('M3.4 8.6Q12 1.2 20.6 8.6', GK.stone, 2.2)],
  sword: [[gP(10.8, 15, 10.8, 5, 12, 2.6, 13.2, 5, 13.2, 15), GK.stone], [gL(12, 4.6, 12, 14), 'none', 0.8, '#fff'], [gR(7.4, 15, 9.2, 2.2), GK.gold2], [gR(11, 17.2, 2, 3.4), GK.wood, 1.1], [gC(12, 21.2, 1.3), GK.gold, 1]],
  amphora: [['M9 3h6v2.2q-1 .8-1 1.8 5 3 4 8.2-1 5-6 6.4-5-1.4-6-6.4-1-5.2 4-8.2 0-1-1-1.8z', GK.brick], ['M9.4 6.6Q6 6.4 6 9.8M14.6 6.6Q18 6.4 18 9.8', 'none', 1.4], [gL(6.6, 12.2, 17.4, 12.2) + gL(6.4, 15, 17.6, 15), 'none', 1, '#3a2414'], [gP(9.6, 13, 11, 14.2, 12.4, 13, 13.8, 14.2, 15.2, 13), 'none', 0.8, '#3a2414']],
  backpack: [['M9.4 6V4.4h5.2V6', 'none', 1.4], [gR(5.8, 6, 12.4, 15), '#7a8a4a'], ['M5.8 10.6q6.2 3 12.4 0V9a3 3 0 0 0-3-3H8.8a3 3 0 0 0-3 3z', '#5f6e3a'], [gR(8.6, 14, 6.8, 4.6), '#5f6e3a', 1.1], [gC(12, 12, .8), GK.gold, 0]],
  darkmoon: [[gC(12, 12, 8.6), '#3a4452', 1.5], ['M6.2 6.4a8 8 0 0 0 0 11.2', 'none', 1.2, '#9aa4b2'], [gC(14, 9.4, 1.6) + gC(10.6, 15, 1.2) + gC(15.6, 14.8, .9), '#2a313c', 0]],
  testtube: [['M9.4 3h5.2v14.2a2.6 2.6 0 0 1-5.2 0z', GK.white], ['M9.4 11.2h5.2v6a2.6 2.6 0 0 1-5.2 0z', GK.teal, 0], ['M9.4 3h5.2v14.2a2.6 2.6 0 0 1-5.2 0z', 'none', 1.4], [gR(8.4, 2.2, 7.2, 1.8), GK.stone, 1.1], [gC(11.2, 14, .7) + gC(13, 16.4, .6), '#fff', 0]],
  palette: [['M12 3c5.6 0 9.6 3.6 9.6 8 0 3-2.4 3.6-4 3.2-1.6-.4-2.6.8-2 2.4.7 1.8-.6 3.9-3.6 3.9-5.4 0-9.6-3.9-9.6-8.9C2.4 6.8 6.8 3 12 3z', '#e0b878'], [gC(7.4, 10, 1.6), GK.red, 1], [gC(11, 6.6, 1.6), GK.gold, 1], [gC(15.6, 7.2, 1.6), GK.blue, 1], [gC(7.8, 14.6, 1.6), GK.green, 1], [gC(12.8, 15.4, 1.5), '#1b2230', 1]],
  mountain: [[gP(2.4, 19.6, 9, 6, 12.4, 11, 15, 8, 21.6, 19.6), GK.stone], [gP(7.2, 9.4, 9, 6, 10.8, 9.2, 9, 8.6), GK.white, 0.9], [gP(13.4, 10.2, 15, 8, 16.8, 10.6, 15, 10), GK.white, 0.9], [gL(2.4, 19.6, 21.6, 19.6), 'none', 1.4]],
  trash: [['M6 7.4h12l-1 13a1.4 1.4 0 0 1-1.4 1.2H8.4A1.4 1.4 0 0 1 7 20.4z', '#e8a49b'], [gR(4, 5, 16, 2.6), '#e8a49b'], ['M9.6 5V3.6h4.8V5', 'none', 1.4], [gL(10, 10.4, 10.4, 18.6) + gL(14, 10.4, 13.6, 18.6), 'none', 1.1, '#8a3a32']],
  pin: [...gRod(gL(12, 13.4, 12, 21.6), GK.stoneD, 1.2), [gC(12, 8.4, 5.4), GK.red], ['M9.6 6.6a2.6 2.6 0 0 1 2.4-1.6', 'none', 1.2, '#ffc4bc']],
  shield: [['M12 2.8l8 2.8v6.2c0 4.8-3.4 8-8 9.6-4.6-1.6-8-4.8-8-9.6V5.6z', GK.blueD], ['M12 2.8v18.6c-4.6-1.6-8-4.8-8-9.6V5.6z', GK.blue, 0], ['M12 2.8l8 2.8v6.2c0 4.8-3.4 8-8 9.6-4.6-1.6-8-4.8-8-9.6V5.6z', 'none', 1.5], [gC(12, 11, 2.2), GK.gold, 1.1]],
  skip: [[gP(3.6, 5.6, 10.8, 12, 3.6, 18.4), GK.goldL, 1.4], [gP(10.8, 5.6, 18, 12, 10.8, 18.4), GK.goldL, 1.4], [gR(18, 5.6, 2.6, 12.8), GK.goldL, 1.2]],
  bell: [['M12 3.4a6 6 0 0 1 6 6v4.4l2 3.4H4l2-3.4V9.4a6 6 0 0 1 6-6z', GK.gold], [gC(12, 19.2, 2), GK.gold2, 1.2], ['M8.6 9.6a3.6 3.6 0 0 1 2.2-3.2', 'none', 1.2, GK.goldL]],
  totem: [[gR(8.6, 3, 6.8, 18.4), GK.wood], [gP(3, 7.6, 8.6, 6.4, 8.6, 10.2), GK.red, 1.1], [gP(21, 7.6, 15.4, 6.4, 15.4, 10.2), GK.red, 1.1], [gL(8.6, 11.6, 15.4, 11.6) + gL(8.6, 16.4, 15.4, 16.4), 'none', 1.1], [gC(10.6, 8, .9) + gC(13.4, 8, .9) + gC(10.6, 13.6, .9) + gC(13.4, 13.6, .9), GI, 0], [gR(10.4, 18.4, 3.2, 1.2), GK.gold, 0]],
};
// Emoji that become these icons in text, and what each stands for.
const GLYPH_EMOJI = {
  '🗿': 'monument', '🛐': 'shrine', '🫙': 'granary', '📚': 'library', '🏪': 'market', '⛩': 'temple', '🎟': 'amphitheater', '🏟': 'arena', '⚓': 'harbor', '⚖': 'courthouse',
  '🕍': 'grand_temple', '🚰': 'aqueduct', '🪚': 'workshop', '🎓': 'university', '🗼': 'lighthouse', '🏦': 'bank', '📰': 'printing', '🔭': 'observatory', '🎼': 'opera', '🖼': 'museum',
  '🏭': 'factory', '⚗': 'laboratory', '🏥': 'hospital', '🔌': 'power', '🧬': 'research_lab', '📡': 'broadcast', '⚽': 'stadium', '🛒': 'supermarket', '📈': 'stock', '🧱': 'walls',
  '🏰': 'castle', '🔰': 'bastion', '🥾': 'barracks', '🪓': 'armory', '🏛': 'ruins',
  '🌞': 'sunstone', '🌠': 'star_chart', '🪲': 'golden_scarab', '🎻': 'muse_lyre', '🪬': 'weeping_icon', '🌽': 'horn_plenty', '🚩': 'war_banner', '📘': 'drill_manual', '📒': 'ledger', '🤡': 'laughing_mask',
  '🪐': 'astrolabe', '🫅': 'old_crown', '🛞': 'founders_cart', '🌿': 'golden_bough', '☸': 'prayer_wheel', '🔨': 'starmetal_anvil', '🪄': 'dowsing_rod', '🩸': 'blood_crown', '🪙': 'hungry_coin', '💀': 'mad_skull', '⛓': 'iron_oath',
  '☄': 'skyfall_crater', '💧': 'emerald_falls', '🌳': 'elder_grove', '🔮': 'glass_sea', '❄': 'frost_mirror', '🌋': 'ember_caldera', '🎶': 'singing_stones', '🫧': 'sunken_pillars', '🦪': 'pearl_lagoon', '⛰': 'thunder_peak',
  '🔥': 'flame', '🌊': 'wave', '🍃': 'leaf', '☀': 'sun', '🕯': 'candle', '🌙': 'moon', '💠': 'rune',
  '👑': 'crown', '🧭': 'compass', '👛': 'purse', '🪶': 'quill',
  '🛠': 'tools', '🛤': 'rail', '🐪': 'camel', '💡': 'bulb', '⭐': 'star', '⛵': 'boat', '🪵': 'logs', '❗': 'alert', '🏕': 'tent', '🏙': 'city', '🗽': 'statue', '🏴': 'flag',
  '🧺': 'basket', '🗑': 'trash', '📌': 'pin', '📯': 'horn', '⛏': 'pick', '🗡': 'sword', '🏺': 'amphora', '🎒': 'backpack', '🌑': 'darkmoon', '🧪': 'testtube', '🎨': 'palette', '🛡': 'shield', '⏭': 'skip', '🔔': 'bell',
};
// Beliefs have no glyph of their own: each shows the icon of what it does.
const BELIEF_ICON = { sun_altar: 'g_sun', forest_spirits: 'g_leaf', mountain_kin: 'g_mountain', river_blessing: 'g_emerald_falls', sea_spirits: 'g_wave', herd_totem: 'g_totem', fertility_rites: 'food',
  ancestor_shrines: 'g_monument', warrior_cult: 'swords', desert_stars: 'g_star', tithe: 'gold', scholar_monks: 'science', pilgrim_routes: 'g_compass', ceremonial_rites: 'happy', church_council: 'culture',
  holy_see: 'g_grand_temple', peace_gardens: 'diplomacy', feed_the_world: 'food', choral_music: 'g_opera', guild_halls: 'g_workshop', bazaar_of_faith: 'g_market', scriptoria: 'g_library',
  wayside_inns: 'g_camel', ascetic_vows: 'g_candle', missionary_zeal: 'faith', holy_order: 'g_bastion', sacred_texts: 'g_library', itinerant_preachers: 'g_compass', defender_of_faith: 'g_walls', pilgrim_fleets: 'g_boat' };
function glyphSvg(name) {
  return GLYPH[name].map(([d, f, w, s]) => { w = w === undefined ? 1.4 : w;
    return `<path d="${d}" fill="${f || 'none'}"${w ? ` stroke="${s || GI}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"` : ''}/>`; }).join('');
}
for (const k in GLYPH) ICO['g_' + k] = glyphSvg(k);
registerEmojiIcons(Object.fromEntries(Object.entries(GLYPH_EMOJI).map(([e, k]) => [e, 'g_' + k]).concat([['🎖', 'medal'], ['😠', 'angry'], ['🕊', 'diplomacy'], ['▦', 'hub']])));
// Paint an icon centred at 0,0, `size` pixels across.
const GLYPH_P2D = {};
function paintGlyph(ctx, name, size) {
  const L = GLYPH_P2D[name] || (GLYPH_P2D[name] = GLYPH[name].map(([d, f, w, s]) => [new Path2D(d), f, w === undefined ? 1.4 : w, s || GI]));
  ctx.save(); ctx.scale(size / 24, size / 24); ctx.translate(-12, -12); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [p, f, w, s] of L) { if (f && f !== 'none') { ctx.fillStyle = f; ctx.fill(p); } if (w) { ctx.lineWidth = w; ctx.strokeStyle = s; ctx.stroke(p); } }
  ctx.restore();
}
// The drawn icon for an emoji, if there is one (used by the map renderer).
function glyphName(ch) { return GLYPH_EMOJI[ch] || GLYPH_EMOJI[ch.replace(/️/g, '')] || null; }
// An icon as a DOM element by icon name ('g_library', 'gold', ...).
function glyphEl(name, label) { return ICO[name] ? ico(name, label) : document.createTextNode(label || ''); }

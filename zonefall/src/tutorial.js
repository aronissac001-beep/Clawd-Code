// ZONEFALL 3 — first-run objectives (a short guided path through the core loop)
import { G } from './state.js';
import { Sfx } from './audio.js';
import { Save } from './save.js';
import { Build } from './build.js';
import { ITEMS } from './data.js';

const STEPS = [
  { text: 'Look at a tree and <b>hold the hand button</b> (or FIRE / click) to chop <b>wood</b>. Get 150 wood.', check: p => p.inv.count('wood') >= 150, prog: p => [p.inv.count('wood'), 150] },
  { text: 'Hit rocks and ore nodes for <b>stone</b>. Get 100 stone.', check: p => p.inv.count('stone') >= 100, prog: p => [p.inv.count('stone'), 100] },
  { text: 'Open <b>Craft</b> and make a <b>Stone Hatchet</b> or <b>Pickaxe</b> — they gather much faster. Tap it on your belt to hold it.', check: p => ['hatchet', 'pickaxe', 'salv_axe', 'salv_pick'].some(id => p.inv.count(id) > 0) },
  { text: 'Tap the <b>hammer</b> to build. Look at the ground and press <b>PLACE</b> (or FIRE) to lay <b>2 foundations</b> side by side (10 wood each).', check: () => countPieces('foundation') >= 2, prog: () => [countPieces('foundation'), 2] },
  { text: 'Surround them: build <b>walls</b> on the edges and one <b>doorway</b>.', check: () => countPieces('wall') + countPieces('window') >= 4 && countPieces('doorway') >= 1, prog: () => [Math.min(4, countPieces('wall') + countPieces('window')) + Math.min(1, countPieces('doorway')), 5] },
  { text: 'Doors tab → look at the doorway and place a <b>Wooden Door</b>. Walk into it: it swings open and closes behind you.', check: () => G.doors.some(d => d.owner === 'player'), need: { wood: 150 } },
  { text: 'Items tab → place a <b>Tool Cupboard</b> inside. It claims the land and stops your base decaying.', check: () => !!Build.tc, need: { wood: 150 } },
  { text: 'Pick wild <b>hemp</b> for cloth, then place a <b>Sleeping Bag</b> inside (Items tab) to respawn at home. A <b>Floor / Roof</b> keeps the rain off.', check: () => Build.deploys.some(d => (d.type === 'sleeping_bag' || d.type === 'bed') && d.owner === 'player'), need: { cloth: 30 } },
  { text: 'Follow a <b>road</b> and <b>smash barrels</b> for scrap and components (3 barrels).', check: () => (G.run.stats.barrels || 0) >= 3, prog: () => [G.run.stats.barrels || 0, 3] },
  { text: 'Upgrade your walls to <b>wood or stone</b> (build → <b>Hammer</b> → aim at a wall, press FIRE → <b>Upgrade all</b>): twig breaks in a few hits.', check: () => [...Build.edges.values()].some(p => p.owner === 'player' && p.tier !== 'twig') },
  { text: 'Make it to <b>day 2</b>. Nights are dark but short. Keep upgrading: from day 5 a survivor with enough explosives may come to raid you.', check: () => G.day >= 2 },
];
function countPieces(type) { let n = 0; if (type === 'foundation') { for (const c of Build.cells.values()) if (c.found && c.found.owner === 'player') n++; return n; } for (const p of Build.edges.values()) if (p.owner === 'player' && p.type === type) n++; return n; }

export const Tut = {
  step: 0, done: false,
  start(step) { this.step = step || 0; this.done = this.step < 0; },
  text() {
    if (this.done || this.step < 0 || !STEPS[this.step]) return ''; const S = STEPS[this.step], p = G.player;
    // how far along a counted goal you are, or what you're still short of for the next thing to place
    let extra = '';
    if (S.prog && p) { const [a, b] = S.prog(p); extra = ' <span class="pg">' + Math.min(a, b) + '/' + b + '</span>'; }
    else if (S.need && p) { const short = Object.entries(S.need).map(([id, n]) => [id, n - p.inv.count(id)]).filter(([, k]) => k > 0); if (short.length) extra = ' <span class="pg">need ' + short.map(([id, k]) => k + ' more ' + (ITEMS[id] ? ITEMS[id].name.toLowerCase() : id)).join(', ') + '</span>'; }
    return '<span class="n">' + (this.step + 1) + '/' + STEPS.length + '</span><span class="tx">' + S.text + extra + '</span><span class="sk" id="tut-skip">skip</span>';
  },
  tick() {
    if (this.done || !G.player) return; const s = STEPS[this.step]; if (!s) return this.finish();
    if (s.check && s.check(G.player)) this.next();
  },
  event(ev, a) {
    if (ev === 'give' && a === 'scrap') { }
    if (ev === 'barrel') G.run.stats.barrels = (G.run.stats.barrels || 0) + 1;
    if (this.done) return; const s = STEPS[this.step]; if (!s || !s.ev) return;
    if (s.ev === ev && (!s.match || s.match(a))) this.next();
  },
  next() { this.step++; G.run.tut = this.step; Sfx.win(); if (this.step >= STEPS.length) this.finish(); else G.ui.toast('Objective complete', 'good'); },
  finish() { this.done = true; G.run.tut = -1; G.meta.tutDone = true; Save.writeMeta(G.meta); G.ui.toast('You know the basics. Recycle junk for scrap and unlock blueprints in the Tech tree at a workbench.', 'good'); },
};

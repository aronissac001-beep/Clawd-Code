// System intros (owner I, written by X in the Stage 2 play-test; doc 10.9 "each system introduced the
// first time it matters"). After the coach's opening, each Stage 2 system gets one short card the first
// time it matters in this hold: depth (a migrated Stage 2 hold, E13), research, rooms, animals, the first trader, the Grey Taint, the
// Ember-touched, illness, breaks, fire, a nemesis, the first tier-up and the turn of the seasons.
// A card says what is going on and what to do (two or three lines), with a button that goes there and
// "Got it". Rules: one card at a time, never over a sheet, a panel, a tool, the ledger or a letter; at
// least 20 s between two cards; urgent ones (taint, the Ember-touched, fire, a break) may come during
// the coach's days, the rest wait for it to end. Each intro shows once per device (the player has
// learnt it), kept in localStorage 'ec2.intros' (no save or state change: UI only).
// The new shell (SHELL2; EMBERCROWN-WORLD.md 8.8, G23, step W1.7) adds, on the same card element:
//   - hints by need: one line and "Show me", the first time something happens in this hold (the first night,
//     cavern, flood, visitor, forecast front, foul or smoky air, clash of customs, envoy demand); each shows once
//     per hold ('ec2.hints.<colony id>'), folds away after HINT_MS, may come during the coach, and is listed
//     under Help / Hints (hintsBlock);
//   - "What is new": one card, once, for a hold played before the changes it lists (DECK, by version; seen ids in
//     'ec2.whatsnew.<colony id>'), with a button to the Guide's page of them (encyclopedia.js newsSets). A hold founded under the new
//     shell starts with every change seen, and queueWhatsNew(id, cards) queues changes again (9.4 part 2 step 8).
//     A new version adds its rows to DECK and their text to WHATSNEW_TEXT.cards.
// The city overhaul (EMBERCROWN-CITY.md, step C10.2) adds:
//   - hints by need for the first petition, the first Moot (votes), the first city type and the first district; the
//     district hint shows once per city ('ec2.hints.city.<city id>'), the others once per hold.
// Text: HINT_TEXT and WHATSNEW_TEXT of js/data/text/help.js. UI only: nothing here writes the save or the state.
import { fuelSpec } from '../game/world/fuel.js';   // v0.8 LIT
import { h, onTap, icon, clear } from './kit.js';
import { openDemand, openTrade } from './letters.js';
import { openHelp, helpButton } from './help.js';
import { openWorld } from './worldui.js';
import { SHELL2_ON } from './peopleui.js';
import { COACH_END_TICK, migratedHold } from './guide.js';
import { COACH_TEXT, HINT_TEXT, WHATSNEW_TEXT } from '../data/text/help.js';
import { openGuideAt } from './widgets.js';
import { savedBy } from '../game/save/colonysave.js';
import { LEVELS } from '../data/levels.js';
import { dayOf, phaseOf, TICKS_PER_HOUR } from '../game/core/time.js';
import { fluidRec, FLOW } from '../game/world/fluids.js';
import { airOf } from '../game/world/air.js';
import { W, H } from '../game/core/grid.js';
import { visitorsOf } from '../game/colony/visitors.js';
import { def } from '../game/core/content.js';
import * as FLAGS from '../game/core/flags.js';
import { polityRec } from '../game/city/circles.js';
import { pendingPetitions } from '../game/city/petitions.js';
import { mootSits, cityOf } from '../game/city/moot.js';
import { cityRec, typeOf, becomingOf } from '../game/city/citytype.js';
import { cityTagOf } from '../game/city/outbox.js';
import { openCouncil } from './councilui.js';
import { openCharacter } from './characterui.js';
import { t as $t } from './strings.js';
import { nobles2On } from '../game/people/seizures.js';   // v0.8 W3-SHIP

const KEY = 'ec2.intros';
const living = (s) => s.col.filter((c) => !c.hp.dead);
const done = (s, d) => s.bld.some((b) => b && b.def === d && b.st === 'done');
const tradeVisit = (s) => { const t = s.colony.trade; return t && Array.isArray(t.visits) && t.visits.length ? t.visits[0] : null; };
const firstCol = (s, f) => living(s).find(f) || null;

/** The intros, in priority order: id, title, how, when(s), urgent?, go: { colony | panel | tool | fn(ctx, s) }. */
export const INTROS = Object.freeze([
  // the returning-player card (EMBERCROWN-FORTRESS.md 4.6, 5.4 step 10): a Stage 2 hold migrated at the fortress
  // switch (its Chronicle has the depth line); it links to the coach's level steps (guide.js LEVEL_STEPS)
  { id: 'depth', urgent: true, title: $t('intros.yourHoldNowHas'),
    how: $t('intros.theOldMountainIs'),
    when: (s) => (s.d || 1) > 1 && Array.isArray(s.chron) && s.chron.some((e) => e && e[2] === 'chron_depth'),
    go: { label: $t('intros.digAStair'), tool: { kind: 'vert', id: 'stairs' } } },
  { id: 'taint', urgent: true, title: $t('intros.theGreyTaint'),
    how: (s) => $t('intros.tookAHollowWound', { v1: (firstCol(s, (c) => (c.hp.taint | 0) > 0) || { name: $t('intros.someone') }).name }),
    when: (s) => living(s).some((c) => (c.hp.taint | 0) > 0),
    go: { label: $t('intros.showThem'), fn: (ctx, s) => { const c = firstCol(s, (x) => (x.hp.taint | 0) > 0); if (c) { ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); } } } },
  { id: 'ember', urgent: true, title: 'Ember-touched',
    how: $t('intros.aCrafterIsSeized'),
    when: (s) => !!s.colony.ember && !nobles2On(), go: { label: $t('intros.theDemand'), fn: (ctx) => openDemand(ctx) } },   // v0.8 W3-SHIP: with NOBLES2 the 'mood82' hint
  // ---- v0.8 W3-SHIP: a strange mood (NOBLES2), its checklist card one tap away
  { id: 'mood82', urgent: true, title: $t('ship3.hint.moodTitle'), how: $t('ship3.hint.mood'),
    when: (s) => !!s.colony.ember && nobles2On(), go: { label: $t('ship3.hint.moodGo'), fn: (ctx) => openDemand(ctx) } },
  { id: 'fire', urgent: true, title: $t('intros.fire'),
    how: 'Something is burning. Colonists in the home area drop their work to beat it out. Stone does not burn; keep campfires and forges away from wood.',
    when: (s) => !!(s.colony.world && Array.isArray(s.colony.world.fire) && s.colony.world.fire.length), go: null },
  { id: 'break', urgent: true, title: $t('intros.aMentalBreak'),
    how: (s) => `${(firstCol(s, (c) => !!c.breakState) || { name: $t('intros.someone') }).name} has broken under the strain. Breaks pass; good meals, joy hours, fine rooms and light keep mood up. The Needs tab shows what weighs on them.`,
    when: (s) => living(s).some((c) => !!c.breakState),
    go: { label: $t('intros.showThem'), fn: (ctx, s) => { const c = firstCol(s, (x) => !!x.breakState); if (c) { ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); } } } },
  { id: 'illness', title: $t('intros.illness'),
    how: $t('intros.someoneIsIllThey'),
    when: (s) => living(s).some((c) => !!c.hp.illness), go: { label: $t('intros.people'), colony: $t('intros.people') } },
  { id: 'research', title: $t('intros.research'),
    how: $t('tree.studyIntro'),
    when: (s) => done(s, 'study'), go: { label: $t('intros.research'), colony: $t('intros.research') } },
  { id: 'rooms', title: $t('intros.rooms'),
    how: 'Walls, a door and a roof make a room. What is inside says what it is for; wealth, beauty, space and light make it fine. Fine rooms lift the mood.',
    when: (s) => dayOf(s.tick) >= 4 && s.bld.some((b) => b && (b.def === 'bed' || b.def === 'table') && b.st === 'done'), go: { label: $t('intros.build'), panel: 'build' } },
  { id: 'trader', title: $t('intros.aTraderIsHere'),
    how: $t('intros.aCaravanStaysOne'),
    when: (s) => !!tradeVisit(s), go: { label: $t('intros.trade'), fn: (ctx, s) => { const v = tradeVisit(s); openTrade(ctx, v ? v.id : undefined); } } },
  { id: 'animals', title: $t('intros.animals'),
    how: 'Mark > Tame, then tap a wild animal: a herder walks out with food. Tamed animals need a pen (Mark > Zones > Pen); hens lay, goats give milk, sheep wool. Mark > Hunt brings meat.',
    when: (s) => dayOf(s.tick) >= 5 && s.anim.some((a) => a && !a.tame && !(a.hp && a.hp.dead)), go: { label: $t('intros.orders'), panel: 'orders' } },
  { id: 'nemesis', title: $t('intros.aNemesis'),
    how: $t('intros.aRaidLeaderEscaped'),
    when: (s) => Array.isArray(s.st.nemeses) && s.st.nemeses.length > 0, go: null },
  { id: 'tier', title: $t('intros.theHoldHasGrown'),
    how: $t('intros.aNewTierOpens'),
    when: (s) => (s.colony.tier | 0) >= 1, go: { label: $t('intros.theHold'), colony: $t('intros.hold') } },
  { id: 'season', title: $t('intros.aNewSeason'),
    how: $t('intros.fourSeasonsOfTen'),
    when: (s) => dayOf(s.tick) >= 10, go: { label: $t('intros.help'), fn: (ctx) => openHelp(ctx) } },
]);

// ---- hints by need (8.8) ---------------------------------------------------------------------------------------
const CAVERN_DISC = new Set(LEVELS.filter((l) => l.cavern && l.disc).map((l) => l.disc));
/** Moving water at alert depth, not a river source (as alerts.js reads the fluid set). */
/** Moving water at alert depth near something built (within about 4 to 8 tiles), away from the map's edge: a river
 *  running in from the edge is not a flood the hint could stop with a door (H-play 4). */
export function flooding(s) {
  const r = fluidRec(s), fl = s.L && s.L.fluid;
  if (!r || !fl || !r.act || !r.act.length) return false;
  const near = new Set();
  for (const b of s.bld || []) {
    if (!b || b.st !== 'done') continue;
    const bx = b.x >> 2, by = b.y >> 2, bz = b.z | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.add(`${bz},${bx + dx},${by + dy}`);
  }
  if (!near.size) return false;
  const plane = W * H, EDGE = 3;
  for (const i of r.act) {
    const v = fl[i];
    if ((v & 16) || (v & 8) || (v & 7) < FLOW.alertDepth) continue;
    const z = Math.floor(i / plane), j = i - z * plane, y = Math.floor(j / W), x = j - y * W;
    if (x < EDGE || y < EDGE || x >= W - EDGE || y >= H - EDGE) continue;
    if (near.has(`${z},${x >> 2},${y >> 2}`)) return true;
  }
  return false;
}
/** A front within the forecast (6.2: weather v2, shown from arrive - 24 h). */
function frontSoon(s) {
  const w = s.colony && s.colony.world && s.colony.world.weather;
  const f = w && w.v >= 2 ? w.front : null;
  return !!(f && ['storm', 'coldsnap'].includes(f.k) && typeof f.arrive === 'number' && s.tick >= f.arrive - 24 * TICKS_PER_HOUR);
}
/** Foul or smoky air past the first thought (6.3: smoke or foul > 96 in any cell). */
function airBad(s) {
  let a = null;
  try { a = airOf(s); } catch (_) { a = null; }
  return !!a && (a.smoke.some((v) => v > 96) || a.foul.some((v) => v > 96));
}
const hasDef = (k, id) => { try { return !!def(k, id); } catch (_) { return false; } };
/** The hints, in priority order: id, when(s), go: { tool | fn(ctx, s) } | null. Text: HINT_TEXT.rows[id]. */
export const HINTS = Object.freeze([
  { id: 'night', when: (s) => phaseOf(s.tick) === 'night' && !s.bld.some((b) => b && b.st === 'done' && (b.fuel | 0) > 0 && fuelSpec(b)),
    go: { fn: (ctx, s) => {
      // the finished fire lowest on fuel; with none, the place tool for a campfire
      let b = null;
      for (const x of s.bld) { const xd = x && x.st === 'done' ? def('structure', x.def) : null; if (xd && xd.light && fuelSpec(x) && (!b || (x.fuel | 0) < (b.fuel | 0))) b = x; }
      if (b) { if (ctx.setLevel && (s.d || 1) > 1) ctx.setLevel(b.z | 0); ctx.centerOn((b.x + 1) * 32, (b.y + 1) * 32); ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }); }
      else ctx.startTool({ kind: 'place', def: 'campfire' });
    } } },
  { id: 'cavern', when: (s) => { const d = s.colony.world && s.colony.world.disc; return Array.isArray(d) && d.some((k) => CAVERN_DISC.has(k)); },
    go: { tool: { kind: 'place', def: 'wall' } } },
  { id: 'flood', when: flooding, go: { tool: { kind: 'place', def: 'door' } } },
  { id: 'visitor', when: (s) => visitorsOf(s).length > 0 || !!tradeVisit(s), go: { fn: (ctx) => openWorld(ctx, 'letters') } },
  { id: 'front', when: frontSoon, go: null },
  { id: 'air', when: airBad, go: { tool: { kind: 'place', def: hasDef('structure', 'chimney') ? 'chimney' : 'door' } } },
  { id: 'clash', when: (s) => living(s).some((c) => Array.isArray(c.thoughts) && c.thoughts.some((t) => t && /clash/.test(String(t[0])))),
    go: { fn: (ctx) => ctx.openColony($t('intros.people')) } },
  { id: 'envoy', when: (s) => !!(s.colony.trade && s.colony.trade.envoy), go: { fn: (ctx) => openWorld(ctx, 'factions') } },
  // the city overhaul (C10.2): the first petition, the first sitting of the Moot, the first type, the first district
  { id: 'petition', when: (s) => pendingPetitions(s).length > 0, go: { fn: (ctx) => openCouncil(ctx, 'petitions') } },
  { id: 'vote', when: (s) => mootSits(s), go: { fn: (ctx) => openCouncil(ctx, 'moot') } },
  { id: 'type', when: (s) => !!(typeOf(s) || becomingOf(s)), go: { fn: (ctx) => openCharacter(ctx) } },
  { id: 'district', city: true, when: (s) => { const r = cityOf(s); return !!(r && r.districts.length >= 2); }, go: { fn: (ctx) => openWorld(ctx, 'districts') } },
]);
export const HINT_MS = 12000;
const HKEY = (s) => 'ec2.hints.' + (s.id || 'colony');
const DKEY = (s) => 'ec2.whatsnew.' + (s.id || 'colony');
/** A city-wide hint's record (the district hint: once per city, whichever district shows it), or null outside a city. */
const CKEY = (s) => { const t = cityTagOf(s); return t ? 'ec2.hints.city.' + t.city : null; };
const loadList = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
const saveList = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode: it may show again */ } };
/** The hints this hold has shown (ids, in the order shown). */
export const hintsSeen = (s) => loadList(HKEY(s)).filter((id) => HINTS.some((x) => x.id === id));
const textOf = (id) => HINT_TEXT.rows[id];

/** Help / Hints: the hints this hold has shown, each with its "Show me" (closes Help first). */
export function hintsBlock(el, ctx) {
  const seen = hintsSeen(ctx.s);
  el.append(h('h3.ec-sub', { text: HINT_TEXT.title }));
  if (!seen.length) { el.append(h('p.ec-note', { text: HINT_TEXT.none })); return; }
  for (const id of seen) {
    const it = HINTS.find((x) => x.id === id);
    const row = h('div.ec-hintrow', { style: { display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0' } },
      h('p.ec-bio-d', { text: HINT_TEXT.rows[id], style: { flex: '1 1 auto', margin: '0' } }));
    if (it && it.go) {
      const go = h('button.ec-act', { type: 'button', 'data-act': 'hint-again', 'data-hint': id, text: COACH_TEXT.showMe, style: { flex: 'none', minHeight: '44px' } });
      onTap(go, () => { if (ctx.closeSheet) ctx.closeSheet(); runGo(ctx, ctx.s, it.go); });
      row.append(go);
    }
    el.append(row);
  }
}
function runGo(ctx, s, g) {
  if (!g) return;
  if (g.fn) g.fn(ctx, s);
  else if (g.colony) ctx.openColony(g.colony);
  else if (g.panel) ctx.openPanel(g.panel);
  else if (g.tool) ctx.startTool(g.tool);
}

// ---- the "What is new" deck (8.8) ------------------------------------------------------------------------------
/** The changes: id, set (the version that brought it), when(s) (the system is in this hold). An older hold sees one card
 *  for all it has missed; the Guide's "What is new" page has the text of each. */
export const DECK = Object.freeze([
  { id: 'world', set: 'shell', when: (s) => !!s.realm },
  { id: 'menus', set: 'shell', when: () => true },
  { id: 'air', set: 'shell', when: (s) => !!((s.colony.world && s.colony.world.weather && s.colony.world.weather.v >= 2)) },
  { id: 'arrivals', set: 'city', when: (s) => FLAGS.ARRIVALS === true || ((s.st && s.st.v) | 0) >= 2 },
  { id: 'bigger', set: 'city', when: (s) => FLAGS.SCALE2 === true || (s.rules | 0) >= 2 },
  { id: 'circles', set: 'city', when: (s) => !!polityRec(s) },
  { id: 'types', set: 'city', when: (s) => !!cityRec(s) },
  { id: 'districts', set: 'city', when: () => FLAGS.DISTRICTS === true },
  // v0.6.2: the Hearth is gone (one card, for a hold played before it; a new hold starts with it seen)
  { id: 'hearth', set: 'hearth', when: () => true },
  // v0.7.0: new peoples, new wares, falling water and mist (its own set after the Hearth card; a new hold starts with it seen)
  { id: 'peoples7', set: 'v070', when: () => true },
  { id: 'wares7', set: 'v070', when: () => true },
  { id: 'water7', set: 'v070', when: () => true },
  // ---- v0.8 W1-SHIP: v0.8.0, the Guide, medicine, gems and magma (its own set after v0.7.0; a new hold starts with it seen)
  { id: 'guide8', set: 'v080', when: () => true },
  { id: 'medicine8', set: 'v080', when: () => true },
  { id: 'gems8', set: 'v080', when: () => true },
  // ---- v0.8 W2-SHIP: v0.8.1, roads and fields (its own set after v0.8.0; a new hold starts with it seen)
  { id: 'depot81', set: 'v081', when: () => true },
  { id: 'fields81', set: 'v081', when: () => true },
  { id: 'animals81', set: 'v081', when: () => true },
  // ---- v0.8 W3-SHIP: v0.8.2, arms and ambition (its own set after v0.8.1; a new hold starts with it seen)
  { id: 'plans82', set: 'v082', when: () => true },
  { id: 'war82', set: 'v082', when: () => true },
  { id: 'demands82', set: 'v082', when: () => true },
  { id: 'moods82', set: 'v082', when: () => true },
  // ---- v0.8 W4-SHIP: v0.8.3, the deep and its song (its own set after v0.8.2; a new hold starts with it seen)
  { id: 'reach83', set: 'v083', when: () => true },
  { id: 'ruins83', set: 'v083', when: () => true },
  { id: 'music83', set: 'v083', when: () => true },
  // ---- v0.8 WRK: v0.8.4, smoother big holds (its own set after v0.8.3; a new hold starts with it seen)
  { id: 'smooth84', set: 'v084', when: () => true },
  // ---- v0.8.5: fixes and balance (its own set after v0.8.4; a new hold starts with it seen)
  { id: 'fixes85', set: 'v085', when: () => true },
  // ---- v0.8 W6-SHIP: v0.8.6, lamps, bridges and talk (its own set after v0.8.5; a new hold starts with it seen)
  { id: 'lamps86', set: 'v086', when: () => true },
  { id: 'bridges86', set: 'v086', when: () => true },
  { id: 'talk86', set: 'v086', when: () => true },
  // ---- v0.8.7: polish (its own set after v0.8.6; a new hold starts with it seen)
  { id: 'look87', set: 'v087', when: () => true },
  { id: 'fixes87', set: 'v087', when: () => true },
  // ---- v0.8.8: fixes (its own set after v0.8.7; a new hold starts with it seen)
  { id: 'talk88', set: 'v088', when: () => true },
  { id: 'fixes88', set: 'v088', when: () => true },
  // ---- v0.9.0 W7-SHIP: fishing, engrave and prospect, allowed areas and filters (its own set after v0.8.8; a new hold starts with it seen)
  { id: 'fish90', set: 'v090', when: () => true },
  { id: 'engrave90', set: 'v090', when: () => true },
  { id: 'areas90', set: 'v090', when: () => true },
  // ---- v0.9.1: fixes after v0.9.0 (its own set after v0.9.0; a new hold starts with it seen)
  { id: 'fish91', set: 'v091', when: () => true },
  { id: 'fixes91', set: 'v091', when: () => true },
  // ---- v0.9.2: long-play fixes (its own set after v0.9.1; a new hold starts with it seen)
  { id: 'wounds92', set: 'v092', when: () => true },
  { id: 'fixes92', set: 'v092', when: () => true },
  // ---- v0.9.3: growing up, the turning year and guests with tales (its own set after v0.9.2; a new hold starts with it seen)
  { id: 'kids93', set: 'v093', when: () => true },
  { id: 'seasons93', set: 'v093', when: () => true },
  { id: 'guests93', set: 'v093', when: () => true },
  { id: 'settlers93', set: 'v093', when: () => true },
  // ---- v0.9.4: steel, craft, coin and ambition (its own set after v0.9.3; a new hold starts with it seen)
  { id: 'combat94', set: 'v094', when: () => true },
  { id: 'reports94', set: 'v094', when: () => true },
  { id: 'craft94', set: 'v094', when: () => true },
  { id: 'goals94', set: 'v094', when: () => true },
  { id: 'coin94', set: 'v094', when: () => true },
  // ---- v0.9.6: polish (its own set after v0.9.4; a new hold starts with it seen)
  { id: 'why96', set: 'v096', when: () => true },
  { id: 'fixes96', set: 'v096', when: () => true },
  // ---- v0.9.7: air, water and warmth you can read and steer (its own set after v0.9.6; a new hold starts with it seen)
  { id: 'look97', set: 'v097', when: () => true },
  { id: 'heat97', set: 'v097', when: () => true },
  { id: 'water97', set: 'v097', when: () => true },
  { id: 'air97', set: 'v097', when: () => true },
  { id: 'goods97', set: 'v097', when: () => true },
  // ---- v0.9.8: ores you can find and recognise (its own set after v0.9.7; a new hold starts with it seen)
  { id: 'ores98', set: 'v098', when: () => true },
  { id: 'find98', set: 'v098', when: () => true },
  { id: 'fixes98', set: 'v098', when: () => true },
  // ---- v0.9.9: polish (its own set after v0.9.8; a new hold starts with it seen)
  { id: 'food99', set: 'v099', when: () => true },
  { id: 'fixes99', set: 'v099', when: () => true },
  // ---- v0.10.0: knowledge (its own set after v0.9.9; a new hold starts with it seen)
  { id: 'learn100', set: 'v0100', when: () => true },
  { id: 'people100', set: 'v0100', when: () => true },
  { id: 'books100', set: 'v0100', when: () => true },
  { id: 'older100', set: 'v0100', when: () => true },
  // ---- v0.10.1: machines (its own set after v0.10.0; a new hold starts with it seen)
  { id: 'machines101', set: 'v0101', when: () => true },
  { id: 'link101', set: 'v0101', when: () => true },
  { id: 'sensors101', set: 'v0101', when: () => true },
  { id: 'older101', set: 'v0101', when: () => true },
  { id: 'water102', set: 'v0102', when: () => true },
  { id: 'air102', set: 'v0102', when: () => true },
  { id: 'steam102', set: 'v0102', when: () => true },
  { id: 'older102', set: 'v0102', when: () => true },
  { id: 'mix103', set: 'v0103', when: () => true },
  { id: 'use103', set: 'v0103', when: () => true },
  { id: 'try103', set: 'v0103', when: () => true },
  { id: 'older103', set: 'v0103', when: () => true },
  { id: 'current110', set: 'v0110', when: () => true },
  { id: 'cold110', set: 'v0110', when: () => true },
  { id: 'desk110', set: 'v0110', when: () => true },
  { id: 'older110', set: 'v0110', when: () => true },
  { id: 'gear112', set: 'v0112', when: () => true },
  { id: 'trade112', set: 'v0112', when: () => true },
  { id: 'ore112', set: 'v0112', when: () => true },
  { id: 'older112', set: 'v0112', when: () => true },
  { id: 'crown113', set: 'v0113', when: () => true },
  { id: 'raid113', set: 'v0113', when: () => true },
  { id: 'laws113', set: 'v0113', when: () => true },
  { id: 'older113', set: 'v0113', when: () => true },
  { id: 'look120', set: 'v0120', when: () => true },
  { id: 'ages120', set: 'v0120', when: () => true },
  { id: 'lights120', set: 'v0120', when: () => true },
  { id: 'fixes120', set: 'v0120', when: () => true },
  { id: 'roofs121', set: 'v0121', when: () => true },
  { id: 'stone122', set: 'v0122', when: () => true }, { id: 'clear122', set: 'v0122', when: () => true },
  { id: 'feast123', set: 'v0123', when: () => true }, { id: 'works123', set: 'v0123', when: () => true }, { id: 'ward123', set: 'v0123', when: () => true }, { id: 'level123', set: 'v0123', when: () => true },
  { id: 'flood123', set: 'v0123', when: () => true },
]);
/** A hold played before the new shell: past the coach's days, or a Stage 2 hold given depth. */
export const olderHold = (s) => s.tick >= COACH_END_TICK || migratedHold(s);
/** Did a deck set ('v0110' is 0.11.0; the older named sets have no number) come after game version `ver` ('0.11.2')? */
export function newerThan(set, ver) {
  const a = /^v(\d)(\d+)(\d)$/.exec(set), b = /^(\d+)\.(\d+)\.(\d+)/.exec(ver || ''), n = (m) => (m ? +m[1] * 1e6 + +m[2] * 1e3 + +m[3] : 0);
  return !b || n(a) > n(b);
}
/** Queue deck cards again for colony `id` (9.4 part 2: the world card after the migration). */
export function queueWhatsNew(id, cards = DECK.map((c) => c.id)) {
  const k = 'ec2.whatsnew.' + (id || 'colony');
  saveList(k, loadList(k).filter((x) => !cards.includes(x)));
}

function loadSeen() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } }
function saveSeen(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* private mode: they may show again */ } }

/**
 * Mount the intro card. ctx: the shell context; opts: { coachDone(), busy() } (busy: a sheet, panel,
 * tool, ledger or letter is up). Returns { el, check(), hide(), destroy() }; check() about once a second.
 */
export function mountIntros(root, ctx, opts) {
  const s = ctx.s;
  const el = h('aside.ec-guide.ec-intro', { 'aria-label': $t('intros.newInYourHold'), hidden: true });
  root.append(el);
  let seen = loadSeen(), cur = null, lastEnd = -Infinity, lastShow = 0;
  let after = null;   // showFirst's follow-on (the Dawn Ledger after the depth card), run when the card is closed
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  // the new shell: hints by need and the "What is new" deck (8.8), per hold
  const hintSeen = SHELL2_ON ? loadList(HKEY(s)) : [];
  const pending = [];   // hints whose moment came while something else was up (UI memory)
  let deckSeen = [];
  if (SHELL2_ON) {
    let raw = null;
    try { raw = localStorage.getItem(DKEY(s)); } catch (_) { raw = null; }
    // a hold founded under the new shell has nothing to catch up on: every card counts as seen
    // and one first opened on this device has missed only what came after the version that saved it
    if (raw === null) saveList(DKEY(s), DECK.filter((c) => !olderHold(s) || !newerThan(c.set, savedBy(s))).map((c) => c.id));
    deckSeen = loadList(DKEY(s));
  }
  const due = (x) => { try { return !!x.when(s); } catch (_) { return false; } };
  const deckDue = () => (SHELL2_ON ? DECK.filter((c) => !deckSeen.includes(c.id) && due(c)).map((c) => c.id) : []);
  const cityKey = CKEY(s), citySeen = cityKey && SHELL2_ON ? loadList(cityKey) : [];
  const hintDone = (it) => hintSeen.includes(it.id) || (it.city && citySeen.includes(it.id));
  const reset = () => { clear(el); el.removeAttribute('style'); el.removeAttribute('role'); el.classList.remove('ec-needhint', 'ec-deck'); };
  function hide(markSeen = true) {
    if (cur && cur.kind === 'hint') {
      if (markSeen && !hintSeen.includes(cur.id)) { hintSeen.push(cur.id); saveList(HKEY(s), hintSeen); }
      if (markSeen && cur.it.city && cityKey && !citySeen.includes(cur.id)) { citySeen.push(cur.id); saveList(cityKey, citySeen); }
    }
    else if (cur && cur.kind === 'deck') { if (markSeen) { for (const id of cur.ids) if (!deckSeen.includes(id)) deckSeen.push(id); saveList(DKEY(s), deckSeen); } }
    else if (cur && markSeen && !seen.includes(cur.id)) { seen.push(cur.id); saveSeen(seen); }
    cur = null; el.hidden = true; reset(); lastEnd = now();
    document.body.classList.remove('has-intro');
    if (!document.querySelector('.ec-guide:not(.ec-intro):not([hidden])')) document.body.classList.remove('has-guide');
    const then = after; after = null;
    if (then) then();
  }
  /** A hint: one line, "Show me" and close; it folds away after HINT_MS and counts as seen. */
  function showHint(it) {
    cur = { kind: 'hint', id: it.id, it, when: () => true }; reset(); el.hidden = false;
    el.classList.add('ec-needhint');
    el.setAttribute('role', 'status');
    Object.assign(el.style, { display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 4px 4px 12px' });
    document.body.classList.add('has-guide', 'has-intro');
    el.append(h('div.ec-guide-how', { text: textOf(it.id), style: { flex: '1 1 auto', margin: '0', color: 'var(--text)' } }));
    if (it.go) {
      const go = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'hint-go', 'data-hint': it.id, text: COACH_TEXT.showMe, style: { flex: 'none', margin: '0' } });
      onTap(go, () => { hide(); runGo(ctx, s, it.go); });
      el.append(go);
    }
    const x = h('button.ec-ibtn.ec-guide-x', { type: 'button', 'data-act': 'hint-hide', 'aria-label': COACH_TEXT.close, html: icon('x') });
    onTap(x, () => hide());
    el.append(x);
  }
  /** What is new: one card for everything an older hold has not seen, the newest changes by name; the rest is in the Guide. */
  function showNews(ids) {
    cur = { kind: 'deck', id: 'deck', ids, when: () => true }; reset(); el.hidden = false;
    el.classList.add('ec-deck');
    document.body.classList.add('has-guide', 'has-intro');
    const x = h('button.ec-ibtn.ec-guide-x', { type: 'button', 'data-act': 'deck-hide', 'aria-label': COACH_TEXT.close, html: icon('x') });
    onTap(x, () => hide());
    const go = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'deck-go', text: WHATSNEW_TEXT.read }), ok = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'deck-ok', text: WHATSNEW_TEXT.ok });
    onTap(go, () => { hide(); helpButton(ctx, null); openGuideAt('rule.new'); });   // no panel has set the way into the Guide yet
    onTap(ok, () => hide());
    el.append(h('div.ec-guide-head', null, h('div.ec-guide-t', { text: WHATSNEW_TEXT.head }), x), h('div.ec-guide-how', { text: WHATSNEW_TEXT.how }), h('div.ec-intro-row', null, go, ok));
  }
  function show(it) {
    cur = it; reset(); el.hidden = false;
    // the coach card steps back while an intro is up (X 2.7: an urgent intro lay over the coach's step)
    document.body.classList.add('has-guide', 'has-intro');
    const x = h('button.ec-ibtn.ec-guide-x', { type: 'button', 'data-act': 'intro-hide', 'aria-label': $t('intros.close'), html: icon('x') });
    onTap(x, () => hide());
    el.append(h('div.ec-guide-head', null, h('div.ec-guide-n', { text: $t('intros.newInYourHold') }), x),
      h('div.ec-guide-t', { text: it.title }), h('div.ec-guide-how', { text: typeof it.how === 'function' ? it.how(s) : it.how }));
    const row = h('div.ec-intro-row');
    if (it.go) {
      const go = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'intro-go', text: it.go.label || $t('intros.showMe') });
      onTap(go, () => {
        const g = it.go; after = null; hide();   // the player chose an action: what showFirst queued stays closed
        if (g.fn) g.fn(ctx, s);
        else if (g.colony) ctx.openColony(g.colony);
        else if (g.panel) ctx.openPanel(g.panel);
        else if (g.tool) ctx.startTool(g.tool);
      });
      row.append(go);
    }
    const ok = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'intro-ok', text: $t('intros.gotIt') });
    onTap(ok, () => hide());
    row.append(ok);
    el.append(row);
  }
  return {
    el,
    get open() { return cur; },
    /** Hints shown in this hold and hints waiting for a free moment (tests, Help). */
    hints: () => ({ seen: hintSeen.slice(), pending: pending.slice() }),
    check() {
      // hints: note each one's moment when it comes (it waits for a free moment, once per hold)
      if (SHELL2_ON) for (const it of HINTS) if (!hintDone(it) && !pending.includes(it.id) && !(cur && cur.id === it.id) && due(it)) pending.push(it.id);
      if (cur && cur.kind === 'hint') { if (now() - lastShow > HINT_MS) hide(true); return; }
      if (cur && cur.kind === 'deck') return;
      // a card whose subject is gone (the break passed) folds away; it counts as seen after 8 s on screen
      if (cur) { let still = true; try { still = !!cur.when(s); } catch (_) { still = false; } if (!still) hide(now() - lastShow > 8000); return; }
      if (opts.busy() || now() - lastEnd < 20000) return;
      const dk = deckDue();
      if (dk.length) { lastShow = now(); showNews(dk); return; }
      const hn = pending.find((id) => !hintDone(HINTS.find((x) => x.id === id)));
      if (hn) { pending.splice(pending.indexOf(hn), 1); lastShow = now(); showHint(HINTS.find((x) => x.id === hn)); return; }
      const coach = opts.coachDone();
      for (const it of INTROS) {
        if (seen.includes(it.id) || (!coach && !it.urgent)) continue;
        let ok = false;
        try { ok = !!it.when(s); } catch (_) { ok = false; }
        if (ok) { lastShow = now(); show(it); return; }
      }
    },
    /**
     * Show intro `id` now, ahead of anything else, when it is due and unseen on this device (Continue of a
     * migrated hold: the depth card comes before the Dawn Ledger, which `then` opens when the card is closed
     * with Got it or the close button). Returns false (and runs nothing) when the card is not due.
     */
    showFirst(id, then = null) {
      const it = INTROS.find((x) => x.id === id);
      if (!it || seen.includes(id)) return false;
      let ok = false;
      try { ok = !!it.when(s); } catch (_) { ok = false; }
      if (!ok) return false;
      if (cur && cur.id !== id) hide(false);
      lastShow = now(); show(it); after = then;
      return true;
    },
    hide,
    destroy() { el.remove(); },
  };
}

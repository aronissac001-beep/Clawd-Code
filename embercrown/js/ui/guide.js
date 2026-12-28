// The coach (owner I; doc 10.9): the guided opening as a checklist card at the top-left of the world
// view, one step at a time, each step detected from the colony's state and never forced. It runs to
// day 4: the dig-and-build steps of days 1-2 (chop, stockpile, 3x, carve, mason, bedroom, carpenter,
// campfire, needs: food, rest and light with the Needs tab, grow zone), then, from the first omen
// (day 2, 18:00; the omen letter carries the coach text on warnings, drafting and light), "Place 2 braziers by the camp", and from Imminent (day 3, 20:00)
// "Draft, then hold together" (v0.6.2: there is no Hearth; foes go for the colonists). At day 4, 06:00 the coach ends and the Dawn Ledger and Next steps
// take over (ledger.js). A step with `when` waits (is skipped) until its moment comes.
// UI only: it reads state and starts tools through the shell context; it never sends a command of
// its own and never writes the sim state. Progress is a per-colony localStorage flag set
// ('ec2.guide.<colony id>'), so it survives a reload without touching the save or the state hash.
// The new shell (SHELL2; EMBERCROWN-WORLD.md 8.8, G23, step W1.7) teaches by need: 6 steps (chop, stockpile, bed,
// food, dig down, defend), each with a "Show me" that arms the tool for the step's next missing part, on a card
// at the top of the world (<= 20 % of the portrait height) that folds to a "2/6" chip; its progress is kept
// under 'ec2.guide.<colony id>.c6'. The one-line hints and the "What is new" deck live in intros.js. Text: the
// COACH_TEXT rows of js/data/text/help.js.
import { h, onTap, icon, clear } from './kit.js';
import { openSubjectSheet } from './sheet.js';
import { SHELL2_ON } from './peopleui.js';
import { COACH_TEXT } from '../data/text/help.js';
import { DESIG, D, zS, PLANE, TER, W, H, TILE, TER_MINEABLE, TER_WALK10, inB, idx } from '../game/core/grid.js';
import { def } from '../game/core/content.js';
import { isTreeCode } from '../game/world/defs.js';
import { reachable } from '../game/world/regions.js';
import { isExplored } from '../game/world/fog.js';
import { holdCentre } from '../game/colony/centre.js';
import { vdigList, VD } from '../game/work/vdig.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../game/core/time.js';
import { t as $t } from './strings.js';
import { foodDaysShown as foodDays } from '../data/advice.js';

const warned = (s) => s.st.queue.some((e) => e.stage !== 'queued') || s.raids.length > 0 || s.st.history.some((x) => x.cat === 'major');
const close = (s) => s.st.queue.some((e) => e.stage === 'imminent') || s.raids.some((r) => r.stage === 'active' || r.stage === 'retreat') || s.st.history.some((x) => x.cat === 'major');
const END_MS = 20000;   // the closing card goes by itself after this
/** The coach ends at day 4, 06:00 (10.9). */
export const COACH_END_TICK = 3 * TICKS_PER_DAY + 6 * TICKS_PER_HOUR;

/** The steps: id, title, how (one line), done(s, ui), optional when(s) and a "Show me" tool or panel. */
export const GUIDE_STEPS = Object.freeze([
  { id: 'chop', title: $t('guide.chopSomeTrees'), how: $t('guide.ordersChopThenDrag'),
    done: (s) => countDesig(s, DESIG.CHOP) >= 1, go: { tool: { kind: 'rect', id: 'chop' } } },
  { id: 'stockpile', title: $t('guide.makeAStockpile'), how: $t('guide.zonesStockpileAllThen'),
    done: (s) => s.zones.some((z) => z.type === 'stockpile'), go: { tool: { kind: 'zone', op: 'new', preset: 'all' } } },
  { id: 'speed', title: $t('guide.holdTheSpeedButton'), how: $t('guide.holdItSlideTo'),
    done: (s, ui) => ui.speed >= 3 },
  { id: 'carve', title: $t('guide.carveIntoTheMountain'), how: $t('guide.ordersCarveHallThen'),
    done: (s) => s.colony.plans.some((p) => p.kind === 'carve') || countDesig(s, DESIG.MINE) >= 6, go: { tool: { kind: 'carve' } } },
  { id: 'mason', title: $t('guide.buildAMasonS'), how: $t('guide.buildWorkshopsMasonS'),
    done: (s) => s.bld.some((b) => b && b.def === 'mason'), go: { tool: { kind: 'place', def: 'mason' } } },
  { id: 'bedroom', title: $t('guide.stampABedroom'), how: $t('guide.buildRoomsBedroomThen'),
    done: (s) => s.bld.some((b) => b && b.def === 'bed'), go: { tool: { kind: 'stamp', stamp: 'bedroom' } } },
  { id: 'carpenter', title: $t('guide.buildACarpenterS'), how: $t('guide.buildWorkshopsCarpenterS'),
    done: (s) => s.bld.some((b) => b && b.def === 'carpenter'), go: { tool: { kind: 'place', def: 'carpenter' } } },
  { id: 'campfire', title: $t('guide.buildACampfire'), how: $t('guide.buildWorkshopsCampfireA'),
    done: (s) => s.bld.some((b) => b && b.def === 'campfire'), go: { tool: { kind: 'place', def: 'campfire' } } },
  { id: 'needs', title: $t('guide.lookAfterTheirNeeds'), how: $t('guide.campfireMealsFeedThem'),
    done: (s, ui, ctx) => !!(ui && ui.sheet && ctx && ctx.sheetTab && ctx.sheetTab() === 'Needs'), go: { needs: true } },
  { id: 'grow', title: $t('guide.paintAGrowZone'), how: $t('guide.zonesGrowThenDrag'),
    done: (s) => ownField(s), go: { tool: { kind: 'zone', op: 'new', type: 'grow' } } },
  { id: 'braziers', title: $t('guide.place2BraziersBy'), how: $t('guide.theHollowComeFor'),
    when: warned, done: (s) => s.bld.filter((b) => b && b.def === 'brazier').length >= 2, go: { tool: { kind: 'place', def: 'brazier' } } },
  { id: 'draft', title: $t('guide.draftThenHoldBy'), how: $t('guide.tapAPortraitThen'),
    when: close, done: (s) => s.col.some((c) => c.drafted) || s.st.history.some((x) => x.cat === 'major'), go: { draft: true } },
]);
/**
 * Stage Z1 (EMBERCROWN-FORTRESS.md 4.6): three steps after the first room on a map with levels. Pacing stays
 * the 10.9 target (the first room and the first warning within about 15 minutes).
 */
export const LEVEL_STEPS = Object.freeze([
  { id: 'stairs', title: $t('guide.digAStairDown'), how: $t('guide.ordersStairsDown2'),
    done: (s) => vdigList(s).some((e) => e[1] === VD.STAIR) || stairDug(s), go: { tool: { kind: 'vert', id: 'stairs' } } },
  { id: 'levels', title: $t('guide.switchLevels'), how: $t('guide.tapTheDownArrow'),
    done: (s, ui) => !!(ui && ui.levelSeen) },
  { id: 'store', title: $t('guide.buildAStoreNear'), how: $t('guide.goDownALevel'),
    done: (s) => stockBelow(s), go: { tool: { kind: 'zone', op: 'new', preset: 'all' } } },
]);
/** The steps for this map: the level steps follow the bedroom on a map with levels. */
export const stepsFor = (deep) => {
  if (!deep) return GUIDE_STEPS;
  const k = GUIDE_STEPS.findIndex((g) => g.id === 'bedroom') + 1;
  return Object.freeze([...GUIDE_STEPS.slice(0, k), ...LEVEL_STEPS, ...GUIDE_STEPS.slice(k)]);
};
function stairDug(s) { const t = s.L.terrain, b = zS * PLANE; for (let p = 0; p < PLANE; p++) if (t[b + p] === TER.STAIR_D || t[b + p] === TER.STAIR_UD) return true; return false; }
function stockBelow(s) {
  const ids = new Set(s.zones.filter((z) => z.type === 'stockpile').map((z) => z.id));
  if (!ids.size) return false;
  const zl = s.L.zone;
  for (let i = 0, e = zS * PLANE; i < e; i++) if (zl[i] && ids.has(zl[i])) return true;
  return false;
}
/**
 * The 6 steps of the new shell (8.8): id, parts [{ done(s), go }]; a step is done when every part is; its line and its
 * "Show me" are those of the first part not done (bed: the carpenter's bench, the bedroom stamp, a bed for each person).
 * deep: a map with levels digs a stair down; a flat test map carves into the mountain.
 */
const built = (d) => (s) => s.bld.some((b) => b && b.def === d);
const bedForAll = (s) => s.bld.filter((b) => b && b.def === 'bed').length >= s.col.filter((c) => !c.hp.dead).length;
/** A grow zone the player painted (v0.6.2: a new hold starts with none; an old save's starter field, colony.aid.field, does not count). */
const ownField = (s) => { const a = s.colony && s.colony.aid, sf = a ? a.field | 0 : 0; return s.zones.some((z) => z.type === 'grow' && z.id !== sf); };
/** STARVE: stores under 5 days and no field of the player's own: the field step (grow, or the coach's food) comes first. */
const foodFirst = (s) => { if (s.tick < TICKS_PER_DAY || ownField(s)) return false; try { return foodDays(s) < 5; } catch (_) { return false; } };
const pick = (s, steps, ok) => { const f = foodFirst(s) && steps.find((g) => (g.id === 'grow' || g.id === 'food') && ok(g)); return f || steps.find(ok); };
/** The middle of the camp, as a voxel. */
export const camp = (s) => { const [x, y, z] = holdCentre(s); return idx(x, y, z); };
/** Where people stand: what they can walk to from here is within reach. */
const campAt = (s) => { const c = s.col.find((q) => !q.hp.dead), [x, y, z] = c ? [Math.floor(c.x / TILE), Math.floor(c.y / TILE), c.z | 0] : holdCentre(s); return idx(x, y, z); };
const seenAt = (s, i) => !s.L.fog || isExplored(s, i);
/** The surface rock nearest the camp that someone can walk up to, as a voxel, or -1: what the coach shows to mine. Rock in sight comes before rock in the dark. */
export function nearRock(s) {
  const t = s.L.terrain, b = zS * PLANE, [cx, cy] = holdCentre(s), at = campAt(s);
  let dark = -1;
  const open = (x, y, seen) => { const i = b + y * W + x; return inB(x, y) && TER_WALK10[t[i]] > 0 && seenAt(s, i) === seen && reachable(s, at, i); };
  const by = (x, y, seen) => open(x - 1, y, seen) || open(x + 1, y, seen) || open(x, y - 1, seen) || open(x, y + 1, seen);
  for (let r = 1; r < W; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x += y === cy - r || y === cy + r ? 1 : 2 * r) {
    if (!inB(x, y) || !TER_MINEABLE[t[b + y * W + x]]) continue;
    if (by(x, y, true)) return b + y * W + x;
    if (dark < 0 && by(x, y, false)) dark = b + y * W + x;
  }
  return dark;
}
const GROVE = 8;   // trees a screenful should have
/** Trees marked to chop so far: the ones felled since count too (a step that counted only the marks standing now could never end while people chop). */
const felled = new WeakMap();
function marked(s) {
  const n = countDesig(s, DESIG.CHOP), e = felled.get(s) || { last: 0, sum: 0 };
  if (n > e.last) e.sum += n - e.last;
  e.last = n; felled.set(s, e);
  return e.sum;
}
/** The middle of the nearest trees worth a drag (GROVE of them within 4 tiles, else the thickest stand), as a voxel, or -1. */
export function nearTrees(s) {
  const b = zS * PLANE, [cx, cy] = holdCentre(s), at = campAt(s), P = s.L.plant, list = [];
  for (let i = 0; i < PLANE; i++) if (isTreeCode(P[b + i]) && seenAt(s, b + i) && !(s.L.desig[b + i] & DESIG.CHOP)) list.push([i, (i % W - cx) ** 2 + ((i / W | 0) - cy) ** 2]);
  list.sort((p, q) => p[1] - q[1]);
  let best = -1, most = 0;
  for (const [i] of list) {
    const x = i % W, y = (i / W) | 0;
    let n = 0, sx = 0, sy = 0;
    for (let v = Math.max(0, y - 4); v <= y + 4 && v < H; v++) for (let u = Math.max(0, x - 4); u <= x + 4 && u < W; u++) if (isTreeCode(P[b + v * W + u])) { n++; sx += u; sy += v; }
    if (n <= most || !reachable(s, at, b + i)) continue;
    best = b + Math.round(sy / n) * W + Math.round(sx / n); most = n;
    if (n >= GROVE) break;
  }
  return best;
}
export const bedAt = (s) => { const b = s.bld.find((q) => q && q.def === 'bed'); return b ? idx(b.x, b.y, b.z | 0) : -1; };
/** Is a fire set (planned or built) inside the walls around a bed? One in the open warms the few tiles beside it, and not enough. */
export function warmBed(s) {
  const side = new Set(), beds = new Set(), fires = [];
  for (const b of s.bld) {
    const d = b && def('structure', b.def), i = d ? idx(b.x, b.y, b.z | 0) : 0;
    if (!d) continue;
    if ((d.flags || []).some((f) => f === 'wall' || f === 'door')) side.add(i);
    else if (b.def === 'bed') beds.add(i);
    else if (d.heat > 0) fires.push(i);
  }
  return fires.some((f) => {
    const seen = new Set([f]);
    let bed = false;
    for (const i of seen) {
      if (seen.size > 400) return false;   // not shut in
      bed = bed || beds.has(i);
      for (const j of [i - 1, i + 1, i - W, i + W]) if (!side.has(j) && TER_WALK10[s.L.terrain[j]] > 0) seen.add(j);
    }
    return bed;
  });
}
export function coachSteps(deep = true) {
  const P = (done, tool, at = null) => ({ done, go: { tool, at } });
  const rows = [
    // a first room with its beds and benches takes more wood than a band brings
    ['chop', [P((s) => marked(s) > 0, { kind: 'rect', id: 'chop' }, nearTrees), P((s) => marked(s) >= GROVE, { kind: 'rect', id: 'chop' }, nearTrees)]],
    ['stockpile', [P((s) => s.zones.some((z) => z.type === 'stockpile'), { kind: 'zone', op: 'new', preset: 'all' }, camp)]],
    ['bed', [P(built('carpenter'), { kind: 'place', def: 'carpenter' }, camp), P(built('bed'), { kind: 'stamp', stamp: 'bedroom' }, camp), P(bedForAll, { kind: 'place', def: 'bed' }, bedAt)]],
    ['food', [P(built('campfire'), { kind: 'place', def: 'campfire' }, camp), P(ownField, { kind: 'zone', op: 'new', type: 'grow' }, camp)]],
    deep ? ['dig', [P((s) => countDesig(s, DESIG.MINE) > 0 || s.items.some((it) => it && it.k === 'stone'), { kind: 'rect', id: 'mine' }, nearRock), P((s) => vdigList(s).some((e) => e[1] === VD.STAIR) || stairDug(s), { kind: 'vert', id: 'stairs' }, camp)]]
      : ['carve', [P((s) => s.colony.plans.some((p) => p.kind === 'carve') || countDesig(s, DESIG.MINE) >= 6, { kind: 'carve' })]],
    ['defend', [P(warmBed, { kind: 'place', def: 'brazier' }, bedAt)]],
  ];
  return Object.freeze(rows.map(([id, parts]) => Object.freeze({
    id, parts, title: COACH_TEXT.steps[id].title, how: COACH_TEXT.steps[id].how,   // how: a line for each part
    done: (s) => parts.every((p) => p.done(s)),
    /** The part to do now, as its number. */
    partOf: (s) => { const k = parts.findIndex((x) => { try { return !x.done(s); } catch (_) { return true; } }); return k < 0 ? parts.length - 1 : k; },
  })));
}
export const COACH_STEPS = coachSteps(true);
/** The coach card's inline layout (portrait and landscape alike; style.css owns the look, these the grid). */
const CARD6 = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: '8px', rowGap: '0', alignItems: 'center',
  padding: '2px 2px 8px 12px', width: 'min(360px, calc(100vw - var(--sa-l) - var(--sa-r) - 76px))', maxHeight: 'none', overflow: 'visible' };
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : String(v[k])));
const END = { title: $t('guide.yourHoldHasBegun'), how: $t('guide.digDeeperForCoal') };
const LV_END = { title: $t('guide.theLevelsAreYours'), how: $t('guide.digDownForCoal') };
const WAIT = { title: $t('guide.keepBuilding'), how: $t('guide.theCoachReturnsWhen') };
// after the omen (play-test: the card still promised an omen that had already come)
const WAIT_WARNED = { title: $t('guide.readyTheHold'), how: $t('guide.watchTheChipAt') };

function countDesig(s, bit) {
  const D = s.L.desig;
  let n = 0;
  for (let i = 0; i < D.length; i++) if (D[i] & bit) n++;
  return n;
}
// lv: true for the level steps ('.lv'), or a key suffix ('.c6': the 6-step coach of the new shell)
const KEY = (s, lv = false) => 'ec2.guide.' + (s.id || 'colony') + (typeof lv === 'string' ? lv : lv ? '.lv' : '');
/** A Stage 2 hold given depth at the fortress switch (migrate4 writes the Chronicle's depth line). */
export const migratedHold = (s) => (s.d || 1) > 1 && Array.isArray(s.chron) && s.chron.some((e) => e && e[2] === 'chron_depth');
function load(s, lv = false) {
  try { const v = JSON.parse(localStorage.getItem(KEY(s, lv)) || 'null'); if (v && typeof v === 'object') return { done: Array.isArray(v.done) ? v.done : [], off: !!v.off, small: !!v.small }; } catch (_) { /* private mode */ }
  return { done: [], off: false, small: false };
}
function saveSt(s, st, lv = false) { try { localStorage.setItem(KEY(s, lv), JSON.stringify(st)); } catch (_) { /* storage full or blocked: the guide simply starts again */ } }

/**
 * Mount the guide card in root. ctx: the shell context (s, ui, startTool, openPanel). Returns
 * { el, check(), destroy() }; the shell calls check() about once a second.
 */
export function mountGuide(root, ctx) {
  const s = ctx.s;
  // a migrated hold continued after its opening (the coach is over or was closed) gets the level steps alone, once,
  // with no day limit (EMBERCROWN-FORTRESS.md 4.6: digging down is new to it); kept under its own key
  const st0 = load(s);
  const lvMode = D > 1 && migratedHold(s) && (st0.off || s.tick >= COACH_END_TICK);
  // the new shell: the 6 steps (8.8), kept under their own key; a coach closed on the old card stays closed
  const six = SHELL2_ON && !lvMode;
  const GUIDE_STEPS = lvMode ? LEVEL_STEPS : six ? coachSteps(D > 1) : stepsFor(D > 1);   // this colony's steps (shadows the module list)
  const sfx = lvMode ? true : six ? '.c6' : false;
  const st = sfx ? load(s, sfx) : st0;
  if (six && st0.off) st.off = true;
  const save = (s0, v) => saveSt(s0, v, sfx);
  const el = h('aside.ec-guide', { 'aria-label': $t('guide.gettingStarted'), hidden: true });
  root.append(el);
  let shown = null;   // the step id (or 'end') on screen, so a check that changes nothing leaves the DOM
  // a colony that already did every step (a continued old save) starts with the guide off
  const fresh = !st.done.length && !st.off;
  const ready = (g) => !g.when || g.when(s);
  // a colony with no guide progress on this device (imported, or moved to the Home Screen app) skips the
  // steps before the furthest one it has already done (play-test: a day-3 colony mid-raid showed
  // "Chop some trees")
  if (fresh) {
    let last = -1;
    GUIDE_STEPS.forEach((g, i) => { try { if (ready(g) && g.done(s, ctx.ui, ctx)) last = i; } catch (_) { /* a step that cannot read this state */ } });
    for (let i = 0; i < last; i++) st.done.push(GUIDE_STEPS[i].id);
  }
  const mark = () => { let ch = false; for (const g of GUIDE_STEPS) if (!st.done.includes(g.id) && ready(g) && g.done(s, ctx.ui, ctx)) { st.done.push(g.id); ch = true; } return ch; };
  const ended = () => !lvMode && s.tick >= COACH_END_TICK;
  if (ended()) st.off = true;
  if (mark() && fresh && GUIDE_STEPS.every((g) => st.done.includes(g.id))) st.off = true;
  save(s, st);

  function render() {
    if (six) { render6(); return; }
    const step = pick(s, GUIDE_STEPS, (g) => !st.done.includes(g.id) && ready(g));
    const waiting = !step && GUIDE_STEPS.some((g) => !st.done.includes(g.id));
    const key = st.off ? 'off' : (step ? step.id : waiting ? (warned(s) ? 'wait2' : 'wait') : 'end') + (st.small ? ':s' : '');
    if (key === shown) return;
    shown = key;
    clear(el);
    el.hidden = st.off;
    // the full card owns the top-left of the world: toasts move to the bottom while it shows (style.css)
    document.body.classList.toggle('has-guide', !st.off && !st.small);
    if (st.off) return;
    el.classList.toggle('small', st.small);
    const n = step ? GUIDE_STEPS.indexOf(step) + 1 : GUIDE_STEPS.length;
    if (st.small) {
      const chip = h('button.ec-guide-chip', { type: 'button', 'data-act': 'guide-open', 'aria-label': $t('guide.gettingStartedStepOf', { n, length: GUIDE_STEPS.length }) },
        h('span', { html: icon('check') }), h('span', { text: `${step ? n - 1 : n}/${GUIDE_STEPS.length}` }));
      onTap(chip, () => { st.small = false; save(s, st); render(); });
      el.append(chip);
      return;
    }
    const cur = step || (waiting ? (warned(s) ? WAIT_WARNED : WAIT) : lvMode ? LV_END : END);
    const hide = h('button.ec-ibtn.ec-guide-x', { type: 'button', 'data-act': 'guide-hide', 'aria-label': step ? $t('guide.hideTheSteps') : $t('guide.close'), html: icon(step ? 'chevDown' : 'x') });
    onTap(hide, () => { if (step) st.small = true; else st.off = true; save(s, st); render(); });
    const head = h('div.ec-guide-head', null,
      h('div.ec-guide-n', { text: step ? $t('guide.stepOf', { n, length: GUIDE_STEPS.length }) : waiting ? $t('guide.ofDone', { length: st.done.length, length2: GUIDE_STEPS.length }) : $t('guide.allStepsDone') }), hide);
    el.append(head, h('div.ec-guide-t', { text: cur.title }), h('div.ec-guide-how', { text: cur.how }));
    if (step && step.go) {
      const go = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'guide-go', text: $t('guide.showMe') });
      go.textContent = step.go.draft ? $t('guide.draftAll') : $t('guide.showMe');
      onTap(go, () => {
        if (step.go.tool) ctx.startTool(step.go.tool);
        else if (step.go.panel) ctx.openPanel(step.go.panel);
        else if (step.go.draft && ctx.draftAll) ctx.draftAll();
        else if (step.go.needs) { const c = s.col.find((x) => !x.hp.dead); if (c) openSubjectSheet(ctx, { kind: 'colonist', id: c.id }, $t('guide.needs')); }
      });
      el.append(go);
    }
  }
  /** The 6-step card (8.8): "n/6" and the title with the fold button, then the line and "Show me". */
  function render6() {
    const step = pick(s, GUIDE_STEPS, (g) => !st.done.includes(g.id));
    const part = step ? step.partOf(s) : 0;
    const key = st.off ? 'off' : (step ? step.id + ':' + part + ':' + st.done.length : 'end') + (st.small ? ':s' : '');
    if (key === shown) return;
    shown = key;
    clear(el);
    el.removeAttribute('style');
    el.classList.remove('ec-coach');
    el.hidden = st.off;
    document.body.classList.toggle('has-guide', !st.off && !st.small);
    if (st.off) return;
    el.classList.toggle('small', st.small);
    const total = GUIDE_STEPS.length, nDone = st.done.filter((id) => GUIDE_STEPS.some((g) => g.id === id)).length;
    if (st.small) {
      const chip = h('button.ec-guide-chip', { type: 'button', 'data-act': 'guide-open', 'aria-label': fill(COACH_TEXT.chipLabel, { done: nDone, total }) },
        h('span', { html: icon('check') }), h('span', { text: fill(COACH_TEXT.count, { n: nDone, total }) }));
      onTap(chip, () => { st.small = false; save(s, st); render(); });
      el.append(chip);
      return;
    }
    el.classList.add('ec-coach');
    Object.assign(el.style, CARD6);
    const cur = step ? { title: step.title, how: step.how[part] } : COACH_TEXT.end;
    const hide = h('button.ec-ibtn.ec-guide-x', { type: 'button', 'data-act': 'guide-hide', 'aria-label': step ? COACH_TEXT.fold : COACH_TEXT.close, html: icon(step ? 'chevDown' : 'x') });
    hide.style.gridColumn = '2'; hide.style.gridRow = '1';
    onTap(hide, () => { if (step) st.small = true; else st.off = true; save(s, st); render(); });
    const t = h('div.ec-guide-t', { style: { gridColumn: '1', gridRow: '1', margin: '0', fontSize: 'var(--fs-3)', lineHeight: '1.25' } },
      h('span.ec-guide-n', { text: step ? fill(COACH_TEXT.count, { n: GUIDE_STEPS.indexOf(step) + 1, total }) + ' ' : '' }), document.createTextNode(cur.title));
    const how = h('div.ec-guide-how', { text: cur.how, style: { gridColumn: step ? '1' : '1 / -1', gridRow: '2', margin: step ? '0' : '0 8px 0 0', alignSelf: 'center' } });
    el.append(t, hide, how);
    if (step) {
      const go = h('button.ec-act.ec-guide-go', { type: 'button', 'data-act': 'guide-go', text: COACH_TEXT.showMe, style: { gridColumn: '2', gridRow: '2', margin: '0 6px 0 0', padding: '0 14px', alignSelf: 'center' } });
      onTap(go, () => { const g = step.parts[step.partOf(s)].go, i = g.at ? g.at(s) : -1; if (i >= 0) { ctx.setLevel((i / PLANE) | 0); ctx.centerOn((i % W + 0.5) * TILE, (((i % PLANE) / W | 0) + 0.5) * TILE); } ctx.startTool(g.tool); });
      el.append(go);
    }
  }
  let endAt = 0;   // when the closing card came up
  render();
  return {
    el,
    /** The coach has ended (day 4 06:00, or closed after its last step): Next steps take over. */
    ended: () => st.off || lvMode || ended(),   // the level steps of a migrated hold do not hold back Next steps or intros
    levelSteps: lvMode,
    check() {
      if (st.off) return;
      if (GUIDE_STEPS.every((x) => st.done.includes(x.id))) endAt = endAt || Date.now();
      if (ended() || (endAt && Date.now() - endAt > END_MS)) { st.off = true; save(s, st); shown = null; render(); return; }
      const before = st.done.length;
      if (mark()) {
        save(s, st);
        // a short "done" toast for each step finished while the card was up
        const g = GUIDE_STEPS.find((x) => x.id === st.done[st.done.length - 1]);
        if (g && st.done.length > before && ctx.toast) ctx.toast(six ? fill(COACH_TEXT.done, { what: g.title.charAt(0).toLowerCase() + g.title.slice(1) }) : $t('guide.done', { v1: g.title.charAt(0).toLowerCase(), v2: g.title.slice(1) }));
        // the last step done: the closing card opens once, even from the small chip
        if (GUIDE_STEPS.every((x) => st.done.includes(x.id))) { st.small = false; save(s, st); }
      }
      render();
    },
    destroy() { el.remove(); document.body.classList.remove('has-guide'); },
  };
}

// Peek cards and long-press menus (owner I; doc 10.1 "Peek card", 10.2 long-press, 10.5).
// The peek card (120 pt) is the default for any selection: a head line and three actions.
//   Colonist: portrait, name, role and current job, mood bar; Draft, Role, Prioritise.
//   Building: name, status or current bill; Bills (or Details), Upgrade, Copy (the room).
//   Item: Forbid, Haul now, Locate.   Zone: Preset (or Crop, Animals), Expand, Delete.   Tile: what can be done there.
//   Animal (Stage 2): Hunt, Tame, Details.   A burning tile: the fire and the Home area.   A room tile: its role and tier.
//   Drafted colonist: Undraft, Hold, Draft all.   Raid / drafted group: threatui.js (Draft all, Jump to edge).
// peekContent(ctx, sel) -> { head, acts: [[label, fn, act, disabled?]] } | null (subject gone).
// contextItems(ctx, sel, target) -> [[label, fn, act]] for the long-press menu (with a colonist
// selected and a target under the finger: "Prioritise: Mine here").
// Stage Z1 (EMBERCROWN-FORTRESS.md 4.2, 4.3): with levels the colonist line names the level ("Mining granite ·
// -5 Middle", the HUD's level words) and a stair or ramp tile offers Go up / Go down (the view follows).
import { fuelSpec } from '../game/world/fuel.js';   // v0.8 LIT
import { w10PeekSub } from './w10ui.js';   // v0.9.7 W10-SHIP
import { h, icon, onTap } from './kit.js';
import { defThumb, itemThumb } from './thumbs.js';
import { t, t as $t } from './strings.js';
import { W, PLANE, TER, TER_FLOOR, TER_NAMES, TER_MINEABLE, TER_WATER, DESIG, idx } from '../game/core/grid.js';
import { hiddenAt } from '../game/tools/pick.js';
import { def, all, structDef, hasFlag } from '../game/core/content.js';
import { FIX, WORK_IDS } from '../game/core/schema.js';
import { isTreeCode } from '../game/world/defs.js';
import { roomAt, roomSize } from '../game/tools/copy.js';
import { floorDefOf } from '../game/core/apply.js';
import { oreAtTile, oreTitle, oreUse } from './ores.js';   // v0.9.8 ORE
import { jobText } from './colonistui.js';
import { roleName, openRolePicker } from './rolesui.js';
import { zoneLabel, zoneFillText, presetOf } from './zonesui.js';
import { defIcon } from './architect.js';
import { billText } from './billsui.js';
import { openSubjectSheet } from './sheet.js';
import { threatPeek, draftAll } from './threatui.js';
import { roomInfo } from '../game/world/rooms.js';
import { gateMode, mechState, linksOf } from '../game/world/mechanisms.js';
import { WORK_IDS as WIDS } from '../game/core/schema.js';
import { stairDirs } from '../game/tools/levels.js';
import { removeTarget } from '../game/world/vertical.js';
import { vdigAt, VD } from '../game/work/vdig.js';
import { levelName } from './levels.js';
import { waterAt } from '../game/world/fluids2.js';
import { tavPeek } from './tavernui.js';
import { FISH_TOOL } from './fishui.js';   // v0.8 FSH
import { fish2On } from '../game/work/fishing.js';
import { linkActs, mechLine } from './linkui.js';
import { mechPeek } from './mechui.js';   // v0.10.1 MUI
import { airPeek, pipePeek, pipeAct } from './flowui.js';   // v0.10.2 FUI
import { stateBody, foeStates, personBody, engineAct, engineBody, mixItemName, mixThumb, mixBillStatus, mixJobText } from './alchui.js';   // v0.10.3 AUI: mixtures
import { shutBy } from '../game/work/shutin.js';   // v0.10.3 SAFE: a piece that would shut someone in waits
import { shutInPeople } from '../game/work/escape.js';
import { billHeld, pieceHeld } from '../game/work/needfirst.js';
import { causeWords } from '../game/colony/chronicle.js';
import { TICKS_PER_HOUR } from '../game/core/time.js';
import { inStockpile } from '../game/work/items.js';
import { footprint } from '../game/world/power.js';
import { graveReady } from '../game/people/death.js';
import { moodPeek } from './moodui.js';   // v0.8 NOB: the strange mood line and card
import { engravePeek } from './engraveui.js';   // v0.8 ENG: the engraving's words
/** v0.9.1: the engraving's words, clamped to two lines (one in short landscape); a tap shows them all (and the full text). */
function engDesc(eng) {
  const d = h('div.ec-eng2-desc', { text: eng.text, title: eng.full || eng.text, tabindex: '0', 'aria-expanded': 'false' });
  onTap(d, () => {
    const open = !d.classList.contains('ec-open');
    d.classList.toggle('ec-open', open);
    d.textContent = open ? eng.full || eng.text : eng.text;
    d.setAttribute('aria-expanded', open ? 'true' : 'false');
    const card = d.closest('.ec-peek');
    if (card) card.classList.toggle('ec-eng2-open', open);   // the card grows to hold the words (short landscape too)
  });
  // the tap reads the words; it does not open the tile's sheet (the name plate's tap)
  for (const ev of ['pointerdown', 'pointerup', 'click']) d.addEventListener(ev, (e) => e.stopPropagation());
  return d;
}
import { engrave2On } from '../game/work/engrave.js';   // v0.8 ENG
import { ux2On } from './explain.js';   // v0.9.7 UX
import { peekLine } from './inspect.js';   // v0.9.7 UX
const s0 = (ctx) => ctx.s;
import { wsh2PeekSub } from './workshop2ui.js';   // v0.9 WSH: a furniture's quality, maker and wear

/** "Bedroom, Fine" for the room at tile i (B's roomInfo), or null. */
export function roomWord(s, i) {
  const rid = s.rt.room ? s.rt.room[i] : 0;
  if (!rid) return null;
  let inf = null; try { inf = roomInfo(s, rid); } catch (_) { inf = null; }
  if (!inf) return null;
  const r = def('room', inf.role), t = def('roomTier', inf.tier);
  return `${r ? r.name : inf.role}, ${t ? t.name : inf.tier}`;
}
const burning = (s, i) => { const f = s.colony.world && s.colony.world.fire; return !!f && f.some((e) => e[0] === i); };
/** Has it bills to set? A wheel someone walks or a boiler someone tends has none, only details. */
const hasBills = (d) => !!d.workbench && !d.workbench.workplace;
const GATE_WORD = [$t('peek.closed'), $t('peek.heldOpen'), $t('peek.locked')];

const MAT = (m) => (m ? (def('material', m) || { name: m }).name : '');
const ITEM = (k) => (def('item', k) || { name: k }).name;
import { remaining, needFilter } from '../game/work/construct.js';
import { frameWhy, billWhy, needName, cutOff } from './why.js';
/** The zone whose Delete was tapped once: a second tap takes it away (its settings go with it, and nothing brings them back). */
let delAsked = -1;
const QUALITY = [$t('peek.awful'), $t('peek.plain'), $t('peek.fine'), $t('peek.superior'), $t('peek.masterwork'), $t('peek.legendary'), $t('peek.legendary')];

/** "Granite wall", "Wooden door", "Mason's bench": the material leads only for walls, doors and floors. */
export function bldName(b, d) {
  if (!b.mat || d.cat !== 'walls' || d.kind === 'furniture') return d.name;
  const m = b.mat === 'wood' ? $t('peek.wooden') : MAT(b.mat);
  return `${m} ${d.name.charAt(0).toLowerCase()}${d.name.slice(1)}`;
}

/** v0.10.3 SAFE: 'Would shut Wren in': the builders wait until they are out ('' when the piece shuts nobody in). */
export function shutWord(s, b) {
  const r = shutBy(s, b);
  // one living alone may close the last gap from the hold's side: the builder walks round (shutin.js)
  if (!r || !r.who.length) return '';
  const col = r.who.filter((w) => w.kind === 'col'), builder = s.col.find((c) => c.job && c.job.type === 'construct' && c.job.toils.some((q) => q.b === b.id));
  if (builder && col.length === r.who.length && col.every((w) => w.id === builder.id)) return '';
  const name = r.who[0].name.split(' ')[0];
  return r.who.length === 1 ? $t('safe.wouldShut', { name }) : $t('safe.wouldShutMany', { name, n: r.who.length - 1 });
}
/** A planned piece nobody can get to: its tile is under water too deep to stand in (4 of 7), and so is every floor beside it. */
function drowned(s, b) {
  const i = idx(b.x, b.y) + (b.z | 0) * PLANE, deep = (j) => waterAt(s, j).depth >= 4;
  return deep(i) && [1, -1, W, -W].every((d) => deep(i + d) || !TER_FLOOR[s.L.terrain[i + d]]);
}
/** Building status line: blueprint needs, frame, deconstruct mark, or the current bill. */
export function buildingStatus(s, b) {
  if (b.st === 'bp' || b.st === 'frame') {
    if (drowned(s, b)) return $t('peek.drowned');
    if (cutOff(s, b)) return $t('peek.cutOff');
    const need = b.need || {};
    // v0.9.6: what is left by need key (got is kept by kind: 'ingot:iron' counts the ingots delivered, construct.js gotFor)
    const open = Object.keys(need).sort().filter((k) => remaining(b, k) > 0);
    const left = open.map((k) => `${remaining(b, k)} ${needName(needFilter(k, b), remaining(b, k))}`);
    if (!left.length) return shutWord(s, b) || (b.st === 'frame' ? $t('peek.beingBuilt') : $t('peek.blueprintReadyToBuild'));
    const held = pieceHeld(s, b);   // v0.10.3 SAFE: decoration waits while beds, doors and stores are short of it
    if (held) return $t('safe.pieceHeld', { what: needName(held.f, 2) });
    const w = frameWhy(s, b);
    const v = { v1: left.join(', '), v2: w ? $t('why.peekShort') : madeWhere(s, open.map((k) => k.split(':')[0])) };
    return b.st === 'frame' ? $t('why.frameNeeds', v) : $t('peek.blueprintNeeds', v);
  }
  if (b.dcon) return $t('peek.markedToTakeDown');
  const d = structDef(b.def);
  if (d && d.workbench) {
    const bl = b.bills.find((x) => !x.paused);
    if (!bl) return d.workbench.workplace ? $t('peek.built') : $t('peek.noBills');   // a study, a quarry: no bills there
    { const m = mixBillStatus(s, bl); if (m) return m; }   // v0.10.3 AUI: 'Flask of healing water: 2 batches, 4 in all'
    const w = b.st === 'done' ? billWhy(s, b, bl) : null;   // v0.9.6: a bill that cannot start says what it waits for
    const held = b.st === 'done' && !w ? billHeld(s, b, b.bills.indexOf(bl)) : null;   // v0.10.3 SAFE
    if (held) return `${(def('recipe', bl.recipe) || { name: bl.recipe }).name}: ${$t('safe.billHeld', { what: needName(held.f, 2) })}`;
    return `${(def('recipe', bl.recipe) || { name: bl.recipe }).name}: ${w ? $t('why.shortWaits', { what: needName(w.f, w.n) }) : billText(s, bl)}`;
  }
  if (b.owner !== null && b.owner !== undefined) { const c = s.col.find((x) => x.id === b.owner); if (c) return $t('peek.owner', { name: c.name }); }
  // walls, doors and floors already name their material ("Wooden wall")
  return b.mat && !(d && d.cat === 'walls' && d.kind !== 'furniture') ? MAT(b.mat) : $t('peek.built');
}

const RAW_HINT = { stone: $t('peek.mineSomeRock'), wood: $t('peek.chopSomeTrees') };
/**
 * Where a missing item comes from: raw stone or wood with no stack on the map ("mine some rock"), or
 * furniture no finished bench makes yet (D8 auto-bills: " · build a Carpenter's bench"), so a stamped
 * bed or a bench frame never waits silently.
 */
function madeWhere(s, kinds) {
  for (const k of kinds) {
    // a raw material with no stack anywhere on the map: say where it comes from
    if (RAW_HINT[k]) { if (!s.items.some((it) => it && it.k === k && !it.f)) return ` · ${RAW_HINT[k]}`; continue; }
    if (!def('item', k) || k === 'block') continue;
    const benches = [];
    for (const r of all('recipe')) if (r.out && r.out.some((o) => o.k === k)) for (const bn of r.bench || []) if (!benches.includes(bn)) benches.push(bn);
    if (!benches.length) continue;
    if (s.bld.some((x) => x && x.st === 'done' && benches.includes(x.def))) continue;
    return $t('peek.buildA', { v1: (structDef(benches[0]) || { name: benches[0] }).name });
  }
  return '';
}

/** A colonist who could take a prioritised job: the selected one, else the nearest able. */
function nearestCol(s, x, y) {
  let best = null, bd = Infinity;
  for (const c of s.col) { if (c.drafted || c.hp.dead || c.hp.down) continue; const d = (c.x - x) ** 2 + (c.y - y) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}

/** The colonist's job line; an idle colonist names the role that has no work ("Idle: no Builder work", 11 item 4). */
export function peekJob(c) {
  const mj = mixJobText(c); if (mj) return mj;   // v0.10.3 AUI: 'Bringing a potion', 'Cannot act'
  const t = jobText(c);
  if (t !== 'Idle: no role work' || !c.role || !c.role[0] || c.custom) return t;
  const r = roleName(c.role[0]);
  return r === 'None' ? t : $t('peek.idleNoWork', { r });
}
/**
 * The peek card for a selection (W1.4, EMBERCROWN-WORLD.md 8.4 and 8.6): the head carries a chevron button
 * ("Open >") that opens the full sheet, so the way in is visible (a tap on the name plate still opens it, a
 * swipe up too). A raid or a drafted group has no full sheet: no chevron.
 */
export function peekContent(ctx, sel) {
  const c = peekBody(ctx, sel);
  if (!c || !c.head || sel.kind === 'raid' || sel.kind === 'drafted') return c;
  const open = h('button.ec-peek-open', { type: 'button', 'data-act': 'peek-open', 'aria-label': t('peek.openFull') }, h('span.ec-peek-open-t', { text: t('peek.open') }), h('span', { html: icon('chev') }));
  onTap(open, () => openSubjectSheet(ctx, sel));
  c.head.append(open);
  // v0.9.7 UX (UX2): the tile's temperature, air and water end the line under the name, which may take two (tap and hold for the full card)
  if (ux2On() && sel.kind !== 'colonist' && sel.kind !== 'animal') {
    const i = sel.tile !== undefined ? sel.tile : sel.kind === 'building' && s0(ctx).bld[sel.id] ? idx(s0(ctx).bld[sel.id].x, s0(ctx).bld[sel.id].y, s0(ctx).bld[sel.id].z | 0) : -1;
    const ln = i >= 0 ? peekLine(ctx.s, i) : '';
    const sub = ln && !c.body ? c.head.querySelector('.ec-peek-sub') : null;
    if (sub) { sub.classList.add('ec-ux2-peekline'); if (!c.head.querySelector('.ec-alch-name')) sub.textContent += ' · ' + ln.replace(/ /g, '\u00a0'); }   // a mixture's own name may take two lines
  }
  return c;
}
// ---- v0.10.3 SAFE (nobody shut in) ----
const hoursWord = (n) => $t('safe.hours', { n: Math.max(1, n) });
let askedFor = { id: -1, at: 0 };   // the sim's answer comes a moment later (it runs in a worker, and may be paused)
const askedNow = (id) => askedFor.id === id && Date.now() - askedFor.at < 8000;
function rescue(ctx, c) {
  askedFor = { id: c.id, at: Date.now() };
  const r = ctx.send({ t: 'rescue', colId: c.id }, $t('safe.ordered', { name: c.name.split(' ')[0] }));
  return r;
}
function peekBody(ctx, sel) {
  const s = ctx.s;
  if (sel.kind === 'raid' || sel.kind === 'drafted') {
    const c = threatPeek(ctx, sel);
    if (c && sel.kind === 'raid') { const w = foeStates(s, sel); if (w && !c.body) c.body = w; }   // v0.10.3 AUI: 'Raider: turned into a hare, 40 min left'
    return c;
  }
  if (sel.kind === 'colonist') {
    const c = s.col.find((x) => x.id === sel.id);
    if (!c) return null;
    if (c.hp && c.hp.dead) {
      // the dead: no mood, no orders; how they died, and the full sheet for the rest (H-ui 6)
      const head = h('div.ec-peek-head', null, ctx.portrait(c),
        h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: c.name })),
          h('div.ec-peek-sub', { text: $t('peek.deadOf', { cause: causeWords(c.hp.cause) }) })));
      return { head, acts: [] };
    }
    const mood = Math.round(c.mood / FIX);
    const job = c.hp.dead || c.drafted || !c.role[0] ? peekJob(c) : `${roleName(c.role[0])} · ${peekJob(c)}`;   // the role stands on the job line: the name keeps its whole row
    const body = personBody(ctx, c);   // v0.10.3 AUI: asleep, frozen, turned into a hare; Throw and Drink
    const mp = moodPeek(ctx, c.id);   // v0.8 NOB (NOBLES2): the mood line replaces the job line, its card the third action
    const head = h('div.ec-peek-head', null, ctx.portrait(c),
      h('div.ec-peek-txt', null,
        h('div.ec-peek-name', null, h('b', { text: c.name })),
        h('div.ec-peek-sub' + (mp ? '.ec-mood-sub' : ''), { text: ctx.deep ? `${mp ? mp.line : job} · ${levelName(c.z | 0)}` : mp ? mp.line : job }),   // v0.8 W3-SHIP: built with the mood line (no DOM query)
        h('div.ec-moodbar.' + (mood < 25 ? 'bad' : mood < 45 ? 'warn' : 'good'), { role: 'meter', 'aria-label': $t('peek.mood'), 'aria-valuenow': String(mood), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: { width: mood + '%' } }))));
    // v0.10.3 SAFE: someone cut off from the hold: how long, and the one button that gets them out (work/escape.js)
    const cut = c.hp.dead ? null : shutInPeople(s).find((x) => x.id === c.id) || null;
    if (cut) {
      if (askedNow(c.id)) cut.ordered = true;
      const sub = head.querySelector('.ec-peek-sub');
      if (sub) sub.textContent = $t(cut.out ? 'safe.lineOut' : cut.ordered ? 'safe.lineHelp' : cut.wet ? 'safe.lineWet' : 'safe.line', { h: hoursWord(cut.hours) });   // t-keys: safe.line safe.lineOut safe.lineHelp safe.lineWet
      if (!cut.ordered && !c.drafted) return { head, body, acts: [
        [$t('safe.getOut'), () => rescue(ctx, c), 'rescue'],
        [$t('peek.draft'), () => ctx.send({ t: 'draft', colIds: [c.id], on: true }, $t('peek.draftedTapTheGround')), 'draft', !!c.hp.down],
        [$t('peek.role'), () => openRolePicker(ctx, c, 'primary'), 'role'],
      ] };
    }
    if (c.drafted) {
      // drafted (9.5, 10.2): tap the ground to move, a hostile to attack; Hold strikes what comes
      return { head, body, acts: [
        [$t('peek.undraft'), () => ctx.send({ t: 'draft', colIds: [c.id], on: false }, $t('peek.backToWork')), 'draft'],
        [$t('peek.hold'), () => ctx.send({ t: 'order', colIds: [c.id], kind: 'hold' }, $t('peek.holdingStrikesWhatComes')), 'hold'],
        [$t('peek.draftAll'), () => draftAll(ctx), 'draft-all'],
      ] };
    }
    return { head, body, acts: [
      [c.hp.down ? $t('peek.downed') : $t('peek.draft'), () => (c.hp.down ? ctx.toast($t('peek.isDownSomeoneWith', { v1: c.name.split(' ')[0] })) : ctx.send({ t: 'draft', colIds: [c.id], on: true }, $t('peek.draftedTapTheGround'))), 'draft', !!c.hp.down],
      [$t('peek.role'), () => openRolePicker(ctx, c, 'primary'), 'role'],
      mp ? mp.act : [$t('peek.prioritise'), () => ctx.toast($t('peek.longPressAJob', { v1: c.name.split(' ')[0] })), 'prioritise'],
    ] };
  }
  if (sel.kind === 'building') {
    const b = s.bld[sel.id];
    if (!b) return null;
    const d = structDef(b.def) || { name: b.def };
    const rid = roomAt(s, idx(b.x, b.y, b.z | 0));
    let sub = buildingStatus(s, b);
    if (b.st === 'done' && hasFlag(d, 'door') && (hasFlag(d, 'lockable') || b.link !== null)) { try { sub = `${GATE_WORD[gateMode(s, b)] || $t('peek.closed')}${b.link !== null && b.link !== undefined ? $t('peek.linkedToALever') : ''}`; } catch (_) { /* before Stage 2 */ } }
    // W0.3: the raising bridge (raised while its lever holds it locked) and the floodgate (shut unless held open)
    if (b.st === 'done' && (hasFlag(d, 'liftbridge') || hasFlag(d, 'floodgate'))) {
      try {
        const m = gateMode(s, b), lk = b.link !== null && b.link !== undefined ? $t('peek.onALever') : $t('peek.noLever');
        sub = (hasFlag(d, 'liftbridge') ? (m === 2 ? $t('peek.raisedChannelSealed') : $t('peek.loweredWaterPasses')) : (m === 1 ? $t('peek.openWaterFlows') : $t('peek.shutHoldsWater'))) + lk;
      } catch (_) { /* before Stage 2 */ }
    }
    if (b.st === 'done' && (hasFlag(d, 'lever') || hasFlag(d, 'plate'))) { try { const n = linksOf(s, b.id).length; const m = mechState(s, b.id); sub = $t('peek.linked', { n, v1: hasFlag(d, 'lever') ? $t('peek.holdsThem', { v1: (GATE_WORD[m] || 'closed').toLowerCase() }) : '' }); } catch (_) { /* before Stage 2 */ } }
    // C9.6: a counter's number, a timer's hours, a rod line's source, and how many each drives
    { let ml = null; try { ml = mechLine(s, b); } catch (_) { ml = null; } if (ml) sub = ml; }
    // a fuelled fire (a Great fire, a brazier: v0.6.2, no Hearth): its fuel first, since the fires advice opens this card
    if (b.st === 'done' && d.light && fuelSpec(b)) {   // v0.8 LIT: no fuel line for a light that needs none
      const f = b.fuel | 0;
      sub = f <= 0 ? $t('peek.fuelOut') : $t('peek.fuelFor', { hours: Math.floor(f / TICKS_PER_HOUR) });
    }
    if (burning(s, idx(b.x, b.y, b.z | 0))) sub = $t('peek.onFire') + sub;
    { const w2 = wsh2PeekSub(s, b, d); if (w2) sub = `${w2} · ${sub}`; }   // v0.9 WSH (WORKSHOP2 only)
    { const w10 = w10PeekSub(s, b); if (w10) sub = `${w10} · ${sub}`; }   // v0.9.7: a fire's mode, a pump's flow
    const rw = b.st === 'done' && !hasFlag(d, 'wall') && !hasFlag(d, 'door') ? roomWord(s, idx(b.x, b.y, b.z | 0)) : null;
    if (rw) sub = `${sub} · ${rw}`;
    const tv = rw ? tavPeek(ctx, rid) : null;   // T.5: a tavern's room: its name and Open (or Make tavern)
    if (tv && tv.sub) sub = `${sub} · ${tv.sub}`;
    const bth = defThumb(d, 40, b.mat);
    const head = h('div.ec-peek-head', null, bth ? h('span.ec-peek-ic.ec-peek-art', null, bth) : h('span.ec-peek-ic', { html: icon(defIcon(d)) }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: bldName(b, d) })), h('div.ec-peek-sub', { text: sub })));
    const acts = [];
    if (b.st !== 'done') acts.push([$t('peek.cancel'), () => { ctx.send({ t: 'deconstruct', ids: [b.id] }, $t('peek.blueprintRemoved')); ctx.closePeek(); }, 'cancel-bp']);
    if (hasBills(d)) acts.push([$t('peek.bills'), () => openSubjectSheet(ctx, sel, $t('peek.bills')), 'bills']);
    if (b.st === 'done') {
      const up = upgradeAct(ctx, b, d);
      if (up) acts.push([...up, 'upgrade']);
      acts.push([...takeDownAct(ctx, b), 'takedown']);
    }
    if (tv && tv.sub) acts.unshift(tv.act);
    else if (rid) acts.push([$t('peek.copyRoom'), () => copyRoom(ctx, rid), 'copy']);
    // C9.6: a finished lever, plate, rod line, timer or counter: Link (tap targets on the map), then Pull or Set
    const la = linkActs(ctx, b);
    // v0.10.1 MUI: a machine reads as one sentence with its controls, says what is wrong and has the one fix
    { let m2 = null; try { m2 = mechPeek(ctx, b, [...la, ...acts]); } catch (_) { m2 = null; } if (m2) { if (m2.sub) head.querySelector('.ec-peek-sub').textContent = m2.sub; return { head, body: m2.body, acts: m2.acts }; } }
    { const ea = engineAct(ctx, b); if (ea) return { head, body: engineBody(ctx, b), acts: [ea, ...acts].slice(0, 3) }; }   // v0.10.3 AUI: a siege engine's Load first
    if (la.length) return { head, acts: [...la, ...acts].slice(0, 3) };
    return { head, acts: acts.slice(0, 3) };
  }
  if (sel.kind === 'animal') {
    const a = s.anim.find((x) => x.id === sel.id);
    if (!a) return null;
    const d = def('animal', a.kind) || { name: a.kind };
    const hunting = a.st && a.st.mode === 'manhunt';
    const head = h('div.ec-peek-head', null, h('span.ec-peek-ic' + (hunting ? '.bad' : ''), { html: icon(hunting ? 'sword' : 'pop') }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: a.name || d.name })), h('div.ec-peek-sub', { text: hunting ? $t('peek.huntingPeopleDraftAnd') : a.tame ? $t('peek.tame', { v1: a.pen !== null ? $t('peek.inAPen') : $t('peek.noPen') }) : $t('peek.wild') })));
    const order = (work, verb) => {
      const k = WIDS.indexOf('animals');
      const pick = s.col.filter((c) => !c.drafted && !c.hp.dead && !c.hp.down && c.prio[k] > 0).sort((p, q) => ((p.x - a.x) ** 2 + (p.y - a.y) ** 2) - ((q.x - a.x) ** 2 + (q.y - a.y) ** 2))[0];
      if (!pick) { ctx.toast($t('peek.nobodyDoesAnimalWork')); return; }
      ctx.send({ t: 'prioritise', colId: pick.id, target: { id: a.id, kind: 'anim' }, work }, $t('peek.willIt', { v1: pick.name.split(' ')[0], verb }));
    };
    if (a.tame) return { head, acts: [[$t('peek.locate'), () => ctx.centerOn(a.x, a.y), 'locate'], [$t('peek.close'), () => ctx.closePeek(), 'close-peek']] };
    return { head, acts: [
      [$t('peek.hunt'), () => order('animals', 'hunt'), 'hunt'],
      [$t('peek.tame2'), () => order('animals', 'tame'), 'tame', hunting],
    ] };
  }
  if (sel.kind === 'item') {
    const it = s.items[sel.id];
    if (!it) return null;
    if (it.k === 'corpse' && it.name) {   // one of ours: who lies here, and the grave they wait for
      const head = h('div.ec-peek-head', null, h('span.ec-peek-ic', { html: icon('skull') }), h('div.ec-peek-txt', null,
        h('div.ec-peek-name', null, h('b', { text: $t('peek.bodyOf', { name: it.name }) })), h('div.ec-peek-sub', { text: $t('peek.body.' + graveReady(s)) })));   // t-keys: peek.body.0 peek.body.1 peek.body.2
      return { head, acts: [
        [$t('peek.buildGrave'), () => ctx.startTool({ kind: 'place', def: 'grave' }), 'build-grave'],
        [$t('peek.locate'), () => ctx.centerOn((it.x + 0.5) * 32, (it.y + 0.5) * 32), 'locate'],
      ] };
    }
    const mix = mixItemName(it.k, it.m), ith = (mix && mixThumb(it.k, it.m, 32)) || itemThumb(def('item', it.k), 36, it.m);   // v0.10.3 AUI
    const head = h('div.ec-peek-head', null, ith ? h('span.ec-peek-ic.ec-peek-art', null, ith) : h('span.ec-peek-ic', { html: icon(it.k === 'wood' ? 'wood' : it.k === 'stone' || it.k === 'block' ? 'stone' : 'crate') }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name' + (mix ? '.ec-alch-name' : ''), null, h('b', { text: mix ? `${mix} x${it.n}` : `${it.m && def('material', it.m) && MAT(it.m).toLowerCase() !== ITEM(it.k).toLowerCase() ? MAT(it.m) + ' ' : ''}${ITEM(it.k).toLowerCase()} x${it.n}`.replace(/^./, (x) => x.toUpperCase()) })),
        h('div.ec-peek-sub', { text: `${it.f ? $t('peek.forbidden') : inStockpile(s, idx(it.x, it.y, it.z | 0)) ? $t('peek.inAStockpile') : $t('peek.onTheGround')}${it.q !== 1 && def('item', it.k) && (def('item', it.k).tags || []).includes('unique') ? ' · ' + QUALITY[it.q] : ''}` })));
    return { head, acts: [
      [it.f ? $t('peek.allow') : $t('peek.forbid'), () => ctx.send({ t: 'forbid', ids: [it.id], on: !it.f }, it.f ? $t('peek.allowed') : $t('peek.forbiddenNobodyTouchesIt')), 'forbid'],
      [$t('peek.haulNow'), () => haulNow(ctx, it), 'haul', it.f],
      [$t('peek.locate'), () => ctx.centerOn((it.x + 0.5) * 32, (it.y + 0.5) * 32), 'locate'],
    ] };
  }
  if (sel.kind === 'zone') {
    const z = s.zones.find((x) => x.id === sel.id);
    if (!z) return null;
    const head = h('div.ec-peek-head', null, h('span.ec-peek-ic', { html: icon(z.type === 'grow' ? 'farm' : z.type === 'pen' ? 'gate' : z.type === 'home' ? 'flame' : 'crate') }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: z.name })), h('div.ec-peek-sub', { text: [zoneFillText(s, z), zoneLabel(z)].filter(Boolean).join(' · ') })));
    return { head, acts: [
      [z.type === 'grow' ? $t('peek.crop') : z.type === 'pen' ? $t('peek.animals') : z.type === 'home' ? $t('peek.details') : $t('peek.preset'), () => openSubjectSheet(ctx, sel), 'preset'],
      [$t('peek.expand'), () => ctx.startTool({ kind: 'zone', op: 'expand', zoneId: z.id }), 'expand'],
      ['Delete', () => { if (delAsked !== z.id) { delAsked = z.id; ctx.toast($t('peek.deleteAsk', { name: z.name })); return; } delAsked = -1; ctx.send({ t: 'zone', op: 'delete', zoneId: z.id }, $t('peek.deleted', { name: z.name })); ctx.closePeek(); }, 'delete-zone'],
    ] };
  }
  // tile
  if (!hiddenAt(s, sel.tile)) { let fp = null; try { fp = airPeek(ctx, sel.tile) || pipePeek(ctx, sel.tile); } catch (_) { fp = null; } if (fp) return fp; }   // v0.10.2 FUI: a room's air, a pipe
  const i = sel.tile, hid = hiddenAt(s, i), t = hid ? TER.ROCK : s.L.terrain[i];   // what nobody has seen reads as rock
  const mat = s.L.mat[i];
  const rock = TER_MINEABLE[t] === 1;
  const tree = isTreeCode(s.L.plant[i]);
  const rid = hid ? 0 : roomAt(s, i);
  const sub = [];
  if (s.L.desig[i] & DESIG.MINE) sub.push($t('peek.markedForMining'));
  if (s.L.desig[i] & DESIG.CHOP) sub.push($t('peek.markedToChop'));
  // v0.5.0.1: a stair or ramp (or the down stair or ramp top over one) can be removed
  const rmU = ctx.deep ? removeTarget(s, i) : -1, rmMarked = rmU >= 0 && vdigAt(s, rmU) === VD.REMOVE;
  if (rmMarked) sub.push($t('peek.markedToRemove'));
  if (burning(s, i)) sub.unshift($t('peek.onFire2'));
  if (rid) { const rw = roomWord(s, i); sub.push(rw ? $t('peek.tiles', { rw, v1: roomSize(s, rid) }) : $t('peek.roomOfTiles', { v1: roomSize(s, rid) })); }
  const tv = rid ? tavPeek(ctx, rid) : null;   // T.5: "The Banked Coal, Wayhouse, 3 guests" and Open, or Make tavern
  if (tv && tv.sub) sub.unshift(tv.sub);
  const fd = s.L.floor[i] ? floorDefOf(s.L.floor[i]) : null;
  const oreN = rock ? oreAtTile(s, i) : null;   // v0.9.8 ORE: a known ore or gem names itself and says what it is for
  if (oreN) sub.unshift(oreUse(oreN));
  const name = tree ? $t('peek.tree') : fd ? fd.name : oreN ? oreTitle(oreN) : TER_NAMES[t];
  const eng = engrave2On() ? engravePeek(s, i) : null;   // v0.8 ENG: "Engraved wall, Fine" as the name and the engraving's words under it
  if (eng && !eng.text) sub.unshift(eng.sub);
  const head = h('div.ec-peek-head', null, h('span.ec-peek-ic', { html: icon(rock ? 'stone' : tree ? 'axe' : 'region') }),
    h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: eng && eng.text ? (eng.noun || eng.sub) : name })),
      eng && eng.text ? engDesc(eng.noun && eng.q ? { ...eng, text: $t('eng2.peek.qWords', { q: eng.q, words: eng.text }) } : eng) : h('div.ec-peek-sub', { text: sub.length ? sub.join(' · ') : $t('peek.tile', { x: sel.x, y: sel.y }) })));
  const one = { x0: sel.x, y0: sel.y, x1: sel.x, y1: sel.y };
  if (ctx.deep) one.z = ctx.z();
  const acts = [];
  if (ctx.deep) {   // a stair or ramp: Go up / Go down, and the view follows (4.2)
    const dirs = stairDirs(s, i), z0 = ctx.z();
    if (dirs.up) acts.push([$t('peek.goUp'), () => ctx.setLevel(z0 + 1), 'go-up']);
    if (dirs.down) acts.push([$t('peek.goDown'), () => ctx.setLevel(z0 - 1), 'go-down']);
    if (rmU >= 0) acts.push([rmMarked ? $t('peek.unmark') : $t('peek.removeStair'), () => ctx.send({ t: 'designate', kind: 'removestairs', rect: one, add: !rmMarked }, rmMarked ? $t('peek.removeMarkCleared') : $t('peek.markedToRemove2')), 'remove-stair']);
  }
  if (rock) {
    const marked = (s.L.desig[i] & DESIG.MINE) !== 0;
    acts.push([marked ? $t('peek.unmark') : $t('peek.mine'), () => ctx.send({ t: 'designate', kind: 'mine', rect: one, add: !marked }, marked ? $t('peek.miningMarkRemoved') : $t('peek.markedForMining2')), 'mine']);
    acts.push([$t('peek.carveHall'), () => ctx.startTool({ kind: 'carve' }), 'carve']);
  } else if (tree) {
    const marked = (s.L.desig[i] & DESIG.CHOP) !== 0;
    acts.push([marked ? $t('peek.unmark') : $t('peek.chop'), () => ctx.send({ t: 'designate', kind: 'chop', rect: one, add: !marked }, marked ? $t('peek.chopMarkRemoved') : $t('peek.markedToChop2')), 'chop']);
    acts.push([$t('peek.build'), () => ctx.openPanel('build'), 'build']);
  } else {
    acts.push([$t('peek.build'), () => ctx.openPanel('build'), 'build']);
    if (TER_WATER[t] !== 1) acts.push([$t('peek.stockpile'), () => ctx.startTool({ kind: 'zone', op: 'new', preset: 'all' }), 'stockpile']);
    else if (fish2On()) acts.push([$t('fsh2.card'), () => ctx.startTool(FISH_TOOL), 'fish']);
  }
  if (tv) acts.unshift(tv.act);
  { const pa = pipeAct(ctx, i); if (pa) acts.unshift(pa); }   // v0.10.2 FUI: a pipe under this floor
  if (rid) acts.push([$t('peek.copyRoom'), () => copyRoom(ctx, rid), 'copy']);
  else acts.push([$t('peek.close'), () => ctx.closePeek(), 'close-peek']);
  return { head, acts: acts.slice(0, 3) };
}

/** [label, fn]: the next level of a finished building; null when it has none. */
function upgradeAct(ctx, b, d) {
  const lv = d.levels && d.levels[(b.lvl | 0) - 1];
  return lv ? [$t('peek.upgrade'), () => ctx.send({ t: 'upgrade', bId: b.id }, $t('peek.plannedBuildersBringWhat', { v1: lv.name || d.name + ' upgrade' }))] : null;
}
/** [label, fn]: mark a finished building to be taken down, or clear the mark. */
function takeDownAct(ctx, b) {
  if (!b.dcon) return [$t('peek.takeDown'), () => ctx.send({ t: 'deconstruct', ids: [b.id] }, $t('peek.takeDownMarked'))];
  const [x0, y0, x1, y1] = footprint(b);
  return [$t('peek.keep'), () => ctx.send({ t: 'cancelRect', rect: { x0, y0, x1, y1, z: b.z | 0 }, kinds: ['bp'] }, $t('peek.keepSaid'))];
}

/** Copy a room as a template (10.11) and say where to paste it. */
export function copyRoom(ctx, rid) {
  if (!rid) { ctx.toast($t('peek.selectAWallDoor')); return null; }
  // v0.8.5: the template id comes with the applied result (in the worker, a patch later)
  return ctx.send({ t: 'copyRoom', roomId: rid }, null, false, (r) => {
    if (!r || !r.ok) return;
    // straight into pasting (10.11: paste at the finger); later pastes come from Build > Rooms
    if (ctx.startTool && r.templateId !== undefined) { ctx.startTool({ kind: 'paste', templateId: r.templateId }); ctx.toast($t('peek.roomCopiedTapWhere')); }
    else ctx.toast($t('peek.roomCopiedPasteIt'));
  });
}

/** Haul now: the nearest able colonist hauls this stack first (prioritise haul). */
function haulNow(ctx, it) {
  const s = ctx.s;
  const sel = ctx.ui.sel;
  const pick = (ctx.prevColonist && s.col.find((c) => c.id === ctx.prevColonist)) || nearestCol(s, (it.x + 0.5) * 32, (it.y + 0.5) * 32);
  if (!pick) { ctx.toast($t('peek.nobodyCanHaulRight')); return; }
  void sel;
  ctx.send({ t: 'prioritise', colId: pick.id, target: { id: it.id, kind: 'item' }, work: 'haul' }, $t('peek.willHaulItNext', { v1: pick.name.split(' ')[0] }));
}

/**
 * Long-press menu items (10.2). With a colonist selected and a job under the finger: "Prioritise:
 * Mine here" and friends. Otherwise the subject's own menu.
 */
export function contextItems(ctx, target, colSel) {
  const s = ctx.s, out = [];
  const col = colSel ? s.col.find((c) => c.id === colSel) : null;
  if (target.kind === 'colonist') {
    const c = s.col.find((x) => x.id === target.id);
    if (!c) return out;
    out.push([c.drafted ? $t('peek.undraft') : $t('peek.draft'), () => ctx.send({ t: 'draft', colIds: [c.id], on: !c.drafted }), 'ctx-draft']);
    out.push(['Prioritise...', () => { ctx.select({ kind: 'colonist', id: c.id }); ctx.toast($t('peek.nowLongPressA', { v1: c.name.split(' ')[0] })); }, 'ctx-prioritise']);
    out.push([ctx.following() === c.id ? $t('peek.stopFollowing') : $t('peek.follow'), () => ctx.follow(ctx.following() === c.id ? null : c.id), 'ctx-follow']);
    return out;
  }
  const first = col ? col.name.split(' ')[0] : null;
  const prio = (label, work, tgt) => {
    if (!col) return;
    const k = WORK_IDS.indexOf(work);
    if (col.prio[k] === 0) { out.push([$t('peek.doesNot', { first, v1: label.toLowerCase() }), () => ctx.toast($t('peek.hasThatWorkOff', { first })), 'ctx-off']); return; }
    out.push([$t('peek.prioritiseHere', { label }), () => ctx.send({ t: 'prioritise', colId: col.id, target: tgt, work }, $t('peek.first', { first, v1: label.toLowerCase() })), 'ctx-prio-' + work]);
  };
  if (target.kind === 'building') {
    const b = s.bld[target.id];
    if (!b) return out;
    const d = structDef(b.def);
    if (b.st !== 'done') prio($t('peek.build'), 'build', { id: b.id, kind: 'bld' });
    else if (d && d.workbench) prio($t('peek.craft'), 'craft', { id: b.id, kind: 'bld' });
    const rid = roomAt(s, idx(b.x, b.y, b.z | 0));
    if (rid) out.push([$t('peek.copyRoom'), () => copyRoom(ctx, rid), 'ctx-copy']);
    if (d && hasBills(d) && b.st === 'done') out.push([$t('peek.bills'), () => openSubjectSheet(ctx, { kind: 'building', id: b.id }, $t('peek.bills')), 'ctx-bills']);
    if (b.st === 'done') {
      const up = d && upgradeAct(ctx, b, d);
      if (up) out.push([...up, 'ctx-upgrade']);
      out.push([...takeDownAct(ctx, b), 'ctx-takedown']);
    }
    return out;
  }
  if (target.kind === 'item') {
    const it = s.items[target.id];
    if (!it) return out;
    if (col) prio($t('peek.haul'), 'haul', { id: it.id, kind: 'item' });
    out.push([it.f ? $t('peek.allow') : $t('peek.forbid'), () => ctx.send({ t: 'forbid', ids: [it.id], on: !it.f }), 'ctx-forbid']);
    if (!col) out.push([$t('peek.haulNow'), () => haulNow(ctx, it), 'ctx-haul']);
    return out;
  }
  // a tile
  const i = target.tile;
  if (col && TER_MINEABLE[s.L.terrain[i]]) prio($t('peek.mine'), 'mine', { x: target.x, y: target.y });
  if (col && isTreeCode(s.L.plant[i])) prio($t('peek.chop'), 'chop', { x: target.x, y: target.y });
  if (!col && TER_MINEABLE[s.L.terrain[i]]) out.push([$t('peek.mine'), () => ctx.send({ t: 'designate', kind: 'mine', rect: { x0: target.x, y0: target.y, x1: target.x, y1: target.y, z: (i / PLANE) | 0 }, add: true }, $t('peek.markedForMining2')), 'ctx-mine']);
  const rid = roomAt(s, i);
  if (rid) out.push([$t('peek.copyRoom'), () => copyRoom(ctx, rid), 'ctx-copy']);
  return out;
}



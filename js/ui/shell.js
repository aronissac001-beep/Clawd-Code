// In-game layout shell (owner I; doc 10.1-10.7). The chrome at the 10.1 sizes around a live world
// canvas: top bar (Menu, clock, threat chip, stock chip), colonist rail, alert stack, map button,
// bottom bar (speed button + Build, Orders, Zones, Colony), the tool bar, the peek card and the full
// sheet, the loupe, toasts and the paused frame. Landscape: one top row with the rail inline, a
// vertical rail on the right, cards and sheets as a 320 pt overlay panel.
// The UI never mutates sim state: every change is a command (C3) sent through api.send.
//
// mountShell(root, api) -> shell
//   api.state                the colony (read-only here)
//   api.send(cmd)            -> { ok, reason?, ... }  (applyCommand with the determinism log)
//   api.saveNow()            -> Promise
//   api.exportBlob(id)       -> Promise<{ bytes, filename }>  (Menu > Back up)
//   api.quit()               back to the title (after a save)
//   api.demo                 optional demo data (?debug=1&demo=1): { alerts, threat, stock }
//   api.resumed              true when entered by Continue: the game starts paused with the Dawn Ledger (D4)
//   api.backupColony(id), api.skipBackup(), api.moveToApp(id), api.isStandalone()   A's storage prompts (11.5)
// Stage 1b: threat chip and omen letter (threatui.js), alerts (alerts.js), the Dawn Ledger and Next
// steps (ledger.js), the A2HS and backup prompts and Move to app (cards.js), drafted orders.
// Stage 2: letters with choices, the nemesis and demand cards and the trade sheet (letters.js), the
// full alert list, room outlines while building or with a room selected, the "?" help on every
// panel (help.js), animals as selections, and the auto-pause settings (letters, downed).
// Pieces: architect.js (Build, Orders), zonesui.js, toolbar.js (tool sessions), peek.js, sheet.js
// (subject sheets, Colony, Menu), colonistui.js, rolesui.js, billsui.js.
// Stage 2.9 (EMBERCROWN-FORTRESS.md 1.3, 3.1): no perk picks (an earned perk is a toast, from the
// Chronicle's perk lines), and the fall. When the colony falls (A's checkFall, 'ec2:fallen') the shell
// plays the defeat stinger, opens "The hold has fallen" (ruin.js) and turns into the read-only ruin
// viewer: no Build, Orders, Zones or speed; every command is refused; nothing ticks (tick() is a no-op
// for a fallen colony). The camera, the peek cards and the subject sheets stay, and the bottom bar holds
// Annals, The end, Export and Leave. A colony that has already fallen (View the ruin) opens this way.
// Stage Z1 (EMBERCROWN-FORTRESS.md 4.1-4.5; step E7): on a map with D > 1 the shell mounts the level controls
// (levels.js) and works on the view level (the camera's `level`, UI memory): taps pick on that level only,
// tools send their rectangles with its z, the rail and the alerts carry level badges and jump to the level,
// Follow follows a colonist across levels, the alert stack sits above the capsule and the map button moves to
// the top right (portrait). Long-press Orders reopens the last Orders tool (Recent). A D = 1 colony is unchanged.
import { colonistThumb, FACE } from './thumbs.js';   // v0.8.7: rail portraits
import { SHELL2_ON, openPeople, railMore } from './peopleui.js';
import { openWorld, warmWorld } from './worldui.js';
import { h, clear, onTap, icon, Toaster, sinceTap } from './kit.js';
import { RES_COLORS } from './icons.js';
import { SIZES, isLandscape, measureWorld, plannedWorld, safeInsets, sheetCover, keepVisible, centreFor } from './layout.js';
import { SpeedButton } from './speed.js';
import { Loupe } from './loupe.js';
import { TILE, W, H, D, zS, PLANE, idx } from '../game/core/grid.js';
import { mountLevels, levelWord } from './levels.js';
import { levelText } from '../game/tools/levels.js';
/** A rail portrait's or alert's level badge: the level number ("-3", "+2"), and for the surface a small up mark
 *  instead of a lone "0" that read as a stray count (H-ui 12). */
const lvBadge = (z) => (z === zS
  ? h('span.ec-lvbadge.surf', { html: icon('up'), 'aria-hidden': 'true' })
  : h('span.ec-lvbadge', { text: levelText(z), 'aria-hidden': 'true' }));
import { dayOf, seasonOf, hourOf, minuteOf, clockText, SEASONS, SEASON_NAMES, TPS } from '../game/core/time.js';
import { dayDial, foodGauge, foodStep, syncEra, eraNow } from './era.js';
import { step, BusyThrottle, livingCount } from '../game/core/sim.js';
import { dispatch, on as onEvent } from '../game/core/events.js';
import { causeWords } from '../game/colony/chronicle.js';
import { noteSteam } from '../game/world/fluids.js';   // v0.9.7 W10-SHIP
import { BUS } from '../game/core/bus.js';
import { FIX } from '../game/core/schema.js';
import { pickAt, pickColonist, PICK_ORDER, footRect, hiddenAt } from '../game/tools/pick.js';
import { tileAt } from '../game/tools/rect.js';
import { roomAt } from '../game/tools/copy.js';
import { footprint } from '../game/world/pass.js';
import { SAVE } from '../data/balance.js';
import { foodDaysShown as foodDays } from '../data/advice.js';
import { def } from '../game/core/content.js';
import { Renderer } from '../engine/render/index.js';
import { installFluidRender } from '../engine/render/fluids.js';
import { audio, audioMix } from '../engine/audio.js';
import { Ambience, ambienceBand } from '../engine/audio/ambience.js';
import { bandOfRel } from '../data/levels.js';
let fluidHook = null;
import { Camera } from '../engine/camera.js';
import { Loop, fpsTarget } from '../engine/loop.js';
import { GestureInput } from '../engine/input.js';
import { buildPanel, ordersPanel, STAGE } from './architect.js';
import { zonesPanel } from './zonesui.js';
import { createTool } from './toolbar.js';
import { peekContent, contextItems } from './peek.js';
import { openSubjectSheet, openColony, openMenu, createSheets, selectionPoint } from './sheet.js';
import { mountGuide } from './guide.js';
import { chipView, threatWatch, omenLetter, jumpToEdge, foeAt, draftAll, draftedIds, orderDrafted, firstOmen, imminentAdvice, endText, whenText, threatZ } from './threatui.js';
import { goalChip } from './goalsui.js';   // v0.9 GOL (hold-wide goals)
import { alertTracker } from './alerts.js';
import { openIdle } from './why.js';   // v0.9.6: the idle alert's sheet
import { cityLetters } from './characterui.js';
import { mountLedger, stepsNow, runStep } from './ledger.js';
import { mountIntros } from './intros.js';
import { mountPrompts } from './cards.js';
import { mountLetters, openDemand, openTrade, openLetters, openChoice, cutsSeal, openSealLetter } from './letters.js';
import { helpButton } from './help.js';
import { isFallen, fallSummary } from '../game/colony/fall.js';
import { holdCentre } from '../game/colony/centre.js';
import { checkFall } from '../main.js';
import { hearthColdView, annalsView, playDefeat, prepareRuinExport, shareRuinExport, exportedText, fellLine, RUIN_TEXT } from './ruin.js';
import { weatherText } from '../game/world/weather.js';
import { outdoorTemp } from '../game/world/temperature.js';
import { mountOverlays } from './overlays.js';
import { mountMech } from './mechui.js';   // v0.10.1 MUI
import { startPipe } from './flowui.js';   // v0.10.2 FUI
import { openInspect } from './inspect.js';   // v0.9.7 UX (UX2): tap-and-hold Inspect
import { ux2On, mountExplain, mountLabels } from './explain.js';   // v0.9.7 UX (UX2): hints and long-press labels
import { levelMarks } from './levelmarks.js';   // v0.12.2
import { oreLabels, oreLevels, mountOreKey } from './ores.js';   // v0.9.8 ORE: map labels, the key card, the level ticks
import { t as $t } from './strings.js';
import { announce } from './a11y.js';

const OLD_TABS = [
  { id: 'build', label: $t('shell.build'), icon: 'build' },
  { id: 'orders', label: $t('shell.orders'), icon: 'orders' },
  { id: 'zones', label: $t('shell.zones'), icon: 'zones' },
  { id: 'colony', label: $t('shell.colony'), icon: 'colony' },
];
// W5.8 (EMBERCROWN-WORLD.md 8.4, 8.6, G17, G24): the sky chip and the overlay button at the rail's right end (in the top
// bar in landscape), the overlay picker and its legend strip, and the air and storm letters (overlays.js).
// W1.3a (EMBERCROWN-WORLD.md 8.1, G20): the bar by activity, Build | Mark | People | Hold | World, with the speed
// button; Mark is Orders and Zones as two segments of one panel; People, Hold and World open their sheets
const NEW_TABS = [
  { id: 'build', label: $t('shell.build'), icon: 'build' },
  { id: 'mark', label: $t('shell.mark'), icon: 'orders' },
  { id: 'people', label: $t('shell.people'), icon: 'colony' },
  { id: 'hold', label: $t('shell.hold'), icon: 'castle' },
  { id: 'world', label: $t('shell.world'), icon: 'world' },
];
const TABS = SHELL2_ON ? NEW_TABS : OLD_TABS;
/** The bar slot of a sheet (its root title), so the slot lights while its sheet is open. */
const SHEET_TAB = { People: 'people', Hold: 'hold', World: 'world' };
// the ruin viewer's bottom bar (1.3): read, export, leave; no tool opens on a fallen hold
const RUIN_TABS = [
  { id: 'annals', label: $t('shell.annals'), icon: 'book' },
  { id: 'end', label: $t('shell.theEnd'), icon: 'skull' },
  { id: 'export', label: $t('shell.export'), icon: 'export' },
  { id: 'leave', label: $t('shell.leave'), icon: 'back' },
];
const PANEL_TITLE = { build: $t('shell.build'), orders: $t('shell.orders'), zones: $t('shell.zones'), mark: $t('shell.markOrdersZones') };
const MARK_SEGS = [['orders', $t('shell.orders'), 'pick'], ['zones', $t('shell.zones'), 'region']];
const CLOTH = ['#8a4a3a', '#3f5f8a', '#5f7a3a', '#7a5a2a', '#6a3f7a', '#2f6f6a', '#8a6f3a', '#5a5a66'];
const SKIN = ['#f1d2b0', '#e2b98f', '#c99a6e', '#a8774f', '#7e5536', '#5a3b26'];

/**
 * Stock by item category, counted as Colony > Stock counts it (W0.2, EMBERCROWN-WORLD.md 11 item 3): every
 * stack that is not forbidden, by its item's category (cat 'goods' for an unknown kind). Map cat -> count.
 */
export function stockCats(s) {
  const out = new Map(), catOf = new Map();
  for (const it of s.items) {
    if (!it || it.f) continue;
    let c = catOf.get(it.k);
    if (c === undefined) { const d = def('item', it.k); c = (d && d.cat) || 'goods'; catOf.set(it.k, c); }
    out.set(c, (out.get(c) || 0) + it.n);
  }
  return out;
}
/**
 * The stock chip and its strip (pure): [icon, label, value, cat?] rows, the lead row first. Category rows carry
 * their category id as the fourth field; their values equal the Colony > Stock totals of that category.
 */
export function stockRowsOf(s, stage = STAGE) {
  const cats = stockCats(s), n = (c) => c.reduce((a, k) => a + (cats.get(k) || 0), 0);
  const row = (ic, label, cs) => [ic, label, String(n(cs)), cs.join('+')];
  // Stage 1a has no hunger: the chip leads with wood (what a sandbox build waits on), not food days
  if (stage === '1a') return [row('wood', $t('shell.wood'), ['wood']), row('stone', $t('shell.stone'), ['stone']), row('stone', $t('shell.blocks'), ['blocks']), row('pick', $t('shell.ore'), ['ore', 'fuel'])];
  const days = Math.floor(foodDays(s));
  const rows = [['food', $t('shell.food'), `${Math.min(99, days)}d`], row('wood', $t('shell.wood'), ['wood']), row('stone', $t('shell.stone'), ['stone']), row('stone', $t('shell.blocks'), ['blocks']), row('sword', $t('shell.ingots'), ['ingots']), row('food', $t('shell.meals'), ['meals'])];
  if (s.colony.world) {
    rows.push(row('gold', $t('shell.coins'), ['coins']));
    // "Clear, 10 C" (11 item 4): the sky and the temperature read as one phrase
    try { rows.push([SEASONS[seasonOf(s.tick)], weatherText(s).replace(/, (\d+) h left/, '') + ',', `${Math.round(outdoorTemp(s.tick, s))} C`]); } catch (_) { /* no weather yet */ }
  }
  return rows;
}

export function mountShell(root, api) {
  const s = api.state;
  const deep = D > 1;   // Stage Z1: a world with levels (EMBERCROWN-FORTRESS.md 4)
  const doc = document, body = doc.body;
  body.classList.add('ec-game');
  clear(root);
  root.classList.remove('hidden');
  const canvas = doc.getElementById('view');
  canvas.classList.add('ec-world');
  // VoiceOver (W7.7, 8.10): the map is one labelled image; its label names the selection, and a new
  // selection is read out through the hidden live region (a11y.js announce)
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', $t('a11y.map'));

  // ---- view state (UI only; never saved) ----------------------------------------------------------
  const ui = {
    speed: 1, sel: null, peek: null, sheet: null, panel: null, tool: null, stroke: null,
    stockOpen: false, map: false, landscape: false, narrow: false, follow: null,
    buildState: { tab: 'rooms' }, zonesState: { pick: false }, markSeg: 'orders', lastCmd: null, lastRes: null, menu: null,
  };

  // ---- DOM -----------------------------------------------------------------------------------------
  const menuBtn = h('button.ec-ibtn.ec-menu', { type: 'button', 'data-act': 'menu', 'aria-label': $t('shell.menu'), html: icon('menu') });
  const dial = dayDial(), gauge = foodGauge();   // the two instruments of the top row (js/ui/era.js)
  const clockT = h('div.ec-clock-t');
  const clock = h('div.ec-clock', { role: 'timer', 'aria-label': $t('shell.dateAndTime') }, dial.node, clockT);
  const threat = h('button.ec-chip.ec-threat', { type: 'button', 'data-act': 'threat', hidden: true });
  const stock = h('button.ec-chip.ec-stock', { type: 'button', 'data-act': 'stock', 'aria-label': $t('shell.stock') });
  const rail = h('div.ec-rail', { role: 'list', 'aria-label': $t('shell.colonists') });
  const topFlex = h('div.ec-top-flex', null, threat);
  const top = h('header.ec-top', null, menuBtn, clock, topFlex, stock);
  const strip = h('div.ec-stockstrip', { hidden: true, role: 'status' });
  const alerts = h('div.ec-alerts', { 'aria-label': $t('shell.alerts') });
  const mapBtn = h('button.ec-ibtn.ec-mapbtn', { type: 'button', 'data-act': 'map', 'aria-label': $t('shell.map'), html: icon('map') });
  const mini = h('div.ec-minimap', { hidden: true }, h('canvas.ec-minimap-cv'), D > 1 ? h('canvas.ec-zstrip-cv', { 'aria-label': $t('shell.levels') }) : null);
  const hint = h('div.ec-hint', { hidden: true, role: 'status' });
  const pausedTag = h('div.ec-paused-tag', { text: $t('shell.paused'), 'aria-hidden': 'true' });
  const frame = h('div.ec-paused-frame', { 'aria-hidden': 'true' }, pausedTag);
  const speedHost = h('div.ec-speed-host');
  const tabs = h('nav.ec-tabs', { 'aria-label': $t('shell.menus') });
  const toolbar = h('div.ec-toolbar', { hidden: true, role: 'toolbar', 'aria-label': $t('shell.tool') });
  const lvrow = h('div.ec-lvrow', { hidden: true, role: 'group', 'aria-label': $t('shell.levels') });   // the Levels and depth chips (4.4)
  const bottom = h('footer.ec-bottom', null, speedHost, tabs, toolbar);
  const peek = h('section.ec-peek', { hidden: true, 'aria-label': $t('shell.selection') });
  const panel = h('section.ec-panel', { hidden: true });
  const sheet = h('section.ec-sheet', { hidden: true, role: 'dialog', 'aria-modal': 'false' });
  const ctxMenu = h('div.ec-ctxmenu', { hidden: true, role: 'menu' });
  const ctxScrim = h('div.ec-ctx-scrim', { hidden: true });
  const toasts = h('div.ec-toasts', { 'aria-live': 'polite' });
  root.append(frame, top, rail, strip, alerts, mapBtn, mini, hint, peek, panel, sheet, lvrow, bottom, ctxScrim, ctxMenu, toasts);
  const loupe = new Loupe(root);
  const toast = new Toaster(toasts);

  // ---- renderer, camera, loop -------------------------------------------------------------------
  const r = new Renderer(canvas);
  r.setState(s);
  if (fluidHook && fluidHook.unhook) fluidHook.unhook();   // a reopened hold: drop the last renderer's hook
  fluidHook = installFluidRender(r);   // Z3.4: water and ember of the view level
  const cam = new Camera();
  cam.zoom = 1;
  /** The view level (4.4: every tool and pick works on it); 0 on a D = 1 map. */
  const viewZ = () => (deep ? (cam.level === null || cam.level === undefined ? zS : cam.level) : 0);
  if (deep) { const c0 = s.col.find((c) => c && !(c.hp && c.hp.dead)); cam.setLevel(c0 ? c0.z | 0 : zS); }
  let levels = null;   // the level controls (mounted below, D > 1 only)
  /** Set the view level (the capsule, the ruler, the rail, alerts, Follow). */
  function setZ(z, why = 'ui') {
    if (!deep || !cam.setLevel(z)) return false;
    if (why !== 'follow' && ui.follow !== null && (s.col.find((c) => c.id === ui.follow) || {}).z !== z) ui.follow = null;
    ui.levelSeen = true;
    if (ui.tool) showHint();
    dirtyChrome = true; loop.poke();
    return true;
  }
  const flags = { covered: false, saver: false, paused: false, combat: false, moving: true, fast: false };
  let ov = null;   // W5.8 overlays (mounted with the letters, below)
  let lastMinute = -1, dirtyChrome = true, peekT = 0;
  // Settings that reach the renderer and the loop (A's save/settings.js; the CSS reads data-ec-*)
  // Z4 sound: the colony's effects and the depth and season ambience (audio/ambience.js). The AudioContext is made
  // inside the first tap (iOS); Sound, Music (and ambience), Volume and Battery saver (no ambience) apply live.
  const amb = new Ambience(audio), snd = { st: null };
  audio.setMode('silent');
  const applyAudio = (st) => {
    if (!st) return;
    snd.st = st;
    // v0.8 SND: Music and Effects volume, Music: Off / Quiet / Full, Reduce motion (audio.js audioMix)
    const m = audioMix(st);
    audio.applyMix(m);
    amb.setLevel(m.ambience); amb.setSaver(m.saver); amb.setMusic(m.score); amb.setEnabled(m.ambience > 0);
  };
  const unlockAudio = () => { if (audio.ready) return; try { const fresh = !audio.ctx; audio.unlock(); if (fresh && snd.st) applyAudio(snd.st); } catch (_) { /* no Web Audio */ } };
  for (const ev of ['pointerdown', 'touchend', 'click']) window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
  const onVis = () => { if (document.hidden) audio.suspend(); else audio.resume(); };
  document.addEventListener('visibilitychange', onVis);
  const ambKind = () => { const rel = deep ? viewZ() - zS : 0; return ambienceBand(rel, bandOfRel(rel)); };
  const ambBand = () => { if (!deep) return ''; const b = bandOfRel(viewZ() - zS); return b && b.id ? b.id : ''; };   // v0.8 W4-SHIP
  const applyLive = (st) => { if (!st) return; r.settings.reduceMotion = !!st.reduceMotion; r.settings.colorblind = !!st.colourSafe; flags.saver = !!st.batterySaver; applyAudio(st); };
  applyLive(api.readSettings ? api.readSettings() : null);
  const onSettings = (e) => { applyLive(e && e.detail ? e.detail.settings : null); dirtyChrome = true; layout(); };
  window.addEventListener('ec2:settings', onSettings);
  // the busy throttle (EMBERCROWN-CITY.md 3.2, C2.8): frame-only, 3x runs at 2x while a big hold is busy
  const busy = new BusyThrottle(); let simMs = 0;
  const loop = new Loop({
    step: 1 / TPS,
    maxTicksPerFrame: 10,
    update: () => { const t0 = performance.now(); step(s, 1); simMs += performance.now() - t0; },
    render: (alpha, dt) => {
      if (dt > 0) { const was = busy.busy; busy.observe(simMs, dt, livingCount(s), ui.speed); simMs = 0; loop.timeScale = busy.mult(ui.speed); if (was !== busy.busy) speed.render(); }
      dispatch(s);
      followCam();
      cam.update(dt);
      edgeScroll(dt);
      if (ui.tool) syncPreview();
      r.draw(s, cam, alpha, dt, {});
      if (ui.stroke && loupe.visible) drawLoupe();
      const m = Math.floor(s.tick / 10);
      // the stock chip follows hauling (not only commands): refreshed with the clock, each game minute
      const chromed = m !== lastMinute || dirtyChrome;
      if (chromed) { lastMinute = m; renderClock(); if (!dirtyChrome) { renderStock(); renderThreat(); if (SHELL2_ON) renderRail(); } }
      if (dirtyChrome) { dirtyChrome = false; renderRail(); renderStock(); renderThreat(); renderAlerts(); if (SHELL2_ON) renderRail(); }
      if (chromed) fitTop();
      if (ui.map) drawMini();
      if (levels) levels.frame();
      if (ov) ov.frame();
      amb.tick(ambKind(), seasonOf(s.tick), null, ambBand());   // v0.8 W4-SHIP: the band picks the Reach's theme
      peekT += dt;
      if (peekT > 1 && ui.peek && !ui.sheet) { peekT = 0; renderPeek(true); }
    },
    fpsFor: () => { flags.covered = !!ui.sheet && sheetCovers.px >= (ui.landscape ? cam.vw : cam.vh) - 2;   // no picture under a sheet that hides all of it
      flags.moving = cam.takeMoving() || !!ui.stroke; flags.combat = r.wantsFast(s); flags.paused = ui.speed === 0; flags.fast = ui.speed >= 5; return fpsTarget(flags, r.cfg.fps); },
  });
  const setSpeed = (v) => { ui.speed = v; busy.reset(); loop.timeScale = v; body.classList.toggle('paused', v === 0); loop.poke(); };
  const speed = new SpeedButton(speedHost, {
    get: () => ui.speed, set: setSpeed, toast: (t) => toast.show(t),
    blocked: (v) => (v === 5 ? blocked5x() : null),
    mirrored: () => ui.landscape, busy: () => busy.busy,
  });
  setSpeed(1);
  // back from the background, or Continue: always paused, with the Dawn Ledger (2.2, D4, 10.10); a hold just
  // given depth shows its "Your hold now has depth" card first and the ledger when that card is closed (intros.js)
  let resumePaused = false;
  const onResume = () => { if (ruin.on) return; setSpeed(0); speed.render(); resumePaused = true; if (ledger) { if (ui.tool) endTool(); if (intros.showFirst('depth', () => ledger.showResume())) return; ledger.showResume(); } };
  window.addEventListener('ec2:resume', onResume);

  /** D3: 5x is blocked while raiders are on the map or anyone is drafted. */
  function blocked5x() {
    if (s.col.some((c) => c.drafted)) return $t('shell.aColonistIsDrafted');
    if (s.raids.length && s.foes.length) return $t('shell.raidersAreOnThe');
    return null;
  }

  // ---- layout ---------------------------------------------------------------------------------------
  function layout() {
    const w = innerWidth, hh = innerHeight;
    ui.landscape = isLandscape(w, hh);
    ui.narrow = w < SIZES.narrowClock;
    body.classList.toggle('land', ui.landscape);
    body.classList.toggle('narrow', ui.narrow);
    if (ui.landscape) top.insertBefore(rail, stock.nextSibling); else root.insertBefore(rail, strip);
    if (ov) ov.layout(ui.landscape);   // W5.8: the overlay button follows the rail; the sky chip stands in the top row
    // upright the map button stands beside the overlay button at the end of the rail's row, so the right side is the map's
    if (ov && ov.box && !ui.landscape) ov.box.prepend(mapBtn); else if (mapBtn.parentElement !== root) root.insertBefore(mapBtn, mini);
    const rc = canvas.getBoundingClientRect();
    const dpr = Math.min(r.cfg.dprCap || 2, devicePixelRatio || 1);
    r.resize(rc.width, rc.height, dpr); cam.resize(rc.width, rc.height, dpr);
    if (speed.isOpen) speed.layoutFan();
    if (ui.sheet) sheets.relayout();   // W1.2: a turned phone re-places the sheet and the camera
    dirtyChrome = true; loop.poke();
  }
  window.addEventListener('resize', layout);
  window.__ecEraSync = () => { dirtyChrome = true; loop.poke(); };   // pictures and tests: after window.__ecEra changed
  if (window.visualViewport) visualViewport.addEventListener('resize', layout);

  // ---- top bar ----------------------------------------------------------------------------------------
  let topKey = '';
  /** The top row in one line at every width: when it is too long the food loses its arrow, then the season becomes its
   *  glyph, then the weather loses its name. Measured only when a word in it changed. */
  const FIT = ['t1', 't2', 't3', 't4', 't5'];   // what a full row gives up, in this order: the chevron, the season's name, the weather's name, its hours, the dial (style.css)
  function fitTop() {
    const key = `${innerWidth}|${top.textContent.replace(/\d/g, '0')}|${threat.hidden ? 0 : 1}|${document.documentElement.dataset.ecText || ''}|${eraNow() === 4 ? 1 : 0}`;
    if (key === topKey) return;
    topKey = key;
    top.classList.remove(...FIT);
    if (!ui.landscape) for (const c of FIT) { if (stock.getBoundingClientRect().right <= innerWidth - 6) break; top.classList.add(c); }
  }
  /** The one line said when the hold enters a new age (js/game/colony/era.js). */
  const newAgeText = (age) => $t('era.new', { name: [$t('era.timber'), $t('era.forge'), $t('era.crown'), $t('era.steam'), $t('era.electric')][age - 1] });
  let lastClock = '';
  function renderClock() {
    const d = dayOf(s.tick) + 1, se = seasonOf(s.tick);
    // the season's name and its glyph both stand here: css shows the glyph when fitTop() finds the row too long
    const season = `<span class="ec-season" aria-hidden="true">${icon(SEASONS[se])}</span><span class="ec-season-name">${SEASON_NAMES[se]}</span>`;
    const html = `<span class="ec-clock-d"><span>${$t('shell.day', { d })}</span>${season}</span><b class="ec-clock-h">${clockText(s.tick)}</b>`;
    if (html !== lastClock) { lastClock = html; clockT.innerHTML = html; }
    const age = syncEra(s);   // what the hold knows sets the look of the screen; a new age is told once, without a pause
    if (age.up && !ruin.on) toast.show(newAgeText(age.up), 'age');
    dial.set(Math.floor(hourOf(s.tick) * 2 + minuteOf(s.tick) / 30) / 2);
  }
  let lastThreat = '';
  /** The threat chip (10.1): absent until an omen; icon + hours, "here" once on the map. */
  function renderThreat() {
    if (ruin.on) { threat.hidden = true; return; }
    const v = chipView(s);
    const demo = !v && api.demo && api.demo.threat;
    if (!v && !demo) { if (!threat.hidden) { threat.hidden = true; lastThreat = ''; renderClock(); } return; }
    const text = v ? v.text : `${demo.hours}h`, label = v ? v.label : $t('shell.inHours', { name: demo.name, hours: demo.hours }), tone = v ? v.tone : 'warn';
    const key = `${text}|${label}|${tone}`;
    if (key === lastThreat) return;
    lastThreat = key;
    const was = threat.hidden;
    threat.hidden = false;
    if (was) renderClock();
    threat.className = 'ec-chip ec-threat' + (tone ? ' ' + tone : '');
    threat.dataset.stage = v ? v.stage : 'demo';
    threat.innerHTML = `${icon('horde')}<span class="ec-chip-t">${text}</span>`;
    threat.setAttribute('aria-label', label);
  }
  let foodDay = -9;
  function stockRows() {
    if (api.demo && api.demo.stock) return api.demo.stock;
    const rows = stockRowsOf(s);
    // v0.12.2: near a whole day the figure would tip back and forth with every pot cooked: it moves once the day is clearly passed
    if (rows[0][0] === 'food') { const d = foodDays(s); if (d < 3 || !(d > foodDay - 0.2 && d < foodDay + 1.2)) foodDay = Math.floor(d); rows[0][2] = `${Math.min(99, foodDay)}d`; }
    return rows;
  }
  let lastChip = '', lastStrip = '';
  function renderStock() {
    const rows = stockRows();
    // the lead resource as a glyph and its value; food running short turns the chip amber, then red
    const days = rows[0][0] === 'food' && /d$/.test(rows[0][2]) ? parseInt(rows[0][2], 10) : NaN;
    const tone = days < 1 ? 'bad' : days < 3 ? 'warn' : '';
    const food = rows[0][0] === 'food';
    if (food) gauge.set(days === 0 ? (foodDays(s) > 0 ? 1 : 0) : foodStep(days));
    const chip = `<span class="ec-chip-g" style="--res:${RES_COLORS[rows[0][0]] || 'var(--brass-hi)'}">${icon(rows[0][0])}</span><span class="ec-chip-t"><span class="ec-chip-k">${rows[0][1].toLowerCase()} </span>${rows[0][2]}</span>${icon('chevDown', 'chevd')}`;
    if (chip !== lastChip) { lastChip = chip; stock.innerHTML = chip; if (food) stock.firstChild.after(gauge.node); stock.className = 'ec-chip ec-stock' + (tone ? ' ' + tone : ''); stock.setAttribute('aria-label', $t('shell.stock2', { v1: rows[0][1], v2: rows[0][2] })); }
    if (ui.stockOpen) { const st = rows.map(([ic, n, v]) => `<div class="ec-stock-cell">${icon(ic)}<span>${n}</span><b>${v}</b></div>`).join(''); if (st !== lastStrip) { lastStrip = st; strip.innerHTML = st; } }
  }
  let stockT = 0;
  onTap(stock, () => {
    ui.stockOpen = !ui.stockOpen; strip.hidden = !ui.stockOpen; renderStock();
    clearTimeout(stockT); if (ui.stockOpen) stockT = setTimeout(() => { ui.stockOpen = false; strip.hidden = true; }, 4000);
  }, { longpress: () => openColony(ctx, $t('shell.stock')) });
  onTap(strip, () => { ui.stockOpen = false; strip.hidden = true; });
  // tap: jump to the edge (the route preview draws from the Sighted stage on) and show the raid card
  onTap(threat, () => {
    const v = chipView(s);
    if (!v) { toast.show(threat.getAttribute('aria-label') + '.'); return; }
    jumpToEdge(ctx, v.view);
    select({ kind: 'raid', id: v.view.id });
  });
  onTap(menuBtn, () => openMenu(ctx, api));

  // ---- colonist rail ----------------------------------------------------------------------------------
  function portrait(c, size = 44) {
    const mood = Math.max(0, Math.min(100, (c.mood || 0) / FIX));
    const ring = mood < 25 ? '#e0644e' : mood < 45 ? '#e8b04a' : '#8fd16a';
    const look = c.look || {};
    const p = h('span.ec-portrait', { style: { width: size + 'px', height: size + 'px', '--ring': ring, '--mood': String(Math.round(mood)), '--cloth': CLOTH[(look.cloth | 0) % CLOTH.length], '--skin': SKIN[(look.skin | 0) % SKIN.length], '--ink': (look.skin | 0) % SKIN.length >= 4 ? '#f6ead2' : '#1a0f08' } },
      h('span.ec-portrait-i', { text: (c.name || '?').slice(0, 1) }));
    // v0.8.7: the colonist's own pixel bust inside the mood ring (the initial stays under it if there is no art)
    const fig = colonistThumb(c, size, { s, inset: 2, crop: FACE });
    if (fig) { p.classList.add('has-fig'); p.append(fig); }
    if (c.drafted) p.classList.add('drafted');
    return p;
  }
  let railKey = null;
  /** How many 44 pt portraits fit the rail now (W1.3a, 11 item 27): the rail collapses to "+N", never scrolls or hides. */
  function railFit() {
    const cs = getComputedStyle(rail), gap = parseFloat(cs.columnGap || cs.gap) || 4;
    const w = (rail.clientWidth || (ui.landscape ? 0 : innerWidth)) - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);   // hidden under a sheet: the portrait rail is full width
    // a rail on screen always fits at least the "+N" button (its right padding, the sky box's room, can eat it all)
    if (w <= 0) return rail.clientWidth > 0 ? 1 : 0;
    return Math.max(1, Math.floor((w + gap) / (44 + gap)));
  }
  // the rail's width moves with the threat chip, a turned phone and the top row's other chips: re-fit it then
  const railRO = SHELL2_ON && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { dirtyChrome = true; if (loop) loop.poke(); }) : null;
  if (railRO) railRO.observe(rail);
  function renderRail() {
    const vz = viewZ();
    const fit = SHELL2_ON ? railFit() : 0;
    // the living first: the dead stay out of the rail (People lists them) unless no one is left
    const alive = s.col.filter((c) => !(c.hp && c.hp.dead)), roster = alive.length ? alive : s.col;
    const key = 'f' + fit + '|' + roster.map((c) => `${c.id}:${c.name}:${c.drafted ? 1 : 0}:${Math.round(c.mood / FIX / 10)}:${deep && (c.z | 0) !== vz ? c.z | 0 : ''}`).join('|') + (ui.sel && ui.sel.kind === 'colonist' ? ':' + ui.sel.id : '');
    if (key === railKey) return;
    railKey = key;
    clear(rail);
    if (!s.col.length) { rail.append(h('p.ec-rail-empty', { text: $t('shell.noColonists') })); return; }
    let shown = roster, more = 0;
    if (fit && roster.length > fit) {
      // the first fit - 1 portraits (the selected colonist always among them), then "+N" opens People
      shown = roster.slice(0, fit - 1);
      const sc = ui.sel && ui.sel.kind === 'colonist' ? roster.find((c) => c.id === ui.sel.id) : null;
      if (sc && !shown.includes(sc) && shown.length) shown[shown.length - 1] = sc;
      more = roster.length - shown.length;
    }
    for (const c of shown) {
      const away = deep && (c.z | 0) !== vz;
      const b = h('button.ec-rail-btn', { type: 'button', role: 'listitem', 'data-act': 'colonist', 'data-col': String(c.id), 'aria-label': away ? `${c.name}, ${levelWord(c.z | 0)}` : c.name }, portrait(c),
        away ? lvBadge(c.z | 0) : null);
      if (ui.sel && ui.sel.kind === 'colonist' && ui.sel.id === c.id) b.classList.add('sel');
      onTap(b, () => {
        const again = ui.sel && ui.sel.kind === 'colonist' && ui.sel.id === c.id;
        if (deep) setZ(c.z | 0, 'rail');   // 4.3: the view level follows the portrait
        select({ kind: 'colonist', id: c.id }, again);
        centerOn(c.x, c.y);
      }, {
        // long-press a portrait: the colonist's context menu (Draft, Follow...; 9.5, 10.2)
        longpress: () => {
          const rc = b.getBoundingClientRect(), cv = canvas.getBoundingClientRect();
          showCtx({ x: rc.left - cv.left + rc.width / 2, y: rc.bottom - cv.top + 20 }, contextItems(ctx, { kind: 'colonist', id: c.id }, null));
        },
      });
      rail.append(b);
    }
    if (more) rail.append(railMore(ctx, more));
  }

  // ---- alerts -----------------------------------------------------------------------------------------
  const tracker = alertTracker(s, { get letters() { return letters; }, nextStep: () => (guide.ended() ? ctx.nextSteps(1)[0] || null : null) });
  let alertKey = null;
  /** Jump to an alert's subject (10.6): a colonist, a building, a tile or the threat. */
  /** The level of an alert's subject (4.3), or null (no subject, or a D = 1 map). */
  function alertZ(a) {
    if (!deep) return null;
    const t = a.target || {};
    if (t.colonist !== undefined) { const c = s.col.find((x) => x.id === t.colonist); return c ? c.z | 0 : null; }
    if (t.building !== undefined && s.bld[t.building]) return s.bld[t.building].z | 0;
    if (t.animal !== undefined) { const x = s.anim.find((q) => q.id === t.animal); return x ? x.z | 0 : null; }
    if (t.tile) return t.tile.length > 2 ? t.tile[2] | 0 : t.z !== undefined ? t.z | 0 : zS;
    if (t.threat) { const v = chipView(s); return v ? threatZ(v.view) : zS; }
    return null;
  }
  /** An alert in words: what, on which level, and what to do about it. */
  const alertLine = (a) => { const z = alertZ(a); return `${a.text.replace(/\.$/, '')}${z !== null && !a.text.includes(levelWord(z)) ? ' · ' + levelWord(z) : ''}. ${a.why || ''}`.trim(); };
  function alertGo(a) {
    const t = a.target || {};
    const az = alertZ(a);
    if (az !== null) setZ(az, 'alert');
    if (!t.open) toast.show(alertLine(a));
    if (t.colonist !== undefined) { const c = s.col.find((x) => x.id === t.colonist); if (c) { centerOn(c.x, c.y); select({ kind: 'colonist', id: c.id }); } }
    else if (t.building !== undefined && s.bld[t.building]) { const b = s.bld[t.building]; centerOn((b.x + 1) * TILE, (b.y + 1) * TILE); select({ kind: 'building', id: b.id, x: b.x, y: b.y }); }
    else if (t.threat) { const v = chipView(s); if (v) { jumpToEdge(ctx, v.view); select({ kind: 'raid', id: v.view.id }); } }
    else if (t.animal !== undefined) { const a = s.anim.find((x) => x.id === t.animal); if (a) { centerOn(a.x, a.y); select({ kind: 'animal', id: a.id }); } }
    else if (t.zone !== undefined) { const z = s.zones.find((x) => x.id === t.zone); if (z) { for (let i = 0; i < s.L.zone.length; i++) if (s.L.zone[i] === z.id) { const p = i % PLANE; setZ((i / PLANE) | 0, 'alert'); centerOn(((p % W) + 0.5) * TILE, (((p / W) | 0) + 0.5) * TILE); break; } select({ kind: 'zone', id: z.id }); } }
    else if (t.step) ctx.runStep(t.step);
    else if (t.tool) startTool(t.tool);   // STARVE: 'Food runs out in N days: paint a field' arms the Grow zone tool
    else if (t.open) openTarget(t);
    else if (t.tile) {
      // a tile subject (a fire, a rumbling roof, an unburied body): centre on it and show its card
      centerOn((t.tile[0] + 0.5) * TILE, (t.tile[1] + 0.5) * TILE);
      const i = t.tile[1] * W + t.tile[0] + (az !== null ? az * PLANE : 0);
      if (t.item !== undefined && s.items[t.item]) select({ kind: 'item', id: t.item, tile: i, x: t.tile[0], y: t.tile[1], z: az !== null ? az : undefined });
      else select({ kind: 'tile', id: i, tile: i, x: t.tile[0], y: t.tile[1], z: az !== null ? az : undefined });
    }
  }
  /** Alert targets that open a sheet (10.6 "jump to its subject"). */
  function openTarget(t) {
    const tabFor = { needs: $t('shell.needs'), health: $t('shell.health'), skills: $t('shell.skills') };
    if (tabFor[t.open] && t.colonist !== undefined) { const c = s.col.find((x) => x.id === t.colonist); if (c) { centerOn(c.x, c.y); select({ kind: 'colonist', id: c.id }); openSubjectSheet(ctx, { kind: 'colonist', id: c.id }, tabFor[t.open]); } return; }
    if (t.open === 'letters') { const w = letters.waiting(); if (w.length === 1) openLetterNow(w[0]); else openLetters(ctx, letters); return; }
    if (t.open === 'letter') { letters.openNewest(); return; }
    if (t.open === 'demand') { openDemand(ctx, letterHooks); return; }
    if (t.open === 'trade') { openTrade(ctx); return; }
    if (t.open === 'justice') { openColony(ctx, 'Justice'); return; }
    if (t.open === 'work') { openColony(ctx, $t('shell.work')); return; }
    if (t.open === 'colony') { openColony(ctx, $t('shell.people')); return; }
    if (t.open === 'stock') { openColony(ctx, $t('shell.stock')); return; }
    if (t.open === 'build') { openPanel('build'); }
    if (t.open === 'idle') { openIdle(ctx); }
    if (t.open === 'research') { openColony(ctx, $t('hold.tab.research')); }   // v0.10 TREE
  }
  /** Every alert as a row that goes where its icon would: the rail shows three, the rest wait behind "+N". */
  function openAlerts() {
    ctx.openSheet($t('shell.needsYou'), (el) => {
      const list = tracker.list();
      if (!list.length) el.append(h('p.ec-note', { text: $t('shell.nothingNeedsYou') }));
      for (const a of list) {
        const az = alertZ(a), b = h('button.ec-row', { type: 'button', 'data-act': 'alert-row', 'data-alert': a.id || a.icon },
          h('span', { html: icon(a.icon), 'aria-hidden': 'true', style: { flex: 'none', width: '24px', display: 'inline-flex', color: a.tone === 'bad' ? 'var(--bad-text, #ff8a7a)' : 'var(--brass-hi)' } }),
          h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } },
            h('span.ec-row-n', { text: a.text + (az !== null && !a.text.includes(levelWord(az)) ? ' \u00b7 ' + levelWord(az) : '') }), a.why ? h('span.ec-row-help', { text: a.why }) : null),
          a.target ? h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: 'none', display: 'inline-flex' } }) : null);
        onTap(b, () => { closeSheet(); alertGo(a); });
        el.append(b);
      }
    });
  }
  function renderAlerts(force = true) {
    const list = ruin.on ? [] : (api.demo && api.demo.alerts) || tracker.list();
    const key = list.map((a) => `${a.id || a.icon}:${a.tone}:${a.text}:${deep ? alertZ(a) : ''}`).join('|') + (deep ? `|${viewZ()}|${ui.peek ? 1 : 0}|${ui.landscape ? 1 : 0}` : '');
    if (!force && key === alertKey) return;
    alertKey = key;
    clear(alerts);
    // with levels the stack sits above the capsule: 3 (2 with the peek card, 2 in landscape) plus "+N" (4.1)
    const room = deep ? (ui.landscape || ui.peek ? 2 : 3) : SIZES.alertsVisible, vis = list.slice(0, room), next = list.find((a) => a.id === 'next');
    if (next && !vis.includes(next) && vis[room - 1].tone !== 'bad') vis[room - 1] = next;   // the crown keeps its place unless something urgent needs it
    const vz = viewZ();
    for (const a of vis) {
      const az = alertZ(a);
      const b = h('button.ec-ibtn.ec-alert' + (a.tone ? '.' + a.tone : ''), { type: 'button', 'data-act': 'alert', 'data-alert': a.id || a.icon, 'aria-label': a.text + (az !== null && !a.text.includes(levelWord(az)) ? `, ${levelWord(az)}` : ''), html: icon(a.icon) });
      if (az !== null && az !== vz) b.append(lvBadge(az));
      // long-press: explain and "snooze 1 day" (10.6); the explanation names the level (4.3)
      onTap(b, () => alertGo(a), { longpress: () => {
        const rc = b.getBoundingClientRect(), cv = canvas.getBoundingClientRect();
        toast.show(alertLine(a));
        if (a.id) showCtx({ x: rc.left - cv.left, y: rc.top - cv.top + rc.height + 40 }, [[$t('shell.snooze1Day'), () => { tracker.snooze(a.id); renderAlerts(); }, 'alert-snooze'], [$t('shell.showMe'), () => alertGo(a), 'alert-go']]);
      } });
      alerts.append(b);
    }
    if (list.length > vis.length) {
      const more = h('button.ec-ibtn.ec-alert-more', { type: 'button', 'data-act': 'alerts', 'aria-label': $t('shell.moreAlerts', { n: list.length - vis.length }), text: `+${list.length - vis.length}` });
      onTap(more, openAlerts);
      alerts.append(more);
    }
  }

  // ---- bottom bar -------------------------------------------------------------------------------------
  function renderTabs() {
    clear(tabs);
    for (const t of ruin.on ? RUIN_TABS : TABS) {
      const b = h('button.ec-tab', { type: 'button', 'data-act': ruin.on ? 'ruin-' + t.id : 'tab', 'data-tab': t.id, 'aria-label': t.label }, h('span', { html: icon(t.icon) }), h('span.ec-tab-l', { text: t.label }));
      // long-press Orders: Recent, the last Orders tool with its settings (4.4 tap budgets)
      onTap(b, () => (ruin.on ? ruinTab(t.id) : tabTap(t.id)),
        !ruin.on && (t.id === 'orders' || t.id === 'mark') ? { longpress: () => { if (ui.recentOrder) startTool(ui.recentOrder); else openPanel(t.id); } } : undefined);
      tabs.append(b);
    }
  }
  /** A bar slot: panels toggle; People, Hold and World open their sheet (a second tap on the lit slot closes it). */
  function tabTap(id) {
    if (id === 'colony') { openColony(ctx, $t('shell.people')); return; }
    const lit = SHELL2_ON && ui.sheet && sheetSlot() === id;
    if (id === 'people') { if (lit) closeSheet(); else openPeople(ctx); return; }
    if (id === 'hold') { if (lit) closeSheet(); else openColony(ctx, $t('shell.overview')); return; }
    if (id === 'world') { if (lit) closeSheet(); else openWorld(ctx); return; }
    togglePanel(id);
  }
  /** The slot of the open sheet (its first breadcrumb), or null. */
  const sheetSlot = () => { let c = []; try { c = sheets.isOpen() ? sheets.crumbs() : []; } catch (_) { c = []; } return c.length ? SHEET_TAB[c[0]] || null : null; };
  function litTabs() {
    const on = ui.panel ? ui.panel : SHELL2_ON && ui.sheet ? sheetSlot() : null;
    for (const b of tabs.children) b.classList.toggle('on', !!on && b.dataset.tab === on);
  }
  // the ruin (1.3): set before the first render, so a fallen hold never shows its tools
  const ruin = { on: isFallen(s), prep: null, toldAt: 0 };
  renderTabs();

  // ---- panels (Build, Orders, Zones) -------------------------------------------------------------------
  function panelHead(title) {
    const x = h('button.ec-ibtn.ec-close', { type: 'button', 'data-act': 'close', 'aria-label': $t('shell.close'), html: icon('x') });
    onTap(x, () => closePanel());
    const key = ui.panel === 'mark' ? PANEL_TITLE[ui.markSeg] : PANEL_TITLE[ui.panel] || title;
    return h('div.ec-panel-head', null, h('h2', { text: title }), h('span.ec-head-r', null, helpButton(ctx, key), x));
  }
  function renderPanel() {
    const id = ui.panel;
    clear(panel);
    panel.dataset.panel = id;
    const zones = id === 'zones' || (id === 'mark' && ui.markSeg === 'zones');
    panel.append(panelHead(zones && ui.zonesState.pick ? $t('shell.stockpile') : PANEL_TITLE[id]));
    if (id === 'mark') {
      // Mark (8.1): Orders and Zones, two picture tabs in the head row, as in Build; both are drag tools that stay armed until Done
      const seg = h('div.ec-strip.pics', { role: 'radiogroup', 'aria-label': $t('shell.mark') });
      for (const [v, label, ic] of MARK_SEGS) {
        const b = h('button.ec-strip-tab' + (ui.markSeg === v ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': ui.markSeg === v ? 'true' : 'false', 'data-act': 'mark-' + v },
          h('span', { html: icon(ic), 'aria-hidden': 'true' }), h('span', { text: label }));
        onTap(b, () => { if (ui.markSeg === v) return; ui.markSeg = v; ui.zonesState.pick = false; renderPanel(); updateSelOverlay(); });
        seg.append(b);
      }
      panel.append(seg);
      if (ui.markSeg === 'zones') zonesPanel(panel, ctx, ui.zonesState); else ordersPanel(panel, ctx);
    }
    else if (id === 'build') buildPanel(panel, ctx, ui.buildState);
    else if (id === 'orders') ordersPanel(panel, ctx);
    else if (id === 'zones') zonesPanel(panel, ctx, ui.zonesState);
  }
  function togglePanel(id) {
    if (ui.panel === id || (SHELL2_ON && ui.panel === 'mark' && (id === 'orders' || id === 'zones'))) { closePanel(); return; }
    openPanel(id);
  }
  function openPanel(id) {
    if (SHELL2_ON && (id === 'orders' || id === 'zones')) { ui.markSeg = id; id = 'mark'; }   // old links land on Mark
    if (ui.tool) endTool();
    closePeek(false); closeSheet(false);
    ui.panel = id;
    if (id === 'zones' || id === 'mark') ui.zonesState.pick = false;
    litTabs();
    renderPanel();
    panel.hidden = false;
    panel.scrollTop = 0;
    syncChrome();
  }
  function closePanel(sync = true) { if (!ui.panel) return; ui.panel = null; panel.hidden = true; litTabs(); if (sync) syncChrome(); }

  // ---- sheets (W1.2: sheet.js createSheets; one sheet, sub-screens push with a breadcrumb, two detents) ----
  const sheets = createSheets(sheet, {
    before: () => { closePanel(false); hideCtx(); },
    shown: (title) => { ui.sheet = title; peek.hidden = true; litTabs(); syncChrome(); },
    hidden: (sync) => { ui.sheet = null; litTabs(); if (ui.sel && sync) renderPeek(); if (sync) syncChrome(); },
    help: (key) => helpButton(ctx, key),
    land: () => ui.landscape,
    cover: (rect) => {
      // G22: the camera shifts so the selection stays visible beside (landscape) or above (portrait) the sheet
      const cv = canvas.getBoundingClientRect(), c = sheetCover(rect, cv, ui.landscape);
      sheetCovers = c;
      if (cam.setInset) { cam.setInset('bottom', c.side === 'bottom' ? c.px : 0); cam.setInset('right', c.side === 'right' ? c.px : 0); }
      const p = rect ? selectionPoint(s, ui.sel) : null;
      const to = p ? keepVisible(cam, p.x, p.y, c) : null;
      if (to) { ui.follow = null; if (cam.setInset) cam.centerOn(p.x, p.y); else cam.centerOn(to.x, to.y); }   // with C's setInset the camera aims beside the sheet itself
      loop.poke();
    },
  });
  let sheetCovers = { side: null, px: 0 };   // what the open sheet covers of the canvas (centerOn aims beside it)
  const openSheet = (title, build, opts) => sheets.open(title, build, opts);
  const renderSheet = (keep = true) => sheets.render(keep);
  const back = () => sheets.back();
  const closeSheet = (sync = true) => sheets.close(sync);

  // ---- selection: peek card and full sheet -------------------------------------------------------------
  function select(sel, again = false, quiet = false) {
    if (!sel) { closePeek(); return; }
    if (again && ui.peek && !ui.sheet && !quiet) { openSubjectSheet(ctx, ui.sel); return; }
    if (ui.sel && ui.sel.kind === 'colonist') ui.prevColonist = ui.sel.id;
    if (sel.kind === 'colonist') ui.prevColonist = sel.id;
    ui.sel = sel;
    closePanel(false);
    if (!quiet) closeSheet(false);
    renderPeek();
    updateSelOverlay();
    if (!quiet) clearOfCard(sel);
    dirtyChrome = true; loop.poke();
  }
  /** v0.10.1 MUI: a machine's taller card never hides the machine: the map slides until it stands clear. */
  function clearOfCard(sel) {
    const b = sel.kind === 'building' ? s.bld[sel.id] : null;
    if (!b || peek.hidden || !peek.classList.contains('ec-mech-peek')) return;
    // from where the camera is gliding to, not from where it is
    const f = cam.focus || cam, rc = canvas.getBoundingClientRect(), k = peek.getBoundingClientRect(), M = 84;
    const x = rc.left + ((b.x + 0.5) * TILE - f.x) * cam.zoom + cam.vw / 2, y = rc.top + ((b.y + 0.5) * TILE - f.y) * cam.zoom + cam.vh / 2;
    if (y < k.top - M || x < k.left - M) return;
    cam.focus = ui.landscape ? { x: f.x + (x - k.left + M) / cam.zoom, y: f.y } : { x: f.x, y: f.y + (y - k.top + M) / cam.zoom };
  }
  /** The drafted, or one of them, are selected: the next tap on the map is an order. */
  const ordering = () => !!ui.sel && (ui.sel.kind === 'drafted' || (ui.sel.kind === 'colonist' && !!(s.col.find((c) => c.id === ui.sel.id) || {}).drafted));
  function updateSelOverlay() {
    const sel = ui.sel;
    if (sel && sel.kind !== 'colonist' && sel.x !== undefined) {
      // a building's highlight covers its whole footprint (a 2-tile bench, not just its anchor)
      // (footprints are voxels: footRect folds them onto the plane; the rect carries its level so it draws only there)
      const b = sel.kind === 'building' && sel.id !== undefined ? s.bld[sel.id] : null;
      const rect = footRect(sel.x, sel.y, b ? footprint(s, b) : null);
      if (deep) rect.z = b ? b.z | 0 : sel.z !== undefined ? sel.z : sel.tile !== undefined ? (sel.tile / PLANE) | 0 : viewZ();
      r.setOverlay('preview', { rect, ok: true, sel: true, b });
    }
    else r.setOverlay('preview', null);
    r.setOverlay('zones', ui.panel === 'zones' || (ui.panel === 'mark' && ui.markSeg === 'zones') || (ui.tool && ui.tool.overlay === 'zones') ? true : sel && sel.kind === 'zone' ? sel.id : !!(ov && ov.zonesOn && ov.zonesOn()));
    // room outlines (Stage 2, by role): every room while building; the selected room, brighter, otherwise
    const selRoom = sel && sel.tile !== undefined ? (hiddenAt(s, sel.tile) ? 0 : roomAt(s, sel.tile)) : sel && sel.kind === 'building' && s.bld[sel.id] ? roomAt(s, idx(s.bld[sel.id].x, s.bld[sel.id].y, s.bld[sel.id].z | 0)) : 0;
    const building = ui.panel === 'build' || (ui.tool && (ui.tool.kind === 'stamp' || ui.tool.kind === 'paste' || ui.tool.kind === 'place'));
    r.setOverlay('rooms', building ? (selRoom || true) : selRoom || (ov && ov.roomsOn()));
  }
  let peekKey = '', peekDown = false;
  peek.addEventListener('pointerdown', () => { peekDown = true; }, true);
  for (const ev of ['pointerup', 'pointercancel']) peek.addEventListener(ev, () => { setTimeout(() => { peekDown = false; }, 0); }, true);
  /** Build the peek card. live: the once-a-second refresh, which never rebuilds under a finger or when nothing changed. */
  function renderPeek(live = false) {
    const sel = ui.sel;
    if (!sel) return;
    if (live && peekDown) return;
    const c = peekContent(ctx, sel);
    if (!c) { closePeek(); return; }
    const key = `${sel.kind}:${sel.id}:${c.head.textContent}:${c.head.querySelector('.ec-moodbar i') ? c.head.querySelector('.ec-moodbar i').style.width : ''}:${c.acts.map((a) => a[0] + (a[3] ? '-' : '')).join('|')}${c.body ? c.body.outerHTML : ''}`;   // v0.10.1 MUI: a machine's body
    if (live && key === peekKey && !peek.hidden) return;
    const said = selText(c.head);
    if (!live && said) announce($t('a11y.selected', { what: said }));
    if (said) canvas.setAttribute('aria-label', $t('a11y.mapSelected', { what: said }));
    peekKey = key;
    clear(peek);
    peek.dataset.kind = sel.kind;
    const grab = h('div.ec-grab', { 'aria-hidden': 'true' }, h('i'));
    const row = h('div.ec-peek-acts', { hidden: !c.acts.length });
    for (const [label, fn, act, disabled] of c.acts) {
      // an unavailable action looks dimmed but still answers a tap with why (its fn says so)
      const b = h('button.ec-act' + (disabled ? '.dim' : ''), { type: 'button', 'data-act': act || 'peek-act', text: label });
      onTap(b, fn);
      row.append(b);
    }
    peek.append(grab, c.head, row);
    // v0.10.1 MUI: a machine's sentence and controls stand between the name and the actions; the card grows to hold them
    if (c.body) row.before(c.body);
    peek.classList.toggle('ec-mech-peek', !!c.body);
    if (!ui.sheet) peek.hidden = false;
    ui.peek = sel.kind;
    let y0 = null;
    const up = (e) => { if (y0 !== null && e.clientY - y0 < -30) openSubjectSheet(ctx, ui.sel); else if (y0 !== null && e.clientY - y0 > 30) closePeek(); y0 = null; };
    grab.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
    grab.addEventListener('pointerup', up);
    c.head.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
    c.head.addEventListener('pointerup', (e) => { const dy = y0 === null ? 0 : e.clientY - y0; if (Math.abs(dy) > 30) up(e); else { y0 = null; if (!e.target.closest('button')) openSubjectSheet(ctx, ui.sel); } });
    syncChrome();
  }
  /** The peek card's words for a screen reader: each visible text leaf once, meters as "label value". */
  function selText(head) {
    const out = [];
    for (const e of head.querySelectorAll('*')) {
      if (e.closest('[aria-hidden="true"]')) continue;
      if (e.getAttribute('role') === 'meter') { out.push(`${e.getAttribute('aria-label') || ''} ${e.getAttribute('aria-valuenow') || ''}`.trim()); continue; }
      if (e.children.length) continue;
      const w = e.textContent.trim();
      if (w.length > 1 && out[out.length - 1] !== w) out.push(w);   // (a one-letter portrait initial is not read)
    }
    return out.filter(Boolean).join(', ');
  }
  function closePeek(sync = true) {
    if (!ui.peek && !ui.sel) return;
    canvas.setAttribute('aria-label', $t('a11y.map'));
    ui.peek = null; ui.sel = null; peek.hidden = true;
    r.setOverlay('preview', null); r.setOverlay('rooms', !!(ov && ov.roomsOn()));
    if (!ui.panel && !(ui.tool && ui.tool.overlay)) r.setOverlay('zones', !!(ov && ov.zonesOn && ov.zonesOn()));
    dirtyChrome = true;
    if (sync) syncChrome();
  }
  /** The rail hides under any card, panel or sheet (portrait); the world height follows. */
  function syncChrome() {
    const showPeek = !!(ui.peek && !ui.sheet);
    const covered = !!(showPeek || ui.panel || ui.sheet);
    body.classList.toggle('rail-hidden', covered);
    body.classList.toggle('has-peek', showPeek);
    body.classList.toggle('has-panel', !!ui.panel);
    body.classList.toggle('has-sheet', !!ui.sheet);
    if (covered) { ui.stockOpen = false; strip.hidden = true; }
    if (deep) renderAlerts(false);   // the stack above the capsule shows 2 with the peek card (4.1)
    // v0.10.1 MUI: what stands above the card (levels, alerts, legend) clears a taller one
    if (showPeek && peek.classList.contains('ec-mech-peek') && !ui.landscape) body.style.setProperty('--peek', peek.offsetHeight + 'px'); else body.style.removeProperty('--peek');
    updateSelOverlay();
    loop.poke();
  }

  let sealYes = false;   // the Seal letter's yes is being sent (no second letter)
  // then(result) (v0.8.5): the command's full result (a haggle won, a trade refused, the ids placed) once the sim has
  // applied it: at once on the main thread, with the worker's next patch in the worker (send itself returns { queued })
  function send(cmd, okText = null, quiet = false, then = null) {
    // the Seal asks first (owner decision 3): an order that would cut the Seal-stone waits for the letter's yes
    if (deep && !ruin.on && !sealYes && cutsSeal(s, cmd)) { openSealLetter(ctx, () => { sealYes = true; try { send(cmd, okText, quiet, then); } finally { sealYes = false; } }); return { ok: false, reason: $t('shell.theSealAsksFirst'), asked: true }; }
    // a fallen hold is read-only (1.3): nothing reaches the sim (A's send refuses too)
    const res = ruin.on || isFallen(s) ? { ok: false, reason: RUIN_TEXT.readOnly } : api.send(cmd, then);
    ui.lastCmd = cmd; ui.lastRes = res;
    if (!res || !res.ok) {
      // validator reasons are lower-case fragments ("something is already there"): show a sentence
      const why = String((res && res.reason) || $t('shell.notPossible'));
      if (!quiet) toast.show(why.charAt(0).toUpperCase() + why.slice(1) + (/[.!?]$/.test(why) ? '' : '.'), 'bad');
    }
    else if (okText) toast.show(okText);
    dirtyChrome = true; loop.poke();
    if (ui.sel && !ui.sheet) renderPeek();
    if (levels && res && res.ok) levels.renderGhost(true);
    return res || { ok: false };
  }
  function centerOn(x, y) { ui.follow = null; const p = cam.setInset ? { x, y } : centreFor(cam, x, y, sheetCovers); cam.centerOn(p.x, p.y); loop.poke(); }
  function followCam() {
    if (ui.follow === null) return;
    const c = s.col.find((x) => x.id === ui.follow);
    if (!c) { ui.follow = null; return; }
    if (deep && (c.z | 0) !== viewZ()) setZ(c.z | 0, 'follow');   // 4.3: Follow takes the stairs with them
    cam.centerOn(c.x, c.y);
  }

  // ---- long-press menu (10.2) -------------------------------------------------------------------------
  function showCtx(p, items) {
    if (!items.length) return;
    clear(ctxMenu);
    for (const [label, fn, act] of items) {
      const b = h('button.ec-ctx-i', { type: 'button', role: 'menuitem', 'data-act': act || 'ctx', text: label });
      onTap(b, () => { hideCtx(); fn(); });
      ctxMenu.append(b);
    }
    ctxMenu.hidden = false; ctxScrim.hidden = false;
    const rc = canvas.getBoundingClientRect();
    const mw = ctxMenu.offsetWidth, mh = ctxMenu.offsetHeight;
    let x = rc.left + p.x - mw / 2, y = rc.top + p.y - mh - 30;
    if (y < rc.top + 4) y = rc.top + p.y + 30;
    x = Math.max(8, Math.min(innerWidth - mw - 8, x)); y = Math.max(8, Math.min(innerHeight - mh - 8, y));
    ctxMenu.style.left = `${Math.round(x)}px`; ctxMenu.style.top = `${Math.round(y)}px`;
  }
  function hideCtx() { ctxMenu.hidden = true; ctxScrim.hidden = true; }
  ctxScrim.addEventListener('pointerdown', (e) => { e.preventDefault(); hideCtx(); });

  // ---- tools (10.2, 10.3, 10.11) -----------------------------------------------------------------------
  let drawHook = null;
  const GHOST_KIND = (sp) => (sp.kind === 'carve' ? 'carve' : sp.kind === 'vert' ? sp.id : sp.kind === 'rect' && sp.id === 'mine' ? 'mine' : null);
  function startTool(spec) {
    if (spec && spec.kind === 'place' && spec.def === 'pipe') return startPipe(ctx);   // v0.10.2 FUI: pipe is drawn, or laid between two machines
    // the last Orders tool (and on Mark the last Zones tool too) is re-armed by a long-press on its slot (8.1)
    if (ui.panel === 'orders' || ui.panel === 'mark' || (ui.recentOrder && ui.recentOrder === spec)) ui.recentOrder = spec;
    if (ui.tool) endTool();
    if (levels) levels.closeRuler();
    closePanel(false); closePeek(false); closeSheet(false);
    ui.follow = null;
    ui.tool = createTool(spec, ctx);
    body.classList.add('tooling');
    tabs.hidden = true; toolbar.hidden = false;
    hint.hidden = false;
    renderBar(); showHint();
    drawHook = (g, st, view) => { if (ui.tool && ui.tool.draw) ui.tool.draw(g, view); };
    BUS.draw.overlay.push(drawHook);
    if (levels) levels.setGhost(GHOST_KIND(spec));
    if (ui.tool.view && ov) ov.lend(ui.tool.view);   // v0.12.1: Remove roof shows the roofs
    syncChrome();
    return ui.tool;
  }
  function endTool(commit = false) {
    const t = ui.tool;
    if (t && commit && t.done) t.done();
    ui.tool = null; ui.stroke = null; loupe.hide();
    if (ov) ov.lend(null);
    if (drawHook) { const k = BUS.draw.overlay.indexOf(drawHook); if (k >= 0) BUS.draw.overlay.splice(k, 1); drawHook = null; }
    body.classList.remove('tooling');
    if (levels) levels.setGhost(null);   // the ghost column stays 3 s after Done (4.4)
    tabs.hidden = false; toolbar.hidden = true; hint.hidden = true; lvrow.hidden = true; body.classList.remove('has-lvrow');
    r.setOverlay('preview', null); r.setOverlay('stripes', null);
    syncChrome();
    setTimeout(() => { if (!ruin.on && guide.el.isConnected) guide.check(); }, 60);   // the coach's card moves on with the work, not at its next look
  }
  let barDown = false;
  toolbar.addEventListener('pointerdown', () => { barDown = true; }, true);
  for (const ev of ['pointerup', 'pointercancel']) toolbar.addEventListener(ev, () => { setTimeout(() => { barDown = false; }, 0); }, true);
  function renderBar() {
    const t = ui.tool;
    if (barDown) { setTimeout(renderBar, 120); return; }   // never rebuild a button under a finger
    clear(toolbar); clear(lvrow);
    lvrow.hidden = true; body.classList.remove('has-lvrow');
    if (!t) return;
    const row = t.row ? t.row() : [];
    if (row.length) {
      for (const c of row) {
        const b = c.icon || c.aria || c.bad
          ? h('button.ec-lvchip' + (c.on ? '.on' : '') + (c.ask ? '.ask' : '') + (c.bad ? '.bad' : ''), { type: 'button', 'data-act': 'lv-' + c.id, 'aria-pressed': c.on ? 'true' : 'false', 'aria-label': c.aria || c.label }, c.icon ? h('span', { html: icon(c.icon) }) : null, c.label ? h('span', { text: c.label }) : null)
          : h('button.ec-lvchip' + (c.on ? '.on' : '') + (c.wide ? '.wide' : ''), { type: 'button', 'data-act': 'lv-' + c.id, 'aria-pressed': c.on ? 'true' : 'false', text: c.label });
        onTap(b, () => { c.act(); showHint(); loop.poke(); });
        lvrow.append(b);
      }
      lvrow.hidden = false; body.classList.add('has-lvrow');
      const on = lvrow.querySelector('.on');
      if (on && on.scrollIntoView && on.offsetLeft + on.offsetWidth > lvrow.clientWidth) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const chips = h('div.ec-tchips');
    for (const c of t.chips()) {
      const b = h('button.ec-tchip' + (c.on ? '.on' : ''), { type: 'button', 'data-act': 'chip-' + c.id, 'aria-label': c.aria || c.label }, c.icon ? h('span', { html: icon(c.icon) }) : null, h('span.ec-tchip-l', { text: c.label }));
      onTap(b, () => { c.act(); showHint(); loop.poke(); });
      chips.append(b);
    }
    const undo = h('button.ec-ibtn.ec-undo', { type: 'button', 'data-act': 'undo', 'aria-label': t.pending ? $t('shell.clearThePlan') : $t('shell.undo'), html: icon('undo'), disabled: !t.canUndo() });
    onTap(undo, () => { t.doUndo(); showHint(); });
    const done = h('button.ec-tdone', { type: 'button', 'data-act': 'done', text: t.pending ? $t('shell.build') : $t('shell.done') });
    if (t.pending && t.kind === 'carve') done.textContent = $t('shell.carve');
    if (t.kind === 'vert') done.textContent = $t('shell.done');
    if (t.doneLabel && t.doneLabel()) done.textContent = t.doneLabel();   // v0.10.2 FUI: Connect says Place
    // a room or a hall that cannot stand here stays on the map, with its reason: nothing drawn is thrown away
    onTap(done, () => { const why = ui.tool && ui.tool.refused && ui.tool.refused(); if (why) ctx.toast(why, 'bad'); else endTool(true); });
    toolbar.append(chips, undo, done);
    // a chip row wider than its slot fades at the edge (it scrolls); the fade goes once at the end
    const fade = () => chips.classList.toggle('more', chips.scrollWidth > chips.clientWidth + 1 && chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 2);
    chips.addEventListener('scroll', fade, { passive: true });
    // portrait: chips that do not fit set the word under the icon; still too wide: closer together, then the fade
    const tight = () => { if (ui.landscape) return; chips.classList.remove('tight', 'tighter'); toolbar.classList.remove('tighter'); if (chips.scrollWidth > chips.clientWidth + 1) chips.classList.add('tight'); if (chips.scrollWidth > chips.clientWidth + 1) { chips.classList.add('tighter'); toolbar.classList.add('tighter'); } fade(); };
    requestAnimationFrame(tight);
  }
  function showHint() { if (ui.tool) hint.textContent = ui.tool.hintText(); }
  /** Preview overlays of the active tool (rect and zone tools use C's 'preview' overlay). */
  function syncPreview() {
    const t = ui.tool;
    if (t.preview) r.setOverlay('preview', t.preview());
    if (t.overlay === 'zones') r.setOverlay('zones', true);
  }
  const worldAt = (p) => cam.screenToWorld(p.x, p.y);
  /** The tile under a world point; with levels it carries the view level as z (4.4). */
  const tileZ = (wx, wy) => { const t = tileAt(wx, wy); if (deep) t.z = viewZ(); return t; };
  function strokeTo(p) {
    const st = ui.stroke;
    st.p = p;
    const wpt = worldAt(p);
    const b = tileZ(wpt.x, wpt.y);
    if (!st.last || st.last.x !== b.x || st.last.y !== b.y) { st.last = b; ui.tool.strokeMove(b); showHint(); }
    loupe.show();
    loop.poke();
  }
  function drawLoupe() {
    const st = ui.stroke, rc = canvas.getBoundingClientRect();
    const wr = measureWorld(doc) || { x: rc.left, y: rc.top, width: rc.width, height: rc.height };
    loupe.update(canvas, rc, rc.left + st.p.x, rc.top + st.p.y, ui.tool ? ui.tool.label() : '', wr);
  }
  function edgeScroll(dt) {
    const st = ui.stroke;
    if (!st || !st.p) return;
    const rc = canvas.getBoundingClientRect(), wr = measureWorld(doc);
    if (!wr) return;
    const x = rc.left + st.p.x, y = rc.top + st.p.y, e = 40, v = 600 * dt;
    let dx = 0, dy = 0;
    if (x < wr.x + e) dx = v; else if (x > wr.x + wr.width - e) dx = -v;
    if (y < wr.y + e) dy = v; else if (y > wr.y + wr.height - e) dy = -v;
    // a stroke that starts in the edge band does not scroll: the finger must leave the band first and
    // then rest in it for 0.2 s (play-test: drags begun near the screen edge raced the camera away)
    if (!dx && !dy) { st.armed = true; st.dwell = 0; return; }
    if (!st.armed) return;
    st.dwell = (st.dwell || 0) + dt;
    if (st.dwell < 0.2) return;
    cam.panBy(dx, dy); strokeTo(st.p);
  }

  // ---- world gestures ------------------------------------------------------------------------------
  let pressAt = null, held = false;
  const input = new GestureInput(canvas, {
    // Settings > Two-finger tap pauses (off by default: it can fire when a pinch starts)
    twofingertap: () => { if (ruin.on) return; let on = false; try { on = !!(api.readSettings && api.readSettings().twoFingerPause); } catch (_) { on = false; } if (on) { speed.toggle(); loop.poke(); } },
    press: (p) => { pressAt = p; held = false; if (deep) body.classList.add('wgest'); },
    // the capsule locks while a world gesture owns a pointer (4.1)
    release: () => { if (deep) setTimeout(() => { if (!input.pts || !input.pts.size) body.classList.remove('wgest'); }, 0); },
    longpress: (p) => {
      held = true;
      if (ui.tool) return;   // in a tool: the next drag erases (10.2)
      const wpt = worldAt(p);
      const prevCol = ui.sel && ui.sel.kind === 'colonist' ? ui.sel.id : null;
      const target = pickAt(s, wpt.x, wpt.y, cam.zoom, null, undefined, deep ? viewZ() : null);
      // v0.9.7 UX (UX2): the Inspect card of the tile, with the long-press menu's actions under its facts
      if (ux2On()) {
        const tl = tileZ(wpt.x, wpt.y), ti = idx(tl.x, tl.y, deep ? tl.z : 0);
        openInspect(ctx, ti, target ? contextItems(ctx, target, target.kind !== 'colonist' ? prevCol : null) : []);
        return;
      }
      if (!target) return;
      // with a colonist selected, a job under the finger offers "Prioritise: <work> here"
      const items = contextItems(ctx, target, target.kind !== 'colonist' ? prevCol : null);
      showCtx(p, items);
    },
    tap: (p) => {
      if (speed.isOpen) { speed.close(); return; }
      if (!ctxMenu.hidden) { hideCtx(); return; }
      const wpt = worldAt(p);
      if (mech.tap(wpt)) { loop.poke(); return; }   // v0.10.1 MUI: a wire's up or down mark
      if (ui.tool) { ui.tool.tap(tileZ(wpt.x, wpt.y)); showHint(); renderBar(); loop.poke(); return; }
      if (levels && levels.rulerOpen) { levels.closeRuler(); return; }
      if (ui.panel) { closePanel(); return; }
      if (ui.sheet) { closeSheet(); return; }
      const prev = ui.sel;
      // drafted orders (9.5, 10.2): with drafted colonists selected, a tap on a hostile attacks it and a
      // tap on the ground moves them there (a tap on a colonist still selects)
      const orderIds = prev && prev.kind === 'drafted' ? draftedIds(s) : prev && prev.kind === 'colonist' && (s.col.find((c) => c.id === prev.id) || {}).drafted ? [prev.id] : [];
      const foe0 = foeAt(s, wpt.x, wpt.y, cam.zoom);
      const foe = foe0 && (!deep || (foe0.z | 0) === viewZ()) ? foe0 : null;   // pick by z (4.4)
      if (orderIds.length) {
        const hit = pickColonist(s.col, wpt.x, wpt.y, cam.zoom, PICK_ORDER, deep ? viewZ() : null);
        if (!hit) { const tl = tileZ(wpt.x, wpt.y); orderDrafted(ctx, orderIds, foe ? { foe } : tl); return; }   // the level shown (4.4)
      }
      if (foe) { const raid = s.raids.find((r) => r.members.includes(foe.id)); select({ kind: 'raid', id: raid ? raid.id : null, foe: foe.id }); return; }
      const sel = pickAt(s, wpt.x, wpt.y, cam.zoom, prev, undefined, deep ? viewZ() : null);
      if (!sel) { closePeek(); return; }
      const again = sel.kind === 'colonist' ? sel.again : false;
      select(sel, again);
    },
    dragstart: (p) => {
      ui.follow = null;
      if (ui.tool && ui.tool.kind !== 'pick') {
        const w0 = worldAt(pressAt || p); const a = tileZ(w0.x, w0.y);
        ui.stroke = { a, last: a, p };
        ui.tool.strokeStart(a, held);
        strokeTo(p);
      }
    },
    dragmove: (p, dx, dy) => { if (ui.stroke) strokeTo(p); else { cam.panBy(dx, dy); loop.poke(); } },
    dragend: (p, cancelled, vx, vy) => {
      if (ui.stroke) {
        ui.stroke = null; loupe.hide();
        r.setOverlay('preview', null);
        if (ui.tool) { ui.tool.strokeEnd(!!cancelled); showHint(); renderBar(); }
        loop.poke();
        return;
      }
      if (!cancelled) { cam.vx = -(vx || 0) / cam.zoom; cam.vy = -(vy || 0) / cam.zoom; }
    },
    pinch: (f, cx, cy, dcx, dcy) => {
      if (ui.stroke) { ui.stroke = null; loupe.hide(); r.setOverlay('preview', null); if (ui.tool) ui.tool.strokeEnd(true); }
      ui.follow = null;
      cam.zoomAt(f, cx, cy); cam.panBy(dcx, dcy); loop.poke();
    },
    wheel: (dy, p) => { cam.zoomAt(Math.exp(-dy * 0.0015), p.x, p.y); loop.poke(); },
  });

  // ---- minimap ---------------------------------------------------------------------------------------
  const miniCv = mini.querySelector('canvas');
  onTap(mapBtn, () => { ui.map = !ui.map; mini.hidden = !ui.map; mapBtn.classList.toggle('on', ui.map); loop.poke(); });
  const zCv = mini.querySelector('.ec-zstrip-cv');
  mini.addEventListener('pointerdown', (e) => {
    if (zCv && e.target === zCv) { if (levels) levels.openRuler(); return; }   // the z-strip opens the depth ruler (4.5)
    const rc = miniCv.getBoundingClientRect();
    centerOn(((e.clientX - rc.left) / rc.width) * W * TILE, ((e.clientY - rc.top) / rc.height) * H * TILE);
  });
  function drawMini() {
    const sz = 160, dpr = Math.min(2, devicePixelRatio || 1);
    if (miniCv.width !== sz * dpr) { miniCv.width = miniCv.height = sz * dpr; }
    if (zCv && r.drawZStrip) { const zw = 16, zh = D * 4; if (zCv.width !== zw * dpr) { zCv.width = zw * dpr; zCv.height = zh * dpr; } r.drawZStrip(zCv, {}); }
    if (r.drawMinimap) { r.drawMinimap(miniCv, {}); return; }
    const g = miniCv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    if (r.minimap) g.drawImage(r.minimap, 0, 0, miniCv.width, miniCv.height);
  }

  // ---- autosave (11.4; A's lifecycle saves on hide) --------------------------------------------------
  // a fallen hold is saved once, by A's checkFall (its final state); the autosave never touches it, so the
  // older slot keeps the pre-fall copy that Recover from a device problem may need
  const autosave = setInterval(() => { if (!doc.hidden && !isFallen(s)) api.saveNow().catch(() => null); }, (SAVE.autosaveSec || 60) * 1000);
  const warmT = setTimeout(() => warmWorld(s), 2500);   // the World map, baked in small steps before it is asked for

  // ---- the context handed to the menus, tools and sheets -----------------------------------------------
  const ctx = {
    s, r, cam, ui,
    send, toast: (t, tone) => toast.show(t, tone),
    refreshView: () => { if (ov) ov.refresh(); },   // v0.12.1: the map view on show reads the map again
    openSheet, closeSheet, refreshSheet: () => renderSheet(true), back, sheetTab: () => sheets.tab(), sheets,
    openPanel, closePanel, reopenPanel: () => { if (ui.panel) { renderPanel(); syncChrome(); } },
    startTool, endTool, refreshBar: () => renderBar(), hint: () => showHint(), redraw: () => loop.poke(),
    setStripes: (v) => r.setOverlay('stripes', v && v.length ? v : null),
    select, closePeek, centerOn, portrait,
    follow: (id) => { ui.follow = id; if (id !== null) toast.show($t('shell.followingPanTheMap')); loop.poke(); },
    following: () => ui.follow,
    isLand: () => ui.landscape,
    /** The view level (4.4) and its setter; levels: the level controls (null on a D = 1 map). */
    z: viewZ, setLevel: (z) => setZ(z, 'ctx'), get levels() { return levels; }, deep,
    // the save comes first: when it fails (storage full) the hold stays open and says so, so nothing is lost
    quit: (o) => {
      if (ruin.on || !api.saveNow) { shell.destroy(); api.quit(o); return; }
      Promise.resolve().then(() => api.saveNow()).then(() => { shell.destroy(); api.quit({ ...(o || {}), saved: true }); },
        (e) => toast.show($t('shell.quitSaveFailed', { why: e && e.message ? e.message : String(e) }), 'bad'));
    },
    get prevColonist() { return ui.prevColonist; },
    openColony: (tab) => openColony(ctx, tab),
    openPeople: (o) => openPeople(ctx, o), openWorld: () => openWorld(ctx),
    draftAll: () => draftAll(ctx),
    orderLine: (ids, target) => { orderLines = { ids: ids.slice(), target, t0: performance.now() }; loop.poke(); },
    get speed() { return ui.speed; },
    settings: () => (api.readSettings ? api.readSettings() : {}),
    openColonist: (id, tab) => { const c = s.col.find((x) => x.id === id); if (c) { centerOn(c.x, c.y); select({ kind: 'colonist', id: c.id }); openSubjectSheet(ctx, { kind: 'colonist', id: c.id }, tab); } },
    openTrade: (id) => openTrade(ctx, id),
    openDemand: () => openDemand(ctx, letterHooks),
    get letters() { return letters; },
    get overlays() { return ov; },
    /** What the hold needs most, and doing one of them (ledger.js). */
    nextSteps: (n) => stepsNow(s, n),
    runStep: (step) => runStep(ctx, step),
  };

  // ---- the level controls (4.1-4.5; D > 1 only) ----------------------------------------------------------
  if (deep) {
    levels = mountLevels(root, ctx, {
      getZ: viewZ, setZ: (z, why) => setZ(z, why),
      showCtx: (p, items) => { const cv = canvas.getBoundingClientRect(); showCtx({ x: p.x - cv.left, y: p.y - cv.top }, items); },
      centerTile: (x, y) => centerOn((x + 0.5) * TILE, (y + 0.5) * TILE),
      alertLevels: () => tracker.list().map(alertZ).filter((z) => z !== null),
      // v0.9.8 ORE: while the Ores overlay is on, the ghost column ticks each level with known ore
      oreLevels: () => (ov && ov.current() === 'ores' ? oreLevels(s) : null),
    });
  }

  // ---- the coach (10.9), the Dawn Ledger (10.10), alerts and threats (10.6): checked once a second ----
  const guide = mountGuide(root, ctx);
  const ledger = mountLedger(root, ctx, {
    coachDone: () => guide.ended(), alerts: () => tracker.list(), busy: () => mapBusy('ledger'), playing: () => ui.speed > 0,
    // "Carry on" after a resume plays on at 1x (play-test: the resumed game otherwise stayed paused with no hint why)
    carryOn: () => { if (resumePaused && ui.speed === 0) { setSpeed(1); speed.render(); } resumePaused = false; },
  });
  const prompts = mountPrompts(root, ctx, api);
  // system intros (10.9): one card the first time each Stage 2 system matters, after the coach
  const intros = mountIntros(root, ctx, { coachDone: () => guide.ended(), busy: () => mapBusy('intros') });
  // letters (Stage 2): the auto-pause setting holds the game while a letter waits on screen (10.6)
  const letterHooks = {
    pause: () => {
      const st = api.readSettings ? api.readSettings() : {};
      if (!st.autoPauseLetter || ui.speed === 0) return null;
      const was = ui.speed; setSpeed(0); speed.render();
      return () => { if (ui.speed === 0) { setSpeed(was); speed.render(); } };
    },
  };
  const letters = mountLetters(ctx, letterHooks);
  // W5.8 (EMBERCROWN-WORLD.md 8.4, 8.6): the sky chip, the overlay picker and legend, the air and storm letters
  ov = mountOverlays({
    root, top, rail, skyAt: topFlex, ctx, setOverlay: (k, v) => r.setOverlay(k, v), poke: () => loop.poke(),
    roomsBusy: () => !!(ui.sel || ui.panel === 'build' || (ui.tool && (ui.tool.kind === 'stamp' || ui.tool.kind === 'paste' || ui.tool.kind === 'place'))),
    zonesBusy: () => !!(ui.panel === 'zones' || ui.panel === 'mark' || (ui.tool && ui.tool.overlay === 'zones') || (ui.sel && ui.sel.kind === 'zone')),   // v0.9.7 UX
  });
  // v0.9.7 UX (UX2): the one-time hints (cold, smoke, a flood, a stuck bill) and long-press names of icon buttons
  const explain = !ux2On() ? null : mountExplain(root, ctx, { busy: () => mapBusy('explain') || !guide.ended() });   // v0.9.7: and not while the first days' coach runs
  const labels = ux2On() ? mountLabels(root, (txt) => toast.show(txt)) : null;
  // v0.9.8 ORE: the deposit names on the map when zoomed in, and the one-time key card the first time ore is known
  const mech = mountMech(ctx);   // v0.10.1 MUI: the wires overlay
  const oreHook = oreLabels(s, viewZ);
  BUS.draw.overlay.push(oreHook);
  const levelHook = levelMarks(s, viewZ);   // v0.12.2: the orders between the levels, their tool open or not
  BUS.draw.overlay.push(levelHook);
  const oreKey = !ux2On() ? null : mountOreKey(root, ctx, { busy: () => mapBusy('ore') || !guide.ended() });
  /** One card at a time over the map: card `me` waits while another is up, or something the player opened (a sheet, a panel, a tool, a picked thing). */
  const mapBusy = (me) => !!(ui.sheet || ui.tool || ui.panel || ui.sel)
    || [['ledger', ledger.open], ['prompts', prompts.open], ['intros', intros.open], ['explain', explain && explain.current()], ['ore', oreKey && oreKey.current()]].some(([k, up]) => up && k !== me);
  layout();
  const openLetterNow = (l) => openChoice(ctx, l, letterHooks);
  // downed: pause with the setting on (10.9 auto-pause rules); the C8 'downed' event
  const offSteam = onEvent('steam', (e) => { if (e && e.data) noteSteam(s, e.data.i | 0, e.tick | 0); });   // v0.9.7: steam where water meets magma, from the worker
  const offDowned = onEvent('downed', () => { const st = api.readSettings ? api.readSettings() : {}; if (st.autoPauseDowned && ui.speed > 0) { setSpeed(0); speed.render(); toast.show($t('shell.someoneIsDownPaused'), 'bad'); } });
  const offDied = onEvent('died', (e) => { const c = e.data && e.data.kind !== 'foe' ? s.col.find((x) => x.id === e.data.id) : null; if (c) toast.show($t('shell.died', { name: c.name, cause: causeWords(e.data.cause) }), 'bad'); });
  const watch = threatWatch(s);
  let letterSpeed = null;
  function onThreat(ev) {
    const v = ev.view;
    if (ev.kind === 'omen') {
      // the omen letter pauses the game; closing it resumes the speed it had (10.6 auto-pause)
      if (ui.tool) endTool();
      // a home-screen or backup prompt steps aside for the omen (X 2.7: both stood side by side)
      if (prompts.open) prompts.hide();
      if (intros.open) intros.hide(false);
      letterSpeed = ui.speed || letterSpeed || 1;
      setSpeed(0); speed.render();
      audioCue('bell');
      omenLetter(ctx, v, { first: firstOmen(s), onClose: () => { if (letterSpeed !== null && ui.speed === 0) { setSpeed(letterSpeed); speed.render(); } letterSpeed = null; } });
    } else if (ev.kind === 'sighted') {
      toast.show($t('shell.sighted', { name: v.name, when: whenText(s, v) }), 'bad');
    } else if (ev.kind === 'imminent') {
      // Imminent drops the game to 1x, or pauses it with the setting on (9.4)
      const pause = !!(api.readSettings && api.readSettings().autoPauseImminent);
      if (pause && ui.speed > 0) { setSpeed(0); speed.render(); }
      else if (ui.speed > 1) { setSpeed(1); speed.render(); }
      toast.show($t('shell.inHFromThe', { name: v.name, when: whenText(s, v), v2: imminentAdvice(v) }), 'bad');
    } else if (ev.kind === 'active') {
      if (ui.speed > 1) { setSpeed(1); speed.render(); }
      toast.show($t('shell.isHereOnThe', { name: v.name }), 'bad');
    } else if (ev.kind === 'end') {
      // another raid still on the map or about to come: say only that this one is over (no "undraft")
      const more = s.raids.some((r) => r.stage === 'active' || r.stage === 'imminent');
      toast.show(more ? $t('shell.isOverAnotherThreat', { v1: v.name || $t('shell.theRaid') }) : endText(v, s));
    }
    dirtyChrome = true;
  }
  function audioCue() { /* D's bell and horn play from C8 events (fx/audio); nothing extra here */ }
  // ---- earned perks (3.1): a toast for each new perk line of the Chronicle (perks send no letter) ----------
  let chronSeen = s.chron.length ? s.chron[s.chron.length - 1] : null;
  function perkToasts() {
    const c = s.chron;
    if (!c.length || c[c.length - 1] === chronSeen) return;
    const fresh = [];
    for (let k = c.length - 1; k >= 0 && c[k] !== chronSeen; k--) {
      if (chronSeen && c[k][0] < chronSeen[0]) break;
      if (c[k][2] === 'chron_perk' && c[k][3]) fresh.push(c[k][3]);
    }
    chronSeen = c[c.length - 1];
    for (const a of fresh.reverse()) toast.show($t('shell.hasLearned', { name: a.name, perk: a.perk, v1: a.why ? ': ' + a.why : '' }), 'good');
  }

  // ---- the fall and the ruin viewer (1.3) ----------------------------------------------------------------
  const ruinTag = h('button.ec-chip.ec-ruin-tag', { type: 'button', 'data-act': 'ruin-tag', hidden: true });
  top.querySelector('.ec-top-flex').append(ruinTag);
  onTap(ruinTag, () => toast.show(`${s.name}: ${fellLine(s.colony.fallenAt)}. ${RUIN_TEXT.readOnly}`));
  // ---- v0.9 GOL (hold-wide goals): the first pinned goal's chip (GOALS2 only; hidden while the threat chip needs the room) ----
  const golChip = goalChip(() => ctx, () => ruin.on || (!threat.hidden && !ui.landscape && innerWidth < 600), (text) => toast.show(text, 'good'));
  top.querySelector('.ec-top-flex').append(golChip.el);
  /** Turn the shell into the read-only ruin viewer; fresh: the colony fell just now (stinger and the final screen). */
  function enterRuin(fresh) {
    const was = ruin.on;
    ruin.on = true;
    if (ui.tool) endTool();
    closePanel(false);
    if (speed.isOpen) speed.close();
    setSpeed(1); speedHost.hidden = true;
    body.classList.add('ec-ruin');
    guide.el.hidden = true; body.classList.remove('has-guide');
    ledger.hide(); if (prompts.open || (prompts.el && !prompts.el.hidden)) prompts.hide(); if (intros.open) intros.hide(false);
    threat.hidden = true;
    ruinTag.hidden = false;
    ruinTag.innerHTML = `${icon('ruin')}<span class="ec-chip-t">${$t('shell.ruin')}</span>`;
    ruinTag.setAttribute('aria-label', $t('shell.ruinOf', { name: s.name, v1: fellLine(s.colony.fallenAt) }));
    if (!was) renderTabs();
    renderClock(); renderAlerts(); syncChrome();
    // the export files: built ahead of the tap (the share sheet must open inside it), once A's save has landed
    setTimeout(() => { if (!ruin.prep) ruin.prep = prepareRuinExport(s.id, s).catch(() => null); }, fresh ? 3000 : 200);
    if (fresh) { playDefeat(); showEnd(); }
  }
  function showEnd() {
    const sm = fallSummary(s);
    openSheet(RUIN_TEXT.title, (el) => hearthColdView(el, sm, [
      { label: RUIN_TEXT.view, sub: RUIN_TEXT.viewSub, act: 'cold-view', primary: true, fn: () => closeSheet() },
      { label: RUIN_TEXT.annals, sub: RUIN_TEXT.annalsSub, act: 'cold-annals', fn: () => openAnnals(true) },
      { label: RUIN_TEXT.export, sub: RUIN_TEXT.exportSub, act: 'cold-export', fn: () => exportRuin() },
      { label: RUIN_TEXT.leave, act: 'cold-leave', fn: () => ctx.quit() },
    ]), { help: null });
  }
  function openAnnals(backTo = false) { openSheet(RUIN_TEXT.annals, (el) => annalsView(el, s), { back: backTo }); }
  async function exportRuin() {
    toast.show($t('shell.preparingTheExport'));
    try {
      if (!ruin.prep) ruin.prep = prepareRuinExport(s.id, s).catch(() => null);
      let prep = await ruin.prep;
      if (!prep) { ruin.prep = null; prep = await prepareRuinExport(s.id, s); ruin.prep = Promise.resolve(prep); }
      const r = await shareRuinExport(prep);
      const t = exportedText(r);
      if (t) toast.show(t, r.ok ? '' : 'bad');
    } catch (e) { toast.show($t('shell.theExportFailed', { v1: e && e.message ? e.message : e }), 'bad'); }
  }
  function ruinTab(id) {
    if (id === 'annals') openAnnals(false);
    else if (id === 'end') showEnd();
    else if (id === 'export') exportRuin();
    else if (id === 'leave') ctx.quit();
  }
  const onFallen = (e) => { const d = (e && e.detail) || {}; if (d.id === s.id && !ruin.on) enterRuin(true); };
  window.addEventListener('ec2:fallen', onFallen);

  let backupDue = null;   // a backup card that waits for a free map
  const CARD_WAIT = 2500;   // ms without a tap before a prompt card opens: it came up under the finger (v0.12.3)
  const cardFree = () => !mapBusy('prompts') && sinceTap() > CARD_WAIT && !intros.hints().pending.length;   // a hint for right now goes first
  const showBackup = () => { if (backupDue && cardFree()) { prompts.showBackup(backupDue); backupDue = null; } };
  function uiSecond() {
    // the fall: A's checkFall saves the final state once and fires 'ec2:fallen' (idempotent)
    if (!ruin.on && isFallen(s)) { try { checkFall(); } catch (_) { /* Node */ } if (!ruin.on) enterRuin(true); }
    if (ruin.on) { renderClock(); return; }
    perkToasts();
    if (levels) levels.tick();
    guide.check();
    tracker.update(); renderAlerts(false);
    for (const ev of watch.poll()) onThreat(ev);
    ledger.check();
    try { cityLetters(s); } catch (_) { /* no city record */ }
    letters.check(!ui.sheet && !ui.tool && !ledger.open && !ui.panel && !ordering());   // a letter waits while the player gives orders: the tap meant for the ground would only close it
    if (prompts.open || cardFree()) prompts.check();
    showBackup();
    intros.check();
    if (explain) explain.check();   // v0.9.7 UX
    if (oreKey) oreKey.check();   // v0.9.8 ORE
    renderThreat();
  }
  const guideT = setInterval(uiSecond, 1000);
  const onBackup = (e) => { const d = (e && e.detail) || {}; if (!d.id || d.id === s.id) { backupDue = d; showBackup(); } };
  window.addEventListener('ec2:backup', onBackup);
  // storage alerts (slots.js STORAGE_ALERTS: full, limited, a save missing): the player text as a toast, once a minute per kind
  const storageSeen = {};
  const onStorage = (e) => { const d = (e && e.detail) || {}; const now = Date.now(); if (!d.text || now - (storageSeen[d.kind] || 0) < 60000) return; storageSeen[d.kind] = now; toast.show(d.text, d.kind === 'limited' ? '' : 'bad'); };
  window.addEventListener('ec2:storage', onStorage);

  // drafted orders draw a line from each colonist to its target for 1.5 s (10.2)
  let orderLines = null;
  const orderHook = (g, st, view) => {
    if (!orderLines) return;
    const age = performance.now() - orderLines.t0;
    if (age > 1500) { orderLines = null; return; }
    const k = 1 / view.z, a = 1 - age / 1500;
    const tx = orderLines.target.foe ? orderLines.target.foe.x : (orderLines.target.x + 0.5) * TILE;
    const ty = orderLines.target.foe ? orderLines.target.foe.y : (orderLines.target.y + 0.5) * TILE;
    g.save();
    g.strokeStyle = orderLines.target.foe ? `rgba(239,107,85,${a})` : `rgba(240,200,106,${a})`;
    g.lineWidth = 2.5 * k; g.setLineDash([8 * k, 6 * k]);
    for (const id of orderLines.ids) { const c = s.col.find((x) => x.id === id); if (!c) continue; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(tx, ty); g.stroke(); }
    g.setLineDash([]); g.beginPath(); g.arc(tx, ty, 10 * k, 0, Math.PI * 2); g.stroke();
    g.restore();
    loop.poke();
  };
  BUS.draw.overlay.push(orderHook);

  // ---- go ------------------------------------------------------------------------------------------
  // a Ruin (or a hold with no one in it) opens on the hold centre (colony/centre.js; v0.6.2: no Hearth)
  const centre = ruin.on || !s.col.length ? holdCentre(s) : null;
  if (centre) { if (deep && cam.setLevel) cam.setLevel(centre[2]); cam.centerOn((centre[0] + 0.5) * TILE, (centre[1] + 0.5) * TILE, false); }
  else if (s.col.length) cam.centerOn(s.col.reduce((a, c) => a + c.x, 0) / s.col.length, s.col.reduce((a, c) => a + c.y, 0) / s.col.length, false);
  else cam.centerOn((W * TILE) / 2, (H * TILE) / 2, false);
  layout();
  loop.start();
  tracker.update(); renderAlerts(); renderThreat();
  if (ruin.on) enterRuin(false);
  else if (api.resumed) onResume();

  const shell = {
    state: s, renderer: r, camera: cam, loop, ui, speed, loupe, toast, ctx, guide, ledger, prompts, alerts: tracker, letters, ambience: amb, overlays: ov, explain, oreKey,
    get levels() { return levels; }, viewZ, setLevel: (z) => setZ(z, 'test'),
    alertGo: (id) => { const a = tracker.list().find((x) => x.id === id); if (a) alertGo(a); return !!a; },
    get ruin() { return ruin.on; }, showEnd: () => showEnd(), openAnnals: () => openAnnals(false),
    setSpeed: (v) => { setSpeed(v); speed.render(); }, resume: () => onResume(), uiSecond: () => uiSecond(),
    select, closePeek, openSubjectSheet: (sel, tab) => openSubjectSheet(ctx, sel, tab), startTool, endTool, togglePanel, openPanel,
    openMenu: () => openMenu(ctx, api), openColony: (tab) => openColony(ctx, tab),
    /** Gate and spike probe: the world rect now, and the 10.1 plan for this viewport. */
    metrics: () => ({ world: measureWorld(doc), plan: plannedWorld(innerWidth, innerHeight, safeInsets(doc)), landscape: ui.landscape, insets: safeInsets(doc) }),
    worldToScreen: (wx, wy) => { const rc = canvas.getBoundingClientRect(), p = cam.worldToScreen(wx, wy); return { x: rc.left + p.x, y: rc.top + p.y }; },
    /** Screen point (page px) of the centre of tile (x, y). */
    tileToScreen: (x, y) => { const rc = canvas.getBoundingClientRect(), p = cam.worldToScreen((x + 0.5) * TILE, (y + 0.5) * TILE); return { x: rc.left + p.x, y: rc.top + p.y }; },
    destroy() {
      loop.stop(); if (railRO) railRO.disconnect(); clearInterval(autosave); clearTimeout(warmT); clearInterval(guideT); guide.destroy(); clearTimeout(stockT); r.dispose(); input.reset();
      letters.destroy(); if (ov) ov.destroy(); if (explain) explain.destroy(); if (labels) labels.destroy(); if (oreKey) oreKey.destroy(); mech.destroy(); for (const hk of [oreHook, levelHook]) { const k = BUS.draw.overlay.indexOf(hk); if (k >= 0) BUS.draw.overlay.splice(k, 1); } offDowned(); offDied(); offSteam(); window.removeEventListener('ec2:settings', onSettings);
      amb.stop(); for (const ev of ['pointerdown', 'touchend', 'click']) window.removeEventListener(ev, unlockAudio, { capture: true }); document.removeEventListener('visibilitychange', onVis);
      if (levels) levels.destroy();
      { const k = BUS.draw.overlay.indexOf(orderHook); if (k >= 0) BUS.draw.overlay.splice(k, 1); }
      window.removeEventListener('ec2:backup', onBackup);
      window.removeEventListener('ec2:storage', onStorage);
      window.removeEventListener('ec2:fallen', onFallen);
      ledger.el.remove(); prompts.el.remove(); intros.destroy();
      if (drawHook) { const k = BUS.draw.overlay.indexOf(drawHook); if (k >= 0) BUS.draw.overlay.splice(k, 1); drawHook = null; }
      window.removeEventListener('resize', layout);
      window.removeEventListener('ec2:resume', onResume);
      if (window.visualViewport) visualViewport.removeEventListener('resize', layout);
      speed.close(); speed.fan.remove(); speed.scrim.remove();
      toast.clear(); clear(root); root.classList.add('hidden');
      body.classList.remove('ec-game', 'ec-ruin', 'land', 'narrow', 'paused', 'rail-hidden', 'has-peek', 'has-panel', 'has-sheet', 'tooling', 'has-ledger', 'has-prompt', 'wgest', 'has-lvrow');
      // a fresh canvas drops the gesture listeners and the 2D context with the old one
      const fresh = canvas.cloneNode(false); fresh.classList.remove('ec-world'); fresh.width = fresh.height = 0;
      canvas.replaceWith(fresh);
    },
  };
  return shell;
}

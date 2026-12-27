// UI boot (owner I). Joins the shell API of js/main.js (owner A: state, saves, lifecycle, debug hook)
// to the screens of js/ui: the title (front.js) and the in-game shell (shell.js).
//
// Until main.js calls mountTitle itself (its header names that contract), index.html loads this
// module after main.js. The title then lives in #title and A's Stage 0 placeholder in #screens is
// hidden by the CSS (body.ec-ui). mountTitle is idempotent, so when A starts calling
// mountTitle(#screens, api) the one title simply moves there.
// `?debug=1&scene=...` belongs to the renderer's debug scenes: the UI stays out of the way.
// `?debug=1&demo=1` fills a new colony with the demo fixture (js/ui/demo.js).
// `?debug=1&safe=t,r,b,l` emulates safe-area insets (layout.js).
import { app, continueColony, attachRealm, prepareBackup, backupFresh, saveNow, backupColony, skipBackup, moveToApp, pasteColonyFromSafari, importColonyFile, isStandalone, storageInfo, readSettings, writeSettings, colonyRoom } from '../main.js';
import { listColonies, exportBlob, importBlob, listCards, listDistricts, readDawn, writeSlot, cardOf } from '../game/save/slots.js';
import { saveBlob } from '../game/save/colonysave.js';
import { resolveCity } from '../game/save/citystore.js';
import { districtOf } from '../game/city/record.js';
import { cityTagOf } from '../game/city/outbox.js';
import { liveCity, setLiveCity, resumeLive, beginSwitch, finishSwitch, commitCity } from '../game/city/switch.js';
import { installSim, foundColony, FORTRESS_D } from '../game/core/setup.js';
import { fortressRequested, ARRIVALS, SCALE2, POLITY, ERAS2, CITYTYPE } from '../game/core/flags.js';
import { ensureCity } from '../game/city/citytype.js';
import { ensureTreasury } from '../game/colony/trade.js';
import { ensureCodes } from '../game/city/laws.js';
import { ensureReach } from '../game/people/mood.js';
import { ensurePolity } from '../game/city/index.js';
import { randomSeedText } from '../engine/rng.js';
import { STAGE } from './stage.js';
import { applyCommand } from '../game/core/commands.js';
import { starterAid } from '../game/people/forage.js';
import { mountTitle, unmountTitle } from './front.js';
import { mountShell } from './shell.js';
import { emulateInsets } from './layout.js';
import { installFrame } from './frame.js';
import { t } from './strings.js';
import { foundColonyAsync } from './regioncard.js';
import { HOLD_SIZE_ROWS } from '../data/worldgen.js';
// ---- v0.8 WRK (the sim in a worker) ----
import { startHost, stopHost, warmHost, fallbackToMain } from '../main.js';
import { markWorldDirty } from '../engine/render/index.js';

const IN_BROWSER = typeof window !== 'undefined' && typeof document !== 'undefined';

export const ui = { shell: null, title: null, demo: null, params: null };

/**
 * The sim for the stage the UI offers (stage.js). main.js's ensureSim still installs Stage 1a (owner
 * A); until it installs STAGE itself, the UI founds Stage 1b colonies here and re-installs STAGE after
 * main.js loads one. installSim is idempotent.
 */
export function useStage() { return installSim({ stage: STAGE }); }
/** Title > New colony at the UI's stage: deterministic in the seed, saved at once. */
export function foundNew(seed = randomSeedText(), opts = {}) {
  useStage();
  const room = colonyRoom ? colonyRoom() : null;
  if (room) throw new Error(room);
  const d = fortressRequested(typeof location !== 'undefined' ? location.search : '') ? FORTRESS_D : 1;   // Stage Z1: ?fortress=1 (flags.js)
  const foundOpts = { seed, name: opts.name || t('app.theHold'), start: opts.start || null, difficulty: opts.difficulty || null, storyteller: opts.storyteller || null, d, realm: opts.realm || null, rx: opts.rx, ry: opts.ry, prep: opts.prep || null, size: opts.size || null };
  const row = HOLD_SIZE_ROWS.find((r) => r.id === opts.size);
  // C2.7: Large and Huge holds found over frames (a Promise of the state); the rest at once
  if (row && row.chunked) return foundColonyAsync(foundOpts, { onProgress: opts.onProgress || null }).then((s) => finishFound(s, opts));
  return finishFound(foundColony(foundOpts), opts);
}
function finishFound(s, opts) {
  // STARVE: a hold founded from the title forages when its stores run low and starts with the watch's spears and
  // provisions, never a field (v0.6.2; people/forage.js); holds founded by the tools (foundColony) keep their hashes
  if (opts.aid !== false) starterAid(s);
  if (ARRIVALS) { s.st.v = 2; if (s.realm) s.realm.tv = 2; }   // C1.9: a new hold starts on the arrivals rules
  newHoldRecords(s);
  // 9.3 step 5: the world just founded in is the sim's record from the first tick (enter() reads it from the store otherwise)
  if (opts.realm && s.realm && opts.realm.tables && (opts.realm.wid >>> 0) === (s.realm.wid >>> 0)) { if (!s.rt) s.rt = {}; s.rt.realm = opts.realm; }
  app.s = s; app.log = [];
  saveNow('new').catch(() => null);
  return s;
}

/** The records every new hold keeps, as main.js newColony gives them (C2.10 scale rules, C3.8 polity, C4.7 treasury,
 *  law codes and reach, C5.6 city): a hold founded from the title plays the same before and after a reload. */
export function newHoldRecords(s) {
  if (SCALE2) s.rules = 2;
  if (POLITY) ensurePolity(s);
  if (ERAS2) { ensureTreasury(s); if (POLITY) ensureCodes(s); ensureReach(s); }
  if (CITYTYPE) ensureCity(s);
  return s;
}

/** The API handed to mountTitle (contract in front.js). */
export function titleApi() {
  return {
    listColonies,
    newColony: (o = {}) => {
      const s0 = foundNew(o.seed || randomSeedText(), o);
      if (s0 && typeof s0.then === 'function') return s0.then((s) => { ui.demo = null; return s; });   // C2.7 chunked founding
      const s = s0;
      ui.demo = null;
      if (ui.params && ui.params.has('debug') && ui.params.get('demo') === '1') {
        // debug fixture only (never without ?debug=1)
        return import('./demo.js').then((m) => { ui.demo = m.seedDemo(s); return s; });
      }
      return s;
    },
    continueColony: (id) => continueColony(id).then(async (s) => { useStage(); if (s) await openCity(s, id); return s; }),
    colonyRoom: () => (colonyRoom ? colonyRoom() : null),
    readSettings: () => readSettings(),
    writeSettings: (p) => writeSettings(p),
    pasteColonyFromSafari: (text) => pasteColonyFromSafari(text),
    importColonyFile: (f) => importColonyFile(f),
    isStandalone: () => isStandalone(),
    importBlob: (x) => importBlob(x),
    enter: (s, o) => enter(s, o),
  };
}

export async function enter(sOrPromise, opts = {}) {
  const s = await sOrPromise;
  if (!s) return;
  await attachRealm(s);   // 9.3 step 5: founding, Continue and Go there all play on the world record
  app.s = s;
  // v0.8 WRK: the sim host: a module worker (the shell reads its mirror, s) or, as before, the main thread
  const mode = opts.keepHost ? { mode: 'main', why: null } : await startHost(s, { stage: STAGE, mark: markWorldDirty, onAck: (acks) => onAcks(acks), onFail: (why) => onHostFail(why) });
  if (app.s !== s) return;
  unmountTitle();
  const titleRoot = document.getElementById('title');
  if (titleRoot) titleRoot.hidden = true;
  ui.shell = mountShell(document.getElementById('hud'), {
    state: s,
    demo: ui.demo,
    // then(result): the command's full result, at once on the main thread, when the worker has applied it there (v0.8.5)
    send: (cmd, then = null) => { if (app.host && app.host.state === s) return app.host.send(cmd, then); const r = applyCommand(s, cmd, app.log); if (then) then(r); return r; },
    resumed: !!opts.resumed,
    saveNow: () => saveCity(),
    exportBlob: (id) => exportBlob(id),
    backupColony: (id) => backupColony(id),
    prepareBackup: (id) => (backupFresh(id) ? Promise.resolve(app.backupFile) : prepareBackup(id)),
    skipBackup: () => skipBackup(),
    moveToApp: (id) => moveToApp(id),
    isStandalone: () => isStandalone(),
    storageInfo: () => storageInfo(),
    readSettings: () => readSettings(),
    writeSettings: (patch) => writeSettings(patch),
    quit: (o) => { const go = () => { setLiveCity(null); showTitle(o && o.view); }; if (o && o.saved) go(); else saveCity().catch(() => null).finally(go); },
    goDistrict: (to) => goDistrict(to),
    liveCity: () => liveCity(),
  });
  if (window.__ec) window.__ec.ui = ui;
  if (app.host && app.host.mode === 'worker' && app.host.state === s) ui.shell.loop.host = app.host;   // the loop draws; the worker ticks
  else if (mode.why && mode.why !== 'closed') hostToast();
}

// ---- v0.8 WRK: the worker's command results, and the fallback to the main thread ---------------------------------
/** The worker applied commands: a refused one says why (as the shell's send would have); an open sheet redraws. */
function onAcks(acks) {
  const sh = ui.shell;
  if (!sh) return;
  for (const [, ok, reason] of acks) {
    if (ok || !reason) continue;
    const why = String(reason);
    sh.toast.show(why.charAt(0).toUpperCase() + why.slice(1) + (/[.!?]$/.test(why) ? '' : '.'), 'bad');
  }
  try { if (sh.ui.sheet) sh.ctx.refreshSheet(); } catch (_) { /* the sheet closed meanwhile */ }
  sh.loop.poke();
}
function hostToast() { if (ui.shell) ui.shell.toast.show(t('wrk.mainThread')); }
/** The worker died mid-game: the newest blob loads on the main thread and the shell re-enters on it. */
async function onHostFail(why) {
  const s2 = await fallbackToMain(why).catch(() => null);
  if (!s2) { showTitle(); return; }
  if (ui.shell) { ui.shell.destroy(); ui.shell = null; }
  await enter(s2, { resumed: true, keepHost: true });
  hostToast();
}

// ---- The city load path and "Go there" (EMBERCROWN-CITY.md 4.2, 4.4; step C7.3, owner A with M) -------------
/**
 * A district of a city was loaded (Continue): find its record (the store, else the newest district dawn blob),
 * catch the record up to the district (abstract hours replayed, the outbox applied once) and commit both in one
 * transaction. A hold that is not in a city, or whose record is lost, loads as itself.
 */
export async function openCity(s, id = s && s.id) {
  setLiveCity(null);
  const tag = cityTagOf(s), card = listCards().find((c) => c.id === id) || null;
  const cityId = tag ? tag.city : card && Number.isInteger(card.city) ? card.city >>> 0 : null;
  if (cityId === null) return null;
  const dist = tag ? tag.dist : card.district | 0;
  let rec = null;
  try { rec = await resolveCity(cityId, listDistricts(cityId).map((c) => c.id), readDawn); } catch (_) { rec = null; }
  if (!rec || !districtOf(rec, dist)) return null;
  const r = resumeLive(rec, s, dist);
  setLiveCity(rec);
  if (r.hours > 0 || r.reconciled) await writeCity(s, rec).catch(() => null);
  return rec;
}
async function writeCity(s, rec) {
  const bytes = await saveBlob(s);
  return writeSlot(s.id, bytes, cardOf(s), { city: rec });
}
/** Save the hold on screen; a district of a city commits its record in the same transaction. */
export async function saveCity() {
  const s = app.s, rec = liveCity();
  if (!s || !rec || !Number.isInteger(s.cityId)) return saveNow();
  commitCity(rec, s);
  return writeCity(s, rec);
}
/**
 * "Go there" (4.4): the goDistrict command, the live district saved with the record (rates captured, marked
 * abstract), the target loaded behind the travel card (switch.onTravel), reconciled and saved, and the shell
 * re-entered on it. Returns { card, summary, ms } (ms: the switch, measured for EMBERCROWN-CITY.md 11).
 */
export async function goDistrict(to) {
  const s = app.s, rec = liveCity();
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const { from, card } = beginSwitch(rec, s, to | 0, app.log);
  await writeCity(s, rec);
  const target = districtOf(rec, to | 0);
  let s2 = null;
  try { s2 = await continueColony(target.slot); } catch (_) { s2 = null; }
  if (!s2) {   // the target cannot be read: stay where we were (its slot is intact; the record goes back to it)
    rec.live = from;
    app.s = s;
    await writeCity(s, rec).catch(() => null);
    throw new Error('That district could not be loaded. Its saves may be damaged.');
  }
  useStage();
  const summary = finishSwitch(rec, s2);
  await writeCity(s2, rec).catch(() => null);
  const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  if (ui.shell) { ui.shell.destroy(); ui.shell = null; }
  await enter(s2, { resumed: true });
  return { card, summary, ms };
}

export function showTitle(view) {
  if (ui.shell) { ui.shell.destroy(); ui.shell = null; }
  stopHost();
  app.s = null;
  const root = document.getElementById('title') || document.getElementById('screens');
  root.hidden = false;
  ui.title = mountTitle(root, titleApi(), { view });
  setTimeout(() => { if (ui.title && !ui.shell) warmHost(); }, 300);   // the title is painted first
  return ui.title;
}

function boot() {
  ui.params = new URLSearchParams(location.search);
  if (ui.params.has('debug') && ui.params.get('scene')) return;
  if (ui.params.has('debug')) emulateInsets(ui.params);
  installFrame();
  showTitle();
  // main.js promotes a pagehide quick-save asynchronously at boot; show its colony once it lands
  const again = () => { if (ui.title && !ui.shell) ui.title.refresh(); };
  setTimeout(again, 400); setTimeout(again, 1500);
  window.__ecUI = ui;
}

if (IN_BROWSER) boot();

// Small-phone checks (375x667, touch): messages, menus, dialogs, bulk orders, unexplored ground, how games end.
// Run: node games/exodus/tools/test-phone.mjs [screenshotDir]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const file = 'file://' + path.join(here, '../../../docs/exodus/index.html'), shots = process.argv[2];
const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok:', m); };
const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); };
const ev = (f, a) => page.evaluate(f, a);
await page.goto(file); await page.waitForSelector('text=New game');
await ev(() => {
  Settings.set('tips', false);
  // play a small game with every seat on automatic up to a turn, then hand seat 0 to the player
  window.playTo = (seed, turn) => { const G = HX.makeGame({ size: 'small', rivals: 2, seed }); while (G.turn < turn || G.active !== 0) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); } G.offers = []; return G; };
  window.quiet = () => { const G = UI.G; while (HX.pendingStory(G, UI.pid)) HX.resolveStory(G, UI.pid, 0); if (HX.pendingEvent(G, UI.pid)) { const o = HX.pendingEvent(G, UI.pid).options.find(x => x.ok); HX.resolveEvent(G, UI.pid, o.i); } if (HX.pendingQuestOffer(G, UI.pid)) HX.acceptQuest(G, UI.pid, -1); closeModal(); };
});

// ---- the opening: landing dialog, unexplored ground, camera ----
await ev(() => { enterGame(HX.makeGame({ size: 'small', rivals: 2, seed: 'phone-1' })); });
await page.waitForSelector('.dlg h4:has-text("Choose where the ark comes down")');
check(await ev(() => { const d = document.querySelector('.dlg').getBoundingClientRect(); return d.top >= 0 && d.bottom <= innerHeight + 1; }), 'the landing dialog fits a 375x667 screen');
await shot('phone-1-landing');
await ev(() => { const b = [...document.querySelectorAll('.dlg button')].pop(); b.scrollIntoView(); });
check(await ev(() => { const b = [...document.querySelectorAll('.dlg button')].pop().getBoundingClientRect(); return b.bottom <= innerHeight && b.top >= 0; }), 'its last button can be scrolled into view');
await ev(() => { closeModal(); HX.chooseLanding(UI.G, UI.pid, 0); renderer.landing = null; beginHumanTurnUI(true); });
await page.waitForTimeout(700); await ev(() => quiet());
await shot('phone-2-opening');
{
  const o = await ev(() => { const v = renderer.view(), u = UI.G.units.find(x => x.owner === UI.pid && x.type === 'settler'), p = renderer.screenOf ? renderer.screenOf(u.tile) : null; return { z: renderer.cam.z, v, p, seen: renderer.isOnScreen(u.tile) }; });
  check(o.z >= 0.9 && o.seen, `the opening view is close in (zoom ${o.z.toFixed(2)}) with the first colony pod on screen`);
}
// the ground nobody has seen: textured, and the same whatever lies under it
const scan = seed => ev(async seed => {
  UI.G = null; const G = HX.makeGame({ size: 'small', rivals: 2, seed }); G.players[0].explored.fill(0); G.players[0]._vis.fill(0); G.units = G.units.filter(u => u.owner !== 0);
  const r = renderer, keep = r.G; r.setGame(G, 0); r.scanX = 0; r.cam.z = 1; r.cam.x = r.worldW / 2; r.cam.y = r.worldH / 2; r.camAnim = null;
  for (let k = 0; k < 40; k++) { r.request(); await new Promise(f => requestAnimationFrame(f)); }
  const cv = $('map'), c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0);
  const d = x.getImageData(0, Math.round(cv.height * .25), cv.width, Math.round(cv.height * .4)).data; let min = 255, max = 0, sum = 0, h = 0;
  for (let i = 0; i < d.length; i += 4) { const l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; min = Math.min(min, l); max = Math.max(max, l); sum += l; h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) | 0; }
  return { min, max, avg: sum / (d.length / 4), h };
}, seed);
const s1 = await scan('scan-a'), s2 = await scan('scan-b');
check(s1.max - s1.min > 12 && s1.avg > 14 && s1.avg < 70, `unexplored ground is a dim texture, not flat black (light ${s1.min.toFixed(0)} to ${s1.max.toFixed(0)}, mean ${s1.avg.toFixed(0)})`);
check(s1.h === s2.h, 'two different planets look the same until they are explored');

// ---- the map buttons ----
await ev(() => { enterGame(playTo('phone-2', 30)); quiet(); });
await page.waitForTimeout(500); await ev(() => quiet());
{
  const c = await ev(() => { const v = [...document.querySelectorAll('#mapBtns button')].filter(b => b.offsetParent); return { n: v.length, alerts: document.querySelectorAll('#alerts button').length, hub: HUB.map(x => x[0]) }; });
  check(c.n === 1 + c.alerts, `only the command menu and ${c.alerts} buttons that need attention stand on the map`);
  const bad = [];
  for (const id of c.hub) {
    if (id === 'btnLens' || await ev(i => $(i).hidden, id)) continue;
    await page.tap('#btnHub'); await page.tap('#' + id); await page.waitForTimeout(60);
    if (!await ev(() => !!document.querySelector('#screens .screen, #modal .dlg'))) bad.push(id);
    if (!await ev(() => $('hub').hidden)) bad.push(id + ' leaves the menu open');
    await ev(() => { closeModal(); closeScreens(); quiet(); });
  }
  check(!bad.length, 'every function opens in two taps ' + bad.join(', '));
  await page.tap('#btnHub'); check(await ev(() => [...document.querySelectorAll('#hub button')].filter(b => b.offsetParent).every(b => b.offsetHeight >= 44 && b.offsetWidth >= 44)), 'command menu buttons are at least 44pt');
  await shot('phone-3-menu'); await page.touchscreen.tap(40, 560); check(await ev(() => $('hub').hidden), 'a tap beside the menu closes it');
}

// ---- orders for many units ----
{
  await ev(() => { const G = UI.G, home = G.cities.find(c => c.owner === 0); for (const u of G.units.filter(x => x.owner === 0)) { u.order = null; u.skip = false; } let n = 0; for (const t of G._grid.within(home.tile, 5)) { if (n >= 5) break; if (HX.cityAt ? false : G._cityAt.has(t)) continue; if (G._mil.has(t) || G._civ.has(t) || !TERRAIN[G.map.terrain[t]].land || TERRAIN[G.map.terrain[t]].impassable) continue; spawnUnit(G, n < 4 ? 'militia' : 'builder', 0, t); n++; } for (const u of G.units) if (u.owner === 0) u.moves = Math.max(1, u.moves); updateHUD(); });
  await page.tap('#btnOrders'); await page.waitForSelector('#orders button:has-text("Fortify all")'); await shot('phone-4-orders');
  check(await ev(() => { const b = document.querySelector('#orders .popbox').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }), 'the orders menu fits the screen');
  await page.tap('#orders button:has-text("Fortify all")');
  const r = await ev(() => { const mine = UI.G.units.filter(u => u.owner === 0); return { men: mine.filter(u => u.type === 'militia' && u.moves > 0 && !u.order).length, rig: mine.some(u => u.type === 'builder' && !u.order), said: $('toasts').textContent }; });
  check(r.men === 0 && r.rig && /hold position/.test(r.said), 'Fortify all covers the soldiers, leaves Riggers waiting and says so');
  await page.tap('#btnOrders'); await page.tap('#orders button:has-text("Wake all")');
  check(await ev(() => HX.orderGroups(UI.G, 0).resting.length === 0), 'Wake all brings them back');
}

// ---- messages ----
{
  await ev(() => { $('toasts').replaceChildren(); $('busy').textContent = 'The Ironveil Directorate are moving…'; $('busy').hidden = false; for (const m of ['Granite Hollow has finished Perimeter Walls and needs something new to build.', 'Your Explorer was lashed by a Veil storm in the open and lost 12 health.', 'Research complete: Alien Biology.', 'One more message.']) toast(m); });
  const b = await ev(() => { const r = e => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }; return { busy: $('busy').offsetParent ? r($('busy')) : null, toasts: [...document.querySelectorAll('#toasts .toast')].map(r), bar: r($('turnbar')) }; });
  const hit = (a, c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] - .5 && c[1] < a[3] - .5;
  check(b.busy && b.toasts.length === 3 && !b.toasts.some(t => hit(t, b.busy) || hit(t, b.bar)) && !b.toasts.some((t, i) => b.toasts.some((o, j) => j > i && hit(t, o))), 'the busy line, three messages and the turn bar never cover each other');
  await shot('phone-5-messages'); await ev(() => { $('busy').hidden = true; $('toasts').replaceChildren(); });
  // messages use the drawn icons, step aside for an open menu, and come back when it closes
  for (const [btn, menu] of [['#btnHub', '#hub'], ['#btnOrders', '#orders']]) {
    await ev(() => { $('toasts').replaceChildren(); for (const m of ['🔍 The Nest: leave offerings at the nest.', '🦗 Blood on the Steppe: study the carcass.', 'Granite Hollow needs something to build.']) toast(m, 5, 1200); });
    await page.waitForFunction(() => document.querySelectorAll('#toasts svg').length === 2, null, { timeout: 5000 }).catch(() => {});
    check(await ev(() => document.querySelectorAll('#toasts svg').length === 2 && !/\p{Extended_Pictographic}/u.test($('toasts').textContent)), 'messages use the drawn icons, not emoji');
    const look = () => ev(sel => { const covered = [...document.querySelectorAll(sel + ' button')].filter(b => b.offsetParent).filter(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !e || !b.contains(e); }).length; return { open: !document.querySelector(sel).hidden, seen: [...document.querySelectorAll('#toasts .toast')].filter(t => getComputedStyle(t).visibility !== 'hidden').length, kept: document.querySelectorAll('#toasts .toast').length, covered }; }, menu);
    await page.tap(btn); await page.waitForTimeout(150); const m0 = await look(); await page.waitForTimeout(1500); const m = await look(); // at once, and after the messages would have run out
    check(m0.open && m0.kept === 3 && m0.seen === 0 && m0.covered === 0 && m.seen === 0, `messages do not cover the open menu ${menu} (${JSON.stringify(m0)})`);
    await ev(sel => { (sel === '#hub' ? openHub : openOrders)(false); }, menu);
    check(m.kept === 3 && await ev(() => [...document.querySelectorAll('#toasts .toast')].every(t => getComputedStyle(t).visibility === 'visible')), 'the messages come back when the menu closes');
  }
  await ev(() => { $('toasts').replaceChildren(); });
  // a message about a place takes the camera there
  const moved = await ev(async () => { const G = UI.G, c = G.cities.find(x => x.owner === 0), far = G._grid.N - 40; renderer.cam.x = renderer.tileWX(far); renderer.cam.y = renderer.tileWY(far); renderer.camAnim = null; toast('Something happened here.', c.tile); return c.tile; });
  await page.tap('#toasts .toast'); await page.waitForTimeout(700);
  check(await ev(t => renderer.isOnScreen(t), moved), 'tapping a message about a place shows that place');
  // messages raised on a full screen are not hidden behind it
  await page.tap('#btnMenu'); await page.tap('text=Save game'); await page.tap('.slot >> nth=0 >> button'); await page.waitForSelector('#toasts .toast');
  check(await ev(() => { const el = document.querySelector('#toasts .toast'), t = el.getBoundingClientRect(); el.style.pointerEvents = 'auto'; /* plain messages let taps through; for the look-up they count */ const e = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); return !!e && !!e.closest('.toast'); }), 'a message raised on a full screen can be read');
  await shot('phone-6-saved'); await ev(() => { closeScreens(); quiet(); });
}

// ---- screens open solid, and stay still when asked to ----
{
  const first = await ev(() => { const out = []; for (const f of [showTech, showEmpire, showPolicies, showDiplomacy, showVictory, () => showCity(UI.G.cities.find(c => c.owner === 0))]) { closeScreens(); f(); const el = document.querySelector('#screens .screen'), cs = getComputedStyle(el), alpha = (cs.backgroundColor.match(/[\d.]+/g) || [])[3];
    const fades = document.getAnimations().filter(a => a.effect.target && el.contains(a.effect.target) && a.effect.target.contains(el.querySelector('h2')) && a.effect.getKeyframes().some(k => k.opacity !== undefined)).length;
    out.push(cs.opacity === '1' && (alpha === undefined || +alpha === 1) && !fades); } closeScreens(); return out; });
  check(first.every(Boolean), 'screens are solid from their first frame ' + JSON.stringify(first));
  const again = await ev(() => { showEmpire(); document.getAnimations().forEach(a => a.finish()); showEmpire(); return document.getAnimations().filter(a => a.effect.target && a.effect.target.closest('#screens') && a.playState === 'running' && a.effect.getComputedTiming().duration > 20).length; });
  check(again === 0, 'redrawing the open screen does not play its entrance again');
  const running = () => ev(() => { closeScreens(); showTech(); confirmDlg('Test', 'Test', 'OK', () => {}); const n = document.getAnimations().filter(a => a.effect.getComputedTiming().duration > 20).length; closeModal(); closeScreens(); return n; });
  const normal = await running(); await ev(() => { Settings.set('anim', 'off'); stillness(); }); const off = await running(); await ev(() => { Settings.set('anim', 'normal'); stillness(); });
  await page.emulateMedia({ reducedMotion: 'reduce' }); const reduced = await running(); await page.emulateMedia({ reducedMotion: 'no-preference' });
  check(normal > 0 && off === 0 && reduced === 0, `no motion with animation off or reduced motion on (${normal}, ${off}, ${reduced})`);
}

// ---- every colony event fits, and drawn icons cover every glyph in the game data ----
{
  const bad = await ev(() => { const G = UI.G, c = G.cities.find(x => x.owner === 0), P = G.players[0], out = []; P.gold = 5000; closeScreens();
    for (const E of HX.EVENTS) { P.evChain = null; let x = null; for (let k = 0; k < 6 && !x; k++) x = E.setup(G, 0, { city: c.id, name: c.name }); if (!x) continue; G.pendingEvents = { 0: { key: E.key, ctx: x, turn: G.turn } }; closeModal(); showPendingEvent(); const d = document.querySelector('.dlg'); if (!d) { out.push(E.key + ' not shown'); continue; }
      const r = d.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight + 1 || d.scrollWidth > d.clientWidth + 1) out.push(E.key + ' does not fit'); if ([...d.querySelectorAll('button')].some(b => b.offsetHeight < 44 || b.scrollWidth > b.clientWidth + 1)) out.push(E.key + ' button'); }
    G.pendingEvents = {}; closeModal(); return out; });
  check(!bad.length, 'every event dialog fits 375x667 ' + bad.join(', '));
  const miss = await ev(() => { const seen = new Set(), out = new Set(), walk = (v, d) => { if (!v || d > 4 || seen.has(v)) return; if (typeof v === 'object') { seen.add(v); for (const k in v) { if (k === 'glyph' && typeof v[k] === 'string' && v[k]) { const ic = EMOJI_ICON[v[k]]; if (!ic || !ICON_PATHS[ic]) out.add(v[k]); } else walk(v[k], d + 1); } } };
    for (const t of [UNITS, BUILDINGS, RES, IMPROV, TECHS, CIVS, SECTORS, AFFINITIES, VIRTUE_TREES, HX.WONDERS, HX.PROJECTS, HX.RELICS, HX.CURSES, HX.OMENS, HX.QUESTS, HX.BOONS, GOALS, NATURAL, SATS, GREAT]) walk(t, 0); return [...out]; });
  check(!miss.length, 'every glyph in the game data has a drawn icon ' + miss.join(' '));
  const raw = []; for (const s of ['showTech()', 'showEmpire()', 'showPolicies()', 'showAffinity()', 'showDiplomacy()', 'showVictory()', 'showWorld()', 'showLog()', 'showCodex()', 'showSettings(showPause)', 'showHelp(showPause)', 'showCity(UI.G.cities.find(c => c.owner === 0))']) {
    await ev(s => { closeScreens(); eval(s); }, s); await page.waitForTimeout(80);
    raw.push(...await ev(s => { const m = document.body.innerText.match(/\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/gu); return m ? [s + ' ' + [...new Set(m)].join('')] : []; }, s));
  }
  check(!raw.length, 'no emoji are left in the text of the main screens ' + raw.join('; '));
  await ev(() => closeScreens());
}

// ---- old terrain art is released a little at a time ----
{
  const r = await ev(async () => { const R = renderer; R.request(); await new Promise(f => setTimeout(f, 400)); R.cam.z = 1.7; R.request(); for (let k = 0; k < 200 && R.spriteJob; k++) await new Promise(f => requestAnimationFrame(f)); await new Promise(f => setTimeout(f, 500));
    R.trash.length = 0; for (let k = 0; k < 60; k++) { const c = document.createElement('canvas'); c.width = c.height = 400; c.getContext('2d'); R.trash.push(c); }
    const all = R.trash.slice(), steps = []; let last = 60; R.request(); for (let k = 0; k < 40 && R.trash.length; k++) { await new Promise(f => requestAnimationFrame(f)); steps.push(last - R.trash.length); last = R.trash.length; } return { left: R.trash.length, most: Math.max(...steps), empty: all.every(c => c.width === 0) }; });
  check(r.left === 0 && r.empty && r.most <= 26, `discarded art is emptied over many frames (at most ${r.most} canvases between two looks)`);
}

// ---- how games end ----
const state = () => ev(() => ({ end: $('btnEnd').textContent, busy: UI.busy, modal: $('modal').textContent, screen: ($('screens').querySelector('h2') || {}).textContent || '' }));
{
  await ev(() => { const G = playTo('phone-3', 20); enterGame(G); quiet(); const real = HX.aiTakeTurn; let done = false;
    HX.aiTakeTurn = (g, pid) => { real(g, pid); if (!done && g === G && pid !== 0 && !g.players[pid].barbarian) { done = true; HX.aiTakeTurn = real; for (const u of g.units.filter(u => u.owner === 0)) HX.disbandUnit(g, u); for (const c of g.cities.filter(c => c.owner === 0)) captureCity(g, c, pid); } };
    reallyEndTurn(); });
  await page.waitForSelector('.dlg h4:has-text("Your faction has fallen")', { timeout: 15000 }).catch(() => {});
  const a = await state(); check(/Your faction has fallen/.test(a.modal) && !a.busy, 'losing the last colony in a rival\'s turn ends the game instead of waiting forever');
  await ev(() => { closeModal(); const G = playTo('phone-4', 20); G.over = { winner: 1, type: 'rootsong', turn: 20, seen: true }; closeScreens(); loadFromText(HX.serializeGame(G)); });
  await page.waitForSelector('.screen h2:has-text("Defeat")', { timeout: 8000 }).catch(() => {});
  const b = await state(); check(/Defeat/.test(b.screen) && !b.busy, 'loading a game that has been decided shows how it ended');
  await ev(() => { closeModal(); closeScreens(); const G = playTo('phone-5', 20); while (G.active === 0) { HX.aiTakeTurn(G, 0); HX.endPlayerTurn(G); } for (const u of G.units.filter(u => u.owner === 0)) HX.disbandUnit(G, u); G.cities = G.cities.filter(c => c.owner !== 0); G.players[0].alive = false; loadFromText(HX.serializeGame(G)); });
  await page.waitForSelector('.dlg h4:has-text("Your faction has fallen")', { timeout: 8000 }).catch(() => {});
  const c = await state(); check(/Your faction has fallen/.test(c.modal) && !c.busy, 'loading a lost game says so at once');
}
check(await ev(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
check(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
await browser.close();
console.log(fails ? `${fails} phone failures` : 'all phone checks passed');
process.exit(fails ? 1 : 0);

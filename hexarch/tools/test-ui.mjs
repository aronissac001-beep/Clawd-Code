// Drives the built page in headless Chromium at iPhone 14 size (390x844, DPR 3, touch).
// Run: node hexarch/tools/test-ui.mjs [screenshotDir]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
// use a local playwright if present, otherwise the global install
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const { chromium } = pw;
const file = 'file://' + path.join(here, '../../docs/hexarch/index.html');
const shots = process.argv[2];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok:', m); };
const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); };
// Taps a map tile the way a player would: once the camera has stopped and no message covers the map
// (tapping a message opens the place it is about, so a message that appears under the tap would move the camera instead).
const tapTile = async tile => { await page.waitForFunction(() => !renderer.camAnim); const [x, y] = await page.evaluate(t => { document.querySelectorAll('#toasts .toast').forEach(e => e.remove()); return renderer.posOf(t); }, tile); await page.touchscreen.tap(x, y); };
const shows = sel => page.waitForSelector(sel, { state: 'visible', timeout: 8000 }).then(() => true, () => false);

// map and empire tools live behind the hub button; one with a dot also stands on the map by itself
const tool = async id => { if (!await page.isVisible(id)) { await page.tap('#btnHub'); await page.waitForSelector(id, { state: 'visible' }); } await page.tap(id); };
await page.goto(file);
await page.waitForTimeout(500);
check(await page.isVisible('text=New game'), 'main menu shows');
await page.tap('text=Codex'); await page.waitForSelector('.screen h2:has-text("Codex")');
for (const t of ['Buildings', 'Wonders', 'Civilizations', 'World']) await page.tap(`.codextabs button:has-text("${t}")`);
check(await page.locator('.codex').count() > 10, 'codex lists entries');
await page.tap('.screen .bar button:has-text("Done")');
await shot('01-menu');
await page.tap('text=New game');
await page.waitForTimeout(150);
await shot('02-newgame');
check(await page.isVisible('text=Your civilization'), 'new game screen');
await page.tap('button.civ:has-text("Verdant Circle")');
await page.tap('.seg button:has-text("Small")');
await page.fill('input[type=text]', 'amber-falcon-417');
await page.tap('text=Start game');
await page.waitForSelector('#hud:not([hidden])', { timeout: 10000 });
await page.waitForTimeout(500);
await shot('03-start');
check(await page.evaluate(() => CIVS[UI.G.players[UI.pid].civ].key) === 'verdant', 'chosen civ is used');
check(await page.isVisible('#sel'), 'a unit is selected at game start');
await page.waitForTimeout(1200);
check(await page.isVisible('#tip:has-text("Welcome")'), 'first-game tip appears');
await shot('03b-tip');
await page.tap('#tip button:has-text("Got it")');
await page.evaluate(() => Settings.set('tips', false));

// all tap targets in the HUD are at least 44x44
const small = await page.evaluate(() => Array.from(document.querySelectorAll('#hud button')).filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [b.textContent, r.width, r.height]; }).filter(([, w, hh]) => w < 44 || hh < 44));
check(small.length === 0, 'HUD buttons are at least 44pt: ' + JSON.stringify(small));

// found the capital with the settler
const st = await page.evaluate(() => { const u = UI.G.units.find(x => x.owner === UI.pid && x.type === 'settler'); setSel({ k: 'unit', id: u.id }, true); return HX.canFoundCity(UI.G, u); });
await page.waitForTimeout(400);
if (st.ok) { await page.tap('#sel button:has-text("Found city")'); await page.waitForTimeout(500); }
check(await page.evaluate(() => UI.G.cities.some(c => c.owner === UI.pid)), 'capital founded via button');
await shot('04-city');

// tap-to-move: select the militia, tap a reachable tile twice
const moved = await page.evaluate(async () => {
  const G = UI.G, u = G.units.find(x => x.owner === UI.pid && x.type === 'militia');
  setSel({ k: 'unit', id: u.id }, true);
  await new Promise(r => setTimeout(r, 400));
  const reach = HX.reachableTiles(G, u);
  if (!reach.length) return { skipped: true };
  const t = reach[reach.length - 1], [x, y] = renderer.posOf(t);
  return { t, x, y, from: u.tile, id: u.id };
});
if (!moved.skipped) {
  await tapTile(moved.t);
  check(await shows('#sel button:has-text("Move here")'), 'first tap shows route preview');
  await shot('05-preview');
  await tapTile(moved.t);
  await page.waitForTimeout(700);
  const now = await page.evaluate(id => HX.unitById(UI.G, id).tile, moved.id);
  check(now === moved.t, 'second tap moves the unit');
  // undo (the move may have revealed tiles; pretend it did not so the button shows)
  await page.evaluate(id => { if (UI.undo) UI.undo.explored = exploredCount(UI.G); setSel({ k: 'unit', id }); }, moved.id);
  if (await page.isVisible('#sel button:has-text("Undo move")')) {
    await page.tap('#sel button:has-text("Undo move")'); await page.waitForTimeout(200);
    check(await page.evaluate(id => HX.unitById(UI.G, id).tile, moved.id) === moved.from, 'undo puts the unit back');
  } else check(false, 'undo button offered after a move');
}

// pan by dragging and zoom with a pinch (simulated via CDP touch events)
const cam0 = await page.evaluate(() => ({ ...renderer.cam }));
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await touch('touchStart', [[200, 400]]);
for (let k = 1; k <= 10; k++) await touch('touchMove', [[200 - k * 12, 400 - k * 6]]);
await touch('touchEnd', []);
await page.waitForTimeout(300);
const cam1 = await page.evaluate(() => ({ ...renderer.cam }));
check(Math.abs(cam1.x - cam0.x) > 30, 'drag pans the camera');
await touch('touchStart', [[150, 420], [240, 420]]);
for (let k = 1; k <= 10; k++) await touch('touchMove', [[150 - k * 6, 420], [240 + k * 6, 420]]);
await touch('touchEnd', []);
await page.waitForTimeout(300);
const cam2 = await page.evaluate(() => ({ ...renderer.cam }));
check(cam2.z > cam1.z * 1.3, `pinch zooms in (${cam1.z.toFixed(2)} -> ${cam2.z.toFixed(2)})`);
await shot('06-zoomed');

// explore with the scout, then play turns through the research and production prompts
await page.evaluate(() => { const u = UI.G.units.find(x => x.owner === UI.pid && x.type === 'scout'); if (u) { setSel({ k: 'unit', id: u.id }); doOrder(u, 'explore'); } });
await page.waitForTimeout(800);
check((await page.textContent('#btnEnd')).includes('Choose'), 'end turn asks for research or production first');
await page.evaluate(() => { Settings.set('confirmEnd', false); });
let sawTech = false, sawCity = false;
for (let k = 0; k < 40 && (await page.evaluate(() => UI.G.turn)) < 13; k++) {
  const label = await page.textContent('#btnEnd');
  await page.tap('#btnEnd');
  if (label.includes('Choose research')) {
    await page.waitForSelector('.tech.avail');
    if (!sawTech) { sawTech = true; await shot('10-research'); }
    await page.tap('.tech.avail >> nth=0');
    await page.tap('.screen .bar button:has-text("Done")');
  } else if (label.includes('Choose production')) {
    await page.waitForSelector('.screen .item');
    if (!sawCity) { sawCity = true; await shot('11-city'); }
    const want = await page.evaluate(() => UI.G.turn < 4 ? 'Builder' : 'Monument');
    const btn = page.locator(`.screen .item:has-text("${want}")`);
    if (await btn.count()) await btn.first().tap(); else await page.locator('.screen .item').first().tap();
    await page.tap('.screen .bar button:has-text("Back to map")');
  } else {
    await page.waitForFunction(() => !UI.busy, null, { timeout: 15000 });
  }
  await page.waitForTimeout(60);
}
check(sawTech && sawCity, 'research and production screens reached from the end turn button');
const turn = await page.evaluate(() => UI.G.turn);
check(turn >= 13, 'turns pass with choices made (turn ' + turn + ')');
check(await page.evaluate(() => UI.G.players[UI.pid].techs.length >= 1), 'research completes');

// builder: put it on an improvable tile and build
const built = await page.evaluate(async () => {
  const G = UI.G, P = G.players[UI.pid];
  for (const k of ['agriculture', 'mining', 'construction', 'hunting', 'pottery', 'animal_husbandry', 'calendar', 'masonry', 'sailing']) if (!P.techs.includes(k)) P.techs.push(k);
  let u = G.units.find(x => x.owner === UI.pid && x.type === 'builder');
  const city = HX.ownCities(G, UI.pid)[0];
  const t = city.tiles.find(x => HX.improvementFor(G, UI.pid, x).imp && !G._civ.has(x));
  if (!t) return 'no tile';
  if (!u) u = spawnUnit(G, 'builder', UI.pid, t); else placeUnit(G, u, t);
  u.moves = 12; setSel({ k: 'unit', id: u.id }, true);
  return HX.improvementFor(G, UI.pid, t).imp;
});
await page.waitForTimeout(400);
await shot('12-builder');
const impBtn = page.locator('#sel .acts button.pri');
check(await impBtn.count() > 0, 'builder shows an improvement button (' + built + ')');
if (await impBtn.count()) {
  await impBtn.first().tap(); await page.waitForTimeout(200);
  check(await page.evaluate(() => { let n = 0; for (const v of UI.G.map.improv) if (v) n++; return n; }) >= 1, 'improvement built from the panel');
}

// city panel and buy
await page.evaluate(() => { const c = HX.ownCities(UI.G, UI.pid)[0]; UI.G.players[UI.pid].gold = 500; setSel({ k: 'city', id: c.id, t: c.tile }, true); });
await page.waitForTimeout(300);
await shot('13-citypanel');
check(await page.isVisible('#sel button:has-text("Open city")'), 'city panel offers Open city');
const before = await page.evaluate(() => UI.G.players[UI.pid].gold);
const buyBtn = page.locator('#sel button:has-text("Buy")');
if (await buyBtn.count() && await buyBtn.isEnabled()) { await buyBtn.tap(); await page.waitForTimeout(150); check(await page.evaluate(() => UI.G.players[UI.pid].gold) < before, 'buying spends gold'); }
// tile management on the map
await page.evaluate(() => { const c = HX.ownCities(UI.G, UI.pid)[0]; showCity(c); });
await page.tap('button:has-text("Manage tiles")');
await page.waitForSelector('#sel.manage');
await page.waitForTimeout(400);
await shot('15-manage');
const pin = await page.evaluate(() => { const c = HX.cityById(UI.G, UI.manage); const t = HX.workableTiles(UI.G, c).find(x => !c.worked.includes(x)) ?? HX.workableTiles(UI.G, c)[0]; const [x, y] = renderer.posOf(t); return { t, x, y }; });
await tapTile(pin.t); await page.waitForTimeout(150);
check(await page.evaluate(t => HX.cityById(UI.G, UI.manage).locked.includes(t), pin.t), 'tapping a tile on the map pins it');
await page.tap('#sel button:has-text("Done")');
await page.waitForSelector('.screen h2');
check(await page.isVisible('text=pinned'), 'city screen reports pinned tiles');
await page.tap('.screen .bar button:has-text("Back to map")');

// policies from the floating button
await page.evaluate(() => { UI.G.players[UI.pid].culturePool = 500; updateHUD(); });
check(await page.isVisible('#btnPolicy .pip'), 'policy badge shows when one is affordable');
await page.tap('#btnPolicy');
await page.waitForSelector('.pol.ready');
await shot('16-policies');
await page.tap('.pol.ready >> nth=0'); await page.tap('.dlg button:has-text("Adopt")');
check(await page.evaluate(() => UI.G.players[UI.pid].policies.length === 1), 'adopt a policy from the screen');
await page.tap('.screen .bar button:has-text("Done")');

// lens, world map, log
await tool('#btnLens'); await page.waitForTimeout(200);
check(await page.evaluate(() => Settings.get('lens') === 'yields'), 'yields lens toggles');
await shot('17-lens');
await page.tap('#btnLens'); await page.waitForTimeout(100);
check(await page.evaluate(() => Settings.get('lens') === 'religion'), 'lens cycles to religion');
await page.tap('#btnLens');
if (await page.getAttribute('#btnHub', 'aria-expanded') === 'true') await page.tap('#btnHub');

// religion: pantheon, prophet founding, faith purchases
await page.evaluate(() => { const P = UI.G.players[UI.pid]; for (const k of ['mysticism', 'philosophy', 'theology', 'hunting', 'writing', 'pottery']) if (!P.techs.includes(k)) P.techs.push(k); P.faith = 400; updateHUD(); });
check(await page.isVisible('#btnFaith .pip'), 'faith badge shows when a pantheon is affordable');
await page.tap('#btnFaith');
await page.waitForSelector('.screen h2:has-text("Religion")');
await page.locator('.belief:not([disabled])').first().tap();
await page.tap('.dlg button:has-text("Choose")');
check(await page.evaluate(() => !!UI.G.players[UI.pid].pantheon), 'pick a pantheon from the religion screen');
await page.tap('.screen .bar button:has-text("Done")');
await page.evaluate(() => { const G = UI.G, c = HX.ownCities(G, UI.pid)[0]; G.players[UI.pid].faith = 1000; checkProphet(G, UI.pid); const u = G.units.find(x => x.owner === UI.pid && x.type === 'prophet'); placeUnit(G, u, c.tile); u.moves = 12; setSel({ k: 'unit', id: u.id }, true); });
await page.waitForTimeout(300);
await page.tap('#sel button:has-text("Found religion")');
await page.waitForSelector('.screen h2:has-text("Found a religion")');
await page.locator('.belief:not([disabled])').nth(0).tap();
await page.locator('.belief:not([disabled])').nth(6).tap();
await shot('19-found');
await page.tap('.screen .bar button:has-text("Found religion")');
check(await page.evaluate(() => UI.G.players[UI.pid].religion !== null && UI.G.religions.length === 1), 'found a religion through the dialog');
check(await page.evaluate(() => { const c = HX.ownCities(UI.G, UI.pid)[0]; return HX.cityReligion(UI.G, c).major === UI.G.players[UI.pid].religion; }), 'holy city follows the new religion');
await page.evaluate(() => showCity(HX.ownCities(UI.G, UI.pid)[0]));
await page.waitForSelector('.screen h3:has-text("Buy with faith")');
await shot('21-cityfaith');
const nMiss = await page.evaluate(() => UI.G.units.filter(u => u.type === 'missionary').length);
await page.locator('.screen .item:has-text("Missionary")').first().tap();
check(await page.evaluate(n => UI.G.units.filter(u => u.type === 'missionary').length === n + 1, nMiss), 'buy a Missionary with faith');
await page.tap('.screen .bar button:has-text("Back to map")');
await tool('#btnFaith'); await page.waitForSelector('.relcard');
await shot('22-religion');
await page.tap('.screen .bar button:has-text("Done")');
await tool('#btnWorld'); await page.waitForSelector('.worldwrap canvas');
await shot('18-world');
const wb = await page.locator('.worldwrap canvas').boundingBox();
await page.touchscreen.tap(wb.x + wb.width * 0.3, wb.y + wb.height * 0.5);
check(await page.evaluate(() => !document.querySelector('.worldwrap')), 'tapping the world map jumps and closes');
await page.evaluate(() => showLog()); await page.waitForSelector('.screen h2:has-text("Event log")');
check(await page.locator('.logrow').count() > 0, 'event log lists events');
await page.tap('.screen .bar button:has-text("Back")');

// combat: meet a rival, declare war from Rivals, preview and attack by tapping
const setup = await page.evaluate(() => {
  const G = UI.G, me = UI.pid, them = HX.majorPlayers(G).find(P => P.id !== me);
  const P = G.players[me]; if (!P.met.includes(them.id)) { P.met.push(them.id); them.met.push(me); }
  const c = HX.ownCities(G, me)[0], g = G._grid;
  const spots = g.within(c.tile, 3).filter(t => passableTerrain(G, t) && !G._mil.has(t) && !G._cityAt.has(t) && !G._civ.has(t) && g.dist(t, c.tile) >= 1);
  let pair = null;
  for (const a of spots) { const b = spots.find(x => g.dist(a, x) === 1 && g.dist(x, c.tile) <= 2); if (b !== undefined && a !== b) { pair = [a, b]; break; } }
  const mine = spawnUnit(G, 'swordsman', me, pair[0]); mine.moves = 12;
  const foe = spawnUnit(G, 'militia', them.id, pair[1]);
  HX.computeVisibility(G, me); setSel({ k: 'unit', id: mine.id }, true);
  return { them: them.id, foeTile: foe.tile, foeId: foe.id, mine: mine.id };
});
await page.waitForTimeout(400);
await tapTile(setup.foeTile);
check(await shows('#sel button:has-text("Declare war")'), 'tapping a unit at peace offers to declare war');
await page.tap('#sel button:has-text("Cancel")');
// diplomacy: an AI offer waits in the inbox
const gold0 = await page.evaluate(t => { const G = UI.G; G.players[t].gold = 300; G.players[UI.pid].gold = 400; G.offers.push({ id: G.nextId++, kind: 'deal', from: t, to: UI.pid, items: [{ by: t, kind: 'gold', amount: 40 }], turn: G.turn }); updateHUD(); return G.players[UI.pid].gold; }, setup.them);
check(await page.isVisible('#btnDip .pip'), 'diplomacy button shows a dot for a waiting offer');
await page.tap('#btnDip'); await page.waitForSelector('.screen h2:has-text("Diplomacy")');
await shot('23-diplomacy');
await page.tap('.offer button:has-text("Accept")'); await page.waitForTimeout(100);
check(await page.evaluate(g => UI.G.players[UI.pid].gold === g + 40, gold0), 'accepting an AI deal moves the gold');
await page.tap('.screen button.att'); check(await page.isVisible('.screen .why'), 'attitude reasons expand');
// trade builder: ask for open borders, pay what they want
await page.tap('.relcard .rowbtns button:has-text("Trade")'); await page.waitForSelector('.screen h2:has-text("Trade with")');
await page.tap('.chip.add:has-text("Open borders")'); await page.waitForTimeout(100);
check(await page.isVisible('.verdict.ok, .verdict.no'), 'trade screen shows a live verdict');
if (await page.isVisible('.screen .bar button:has-text("gold")')) await page.tap('.screen .bar button:has-text("gold")');
await shot('26-trade');
if (await page.isEnabled('.screen button:has-text("Propose deal")')) {
  await page.tap('.screen button:has-text("Propose deal")'); await page.waitForTimeout(100);
  check(await page.evaluate(t => HX.hasOB(UI.G, UI.pid, t), setup.them), 'open borders deal goes through');
} else { console.log('   (they refused open borders at any price)'); await page.tap('.screen h2 button.icon'); }
await page.waitForSelector('.screen h2:has-text("Diplomacy")');
await page.tap('.relcard .rowbtns button:has-text("Declare war")'); await page.tap('.dlg button:has-text("Declare war")');
check(await page.evaluate(t => HX.atWar(UI.G, UI.pid, t), setup.them), 'declare war from the diplomacy screen');
check(await page.evaluate(t => !HX.hasOB(UI.G, UI.pid, t), setup.them), 'war cancels open borders');
await page.tap('.screen .bar button:has-text("Done")');
await page.evaluate(id => setSel({ k: 'unit', id }, true), setup.mine); await page.waitForTimeout(800);
await tapTile(setup.foeTile);
check(await shows('#sel button:has-text("Attack")'), 'first tap on an enemy shows the attack preview');
await shot('24-attack-preview');
await tapTile(setup.foeTile); await page.waitForTimeout(500);
await shot('25-after-attack');
await page.waitForTimeout(500);
check(await page.evaluate(id => { const f = HX.unitById(UI.G, id); return !f || f.hp < 100; }, setup.foeId), 'second tap attacks');
// promotion dialog
await page.evaluate(id => { const u = HX.unitById(UI.G, id); if (u) { u.xp = 40; setSel({ k: 'unit', id }, true); } }, setup.mine);
await page.waitForTimeout(200);
if (await page.isVisible('#sel button:has-text("Promote")')) {
  await page.tap('#sel button:has-text("Promote")'); await page.locator('.dlg .belief').first().tap();
  check(await page.evaluate(id => HX.unitById(UI.G, id).promos.length === 1, setup.mine), 'promote from the dialog');
} else check(false, 'promote button shown');
// city fires at an enemy in range
const fire = await page.evaluate(() => { const G = UI.G, c = HX.ownCities(G, UI.pid)[0]; c.firedTurn = -1; setSel({ k: 'city', id: c.id, t: c.tile }); return HX.cityTargets(G, c).length; });
if (fire) { await page.tap('#sel button:has-text("Fire at")'); check(await page.evaluate(() => HX.ownCities(UI.G, UI.pid)[0].firedTurn === UI.G.turn), 'city fires from its panel'); }

await page.tap('#stGold'); await page.waitForSelector('.screen h3:has-text("Happiness")');
await shot('14-empire');
// random event dialog
await page.tap('.screen .bar button:has-text("Back to map")');
const g0 = await page.evaluate(() => { const G = UI.G; G.pendingEvents[UI.pid] = { key: 'harvest', ctx: { city: HX.ownCities(G, UI.pid)[0].id, name: HX.ownCities(G, UI.pid)[0].name, food: 20, gold: 33 }, turn: G.turn }; showPendingEvent(); return G.players[UI.pid].gold; });
check(await page.isVisible('.dlg.event h4:has-text("Bountiful Harvest")'), 'event dialog shows');
await shot('29-event');
await page.tap('.dlg.event button:has-text("Sell the surplus")');
check(await page.evaluate(g => UI.G.players[UI.pid].gold === g + 33 && !HX.pendingEvent(UI.G, UI.pid), g0), 'event choice applies');
await page.tap('#stGold'); await page.waitForSelector('.screen h3:has-text("Happiness")');
// great people: a scientist discovers
const gp = await page.evaluate(() => { closeScreens(); const G = UI.G, P = G.players[UI.pid], c = HX.ownCities(G, UI.pid)[0]; if (!P.research) P.research = HX.availableTechs(P)[0];
  const t = G._grid.within(c.tile, 2).find(x => passableTerrain(G, x) && !G._civ.has(x) && !G._cityAt.has(x)); const u = spawnUnit(G, 'great_scientist', UI.pid, t); setSel({ k: 'unit', id: u.id }, true); return { r: P.research, p: P.progress[P.research] || 0, id: u.id }; });
await page.waitForTimeout(300);
check(await page.isVisible('#sel button:has-text("Discover")'), 'great scientist offers Discover');
await shot('30-great');
await page.tap('#sel button:has-text("Discover")'); await page.waitForTimeout(200);
check(await page.evaluate(g => (UI.G.players[UI.pid].progress[g.r] || 0) > g.p || UI.G.players[UI.pid].techs.includes(g.r), gp), 'discover boosts research');
await page.tap('#stGold'); await page.waitForSelector('.screen h3:has-text("Happiness")');
// spies: a spy next to a rival city offers missions
const spy = await page.evaluate(() => { closeScreens(); const G = UI.G, c = G.cities.find(x => x.owner !== UI.pid && !G.players[x.owner].barbarian); if (!c) return null;
  const t = G._grid.neighbors(c.tile).find(n => passableTerrain(G, n) && !G._civ.has(n) && !G._cityAt.has(n)); if (t === undefined) return null;
  const u = spawnUnit(G, 'spy', UI.pid, t); HX.computeVisibility(G, UI.pid); setSel({ k: 'unit', id: u.id }, true); return u.id; });
if (spy !== null) { await page.waitForTimeout(300); check(await page.isVisible('#sel button:has-text("Sabotage")'), 'spy next to a rival city offers missions'); await page.evaluate(id => { const u = HX.unitById(UI.G, id); if (u) removeUnit(UI.G, u); setSel(null); }, spy); }
// free cities: gift gold for influence
await page.evaluate(() => closeScreens());
const fc = await page.evaluate(() => { const G = UI.G, M = G.players.find(x => x.minor && x.alive); if (!M) return null; const P = G.players[UI.pid]; if (!P.met.includes(M.id)) { P.met.push(M.id); M.met.push(UI.pid); } P.gold = Math.max(P.gold, 400); return M.id; });
if (fc !== null) {
  await tool('#btnDip'); await page.waitForSelector('.screen h3:has-text("Free cities")');
  await page.locator('.relcard', { hasText: 'Free City' }).first().locator('button:has-text("Gift")').first().tap(); await page.waitForTimeout(150);
  check(await page.evaluate(id => HX.influence(UI.G, id, UI.pid) > 0, fc), 'gifting gold raises influence with a free city');
  await shot('31-freecity');
  await page.tap('.screen .bar button:has-text("Done")');
} else check(false, 'small map has a free city');
await page.tap('#stGold'); await page.waitForSelector('.screen h3:has-text("Happiness")');
// wonders in the city screen, victory screen and the end of the game
await page.tap('.screen .bar button:has-text("Back to map")');
await page.evaluate(() => { const P = UI.G.players[UI.pid]; for (const k of ['mysticism', 'pottery', 'writing']) if (!P.techs.includes(k)) P.techs.push(k); P._techSet = null; showCity(HX.ownCities(UI.G, UI.pid)[0]); });
check(await page.isVisible('.screen .item.great'), 'city screen lists world wonders');
await page.locator('.screen .item.great').first().tap(); await page.waitForTimeout(100);
check(await page.evaluate(() => HX.isWonder((HX.ownCities(UI.G, UI.pid)[0].build || {}).key || '')), 'pick a wonder to build');
await page.tap('.screen .bar button:has-text("Back to map")');
await tool('#btnVic'); await page.waitForSelector('.screen h2:has-text("Victory")');
check(await page.locator('.screen .vcard').count() >= 5, 'victory screen shows every condition');
check(await page.isVisible('.screen canvas.chart'), 'history chart is drawn');
await page.tap('.screen .seg button:has-text("Science")');
await shot('27-victory');
await page.tap('.screen .bar button:has-text("Done")');
await page.evaluate(() => { UI.G.over = { winner: UI.pid, type: 'culture', turn: UI.G.turn, seen: false }; showEndGame(); });
check(await page.isVisible('.endhead.won'), 'end screen shows the victory');
check(await page.evaluate(() => (Settings.get('hall') || []).length >= 1 && Settings.get('hall')[0].won), 'finished game recorded in the Hall of Fame');
await shot('28-end');
await page.tap('.screen button:has-text("Keep playing")');
check(await page.evaluate(() => UI.G.over.cont === true && !document.querySelector('.screen')), 'keep playing after victory');
await page.evaluate(() => { UI.G.over = null; });
await page.tap('#stGold'); await page.waitForSelector('.screen h3:has-text("Happiness")');
check(await page.isVisible('.cityrow'), 'empire screen lists cities');
check(await page.isVisible('.screen h3:has-text("Great People")'), 'empire screen shows Great People progress');
await page.tap('.screen .bar button:has-text("Back to map")');
check(await page.evaluate(() => UI.G.cities.length) >= 4, 'rivals founded their capitals');
await page.evaluate(() => { renderer.cam.z = 0.5; renderer.request(); });
await page.waitForTimeout(300);
await shot('07-turn7-zoomedout');

// pause, save to slot 1, load it back
await page.tap('#btnMenu');
await page.tap('text=Save game');
await page.tap('.slot >> nth=0 >> button');
await page.waitForTimeout(200);
check(await page.evaluate(() => !!Saves.meta('m1')), 'manual save written');
await page.tap('.screen h2 button');
await shot('08-pause');
await page.tap('text=Quit to main menu');
await page.tap('.dlg button:has-text("Quit")');
await page.waitForTimeout(200);
check(await page.isVisible('text=Continue'), 'continue offered after quitting');
await page.tap('text=Load game');
await page.tap('.slot:has-text("Slot 1") button:has-text("Load")');
await page.waitForSelector('#hud:not([hidden])');
check(await page.evaluate(t => UI.G.turn === t, turn), 'loaded game resumes at the saved turn');

// export / import round trip through the dialog
const exported = await page.evaluate(() => HX.serializeGame(UI.G));
await page.tap('#btnMenu'); await page.tap('text=Load game'); await page.tap('text=Import save from text');
await page.fill('.dlg textarea', exported);
await page.tap('.dlg button:has-text("Load")');
await page.waitForSelector('#hud:not([hidden])');
check(await page.evaluate(s => HX.serializeGame(UI.G) === s, exported), 'import restores the exact game');

// settings screen renders and toggles persist
await page.tap('#btnMenu'); await page.tap('.screen button:has-text("Settings")');
await shot('09-settings');
await page.tap('.toggle:has-text("Hex grid") .sw2');
check(await page.evaluate(() => Settings.get('grid') === false && JSON.parse(localStorage.getItem('hexarch.settings')).grid === false), 'setting persists');

// no horizontal overflow on any screen
const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
check(!over, 'no horizontal overflow');
// ---- a small phone (375x667) with an army, dialogs and messages ----
{
  const ctx2 = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx2.newPage(); p.on('pageerror', e => errors.push('pageerror (small phone): ' + e.message));
  await p.goto(file); await p.waitForFunction(() => typeof showMainMenu === 'function' && document.querySelector('.screen .ver'));
  const ver = (await p.textContent('.screen .ver')).trim(); check(ver === 'Version ' + await p.evaluate(() => HX.version), 'the menu shows a plain version: ' + ver);
  await p.evaluate(() => { Settings.set('tips', false); Settings.set('confirmEnd', false); enterGame(HX.makeGame({ size: 'small', script: 'pangaea', rivals: 2, seed: 'small-phone' })); });
  await p.waitForFunction(() => !document.querySelector('#hud').hidden && renderer && renderer.G); await p.waitForTimeout(500);
  // opening view: the start area lies in the open part of the map and unexplored land is not flat black
  const view = await p.evaluate(() => { const G = UI.G, P = G.players[0], s = G.units.find(u => u.owner === 0 && u.type === 'settler'), top = $('top').getBoundingClientRect().bottom, bot = $('bottom').getBoundingClientRect().top;
    const pos = G._grid.within(s.tile, 3).filter(t => P._vis[t]).map(t => renderer.posOf(t)), xs = pos.map(a => a[0]), ys = pos.map(a => a[1]);
    return { inside: pos.every(([x, y]) => x > 0 && x < innerWidth && y > top && y < bot), w: (Math.max(...xs) - Math.min(...xs)) / innerWidth }; });
  check(view.inside && view.w > 0.55, 'the opening view frames everything you can see: ' + JSON.stringify(view));
  const dark = await p.evaluate(() => { const G = UI.G, P = G.players[0], cv = $('map'), k = cv.width / cv.getBoundingClientRect().width, x = cv.getContext('2d'); let n = 0, sum = 0, black = 0;
    for (let t = 0; t < G._grid.N; t++) { if (P.explored[t]) continue; const [a, b] = renderer.posOf(t); if (a < 10 || a > innerWidth - 10 || b < 80 || b > 380) continue; const d = x.getImageData(Math.round(a * k), Math.round(b * k), 1, 1).data; n++; const l = d[0] + d[1] + d[2]; sum += l; if (l < 45) black++; }
    return { n, mean: Math.round(sum / n), black }; });
  check(dark.n > 5 && dark.mean > 70 && dark.black === 0, 'unexplored land is drawn as a chart, not black: ' + JSON.stringify(dark));
  // the top bar shows its prompts and the longest names whole, even with a full treasury
  const cut = await p.evaluate(() => { const G = UI.G, P = G.players[0], bad = [], fit = what => { for (const e of document.querySelectorAll('#top .stat, #top .stat span, #top .stat small')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' || e.scrollHeight > e.clientHeight + 2 && e.classList.contains('nm')) { bad.push(what + ': ' + e.textContent); break; } };
    updateHUD(); fit('no research'); P.gold = 98765; for (const T of TECHS) { P.research = T.key; updateHUD(); fit(T.name); } P.research = null; P.gold = 20; updateHUD(); return bad; });
  check(!cut.length, 'nothing in the top bar is cut off at 375 px: ' + JSON.stringify(cut));
  // the hub opens every tool with a label; tools with a dot stand on the map
  check(await p.locator('#mapBtns button:visible').count() === 1, 'one round button stands on the map at the start');
  await p.tap('#btnHub'); const labels = await p.locator('#tools .lb:visible').allInnerTexts();
  check(labels.length === 6 && ['World map', 'Policies', 'Religion', 'Diplomacy', 'Victory'].every(x => labels.includes(x)), 'the hub lists every tool by name: ' + labels.join(', '));
  if (shots) await p.screenshot({ path: path.join(shots, '40-hub-375.png') });
  await p.touchscreen.tap(40, 400); check(await p.getAttribute('#btnHub', 'aria-expanded') === 'false', 'a tap beside the panel closes it');
  // disbanding sits behind the info button and asks first
  await p.evaluate(() => setSel({ k: 'unit', id: UI.G.units.find(u => u.owner === 0 && u.type === 'settler').id }, true));
  check(!await p.locator('#sel [aria-label="Disband"]').count(), 'no delete button beside Close');
  await p.tap('#sel [aria-label="About this unit"]'); await p.tap('.dlg button:has-text("Disband")');
  check(await p.isVisible('.dlg h4:has-text("Disband unit?")'), 'disbanding asks for confirmation'); await p.tap('.dlg button:has-text("Cancel")');
  check(await p.evaluate(() => UI.G.units.some(u => u.owner === 0 && u.type === 'settler')), 'cancel keeps the unit');
  // orders for a whole army
  await p.evaluate(() => { const G = UI.G, s = G.units.find(u => u.owner === 0 && u.type === 'settler'); HX.foundCity(G, s); const c = G.cities.find(x => x.owner === 0); let n = 0;
    for (const t of G._grid.within(c.tile, 4)) if (n < 7 && passableTerrain(G, t) && !G._mil.has(t) && !G._cityAt.has(t)) { const u = spawnUnit(G, n % 2 ? 'archer' : 'militia', 0, t); u.moves = 12; n++; }
    const t = G._grid.neighbors(c.tile).find(x => passableTerrain(G, x) && !G._civ.has(x)); spawnUnit(G, 'builder', 0, t).moves = 12; HX.computeVisibility(G, 0); setSel(null); refreshAll(); });
  const idle = () => p.evaluate(() => HX.unitsNeedingOrders(UI.G, 0).length), n0 = await idle();
  await p.tap('#btnOrders'); if (shots) await p.screenshot({ path: path.join(shots, '41-orders-375.png') });
  await p.tap('.orders .item:has-text("Fortify all")');
  check(n0 >= 9 && await idle() === 1, `two taps give orders to the whole army and leave the Builder (${n0} waiting before, ${await idle()} after)`);
  await p.tap('#toasts .undo'); check(await idle() === n0, 'tapping the message undoes it');
  await p.tap('#btnOrders'); await p.tap('.orders .sw2'); await p.tap('.orders .item:has-text("Skip all")'); check(await idle() === 0, 'skip all with civilians included');
  await p.tap('#btnOrders'); await p.tap('.orders button:has-text("Undo")'); check(await idle() === n0, 'the dialog can undo it too');
  // messages stay readable over a full screen
  await p.evaluate(() => { showDiplomacy(); toast('Over the screen'); }); await p.waitForTimeout(250);
  check(await p.evaluate(() => { const r = [...document.querySelectorAll('#toasts .toast')].pop().getBoundingClientRect(); const e = document.querySelectorAll('.toast'); for (const x of e) x.style.pointerEvents = 'auto'; const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); for (const x of e) x.style.pointerEvents = ''; return !!hit && !!hit.closest('.toast'); }), 'a message shows above an open screen');
  // a screen that redraws after a tap keeps its place
  const kept = await p.evaluate(async () => { const G = UI.G; for (const Q of G.players) if (Q.id && !Q.barbarian && !G.players[0].met.includes(Q.id)) { G.players[0].met.push(Q.id); Q.met.push(0); } G.players[0].gold = 500; showDiplomacy();
    const s = document.querySelector('.screen'); s.scrollTop = 400; await new Promise(r => setTimeout(r, 120)); const at = s.scrollTop, b = [...document.querySelectorAll('.screen button')].filter(x => /^Gift/.test(x.textContent) && !x.disabled).pop(); if (b) b.click();
    return { at, gift: !!b, after: document.querySelector('.screen').scrollTop }; });
  check(kept.at > 0 && kept.gift && Math.abs(kept.after - kept.at) < 60, 'diplomacy keeps its scroll position after a gift: ' + JSON.stringify(kept));
  // the turn's news must not lie over the buttons of a dialog that opens after it; a message raised inside the dialog shows
  const under = await p.evaluate(async () => { closeScreens(); closeModal(); const T = document.getElementById('toasts'), w = t => new Promise(r => setTimeout(r, t)), shown = e => e.getBoundingClientRect().height > 0; T.replaceChildren();
    toast('News from the turn'); const old = T.lastChild, more = toastEl('5 more events. Tap to open the log.', () => showLog()); T.append(more); const before = shown(old) && shown(more);
    showOrders(); await w(100); const over = shown(old) || shown(more); toast('Raised in the dialog'); const fresh = T.lastChild; await w(300); const inside = shown(fresh), r = fresh.getBoundingClientRect(), blocks = !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#toasts');
    closeModal(); await w(60); const back = shown(more) && [...T.children].every(shown); T.replaceChildren(); return { before, over, inside, blocks, back }; });
  check(under.before && !under.over && under.back, 'news from the turn waits while a dialog is open: ' + JSON.stringify(under));
  check(under.inside && !under.blocks, 'a message raised in a dialog shows and lets taps through');
  // a new screen starts at the top, whatever was open before; picking a belief does not jump back up
  const tops = await p.evaluate(async () => { const G = UI.G, wait = () => new Promise(r => setTimeout(r, 80)), sc = () => document.querySelector('.screen'), out = {}; showEmpire(); sc().scrollTop = 9999; await wait(); out.empire = sc().scrollTop; showCity(HX.ownCities(G, 0)[0]); out.city = sc().scrollTop;
    const c = HX.ownCities(G, 0)[0], u = spawnUnit(G, 'prophet', 0, HX.unitsAt(G, c.tile).some(x => UNITS[x.type].civilian) ? G._grid.neighbors(c.tile).find(t => passableTerrain(G, t) && !G._civ.has(t)) : c.tile); placeUnit(G, u, c.tile); G.players[0].techs.push('philosophy'); u.moves = 12;
    foundDlg(u); await wait(); sc().scrollTop = 500; await wait(); out.at = sc().scrollTop; [...document.querySelectorAll('.belief:not([disabled])')].pop().click(); out.after = sc().scrollTop; removeUnit(G, u); return out; });
  check(tops.empire > 100 && tops.city === 0, 'a city opened from the bottom of the Empire screen starts at its top: ' + JSON.stringify(tops));
  check(tops.at > 100 && Math.abs(tops.after - tops.at) < 60, 'picking a belief keeps the place in the list');
  // an event that arrives while a dialog is open is shown once it closes
  await p.evaluate(() => { closeScreens(); closeModal(); UI.G.pendingEvents[0] = { key: 'comet', ctx: { sci: 10, faith: 12 }, turn: UI.G.turn }; infoDlg('Busy', 'Something else is open.'); showPendingEvent(); });
  await p.tap('.dlg button:has-text("OK")');
  check(await p.waitForSelector('.dlg.event', { timeout: 3000 }).then(() => true, () => false), 'an event waits for an open dialog and then appears');
  await p.evaluate(() => { HX.resolveEvent(UI.G, 0, 1); closeModal(); infoDlg('Long', 'word '.repeat(700)); });
  check(await p.evaluate(() => { const r = document.querySelector('.dlg').getBoundingClientRect(), b = document.querySelector('.dlg .bar button'); b.scrollIntoView(); const q = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && q.bottom <= innerHeight; }), 'a long dialog fits the screen and scrolls');
  // the happiness table adds up
  const sum = await p.evaluate(() => { closeModal(); const P = UI.G.players[0]; P.relics = RELICS.slice(0, 4).map(r => r.key); P.policies = POLICY_TREES.flatMap(t => t.policies.map(x => x.key)); showEmpire();
    const rows = [...[...document.querySelectorAll('.screen h3')].find(x => x.textContent === 'Happiness').nextElementSibling.querySelectorAll('tr')].map(r => parseInt(r.lastChild.textContent.replace('−', '-'), 10)); return { net: rows.pop(), sum: rows.reduce((a, b) => a + b, 0) }; });
  check(sum.net === sum.sum, 'the happiness table adds up to its total: ' + JSON.stringify(sum));
  await ctx2.close();
}
check(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
await browser.close();
console.log(fails ? `${fails} UI failures` : 'all UI checks passed');
process.exit(fails ? 1 : 0);

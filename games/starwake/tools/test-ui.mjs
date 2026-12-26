// Drives the built page in headless Chromium at iPhone 14 size (390x844, touch).
// Run: node games/starwake/tools/test-ui.mjs [screenshotDir]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const file = 'file://' + path.join(here, '../../../docs/starwake/index.html');
const shots = process.argv[2];
const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 1 : 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok:', m); };
const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); };
const overflow = async () => page.evaluate(() => { const w = document.documentElement.clientWidth; const bad = []; if (document.documentElement.scrollWidth > w + 1) bad.push('page'); for (const el of document.querySelectorAll('.screen .body, #sel, .dlg')) if (el.scrollWidth > el.clientWidth + 2) bad.push(el.className || el.id); return bad; });
const smallTargets = async (sel) => page.evaluate(s => Array.from(document.querySelectorAll(s)).filter(b => b.offsetParent && getComputedStyle(b).visibility !== 'hidden').map(b => { const r = b.getBoundingClientRect(); return [b.textContent.slice(0, 20), Math.round(r.width), Math.round(r.height)]; }).filter(([, w, hh]) => w < 44 || hh < 44), sel);
const dismissTip = async () => page.evaluate(() => { const t = document.getElementById('tip'); if (t) t.remove(); });
const resolveEvents = async () => { for (let k = 0; k < 6 && await page.isVisible('.dlg .opts button'); k++) { await page.locator('.dlg .opts button').first().tap(); await page.waitForTimeout(80); } };

await page.goto(file);
await page.waitForTimeout(500);
check(await page.isVisible('text=New game'), 'main menu shows');
check(await page.getAttribute('a.back', 'href') === '../' && (await page.textContent('a.back')).includes('All games'), 'main menu links to ../ (All games)');
await shot('01-menu');
await page.tap('text=How to play'); check(await page.isVisible('text=The goal'), 'help screen'); await shot('02-help');
await page.tap('button[aria-label=Back]');
await page.tap('text=Settings'); check(await page.isVisible('text=Ambient music'), 'settings screen'); await page.tap('button[aria-label=Back]');
await page.tap('text=New game');
await page.waitForTimeout(150);
check(await page.isVisible('text=Choose your people'), 'new game screen');
await page.tap('.species button:has-text("Ollvae")');
await page.tap('.seg button:has-text("Small")');
await page.fill('input[type=text] >> nth=-1', 'test-seed-1');
await shot('03-newgame');
check((await overflow()).length === 0, 'new game screen has no horizontal overflow');
{ const st = await smallTargets('.screen button, .screen a'); check(st.length === 0, 'new game tap targets are at least 44px ' + JSON.stringify(st.slice(0, 4))); }
await page.tap('text=Begin');
await page.waitForSelector('#hud:not([hidden])', { timeout: 10000 });
await page.waitForTimeout(700);
await shot('04-start');
check(await page.evaluate(() => UI.G.species[UI.G.empires[UI.pid].species].name === 'Ollvae' && UI.G.cfg.size === 'small'), 'chosen species and galaxy are used');
check(await page.isVisible('#tip'), 'welcome tip shows');
await dismissTip();
await page.evaluate(() => Settings.set('tips', false));
const small = await smallTargets('#hud button');
check(small.length === 0, 'HUD tap targets are at least 44px: ' + JSON.stringify(small));
check((await overflow()).length === 0, 'HUD has no horizontal overflow');

// play and pause
const d0 = await page.evaluate(() => UI.G.day);
await page.tap('#speeds button[data-sp="3"]');
await page.waitForTimeout(1500);
await resolveEvents();
await page.tap('#speeds button[data-sp="0"]');
const d1 = await page.evaluate(() => UI.G.day);
check(d1 > d0 + 5, `time runs at 4x (${d0} -> ${d1})`);
await page.waitForTimeout(300);
check(await page.evaluate(() => UI.G.day) === d1, 'pause stops time');

// tap a star on the map
await page.evaluate(() => clearSel());
const star = await page.evaluate(() => { const G = UI.G, s = G.systems[G_capSys()]; const w = s.lanes[0]; const t = G.systems[w]; const x = (t.x - renderer.cam.x) * renderer.cam.z + renderer.w / 2, y = (t.y - renderer.cam.y) * renderer.cam.z + renderer.h / 2; return { x, y, id: w }; });
await page.touchscreen.tap(star.x, star.y); await page.waitForTimeout(250);
check(await page.isVisible('#sel .tt'), 'tapping a star opens the system panel');
check(await page.evaluate(id => UI.selSys === id, star.id), 'the tapped system is selected');
await shot('05-system-panel');
// pan and pinch
const cam0 = await page.evaluate(() => ({ ...renderer.cam }));
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await touch('touchStart', [[200, 300]]); for (let k = 1; k <= 10; k++) await touch('touchMove', [[200 - k * 10, 300 + k * 5]]); await touch('touchEnd', []);
await page.waitForTimeout(200);
const cam1 = await page.evaluate(() => ({ ...renderer.cam }));
check(Math.abs(cam1.x - cam0.x) > 30, 'drag pans the camera');
await touch('touchStart', [[150, 300], [240, 300]]); for (let k = 1; k <= 10; k++) await touch('touchMove', [[150 - k * 6, 300], [240 + k * 6, 300]]); await touch('touchEnd', []);
await page.waitForTimeout(200);
const cam2 = await page.evaluate(() => ({ ...renderer.cam }));
check(cam2.z > cam1.z * 1.3, `pinch zooms (${cam1.z.toFixed(2)} -> ${cam2.z.toFixed(2)})`);
// system view
await page.evaluate(() => { const s = G_capSys(); renderer.centerOn(s, false, 0.8); selectSystem(s); });
await page.tap('#sel button:has-text("View system")'); await page.waitForTimeout(400);
check(await page.evaluate(() => renderer.mode === 'system'), 'system view opens');
await shot('06-system-view');
const pl = await page.evaluate(() => { const hit = renderer._planetHits.find(h => h.p.col); return hit ? { x: hit.x, y: hit.y } : null; });
if (pl) { await page.touchscreen.tap(pl.x, pl.y); await page.waitForTimeout(200); check(await page.isVisible('#sel button:has-text("Open colony")'), 'tapping the capital in system view shows its panel'); }
await page.tap('#btnView'); await page.waitForTimeout(200);
check(await page.evaluate(() => renderer.mode === 'galaxy'), 'back to galaxy view');

// fleet orders: constructor builds an outpost next door
await page.evaluate(() => { const G = UI.G, e = G.empires[UI.pid]; const s = G.systems[G_capSys()]; for (const w of s.lanes) e.surv[w] = 1; });
const bt = await page.evaluate(() => { const G = UI.G, e = G.empires[UI.pid]; const f = G.fleets.find(x => x.owner === UI.pid && x.kind === 'builder'); const s = G.systems[G_capSys()]; const w = s.lanes.find(id => !SW.canOutpost(G, e, id)); selectFleet(f.id); UI.selSys = w; renderSel(); return { f: f.id, w }; });
await page.waitForTimeout(150);
await shot('07-fleet-orders');
check(await page.isVisible('#sel button:has-text("Build outpost")'), 'constructor offers Build outpost for a neighbor');
await page.tap('#sel button:has-text("Build outpost")');
check(await page.evaluate(id => SW.fleetById(UI.G, id).order && SW.fleetById(UI.G, id).order.t === 'outpost', bt.f), 'outpost order given');
await page.tap('#sel button:has-text("Move")'); await page.waitForTimeout(100);
check(await page.isVisible('#hint'), 'move mode shows a hint');
await page.tap('#hint button'); await page.evaluate(() => clearSel());
// one-tap orders from the system panel
await page.evaluate(() => { const G = UI.G, e = G.empires[UI.pid]; const s = G.systems[G_capSys()]; const w = s.lanes.find(id => !SW.canOutpost(G, e, id) && !G.fleets.some(f => f.order && f.order.sys === id)); e.res.influence += 200; e.res.minerals += 1000; selectSystem(w ?? s.lanes[0]); });
await page.waitForTimeout(100);
check(await page.isVisible('#sel button:has-text("Claim system")'), 'system panel offers a one-tap Claim system');
await page.tap('#sel button:has-text("Claim system")'); await page.waitForTimeout(100);
check(await page.evaluate(() => UI.G.fleets.some(f => f.owner === UI.pid && f.kind === 'builder' && f.order && f.order.t === 'outpost' && f.order.sys === UI.selSys) || UI.G.systems.some(s => s.sb && s.sb.queue.some(q => q.then && q.then.t === 'outpost'))), 'one-tap claim sends or queues a constructor');
await page.evaluate(() => clearSel());

// screens
await page.tap('#n_outliner'); await page.waitForSelector('.screen h2:has-text("Outliner")'); await shot('08-outliner');
check(await page.locator('.screen .item').count() >= 4, 'outliner lists colonies and fleets');
check(await page.evaluate(() => UI.G.fleets.filter(f => f.owner === UI.pid && f.kind === 'builder').length) === 2, 'the player starts with two constructors');
await page.locator('.screen .item').first().tap(); await page.waitForSelector('.screen h2'); await page.waitForTimeout(100);
check(await page.isVisible('text=Districts'), 'planet screen opens from the outliner');
await shot('09-planet');
const dBefore = await page.evaluate(() => { const p = UI.G.planets[UI.G.empires[UI.pid].capital]; return p.col.queue.length; });
await page.locator('.dist button[aria-label=Build]').first().tap(); await page.waitForTimeout(100);
check(await page.evaluate(n => UI.G.planets[UI.G.empires[UI.pid].capital].col.queue.length === n + 1, dBefore), 'build a district from the planet screen');
await page.evaluate(() => { UI.G.empires[UI.pid].res.minerals += 2000; rerender(); });
await page.tap('text=Construct a building'); await page.waitForSelector('.dlg h3'); await shot('10-buildings');
await page.locator('.dlg .item:not(.dis)').first().tap(); await page.waitForTimeout(100);
check(await page.evaluate(() => UI.G.planets[UI.G.empires[UI.pid].capital].col.queue.some(q => q.k === 'b')), 'queue a building');
{ const o = await overflow(); check(o.length === 0, 'planet screen has no horizontal overflow ' + o.join(',')); }
await page.tap('.screen .head button[aria-label=Close]');
{ const st = await smallTargets('.screen button'); check(st.length === 0, 'planet screen tap targets are at least 44px ' + JSON.stringify(st.slice(0, 4))); }
await page.tap('#n_research'); await page.waitForSelector('.tech'); await shot('11-research');
await page.locator('.tech').first().tap();
check(await page.evaluate(() => !!UI.G.empires[UI.pid].research.lumen.cur), 'choose a research card');
await page.tap('.tabs button:has-text("Known")'); await page.tap('.screen .head button[aria-label=Close]');
await page.evaluate(() => { UI.G.empires[UI.pid].res.unity = 5000; UI.G.empires[UI.pid].res.influence = 500; });
await page.tap('#n_empire'); await page.waitForSelector('.screen h2:has-text("Empire")'); await shot('12-empire');
await page.tap('.tabs button:has-text("Traditions")'); await page.locator('.trad button.pri').first().tap();
check(await page.evaluate(() => Object.keys(UI.G.empires[UI.pid].trads).length === 1), 'adopt a tradition'); await shot('13-traditions');
check(await page.isVisible('text=Mind Lattice'), 'Ascension perks are listed');
await page.evaluate(() => { const e = UI.G.empires[UI.pid]; e.techs.zero_point = 1; e.res.alloys += 2000; e.res.minerals += 2000; SW.dirty(e); });
await page.tap('.tabs button:has-text("Projects")'); await page.waitForSelector('text=Sun Lattice');
await page.locator('.card button.gold:has-text("Begin the Sun Lattice")').tap();
check(await page.evaluate(() => !!(UI.G.empires[UI.pid].projects || {}).sun_lattice), 'begin a Great Project'); await shot('13b-projects');
await page.tap('.tabs button:has-text("Edicts")'); await page.locator('.item button.pri').first().tap();
check(await page.evaluate(() => SW.activeEdicts(UI.G, UI.G.empires[UI.pid]).length === 1), 'enact an edict');
await page.tap('.tabs button:has-text("Market")'); const en0 = await page.evaluate(() => UI.G.empires[UI.pid].res.energy);
await page.locator('button:has-text("Buy 10")').first().tap(); check(await page.evaluate(n => UI.G.empires[UI.pid].res.energy < n, en0), 'market purchase spends energy');
await page.tap('.tabs button:has-text("Victory")'); await shot('14-victory');
check((await overflow()).length === 0, 'empire screen has no horizontal overflow');
await page.tap('.screen .head button[aria-label=Close]');
// victory race and first goals
await page.tap('#btnVictory'); await page.waitForSelector('.dlg h3:has-text("race")');
check(await page.isVisible('.dlg >> text=Wake Beacons') && await page.isVisible('.dlg >> text=Conquest'), 'victory race shows every path'); await shot('14b-victory-race');
await page.tap('.dlg button:has-text("Close")');
check(await page.isVisible('#btnGoals'), 'first goals button shows early on');
await page.tap('#btnGoals'); await page.waitForSelector('.goal'); check(await page.locator('.goal').count() === 10, 'ten first goals listed'); await shot('14c-goals');
await page.tap('.dlg button:has-text("Close")');
// diplomacy: meet the nearest empire
await page.evaluate(() => { const G = UI.G; const o = SW.alive(G).find(x => x.id !== UI.pid); SW.meet(G, UI.pid, o.id); });
await page.waitForTimeout(400); await resolveEvents();
await page.tap('#n_diplomacy'); await page.waitForSelector('.screen h2:has-text("Diplomacy")');
await page.locator('.screen .item').first().tap(); await page.waitForSelector('text=Their opinion of you'); await shot('15-diplomacy');
check(await page.isVisible('text=Non-Aggression Pact') && await page.isVisible('text=Open Lanes'), 'diplomacy detail lists treaties including Open Lanes');
check((await overflow()).length === 0, 'diplomacy screen has no horizontal overflow');
await page.tap('.screen .head button[aria-label=Close]');
// the Concord of Stars: a resolution before the council, voted on from Diplomacy
await page.evaluate(() => { const G = UI.G; G.council = { formed: G.day, chair: 1, next: G.day + 1080, cur: null, active: [], log: [], order: 0 }; SW.proposeResolution(G, G.empires[1], 'market_concord'); UI.G.empires[UI.pid].res.influence = 300; });
await page.tap('#n_diplomacy'); await page.tap('.tabs button:has-text("Concord")'); await page.waitForSelector('text=Before the Concord');
await page.tap('.card.council button:has-text("For")'); await page.tap('.card.council button:has-text("Rally support")');
check(await page.evaluate(() => UI.G.council.cur.votes[UI.pid] === 1 && UI.G.council.cur.rally[UI.pid] === 1), 'vote for a Concord resolution and rally support'); await shot('15b-concord');
check((await overflow()).length === 0, 'Concord tab has no horizontal overflow');
await page.tap('.screen .head button[aria-label=Close]');
await page.tap('#n_military'); await page.waitForSelector('.screen h2:has-text("Military")');
await page.tap('.tabs button:has-text("Designs")'); await shot('16-designs');
await page.locator('.screen .item').first().tap(); await page.waitForSelector('.dlg select'); await shot('17-designer');
const nd = await page.evaluate(() => UI.G.empires[UI.pid].designs.length);
await page.tap('.dlg button:has-text("Save")'); await page.waitForTimeout(100);
check(await page.evaluate(n => UI.G.empires[UI.pid].designs.length === n + 1, nd), 'ship designer saves a design');
await resolveEvents();
await page.tap('.tabs button:has-text("Shipyards")'); await page.locator('.screen .item').first().tap(); await page.waitForSelector('text=Build ships');
await page.evaluate(() => { UI.G.empires[UI.pid].res.alloys += 1000; rerender(); });
await shot('18-starbase');
await page.locator('.screen .item:has-text("Picket") button').first().tap();
check(await page.evaluate(() => UI.G.systems[G_capSys()].sb.queue.some(q => q.k === 'ship')), 'queue a warship at the starbase');
await page.tap('.screen .head button[aria-label=Close]');
await page.tap('#n_log'); await page.waitForSelector('.screen h2:has-text("Log")'); await shot('19-log'); await page.tap('.screen .head button[aria-label=Close]');
// an anomaly event dialog
await page.evaluate(() => { const G = UI.G; SW.startEvent(G, G.empires[UI.pid], 'derelict', { sys: G_capSys(), planet: -1, fleet: null }); });
await page.tap('#speeds button[data-sp="1"]');
await page.waitForSelector('.dlg .opts button', { timeout: 5000 });
await shot('20-event');
check(await page.evaluate(() => UI.speed === 0), 'events pause the game');
await page.locator('.dlg .opts button').first().tap(); await page.waitForTimeout(150);
check(await page.evaluate(() => !UI.G.pending.some(p => p.key === 'derelict')), 'choosing an option resolves the event');
await resolveEvents(); await page.tap('#speeds button[data-sp="0"]');

// save and load through the menu
await page.tap('#btnMenu'); await page.tap('.dlg button:has-text("Save or load")'); await page.locator('.item:has-text("Slot 1") button:has-text("Save")').tap();
await page.waitForTimeout(150);
const saved = await page.evaluate(() => ({ day: UI.G.day, json: SW.serializeGame(UI.G).length }));
check(await page.evaluate(() => !!localStorage.getItem('starwake.save.m1')), 'manual save written with the starwake. prefix');
await page.evaluate(() => { for (let i = 0; i < 30; i++) SW.advanceDay(UI.G); });
await page.locator('.item:has-text("Slot 1") button:has-text("Load")').tap(); await page.waitForTimeout(300);
check(await page.evaluate(d => UI.G.day === d, saved.day), 'load restores the saved day');
check(await page.evaluate(n => SW.serializeGame(UI.G).length === n, saved.json), 'loaded game matches the saved game');
const code = await page.evaluate(() => LZ.toText(SW.serializeGame(UI.G)));
check(await page.evaluate(c => SW.serializeGame(SW.deserializeGame(LZ.fromText(c))) === SW.serializeGame(UI.G), code), `export code round trip (${Math.round(code.length / 1024)} KB)`);
await resolveEvents();

// a long stretch of play: the empire grows, AI acts, every screen still renders
await page.evaluate(() => { const G = UI.G, me = G.empires[UI.pid]; me.ai = true; me.persona = 'expansionist'; for (let i = 0; i < 360 * 30; i++) { SW.advanceDay(G); for (const p of SW.playerEvents(G, UI.pid)) SW.resolveEvent(G, p.id, 0); const e = G.empires[UI.pid]; if (i % 30 === 0) { for (const p of SW.colonies(G, e)) p.col.auto = true; for (const k of RESEARCH) if (!e.research[k].cur) SW.chooseTech(G, e, k, e.research[k].opts[0]); } if (G.over) break; } me.ai = false; SW.dirty(me); flushLog(); updateHUD(); });
await resolveEvents();
for (const k of ['outliner', 'research', 'empire', 'diplomacy', 'military', 'log']) { await page.tap('#n_' + k); await page.waitForTimeout(80); check(await page.isVisible('.screen .body'), `late game: ${k} screen renders`); if (k === 'diplomacy') await shot('21-late-diplomacy'); await page.tap('.screen .head button[aria-label=Close]'); }
await page.evaluate(() => { renderer.fit(UI.G); clearSel(); });
await page.waitForTimeout(200);
await shot('22-late-galaxy');
check(await page.evaluate(() => UI.G.day >= 360 * 25 && UI.G.empires[UI.pid].alive), 'thirty years pass with the empire alive (year ' + await page.evaluate(() => SW.dateOf(UI.G.day).y) + ')');
// end of game
await page.evaluate(() => { const G = UI.G; G.endDay = G.day + 1; while (!G.over) { SW.advanceDay(G); for (const p of SW.playerEvents(G, UI.pid)) SW.resolveEvent(G, p.id, 0); } afterDays(1); });
await page.waitForSelector('text=Final standings', { timeout: 10000 });
await page.waitForTimeout(200);
await shot('23-end');
check(await page.locator('canvas.chart').count() >= 3, 'end screen shows charts');
await page.tap('text=Main menu'); await page.waitForTimeout(200);
check(await page.isVisible('text=Load game'), 'back to the main menu');
// a small phone (375x667): the opening view, the panel, names, messages and things that once went wrong
{
  const c2 = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), p = await c2.newPage();
  p.on('pageerror', e => errors.push('small phone: ' + e.message)); await p.goto(file); await p.waitForSelector('text=New game');
  const seen = sel => p.evaluate(s => { const t = document.querySelector(s); if (!t) return false; const r = t.getBoundingClientRect(), old = t.style.pointerEvents; t.style.pointerEvents = 'auto'; const e = document.elementFromPoint(r.left + 24, r.top + r.height / 2); t.style.pointerEvents = old; return r.width > 0 && !!e && t.contains(e); }, sel);
  const clearToasts = () => p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  // the setup page keeps its place when an option is tapped, and says what is wrong when Begin is refused
  const sc = await p.evaluate(() => { defaultNG(); showNewGame(); const m = document.querySelector('.menu'); m.scrollTop = 700; const a = m.scrollTop; document.querySelectorAll('.traits button')[5].click(); return [a, document.querySelector('.menu').scrollTop]; });
  check(sc[0] > 100 && sc[1] === sc[0], 'choosing a trait keeps the scroll position ' + JSON.stringify(sc));
  await p.evaluate(() => { NG.sp.ethos = ['vanguard']; showNewGame(); startNew(); }); await p.waitForSelector('.toast'); check(await seen('.toast'), 'a message is visible on the setup page');
  await clearToasts();
  await p.evaluate(() => { defaultNG(); NG.cfg.seed = 'small-phone'; Settings.set('tips', true); startNew(); }); await p.waitForSelector('#sel .tt'); await p.waitForTimeout(350);
  const v = await p.evaluate(() => { renderer.draw(UI.G, 0); const [a, b] = freeArea(), s = UI.G.systems[G_capSys()], q = renderer.toScreen(s.x, s.y), sel = document.getElementById('sel').getBoundingClientRect(), tip = document.getElementById('tip').getBoundingClientRect();
    const stars = UI.G.systems.filter(s => { const [x, y] = renderer.toScreen(s.x, s.y); return P_().known[s.id] && x > 0 && x < renderer.w && y > tip.bottom && y < sel.top; }).length;
    return { free: Math.round(sel.top - tip.bottom), home: [Math.round(q[0]), Math.round(q[1])], a, b, stars, names: renderer.nameLayout().list.length }; });
  check(v.free >= 180 && v.home[1] > v.a && v.home[1] < v.b && v.stars >= 6, 'the first view shows the home stars between the tip and the panel ' + JSON.stringify(v));
  check(await p.evaluate(() => UI.G.fleets.filter(f => f.owner === UI.pid && f.kind === 'survey').every(f => f.order)), 'both surveyors are under way before the clock starts');
  check(await p.evaluate(() => { const b = UI.G.fleets.filter(f => f.owner === UI.pid && f.kind === 'builder'); return b.length === 2 && !b[0].auto && b[1].auto === 1 && P_().autoTrade === true; }), 'a new game starts with one constructor on station duty and standing trades on');
  const clash = () => p.evaluate(() => { const l = renderer.nameLayout().list, z = renderer.cam.z, bx = l.map(n => ({ x: n.wx * z + n.dx - n.w / 2, y: n.wy * z + n.dy - 11, w: n.w - 1, h: 13, t: n.text })), bad = []; for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) { const a = bx[i], b = bx[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad.push(a.t + '/' + b.t); } return { n: l.length, bad }; });
  { const r = await clash(); check(r.n >= 6 && !r.bad.length, 'star names around the home do not overlap ' + JSON.stringify(r)); }
  check(await p.evaluate(() => { const a = renderer.nameLayout(); renderer.cam.x += 60; renderer.cam.y -= 40; renderer.dirty = true; renderer.draw(UI.G, 0); return renderer.nameLayout() === a; }), 'names keep their places while the map is panned');
  const covered = () => p.evaluate(() => { const s = document.getElementById('sel').getBoundingClientRect(); return [...document.querySelectorAll('#sideBtns button')].filter(b => b.offsetParent).filter(b => { const r = b.getBoundingClientRect(); return r.bottom > s.top || r.left < 0; }).length; });
  check(await covered() === 0, 'the round buttons are clear of the panel');
  const h0 = await p.evaluate(() => document.getElementById('sel').offsetHeight); await p.tap('#sel .selmore'); await p.waitForTimeout(350);
  const h1 = await p.evaluate(() => document.getElementById('sel').offsetHeight); check(h1 > h0 + 60 && h1 <= 667 * 0.6 && await covered() === 0, `the panel opens from ${h0} to ${h1} px and stays clear of the round buttons`);
  await p.tap('#sel .selmore'); await p.waitForTimeout(100); check(await p.evaluate(() => document.getElementById('sel').offsetHeight) === h0, 'and closes again');
  { const cdp = await c2.newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), drag = async (x, y, dy) => { await touch('touchStart', x, y); for (let i = 1; i <= 8; i++) await touch('touchMove', x, y + dy * i / 8); await touch('touchEnd'); await p.waitForTimeout(120); };
    const box = () => p.evaluate(() => { const r = document.getElementById('sel').getBoundingClientRect(); return { top: r.top, h: Math.round(r.height) }; }); let r = await box(); await drag(90, r.top + 24, -140); const up = await box(); await drag(90, up.top + 24, 140); const down = await box();
    check(up.h === h1 && down.h === h0, `swiping the panel's title up opens it and down folds it (${h0}, ${up.h}, ${down.h})`); }
  { const st = await p.evaluate(() => [...document.querySelectorAll('#hud button')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length); check(st === 0, 'panel, tip and round buttons are at least 44px'); }
  await p.evaluate(() => { document.getElementById('tip')?.remove(); Settings.set('tips', false); });
  // full screens are solid from the first frame, and messages show on top of them
  const op = await p.evaluate(() => { openScreen('research'); const el = document.querySelector('.screen'), r = [+getComputedStyle(el).opacity, ...[...el.querySelector('.body').children].map(c => +getComputedStyle(c).opacity)]; const bg = getComputedStyle(el); return { min: Math.min(...r), bg: bg.backgroundColor + bg.backgroundImage }; });
  check(op.min === 1, 'a new screen is opaque from its first frame ' + JSON.stringify(op));
  const tb = await p.evaluate(() => { openScreen('empire', 'victory'); const r = document.querySelector('.tabs .on').getBoundingClientRect(); openScreen('research'); return [Math.round(r.left), Math.round(r.right)]; }); check(tb[0] >= 0 && tb[1] <= 375, 'the chosen tab is in view when the tab row scrolls ' + JSON.stringify(tb));
  await clearToasts(); await p.evaluate(() => toast('Need 35 more minerals', 'bad')); await p.waitForTimeout(250); check(await seen('.toast'), 'a message is visible above a full screen');
  await p.evaluate(() => { closeScreen(); document.querySelectorAll('.toast').forEach(t => t.remove()); });
  // the clock goes back to its speed after two events in a row and after the menu
  await p.evaluate(() => { UI.G.pending = []; SW.startEvent(UI.G, P_(), 'harvest', {}); SW.startEvent(UI.G, P_(), 'solar_flare', {}); setSpeed(2); }); await p.waitForSelector('.dlg .opts button');
  for (let k = 0; k < 2; k++) { await p.locator('.dlg .opts button').first().tap(); await p.waitForTimeout(150); }
  check(await p.evaluate(() => UI.speed) === 2, 'time runs on after two events in a row'); await p.evaluate(() => { UI.G.pending = []; closeModal(); setSpeed(2); });
  await p.tap('#btnMenu'); check(await p.evaluate(() => UI.speed) === 0, 'the menu stops the clock'); await p.tap('.dlg button:has-text("Resume")'); check(await p.evaluate(() => UI.speed) === 2, 'Resume starts it again at the same speed'); await p.evaluate(() => setSpeed(0));
  // closing a colony screen opened from the map leaves the map as it was
  await p.evaluate(() => { clearSel(); openPlanet(P_().capital); }); await p.tap('.screen .head button[aria-label=Close]'); check(await p.evaluate(() => document.getElementById('sel').hidden), 'closing a colony screen leaves no stray panel');
  // the order menu says when borders are closed
  const mv = await p.evaluate(() => { const G = UI.G, A = P_(), B = SW.alive(G)[1], bs = G.planets[B.capital].sys, f = G.fleets.find(f => f.owner === UI.pid && f.kind === 'war'); A.known[bs] = 1; selectFleet(f.id); UI.selSys = bs; renderSel(); const b = [...document.querySelectorAll('#sel button')].find(b => /^Move to/.test(b.textContent)); return { off: b.disabled, t: b.textContent }; });
  check(mv.off && /closed/.test(mv.t), 'a move through closed borders is refused with its reason: ' + mv.t); await p.evaluate(() => clearSel());
  // messages keep coming after the log has been trimmed
  await clearToasts(); await p.evaluate(() => { const G = UI.G; flushLog(); for (let i = 0; i < 640; i++) SW.log(G, UI.pid, 'line ' + i, -1, 'info'); flushLog(); document.querySelectorAll('.toast').forEach(t => t.remove()); P_().res.unity = 9999; SW.takeTradition(G, P_(), 'expanse'); flushLog(); }); await p.waitForTimeout(200);
  check(await p.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /Expanse/.test(t.textContent))), 'messages still appear once the log has been trimmed');
  // the Situation list fits, sorts and folds
  const al = await p.evaluate(() => { const keep = window.alerts; window.alerts = () => Array.from({ length: 11 }, (_, i) => ({ p: i < 2 ? 0 : i < 7 ? 1 : 2, ic: 'idle', tone: '', t: 'Something to look at, number ' + (i + 1) + ', with a sentence that runs on to a second line', a: () => {} })); showAlerts(); window.alerts = keep;
    const d = document.querySelector('.dlg'), r = d.getBoundingClientRect(), rows = [...d.querySelectorAll('.item')]; return { h: Math.round(r.height), rows: rows.length, more: /5 more/.test(d.textContent), min: Math.min(...rows.map(x => x.offsetHeight)), close: [...d.querySelectorAll('button')].some(b => /Close/.test(b.textContent) && b.getBoundingClientRect().bottom <= r.bottom) }; });
  check(al.rows === 6 && al.more && al.h <= 667 * 0.88 && al.min >= 44 && al.close, 'eleven alerts show as the six most urgent, on part of the screen ' + JSON.stringify(al)); await p.evaluate(() => closeModal());
  check(await p.evaluate(() => { const G = UI.G, a = alerts(); return a.every((x, i) => !i || a[i - 1].p <= x.p) && !a.some(x => /navy/.test(x.t)); }), 'alerts are sorted by urgency and the navy warning waits until a neighbour could attack');
  check(await p.evaluate(() => { const o = JSON.parse(SW.serializeGame(UI.G)); delete o.logCut; o.ver = '1.0.0'; startGame(SW.deserializeGame(JSON.stringify(o)), false); return UI.G.day === o.day && UI.G.empires[0].alive; }), 'a save without the newer fields loads');
  if (shots) await p.screenshot({ path: path.join(shots, '24-small-phone.png') });
  // standing trades: off in an older save, switched in the market
  check(await p.evaluate(() => { delete P_().autoTrade; openScreen('empire', 'market'); const b = [...document.querySelectorAll('.screen .card')].find(c => /Standing trades/.test(c.textContent)).querySelector('button'), was = b.textContent; b.click(); const r = was === 'Off' && P_().autoTrade === true; closeScreen(); return r; }), 'standing trades can be switched on in the market');
  // the version in the menu comes from one place
  await p.evaluate(() => showMainMenu()); check(await p.evaluate(() => document.querySelector('.menu').textContent.includes('v' + SW_VERSION) || document.querySelector('.menu').textContent.includes(SW_VERSION)), 'the menu shows the version');
  await c2.close();
}
check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
console.log(fails ? `\n${fails} UI check(s) FAILED` : '\nall UI checks passed');
await browser.close();
process.exit(fails ? 1 : 0);

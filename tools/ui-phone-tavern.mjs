// ui-phone --flows=tavern (docs/TAVERN.md 3, step T.5 Test and Oracle; owner I, with js/ui/tavernui.js).
//   node tools/ui-phone.mjs --flows=tavern [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&tavern=1, fresh storage per viewport, touch emulation, at the eight W1 viewports (portrait
// and landscape, with the landscape safe areas). A hold is founded and a walled tavern room is built in the page; the
// clock is paused. Flows:
//   T1 "Choose a room": Hold > Tavern lists the room; one tap makes it the tavern (tavDefine)
//   T2 the Tavern sheet in 2 taps from the map (Hold, Tavern), the location's name and tier on it
//   T3 the keeper assigned in <= 3 taps (Keeper row, a name) and a performer in 3 (Stage, Assign, a name)
//   T4 a guest's request answered in 1 tap from its letter (the letter leaves the waiting list)
//   T5 Guests and Works tabs; a work opens its card; the Annals' Years line of the work opens the same card
//   T6 the room's peek card names the tavern and its Open button opens the sheet
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/tavern-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
const NFLOWS = 6;

const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  const roots = [document.querySelector('.ec-sheet:not([hidden])'), document.querySelector('.ec-peek:not([hidden])')].filter(Boolean);
  if (!roots.length) roots.push(document.body);
  for (const root of roots) {
    for (const el of root.querySelectorAll('button, a[href], input, select, [role=button], [role=tab], [role=radio], [data-act]')) {
      if (!vis(el) || hiddenUp(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) small.push(`${el.dataset.act || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let nd = w.nextNode(); nd; nd = w.nextNode()) {
      if (!nd.textContent.trim() || !nd.parentElement || !vis(nd.parentElement) || hiddenUp(nd.parentElement)) continue;
      const fs = parseFloat(getComputedStyle(nd.parentElement).fontSize);
      if (fs < 13.99) tiny.push(`"${nd.textContent.trim().slice(0, 20)}" ${fs}px`);
    }
  }
  return { overflowX: document.documentElement.scrollWidth > innerWidth + 0.5, small: [...new Set(small)], tiny: [...new Set(tiny)] };
};

async function tapSel(page, sel, nth = 0) {
  const p = await page.evaluate(([sel, nth]) => {
    const e = [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().height > 0)[nth];
    if (!e) return null;
    e.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: e.textContent.trim().slice(0, 60), col: e.dataset.col || null, work: e.dataset.work || null };
  }, [sel, nth]);
  if (!p) return null;
  await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y); if (!el) return;
    const o = { pointerId: 31, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
  }, [p.x, p.y]);
  await page.waitForTimeout(250);
  return p;
}

/** In the page: found a hold, pause, build a walled tavern room (tables, statues, a dice table, two tap kegs) and a
 *  bedroom, and run a few ticks so the rooms are found. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('tavern-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const Ap = await import('/js/game/core/apply.js'), Con = await import('/js/game/work/construct.js');
  const Sim = await import('/js/game/core/sim.js'), Grid = await import('/js/game/core/grid.js');
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), z = hb.z | 0;
  // a free buildable square on the hearth's level (setup.js findSite looks at level 0 only)
  const free = (x0, y0, size) => {
    for (let y = y0 - 1; y < y0 + size + 1; y++) for (let x = x0 - 1; x < x0 + size + 1; x++) {
      if (x < 0 || y < 0 || x >= Grid.W || y >= Grid.H) return false;
      const i = Grid.idx(x, y, z), t = s.L.terrain[i];
      if (!Grid.TER_BUILDABLE[t] || Grid.TER_WATER[t] || s.rt.occ[i] >= 0) return false;
    }
    return true;
  };
  const site = (x, y, size) => { for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(x + dx, y + dy, size)) return [x + dx, y + dy]; return null; };
  const room = (furn, dx, dy, size) => {
    const [x0, y0] = site(hb.x + dx, hb.y + dy, size);
    for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
      if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) {
        const door = x === x0 + 3 && y === y0 + size - 1;
        const w = Ap.addBuilding(s, door ? 'door' : 'wall', x, y, 0, door ? null : 'granite', { z }); Con.completeBuilding(s, w);
      }
    }
    for (const [fx, fy, d, q = 4] of furn) { const o = Ap.addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite', { z }); if (o) { o.q = q; Con.completeBuilding(s, o); } }
    return { x0, y0, i: Grid.idx(x0 + 3, y0 + 3, z) };
  };
  const tap = room([[1, 1, 'statue'], [5, 1, 'statue'], [3, 4, 'dicetable'], [1, 4, 'table'], [5, 5, 'tapkeg'], [4, 5, 'tapkeg'], [2, 2, 'cuprack']], 6, 6, 7);
  const bed = room([[1, 1, 'statue'], [3, 3, 'bed']], -14, 6, 6);
  for (let k = 0; k < 3; k++) Sim.tick(s);
  for (const c of s.col) c.age = Math.max(c.age | 0, 30);
  const R = await import('/js/game/world/rooms.js');
  const info = R.roomInfo(s, s.rt.room[tap.i]);
  window.__tav = { at: tap.i, bed: bed.i, x: tap.x0 + 3, y: tap.y0 + 3 };
  return { role: info && info.role, tier: info && info.tier, cols: s.col.length };
};
/** In the page: works, a guest and the guest's request letter. */
const LETTER = async () => {
  const s = window.__ec.state;
  const TV = await import('/js/game/colony/tavern.js'), L = await import('/js/game/threat/letters.js'), D = await import('/js/data/tavern.js');
  const loc = TV.locsOf(s)[0];
  const rq = D.REQUESTS.find((r) => r.id === 'perform');
  const l = L.sendLetter(s, 'choice', { title: 'A bard asks to stay', text: 'Isra Vel, a bard, has spent 3 days at ' + loc.name + '. They ask to take the stage, for this stay or for good.',
    data: { k: 'tavreq', visitorId: 90001, req: 'perform', buttons: rq.buttons.slice() }, choices: rq.buttons.map((b) => D.REQUEST_BUTTONS[b]), deflt: rq.buttons.indexOf('notnow'), hours: 24 });
  const v = s.colony.visitors.find((x) => x.id === 90001); if (v) v.req = l.id;
  const Lt = await import('/js/ui/letters.js');
  Lt.openChoice(window.__ecUI.shell.ctx, l);
  return l.id;
};
const EXTRAS = async () => {
  const s = window.__ec.state;
  const TV = await import('/js/game/colony/tavern.js'), WK = await import('/js/game/colony/works.js'), L = await import('/js/game/threat/letters.js');
  const D = await import('/js/data/tavern.js'), T = await import('/js/game/core/time.js'), V = await import('/js/game/colony/visitors.js');
  const loc = TV.locsOf(s)[0];
  const works = [['song', 'fiddle'], ['poem', null], ['dance', null]].map(([form, inst], k) => WK.composeWork(s, s.col[k % s.col.length], { form, inst, art: 12 }));
  works[0].fame = 64; works[0].perf = 9;
  V.ensureVisits(s);
  const day = T.dayOf(s.tick);
  s.colony.visitors.push({ id: 90001, kind: 'bard', hall: 'tavern', at: loc.at, loc: loc.id, name: 'Isra Vel', day: day - 2, leave: day + 4, entry: 'edge', asked: -1, book: false, paid: 0, req: -1, room: -1, site: null, told: '', heard: [works[0].id] });
  s.colony.visitors.push({ id: 90002, kind: 'mercenary', hall: 'tavern', at: loc.at, loc: loc.id, name: 'Garr Tun', day, leave: day + 5, entry: 'edge', asked: -1, book: false, paid: 0, req: -1, room: -1, told: '', heard: [] });
  return { loc: loc.id, works: works.map((w) => w.name) };
};

async function runVp(browser, srv, which, vp) {
  const bctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await bctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
  const problems = [], flows = [], screens = [];
  const flow = (id, name, ok, detail) => flows.push({ id, name, ok: !!ok, detail });
  const screen = async (name) => {
    await page.waitForTimeout(200);
    const p = await page.evaluate(PROBE);
    const list = [...(p.overflowX ? ['horizontal overflow'] : []), ...p.small.map((x) => 'target < 44 pt: ' + x), ...p.tiny.map((x) => 'text < 14 px: ' + x)];
    for (const x of list) problems.push(`[${name}] ${x}`);
    screens.push({ name, ok: !list.length, n: list.length });
    await page.screenshot({ path: join(OUT, `tavern-${vp.name}-${name}.png`) });
  };
  const closeSheet = () => page.evaluate(() => { const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.ctx) { sh.ctx.closeSheet(); if (sh.ctx.closePeek) sh.ctx.closePeek(); } });
  const locNow = () => page.evaluate(async () => { const TV = await import('/js/game/colony/tavern.js'); const l = TV.locsOf(window.__ec.state)[0]; return l ? { id: l.id, name: l.name, keeper: l.keeper, perf: l.perf.slice() } : null; });
  const pane = () => page.evaluate(() => { const p = document.querySelector('.ec-sheet:not([hidden]) [data-pane=tavern]'); return p ? p.textContent.slice(0, 400) : null; });
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&tavern=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(700);

  // T1: Choose a room
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab=Tavern]')) taps++;
  const rows1 = await page.evaluate(() => document.querySelectorAll('[data-act=tav-define]').length);
  await screen('choose');
  const rid = await page.evaluate(() => window.__ec.state.rt.room[window.__tav.at]);
  const def1 = await tapSel(page, `[data-act=tav-define][data-room="${rid}"]`);
  const l1 = await locNow();
  const at1 = await page.evaluate(async () => { const TV = await import('/js/game/colony/tavern.js'); const s = window.__ec.state, l = TV.locsOf(s)[0]; return l ? TV.locRoom(s, l) === s.rt.room[window.__tav.at] : false; });
  flow('T1', '"Choose a room" lists the room; one tap makes it the tavern', taps === 2 && rows1 === 1 && def1 && l1 && l1.id === 1 && at1, `room ${made.role} ${made.tier}; ${rows1} rows; location ${l1 && `${l1.id} "${l1.name}"`} on that room ${at1}`);
  await screen('tavern');
  const extra = await page.evaluate(EXTRAS);

  // T2: the sheet in 2 taps
  await closeSheet(); await page.waitForTimeout(200);
  taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab=Tavern]')) taps++;
  if (await page.evaluate(() => !!document.querySelector('[data-act=tav-sub-tavern]:not(.on)'))) await tapSel(page, '[data-act=tav-sub-tavern]');
  const p2 = await pane();
  flow('T2', 'the Tavern sheet in 2 taps (Hold, Tavern)', taps === 2 && p2 && l1 && p2.includes(l1.name) && /Taproom/.test(p2), `${taps} taps; pane "${(p2 || '').slice(0, 120)}"`);
  await screen('tavern-full');

  // T3: keeper in 2 taps, performer in 3
  let tk = 0;
  if (await tapSel(page, '[data-act=tav-keeper]')) tk++;
  await screen('pick-keeper');
  const kp = await tapSel(page, '[data-act=tav-pick]');
  if (kp) tk++;
  await page.waitForTimeout(200);
  let tp = 0;
  if (await tapSel(page, '[data-act=tav-sub-stage]')) tp++;
  if (await tapSel(page, '[data-act=tav-perf-add]')) tp++;
  const pp = await tapSel(page, '[data-act=tav-pick]', 1);
  if (pp) tp++;
  const l3 = await locNow();
  await screen('stage');
  flow('T3', 'keeper assigned in <= 3 taps, a performer in 3', tk <= 3 && tp <= 3 && kp && pp && l3 && l3.keeper === +kp.col && l3.perf.includes(+pp.col),
    `keeper ${tk} taps -> ${l3 && l3.keeper} (${kp && kp.text}); performer ${tp} taps -> [${l3 && l3.perf}] (${pp && pp.text})`);

  // T4: a request answered in 1 tap from its letter
  await closeSheet(); await page.waitForTimeout(200);
  extra.letter = await page.evaluate(LETTER);
  await page.waitForTimeout(300);
  const note = await page.evaluate(() => !!document.querySelector('.ec-sheet:not([hidden]) [data-act=tav-req-guests]'));
  await screen('request');
  const before = await page.evaluate(async (id) => { const Lg = await import('/js/game/threat/letters.js'); return !!Lg.letterById(window.__ec.state, id); }, extra.letter);
  const ch = await tapSel(page, '[data-act=letter-choice-0]');
  const after = await page.evaluate(async (id) => { const Lg = await import('/js/game/threat/letters.js'); return !!Lg.letterById(window.__ec.state, id); }, extra.letter);
  flow('T4', 'a request answered in 1 tap from its letter', before && ch && !after && note, `letter ${extra.letter} waiting ${before}, guest row ${note}; tapped "${ch && ch.text}"; waiting after ${after}`);

  // T5: Guests, Works, a work's card, the Annals line
  await closeSheet(); await page.waitForTimeout(200);
  await page.evaluate(async () => { const U = await import('/js/ui/tavernui.js'); await U.openTavern(window.__ecUI.shell.ctx, 'guests'); });
  await page.waitForTimeout(300);
  const g = await page.evaluate(() => [...document.querySelectorAll('[data-act=tav-guest]')].map((e) => e.textContent.slice(0, 80)));
  await screen('guests');
  await tapSel(page, '[data-act=tav-sub-works]');
  const wk = await page.evaluate(() => [...document.querySelectorAll('[data-act=tav-work]')].map((e) => e.dataset.work));
  await screen('works');
  const w0 = await tapSel(page, '[data-act=tav-work]');
  const card = await page.evaluate(() => { const f = document.querySelector('.ec-sheet:not([hidden]) .ec-facts[data-work]'); return f ? { key: f.dataset.work, text: f.textContent } : null; });
  await screen('work-card');
  await closeSheet(); await page.waitForTimeout(200);
  await page.evaluate(async () => { const A = await import('/js/ui/annals.js'); A.openAnnals(window.__ecUI.shell.ctx); });
  await page.waitForTimeout(300);
  const ann = await page.evaluate((key) => { const b = [...document.querySelectorAll('[data-act=annals-ev]')].find((e) => /composed/.test(e.textContent)); return b ? b.textContent.slice(0, 120) : null; }, wk[0]);
  let card2 = null;
  if (ann) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act=annals-ev]')].filter((e) => /composed/.test(e.textContent)); b[0].scrollIntoView({ block: 'center' }); b[0].dataset.tavTarget = '1'; });
    await tapSel(page, '[data-tav-target="1"]');
    card2 = await page.evaluate(() => { const f = document.querySelector('.ec-sheet:not([hidden]) .ec-facts[data-work]'); return f ? f.dataset.work : null; });
    await screen('annals-work');
  }
  flow('T5', 'Guests and Works; a work opens its card; its Annals line opens the same card', g.length === 2 && wk.length === 3 && w0 && card && card.key === w0.work && ann && card2 && wk.includes(card2),
    `guests [${g.join(' | ')}]; works [${wk}]; card ${card && card.key}; annals "${ann}" -> ${card2}`);

  // T6: the peek card
  await closeSheet(); await page.waitForTimeout(200);
  const pk = await page.evaluate(() => { const T = window.__tav, sh = window.__ecUI.shell; sh.ctx.select({ kind: 'tile', id: T.at, tile: T.at, x: T.x, y: T.y }); return true; });
  await page.waitForTimeout(300);
  const peekText = await page.evaluate(() => { const p = document.querySelector('.ec-peek'); return p ? p.textContent.slice(0, 160) : null; });
  await screen('peek');
  const op = await tapSel(page, '[data-act=tav-open]');
  await page.waitForTimeout(300);
  const p6 = await pane();
  flow('T6', 'the room\'s peek names the tavern; Open opens the sheet', pk && peekText && l1 && peekText.includes(l1.name) && op && p6 && p6.includes(l1.name), `peek "${peekText}"; open ${!!op}; pane ${!!p6}`);
  // landscape and portrait: the remaining subs probed once more
  await tapSel(page, '[data-act=tav-rooms]');
  await screen('rooms');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runTavernFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=tavern [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const srv = await serve(0);
  const rep = [];
  let nbad = 0;
  for (const vp of viewports) {
    if (only && !only.split(',').includes(vp.name)) continue;
    let r;
    try { r = await runVp(browser, srv, which, vp); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
    r.ok = !r.problems.length && r.flows.length === NFLOWS && r.flows.every((f) => f.ok);
    if (!r.ok) nbad++;
    rep.push(r);
  }
  await browser.close(); await srv.close();
  writeFileSync(join(OUT, `ui-tavern-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=tavern [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/tavern-*.png)`);
  return nbad ? 1 : 0;
}

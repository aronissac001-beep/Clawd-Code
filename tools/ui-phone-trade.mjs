// ui-phone --flows=trade (v0.8 TRD, docs/FEATURES-v08.md F4; owner TRD, with js/ui/tradeui.js).
//   node tools/ui-phone.mjs --flows=trade [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&trade2=1 (the depot rules on before TRADE2 flips at W2-SHIP), fresh storage per viewport, touch
// emulation, at the eight W1 viewports, served on port 11120 (or --port). A hold is founded and paused; a finished trade
// depot is placed by the centre; an ironmonger caravan is called (it walks from the edge, the sim is stepped until it has
// unloaded); ore (which the ironmonger prizes) is laid out on the depot for sale and a statue (art: refused) is in the stores.
// Flows:
//   T1 the trade sheet: tabs Theirs / Yours under 700 px (two columns from 700), a PRIZED chip and a refused chip
//   T2 trade one prized item: + on the ore row, Offer; the caravan's stock gains it and the coins come
//   T3 haggle once: Ask 5%; one ask is spent (visit.haggle) and the line shows the asks left
//   T4 Bring goods to depot: the sheet lists the stores; + marks one to bring (visit.bring)
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/v08/trd-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'v08');
const NFLOWS = 4;

const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  const roots = [document.querySelector('.ec-sheet:not([hidden])')].filter(Boolean);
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
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: e.textContent.trim().slice(0, 60) };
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

/** In the page: found a hold, pause, place a depot, call a caravan, step until it unloads, lay out ore for sale. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('trade-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const Ap = await import('/js/game/core/apply.js'), Con = await import('/js/game/work/construct.js');
  const Sim = await import('/js/game/core/sim.js'), Grid = await import('/js/game/core/grid.js');
  const T = await import('/js/game/colony/trade.js'), TDp = await import('/js/game/work/tradedepot.js');
  const It = await import('/js/game/work/items.js'), HG = await import('/js/game/colony/haggle.js');
  const hb = s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : { x: 64, y: 64, z: 0 }, z = hb.z | 0;
  let b = null;
  for (let r = 4; r < 40 && !b; r++) for (let dy = -r; dy <= r && !b; dy++) for (let dx = -r; dx <= r && !b; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = hb.x + dx, y = hb.y + dy, c = Ap.checkPlace(s, 'tradepost', x, y, 0, z);
    if (c && (c.ok === false || c.why)) continue;
    const o = Ap.addBuilding(s, 'tradepost', x, y, 0, null, { z });
    if (!o) continue;
    Con.completeBuilding(s, o);
    if (TDp.depotSpot(s, o) >= 0) b = o;
  }
  const v = T.arrive(s, 'ironmonger');
  let n = 0;
  while (s.tick <= (v.arr | 0) && n < 6000) { Sim.step(s); n++; }
  // ore laid out on the depot for sale (what the haulers would bring), a statue in the stores (refused)
  const spot = TDp.depotSpot(s, b);
  const tile = (i0) => { for (let r = 1; r < 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const i = Grid.idx(Grid.tx(i0) + dx, Grid.ty(i0) + dy, Grid.tz(i0)); if (It.capAt(s, i) > 0 && It.countOn(s, i) === 0 && !It.inStockpile(s, i)) return i; } return -1; };
  const t1 = tile(spot), id = It.spawn(s, 'ore', null, 0, 12, Grid.tx(t1), Grid.ty(t1), { f: true, z: Grid.tz(t1) });
  v.sale = [[id, 12]];
  let st = -1;
  for (let i = 0; i < s.L.terrain.length && st < 0; i++) if (It.inStockpile(s, i) && It.countOn(s, i) === 0) st = i;
  if (st >= 0) { It.spawn(s, 'statue', 'granite', 2, 1, Grid.tx(st), Grid.ty(st), { z: Grid.tz(st) }); It.spawn(s, 'finepottery', null, 2, 6, Grid.tx(st), Grid.ty(st), { z: Grid.tz(st) }); }
  T.ensureTreasury(s); T.treasuryIn(s, 'mint', 500);
  window.__trd = { v: v.id };
  return { depot: b ? b.id : -1, vdepot: v.depot, lots: (v.lots || []).length, steps: n, on: HG.trade2On(), store: st };
};
const openSheet = () => { const ctx = window.__ecUI.shell.ctx; if (ctx.closeSheet) ctx.closeSheet(); return import('/js/ui/letters.js').then((L) => L.openTrade(ctx, window.__trd.v)); };
const visit = () => { const v = window.__ec.state.colony.trade.visits.find((x) => x.id === window.__trd.v); return v ? JSON.parse(JSON.stringify({ stock: v.stock, haggle: v.haggle, bring: v.bring, sale: v.sale, coins: v.coins })) : null; };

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
    await page.screenshot({ path: join(OUT, `trd-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&trade2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(300);
  if (!(made.depot >= 0) || made.vdepot !== made.depot || !made.lots) problems.push(`setup: ${JSON.stringify(made)}`);

  // T1: the sheet
  await page.evaluate(openSheet);
  await page.waitForTimeout(500);
  await tapSel(page, '[data-act=sheet-detent]');
  await page.waitForTimeout(300);
  // two columns when the sheet itself is 700 px wide or more (a container query), else tabs
  const wide = await page.evaluate(() => { const w = document.querySelector('.ec-sheet:not([hidden]) .ec-trd-wrap'); return !!w && w.getBoundingClientRect().width >= 700; });
  const v1 = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null;
    const tabs = sh.querySelector('.ec-trd-tabs'), cols = [...sh.querySelectorAll('.ec-trd-col')];
    const shown = (e) => !!e && getComputedStyle(e).display !== 'none';
    return { tabs: shown(tabs), cols: cols.filter(shown).length, prized: [...sh.querySelectorAll('.ec-trd-chip')].filter((c) => !c.classList.contains('no')).length, refused: sh.querySelectorAll('.ec-trd-chip.no').length, theirs: sh.querySelectorAll('[data-col=theirs] .ec-trade-row').length };
  });
  await screen('sheet');
  if (!wide) await tapSel(page, '[data-act=tab-yours]');
  const v1b = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); return sh ? { prized: [...sh.querySelectorAll('.ec-trd-chip')].filter((c) => !c.classList.contains('no') && c.getBoundingClientRect().height > 0).length, refused: [...sh.querySelectorAll('.ec-trd-chip.no')].filter((c) => c.getBoundingClientRect().height > 0).length } : null; });
  flow('T1', `the trade sheet: ${wide ? 'two columns' : 'tabs Theirs / Yours'}, PRIZED and refused chips`, v1 && v1b && (wide ? v1.cols === 2 && !v1.tabs : v1.tabs && v1.cols === 1) && v1.theirs > 0 && v1b.prized > 0 && v1b.refused > 0,
    JSON.stringify({ ...v1, yours: v1b }));
  await screen('yours');

  // T2: trade one prized item
  const before = await page.evaluate(visit);
  await tapSel(page, '[data-act=sell-plus][data-k=ore]');
  const bal = await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) [data-act=trade-offer]'); return e ? e.textContent : ''; });
  await screen('basket');
  await tapSel(page, '[data-act=trade-offer]');
  await page.waitForTimeout(300);
  const after = await page.evaluate(visit);
  const oreIn = (v) => (v ? v.stock.filter((e) => e.k === 'ore').reduce((n, e) => n + e.n, 0) : 0);
  flow('T2', 'trade one prized item (ore): + then Offer', after && oreIn(after) === oreIn(before) + 1 && after.coins < before.coins && /you get \d/.test(bal), `button "${bal}"; ore ${oreIn(before)} -> ${oreIn(after)}; their coins ${before && before.coins} -> ${after && after.coins}`);

  // T3: haggle once
  if (!wide) await tapSel(page, '[data-act=tab-theirs]');
  await tapSel(page, '[data-act=ask-5]');
  await page.waitForTimeout(300);
  const h3 = await page.evaluate(visit);
  const left = await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) .ec-trd-left'); return e ? e.textContent : ''; });
  flow('T3', 'haggle once: 5%', h3 && Array.isArray(h3.haggle) && h3.haggle[0] === 1 && /2 tries left|will not haggle/.test(left), `haggle ${JSON.stringify(h3 && h3.haggle)}; "${left}"`);
  await screen('haggle');

  // T4: bring goods to the depot
  if (!wide) await tapSel(page, '[data-act=tab-yours]');
  await tapSel(page, '[data-act=trade-bring]');
  await page.waitForTimeout(400);
  const rows = await page.evaluate(() => document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=bring-plus]').length);
  await tapSel(page, '[data-act=bring-plus][data-k=finepottery]');
  await page.waitForTimeout(300);
  const h4 = await page.evaluate(visit);
  flow('T4', 'Bring goods to depot: + marks fine pottery', rows > 0 && h4 && Array.isArray(h4.bring) && h4.bring.some((r) => r[0] === 'finepottery' && r[2] >= 1), `${rows} rows; bring ${JSON.stringify(h4 && h4.bring)}`);
  await screen('bring');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runTradeFlows({ which = 'webkit', only = null, viewports, port = 11120 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=trade [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const srv = await serve(port);
  const rep = [];
  let nbad = 0;
  try {
    for (const vp of viewports) {
      if (only && !only.split(',').includes(vp.name)) continue;
      let r;
      try { r = await runVp(browser, srv, which, vp); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
      r.ok = !r.problems.length && r.flows.length === NFLOWS && r.flows.every((f) => f.ok);
      if (!r.ok) nbad++;
      rep.push(r);
    }
  } finally { await browser.close(); await srv.close(); }
  writeFileSync(join(OUT, `ui-trade-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=trade [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/v08/trd-*.png)`);
  return nbad ? 1 : 0;
}

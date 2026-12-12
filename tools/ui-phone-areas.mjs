// ui-phone --flows=areas (v0.8 ZON: allowed areas and the full stockpile filter; owner ZON, with js/ui/zonesui.js).
//   node tools/ui-phone.mjs --flows=areas [--browser=chromium|webkit] [--vp=name,...] [--port=11171]
// The real app with ?debug=1&areas2=1 (AREAS2 on before the ship step), fresh storage per viewport, touch emulation, at
// the eight W1 viewports. A hold is founded and paused with a stockpile and a tame goat. Flows:
//   A1 Zones > Allowed area opens the Areas sheet (Home, Safe, Inside, Everyone inside, a row per colonist)
//   A2 Safe > Paint arms the area tool; a drag on the map paints tiles into Safe (the record counts them)
//   A3 a colonist's area from the Areas sheet (the <select>) and the Gear tab's compact row shows it
//   A4 Everyone inside in 1 tap: every colonist on Safe; again: back
//   A5 the stockpile sheet: quick preset Wood, Copy, kind chips, Freshness Fresh only; Paste on a second stockpile
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/v08/areas-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'v08');
const NFLOWS = 5;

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
      if (nd.parentElement.tagName === 'OPTION') continue;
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
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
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
const pick = (page, sel, value) => page.evaluate(([sel, value]) => {
  const e = document.querySelector(sel); if (!e) return false;
  e.value = String(value); e.dispatchEvent(new Event('change', { bubbles: true })); return true;
}, [sel, value]);

/** In the page: found a hold, pause, two stockpiles and a tame goat near the centre. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('areas-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const C = await import('/js/game/core/commands.js'), Grid = await import('/js/game/core/grid.js');
  const A = await import('/js/game/animals/spawn.js'), Ar = await import('/js/game/world/areas.js');
  const ce = s.colony.centre, z = ce.z | 0;
  const free = (x0, y0, w, hh) => {
    for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || y < 0 || x >= Grid.W || y >= Grid.H) return false;
      const i = Grid.idx(x, y, z);
      if (!s.rt.walkCost[i] || s.rt.occ[i] >= 0 || s.L.zone[i]) return false;
    }
    return true;
  };
  const site = (x, y, w, hh) => { for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(x + dx, y + dy, w, hh)) return [x + dx, y + dy]; return null; };
  const zr = (x, y, w, hh) => ({ x0: x, y0: y, x1: x + w - 1, y1: y + hh - 1, ...(Grid.D > 1 ? { z } : {}) });
  const [ax, ay] = site(ce.x + 5, ce.y + 3, 4, 4);
  const a = C.applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: zr(ax, ay, 4, 4), preset: 'all' });
  const [bx, by] = site(ce.x - 9, ce.y + 3, 4, 4);
  const b = C.applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: zr(bx, by, 4, 4), preset: 'raw' });
  const g = A.spawnAnimal(s, 'goat', ce.x + 2, ce.y - 3, { tame: true, age: 5 * 14400, name: 'Nettle', ...(Grid.D > 1 ? { z } : {}) });
  window.__areas = { a: a.zoneId, b: b.zoneId, goat: g ? g.id : 0 };
  return { a: a.ok, b: b.ok, goat: !!g, on: Ar.areas2On() };
};
const OPEN_ZONE = async (id) => {
  const ctx = window.__ecUI.shell.ctx, Sh = await import('/js/ui/sheet.js');
  if (ctx.closeSheet) ctx.closeSheet();
  ctx.select({ kind: 'zone', id });
  Sh.openSubjectSheet(ctx, { kind: 'zone', id });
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
    await page.screenshot({ path: join(OUT, `areas-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&areas2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(400);
  if (!made.a || !made.b || !made.goat || !made.on) problems.push(`setup: ${JSON.stringify(made)}`);
  const sheetText = () => page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); return sh ? sh.textContent : ''; });

  // A1: Zones > Allowed area
  await page.evaluate(() => window.__ecUI.shell.ctx.openPanel('zones'));
  await page.waitForTimeout(400);
  await screen('zones');
  const card = await tapSel(page, '[data-act=zone-area]');
  await page.waitForTimeout(400);
  let tx = await sheetText();
  const ncol = await page.evaluate(() => document.querySelectorAll('.ec-sheet:not([hidden]) [data-act^=area-col-]').length);
  flow('A1', 'Zones > Allowed area opens the Areas sheet', card && /Home/.test(tx) && /Safe/.test(tx) && /Inside/.test(tx) && /Everyone inside/.test(tx) && ncol > 0, `card ${!!card}; colonist rows ${ncol}`);
  await screen('areas');

  // A2: Safe > Paint, then a drag on the map
  const painted = await tapSel(page, '[data-act=area-paint-2]');
  await page.waitForTimeout(400);
  const tool = await page.evaluate(() => { const ui = window.__ecUI.shell; const t = ui.ui ? ui.ui.tool : null; return t ? t.kind : (document.querySelector('.ec-bar, .ec-toolbar') ? 'bar' : null); });
  const vpW = vp.width, vpH = vp.height;
  const x0 = Math.round(vpW * 0.4), y0 = Math.round(vpH * 0.45), x1 = Math.round(vpW * 0.6), y1 = Math.round(vpH * 0.6);
  await page.evaluate(async ([x0, y0, x1, y1]) => {
    const cv = document.elementFromPoint(x0, y0);
    const o = (x, y, b) => ({ pointerId: 41, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: b });
    cv.dispatchEvent(new PointerEvent('pointerdown', o(x0, y0, 1)));
    for (let k = 1; k <= 8; k++) { cv.dispatchEvent(new PointerEvent('pointermove', o(x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8, 1))); await new Promise((r) => setTimeout(r, 30)); }
    cv.dispatchEvent(new PointerEvent('pointerup', o(x1, y1, 0)));
  }, [x0, y0, x1, y1]);
  await page.waitForTimeout(500);
  await screen('painted');
  const n2 = await page.evaluate(async () => { const Ar = await import('/js/game/world/areas.js'); return Ar.areaCount(window.__ec.state, 2); });
  flow('A2', 'Safe > Paint arms the area tool and a drag paints Safe', painted && n2 > 0, `tool ${tool}; Safe tiles ${n2}`);
  await page.evaluate(() => { const ctx = window.__ecUI.shell.ctx; if (ctx.endTool) ctx.endTool(); });

  // A3: a colonist's area from the sheet; the Gear tab row
  await page.evaluate(async () => { const Z = await import('/js/ui/zonesui.js'); Z.openAreas(window.__ecUI.shell.ctx); });
  await page.waitForTimeout(400);
  const cid = await page.evaluate(() => window.__ec.state.col[0].id);
  await pick(page, `.ec-sheet:not([hidden]) [data-act=area-col-${cid}]`, 1);
  await page.waitForTimeout(300);
  const area0 = await page.evaluate(() => window.__ec.state.col[0].area);
  await page.evaluate(async (id) => { const ctx = window.__ecUI.shell.ctx, Sh = await import('/js/ui/sheet.js'); ctx.closeSheet(); Sh.openSubjectSheet(ctx, { kind: 'colonist', id }, 'Gear'); }, cid);
  await page.waitForTimeout(500);
  const gear = await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) [data-act=col-area]'); return e ? { v: e.value, h: Math.round(e.getBoundingClientRect().height), text: e.selectedOptions[0] ? e.selectedOptions[0].textContent : '' } : null; });
  flow('A3', "a colonist's area from the Areas sheet; the Gear tab's compact row", area0 === 1 && gear && gear.v === '1' && gear.h >= 44, `area ${area0}; gear row ${JSON.stringify(gear)}`);
  await screen('gear');

  // A4: Everyone inside
  await page.evaluate(async () => { const Z = await import('/js/ui/zonesui.js'); Z.openAreas(window.__ecUI.shell.ctx); });
  await page.waitForTimeout(400);
  await tapSel(page, '[data-act=area-inside]');
  await page.waitForTimeout(300);
  const allSafe = await page.evaluate(() => window.__ec.state.col.every((c) => c.area === 2));
  await screen('inside');
  await tapSel(page, '[data-act=area-inside]');
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => window.__ec.state.col[0].area);
  flow('A4', 'Everyone inside in 1 tap, and back', allSafe && back === 1, `all safe ${allSafe}; first colonist back to ${back}`);

  // A5: the stockpile filter
  await page.evaluate(OPEN_ZONE, await page.evaluate(() => window.__areas.a));
  await page.waitForTimeout(400);
  await tapSel(page, '[data-act=sheet-detent]');
  await tapSel(page, '[data-act=quick-wood]');
  await tapSel(page, '[data-act=filter-copy]');
  await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) [data-act=fresh-fresh]'); if (e) e.scrollIntoView({ block: 'center' }); });
  await tapSel(page, '[data-act=fresh-fresh]');
  const kinds = await page.evaluate(() => document.querySelectorAll('.ec-sheet:not([hidden]) [data-act^=kind-]').length);
  await screen('filter');
  await page.evaluate(OPEN_ZONE, await page.evaluate(() => window.__areas.b));
  await page.waitForTimeout(400);
  await tapSel(page, '[data-act=filter-paste]');
  const f = await page.evaluate(() => { const s = window.__ec.state; return { a: s.zones.find((z) => z.id === window.__areas.a).filter, b: s.zones.find((z) => z.id === window.__areas.b).filter }; });
  flow('A5', 'quick preset Wood, Copy, kinds, Fresh only; Paste on the second stockpile', f.a.cats.join() === 'wood' && f.a.fr === 1 && f.b.cats.join() === 'wood' && kinds > 0, `${JSON.stringify(f)}; kind chips ${kinds}`);
  await screen('pasted');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runAreasFlows({ which = 'webkit', only = null, viewports, port = 11171 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=areas [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const srv = await serve(port);
  const rep = [];
  let nbad = 0;
  try {
    for (const vp of viewports) {
      if (only && !only.split(',').includes(vp.name)) continue;
      let r;
      try { r = await runVp(browser, srv, which, vp); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
      r.ok = !r.problems.length && r.flows.length === NFLOWS && r.flows.every((x) => x.ok);
      if (!r.ok) nbad++;
      rep.push(r);
    }
  } finally { await browser.close(); await srv.close(); }
  writeFileSync(join(OUT, `ui-areas-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const x of r.flows) console.log(`      ${x.ok ? 'ok  ' : 'FAIL'} ${x.id} ${x.name}: ${x.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=areas [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/v08/areas-*.png)`);
  return nbad ? 1 : 0;
}

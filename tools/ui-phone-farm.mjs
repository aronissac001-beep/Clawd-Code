// ui-phone --flows=farm (v0.8 FARM, docs/FEATURES-v08.md F5; owner FARM, with js/ui/zonesui.js and js/ui/animalsui.js).
//   node tools/ui-phone.mjs --flows=farm [--browser=chromium|webkit] [--vp=name,...] [--port=11121]
// The real app with ?debug=1&farm2=1 (the farming rules on before FARM2 flips at W2-SHIP), fresh storage per viewport,
// touch emulation, at the eight W1 viewports. A hold is founded and paused; a grow zone is made (the zone tool's
// command), a pen beside it with two tame goats and a tame dog. Flows:
//   F1 the grow zone's card: the Fertility meter, Irrigated yes/no, "Sow now (season)" with crops and the later ones
//      with their "Next: <season>" chip
//   F2 adopt the dog as a pet: Pen card > the dog's row > Role Pet (44 pt segmented row) > a colonist: the record says
//      pet of that colonist and the sheet reads "Pet of .."
//   F3 the pen's Breed switch in 1 tap (No breeding) and the cap stepper (+)
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/v08/farm-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'v08');
const NFLOWS = 3;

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

/** In the page: found a hold, pause, make a grow zone and a pen with two goats and a dog. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('farm-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const C = await import('/js/game/core/commands.js'), Grid = await import('/js/game/core/grid.js');
  const A = await import('/js/game/animals/spawn.js'), Pn = await import('/js/game/animals/pens.js'), Pl = await import('/js/game/world/plants.js');
  const Sim = await import('/js/game/core/sim.js');
  const ce = s.colony.centre, z = ce.z | 0;
  const free = (x0, y0, w, hh) => {
    for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || y < 0 || x >= Grid.W || y >= Grid.H) return false;
      const i = Grid.idx(x, y, z), t = s.L.terrain[i];
      if (!Grid.TER_FERTILE[t] || s.rt.occ[i] >= 0 || s.L.zone[i] || s.L.plant[i]) return false;
    }
    return true;
  };
  const site = (x, y, w, hh) => { for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(x + dx, y + dy, w, hh)) return [x + dx, y + dy]; return null; };
  const [gx, gy] = site(ce.x + 6, ce.y + 4, 5, 5);
  const g = C.applyCommand(s, { t: 'zone', op: 'new', type: 'grow', rect: { x0: gx, y0: gy, x1: gx + 4, y1: gy + 4, ...(Grid.D > 1 ? { z } : {}) } });
  const [px, py] = site(ce.x - 10, ce.y + 4, 6, 6);
  const p = C.applyCommand(s, { t: 'zone', op: 'new', type: 'pen', rect: { x0: px, y0: py, x1: px + 5, y1: py + 5, ...(Grid.D > 1 ? { z } : {}) } });
  const opt = { tame: true, age: 5 * 14400, ...(Grid.D > 1 ? { z } : {}) };
  for (const [k, n] of [['goat', 'Nettle'], ['goat', 'Burr'], ['dog', 'Bramble']]) { const a = A.spawnAnimal(s, k, px + 1 + (n.length % 4), py + 2, { ...opt, name: n }); if (a) Pn.assignPen(s, a, p.zoneId); }
  for (let k = 0; k < 3; k++) Sim.tick(s);
  window.__farm = { grow: g.zoneId, pen: p.zoneId, dog: (s.anim.find((a) => a.kind === 'dog') || {}).id };
  return { grow: g.ok, pen: p.ok, on: Pl.farm2On(), dog: window.__farm.dog };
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
    await page.screenshot({ path: join(OUT, `farm-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&farm2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(400);
  if (!made.grow || !made.pen || !made.on || !made.dog) problems.push(`setup: ${JSON.stringify(made)}`);

  // F1: the grow zone card
  await page.evaluate(OPEN_ZONE, made.grow ? await page.evaluate(() => window.__farm.grow) : 0);
  await page.waitForTimeout(400);
  const g = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null;
    return { t: sh.textContent, meter: !!sh.querySelector('.ec-meter'), crops: sh.querySelectorAll('[data-act^=crop-]').length };
  });
  flow('F1', 'grow card: Fertility, Irrigated, Sow now and Next chips', g && g.meter && /Fertility/.test(g.t) && /Irrigated/.test(g.t) && /Sow now \(/.test(g.t) && g.crops > 0 && (/Next: /.test(g.t) || /rests/.test(g.t)),
    g ? `meter ${g.meter}; crops ${g.crops}; next ${/Next: /.test(g.t)}` : 'no sheet');
  await screen('grow');
  await tapSel(page, '[data-act=sheet-detent]');
  await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) .ec-sub:last-of-type'); if (e) e.scrollIntoView({ block: 'start' }); });
  await screen('grow-crops');

  // F2: adopt the dog as a pet from the pen card
  await page.evaluate(OPEN_ZONE, await page.evaluate(() => window.__farm.pen));
  await page.waitForTimeout(400);
  let taps = 0;
  const dogRow = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=pen-animal]')].findIndex((b) => /Bramble/.test(b.textContent)));
  if (dogRow >= 0 && await tapSel(page, '.ec-sheet:not([hidden]) [data-act=pen-animal]', dogRow)) taps++;
  await page.waitForTimeout(300);
  await screen('animal');
  if (await tapSel(page, '.ec-sheet:not([hidden]) [data-act=farm-role-pet]')) taps++;
  await page.waitForTimeout(300);
  const seg = await page.evaluate(() => { const b = document.querySelector('.ec-sheet:not([hidden]) [data-act=farm-role-pet]'); return b ? Math.round(b.getBoundingClientRect().height) : 0; });
  await screen('owners');
  if (await tapSel(page, '.ec-sheet:not([hidden]) [data-act=farm-owner]')) taps++;
  await page.waitForTimeout(400);
  const pet = await page.evaluate(() => {
    const s = window.__ec.state, f = s.colony.farm, r = f && f.a ? f.a[String(window.__farm.dog)] : null;
    const c = r ? s.col.find((x) => x.id === r.c) : null;
    const sh = document.querySelector('.ec-sheet:not([hidden])');
    return { r: r ? r.r : null, who: c ? c.name : null, t: sh ? sh.textContent : '' };
  });
  flow('F2', 'adopt the dog as a pet (pen row, Pet, a colonist)', taps === 3 && pet.r === 'pet' && pet.who && pet.t.includes('Pet of ' + pet.who) && seg >= 44,
    `${taps} taps; role ${pet.r}; owner ${pet.who}; segment ${seg} pt`);
  await screen('pet');

  // F3: Breed switch and cap
  await page.evaluate(OPEN_ZONE, await page.evaluate(() => window.__farm.pen));
  await page.waitForTimeout(400);
  await tapSel(page, '.ec-sheet:not([hidden]) [data-act=farm-breed]');
  await tapSel(page, '.ec-sheet:not([hidden]) [data-act=farm-cap-plus]');
  const br = await page.evaluate(() => {
    const s = window.__ec.state, p = s.colony.farm && s.colony.farm.p ? s.colony.farm.p[String(window.__farm.pen)] : null;
    const b = document.querySelector('.ec-sheet:not([hidden]) [data-act=farm-breed]');
    return { p, checked: b && b.getAttribute('aria-checked'), h: b ? b.getBoundingClientRect().height : 0 };
  });
  flow('F3', 'Breed switch (No breeding) in 1 tap; the cap stepper', br.p && br.p.breed === 0 && br.p.cap > 0 && br.checked === 'false' && br.h >= 43.5, JSON.stringify(br));
  await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) [data-act=farm-breed]'); if (e) e.scrollIntoView({ block: 'center' }); });
  await screen('pen');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runFarmFlows({ which = 'webkit', only = null, viewports, port = 11121 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=farm [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-farm-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=farm [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/v08/farm-*.png)`);
  return nbad ? 1 : 0;
}

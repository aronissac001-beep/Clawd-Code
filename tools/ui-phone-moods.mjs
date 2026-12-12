// ui-phone --flows=moods (v0.8 NOB, docs/FEATURES-v08.md F7; owner NOB, with js/ui/moodui.js and js/ui/officesui.js).
//   node tools/ui-phone.mjs --flows=moods [--browser=chromium|webkit] [--vp=name,...] [--port=11131]
// The real app with ?debug=1&nobles2=1 (the NOBLES2 rules on before the flag flips at W3-SHIP), fresh storage per viewport,
// touch emulation, at the eight W1 viewports. A hold is founded and paused; a mason's workshop is built, a colonist made
// a mason and seized (an Inspired mood, through window.__ec's state and seizures.js), part of the demand put in stock,
// and the colonist made Thane with an item demand open. Flows:
//   M1 the colonist's peek card shows the mood line "Inspired: <name> claims the mason's bench - n of m materials" (then " · <level>" in a deep hold, v0.8.2) and an "Inspired n/m" action
//   M2 one tap on the banner opens the checklist card: a row per material, Wanted on the one not in stock, "Find in
//      stock" on the one that is (one tap centres the map on it and closes the card)
//   M3 Hold > Offices: the Demands list with the demand, its reason and a deadline bar
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/v08/nob-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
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

/** In the page: found a hold, pause, build a mason's workshop, seize a colonist (Inspired), open a Thane's demand. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('moods-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const Setup = await import('/js/game/core/setup.js'), Ap = await import('/js/game/core/apply.js'), Con = await import('/js/game/work/construct.js');
  const SZ = await import('/js/game/people/seizures.js'), O = await import('/js/game/colony/offices.js'), It = await import('/js/game/work/items.js');
  const Sc = await import('/js/game/core/schema.js'), Ct = await import('/js/game/core/content.js'), Rs = await import('/js/game/colony/research.js');
  const ce = s.colony.centre, z = ce.z | 0;
  const d = Ct.structDef('mason');
  const at = Setup.findSite(s, ce.x + 5, ce.y + 3, d.size[0], d.size[1], 1);
  const b = Ap.addBuilding(s, 'mason', at[0], at[1], z, null);
  Con.completeBuilding(s, b);
  const c = s.col[0];
  c.sk[Sc.SKILL_IDS.indexOf('masonry')][0] = 9;
  const em = SZ.startEmber(s, c, 'masonry');
  // the first material in stock, the rest wanted
  const [k, m, n] = em.demand[0];
  It.spawn(s, k, m || (k === 'block' ? 'granite' : k === 'ingot' ? 'iron' : null), 0, n, ce.x - 3, ce.y + 3, { z });
  It.recomputeStock(s);
  // a Thane with an item demand
  Rs.grantTech(s, 'carpentry');
  const d2 = Ct.structDef('carpenter');
  const at2 = Setup.findSite(s, ce.x - 8, ce.y - 5, d2.size[0], d2.size[1], 1);
  Con.completeBuilding(s, Ap.addBuilding(s, 'carpenter', at2[0], at2[1], z, null));
  O.ensureOffices(s);
  const th = s.col[1] || c;
  s.colony.offices.thane = th.id;
  let md = O.raiseDemandNow(s, 'thane');
  if (md && md.kind !== 'item') { s.colony.mandates.length = 0; md = null; }
  if (!md) { md = { id: 900, by: th.id, office: 'thane', kind: 'item', k: 'chair', m: null, n: 1, gem: 0, base: 0, open: s.tick, due: s.tick + 14 * 14400, why: 'why_guest', sold: false }; s.colony.mandates.push(md); }
  window.__mood = { col: c.id, bench: b.id };
  return { on: SZ.nobles2On(), claim: em.claim === b.id, demand: !!md, rows: em.demand.length };
};

async function runVp(browser, srv, which, vp) {
  const bctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await bctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
  const problems = [], flows = [], screens = [];
  const flow = (id, name, ok, detail) => flows.push({ id, name, ok: !!ok, detail });
  const screen = async (name, root = null) => {
    await page.waitForTimeout(200);
    const p = await page.evaluate(PROBE);
    const list = [...(p.overflowX ? ['horizontal overflow'] : []), ...p.small.map((x) => 'target < 44 pt: ' + x), ...p.tiny.map((x) => 'text < 14 px: ' + x)];
    for (const x of list) problems.push(`[${name}] ${x}`);
    screens.push({ name, ok: !list.length, n: list.length });
    await page.screenshot({ path: join(OUT, `nob-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&nobles2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(400);
  if (!made.on || !made.claim || !made.demand) problems.push(`setup: ${JSON.stringify(made)}`);

  // M1: the peek card's banner
  for (let k = 0; k < 3; k++) { await page.waitForTimeout(400); await page.evaluate(() => { const ctx = window.__ecUI.shell.ctx; if (ctx.closeSheet) ctx.closeSheet(); }); }   // the legacy demand letter opens itself
  await page.evaluate(() => { const ctx = window.__ecUI.shell.ctx; const c = window.__ec.state.col.find((x) => x.id === window.__mood.col); ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); });
  await page.waitForTimeout(500);
  const ban = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[data-act=mood-card]')].find((x) => x.getBoundingClientRect().height > 0), l = [...document.querySelectorAll('.ec-mood-sub')].find((x) => x.getBoundingClientRect().height > 0);
    if (!b || !l) return null; const r = b.getBoundingClientRect(); return { t: l.textContent, a: b.textContent, h: r.height, fs: parseFloat(getComputedStyle(l).fontSize) };
  });
  flow('M1', 'peek line "Inspired: .. claims the .. - n of m materials" and its action', ban && /^Inspired: .+ claims the .+ - \d+ of \d+ materials( · .+)?$/.test(ban.t) && /^Inspired \d+\/\d+$/.test(ban.a) && ban.h >= 43.5 && ban.fs >= 14, ban ? `${ban.t} | ${ban.a} (${Math.round(ban.h)} pt, ${ban.fs} px)` : 'no banner');
  await screen('peek');

  // M2: the checklist card
  const tapped = await tapSel(page, '[data-act=mood-card]');
  await page.waitForTimeout(400);
  const card = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null;
    return { t: sh.textContent, rows: sh.querySelectorAll('.ec-mood-row').length, bad: sh.querySelectorAll('.ec-mood-row.bad').length, find: sh.querySelectorAll('[data-act=mood-find]').length };
  });
  await screen('card');
  let found = false;
  if (card && card.find) {
    const before = await page.evaluate(() => !!document.querySelector('.ec-sheet:not([hidden])'));
    await tapSel(page, '.ec-sheet:not([hidden]) [data-act=mood-find]');
    await page.waitForTimeout(400);
    const sel = await page.evaluate(() => { const ctx = window.__ecUI.shell.ctx; const x = ctx.selected ? ctx.selected() : null; return { open: !!document.querySelector('.ec-sheet.ec-sheet-full:not([hidden])'), sel: x }; });
    found = before && (!sel.open || (sel.sel && sel.sel.kind === 'item'));
  }
  flow('M2', 'banner opens the checklist (rows, Wanted, Find in stock works)', tapped && card && card.rows === made.rows && card.bad >= 1 && /Wanted/.test(card.t) && card.find >= 1 && found,
    card ? `rows ${card.rows}/${made.rows}; wanted ${card.bad}; find ${card.find}; found ${found}` : 'no card');
  await screen('find');

  // M3: Hold > Offices, the Demands list
  await page.evaluate(async () => { const ctx = window.__ecUI.shell.ctx; if (ctx.closeSheet) ctx.closeSheet(); const U = await import('/js/ui/officesui.js'); U.openOffices(ctx); });
  await page.waitForTimeout(500);
  const dm = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null;
    const d = sh.querySelector('.ec-demand'); const bar = sh.querySelector('.ec-deadline');
    if (d) d.scrollIntoView({ block: 'center' });
    return { t: d ? d.textContent : '', bar: bar ? bar.getBoundingClientRect().width : 0, make: !!sh.querySelector('[data-act=demand-make]') };
  });
  flow('M3', 'Offices: Demands list with reason and deadline bar', dm && /demands/.test(dm.t) && /Because /.test(dm.t) && /days left/.test(dm.t) && dm.bar > 40, dm ? `${dm.t.slice(0, 90)}; bar ${Math.round(dm.bar)}; make ${dm.make}` : 'no sheet');
  await screen('demands');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runMoodFlows({ which = 'webkit', only = null, viewports, port = 11131 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=moods [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-moods-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=moods [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/v08/nob-*.png)`);
  return nbad ? 1 : 0;
}

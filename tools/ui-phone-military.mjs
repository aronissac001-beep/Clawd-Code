// ui-phone --flows=military (v0.8 MIL, docs/FEATURES-v08.md F6; owner MIL, with js/ui/military.js and js/ui/defenceplanui.js).
//   node tools/ui-phone.mjs --flows=military [--browser=chromium|webkit] [--vp=name,...] [--port=11130]
// The real app with ?debug=1&mil2=1 (the military rules on before MIL2 flips at W3-SHIP), fresh storage per viewport,
// touch emulation, at the eight W1 viewports. A hold is founded and paused; squad 1 gets two soldiers, a watchtower and a
// kennel stand done, a tame dog and a handler with Animals 6. The Military sheet is opened (People > Military). Flows:
//   M1 a plan made and the alert raised in <= 4 taps: Plans, New plan, Raise alert (56 pt); the plan is raised and
//      squad 1 is called up
//   M2 Change squad 1's station to the watchtower: Change (44 pt), the tower; the row reads it
//   M3 Animals: the dog's Train, then Squad 1: the record says training for squad 1
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/v08/mil-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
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

/** In the page: found a hold, pause, squad 1 of two, a tower, a kennel, a tame dog and a handler. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('mil-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const C = await import('/js/game/core/commands.js'), Ap = await import('/js/game/core/apply.js');
  const A = await import('/js/game/animals/spawn.js'), P = await import('/js/game/defence/plans.js'), Sk = await import('/js/game/people/skills.js');
  const Sim = await import('/js/game/core/sim.js'), Df = await import('/js/game/world/defs.js');
  const ce = s.colony.centre, z = ce.z | 0;
  const G = await import('/js/game/core/grid.js');
  const free = (x0, y0, w, hh) => { for (let y = y0 - 1; y <= y0 + hh; y++) for (let x = x0 - 1; x <= x0 + w; x++) { if (!G.inB(x, y, z)) return false; const i = G.idx(x, y, z); if (!s.rt.walkCost[i] || s.rt.occ[i] >= 0 || s.L.zone[i]) return false; } return true; };
  const site = (x, y, w, hh) => { for (let r = 0; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(x + dx, y + dy, w, hh)) return [x + dx, y + dy]; return null; };
  const put = (id, dx, dy) => { const d = Df.structDef(id), p = site(ce.x + dx, ce.y + dy, d.size[0], d.size[1]); return p ? Ap.addBuilding(s, id, p[0], p[1], 0, null, { st: 'done', z }) : null; };
  const tw = put('tower', -8, -6), kn = put('kennel', 6, 6);
  const ids = s.col.filter((c) => !c.hp.dead).slice(0, 2).map((c) => c.id);
  const sq = C.applyCommand(s, { t: 'squad', id: 1, add: ids, name: 'Ironhands' });
  const hd = s.col.find((c) => !ids.includes(c.id)); if (hd) hd.sk[Sk.skillIndex('animals')][0] = 6;
  const dog = A.spawnAnimal(s, 'dog', ce.x + 3, ce.y + 3, { tame: true, age: 5 * 14400, z, name: 'Grip' });
  for (let k = 0; k < 3; k++) Sim.tick(s);
  window.__mil = { tower: tw && tw.id, dog: dog && dog.id };
  return { on: P.mil2On(), tower: !!tw, kennel: !!kn, squad: sq.ok, dog: !!dog };
};
const OPEN_MIL = async () => {
  const ctx = window.__ecUI.shell.ctx, M = await import('/js/ui/military.js'), St = await import('/js/ui/strings.js');
  if (ctx.closeSheet) ctx.closeSheet();
  ctx.openSheet(St.t('people.military'), (el) => M.militaryTab(el, ctx));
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
    await page.screenshot({ path: join(OUT, `mil-${vp.name}-${name}.png`) });
  };
  const S = '.ec-sheet:not([hidden]) ';
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&mil2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(300);
  if (!made.on || !made.tower || !made.kennel || !made.squad || !made.dog) problems.push(`setup: ${JSON.stringify(made)}`);

  // M1: plan made and alert raised
  await page.evaluate(OPEN_MIL);
  await page.waitForTimeout(400);
  await screen('squads');
  let taps = 0;
  if (await tapSel(page, S + '[data-act=mil2-tab-plans]')) taps++;
  await screen('plans-empty');
  if (await tapSel(page, S + '[data-act=mil2-plan-new]')) taps++;
  await page.waitForTimeout(200);
  await screen('plan');
  const rh = await page.evaluate((S) => { const b = document.querySelector(S + '[data-act=mil2-raise]'); return b ? Math.round(b.getBoundingClientRect().height) : 0; }, S);
  if (await tapSel(page, S + '[data-act=mil2-raise]')) taps++;
  await page.waitForTimeout(300);
  const m1 = await page.evaluate(() => { const s = window.__ec.state, m = s.colony.mil || {}; return { plan: m.plan, alert: m.alert, plans: (m.plans || []).length }; });
  flow('M1', 'a plan made and the alert raised in <= 4 taps', taps <= 4 && taps === 3 && m1.plan === 1 && m1.alert === 'shelter' && rh >= 56, `${taps} taps; ${JSON.stringify(m1)}; Raise ${rh} pt`);
  await screen('raised');

  // M2: squad 1 to the tower
  let t2 = 0;
  if (await tapSel(page, S + '[data-act=mil2-change-1]')) t2++;
  await page.waitForTimeout(200);
  const ch = await page.evaluate((S) => { const b = document.querySelector(S + '[data-act=mil2-change-1]'); return b ? Math.round(Math.min(b.getBoundingClientRect().height, b.getBoundingClientRect().width)) : 0; }, S);
  await screen('change');
  const tid = await page.evaluate(() => window.__mil.tower);
  if (await tapSel(page, S + `[data-act=mil2-opt-1-tower-${tid}]`)) t2++;
  await page.waitForTimeout(300);
  const m2 = await page.evaluate((S) => { const s = window.__ec.state, p = s.colony.mil.plans[0]; const row = document.querySelector(S + '.ec-mil2-row[data-q="1"]'); return { row: p[2].find((r) => r[0] === 1), text: row ? row.textContent : '' }; }, S);
  flow('M2', 'Change squad 1 to the watchtower (Change, the tower)', t2 === 2 && m2.row && m2.row[1] === 'tower' && m2.row[2] === tid && /Watchtower/.test(m2.text) && ch >= 44, `${t2} taps; ${JSON.stringify(m2.row)}; Change ${ch} pt`);
  await page.evaluate((S) => { const e = document.querySelector(S + '[data-act=mil2-auto]'); if (e) e.scrollIntoView({ block: 'center' }); }, S);
  await screen('plan-rows');

  // M3: the dog trains and joins squad 1
  await tapSel(page, S + '[data-act=mil2-tab-animals]');
  await page.waitForTimeout(200);
  const dog = await page.evaluate(() => window.__mil.dog);
  let t3 = 0;
  if (await tapSel(page, S + `[data-act=mil2-train-${dog}]`)) t3++;
  await page.waitForTimeout(200);
  if (await tapSel(page, S + `[data-act=mil2-asq-${dog}-1]`)) t3++;
  await page.waitForTimeout(300);
  const m3 = await page.evaluate((d) => { const s = window.__ec.state; return (s.colony.mil.wa || {})[String(d)] || null; }, dog);
  flow('M3', 'Animals: Train the dog, then Squad 1', t3 === 2 && m3 && m3.q === 1 && m3.w === 0, `${t3} taps; ${JSON.stringify(m3)}`);
  await screen('animals');

  // the squad card's kit (Ranged)
  await tapSel(page, S + '[data-act=mil2-tab-squads]');
  await tapSel(page, S + '[data-act=sq1-mode-ranged]');
  await page.evaluate((S) => { const e = document.querySelector(S + '[data-act=sq1-sleep]'); if (e) e.scrollIntoView({ block: 'center' }); }, S);
  await screen('kit');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runMilitaryFlows({ which = 'webkit', only = null, viewports, port = 11130 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=military [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-military-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=military [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/v08/mil-*.png)`);
  return nbad ? 1 : 0;
}

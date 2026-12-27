// ui-phone --flows=research (EMBERCROWN-CITY.md 8.1, step C4.6 Test and Oracle; owner I, with js/ui/techtree.js).
//   node tools/ui-phone.mjs --flows=research [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1, fresh storage per viewport,
// touch emulation, at the eight W1 viewports. A hold is founded at the Camp tier and paused. Flows:
//   R1 Hold > Research in 2 taps from the map: 1 to 3 "You could learn next" cards, each with a bar and a sentence, and a
//      tab per branch (v0.10 TREE, js/ui/techtree.js)
//   R2 any technology reachable in 2 taps from the tab: its branch (1), then the technology (2) opens its own screen
//   R3 a technology that needs another says which in words, and opening it teaches nothing
//   R4 the look of the ages: a hold that already knows much opens in its own age at once and says nothing of it; Smithing
//      learned in a running hold turns the screen to Forge, is told once, and the game runs on
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/research-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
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

/** In the page: found a hold (Camp tier), pause; the eras and their techs as the data has them. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('research-1', { aid: false }));
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const C = await import('/js/game/core/content.js'), T = await import('/js/ui/techtree.js');
  const M = await import('/js/ui/modernui.js'), of = (x) => (M.MODERN_TECHS.includes(x.id) ? 'modern' : x.branch);   // the modern age has a column of its own
  return { branches: T.branchesNow().map((id) => ({ id, techs: C.all('tech').filter((x) => of(x) === id).map((x) => x.id) })) };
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
    await page.screenshot({ path: join(OUT, `research-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(500);

  const sheet = '.ec-sheet:not([hidden]) ';
  // R1: Hold > Research in 2 taps: what is closest, and the branches
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab=Research]')) taps++;
  const top = await page.evaluate((q) => ({
    cards: [...document.querySelectorAll(q + '.ec-tt-card')].map((c) => ({ bar: !!c.querySelector('[role=meter]'), text: (c.querySelector('.ec-tt-do') || {}).textContent || '' })),
    tabs: [...document.querySelectorAll(q + '[data-branch]')].map((b) => b.dataset.branch) }), sheet);
  flow('R1', 'Hold > Research in 2 taps: the closest technologies and a tab per branch', taps === 2 && top.cards.length >= 1 && top.cards.length <= 3 && top.cards.every((c) => c.bar && /\w.*\.$/.test(c.text)) && top.tabs.join() === made.branches.map((b) => b.id).join(), `${taps} taps; "${top.cards.map((c) => c.text).join('" "')}"; ${top.tabs.join(', ')}`);
  await screen('tab');

  // R2: every technology is on show after its branch's tap, and a tap opens it
  const miss = [];
  let seen = 0;
  for (const b of made.branches) {
    await tapSel(page, `[data-act=tree-branch-${b.id}]`);
    await page.waitForTimeout(350);
    const on = await page.evaluate((q) => [...document.querySelectorAll(q + '.ec-tt-node')].filter((x) => x.getBoundingClientRect().height > 0).map((x) => x.dataset.act.slice(10)), sheet);
    for (const id of b.techs) if (on.includes(id)) seen++; else miss.push(id);
    await screen('branch-' + b.id);
  }
  const total = made.branches.reduce((a, b) => a + b.techs.length, 0);
  await tapSel(page, '[data-act=tree-branch-stone]');
  await page.waitForTimeout(350);
  await tapSel(page, '[data-act=tree-tech-supports]');
  const opened = await page.evaluate((q) => { const e = document.querySelector(q + '.ec-tt-hero'); return !!e && !!document.querySelector(q + '.ec-tt-way') && !!document.querySelector(q + '.ec-tt-pic'); }, sheet);
  flow('R2', 'any technology in 2 taps (branch, technology): what it opens and the ways to learn it', !miss.length && seen === total && opened, `${seen}/${total} on show${miss.length ? '; missing ' + miss.join(',') : ''}; supports ${opened ? 'opened' : 'not opened'}`);
  await screen('technology');
  await tapSel(page, sheet + '[data-act=sheet-back]');

  // R3: "Needs X first" in words; opening it teaches nothing
  await tapSel(page, '[data-act=tree-branch-fire]');
  await page.waitForTimeout(350);
  const words = await page.evaluate((q) => (document.querySelector(q + '[data-act=tree-tech-steel]') || { textContent: '' }).textContent, sheet);
  const count = () => page.evaluate(async () => { const R = await import('/js/game/colony/research.js'), C = await import('/js/game/core/content.js'); return C.all('tech').filter((x) => R.hasTech(window.__ec.state, x.id)).length; });
  const before = await count();
  await tapSel(page, '[data-act=tree-tech-steel]');
  await screen('needs');
  const after = await count();
  flow('R3', 'a technology that needs another says so in words; opening it teaches nothing', /Needs .* first/.test(words) && before === after, `"${words}"; known ${before} -> ${after}`);

  // R4: an old hold opens in its age without a word (one age a viewport, all five over the eight); a new age is told once
  const want = 1 + (vp.at % 5);
  const age = await page.evaluate(async (want) => {
    const App = await import('/js/ui/app.js'), R = await import('/js/game/colony/research.js'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const told = [], root = document.documentElement;
    const seen = new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.isConnected && /A new age/.test(n.textContent || '')) told.push(n.textContent.trim()); });
    seen.observe(document.body, { childList: true, subtree: true });
    const open = async (name, techs) => { if (App.ui.shell) { App.ui.shell.destroy(); App.ui.shell = null; } const s = App.foundNew(name, { aid: false }); for (const id of techs) R.grantTech(s, id); await App.enter(s); await wait(900); return window.__ecUI.shell; };
    const KNOWN = { 1: ['pottery'], 2: ['smithing'], 3: ['smithing', 'steel', 'glassblowing', 'coinage', 'lime'], 4: ['steam'], 5: ['steam', 'electricity'] };
    await open('research-old', KNOWN[want]);
    const old = { era: +root.dataset.era, told: told.length };
    told.length = 0;
    const sh = await open('research-new', []), first = +root.dataset.era;
    if (sh.loop.host) return { old, skip: 'the sim runs in a worker' };
    sh.setSpeed(1);
    R.grantTech(sh.ctx.s, 'smithing');
    await wait(1500);
    const out = { old, first, era: +root.dataset.era, told: [...told], speed: sh.ui.speed };
    await wait(1200);
    out.after = told.length;
    sh.setSpeed(0);
    seen.disconnect();
    return out;
  }, want);
  flow('R4', 'an old hold opens in its age without a word; a new age is told once and nothing pauses', age.old.era === want && !age.old.told && age.first === 1 && age.era === 2 && age.told.length === 1 && age.after === 1 && age.speed > 0, JSON.stringify({ want, ...age }));

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runResearchFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=research [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const srv = await serve(0);
  const rep = [];
  let nbad = 0;
  for (const [at, v] of viewports.entries()) {
    const vp = { ...v, at };
    if (only && !only.split(',').includes(vp.name)) continue;
    let r;
    try { r = await runVp(browser, srv, which, vp); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
    r.ok = !r.problems.length && r.flows.length === NFLOWS && r.flows.every((f) => f.ok);
    if (!r.ok) nbad++;
    rep.push(r);
  }
  await browser.close(); await srv.close();
  writeFileSync(join(OUT, `ui-research-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=research [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/research-*.png)`);
  return nbad ? 1 : 0;
}

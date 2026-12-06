// ui-phone --flows=research (EMBERCROWN-CITY.md 8.1, step C4.6 Test and Oracle; owner I, with js/ui/researchui.js).
//   node tools/ui-phone.mjs --flows=research [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&eras2=1 (the Crown era on show before ERAS2 flips at C4.7), fresh storage per viewport,
// touch emulation, at the eight W1 viewports. A hold is founded at the Camp tier and paused. Flows:
//   R1 Hold > Research in 2 taps from the map: the era strip has one segment per era (Kindling, Hearth, Hold, Crown)
//   R2 any tech reachable in 2 taps from the tab: for every era, tap its segment (1) and its every tech card is on
//      show (the tap on the card is 2); a card of an open era starts research in that tap
//   R3 a locked era shows its opening rule: the Crown segment says Locked, its pane names the Hold tier; tapping a
//      locked card starts nothing
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/research-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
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

/** In the page: found a hold (Camp tier), pause; the eras and their techs as the data has them. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('research-1', { aid: false }));
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const C = await import('/js/game/core/content.js'), R = await import('/js/game/colony/research.js');
  const s = window.__ec.state;
  return { eras: C.all('era').map((e) => ({ id: e.id, open: R.eraOpen(s, e.id), techs: C.all('tech').filter((x) => x.era === e.id).map((x) => x.id) })) };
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
  await page.goto(srv.url + '?debug=1&eras2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(500);

  // R1: Hold > Research in 2 taps, an era strip with a segment per era
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab=Research]')) taps++;
  const segs = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-row=era-strip] [data-act^=era-]')].map((b) => b.dataset.act.slice(4)));
  flow('R1', 'Hold > Research in 2 taps: an era strip with a segment per era', taps === 2 && segs.join() === made.eras.map((e) => e.id).join(), `${taps} taps; strip ${segs.join(', ')}`);
  await screen('tab');

  // R2: every tech in 2 taps from the tab (its era, then its card); one open card starts research
  const seen = [], miss = [];
  for (const e of made.eras) {
    await tapSel(page, `[data-act=era-${e.id}]`);
    const cards = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) .ec-grid .ec-tech')].filter((b) => b.getBoundingClientRect().height > 0).map((b) => b.dataset.act.slice(5)));
    for (const id of e.techs) (cards.includes(id) ? seen : miss).push(id);
    await screen('era-' + e.id);
  }
  await tapSel(page, '[data-act=era-kindling]');
  const target = await page.evaluate(async () => {
    const R = await import('/js/game/colony/research.js'), C = await import('/js/game/core/content.js'); const s = window.__ec.state;
    const tc = C.all('tech').find((x) => x.era === 'kindling' && !R.hasTech(s, x.id) && R.costOf(s, x) > 0); return tc ? tc.id : null;
  });
  const tapped = target ? await tapSel(page, `[data-act=tech-${target}]`) : null;
  const cur = await page.evaluate(() => window.__ec.state.colony.research.cur);
  const total = made.eras.reduce((a, e) => a + e.techs.length, 0);
  flow('R2', 'any tech reachable in 2 taps (era, card); an open card starts research', !miss.length && seen.length === total && tapped && cur === target, `${seen.length}/${total} techs on show after their era's tap${miss.length ? '; missing ' + miss.join(',') : ''}; tapped ${target} -> research ${cur}`);
  await screen('started');

  // R3: a locked era shows its opening rule
  const locked = made.eras.filter((e) => !e.open).map((e) => e.id);
  const lk = locked.includes('crown') ? 'crown' : locked[0];
  await tapSel(page, `[data-act=era-${lk}]`);
  const seg = await page.evaluate((id) => { const b = document.querySelector(`[data-act=era-${id}]`); return b ? b.textContent : null; }, lk);
  const rule = await page.evaluate(() => { const r = document.querySelector('.ec-sheet:not([hidden]) [data-row=era-rule]'); return r ? r.textContent : null; });
  await screen('locked');
  const before = await page.evaluate(() => window.__ec.state.colony.research.cur);
  const lt = made.eras.find((e) => e.id === lk).techs[0];
  await tapSel(page, `[data-act=tech-${lt}]`);
  const after = await page.evaluate(() => window.__ec.state.colony.research.cur);
  flow('R3', 'a locked era shows its opening rule; its cards start nothing', lk && /Locked/.test(seg || '') && /opens when the hold reaches the Hold tier/.test(rule || '') && before === after, `${locked.length} locked (${locked.join(', ')}); ${lk} segment "${seg}"; rule "${rule}"; research ${before} -> ${after}`);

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
  for (const vp of viewports) {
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

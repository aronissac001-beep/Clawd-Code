// ui-phone --flows=guide (v0.8 ENC, docs/FEATURES-v08.md F1; owner: the Guide, js/ui/encyclopedia.js).
//   node tools/ui-phone.mjs --flows=guide [--browser=chromium|webkit] [--vp=name,...] [--port=11110]
//   node tools/ui-phone-guide.mjs [--browser=...] [--vp=...] [--port=...]   (the same, run directly)
// The real app with ?debug=1, fresh storage per viewport, touch emulation, at the eight W1 viewports. Flows:
//   G0 the title's Help opens the Guide without a hold: search, an article, back, close
//   G1 Menu > Guide opens the Guide sheet: the search field (16 px, 44 pt), the kind chips and the Start here list
//   G2 a panel's "?" (Build) opens the Guide at its article (rule.build), not a toast
//   G3 a sheet's "?" (a building) and an item's "Read in the Guide" (the item sheet that "What is this?" opens) open
//      the Guide at that row's article
//   G4 search "sword", open the first entry (an item named ... Sword), then back to the list with the query kept
//      (landscape with room: the article shows beside the list instead, no back needed)
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/guide-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
const NFLOWS = 5;

const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  const roots = [document.querySelector('.ec-gd-page'), document.querySelector('.ec-sheet:not([hidden])'), document.querySelector('.ec-panel:not([hidden])')].filter(Boolean);
  if (!roots.length) roots.push(document.body);
  for (const root of roots) {
    for (const el of root.querySelectorAll('button, a[href], input, select, [role=button], [role=tab], [role=radio], [data-act]')) {
      if (!vis(el) || hiddenUp(el)) continue;
      // a control scrolled out of its own scroller (a chip past the strip's edge) is not on screen
      const r = el.getBoundingClientRect();
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (/(auto|scroll|hidden)/.test(cs.overflowX + cs.overflowY)) { const q = p.getBoundingClientRect(); if (r.right <= q.left + 1 || r.left >= q.right - 1 || r.bottom <= q.top + 1 || r.top >= q.bottom - 1) { clipped = true; break; } }
      }
      if (clipped) continue;
      if (r.width < 43.5 || r.height < 43.5) small.push(`${el.dataset.act || el.tagName} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let nd = w.nextNode(); nd; nd = w.nextNode()) {
      if (!nd.textContent.trim() || !nd.parentElement || !vis(nd.parentElement) || hiddenUp(nd.parentElement)) continue;
      const fs = parseFloat(getComputedStyle(nd.parentElement).fontSize);
      if (fs < 13.99) tiny.push(`"${nd.textContent.trim().slice(0, 20)}" ${fs}px`);
    }
    const inp = root.querySelector('.ec-gd-search');
    if (inp && vis(inp)) { const fs = parseFloat(getComputedStyle(inp).fontSize), r = inp.getBoundingClientRect(); if (fs < 16) tiny.push(`search field ${fs}px (iOS zooms under 16 px)`); if (r.height < 43.5) small.push(`search field ${Math.round(r.height)} tall`); }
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
/** The article on show: a pushed sheet's, else the split view's right pane. */
const ARTICLE = () => { const a = [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-article], .ec-gd-page [data-article]')].filter((x) => x.getBoundingClientRect().height > 0); const x = a[a.length - 1]; return x ? { id: x.dataset.article, title: (x.querySelector('.ec-hero-n') || {}).textContent || '' } : null; };
const SPLIT = () => !!document.querySelector('.ec-sheet:not([hidden]) .ec-gd-split, .ec-gd-page .ec-gd-split');

async function typeQuery(page, q) {
  await page.evaluate(() => { const i = document.querySelector('.ec-sheet:not([hidden]) .ec-gd-search, .ec-gd-page .ec-gd-search'); if (i) { i.value = ''; i.focus(); } });
  await page.keyboard.type(q, { delay: 20 });
  await page.waitForTimeout(250);
  await page.evaluate(() => { const i = document.activeElement; if (i && i.blur) i.blur(); });
}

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
    await page.screenshot({ path: join(OUT, `guide-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1' + q);
  await page.waitForTimeout(800);

  // G0: the title's Help is the Guide (no hold): search, an article, back, close
  await tapSel(page, '[data-act=title-help]');
  await page.waitForTimeout(300);
  const pageOn = await page.evaluate(() => !!document.querySelector('.ec-gd-page .ec-gd-search'));
  await screen('title-home');
  await typeQuery(page, 'ale');
  const hit0 = await tapSel(page, '.ec-gd-page [data-act=guide-row]');
  const art0 = await page.evaluate(ARTICLE);
  await screen('title-article');
  const split0 = await page.evaluate(SPLIT);
  if (!split0) await tapSel(page, '[data-act=guide-back]');
  const backHome0 = await page.evaluate(() => !!document.querySelector('.ec-gd-page .ec-gd-search'));
  await tapSel(page, '[data-act=guide-close]');
  const closed0 = await page.evaluate(() => !document.querySelector('.ec-gd-page') && !!document.querySelector('[data-act=title-help], [data-act=title-back]'));
  flow('G0', "the title's Help opens the Guide without a hold; an article; back; close", pageOn && hit0 && art0 && backHome0 && closed0, `page ${pageOn}; tapped "${hit0 && hit0.text}"; article ${art0 && art0.id}; ${split0 ? 'split' : 'back'} ${backHome0}; closed ${closed0}`);

  // a hold, paused
  await page.evaluate(async () => {
    const App = await import('/js/ui/app.js');
    await App.enter(App.foundNew('guide-1', { aid: false }));
    const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  });
  await page.waitForTimeout(700);

  // G1: Menu > Guide and help
  await tapSel(page, '[data-act=menu]');
  await page.waitForTimeout(250);
  const row = await tapSel(page, '[data-act=menu-help]');
  await page.waitForTimeout(250);
  const g1 = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])');
    const inp = sh && sh.querySelector('.ec-gd-search');
    return { inp: !!inp, fs: inp ? parseFloat(getComputedStyle(inp).fontSize) : 0, h: inp ? inp.getBoundingClientRect().height : 0, chips: sh ? sh.querySelectorAll('[data-act=guide-chip]').length : 0, rows: sh ? sh.querySelectorAll('[data-act=guide-row]').length : 0, title: sh ? sh.getAttribute('aria-label') : null };
  });
  await screen('menu-guide');
  flow('G1', 'Menu > Guide: the search field (16 px, 44 pt), kind chips and Start here', row && g1.inp && g1.fs >= 16 && g1.h >= 43.5 && g1.chips >= 10 && g1.rows >= 10, `sheet "${g1.title}"; field ${g1.fs}px x ${Math.round(g1.h)}; ${g1.chips} chips; ${g1.rows} rows`);
  await tapSel(page, '[data-act=close-sheet]');

  // G2: Build's "?"
  await tapSel(page, '[data-act=tab][data-tab=build]');
  await page.waitForTimeout(250);
  const q2 = await tapSel(page, '.ec-panel:not([hidden]) .ec-help[data-guide]');
  await page.waitForTimeout(300);
  const art2 = await page.evaluate(ARTICLE);
  const toast2 = await page.evaluate(() => { const t = document.querySelector('.ec-toast'); return t && t.getBoundingClientRect().height > 0 ? t.textContent.slice(0, 40) : null; });
  await screen('panel-help');
  flow('G2', 'the Build panel\'s "?" opens the Guide at its article (no toast)', q2 && art2 && art2.id === 'rule.build' && !toast2, `article ${art2 && art2.id}${toast2 ? '; toast ' + toast2 : ''}`);
  await tapSel(page, '[data-act=close-sheet]');

  // G3: a building sheet's "?" and an item's "Read in the Guide"
  const subj = await page.evaluate(() => {
    const s = window.__ec.state, sh = window.__ecUI.shell;
    const b = s.bld.find((x) => x && x.def);
    const it = s.items.find((x) => x && x.k);
    return { b: b ? { id: b.id, def: b.def } : null, it: it ? { id: it.id, k: it.k } : null };
  });
  let art3a = null, art3b = null;
  if (subj.b) {
    await page.evaluate((id) => window.__ecUI.shell.openSubjectSheet({ kind: 'building', id }), subj.b.id);
    await page.waitForTimeout(300);
    await tapSel(page, '.ec-sheet:not([hidden]) [data-act=sheet-guide]');
    await page.waitForTimeout(300);
    art3a = await page.evaluate(ARTICLE);
    await screen('building-help');
    await tapSel(page, '[data-act=close-sheet]');
  }
  if (subj.it) {
    await page.evaluate((id) => window.__ecUI.shell.openSubjectSheet({ kind: 'item', id }), subj.it.id);
    await page.waitForTimeout(300);
    await screen('item-sheet');
    await tapSel(page, '.ec-sheet:not([hidden]) [data-act=item-guide]');
    await page.waitForTimeout(300);
    art3b = await page.evaluate(ARTICLE);
    await screen('item-guide');
    await tapSel(page, '[data-act=close-sheet]');
  }
  flow('G3', "a building's \"?\" and an item's \"Read in the Guide\" open their articles", art3a && art3a.id === 'structure.' + subj.b.def && art3b && art3b.id === 'item.' + subj.it.k,
    `building ${subj.b && subj.b.def} -> ${art3a && art3a.id}; item ${subj.it && subj.it.k} -> ${art3b && art3b.id}`);

  // G4: search "sword", open an article, back
  await tapSel(page, '[data-act=menu]');
  await tapSel(page, '[data-act=menu-help]');
  await typeQuery(page, 'sword');
  const n4 = await page.evaluate(() => document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=guide-row]').length);
  await screen('search');
  const hit = await tapSel(page, '.ec-sheet:not([hidden]) [data-act=guide-row]');
  await page.waitForTimeout(300);
  const art4 = await page.evaluate(ARTICLE);
  const split = await page.evaluate(SPLIT);
  await screen('article');
  let kept = null;
  if (!split) { await tapSel(page, '[data-act=sheet-back]'); await page.waitForTimeout(250); }
  kept = await page.evaluate(() => { const i = document.querySelector('.ec-sheet:not([hidden]) .ec-gd-search'); return i ? i.value : null; });
  const rowsBack = await page.evaluate(() => document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=guide-row]').length);
  await screen('back');
  flow('G4', 'search "sword", open the first entry, back to the list with the query kept', n4 >= 2 && art4 && /^item\./.test(art4.id) && /sword/i.test(art4.title) && kept === 'sword' && rowsBack >= 2,
    `${n4} rows; opened "${hit && hit.text}" -> ${art4 && art4.id} "${art4 && art4.title}"; ${split ? 'split view' : 'back'}; query "${kept}", ${rowsBack} rows`);

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runGuideFlows({ which = 'webkit', only = null, viewports, port = 11110 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=guide [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-guide-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=guide [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/guide-*.png)`);
  return nbad ? 1 : 0;
}

// run directly: node tools/ui-phone-guide.mjs
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  const vps = [
    { name: 'p375x635-safari', width: 375, height: 635 }, { name: 'p390x664-safari', width: 390, height: 664 },
    { name: 'p430x740-safari', width: 430, height: 740 }, { name: 'p390x763-app', width: 390, height: 763 },
    { name: 'l844x335-safari', width: 844, height: 335 }, { name: 'l932x380-safari', width: 932, height: 380 },
    { name: 'l844x335-left', width: 844, height: 335, safe: '0,0,21,47' }, { name: 'l844x335-right', width: 844, height: 335, safe: '0,47,21,0' }];
  process.exit(await runGuideFlows({ which: browserArg('webkit'), only: arg('vp', null), viewports: vps, port: +arg('port', 11110) || 11110 }));
}

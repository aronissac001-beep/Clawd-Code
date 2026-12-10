// ui-phone --flows=council (EMBERCROWN-CITY.md 9.4-9.6, step C3.7 Test and Oracle; owner I, with js/ui/councilui.js).
//   node tools/ui-phone.mjs --flows=council [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1, fresh storage per viewport, touch emulation, at the eight W1 viewports (portrait and
// landscape with the safe areas). A hold is founded and paused; the page gives it a polity record (four circles with
// power, standing and Moot seats; the law book with the Moot government) and lets the petitions' daily step raise and
// hear petitions (letters). Flows:
//   K1 Hold > Council in 2 taps from the map (Hold, Council): the unrest bar with its word, a row per circle
//   K2 a circle's row opens its card (power, standing and mood word, Send the Watch)
//   K3 a petition answered in 1 tap from its letter (the letter leaves the waiting list, the petition is granted);
//      the letter carries "Petitions heard this season" and the Council link
//   K4 a vote called in <= 3 taps from Hold > Council (Laws, an option, Call the vote): the change is queued for dawn
//      or voted down, and the result line says which
//   K5 Let the Steward answer toggles in 1 tap (the petitionSteward command); Moot and Petitions subs render
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/council-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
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
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: e.textContent.trim().slice(0, 60), law: e.dataset.law || null, opt: e.dataset.opt || null, cid: e.dataset.cid || null };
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

/** In the page: found a hold, pause, give it circles, the law book (Moot government) and petitions with letters. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('council-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const C = await import('/js/game/city/circles.js'), L = await import('/js/game/city/laws.js'), P = await import('/js/game/city/petitions.js');
  const rec = C.ensurePolity(s);
  const sur = (s.col[0].name || 'Ash').split(' ').pop();
  const anc = s.col[0].anc || 'human';
  const mk = (id, row, fam, sub, pw, st) => ({ id, row, fam, sub, since: -200, low: -1, st, pw, n: 4 });
  rec.circles = [mk('commons', 'commons', 'commons', null, 31, 12), mk('forgebond', 'forgebond', 'guild', null, 22, -18),
    mk('house:' + sur, 'house', 'house', sur, 14, -40), mk('kin:' + anc, 'kin', 'kin', anc, 33, 0)].filter((c) => C.rowOf(c));
  const tot = rec.circles.reduce((a, c) => a + c.pw, 0);
  rec.circles.forEach((c) => { c.pw = Math.round((c.pw * 100) / tot); });
  rec.circles.sort((a, b) => (a.id < b.id ? -1 : 1));
  rec.ties = s.col.filter((c) => !c.hp.dead).map((c, k) => [c.id, rec.circles[k % rec.circles.length].id, 2]).sort((a, b) => a[0] - b[0]);
  rec.seats = {}; const seatN = [9, 4, 3, 8]; rec.circles.forEach((c, k) => { rec.seats[c.id] = seatN[k % 4]; });
  const b = L.ensureBook(s);
  b.cur.rule = 'moot'; b.fx = L.sumEffects(b.cur);
  const day = Math.floor(s.tick / 1440);
  P.ensurePet(s);
  P.petitionsDay(s);
  const pend = P.pendingPetitions(s);
  return { circles: rec.circles.map((c) => c.id), pets: pend.map((p) => [p.id, p.c, p.st, p.lt]), day };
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
    await page.screenshot({ path: join(OUT, `council-${vp.name}-${name}.png`) });
  };
  const closeSheet = () => page.evaluate(() => { const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.ctx) { sh.ctx.closeSheet(); if (sh.ctx.closePeek) sh.ctx.closePeek(); } });
  const pane = () => page.evaluate(() => { const p = document.querySelector('.ec-sheet:not([hidden]) [data-pane=council]'); return p ? p.textContent.slice(0, 400) : null; });
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(500);

  // K1: the Council in 2 taps
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab=Council]')) taps++;
  if (await page.evaluate(() => !!document.querySelector('[data-act=cou-sub-circles]:not(.on)'))) await tapSel(page, '[data-act=cou-sub-circles]');
  const p1 = await pane();
  const rows1 = await page.evaluate(() => document.querySelectorAll('[data-act=cou-circle]').length);
  const bar = await page.evaluate(() => { const b = document.querySelector('[data-row=cou-unrest]'); return b ? b.getAttribute('aria-label') : null; });
  flow('K1', 'Hold > Council in 2 taps: the unrest bar and a row per circle', taps === 2 && rows1 === made.circles.length && bar, `${taps} taps; ${rows1}/${made.circles.length} circle rows; bar "${bar}"; pane "${(p1 || '').slice(0, 100)}"`);
  await screen('circles');

  // K2: a circle's card
  const cr = await tapSel(page, '[data-act=cou-circle]', 0);
  const card = await page.evaluate(() => { const f = document.querySelector('.ec-sheet:not([hidden]) [data-row=cou-circle-facts]'); return f ? f.textContent : null; });
  const qb = await page.evaluate(() => !!document.querySelector('.ec-sheet:not([hidden]) [data-act=cou-quell]'));
  flow('K2', 'a circle opens its card (power, standing and mood, Send the Watch)', cr && card && /power \d+/.test(card) && /Standing/.test(card) && qb, `"${cr && cr.text}" -> "${card}"; quell ${qb}`);
  await screen('circle');

  // K3: a petition answered in 1 tap from its letter
  await closeSheet(); await page.waitForTimeout(200);
  const lid = await page.evaluate(async () => {
    const P = await import('/js/game/city/petitions.js'), Lg = await import('/js/game/threat/letters.js'), Lt = await import('/js/ui/letters.js');
    const s = window.__ec.state, p = P.pendingPetitions(s).find((x) => x.lt !== null && Lg.letterById(s, x.lt));
    if (!p) return null;
    Lt.openChoice(window.__ecUI.shell.ctx, Lg.letterById(s, p.lt));
    window.__pid = p.id;
    return p.lt;
  });
  await page.waitForTimeout(300);
  const note = await page.evaluate(() => { const s = document.querySelector('.ec-sheet:not([hidden])'); return s ? { link: !!s.querySelector('[data-act=cou-letter-open]'), heard: /heard this season/.test(s.textContent) } : null; });
  await screen('letter');
  const ch = lid !== null ? await tapSel(page, '[data-act=letter-choice-0]') : null;
  const after = await page.evaluate(async (id) => { const Lg = await import('/js/game/threat/letters.js'), P = await import('/js/game/city/petitions.js'); const s = window.__ec.state; const p = P.petitionById(s, window.__pid); return { waiting: !!Lg.letterById(s, id), st: p ? p.st : null }; }, lid);
  flow('K3', 'a petition answered in 1 tap from its letter', lid !== null && ch && !after.waiting && after.st === 'grant' && note && note.link && note.heard, `letter ${lid}; tapped "${ch && ch.text}"; waiting after ${after.waiting}; petition ${after.st}; note ${JSON.stringify(note)}`);

  // K4: a vote called in <= 3 taps from Hold > Council
  await closeSheet(); await page.waitForTimeout(200);
  await page.evaluate(async () => { const U = await import('/js/ui/councilui.js'); await U.openCouncil(window.__ecUI.shell.ctx, 'circles'); });
  await page.waitForTimeout(300);
  let tv = 0;
  if (await tapSel(page, '[data-act=cou-sub-laws]')) tv++;
  await screen('laws');
  // a law open to change: a title-founded hold keeps the law-codes rule (Order and Labour wait for Law codes), as main.js newColony
  const want = await page.evaluate(async () => { const L = await import('/js/game/city/laws.js'); const s = window.__ec.state; const b = [...document.querySelectorAll('[data-act=cou-opt]')].find((x) => x.dataset.law !== 'rule' && !L.lawLocked(s, x.dataset.law)); if (!b) return null; b.dataset.couTarget = '1'; return { law: b.dataset.law, opt: b.dataset.opt }; });
  const op = want ? await tapSel(page, '[data-cou-target="1"]') : null;
  if (op) tv++;
  const tally = await page.evaluate(() => { const f = document.querySelector('.ec-sheet:not([hidden]) [data-row=cou-tally]'); return f ? f.textContent.slice(0, 200) : null; });
  await screen('propose');
  const call = await tapSel(page, '[data-act=cou-call]');
  if (call) tv++;
  const res = await page.evaluate(async (w) => {
    const L = await import('/js/game/city/laws.js'); const s = window.__ec.state, b = L.bookOf(s);
    const r = document.querySelector('.ec-sheet:not([hidden]) [data-row=cou-result]');
    return { pend: !!L.pendingOf(s, w.law), failed: Number.isInteger(b.failed[w.law]), text: r ? r.textContent : null };
  }, want || { law: 'x' });
  await screen('voted');
  flow('K4', 'a vote called in <= 3 taps from Hold > Council', want && tv <= 3 && call && (res.pend || res.failed) && res.text, `${tv} taps (${want && want.law}: ${want && want.opt}); tally "${tally}"; queued ${res.pend}, failed ${res.failed}; "${res.text}"`);

  // K5: Steward in 1 tap; Moot and Petitions
  await closeSheet(); await page.waitForTimeout(200);
  await page.evaluate(async () => { const U = await import('/js/ui/councilui.js'); await U.openCouncil(window.__ecUI.shell.ctx, 'circles'); });
  await page.waitForTimeout(300);
  const sw0 = await page.evaluate(async () => (await import('/js/game/city/petitions.js')).stewardAnswers(window.__ec.state));
  const sw = await tapSel(page, '[data-act=cou-steward]');
  const sw1 = await page.evaluate(async () => (await import('/js/game/city/petitions.js')).stewardAnswers(window.__ec.state));
  await tapSel(page, '[data-act=cou-sub-moot]');
  const seats = await page.evaluate(() => document.querySelectorAll('[data-row=cou-seat]').length);
  await screen('moot');
  await tapSel(page, '[data-act=cou-sub-petitions]');
  const pets = await page.evaluate(() => document.querySelectorAll('[data-row=cou-pet], [data-row=cou-pledge]').length);
  await screen('petitions');
  flow('K5', 'Let the Steward answer in 1 tap; Moot seats and Petitions render', sw && sw0 === false && sw1 === true && seats === made.circles.length && pets >= 1, `steward ${sw0} -> ${sw1}; ${seats} seat rows; ${pets} petition rows`);

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runCouncilFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=council [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-council-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=council [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/council-*.png)`);
  return nbad ? 1 : 0;
}

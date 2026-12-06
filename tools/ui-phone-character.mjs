// ui-phone --flows=character (EMBERCROWN-CITY.md 9.7, step C5.5 Test and Oracle; owner I, with js/ui/characterui.js).
//   node tools/ui-phone.mjs --flows=character [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&citytype=1 (the Character tab on show before CITYTYPE flips at C5.6), fresh storage per
// viewport, touch emulation, at the eight W1 viewports. A hold is founded, paused and given a city record with scores
// (Fairstead becoming, Deephall close). Flows:
//   H1 the type bars and the next scale in 2 taps from the map (Hold, Character): the scale row names the next scale
//      and the adults it needs, and all nine type bars are on show
//   H2 every bar has its number: each bar's "score / threshold" equals the city record's
//   H3 a bar's tap shows what the type grows from and its two signature structures (built or not)
//   H4 the "becoming" letter: a new 'becoming' entry in the record's history arrives as a letter whose words name the type
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/character-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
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

/** In the page: found a hold, pause, give it a city record (Fairstead becoming, Deephall close behind). */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('character-1', { aid: false }));
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const CT = await import('/js/game/city/citytype.js'), U = await import('/js/ui/characterui.js');
  const s = window.__ec.state, rec = CT.ensureCity(s);
  const sc = { deephall: 37, fairstead: 52, shrinehold: 8, bulwark: 21, anvilseat: 14, breadhold: 30, lanternhold: 5, chartertown: 0, havenhold: 11 };
  rec.scores = CT.TYPE_IDS.map((id) => sc[id] | 0); rec.cand = 'fairstead'; rec.candN = 1;
  U.cityLetters(s);   // the history there now sends nothing
  return { ids: CT.TYPE_IDS.slice(), bars: CT.typeBars(s).map((b) => ({ id: b.id, n: b.score, th: b.threshold })) };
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
    await page.screenshot({ path: join(OUT, `character-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&citytype=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(500);

  // H1: Hold, Character: the scale and the next scale, nine bars
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab=Character]')) taps++;
  await page.waitForTimeout(250);
  const v = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null;
    const sc = sh.querySelector('[data-row=char-scale]');
    return { scale: sc ? sc.textContent : null, bars: [...sh.querySelectorAll('[data-row=char-bar]')].map((b) => ({ id: b.dataset.act.slice(10), num: (b.querySelector('[data-row=char-num]') || {}).textContent || '', vis: b.getBoundingClientRect().height > 0 })), type: (sh.querySelector('[data-row=char-type]') || {}).textContent || '' };
  });
  const nextOk = v && /Scale: \w+/.test(v.scale || '') && /at \d+ adults: \d+ more|highest scale/.test(v.scale || '');
  flow('H1', 'type bars and the next scale in 2 taps (Hold, Character)', taps === 2 && nextOk && v.bars.length === made.ids.length && /Becoming a Fairstead/.test(v.type), `${taps} taps; scale "${v && v.scale}"; ${v ? v.bars.length : 0}/${made.ids.length} bars; head "${v && v.type}"`);
  await screen('tab');

  // H2: every bar has its number, equal to the record's
  const bad = [];
  for (const b of made.bars) { const x = v && v.bars.find((y) => y.id === b.id); if (!x || x.num.trim() !== `${b.n} / ${b.th}`) bad.push(`${b.id}:${x ? x.num : 'missing'}`); }
  flow('H2', 'every bar has its number (score / threshold, as the record)', v && !bad.length && v.bars.length === made.bars.length, bad.length ? 'wrong ' + bad.join(', ') : made.bars.map((b) => `${b.id} ${b.n}/${b.th}`).join(', '));

  // H3: a bar's tap shows what the type grows from and its signatures
  await tapSel(page, '[data-act=char-type-deephall]');
  const d = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); const g = sh.querySelector('[data-row=char-grows]'); return { grows: g ? g.textContent : null, sigs: sh.querySelectorAll('[data-row=char-sig]').length, on: (sh.querySelector('[data-act=char-type-deephall]') || {}).getAttribute && sh.querySelector('[data-act=char-type-deephall]').getAttribute('aria-pressed') }; });
  flow('H3', 'a bar\'s tap shows what it grows from and its 2 signature structures', d.grows && /^Deephall grows from: .+\./.test(d.grows) && d.sigs === 2 && d.on === 'true', `grows "${d.grows}"; ${d.sigs} signatures; pressed ${d.on}`);
  await screen('deephall');

  // H4: the becoming letter
  await page.evaluate(async () => {
    const CT = await import('/js/game/city/citytype.js'), U = await import('/js/ui/characterui.js');
    const s = window.__ec.state; CT.cityRec(s).hist.push([12, 'becoming', 'fairstead']); window.__sent = U.cityLetters(s);
  });
  await page.waitForTimeout(400);
  await page.evaluate(async () => { const Lt = await import('/js/ui/letters.js'); const ctx = window.__ecUI.shell.ctx; if (ctx.closeSheet) ctx.closeSheet(); Lt.openLetters(ctx, ctx.letters); });
  await page.waitForTimeout(300);
  const row = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=letter-read]')].map((b) => b.textContent).find((x) => /becoming a Fairstead/.test(x)) || null);
  await screen('letters');
  const n = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=letter-read]')].findIndex((b) => /becoming a Fairstead/.test(b.textContent)));
  if (n >= 0) await tapSel(page, '[data-act=letter-read]', n);
  const text = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); return sh ? sh.textContent : ''; });
  const sent = await page.evaluate(() => window.__sent);
  flow('H4', 'the "becoming" letter: a new becoming entry arrives as a letter naming the type', sent === 1 && row && /leaned toward a Fairstead, a trade city/.test(text), `sent ${sent}; row "${row && row.slice(0, 60)}"; text ${/leaned toward a Fairstead/.test(text)}`);
  await screen('letter');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runCharacterFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=character [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-character-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=character [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/character-*.png)`);
  return nbad ? 1 : 0;
}

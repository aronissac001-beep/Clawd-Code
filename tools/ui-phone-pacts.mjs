// ui-phone --flows=pacts (EMBERCROWN-CITY.md 9.8 and 7.6, step C6.7 Test and Oracle; owner I, with js/ui/pactsui.js and
// js/ui/expeditionui.js).
//   node tools/ui-phone.mjs --flows=pacts [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&pacts=1 (PACTS is dark until C6.8), fresh storage per viewport, touch emulation, at the
// eight W1 viewports. A world is built (seed 1) and a hold founded in it, paused; diplomacy and the pact record are made,
// the nearest reachable civ that is not the liege is at war with the hold (score +34, goal Humble them) and hostile, a
// second civ keeps a trade pact, and squad 1 holds 4 soldiers. Flows:
//   P1 World > Pacts in 2 taps from the map: the liege row first, the war row with WAR, its score and its goal, the trade row
//   P2 offer terms in 2 taps from the war row: the war reaches +50, their terms letter waits; Offer terms, Accept peace:
//      the war ends in a truce (and the hold's own offers, when A's `pact` command exists, in 2 taps too)
//   P3 send a squad in 3 taps from the war row: Send a squad, Raid, Squad 1: an expedition is out with squad 1's soldiers
//   P4 the expedition letter: a return letter shows the mission, the place and the band, and links to World > Pacts
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/pacts-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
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

/** In the page: a world, a hold in it, a war and a trade pact, squad 1 of 4. */
const SETUP = async () => {
  const G = await import('/js/game/realm/gen.js'), Rec = await import('/js/game/realm/record.js'), RS = await import('/js/game/save/realmstore.js');
  const Q = await import('/js/game/realm/query.js'), App = await import('/js/ui/app.js');
  const realm = G.buildRealm({ seed: 1 }, { history: true });
  await RS.writeRealm(await Rec.encodeRecord(realm));
  let at = -1;
  const n = realm.n, c = (n >> 1) * n + (n >> 1);
  const order = [...Array(n * n).keys()].sort((a, b) => Math.abs(a - c) - Math.abs(b - c));
  for (const i of order) if (Q.isEmbarkable(realm, i) && !realm.fields.site[i]) { at = i; break; }
  await App.enter(App.foundNew('pacts-1', { realm, rx: at % n, ry: Math.floor(at / n), aid: false }));
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const s = window.__ec.state;
  const D = await import('/js/game/colony/diplomacy.js'), P = await import('/js/game/colony/pacts.js'), PD = await import('/js/data/realm/pacts.js');
  const Fa = await import('/js/game/colony/factions.js'), XU = await import('/js/ui/expeditionui.js'), Dr = await import('/js/game/people/draft.js');
  const Tr = await import('/js/game/colony/trade.js'); Tr.tradeRec(s);
  P.setPactsGate(true); D.ensureDip(s); const rows = P.ensurePacts(s);
  for (let k = 0; k < 20 && !Fa.realmRec(s); k++) await new Promise((r) => setTimeout(r, 100));
  const loaded = !!Fa.realmRec(s); if (!loaded) s.rt.realm = realm;
  const R = Fa.realmRec(s), L = Fa.liegeCiv(s);
  const civs = R.tables.civs.filter((x) => x && x.fell === null && x.id !== L).map((x) => ({ id: x.id, near: XU.reachSites(s, x.id) })).filter((x) => x.near.length)
    .sort((a, b) => a.near[0].days - b.near[0].days || a.id - b.id);
  if (!civs.length) return { err: 'no civ in reach' };
  const war = civs[0].id, trade = civs.length > 1 ? civs[1].id : null;
  Fa.addGoodwill(s, Fa.factionOfCiv(s, war), -100);
  rows.push([war, PD.PACT_INDEX.war, s.tick, { score: 34, goal: 'humble', by: 'them', cause: null, off: 0 }]);
  if (trade !== null) rows.push([trade, PD.PACT_INDEX.trade, s.tick, {}]);
  rows.sort((a, b) => a[0] - b[0]);
  const ids = Dr.draftableIds(s).slice(0, 4);
  for (const id of ids) Dr.setSquad(s, s.col.find((x) => x.id === id), 1);
  return { loaded, war, trade, liege: L, ids, site: civs[0].near[0].site.id, siteName: R.tables.sites[civs[0].near[0].site.id].name };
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
    await page.screenshot({ path: join(OUT, `pacts-${vp.name}-${name}.png`) });
  };
  const sheetText = () => page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); return sh ? sh.textContent : ''; });
  const closeSheet = () => page.evaluate(() => { const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.ctx) sh.ctx.closeSheet(); });
  const openPacts = async () => { await closeSheet(); await page.waitForTimeout(200); let n = 0; if (await tapSel(page, '[data-act=tab][data-tab=world]')) n++; await page.waitForTimeout(400); if (await tapSel(page, '[data-act=sheet-tab][data-tab=Pacts]')) n++; await page.waitForTimeout(300); return n; };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&pacts=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(600);
  if (made.err) { await bctx.close(); return { vp: vp.name, flows, screens, problems: ['setup: ' + made.err] }; }

  // P1: World, Pacts: the rows
  const taps = await openPacts();
  const v = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-row=pact]')].map((r) => ({ civ: +r.dataset.civ, pact: r.dataset.pact, text: r.textContent })));
  const w = v.find((r) => r.civ === made.war);
  flow('P1', 'World > Pacts in 2 taps: liege first, the war row (word, score, goal), the trade row', taps === 2 && v.length >= 2 && (made.liege === null || v[0].pact === 'liege') && w && /WAR/.test(w.text) && /score \+34/.test(w.text) && /goal: Humble them/.test(w.text) && (made.trade === null || v.some((r) => r.civ === made.trade && /TRADE/.test(r.text))),
    `${taps} taps; rows ${v.map((r) => r.pact).join(',')}; war "${w ? w.text.slice(0, 70) : 'missing'}"`);
  await screen('pacts');

  // P2: their terms letter (+50), then Offer terms, Accept peace: 2 taps
  const sent = await page.evaluate(async (civ) => {
    let via = 'war.js';
    try { const W = await import('/js/game/colony/war.js'); W.warEvent(window.__ec.state, civ, 'siegeBroken'); } catch (e) { via = 'none: ' + e.message; }
    const L = await import('/js/game/threat/letters.js');
    return { via, letters: L.pendingLetters(window.__ec.state).filter((l) => l.data && l.data.k === 'warTerms').length };
  }, made.war);
  // the terms letter may open itself (letters.check): back to Pacts
  for (let k = 0; k < 30; k++) { await page.waitForTimeout(200); if (/Accept peace/.test(await sheetText())) break; }
  await page.waitForTimeout(300);
  await page.evaluate(async () => { const W = await import('/js/ui/worldui.js'); const ctx = window.__ecUI.shell.ctx; ctx.closeSheet(); W.openWorld(ctx, 'pacts'); });
  await page.waitForTimeout(600);
  let t2 = 0;
  if (await tapSel(page, `[data-act=pact-terms][data-civ="${made.war}"]`)) t2++;
  await page.waitForTimeout(250);
  await screen('terms');
  const choice = await page.evaluate(() => { const b = document.querySelector('.ec-sheet:not([hidden]) [data-act=pact-answer-0]'); return b ? b.textContent : null; });
  if (await tapSel(page, '[data-act=pact-answer-0]')) t2++;
  await page.waitForTimeout(300);
  const after = await page.evaluate(async (civ) => { const P = await import('/js/game/colony/pacts.js'); const C = await import('/js/game/core/commands.js'); return { pact: P.pactOf(window.__ec.state, civ), cmd: C.COMMAND_NAMES.includes('pact') }; }, made.war);
  flow('P2', 'offer terms in 2 taps from the war row (their terms letter: Accept peace ends the war in a truce)', t2 === 2 && sent.letters === 1 && choice === 'Accept peace' && after.pact === 'truce',
    `${t2} taps; letter ${sent.letters} (${sent.via}); choice "${choice}"; pact now ${after.pact}; hold's own offers ${after.cmd ? 'on' : 'wait for A\'s pact command'}`);
  await screen('truce');

  // P3: back to war (fresh), then Send a squad, Raid, Squad 1: 3 taps
  await page.evaluate(async (civ) => { const P = await import('/js/game/colony/pacts.js'), PD = await import('/js/data/realm/pacts.js'); const r = P.pactRow(window.__ec.state, civ); r[1] = PD.PACT_INDEX.war; r[3] = { score: 34, goal: 'humble', by: 'them', cause: null, off: 0 }; }, made.war);
  await openPacts();
  let t3 = 0;
  if (await tapSel(page, `[data-act=pact-squad][data-civ="${made.war}"]`)) t3++;
  await page.waitForTimeout(300);
  await screen('squad');
  if (await tapSel(page, '[data-act=exp-kind-raid]')) t3++;
  await page.waitForTimeout(250);
  await screen('raid');
  if (await tapSel(page, '[data-act=exp-send-1]')) t3++;
  await page.waitForTimeout(300);
  const out = await page.evaluate(async () => { const X = await import('/js/game/colony/expeditions.js'); return X.expeditionsOut(window.__ec.state).map((e) => ({ kind: e.kind, site: e.site, ids: e.ids })); });
  flow('P3', 'send a squad in 3 taps from the war row (Send a squad, Raid, Squad 1)', t3 === 3 && out.length === 1 && out[0].kind === 0 && out[0].site === made.site && out[0].ids.join() === made.ids.join(),
    `${t3} taps; out ${JSON.stringify(out)}; want site ${made.site} ids ${made.ids.join(',')}`);
  await openPacts();
  const outRow = await page.evaluate(() => { const r = document.querySelector('.ec-sheet:not([hidden]) [data-row=pact-out]'); return r ? r.textContent : null; });
  await screen('out');

  // P4: an expedition's return letter
  await page.evaluate(async ([civ, ids]) => {
    const L = await import('/js/game/threat/letters.js'), T = await import('/js/game/core/time.js');
    const s = window.__ec.state;
    s.colony.exped.hist.push([99, 0, civ, 2, T.dayOf(s.tick)]);
    L.sendLetter(s, 'minor', { title: 'The squad returns', text: 'The squad sent to the site came back with what it went for. All came home.', data: { k: 'expedition', id: 99, band: 2, colIds: ids } });
  }, [made.war, made.ids]);
  await page.waitForTimeout(300);
  await page.evaluate(async () => { const Lt = await import('/js/ui/letters.js'); const ctx = window.__ecUI.shell.ctx; ctx.closeSheet(); Lt.openLetters(ctx, ctx.letters); });
  await page.waitForTimeout(300);
  const k = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=letter-read]')].findIndex((b) => /The squad returns/.test(b.textContent)));
  if (k >= 0) await tapSel(page, '[data-act=letter-read]', k);
  const note = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); const n = sh && sh.querySelector('[data-row=exp-note]'); return { note: n ? n.textContent : null, link: !!(sh && sh.querySelector('[data-act=letter-pacts]')) }; });
  await screen('letter');
  if (note.link) await tapSel(page, '[data-act=letter-pacts]');
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => !!document.querySelector('.ec-sheet:not([hidden]) [data-pane=pacts]'));
  flow('P4', 'the expedition letter: mission, place and band; its link opens World > Pacts', k >= 0 && note.note && /^Raid to .+: Won\.( \d+ came home\.)?$/.test(note.note) && back && !!outRow,
    `row ${k}; note "${note.note}"; link ${note.link}; pacts ${back}; out row "${outRow}"`);

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runPactsFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=pacts [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-pacts-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=pacts [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/pacts-*.png)`);
  return nbad ? 1 : 0;
}

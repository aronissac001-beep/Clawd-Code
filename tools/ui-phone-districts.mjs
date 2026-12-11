// ui-phone --flows=districts (EMBERCROWN-CITY.md 9.9 and 4.10, step C7.5 Test and Oracle; owner I, with js/ui/districtui.js).
//   node tools/ui-phone.mjs --flows=districts [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&districts=1 (DISTRICTS is dark until C7.9), fresh storage per viewport, touch emulation. A
// world is built (seed 1) and a hold founded in it on a region with open land beside it, paused; a stockpile by the
// Hearth holds 20 wood. Flows:
//   D1 a Hold (under 40 adults) sees the Districts list with itself "(here)" and the scale note, no Found button
//   D2 at Town (40 adults added) "+ Found a district..." opens the sheet: only regions sharing a side with the city, none
//      with a living site; 4 people and 10 wood chosen, Found the district: the founders leave the live district, both
//      districts are saved with the city record (two cards of one city), the list shows the new district with Go there
//   D3 Go there: the travel card shows the road, then the new district is live with the founders, ids kept
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/ui-phone/districts-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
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

/** In the page: a world, a hold in it beside open land, a stockpile of 20 wood. */
const SETUP = async () => {
  const G = await import('/js/game/realm/gen.js'), Rec = await import('/js/game/realm/record.js'), RS = await import('/js/game/save/realmstore.js');
  const Q = await import('/js/game/realm/query.js'), App = await import('/js/ui/app.js'), DI = await import('/js/game/realm/districts.js');
  const realm = G.buildRealm({ seed: 1 }, { history: true });
  await RS.writeRealm(await Rec.encodeRecord(realm));
  const n = realm.n, c = (n >> 1) * n + (n >> 1);
  const order = [...Array(n * n).keys()].sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b);
  let at = -1;
  for (const i of order) {
    if (!Q.isEmbarkable(realm, i) || realm.fields.site[i]) continue;
    if (DI.foundableRegions(realm, null, [{ rx: i % n, ry: Math.floor(i / n), id: 1 }]).length >= 2) { at = i; break; }
  }
  await App.enter(App.foundNew('districts-1', { realm, rx: at % n, ry: Math.floor(at / n), aid: false }));
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const s = window.__ec.state;
  const Fa = await import('/js/game/colony/factions.js');
  for (let k = 0; k < 20 && !Fa.realmRec(s); k++) await new Promise((r) => setTimeout(r, 100));
  if (!Fa.realmRec(s)) s.rt.realm = realm;
  const C = await import('/js/game/core/commands.js'), IT = await import('/js/game/work/items.js');
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), z = hb.z | 0;
  let ok = null;
  for (let r = 4; r < 30 && !(ok && ok.ok); r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    if (ok && ok.ok) break;
    ok = C.applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: hb.x + dx, y0: hb.y + dy, x1: hb.x + dx + 2, y1: hb.y + dy + 2, z }, preset: 'all' });
    if (ok.ok) IT.spawn(s, 'wood', null, 0, 20, hb.x + dx, hb.y + dy, { z });
  }
  return { at, id: s.id, rx: at % n, ry: Math.floor(at / n), stock: ok && ok.ok };
};
/** In the page: adults enough for Town. */
const GROW = async () => {
  const s = window.__ec.state, Co = await import('/js/game/people/colonists.js'), Sc = await import('/js/game/city/scale.js');
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]);
  for (let k = 0; k < 60 && Sc.cityAdults(s) < 40; k++) Co.spawnColonist(s, Co.generateColonist(s, {}), hb.x + 1 + (k % 8), hb.y + 3 + ((k / 8) | 0), hb.z | 0);
  return Sc.cityAdults(s);
};

async function runVp(browser, srv, which, vp) {
  const bctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await bctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
  const problems = [], flows = [], screens = [];
  const flow = (id, name, ok, detail) => flows.push({ id, name, ok: !!ok, detail });
  const screen = async (name, wait = 200) => {
    await page.waitForTimeout(wait);
    const p = await page.evaluate(PROBE);
    const list = [...(p.overflowX ? ['horizontal overflow'] : []), ...p.small.map((x) => 'target < 44 pt: ' + x), ...p.tiny.map((x) => 'text < 14 px: ' + x)];
    for (const x of list) problems.push(`[${name}] ${x}`);
    screens.push({ name, ok: !list.length, n: list.length });
    await page.screenshot({ path: join(OUT, `districts-${vp.name}-${name}.png`) });
  };
  const openList = () => page.evaluate(async () => { const D = await import('/js/ui/districtui.js'); const ctx = window.__ecUI.shell.ctx; ctx.closeSheet(); D.openDistricts(ctx); });
  const rows = () => page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-row=district]')].map((r) => ({ id: +r.dataset.district, text: r.textContent, go: !!r.querySelector('[data-act=district-go]') })));
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&districts=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(600);
  if (made.at < 0 || !made.stock) { await bctx.close(); return { vp: vp.name, flows, screens, problems: ['setup: ' + JSON.stringify(made)] }; }

  // D1: a Hold: the list, the scale note, no Found button
  await openList(); await page.waitForTimeout(400);
  const r1 = await rows();
  const d1 = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); const w = sh && sh.querySelector('[data-row=district-why]'); return { why: w ? w.textContent : null, found: !!(sh && sh.querySelector('[data-act=district-found]')) }; });
  flow('D1', 'a Hold sees itself (here) and the Town note, no Found button', r1.length === 1 && /\(here\)/.test(r1[0].text) && !r1[0].go && d1.why && /Town: 40 adults/.test(d1.why) && !d1.found, `${JSON.stringify(r1)}; ${JSON.stringify(d1)}`);
  await screen('hold');

  // D2: Town: Found a district
  const adults = await page.evaluate(GROW);
  await openList(); await page.waitForTimeout(400);
  let taps = 0;
  if (await tapSel(page, '[data-act=district-found]')) taps++;
  await page.waitForTimeout(400);
  const regs = await page.evaluate(() => [...document.querySelectorAll('.ec-sheet:not([hidden]) [data-act=found-region]')].map((b) => ({ rx: +b.dataset.rx, ry: +b.dataset.ry, on: b.getAttribute('aria-pressed') === 'true', text: b.textContent })));
  await screen('found');
  const ids = await page.evaluate(() => window.__ec.state.col.slice(0, 4).map((c) => c.id));
  for (const id of ids) { if (await tapSel(page, `[data-act=found-col][data-col="${id}"]`)) taps++; await page.waitForTimeout(150); }
  if (await tapSel(page, '[data-act=found-more][data-kind=wood]')) taps++;
  await page.waitForTimeout(200);
  await screen('party');
  const before = await page.evaluate(() => ({ n: window.__ec.state.col.length, wood: 0 }));
  if (await tapSel(page, '[data-act=found-go]')) taps++;
  for (let k = 0; k < 60; k++) { await page.waitForTimeout(250); if ((await rows()).length === 2) break; }
  const after = await page.evaluate(async (ids) => {
    const SW = await import('/js/game/city/switch.js'), Sl = await import('/js/game/save/slots.js'), IT = await import('/js/game/work/items.js');
    const s = window.__ec.state, rec = SW.liveCity();
    return { left: ids.filter((id) => s.col.some((c) => c.id === id)).length, n: s.col.length, wood: IT.rebuildStock(s).wood | 0,
      rec: rec ? rec.districts.map((d) => ({ id: d.id, rx: d.rx, ry: d.ry, pop: d.pop, slot: d.slot })) : null,
      cards: Sl.listCards().filter((c) => Number.isInteger(c.city)).map((c) => ({ id: c.id, city: c.city, district: c.district })), cities: Sl.listColonies().length };
  }, ids);
  const r2 = await rows();
  const adj = regs.every((r) => Math.abs(r.rx - made.rx) + Math.abs(r.ry - made.ry) === 1);
  const nd = after.rec && after.rec[1];
  flow('D2', 'Found a district: adjacent regions only; 4 people and 10 wood leave; both districts saved as one city; the list shows it',
    adults >= 40 && regs.length >= 1 && adj && after.left === 0 && after.n === before.n - 4 && after.wood === 10 && nd && nd.pop === 4 && Math.abs(nd.rx - made.rx) + Math.abs(nd.ry - made.ry) === 1
      && after.cards.length === 2 && new Set(after.cards.map((c) => c.city)).size === 1 && after.cities === 1 && r2.length === 2 && r2[1].go,
    `${taps} taps; adults ${adults}; regions ${regs.map((r) => r.text).join(' | ')}; ${JSON.stringify(after)}`);
  await screen('founded');

  // D3: Go there: the travel card, then the new district with the founders
  await tapSel(page, '[data-act=district-go]');
  let card = null;
  for (let k = 0; k < 40 && !card; k++) { await page.waitForTimeout(50); card = await page.evaluate(() => { const e = document.querySelector('.ec-travel'); return e ? e.textContent : null; }); }
  if (card) await screen('travel', 0);
  for (let k = 0; k < 60; k++) { await page.waitForTimeout(250); const ok = await page.evaluate((id) => window.__ec.state && window.__ec.state.id !== id, made.id); if (ok) break; }
  await page.waitForTimeout(800);
  const there = await page.evaluate(() => { const s = window.__ec.state; return { id: s.id, dist: s.districtId, ids: s.col.map((c) => c.id), tick: s.tick }; });
  flow('D3', 'Go there: the travel card, then the new district is live with the founders (ids kept)',
    card && /To .+: \d+ days? by road/.test(card) && there.dist === 2 && there.ids.length === 4 && ids.every((id) => there.ids.includes(id)), `card "${card}"; ${JSON.stringify(there)}`);
  await screen('there');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runDistrictsFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=districts [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-districts-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=districts [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/districts-*.png)`);
  return nbad ? 1 : 0;
}

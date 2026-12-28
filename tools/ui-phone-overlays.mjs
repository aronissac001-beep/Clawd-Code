// ui-phone --flows=overlays,forecast (EMBERCROWN-WORLD.md 12.7 W5.8 Test and Oracle; owner J, written by I with
// js/ui/overlays.js, js/ui/shell.js and C's js/engine/render/overlays.js).
//   node tools/ui-phone.mjs --flows=overlays,forecast [--browser=chromium|webkit] [--vp=name,...]   (or one group)
// The real app with ?debug=1&climate=1 (the CLIMATE2 debug switch: a v2 weather record), fresh storage per viewport, touch emulation, a new hold, the game paused for the checks.
// --flows=overlays:
//   O1 the overlay button opens the picker: Heat, Water, Air, Light, Rooms, Areas, Ores, Danger and Off
//   O2 each overlay in turn: one tap turns it on, the picker closes, its legend shows (>= 3 swatches in the map's
//      colours, a reading line with no unfilled words), every legend text >= 14 px (the oracle), targets >= 44 pt
//   O3 one overlay at a time: after every tap exactly one of the renderer's field and rooms overlays is on, and the
//      picker marks exactly one choice
//   O4 the fields draw: Heat and Light tint the explored floor (C's fieldStats), Air reads the air record on the view
//      level (the first explored level under the surface, else the surface) after smoke is put in one of its cells,
//      and the reading names the level and the value
//   O5 Off (the legend's close button, then the picker's Off) clears the map and hides the legend
//   O6 cost: one fill of each field on the surface level within 4 ms (p90 of 5)
// --flows=forecast:
//   F1 a v2 record with no front: the sky chip names the weather now
//   F2 a storm 10 h ahead from the west: the chip reads "Storm ..." in the warning tone, its label "from the west in
//      10 hours" (weather.js forecast())
//   F3 the chip opens the Sky sheet: now, the front (kind, side, hours) and what to do
//   F4 the storm letter (the 'forecast' event): an unread letter titled for the west; opening it turns the camera west
//   F5 the front in force: "Storm, N h left" ("Storm Nh" on a portrait rail short of room; the label keeps the words)
//   F6 a v1 record (CLIMATE2 off): no chip
//   F7 a firedamp blast ('firedamp') sends one letter that names its level
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on each screen.
// Screenshots: tools/out/ui-phone/overlays-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
const KINDS = ['heat', 'air', 'light', 'water', 'rooms', 'danger'];   // (v0.10.2: Beauty is a word on the Rooms strip)
const FILL_MS = 4;

const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  const roots = [...document.querySelectorAll('.ec-sheet:not([hidden]), .ec-sky-box, .ec-ov-pick:not([hidden]), .ec-ov-legend:not([hidden]), .ec-top, .ec-bottom')];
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
/** The legend now: shown, kind, swatches, the smallest text size, the reading line. */
const LEGEND = () => {
  const lg = document.querySelector('.ec-ov-legend');
  if (!lg || lg.hidden || getComputedStyle(lg).display === 'none') return { shown: false };
  let minFs = 99;
  for (const el of lg.querySelectorAll('span, p')) if (el.textContent.trim() && !el.querySelector('span')) minFs = Math.min(minFs, parseFloat(getComputedStyle(el).fontSize));
  const r = lg.getBoundingClientRect();
  return { shown: true, kind: lg.dataset.ov, sw: lg.querySelectorAll('.ec-ov-sw').length, swCol: [...lg.querySelectorAll('.ec-ov-sw i')].every((i) => /rgb|#/.test(i.style.background)), minFs, sum: (lg.querySelector('.ec-ov-lg-sum') || {}).textContent || '', inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
};
const STATE = () => {
  const sh = window.__ecUI && window.__ecUI.shell, r = sh.renderer, ov = sh.overlays;
  const f = r.overlays.get('field'), rooms = r.overlays.get('rooms');
  return { cur: ov.current(), open: ov.isOpen(), field: f ? f.kind : null, rooms: rooms === true, checked: [...document.querySelectorAll('[data-act=ov][aria-checked=true]')].map((b) => b.dataset.ov), stats: r.overlays.fieldStats() };
};

/** A real touch tap on the nth visible match. */
async function tapSel(page, sel, nth = 0) {
  const p = await page.evaluate(([sel, nth]) => {
    const e = [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().height > 0 && getComputedStyle(x).display !== 'none')[nth];
    if (!e) return null;
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: e.textContent.trim().slice(0, 80), label: e.getAttribute('aria-label') || '' };
  }, [sel, nth]);
  if (!p) return null;
  await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y); if (!el) return;
    const o = { pointerId: 41, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
  }, [p.x, p.y]);
  await page.waitForTimeout(220);
  return p;
}

async function runVp(browser, srv, which, vp, groups) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
  const problems = [], flows = [], screens = [];
  const flow = (id, name, ok, detail) => flows.push({ id, name, ok: !!ok, detail });
  const screen = async (name) => {
    await page.waitForTimeout(160);
    const p = await page.evaluate(PROBE);
    const list = [...(p.overflowX ? ['horizontal overflow'] : []), ...p.small.map((x) => 'target < 44 pt: ' + x), ...p.tiny.map((x) => 'text < 14 px: ' + x)];
    for (const x of list) problems.push(`[${name}] ${x}`);
    screens.push({ name, ok: !list.length, n: list.length });
    await page.screenshot({ path: join(OUT, `overlays-${vp.name}-${name}.png`) });
  };
  const st = () => page.evaluate(STATE), lg = () => page.evaluate(LEGEND);
  await page.goto(srv.url + '?debug=1&climate=1');
  await page.waitForTimeout(700);
  await page.evaluate(async () => { const App = await import('/js/ui/app.js'); const s = App.foundNew('overlays-1'); await App.enter(s); });
  await page.waitForTimeout(900);
  // run a few game seconds (the first air step and the weather step), then pause; hide the coach card
  await page.evaluate(() => { const sh = window.__ecUI.shell; sh.setSpeed(3); });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const sh = window.__ecUI.shell; sh.setSpeed(0); try { sh.guide.destroy(); } catch (_) { /* no coach */ } for (const e of document.querySelectorAll('.ec-guide')) e.remove(); });
  const info = await page.evaluate(() => { const s = window.__ec.state; return { air: !!(s.rt.air && s.rt.air.v), wv: s.colony.world.weather && s.colony.world.weather.v }; });

  if (groups.has('overlays')) {
    // O1
    await tapSel(page, '[data-act=overlay]');
    const pk = await page.evaluate(() => [...document.querySelectorAll('.ec-ov-pick:not([hidden]) [data-act=ov]')].map((b) => b.dataset.ov));
    await screen('picker');
    // a title-founded hold keeps a reach record (ERAS2, as main.js newColony), so Reach may join the row before Off
    // v0.9.7 (UX2 on): the everyday modes first (Temperature, Water, Air, Light, Rooms, Roofs since v0.12.1, Areas), then Ores and Danger; Pipes and Wires join once there are any
    const UX2_ORDER = ['heat', 'water', 'air', 'light', 'rooms', 'roof', 'zones', 'ores', 'danger', 'off'], MORE = ['reach', 'pipes', 'wires'];
    const ux2 = await page.evaluate(async () => (await import('/js/ui/explain.js')).ux2On());
    flow('O1', `the overlay button opens the picker: ${ux2 ? 'the seven everyday modes first, then Ores, Danger' : '7 overlays'} and Off`, pk.filter((k) => !MORE.includes(k)).join() === (ux2 ? UX2_ORDER : [...KINDS, 'off']).join(), `choices ${pk.join(',')}`);
    // O2 + O3
    const bad2 = [], bad3 = [];
    const rows = [];
    for (const k of KINDS) {
      if (!(await page.evaluate(() => window.__ecUI.shell.overlays.isOpen()))) await tapSel(page, '[data-act=overlay]');
      await tapSel(page, `[data-act=ov][data-ov=${k}]`);
      await page.waitForTimeout(260);
      const s1 = await st(), l1 = await lg();
      if (s1.cur !== k || s1.open || !l1.shown || l1.kind !== k || l1.sw < 3 || !l1.swCol || l1.minFs < 14 || !l1.sum || /undefined|NaN|\{|\}|null/.test(l1.sum) || !l1.inView) bad2.push(`${k}: cur ${s1.cur} open ${s1.open} legend ${JSON.stringify(l1)}`);
      const nOn = (s1.field ? 1 : 0) + (s1.rooms ? 1 : 0);
      if (nOn !== 1 || (k === 'rooms' ? !s1.rooms : s1.field !== k)) bad3.push(`${k}: field ${s1.field} rooms ${s1.rooms}`);
      rows.push(`${k}: "${l1.sum}" (${l1.sw} swatches, min ${l1.minFs} px)`);
      await screen('ov-' + k);
      await tapSel(page, '[data-act=overlay]');
      const ck = await page.evaluate(() => [...document.querySelectorAll('[data-act=ov][aria-checked=true]')].map((b) => b.dataset.ov));
      if (ck.length !== 1 || ck[0] !== k) bad3.push(`${k}: picker marks ${ck.join(',')}`);
      await tapSel(page, '[data-act=overlay]');
    }
    flow('O2', 'each overlay: one tap, legend with swatches and a reading, text >= 14 px', !bad2.length, bad2.length ? bad2.join(' | ').slice(0, 600) : rows.join('; ').slice(0, 900));
    flow('O3', 'one overlay at a time (field or rooms, one picker mark)', !bad3.length, bad3.length ? bad3.join(' | ') : `${KINDS.length} switches, exactly one on after each`);
    // O4: heat and light tint the floor; air on a level under the surface
    const o4 = await page.evaluate(async () => {
      const sh = window.__ecUI.shell, ov = sh.overlays, r = sh.renderer, s = sh.state;
      const G = await import('/js/game/core/grid.js');
      const wait = () => new Promise((res) => setTimeout(res, 300));
      const out = {};
      for (const k of ['heat', 'light']) { ov.set(k); sh.loop.poke(); await wait(); out[k] = r.overlays.fieldStats(); }
      // air: a 3 x 3 room dug and seen one level under the surface, an eighth of its air smoke
      const A = await import('/js/game/world/gas.js'), T = await import('/js/game/world/terrain.js'), { tick } = await import('/js/game/core/sim.js'), a = A.gasRec(s), z = G.zS - 1, c = s.colony.centre;
      let at = -1;
      for (let r = 4; r < 30 && at < 0; r++) for (let d = -r; d <= r && at < 0; d++) { const i = G.idx(c.x + d, c.y - r, z); let ok = true; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (!G.TER_MINEABLE[s.L.terrain[i + v * G.W + u]]) ok = false; if (ok) at = i; }
      if (at >= 0) { for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) T.mineTile(s, at + v * G.W + u); (await import('/js/game/world/fog.js')).revealAround(s, at, 4); tick(s); tick(s); A.addGas(s, at, 'smoke', A.gasNode(s, A.nodeOf(s, at)).volume * 1250); }
      sh.setLevel(z); ov.set('air'); sh.loop.poke(); await wait(); ov.frame(); await wait();
      // v0.10.3 (SAFE): a strip that has been read is one line; a tap opens it to its reading
      const fold = document.querySelector('.ec-ov-legend [data-act=ov-open]');
      if (fold) { for (const n of ['pointerdown', 'pointerup']) fold.dispatchEvent(new PointerEvent(n, { bubbles: true, pointerId: 1, isPrimary: true })); fold.click(); await wait(); }
      // v0.9.7 (UX2): the legend's how-it-works line comes first, the reading after it
      const lgd = [...document.querySelectorAll('.ec-ov-legend .ec-ov-lg-sum')].map((e) => e.textContent).join(' ');
      out.air = { ...r.overlays.fieldStats(), z, sum: lgd, hasAir: !!a };
      sh.setLevel(G.zS);
      return out;
    });
    await screen('air-level');
    flow('O4', 'the fields draw: heat and light tint the floor, air reads its record on the view level', o4.heat.lit > 0 && o4.light.lit > 0 && o4.heat.fills > 0 && o4.air.hasAir && o4.air.lit > 0 && /smok|chok/i.test(o4.air.sum),
      `heat ${o4.heat.lit} tiles, light ${o4.light.lit} tiles, air ${o4.air.lit} tiles on z ${o4.air.z}: "${o4.air.sum}" (air record ${info.air})`);
    // O5: Off
    await tapSel(page, '[data-act=ov-off]');
    const s5a = await st(), l5a = await lg();
    await tapSel(page, '[data-act=overlay]'); await tapSel(page, '[data-act=ov][data-ov=water]'); await tapSel(page, '[data-act=overlay]'); await tapSel(page, '[data-act=ov][data-ov=off]');
    const s5b = await st(), l5b = await lg();
    await screen('off');
    flow('O5', 'Off clears the map and the legend (close button, picker Off)', !s5a.cur && !s5a.field && !s5a.rooms && !l5a.shown && !s5b.cur && !s5b.field && !s5b.rooms && !l5b.shown && !s5b.open, `close: ${s5a.cur}/${s5a.field}/${s5a.rooms}/${l5a.shown}; picker Off: ${s5b.cur}/${s5b.field}/${s5b.rooms}/${l5b.shown}`);
    // O6: fill cost
    const o6 = await page.evaluate(async () => {
      const O = await import('/js/ui/overlays.js'), G = await import('/js/game/core/grid.js'), s = window.__ec.state, out = new Uint8Array(G.PLANE), res = {};
      for (const k of ['heat', 'air', 'light', 'water', 'beauty', 'danger']) { const t = []; for (let n = 0; n < 5; n++) { out.fill(0); const t0 = performance.now(); O.fillField(k, s, G.zS, out); t.push(performance.now() - t0); } t.sort((a, b) => a - b); res[k] = +t[3].toFixed(2); }
      return res;
    });
    flow('O6', `one fill of each field within ${FILL_MS} ms`, Object.values(o6).every((v) => v < FILL_MS), Object.entries(o6).map(([k, v]) => `${k} ${v} ms`).join(', '));
  }

  if (groups.has('forecast')) {
    const chip = () => page.evaluate(() => { const c = document.querySelector('[data-act=sky]'); if (!c) return null; const r = c.getBoundingClientRect(); return { hidden: c.hidden || r.width === 0, text: [...((c.querySelector('.ec-chip-t') || c).childNodes)].map((n) => n.textContent.trim()).filter(Boolean).join(' '), label: c.getAttribute('aria-label') || '', warn: c.classList.contains('warn'), stage: c.dataset.stage }; });
    const refresh = () => page.evaluate(() => { const sh = window.__ecUI.shell; sh.state.tick += 10; sh.overlays.frame(); });
    // F1
    await page.evaluate(() => { const w = window.__ec.state.colony.world.weather; w.front = null; w.kind = 'clear'; });
    await refresh();
    const c1 = await chip();
    await screen('sky-calm');
    flow('F1', 'v2 weather, no front: the chip names the weather now', info.wv === 2 && c1 && !c1.hidden && c1.text === 'Clear' && c1.stage === 'calm', `record v${info.wv}; chip "${c1 && c1.text}" (${c1 && c1.stage})`);
    // F2
    const f2 = await page.evaluate(async () => {
      const s = window.__ec.state, W = await import('/js/game/world/weather.js'), T = await import('/js/game/core/time.js');
      const H = T.TICKS_PER_HOUR;
      s.colony.world.weather.front = { k: 'storm', from: 6, arrive: s.tick + 10 * H, peak: s.tick + 13 * H, leave: s.tick + 16 * H, pow: 120 };
      return W.forecast(s);
    });
    await refresh();
    const c2 = await chip();
    await screen('sky-forecast');
    flow('F2', 'a storm 10 h ahead from the west: "Storm ..." chip, warning tone, label with side and hours', !!f2 && c2 && /^Storm /.test(c2.text) && c2.warn && /west/.test(c2.label) && /10 hours/.test(c2.label), `forecast ${f2 && f2.name} in ${f2 && f2.hours} h; chip "${c2 && c2.text}", label "${c2 && c2.label}"`);
    // F3
    await tapSel(page, '[data-act=sky]');
    await page.waitForTimeout(250);
    const sh3 = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null; return { title: (sh.querySelector('.ec-crumbs h2, h2') || {}).textContent || '', text: [...sh.querySelectorAll('.ec-sky-sheet p, p')].map((p) => p.textContent).join(' ') }; });
    await screen('sky-sheet');
    flow('F3', 'the chip opens the Sky sheet: now, the front and what to do', !!sh3 && /Sky/.test(sh3.title) && /Next: Storm from the west in 10 hours/.test(sh3.text) && /lightning rod/.test(sh3.text) && /^Now: /.test(sh3.text.trim()), sh3 ? `"${sh3.title}": ${sh3.text.slice(0, 260)}` : 'no sheet');
    await page.evaluate(() => window.__ecUI.shell.ctx.closeSheet());
    // F4
    const f4 = await page.evaluate(async () => {
      const sh = window.__ecUI.shell, s = sh.state, E = await import('/js/game/core/events.js'), G = await import('/js/game/core/grid.js');
      const f = s.colony.world.weather.front;
      E.emit(s, 'forecast', { k: f.k, arrive: f.arrive, leave: f.leave, from: f.from });
      E.dispatch(s);
      const rec = sh.letters.list()[0];
      const before = sh.camera.x;
      if (rec) sh.letters.open(rec);
      await new Promise((r) => setTimeout(r, 400));
      const sheet = document.querySelector('.ec-sheet:not([hidden])');
      return { title: rec && rec.title, text: rec && rec.text, kind: rec && rec.kind, side: rec && rec.data && rec.data.side, before, after: sh.camera.x, mid: (G.W * G.TILE) / 2, sheet: sheet ? sheet.dataset.detent : null, unreadN: sh.letters.unread().length };
    });
    await screen('storm-letter');
    flow('F4', 'the storm letter: titled for the west, opens at the medium detent facing the west edge', f4.title === 'A storm gathers in the west' && f4.side === 'w' && /floodgates/.test(f4.text) && f4.after < f4.before && (f4.sheet === 'medium' || f4.sheet === 'side'), `"${f4.title}" side ${f4.side}, camera x ${Math.round(f4.before)} -> ${Math.round(f4.after)}, sheet ${f4.sheet}`);
    await page.evaluate(() => window.__ecUI.shell.ctx.closeSheet());
    // F5
    await page.evaluate(async () => { const s = window.__ec.state, T = await import('/js/game/core/time.js'); const w = s.colony.world.weather; w.front = { k: 'storm', from: 6, arrive: s.tick - T.TICKS_PER_HOUR, peak: s.tick + T.TICKS_PER_HOUR, leave: s.tick + 5 * T.TICKS_PER_HOUR - 20, pow: 120 }; w.kind = 'storm'; w.since = s.tick - T.TICKS_PER_HOUR; w.until = w.front.leave; });
    await refresh();
    const c5 = await chip();
    await screen('sky-now');
    flow('F5', 'the front in force: "Storm, N h left" ("Storm Nh" when the rail is short of room)', c5 && /^Storm(, \d+ h left| \d+h)$/.test(c5.text) && /hours left/.test(c5.label) && c5.stage === 'now', `chip "${c5 && c5.text}"`);
    // F6
    const keep = await page.evaluate(() => { const c = window.__ec.state.colony.world; const w = c.weather; c.weather = { kind: 'clear', since: 0, until: 0, day: -1 }; return JSON.stringify(w); });
    await refresh();
    const c6 = await chip();
    await page.evaluate((w) => { window.__ec.state.colony.world.weather = JSON.parse(w); }, keep);
    await refresh();
    flow('F6', 'a v1 record: no chip', c6 && c6.hidden, `chip hidden ${c6 && c6.hidden}`);
    // F7
    const f7 = await page.evaluate(async () => {
      const sh = window.__ecUI.shell, s = sh.state, A = await import('/js/game/world/air.js'), G = await import('/js/game/core/grid.js'), E = await import('/js/game/core/events.js');
      if (!A.airOf(s)) return { air: false };
      const c0 = s.col[0], i = (c0.z | 0) * G.PLANE + Math.floor(c0.y / G.TILE) * G.W + Math.floor(c0.x / G.TILE), cell = A.cellOf(i);
      const n0 = sh.letters.list().length;
      E.emit(s, 'firedamp', { i, cell, gas: 150 }); E.dispatch(s);
      const n3 = sh.letters.list().length, t3 = sh.letters.list()[0].title;
      return { air: true, n0, n3, t3 };
    });
    await page.evaluate(() => window.__ecUI.shell.uiSecond());
    await screen('air-letters');
    flow('F7', 'a firedamp blast sends one letter naming its level (stale air and smoke: gas.test.mjs)', f7.air && f7.n3 === f7.n0 + 1 && /^A firedamp blast on /.test(f7.t3), JSON.stringify(f7));
  }
  await ctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runOverlayFlows({ which = 'webkit', only = null, viewports, groups = ['overlays', 'forecast'] }) {
  mkdirSync(OUT, { recursive: true });
  const want = new Set(groups);
  const browser = await launch(which);
  const name = [...want].join(',');
  if (!browser) { console.log(`ui-phone --flows=${name} [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const srv = await serve(0);
  const rep = [];
  let nbad = 0;
  const nflows = (want.has('overlays') ? 6 : 0) + (want.has('forecast') ? 7 : 0);
  for (const vp of viewports) {
    if (only && !only.split(',').includes(vp.name)) continue;
    let r;
    try { r = await runVp(browser, srv, which, vp, want); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
    r.ok = !r.problems.length && r.flows.length === nflows && r.flows.every((f) => f.ok);
    if (!r.ok) nbad++;
    rep.push(r);
  }
  await browser.close(); await srv.close();
  writeFileSync(join(OUT, `ui-overlays-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=${name} [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} (screenshots tools/out/ui-phone/overlays-*.png)`);
  return nbad ? 1 : 0;
}

// ui-phone --flows=linkage (City C9.6, EMBERCROWN-CITY.md 8.5 and 12.10; owner I, with js/ui/linkui.js and peek.js).
//   node tools/ui-phone.mjs --flows=linkage [--browser=chromium|webkit] [--vp=name,...] [--port=N]
// The real app with ?debug=1&gearwork=1, fresh storage per viewport, touch emulation, at the eight W1 viewports. A hold
// is founded and paused; a finished lever, three doors, a plate and a counter (linked to the plate, pressed twice) are
// placed near the hearth in the page. Flows:
//   L1 link a lever to 3 targets by tapping them in <= 5 taps: the lever on the map, Link, three doors on the map
//   L2 a linked target tapped again is unlinked; Undo puts the link back; Done shows the lever's peek with "3 of N"
//   L3 Pull from the lever's peek: the lever's mode changes and its doors follow
//   L4 a counter's number in its peek ("Counted 2 of 5"); Set changes the number (mechset)
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Until A adds the `link` and `lever` commands (commands.js, the C9.6 request) the page is served a commands.js with
// those two specs appended, and the report says "stubbed". Screenshots: tools/out/ui-phone/linkage-<vp>-<screen>.png.
// Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
const NFLOWS = 4;
const STUB = "  lever: { fields: { bId, mode: opt(oneOf([0, 1, 2])) } },\n  link: { fields: { bId, to: opt(bId) } },\n";

const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  const roots = [document.querySelector('.ec-sheet:not([hidden])'), document.querySelector('.ec-peek:not([hidden])'), document.querySelector('.ec-toolbar:not([hidden])')].filter(Boolean);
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

/** One touch tap at a screen point (pointer events of type touch, as a finger). */
async function touch(page, x, y) {
  await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y); if (!el) return;
    const o = { pointerId: 41, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
  }, [x, y]);
  await page.waitForTimeout(250);
}
async function tapSel(page, sel) {
  const p = await page.evaluate((sel) => {
    const e = [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().height > 0)[0];
    if (!e) return null;
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: e.textContent.trim().slice(0, 60) };
  }, sel);
  if (!p) return null;
  await touch(page, p.x, p.y);
  return p;
}
/** Tap a map tile: the screen point of its centre (it must be on screen and not under the chrome). */
async function tapTile(page, x, y) {
  const { x: sx, y: sy } = await page.evaluate(([x, y]) => window.__ecUI.shell.tileToScreen(x, y), [x, y]);
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.id || e.className : null; }, [sx, sy]);
  await touch(page, sx, sy);
  return hit;
}

/** In the page: found a hold, pause, place a finished lever, three doors in a row, a plate and a counter. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('linkage-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const Ap = await import('/js/game/core/apply.js'), Con = await import('/js/game/work/construct.js');
  const Grid = await import('/js/game/core/grid.js'), M = await import('/js/game/world/mechanisms.js');
  (await import('/js/game/colony/research.js')).grantTech(s, 'mechanisms');   // a lever moves two parts until the hold knows this, then four
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), z = hb.z | 0;
  const free = (x0, y0, w, hgt) => {
    for (let y = y0 - 1; y <= y0 + hgt; y++) for (let x = x0 - 1; x <= x0 + w; x++) {
      if (x < 0 || y < 0 || x >= Grid.W || y >= Grid.H) return false;
      const i = Grid.idx(x, y, z), t = s.L.terrain[i];
      if (!Grid.TER_BUILDABLE[t] || Grid.TER_WATER[t] || s.rt.occ[i] >= 0) return false;
    }
    return true;
  };
  let at = null;
  for (let r = 3; r < 40 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r && !at; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(hb.x + dx, hb.y + dy, 7, 3)) at = [hb.x + dx, hb.y + dy];
  const [x0, y0] = at;
  const put = (d, x, y, mat = 'granite') => { const b = Ap.addBuilding(s, d, x, y, 0, mat, { z }); if (!b) throw new Error('could not place ' + d); Con.completeBuilding(s, b); return b; };
  const lever = put('lever', x0, y0, null);
  const doors = [put('door', x0 + 2, y0), put('door', x0 + 4, y0), put('door', x0 + 6, y0)];
  for (const d of doors) d.link = null;
  lever.link = null;
  const plate = put('plate', x0, y0 + 2, null);
  const counter = put('counter', x0 + 2, y0 + 2, null);
  for (const b of s.bld) if (b && b.link === plate.id) b.link = null;   // a fresh plate takes nearby parts: clear them
  counter.link = null;
  M.link(s, counter.id, plate.id);
  M.firePlate(s, plate.id); M.firePlate(s, plate.id);
  // a short landscape screen: zoom 1 and the row below the middle (the guide card sits at the top left)
  const short = innerHeight < 500;
  sh.camera.setZoom(short ? 1 : 1.5); sh.camera.centerOn((x0 + 3.5) * Grid.TILE, (y0 + (short ? -1 : 1.5)) * Grid.TILE, false); sh.loop.poke();
  window.__lk = { lever: lever.id, doors: doors.map((d) => d.id), plate: plate.id, counter: counter.id, x0, y0, z };
  return window.__lk;
};
const STATE = () => import('/js/game/world/mechanisms.js').then((M) => {
  const s = window.__ec.state, L = window.__lk;
  return { links: M.linksOf(s, L.lever).map((b) => b.id), mode: M.mechState(s, L.lever), doors: L.doors.map((id) => M.gateMode(s, s.bld[id])), count: M.countOf(s, L.counter), cap: M.maxLinks(s, s.bld[L.lever]) };
});
const peekText = (page) => page.evaluate(() => { const p = document.querySelector('.ec-peek:not([hidden])'); return p ? p.textContent.replace(/\s+/g, ' ').slice(0, 200) : null; });
const peekActs = (page) => page.evaluate(() => [...document.querySelectorAll('.ec-peek:not([hidden]) [data-act]')].map((e) => e.dataset.act));

async function runVp(browser, srv, which, vp, stubbed) {
  const bctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await bctx.newPage();
  if (stubbed) {
    await page.route('**/js/game/core/commands.js', async (route) => {
      const res = await route.fetch(); let body = await res.text();
      body = body.replace(/(\n\s*mechset: \{[^\n]*\n)/, `$1${STUB}`);
      await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/javascript' } });
    });
  }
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
    await page.screenshot({ path: join(OUT, `linkage-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&gearwork=1' + q);
  await page.waitForTimeout(700);
  const L = await page.evaluate(SETUP);
  await page.waitForTimeout(500);

  // L1: the lever, Link, three doors: 5 taps
  let taps = 0;
  const hits = [];
  hits.push(await tapTile(page, L.x0, L.y0)); taps++;
  const pk1 = await peekText(page), acts1 = await peekActs(page);
  await screen('lever-peek');
  if (await tapSel(page, '.ec-peek:not([hidden]) [data-act=mech-fix]')) taps++;
  for (let k = 0; k < 3; k++) { hits.push(await tapTile(page, L.x0 + 2 + 2 * k, L.y0)); taps++; }
  const s1 = await page.evaluate(STATE);
  const bar = await page.evaluate(() => { const t = document.querySelector('[data-act=chip-link-src]'); return t ? t.textContent : null; });
  await screen('linking');
  flow('L1', 'link a lever to 3 targets in <= 5 taps', taps <= 5 && s1.links.length === 3 && L.doors.every((id) => s1.links.includes(id)),
    `${taps} taps; linked [${s1.links}] of doors [${L.doors}]; chip "${bar}"; peek "${pk1}" acts [${acts1}]; hits ${hits.join(',')}`);

  // L2: unlink by tapping again, Undo, Done shows the peek
  await tapTile(page, L.x0 + 4, L.y0);
  const s2a = await page.evaluate(STATE);
  const un = await tapSel(page, '[data-act=undo]');
  const s2b = await page.evaluate(STATE);
  const done = await tapSel(page, '[data-act=done]');
  await page.waitForTimeout(250);
  const pk2 = await peekText(page);
  await screen('after-done');
  flow('L2', 'tap a linked target again unlinks it; Undo relinks; Done shows the lever peek', s2a.links.length === 2 && un && s2b.links.length === 3 && done && pk2 && /door.*door.*\+1 more/.test(pk2),
    `after re-tap ${s2a.links.length}, after Undo ${s2b.links.length}; peek "${pk2}"`);

  // L3: Pull
  const before = await page.evaluate(STATE);
  // today's card: a button for each way the lever can stand; the one that is not on now
  const pull = await tapSel(page, '.ec-peek:not([hidden]) [data-act^=mech-mode-]:not(.on)');
  const after = await page.evaluate(STATE);
  flow('L3', 'Pull from the peek changes the lever and its doors follow', pull && after.mode !== before.mode && after.doors.every((m) => m === after.mode),
    `mode ${before.mode} -> ${after.mode}; doors [${after.doors}]`);

  // L4: the counter's number in its peek, Set
  await page.evaluate(() => { const s = window.__ec.state, b = s.bld[window.__lk.counter]; window.__ecUI.shell.ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }); });
  await page.waitForTimeout(300);
  const pk4 = await peekText(page);
  await screen('counter-peek');
  const set = await tapSel(page, '.ec-peek:not([hidden]) [data-act=mech-set]');
  await page.waitForTimeout(250);
  const s4 = await page.evaluate(STATE);
  const pk4b = await peekText(page);
  flow('L4', 'a counter\'s number in its peek; Set changes it', pk4 && /Counted 2 of 5/.test(pk4) && set && s4.count.n === 10 && /of 10/.test(pk4b || ''),
    `peek "${pk4}"; after Set n=${s4.count.n}, peek "${pk4b}"`);

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runLinkageFlows({ which = 'webkit', only = null, viewports, port = 0 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=linkage [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const C = await import('../js/game/core/commands.js');
  const stubbed = !(C.COMMAND_NAMES.includes('link') && C.COMMAND_NAMES.includes('lever'));
  const srv = await serve(port);
  const rep = [];
  let nbad = 0;
  for (const vp of viewports) {
    if (only && !only.split(',').includes(vp.name)) continue;
    let r;
    try { r = await runVp(browser, srv, which, vp, stubbed); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
    r.ok = !r.problems.length && r.flows.length === NFLOWS && r.flows.every((f) => f.ok);
    if (!r.ok) nbad++;
    rep.push(r);
  }
  await browser.close(); await srv.close();
  writeFileSync(join(OUT, `ui-linkage-${which}.json`), JSON.stringify({ stubbed, rep }, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=linkage [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}${stubbed ? ', link and lever commands stubbed until A lands them' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/ui-phone/linkage-*.png)`);
  return nbad ? 1 : 0;
}

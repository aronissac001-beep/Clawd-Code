// ui-phone --flows=hospital (v0.8 MED, docs/FEATURES-v08.md F2; owner MED, with js/ui/hospitalui.js).
//   node tools/ui-phone.mjs --flows=hospital [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&medicine2=1 (the medicine rules on before MEDICINE2 flips at W1-SHIP), fresh storage per
// viewport, touch emulation, at the eight W1 viewports, served on port 11111 (or --port). A hold is founded and paused;
// a walled hospital (two infirmary beds, a surgery table, a medicine chest) is built and found; one colonist gets a
// broken leg and an illness no doctor has seen, another a stab that needs surgery. Flows:
//   M1 Hold > Hospital card in 2 taps from the map (Hold, Hospital): beds, tables, the patients and the waiting list
//   M2 the Quarantine toggle in 1 tap: the room is in s.colony.med.quarantine and the switch reads On (44 pt)
//   M3 Colonist > Health: BROKEN with "Set: waiting", "Needs surgery", "Sick (unknown)" and the doctor row
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on every screen.
// Screenshots: tools/out/v08/med-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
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

/** In the page: found a hold, pause, build a walled hospital and give two colonists something to be seen to. */
const SETUP = async () => {
  const App = await import('/js/ui/app.js');
  await App.enter(App.foundNew('hospital-1', { aid: false }));
  const s = window.__ec.state;
  const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0);
  const Ap = await import('/js/game/core/apply.js'), Con = await import('/js/game/work/construct.js');
  const Sim = await import('/js/game/core/sim.js'), Grid = await import('/js/game/core/grid.js');
  const D = await import('/js/game/people/disease.js'), Sch = await import('/js/game/core/schema.js');
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), z = hb.z | 0;
  const free = (x0, y0, size) => {
    for (let y = y0 - 1; y < y0 + size + 1; y++) for (let x = x0 - 1; x < x0 + size + 1; x++) {
      if (x < 0 || y < 0 || x >= Grid.W || y >= Grid.H) return false;
      const i = Grid.idx(x, y, z), t = s.L.terrain[i];
      if (!Grid.TER_BUILDABLE[t] || Grid.TER_WATER[t] || s.rt.occ[i] >= 0) return false;
    }
    return true;
  };
  const site = (x, y, size) => { for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && free(x + dx, y + dy, size)) return [x + dx, y + dy]; return null; };
  const size = 7, [x0, y0] = site(hb.x + 6, hb.y + 6, size);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) {
      const door = x === x0 + 3 && y === y0 + size - 1;
      const w = Ap.addBuilding(s, door ? 'door' : 'wall', x, y, 0, door ? null : 'granite', { z }); Con.completeBuilding(s, w);
    }
  }
  const placed = [];
  for (const [fx, fy, d] of [[1, 1, 'infirmary'], [3, 1, 'infirmary'], [1, 4, 'surgery'], [5, 4, 'medchest']]) { const o = Ap.addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite', { z }); if (o) { Con.completeBuilding(s, o); placed.push(d); } }
  for (let k = 0; k < 3; k++) Sim.tick(s);
  const at = Grid.idx(x0 + 3, y0 + 3, z), room = s.rt.room[at];
  const [a, b, doc] = s.col, P = Sch.PART_IDS;
  a.hp.wounds.push({ part: P.indexOf('lleg'), kind: 'fracture', dmg: 1, bleed: 0, tended: 30, infected: 0, age: 600, set: 0 });
  a.hp.illness = { id: 'marsh_ague', sev: 30 * Sch.FIX, imm: 20 * Sch.FIX };
  b.hp.wounds.push({ part: P.indexOf('torso'), kind: 'stab', dmg: 24, bleed: 0, tended: 40, infected: 0, age: 600 });
  if (doc) { doc.prio[Sch.WORK_IDS.indexOf('care')] = 1; doc.sk[Sch.SKILL_IDS.indexOf('medicine')][0] = 7; }
  window.__med = { room, a: a.id, b: b.id };
  return { room, placed, hospital: D.isHospital(s, room), on: D.med2On() };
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
    await page.screenshot({ path: join(OUT, `med-${vp.name}-${name}.png`) });
  };
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&medicine2=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(400);
  if (!made.hospital) problems.push(`setup: no hospital (${made.placed.join(', ')}; on ${made.on})`);

  // M1: Hold, Hospital
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  if (await tapSel(page, '[data-act=hold-hospital]')) taps++;
  await page.waitForTimeout(300);
  const v = await page.evaluate(() => {
    const sh = document.querySelector('.ec-sheet:not([hidden])'); if (!sh) return null;
    const card = sh.querySelector('[data-med=hospital]');
    return { card: card ? card.textContent : null, rows: [...sh.querySelectorAll('[data-act=med-patient]')].map((b) => b.textContent) };
  });
  flow('M1', 'Hold > Hospital card in 2 taps', taps === 2 && v && v.card && /2 beds/.test(v.card) && v.rows.some((r) => /set the left leg/.test(r)) && v.rows.some((r) => /surgery on the torso/.test(r)),
    `${taps} taps; card "${v && v.card && v.card.slice(0, 80)}"; waiting ${v ? v.rows.length : 0}`);
  await screen('card');

  // M2: Quarantine in 1 tap
  const before = await page.evaluate(() => { const m = window.__ec.state.colony.med; return m ? m.quarantine.slice() : []; });
  await tapSel(page, '[data-act=med-quarantine]');
  const after = await page.evaluate(() => { const m = window.__ec.state.colony.med; const b = document.querySelector('.ec-sheet:not([hidden]) [data-act=med-quarantine]'); return { q: m ? m.quarantine.slice() : [], pressed: b && b.getAttribute('aria-pressed'), h: b && b.getBoundingClientRect().height }; });
  flow('M2', 'the Quarantine toggle in 1 tap', !before.includes(made.room) && after.q.includes(made.room) && after.pressed === 'true' && after.h >= 43.5, `room ${made.room}; quarantine ${JSON.stringify(after.q)}; pressed ${after.pressed}; ${Math.round(after.h)} pt`);
  await screen('quarantine');

  // M3: the colonist's health
  await page.evaluate(() => { const ctx = window.__ecUI.shell.ctx; if (ctx.closeSheet) ctx.closeSheet(); ctx.openColonist(window.__med.a, 'Health'); });
  await page.waitForTimeout(500);
  await tapSel(page, '[data-act=sheet-tab][data-tab=Health]');
  await page.waitForTimeout(300);
  const hv = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); return sh ? { t: sh.textContent, broken: !!sh.querySelector('[data-med=broken]'), unk: !!sh.querySelector('[data-med=unknown]'), doc: !!sh.querySelector('[data-act=med-doctor]') } : null; });
  await tapSel(page, '[data-act=sheet-detent]');
  await page.waitForTimeout(300);
  await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) [data-med=health]'); if (e) e.scrollIntoView({ block: 'start' }); });
  await screen('health');
  await page.evaluate(() => { const ctx = window.__ecUI.shell.ctx; if (ctx.closeSheet) ctx.closeSheet(); ctx.openColonist(window.__med.b, 'Health'); });
  await page.waitForTimeout(500);
  await tapSel(page, '[data-act=sheet-tab][data-tab=Health]');
  const hb2 = await page.evaluate(() => { const sh = document.querySelector('.ec-sheet:not([hidden])'); return sh ? !!sh.querySelector('[data-med=surgery]') : false; });
  await page.evaluate(() => { const e = document.querySelector('.ec-sheet:not([hidden]) [data-med=health]'); if (e) e.scrollIntoView({ block: 'start' }); });
  await screen('surgery');
  flow('M3', 'Colonist > Health: BROKEN, Set: waiting, Sick (unknown), needs surgery, the doctor', hv && hv.broken && /Set: waiting/.test(hv.t) && hv.unk && /Sick \(unknown\)/.test(hv.t) && hv.doc && hb2,
    hv ? `broken ${hv.broken}; unknown ${hv.unk}; doctor ${hv.doc}; surgery ${hb2}` : 'no sheet');

  await bctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runHospitalFlows({ which = 'webkit', only = null, viewports, port = 11111 }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=hospital [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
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
  writeFileSync(join(OUT, `ui-hospital-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=hospital [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} at ${rep.length} viewports (screenshots tools/out/v08/med-*.png)`);
  return nbad ? 1 : 0;
}
